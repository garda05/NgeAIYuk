"""Simulasi otonom multi-putaran NgeAI Yuk: Agen Pengguna_Simulasi <-> Tim 7 Agen LangGraph.

Skrip ini menjalankan alur LangGraph secara otomatis penuh tanpa input manual lewat web.
Arsitekturnya bertingkat (hierarchical Multi-Agent System):
  1. Loop Luar (graf simulasi di file ini):
     START -> Pengguna_Simulasi -> Tim_7_Agen -> Evaluasi_Pengguna -> (ulang ke Pengguna_Simulasi | END)
  2. Loop Dalam (graf supervisor 7 agen di alur.py):
     START -> Koordinator -> 6 agen spesialis <-> Koordinator -> (revisi/ganti_skill/cari_pengganti | END)

Tiga mode utama:
  - persona  : (default) 5 skenario mahasiswa Indonesia dengan keluhan & revisi multi-putaran otomatis.
  - skenario : 8 kasus uji terarah + matriks cakupan cabang (membuktikan 100% loop dalam berjalan).
  - terus    : generator pengguna acak berbasis CSV yang terus berjalan otomatis (--jumlah N atau --tanpa-batas).

Contoh perintah:
  .\\.venv\\Scripts\\python.exe -X utf8 simulasi.py
  .\\.venv\\Scripts\\python.exe -X utf8 simulasi.py --mode skenario
  .\\.venv\\Scripts\\python.exe -X utf8 simulasi.py --mode terus --jumlah 6 --jeda 0.3
  .\\.venv\\Scripts\\python.exe -X utf8 simulasi.py --pakai-llm
  .\\.venv\\Scripts\\python.exe -X utf8 simulasi.py --graf
"""

from __future__ import annotations

import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import random
import time
from typing import Any, Callable, TypedDict
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from langgraph.graph import END, START, StateGraph

import alur
from alur import MAKS_LANGKAH, bangun_alur
from katalog import KatalogKursus, canonical_skill, daftar_peran, daftar_skill
from model_bahasa import GROQ_MODEL, GROQ_URL, baca_pengaturan, buat_model

BASE = Path(__file__).resolve().parent
CACHE = (
    Path(os.environ["NGEAI_CACHE_DIR"])
    if os.environ.get("NGEAI_CACHE_DIR")
    else Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
)
DEFAULT_LAPORAN = BASE / "eval" / "hasil_simulasi"
LOOP_DALAM = ("cari_level_pemula", "cari_lebih_singkat", "cari_pengganti", "ganti_skill")
CABANG_WAJIB = (
    "kontrol_lurus",
    "cari_level_pemula",
    "cari_lebih_singkat",
    "cari_pengganti",
    "ganti_skill",
    "waktu_kurang",
    "belum_tersedia",
    "sudah_dikuasai",
)


class StateSimulasi(TypedDict, total=False):
    persona: dict[str, Any]
    putaran: int
    maks_putaran: int
    profil_aktif: dict[str, Any]
    pesan_pengguna: str
    mutasi_terakhir: str
    sasaran_terpakai: list[str]
    aksi_terakhir: str
    hasil_terakhir: dict[str, Any]
    event_terakhir: list[dict[str, Any]]
    riwayat: list[dict[str, Any]]
    status_simulasi: str
    alasan_selesai: str


def _rupiah(nominal: int) -> str:
    return f"Rp {int(nominal or 0):,}".replace(",", ".")


def _stub_llm(kursus: list[dict], pertanyaan: str) -> dict:
    """Selektor deterministik cepat saat simulasi berjalan tanpa panggilan Groq."""
    pertama = kursus[0]
    return {
        "status": "ditemukan",
        "indeks_kursus": 0,
        "bukti_model": None,
        "kursus": pertama["judul"],
        "skill": pertama["skill_dituju"][0],
        "jam": pertama["jam"],
        "level": pertama["level"],
        "url": pertama["url"],
        "capaian": pertama["capaian"],
        "model": "FAISS + BGE (mode simulasi)",
    }


def _parafrasa_keluhan_groq(api_key: str, model: str, nama_persona: str, ringkasan_hasil: str, keluhan_dasar: str) -> str:
    """Opsional: susun ulang keluhan pengguna simulasi menjadi bahasa natural lewat Groq."""
    prompt = (
        f"Kamu adalah mahasiswa Indonesia bernama {nama_persona} yang sedang mencoba aplikasi karier.\n"
        f"Hasil sistem: {ringkasan_hasil}\n"
        f"Maksud keluhanmu: {keluhan_dasar}\n"
        "Tulis ulang maksud keluhan tersebut dalam 1 kalimat santai, jelas, Bahasa Indonesia. "
        "Jangan tambahkan angka atau fakta baru di luar yang tertulis."
    )
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.3,
        "max_completion_tokens": 120,
        "reasoning_effort": "low",
        "include_reasoning": False,
    }
    req = Request(
        GROQ_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "NgeAIYuk-Simulasi/1.0",
        },
    )
    try:
        with urlopen(req, timeout=15) as resp:
            data = json.load(resp)
        teks = (data["choices"][0]["message"]["content"] or "").strip().replace("\n", " ")
        return teks[:240] if teks else keluhan_dasar
    except (HTTPError, URLError, TimeoutError, OSError, KeyError, IndexError, TypeError, ValueError):
        return keluhan_dasar


class KatalogAnomali:
    """Pembungkus katalog khusus uji ketahanan Validasi_Data: merusak gaji satu record_id uji secara konsisten."""

    def __init__(self, dasar: KatalogKursus):
        self._dasar = dasar
        self._url_rusak: str | None = None

    def cari_peran(self, peran: str):
        return self._dasar.cari_peran(peran)

    def cari(self, skill: str, peran: str = ""):
        hasil = list(self._dasar.cari(skill, peran))
        if not hasil:
            return ()
        if self._url_rusak is None:
            self._url_rusak = hasil[0]["url"]
        return tuple(
            {**item, "gaji_bulanan_idr": 999_999_999, "skor": 9.99}
            if item["url"] == self._url_rusak
            else item
            for item in hasil
        )


def daftar_persona() -> list[dict[str, Any]]:
    """5 persona mahasiswa Indonesia yang memicu seluruh loop dalam & loop luar secara otomatis."""
    return [
        {
            "id": "p1_pivot_karier",
            "nama": "Raka",
            "latar": "Mahasiswa Sistem Informasi yang awalnya salah memilih karier di luar katalog.",
            "maks_putaran": 5,
            "profil_awal": {
                "jurusan": "Sistem Informasi",
                "preferensi": "karier",
                "target": "Pilot Helikopter",
                "skill": ["CSS3"],
                "jam": 4,
                "minggu": 4,
                "pertanyaan": "Karier mana yang cocok buat saya mulai dari nol?",
            },
            "keluhan_awal": "Saya ingin menjadi Pilot Helikopter dengan waktu 4 jam/minggu selama 4 minggu.",
            "target_alternatif": "UI/UX Designer",
            "peran_cadangan": "Product Manager",
            "sasaran": ["lewati_skill_pertama", "dalami_satu_skill"],
            "uji_anomali": False,
        },
        {
            "id": "p2_sibuk_praktikum",
            "nama": "Nadia",
            "latar": "Mahasiswa Teknik Informatika sibuk praktikum dengan waktu sangat sempit.",
            "maks_putaran": 5,
            "profil_awal": {
                "jurusan": "Teknik Informatika",
                "preferensi": "karier",
                "target": "Fullstack Engineer",
                "skill": [],
                "jam": 1,
                "minggu": 3,
                "pertanyaan": "Profil awal mana yang paling realistis untuk jadwal padat saya?",
            },
            "keluhan_awal": "Waktu saya cuma 1 jam/minggu selama 3 minggu untuk kejar Fullstack Engineer.",
            "target_alternatif": "Fullstack Engineer",
            "peran_cadangan": "Software Engineer Backend",
            "sasaran": ["dalami_satu_skill"],
            "uji_anomali": False,
        },
        {
            "id": "p3_revisi_durasi",
            "nama": "Bagas",
            "latar": "Fresh graduate yang menargetkan satu skill spesifik namun kuota waktunya kurang.",
            "maks_putaran": 4,
            "profil_awal": {
                "jurusan": "Ilmu Komputer",
                "preferensi": "skill",
                "target": "API OpenAPI Specs",
                "skill": [],
                "jam": 2,
                "minggu": 3,
                "pertanyaan": "Tolok ukur API OpenAPI Specs mana yang cocok untuk pemula?",
            },
            "keluhan_awal": "Saya mau cepat menguasai API OpenAPI Specs, tapi cuma punya 2 jam x 3 minggu.",
            "target_alternatif": "SQL",
            "peran_cadangan": "Software Engineer Backend",
            "sasaran": ["tanya_dampak_ai"],
            "uji_anomali": False,
        },
        {
            "id": "p4_sudah_paham_sql",
            "nama": "Sinta",
            "latar": "Mahasiswa Statistika yang sudah menguasai SQL dan mencari jalur Data Scientist.",
            "maks_putaran": 4,
            "profil_awal": {
                "jurusan": "Statistika",
                "preferensi": "karier",
                "target": "Data Scientist",
                "skill": ["SQL"],
                "jam": 3,
                "minggu": 4,
                "pertanyaan": "Skill lanjutan apa setelah SQL untuk menembus Data Scientist?",
            },
            "keluhan_awal": "Saya sudah biasa pakai SQL, tolong petakan langkah lanjut menuju Data Scientist.",
            "target_alternatif": "Data Scientist",
            "peran_cadangan": "Data Engineer",
            "sasaran": ["lewati_skill_pertama", "tanya_dampak_ai"],
            "uji_anomali": False,
        },
        {
            "id": "p5_uji_validasi_csv",
            "nama": "Damar",
            "latar": "Uji ketahanan otomatis: menyuntik data gaji palsu untuk memicu Pemeriksa Data.",
            "maks_putaran": 3,
            "profil_awal": {
                "jurusan": "Sistem Informasi",
                "preferensi": "skill",
                "target": "SQL",
                "skill": [],
                "jam": 6,
                "minggu": 4,
                "pertanyaan": "Berikan profil praktisi SQL dengan fakta gaji yang benar-benar terverifikasi CSV.",
            },
            "keluhan_awal": "Saya butuh acuan gaji SQL yang lolos verifikasi CSV tanpa angka karangan.",
            "target_alternatif": "SQL",
            "peran_cadangan": "Data Analyst",
            "sasaran": ["tanya_dampak_ai"],
            "uji_anomali": True,
        },
    ]


def buat_persona_acak(rng: random.Random, indeks: int) -> dict[str, Any]:
    """Bangun satu persona mahasiswa acak dari 12 karier & 23 skill nyata di katalog CSV."""
    nama_pool = [
        "Aldi", "Bima", "Citra", "Dina", "Eka", "Fajar", "Gita", "Hana",
        "Iqbal", "Kirana", "Luthfi", "Maya", "Naufal", "Putri", "Rendra", "Tia",
    ]
    jurusan_pool = [
        "Sistem Informasi", "Teknik Informatika", "Ilmu Komputer",
        "Statistika", "Desain Komunikasi Visual", "Manajemen Bisnis Digital",
    ]
    peran_list = [p["label"] for p in daftar_peran()]
    skill_list = [info["label"] for info in daftar_skill().values()]

    nama = nama_pool[(indeks - 1) % len(nama_pool)]
    jurusan = rng.choice(jurusan_pool)
    mode = rng.choice(("karier", "karier", "skill"))
    jam = rng.choice((1, 2, 3, 4))
    minggu = rng.choice((3, 4, 5))

    if rng.random() < 0.25:
        target = rng.choice(("Pilot Helikopter", "Menggambar", "Chef Restoran"))
        preferensi = "karier" if target != "Menggambar" else "skill"
    elif mode == "karier":
        target = rng.choice(peran_list)
        preferensi = "karier"
    else:
        target = rng.choice(skill_list)
        preferensi = "skill"

    skill_awal = rng.sample(skill_list, k=rng.choice((0, 1)))
    sasaran = []
    if preferensi == "karier" and rng.random() < 0.65:
        sasaran.append("lewati_skill_pertama")
    if preferensi == "karier" and rng.random() < 0.55:
        sasaran.append("dalami_satu_skill")
    if not sasaran or rng.random() < 0.5:
        sasaran.append("tanya_dampak_ai")

    return {
        "id": f"auto_{indeks:02d}_{nama.lower()}",
        "nama": f"{nama} #{indeks}",
        "latar": f"Persona otomatis ({jurusan}), mode {preferensi} '{target}' ({jam}j x {minggu}m).",
        "maks_putaran": 4,
        "profil_awal": {
            "jurusan": jurusan,
            "preferensi": preferensi,
            "target": target,
            "skill": skill_awal,
            "jam": jam,
            "minggu": minggu,
            "pertanyaan": f"Profil praktisi mana yang relevan untuk {target} di Indonesia?",
        },
        "keluhan_awal": f"Target awal saya {target} dengan waktu {jam} jam/minggu selama {minggu} minggu.",
        "target_alternatif": rng.choice(peran_list),
        "peran_cadangan": rng.choice(peran_list),
        "sasaran": sasaran,
        "uji_anomali": False,
    }


def _ringkas_loop_dalam(keputusan: list[dict]) -> list[str]:
    return [k["perintah"] for k in keputusan if k.get("perintah") in LOOP_DALAM]


def _ringkas_hasil_putaran(hasil: dict) -> str:
    status = hasil.get("status_rencana") or "kosong"
    if status == "siap" and hasil.get("kursus"):
        u = hasil["kursus"][0]
        return (
            f"status=siap, profil={u['record_id']} ({u['posisi']} {u['senioritas']}), "
            f"gaji={_rupiah(u['gaji_bulanan_idr'])}/bln, durasi={u['jam']} jam"
        )
    if status == "waktu_kurang":
        terpendek = hasil.get("jam_kursus_terpendek")
        return f"status=waktu_kurang, terpendek={terpendek} jam"
    return f"status={status}"


def _tindak_lanjut_otomatis(
    persona: dict[str, Any],
    profil: dict[str, Any],
    hasil: dict[str, Any],
    sasaran_terpakai: list[str],
) -> tuple[str | None, dict[str, Any] | None, str, str]:
    """Kembalikan (pesan_keluhan, profil_baru, sasaran_baru, kode_mutasi) atau (None, None, '', 'puas')."""
    status = hasil.get("status_rencana") or "belum_tersedia"
    jam = int(profil["jam"])
    minggu = int(profil["minggu"])
    batas = jam * minggu
    alternatif = persona.get("target_alternatif") or "UI/UX Designer"

    # 1. Input di luar katalog -> alihkan otomatis ke karier teknologi valid.
    if status == "belum_tersedia":
        target_baru = alternatif if profil["target"].casefold() != alternatif.casefold() else persona.get("peran_cadangan", "Data Scientist")
        profil_baru = {
            **profil,
            "preferensi": "karier",
            "target": target_baru,
            "pertanyaan": f"Profil praktisi mana yang cocok untuk mulai jalur {target_baru}?",
        }
        pesan = (
            f"Ternyata '{profil['target']}' belum ada di survei teknologi Indonesia. "
            f"Tolong alihkan rencana saya ke karier '{target_baru}' saja."
        )
        return pesan, profil_baru, "", f"ganti_target:{target_baru}"

    # 2. Seluruh skill utama sudah dikuasai -> pindah ke peran cadangan.
    if status == "skill_sudah_dikuasai":
        cadangan = persona.get("peran_cadangan") or "Data Engineer"
        profil_baru = {
            **profil,
            "preferensi": "karier",
            "target": cadangan,
            "pertanyaan": f"Skill lanjutan apa untuk transisi ke {cadangan}?",
        }
        pesan = (
            f"Semua skill utama '{profil['target']}' sudah ada di profil saya. "
            f"Saya mau lanjut mengeksplorasi jalur karier '{cadangan}'."
        )
        return pesan, profil_baru, "", f"naik_target:{cadangan}"

    # 3. Waktu belum cukup -> naikkan jam/minggu berdasarkan fakta jam_kursus_terpendek dari agen.
    if status == "waktu_kurang":
        terpendek = hasil.get("jam_kursus_terpendek") or (batas + 6)
        target_jam_total = max(int(terpendek), batas + 4)
        # Pilih kenaikan jam atau minggu yang masih masuk akal untuk mahasiswa sibuk.
        if profil["preferensi"] == "karier" and jam <= 2:
            jam_baru = 3
            minggu_baru = max(minggu, (target_jam_total + jam_baru - 1) // jam_baru)
        else:
            minggu_baru = max(minggu, 5)
            jam_baru = max(jam + 1, (target_jam_total + minggu_baru - 1) // minggu_baru)
        if jam_baru * minggu_baru <= batas:
            jam_baru = jam + 1
        profil_baru = {**profil, "jam": int(jam_baru), "minggu": int(minggu_baru)}
        pesan = (
            f"Kuota {jam} jam x {minggu} minggu ({batas} jam) ternyata belum cukup "
            f"(butuh minimal {terpendek} jam). Saya naikkan jadi {jam_baru} jam x {minggu_baru} minggu ({jam_baru * minggu_baru} jam)."
        )
        return pesan, profil_baru, "", f"tambah_waktu:{jam_baru}jx{minggu_baru}m"

    # 4. Hasil sudah siap -> jalankan keluhan lanjutan milik persona satu per satu.
    for kode in persona.get("sasaran") or []:
        if kode in sasaran_terpakai:
            continue

        if kode == "lewati_skill_pertama" and profil["preferensi"] == "karier" and hasil.get("skill_gap"):
            skill_awal = hasil["skill_gap"][0]["label"]
            skill_canon = canonical_skill(skill_awal)
            sudah = {canonical_skill(s) for s in profil["skill"]}
            if skill_canon not in sudah:
                skill_baru = [*profil["skill"], skill_awal]
                profil_baru = {
                    **profil,
                    "skill": skill_baru,
                    "pertanyaan": f"Kalau saya sudah bisa {skill_awal}, skill prioritas berikutnya apa untuk {profil['target']}?",
                }
                pesan = (
                    f"Skill '{skill_awal}' sudah pernah saya pelajari dasarnya di kampus. "
                    f"Tolong lewati dan susun ulang rencana ke skill prioritas berikutnya."
                )
                return pesan, profil_baru, kode, f"tambah_skill:{skill_awal}"

        if kode == "dalami_satu_skill" and profil["preferensi"] == "karier" and hasil.get("skill_gap"):
            skill_fokus = hasil["skill_gap"][0]["label"]
            profil_baru = {
                **profil,
                "preferensi": "skill",
                "target": skill_fokus,
                "pertanyaan": f"Profil praktisi {skill_fokus} mana yang paling relevan sebagai acuan portofolio?",
            }
            pesan = (
                f"Gambaran karier '{profil['target']}' sudah jelas. "
                f"Sekarang saya mau fokus mendalami 1 skill intinya saja: '{skill_fokus}'."
            )
            return pesan, profil_baru, kode, f"fokus_skill:{skill_fokus}"

        if kode == "tanya_dampak_ai":
            adopsi = (hasil.get("analisis_ai") or {}).get("persen_adopsi_ai_aktif", 0)
            profil_baru = {
                **profil,
                "pertanyaan": f"Bagaimana dampak AI (adopsi {adopsi}%) dan apakah profil acuan ini tetap aman untuk pemula?",
            }
            pesan = (
                f"Oke rencana dasarnya masuk akal, tapi tolong pastikan lagi bagaimana ketahanan terhadap AI "
                f"(adopsi tercatat {adopsi}%) untuk target '{profil['target']}'."
            )
            return pesan, profil_baru, kode, "cek_dampak_ai"

    return None, None, "", "puas"


def bangun_graf_simulasi(
    katalog: KatalogKursus,
    jawab_llm: Callable[[list[dict], str], dict],
    parafrasa_fn: Callable[[str, str, str], str] | None = None,
    on_putaran: Callable[[dict[str, Any]], None] | None = None,
    uji_anomali: bool = False,
):
    """Bangun graf LangGraph tingkat atas: Pengguna_Simulasi <-> Tim_7_Agen <-> Evaluasi_Pengguna."""
    katalog_aktif: Any = KatalogAnomali(katalog) if uji_anomali else katalog
    tim_events: list[dict[str, Any]] = []
    tim_7_agen = bangun_alur(CACHE, jawab_llm, on_event=tim_events.append, katalog=katalog_aktif)

    def node_pengguna(state: StateSimulasi):
        putaran = state.get("putaran", 0) + 1
        persona = state["persona"]
        if putaran == 1:
            profil = dict(persona["profil_awal"])
            profil["skill"] = list(profil.get("skill") or [])
            pesan = persona["keluhan_awal"]
            mutasi = "profil_awal"
        else:
            profil = state["profil_aktif"]
            pesan = state["pesan_pengguna"]
            mutasi = state.get("mutasi_terakhir") or "revisi_pengguna"
        return {
            "putaran": putaran,
            "profil_aktif": profil,
            "pesan_pengguna": pesan,
            "mutasi_terakhir": mutasi,
        }

    def node_tim_7_agen(state: StateSimulasi):
        tim_events.clear()
        mulai = time.perf_counter()
        hasil = tim_7_agen.invoke({"profil": state["profil_aktif"]})
        durasi_ms = round((time.perf_counter() - mulai) * 1000, 1)
        events = list(tim_events)
        urutan_pekerja = [e["agent"] for e in events if e["type"] == "node_start" and e["agent"] != "Koordinator"]
        loop_dalam = _ringkas_loop_dalam(hasil.get("keputusan") or [])
        entri = {
            "putaran": state["putaran"],
            "mutasi": state.get("mutasi_terakhir", "profil_awal"),
            "pesan_pengguna": state["pesan_pengguna"],
            "preferensi": state["profil_aktif"]["preferensi"],
            "target": state["profil_aktif"]["target"],
            "skill_dimiliki": list(state["profil_aktif"]["skill"]),
            "jam": state["profil_aktif"]["jam"],
            "minggu": state["profil_aktif"]["minggu"],
            "status_rencana": hasil.get("status_rencana") or "kosong",
            "skill_utama": hasil["skill_gap"][0]["label"] if hasil.get("skill_gap") else "-",
            "profil_acuan": hasil["kursus"][0]["record_id"] if hasil.get("kursus") else "-",
            "gaji_idr": hasil["kursus"][0]["gaji_bulanan_idr"] if hasil.get("kursus") else 0,
            "jam_persiapan": hasil["kursus"][0]["jam"] if hasil.get("kursus") else 0,
            "adopsi_ai_persen": (hasil.get("analisis_ai") or {}).get("persen_adopsi_ai_aktif", 0.0),
            "langkah_koordinator": hasil.get("langkah", 0),
            "urutan_agen": urutan_pekerja,
            "loop_dalam": loop_dalam,
            "validasi": (hasil.get("validasi") or {}).get("status") or "-",
            "durasi_ms": durasi_ms,
        }
        return {
            "hasil_terakhir": hasil,
            "event_terakhir": events,
            "riwayat": [*state.get("riwayat", []), entri],
        }

    def node_evaluasi(state: StateSimulasi):
        persona = state["persona"]
        putaran = state["putaran"]
        maks_putaran = state["maks_putaran"]
        hasil = state["hasil_terakhir"]
        riwayat = list(state["riwayat"])
        terpakai = list(state.get("sasaran_terpakai") or [])

        if putaran >= maks_putaran:
            riwayat[-1]["reaksi"] = "Batas putaran tercapai, simulasi berhenti aman."
            if on_putaran is not None:
                on_putaran(riwayat[-1])
            return {
                "riwayat": riwayat,
                "aksi_terakhir": "selesai",
                "status_simulasi": "batas_putaran",
                "alasan_selesai": f"Berhenti aman pada batas {maks_putaran} putaran.",
            }

        pesan, profil_baru, sasaran_baru, mutasi = _tindak_lanjut_otomatis(
            persona, state["profil_aktif"], hasil, terpakai
        )
        if pesan is None or profil_baru is None:
            riwayat[-1]["reaksi"] = "Sesuai! Seluruh kebutuhan contoh pengguna sudah terpenuhi."
            if on_putaran is not None:
                on_putaran(riwayat[-1])
            return {
                "riwayat": riwayat,
                "aksi_terakhir": "selesai",
                "status_simulasi": "puas",
                "alasan_selesai": "Seluruh sasaran persona terpenuhi.",
            }

        if parafrasa_fn is not None:
            pesan = parafrasa_fn(persona["nama"], _ringkas_hasil_putaran(hasil), pesan)

        if sasaran_baru:
            terpakai.append(sasaran_baru)
        riwayat[-1]["reaksi"] = pesan
        if on_putaran is not None:
            on_putaran(riwayat[-1])
        return {
            "profil_aktif": profil_baru,
            "pesan_pengguna": pesan,
            "mutasi_terakhir": mutasi,
            "sasaran_terpakai": terpakai,
            "riwayat": riwayat,
            "aksi_terakhir": "ulang",
        }

    graf = StateGraph(StateSimulasi)
    graf.add_node("Pengguna_Simulasi", node_pengguna)
    graf.add_node("Tim_7_Agen", node_tim_7_agen)
    graf.add_node("Evaluasi_Pengguna", node_evaluasi)
    graf.add_edge(START, "Pengguna_Simulasi")
    graf.add_edge("Pengguna_Simulasi", "Tim_7_Agen")
    graf.add_edge("Tim_7_Agen", "Evaluasi_Pengguna")
    graf.add_conditional_edges(
        "Evaluasi_Pengguna",
        lambda state: state["aksi_terakhir"],
        {"ulang": "Pengguna_Simulasi", "selesai": END},
    )
    return graf.compile().with_config(recursion_limit=30)


def cetak_mermaid_lengkap() -> str:
    """Cetak diagram Mermaid arsitektur bertingkat: Loop Luar (Simulasi) + Loop Dalam (7 Agen)."""
    return "\n".join([
        "flowchart TD",
        "    subgraph OUTER[\"Loop Luar: simulasi.py (Otonom Tanpa UI)\"]",
        "        START_O([START]) --> US[\"Pengguna_Simulasi<br/>(isi profil & keluhan otomatis)\"]",
        "        US --> T7[\"Tim_7_Agen<br/>(Graf Supervisor 7 Agen)\"]",
        "        T7 --> EV{\"Evaluasi_Pengguna<br/>(cek status, skill, waktu, AI)\"}",
        "        EV -- \"belum puas & putaran < maks\" --> US",
        "        EV -- \"puas / batas putaran\" --> END_O([END])",
        "    end",
        "    subgraph INNER[\"Loop Dalam: alur.py (Hub-and-Spoke 7 Agen)\"]",
        "        K{\"Koordinator\"} <--> A1[Pemetaan_Karier]",
        "        K <--> A2[Pencarian_Profil_RAG]",
        "        K <--> A3[Analis_Pasar_Gaji]",
        "        K <--> A4[Analis_Dampak_AI]",
        "        K <--> A5[Validasi_Data]",
        "        K <--> A6[Penyusun_Strategi]",
        "    end",
        "    T7 -.-> K",
    ])


def _cetak_putaran(entri: dict[str, Any], baris_out: list[str] | None = None) -> None:
    loop_str = ", ".join(entri["loop_dalam"]) if entri["loop_dalam"] else "lurus (tanpa loop)"
    baris = [
        f"  [Putaran {entri['putaran']}] ({entri['mutasi']}) {entri['preferensi']} '{entri['target']}' | {entri['jam']}j x {entri['minggu']}m ({entri['jam'] * entri['minggu']} jam)",
        f"    Keluhan/Input : {entri['pesan_pengguna']}",
        f"    Hasil Tim     : {entri['status_rencana']} | skill={entri['skill_utama']} | acuan={entri['profil_acuan']} | gaji={_rupiah(entri['gaji_idr'])}/bln | AI={entri.get('adopsi_ai_persen', 0)}% | {entri['jam_persiapan']}j | validasi={entri['validasi']}",
        f"    Orkestrasi    : {entri['langkah_koordinator']} langkah Koordinator | loop dalam: {loop_str} ({entri['durasi_ms']} ms)",
        f"    Agen jalan    : {' -> '.join(entri['urutan_agen'])}",
        f"    Reaksi lanjut : {entri.get('reaksi', '-')}",
    ]
    for b in baris:
        print(b, flush=True)
        if baris_out is not None:
            baris_out.append(b)


def jalankan_daftar_persona(
    katalog: KatalogKursus,
    daftar: list[dict[str, Any]],
    jawab_llm: Callable[[list[dict], str], dict],
    parafrasa_fn: Callable[[str, str, str], str] | None = None,
    jeda: float = 0.0,
) -> tuple[dict[str, Any], str]:
    """Jalankan sekumpulan persona secara berurutan dan kembalikan (laporan_json, laporan_teks)."""
    teks: list[str] = []
    hasil_semua: list[dict[str, Any]] = []
    loop_terpicu: dict[str, int] = {k: 0 for k in LOOP_DALAM}
    total_putaran = 0
    total_langkah = 0
    mulai_semua = time.perf_counter()

    header = (
        f"=== SIMULASI OTONOM NGEAI YUK ({len(daftar)} PERSONA) ===\n"
        f"Waktu mulai: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} | "
        f"Batas langkah Koordinator: {MAKS_LANGKAH}"
    )
    print(header, flush=True)
    teks.append(header)

    for idx, persona in enumerate(daftar, start=1):
        judul = f"\n[{idx}/{len(daftar)}] Persona {persona['nama']} ({persona['id']})\n  Latar: {persona['latar']}"
        print(judul, flush=True)
        teks.append(judul)

        def tampil_step(entri: dict[str, Any]) -> None:
            _cetak_putaran(entri, teks)
            if jeda > 0:
                time.sleep(jeda)

        graf = bangun_graf_simulasi(
            katalog=katalog,
            jawab_llm=jawab_llm,
            parafrasa_fn=parafrasa_fn,
            on_putaran=tampil_step,
            uji_anomali=bool(persona.get("uji_anomali")),
        )
        akhir = graf.invoke({
            "persona": persona,
            "putaran": 0,
            "maks_putaran": int(persona.get("maks_putaran", 4)),
            "riwayat": [],
            "sasaran_terpakai": [],
        })
        riwayat = akhir["riwayat"]
        total_putaran += len(riwayat)
        for entri in riwayat:
            total_langkah += entri["langkah_koordinator"]
            for lp in entri["loop_dalam"]:
                loop_terpicu[lp] = loop_terpicu.get(lp, 0) + 1

        penutup = (
            f"  => Status akhir: {akhir['status_simulasi'].upper()} ({len(riwayat)} putaran) | {akhir['alasan_selesai']}"
        )
        print(penutup, flush=True)
        teks.append(penutup)
        hasil_semua.append({
            "id": persona["id"],
            "nama": persona["nama"],
            "status_simulasi": akhir["status_simulasi"],
            "alasan_selesai": akhir["alasan_selesai"],
            "jumlah_putaran": len(riwayat),
            "riwayat": riwayat,
        })

    durasi_total_ms = round((time.perf_counter() - mulai_semua) * 1000, 1)
    ringkas_loop = ", ".join(f"{k}={v}x" for k, v in loop_terpicu.items())
    footer = (
        "\n=== RINGKASAN SIMULASI ===\n"
        f"Persona selesai   : {len(hasil_semua)} ({sum(h['status_simulasi'] == 'puas' for h in hasil_semua)} puas, "
        f"{sum(h['status_simulasi'] != 'puas' for h in hasil_semua)} batas putaran)\n"
        f"Total putaran     : {total_putaran} | Total langkah Koordinator: {total_langkah}\n"
        f"Loop dalam terpicu: {ringkas_loop}\n"
        f"Durasi eksekusi   : {durasi_total_ms} ms"
    )
    print(footer, flush=True)
    teks.append(footer)

    laporan = {
        "mode": "persona",
        "waktu": datetime.now().isoformat(timespec="seconds"),
        "ringkasan": {
            "jumlah_persona": len(hasil_semua),
            "jumlah_puas": sum(h["status_simulasi"] == "puas" for h in hasil_semua),
            "total_putaran": total_putaran,
            "total_langkah_koordinator": total_langkah,
            "loop_dalam_terpicu": loop_terpicu,
            "durasi_total_ms": durasi_total_ms,
        },
        "persona": hasil_semua,
    }
    return laporan, "\n".join(teks) + "\n"


def jalankan_mode_skenario(
    katalog: KatalogKursus,
    jawab_llm: Callable[[list[dict], str], dict],
) -> tuple[dict[str, Any], str]:
    """Jalankan 8 kasus uji terarah untuk membuktikan 100% cakupan cabang orkestrasi."""
    semua_skill_ux = ["Figma System", "Design Tokens", "CSS3", "HTML", "UI/UX", "JavaScript", "TypeScript"]
    # Ambil seluruh skill nyata pada UI/UX Designer agar kasus sudah_dikuasai pasti akurat.
    acuan_ux = katalog.cari_peran("UI/UX Designer")
    semua_skill_ux = sorted({canonical_skill(item["tool_utama"]) for item in acuan_ux} | set(semua_skill_ux))

    kasus = [
        ("kontrol_lurus", "karier", "UI/UX Designer", ["CSS3"], 7, 4, False),
        ("cari_level_pemula", "karier", "UI/UX Designer", ["CSS3"], 4, 4, False),
        ("cari_lebih_singkat", "skill", "API OpenAPI Specs", [], 3, 5, False),
        ("cari_pengganti", "skill", "SQL", [], 6, 4, True),
        ("ganti_skill", "karier", "Fullstack Engineer", [], 3, 4, False),
        ("waktu_kurang", "skill", "SQL", [], 2, 4, False),
        ("belum_tersedia", "karier", "Pilot Helikopter", [], 4, 4, False),
        ("sudah_dikuasai", "karier", "UI/UX Designer", semua_skill_ux, 4, 4, False),
    ]

    teks: list[str] = []
    hasil_kasus: list[dict[str, Any]] = []
    cakupan: set[str] = set()
    header = "=== MATRIKS CAKUPAN CABANG ORKESTRASI 7 AGEN (8 SKENARIO) ==="
    print(header, flush=True)
    teks.append(header)

    for label, preferensi, target, skill, jam, minggu, anomali in kasus:
        katalog_pakai: Any = KatalogAnomali(katalog) if anomali else katalog
        graph = bangun_alur(CACHE, jawab_llm, katalog=katalog_pakai)
        profil = {
            "jurusan": "Sistem Informasi",
            "preferensi": preferensi,
            "target": target,
            "skill": skill,
            "jam": jam,
            "minggu": minggu,
            "pertanyaan": f"Pengujian cabang {label}",
        }
        mulai = time.perf_counter()
        hasil = graph.invoke({"profil": profil})
        durasi_ms = round((time.perf_counter() - mulai) * 1000, 1)
        loops = _ringkas_loop_dalam(hasil.get("keputusan") or [])
        status = hasil.get("status_rencana") or "kosong"

        tercapai = (
            (label == "kontrol_lurus" and status == "siap" and not loops)
            or (label in LOOP_DALAM and label in loops)
            or (label == "waktu_kurang" and status == "waktu_kurang")
            or (label == "belum_tersedia" and status == "belum_tersedia")
            or (label == "sudah_dikuasai" and status == "skill_sudah_dikuasai")
        )
        if tercapai:
            cakupan.add(label)
        tanda = "LOLOS" if tercapai else "CEK"
        baris = (
            f"  [{tanda}] {label:<18} | {preferensi:<6} {target:<18} ({jam}jx{minggu}m) -> "
            f"{status:<20} | langkah={hasil.get('langkah', 0):>2} | loop={loops} | {durasi_ms} ms"
        )
        print(baris, flush=True)
        teks.append(baris)
        hasil_kasus.append({
            "cabang": label,
            "lolos": tercapai,
            "status_rencana": status,
            "langkah": hasil.get("langkah", 0),
            "loop_dalam": loops,
            "jalur": hasil.get("jalur", []),
            "durasi_ms": durasi_ms,
        })

    ringkas = f"\nCakupan cabang wajib: {len(cakupan)}/{len(CABANG_WAJIB)} ({round(len(cakupan) * 100 / len(CABANG_WAJIB), 1)}%)"
    print(ringkas, flush=True)
    teks.append(ringkas)
    laporan = {
        "mode": "skenario",
        "waktu": datetime.now().isoformat(timespec="seconds"),
        "ringkasan": {
            "total_skenario": len(kasus),
            "cabang_tercapai": sorted(cakupan),
            "cakupan_persen": round(len(cakupan) * 100 / len(CABANG_WAJIB), 1),
        },
        "skenario": hasil_kasus,
    }
    return laporan, "\n".join(teks) + "\n"


def _simpan_laporan(dasar_path: Path, laporan: dict[str, Any], teks: str) -> None:
    dasar_path.parent.mkdir(parents=True, exist_ok=True)
    json_path = dasar_path.with_suffix(".json")
    txt_path = dasar_path.with_suffix(".txt")
    json_path.write_text(json.dumps(laporan, ensure_ascii=False, indent=2), encoding="utf-8")
    txt_path.write_text(teks, encoding="utf-8")
    print(f"\nLaporan tersimpan:\n  - {json_path}\n  - {txt_path}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulasi otonom multi-putaran NgeAI Yuk (Loop Luar + Loop Dalam).")
    parser.add_argument(
        "--mode",
        choices=("persona", "skenario", "terus"),
        default="persona",
        help="persona: 5 skenario multi-putaran; skenario: 8 kasus uji cabang; terus: generator acak berkelanjutan.",
    )
    parser.add_argument("--persona", help="Jalankan satu ID persona tertentu (mis. p1_pivot_karier).")
    parser.add_argument("--jumlah", type=int, default=5, help="Jumlah persona pada mode terus (default 5).")
    parser.add_argument("--tanpa-batas", action="store_true", help="Jalankan mode terus sampai dihentikan dengan Ctrl+C.")
    parser.add_argument("--seed", type=int, default=42, help="Seed acak deterministik untuk mode terus.")
    parser.add_argument("--jeda", type=float, default=0.0, help="Jeda antar putaran (detik) agar mudah diamati saat demo.")
    parser.add_argument("--pakai-llm", action="store_true", help="Gunakan Groq/Qwen asli untuk seleksi profil & parafrasa keluhan.")
    parser.add_argument("--graf", action="store_true", help="Cetak diagram Mermaid arsitektur loop luar & loop dalam.")
    parser.add_argument("--json", action="store_true", help="Cetak keluaran akhir JSON ke stdout.")
    parser.add_argument("--keluar", default=str(DEFAULT_LAPORAN), help="Prefix berkas laporan (.json dan .txt).")
    args = parser.parse_args()

    if args.graf:
        print(cetak_mermaid_lengkap())
        return
    if args.jumlah < 1:
        parser.error("--jumlah harus bilangan bulat positif.")
    if args.jeda < 0:
        parser.error("--jeda tidak boleh negatif.")

    CACHE.mkdir(parents=True, exist_ok=True)
    katalog = KatalogKursus(CACHE)
    model_ctx = buat_model(CACHE) if args.pakai_llm else None
    parafrasa_fn = None
    if args.pakai_llm:
        api_key = baca_pengaturan("GROQ_API_KEY")
        model_nama = baca_pengaturan("GROQ_MODEL") or GROQ_MODEL
        if api_key:
            parafrasa_fn = lambda nama, ringkas, keluhan: _parafrasa_keluhan_groq(api_key, model_nama, nama, ringkas, keluhan)

    def eksekusi(jawab_fn: Callable[[list[dict], str], dict]) -> tuple[dict[str, Any], str]:
        if args.mode == "skenario":
            return jalankan_mode_skenario(katalog, jawab_fn)
        if args.mode == "terus":
            rng = random.Random(args.seed)
            if not args.tanpa_batas:
                daftar = [buat_persona_acak(rng, i + 1) for i in range(args.jumlah)]
                laporan, teks = jalankan_daftar_persona(katalog, daftar, jawab_fn, parafrasa_fn, jeda=args.jeda)
                laporan["mode"] = "terus"
                return laporan, teks
            print("Mode terus tanpa batas aktif. Tekan Ctrl+C untuk berhenti dan menyimpan laporan.", flush=True)
            kumpulan = []
            teks_kumpul = []
            indeks = 0
            try:
                while True:
                    indeks += 1
                    p = buat_persona_acak(rng, indeks)
                    lap, tk = jalankan_daftar_persona(katalog, [p], jawab_fn, parafrasa_fn, jeda=args.jeda)
                    kumpulan.extend(lap["persona"])
                    teks_kumpul.append(tk)
            except KeyboardInterrupt:
                print("\nDihentikan oleh pengguna.", flush=True)
            laporan = {
                "mode": "terus",
                "waktu": datetime.now().isoformat(timespec="seconds"),
                "ringkasan": {
                    "jumlah_persona": len(kumpulan),
                    "total_putaran": sum(h["jumlah_putaran"] for h in kumpulan),
                },
                "persona": kumpulan,
            }
            return laporan, "\n".join(teks_kumpul)

        semua = daftar_persona()
        if args.persona:
            dipilih = [p for p in semua if p["id"] == args.persona]
            if not dipilih:
                tersedia = ", ".join(p["id"] for p in semua)
                parser.error(f"Persona '{args.persona}' tidak ditemukan. Pilihan: {tersedia}")
        else:
            dipilih = semua
        return jalankan_daftar_persona(katalog, dipilih, jawab_fn, parafrasa_fn, jeda=args.jeda)

    if model_ctx is not None:
        with model_ctx as model:
            laporan, teks = eksekusi(model.jawab)
    else:
        laporan, teks = eksekusi(_stub_llm)

    if args.json:
        print(json.dumps(laporan, ensure_ascii=False, indent=2))
    else:
        _simpan_laporan(Path(args.keluar), laporan, teks)


if __name__ == "__main__":
    main()
