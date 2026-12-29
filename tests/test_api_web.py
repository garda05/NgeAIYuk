"""Uji fungsional endpoint HTTP aplikasi web NgeAI Yuk (480 profil karier tech Indonesia & 7 agen).

Menguji:
- /api/katalog: 480 profil CSV Indonesia, pencarian semantik FAISS, filter profesi, jenjang, pola kerja, & maks jam,
  serta ketiadaan URL kursus eksternal.
- /api/tanya: seleksi profil terverifikasi dan penolakan pertanyaan di luar fakta CSV (harga sertifikat).
- /api/rencana & /api/office/state: jejak 7 agen lengkap, analisis gaji IDR, dampak AI, kebijakan maks_revisi=0,
  dan sinkronisasi ke OfficeStore (7 kru).
- /api/office/run: streaming SSE berurutan (run_started -> dispatch -> gateway_call -> run_done).
- /api/belajar_bab: lembar panduan praktik mandiri Bahasa Indonesia bebas karakter em-dash.
"""

import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app  # noqa: E402
from office_state import OfficeStore  # noqa: E402
from tests.test_alur import KATALOG  # noqa: E402


def stub_jawab_llm(kursus, pertanyaan, collector=None, llm_enabled=True):
    if not llm_enabled:
        return {"status": "bypassed"}
    if "harga" in pertanyaan.lower():
        return {"status": "tidak_tersedia", "model": "stub-llm"}
    pertama = kursus[0]
    if collector is not None:
        collector.append({
            "prompt_tokens": 120,
            "completion_tokens": 16,
            "total_tokens": 136,
            "ctx_size": 2048,
            "prompt_ms": 8.0,
            "predicted_ms": 12.0,
            "predicted_per_second": 420.0,
            "duration_ms": 20.0,
            "model": "stub-llm",
            "runtime": "stub",
        })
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
        "model": "stub-llm",
    }


class UjiApiWebFungsional(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.patch_katalog = mock.patch.object(app.ServerNavigator, "get_katalog", return_value=KATALOG)
        cls.patch_llm = mock.patch.object(app.ServerNavigator, "jawab_llm", side_effect=stub_jawab_llm)
        cls.patch_katalog.start()
        cls.patch_llm.start()

        cls.server = app.ServerNavigator(("127.0.0.1", 0))
        cls.server.office = OfficeStore(Path(cls.tmp_dir.name))
        cls.port = cls.server.server_address[1]
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.patch_llm.stop()
        cls.patch_katalog.stop()
        cls.tmp_dir.cleanup()

    def get_json(self, path: str) -> dict:
        with urlopen(self.base + path, timeout=15) as res:
            self.assertEqual(res.status, 200)
            return json.loads(res.read().decode("utf-8"))

    def post_json(self, path: str, payload: dict) -> dict:
        req = Request(
            self.base + path,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(req, timeout=15) as res:
            self.assertEqual(res.status, 200)
            return json.loads(res.read().decode("utf-8"))

    def test_katalog_480_profil_indonesia_dan_filter_faset(self):
        semua = self.get_json("/api/katalog?limit=8")
        self.assertEqual(semua["total_katalog"], 480)
        self.assertEqual(semua["total_cocok"], 480)
        self.assertEqual(len(semua["kursus"]), 8)
        self.assertEqual(semua["page"], 1)
        self.assertEqual(semua["total_pages"], 60)

        hal_1 = self.get_json("/api/katalog?limit=9&page=1")
        hal_2 = self.get_json("/api/katalog?limit=9&page=2")
        self.assertEqual(hal_1["total_pages"], 54)
        self.assertEqual(hal_2["page"], 2)
        self.assertEqual(hal_2["offset"], 9)
        ids_1 = {c["record_id"] for c in hal_1["kursus"]}
        ids_2 = {c["record_id"] for c in hal_2["kursus"]}
        self.assertTrue(ids_1.isdisjoint(ids_2))
        for item in semua["kursus"]:
            self.assertTrue(item["record_id"].startswith("TECH_2026_"))
            self.assertFalse(item["url"].startswith("http"))
            self.assertGreater(item["gaji_bulanan_idr"], 0)
            self.assertEqual(item["bahasa"], "Indonesia")

        wfh_junior = self.get_json(
            "/api/katalog?kategori=UI%2FUX+Designer&level=Junior+%2F+Entry-Level&model_kerja=100%25+WFH+Remote"
        )
        self.assertGreater(wfh_junior["total_cocok"], 0)
        for item in wfh_junior["kursus"]:
            self.assertEqual(item["posisi"], "UI/UX Designer")
            self.assertEqual(item["senioritas"], "Junior / Entry-Level")
            self.assertEqual(item["model_kerja"], "100% WFH Remote")

        sql_pendek = self.get_json("/api/katalog?q=SQL&level=Beginner&maks_jam=16")
        self.assertGreater(sql_pendek["total_cocok"], 0)
        for item in sql_pendek["kursus"]:
            self.assertEqual(item["level"], "Beginner")
            self.assertLessEqual(item["jam"], 16)
            self.assertIsNotNone(item["skor"])

    def test_tanya_katalog_terverifikasi_dan_penolakan_harga(self):
        katalog_sql = self.get_json("/api/katalog?q=SQL&limit=2")
        urls = [c["url"] for c in katalog_sql["kursus"]]
        jawab = self.post_json("/api/tanya", {
            "pertanyaan": "Profil praktisi mana yang paling cocok untuk pemula SQL?",
            "urls": urls,
            "skill": "SQL",
        })
        self.assertEqual(jawab["status"], "ditemukan")
        self.assertIn(jawab["rekomendasi"]["url"], urls)
        self.assertEqual(len(jawab["kandidat"]), len(urls))

        jawab_harga = self.post_json("/api/tanya", {
            "pertanyaan": "Berapa harga diskon sertifikat kursus berbayar ini?",
            "urls": urls,
        })
        self.assertEqual(jawab_harga["status"], "tidak_tersedia")

    def test_rencana_7_agen_dan_sinkronisasi_office_store(self):
        tanpa_revisi = self.post_json("/api/rencana", {
            "preferensi": "karier",
            "target": "UI/UX Designer",
            "skill": "CSS3",
            "jam": 4,
            "minggu": 4,
            "maks_revisi": 0,
            "llm_enabled": False,
        })
        perintah_0 = [k["perintah"] for k in tanpa_revisi["keputusan"]]
        self.assertNotIn("cari_level_pemula", perintah_0)
        self.assertNotIn("cari_lebih_singkat", perintah_0)
        self.assertTrue(tanpa_revisi["task_id"].startswith("tsk-"))
        self.assertGreater(len(tanpa_revisi["trace"]), 6)

        snap = self.get_json("/api/office/state")
        self.assertEqual(len(snap["crews"]), 7, "OfficeStore wajib melaporkan tepat 7 agen")
        saved = next(t for t in snap["tasks"] if t["id"] == tanpa_revisi["task_id"])
        self.assertGreater(len(saved["trace"]), 6)

    def test_stream_sse_office_run_mengirim_hasil_lengkap(self):
        req = Request(
            self.base + "/api/office/run",
            data=json.dumps({
                "preferensi": "skill",
                "target": "SQL",
                "jam": 4,
                "minggu": 5,
                "maks_revisi": 1,
                "llm_enabled": True,
            }).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        events = []
        with urlopen(req, timeout=15) as res:
            for raw_line in res.read().decode("utf-8").splitlines():
                if raw_line.startswith("data: "):
                    events.append(json.loads(raw_line[6:]))
        event_types = [e["type"] for e in events]
        self.assertEqual(event_types[0], "run_started")
        self.assertIn("dispatch", event_types)
        self.assertIn("gateway_call", event_types)
        self.assertEqual(event_types[-1], "run_done")
        done_task = events[-1]["task"]
        self.assertIsNotNone(done_task["result"]["analisis_gaji"])
        self.assertEqual(len(done_task["result"]["tahapan_strategi"]), 4)

    def test_rencana_ui_ux_dan_panduan_praktik_per_tahap(self):
        rencana_ux = self.post_json("/api/rencana", {
            "preferensi": "karier",
            "target": "UI/UX Designer",
            "jam": 5,
            "minggu": 5,
            "llm_enabled": False,
        })
        self.assertEqual(rencana_ux["status_rencana"], "siap")
        utama = rencana_ux["kursus"][0]
        self.assertEqual(utama["posisi"], "UI/UX Designer")
        self.assertGreaterEqual(len(utama["ulasan_butir"]), 1)
        self.assertGreaterEqual(len(utama["penalaran_butir"]), 2)

        tahap1 = self.post_json("/api/belajar_bab", {
            "url": utama["url"],
            "bab_nomor": 1,
            "bab_teks": rencana_ux["tahapan_strategi"][0]["judul"],
            "target": "UI/UX Designer",
            "llm_enabled": False,
        })
        materi = tahap1["materi"]
        self.assertIn("Tahap 1", materi["judul_id"])
        self.assertGreaterEqual(len(materi["poin_penting"]), 3)
        self.assertTrue(materi["latihan_praktik"])
        self.assertNotIn("\u2014", json.dumps(materi, ensure_ascii=False))

    def test_aset_interaktif_navraa_dan_footer_panorama_tersedia(self):
        with urlopen(self.base + "/", timeout=15) as res:
            self.assertEqual(res.status, 200)
            html = res.read().decode("utf-8")
        self.assertIn("id=\"latihan-interaktif\"", html)
        self.assertIn("id=\"scenic-footer\"", html)
        self.assertIn("scenic-city-svg", html)
        self.assertIn("scenic-metro-train", html)
        self.assertIn("nara-surfer-svg", html)
        self.assertNotIn("scenic-center-island-svg", html)

        with urlopen(self.base + "/navraa-features.js", timeout=15) as res:
            self.assertEqual(res.status, 200)
            js = res.read().decode("utf-8")
        self.assertIn("renderPlanCurvedTrail", js)
        self.assertNotIn("\u2014", js)

    def test_workbench_3_zona_dan_akurasi_pasar_skill(self):
        with urlopen(self.base + "/", timeout=15) as res:
            html = res.read().decode("utf-8")
        self.assertIn("wb-strategy-sheet", html)
        self.assertIn("id=\"wb-calendar-drawer\"", html)
        self.assertIn("id=\"plan-market-ladder-host\"", html)
        self.assertIn("data-wb-tab=\"case\"", html)
        self.assertIn("data-wb-tab=\"ladder\"", html)
        self.assertIn("data-wb-tab=\"advisor\"", html)

        rencana_sql = self.post_json("/api/rencana", {
            "preferensi": "skill",
            "target": "SQL",
            "jam": 4,
            "minggu": 5,
            "llm_enabled": False,
        })
        self.assertEqual(rencana_sql["status_rencana"], "siap")
        pasar_sql = rencana_sql["analisis_gaji"]
        total_tangga = sum(t["jumlah_profil"] for t in pasar_sql["tangga_senioritas"])
        self.assertEqual(total_tangga, pasar_sql["jumlah_sampel"])
        gaji_sektor = [s["median_gaji_idr"] for s in pasar_sql["top_skala_perusahaan"]]
        self.assertEqual(gaji_sektor, sorted(gaji_sektor, reverse=True))

    def test_office_auto_simulasi_sse_dan_personas(self):
        with urlopen(self.base + "/office", timeout=15) as res:
            office_html = res.read().decode("utf-8")
        self.assertIn("id=\"hud-auto-sim-btn\"", office_html)
        self.assertIn("id=\"sim-dialog\"", office_html)
        self.assertIn("id=\"sim-live-card\"", office_html)

        personas_res = self.get_json("/api/office/personas")
        personas = personas_res["personas"]
        self.assertEqual(len(personas), 5)
        self.assertIn("p5_uji_validasi_csv", [p["id"] for p in personas])

        body = json.dumps({
            "mode": "persona",
            "persona_id": "p5_uji_validasi_csv",
            "llm_enabled": False,
        }).encode("utf-8")
        req = Request(
            self.base + "/api/office/simulate",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        events = []
        with urlopen(req, timeout=30) as res:
            self.assertEqual(res.status, 200)
            for raw in res:
                line = raw.decode("utf-8").strip()
                if line.startswith("data: "):
                    events.append(json.loads(line[6:]))

        jenis = [e["type"] for e in events]
        self.assertIn("sim_started", jenis)
        self.assertIn("sim_persona_start", jenis)
        self.assertIn("sim_turn_start", jenis)
        self.assertIn("dispatch", jenis)
        self.assertIn("sim_turn_end", jenis)
        self.assertIn("sim_persona_done", jenis)
        self.assertIn("sim_done", jenis)

        sim_done = [e for e in events if e["type"] == "sim_done"][-1]
        self.assertEqual(sim_done["jumlah_puas"], 1)
        self.assertGreaterEqual(sim_done["loop_dalam_terpicu"]["cari_pengganti"], 1)
        for ev in events:
            if ev["type"] == "sim_turn_end":
                self.assertNotEqual(ev["gaji_idr"], 999_999_999)

    def test_api_chat_multi_turn_dan_sinkron_office(self):
        with urlopen(self.base + "/", timeout=15) as res:
            html = res.read().decode("utf-8")
        self.assertIn('id="asisten-chat"', html)
        self.assertIn('id="chat-form"', html)

        turn1 = self.post_json("/api/chat", {
            "pesan": "Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu selama 4 minggu",
            "llm_enabled": False,
        })
        sid = turn1["session_id"]
        self.assertEqual(turn1["intent"], "susun_rencana")
        self.assertIsNotNone(turn1["rencana"])
        self.assertGreater(len(turn1["sumber_rag"]), 0)
        self.assertNotIn("\u2014", turn1["jawaban"])

        task_id = turn1["rencana"]["task_id"]
        self.assertTrue(task_id.startswith("tsk-"))
        snap = self.get_json("/api/office/state")
        self.assertTrue(any(t["id"] == task_id for t in snap["tasks"]))

        turn2 = self.post_json("/api/chat", {
            "session_id": sid,
            "pesan": "Turunkan ke 2 jam per minggu saja",
            "llm_enabled": False,
        })
        self.assertEqual(turn2["intent"], "revisi_rencana")
        self.assertEqual(turn2["profil_aktif"]["target"], "UI/UX Designer")
        self.assertEqual(turn2["profil_aktif"]["jam"], 2)
        self.assertNotIn("\u2014", turn2["jawaban"])

        reset = self.post_json("/api/chat/reset", {"session_id": sid})
        self.assertTrue(reset["ok"])
        self.assertEqual(reset["session_id"], sid)


if __name__ == "__main__":
    unittest.main()
