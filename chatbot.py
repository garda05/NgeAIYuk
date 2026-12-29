"""Chatbot karier multi-turn berbasis RAG (FAISS + LangChain) yang terhubung ke 7 agen LangGraph NgeAI Yuk.

Mendukung percakapan berlanjut dengan memori sesi, pengenalan niat (sapaan, tanya data RAG, perbandingan
karier/skill, penyusunan rencana baru, revisi rencana aktif, dan penolakan sopan di luar data).
Seluruh keluaran ramah pengguna umum dan bebas karakter em-dash.
"""

from __future__ import annotations

import json
import re
import time
from collections import OrderedDict
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from langchain_core.prompts import ChatPromptTemplate

from katalog import (
    ROLE_ALIASES,
    ALIASES,
    canonical_peran,
    canonical_skill,
    daftar_peran,
    daftar_skill,
    label_peran_resmi,
    normalisasi,
    ringkasan_dampak_ai,
    ringkasan_pasar_karier,
    tampil_skill,
)

MAX_SESSIONS = 64
MAX_HISTORY_MESSAGES = 24
MAX_HISTORY_PROMPT = 6
MAX_SOURCES = 3

CHAT_RAG_PROMPT = ChatPromptTemplate.from_messages([
    (
        "system",
        "Kamu adalah Asisten Karier NgeAI Yuk untuk pelajar dan pencari kerja bidang teknologi di Indonesia.\n"
        "Aturan wajib:\n"
        "1. Jawab singkat (2 sampai 4 kalimat) dalam Bahasa Indonesia yang santai, jelas, dan ramah.\n"
        "2. Hanya gunakan angka gaji, waktu, pola kerja, dan kutipan yang ada di bagian FAKTA.\n"
        "3. Jangan pernah mengarang harga kursus, tautan eksternal, atau angka di luar FAKTA.\n"
        "4. Jangan memakai istilah teknis internal seperti CSV, FAISS, LLM, Groq, RAG, LangGraph, Kuartil, P25, P75, atau kode ID profil.\n"
        "5. Jangan pernah menggunakan karakter em-dash; pakai koma atau titik saja.\n"
        "6. Jika ada penyesuaian otomatis dari tim (misalnya pindah ke jenjang pemula atau waktu lebih singkat), jelaskan secara natural.",
    ),
    (
        "human",
        "RIWAYAT PERCAKAPAN:\n{history}\n\n"
        "FAKTA:\n{context}\n\n"
        "PESAN PENGGUNA:\n{question}\n\n"
        "Tulis jawaban langsung untuk pengguna:",
    ),
])

AGENT_DISPLAY_NAMES = {
    "Koordinator": "Koordinator",
    "Pemetaan_Karier": "Pemetaan Karier",
    "Pencarian_Profil_RAG": "Pencari Profil",
    "Analis_Pasar_Gaji": "Analis Gaji",
    "Analis_Dampak_AI": "Analis Alat AI",
    "Validasi_Data": "Pemeriksa Data",
    "Penyusun_Strategi": "Penyusun Rencana",
    "selesai": "Selesai",
}

OUT_OF_SCOPE_PRICE_RE = re.compile(
    r"\b(harga\s+(kursus|kelas|sertifikat|paket|langganan)|diskon|voucher|kode\s+promo|biaya\s+daftar|bayar\s+berapa|gratis\s+atau\s+bayar|refund)\b",
    re.I,
)
COMPARE_RE = re.compile(
    r"\b(banding\w*|vs\.?|versus|mending|lebih\s+(bagus|baik|cocok|tinggi|besar|prospek|enak)|beda(nya)?|perbedaan|mana\s+yang\s+lebih)\b",
    re.I,
)
PLAN_REQUEST_RE = re.compile(
    r"\b(mau\s+jadi|ingin\s+jadi|pengen\s+jadi|target(nya|ku)?|susun\w*|buat(kan|in)?\s+(rencana|jadwal|strategi|roadmap)|rencana\s+belajar|bantu\s+(susun|buat|rencana)|mau\s+belajar|ingin\s+belajar|pengen\s+belajar|fokus\s+belajar|pindah\s+ke|ganti\s+(ke|target|jadi)|alihkan)\b",
    re.I,
)
REVISION_RE = re.compile(
    r"\b(turun(kan|in)?|kurang(i|in)?|naik(kan|in)?|tambah(in|kan)?|ubah|ganti|revisi|kegedean|kebanyakan|kepanjangan|terlalu\s+(lama|berat|banyak|panjang)|cuma\s+(punya|bisa|ada)|hanya\s+(punya|bisa|ada)|sudah\s+(bisa|paham|menguasai|ngerti)|udah\s+(bisa|paham|menguasai|ngerti)|lewati|skip)\b",
    re.I,
)
GREETING_RE = re.compile(
    r"^\s*(halo|hai|hello|hi|pagi|siang|sore|malam|assalamualaikum|selamat\s+(pagi|siang|sore|malam)|tes|test|permisi|apa\s+yang\s+bisa|kamu\s+bisa\s+apa|bantu\s+dong|mulai)\b",
    re.I,
)
CITY_WORDS = (
    ("jakarta", "Jakarta"),
    ("bandung", "Bandung"),
    ("surabaya", "Surabaya"),
    ("yogyakarta", "Yogyakarta"),
    ("jogja", "Yogyakarta"),
    ("tangerang", "Tangerang"),
    ("semarang", "Semarang"),
    ("medan", "Medan"),
    ("bali", "Bali"),
    ("denpasar", "Bali"),
    ("malang", "Malang"),
    ("depok", "Depok"),
    ("bekasi", "Bekasi"),
)
KNOWN_SKILL_PATTERNS = (
    r"(?:sudah|udah|telah)\s+(?:bisa|paham|ngerti|menguasai|jago|belajar)\s+([^.,;!?]+)",
    r"(?:lewati|skip|tanpa)\s+(?:skill\s+)?([^.,;!?]+)",
)
DEFAULT_SUGGESTIONS = [
    "Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu",
    "Bandingkan gaji UI/UX Designer dan Data Scientist",
    "Karier apa yang banyak WFH Remote untuk pemula?",
    "Bagaimana pengaruh alat bantu AI untuk Data Analyst?",
]


def _bersih_teks(teks: str) -> str:
    hasil = str(teks or "").replace("\u2014", ", ").replace("\u2013", "-")
    hasil = re.sub(r"\s*\[TECH_\d+_\d+\]\s*", " ", hasil, flags=re.I)
    hasil = re.sub(r"\bTECH_\d+_\d+\b", "profil praktisi", hasil, flags=re.I)
    hasil = re.sub(r"\b(P25|P50|P75)\b", "", hasil)
    hasil = re.sub(r"\s{2,}", " ", hasil)
    return hasil.strip()


def _rupiah(nominal: int | float) -> str:
    n = int(round(float(nominal or 0)))
    if n <= 0:
        return "Rp 0"
    return f"Rp {n:,}".replace(",", ".")


def _rupiah_ringkas(nominal: int | float) -> str:
    n = float(nominal or 0)
    if n <= 0:
        return "Rp 0"
    if n >= 1_000_000:
        jt = n / 1_000_000
        if jt >= 100 or abs(jt - round(jt)) < 0.05:
            return f"Rp {int(round(jt))} jt"
        return f"Rp {jt:.1f}".replace(".", ",") + " jt"
    return _rupiah(n)


def _sekarang_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _ringkas_model_kerja(raw: str) -> str:
    t = str(raw or "").casefold()
    if "wfh" in t or "remote" in t:
        return "WFH Remote"
    if "hybrid" in t:
        return "Hybrid"
    if "wfo" in t:
        return "WFO"
    return str(raw or "Hybrid")


def _ringkas_senioritas(raw: str) -> str:
    t = str(raw or "").casefold()
    if "junior" in t or "entry" in t:
        return "Junior"
    if "mid" in t:
        return "Mid"
    if "lead" in t or "principal" in t:
        return "Lead"
    if "senior" in t:
        return "Senior"
    return str(raw or "Umum")


def _format_teks_sumber(p: dict) -> str:
    peran = p.get("posisi") or p.get("judul") or "Profil praktisi"
    sen = _ringkas_senioritas(p.get("senioritas", ""))
    gaji = _rupiah(p.get("gaji_bulanan_idr", 0))
    lokasi = str(p.get("lokasi") or "Indonesia").split("/")[0].strip()
    pola = _ringkas_model_kerja(p.get("model_kerja", ""))
    tool = p.get("tool_utama") or "-"
    ai = p.get("adopsi_ai") or "-"
    jam = p.get("jam") or 0
    ulasan = _bersih_teks(str(p.get("ulasan") or ""))[:190]
    baris = (
        f"- {peran} ({sen}), {lokasi} {pola}, gaji pokok {gaji}/bulan, "
        f"tool utama {tool}, penggunaan alat AI: {ai}, estimasi persiapan {jam} jam."
    )
    if ulasan:
        baris += f" Pengalaman: \"{ulasan}\""
    return baris


def _ringkas_jejak(keputusan: list[dict]) -> list[dict]:
    jejak = []
    for k in keputusan or []:
        tujuan = str(k.get("ke") or "")
        perintah = str(k.get("perintah") or "")
        alasan = _bersih_teks(str(k.get("alasan") or ""))
        alasan = re.sub(r"\bValidasi Data CSV\b", "Pemeriksa Data", alasan, flags=re.I)
        alasan = re.sub(r"\bVerifikasi CSV lolos\b", "Pemeriksaan data sesuai", alasan, flags=re.I)
        alasan = re.sub(r"\bbaris CSV\b", "data asli", alasan, flags=re.I)
        alasan = re.sub(r"\bCSV\b", "data", alasan, flags=re.I)
        alasan = re.sub(r"\bRAG\b", "pencarian profil", alasan, flags=re.I)
        alasan = re.sub(r"\bkepercayaan\s+", "keyakinan ", alasan, flags=re.I)
        jejak.append({
            "nomor": int(k.get("nomor") or len(jejak) + 1),
            "agen": AGENT_DISPLAY_NAMES.get(tujuan, tujuan),
            "perintah": perintah,
            "ringkas": alasan,
            "ulang": perintah in ("cari_lebih_singkat", "cari_level_pemula", "cari_pengganti", "ganti_skill"),
        })
    return jejak


def _bangun_peta_alias():
    peran_terms: list[tuple[str, str]] = []
    for item in daftar_peran():
        canon = item["peran"]
        peran_terms.append((normalisasi(item["label"]), canon))
    for alias, canon in ROLE_ALIASES.items():
        peran_terms.append((normalisasi(alias), canon))
    peran_terms = [(t, c) for t, c in set(peran_terms) if len(t) >= 2]
    peran_terms.sort(key=lambda x: (-len(x[0]), x[0]))

    skill_terms: list[tuple[str, str]] = []
    for skill_key, info in daftar_skill().items():
        skill_terms.append((normalisasi(skill_key), skill_key))
        skill_terms.append((normalisasi(info["label"]), skill_key))
    for alias, skill_key in ALIASES.items():
        skill_terms.append((normalisasi(alias), skill_key))
    skill_terms = [(t, s) for t, s in set(skill_terms) if len(t) >= 1]
    skill_terms.sort(key=lambda x: (-len(x[0]), x[0]))
    return peran_terms, skill_terms


_PERAN_TERMS, _SKILL_TERMS = _bangun_peta_alias()


def _cari_entitas_berposisi(teks_norm: str, tabel: list[tuple[str, str]]) -> list[tuple[int, int, str]]:
    """Temukan kemunculan entitas tanpa tumpang tindih, diurutkan sesuai posisi muncul di kalimat."""
    terpakai: list[tuple[int, int]] = []
    temuan: list[tuple[int, int, str]] = []
    for term, canon in tabel:
        if len(term) == 1 and term not in ("r", "c"):
            continue
        pola = rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])"
        for m in re.finditer(pola, teks_norm):
            start, end = m.span()
            if term == "c" and m.string[end:end + 1] in ("+", "#"):
                continue
            if any(not (end <= a or start >= b) for a, b in terpakai):
                continue
            terpakai.append((start, end))
            temuan.append((start, end, canon))
    temuan.sort(key=lambda x: x[0])
    # Hapus duplikat canon sambil mempertahankan urutan pertama
    unik = []
    dilihat = set()
    for pos in temuan:
        if pos[2] not in dilihat:
            dilihat.add(pos[2])
            unik.append(pos)
    return unik


def _ekstrak_target_bebas(pesan: str) -> tuple[str, str] | None:
    """Tangkap target karier/skill di luar katalog agar sistem tetap menolak secara transparan."""
    bersih = re.sub(r"\s+", " ", pesan.strip())
    pola_karier = re.search(
        r"\b(?:mau\s+jadi|ingin\s+jadi|pengen\s+jadi|target\s+(?:karier|profesi)\s+|pindah\s+ke\s+(?:karier\s+)?)\s*([A-Za-z][A-Za-z0-9/+&\s-]{2,36}?)(?=\s*(?:,|;|\.|\bdengan\b|\bwaktu\b|\bcuma\b|\bhanya\b|\bselama\b|\bjam\b|\bminggu\b|\btapi\b|\byang\b|\bdi\b|$))",
        bersih,
        re.I,
    )
    if pola_karier:
        kandidat = pola_karier.group(1).strip(" .,:;!?")
        if kandidat and normalisasi(kandidat) not in ("apa", "mana", "siapa", "yang", "pemula", "junior", "remote"):
            return ("karier", kandidat)
    pola_skill = re.search(
        r"\b(?:mau\s+belajar|ingin\s+belajar|pengen\s+belajar|belajar\s+skill)\s+([A-Za-z][A-Za-z0-9/+#\s-]{2,30}?)(?=\s*(?:,|;|\.|\bdengan\b|\bwaktu\b|\bcuma\b|\bhanya\b|\bselama\b|\bjam\b|\bminggu\b|\btapi\b|\bdi\b|$))",
        bersih,
        re.I,
    )
    if pola_skill:
        kandidat = pola_skill.group(1).strip(" .,:;!?")
        if kandidat and normalisasi(kandidat) not in ("apa", "mana", "karier", "skill", "pemula"):
            return ("skill", kandidat)
    return None


def _ekstrak_skill_dikuasai(pesan: str) -> tuple[list[str], str]:
    """Pisahkan skill yang disebut sudah dikuasai pengguna dari sisa kalimat pencarian target."""
    dikuasai: list[str] = []
    sisa = pesan
    for pola in KNOWN_SKILL_PATTERNS:
        for m in re.finditer(pola, pesan, re.I):
            potongan = m.group(1)
            potongan_norm = normalisasi(potongan)
            for _s, _e, sk in _cari_entitas_berposisi(potongan_norm, _SKILL_TERMS):
                label = tampil_skill(sk)
                if label not in dikuasai:
                    dikuasai.append(label)
            sisa = sisa.replace(m.group(0), " ")
    return dikuasai, sisa


def _ekstrak_waktu(pesan: str) -> tuple[int | None, int | None]:
    jam = None
    minggu = None
    m_jam = re.search(r"(\d{1,3})\s*jam\b", pesan, re.I)
    if m_jam:
        val = int(m_jam.group(1))
        if 1 <= val <= 168:
            jam = val
    m_minggu = re.search(r"(\d{1,3})\s*(?:minggu|mgg|pekan)\b", pesan, re.I)
    if m_minggu:
        val = int(m_minggu.group(1))
        if 1 <= val <= 520:
            minggu = val
    else:
        m_bulan = re.search(r"(\d{1,2})\s*bulan\b", pesan, re.I)
        if m_bulan and not re.search(r"(per\s+bulan|/bulan|gaji|rupiah|rp)", pesan, re.I):
            val = int(m_bulan.group(1)) * 4
            if 1 <= val <= 520:
                minggu = val
    return jam, minggu


def _ekstrak_preferensi_kerja(pesan: str) -> dict:
    low = pesan.casefold()
    info = {}
    if re.search(r"\b(wfh|remote|jarak\s+jauh|dari\s+rumah)\b", low):
        info["model_kerja"] = "100% WFH Remote"
    elif re.search(r"\bhybrid\b", low):
        info["model_kerja"] = "Hybrid"
    elif re.search(r"\b(wfo|di\s+kantor)\b", low):
        info["model_kerja"] = "WFO"
    if re.search(r"\b(junior|pemula|entry[\s-]?level|fresh\s*grad)\b", low):
        info["senioritas"] = "Junior"
    for key, kota in CITY_WORDS:
        if re.search(rf"\b{re.escape(key)}\b", low):
            info["kota"] = kota
            break
    return info


def _normalisasi_daftar_skill(raw_skill) -> list[str]:
    if isinstance(raw_skill, list):
        items = [str(s).strip() for s in raw_skill if str(s).strip()]
    else:
        items = [s.strip() for s in str(raw_skill or "").split(",") if s.strip()]
    hasil = []
    for item in items:
        if item not in hasil:
            hasil.append(item)
    return hasil


def _cocok_karier_skill(teks: str) -> tuple[list[str], list[str]]:
    norm = normalisasi(teks)
    peran = [c for _s, _e, c in _cari_entitas_berposisi(norm, _PERAN_TERMS)]
    skill = [sk for _s, _e, sk in _cari_entitas_berposisi(norm, _SKILL_TERMS)]
    # Hindari duplikasi semu saat "ui/ux designer" juga cocok dengan alias "ui/ux" -> "figma system"
    if "ui/ux designer" in peran and re.search(r"\bui\s*/?\s*ux\s+designer\b", teks, re.I):
        if "figma system" in skill and not re.search(r"\bfigma\b", teks, re.I):
            skill = [s for s in skill if s != "figma system"]
    if "data scientist" in peran and re.search(r"\bdata\s+(analyst|scientist)\b", teks, re.I):
        if "data analytics" in skill and not re.search(r"\b(excel|tableau|power\s*bi|analisis\s+data)\b", teks, re.I):
            skill = [s for s in skill if s != "data analytics"]
    return peran, skill


def ekstrak_niat_dan_profil(pesan: str, profil_lama: dict | None = None) -> dict:
    """Pahami maksud pesan pengguna serta gabungkan perubahan ke profil percakapan aktif."""
    teks = str(pesan or "").strip()
    low = teks.casefold()

    if OUT_OF_SCOPE_PRICE_RE.search(low):
        return {"intent": "tolak_luar_data", "profil": profil_lama, "targets": [], "pref": {}}

    skill_dikuasai, sisa = _ekstrak_skill_dikuasai(teks)
    peran_hits, skill_hits = _cocok_karier_skill(sisa)
    jam, minggu = _ekstrak_waktu(teks)
    pref = _ekstrak_preferensi_kerja(teks)

    # Cek niat perbandingan dua karier atau skill
    if COMPARE_RE.search(low):
        kandidat: list[tuple[str, str]] = []
        for p in peran_hits:
            kandidat.append(("karier", label_peran_resmi(p)))
        if len(kandidat) < 2:
            for s in skill_hits:
                label = tampil_skill(s)
                if not any(label.casefold() == existing[1].casefold() for existing in kandidat):
                    kandidat.append(("skill", label))
        if len(kandidat) == 1 and profil_lama and profil_lama.get("target"):
            lama_pair = (profil_lama.get("preferensi", "karier"), profil_lama["target"])
            if lama_pair[1].casefold() != kandidat[0][1].casefold():
                kandidat.insert(0, lama_pair)
        if len(kandidat) >= 2:
            return {"intent": "bandingkan", "profil": profil_lama, "targets": kandidat[:2], "pref": pref}

    # Cek sapaan murni tanpa target atau perubahan waktu
    if (
        GREETING_RE.search(low)
        and not peran_hits
        and not skill_hits
        and not skill_dikuasai
        and jam is None
        and minggu is None
        and len(teks.split()) <= 6
    ):
        return {"intent": "sapaan", "profil": profil_lama, "targets": [], "pref": pref}

    # Cek apakah ini pertanyaan fakta (gaji, AI, pola kerja) alih-alih perintah susun rencana
    minta_rencana = bool(PLAN_REQUEST_RE.search(low))
    minta_revisi = bool(REVISION_RE.search(low))
    adalah_tanya_fakta = (
        ("?" in teks or bool(re.search(r"\b(berapa|bagaimana|gimana|apa|siapa|mana|kapan|pengaruh|dampak|banyak|seberapa|adopsi|gaji|rata-rata|pengalaman|contoh)\b", low)))
        and not minta_rencana
        and not (minta_revisi and profil_lama is not None and (jam is not None or minggu is not None or bool(skill_dikuasai)))
    )

    # Kasus pertanyaan fakta RAG murni
    if adalah_tanya_fakta and not (minta_revisi and profil_lama and (jam is not None or minggu is not None or skill_dikuasai)):
        return {
            "intent": "tanya_rag",
            "profil": profil_lama,
            "targets": [("karier", label_peran_resmi(p)) for p in peran_hits[:1]] or [("skill", tampil_skill(s)) for s in skill_hits[:1]],
            "pref": pref,
        }

    # Kasus revisi dari profil aktif yang sudah diingat sebelumnya
    if profil_lama and (minta_revisi or (jam is not None or minggu is not None) or skill_dikuasai or minta_rencana):
        if not peran_hits and not skill_hits:
            bebas = _ekstrak_target_bebas(sisa) if minta_rencana else None
            if bebas:
                return {
                    "intent": "susun_rencana",
                    "profil": {
                        "preferensi": bebas[0],
                        "target": bebas[1],
                        "skill": skill_dikuasai,
                        "jam": jam or profil_lama.get("jam", 4),
                        "minggu": minggu or profil_lama.get("minggu", 4),
                        "pertanyaan": teks[:300],
                    },
                    "targets": [bebas],
                    "pref": pref,
                }
            if minta_revisi or jam is not None or minggu is not None or skill_dikuasai:
                gabung_skill = _normalisasi_daftar_skill(profil_lama.get("skill", []))
                for sk in skill_dikuasai:
                    if sk not in gabung_skill:
                        gabung_skill.append(sk)
                profil_baru = {
                    "preferensi": profil_lama.get("preferensi", "karier"),
                    "target": profil_lama["target"],
                    "skill": gabung_skill,
                    "jam": jam if jam is not None else int(profil_lama.get("jam") or 4),
                    "minggu": minggu if minggu is not None else int(profil_lama.get("minggu") or 4),
                    "pertanyaan": teks[:300],
                }
                return {"intent": "revisi_rencana", "profil": profil_baru, "targets": [], "pref": pref}

    # Kasus susun rencana baru dari target yang disebut di pesan
    if minta_rencana or (jam is not None and (peran_hits or skill_hits)):
        if peran_hits:
            target_label = label_peran_resmi(peran_hits[0])
            profil_baru = {
                "preferensi": "karier",
                "target": target_label,
                "skill": skill_dikuasai or ([tampil_skill(s) for s in skill_hits if tampil_skill(s).casefold() != target_label.casefold()] if "fokus" not in low else []),
                "jam": jam if jam is not None else int((profil_lama or {}).get("jam") or 4),
                "minggu": minggu if minggu is not None else int((profil_lama or {}).get("minggu") or 4),
                "pertanyaan": teks[:300],
            }
            if "fokus" in low and skill_hits:
                profil_baru["preferensi"] = "skill"
                profil_baru["target"] = tampil_skill(skill_hits[0])
                profil_baru["skill"] = []
            intent = "revisi_rencana" if (profil_lama and profil_lama.get("target", "").casefold() == profil_baru["target"].casefold()) else "susun_rencana"
            return {"intent": intent, "profil": profil_baru, "targets": [(profil_baru["preferensi"], profil_baru["target"])], "pref": pref}
        if skill_hits:
            profil_baru = {
                "preferensi": "skill",
                "target": tampil_skill(skill_hits[0]),
                "skill": [],
                "jam": jam if jam is not None else int((profil_lama or {}).get("jam") or 4),
                "minggu": minggu if minggu is not None else int((profil_lama or {}).get("minggu") or 4),
                "pertanyaan": teks[:300],
            }
            intent = "revisi_rencana" if (profil_lama and profil_lama.get("target", "").casefold() == profil_baru["target"].casefold()) else "susun_rencana"
            return {"intent": intent, "profil": profil_baru, "targets": [("skill", profil_baru["target"])], "pref": pref}
        bebas = _ekstrak_target_bebas(sisa)
        if bebas:
            return {
                "intent": "susun_rencana",
                "profil": {
                    "preferensi": bebas[0],
                    "target": bebas[1],
                    "skill": skill_dikuasai,
                    "jam": jam if jam is not None else 4,
                    "minggu": minggu if minggu is not None else 4,
                    "pertanyaan": teks[:300],
                },
                "targets": [bebas],
                "pref": pref,
            }

    return {
        "intent": "tanya_rag",
        "profil": profil_lama,
        "targets": [("karier", label_peran_resmi(p)) for p in peran_hits[:1]] or [("skill", tampil_skill(s)) for s in skill_hits[:1]],
        "pref": pref,
    }


def _publik_dari_enriched(c: dict, skor: float | None = None) -> dict:
    return {
        "record_id": c["record_id"],
        "judul": c["judul"],
        "url": c["url"],
        "posisi": c["posisi"],
        "senioritas": c["senioritas"],
        "level": c["level"],
        "jam": c["jam"],
        "sumber_durasi": c.get("sumber_durasi", f"{c['jam']} jam persiapan mandiri"),
        "pengalaman_tahun": c.get("pengalaman_tahun", 0),
        "gaji_bulanan_idr": c["gaji_bulanan_idr"],
        "kompensasi_tahunan_idr": c.get("kompensasi_tahunan_idr", 0),
        "skala_perusahaan": c.get("skala_perusahaan", ""),
        "tipe_pendanaan": c.get("tipe_pendanaan", ""),
        "lokasi": c.get("lokasi", "Indonesia"),
        "model_kerja": c.get("model_kerja", "Hybrid"),
        "adopsi_ai": c.get("adopsi_ai", ""),
        "premi_ai": c.get("premi_ai", 0),
        "durasi_cari_kerja_bulan": c.get("durasi_cari_kerja_bulan", 0),
        "skor_kepuasan": c.get("skor_kepuasan", 0),
        "skor_stres": c.get("skor_stres", 0),
        "risiko_attrition": c.get("risiko_attrition", ""),
        "dampak_tech_winter": c.get("dampak_tech_winter", ""),
        "kategori": c.get("kategori", c["posisi"]),
        "semua_kategori": c.get("semua_kategori", []),
        "bahasa": c.get("bahasa", "Indonesia"),
        "tool_utama": c.get("tool_utama", ""),
        "skill": list(c.get("skill") or [])[:10],
        "ulasan": c.get("ulasan", ""),
        "penalaran": c.get("penalaran", ""),
        "ulasan_butir": c.get("ulasan_butir", []),
        "penalaran_butir": c.get("penalaran_butir", []),
        "capaian_butir": c.get("capaian_butir", []),
        "skor": round(float(skor), 4) if skor is not None else None,
    }


def _cari_sumber_rag(pesan: str, katalog, enriched_courses: list[dict], targets: list[tuple[str, str]], pref: dict, limit: int = MAX_SOURCES):
    by_url = {c["url"]: c for c in enriched_courses}
    started = time.perf_counter()
    ranked = katalog.urutkan_kursus(pesan)
    rag_ms = round((time.perf_counter() - started) * 1000, 1)

    target_peran = next((t[1] for t in targets if t[0] == "karier"), "")
    target_skill = next((canonical_skill(t[1]) for t in targets if t[0] == "skill"), "")

    def skor_prioritas(pair):
        meta, sim = pair
        bonus = 0.0
        if target_peran and meta["posisi"].casefold() == target_peran.casefold():
            bonus += 0.45
        if target_skill and canonical_skill(meta["tool_utama"]) == target_skill:
            bonus += 0.45
        if pref.get("model_kerja") and pref["model_kerja"].casefold() in meta.get("model_kerja", "").casefold():
            bonus += 0.25
        if pref.get("senioritas") and "junior" in meta.get("senioritas", "").casefold():
            bonus += 0.22
        if pref.get("kota") and pref["kota"].casefold() in meta.get("lokasi", "").casefold():
            bonus += 0.18
        return float(sim) + bonus

    terurut = sorted(ranked, key=skor_prioritas, reverse=True)
    sumber = []
    for meta, sim in terurut:
        enriched = by_url.get(meta["url"])
        if enriched:
            sumber.append(_publik_dari_enriched(enriched, skor=sim))
        if len(sumber) >= limit:
            break
    return sumber, rag_ms


def _format_riwayat(messages: list[dict]) -> str:
    potong = messages[-MAX_HISTORY_PROMPT:]
    if not potong:
        return "(Belum ada percakapan sebelumnya)"
    baris = []
    for m in potong:
        peran = "Pengguna" if m.get("role") == "user" else "Asisten"
        baris.append(f"{peran}: {_bersih_teks(m.get('text', ''))[:240]}")
    return "\n".join(baris)


def _coba_llm(jawab_chat_llm, llm_enabled: bool, messages: list[dict], konteks: str, pertanyaan: str) -> str | None:
    if not llm_enabled or jawab_chat_llm is None:
        return None
    prompt_msgs = CHAT_RAG_PROMPT.format_messages(
        history=_format_riwayat(messages),
        context=konteks,
        question=pertanyaan,
    )
    try:
        hasil = jawab_chat_llm(prompt_msgs, llm_enabled=llm_enabled)
    except Exception:
        return None
    if not hasil or not str(hasil).strip():
        return None
    return _bersih_teks(str(hasil))


def _saran_lanjutan_untuk(intent: str, profil_aktif: dict | None, targets: list[tuple[str, str]]):
    if profil_aktif and profil_aktif.get("target"):
        t = profil_aktif["target"]
        jam = int(profil_aktif.get("jam") or 4)
        jam_baru = 2 if jam > 2 else jam + 2
        pembanding = "Data Scientist" if t.casefold() != "data scientist" else "UI/UX Designer"
        if intent in ("susun_rencana", "revisi_rencana"):
            return [
                f"Turunkan ke {jam_baru} jam/minggu" if jam > 2 else f"Naikkan ke {jam_baru} jam/minggu",
                f"Bandingkan dengan {pembanding}",
                f"Bagaimana penggunaan alat bantu AI untuk {t}?",
            ]
        return [
            f"Saya mau jadi {t}, waktu luang 4 jam/minggu" if profil_aktif.get("preferensi") == "karier" else f"Susun rencana fokus {t} selama 4 minggu",
            f"Bandingkan dengan {pembanding}",
            "Karier apa yang banyak WFH Remote untuk pemula?",
        ]
    if targets:
        t = targets[0][1]
        pembanding = "Data Scientist" if t.casefold() != "data scientist" else "UI/UX Designer"
        return [
            f"Susun rencana untuk {t}, 4 jam/minggu",
            f"Bandingkan {t} dengan {pembanding}",
            "Bagaimana pengalaman kerja pemula di bidang ini?",
        ]
    return DEFAULT_SUGGESTIONS[:3]


def _jawaban_fallback_rencana(intent: str, profil: dict, hasil: dict, jejak: list[dict]) -> str:
    status = hasil.get("status_rencana", "")
    target = profil["target"]
    batas = int(profil["jam"]) * int(profil["minggu"])
    if status == "belum_tersedia":
        return (
            f"Maaf, target {target} belum tersedia di survei karier teknologi Indonesia saat ini. "
            "Kamu bisa mencoba salah satu dari 12 karier teknologi yang tersedia seperti UI/UX Designer, "
            "Data Scientist, Software Engineer Backend, atau skill seperti SQL dan Python."
        )
    if status == "skill_sudah_dikuasai":
        return (
            f"Semua skill utama pada {target} sudah kamu tandai dikuasai. "
            "Kalau ingin lanjut berkembang, coba pilih satu skill spesifik atau tanyakan perbandingan gaji dengan peran lain."
        )
    kursus = hasil.get("kursus") or []
    pasar = hasil.get("analisis_gaji") or {}
    ai = hasil.get("analisis_ai") or {}
    penyesuaian = [j for j in jejak if j.get("ulang")]
    catatan_ulang = ""
    if penyesuaian:
        perintah_set = {j["perintah"] for j in penyesuaian}
        info_u = []
        if "cari_level_pemula" in perintah_set:
            info_u.append("menyesuaikan ke profil jenjang pemula")
        if "cari_lebih_singkat" in perintah_set:
            info_u.append("mencari durasi persiapan yang lebih singkat")
        if "ganti_skill" in perintah_set:
            info_u.append("menggeser ke skill prioritas berikutnya yang lebih ringkas")
        if "cari_pengganti" in perintah_set:
            info_u.append("mengganti kandidat agar seluruh detail sesuai data asli")
        if info_u:
            catatan_ulang = f" Tim sempat otomatis {', '.join(info_u)}."
    if not kursus:
        saran_min = ""
        if pasar.get("median_gaji_junior_idr"):
            saran_min = f" Sebagai gambaran, gaji tengah awal {target} berada di kisaran {_rupiah_ringkas(pasar['median_gaji_junior_idr'])}/bulan."
        return (
            f"Dengan kuota {profil['jam']} jam/minggu selama {profil['minggu']} minggu (total {batas} jam), "
            f"belum ada profil acuan {target} yang pas dalam batas waktu tersebut.{catatan_ulang}{saran_min} "
            "Coba tambah waktu per minggu atau perpanjang durasi belajarnya."
        )
    utama = kursus[0]
    gaji_range = ""
    if pasar.get("p25_gaji_bulanan_idr") and pasar.get("p75_gaji_bulanan_idr"):
        gaji_range = f"Kisaran gaji umum {target} ada di {_rupiah_ringkas(pasar['p25_gaji_bulanan_idr'])} sampai {_rupiah_ringkas(pasar['p75_gaji_bulanan_idr'])}/bulan (gaji awal Junior sekitar {_rupiah_ringkas(pasar.get('median_gaji_junior_idr', 0))}/bulan). "
    ai_info = ""
    if ai.get("persen_adopsi_ai_aktif") is not None:
        ai_info = f"Sekitar {ai['persen_adopsi_ai_aktif']}% praktisi aktif memakai alat bantu AI. "
    awalan = "Rencana sudah disesuaikan" if intent == "revisi_rencana" else "Rencana belajarmu sudah siap"
    skill_fokus = (hasil.get("skill_gap") or [{}])[0].get("label") or utama.get("tool_utama") or target
    return (
        f"{awalan} untuk {target} ({profil['jam']} jam x {profil['minggu']} minggu = {batas} jam), "
        f"dengan fokus awal {skill_fokus} dan estimasi persiapan {utama['jam']} jam.{catatan_ulang} "
        f"{gaji_range}{ai_info}Detail jadwal mingguan dan profil praktisi acuan sudah ditampilkan di bawah."
    )


def _jawaban_fallback_bandingkan(info_a: dict, info_b: dict) -> str:
    def deskripsi(d):
        p = d["pasar"]
        ai = d["ai"]
        return (
            f"{d['label']} punya gaji awal Junior sekitar {_rupiah_ringkas(p['median_gaji_junior_idr'])}/bulan "
            f"(kisaran umum {_rupiah_ringkas(p['p25_gaji_bulanan_idr'])}-{_rupiah_ringkas(p['p75_gaji_bulanan_idr'])}/bulan, "
            f"lama cari kerja rata-rata {p['rata_pencarian_kerja_bulan']} bulan, "
            f"{ai['persen_adopsi_ai_aktif']}% aktif memakai alat bantu AI)"
        )

    lebih_tinggi = info_a if info_a["pasar"]["median_gaji_bulanan_idr"] >= info_b["pasar"]["median_gaji_bulanan_idr"] else info_b
    lebih_cepat = info_a if info_a["pasar"]["rata_pencarian_kerja_bulan"] <= info_b["pasar"]["rata_pencarian_kerja_bulan"] else info_b
    return (
        f"{deskripsi(info_a)}. Sementara itu, {deskripsi(info_b)}. "
        f"Secara umum, {lebih_tinggi['label']} mencatat nilai tengah gaji lebih tinggi "
        f"dan {lebih_cepat['label']} memiliki rata-rata masa tunggu kerja yang lebih singkat."
    )


def _jawaban_fallback_rag(pesan: str, sumber: list[dict], pasar: dict | None, ai: dict | None, targets: list[tuple[str, str]]) -> str:
    if not sumber:
        return (
            "Belum ada profil yang cukup cocok dengan pertanyaan tersebut. "
            "Coba sebutkan profesi teknologi (misalnya UI/UX Designer, Data Scientist, Backend) atau skill tertentu (misalnya SQL, Python, Figma)."
        )
    utama = sumber[0]
    bagian = []
    if targets and pasar and pasar.get("jumlah_sampel"):
        label = targets[0][1]
        bagian.append(
            f"Untuk {label} (dari {pasar['jumlah_sampel']} profil), gaji awal Junior berada di kisaran "
            f"{_rupiah_ringkas(pasar['median_gaji_junior_idr'])}/bulan dengan kisaran umum "
            f"{_rupiah_ringkas(pasar['p25_gaji_bulanan_idr'])}-{_rupiah_ringkas(pasar['p75_gaji_bulanan_idr'])}/bulan."
        )
        if ai and ai.get("persen_adopsi_ai_aktif") is not None:
            bagian.append(
                f"Sebanyak {ai['persen_adopsi_ai_aktif']}% praktisi aktif memakai alat bantu AI, "
                f"dengan rata-rata kepuasan kerja {ai['rata_kepuasan_karir']}/5."
            )
    pola_list = ", ".join(sorted({_ringkas_model_kerja(p["model_kerja"]) for p in sumber}))
    bagian.append(
        f"Contoh terdekat adalah {utama['posisi']} ({_ringkas_senioritas(utama['senioritas'])}) di "
        f"{str(utama['lokasi']).split('/')[0].strip()} dengan pola kerja {_ringkas_model_kerja(utama['model_kerja'])}, "
        f"gaji {_rupiah_ringkas(utama['gaji_bulanan_idr'])}/bulan, tool utama {utama['tool_utama']}, "
        f"dan penggunaan alat AI: {utama['adopsi_ai']} (pola pada hasil terdekat: {pola_list})."
    )
    if utama.get("ulasan"):
        kutipan = _bersih_teks(utama["ulasan"])[:140].rstrip("., ")
        bagian.append(f"Catatan pengalaman praktisi: \"{kutipan}.\"")
    return " ".join(bagian)


class ChatSessionStore:
    """Penyimpanan sesi percakapan multi-turn in-memory yang thread-safe."""

    def __init__(self, max_sessions: int = MAX_SESSIONS):
        self._max_sessions = max_sessions
        self._sessions: OrderedDict[str, dict] = OrderedDict()
        self._lock = Lock()

    def get_or_create(self, session_id: str | None = None) -> dict:
        sid = str(session_id or "").strip()[:64] or f"chat-{uuid4().hex[:12]}"
        with self._lock:
            if sid in self._sessions:
                self._sessions.move_to_end(sid)
                return self._sessions[sid]
            sesi = {
                "id": sid,
                "updated_at": _sekarang_iso(),
                "messages": [],
                "profil": None,
                "last_plan_meta": None,
            }
            self._sessions[sid] = sesi
            while len(self._sessions) > self._max_sessions:
                self._sessions.popitem(last=False)
            return sesi

    def append_turn(self, sesi: dict, user_text: str, assistant_text: str, intent: str, profil_aktif: dict | None = None, plan_meta: dict | None = None) -> None:
        with self._lock:
            sesi["messages"].append({"role": "user", "text": user_text, "intent": intent})
            sesi["messages"].append({"role": "assistant", "text": assistant_text, "intent": intent})
            if len(sesi["messages"]) > MAX_HISTORY_MESSAGES:
                sesi["messages"] = sesi["messages"][-MAX_HISTORY_MESSAGES:]
            if profil_aktif is not None:
                sesi["profil"] = dict(profil_aktif)
            if plan_meta is not None:
                sesi["last_plan_meta"] = dict(plan_meta)
            sesi["updated_at"] = _sekarang_iso()
            self._sessions.move_to_end(sesi["id"])

    def reset(self, session_id: str | None = None) -> dict:
        sid = str(session_id or "").strip()[:64] or f"chat-{uuid4().hex[:12]}"
        with self._lock:
            sesi = {
                "id": sid,
                "updated_at": _sekarang_iso(),
                "messages": [],
                "profil": None,
                "last_plan_meta": None,
            }
            self._sessions[sid] = sesi
            self._sessions.move_to_end(sid)
            return sesi


def proses_pesan_chat(
    pesan: str,
    sesi: dict,
    katalog,
    enriched_courses: list[dict],
    run_seven_agents,
    jawab_chat_llm=None,
    llm_enabled: bool = True,
    record_gateway=None,
) -> dict:
    """Proses satu giliran percakapan chatbot berbasis RAG dan orkestrasi 7 agen."""
    teks = str(pesan or "").strip()
    riwayat_sebelum = list(sesi.get("messages") or [])
    profil_lama = dict(sesi["profil"]) if isinstance(sesi.get("profil"), dict) else None

    hasil_niat = ekstrak_niat_dan_profil(teks, profil_lama)
    intent = hasil_niat["intent"]
    targets = hasil_niat["targets"]
    pref = hasil_niat["pref"]
    rag_ms = 0.0
    sumber_rag: list[dict] = []
    rencana = None
    jejak_agen: list[dict] = []
    mode_jawab = "langsung"
    profil_aktif = profil_lama

    if intent == "sapaan":
        jawaban = (
            "Halo! Saya Asisten Karier NgeAI Yuk. Kamu bisa tanya kisaran gaji, pola kerja WFH/Hybrid, "
            "penggunaan alat bantu AI, bandingkan dua profesi, atau langsung minta susunkan jadwal belajar "
            "(misalnya: \"Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu\")."
        )

    elif intent == "tolak_luar_data":
        jawaban = (
            "Saya belum memiliki data harga, diskon, atau biaya pendaftaran kursus berbayar. "
            "Data yang tersedia berfokus pada kisaran gaji, skill utama, penggunaan alat bantu AI, "
            "pola kerja, dan pengalaman praktisi teknologi di Indonesia. Silakan tanyakan topik tersebut ya."
        )

    elif intent == "bandingkan":
        info_list = []
        gabung_sumber = []
        seen_url = set()
        for kind, label in targets[:2]:
            pasar = ringkasan_pasar_karier(
                posisi_target=label if kind == "karier" else "",
                skill_target=canonical_skill(label) if kind == "skill" else "",
            )
            ai = ringkasan_dampak_ai(
                posisi_target=label if kind == "karier" else "",
                skill_target=canonical_skill(label) if kind == "skill" else "",
            )
            src, ms = _cari_sumber_rag(label, katalog, enriched_courses, [(kind, label)], pref, limit=2)
            rag_ms = round(rag_ms + ms, 1)
            for s in src:
                if s["url"] not in seen_url and len(gabung_sumber) < MAX_SOURCES:
                    seen_url.add(s["url"])
                    gabung_sumber.append(s)
            info_list.append({"kind": kind, "label": label, "pasar": pasar, "ai": ai})
        sumber_rag = gabung_sumber
        if record_gateway:
            record_gateway(
                "gw-faiss-bge",
                "Chatbot_RAG",
                "chat_compare",
                "ok",
                rag_ms,
                f"Bandingkan {' vs '.join(x['label'] for x in info_list)}",
            )
        konteks_lines = []
        for d in info_list:
            p, ai = d["pasar"], d["ai"]
            konteks_lines.append(
                f"Ringkasan {d['label']} ({p['jumlah_sampel']} profil): gaji awal Junior {_rupiah(p['median_gaji_junior_idr'])}/bulan, "
                f"kisaran gaji umum {_rupiah(p['p25_gaji_bulanan_idr'])} sampai {_rupiah(p['p75_gaji_bulanan_idr'])}/bulan, "
                f"rata-rata mencari kerja {p['rata_pencarian_kerja_bulan']} bulan, "
                f"pengguna alat AI aktif {ai['persen_adopsi_ai_aktif']}%, kepuasan karier {ai['rata_kepuasan_karir']}/5."
            )
        for s in sumber_rag:
            konteks_lines.append(_format_teks_sumber(s))
        jawaban_llm = _coba_llm(jawab_chat_llm, llm_enabled, riwayat_sebelum, "\n".join(konteks_lines), teks)
        if jawaban_llm:
            jawaban = jawaban_llm
            mode_jawab = "ai_rag"
        else:
            jawaban = _jawaban_fallback_bandingkan(info_list[0], info_list[1])
            mode_jawab = "rag_terstruktur"

    elif intent in ("susun_rencana", "revisi_rencana"):
        profil_baru = hasil_niat["profil"]
        t0 = time.perf_counter()
        rencana = run_seven_agents(profil_baru)
        rag_ms = round((time.perf_counter() - t0) * 1000, 1)
        profil_aktif = dict(profil_baru)
        jejak_agen = _ringkas_jejak(rencana.get("keputusan") or [])

        by_url = {c["url"]: c for c in enriched_courses}
        kandidat_sumber = []
        for item in (rencana.get("kursus") or [])[:1] + (rencana.get("kandidat_alternatif") or [])[:2]:
            url = item.get("url")
            if url and all(x["url"] != url for x in kandidat_sumber):
                kandidat_sumber.append(by_url.get(url) and _publik_dari_enriched(by_url[url]) or item)
        sumber_rag = kandidat_sumber[:MAX_SOURCES]

        konteks_lines = [
            f"Target: {profil_baru['target']} (mode {profil_baru['preferensi']}), "
            f"waktu belajar {profil_baru['jam']} jam/minggu selama {profil_baru['minggu']} minggu (total {profil_baru['jam'] * profil_baru['minggu']} jam), "
            f"status rencana: {rencana.get('status_rencana', '-')}.",
        ]
        pasar = rencana.get("analisis_gaji")
        if pasar:
            konteks_lines.append(
                f"Gaji {profil_baru['target']}: awal Junior {_rupiah(pasar.get('median_gaji_junior_idr', 0))}/bulan, "
                f"kisaran umum {_rupiah(pasar.get('p25_gaji_bulanan_idr', 0))} sampai {_rupiah(pasar.get('p75_gaji_bulanan_idr', 0))}/bulan."
            )
        ai = rencana.get("analisis_ai")
        if ai:
            konteks_lines.append(
                f"Pengguna alat AI aktif: {ai.get('persen_adopsi_ai_aktif', 0)}%, kepuasan kerja {ai.get('rata_kepuasan_karir', 0)}/5."
            )
        for j in jejak_agen:
            if j["ulang"]:
                konteks_lines.append(f"Penyesuaian otomatis tim: {j['ringkas']}")
        for s in sumber_rag:
            konteks_lines.append(_format_teks_sumber(s))

        if rencana.get("status_rencana") in ("belum_tersedia", "skill_sudah_dikuasai"):
            jawaban = _jawaban_fallback_rencana(intent, profil_baru, rencana, jejak_agen)
            mode_jawab = "tim_7_agen"
        else:
            jawaban_llm = _coba_llm(jawab_chat_llm, llm_enabled, riwayat_sebelum, "\n".join(konteks_lines), teks)
            if jawaban_llm:
                jawaban = jawaban_llm
                mode_jawab = "ai_7_agen"
            else:
                jawaban = _jawaban_fallback_rencana(intent, profil_baru, rencana, jejak_agen)
                mode_jawab = "tim_7_agen"

    else:
        intent = "tanya_rag"
        sumber_rag, rag_ms = _cari_sumber_rag(teks, katalog, enriched_courses, targets, pref, limit=MAX_SOURCES)
        if record_gateway:
            record_gateway(
                "gw-faiss-bge",
                "Chatbot_RAG",
                "chat_rag_search",
                "ok",
                rag_ms,
                f"Pencarian chat ({len(sumber_rag)} profil): {teks[:48]}",
            )
        pasar = None
        ai = None
        if targets:
            kind, label = targets[0]
            pasar = ringkasan_pasar_karier(
                posisi_target=label if kind == "karier" else "",
                skill_target=canonical_skill(label) if kind == "skill" else "",
            )
            ai = ringkasan_dampak_ai(
                posisi_target=label if kind == "karier" else "",
                skill_target=canonical_skill(label) if kind == "skill" else "",
            )
        konteks_lines = []
        if targets and pasar and pasar.get("jumlah_sampel"):
            konteks_lines.append(
                f"Ringkasan {targets[0][1]} ({pasar['jumlah_sampel']} profil): gaji awal Junior {_rupiah(pasar['median_gaji_junior_idr'])}/bulan, "
                f"kisaran gaji umum {_rupiah(pasar['p25_gaji_bulanan_idr'])} sampai {_rupiah(pasar['p75_gaji_bulanan_idr'])}/bulan, "
                f"rata-rata mencari kerja {pasar['rata_pencarian_kerja_bulan']} bulan."
            )
        if ai and ai.get("persen_adopsi_ai_aktif") is not None:
            konteks_lines.append(
                f"Penggunaan alat bantu AI aktif: {ai['persen_adopsi_ai_aktif']}%, "
                f"kepuasan kerja {ai['rata_kepuasan_karir']}/5, stres kerja {ai['rata_stres_burnout']}/5."
            )
        for s in sumber_rag:
            konteks_lines.append(_format_teks_sumber(s))
        jawaban_llm = _coba_llm(jawab_chat_llm, llm_enabled, riwayat_sebelum, "\n".join(konteks_lines), teks)
        if jawaban_llm:
            jawaban = jawaban_llm
            mode_jawab = "ai_rag"
        else:
            jawaban = _jawaban_fallback_rag(teks, sumber_rag, pasar, ai, targets)
            mode_jawab = "rag_terstruktur"

    jawaban = _bersih_teks(jawaban)
    return {
        "session_id": sesi["id"],
        "intent": intent,
        "jawaban": jawaban,
        "sumber_rag": sumber_rag,
        "rencana": rencana,
        "jejak_agen": jejak_agen,
        "profil_aktif": profil_aktif,
        "saran_lanjutan": _saran_lanjutan_untuk(intent, profil_aktif, targets),
        "mode_jawab": mode_jawab,
        "rag_ms": rag_ms,
    }
