"""Model bahasa untuk agen Pencarian: Groq (layanan AI di cloud) jika API key tersedia, Qwen lokal sebagai cadangan.

API key dibaca dari variabel lingkungan GROQ_API_KEY atau dari file .env di folder proyek (tidak ikut commit).
Kedua model menerima opsi, prompt, dan validasi yang sama dari model_lokal.py.
"""

import json
import logging
import os
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from model_lokal import PROMPT, ModelLokal, hasil_pilihan, susun_opsi

BASE = Path(__file__).resolve().parent
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "openai/gpt-oss-20b"
GROQ_KONTEKS = 131072


def baca_pengaturan(nama: str, env_file: Path = BASE / ".env") -> str | None:
    """Ambil nilai dari variabel lingkungan, lalu dari baris NAMA=nilai di file .env."""
    nilai = os.environ.get(nama, "").strip()
    if nilai:
        return nilai
    try:
        baris = env_file.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return None
    for teks in baris:
        kunci, tanda, isi = teks.strip().partition("=")
        if tanda and kunci.strip() == nama:
            return isi.strip().strip("\"'") or None
    return None


def pengaturan_groq() -> dict:
    """Status Groq untuk UI, tanpa menyertakan API key."""
    return {"aktif": bool(baca_pengaturan("GROQ_API_KEY")), "model": baca_pengaturan("GROQ_MODEL") or GROQ_MODEL}


class ModelGroq:
    def __init__(self, api_key: str, model: str | None = None):
        self.api_key = api_key
        self.model = model or GROQ_MODEL
        self.nama = f"{self.model.split('/')[-1]} (Groq)"
        self.last_telemetry = None

    def jawab(self, kursus: list[dict], pertanyaan: str):
        opsi, konteks, maks_bukti = susun_opsi(kursus)
        pesan = PROMPT.format_messages(question=pertanyaan, options=json.dumps(konteks, ensure_ascii=False))
        payload = {
            "model": self.model,
            # Dokumentasi Groq menyarankan semua instruksi ditaruh di pesan pengguna untuk model reasoning.
            "messages": [{"role": "user", "content": "\n\n".join(msg.content for msg in pesan)}],
            "temperature": 0,
            "max_completion_tokens": 1024,
            "reasoning_effort": "low",
            "include_reasoning": False,
            # strict: Groq membatasi keluaran ke skema ini, jadi jawaban hanya bisa berupa ID kandidat dan nomor bukti.
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "pilihan_kursus",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": {
                            "pilihan": {"type": "string", "enum": [*opsi, "tidak_tersedia"]},
                            "bukti": {"type": "string", "enum": [str(n) for n in range(maks_bukti + 1)]},
                        },
                        "required": ["pilihan", "bukti"],
                        "additionalProperties": False,
                    },
                },
            },
        }
        request = Request(GROQ_URL, data=json.dumps(payload).encode("utf-8"), headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
            "User-Agent": "NgeAIYuk/1.0",
        })
        started = time.perf_counter()
        try:
            with urlopen(request, timeout=20) as response:
                result = json.load(response)
            keluaran = json.loads(result["choices"][0]["message"]["content"])
            selected, nomor_bukti = keluaran["pilihan"], int(keluaran["bukti"])
        except HTTPError as exc:
            raise RuntimeError(f"Groq menolak permintaan, HTTP {exc.code}") from exc
        except (URLError, TimeoutError, OSError, KeyError, IndexError, TypeError, ValueError) as exc:
            raise RuntimeError("Groq tidak bisa dihubungi atau jawabannya tidak sesuai skema") from exc
        usage = result.get("usage") or {}
        completion_tokens = int(usage.get("completion_tokens") or 0)
        completion_time = float(usage.get("completion_time") or 0.0)
        self.last_telemetry = {
            "prompt_tokens": int(usage.get("prompt_tokens") or 0),
            "completion_tokens": completion_tokens,
            "total_tokens": int(usage.get("total_tokens") or 0),
            "ctx_size": GROQ_KONTEKS,
            "prompt_ms": round(float(usage.get("prompt_time") or 0.0) * 1000, 1),
            "predicted_ms": round(completion_time * 1000, 1),
            "predicted_per_second": round(completion_tokens / completion_time, 2) if completion_time else 0.0,
            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            "model": self.model,
            "runtime": "Groq API",
        }
        return hasil_pilihan(opsi, selected, nomor_bukti, self.nama)


class ModelBahasa:
    """Coba Groq lebih dulu; jika key tidak ada atau Groq gagal, pakai Qwen lokal dan catat alasannya."""

    def __init__(self, cache: Path, api_key: str | None = None, model: str | None = None):
        self.cache = cache
        self.groq = ModelGroq(api_key, model) if api_key else None
        self.lokal = None
        self.last_telemetry = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if self.lokal is not None:
            self.lokal.__exit__(*exc)

    def jawab(self, kursus: list[dict], pertanyaan: str):
        alasan = None
        if self.groq is not None:
            try:
                hasil = self.groq.jawab(kursus, pertanyaan)
                self.last_telemetry = self.groq.last_telemetry
                return hasil
            except RuntimeError as exc:
                logging.warning("Groq gagal, memakai Qwen lokal: %s", exc)
                alasan = str(exc)
        if self.lokal is None:
            self.lokal = ModelLokal(self.cache)
        hasil = self.lokal.jawab(kursus, pertanyaan)
        self.last_telemetry = self.lokal.last_telemetry
        if alasan:
            hasil = {**hasil, "model": f"{hasil['model']} (cadangan; {alasan})"}
        return hasil


def buat_model(cache: Path) -> ModelBahasa:
    return ModelBahasa(cache, baca_pengaturan("GROQ_API_KEY"), baca_pengaturan("GROQ_MODEL"))
