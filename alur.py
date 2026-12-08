from collections import Counter
from pathlib import Path
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from katalog import KatalogKursus, canonical_skill, daftar_skill, tampil_skill

MAKS_REVISI = 1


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
    jam_kursus_terpendek: int | None
    status_rencana: str
    melebihi_batas: bool
    belum_dijadwalkan: list[str]
    jadwal: list[list[dict]]
    jawaban: dict | None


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
            kursus = indeks().cari(skill) if skill in daftar_skill() else ()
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
                for s in sorted(hitung.keys() - sudah_dikuasai, key=lambda s: (-hitung[s], s))[:1]
            ]
            draft = f"Menyusun jalur belajar awal menuju peran {target} dengan waktu {waktu}."
            if gaps:
                draft += f" Mulai dari {gaps[0]['label']} berdasarkan kursus yang relevan."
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
        gap = next(iter(state["skill_gap"]), None)
        kandidat = indeks().cari(gap["skill"], peran) if gap and gap["jumlah_kursus"] else ()
        prioritas = [gap["skill"]] if kandidat else []
        layak = (c for c in kandidat if not revisi or c["jam"] <= batas)
        pilihan = min(layak, key=lambda c: (-c["skor"], c["level"] != "Beginner"), default=None)
        kursus = []
        if pilihan:
            ringkasan = {key: pilihan[key] for key in ("judul", "level", "jam", "skill", "url", "capaian")}
            kursus.append({**ringkasan, "skill_dituju": prioritas})

        total = sum(item["jam"] for item in kursus)
        jawaban = jawab_dari_katalog(kursus, profil["pertanyaan"]) if kursus and total <= batas else None
        upaya = {"revisi": revisi, "jam": total, "batas": batas, "jumlah_kursus": len(kursus)}
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [gap["skill"]] if gap and not kandidat else [],
            "kursus": kursus,
            "jawaban": jawaban,
            "upaya": [*state["upaya"], upaya],
            "jam_kursus_terpendek": min((c["jam"] for c in kandidat), default=None),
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
        if state["kursus"]:
            status = "siap"
        elif state["prioritas"]:
            status = "waktu_kurang"
        elif state["bukti_tujuan"]:
            status = "skill_sudah_dikuasai"
        else:
            status = "belum_tersedia"
        return {
            "status_rencana": status,
            "total_jam": total,
            "melebihi_batas": False,
            "jadwal": jadwal,
            "belum_dijadwalkan": [skill for skill in state["prioritas"] if skill not in tercakup],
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
