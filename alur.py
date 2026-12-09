from collections import Counter
from pathlib import Path
import time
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


def bangun_alur(cache: Path, jawab_dari_katalog, maks_revisi: int = MAKS_REVISI, on_event=None, katalog=None):
    def emit(jenis, **data):
        if on_event is not None:
            on_event({"type": jenis, **data})

    def indeks():
        nonlocal katalog
        if katalog is None:
            katalog = KatalogKursus(cache)
        return katalog

    def skill_gap_analyzer(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Pemetaan_Skill", label="Memetakan skill prioritas")
        profil = state["profil"]
        target = profil["target"]
        waktu = f"{profil['jam']} jam per minggu selama {profil['minggu']} minggu"
        sudah_dikuasai = {canonical_skill(s) for s in profil["skill"]}
        gw_start = time.perf_counter()
        if profil["preferensi"] == "skill":
            skill = canonical_skill(target)
            kursus = indeks().cari(skill) if skill in daftar_skill() else ()
            emit(
                "gateway_call",
                agent="Pemetaan_Skill",
                gateway="gw-catalog-csv",
                detail=f"Cek skill '{skill}' ({len(kursus)} kursus)",
                duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
                status="ok",
            )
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
            emit(
                "gateway_call",
                agent="Pemetaan_Skill",
                gateway="gw-catalog-csv",
                detail=f"Cari acuan peran '{target}' ({len(acuan)} kursus)",
                duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
                status="ok",
            )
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
        summary = gaps[0]["label"] if gaps else "Belum ada skill gap"
        emit(
            "node_end",
            agent="Pemetaan_Skill",
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            summary=summary,
        )
        return {"skill_gap": gaps, "draft_tujuan": draft, "catatan_tujuan": catatan, "bukti_tujuan": bukti,
                "revisi": 0, "upaya": []}

    def course_retriever(state: State):
        started = time.perf_counter()
        revisi = state["revisi"]
        emit(
            "node_start",
            agent="Pencarian_Kursus_RAG",
            label="Mencari ulang kursus sesuai batas jam" if revisi else "Mencari kursus dengan FAISS dan Qwen",
            revisi=revisi,
        )
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        peran = profil["target"] if profil["preferensi"] == "karier" else ""
        gap = next(iter(state["skill_gap"]), None)
        rag_start = time.perf_counter()
        kandidat = indeks().cari(gap["skill"], peran) if gap and gap["jumlah_kursus"] else ()
        rag_ms = round((time.perf_counter() - rag_start) * 1000, 1)
        emit(
            "gateway_call",
            agent="Pencarian_Kursus_RAG",
            gateway="gw-faiss-bge",
            detail=f"FAISS cari '{gap['skill'] if gap else '-'}' ({len(kandidat)} kandidat)",
            duration_ms=rag_ms,
            status="ok",
        )
        prioritas = [gap["skill"]] if kandidat else []
        layak = (c for c in kandidat if not revisi or c["jam"] <= batas)
        pilihan = min(layak, key=lambda c: (-c["skor"], c["level"] != "Beginner"), default=None)
        kursus = []
        if pilihan:
            ringkasan = {key: pilihan[key] for key in ("judul", "level", "jam", "skill", "url", "capaian")}
            kursus.append({**ringkasan, "skill_dituju": prioritas})

        total = sum(item["jam"] for item in kursus)
        if kursus and total <= batas:
            llm_start = time.perf_counter()
            jawaban = jawab_dari_katalog(kursus, profil["pertanyaan"])
            llm_ms = round((time.perf_counter() - llm_start) * 1000, 1)
            llm_bypassed = bool(jawaban and jawaban.get("status") == "bypassed")
            emit(
                "gateway_call",
                agent="Pencarian_Kursus_RAG",
                gateway="gw-qwen-llama",
                detail="Qwen dilewati (mode hemat gateway)" if llm_bypassed else f"Qwen jawab dari {kursus[0]['judul'][:40]}",
                duration_ms=llm_ms,
                status="bypassed" if llm_bypassed else "ok",
            )
        else:
            jawaban = None
        upaya = {"revisi": revisi, "jam": total, "batas": batas, "jumlah_kursus": len(kursus)}
        summary = f"{kursus[0]['judul']} ({total}/{batas} jam)" if kursus else "Tidak ada kursus cocok"
        emit(
            "node_end",
            agent="Pencarian_Kursus_RAG",
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            summary=summary,
            rag_ms=rag_ms,
        )
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [gap["skill"]] if gap and not kandidat else [],
            "kursus": kursus,
            "jawaban": jawaban,
            "upaya": [*state["upaya"], upaya],
            "jam_kursus_terpendek": min((c["jam"] for c in kandidat), default=None),
        }

    def roadmap_strategist(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Penyusun_Roadmap", label="Menyusun jadwal mingguan")
        profil = state["profil"]
        total = sum(kursus["jam"] for kursus in state["kursus"])
        batas = profil["jam"] * profil["minggu"]
        over = total > batas
        if over:
            revisi_berikut = state["revisi"] + 1
            if state["revisi"] < maks_revisi:
                emit(
                    "node_end",
                    agent="Penyusun_Roadmap",
                    duration_ms=round((time.perf_counter() - started) * 1000, 1),
                    summary=f"Durasi {total} jam melebihi batas {batas} jam",
                )
                return {"total_jam": total, "melebihi_batas": True, "revisi": revisi_berikut}
            emit(
                "node_end",
                agent="Penyusun_Roadmap",
                duration_ms=round((time.perf_counter() - started) * 1000, 1),
                summary=f"Batas revisi ({maks_revisi}x) tercapai, durasi {total}/{batas} jam",
            )
            return {
                "status_rencana": "waktu_kurang",
                "total_jam": total,
                "melebihi_batas": True,
                "jadwal": [],
                "kursus": [],
                "belum_dijadwalkan": list(state["prioritas"]),
            }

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
        emit(
            "node_end",
            agent="Penyusun_Roadmap",
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            summary=f"Status {status}, {len(jadwal)} minggu terjadwal",
        )
        return {
            "status_rencana": status,
            "total_jam": total,
            "melebihi_batas": False,
            "jadwal": jadwal,
            "belum_dijadwalkan": [skill for skill in state["prioritas"] if skill not in tercakup],
        }

    def route_roadmap(state: State):
        if state["melebihi_batas"] and not state.get("status_rencana") and state["revisi"] <= maks_revisi:
            emit(
                "edge_revisi",
                **{
                    "from": "Penyusun_Roadmap",
                    "to": "Pencarian_Kursus_RAG",
                    "revisi": state["revisi"],
                    "total_jam": state["total_jam"],
                    "batas": state["profil"]["jam"] * state["profil"]["minggu"],
                },
            )
            return "revisi"
        return "selesai"

    graph = StateGraph(State)
    graph.add_node("Pemetaan_Skill", skill_gap_analyzer)
    graph.add_node("Pencarian_Kursus_RAG", course_retriever)
    graph.add_node("Penyusun_Roadmap", roadmap_strategist)
    graph.add_edge(START, "Pemetaan_Skill")
    graph.add_edge("Pemetaan_Skill", "Pencarian_Kursus_RAG")
    graph.add_edge("Pencarian_Kursus_RAG", "Penyusun_Roadmap")
    graph.add_conditional_edges(
        "Penyusun_Roadmap",
        route_roadmap,
        {"revisi": "Pencarian_Kursus_RAG", "selesai": END},
    )
    return graph.compile()
