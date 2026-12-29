"""Skenario uji NgeAI Yuk (7 Agen Spesialis & Dataset Survei Karier Tech Indonesia 480 Profil).

Menguji:
1. Rekomendasi berbasis fakta CSV Indonesia (SQL, kesetaraan huruf kecil, sinonim Indonesia).
2. Seluruh percabangan multi-agen: kontrol tanpa revisi, revisi jenjang (Analis_Pasar_Gaji -> cari_level_pemula),
   revisi durasi (Penyusun_Strategi -> cari_lebih_singkat), waktu kurang, dan pindah skill karier (ganti_skill).
3. Penolakan input di luar cakupan 12 karier / 23 skill tanpa halusinasi.
4. Pola supervisor hub-and-spoke Koordinator atas 6 agen pekerja, kebijakan maks_revisi=0, dan batas MAKS_LANGKAH.
5. Verifikasi 5 fakta CSV di Validasi_Data (termasuk penolakan data tidak valid -> cari_pengganti) serta akurasi
   Analis_Pasar_Gaji & Analis_Dampak_AI.
6. Pengecualian skill yang sudah dikuasai dan keamanan skema keluaran ModelLokal.

Jalankan dari folder proyek:
  .\\.venv\\Scripts\\python.exe -X utf8 -m unittest -v
"""

import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import alur  # noqa: E402
from alur import PEKERJA, bangun_alur  # noqa: E402
from katalog import (  # noqa: E402
    KatalogKursus,
    bahasa_kursus,
    baris_katalog,
    canonical_skill,
    estimasi_jam_persiapan,
    level_standar,
)

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
KATALOG = KatalogKursus(CACHE)
CSV = {row["record_id"]: row for row in baris_katalog()}


def stub_llm(kursus, pertanyaan):
    """Stub LLM deterministik: memilih opsi teratas yang sudah lolos pra-seleksi fakta."""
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
    }


def jalankan(preferensi, target, jam, minggu, skill=(), jawab=stub_llm, maks_revisi=alur.MAKS_REVISI, katalog=KATALOG):
    events = []
    graph = bangun_alur(CACHE, jawab, maks_revisi=maks_revisi, on_event=events.append, katalog=katalog)
    profil = {
        "jurusan": "Sistem Informasi",
        "preferensi": preferensi,
        "target": target,
        "skill": list(skill),
        "jam": jam,
        "minggu": minggu,
        "pertanyaan": "Profil praktisi mana yang paling cocok dijadikan tolok ukur awal?",
    }
    return graph.invoke({"profil": profil}), events


def node_dijalankan(events):
    """Urutan 6 agen pekerja yang dijalankan (di luar Koordinator)."""
    return [e["agent"] for e in events if e["type"] == "node_start" and e["agent"] != "Koordinator"]


class Uji1Rekomendasi(unittest.TestCase):
    """Mode fokus satu skill: SQL, 4 jam x 5 minggu (anggaran 20 jam)."""

    def periksa(self, target):
        hasil, _ = jalankan("skill", target, 4, 5)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertEqual(len(hasil["kursus"]), 1, "harus menghasilkan tepat satu profil acuan utama")
        kursus = hasil["kursus"][0]
        baris = CSV[kursus["url"]]

        self.assertEqual(kursus["record_id"], baris["record_id"])
        self.assertFalse(kursus["url"].startswith("http"), "tidak boleh menggunakan URL kursus eksternal")
        self.assertEqual(canonical_skill(baris["bahasa_pemrograman_utama"]), "sql")
        self.assertIn(kursus["level"], ("Beginner", "Intermediate"))
        self.assertLessEqual(kursus["jam"], 20)
        self.assertEqual(
            (kursus["posisi"], kursus["gaji_bulanan_idr"], kursus["jam"], kursus["level"]),
            (
                baris["posisi_pekerjaan"],
                int(float(baris["gaji_pokok_bulanan_idr"])),
                estimasi_jam_persiapan(baris),
                level_standar(baris["level_senioritas"]),
            ),
            "seluruh atribut profil harus identik dengan baris CSV Indonesia",
        )

        # Analisis gaji Rupiah, dampak AI, dan 4 tahapan strategi wajib terisi
        self.assertIsNotNone(hasil["analisis_gaji"])
        self.assertGreater(hasil["analisis_gaji"]["median_gaji_bulanan_idr"], 5_000_000)
        self.assertIsNotNone(hasil["analisis_ai"])
        self.assertGreater(hasil["analisis_ai"]["persen_adopsi_ai_aktif"], 0)
        self.assertEqual(len(hasil["tahapan_strategi"]), 4)
        self.assertGreaterEqual(len(hasil["profil_rujukan"]), 1)

        jadwal = [sum(b["jam"] for b in minggu) for minggu in hasil["jadwal"]]
        self.assertEqual(sum(jadwal), kursus["jam"])
        self.assertTrue(all(j <= 4 for j in jadwal))
        self.assertLessEqual(len(jadwal), 5)
        self.assertEqual(hasil["validasi"]["status"], "lolos")
        self.assertEqual(hasil["validasi"]["bahasa"], "Indonesia")
        return hasil

    def test_sql(self):
        self.periksa("SQL")

    def test_huruf_kecil_dan_hasil_berulang_sama(self):
        self.assertEqual(self.periksa("sql")["kursus"], self.periksa("SQL")["kursus"])

    def test_sinonim_indonesia_dipetakan_ke_katalog(self):
        hasil_db, _ = jalankan("skill", "basis data", 4, 5)
        self.assertEqual(hasil_db["status_rencana"], "siap")
        self.assertEqual(hasil_db["skill_gap"][0]["skill"], "sql")

        hasil_ux, _ = jalankan("karier", "Desainer UI/UX", 5, 4)
        self.assertEqual(hasil_ux["status_rencana"], "siap")
        self.assertEqual(hasil_ux["peran_resmi"], "UI/UX Designer")


class Uji2Percabangan(unittest.TestCase):
    """Menguji seluruh rute kondisional pada arsitektur 7 agen."""

    def test_a_revisi_jenjang_oleh_analis_pasar_gaji(self):
        hasil, events = jalankan("karier", "UI/UX Designer", 4, 4)
        self.assertEqual(
            node_dijalankan(events),
            [
                "Pemetaan_Karier",
                "Pencarian_Profil_RAG",
                "Analis_Pasar_Gaji",
                "Pencarian_Profil_RAG",
                "Analis_Pasar_Gaji",
                "Analis_Dampak_AI",
                "Validasi_Data",
                "Penyusun_Strategi",
            ],
        )
        self.assertIn("Analis_Pasar_Gaji:jenjang_tinggi", hasil["jalur"])
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertEqual(hasil["kursus"][0]["level"], "Beginner")
        self.assertLessEqual(hasil["kursus"][0]["jam"], 16)
        awal, revisi = hasil["upaya"]
        self.assertGreater(awal["jam"], 16)
        self.assertEqual(revisi["alasan_cari"], "jenjang")

    def test_b_kontrol_anggaran_cukup_tanpa_revisi(self):
        hasil, events = jalankan("karier", "UI/UX Designer", 7, 4)
        self.assertEqual(
            node_dijalankan(events),
            [
                "Pemetaan_Karier",
                "Pencarian_Profil_RAG",
                "Analis_Pasar_Gaji",
                "Analis_Dampak_AI",
                "Validasi_Data",
                "Penyusun_Strategi",
            ],
        )
        self.assertEqual(hasil["status_rencana"], "siap")
        hasil_a, _ = jalankan("karier", "UI/UX Designer", 4, 4)
        self.assertEqual(
            hasil["kursus"][0]["record_id"],
            hasil_a["upaya"][0]["kandidat"][0]["record_id"],
            "dengan anggaran 28 jam yang cukup, kandidat teratas langsung dipilih tanpa revisi",
        )

    def test_c_revisi_durasi_oleh_penyusun_strategi(self):
        hasil, events = jalankan("skill", "API OpenAPI Specs", 3, 5)
        self.assertIn("Penyusun_Strategi:terlalu_panjang", hasil["jalur"])
        kirim = [(e["to"], e["perintah"]) for e in events if e["type"] == "dispatch"]
        self.assertIn(("Pencarian_Profil_RAG", "cari_lebih_singkat"), kirim)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertLessEqual(hasil["kursus"][0]["jam"], 15)

    def test_d_tidak_ada_yang_muat(self):
        hasil, _ = jalankan("skill", "SQL", 2, 4)
        self.assertEqual(hasil["status_rencana"], "waktu_kurang")
        self.assertEqual(hasil["kursus"], [])
        self.assertGreater(hasil["jam_kursus_terpendek"], 8)
        self.assertEqual(hasil["jalur"][-1], "Penyusun_Strategi:tidak_ada_yang_muat")

    def test_e_mode_karier_pindah_skill_saat_tidak_ada_yang_muat(self):
        hasil, events = jalankan("karier", "UI/UX Designer", 1, 3)
        self.assertIn("Pemetaan_Karier:ganti_skill", hasil["jalur"])
        self.assertTrue(
            hasil["draft_tujuan"].endswith(f"Mulai dari {hasil['skill_gap'][0]['label']}."),
            "draft tujuan harus diperbarui ke skill prioritas kedua",
        )
        self.assertTrue(
            any(e["type"] == "dispatch" and e["to"] == "Pemetaan_Karier" and e["kind"] == "ulang" for e in events),
            "Koordinator harus menugaskan ulang Pemetaan_Karier",
        )
        self.assertLessEqual(node_dijalankan(events).count("Pemetaan_Karier"), 2)


class Uji3TidakDidukung(unittest.TestCase):
    def test_pilot_helikopter(self):
        hasil, events = jalankan("karier", "Pilot Helikopter", 4, 4)
        self.assertEqual(hasil["status_rencana"], "belum_tersedia")
        self.assertEqual(hasil["kursus"], [])
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Karier"], "harus berhenti di Pemetaan_Karier")

    def test_jebakan_pilot(self):
        hasil, _ = jalankan("karier", "Pilot", 4, 4)
        self.assertEqual(hasil["kursus"], [])
        self.assertLess(len(KATALOG.cari_peran("Pilot")), 3)

    def test_menggambar_tanpa_rekomendasi_paksa(self):
        hasil, events = jalankan("skill", "Menggambar", 4, 4)
        self.assertEqual(hasil["status_rencana"], "belum_tersedia")
        self.assertEqual(hasil["kursus"], [])
        self.assertEqual(node_dijalankan(events), ["Pemetaan_Karier"])

    def test_alternatif_figma_system_tersedia_di_csv(self):
        self.assertGreaterEqual(len(KATALOG.cari("figma system")), 5)


class UjiKoordinator(unittest.TestCase):
    """Koordinator adalah pusat hub-and-spoke untuk seluruh 6 agen spesialis."""

    def test_setiap_pekerja_diapit_koordinator(self):
        self.assertEqual(len(PEKERJA), 6, "harus ada tepat 6 agen pekerja di bawah 1 Koordinator (total 7 agen)")
        hasil, events = jalankan("skill", "API OpenAPI Specs", 3, 5)
        urutan = [e["agent"] for e in events if e["type"] == "node_start"]
        self.assertEqual(urutan[0::2], ["Koordinator"] * (len(urutan) // 2 + 1), "pola hub-and-spoke wajib terjaga")
        self.assertTrue(all(agen in PEKERJA for agen in urutan[1::2]))
        self.assertEqual(len(hasil["keputusan"]), len(urutan[1::2]) + 1)
        self.assertEqual(hasil["keputusan"][-1]["ke"], "selesai")

    def test_anggaran_revisi_nol_dipegang_koordinator(self):
        hasil, _ = jalankan("skill", "API OpenAPI Specs", 3, 5, maks_revisi=0)
        perintah = [k["perintah"] for k in hasil["keputusan"]]
        self.assertNotIn("cari_lebih_singkat", perintah)
        self.assertNotIn("cari_level_pemula", perintah)
        self.assertEqual(hasil["status_rencana"], "waktu_kurang")

    def test_batas_langkah_menghentikan_alur(self):
        with mock.patch.object(alur, "MAKS_LANGKAH", 3):
            hasil, events = jalankan("karier", "UI/UX Designer", 4, 4)
        self.assertEqual(sum(e["type"] == "dispatch" and e["to"] != "selesai" for e in events), 3)
        self.assertEqual(hasil["keputusan"][-1]["ke"], "selesai")
        self.assertEqual(hasil["status_rencana"], "belum_tersedia")


class UjiValidasiDanPasar(unittest.TestCase):
    def test_bahasa_dataset_indonesia(self):
        contoh = next(iter(CSV.values()))
        self.assertEqual(bahasa_kursus(contoh), "Indonesia")

    def test_validasi_menolak_manipulasi_fakta_csv_dan_meminta_pengganti(self):
        asli_cari = KATALOG.cari

        class KatalogManipulasi:
            def cari_peran(self, peran):
                return KATALOG.cari_peran(peran)

            def cari(self, skill, peran=""):
                hasil = list(asli_cari(skill, peran))
                if hasil:
                    rusak = {**hasil[0], "gaji_bulanan_idr": 999_999_999, "skor": 9.99}
                    return (rusak, *hasil[1:])
                return tuple(hasil)

        hasil, events = jalankan("skill", "SQL", 6, 4, katalog=KatalogManipulasi())
        self.assertIn("Validasi_Data:tidak_valid", hasil["jalur"])
        kirim = [(e["to"], e["perintah"]) for e in events if e["type"] == "dispatch"]
        self.assertIn(("Pencarian_Profil_RAG", "cari_pengganti"), kirim)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertEqual(hasil["validasi"]["status"], "lolos")
        self.assertNotEqual(hasil["kursus"][0]["gaji_bulanan_idr"], 999_999_999)


class UjiModePeranDanModelLokal(unittest.TestCase):
    def test_skill_yang_dikuasai_dikecualikan(self):
        awal, _ = jalankan("karier", "UI/UX Designer", 7, 4)
        utama = awal["skill_gap"][0]["skill"]
        berikut, _ = jalankan("karier", "UI/UX Designer", 7, 4, skill=[utama])
        self.assertNotEqual(berikut["skill_gap"][0]["skill"], utama)

    def test_llm_hanya_memilih_kandidat_berbukti_kuat(self):
        def pilih_terakhir(kursus, pertanyaan):
            return {**stub_llm(kursus[-1:], pertanyaan), "indeks_kursus": len(kursus) - 1}

        hasil, _ = jalankan("karier", "Data Scientist", 7, 5, jawab=pilih_terakhir)
        self.assertEqual(hasil["status_rencana"], "siap")
        self.assertTrue(hasil["bukti_relevansi"]["terverifikasi"])

    def jawab_dengan_keluaran(self, keluaran):
        import io
        import json
        import model_lokal

        respons = io.BytesIO(json.dumps({"choices": [{"message": {"content": json.dumps(keluaran)}}]}).encode())
        respons.__enter__ = lambda self=respons: self
        respons.__exit__ = lambda *a: None
        model = model_lokal.ModelLokal(CACHE)
        model.server, model.base_url = object(), "http://127.0.0.1:9"
        kursus = [{
            "judul": "Data Scientist Junior di Startup",
            "skill_dituju": ["sql"],
            "jam": 13,
            "level": "Beginner",
            "url": "TECH_2026_08423",
            "capaian": "Membangun pipeline SQL harian. Menganalisis metrik produk.",
        }]
        with mock.patch.object(model_lokal, "urlopen", return_value=respons):
            return model.jawab(kursus, "q")

    def test_id_asing_dari_model_ditolak(self):
        with self.assertRaisesRegex(RuntimeError, "tidak ditemukan"):
            self.jawab_dengan_keluaran({"pilihan": "K9S9", "bukti": 1})

    def test_nomor_bukti_diperiksa_aplikasi(self):
        hasil = self.jawab_dengan_keluaran({"pilihan": "K1S1", "bukti": 1})
        self.assertEqual(hasil["bukti_model"]["kalimat"], "Membangun pipeline SQL harian.")
        self.assertIsNone(self.jawab_dengan_keluaran({"pilihan": "K1S1", "bukti": 7})["bukti_model"])


if __name__ == "__main__":
    unittest.main()
