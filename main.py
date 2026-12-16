import argparse
import json
import os
from pathlib import Path

from alur import bangun_alur
from katalog import tampil_skill
from model_bahasa import buat_model

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
PERTANYAAN_AWAL = "Which course should I start with to work on my current learning priorities?"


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


LABEL_UPAYA = {"awal": "Pencarian awal", "durasi": "Revisi durasi", "bahasa": "Cari ulang (bahasa)",
               "mutu": "Cari ulang (mutu)"}


def tampilkan(hasil):
    user = hasil["profil"]
    mode = "Pilih skill" if user["preferensi"] == "skill" else "Bantu pilihkan skill"
    print(f"{mode} | {user['target']} | {user['jam']} jam/minggu selama {user['minggu']} minggu")
    print(f"Draft tujuan: {hasil['draft_tujuan']}")
    if hasil["catatan_tujuan"]:
        print(hasil["catatan_tujuan"])
    print("\n1. Pemetaan skill")
    for gap in hasil["skill_gap"]:
        jumlah = f"{gap['jumlah_kursus']}/{gap['total_kursus']}" if gap["total_kursus"] else gap["jumlah_kursus"]
        print(f"   {gap['label']} ({jumlah} kursus)")
    for bukti in hasil["bukti_tujuan"]:
        print(f"   Acuan: {bukti['judul']} · {bukti['atribut']} memuat {bukti['istilah']}")
        print(f"   {bukti['url']}")

    print("\n2. Pencarian kursus dan revisi")
    for attempt in hasil["upaya"]:
        label = LABEL_UPAYA.get(attempt.get("alasan_cari"), "Pencarian awal")
        keterangan = "melebihi batas" if attempt["jam"] > attempt["batas"] else "dalam batas"
        sumber = (f"dipilih {attempt['model']} dari {attempt['jumlah_opsi']} kandidat setara"
                  if attempt["sumber_pilihan"] == "llm" else "urutan BGE")
        print(f"   {label} ({attempt['skill']}): {attempt['jumlah_kandidat']} kandidat, {attempt['jumlah_muat']} muat, "
              f"{attempt['jam']}/{attempt['batas']} jam ({keterangan}, {sumber})")
    for kursus in hasil["kursus"]:
        skill = ", ".join(tampil_skill(s) for s in kursus["skill_dituju"])
        print(f"   {kursus['judul']} | {skill} | {kursus['level']} | {kursus['jam']} jam")
        print(f"   {kursus['url']}")

    bukti = hasil.get("bukti_relevansi")
    if bukti and bukti["terverifikasi"]:
        print(f"   Bukti relevansi (capaian #{bukti['nomor']}, {bukti['sumber']}): {bukti['kalimat']}")
    elif hasil["kursus"]:
        print("   Bukti relevansi: capaian belajar tidak menyebut skill secara langsung.")

    jawaban = hasil["jawaban"]
    if jawaban and jawaban["status"] == "ditemukan":
        print(f"\n   Jawaban RAG: {jawaban['kursus']} untuk {jawaban['skill']}, "
              f"sekitar {jawaban['jam']} jam ({jawaban['level']}).")
        print(f"   Sumber: {jawaban['url']}")
    elif jawaban:
        print("\n   Jawaban RAG: Informasi yang diminta belum tersedia di kandidat kursus.")

    validasi = hasil.get("validasi")
    if validasi:
        print(f"\n3. Validasi kursus: {validasi['status']} (kepercayaan {validasi['kepercayaan']})")
        for cek in validasi["cek"]:
            print(f"   [{'v' if cek['lolos'] else ' '}] {cek['nama']}: {cek['keterangan']}")

    print("\n4. Roadmap")
    for minggu, bagian in enumerate(hasil["jadwal"], start=1):
        isi = "; ".join(f"{b['kursus']} ({b['jam']} jam)" for b in bagian)
        print(f"   Minggu {minggu}: {isi}")
    if hasil.get("minggu_cadangan"):
        print(f"   Cadangan: {hasil['minggu_cadangan']} minggu terakhir")
    if not hasil["jadwal"]:
        print("   Jadwal kursus kosong untuk profil dan batas waktu ini.")
    if hasil["belum_dijadwalkan"]:
        print("   Prioritas yang belum muat: " + ", ".join(hasil["belum_dijadwalkan"]))
    if hasil["di_luar_katalog"]:
        print("   Skill tanpa kecocokan di katalog: " + ", ".join(hasil["di_luar_katalog"]))
    print("\nKeputusan Koordinator:")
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
    parser = argparse.ArgumentParser(description="NgeAI Yuk | Navigator Skill & Karier di Era AI")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--demo", action="store_true", help="Jalankan contoh satu skill dan target karier.")
    mode.add_argument("--graf", action="store_true", help="Cetak Mermaid dari graf LangGraph yang dikompilasi.")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--peran", default="Data Analyst", help="Peran tujuan untuk dijelajahi.")
    target.add_argument("--target-skill", help="Satu skill yang ingin dipelajari.")
    parser.add_argument("--jurusan", default="Sistem Informasi")
    parser.add_argument("--skill", default="Excel, communication", help="Skill saat ini, dipisah dengan koma.")
    parser.add_argument("--jam", type=jam_positif, default=4, help="Waktu per minggu dalam jam.")
    parser.add_argument("--minggu", type=jam_positif, default=8, help="Jumlah minggu yang tersedia.")
    parser.add_argument("--tanya", default=PERTANYAAN_AWAL, help="Pertanyaan singkat tentang kursus rekomendasi.")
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
            pengguna = {**pengguna, "skill": ["Excel"], "jam": 4}
            contoh = [
                {**pengguna, "preferensi": "skill", "target": "SQL", "minggu": 5,
                 "pertanyaan": "Kursus mana yang membahas SQL?"},
                {**pengguna, "preferensi": "karier", "target": "Data Analyst", "minggu": 4},
            ]
            hasil = [graph.invoke({"profil": item}) for item in contoh]
        else:
            hasil = [graph.invoke({"profil": pengguna})]
        if args.json:
            print(json.dumps(hasil, ensure_ascii=False, indent=2))
            return
        for i, item in enumerate(hasil):
            if i:
                print("\n" + "=" * 48 + "\n")
            tampilkan(item)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
