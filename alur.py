from collections import Counter
from itertools import combinations
from pathlib import Path
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from katalog import KatalogKursus, canonical_skill, tampil_skill

MAKS_REVISI = 2
PRIORITAS_SKILL = 3


class Profil(TypedDict):
    jurusan: str
    preferensi: str
    target: str
    skill: list[str]
    jam: int
    minggu: int
    pertanyaan: str


class State(TypedDict, total=False):
    profil: Profil
    skill_gap: list[dict]
    draft_tujuan: str
    catatan_tujuan: str
    bukti_tujuan: list[dict]
    prioritas: list[str]
    di_luar_katalog: list[str]
    kursus: list[dict]
    upaya: list[dict]
    revisi: int
    total_jam: int
    melebihi_batas: bool
    belum_dijadwalkan: list[str]
    jadwal: list[list[dict]]
    jawaban: dict | None
    portofolio: str | None


def pilih_alternatif(kandidat_per_skill, prioritas, batas=None):
    per_url = {}
    for skill in prioritas:
        for kursus in kandidat_per_skill[skill]:
            _, cakupan = per_url.setdefault(kursus["url"], (kursus, set()))
            cakupan.add(skill)
    terbaik = ()
    nilai_terbaik = None
    for jumlah in range(1, len(prioritas) + 1):
        for paket in combinations(per_url.values(), jumlah):
            jam = sum(kursus["jam"] for kursus, _ in paket)
            cakupan = set().union(*(skills for _, skills in paket))
            if batas is None and len(cakupan) < len(prioritas):
                continue
            if batas is not None and jam > batas:
                continue
            nilai = (tuple(skill not in cakupan for skill in prioritas), jam, jumlah)
            if nilai_terbaik is None or nilai < nilai_terbaik:
                terbaik, nilai_terbaik = paket, nilai
    berurutan = sorted(terbaik, key=lambda item: next(i for i, skill in enumerate(prioritas) if skill in item[1]))
    return [kursus for kursus, _ in berurutan]


def bangun_alur(cache: Path, jawab_dari_katalog):
    katalog = None

    def indeks():
        nonlocal katalog
        if katalog is None:
            katalog = KatalogKursus(cache)
        return katalog

    def skill_gap_analyzer(state: State):
        profil = state["profil"]
        target = profil["target"]
        waktu = f"{profil['jam']} jam per minggu selama {profil['minggu']} minggu"
        sudah_dikuasai = {canonical_skill(s) for s in profil["skill"]}
        if profil["preferensi"] == "skill":
            skill = canonical_skill(target)
            kursus = indeks().cari(skill)
            draft = f"Mempelajari {tampil_skill(skill)} melalui kursus Coursera dengan waktu {waktu}."
            catatan = "Katalog sampel belum punya kursus yang mencantumkan skill ini." if not kursus else ""
            gaps = [{"skill": skill, "label": tampil_skill(skill), "jumlah_kursus": len(kursus), "total_kursus": None}]
            bukti = [
                {"judul": item["judul"], "url": item["url"], "atribut": "skill",
                 "istilah": next(tag for tag in item["skill"] if canonical_skill(tag) == skill)}
                for item in kursus[:3]
            ]
        else:
            acuan = indeks().cari_peran(target)
            hitung = Counter(s for kursus in acuan for s in {canonical_skill(item) for item in kursus["skill"]} if s)
            gaps = [
                {"skill": s, "label": tampil_skill(s), "jumlah_kursus": hitung[s], "total_kursus": len(acuan)}
                for s in sorted(hitung.keys() - sudah_dikuasai, key=lambda s: (-hitung[s], s))[:12]
            ]
            fokus = ", ".join(row["label"] for row in gaps[:PRIORITAS_SKILL])
            draft = f"Menyusun jalur belajar awal menuju peran {target} dengan waktu {waktu}."
            if fokus:
                draft += f" Mulai dari {fokus} berdasarkan kursus yang relevan."
            bukti = [{"judul": item["judul"], "url": item["url"], **item["bukti"]} for item in acuan[:3]]
            if not acuan:
                catatan = "Katalog sampel belum memberi bukti kursus yang sesuai untuk peran ini. Coba nama peran lain atau pilih satu skill."
            elif not gaps:
                catatan = "Skill yang muncul pada kursus acuan sudah tercantum di profilmu."
            else:
                catatan = "Skill diambil dari kursus acuan. Gunakan jalur ini sebagai titik awal untuk menjelajahi peran."
        return {"skill_gap": gaps, "draft_tujuan": draft, "catatan_tujuan": catatan, "bukti_tujuan": bukti,
                "revisi": 0, "upaya": []}

    def course_retriever(state: State):
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        revisi = state["revisi"]
        peran = profil["target"] if profil["preferensi"] == "karier" else ""
        kandidat_per_skill = {
            row["skill"]: indeks().cari(row["skill"], peran) for row in state["skill_gap"]
        }
        prioritas = [skill for skill, kandidat in kandidat_per_skill.items() if kandidat][:PRIORITAS_SKILL]
        pilihan_awal = []
        if revisi:
            pilihan_awal = pilih_alternatif(kandidat_per_skill, prioritas, batas if revisi == MAKS_REVISI else None)
        else:
            tercakup = set()
            for skill in prioritas:
                if skill in tercakup:
                    continue
                pilihan = min(kandidat_per_skill[skill], key=lambda c: (c["level"] != "Beginner", -c["skor"]))
                pilihan_awal.append(pilihan)
                tercakup.update(canonical_skill(s) for s in pilihan["skill"])

        kursus = []
        skills_tercakup = set()
        for pilihan in pilihan_awal:
            cocok = {canonical_skill(s) for s in pilihan["skill"]}
            cakupan = [s for s in prioritas if s in cocok and s not in skills_tercakup]
            if not cakupan:
                continue
            ringkasan = {key: pilihan[key] for key in ("judul", "level", "jam", "skill", "url")}
            kursus.append({**ringkasan, "skill_dituju": cakupan})
            skills_tercakup.update(cakupan)

        total = sum(item["jam"] for item in kursus)
        jawaban = jawab_dari_katalog(kursus, profil["pertanyaan"]) if kursus and total <= batas else None
        upaya = {"revisi": revisi, "jam": total, "batas": batas, "jumlah_kursus": len(kursus)}
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [skill for skill, kandidat in kandidat_per_skill.items() if not kandidat],
            "kursus": kursus,
            "jawaban": jawaban,
            "upaya": [*state["upaya"], upaya],
        }

    def roadmap_strategist(state: State):
        profil = state["profil"]
        total = sum(kursus["jam"] for kursus in state["kursus"])
        over = total > profil["jam"] * profil["minggu"]
        if over:
            return {"total_jam": total, "melebihi_batas": True, "revisi": state["revisi"] + 1}

        jadwal = []
        ruang = 0
        tercakup = set()
        for kursus in state["kursus"]:
            tercakup.update(kursus["skill_dituju"])
            sisa_kursus = kursus["jam"]
            while sisa_kursus:
                if ruang == 0:
                    jadwal.append([])
                    ruang = profil["jam"]
                jam = min(ruang, sisa_kursus)
                jadwal[-1].append({"kursus": kursus["judul"], "jam": jam})
                ruang -= jam
                sisa_kursus -= jam
        fokus = ", ".join(tampil_skill(s) for s in state["prioritas"] if s in tercakup)
        return {
            "total_jam": total,
            "melebihi_batas": False,
            "jadwal": jadwal,
            "belum_dijadwalkan": [skill for skill in state["prioritas"] if skill not in tercakup],
            "portofolio": f"Buat satu contoh penerapan {fokus} dari latihan kursus, lalu dokumentasikan proses dan hasilnya." if fokus else None,
        }

    graph = StateGraph(State)
    graph.add_node("Pemetaan_Skill", skill_gap_analyzer)
    graph.add_node("Pencarian_Kursus_RAG", course_retriever)
    graph.add_node("Penyusun_Roadmap", roadmap_strategist)
    graph.add_edge(START, "Pemetaan_Skill")
    graph.add_edge("Pemetaan_Skill", "Pencarian_Kursus_RAG")
    graph.add_edge("Pencarian_Kursus_RAG", "Penyusun_Roadmap")
    graph.add_conditional_edges(
        "Penyusun_Roadmap",
        lambda state: "revisi" if state["melebihi_batas"] and state["revisi"] <= MAKS_REVISI else "selesai",
        {"revisi": "Pencarian_Kursus_RAG", "selesai": END},
    )
    return graph.compile()
