"""Pengujian otomatis untuk chatbot karier multi-turn berbasis RAG (chatbot.py)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alur import bangun_alur  # noqa: E402
import chatbot  # noqa: E402
from main import CACHE  # noqa: E402
from katalog import baris_katalog, kalimat_capaian, metadata_dari_baris, canonical_skill  # noqa: E402
from tests.test_alur import KATALOG  # noqa: E402


def _build_enriched():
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
    return items


ENRICHED = _build_enriched()


def _stub_ranker(kursus, _pertanyaan):
    utama = kursus[0]
    return {
        "status": "ditemukan",
        "indeks_kursus": 0,
        "bukti_model": None,
        "kursus": utama["judul"],
        "skill": utama["skill_dituju"][0],
        "jam": utama["jam"],
        "level": utama["level"],
        "url": utama["url"],
        "capaian": utama["capaian"],
        "model": "stub-llm",
    }


def _run_seven_agents(profil: dict) -> dict:
    graph = bangun_alur(CACHE, _stub_ranker, maks_revisi=1, katalog=KATALOG)
    res = graph.invoke({"profil": profil})
    return {
        **res,
        "kandidat_alternatif": [],
    }


class UjiChatbotRAG(unittest.TestCase):
    def test_percakapan_multi_turn_rencana_revisi_dan_bandingkan(self):
        store = chatbot.ChatSessionStore()
        sesi = store.get_or_create("uji-multi-turn")

        # Giliran 1: susun rencana baru
        r1 = chatbot.proses_pesan_chat(
            pesan="Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu selama 4 minggu",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        store.append_turn(sesi, "Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu selama 4 minggu", r1["jawaban"], r1["intent"], r1["profil_aktif"])
        self.assertEqual(r1["intent"], "susun_rencana")
        self.assertIsNotNone(r1["rencana"])
        self.assertEqual(r1["profil_aktif"]["target"], "UI/UX Designer")
        self.assertEqual(r1["profil_aktif"]["jam"], 4)
        self.assertEqual(r1["profil_aktif"]["minggu"], 4)
        self.assertGreater(len(r1["sumber_rag"]), 0)
        self.assertGreater(len(r1["jejak_agen"]), 0)
        self.assertNotIn("\u2014", r1["jawaban"])

        # Giliran 2: revisi waktu pada sesi yang sama
        r2 = chatbot.proses_pesan_chat(
            pesan="Turunkan ke 2 jam per minggu saja",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        store.append_turn(sesi, "Turunkan ke 2 jam per minggu saja", r2["jawaban"], r2["intent"], r2["profil_aktif"])
        self.assertEqual(r2["intent"], "revisi_rencana")
        self.assertEqual(r2["profil_aktif"]["target"], "UI/UX Designer")
        self.assertEqual(r2["profil_aktif"]["jam"], 2)
        self.assertIsNotNone(r2["rencana"])
        self.assertNotIn("\u2014", r2["jawaban"])

        # Giliran 3: bandingkan terhadap karier yang sedang diingat
        r3 = chatbot.proses_pesan_chat(
            pesan="Bandingkan dengan Data Scientist",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        self.assertEqual(r3["intent"], "bandingkan")
        self.assertIn("UI/UX Designer", r3["jawaban"])
        self.assertIn("Data Scientist", r3["jawaban"])
        self.assertIn("Rp ", r3["jawaban"])
        self.assertNotIn("\u2014", r3["jawaban"])

    def test_tanya_rag_langsung_mengambil_sumber_faiss(self):
        store = chatbot.ChatSessionStore()
        sesi = store.get_or_create("uji-rag")
        r = chatbot.proses_pesan_chat(
            pesan="Karier apa yang banyak WFH Remote untuk pemula SQL?",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        self.assertEqual(r["intent"], "tanya_rag")
        self.assertGreater(len(r["sumber_rag"]), 0)
        self.assertNotIn("\u2014", r["jawaban"])
        self.assertNotIn("TECH_2026_", r["jawaban"])

    def test_guard_harga_dan_target_luar_katalog(self):
        store = chatbot.ChatSessionStore()
        sesi = store.get_or_create("uji-guard")

        r_harga = chatbot.proses_pesan_chat(
            pesan="Berapa harga diskon sertifikat kursus ini?",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        self.assertEqual(r_harga["intent"], "tolak_luar_data")
        self.assertNotIn("\u2014", r_harga["jawaban"])

        r_luar = chatbot.proses_pesan_chat(
            pesan="Saya ingin jadi pilot helikopter",
            sesi=sesi,
            katalog=KATALOG,
            enriched_courses=ENRICHED,
            run_seven_agents=_run_seven_agents,
            llm_enabled=False,
        )
        self.assertEqual(r_luar["intent"], "susun_rencana")
        self.assertEqual(r_luar["rencana"]["status_rencana"], "belum_tersedia")
        self.assertNotIn("\u2014", r_luar["jawaban"])


if __name__ == "__main__":
    unittest.main()
