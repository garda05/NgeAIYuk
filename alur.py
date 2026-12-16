"""Graf LangGraph lima agen: satu Koordinator (supervisor) dan empat agen pekerja.

Keputusan satu kalimat: di antara kursus yang punya tag skill S, berlevel Beginner atau Intermediate, dan total
jamnya <= jam per minggu x jumlah minggu (mode peran: hanya kursus acuan peran itu), pilih yang urutan relevansinya
tertinggi. Urutannya: kursus yang capaian belajarnya terbukti menyebut skill, lalu level Beginner, lalu skor kemiripan
BGE. LLM (Groq, atau Qwen lokal sebagai cadangan) hanya memilih di antara kandidat yang sama relevannya dengan
kandidat teratas.

Pola supervisor (hub-and-spoke): START -> Koordinator, Koordinator -> salah satu pekerja atau END, dan setiap pekerja
kembali ke Koordinator. Pekerja hanya melaporkan fakta lewat `alasan` dan `jalur`; Koordinator yang memutuskan langkah
berikutnya, memberi perintah, dan memegang semua anggaran (revisi durasi, pemeriksaan ulang mutu, ganti skill,
jumlah langkah). Setiap keputusannya dicatat di `keputusan`.

Tabel kebijakan Koordinator (laporan pekerja -> langkah berikutnya):
- (profil baru)                      -> Pemetaan_Skill
- Pemetaan_Skill: cocok / bukti_lemah / ganti_skill -> Pencarian_Kursus_RAG; tidak_didukung / sudah_dikuasai -> selesai
- Pencarian_Kursus_RAG: ada -> Validasi_Kursus; kosong -> Penyusun_Roadmap (menilai waktu)
- Validasi_Kursus: lolos -> Penyusun_Roadmap; bahasa_lain / tidak_valid -> Pencarian (pengganti) bila anggaran ada
- Penyusun_Roadmap: muat -> selesai; terlalu_panjang -> Pencarian (lebih singkat) bila anggaran revisi ada;
  tidak_ada_yang_muat / kosong -> mode peran: Pemetaan_Skill (skill berikutnya), selain itu selesai.
"""

from pathlib import Path
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from katalog import (KatalogKursus, MIN_KURSUS_ACUAN, SELISIH_BUKTI_LEMAH, bahasa_kursus, baris_katalog,
                     bukti_capaian, canonical_skill, daftar_skill, peringkat_skill_peran, tampil_skill)

MAKS_REVISI = 1
MAKS_GANTI_SKILL = 1
MAKS_TOLAK_MUTU = 1
MAKS_LANGKAH = 20
JUMLAH_OPSI_LLM = 3

KOORDINATOR = "Koordinator"
PEKERJA = ("Pemetaan_Skill", "Pencarian_Kursus_RAG", "Validasi_Kursus", "Penyusun_Roadmap")
NAMA_AGEN = {"Koordinator": "Koordinator", "Pemetaan_Skill": "Pemetaan Skill",
             "Pencarian_Kursus_RAG": "Pencarian Kursus RAG", "Validasi_Kursus": "Validasi Kursus",
             "Penyusun_Roadmap": "Penyusun Roadmap", "selesai": "Selesai"}
PERINTAH = {
    "petakan_skill": "Petakan skill prioritas dari profil",
    "cari_kursus": "Cari kursus paling relevan",
    "periksa_mutu": "Periksa mutu kursus usulan",
    "susun_jadwal": "Cek waktu belajar dan susun jadwal",
    "nilai_waktu": "Nilai waktu belajar tanpa kursus usulan",
    "cari_lebih_singkat": "Cari kursus lain yang muat di waktu belajar",
    "cari_pengganti_bahasa": "Cari pengganti berbahasa Inggris",
    "cari_pengganti": "Cari pengganti yang lolos pemeriksaan",
    "ganti_skill": "Pindah ke skill berikutnya",
    "tutup": "Tutup alur dan kirim hasil",
}
ALASAN_CARI = {"cari_kursus": "awal", "cari_lebih_singkat": "durasi", "cari_pengganti_bahasa": "bahasa",
               "cari_pengganti": "mutu"}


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
    # Koordinator
    langkah: int
    keputusan: list[dict]
    berikutnya: str
    perintah: str
    revisi: int
    ganti_skill: int
    tolak_mutu: int
    wajib_inggris: bool
    ditolak: list[str]
    # Pemetaan_Skill
    skill_gap: list[dict]
    kandidat_skill: list[dict]
    skill_ke: int
    skill_pembanding: dict | None
    draft_tujuan: str
    catatan_tujuan: str
    bukti_tujuan: list[dict]
    # Pencarian_Kursus_RAG
    prioritas: list[str]
    di_luar_katalog: list[str]
    kursus: list[dict]
    kandidat_kursus: list[dict]
    upaya: list[dict]
    jam_kursus_terpendek: int | None
    jawaban: dict | None
    bukti_relevansi: dict | None
    # Validasi_Kursus
    validasi: dict | None
    # Penyusun_Roadmap
    total_jam: int
    status_rencana: str
    melebihi_batas: bool
    belum_dijadwalkan: list[str]
    jadwal: list[list[dict]]
    minggu_cadangan: int
    # Laporan pekerja yang dibaca Koordinator
    alasan: str
    jalur: list[str]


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
        "jam_kursus_terpendek": state.get("jam_kursus_terpendek"), "validasi": None, **lain,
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

    def lapor(state, agen, alasan):
        return [*state["jalur"], f"{agen}:{alasan}"]

    # ------------------------------------------------------------------ Koordinator (supervisor)

    def bisa_ganti_skill(state):
        return (state["profil"]["preferensi"] == "karier" and state["ganti_skill"] < MAKS_GANTI_SKILL
                and state["skill_ke"] + 1 < len(state.get("kandidat_skill") or []))

    def keputusan_waktu_habis(state, sebab):
        """Tidak ada kursus yang muat: pindah skill (mode peran) atau tutup dengan status waktu_kurang."""
        if bisa_ganti_skill(state):
            berikut = state["kandidat_skill"][state["skill_ke"] + 1]["label"]
            return ("Pemetaan_Skill", "ganti_skill", f"{sebab} Coba skill berikutnya: {berikut}.",
                    {"ganti_skill": state["ganti_skill"] + 1, "revisi": 0, "tolak_mutu": 0, "wajib_inggris": False,
                     "ditolak": []})
        status = "waktu_kurang" if state.get("prioritas") else "belum_tersedia"
        total = state.get("total_jam", 0)
        batas = state["profil"]["jam"] * state["profil"]["minggu"]
        return ("selesai", "tutup", f"{sebab} Alur ditutup dengan status {status}.",
                hasil_kosong(state, status, total_jam=total, melebihi_batas=total > batas,
                             belum_dijadwalkan=list(state.get("prioritas", []))))

    def putuskan(state):
        """Kebijakan Koordinator: baca laporan terakhir pekerja, kembalikan (tujuan, perintah, alasan, pembaruan)."""
        jalur = state.get("jalur") or []
        if not jalur:
            return ("Pemetaan_Skill", "petakan_skill",
                    "Profil masuk. Rencana kerja: Pemetaan, Pencarian, Validasi, lalu Roadmap.",
                    {"langkah": 0, "keputusan": [], "jalur": [], "upaya": [], "revisi": 0, "ganti_skill": 0,
                     "tolak_mutu": 0, "wajib_inggris": False, "ditolak": [], "validasi": None})
        if state["langkah"] >= MAKS_LANGKAH:
            status = state.get("status_rencana") or "belum_tersedia"
            return ("selesai", "tutup", f"Batas {MAKS_LANGKAH} langkah tercapai, alur dihentikan.",
                    {} if state.get("status_rencana") else hasil_kosong(state, status))

        agen, alasan = jalur[-1].split(":", 1)
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        skill = state["skill_gap"][0]["label"] if state.get("skill_gap") else "-"

        if agen == "Pemetaan_Skill":
            if alasan in ("cocok", "bukti_lemah", "ganti_skill"):
                catatan = " (bukti lemah, tetap dicoba)" if alasan == "bukti_lemah" else ""
                return "Pencarian_Kursus_RAG", "cari_kursus", f"Skill {skill} didukung katalog{catatan}.", {}
            sebab = ("Semua skill acuan sudah ada di profil." if alasan == "sudah_dikuasai"
                     else "Target belum didukung katalog.")
            return "selesai", "tutup", f"{sebab} Alur ditutup tanpa rekomendasi.", {}

        if agen == "Pencarian_Kursus_RAG":
            if alasan == "ada":
                judul = state["kursus"][0]["judul"]
                return "Validasi_Kursus", "periksa_mutu", f"Usulan '{judul}' diperiksa dulu sebelum dijadwalkan.", {}
            return "Penyusun_Roadmap", "nilai_waktu", "Tidak ada usulan kursus; Roadmap menilai waktu belajar.", {}

        if agen == "Validasi_Kursus":
            validasi = state["validasi"]
            if alasan == "lolos":
                return ("Penyusun_Roadmap", "susun_jadwal",
                        f"Lolos pemeriksaan mutu (kepercayaan {validasi['kepercayaan']}).", {})
            if state["tolak_mutu"] < MAKS_TOLAK_MUTU:
                url = state["kursus"][0]["url"]
                bahasa = alasan == "bahasa_lain"
                sebab = (f"Kursus berbahasa {validasi['bahasa']}, padahal ada alternatif berbahasa Inggris yang muat."
                         if bahasa else "Kursus tidak lolos pemeriksaan data katalog.")
                return ("Pencarian_Kursus_RAG", "cari_pengganti_bahasa" if bahasa else "cari_pengganti", sebab,
                        {"tolak_mutu": state["tolak_mutu"] + 1, "ditolak": [*state["ditolak"], url],
                         "wajib_inggris": state["wajib_inggris"] or bahasa})
            return ("Penyusun_Roadmap", "susun_jadwal",
                    "Batas pemeriksaan ulang habis; usulan diteruskan dengan catatan mutu.", {})

        if agen == "Penyusun_Roadmap":
            total = state["total_jam"]
            if alasan == "muat":
                return "selesai", "tutup", f"Kursus muat ({total}/{batas} jam) dan jadwal siap.", {}
            if alasan == "terlalu_panjang" and state["revisi"] < maks_revisi:
                return ("Pencarian_Kursus_RAG", "cari_lebih_singkat",
                        f"{total} jam melebihi batas {batas} jam. Revisi {state['revisi'] + 1} dari {maks_revisi}.",
                        {"revisi": state["revisi"] + 1,
                         "ditolak": [*state["ditolak"], *(k["url"] for k in state["kursus"])]})
            if alasan == "terlalu_panjang":
                sebab = f"{total} jam melebihi batas {batas} jam dan batas revisi habis."
            else:
                sebab = f"Tidak ada kursus {skill} yang muat dalam {batas} jam."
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
            label = "Membaca profil dan menyusun rencana kerja"
        emit("node_start", agent=KOORDINATOR, label=label)

        tujuan, perintah, alasan_keputusan, pembaruan = putuskan(state)
        # `langkah` menghitung tugas yang dikirim ke pekerja (dibatasi MAKS_LANGKAH); log mencatat semua keputusan.
        langkah = pembaruan.get("langkah", state.get("langkah", 0)) + (tujuan != "selesai")
        sebelumnya = pembaruan.get("keputusan", state.get("keputusan", []))
        catatan = {"nomor": len(sebelumnya) + 1, "laporan": laporan or "profil baru", "ke": tujuan,
                   "perintah": perintah, "alasan": alasan_keputusan}
        keputusan = [*sebelumnya, catatan]
        asal = laporan.split(":", 1)[0] if laporan else "__start__"
        urutan = {"__start__": -1, **{nama: i for i, nama in enumerate(PEKERJA)}}
        jenis = ("selesai" if tujuan == "selesai" else "mulai" if asal == "__start__"
                 else "ulang" if urutan[tujuan] <= urutan[asal] else "maju")
        nilai = {**state, **pembaruan}
        anggaran = {"revisi": [nilai.get("revisi", 0), maks_revisi],
                    "mutu": [nilai.get("tolak_mutu", 0), MAKS_TOLAK_MUTU],
                    "skill": [nilai.get("ganti_skill", 0), MAKS_GANTI_SKILL],
                    "langkah": [langkah, MAKS_LANGKAH]}
        catatan["anggaran"] = anggaran
        emit("dispatch", **{"from": asal, "to": tujuan, "perintah": perintah, "label": PERINTAH[perintah],
                            "keterangan": alasan_keputusan, "langkah": langkah, "kind": jenis,
                            "nomor": catatan["nomor"], "laporan": catatan["laporan"], "anggaran": anggaran})
        selesai_node(KOORDINATOR, started, f"{NAMA_AGEN[tujuan]}: {PERINTAH[perintah]}")
        return {**pembaruan, "langkah": langkah, "keputusan": keputusan, "berikutnya": tujuan, "perintah": perintah}

    # ------------------------------------------------------------------ Pemetaan_Skill

    def ganti_skill_berikutnya(state, started):
        """Perintah ganti_skill dari Koordinator: ambil skill berikutnya dari peringkat mode peran."""
        ke = state["skill_ke"] + 1
        gap = state["kandidat_skill"][ke]
        sebelumnya = state["skill_gap"][0]["label"]
        catatan = (f"Tidak ada kursus {sebelumnya} yang muat dalam waktumu, jadi alur pindah ke skill berikutnya "
                   f"dari kursus acuan: {gap['label']} (muncul di {gap['jumlah_kursus']} dari {gap['total_kursus']}).")
        # Draft tujuan ikut menyebut skill baru agar tidak bertentangan dengan rekomendasi.
        draft = state["draft_tujuan"].replace(f"Mulai dari {sebelumnya}.", f"Mulai dari {gap['label']}.")
        selesai_node("Pemetaan_Skill", started, f"Ganti skill: {gap['label']}")
        return {"skill_gap": [gap], "skill_ke": ke, "catatan_tujuan": catatan, "draft_tujuan": draft,
                "kursus": [], "alasan": "ganti_skill", "jalur": lapor(state, "Pemetaan_Skill", "ganti_skill")}

    def skill_gap_analyzer(state: State):
        started = time.perf_counter()
        ganti = state.get("perintah") == "ganti_skill"
        emit("node_start", agent="Pemetaan_Skill",
             label="Pindah ke skill berikutnya" if ganti else "Memetakan skill prioritas", revisi=int(ganti))
        if ganti:
            return ganti_skill_berikutnya(state, started)

        profil = state["profil"]
        target = profil["target"]
        waktu = f"{profil['jam']} jam per minggu selama {profil['minggu']} minggu"
        sudah_dikuasai = {canonical_skill(s) for s in profil["skill"]}
        gw_start = time.perf_counter()
        awal = {"skill_ke": 0, "skill_pembanding": None, "kandidat_skill": []}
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
                 "alasan": alasan, "jalur": lapor(state, "Pemetaan_Skill", alasan)}
        if alasan in ("tidak_didukung", "sudah_dikuasai"):
            status = "skill_sudah_dikuasai" if alasan == "sudah_dikuasai" else "belum_tersedia"
            luar = [gaps[0]["skill"]] if gaps and profil["preferensi"] == "skill" else []
            hasil.update(hasil_kosong(state, status, di_luar_katalog=luar))
        return hasil

    # ------------------------------------------------------------------ Pencarian_Kursus_RAG

    def course_retriever(state: State):
        started = time.perf_counter()
        perintah = state.get("perintah", "cari_kursus")
        revisi = state["revisi"]
        emit("node_start", agent="Pencarian_Kursus_RAG",
             label="Mencari kursus dengan FAISS dan LLM" if perintah == "cari_kursus" else PERINTAH[perintah],
             revisi=int(perintah != "cari_kursus"))
        profil = state["profil"]
        batas = profil["jam"] * profil["minggu"]
        peran = profil["target"] if profil["preferensi"] == "karier" else ""
        gap = next(iter(state["skill_gap"]), None)
        rag_start = time.perf_counter()
        semua = indeks().cari(gap["skill"], peran) if gap and gap["jumlah_kursus"] else ()
        rag_ms = round((time.perf_counter() - rag_start) * 1000, 1)
        emit("gateway_call", agent="Pencarian_Kursus_RAG", gateway="gw-faiss-bge",
             detail=f"FAISS cari '{gap['skill'] if gap else '-'}' ({len(semua)} kandidat)", duration_ms=rag_ms, status="ok")
        kandidat = sorted(({**c, "bukti": bukti_capaian(c, gap["skill"]), "bahasa": bahasa_kursus(c)}
                           for c in semua if c["url"] not in state["ditolak"]), key=urutan_pilihan)
        muat = [c for c in kandidat if c["jam"] <= batas]
        # Perintah dari Koordinator setelah Validasi menolak kursus non-Inggris.
        muat_dipilih = [c for c in muat if c["bahasa"] == "Inggris"] if state["wajib_inggris"] else muat
        # Pencarian awal mengusulkan kursus terbaik apa pun durasinya; Roadmap yang memeriksa waktu.
        pilihan = (muat_dipilih if perintah != "cari_kursus" else kandidat)[:1]
        prioritas = [gap["skill"]] if semua else []

        jawaban, bukti, sumber, opsi, model = None, None, "bge", [], None
        if pilihan and pilihan[0]["jam"] <= batas:
            # LLM hanya memilih di antara kandidat yang sama relevannya dengan kandidat teratas
            # (sama-sama punya atau tidak punya bukti capaian), jadi kriteria utama tidak bisa dilanggar.
            setara = [c for c in muat_dipilih
                      if c is not pilihan[0] and (c["bukti"] is None) == (pilihan[0]["bukti"] is None)]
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
        elif pilihan and pilihan[0]["bukti"]:
            # Usulan awal yang melebihi waktu tidak dikirim ke LLM, tetapi buktinya tetap dibawa untuk Validasi.
            bukti = {**pilihan[0]["bukti"], "sumber": "pencocokan teks", "terverifikasi": True}

        kursus =[{**{k: c[k] for k in ("judul", "level", "jam", "skill", "url", "capaian", "skor", "bahasa")},
                   "skill_dituju": prioritas} for c in pilihan]
        total = sum(item["jam"] for item in kursus)
        alasan = "ada" if kursus else "kosong"
        upaya = {"revisi": revisi, "alasan_cari": ALASAN_CARI.get(perintah, "awal"), "jam": total, "batas": batas,
                 "jumlah_kursus": len(kursus), "jumlah_kandidat": len(kandidat), "jumlah_muat": len(muat),
                 "sumber_pilihan": sumber, "jumlah_opsi": len(opsi), "model": model,
                 "skill": gap["skill"] if gap else None,
                 "kandidat": [{"judul": c["judul"], "level": c["level"], "jam": c["jam"], "skor": round(c["skor"], 4),
                               "bukti_capaian": c["bukti"] is not None, "bahasa": c["bahasa"]}
                              for c in kandidat]}
        summary = f"{kursus[0]['judul']} ({total}/{batas} jam)" if kursus else "Tidak ada kursus cocok"
        emit("node_end", agent="Pencarian_Kursus_RAG", duration_ms=round((time.perf_counter() - started) * 1000, 1),
             summary=summary, rag_ms=rag_ms)
        return {
            "prioritas": prioritas,
            "di_luar_katalog": [gap["skill"]] if gap and not semua else [],
            "kursus": kursus,
            "kandidat_kursus": [{"judul": c["judul"], "url": c["url"], "jam": c["jam"], "bahasa": c["bahasa"]}
                                for c in kandidat],
            "jawaban": jawaban,
            "bukti_relevansi": bukti,
            "validasi": None,
            "alasan": alasan,
            "jalur": lapor(state, "Pencarian_Kursus_RAG", alasan),
            "upaya": [*state["upaya"], upaya],
            "jam_kursus_terpendek": min((c["jam"] for c in semua), default=None),
        }

    # ------------------------------------------------------------------ Validasi_Kursus

    baris_csv = {}

    def quality_validator(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Validasi_Kursus", label="Memeriksa mutu kursus usulan")
        kursus = state["kursus"][0]
        gap = state["skill_gap"][0]
        batas = state["profil"]["jam"] * state["profil"]["minggu"]

        gw_start = time.perf_counter()
        if not baris_csv:
            baris_csv.update({row["course_url"]: row for row in baris_katalog()})
        baris = baris_csv.get(kursus["url"])
        emit("gateway_call", agent="Validasi_Kursus", gateway="gw-catalog-csv",
             detail=f"Cocokkan '{kursus['judul'][:40]}' dengan baris CSV",
             duration_ms=round((time.perf_counter() - gw_start) * 1000, 1), status="ok" if baris else "error")

        data_cocok = bool(baris) and (baris["title"], int(baris["duration_hours"]), baris["level"]) == (
            kursus["judul"], kursus["jam"], kursus["level"])
        skill_cocok = gap["skill"] in {canonical_skill(s) for s in kursus["skill"]}
        level_cocok = kursus["level"] in ("Beginner", "Intermediate")
        bukti = state.get("bukti_relevansi") or {}
        berbukti = bool(bukti.get("terverifikasi"))
        bahasa = kursus["bahasa"]
        alternatif = [c for c in state["kandidat_kursus"]
                      if c["bahasa"] == "Inggris" and c["jam"] <= batas and c["url"] != kursus["url"]]

        cek = [
            {"nama": "Data katalog", "lolos": data_cocok,
             "keterangan": "Judul, durasi, dan level sama dengan baris CSV." if data_cocok
             else "Detail kursus tidak sama dengan baris CSV."},
            {"nama": "Skill", "lolos": skill_cocok,
             "keterangan": f"Tag skill kursus memuat {gap['label']}." if skill_cocok
             else f"Tag skill kursus tidak memuat {gap['label']}."},
            {"nama": "Level", "lolos": level_cocok, "keterangan": f"Level {kursus['level']}."},
            {"nama": "Bukti capaian", "lolos": berbukti,
             "keterangan": f"Capaian #{bukti['nomor']} menyebut skill ({bukti['sumber']})." if berbukti
             else "Capaian belajar tidak menyebut skill secara langsung."},
            {"nama": "Bahasa", "lolos": bahasa == "Inggris",
             "keterangan": "Berbahasa Inggris." if bahasa == "Inggris"
             else f"Berbahasa {bahasa}; " + (f"ada {len(alternatif)} alternatif berbahasa Inggris yang muat."
                                             if alternatif else "tidak ada alternatif berbahasa Inggris yang muat.")},
        ]
        if not (data_cocok and skill_cocok and level_cocok):
            alasan = "tidak_valid"
        elif bahasa != "Inggris" and alternatif:
            alasan = "bahasa_lain"
        else:
            alasan = "lolos"
        if alasan != "lolos" or bahasa != "Inggris":
            kepercayaan = "rendah"
        else:
            kepercayaan = "tinggi" if berbukti else "sedang"
        validasi = {"status": alasan, "kepercayaan": kepercayaan, "bahasa": bahasa, "kursus": kursus["judul"],
                    "cek": cek}
        selesai_node("Validasi_Kursus", started,
                     f"{sum(c['lolos'] for c in cek)}/{len(cek)} cek lolos, kepercayaan {kepercayaan} ({alasan})")
        return {"validasi": validasi, "alasan": alasan, "jalur": lapor(state, "Validasi_Kursus", alasan)}

    # ------------------------------------------------------------------ Penyusun_Roadmap

    def roadmap_strategist(state: State):
        started = time.perf_counter()
        emit("node_start", agent="Penyusun_Roadmap", label="Memeriksa waktu dan menyusun jadwal")
        profil = state["profil"]
        total = sum(kursus["jam"] for kursus in state["kursus"])
        batas = profil["jam"] * profil["minggu"]
        terpendek = state.get("jam_kursus_terpendek")

        if not state["kursus"] or total > batas:
            if state["kursus"] and (terpendek is None or terpendek <= batas):
                alasan = "terlalu_panjang"
            elif state["kursus"] or terpendek is not None:
                alasan = "tidak_ada_yang_muat"
            else:
                alasan = "kosong"
            ringkas = (f"Durasi {total} jam melebihi batas {batas} jam" if alasan == "terlalu_panjang"
                       else f"Tidak ada kursus yang muat ({alasan})")
            selesai_node("Penyusun_Roadmap", started, ringkas)
            return {"total_jam": total, "melebihi_batas": total > batas, "alasan": alasan,
                    "jalur": lapor(state, "Penyusun_Roadmap", alasan)}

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
                "jalur": lapor(state, "Penyusun_Roadmap", "muat")}

    # ------------------------------------------------------------------ Graf

    graph = StateGraph(State)
    graph.add_node(KOORDINATOR, koordinator)
    graph.add_node("Pemetaan_Skill", skill_gap_analyzer)
    graph.add_node("Pencarian_Kursus_RAG", course_retriever)
    graph.add_node("Validasi_Kursus", quality_validator)
    graph.add_node("Penyusun_Roadmap", roadmap_strategist)
    graph.add_edge(START, KOORDINATOR)
    graph.add_conditional_edges(KOORDINATOR, lambda state: state["berikutnya"],
                                {**{nama: nama for nama in PEKERJA}, "selesai": END})
    for nama in PEKERJA:
        graph.add_edge(nama, KOORDINATOR)
    # Setiap langkah Koordinator memakai dua superstep LangGraph (Koordinator + pekerja).
    return graph.compile().with_config(recursion_limit=2 * MAKS_LANGKAH + 5)
