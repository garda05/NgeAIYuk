import csv
import os
import re
from collections import Counter
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from statistics import median
from tempfile import NamedTemporaryFile

import faiss
import numpy as np
from fastembed import TextEmbedding
from langchain_core.documents import Document

# NGEAI_DATASET menunjuk CSV sampel berstrata 480 profil karier digital Indonesia dari Kaggle (CC0).
DATASET = Path(
    os.environ.get("NGEAI_DATASET")
    or Path(__file__).resolve().parent / "dataset" / "karier_indonesia_sample_480.csv"
)
EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
JUMLAH_KURSUS_ACUAN = 16
MIN_KURSUS_ACUAN = 3
SELISIH_BUKTI_LEMAH = 1

ALIASES = {
    "analisis data": "data analytics",
    "data analysis": "data analytics",
    "excel": "data analytics",
    "power bi": "data analytics",
    "tableau": "data analytics",
    "figma": "figma system",
    "ui ux": "figma system",
    "ui/ux": "figma system",
    "ux": "figma system",
    "ui": "figma system",
    "desain ui ux": "figma system",
    "design system": "design tokens",
    "design token": "design tokens",
    "css": "css3",
    "html": "css3",
    "html css": "css3",
    "php": "php/laravel",
    "laravel": "php/laravel",
    "golang": "go",
    "js": "javascript",
    "ts": "typescript",
    "flutter": "dart",
    "terraform": "bash / terraform",
    "linux": "bash",
    "shell": "bash",
    "jira": "notion / jira framework",
    "notion": "notion / jira framework",
    "manajemen produk": "notion / jira framework",
    "openapi": "api openapi specs",
    "swagger": "api openapi specs",
    "rest api": "api openapi specs",
    "pemrograman python": "python",
    "python programming": "python",
    "basis data": "sql",
    "database": "sql",
    "r programming": "r",
    "csharp": "c#",
    "cpp": "c++",
}

PANDUAN_PERAN = {
    "UI/UX Designer": "Merancang sistem antarmuka, design tokens, dan pengalaman produk digital",
    "Data Scientist": "Menganalisis data, eksperimen statistik, dan pemodelan prediktif",
    "Data Engineer": "Membangun arsitektur pipeline data dan pengolahan basis data skala besar",
    "Machine Learning Engineer": "Mengembangkan serta men-deploy model kecerdasan artifisial ke produksi",
    "Product Manager": "Mengelola arah produk digital berbasis analitik data dan kebutuhan pengguna",
    "Software Engineer Frontend": "Membangun tampilan aplikasi web dan antarmuka interaktif modern",
    "Software Engineer Backend": "Merancang layanan server, logika sistem, dan arsitektur API",
    "Fullstack Engineer": "Mengembangkan aplikasi secara menyeluruh dari antarmuka hingga server",
    "Cybersecurity Specialist": "Melindungi sistem, jaringan, dan aplikasi dari ancaman keamanan siber",
    "DevOps / SRE": "Mengotomasi infrastruktur cloud, CI/CD, dan keandalan layanan produksi",
    "QA Automation Engineer": "Merancang skrip pengujian otomatis untuk menjaga kualitas perangkat lunak",
    "Technical Writer": "Menyusun dokumentasi teknis, panduan sistem, dan spesifikasi API",
}

ROLE_TERMS = {
    "ui/ux designer": ("ui/ux designer", "ui ux", "figma", "design tokens", "desainer ui ux"),
    "data scientist": ("data scientist", "data science", "ilmuwan data", "data analyst", "analis data"),
    "data engineer": ("data engineer", "data engineering", "insinyur data"),
    "machine learning engineer": ("machine learning engineer", "ml engineer", "ai engineer", "machine learning"),
    "product manager": ("product manager", "manajer produk", "product management"),
    "software engineer frontend": ("software engineer frontend", "frontend", "front end", "frontend developer", "web developer"),
    "software engineer backend": ("software engineer backend", "backend", "back end", "backend developer"),
    "fullstack engineer": ("fullstack engineer", "fullstack", "full stack", "full stack developer"),
    "cybersecurity specialist": ("cybersecurity specialist", "cybersecurity", "cyber security", "keamanan siber"),
    "devops / sre": ("devops / sre", "devops", "sre", "site reliability", "cloud engineer"),
    "qa automation engineer": ("qa automation engineer", "qa", "quality assurance", "software tester"),
    "technical writer": ("technical writer", "dokumentasi teknis", "penulis teknis"),
}

ROLE_ALIASES = {
    "analis data": "data scientist",
    "data analyst": "data scientist",
    "ilmuwan data": "data scientist",
    "insinyur data": "data engineer",
    "desainer ui ux": "ui/ux designer",
    "ui ux designer": "ui/ux designer",
    "ui ux": "ui/ux designer",
    "ux designer": "ui/ux designer",
    "ui designer": "ui/ux designer",
    "frontend developer": "software engineer frontend",
    "front end developer": "software engineer frontend",
    "frontend": "software engineer frontend",
    "web developer": "software engineer frontend",
    "pengembang web": "software engineer frontend",
    "backend developer": "software engineer backend",
    "back end developer": "software engineer backend",
    "backend": "software engineer backend",
    "fullstack developer": "fullstack engineer",
    "full stack developer": "fullstack engineer",
    "fullstack": "fullstack engineer",
    "ml engineer": "machine learning engineer",
    "ai engineer": "machine learning engineer",
    "manajer produk": "product manager",
    "pm": "product manager",
    "keamanan siber": "cybersecurity specialist",
    "cyber security": "cybersecurity specialist",
    "cybersecurity": "cybersecurity specialist",
    "devops": "devops / sre",
    "cloud engineer": "devops / sre",
    "qa": "qa automation engineer",
    "quality assurance": "qa automation engineer",
    "penulis teknis": "technical writer",
}

PANDUAN_SKILL = {
    "figma system": ("Figma System", "Merancang komponen antarmuka, prototipe, dan sistem desain UI/UX", ("ui", "ux", "figma", "wireframe")),
    "design tokens": ("Design Tokens", "Menstandarkan variabel warna, tipografi, dan spasi lintas platform", ("ui", "sistem desain")),
    "css3": ("CSS3", "Mengatur tata letak responsif dan gaya visual antarmuka web", ("styling", "layout", "web")),
    "sql": ("SQL", "Mengambil, menyaring, dan menganalisis data dari basis data relasional", ("database", "kueri", "query")),
    "python": ("Python", "Pemrograman serbaguna untuk data, otomasi, backend, dan AI", ("coding", "data", "ml")),
    "data analytics": ("Data Analytics", "Mengolah metrik bisnis dan menyajikan temuan berbasis data", ("analisis", "spreadsheet", "bi")),
    "typescript": ("Typescript", "Membangun aplikasi web dan pengujian otomatis dengan tipe data ketat", ("frontend", "web", "js")),
    "javascript": ("Javascript", "Membuat interaksi dinamis pada peramban dan aplikasi web", ("web", "frontend")),
    "php/laravel": ("PHP/Laravel", "Mengembangkan aplikasi web dan layanan backend bisnis secara cepat", ("backend", "web")),
    "go": ("Go", "Membangun layanan mikro, backend, dan infrastruktur berkinerja tinggi", ("golang", "microservice")),
    "java": ("Java", "Mengembangkan sistem enterprise, pipeline data, dan otomasi pengujian", ("backend", "enterprise")),
    "rust": ("Rust", "Pemrograman sistem modern yang aman memori dan sangat cepat", ("sistem", "backend")),
    "r": ("R", "Komputasi statistik, pemodelan data, dan visualisasi riset", ("statistik", "data science")),
    "dart": ("Dart", "Membangun antarmuka aplikasi lintas platform dan mobile", ("flutter", "mobile")),
    "bash / terraform": ("Bash / Terraform", "Mengotomasi server dan infrastruktur cloud sebagai kode (IaC)", ("devops", "cloud")),
    "notion / jira framework": ("Notion / JIRA Framework", "Mengelola backlog produk, sprint agile, dan dokumentasi tim", ("pm", "agile")),
    "api openapi specs": ("API OpenAPI Specs", "Mendokumentasikan kontrak endpoint REST API secara standar", ("api", "dokumentasi")),
    "markdown": ("Markdown", "Menulis dokumentasi teknis dan repositori pengembang yang rapi", ("dokumentasi", "writing")),
}

TAMPIL_SKILL_MAP = {
    "sql": "SQL",
    "python": "Python",
    "figma system": "Figma System",
    "design tokens": "Design Tokens",
    "css3": "CSS3",
    "data analytics": "Data Analytics",
    "typescript": "Typescript",
    "javascript": "Javascript",
    "php/laravel": "PHP/Laravel",
    "go": "Go",
    "java": "Java",
    "rust": "Rust",
    "c++": "C++",
    "c#": "C#",
    "c": "C",
    "r": "R",
    "scala": "Scala",
    "dart": "Dart",
    "bash": "Bash",
    "bash / terraform": "Bash / Terraform",
    "notion / jira framework": "Notion / JIRA Framework",
    "api openapi specs": "API OpenAPI Specs",
    "markdown": "Markdown",
}

LEVEL_MAP = {
    "Junior / Entry-Level": "Beginner",
    "Mid-Level": "Intermediate",
    "Senior": "Advanced",
    "Lead / Principal": "Advanced",
}
SENIORITAS_URUT = ("Junior / Entry-Level", "Mid-Level", "Senior", "Lead / Principal")


def normalisasi(teks: str) -> str:
    return " ".join(re.sub(r"[^\w+#/.-]+", " ", (teks or "").casefold()).replace("/", " / ").split()).replace(" / ", "/")


def normalisasi_kata(teks: str) -> str:
    return " ".join(re.sub(r"[^\w+#.]+", " ", (teks or "").casefold()).split())


def canonical_skill(teks: str) -> str:
    mentah = (teks or "").strip().casefold()
    mentah_rapi = " ".join(mentah.split())
    if mentah_rapi in ALIASES:
        return ALIASES[mentah_rapi]
    if mentah_rapi in TAMPIL_SKILL_MAP:
        return mentah_rapi
    kata = normalisasi_kata(teks)
    if kata in ALIASES:
        return ALIASES[kata]
    for kunci in TAMPIL_SKILL_MAP:
        if normalisasi_kata(kunci) == kata:
            return kunci
    return kata


def tampil_skill(skill: str) -> str:
    s = canonical_skill(skill)
    return TAMPIL_SKILL_MAP.get(s, skill.strip() or s.title())


def canonical_peran(teks: str) -> str:
    mentah = " ".join((teks or "").strip().casefold().split())
    if mentah in ROLE_ALIASES:
        return ROLE_ALIASES[mentah]
    kata = normalisasi_kata(teks)
    if kata in ROLE_ALIASES:
        return ROLE_ALIASES[kata]
    for label in PANDUAN_PERAN:
        if label.casefold() == mentah or normalisasi_kata(label) == kata:
            return label.casefold()
    return mentah


def label_peran_resmi(peran_canon: str) -> str:
    for label in PANDUAN_PERAN:
        if label.casefold() == peran_canon:
            return label
    return peran_canon.title()


def level_standar(level_senioritas: str) -> str:
    return LEVEL_MAP.get((level_senioritas or "").strip(), "Intermediate")


def estimasi_jam_persiapan(baris: dict) -> int:
    """Estimasi jam persiapan portofolio & latihan skill berdasarkan senioritas, pengalaman, dan durasi cari kerja di CSV."""
    lvl = (baris.get("level_senioritas") or "").strip()
    exp = int(float(baris.get("tahun_pengalaman_kerja") or 0))
    cari = int(float(baris.get("durasi_pencarian_kerja_bulan") or 1))
    if lvl == "Junior / Entry-Level":
        return max(8, min(20, 10 + exp * 3 + min(3, cari)))
    if lvl == "Mid-Level":
        return max(20, min(32, 18 + exp * 2 + min(3, cari)))
    if lvl == "Senior":
        return max(34, min(46, 30 + exp))
    return 48


def kalimat_capaian(teks: str) -> list[str]:
    """Pecah teks ulasan dan penalaran karier Bahasa Indonesia dari CSV menjadi butir kalimat bersih."""
    potongan = re.split(r"(?<=[.!?])\s+|(?<=[a-z][.!?])(?=[A-Z])|\s*\|\s*|\n+", (teks or "").strip())
    hasil = []
    for p in potongan:
        bersih = " ".join(p.split()).strip(" -•")
        if len(bersih) >= 4 and bersih not in hasil:
            hasil.append(bersih)
    return hasil


def gabung_narasi_csv(baris: dict) -> str:
    ulasan = (baris.get("teks_ulasan_pengalaman_kerja") or "").strip()
    cot = (baris.get("penalaran_karir_cot") or "").strip()
    return f"{ulasan} {cot}".strip()


def bahasa_kursus(_kursus: dict) -> str:
    """Seluruh baris survei karier digital Indonesia berbahasa Indonesia."""
    return "Indonesia"


def istilah_skill(skill: str) -> set[str]:
    utama = canonical_skill(skill)
    tampil = tampil_skill(utama).casefold()
    pecahan = {w for w in normalisasi_kata(utama).split() if len(w) >= 2}
    return {utama, tampil, normalisasi_kata(utama), *pecahan}


def bukti_capaian(kursus: dict, skill: str) -> dict | None:
    """Kalimat pertama dari ulasan/penalaran CSV yang menyebut tool/skill atau konteks teknisnya."""
    daftar_istilah = sorted((i for i in istilah_skill(skill) if i), key=len, reverse=True)
    if not daftar_istilah:
        return None
    pola = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(normalisasi_kata(i)) for i in daftar_istilah if normalisasi_kata(i)) + r")(?!\w)")
    butir = kalimat_capaian(kursus.get("capaian", ""))
    for nomor, kalimat in enumerate(butir, start=1):
        if pola.search(normalisasi_kata(kalimat)):
            return {"nomor": nomor, "kalimat": kalimat}
    return {"nomor": 1, "kalimat": butir[0]} if butir else None


def peringkat_skill_peran(acuan, sudah_dikuasai=frozenset()):
    """Urutkan skill/tool utama dari profil praktisi acuan pada suatu karier di CSV Indonesia.

    Profil Junior / Entry-Level diberi bobot ganda agar rekomendasi tahap pertama memprioritaskan
    tool yang paling nyata dipakai saat menembus level masuk (entry-level) di pasar kerja Indonesia.
    """
    hitung, pemula = Counter(), Counter()
    for profil in acuan:
        for tag in {canonical_skill(t) for t in profil["skill"]} - {""}:
            hitung[tag] += 1
            pemula[tag] += profil["level"] == "Beginner"
    dikuasai_norm = {canonical_skill(s) for s in sudah_dikuasai}
    urut = sorted(hitung.keys() - dikuasai_norm, key=lambda s: (-(hitung[s] + pemula[s]), -hitung[s], s))
    return [
        {
            "skill": s,
            "label": tampil_skill(s),
            "jumlah_kursus": hitung[s],
            "jumlah_beginner": pemula[s],
            "skor": hitung[s] + pemula[s],
            "total_kursus": len(acuan),
        }
        for s in urut
    ]


@lru_cache(maxsize=1)
def baris_katalog():
    with DATASET.open(encoding="utf-8-sig", newline="") as file:
        return tuple(csv.DictReader(file))


def _ke_int(val, default=0) -> int:
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return default


def _ke_float(val, default=0.0) -> float:
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def metadata_dari_baris(row: dict) -> dict:
    posisi = row["posisi_pekerjaan"]
    senioritas = row["level_senioritas"]
    tool = row["bahasa_pemrograman_utama"]
    gaji_bln = _ke_int(row["gaji_pokok_bulanan_idr"])
    gaji_thn = _ke_int(row["total_kompensasi_tahunan_idr"])
    skala = row["skala_perusahaan"]
    lokasi = row["lokasi_kantor"]
    model_kerja = row["model_kerja"]
    adopsi_ai = row["adopsi_alat_bantu_ai"]
    premi_ai = _ke_float(row["premi_keahlian_ai"])
    pengalaman = _ke_int(row["tahun_pengalaman_kerja"])
    cari_kerja_bln = _ke_int(row["durasi_pencarian_kerja_bulan"])
    kepuasan = _ke_int(row["skor_kepuasan_karir"])
    stres = _ke_int(row["skor_stres_dan_burnout"])
    risiko = row["risiko_attrition_karyawan"]
    stabilitas = _ke_float(row["indeks_stabilitas_finansial"])
    tech_winter = row["status_dampak_tech_winter"]
    ulasan = row["teks_ulasan_pengalaman_kerja"]
    penalaran = row["penalaran_karir_cot"]
    narasi = gabung_narasi_csv(row)
    jam = estimasi_jam_persiapan(row)

    judul = f"{posisi} ({senioritas}) · {skala}"
    return {
        "record_id": row["record_id"],
        "url": row["record_id"],
        "judul": judul,
        "posisi": posisi,
        "senioritas": senioritas,
        "level": level_standar(senioritas),
        "jam": jam,
        "pengalaman_tahun": pengalaman,
        "gaji_bulanan_idr": gaji_bln,
        "kompensasi_tahunan_idr": gaji_thn,
        "skala_perusahaan": skala,
        "tipe_pendanaan": row.get("tipe_pendanaan", ""),
        "lokasi": lokasi,
        "model_kerja": model_kerja,
        "adopsi_ai": adopsi_ai,
        "premi_ai": premi_ai,
        "durasi_cari_kerja_bulan": cari_kerja_bln,
        "skor_kepuasan": kepuasan,
        "skor_stres": stres,
        "risiko_attrition": risiko,
        "indeks_stabilitas": stabilitas,
        "dampak_tech_winter": tech_winter,
        "kategori": posisi,
        "bahasa": "Indonesia",
        "tool_utama": tool,
        "skill": [tool],
        "ulasan": ulasan,
        "penalaran": penalaran,
        "capaian": narasi,
    }


def ringkasan_pasar_karier(posisi_target: str = "", skill_target: str = "") -> dict:
    """Hitung statistik gaji Rupiah, skala perusahaan, lokasi, model kerja, dan jenjang senioritas murni dari CSV."""
    semua = [metadata_dari_baris(r) for r in baris_katalog()]
    pos_canon = canonical_peran(posisi_target) if posisi_target else ""
    sk_canon = canonical_skill(skill_target) if skill_target else ""

    cocok = [
        m for m in semua
        if (not pos_canon or m["posisi"].casefold() == pos_canon)
        and (not sk_canon or canonical_skill(m["tool_utama"]) == sk_canon)
    ]
    if not cocok and pos_canon:
        cocok = [m for m in semua if m["posisi"].casefold() == pos_canon]
    if not cocok and sk_canon:
        cocok = [m for m in semua if canonical_skill(m["tool_utama"]) == sk_canon]
    if not cocok:
        cocok = semua

    gaji_urut = sorted(m["gaji_bulanan_idr"] for m in cocok if m["gaji_bulanan_idr"] > 0)
    tahunan_urut = sorted(m["kompensasi_tahunan_idr"] for m in cocok if m["kompensasi_tahunan_idr"] > 0)
    n = len(gaji_urut)
    p25 = gaji_urut[max(0, n // 4)] if n else 0
    med = int(median(gaji_urut)) if n else 0
    p75 = gaji_urut[min(n - 1, (3 * n) // 4)] if n else 0
    med_tahunan = int(median(tahunan_urut)) if tahunan_urut else 0

    junior_gaji = sorted(m["gaji_bulanan_idr"] for m in cocok if m["senioritas"] == "Junior / Entry-Level")
    med_junior = int(median(junior_gaji)) if junior_gaji else med

    cari_bln = [m["durasi_cari_kerja_bulan"] for m in cocok if m["durasi_cari_kerja_bulan"] >= 0]
    rata_cari_bln = round(sum(cari_bln) / len(cari_bln), 1) if cari_bln else 0.0

    # Tangga gaji per jenjang senioritas sesuai cakupan karier atau skill yang dipilih
    if pos_canon:
        basis_tangga = [m for m in semua if m["posisi"].casefold() == pos_canon] or cocok
    else:
        basis_tangga = cocok
    tangga = []
    for jenjang in SENIORITAS_URUT:
        sub = [m for m in basis_tangga if m["senioritas"] == jenjang]
        if not sub:
            continue
        g_sub = sorted(m["gaji_bulanan_idr"] for m in sub)
        exp_sub = [m["pengalaman_tahun"] for m in sub]
        top_tools = [t for t, _ in Counter(m["tool_utama"] for m in sub).most_common(3)]
        tangga.append({
            "senioritas": jenjang,
            "jumlah_profil": len(sub),
            "median_gaji_bulanan_idr": int(median(g_sub)),
            "min_gaji_bulanan_idr": g_sub[0],
            "maks_gaji_bulanan_idr": g_sub[-1],
            "rata_pengalaman_tahun": round(sum(exp_sub) / len(exp_sub), 1),
            "tools_dominan": top_tools,
        })

    skala_all = []
    for sk, cnt in Counter(m["skala_perusahaan"] for m in cocok).items():
        g_sk = [m["gaji_bulanan_idr"] for m in cocok if m["skala_perusahaan"] == sk]
        skala_all.append({
            "skala_perusahaan": sk,
            "jumlah": cnt,
            "median_gaji_idr": int(median(g_sk)) if g_sk else 0,
        })
    skala_all.sort(key=lambda item: (-item["median_gaji_idr"], -item["jumlah"]))
    skala_rank = skala_all[:4]

    lokasi_rank = [{"lokasi": lok, "jumlah": cnt} for lok, cnt in Counter(m["lokasi"] for m in cocok).most_common(5)]
    model_rank = [{"model_kerja": mk, "jumlah": cnt} for mk, cnt in Counter(m["model_kerja"] for m in cocok).most_common()]
    peran_terkait = [{"posisi": p, "jumlah": cnt} for p, cnt in Counter(m["posisi"] for m in cocok).most_common(4)]

    return {
        "jumlah_sampel": len(cocok),
        "p25_gaji_bulanan_idr": p25,
        "median_gaji_bulanan_idr": med,
        "p75_gaji_bulanan_idr": p75,
        "median_gaji_junior_idr": med_junior,
        "median_kompensasi_tahunan_idr": med_tahunan,
        "rata_pencarian_kerja_bulan": rata_cari_bln,
        "top_skala_perusahaan": skala_rank,
        "top_lokasi": lokasi_rank,
        "distribusi_model_kerja": model_rank,
        "peran_terkait": peran_terkait,
        "tangga_senioritas": tangga,
    }


def ringkasan_dampak_ai(posisi_target: str = "", skill_target: str = "") -> dict:
    """Hitung metrik adopsi AI, premi keahlian AI terhadap gaji IDR, kepuasan, dan stres kerja murni dari CSV."""
    semua = [metadata_dari_baris(r) for r in baris_katalog()]
    pos_canon = canonical_peran(posisi_target) if posisi_target else ""
    sk_canon = canonical_skill(skill_target) if skill_target else ""

    cocok = [
        m for m in semua
        if (not pos_canon or m["posisi"].casefold() == pos_canon)
        and (not sk_canon or canonical_skill(m["tool_utama"]) == sk_canon)
    ]
    if not cocok and pos_canon:
        cocok = [m for m in semua if m["posisi"].casefold() == pos_canon]
    if not cocok and sk_canon:
        cocok = [m for m in semua if canonical_skill(m["tool_utama"]) == sk_canon]
    if not cocok:
        cocok = semua

    total = len(cocok) or 1
    ai_aktif = [m for m in cocok if m["adopsi_ai"] in ("Sangat Intensif Harian", "Cukup Sering")]
    ai_jarang = [m for m in cocok if m["adopsi_ai"] not in ("Sangat Intensif Harian", "Cukup Sering")]

    persen_aktif = round(len(ai_aktif) * 100 / total, 1)
    rata_premi = round(sum(m["premi_ai"] for m in cocok) / total, 2)
    med_gaji_ai = int(median([m["gaji_bulanan_idr"] for m in ai_aktif])) if ai_aktif else 0
    med_gaji_non = int(median([m["gaji_bulanan_idr"] for m in ai_jarang])) if ai_jarang else med_gaji_ai
    selisih_persen = round(((med_gaji_ai - med_gaji_non) / med_gaji_non) * 100, 1) if med_gaji_non > 0 else 0.0

    rata_puas = round(sum(m["skor_kepuasan"] for m in cocok) / total, 2)
    rata_stres = round(sum(m["skor_stres"] for m in cocok) / total, 2)
    rata_stabil = round(sum(m["indeks_stabilitas"] for m in cocok) / total, 2)

    dist_ai = [{"tingkat": k, "jumlah": v} for k, v in Counter(m["adopsi_ai"] for m in cocok).most_common()]
    dist_risiko = [{"risiko": k, "jumlah": v} for k, v in Counter(m["risiko_attrition"] for m in cocok).most_common()]

    return {
        "jumlah_sampel": len(cocok),
        "persen_adopsi_ai_aktif": persen_aktif,
        "rata_premi_keahlian_ai": rata_premi,
        "median_gaji_pengguna_ai_idr": med_gaji_ai,
        "median_gaji_jarang_ai_idr": med_gaji_non,
        "selisih_gaji_ai_persen": selisih_persen,
        "rata_kepuasan_karir": rata_puas,
        "rata_stres_burnout": rata_stres,
        "rata_stabilitas_finansial": rata_stabil,
        "distribusi_adopsi_ai": dist_ai,
        "distribusi_risiko_attrition": dist_risiko,
    }


@lru_cache(maxsize=1)
def daftar_peran():
    baris = [metadata_dari_baris(r) for r in baris_katalog()]
    hasil = []
    for label, kegiatan in PANDUAN_PERAN.items():
        canon = label.casefold()
        cocok = [b for b in baris if b["posisi"].casefold() == canon and b["level"] != "Advanced"]
        if len(cocok) >= MIN_KURSUS_ACUAN:
            g_junior = [b["gaji_bulanan_idr"] for b in cocok if b["senioritas"] == "Junior / Entry-Level"]
            med_gaji = int(median(g_junior or [b["gaji_bulanan_idr"] for b in cocok]))
            jam_min = min(b["jam"] for b in cocok)
            hasil.append({
                "peran": canon,
                "label": label,
                "kegiatan": kegiatan,
                "kursus": len(cocok),
                "jam_minimum": jam_min,
                "median_gaji_awal_idr": med_gaji,
                "alias": [alias for alias, utama in ROLE_ALIASES.items() if utama == canon],
                "kata_kunci": list(ROLE_TERMS.get(canon, (canon,))),
            })
    return hasil


@lru_cache(maxsize=1)
def daftar_skill():
    hasil = {}
    for row in baris_katalog():
        meta = metadata_dari_baris(row)
        if meta["level"] == "Advanced":
            continue
        jam = meta["jam"]
        skill = canonical_skill(meta["tool_utama"])
        if not skill:
            continue
        info = hasil.setdefault(skill, {"skill": skill, "kursus": 0, "jam_minimum": jam, "gaji_sampel": []})
        info["kursus"] += 1
        info["jam_minimum"] = min(info["jam_minimum"], jam)
        info["gaji_sampel"].append(meta["gaji_bulanan_idr"])

    for skill, info in hasil.items():
        gaji_list = info.pop("gaji_sampel", [])
        info["median_gaji_idr"] = int(median(gaji_list)) if gaji_list else 0
        panduan = PANDUAN_SKILL.get(skill)
        label, kegiatan, kata_kunci = panduan or (tampil_skill(skill), "", ())
        info.update(
            label=label,
            kegiatan=kegiatan,
            kata_kunci=kata_kunci,
            alias=[alias for alias, utama in ALIASES.items() if utama == skill],
        )
    return dict(sorted(hasil.items(), key=lambda item: (-item[1]["kursus"], item[0])))


class KatalogKursus:
    def __init__(self, cache: Path):
        self.documents = []
        for row in baris_katalog():
            meta = metadata_dari_baris(row)
            teks_dok = (
                f"Posisi: {meta['posisi']} ({meta['senioritas']}). "
                f"Skill & Tool Utama: {meta['tool_utama']}. "
                f"Perusahaan: {meta['skala_perusahaan']} di {meta['lokasi']} ({meta['model_kerja']}). "
                f"Adopsi AI: {meta['adopsi_ai']}. "
                f"{meta['capaian'][:460]}"
            )
            self.documents.append(Document(page_content=teks_dok, metadata=meta))

        cache.mkdir(parents=True, exist_ok=True)
        self.embedding = TextEmbedding(model_name=EMBEDDING_MODEL, cache_dir=str(cache / "embeddings"), threads=2)
        digest = sha256("\n".join(doc.page_content for doc in self.documents).encode("utf-8")).hexdigest()[:20]
        vectors = self.vektor_katalog(cache / f"bge-small-v1.5-{digest}.npy")
        self.index = faiss.IndexFlatIP(vectors.shape[1])
        self.index.add(vectors)

    def vektor_katalog(self, path: Path):
        try:
            return np.load(path, allow_pickle=False)
        except (OSError, ValueError):
            vectors = np.array(list(self.embedding.embed(doc.page_content for doc in self.documents)), dtype="float32")
            faiss.normalize_L2(vectors)
            with NamedTemporaryFile(dir=path.parent, suffix=".npy", delete=False) as file:
                np.save(file, vectors, allow_pickle=False)
            Path(file.name).replace(path)
            return vectors

    def urutkan_kursus(self, query: str):
        vector = np.array(list(self.embedding.query_embed(query)), dtype="float32")
        faiss.normalize_L2(vector)
        scores, ids = self.index.search(vector, len(self.documents))
        return (
            (self.documents[int(index)].metadata, float(score))
            for index, score in zip(ids[0], scores[0], strict=True)
        )

    @lru_cache(maxsize=64)
    def cari_peran(self, target: str, batas: int = JUMLAH_KURSUS_ACUAN):
        peran_canon = canonical_peran(target)
        if not any(ch.isalnum() for ch in peran_canon):
            return ()
        istilah = ROLE_TERMS.get(peran_canon, (peran_canon,))
        pola_terkait = re.compile(
            r"(?<!\w)(?:" + "|".join(re.escape(normalisasi_kata(i)) for i in istilah if normalisasi_kata(i)) + r")(?!\w)"
        )

        hasil = []
        for meta, skor in self.urutkan_kursus(f"{peran_canon} junior entry level career skill indonesia"):
            if meta["level"] == "Advanced":
                continue
            pos_sama = meta["posisi"].casefold() == peran_canon
            teks_gabung = normalisasi_kata(f"{meta['posisi']} {meta['tool_utama']} {meta['capaian']}")
            match = pola_terkait.search(teks_gabung)
            if pos_sama or match:
                peringkat = 0 if pos_sama else 1
                istilah_bukti = meta["posisi"] if pos_sama else (match[0] if match else peran_canon)
                atribut_bukti = "posisi pekerjaan" if pos_sama else "ulasan karier"
                hasil.append((
                    peringkat,
                    meta["level"] != "Beginner",
                    -skor,
                    {**meta, "bukti": {"atribut": atribut_bukti, "istilah": istilah_bukti}},
                ))
        hasil.sort(key=lambda item: (item[0], item[1], item[2]))
        return tuple(item[3] for item in hasil[:batas])

    @lru_cache(maxsize=128)
    def cari(self, skill: str, peran: str = ""):
        sk_canon = canonical_skill(skill)
        peran_canon = canonical_peran(peran) if peran else ""
        tautan_peran = {m["url"] for m in self.cari_peran(peran)} if peran else None
        konteks = f" untuk karier {peran_canon}" if peran_canon else ""
        return tuple(
            {**meta, "skor": skor}
            for meta, skor in self.urutkan_kursus(f"Profil karier pemula {sk_canon}{konteks} di Indonesia")
            if meta["level"] != "Advanced"
            and (tautan_peran is None or meta["url"] in tautan_peran)
            and canonical_skill(meta["tool_utama"]) == sk_canon
        )


def ringkasan_katalog(cache: Path) -> dict:
    """Kembalikan jumlah baris nyata, skill, karier, dan ukuran cache vektor FAISS untuk dataset Indonesia."""
    rows = baris_katalog()
    vector_files = sorted(cache.glob("bge-small-v1.5-*.npy")) if cache.exists() else []
    embeddings_dir = cache / "embeddings"
    return {
        "total_courses": len(rows),
        "total_skills": len(daftar_skill()),
        "total_roles": len(daftar_peran()),
        "dataset_exists": DATASET.is_file(),
        "dataset_bytes": DATASET.stat().st_size if DATASET.is_file() else 0,
        "vector_cache_exists": bool(vector_files),
        "vector_cache_bytes": vector_files[-1].stat().st_size if vector_files else 0,
        "embeddings_cached": embeddings_dir.is_dir() and any(embeddings_dir.iterdir()),
        "embedding_model": EMBEDDING_MODEL,
    }
