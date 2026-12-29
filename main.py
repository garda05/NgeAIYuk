import argparse
import json
import os
from pathlib import Path

from alur import bangun_alur
from katalog import tampil_skill
from model_bahasa import buat_model

CACHE = (
    Path(os.environ["NGEAI_CACHE_DIR"])
    if os.environ.get("NGEAI_CACHE_DIR")
    else Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
)
PERTANYAAN_AWAL = "Profil praktisi mana yang paling cocok sebagai acuan awal untuk mulai menyiapkan karier ini?"


def profil(contoh):
    return {
        "jurusan": contoh.jurusan,
        "preferensi": "skill" if contoh.target_skill else "karier",
        "target": (contoh.target_skill or contoh.peran).strip(),
        "skill": [s.strip() for s in contoh.skill.split(",") if s.strip()],
        "jam": contoh.jam,
        "minggu": contoh.minggu,
        "pertanyaan": contoh.tanya,
    }


LABEL_UPAYA = {
    "awal": "Pencarian awal",
    "durasi": "Revisi durasi persiapan",
    "jenjang": "Penyesuaian jenjang pemula",
    "mutu": "Cari ulang (verifikasi CSV)",
}


def _rupiah(nominal: int) -> str:
    return f"Rp {int(nominal or 0):,}".replace(",", ".")


def tampilkan(hasil):
    user = hasil["profil"]
    mode = "Fokus 1 skill" if user["preferensi"] == "skill" else "Jalur karier"
    print(f"{mode} | {user['target']} | {user['jam']} jam/minggu selama {user['minggu']} minggu")
    print(f"Draft tujuan: {hasil['draft_tujuan']}")
    if hasil["catatan_tujuan"]:
        print(hasil["catatan_tujuan"])

    print("\n1. Pemetaan karier & skill")
    for gap in hasil["skill_gap"]:
        jumlah = f"{gap['jumlah_kursus']}/{gap['total_kursus']}" if gap["total_kursus"] else gap["jumlah_kursus"]
        print(f"   {gap['label']} ({jumlah} profil CSV)")
    for bukti in hasil["bukti_tujuan"]:
        print(f"   Acuan CSV [{bukti['url']}]: {bukti['judul']} ({bukti['atribut']}: {bukti['istilah']})")

    print("\n2. Pencarian profil acuan RAG dan revisi")
    for attempt in hasil["upaya"]:
        label = LABEL_UPAYA.get(attempt.get("alasan_cari"), "Pencarian awal")
        keterangan = "melebihi batas" if attempt["jam"] > attempt["batas"] else "dalam batas"
        sumber = (
            f"dipilih {attempt['model']} dari {attempt['jumlah_opsi']} kandidat setara"
            if attempt["sumber_pilihan"] == "llm"
            else "urutan vektor BGE"
        )
        print(
            f"   {label} ({attempt['skill']}): {attempt['jumlah_kandidat']} kandidat CSV, "
            f"{attempt['jumlah_muat']} muat, {attempt['jam']}/{attempt['batas']} jam ({keterangan}, {sumber})"
        )
    for item in hasil["kursus"]:
        skill = ", ".join(tampil_skill(s) for s in item["skill_dituju"])
        print(
            f"   [{item['record_id']}] {item['judul']} | Tool: {skill} | "
            f"Gaji: {_rupiah(item['gaji_bulanan_idr'])}/bln | {item['lokasi']} ({item['model_kerja']}) | "
            f"Estimasi persiapan: {item['jam']} jam"
        )

    bukti = hasil.get("bukti_relevansi")
    if bukti and bukti["terverifikasi"]:
        print(f"   Kutipan pengalaman CSV (kalimat #{bukti['nomor']}, {bukti['sumber']}): {bukti['kalimat']}")
    elif hasil["kursus"]:
        print("   Kutipan pengalaman CSV: ulasan terlampir pada baris profil.")

    jawaban = hasil["jawaban"]
    if jawaban and jawaban["status"] == "ditemukan":
        print(
            f"\n   Pilihan LLM: [{jawaban['url']}] {jawaban['kursus']} untuk {jawaban['skill']}, "
            f"estimasi persiapan {jawaban['jam']} jam ({jawaban['level']})."
        )
    elif jawaban:
        print("\n   Pilihan LLM: menggunakan urutan kemiripan vektor FAISS + BGE teratas.")

    pasar = hasil.get("analisis_gaji")
    if pasar:
        print("\n3. Analisis pasar & gaji Indonesia (murni CSV)")
        print(
            f"   Sampel karier: {pasar['jumlah_sampel']} profil | "
            f"Median gaji: {_rupiah(pasar['median_gaji_bulanan_idr'])}/bln "
            f"(Kuartil P25 {_rupiah(pasar['p25_gaji_bulanan_idr'])} s.d. P75 {_rupiah(pasar['p75_gaji_bulanan_idr'])})"
        )
        print(
            f"   Median gaji awal (Junior): {_rupiah(pasar['median_gaji_junior_idr'])}/bln | "
            f"Rata-rata waktu mencari kerja: {pasar['rata_pencarian_kerja_bulan']} bulan"
        )

    dampak_ai = hasil.get("analisis_ai")
    if dampak_ai:
        print("\n4. Analisis dampak & adopsi AI di Indonesia (murni CSV)")
        print(
            f"   Praktisi aktif memakai AI: {dampak_ai['persen_adopsi_ai_aktif']}% | "
            f"Rata-rata indeks premi AI: {dampak_ai['rata_premi_keahlian_ai']} | "
            f"Kepuasan karier: {dampak_ai['rata_kepuasan_karir']}/5"
        )

    validasi = hasil.get("validasi")
    if validasi:
        print(f"\n5. Validasi fakta baris CSV: {validasi['status']} (kepercayaan {validasi['kepercayaan']})")
        for cek in validasi["cek"]:
            print(f"   [{'v' if cek['lolos'] else ' '}] {cek['nama']}: {cek['keterangan']}")

    print("\n6. Strategi & tahapan persiapan mingguan")
    for minggu, bagian in enumerate(hasil["jadwal"], start=1):
        isi = "; ".join(f"{b['kursus']} ({b['jam']} jam)" for b in bagian)
        print(f"   Minggu {minggu}: {isi}")
    if hasil.get("minggu_cadangan"):
        print(f"   Cadangan latihan portofolio: {hasil['minggu_cadangan']} minggu terakhir")
    if not hasil["jadwal"]:
        print("   Jadwal persiapan kosong untuk profil dan batas waktu ini.")
    if hasil["belum_dijadwalkan"]:
        print("   Prioritas yang belum muat: " + ", ".join(hasil["belum_dijadwalkan"]))
    if hasil["di_luar_katalog"]:
        print("   Skill belum tercakup di data survei: " + ", ".join(hasil["di_luar_katalog"]))

    print("\nKeputusan Koordinator (7 Agen):")
    for item in hasil.get("keputusan", []):
        print(f"   {item['nomor']:>2}. {item['laporan']} -> {item['ke']} ({item['perintah']}): {item['alasan']}")
    print("\nJalur laporan pekerja: " + " -> ".join(hasil.get("jalur", [])))


def jam_positif(value):
    try:
        number = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Gunakan bilangan bulat positif.") from exc
    if number < 1:
        raise argparse.ArgumentTypeError("Gunakan bilangan bulat positif.")
    return number


def main():
    parser = argparse.ArgumentParser(description="NgeAI Yuk | Navigator Skill & Karier Tech Indonesia di Era AI")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--demo", action="store_true", help="Jalankan contoh fokus 1 skill dan jalur karier Indonesia.")
    mode.add_argument("--graf", action="store_true", help="Cetak Mermaid dari graf 7 agen LangGraph yang dikompilasi.")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--peran", default="UI/UX Designer", help="Karier tujuan untuk dijelajahi.")
    target.add_argument("--target-skill", help="Satu skill atau tool teknis yang ingin dikuasai.")
    parser.add_argument("--jurusan", default="Sistem Informasi")
    parser.add_argument("--skill", default="CSS3", help="Skill saat ini, dipisah dengan koma.")
    parser.add_argument("--jam", type=jam_positif, default=4, help="Kuota waktu per minggu dalam jam.")
    parser.add_argument("--minggu", type=jam_positif, default=5, help="Jumlah minggu yang tersedia.")
    parser.add_argument("--tanya", default=PERTANYAAN_AWAL, help="Pertanyaan singkat tentang profil acuan.")
    parser.add_argument("--json", action="store_true", help="Tampilkan hasil dalam JSON.")
    args = parser.parse_args()
    if len(args.tanya) > 300:
        parser.error("Pertanyaan maksimal 300 karakter.")
    if not (args.target_skill if args.target_skill is not None else args.peran).strip():
        parser.error("Isi nama skill atau peran yang dituju.")
    if args.target_skill and "," in args.target_skill:
        parser.error("Masukkan satu skill yang ingin dipelajari.")

    CACHE.mkdir(parents=True, exist_ok=True)
    with buat_model(CACHE) as model:
        graph = bangun_alur(CACHE, model.jawab)
        if args.graf:
            print(graph.get_graph().draw_mermaid())
            return

        pengguna = profil(args)
        if args.demo:
            pengguna = {**pengguna, "skill": ["CSS3"], "jam": 4}
            contoh = [
                {
                    **pengguna,
                    "preferensi": "skill",
                    "target": "SQL",
                    "minggu": 5,
                    "pertanyaan": "Profil praktisi mana yang memakai SQL untuk analisis data di Indonesia?",
                },
                {
                    **pengguna,
                    "preferensi": "karier",
                    "target": "UI/UX Designer",
                    "minggu": 4,
                    "pertanyaan": "Profil mana yang paling cocok untuk mulai menembus karier UI/UX Designer?",
                },
            ]
            hasil = [graph.invoke({"profil": item}) for item in contoh]
        else:
            hasil = [graph.invoke({"profil": pengguna})]
        if args.json:
            print(json.dumps(hasil, ensure_ascii=False, indent=2))
            return
        for i, item in enumerate(hasil):
            if i:
                print("\n" + "=" * 56 + "\n")
            tampilkan(item)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
