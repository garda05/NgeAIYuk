"""Uji pemanggilan Groq dan cadangan Qwen lokal tanpa jaringan: semua respons server dipalsukan."""

import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import model_bahasa  # noqa: E402
from model_bahasa import GROQ_URL, ModelBahasa, ModelGroq, baca_pengaturan  # noqa: E402

KURSUS = [{"judul": "X", "skill_dituju": ["sql"], "jam": 1, "level": "Beginner", "url": "u",
           "capaian": "Write SQL queries.Clean data"}]


def respons_groq(keluaran: dict):
    body = io.BytesIO(json.dumps({
        "choices": [{"message": {"content": json.dumps(keluaran)}}],
        "usage": {"prompt_tokens": 300, "completion_tokens": 40, "total_tokens": 340,
                  "prompt_time": 0.02, "completion_time": 0.05},
    }).encode())
    body.__enter__ = lambda self=body: self
    body.__exit__ = lambda *a: None
    return body


class UjiGroq(unittest.TestCase):
    def test_permintaan_memakai_skema_ketat_dan_api_key(self):
        terkirim = []

        def server_palsu(request, timeout):
            terkirim.append(request)
            return respons_groq({"pilihan": "K1S1", "bukti": "1"})

        with mock.patch.object(model_bahasa, "urlopen", side_effect=server_palsu):
            model = ModelGroq("kunci-uji")
            hasil = model.jawab(KURSUS, "q")
        request = terkirim[0]
        payload = json.loads(request.data)
        self.assertEqual(request.full_url, GROQ_URL)
        self.assertEqual(request.get_header("Authorization"), "Bearer kunci-uji")
        self.assertEqual(payload["model"], "openai/gpt-oss-20b")
        self.assertTrue(payload["response_format"]["json_schema"]["strict"])
        self.assertEqual([pesan["role"] for pesan in payload["messages"]], ["user"])
        self.assertEqual(hasil["status"], "ditemukan")
        self.assertEqual(hasil["bukti_model"]["kalimat"], "Write SQL queries.")
        self.assertEqual(hasil["butir_capaian"], ["Write SQL queries.", "Clean data"])
        self.assertEqual(hasil["model"], "gpt-oss-20b (Groq)")
        self.assertEqual(model.last_telemetry["predicted_per_second"], 800.0)

    def test_id_asing_tetap_ditolak(self):
        with mock.patch.object(model_bahasa, "urlopen", return_value=respons_groq({"pilihan": "K9S9", "bukti": "0"})):
            with self.assertRaisesRegex(RuntimeError, "tidak ditemukan"):
                ModelGroq("kunci-uji").jawab(KURSUS, "q")


class UjiCadanganLokal(unittest.TestCase):
    JAWABAN_LOKAL = {"status": "ditemukan", "indeks_kursus": 0, "model": "Qwen2.5-0.5B lokal"}

    def test_tanpa_api_key_langsung_lokal(self):
        with mock.patch.object(model_bahasa.ModelLokal, "jawab", return_value=self.JAWABAN_LOKAL) as lokal, \
                mock.patch.object(model_bahasa, "urlopen") as jaringan:
            hasil = ModelBahasa(Path("."), api_key=None).jawab(KURSUS, "q")
        jaringan.assert_not_called()
        lokal.assert_called_once()
        self.assertEqual(hasil["model"], "Qwen2.5-0.5B lokal")

    def test_groq_gagal_pindah_ke_lokal_dan_alasannya_dicatat(self):
        batas_habis = HTTPError(GROQ_URL, 429, "Too Many Requests", {}, None)
        with mock.patch.object(model_bahasa, "urlopen", side_effect=batas_habis), \
                mock.patch.object(model_bahasa.ModelLokal, "jawab", return_value=self.JAWABAN_LOKAL):
            hasil = ModelBahasa(Path("."), api_key="kunci-uji").jawab(KURSUS, "q")
        self.assertEqual(hasil["model"], "Qwen2.5-0.5B lokal (cadangan; Groq menolak permintaan, HTTP 429)")


class UjiPengaturan(unittest.TestCase):
    def test_api_key_dari_env_file_dan_variabel_lingkungan_didahulukan(self):
        with tempfile.TemporaryDirectory() as folder:
            env_file = Path(folder) / ".env"
            env_file.write_text('# komentar\nGROQ_API_KEY="dari-file"\n', encoding="utf-8")
            with mock.patch.dict(os.environ, {}, clear=True):
                self.assertEqual(baca_pengaturan("GROQ_API_KEY", env_file), "dari-file")
                self.assertIsNone(baca_pengaturan("GROQ_API_KEY", Path(folder) / "tidak-ada.env"))
            with mock.patch.dict(os.environ, {"GROQ_API_KEY": "dari-env"}, clear=True):
                self.assertEqual(baca_pengaturan("GROQ_API_KEY", env_file), "dari-env")

    def test_status_untuk_ui_tidak_memuat_api_key(self):
        # Status ini dikirim ke browser lewat /api/model, jadi API key tidak boleh ikut.
        with mock.patch.dict(os.environ, {"GROQ_API_KEY": "gsk_rahasia", "GROQ_MODEL": "openai/gpt-oss-120b"}, clear=True):
            status = model_bahasa.pengaturan_groq()
        self.assertEqual(status, {"aktif": True, "model": "openai/gpt-oss-120b"})
        self.assertNotIn("gsk_rahasia", json.dumps(status))


if __name__ == "__main__":
    unittest.main()
