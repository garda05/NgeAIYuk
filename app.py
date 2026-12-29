import argparse
import json
import logging
import os
import random
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from threading import Event, Lock, Thread
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

from alur import JUMLAH_OPSI_LLM, bangun_alur
from chatbot import ChatSessionStore, proses_pesan_chat
from katalog import (
    KatalogKursus,
    baris_katalog,
    bukti_capaian,
    canonical_peran,
    canonical_skill,
    daftar_peran,
    daftar_skill,
    kalimat_capaian,
    metadata_dari_baris,
    normalisasi,
    ringkasan_dampak_ai,
    ringkasan_pasar_karier,
)
from main import CACHE, jam_positif
from model_bahasa import GROQ_MODEL, GROQ_URL, ModelGroq, baca_pengaturan, buat_model, pengaturan_groq
from model_lokal import ModelLokal, cek_aset_model
from office_state import OfficeStore
import simulasi

BASE = Path(__file__).resolve().parent
WEB = BASE / "web"
FILES = {
    "/app.css": (WEB / "app.css", "text/css; charset=utf-8"),
    "/app.js": (WEB / "app.js", "text/javascript; charset=utf-8"),
    "/simile-visuals.js": (WEB / "simile-visuals.js", "text/javascript; charset=utf-8"),
    "/navraa-features.js": (WEB / "navraa-features.js", "text/javascript; charset=utf-8"),
    "/office.css": (WEB / "office.css", "text/css; charset=utf-8"),
    "/office.js": (WEB / "office.js", "text/javascript; charset=utf-8"),
    "/office-3d.js": (WEB / "office-3d.js", "text/javascript; charset=utf-8"),
    "/office-2d.js": (WEB / "office-2d.js", "text/javascript; charset=utf-8"),
    "/office-objects.js": (WEB / "office-objects.js", "text/javascript; charset=utf-8"),
    "/vendor/three.module.min.js": (WEB / "vendor" / "three.module.min.js", "text/javascript; charset=utf-8"),
    "/graf.svg": (BASE / "graf.svg", "image/svg+xml"),
    "/media/hero-agentic.mp4": (WEB / "media" / "hero-agentic.mp4", "video/mp4"),
    "/media/hero-llm-rag.mp4": (WEB / "media" / "hero-llm-rag.mp4", "video/mp4"),
    "/media/hero-ai-poster.jpg": (WEB / "media" / "hero-ai-poster.jpg", "image/jpeg"),
    "/fonts/dm-sans-latin-wght-normal.woff2": (WEB / "fonts" / "dm-sans-latin-wght-normal.woff2", "font/woff2"),
}
PERTANYAAN_DEFAULT = "Profil praktisi mana yang paling relevan sebagai acuan awal untuk menyiapkan target karier ini?"


def validasi_profil(data):
    if not isinstance(data, dict):
        raise ValueError("Kirim profil persiapan karier dengan format yang valid.")

    def ambil_teks(kolom, label, batas):
        nilai = data.get(kolom, "")
        if not isinstance(nilai, str) or len(nilai) > batas:
            raise ValueError(f"{label} maksimal {batas} karakter.")
        return nilai.strip()

    preferensi = data.get("preferensi", "karier")
    if preferensi not in ("skill", "karier"):
        raise ValueError("Pilih tujuan fokus satu skill atau jalur karier.")
    kolom = "peran" if "target" not in data and preferensi == "karier" else "target"
    target = ambil_teks(kolom, "Target", 100)
    if not target or (preferensi == "skill" and "," in target):
        raise ValueError("Isi satu nama skill." if preferensi == "skill" else "Isi nama karier yang dituju.")
    jam, minggu = data.get("jam"), data.get("minggu")
    if type(jam) is not int or type(minggu) is not int or not (1 <= jam <= 168 and 1 <= minggu <= 520):
        raise ValueError("Isi jam per minggu (1 sampai 168) dan jumlah minggu (1 sampai 520) dengan bilangan bulat.")
    jurusan = ambil_teks("jurusan", "Jurusan", 100)
    skill = data.get("skill", "")
    if isinstance(skill, list):
        skill_list = [str(item).strip() for item in skill if str(item).strip()]
    else:
        skill_text = ambil_teks("skill", "Daftar skill", 500)
        skill_list = [item.strip() for item in skill_text.split(",") if item.strip()]
    pertanyaan = ambil_teks("pertanyaan", "Pertanyaan", 300)
    return {
        "jurusan": jurusan,
        "preferensi": preferensi,
        "target": target,
        "skill": skill_list,
        "jam": jam,
        "minggu": minggu,
        "pertanyaan": pertanyaan or PERTANYAAN_DEFAULT,
    }


def jawab_model(kursus, pertanyaan, collector=None):
    with buat_model(CACHE) as model:
        hasil = model.jawab(kursus, pertanyaan)
        if collector is not None and model.last_telemetry:
            collector.append(model.last_telemetry)
        return hasil


def _bersih_emdash(teks: str) -> str:
    return " ".join(str(teks or "").replace("\u2014", " - ").replace("\u2013", "-").split())


def _rupiah(nominal: int) -> str:
    return f"Rp {int(nominal or 0):,}".replace(",", ".")


def _susun_materi_cadangan(course: dict, bab_nomor: int, bab_teks: str, target: str) -> dict:
    posisi = course.get("posisi") or course.get("kategori") or target or "Profesi Digital"
    tool = course.get("tool_utama") or (course.get("skill") or ["Tool Utama"])[0]
    skala = course.get("skala_perusahaan") or "perusahaan teknologi Indonesia"
    lokasi = course.get("lokasi") or "Indonesia"
    model_kerja = course.get("model_kerja") or "Hybrid"
    senioritas = course.get("senioritas") or "Junior / Entry-Level"
    gaji_str = _rupiah(course.get("gaji_bulanan_idr") or 0)
    adopsi_ai = course.get("adopsi_ai") or "Cukup Sering"
    bab_fokus = (bab_teks.split(".")[0].split("(")[0].strip() or bab_teks).strip(" '\"")
    gabung = f"{target} {posisi} {tool} {bab_teks}".lower()

    if any(k in gabung for k in ("ui/ux", "ux", "figma", "design tokens", "wireframe", "css3")):
        judul_id = f"Tahap {bab_nomor}: Praktik {tool} untuk {posisi} ({senioritas})"
        ringkasan = (
            f"Fokus minggu ini ({bab_fokus}) diterjemahkan ke latihan nyata berbasis standar {posisi} di {skala} "
            f"({lokasi}, acuan gaji {gaji_str}/bulan)."
        )
        poin = [
            f"Audit alur pengguna: pilih 1 layar transaksi atau pendaftaran produk lokal, lalu petakan 3 titik friksi sebelum membuka {tool}.",
            f"Bangun komponen rapi dengan {tool}: susun variabel warna, skala tipografi, serta Auto Layout / komponen modular yang konsisten.",
            f"Manfaatkan workflow AI ({adopsi_ai}): gunakan AI untuk eksplorasi copywriting antarmuka dan skenario edge-case (loading, kosong, gagal).",
        ]
        latihan = (
            f"Buka Figma atau editor kode gratis selama 30 menit, buat ulang 1 halaman utama + 1 kondisi kosong/error menggunakan {tool}, "
            "lalu catat alasan setiap keputusan tata letaknya dalam 4 kalimat Bahasa Indonesia."
        )
        hasil = f"1 tautan komponen/prototipe {tool} + lembar studi kasus singkat berstandar {skala} untuk portofolio {posisi}."
    elif any(k in gabung for k in ("sql", "data", "analytics", "database", "r", "scala")):
        judul_id = f"Tahap {bab_nomor}: Praktik Analisis {tool} untuk {posisi}"
        ringkasan = (
            f"Fokus minggu ini ({bab_fokus}) diarahkan ke studi kasus pengolahan data ala praktisi {posisi} di {skala} "
            f"({model_kerja}, acuan kompensasi {gaji_str}/bulan)."
        )
        poin = [
            f"Pemeriksaan kualitas data: kenali skema tabel, tangani nilai kosong, dan pastikan definisi metrik konsisten di {tool}.",
            f"Penyusunan kueri & agregasi: tulis skrip {tool} yang menjawab pertanyaan bisnis nyata (retensi pengguna, tren transaksi, atau anomali).",
            f"Kolaborasi dengan AI ({adopsi_ai}): pakai asisten AI untuk memeriksa optimasi kueri, lalu verifikasi kebenaran angkanya secara manual.",
        ]
        latihan = (
            f"Ambil 1 dataset CSV publik Indonesia, tulis 3 analisis utama menggunakan {tool} dalam 30 menit, "
            "dan rangkum 2 rekomendasi keputusan bisnis dari angka yang kamu temukan."
        )
        hasil = f"1 berkas analisis {tool} bersih beserta ringkasan metrik bisnis siap lampir di portofolio {posisi}."
    elif any(k in gabung for k in ("python", "machine learning", "ml", "ai")):
        judul_id = f"Tahap {bab_nomor}: Pemrograman & Otomasi {tool} untuk {posisi}"
        ringkasan = (
            f"Mengacu pada standar praktisi {posisi} ({senioritas}) di {skala}, fokus {bab_fokus} melatih penulisan "
            f"kode {tool} yang modular, teruji, dan terintegrasi dengan workflow AI ({adopsi_ai})."
        )
        poin = [
            f"Struktur fungsi modular: pisahkan pembacaan data, logika pemrosesan {tool}, dan validasi keluaran agar kode mudah dirawat.",
            "Evaluasi terukur: uji skrip pada kasus batas (input kosong, format rusak) dan catat waktu eksekusi serta akurasinya.",
            f"Produktivitas berbantuan AI ({adopsi_ai}): manfaatkan AI untuk menyusun unit test, sementara logika inti tetap kamu kendalikan penuh.",
        ]
        latihan = (
            f"Tulis 1 modul {tool} sekitar 25-40 baris di VS Code atau notebook yang memproses data nyata dan menyertakan minimal 2 pengujian otomatis."
        )
        hasil = f"1 repositori/skrip {tool} lengkap dengan contoh input-output dan catatan README berbahasa Indonesia."
    elif any(k in gabung for k in ("typescript", "javascript", "frontend", "fullstack", "php", "laravel", "go", "java", "rust", "dart")):
        judul_id = f"Tahap {bab_nomor}: Rekayasa Aplikasi dengan {tool} ({posisi})"
        ringkasan = (
            f"Mengacu pada profil {posisi} di {skala} ({lokasi}, gaji acuan {gaji_str}/bulan), fokus {bab_fokus} "
            f"melatih kualitas arsitektur kode {tool} dan penanganan status aplikasi nyata."
        )
        poin = [
            f"Kontrak data & tipe jelas: bangun fitur kecil menggunakan {tool} dengan validasi input ketat serta pemisahan logika dan tampilan.",
            "Ketahanan aplikasi: pastikan fitur menangani kondisi loading, data kosong, dan kegagalan jaringan dengan umpan balik yang jelas.",
            f"Akselerasi workflow AI ({adopsi_ai}): gunakan AI untuk meninjau potensi bug dan keamanan kode sebelum fitur dianggap selesai.",
        ]
        latihan = (
            f"Bangun 1 fitur fungsional kecil menggunakan {tool} (misalnya filter pencarian, endpoint REST API, atau form tervalidasi) dalam 35 menit."
        )
        hasil = f"1 fitur {tool} yang berjalan bersih tanpa error konsol dan siap didemokan saat wawancara {posisi}."
    else:
        judul_id = f"Tahap {bab_nomor}: Praktik Standar Industri {tool} untuk {posisi}"
        ringkasan = (
            f"Fokus {bab_fokus} ini disusun dari tolok ukur praktisi {posisi} ({senioritas}) di {skala} "
            f"dengan pola kerja {model_kerja} dan pemanfaatan AI {adopsi_ai}."
        )
        poin = [
            f"Kuasai standar kerja {tool}: pelajari bagaimana praktisi {posisi} mendokumentasikan atau mengeksekusi tugas harian secara rapi.",
            f"Integrasikan bantuan AI ({adopsi_ai}): percepat riset dan pemeriksaan kualitas tanpa mengorbankan ketelitian teknis.",
            f"Ukur hasil kerja: susun artefak portofolio yang relevan dengan kebutuhan rekrutmen di sektor {skala}.",
        ]
        latihan = (
            f"Kerjakan 1 simulasi tugas {posisi} menggunakan {tool} selama 30 menit berdasarkan skenario produk digital di Indonesia."
        )
        hasil = f"1 dokumen/artefak praktik {tool} yang membuktikan kesiapan kerja untuk peran {posisi}."

    return {
        "judul_id": judul_id,
        "pokok_asli": bab_fokus,
        "ringkasan": ringkasan,
        "poin_penting": poin,
        "latihan_praktik": latihan,
        "target_hasil": hasil,
        "sumber": f"Acuan Praktisi {posisi} · {skala}",
    }


class ServerNavigator(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, alamat):
        self.telemetry_buffer = []
        self._katalog = None
        self._katalog_lock = Lock()
        self._enriched_courses = None
        self._lesson_cache = {}
        self._warm_lokal = None
        self._llm_lock = Lock()
        self._groq_cooldown_until = 0.0
        self._groq_cooldown_reason = None
        self.alur = bangun_alur(CACHE, lambda k, p: self.jawab_llm(k, p, self.telemetry_buffer), katalog=self.get_katalog())
        self.office = OfficeStore(CACHE)
        self.chat_sessions = ChatSessionStore()
        self.kunci = Lock()
        super().__init__(alamat, HalamanNavigator)

    def server_close(self):
        with self._llm_lock:
            if self._warm_lokal is not None:
                try:
                    self._warm_lokal.__exit__(None, None, None)
                except Exception:
                    pass
                self._warm_lokal = None
        super().server_close()

    def get_katalog(self):
        with self._katalog_lock:
            if self._katalog is None:
                self._katalog = KatalogKursus(CACHE)
            return self._katalog

    def get_enriched_courses(self) -> list[dict]:
        with self._katalog_lock:
            if self._enriched_courses is None:
                items = []
                for row in baris_katalog():
                    meta = metadata_dari_baris(row)
                    items.append({
                        **meta,
                        "sumber_durasi": f"{meta['jam']} jam persiapan mandiri",
                        "semua_kategori": [meta["posisi"], meta["skala_perusahaan"], meta["model_kerja"]],
                        "canonical_skills": [canonical_skill(s) for s in meta["skill"]],
                        "capaian_butir": kalimat_capaian(meta["capaian"])[:12],
                        "ulasan_butir": kalimat_capaian(meta["ulasan"])[:6],
                        "penalaran_butir": kalimat_capaian(meta["penalaran"])[:8],
                    })
                self._enriched_courses = items
            return self._enriched_courses

    def jawab_llm(self, kursus: list[dict], pertanyaan: str, collector=None, llm_enabled: bool = True) -> dict:
        if not llm_enabled:
            return {"status": "bypassed"}
        api_key = baca_pengaturan("GROQ_API_KEY")
        groq_model = baca_pengaturan("GROQ_MODEL")
        alasan = None
        now = time.monotonic()

        if api_key and now >= self._groq_cooldown_until:
            try:
                groq = ModelGroq(api_key, groq_model)
                hasil = groq.jawab(kursus, pertanyaan)
                self._groq_cooldown_reason = None
                if collector is not None and groq.last_telemetry:
                    collector.append(groq.last_telemetry)
                return hasil
            except RuntimeError as exc:
                logging.warning("Groq gagal, memakai Qwen lokal hangat: %s", exc)
                alasan = str(exc)
                if "HTTP 429" in alasan:
                    self._groq_cooldown_until = time.monotonic() + 20.0
                    self._groq_cooldown_reason = alasan
        elif api_key and self._groq_cooldown_reason:
            alasan = self._groq_cooldown_reason

        if not cek_aset_model(CACHE)["ready"]:
            tanya_kecil = pertanyaan.casefold()
            if any(k in tanya_kecil for k in ("harga", "diskon", "biaya", "promo", "kupon", "berbayar")):
                return {"status": "tidak_tersedia", "model": "FAISS+BGE"}
            if not kursus:
                return {"status": "tidak_tersedia", "model": "FAISS+BGE"}
            pertama = kursus[0]
            label_model = f"FAISS+BGE (cadangan; {alasan})" if alasan else "FAISS+BGE"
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
                "model": label_model,
            }

        with self._llm_lock:
            if self._warm_lokal is None:
                self._warm_lokal = ModelLokal(CACHE)
            try:
                hasil = self._warm_lokal.jawab(kursus, pertanyaan)
            except RuntimeError:
                try:
                    self._warm_lokal.__exit__(None, None, None)
                except Exception:
                    pass
                self._warm_lokal = ModelLokal(CACHE)
                hasil = self._warm_lokal.jawab(kursus, pertanyaan)
            if collector is not None and self._warm_lokal.last_telemetry:
                collector.append(self._warm_lokal.last_telemetry)
            if alasan:
                hasil = {**hasil, "model": f"{hasil['model']} (cadangan; {alasan})"}
            return hasil

    def susun_materi_bab(self, course: dict, bab_nomor: int, bab_teks: str, target: str, llm_enabled: bool = True) -> dict:
        cache_key = (course["url"], bab_nomor, normalisasi(bab_teks)[:60])
        if cache_key in self._lesson_cache:
            return self._lesson_cache[cache_key]

        if not llm_enabled:
            return _susun_materi_cadangan(course, bab_nomor, bab_teks, target)

        api_key = baca_pengaturan("GROQ_API_KEY")
        groq_model = baca_pengaturan("GROQ_MODEL") or GROQ_MODEL
        now = time.monotonic()

        if api_key and now >= self._groq_cooldown_until:
            prompt_text = (
                "Kamu adalah mentor karier teknologi Indonesia yang jelas, praktis, dan berorientasi portofolio nyata.\n"
                f"Target pengguna: {target or course.get('posisi') or 'Karier Digital Indonesia'}.\n"
                f"Profil acuan CSV [{course.get('record_id', '')}]: {course['judul']} di {course.get('lokasi', 'Indonesia')} "
                f"({course.get('model_kerja', '')}), gaji acuan {_rupiah(course.get('gaji_bulanan_idr', 0))}/bulan, "
                f"tool utama {course.get('tool_utama', '')}, pola adopsi AI '{course.get('adopsi_ai', '')}'.\n"
                f"Kutipan pengalaman praktisi CSV: \"{course.get('ulasan', '')}\"\n"
                f"Tahap ke-{bab_nomor} yang sedang dikerjakan: \"{bab_teks}\".\n\n"
                "Susun lembar panduan praktik mandiri dalam Bahasa Indonesia yang alami (JANGAN gunakan karakter em-dash) berisi:\n"
                "1. judul_id: Judul Tahap ke-N dalam Bahasa Indonesia yang konkret dan langsung menyebut skill/karier.\n"
                "2. ringkasan: Penjelasan 2-3 kalimat mengapa tahap ini penting di pasar kerja Indonesia berdasarkan data profil acuan.\n"
                "3. poin_penting: Tepat 3 langkah teknis konkret beserta contoh nyata (termasuk cara memanfaatkan AI secara tepat).\n"
                "4. latihan_praktik: 1 tugas latihan mandiri 20-35 menit menggunakan tools gratis yang langsung menghasilkan bukti skill.\n"
                "5. target_hasil: 1 kalimat artefak nyata (file/skrip/wireframe/studi kasus) yang siap dimasukkan ke portofolio."
            )
            payload = {
                "model": groq_model,
                "messages": [{"role": "user", "content": prompt_text}],
                "temperature": 0.2,
                "max_completion_tokens": 900,
                "reasoning_effort": "low",
                "include_reasoning": False,
                "response_format": {
                    "type": "json_schema",
                    "json_schema": {
                        "name": "lembar_belajar_bab",
                        "strict": True,
                        "schema": {
                            "type": "object",
                            "properties": {
                                "judul_id": {"type": "string"},
                                "ringkasan": {"type": "string"},
                                "poin_penting": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                },
                                "latihan_praktik": {"type": "string"},
                                "target_hasil": {"type": "string"},
                            },
                            "required": ["judul_id", "ringkasan", "poin_penting", "latihan_praktik", "target_hasil"],
                            "additionalProperties": False,
                        },
                    },
                },
            }
            req = Request(
                GROQ_URL,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                    "User-Agent": "NgeAIYuk/1.0",
                },
            )
            started = time.perf_counter()
            try:
                with urlopen(req, timeout=18) as resp:
                    raw_res = json.load(resp)
                parsed = json.loads(raw_res["choices"][0]["message"]["content"])
                poin_list = [_bersih_emdash(p) for p in (parsed.get("poin_penting") or []) if str(p).strip()][:4]
                if len(poin_list) >= 2:
                    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
                    self.office.record_gateway_call(
                        "gw-qwen-llama",
                        "Mentor_Tahap",
                        "chapter_lesson",
                        "ok",
                        elapsed_ms,
                        f"Panduan Tahap {bab_nomor}: {course['record_id']} ({course['posisi']})",
                    )
                    out = {
                        "judul_id": _bersih_emdash(parsed["judul_id"]),
                        "pokok_asli": bab_teks,
                        "ringkasan": _bersih_emdash(parsed["ringkasan"]),
                        "poin_penting": poin_list,
                        "latihan_praktik": _bersih_emdash(parsed["latihan_praktik"]),
                        "target_hasil": _bersih_emdash(parsed["target_hasil"]),
                        "sumber": f"Mentor Karier AI ({groq_model.split('/')[-1]}) · Acuan {course['record_id']}",
                    }
                    self._lesson_cache[cache_key] = out
                    return out
            except HTTPError as exc:
                logging.warning("Groq materi tahap gagal (HTTP %s), memakai panduan terstruktur CSV", exc.code)
                if exc.code == 429:
                    self._groq_cooldown_until = time.monotonic() + 20.0
            except (URLError, TimeoutError, OSError, KeyError, IndexError, TypeError, ValueError) as exc:
                logging.warning("Groq materi tahap gagal (%s), memakai panduan terstruktur CSV", exc)

        fallback = _susun_materi_cadangan(course, bab_nomor, bab_teks, target)
        self._lesson_cache[cache_key] = fallback
        return fallback

    def jawab_chat_llm(self, prompt_messages, llm_enabled: bool = True) -> str | None:
        """Sintesis jawaban chatbot RAG lewat Groq; kembali None agar caller memakai ringkasan deterministik."""
        if not llm_enabled:
            return None
        api_key = baca_pengaturan("GROQ_API_KEY")
        groq_model = baca_pengaturan("GROQ_MODEL") or GROQ_MODEL
        if not api_key or time.monotonic() < self._groq_cooldown_until:
            return None
        messages_payload = []
        for msg in prompt_messages:
            peran = "system" if msg.type == "system" else "user"
            messages_payload.append({"role": peran, "content": str(msg.content)})
        # Dokumentasi Groq merekomendasikan instruksi sistem digabung ke pesan pengguna untuk model reasoning.
        if len(messages_payload) > 1 and messages_payload[0]["role"] == "system":
            gabung = "\n\n".join(m["content"] for m in messages_payload)
            messages_payload = [{"role": "user", "content": gabung}]
        payload = {
            "model": groq_model,
            "messages": messages_payload,
            "temperature": 0.25,
            "max_completion_tokens": 450,
            "reasoning_effort": "low",
            "include_reasoning": False,
        }
        req = Request(
            GROQ_URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "User-Agent": "NgeAIYuk/1.0",
            },
        )
        started = time.perf_counter()
        try:
            with urlopen(req, timeout=18) as resp:
                raw_res = json.load(resp)
            teks = str(raw_res["choices"][0]["message"]["content"] or "").strip()
            if not teks:
                return None
            elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
            self.office.record_gateway_call(
                "gw-qwen-llama",
                "Chatbot_RAG",
                "chat_rag",
                "ok",
                elapsed_ms,
                f"Chat RAG ({groq_model.split('/')[-1]})",
            )
            return _bersih_emdash(teks)
        except HTTPError as exc:
            logging.warning("Groq chatbot gagal (HTTP %s), memakai jawaban RAG terstruktur", exc.code)
            if exc.code == 429:
                self._groq_cooldown_until = time.monotonic() + 20.0
        except (URLError, TimeoutError, OSError, KeyError, IndexError, TypeError, ValueError) as exc:
            logging.warning("Groq chatbot gagal (%s), memakai jawaban RAG terstruktur", exc)
        return None


    def susun_hasil_lengkap(self, profil: dict, hasil: dict) -> dict:
        by_url = {c["url"]: c for c in self.get_enriched_courses()}
        enriched_kursus = []
        for item in hasil.get("kursus", []):
            ref = by_url.get(item.get("url"), {})
            enriched_kursus.append({
                **ref,
                **item,
                "sumber_durasi": ref.get("sumber_durasi", f"{item.get('jam', '')} jam persiapan mandiri"),
                "capaian_butir": ref.get("capaian_butir") or kalimat_capaian(item.get("capaian", ""))[:12],
                "ulasan_butir": ref.get("ulasan_butir") or kalimat_capaian(item.get("ulasan", ""))[:6],
                "penalaran_butir": ref.get("penalaran_butir") or kalimat_capaian(item.get("penalaran", ""))[:8],
            })

        enriched_rujukan = []
        for ruj in hasil.get("profil_rujukan", []):
            ref = by_url.get(ruj.get("record_id"), {})
            enriched_rujukan.append({
                **ref,
                **ruj,
                "url": ruj.get("record_id"),
                "capaian_butir": ref.get("capaian_butir", []),
                "ulasan_butir": ref.get("ulasan_butir", []),
                "penalaran_butir": ref.get("penalaran_butir", []),
            })

        enriched_upaya = []
        for up in hasil.get("upaya", []):
            kands = []
            for kd in up.get("kandidat", []):
                ref = by_url.get(kd.get("url"), {})
                kands.append({
                    **ref,
                    **kd,
                    "sumber_durasi": ref.get("sumber_durasi", f"{kd.get('jam', '')} jam persiapan mandiri"),
                    "skill": ref.get("skill", kd.get("skill", []))[:10],
                    "capaian_butir": ref.get("capaian_butir", []),
                    "ulasan_butir": ref.get("ulasan_butir", []),
                    "penalaran_butir": ref.get("penalaran_butir", []),
                })
            enriched_upaya.append({**up, "kandidat": kands})

        analisis_gaji = hasil.get("analisis_gaji")
        analisis_ai = hasil.get("analisis_ai")
        peran_resmi = hasil.get("peran_resmi") or ""
        active_gap = (hasil.get("skill_gap") or [None])[0]
        if analisis_gaji is None and hasil.get("status_rencana") in ("waktu_kurang", "skill_sudah_dikuasai"):
            pos_q = peran_resmi if profil["preferensi"] == "karier" else ""
            sk_q = (active_gap or {}).get("skill", "") if profil["preferensi"] == "skill" else ""
            if pos_q or sk_q:
                analisis_gaji = ringkasan_pasar_karier(posisi_target=pos_q, skill_target=sk_q)
                analisis_ai = ringkasan_dampak_ai(posisi_target=pos_q, skill_target=sk_q)

        jalur_level = {}
        langkah_lanjutan = None
        selected_course = enriched_kursus[0] if enriched_kursus else None
        last_kands = enriched_upaya[-1]["kandidat"] if enriched_upaya else []
        if active_gap and last_kands and selected_course:
            def _relevance_key(cand):
                has_proof = bool(cand.get("bukti_capaian"))
                return (not has_proof, -(cand.get("skor") or 0.0), cand.get("jam") or 999)

            ranked_for_skill = sorted(last_kands, key=_relevance_key)
            for lvl_key in ("Beginner", "Intermediate"):
                match_lvl = next((c for c in ranked_for_skill if c.get("level") == lvl_key), None)
                if match_lvl:
                    jalur_level[lvl_key] = match_lvl

            target_next_lvl = "Intermediate" if selected_course.get("level") == "Beginner" else "Beginner"
            langkah_lanjutan = next(
                (
                    c for c in ranked_for_skill
                    if c.get("url") != selected_course.get("url") and c.get("level") == target_next_lvl
                ),
                None,
            )
            if not langkah_lanjutan:
                langkah_lanjutan = next(
                    (c for c in ranked_for_skill if c.get("url") != selected_course.get("url")),
                    None,
                )

        return {
            **hasil,
            "kursus": enriched_kursus,
            "profil_rujukan": enriched_rujukan,
            "upaya": enriched_upaya,
            "analisis_gaji": analisis_gaji,
            "analisis_ai": analisis_ai,
            "jalur_level": jalur_level,
            "langkah_lanjutan": langkah_lanjutan,
        }


def _publik_profil(c: dict, skor=None, exact_skill=False) -> dict:
    return {
        "record_id": c["record_id"],
        "judul": c["judul"],
        "url": c["url"],
        "posisi": c["posisi"],
        "senioritas": c["senioritas"],
        "level": c["level"],
        "jam": c["jam"],
        "sumber_durasi": c["sumber_durasi"],
        "pengalaman_tahun": c["pengalaman_tahun"],
        "gaji_bulanan_idr": c["gaji_bulanan_idr"],
        "kompensasi_tahunan_idr": c["kompensasi_tahunan_idr"],
        "skala_perusahaan": c["skala_perusahaan"],
        "tipe_pendanaan": c.get("tipe_pendanaan", ""),
        "lokasi": c["lokasi"],
        "model_kerja": c["model_kerja"],
        "adopsi_ai": c["adopsi_ai"],
        "premi_ai": c["premi_ai"],
        "durasi_cari_kerja_bulan": c["durasi_cari_kerja_bulan"],
        "skor_kepuasan": c["skor_kepuasan"],
        "skor_stres": c["skor_stres"],
        "risiko_attrition": c["risiko_attrition"],
        "dampak_tech_winter": c["dampak_tech_winter"],
        "kategori": c["kategori"],
        "semua_kategori": c["semua_kategori"],
        "bahasa": c["bahasa"],
        "tool_utama": c["tool_utama"],
        "skill": c["skill"][:10],
        "ulasan": c["ulasan"],
        "penalaran": c["penalaran"],
        "ulasan_butir": c["ulasan_butir"],
        "penalaran_butir": c["penalaran_butir"],
        "capaian_butir": c["capaian_butir"],
        "skor": skor,
        "cocok_skill": exact_skill,
    }


class HalamanNavigator(BaseHTTPRequestHandler):
    def kirim(self, status, content_type, data):
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            return

    def kirim_berkas(self, file, content_type):
        size = file.stat().st_size
        range_header = self.headers.get("Range")
        try:
            if range_header and range_header.startswith("bytes="):
                start_str, _, end_str = range_header[6:].partition("-")
                start = int(start_str) if start_str else 0
                end = int(end_str) if end_str else size - 1
                start = max(0, min(start, size - 1))
                end = max(start, min(end, size - 1))
                length = end - start + 1
                with file.open("rb") as fh:
                    fh.seek(start)
                    chunk = fh.read(length)
                self.send_response(HTTPStatus.PARTIAL_CONTENT)
                self.send_header("Content-Type", content_type)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(len(chunk)))
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                self.wfile.write(chunk)
                return
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", content_type)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(size))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(file.read_bytes())
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError, ValueError):
            return

    def json(self, status, payload):
        self.kirim(status, "application/json; charset=utf-8", json.dumps(payload, ensure_ascii=False).encode())

    def read_json_body(self, max_bytes=8192):
        if self.headers.get_content_type() != "application/json":
            self.json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Gunakan format JSON."})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= max_bytes:
                raise ValueError("Ukuran payload melebihi batas atau kosong.")
            return json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Format JSON tidak dapat dibaca."})
            return None
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return None

    def send_sse_event(self, payload):
        data = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
        self.wfile.write(data)
        self.wfile.flush()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.kirim(HTTPStatus.OK, "text/html; charset=utf-8", (WEB / "index.html").read_bytes())
            return
        if path == "/office":
            self.kirim(HTTPStatus.OK, "text/html; charset=utf-8", (WEB / "office.html").read_bytes())
            return
        if path == "/api/skill":
            self.json(HTTPStatus.OK, list(daftar_skill().values()))
            return
        if path == "/api/peran":
            self.json(HTTPStatus.OK, daftar_peran())
            return
        if path == "/api/model":
            self.json(HTTPStatus.OK, pengaturan_groq())
            return
        if path == "/api/katalog":
            self.handle_katalog()
            return
        if path == "/api/office/state":
            self.json(HTTPStatus.OK, self.server.office.snapshot())
            return
        if path == "/api/office/personas":
            personas = [
                {
                    "id": p["id"],
                    "nama": p["nama"],
                    "latar": p["latar"],
                    "maks_putaran": p["maks_putaran"],
                    "profil_awal": p["profil_awal"],
                    "keluhan_awal": p["keluhan_awal"],
                    "uji_anomali": bool(p.get("uji_anomali")),
                }
                for p in simulasi.daftar_persona()
            ]
            self.json(HTTPStatus.OK, {"personas": personas})
            return
        if path == "/favicon.ico":
            self.send_response(HTTPStatus.NO_CONTENT)
            self.end_headers()
            return
        if path in FILES:
            file, content_type = FILES[path]
            if file.is_file():
                self.kirim_berkas(file, content_type)
                return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/rencana":
            self.handle_rencana()
            return
        if path == "/api/tanya":
            self.handle_tanya()
            return
        if path == "/api/chat":
            self.handle_chat()
            return
        if path == "/api/chat/reset":
            self.handle_chat_reset()
            return
        if path == "/api/belajar_bab":
            self.handle_belajar_bab()
            return
        if path == "/api/office/tasks":
            self.handle_create_task()
            return
        if path == "/api/office/gateways/check":
            self.json(HTTPStatus.OK, self.server.office.cek_gateways(record_log=True))
            return
        if path == "/api/office/run":
            self.handle_office_run()
            return
        if path == "/api/office/simulate":
            self.handle_office_simulate()
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_PATCH(self):
        path = urlsplit(self.path).path
        if path != "/api/office/config":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        body = self.read_json_body()
        if body is None:
            return
        try:
            updated = self.server.office.update_config(
                maks_revisi=body.get("maks_revisi"),
                llm_enabled=body.get("llm_enabled"),
            )
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        self.json(HTTPStatus.OK, updated)

    def do_DELETE(self):
        path = urlsplit(self.path).path
        prefix = "/api/office/tasks/"
        if not path.startswith(prefix):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        task_id = path[len(prefix):]
        if not task_id or "/" in task_id:
            self.json(HTTPStatus.BAD_REQUEST, {"error": "ID task tidak valid."})
            return
        if not self.server.office.delete_task(task_id):
            self.json(HTTPStatus.NOT_FOUND, {"error": "Task tidak ditemukan."})
            return
        self.json(HTTPStatus.OK, {"deleted": task_id})

    def handle_katalog(self):
        params = parse_qs(urlsplit(self.path).query)
        q = (params.get("q", [""])[0] or "").strip()[:160]
        kategori = (params.get("kategori", [""])[0] or "").strip()
        level = (params.get("level", [""])[0] or "").strip()
        model_kerja = (params.get("model_kerja", [""])[0] or "").strip()
        maks_jam_raw = (params.get("maks_jam", [""])[0] or "").strip()
        limit_raw = (params.get("limit", ["18"])[0] or "18").strip()
        page_raw = (params.get("page", [""])[0] or "").strip()
        offset_raw = (params.get("offset", ["0"])[0] or "0").strip()

        try:
            maks_jam = int(maks_jam_raw) if maks_jam_raw else None
            if maks_jam is not None and not (1 <= maks_jam <= 500):
                raise ValueError("Batas jam harus antara 1 sampai 500.")
            limit = max(1, min(60, int(limit_raw)))
            if page_raw:
                page = max(1, int(page_raw))
                offset = (page - 1) * limit
            else:
                offset = max(0, int(offset_raw))
                page = (offset // limit) + 1
        except ValueError:
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Parameter filter katalog tidak valid."})
            return

        all_courses = self.server.get_enriched_courses()
        by_url = {c["url"]: c for c in all_courses}

        skor_map = {}
        if q:
            started = time.perf_counter()
            for meta, skor in self.server.get_katalog().urutkan_kursus(q):
                skor_map[meta["url"]] = round(float(skor), 4)
            rag_ms = round((time.perf_counter() - started) * 1000, 1)
        else:
            rag_ms = 0.0

        q_norm = normalisasi(q)
        q_canon = canonical_skill(q) if q else ""
        q_peran = canonical_peran(q) if q else ""

        matched = []
        facets_kat = {}
        facets_lvl = {}
        facets_senioritas = {}
        facets_mk = {}

        for url, course in by_url.items():
            if maks_jam is not None and course["jam"] > maks_jam:
                continue
            skor = skor_map.get(url, 0.0)
            exact_skill = bool(q_canon and q_canon in course["canonical_skills"])
            exact_role = bool(q_peran and course["posisi"].casefold() == q_peran)
            haystack = normalisasi(
                f"{course['record_id']} {course['judul']} {course['tool_utama']} {course['lokasi']} {course['skala_perusahaan']}"
            )
            title_hit = exact_role or bool(q_norm and q_norm in haystack)
            if q and not (exact_skill or title_hit or skor >= 0.56):
                continue

            facets_kat[course["kategori"]] = facets_kat.get(course["kategori"], 0) + 1
            facets_lvl[course["level"]] = facets_lvl.get(course["level"], 0) + 1
            facets_senioritas[course["senioritas"]] = facets_senioritas.get(course["senioritas"], 0) + 1
            facets_mk[course["model_kerja"]] = facets_mk.get(course["model_kerja"], 0) + 1

            if kategori and kategori != "all" and course["kategori"] != kategori:
                continue
            if level and level != "all" and course["level"] != level and course["senioritas"] != level:
                continue
            if model_kerja and model_kerja != "all" and course["model_kerja"] != model_kerja:
                continue

            matched.append((exact_skill, title_hit, skor, course))

        if q:
            matched.sort(key=lambda it: (not it[0], not it[1], -it[2], it[3]["level"] != "Beginner", it[3]["jam"]))
        else:
            matched.sort(
                key=lambda it: (
                    it[3]["level"] != "Beginner",
                    -it[3]["skor_kepuasan"],
                    -it[3]["gaji_bulanan_idr"],
                    it[3]["record_id"],
                )
            )

        total_cocok = len(matched)
        total_pages = max(1, (total_cocok + limit - 1) // limit)
        if offset >= total_cocok and total_cocok > 0:
            page = total_pages
            offset = (page - 1) * limit

        hasil_kursus = [
            _publik_profil(c, skor=skor if q else None, exact_skill=exact_skill)
            for exact_skill, _title_hit, skor, c in matched[offset : offset + limit]
        ]
        self.json(HTTPStatus.OK, {
            "query": q,
            "total_cocok": total_cocok,
            "total_katalog": len(all_courses),
            "offset": offset,
            "limit": limit,
            "page": page,
            "total_pages": total_pages,
            "rag_ms": rag_ms,
            "facets": {
                "kategori": facets_kat,
                "level": facets_lvl,
                "senioritas": facets_senioritas,
                "model_kerja": facets_mk,
                "bahasa": {"Indonesia": len(matched)},
            },
            "kursus": hasil_kursus,
        })

    def handle_tanya(self):
        body = self.read_json_body()
        if body is None:
            return
        pertanyaan = body.get("pertanyaan", "")
        if not isinstance(pertanyaan, str) or not (1 <= len(pertanyaan.strip()) <= 300):
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Isi pertanyaan antara 1 sampai 300 karakter."})
            return
        pertanyaan = pertanyaan.strip()
        urls = body.get("urls") if isinstance(body.get("urls"), list) else []
        skill_hint = canonical_skill(str(body.get("skill") or "")) if body.get("skill") else ""
        llm_enabled = body.get("llm_enabled")
        if not isinstance(llm_enabled, bool):
            llm_enabled = self.server.office.get_config()["llm_enabled"]

        all_courses = {c["url"]: c for c in self.server.get_enriched_courses()}
        dipilih = []
        for u in urls[:JUMLAH_OPSI_LLM]:
            if isinstance(u, str) and u in all_courses and all_courses[u] not in dipilih:
                dipilih.append(all_courses[u])

        rag_started = time.perf_counter()
        skor_by_url = {}
        if not dipilih:
            for meta, skor in self.server.get_katalog().urutkan_kursus(pertanyaan):
                skor_by_url[meta["url"]] = round(float(skor), 4)
                c = all_courses.get(meta["url"])
                if c and c["level"] != "Advanced":
                    dipilih.append(c)
                if len(dipilih) >= JUMLAH_OPSI_LLM:
                    break
        else:
            target_set = {c["url"] for c in dipilih}
            for meta, skor in self.server.get_katalog().urutkan_kursus(pertanyaan):
                if meta["url"] in target_set:
                    skor_by_url[meta["url"]] = round(float(skor), 4)
        rag_ms = round((time.perf_counter() - rag_started) * 1000, 1)

        if not dipilih:
            self.json(HTTPStatus.OK, {"status": "kosong", "pertanyaan": pertanyaan, "kandidat": []})
            return

        opsi_llm = []
        for c in dipilih:
            fokus_skill = (
                skill_hint
                if (skill_hint and skill_hint in c["canonical_skills"])
                else (c["canonical_skills"][0] if c["canonical_skills"] else c["tool_utama"])
            )
            opsi_llm.append({
                "judul": c["judul"],
                "level": c["level"],
                "jam": c["jam"],
                "skill": c["skill"],
                "url": c["url"],
                "capaian": c["capaian"],
                "skill_dituju": [fokus_skill],
            })

        telemetry_holder = []
        try:
            with self.server.kunci:
                llm_started = time.perf_counter()
                jawaban = self.server.jawab_llm(opsi_llm, pertanyaan, collector=telemetry_holder, llm_enabled=llm_enabled)
                llm_ms = round((time.perf_counter() - llm_started) * 1000, 1)
        except Exception as exc:
            logging.exception("Gagal memproses tanya jawab data karier")
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc) or "Gagal memproses pertanyaan pada data CSV."})
            return

        telemetry = telemetry_holder[-1] if telemetry_holder else None
        status = jawaban.get("status", "bypassed")
        idx = jawaban.get("indeks_kursus", 0) if status == "ditemukan" else 0
        utama = dipilih[idx] if 0 <= idx < len(dipilih) else dipilih[0]
        bukti = jawaban.get("bukti_model")
        if not bukti and skill_hint:
            bukti = bukti_capaian({"capaian": utama["capaian"]}, skill_hint)
        if not bukti and utama["capaian_butir"]:
            bukti = {"nomor": 1, "kalimat": utama["capaian_butir"][0]}

        self.server.office.record_gateway_call(
            "gw-qwen-llama" if llm_enabled else "gw-faiss-bge",
            "Tanya_Katalog",
            "catalog_qa",
            "bypassed" if not llm_enabled else "ok",
            llm_ms if llm_enabled else rag_ms,
            f"Tanya data CSV ({len(dipilih)} profil): {pertanyaan[:48]}",
        )

        self.json(HTTPStatus.OK, {
            "pertanyaan": pertanyaan,
            "status": status,
            "model": jawaban.get("model") if llm_enabled else "Urutan Vektor FAISS + BGE-Small",
            "rag_ms": rag_ms,
            "telemetry": telemetry,
            "rekomendasi": _publik_profil(utama, skor=skor_by_url.get(utama["url"])),
            "bukti": bukti,
            "kandidat": [
                {
                    **_publik_profil(c, skor=skor_by_url.get(c["url"])),
                    "terpilih": c["url"] == utama["url"] and status != "tidak_tersedia",
                }
                for c in dipilih
            ],
        })

    def handle_rencana(self):
        input_data = self.read_json_body()
        if input_data is None:
            return
        try:
            profil = validasi_profil(input_data)
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        office_cfg = self.server.office.get_config()
        maks_revisi = input_data.get("maks_revisi", office_cfg["maks_revisi"])
        if type(maks_revisi) is not int or not (0 <= maks_revisi <= 2):
            maks_revisi = office_cfg["maks_revisi"]
        llm_enabled = input_data.get("llm_enabled", office_cfg["llm_enabled"])
        if type(llm_enabled) is not bool:
            llm_enabled = office_cfg["llm_enabled"]

        trace = []
        gateway_events = []
        telemetry_holder = []
        rag_ms_holder = [0.0]

        def on_event(event):
            if event["type"] in ("node_start", "node_end", "dispatch", "gateway_call"):
                trace.append(event)
            if event["type"] == "gateway_call":
                gateway_events.append(event)
            if event["type"] == "node_end" and event.get("rag_ms") is not None:
                rag_ms_holder[0] = round(rag_ms_holder[0] + float(event["rag_ms"]), 1)

        try:
            with self.server.kunci:
                graph = bangun_alur(
                    CACHE,
                    lambda k, p: self.server.jawab_llm(k, p, collector=telemetry_holder, llm_enabled=llm_enabled),
                    maks_revisi=maks_revisi,
                    on_event=on_event,
                    katalog=self.server.get_katalog(),
                )
                hasil_mentah = graph.invoke({"profil": profil})
                hasil = self.server.susun_hasil_lengkap(profil, hasil_mentah)
                telemetry = telemetry_holder[-1] if telemetry_holder else None
                updated_task, token_entry = self.server.office.record_external_run(
                    profil,
                    hasil,
                    telemetry,
                    trace=trace,
                    gateway_events=gateway_events,
                    rag_ms=rag_ms_holder[0],
                )
        except Exception:
            logging.exception("Gagal menjalankan alur Navigator")
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {
                "error": "Rencana karier gagal dibuat. Coba lagi atau periksa kesiapan aset model lokal.",
            })
            return

        self.json(HTTPStatus.OK, {
            **hasil,
            "task_id": updated_task["id"] if updated_task else None,
            "token_usage": token_entry,
            "trace": trace,
        })

    def handle_chat(self):
        body = self.read_json_body(max_bytes=16384)
        if body is None:
            return
        pesan = str(body.get("pesan") or "").strip()
        if not pesan:
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Tulis pesan atau pertanyaan terlebih dahulu."})
            return
        if len(pesan) > 600:
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Pesan terlalu panjang (maksimal 600 karakter)."})
            return
        session_id = str(body.get("session_id") or "").strip() or None
        office_cfg = self.server.office.get_config()
        llm_enabled = body.get("llm_enabled", office_cfg["llm_enabled"])
        if type(llm_enabled) is not bool:
            llm_enabled = office_cfg["llm_enabled"]
        maks_revisi = body.get("maks_revisi", office_cfg["maks_revisi"])
        if type(maks_revisi) is not int or not (0 <= maks_revisi <= 2):
            maks_revisi = office_cfg["maks_revisi"]

        sesi = self.server.chat_sessions.get_or_create(session_id)

        def run_seven_agents(raw_profil: dict) -> dict:
            profil = validasi_profil(raw_profil)
            trace = []
            gateway_events = []
            telemetry_holder = []
            rag_ms_holder = [0.0]

            def on_event(event):
                if event["type"] in ("node_start", "node_end", "dispatch", "gateway_call"):
                    trace.append(event)
                if event["type"] == "gateway_call":
                    gateway_events.append(event)
                if event["type"] == "node_end" and event.get("rag_ms") is not None:
                    rag_ms_holder[0] = round(rag_ms_holder[0] + float(event["rag_ms"]), 1)

            with self.server.kunci:
                graph = bangun_alur(
                    CACHE,
                    lambda k, p: self.server.jawab_llm(k, p, collector=telemetry_holder, llm_enabled=llm_enabled),
                    maks_revisi=maks_revisi,
                    on_event=on_event,
                    katalog=self.server.get_katalog(),
                )
                hasil_mentah = graph.invoke({"profil": profil})
                hasil = self.server.susun_hasil_lengkap(profil, hasil_mentah)
                telemetry = telemetry_holder[-1] if telemetry_holder else None
                updated_task, token_entry = self.server.office.record_external_run(
                    profil,
                    hasil,
                    telemetry,
                    trace=trace,
                    gateway_events=gateway_events,
                    rag_ms=rag_ms_holder[0],
                )
            return {
                **hasil,
                "task_id": updated_task["id"] if updated_task else None,
                "token_usage": token_entry,
                "trace": trace,
            }

        try:
            respons = proses_pesan_chat(
                pesan=pesan,
                sesi=sesi,
                katalog=self.server.get_katalog(),
                enriched_courses=self.server.get_enriched_courses(),
                run_seven_agents=run_seven_agents,
                jawab_chat_llm=self.server.jawab_chat_llm,
                llm_enabled=llm_enabled,
                record_gateway=self.server.office.record_gateway_call,
            )
            plan_meta = None
            if respons.get("rencana"):
                plan_meta = {
                    "task_id": respons["rencana"].get("task_id"),
                    "status_rencana": respons["rencana"].get("status_rencana"),
                }
            self.server.chat_sessions.append_turn(
                sesi,
                user_text=pesan,
                assistant_text=respons["jawaban"],
                intent=respons["intent"],
                profil_aktif=respons.get("profil_aktif"),
                plan_meta=plan_meta,
            )
        except ValueError as err:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(err)})
            return
        except Exception:
            logging.exception("Gagal memproses pesan chatbot")
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {
                "error": "Maaf, pesan belum bisa diproses saat ini. Silakan coba lagi.",
            })
            return

        self.json(HTTPStatus.OK, respons)

    def handle_chat_reset(self):
        body = self.read_json_body(max_bytes=4096)
        if body is None:
            return
        session_id = str(body.get("session_id") or "").strip() or None
        sesi = self.server.chat_sessions.reset(session_id)
        self.json(HTTPStatus.OK, {"ok": True, "session_id": sesi["id"]})

    def handle_belajar_bab(self):
        body = self.read_json_body()
        if body is None:
            return
        url = str(body.get("url") or "").strip()
        target = str(body.get("target") or "").strip()[:100]
        bab_nomor = body.get("bab_nomor", 1)
        if type(bab_nomor) is not int or not (1 <= bab_nomor <= 20):
            bab_nomor = 1

        all_courses = {c["url"]: c for c in self.server.get_enriched_courses()}
        course = all_courses.get(url)
        if not course:
            self.json(HTTPStatus.NOT_FOUND, {"error": "Profil acuan tidak ditemukan di dataset CSV."})
            return

        outcomes = course.get("capaian_butir") or []
        bab_teks = str(body.get("bab_teks") or "").strip()[:320]
        if not bab_teks:
            idx = min(max(0, bab_nomor - 1), max(0, len(outcomes) - 1))
            bab_teks = outcomes[idx] if outcomes else course["judul"]

        llm_enabled = body.get("llm_enabled")
        if not isinstance(llm_enabled, bool):
            llm_enabled = self.server.office.get_config()["llm_enabled"]

        materi = self.server.susun_materi_bab(course, bab_nomor, bab_teks, target, llm_enabled=llm_enabled)
        self.json(HTTPStatus.OK, {
            "url": url,
            "kursus": course["judul"],
            "bab_nomor": bab_nomor,
            "materi": materi,
        })

    def handle_create_task(self):
        body = self.read_json_body()
        if body is None:
            return
        try:
            profil = validasi_profil(body)
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        task = self.server.office.create_task(profil)
        self.json(HTTPStatus.CREATED, {"task": task})

    def handle_office_run(self):
        body = self.read_json_body()
        if body is None:
            return

        if "task_id" in body and isinstance(body["task_id"], str):
            task = self.server.office.get_task(body["task_id"])
            if not task:
                self.json(HTTPStatus.NOT_FOUND, {"error": "Task tidak ditemukan."})
                return
            profil = task["profil"]
        else:
            try:
                profil = validasi_profil(body.get("profil") if "profil" in body else body)
            except ValueError as error:
                self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
                return
            task = self.server.office.create_task(profil)

        if not self.server.kunci.acquire(blocking=False):
            self.json(HTTPStatus.CONFLICT, {"error": "Alur agen sedang berjalan. Tunggu hingga selesai."})
            return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        queue = Queue()
        trace = []
        gateway_events = []
        telemetry_holder = []
        rag_ms_holder = [0.0]
        config = self.server.office.get_config()
        raw_revisi = body.get("maks_revisi")
        maks_revisi = raw_revisi if (type(raw_revisi) is int and 0 <= raw_revisi <= 2) else config["maks_revisi"]
        raw_llm = body.get("llm_enabled")
        llm_enabled = raw_llm if isinstance(raw_llm, bool) else config["llm_enabled"]
        run_config = {"maks_revisi": maks_revisi, "llm_enabled": llm_enabled}

        self.server.office.mark_task_running(task["id"])

        def on_event(event):
            if event["type"] in ("node_start", "node_end", "dispatch", "gateway_call"):
                trace.append(event)
            if event["type"] == "gateway_call":
                gateway_events.append(event)
            if event["type"] == "node_end" and event.get("rag_ms") is not None:
                rag_ms_holder[0] = round(rag_ms_holder[0] + float(event["rag_ms"]), 1)
            queue.put(event)

        def jawab_office(kursus, pertanyaan):
            return self.server.jawab_llm(kursus, pertanyaan, collector=telemetry_holder, llm_enabled=llm_enabled)

        def worker():
            try:
                queue.put({"type": "run_started", "task_id": task["id"], "profil": profil, "config": run_config})
                graph = bangun_alur(
                    CACHE,
                    jawab_office,
                    maks_revisi=maks_revisi,
                    on_event=on_event,
                    katalog=self.server.get_katalog(),
                )
                hasil_mentah = graph.invoke({"profil": profil})
                hasil = self.server.susun_hasil_lengkap(profil, hasil_mentah)
                telemetry = telemetry_holder[-1] if telemetry_holder else None
                updated_task, token_entry = self.server.office.complete_task(
                    task["id"],
                    hasil,
                    trace,
                    gateway_events,
                    telemetry,
                    rag_ms=rag_ms_holder[0],
                )
                if token_entry:
                    queue.put({"type": "token_usage", "token": token_entry})
                queue.put({"type": "run_done", "task": updated_task, "snapshot": self.server.office.snapshot()})
            except Exception as exc:
                logging.exception("Gagal menjalankan alur Office")
                err_msg = str(exc) or "Alur gagal dijalankan. Cek setup model lokal."
                failed_task = self.server.office.fail_task(task["id"], err_msg, trace)
                queue.put({"type": "run_error", "error": err_msg, "task": failed_task})
            finally:
                self.server.kunci.release()
                queue.put(None)

        Thread(target=worker, daemon=True).start()

        try:
            while True:
                try:
                    item = queue.get(timeout=4.0)
                except Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    continue
                if item is None:
                    break
                self.send_sse_event(item)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            try:
                self.close_connection = True
            except Exception:
                pass

    def handle_office_simulate(self):
        body = self.read_json_body()
        if body is None:
            return

        mode = str(body.get("mode") or "persona").strip()
        if mode not in ("persona", "semua", "acak"):
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Mode simulasi tidak dikenal. Gunakan persona, semua, atau acak."})
            return

        semua_persona = simulasi.daftar_persona()
        if mode == "persona":
            pid = str(body.get("persona_id") or semua_persona[0]["id"]).strip()
            dipilih = [p for p in semua_persona if p["id"] == pid]
            if not dipilih:
                self.json(HTTPStatus.BAD_REQUEST, {"error": f"Persona '{pid}' tidak ditemukan."})
                return
        elif mode == "semua":
            dipilih = semua_persona
        else:
            raw_maks = body.get("maks_persona", 5)
            maks_persona = raw_maks if (type(raw_maks) is int and 1 <= raw_maks <= 10) else 5
            raw_seed = body.get("seed")
            rng = random.Random(raw_seed if isinstance(raw_seed, int) else None)
            dipilih = [simulasi.buat_persona_acak(rng, i + 1) for i in range(maks_persona)]

        config = self.server.office.get_config()
        raw_revisi = body.get("maks_revisi")
        maks_revisi = raw_revisi if (type(raw_revisi) is int and 0 <= raw_revisi <= 2) else config["maks_revisi"]
        llm_enabled = bool(body.get("llm_enabled")) if isinstance(body.get("llm_enabled"), bool) else False
        groq_key = baca_pengaturan("GROQ_API_KEY") if llm_enabled else None
        groq_model = baca_pengaturan("GROQ_MODEL") or GROQ_MODEL

        if not self.server.kunci.acquire(blocking=False):
            self.json(HTTPStatus.CONFLICT, {"error": "Alur agen sedang berjalan. Tunggu hingga selesai atau tekan Stop."})
            return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        queue = Queue()
        stop_flag = Event()

        def worker():
            loop_counts = {k: 0 for k in simulasi.LOOP_DALAM}
            total_putaran = 0
            jumlah_puas = 0
            jumlah_selesai = 0
            try:
                queue.put({
                    "type": "sim_started",
                    "mode": mode,
                    "total_persona": len(dipilih),
                    "llm_enabled": llm_enabled,
                })
                katalog_dasar = self.server.get_katalog()

                for idx, persona in enumerate(dipilih, start=1):
                    if stop_flag.is_set():
                        break
                    maks_putaran = int(persona.get("maks_putaran", 4))
                    profil_aktif = dict(persona["profil_awal"])
                    profil_aktif["skill"] = list(profil_aktif.get("skill") or [])
                    pesan_pengguna = persona["keluhan_awal"]
                    mutasi = "profil_awal"
                    sasaran_terpakai = []
                    status_sim = "batas_putaran"
                    alasan_selesai = f"Berhenti aman pada batas {maks_putaran} putaran."
                    katalog_aktif = simulasi.KatalogAnomali(katalog_dasar) if persona.get("uji_anomali") else katalog_dasar

                    queue.put({
                        "type": "sim_persona_start",
                        "index": idx,
                        "total": len(dipilih),
                        "persona_id": persona["id"],
                        "nama": persona["nama"],
                        "latar": persona["latar"],
                        "maks_putaran": maks_putaran,
                        "uji_anomali": bool(persona.get("uji_anomali")),
                    })

                    putaran_berjalan = 0
                    for putaran in range(1, maks_putaran + 1):
                        if stop_flag.is_set():
                            status_sim = "dihentikan"
                            alasan_selesai = "Simulasi dihentikan oleh pengguna."
                            break
                        putaran_berjalan = putaran
                        total_putaran += 1
                        task = self.server.office.create_task(profil_aktif)
                        self.server.office.mark_task_running(task["id"])
                        trace = []
                        gateway_events = []
                        telemetry_holder = []
                        rag_ms_holder = [0.0]

                        queue.put({
                            "type": "sim_turn_start",
                            "persona_id": persona["id"],
                            "nama": persona["nama"],
                            "putaran": putaran,
                            "maks_putaran": maks_putaran,
                            "mutasi": mutasi,
                            "pesan_pengguna": pesan_pengguna,
                            "profil": profil_aktif,
                        })
                        queue.put({
                            "type": "run_started",
                            "task_id": task["id"],
                            "profil": profil_aktif,
                            "config": {"maks_revisi": maks_revisi, "llm_enabled": llm_enabled},
                        })

                        def on_event(event):
                            if event["type"] in ("node_start", "node_end", "dispatch", "gateway_call"):
                                trace.append(event)
                            if event["type"] == "gateway_call":
                                gateway_events.append(event)
                            if event["type"] == "node_end" and event.get("rag_ms") is not None:
                                rag_ms_holder[0] = round(rag_ms_holder[0] + float(event["rag_ms"]), 1)
                            queue.put(event)

                        def jawab_sim(kursus, pertanyaan):
                            if not llm_enabled:
                                return simulasi._stub_llm(kursus, pertanyaan)
                            return self.server.jawab_llm(kursus, pertanyaan, collector=telemetry_holder, llm_enabled=True)

                        graph = bangun_alur(
                            CACHE,
                            jawab_sim,
                            maks_revisi=maks_revisi,
                            on_event=on_event,
                            katalog=katalog_aktif,
                        )
                        hasil_mentah = graph.invoke({"profil": profil_aktif})
                        hasil = self.server.susun_hasil_lengkap(profil_aktif, hasil_mentah)
                        telemetry = telemetry_holder[-1] if telemetry_holder else None
                        updated_task, token_entry = self.server.office.complete_task(
                            task["id"],
                            hasil,
                            trace,
                            gateway_events,
                            telemetry,
                            rag_ms=rag_ms_holder[0],
                        )
                        if token_entry:
                            queue.put({"type": "token_usage", "token": token_entry})
                        queue.put({"type": "run_done", "task": updated_task, "snapshot": self.server.office.snapshot()})

                        loops = simulasi._ringkas_loop_dalam(hasil.get("keputusan") or [])
                        for lp in loops:
                            loop_counts[lp] = loop_counts.get(lp, 0) + 1

                        if putaran >= maks_putaran:
                            reaksi = "Batas putaran tercapai, simulasi berhenti aman."
                            queue.put({
                                "type": "sim_turn_end",
                                "persona_id": persona["id"],
                                "nama": persona["nama"],
                                "putaran": putaran,
                                "status_rencana": hasil.get("status_rencana") or "kosong",
                                "skill_utama": hasil["skill_gap"][0]["label"] if hasil.get("skill_gap") else "-",
                                "profil_acuan": hasil["kursus"][0]["record_id"] if hasil.get("kursus") else "-",
                                "gaji_idr": hasil["kursus"][0]["gaji_bulanan_idr"] if hasil.get("kursus") else 0,
                                "loop_dalam": loops,
                                "langkah": hasil.get("langkah", 0),
                                "validasi": (hasil.get("validasi") or {}).get("status") or "-",
                                "reaksi": reaksi,
                                "mutasi_berikut": "batas_putaran",
                            })
                            break

                        pesan_baru, profil_baru, sasaran_baru, mutasi_baru = simulasi._tindak_lanjut_otomatis(
                            persona, profil_aktif, hasil, sasaran_terpakai
                        )
                        if pesan_baru is None or profil_baru is None:
                            status_sim = "puas"
                            alasan_selesai = "Seluruh sasaran persona terpenuhi."
                            queue.put({
                                "type": "sim_turn_end",
                                "persona_id": persona["id"],
                                "nama": persona["nama"],
                                "putaran": putaran,
                                "status_rencana": hasil.get("status_rencana") or "kosong",
                                "skill_utama": hasil["skill_gap"][0]["label"] if hasil.get("skill_gap") else "-",
                                "profil_acuan": hasil["kursus"][0]["record_id"] if hasil.get("kursus") else "-",
                                "gaji_idr": hasil["kursus"][0]["gaji_bulanan_idr"] if hasil.get("kursus") else 0,
                                "loop_dalam": loops,
                                "langkah": hasil.get("langkah", 0),
                                "validasi": (hasil.get("validasi") or {}).get("status") or "-",
                                "reaksi": "Sesuai! Seluruh kebutuhan contoh pengguna sudah terpenuhi.",
                                "mutasi_berikut": "puas",
                            })
                            break

                        if llm_enabled and groq_key and not stop_flag.is_set():
                            pesan_baru = simulasi._parafrasa_keluhan_groq(
                                groq_key,
                                groq_model,
                                persona["nama"],
                                simulasi._ringkas_hasil_putaran(hasil),
                                pesan_baru,
                            )
                        if sasaran_baru:
                            sasaran_terpakai.append(sasaran_baru)

                        queue.put({
                            "type": "sim_turn_end",
                            "persona_id": persona["id"],
                            "nama": persona["nama"],
                            "putaran": putaran,
                            "status_rencana": hasil.get("status_rencana") or "kosong",
                            "skill_utama": hasil["skill_gap"][0]["label"] if hasil.get("skill_gap") else "-",
                            "profil_acuan": hasil["kursus"][0]["record_id"] if hasil.get("kursus") else "-",
                            "gaji_idr": hasil["kursus"][0]["gaji_bulanan_idr"] if hasil.get("kursus") else 0,
                            "loop_dalam": loops,
                            "langkah": hasil.get("langkah", 0),
                            "validasi": (hasil.get("validasi") or {}).get("status") or "-",
                            "reaksi": pesan_baru,
                            "mutasi_berikut": mutasi_baru,
                        })
                        profil_aktif = profil_baru
                        pesan_pengguna = pesan_baru
                        mutasi = mutasi_baru

                    jumlah_selesai += 1
                    if status_sim == "puas":
                        jumlah_puas += 1
                    queue.put({
                        "type": "sim_persona_done",
                        "persona_id": persona["id"],
                        "nama": persona["nama"],
                        "status_simulasi": status_sim,
                        "jumlah_putaran": putaran_berjalan,
                        "alasan_selesai": alasan_selesai,
                    })

                queue.put({
                    "type": "sim_done",
                    "jumlah_persona": jumlah_selesai,
                    "jumlah_puas": jumlah_puas,
                    "total_putaran": total_putaran,
                    "loop_dalam_terpicu": loop_counts,
                    "dihentikan": stop_flag.is_set(),
                })
            except Exception as exc:
                logging.exception("Gagal menjalankan auto-simulasi Office")
                queue.put({"type": "run_error", "error": str(exc) or "Auto-simulasi gagal dijalankan."})
            finally:
                self.server.kunci.release()
                queue.put(None)

        Thread(target=worker, daemon=True).start()

        try:
            while True:
                try:
                    item = queue.get(timeout=4.0)
                except Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    continue
                if item is None:
                    break
                self.send_sse_event(item)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            stop_flag.set()
        finally:
            stop_flag.set()
            try:
                self.close_connection = True
            except Exception:
                pass


def main():
    default_port = int(os.environ.get("PORT", "8765"))
    default_host = os.environ.get("HOST", "0.0.0.0" if "PORT" in os.environ else "127.0.0.1")
    parser = argparse.ArgumentParser(description="Jalankan UI Navigator Karier Indonesia.")
    parser.add_argument("--host", default=default_host)
    parser.add_argument("--port", type=jam_positif, default=default_port)
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with ServerNavigator((args.host, args.port)) as server:
        print(f"NgeAI Yuk siap di http://{args.host}:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
