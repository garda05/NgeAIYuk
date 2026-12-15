"""Graf LangGraph tiga agen dengan rute berdasarkan alasan.

Keputusan satu kalimat: di antara kursus yang punya tag skill S, berlevel Beginner atau Intermediate, dan total
jamnya <= jam per minggu x jumlah minggu (mode peran: hanya kursus acuan peran itu), pilih yang urutan relevansinya
tertinggi. Urutannya: kursus yang capaian belajarnya terbukti menyebut skill, lalu level Beginner, lalu skor kemiripan
BGE. LLM (Groq, atau Qwen lokal sebagai cadangan) hanya memilih di antara kandidat yang sama relevannya dengan
kandidat teratas.

Setiap agen menulis `alasan` ke state, dan conditional edge membaca alasan itu:
- Pemetaan_Skill: cocok / bukti_lemah -> Pencarian; tidak_didukung / sudah_dikuasai -> selesai.
- Penyusun_Roadmap: muat -> selesai; terlalu_panjang -> Pencarian (kandidat dikecualikan);
  tidak_ada_yang_muat atau kosong -> mode peran: Pemetaan_Skill (skill berikutnya), mode skill: selesai.
"""

from pathlib import Path
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from katalog import (KatalogKursus, MIN_KURSUS_ACUAN, SELISIH_BUKTI_LEMAH, bukti_capaian, canonical_skill,
                     daftar_skill, peringkat_skill_peran, tampil_skill)

MAKS_REVISI = 1
MAKS_GANTI_SKILL = 1
JUMLAH_OPSI_LLM = 3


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
    kandidat_skill: list[dict]
    skill_ke: int
    ganti_skill: int
    skill_pembanding: dict | None
    draft_tujuan: str
    catatan_tujuan: str
    bukti_tujuan: list[dict]
    prioritas: list[str]
    di_luar_katalog: list[str]
    kursus: list[dict]
    ditolak: list[str]
    upaya: list[dict]
    revisi: int
    alasan: str
    jalur: list[str]
    total_jam: int
    jam_kursus_terpendek: int | None
    status_rencana: str
    melebihi_batas: bool
    belum_dijadwalkan: list[str]
    jadwal: list[list[dict]]
    minggu_cadangan: int
    jawaban: dict | None
    bukti_relevansi: dict | None


def urutan_pilihan(kursus):
    """Relevansi tetap kriteria utama: kursus yang capaian belajarnya terbukti menyebut skill didahulukan,
    lalu level Beginner, lalu skor kemiripan BGE tertinggi."""
    return (kursus["bukti"] is None, kursus["level"] != "Beginner", -kursus["skor"])


def hasil_kosong(state, status, **lain):
    """Field akhir yang dibaca UI saat alur selesai tanpa rekomendasi."""
    return {
        "status_rencana": status, "kursus": [], "jadwal": [], "jawaban": None, "bukti_relevansi": None,
        "total_jam": 0, "melebihi_batas": False, "prioritas": state.get("prioritas", []),
        "belum_dijadwalkan": [], "di_luar_katalog": state.get("di_luar_katalog", []),
        "jam_kursus_terpendek": state.get("jam_kursus_terpendek"), **lain,
    }


def bangun_alur(cache: Path, jawab_dari_katalog, maks_revisi: int = MAKS_REVISI, on_event=None, katalog=None):
    def emit(jenis, **data):
        if on_event is not None:
            on_event({"type": jenis, **data})

    def indeks():
        nonlocal katalog
        if katalog is None:
            katalog = KatalogKursus(cache)
        return katalog

    def selesai_node(agent, started, summary):
        emit("node_end", agent=agent, duration_ms=round((time.perf_counter() - started) * 1000, 1), summary=summary)

    def ganti_skill_berikutnya(state, started):
        """Masuk ulang dari Roadmap: ambil skill berikutnya dari peringkat mode peran."""
        ke = state["skill_ke"] + 1
        gap = state["kandidat_skill"][ke]
        sebelumnya = state["skill_gap"][0]["label"]
        catatan = (f"Tidak ada kursus {sebelumnya} yang muat dalam waktumu, jadi alur pindah ke skill berikutnya "
                   f"dari kursus acuan: {gap['label']} (muncul di {gap['jumlah_kursus']} dari {gap['total_kursus']}).")
        # Draft tujuan ikut menyebut skill baru agar tidak bertentangan dengan rekomendasi.
        draft = state["draft_tujuan"].replace(f"Mulai dari {sebelumnya}.", f"Mulai dari {gap['label']}.")
        selesai_node("Pemetaan_Skill", started, f"Ganti skill: {gap['label']}")
        return {"skill_gap": [gap], "skill_ke": ke, "ganti_skill": state["ganti_skill"] + 1, "catatan_tujuan": catatan,
                "draft_tujuan": draft,
                "revisi": 0, "ditolak": [], "kursus": [], "alasan": "cocok",
                "jalur": [*state["jalur"], "Pemetaan_Skill:ganti_skill"]}

    def skill_gap_analyzer(state: State):
        started = time.perf_counter()
        masuk_ulang = bool(state.get("kandidat_skill"))
        emit("node_start", agent="Pemetaan_Skill",
             label="Pindah ke skill berikutnya" if masuk_ulang else "Memetakan skill prioritas", revisi=int(masuk_ulang))
        if masuk_ulang:
            return ganti_skill_berikutnya(state, started)

        profil = state["profil"]
        target = profil["target"]
        waktu = f"{profil['jam']} jam per minggu selama {profil['minggu']} minggu"
        sudah_dikuasai = {canonical_skill(s) for s in profil["skill"]}
        gw_start = time.perf_counter()
        awal = {"revisi": 0, "upaya": [], "ditolak": [], "skill_ke": 0, "ganti_skill": 0,
                "skill_pembanding": None, "kandidat_skill": []}
        if profil["preferensi"] == "skill":
            skill = canonical_skill(target)
            kursus = indeks().cari(skill) if skill in daftar_skill() else ()
            emit("gateway_call", agent="Pemetaan_Skill", gateway="gw-catalog-csv",
                 detail=f"Cek skill '{skill}' ({len(kursus)} kursus)",
                 duration_ms=round((time.perf_counter() - gw_start) * 1000, 1), status="ok")
            draft = f"Mempelajari {tampil_skill(skill)} melalui satu kursus Coursera dengan waktu {waktu}."
            gaps = [{"skill": skill, "label": tampil_skill(skill), "jumlah_kursus": len(kursus), "total_kursus": None}]
            bukti = [
                {"judul": item["judul"], "url": item["url"], "atribut": "skill",
                 "istilah": next(tag for tag in item["skill"] if canonical_skill(tag) == skill)}
                for item in kursus[:3]
            ]
            alasan = "cocok" if kursus else "tidak_didukung"
            catatan = "" if kursus else "Katalog sampel belum punya kursus yang mencantumkan skill ini."
        else:
            acuan = indeks().cari_peran(target)
            emit("gateway_call", agent="Pemetaan_Skill", gateway="gw-catalog-csv",
                 detail=f"Cari acuan peran '{target}' ({len(acuan)} kursus)",
                 duration_ms=round((time.perf_counter() - gw_start) * 1000, 1), status="ok")
            peringkat = peringkat_skill_peran(acuan, sudah_dikuasai)
            gaps = peringkat[:1]
            bukti = [{"judul": item["judul"], "url": item["url"], **item["bukti"]} for item in acuan[:3]]
            draft = f"Memilih satu skill awal untuk dijelajahi menuju peran {target} dengan waktu {waktu}."
            awal["kandidat_skill"] = peringkat
            if len(acuan) < MIN_KURSUS_ACUAN:
                alasan = "tidak_didukung"
                catatan = (f"Katalog hanya punya {len(acuan)} kursus yang judul atau capaian belajarnya memuat peran ini "
                           f"(minimal {MIN_KURSUS_ACUAN}). Coba nama peran lain atau pilih satu skill.")
                gaps = []
            elif not gaps:
                alasan = "sudah_dikuasai"
                catatan = "Skill yang muncul pada kursus acuan sudah tercantum di profilmu."
            else:
                utama = gaps[0]
                draft += f" Mulai dari {utama['label']}."
                kedua = peringkat[1] if len(peringkat) > 1 else None
                catatan = (f"{utama['label']} muncul di {utama['jumlah_kursus']} dari {utama['total_kursus']} kursus acuan "
                           f"({utama['jumlah_beginner']} di level Beginner). Ini usulan dari katalog, bukan urutan belajar baku.")
                alasan = "cocok"
                if kedua and utama["skor"] - kedua["skor"] <= SELISIH_BUKTI_LEMAH:
                    alasan = "bukti_lemah"
                    awal["skill_pembanding"] = kedua
                    catatan += (f" Bukti lemah: {kedua['label']} hampir sama kuat ({kedua['jumlah_kursus']} kursus). "
                                f"Kalau lebih tertarik ke {kedua['label']}, pilih mode Pilih skill.")
        selesai_node("Pemetaan_Skill", started, f"{gaps[0]['label']} ({alasan})" if gaps else f"Tanpa skill ({alasan})")
        hasil = {**awal, "skill_gap": gaps, "draft_tujuan": draft, "catatan_tujuan": catatan, "bukti_tujuan": bukti,
                 "alasan": alasan, "jalur": [f"Pemetaan_Skill:{alasan}"]}
        if alasan in ("tidak_didukung", "sudah_dikuasai"):
            status = "skill_sudah_dikuasai" if alasan == "sudah_dikuasai" else "belum_tersedia"
            luar = [gaps[0]["skill"]] if gaps and profil["preferensi"] == "skill" else []
            hasil.update(hasil_kosong(state, status, di_luar_katalog=luar, upaya=[]))
        return hasil

    def course_retriever(state: State):
        started = time.perf_counter()
        revisi = state["revisi"]
        emit("node_start", agent="Pencarian_Kursus_RAG",
             label="Mencari ulang kursus sesuai batas jam" if revisi else "Mencari kursus dengan FAISS dan LLM",
             revisi=revisi)
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        peran = profil["target"] if profil["preferensi"] == "karier" else ""
        gap = next(iter(state["skill_gap"]), None)
        rag_start = time.perf_counter()
        semua = indeks().cari(gap["skill"], peran) if gap and gap["jumlah_kursus"] else ()
        rag_ms = round((time.perf_counter() - rag_start) * 1000, 1)
        emit("gateway_call", agent="Pencarian_Kursus_RAG", gateway="gw-faiss-bge",
             detail=f"FAISS cari '{gap['skill'] if gap else '-'}' ({len(semua)} kandidat)", duration_ms=rag_ms, status="ok")
        kandidat = sorted(({**c, "bukti": bukti_capaian(c, gap["skill"])} for c in semua if c["url"] not in state["ditolak"]),
                          key=urutan_pilihan)
        muat = [c for c in kandidat if c["jam"] <= batas]
        # Pencarian awal mengusulkan kursus terbaik apa pun durasinya; Roadmap yang memeriksa waktu.
        pilihan = (muat if revisi else kandidat)[:1]
        prioritas = [gap["skill"]] if semua else []

        jawaban, bukti, sumber, opsi, model = None, None, "bge", [], None
        if pilihan and pilihan[0]["jam"] <= batas:
            # LLM hanya memilih di antara kandidat yang sama relevannya dengan kandidat teratas
            # (sama-sama punya atau tidak punya bukti capaian), jadi kriteria utama tidak bisa dilanggar.
            setara = [c for c in muat if c is not pilihan[0] and (c["bukti"] is None) == (pilihan[0]["bukti"] is None)]
            opsi = [pilihan[0], *setara][:JUMLAH_OPSI_LLM]
            opsi_kursus = [{**{k: c[k] for k in ("judul", "level", "jam", "skill", "url", "capaian")},
                            "skill_dituju": prioritas} for c in opsi]
            llm_start = time.perf_counter()
            jawaban = jawab_dari_katalog(opsi_kursus, profil["pertanyaan"])
            llm_ms = round((time.perf_counter() - llm_start) * 1000, 1)
            dilewati = bool(jawaban and jawaban.get("status") == "bypassed")
            if jawaban and jawaban.get("status") == "ditemukan":
                pilihan = [opsi[jawaban["indeks_kursus"]]]
                sumber = "llm"
                model = jawaban.get("model") or "LLM"
            # Bukti relevansi diperiksa aplikasi: kalimat capaian harus benar-benar menyebut skill.
            bukti_model = (jawaban or {}).get("bukti_model")
            if sumber == "llm" and bukti_model and bukti_capaian({"capaian": bukti_model["kalimat"]}, gap["skill"]):
                bukti = {**bukti_model, "sumber": model, "terverifikasi": True}
            elif pilihan[0]["bukti"]:
                bukti = {**pilihan[0]["bukti"], "sumber": "pencocokan teks", "terverifikasi": True}
            else:
                bukti = {"nomor": 0, "kalimat": "", "sumber": "-", "terverifikasi": False}
            emit("gateway_call", agent="Pencarian_Kursus_RAG", gateway="gw-qwen-llama",
                 detail="LLM dilewati (mode hemat gateway)" if dilewati
                 else f"{(jawaban or {}).get('model') or 'LLM'} memilih dari {len(opsi)} kandidat: {pilihan[0]['judul'][:40]}",
                 duration_ms=llm_ms, status="bypassed" if dilewati else "ok")

        kursus = [{**{k: c[k] for k in ("judul", "level", "jam", "skill", "url", "capaian", "skor")},
                   "skill_dituju": prioritas} for c in pilihan]
        total = sum(item["jam"] for item in kursus)
        alasan = "ada" if kursus else "kosong"
        upaya = {"revisi": revisi, "jam": total, "batas": batas, "jumlah_kursus": len(kursus),
                 "jumlah_kandidat": len(kandidat), "jumlah_muat": len(muat), "sumber_pilihan": sumber,
                 "jumlah_opsi": len(opsi), "model": model,
                 "skill": gap["skill"] if gap else None,
                 "kandidat": [{"judul": c["judul"], "level": c["level"], "jam": c["jam"], "skor": round(c["skor"], 4),
                               "bukti_capaian": c["bukti"] is not None}
                              for c in kandidat]}
        summary = f"{kursus[0]['judul']} ({total}/{batas} jam)" if kursus else "Tidak ada kursus cocok"
        emit("node_end", agent="Pencarian_Kursus_RAG", duration_ms=round((time.perf_counter() - started) * 1000, 1),
             summary=summary, rag_ms=rag_ms)
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [gap["skill"]] if gap and not semua else [],
            "kursus": kursus,
            "jawaban": jawaban,
            "bukti_relevansi": bukti,
            "alasan": alasan,
            "jalur": [*state["jalur"], f"Pencarian_Kursus_RAG:{alasan}"],
            "upaya": [*state["upaya"], upaya],
            "jam_kursus_terpendek": min((c["jam"] for c in semua), default=None),
        }

    def bisa_ganti_skill(state):
        return (state["profil"]["preferensi"] == "karier" and state["ganti_skill"] < MAKS_GANTI_SKILL
                and state["skill_ke"] + 1 < len(state["kandidat_skill"]))

    def roadmap_strategist(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Penyusun_Roadmap", label="Memeriksa waktu dan menyusun jadwal")
        profil = state["profil"]
        total = sum(kursus["jam"] for kursus in state["kursus"])
        batas = profil["jam"] * profil["minggu"]
        terpendek = state.get("jam_kursus_terpendek")

        if not state["kursus"] or total > batas:
            if state["kursus"] and (terpendek is None or terpendek <= batas) and state["revisi"] < maks_revisi:
                alasan = "terlalu_panjang"
            elif state["kursus"] or terpendek is not None:
                alasan = "tidak_ada_yang_muat"
            else:
                alasan = "kosong"
            jalur = [*state["jalur"], f"Penyusun_Roadmap:{alasan}"]
            if alasan == "terlalu_panjang":
                selesai_node("Penyusun_Roadmap", started, f"Durasi {total} jam melebihi batas {batas} jam")
                return {"total_jam": total, "melebihi_batas": True, "revisi": state["revisi"] + 1, "alasan": alasan,
                        "ditolak": [*state["ditolak"], *(k["url"] for k in state["kursus"])], "jalur": jalur}
            if bisa_ganti_skill(state):
                selesai_node("Penyusun_Roadmap", started, f"Tidak ada kursus {state['skill_gap'][0]['label']} yang muat")
                return {"total_jam": total, "melebihi_batas": total > batas, "alasan": "ganti_skill", "jalur": jalur}
            status = "waktu_kurang" if state["prioritas"] else "belum_tersedia"
            selesai_node("Penyusun_Roadmap", started, f"Status {status} ({alasan})")
            return hasil_kosong(state, status, total_jam=total, melebihi_batas=total > batas, alasan=alasan,
                                jalur=jalur, belum_dijadwalkan=list(state["prioritas"]))

        jadwal, ruang = [], 0
        for kursus in state["kursus"]:
            sisa_kursus = kursus["jam"]
            while sisa_kursus:
                if ruang == 0:
                    jadwal.append([])
                    ruang = profil["jam"]
                jam = min(ruang, sisa_kursus)
                jadwal[-1].append({"kursus": kursus["judul"], "jam": jam})
                ruang -= jam
                sisa_kursus -= jam
        selesai_node("Penyusun_Roadmap", started,
                     f"Status siap, {len(jadwal)} minggu terjadwal, {profil['minggu'] - len(jadwal)} minggu cadangan")
        return {"status_rencana": "siap", "total_jam": total, "melebihi_batas": False, "jadwal": jadwal,
                "minggu_cadangan": profil["minggu"] - len(jadwal), "belum_dijadwalkan": [], "alasan": "muat",
                "jalur": [*state["jalur"], "Penyusun_Roadmap:muat"]}

    def kirim_edge(state, asal, tujuan, keterangan):
        emit("edge_revisi", **{"from": asal, "to": tujuan, "revisi": state.get("revisi", 0),
                               "total_jam": state.get("total_jam", 0),
                               "batas": state["profil"]["jam"] * state["profil"]["minggu"],
                               "alasan": state["alasan"], "keterangan": keterangan})

    def route_skill(state: State):
        return "lanjut" if state["alasan"] in ("cocok", "bukti_lemah") else "selesai"

    def route_roadmap(state: State):
        if state["alasan"] == "terlalu_panjang":
            kirim_edge(state, "Penyusun_Roadmap", "Pencarian_Kursus_RAG",
                       f"Revisi {state['revisi']}: {state['total_jam']} jam melebihi batas, cari kandidat lain")
            return "revisi"
        if state["alasan"] == "ganti_skill":
            kirim_edge(state, "Penyusun_Roadmap", "Pemetaan_Skill", "Tidak ada yang muat, pindah ke skill berikutnya")
            return "ganti_skill"
        return "selesai"

    graph = StateGraph(State)
    graph.add_node("Pemetaan_Skill", skill_gap_analyzer)
    graph.add_node("Pencarian_Kursus_RAG", course_retriever)
    graph.add_node("Penyusun_Roadmap", roadmap_strategist)
    graph.add_edge(START, "Pemetaan_Skill")
    graph.add_conditional_edges("Pemetaan_Skill", route_skill, {"lanjut": "Pencarian_Kursus_RAG", "selesai": END})
    graph.add_edge("Pencarian_Kursus_RAG", "Penyusun_Roadmap")
    graph.add_conditional_edges(
        "Penyusun_Roadmap",
        route_roadmap,
        {"revisi": "Pencarian_Kursus_RAG", "ganti_skill": "Pemetaan_Skill", "selesai": END},
    )
    return graph.compile()
