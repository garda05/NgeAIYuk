"""Graf LangGraph tujuh agen: satu Koordinator (supervisor) dan enam agen spesialis karier digital Indonesia.

Pola supervisor (hub-and-spoke): START -> Koordinator, Koordinator -> salah satu dari 6 agen pekerja atau END,
dan setiap pekerja selalu kembali melapor ke Koordinator. Seluruh fakta gaji (IDR), keterampilan teknis, adopsi AI,
ulasan pengalaman kerja, dan penalaran karier dibaca 100% murni dari CSV Kaggle Indonesia (tanpa tautan eksternal).

Enam agen pekerja di bawah Koordinator:
1. Pemetaan_Karier      : Petakan target karier/skill ke 480 profil CSV Indonesia & urutkan prioritas skill gap.
2. Pencarian_Profil_RAG : Retrieval vektor FAISS + BGE & seleksi LLM (Groq / cadangan Qwen lokal) atas profil nyata CSV.
3. Analis_Pasar_Gaji    : Hitung kuartil gaji Rupiah, skala perusahaan, kota, model kerja, & cek kecocokan jenjang awal.
4. Analis_Dampak_AI     : Hitung tingkat adopsi AI harian, premi keahlian AI terhadap gaji, kepuasan, & risiko karier.
5. Validasi_Data        : Verifikasi 5 fakta baris CSV (record_id, posisi, gaji IDR, tool utama, & kutipan ulasan).
6. Penyusun_Strategi    : Evaluasi beban jam persiapan mingguan, susun tahapan aksi, & tangga jenjang karier CSV.
"""

from pathlib import Path
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from katalog import (
    KatalogKursus,
    MIN_KURSUS_ACUAN,
    SELISIH_BUKTI_LEMAH,
    bahasa_kursus,
    baris_katalog,
    bukti_capaian,
    canonical_peran,
    canonical_skill,
    daftar_skill,
    estimasi_jam_persiapan,
    kalimat_capaian,
    label_peran_resmi,
    level_standar,
    metadata_dari_baris,
    peringkat_skill_peran,
    ringkasan_dampak_ai,
    ringkasan_pasar_karier,
    tampil_skill,
)

MAKS_REVISI = 1
MAKS_GANTI_SKILL = 1
MAKS_TOLAK_MUTU = 1
MAKS_LANGKAH = 24
JUMLAH_OPSI_LLM = 3

KOORDINATOR = "Koordinator"
PEKERJA = (
    "Pemetaan_Karier",
    "Pencarian_Profil_RAG",
    "Analis_Pasar_Gaji",
    "Analis_Dampak_AI",
    "Validasi_Data",
    "Penyusun_Strategi",
)
NAMA_AGEN = {
    "Koordinator": "Koordinator",
    "Pemetaan_Karier": "Pemetaan Karier",
    "Pencarian_Profil_RAG": "Pencari Profil",
    "Analis_Pasar_Gaji": "Analis Pasar & Gaji",
    "Analis_Dampak_AI": "Analis Alat AI",
    "Validasi_Data": "Pemeriksa Data",
    "Penyusun_Strategi": "Penyusun Rencana",
    "selesai": "Selesai",
}
PERINTAH = {
    "petakan_skill": "Petakan target karier dan prioritas skill",
    "cari_kursus": "Cari profil praktisi acuan paling relevan",
    "analisis_pasar": "Hitung kisaran gaji dan struktur pasar kerja",
    "analisis_ai": "Lihat penggunaan alat AI dan kenyamanan kerja",
    "periksa_mutu": "Pastikan detail profil sudah sesuai data asli",
    "susun_jadwal": "Cek beban jam belajar dan susun jadwal mingguan",
    "nilai_waktu": "Cek kecukupan waktu belajar yang tersedia",
    "cari_level_pemula": "Cari profil jenjang pemula yang lebih sesuai",
    "cari_lebih_singkat": "Cari profil dengan waktu persiapan lebih singkat",
    "cari_pengganti": "Cari profil pengganti yang sesuai data asli",
    "ganti_skill": "Pindah ke skill prioritas berikutnya",
    "tutup": "Tutup alur dan kirim rencana karier lengkap",
}
ALASAN_CARI = {
    "cari_kursus": "awal",
    "cari_lebih_singkat": "durasi",
    "cari_level_pemula": "jenjang",
    "cari_pengganti": "mutu",
}


class Profil(TypedDict, total=False):
    jurusan: str
    preferensi: str
    target: str
    skill: list[str]
    jam: int
    minggu: int
    pertanyaan: str
    model_kerja: str


class State(TypedDict, total=False):
    profil: Profil
    # Koordinator
    langkah: int
    keputusan: list[dict]
    berikutnya: str
    perintah: str
    revisi: int
    ganti_skill: int
    tolak_mutu: int
    wajib_pemula: bool
    ditolak: list[str]
    # Pemetaan_Karier
    peran_resmi: str
    skill_gap: list[dict]
    kandidat_skill: list[dict]
    skill_ke: int
    skill_pembanding: dict | None
    draft_tujuan: str
    catatan_tujuan: str
    bukti_tujuan: list[dict]
    # Pencarian_Profil_RAG
    prioritas: list[str]
    di_luar_katalog: list[str]
    kursus: list[dict]
    profil_rujukan: list[dict]
    kandidat_kursus: list[dict]
    upaya: list[dict]
    jam_kursus_terpendek: int | None
    jawaban: dict | None
    bukti_relevansi: dict | None
    # Analis_Pasar_Gaji & Analis_Dampak_AI
    analisis_gaji: dict | None
    analisis_ai: dict | None
    # Validasi_Data
    validasi: dict | None
    # Penyusun_Strategi
    total_jam: int
    status_rencana: str
    melebihi_batas: bool
    belum_dijadwalkan: list[str]
    jadwal: list[list[dict]]
    tahapan_strategi: list[dict]
    minggu_cadangan: int
    # Laporan pekerja
    alasan: str
    jalur: list[str]


def urutan_pilihan(item: dict):
    """Utamakan profil yang punya bukti kalimat langsung dan skor kemiripan BGE tertinggi."""
    return (item["bukti"] is None, -item["skor"], item["level"] != "Beginner")


def hasil_kosong(state, status, **lain):
    return {
        "status_rencana": status,
        "kursus": [],
        "profil_rujukan": [],
        "jadwal": [],
        "tahapan_strategi": [],
        "jawaban": None,
        "bukti_relevansi": None,
        "analisis_gaji": state.get("analisis_gaji"),
        "analisis_ai": state.get("analisis_ai"),
        "total_jam": 0,
        "melebihi_batas": False,
        "prioritas": state.get("prioritas", []),
        "belum_dijadwalkan": [],
        "di_luar_katalog": state.get("di_luar_katalog", []),
        "jam_kursus_terpendek": state.get("jam_kursus_terpendek"),
        "validasi": None,
        **lain,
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

    def selesai_node(agent, started, summary, **laporan):
        emit(
            "node_end",
            agent=agent,
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            summary=summary,
            **laporan,
        )

    def lapor(state, agen, alasan):
        return [*state["jalur"], f"{agen}:{alasan}"]

    # ------------------------------------------------------------------ Koordinator (Supervisor 7 Agen)

    def bisa_ganti_skill(state):
        return (
            state["profil"]["preferensi"] == "karier"
            and state["ganti_skill"] < MAKS_GANTI_SKILL
            and state["skill_ke"] + 1 < len(state.get("kandidat_skill") or [])
        )

    def keputusan_waktu_habis(state, sebab):
        if bisa_ganti_skill(state):
            berikut = state["kandidat_skill"][state["skill_ke"] + 1]["label"]
            return (
                "Pemetaan_Karier",
                "ganti_skill",
                f"{sebab} Pindah ke skill karier berikutnya: {berikut}.",
                {
                    "ganti_skill": state["ganti_skill"] + 1,
                    "revisi": 0,
                    "tolak_mutu": 0,
                    "wajib_pemula": False,
                    "ditolak": [],
                },
            )
        status = "waktu_kurang" if state.get("prioritas") else "belum_tersedia"
        total = state.get("total_jam", 0)
        batas = state["profil"]["jam"] * state["profil"]["minggu"]
        return (
            "selesai",
            "tutup",
            f"{sebab} Alur ditutup dengan status {status}.",
            hasil_kosong(
                state,
                status,
                total_jam=total,
                melebihi_batas=total > batas,
                belum_dijadwalkan=list(state.get("prioritas", [])),
            ),
        )

    def putuskan(state):
        jalur = state.get("jalur") or []
        if not jalur:
            return (
                "Pemetaan_Karier",
                "petakan_skill",
                "Profil diterima. Tim mulai bekerja berurutan: Pemetaan Karier, Pencari Profil, Analis Gaji, Analis Alat AI, Pemeriksa Data, lalu Penyusun Rencana.",
                {
                    "langkah": 0,
                    "keputusan": [],
                    "jalur": [],
                    "upaya": [],
                    "revisi": 0,
                    "ganti_skill": 0,
                    "tolak_mutu": 0,
                    "wajib_pemula": False,
                    "ditolak": [],
                    "validasi": None,
                    "analisis_gaji": None,
                    "analisis_ai": None,
                },
            )
        if state["langkah"] >= MAKS_LANGKAH:
            status = state.get("status_rencana") or "belum_tersedia"
            return (
                "selesai",
                "tutup",
                f"Batas {MAKS_LANGKAH} langkah tercapai, alur dihentikan.",
                {} if state.get("status_rencana") else hasil_kosong(state, status),
            )

        agen, alasan = jalur[-1].split(":", 1)
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        skill = state["skill_gap"][0]["label"] if state.get("skill_gap") else "-"

        if agen == "Pemetaan_Karier":
            if alasan in ("cocok", "bukti_lemah", "ganti_skill"):
                catatan = " (selisih frekuensi tipis, tetap diproses)" if alasan == "bukti_lemah" else ""
                return "Pencarian_Profil_RAG", "cari_kursus", f"Skill {skill} ditemukan di data survei Indonesia{catatan}.", {}
            sebab = (
                "Seluruh skill utama pada karier ini sudah tercantum di profilmu."
                if alasan == "sudah_dikuasai"
                else "Karier atau skill tersebut belum tercakup di data survei katalog."
            )
            return "selesai", "tutup", f"{sebab} Alur ditutup tanpa rekomendasi.", {}

        if agen == "Pencarian_Profil_RAG":
            if alasan == "ada":
                judul = state["kursus"][0]["judul"]
                return "Analis_Pasar_Gaji", "analisis_pasar", f"Profil acuan '{judul}' dianalisis struktur gaji & jenjangnya.", {}
            return "Penyusun_Strategi", "nilai_waktu", "Tidak ada profil kandidat; Strategi mengevaluasi batas waktu.", {}

        if agen == "Analis_Pasar_Gaji":
            if alasan == "jenjang_tinggi" and state["revisi"] < maks_revisi:
                url = state["kursus"][0]["url"]
                return (
                    "Pencarian_Profil_RAG",
                    "cari_level_pemula",
                    f"Profil awal berjenjang Mid-Level dan melebihi {batas} jam; beralih ke tolok ukur Junior / Entry-Level.",
                    {
                        "revisi": state["revisi"] + 1,
                        "wajib_pemula": True,
                        "ditolak": [*state["ditolak"], url],
                    },
                )
            return "Analis_Dampak_AI", "analisis_ai", "Kisaran gaji siap; lanjut cek penggunaan alat bantu AI.", {}

        if agen == "Analis_Dampak_AI":
            return "Validasi_Data", "periksa_mutu", "Ringkasan penggunaan alat AI siap; periksa kesesuaian data profil.", {}

        if agen == "Validasi_Data":
            validasi = state["validasi"]
            if alasan == "lolos":
                return (
                    "Penyusun_Strategi",
                    "susun_jadwal",
                    f"Pemeriksaan data sesuai ({validasi['kepercayaan']}); susun rencana belajar mingguan.",
                    {},
                )
            if state["tolak_mutu"] < MAKS_TOLAK_MUTU:
                url = state["kursus"][0]["url"]
                return (
                    "Pencarian_Profil_RAG",
                    "cari_pengganti",
                    "Detail profil belum sesuai data asli; meminta kandidat pengganti.",
                    {"tolak_mutu": state["tolak_mutu"] + 1, "ditolak": [*state["ditolak"], url]},
                )
            return "Penyusun_Strategi", "susun_jadwal", "Batas pencarian ulang habis; lanjut susun rencana dengan catatan.", {}

        if agen == "Penyusun_Strategi":
            total = state["total_jam"]
            if alasan == "muat":
                return "selesai", "tutup", f"Strategi karier & jadwal persiapan siap ({total}/{batas} jam).", {}
            if alasan == "terlalu_panjang" and state["revisi"] < maks_revisi:
                return (
                    "Pencarian_Profil_RAG",
                    "cari_lebih_singkat",
                    f"Beban persiapan {total} jam melebihi waktu luang {batas} jam. Revisi {state['revisi'] + 1} dari {maks_revisi}.",
                    {
                        "revisi": state["revisi"] + 1,
                        "ditolak": [*state["ditolak"], *(k["url"] for k in state["kursus"])],
                    },
                )
            sebab = (
                f"Beban persiapan {total} jam melebihi {batas} jam dan jatah revisi habis."
                if alasan == "terlalu_panjang"
                else f"Tidak ada tolok ukur persiapan {skill} yang muat dalam {batas} jam."
            )
            return keputusan_waktu_habis(state, sebab)

        return "selesai", "tutup", f"Laporan tidak dikenal: {jalur[-1]}.", {}

    def koordinator(state: State):
        started = time.perf_counter()
        jalur = state.get("jalur") or []
        laporan = jalur[-1] if jalur else None
        if laporan:
            agen, alasan = laporan.split(":", 1)
            label = f"Menilai laporan {NAMA_AGEN[agen]}: {alasan.replace('_', ' ')}"
        else:
            label = "Membaca target pengguna dan membagi tugas ke tim"
        emit("node_start", agent=KOORDINATOR, label=label)

        tujuan, perintah, alasan_keputusan, pembaruan = putuskan(state)
        langkah = pembaruan.get("langkah", state.get("langkah", 0)) + (tujuan != "selesai")
        sebelumnya = pembaruan.get("keputusan", state.get("keputusan", []))
        catatan = {
            "nomor": len(sebelumnya) + 1,
            "laporan": laporan or "profil baru",
            "ke": tujuan,
            "perintah": perintah,
            "alasan": alasan_keputusan,
        }
        keputusan = [*sebelumnya, catatan]
        asal = laporan.split(":", 1)[0] if laporan else "__start__"
        urutan = {"__start__": -1, **{nama: i for i, nama in enumerate(PEKERJA)}}
        jenis = (
            "selesai" if tujuan == "selesai"
            else "mulai" if asal == "__start__"
            else "ulang" if urutan[tujuan] <= urutan[asal]
            else "maju"
        )
        nilai = {**state, **pembaruan}
        anggaran = {
            "revisi": [nilai.get("revisi", 0), maks_revisi],
            "mutu": [nilai.get("tolak_mutu", 0), MAKS_TOLAK_MUTU],
            "skill": [nilai.get("ganti_skill", 0), MAKS_GANTI_SKILL],
            "langkah": [langkah, MAKS_LANGKAH],
        }
        catatan["anggaran"] = anggaran
        emit(
            "dispatch",
            **{
                "from": asal,
                "to": tujuan,
                "perintah": perintah,
                "label": PERINTAH[perintah],
                "keterangan": alasan_keputusan,
                "langkah": langkah,
                "kind": jenis,
                "nomor": catatan["nomor"],
                "laporan": catatan["laporan"],
                "anggaran": anggaran,
            },
        )
        selesai_node(KOORDINATOR, started, f"{NAMA_AGEN[tujuan]}: {PERINTAH[perintah]}")
        return {**pembaruan, "langkah": langkah, "keputusan": keputusan, "berikutnya": tujuan, "perintah": perintah}

    # ------------------------------------------------------------------ 1. Pemetaan_Karier

    def ganti_skill_berikutnya(state, started):
        ke = state["skill_ke"] + 1
        gap = state["kandidat_skill"][ke]
        sebelumnya = state["skill_gap"][0]["label"]
        catatan = (
            f"Waktu persiapan untuk {sebelumnya} tidak mencukupi, sehingga fokus dialihkan ke skill karier "
            f"berikutnya di pasar kerja Indonesia: {gap['label']} ({gap['jumlah_kursus']} dari {gap['total_kursus']} profil acuan)."
        )
        draft = state["draft_tujuan"].replace(f"Mulai dari {sebelumnya}.", f"Mulai dari {gap['label']}.")
        selesai_node(
            "Pemetaan_Karier",
            started,
            f"Ganti skill: {gap['label']}",
            alasan="ganti_skill",
            info={"skill": gap["label"], "skill_lama": sebelumnya, "catatan": catatan},
        )
        return {
            "skill_gap": [gap],
            "skill_ke": ke,
            "catatan_tujuan": catatan,
            "draft_tujuan": draft,
            "kursus": [],
            "profil_rujukan": [],
            "alasan": "ganti_skill",
            "jalur": lapor(state, "Pemetaan_Karier", "ganti_skill"),
        }

    def pemetaan_karier_node(state: State):
        started = time.perf_counter()
        ganti = state.get("perintah") == "ganti_skill"
        emit(
            "node_start",
            agent="Pemetaan_Karier",
            label="Beralih ke skill prioritas berikutnya" if ganti else "Memetakan karier & skill pasar kerja Indonesia",
            revisi=int(ganti),
        )
        if ganti:
            return ganti_skill_berikutnya(state, started)

        profil = state["profil"]
        target = profil["target"]
        waktu = f"{profil['jam']} jam/minggu selama {profil['minggu']} minggu"
        sudah_dikuasai = {canonical_skill(s) for s in profil["skill"]}
        gw_start = time.perf_counter()
        awal = {"skill_ke": 0, "skill_pembanding": None, "kandidat_skill": [], "peran_resmi": ""}

        if profil["preferensi"] == "skill":
            skill = canonical_skill(target)
            kandidat = indeks().cari(skill) if skill in daftar_skill() else ()
            emit(
                "gateway_call",
                agent="Pemetaan_Karier",
                gateway="gw-catalog-csv",
                detail=f"Cek skill '{skill}' pada data Indonesia ({len(kandidat)} profil)",
                duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
                status="ok",
            )
            peran_dominan = kandidat[0]["posisi"] if kandidat else ""
            awal["peran_resmi"] = peran_dominan
            draft = f"Menguasai {tampil_skill(skill)} untuk karier teknologi di Indonesia dengan alokasi {waktu}."
            gaps = [{"skill": skill, "label": tampil_skill(skill), "jumlah_kursus": len(kandidat), "total_kursus": None}]
            bukti = [
                {
                    "judul": item["judul"],
                    "url": item["url"],
                    "atribut": "tool utama",
                    "istilah": item["tool_utama"],
                }
                for item in kandidat[:3]
            ]
            alasan = "cocok" if kandidat else "tidak_didukung"
            catatan = "" if kandidat else "Data survei belum memuat keterampilan teknis tersebut."
        else:
            peran_canon = canonical_peran(target)
            peran_label = label_peran_resmi(peran_canon)
            awal["peran_resmi"] = peran_label
            acuan = indeks().cari_peran(target)
            emit(
                "gateway_call",
                agent="Pemetaan_Karier",
                gateway="gw-catalog-csv",
                detail=f"Cari profil karier '{peran_label}' ({len(acuan)} profil)",
                duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
                status="ok",
            )
            peringkat = peringkat_skill_peran(acuan, sudah_dikuasai)
            gaps = peringkat[:1]
            bukti = [{"judul": item["judul"], "url": item["url"], **item["bukti"]} for item in acuan[:3]]
            draft = f"Menyiapkan jalur masuk karier {peran_label} di Indonesia dengan waktu {waktu}."
            awal["kandidat_skill"] = peringkat

            if len(acuan) < MIN_KURSUS_ACUAN:
                alasan = "tidak_didukung"
                catatan = (
                    f"Data survei hanya memuat {len(acuan)} profil yang berkaitan dengan '{target}' "
                    f"(minimal {MIN_KURSUS_ACUAN}). Pilih salah satu dari 12 karier digital Indonesia yang tersedia."
                )
                gaps = []
            elif not gaps:
                alasan = "sudah_dikuasai"
                catatan = "Seluruh skill utama untuk karier ini di data survei sudah tercantum di profilmu."
            else:
                utama = gaps[0]
                draft += f" Mulai dari {utama['label']}."
                kedua = peringkat[1] if len(peringkat) > 1 else None
                catatan = (
                    f"{utama['label']} menjadi tool utama pada {utama['jumlah_kursus']} dari {utama['total_kursus']} "
                    f"profil acuan {peran_label} ({utama['jumlah_beginner']} pada jenjang Junior / Entry-Level)."
                )
                alasan = "cocok"
                if kedua and utama["skor"] - kedua["skor"] <= SELISIH_BUKTI_LEMAH:
                    alasan = "bukti_lemah"
                    awal["skill_pembanding"] = kedua
                    catatan += f" Catatan: {kedua['label']} memiliki porsi pemakaian hampir setara ({kedua['jumlah_kursus']} profil)."

        selesai_node(
            "Pemetaan_Karier",
            started,
            f"{gaps[0]['label']} ({alasan})" if gaps else f"Tidak didukung ({alasan})",
            alasan=alasan,
            info={"skill": gaps[0]["label"] if gaps else None, "catatan": catatan, "jumlah_acuan": len(bukti)},
        )
        hasil = {
            **awal,
            "skill_gap": gaps,
            "draft_tujuan": draft,
            "catatan_tujuan": catatan,
            "bukti_tujuan": bukti,
            "alasan": alasan,
            "jalur": lapor(state, "Pemetaan_Karier", alasan),
        }
        if alasan in ("tidak_didukung", "sudah_dikuasai"):
            status = "skill_sudah_dikuasai" if alasan == "sudah_dikuasai" else "belum_tersedia"
            luar = [gaps[0]["skill"]] if gaps and profil["preferensi"] == "skill" else []
            hasil.update(hasil_kosong(state, status, di_luar_katalog=luar))
        return hasil

    # ------------------------------------------------------------------ 2. Pencarian_Profil_RAG

    def pencarian_profil_node(state: State):
        started = time.perf_counter()
        perintah = state.get("perintah", "cari_kursus")
        revisi = state["revisi"]
        emit(
            "node_start",
            agent="Pencarian_Profil_RAG",
            label="Mencari profil praktisi Indonesia yang relevan" if perintah == "cari_kursus" else PERINTAH[perintah],
            revisi=int(perintah != "cari_kursus"),
        )
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        peran = profil["target"] if profil["preferensi"] == "karier" else ""
        gap = next(iter(state["skill_gap"]), None)

        rag_start = time.perf_counter()
        semua = indeks().cari(gap["skill"], peran) if gap and gap["jumlah_kursus"] else ()
        rag_ms = round((time.perf_counter() - rag_start) * 1000, 1)
        emit(
            "gateway_call",
            agent="Pencarian_Profil_RAG",
            gateway="gw-faiss-bge",
            detail=f"Mencocokkan profil '{gap['label'] if gap else '-'}' ({len(semua)} kandidat)",
            duration_ms=rag_ms,
            status="ok",
        )

        kandidat = sorted(
            (
                {**c, "bukti": bukti_capaian(c, gap["skill"]), "bahasa": bahasa_kursus(c)}
                for c in semua
                if c["url"] not in state["ditolak"]
            ),
            key=urutan_pilihan,
        )
        muat = [c for c in kandidat if c["jam"] <= batas]
        if state.get("wajib_pemula"):
            pemula_muat = [c for c in muat if c["level"] == "Beginner"]
            muat_dipilih = pemula_muat or muat
        else:
            muat_dipilih = muat

        pilihan = (muat_dipilih if perintah != "cari_kursus" else kandidat)[:1]
        prioritas = [gap["skill"]] if semua else []

        jawaban, bukti, sumber, opsi, model = None, None, "bge", [], None
        if pilihan and pilihan[0]["jam"] <= batas:
            setara = [
                c for c in muat_dipilih
                if c is not pilihan[0] and (c["bukti"] is None) == (pilihan[0]["bukti"] is None)
            ]
            opsi = [pilihan[0], *setara][:JUMLAH_OPSI_LLM]
            opsi_llm = [
                {
                    **{k: c[k] for k in ("judul", "level", "jam", "skill", "url", "capaian")},
                    "skill_dituju": prioritas,
                }
                for c in opsi
            ]
            llm_start = time.perf_counter()
            jawaban = jawab_dari_katalog(opsi_llm, profil["pertanyaan"])
            llm_ms = round((time.perf_counter() - llm_start) * 1000, 1)
            dilewati = bool(jawaban and jawaban.get("status") == "bypassed")
            if jawaban and jawaban.get("status") == "ditemukan":
                pilihan = [opsi[jawaban["indeks_kursus"]]]
                sumber = "llm"
                model = jawaban.get("model") or "LLM"
            bukti_model = (jawaban or {}).get("bukti_model")
            if sumber == "llm" and bukti_model and bukti_model.get("kalimat"):
                bukti = {**bukti_model, "sumber": model, "terverifikasi": True}
            elif pilihan[0]["bukti"]:
                bukti = {**pilihan[0]["bukti"], "sumber": "pencocokan teks data", "terverifikasi": True}
            else:
                bukti = {"nomor": 0, "kalimat": "", "sumber": "-", "terverifikasi": False}

            nama_model = (jawaban or {}).get("model") or "Asisten AI"
            cadangan = "(cadangan" in nama_model
            emit(
                "gateway_call",
                agent="Pencarian_Profil_RAG",
                gateway="gw-qwen-llama",
                detail="Mode cepat (tanpa bantuan AI langsung)" if dilewati
                else f"Memilih profil: {pilihan[0]['judul'][:42]}",
                duration_ms=llm_ms,
                status="bypassed" if dilewati else "fallback" if cadangan else "ok",
                model=None if dilewati else nama_model,
            )
        elif pilihan and pilihan[0]["bukti"]:
            bukti = {**pilihan[0]["bukti"], "sumber": "pencocokan teks data", "terverifikasi": True}

        kursus = [
            {
                **{
                    k: c[k]
                    for k in (
                        "record_id", "judul", "posisi", "senioritas", "level", "jam",
                        "pengalaman_tahun", "gaji_bulanan_idr", "kompensasi_tahunan_idr",
                        "skala_perusahaan", "tipe_pendanaan", "lokasi", "model_kerja",
                        "adopsi_ai", "premi_ai", "durasi_cari_kerja_bulan", "skor_kepuasan",
                        "skor_stres", "risiko_attrition", "indeks_stabilitas", "dampak_tech_winter",
                        "kategori", "tool_utama", "skill", "url", "ulasan", "penalaran",
                        "capaian", "skor", "bahasa",
                    )
                },
                "skill_dituju": prioritas,
            }
            for c in pilihan
        ]

        # Simpan hingga 3 profil praktisi nyata dari CSV untuk ditampilkan berdampingan di UI
        rujukan_sumber = [pilihan[0], *[c for c in (muat_dipilih or kandidat) if not pilihan or c["url"] != pilihan[0]["url"]]] if pilihan else []
        profil_rujukan = [
            {
                "record_id": c["record_id"],
                "judul": c["judul"],
                "posisi": c["posisi"],
                "senioritas": c["senioritas"],
                "level": c["level"],
                "jam": c["jam"],
                "pengalaman_tahun": c["pengalaman_tahun"],
                "gaji_bulanan_idr": c["gaji_bulanan_idr"],
                "kompensasi_tahunan_idr": c["kompensasi_tahunan_idr"],
                "skala_perusahaan": c["skala_perusahaan"],
                "lokasi": c["lokasi"],
                "model_kerja": c["model_kerja"],
                "tool_utama": c["tool_utama"],
                "adopsi_ai": c["adopsi_ai"],
                "premi_ai": c["premi_ai"],
                "durasi_cari_kerja_bulan": c["durasi_cari_kerja_bulan"],
                "skor_kepuasan": c["skor_kepuasan"],
                "skor_stres": c["skor_stres"],
                "risiko_attrition": c["risiko_attrition"],
                "dampak_tech_winter": c["dampak_tech_winter"],
                "ulasan": c["ulasan"],
                "penalaran": c["penalaran"],
                "skor": round(c["skor"], 4),
            }
            for c in rujukan_sumber[:3]
        ]

        total = sum(item["jam"] for item in kursus)
        alasan = "ada" if kursus else "kosong"
        upaya = {
            "revisi": revisi,
            "alasan_cari": ALASAN_CARI.get(perintah, "awal"),
            "jam": total,
            "batas": batas,
            "jumlah_kursus": len(kursus),
            "jumlah_kandidat": len(kandidat),
            "jumlah_muat": len(muat),
            "sumber_pilihan": sumber,
            "jumlah_opsi": len(opsi),
            "model": model,
            "skill": gap["skill"] if gap else None,
            "kandidat": [
                {
                    "record_id": c["record_id"],
                    "judul": c["judul"],
                    "url": c["url"],
                    "posisi": c["posisi"],
                    "senioritas": c["senioritas"],
                    "level": c["level"],
                    "jam": c["jam"],
                    "gaji_bulanan_idr": c["gaji_bulanan_idr"],
                    "skala_perusahaan": c["skala_perusahaan"],
                    "lokasi": c["lokasi"],
                    "model_kerja": c["model_kerja"],
                    "tool_utama": c["tool_utama"],
                    "adopsi_ai": c["adopsi_ai"],
                    "ulasan": c["ulasan"],
                    "penalaran": c["penalaran"],
                    "skor": round(c["skor"], 4),
                    "bukti_capaian": c["bukti"] is not None,
                    "bahasa": c["bahasa"],
                }
                for c in kandidat
            ],
        }
        summary = f"{kursus[0]['judul']} ({total}/{batas} jam)" if kursus else "Tidak ada profil cocok"
        emit(
            "node_end",
            agent="Pencarian_Profil_RAG",
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            summary=summary,
            rag_ms=rag_ms,
            alasan=alasan,
            info={
                "jam": total,
                "batas": batas,
                "jumlah_kandidat": len(kandidat),
                "jumlah_muat": len(muat),
                "model": model,
                "cadangan": bool(model and "(cadangan" in model),
                "alasan_cari": upaya["alasan_cari"],
            },
        )
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [gap["skill"]] if gap and not semua else [],
            "kursus": kursus,
            "profil_rujukan": profil_rujukan,
            "kandidat_kursus": [
                {"judul": c["judul"], "url": c["url"], "jam": c["jam"], "level": c["level"], "bahasa": c["bahasa"]}
                for c in kandidat
            ],
            "jawaban": jawaban,
            "bukti_relevansi": bukti,
            "validasi": None,
            "alasan": alasan,
            "jalur": lapor(state, "Pencarian_Profil_RAG", alasan),
            "upaya": [*state["upaya"], upaya],
            "jam_kursus_terpendek": min((c["jam"] for c in semua), default=None),
        }

    # ------------------------------------------------------------------ 3. Analis_Pasar_Gaji

    def analis_pasar_node(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Analis_Pasar_Gaji", label="Menghitung kisaran gaji dan kecocokan jenjang")
        kursus = state["kursus"][0]
        gap = state["skill_gap"][0]
        batas = state["profil"]["jam"] * state["profil"]["minggu"]
        peran_target = state.get("peran_resmi") or kursus["posisi"]

        gw_start = time.perf_counter()
        pasar = ringkasan_pasar_karier(
            posisi_target=peran_target if state["profil"]["preferensi"] == "karier" else "",
            skill_target=gap["skill"] if state["profil"]["preferensi"] == "skill" else "",
        )
        emit(
            "gateway_call",
            agent="Analis_Pasar_Gaji",
            gateway="gw-catalog-csv",
            detail=f"Ringkasan gaji '{peran_target}' ({pasar['jumlah_sampel']} profil)",
            duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
            status="ok",
        )

        ada_pemula_muat = any(
            c["level"] == "Beginner" and c["jam"] <= batas and c["url"] != kursus["url"]
            for c in state.get("kandidat_kursus") or []
        )
        if kursus["level"] != "Beginner" and kursus["jam"] > batas and ada_pemula_muat and not state.get("wajib_pemula"):
            alasan = "jenjang_tinggi"
            ringkas = f"Profil {kursus['senioritas']} ({kursus['jam']}j > {batas}j); ada tolok ukur Junior yang muat"
        else:
            alasan = "pasar_siap"
            med_jt = round(pasar["median_gaji_bulanan_idr"] / 1_000_000, 1)
            ringkas = f"Median Rp {med_jt} jt/bln dari {pasar['jumlah_sampel']} profil Indonesia"

        selesai_node(
            "Analis_Pasar_Gaji",
            started,
            ringkas,
            alasan=alasan,
            info={
                "median_gaji_idr": pasar["median_gaji_bulanan_idr"],
                "jumlah_sampel": pasar["jumlah_sampel"],
                "senioritas": kursus["senioritas"],
                "jam": kursus["jam"],
                "batas": batas,
            },
        )
        return {
            "analisis_gaji": pasar,
            "alasan": alasan,
            "jalur": lapor(state, "Analis_Pasar_Gaji", alasan),
        }

    # ------------------------------------------------------------------ 4. Analis_Dampak_AI

    def analis_ai_node(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Analis_Dampak_AI", label="Menganalisis penggunaan alat bantu AI & kenyamanan kerja")
        kursus = state["kursus"][0]
        gap = state["skill_gap"][0]
        peran_target = state.get("peran_resmi") or kursus["posisi"]

        gw_start = time.perf_counter()
        dampak = ringkasan_dampak_ai(
            posisi_target=peran_target if state["profil"]["preferensi"] == "karier" else "",
            skill_target=gap["skill"] if state["profil"]["preferensi"] == "skill" else "",
        )
        emit(
            "gateway_call",
            agent="Analis_Dampak_AI",
            gateway="gw-catalog-csv",
            detail=f"Ringkasan alat AI & kepuasan karier ({dampak['persen_adopsi_ai_aktif']}% aktif)",
            duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
            status="ok",
        )

        ringkas = (
            f"Pemakai alat AI aktif {dampak['persen_adopsi_ai_aktif']}%, "
            f"skor nilai tambah {dampak['rata_premi_keahlian_ai']}"
        )
        selesai_node(
            "Analis_Dampak_AI",
            started,
            ringkas,
            alasan="dampak_siap",
            info={
                "persen_adopsi_ai": dampak["persen_adopsi_ai_aktif"],
                "premi_ai": dampak["rata_premi_keahlian_ai"],
                "kepuasan": dampak["rata_kepuasan_karir"],
            },
        )
        return {
            "analisis_ai": dampak,
            "alasan": "dampak_siap",
            "jalur": lapor(state, "Analis_Dampak_AI", "dampak_siap"),
        }

    # ------------------------------------------------------------------ 5. Validasi_Data

    baris_csv = {}

    def validasi_data_node(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Validasi_Data", label="Memeriksa kesesuaian gaji, tool, dan ulasan profil")
        kursus = state["kursus"][0]
        gap = state["skill_gap"][0]

        gw_start = time.perf_counter()
        if not baris_csv:
            baris_csv.update({row["record_id"]: row for row in baris_katalog()})
        baris = baris_csv.get(kursus["url"])
        emit(
            "gateway_call",
            agent="Validasi_Data",
            gateway="gw-catalog-csv",
            detail="Cek kesesuaian profil acuan pada data utama",
            duration_ms=round((time.perf_counter() - gw_start) * 1000, 1),
            status="ok" if baris else "error",
        )

        meta_asli = metadata_dari_baris(baris) if baris else None
        data_cocok = bool(meta_asli) and (
            meta_asli["posisi"],
            meta_asli["gaji_bulanan_idr"],
            meta_asli["jam"],
            meta_asli["level"],
        ) == (
            kursus["posisi"],
            kursus["gaji_bulanan_idr"],
            kursus["jam"],
            kursus["level"],
        )
        skill_cocok = gap["skill"] in {canonical_skill(s) for s in kursus["skill"]}
        level_cocok = kursus["level"] in ("Beginner", "Intermediate")
        bukti = state.get("bukti_relevansi") or {}
        berbukti = bool(bukti.get("terverifikasi"))
        atribut_lengkap = bool(kursus.get("gaji_bulanan_idr") and kursus.get("ulasan") and kursus.get("lokasi"))

        cek = [
            {
                "nama": "Kesesuaian data utama",
                "lolos": data_cocok,
                "keterangan": f"Posisi dan gaji Rp {kursus['gaji_bulanan_idr']:,} sesuai data asli."
                if data_cocok else "Detail profil tidak cocok dengan data asli.",
            },
            {
                "nama": "Kesesuaian skill",
                "lolos": skill_cocok,
                "keterangan": f"Tool utama profil adalah {gap['label']}."
                if skill_cocok else f"Tool utama profil tidak memuat {gap['label']}.",
            },
            {
                "nama": "Jenjang persiapan",
                "lolos": level_cocok,
                "keterangan": f"Jenjang {kursus['senioritas']} ({kursus['level']}).",
            },
            {
                "nama": "Kutipan pengalaman",
                "lolos": berbukti,
                "keterangan": f"Kutipan #{bukti.get('nomor', 1)} terkonfirmasi dari ulasan praktisi."
                if berbukti else "Ulasan praktisi terlampir tanpa penyebutan kata kunci khusus.",
            },
            {
                "nama": "Kelengkapan data Indonesia",
                "lolos": atribut_lengkap,
                "keterangan": f"Lokasi {kursus.get('lokasi', '-')}, {kursus.get('model_kerja', '-')}, Bahasa Indonesia.",
            },
        ]

        alasan = "lolos" if (data_cocok and skill_cocok and level_cocok and atribut_lengkap) else "tidak_valid"
        kepercayaan = "rendah" if alasan != "lolos" else ("tinggi" if berbukti else "sedang")
        validasi = {
            "status": alasan,
            "kepercayaan": kepercayaan,
            "bahasa": "Indonesia",
            "kursus": kursus["judul"],
            "cek": cek,
        }
        selesai_node(
            "Validasi_Data",
            started,
            f"{sum(c['lolos'] for c in cek)}/{len(cek)} pemeriksaan data lolos, keyakinan {kepercayaan}",
            alasan=alasan,
            info={
                "kepercayaan": kepercayaan,
                "bahasa": "Indonesia",
                "kursus": kursus["judul"],
                "gagal": [c["nama"] for c in cek if not c["lolos"]],
            },
        )
        return {"validasi": validasi, "alasan": alasan, "jalur": lapor(state, "Validasi_Data", alasan)}

    # ------------------------------------------------------------------ 6. Penyusun_Strategi

    def penyusun_strategi_node(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Penyusun_Strategi", label="Menyusun rencana persiapan mingguan & strategi karier")
        profil = state["profil"]
        total = sum(k["jam"] for k in state["kursus"])
        batas = profil["jam"] * profil["minggu"]
        terpendek = state.get("jam_kursus_terpendek")

        if not state["kursus"] or total > batas:
            if state["kursus"] and (terpendek is None or terpendek <= batas):
                alasan = "terlalu_panjang"
            elif state["kursus"] or terpendek is not None:
                alasan = "tidak_ada_yang_muat"
            else:
                alasan = "kosong"
            ringkas = (
                f"Estimasi persiapan {total} jam melebihi waktu luang {batas} jam"
                if alasan == "terlalu_panjang"
                else f"Waktu luang belum mencukupi ({alasan})"
            )
            selesai_node(
                "Penyusun_Strategi",
                started,
                ringkas,
                alasan=alasan,
                info={
                    "total_jam": total,
                    "batas": batas,
                    "terpendek": terpendek,
                    "jam": profil["jam"],
                    "minggu": profil["minggu"],
                },
            )
            return {
                "total_jam": total,
                "melebihi_batas": total > batas,
                "alasan": alasan,
                "jalur": lapor(state, "Penyusun_Strategi", alasan),
            }

        utama = state["kursus"][0]
        pasar = state.get("analisis_gaji") or {}
        dampak_ai = state.get("analisis_ai") or {}
        top_skala = ", ".join(s["skala_perusahaan"] for s in (pasar.get("top_skala_perusahaan") or [])[:2]) or utama["skala_perusahaan"]
        top_kota = ", ".join(l["lokasi"] for l in (pasar.get("top_lokasi") or [])[:2]) or utama["lokasi"]

        tahapan_strategi = [
            {
                "tahap": 1,
                "judul": f"Fondasi Teknis {utama['tool_utama']} untuk {utama['posisi']}",
                "fokus": (
                    f"Kuasai penggunaan praktis {utama['tool_utama']} sesuai standar jenjang {utama['senioritas']} "
                    f"di Indonesia."
                ),
            },
            {
                "tahap": 2,
                "judul": f"Integrasi Workflow AI ({dampak_ai.get('persen_adopsi_ai_aktif', 80)}% Praktisi Aktif Memakai AI)",
                "fokus": (
                    f"Biasakan memakai alat bantu AI secara produktif (pola '{utama['adopsi_ai']}') untuk menaikkan "
                    f"daya saing dan indeks premi keahlian AI ({utama['premi_ai']})."
                ),
            },
            {
                "tahap": 3,
                "judul": f"Studi Kasus Portofolio Berstandar {utama['skala_perusahaan']}",
                "fokus": (
                    f"Bangun 1 proyek portofolio terukur menggunakan {utama['tool_utama']} yang menjawab kebutuhan "
                    f"nyata di sektor {top_skala}."
                ),
            },
            {
                "tahap": 4,
                "judul": f"Persiapan Melamar & Negosiasi Gaji (Rata-rata Cari Kerja ~{pasar.get('rata_pencarian_kerja_bulan', utama['durasi_cari_kerja_bulan'])} Bulan)",
                "fokus": (
                    f"Targetkan lowongan {utama['posisi']} ({utama['model_kerja']}) di {top_kota} dengan acuan "
                    f"median gaji awal Rp {pasar.get('median_gaji_junior_idr', utama['gaji_bulanan_idr']):,}/bulan."
                ),
            },
        ]

        jadwal, ruang = [], 0
        for item in state["kursus"]:
            sisa = item["jam"]
            while sisa:
                if ruang == 0:
                    jadwal.append([])
                    ruang = profil["jam"]
                alokasi = min(ruang, sisa)
                tahap_idx = min(len(tahapan_strategi) - 1, (len(jadwal) - 1) * len(tahapan_strategi) // max(1, (item["jam"] + profil["jam"] - 1) // profil["jam"]))
                jadwal[-1].append({
                    "kursus": tahapan_strategi[tahap_idx]["judul"],
                    "fokus": tahapan_strategi[tahap_idx]["fokus"],
                    "jam": alokasi,
                })
                ruang -= alokasi
                sisa -= alokasi

        selesai_node(
            "Penyusun_Strategi",
            started,
            f"Siap, {len(jadwal)} minggu persiapan ({total}/{batas} jam), {profil['minggu'] - len(jadwal)} minggu cadangan",
            alasan="muat",
            info={"total_jam": total, "batas": batas, "jam": profil["jam"], "minggu": profil["minggu"]},
        )
        return {
            "status_rencana": "siap",
            "total_jam": total,
            "melebihi_batas": False,
            "jadwal": jadwal,
            "tahapan_strategi": tahapan_strategi,
            "minggu_cadangan": profil["minggu"] - len(jadwal),
            "belum_dijadwalkan": [],
            "alasan": "muat",
            "jalur": lapor(state, "Penyusun_Strategi", "muat"),
        }

    # ------------------------------------------------------------------ Kompilasi Graf 7 Agen

    graph = StateGraph(State)
    graph.add_node(KOORDINATOR, koordinator)
    graph.add_node("Pemetaan_Karier", pemetaan_karier_node)
    graph.add_node("Pencarian_Profil_RAG", pencarian_profil_node)
    graph.add_node("Analis_Pasar_Gaji", analis_pasar_node)
    graph.add_node("Analis_Dampak_AI", analis_ai_node)
    graph.add_node("Validasi_Data", validasi_data_node)
    graph.add_node("Penyusun_Strategi", penyusun_strategi_node)
    graph.add_edge(START, KOORDINATOR)
    graph.add_conditional_edges(
        KOORDINATOR,
        lambda state: state["berikutnya"],
        {**{nama: nama for nama in PEKERJA}, "selesai": END},
    )
    for nama in PEKERJA:
        graph.add_edge(nama, KOORDINATOR)

    return graph.compile().with_config(recursion_limit=2 * MAKS_LANGKAH + 5)
