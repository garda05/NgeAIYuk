"""Pengujian otomatis untuk simulasi otonom multi-putaran (simulasi.py)."""

import os
import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from katalog import KatalogKursus  # noqa: E402
import simulasi  # noqa: E402

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
KATALOG = KatalogKursus(CACHE)


class UjiSimulasiOtonom(unittest.TestCase):
    def test_lima_persona_picu_semua_loop_dalam_dan_luar(self):
        laporan, teks = simulasi.jalankan_daftar_persona(
            KATALOG, simulasi.daftar_persona(), simulasi._stub_llm
        )
        ringkas = laporan["ringkasan"]
        self.assertEqual(ringkas["jumlah_persona"], 5)
        self.assertEqual(ringkas["jumlah_puas"], 5)
        self.assertGreaterEqual(ringkas["total_putaran"], 12)
        for loop_nama in simulasi.LOOP_DALAM:
            self.assertGreaterEqual(
                ringkas["loop_dalam_terpicu"][loop_nama],
                1,
                f"Loop dalam '{loop_nama}' wajib terpicu minimal sekali pada mode persona.",
            )
        # Pastikan gaji palsu Rp 999.999.999 tidak pernah lolos ke hasil akhir.
        for persona in laporan["persona"]:
            for putaran in persona["riwayat"]:
                self.assertNotEqual(putaran["gaji_idr"], 999_999_999)
        self.assertNotIn("\u2014", teks)

    def test_mode_skenario_cakupan_100_persen(self):
        laporan, teks = simulasi.jalankan_mode_skenario(KATALOG, simulasi._stub_llm)
        self.assertEqual(laporan["ringkasan"]["cakupan_persen"], 100.0)
        self.assertEqual(len(laporan["ringkasan"]["cabang_tercapai"]), len(simulasi.CABANG_WAJIB))
        self.assertNotIn("\u2014", teks)

    def test_generator_terus_deterministik_dan_aman(self):
        rng = random.Random(7)
        daftar = [simulasi.buat_persona_acak(rng, i + 1) for i in range(4)]
        laporan, _ = simulasi.jalankan_daftar_persona(KATALOG, daftar, simulasi._stub_llm)
        self.assertEqual(laporan["ringkasan"]["jumlah_persona"], 4)
        for persona in laporan["persona"]:
            self.assertIn(persona["status_simulasi"], ("puas", "batas_putaran"))
            self.assertLessEqual(persona["jumlah_putaran"], 4)
            self.assertGreaterEqual(persona["jumlah_putaran"], 1)

    def test_diagram_mermaid_memuat_loop_luar_dan_dalam(self):
        mmd = simulasi.cetak_mermaid_lengkap()
        self.assertIn("Pengguna_Simulasi", mmd)
        self.assertIn("Tim_7_Agen", mmd)
        self.assertIn("Evaluasi_Pengguna", mmd)
        self.assertIn("Koordinator", mmd)
        self.assertNotIn("\u2014", mmd)


if __name__ == "__main__":
    unittest.main()
