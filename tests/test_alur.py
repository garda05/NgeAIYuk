"""Tiga skenario uji NgeAIYuk: rekomendasi, percabangan, dan input yang tidak didukung katalog.

LLM diganti stub agar uji cepat dan bisa diulang; model asli (Groq atau Qwen lokal) diuji lewat `main.py --demo`.
Jalankan dari folder proyek:  .\\.venv\\Scripts\\python.exe -X utf8 -m unittest -v
"""

import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alur import bangun_alur  # noqa: E402
from katalog import KatalogKursus, baris_katalog, canonical_skill  # noqa: E402

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
KATALOG = KatalogKursus(CACHE)
CSV = {row["course_url"]: row for row in baris_katalog()}


def stub_qwen(kursus, pertanyaan):
    """Meniru Qwen: memilih opsi pertama tanpa menunjuk bukti."""
    pertama = kursus[0]
    return {"status": "ditemukan", "indeks_kursus": 0, "bukti_model": None, "kursus": pertama["judul"],
            "skill": pertama["skill_dituju"][0], "jam": pertama["jam"], "level": pertama["level"],
            "url": pertama["url"], "capaian": pertama["capaian"]}


def jalankan(preferensi, target, jam, minggu, skill=(), jawab=stub_qwen):
    events = []
    graph = bangun_alur(CACHE, jawab, on_event=events.append, katalog=KATALOG)
    profil = {"jurusan": "Sistem Informasi", "preferensi": preferensi, "target": target, "skill": list(skill),
              "jam": jam, "minggu": minggu, "pertanyaan": "Kursus mana yang cocok untuk mulai?"}
    return graph.invoke({"profil": profil}), events


def node_dijalankan(events):
    return [e["agent"] for e in events if e["type"] == "node_start"]


class Uji1Rekomendasi(unittest.TestCase):
    """Mode skill: SQL, 4 jam x 5 minggu (anggaran 20 jam)."""

    def periksa(self, target):
        hasil, _ = jalankan("skill", target, 4, 5)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertEqual(len(hasil["kursus"]), 1, "harus tepat satu kursus")
        kursus = hasil["kursus"][0]
        baris = CSV[kursus["url"]]
        self.assertIn("sql", {canonical_skill(s) for s in baris["skills"].split(" | ")})
        self.assertIn(kursus["level"], ("Beginner", "Intermediate"))
        self.assertLessEqual(kursus["jam"], 20)
        self.assertEqual((kursus["judul"], kursus["jam"], kursus["level"]),
                         (baris["title"], int(baris["duration_hours"]), baris["level"]), "detail harus sama dengan CSV")
        jadwal = [sum(b["jam"] for b in minggu) for minggu in hasil["jadwal"]]
        self.assertEqual(sum(jadwal), kursus["jam"])
        self.assertTrue(all(j <= 4 for j in jadwal))
        self.assertLessEqual(len(jadwal), 5)
        self.assertTrue(hasil["bukti_relevansi"]["terverifikasi"], "capaian belajar harus menyebut SQL")
        akhir = hasil["upaya"][-1]
        muat = [c for c in akhir["kandidat"] if c["jam"] <= 20]
        self.assertEqual(kursus["judul"], muat[0]["judul"], "pilihan harus urutan teratas di antara yang muat")
        return hasil

    def test_sql(self):
        self.periksa("SQL")

    def test_huruf_kecil_dan_hasil_berulang_sama(self):
        self.assertEqual(self.periksa("sql")["kursus"], self.periksa("SQL")["kursus"])

    def test_sinonim_indonesia_tidak_gagal_diam_diam(self):
        hasil, _ = jalankan("skill", "basis data", 4, 5)
        if hasil["status_rencana"] != "siap":
            self.assertTrue(hasil["catatan_tujuan"], "input tak dikenal harus diberi penjelasan")


class Uji2Percabangan(unittest.TestCase):
    """A dan B hanya berbeda anggaran; C menguji rute 'tidak ada yang muat'."""

    def test_a_revisi_saat_terlalu_panjang(self):
        hasil, events = jalankan("karier", "Data Analyst", 4, 4)
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Skill", "Pencarian_Kursus_RAG", "Penyusun_Roadmap",
                                                   "Pencarian_Kursus_RAG", "Penyusun_Roadmap"])
        self.assertIn("Penyusun_Roadmap:terlalu_panjang", hasil["jalur"])
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertLessEqual(hasil["kursus"][0]["jam"], 16)
        awal, revisi = hasil["upaya"]
        self.assertGreater(awal["jam"], 16)
        self.assertEqual(awal["skill"], revisi["skill"], "revisi tetap pada skill yang sama")

    def test_b_kontrol_anggaran_cukup_tanpa_revisi(self):
        hasil, events = jalankan("karier", "Data Analyst", 7, 4)
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Skill", "Pencarian_Kursus_RAG", "Penyusun_Roadmap"])
        self.assertEqual(hasil["status_rencana"], "siap")
        hasil_a, _ = jalankan("karier", "Data Analyst", 4, 4)
        self.assertEqual(hasil["kursus"][0]["judul"], hasil_a["upaya"][0]["kandidat"][0]["judul"],
                         "dengan anggaran cukup, kandidat awal A langsung dipilih")

    def test_c_tidak_ada_yang_muat(self):
        hasil, _ = jalankan("skill", "SQL", 2, 5)
        self.assertEqual(hasil["status_rencana"], "waktu_kurang")
        self.assertEqual(hasil["kursus"], [])
        self.assertGreater(hasil["jam_kursus_terpendek"], 10)
        self.assertEqual(hasil["jalur"][-1], "Penyusun_Roadmap:tidak_ada_yang_muat")

    def test_mode_peran_pindah_skill_saat_tidak_ada_yang_muat(self):
        hasil, events = jalankan("karier", "Data Analyst", 1, 3)
        self.assertIn("Pemetaan_Skill:ganti_skill", hasil["jalur"])
        self.assertTrue(hasil["draft_tujuan"].endswith(f"Mulai dari {hasil['skill_gap'][0]['label']}."),
                        "draft tujuan harus menyebut skill pengganti")
        self.assertTrue(any(e["type"] == "edge_revisi" and e["to"] == "Pemetaan_Skill" for e in events))
        self.assertLessEqual(node_dijalankan(events).count("Pemetaan_Skill"), 2, "alur harus berhenti")


class Uji3TidakDidukung(unittest.TestCase):
    def test_pilot_helikopter(self):
        hasil, events = jalankan("karier", "Pilot Helikopter", 4, 4)
        self.assertEqual(hasil["status_rencana"], "belum_tersedia")
        self.assertEqual(hasil["kursus"], [])
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Skill"], "tidak boleh sampai ke Pencarian atau Qwen")

    def test_jebakan_pilot(self):
        hasil, _ = jalankan("karier", "Pilot", 4, 4)
        self.assertEqual(hasil["kursus"], [])
        self.assertLess(len(KATALOG.cari_peran("Pilot")), 3)

    def test_menggambar_tanpa_rekomendasi_paksa(self):
        hasil, events = jalankan("skill", "Menggambar", 4, 4)
        self.assertEqual(hasil["kursus"], [])
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Skill"])

    def test_alternatif_desain_grafis_punya_kursus(self):
        self.assertGreaterEqual(len(KATALOG.cari("graphic design")), 1, "alternatif yang ditawarkan UI harus punya kursus")


class UjiModePeran(unittest.TestCase):
    def test_skill_yang_dikuasai_dikecualikan(self):
        hasil, _ = jalankan("karier", "Data Analyst", 7, 4, skill=["data analysis"])
        self.assertNotEqual(hasil["skill_gap"][0]["skill"], "data analysis")

    def test_llm_tidak_bisa_melanggar_kriteria_utama(self):
        """Qwen asli pernah memilih kursus tanpa bukti capaian padahal ada kursus berbukti yang muat."""
        def qwen_pilih_terakhir(kursus, pertanyaan):
            return {**stub_qwen(kursus[-1:], pertanyaan), "indeks_kursus": len(kursus) - 1}

        hasil, _ = jalankan("karier", "Data Analyst", 7, 4, jawab=qwen_pilih_terakhir)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertTrue(hasil["bukti_relevansi"]["terverifikasi"],
                        "ada kursus muat yang capaiannya menyebut skill, jadi pilihan Qwen harus berbukti")

    def jawab_dengan_keluaran(self, keluaran):
        """Panggil ModelLokal.jawab dengan respons server palsu berisi `keluaran` dari model."""
        import io
        import json
        from unittest import mock

        import model_lokal

        respons = io.BytesIO(json.dumps({"choices": [{"message": {"content": json.dumps(keluaran)}}]}).encode())
        respons.__enter__ = lambda self=respons: self
        respons.__exit__ = lambda *a: None
        model = model_lokal.ModelLokal(CACHE)
        model.server, model.base_url = object(), "http://127.0.0.1:9"
        kursus = [{"judul": "X", "skill_dituju": ["sql"], "jam": 1, "level": "Beginner", "url": "u",
                   "capaian": "Write SQL queries.Clean data"}]
        with mock.patch.object(model_lokal, "urlopen", return_value=respons):
            return model.jawab(kursus, "q")

    def test_id_asing_dari_model_ditolak(self):
        with self.assertRaisesRegex(RuntimeError, "tidak ditemukan"):
            self.jawab_dengan_keluaran({"pilihan": "K9S9", "bukti": 1})

    def test_nomor_bukti_diperiksa_aplikasi(self):
        hasil = self.jawab_dengan_keluaran({"pilihan": "K1S1", "bukti": 1})
        self.assertEqual(hasil["bukti_model"]["kalimat"], "Write SQL queries.")
        self.assertIsNone(self.jawab_dengan_keluaran({"pilihan": "K1S1", "bukti": 7})["bukti_model"])


if __name__ == "__main__":
    unittest.main()
