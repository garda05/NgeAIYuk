"""Analisis kecukupan katalog untuk menjawab catatan dosen "atribut dan agen mungkin tidak mendukung tujuan".

Keluaran (folder eval/):
- cakupan.csv      : untuk tiap skill/peran uji, jumlah kandidat dan yang muat pada anggaran 8, 16, 20 jam.
- kestabilan.csv   : skill teratas mode peran dengan batas 5, 8, dan 12 kursus acuan.
- lembar_nilai.csv : pilihan sistem vs pembanding "kursus bertag sama yang paling pendek", urutan diacak,
                     untuk dinilai 2-3 orang di luar kelompok (relevan / sebagian / tidak).
- kunci_nilai.csv  : kunci mana yang pilihan sistem (jangan diberikan ke penilai).

Daftar uji ditetapkan di bawah sebelum melihat hasil. Untuk membandingkan dengan 838 kursus, jalankan ulang dengan
NGEAI_DATASET menunjuk CSV 838 kursus berkolom sama, lalu bandingkan dua folder hasil.

    .\\.venv\\Scripts\\python.exe -X utf8 eval_katalog.py [--keluar eval]
"""

import argparse
import csv
import os
import random
from pathlib import Path

from alur import urutan_pilihan
from katalog import DATASET, KatalogKursus, bukti_capaian, canonical_skill, peringkat_skill_peran

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
SKILL_UJI = ["SQL", "Python", "Excel", "data analysis", "data visualization", "machine learning", "statistics",
             "Tableau", "Power BI", "R", "Java", "JavaScript", "cloud computing", "project management",
             "communication", "marketing", "graphic design", "Linux", "deep learning", "Spark"]
PERAN_UJI = ["Data Analyst", "Data Scientist", "Data Engineer", "Business Analyst", "Software Engineer",
             "Project Manager", "Web Developer", "Machine Learning Engineer"]
ANGGARAN = (8, 16, 20)
BATAS_ACUAN = (5, 8, 12)


def tulis(path, baris):
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(baris[0]))
        writer.writeheader()
        writer.writerows(baris)


def kandidat_urut(katalog, skill, peran=""):
    return sorted(({**c, "bukti": bukti_capaian(c, skill)} for c in katalog.cari(skill, peran)), key=urutan_pilihan)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--keluar", default="eval")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    keluar = Path(args.keluar)
    keluar.mkdir(exist_ok=True)
    katalog = KatalogKursus(CACHE)
    print(f"Dataset: {DATASET} ({len(katalog.documents)} kursus)")

    cakupan = []
    for skill in map(canonical_skill, SKILL_UJI):
        kandidat = kandidat_urut(katalog, skill)
        cakupan.append({"jenis": "skill", "input": skill, "kandidat": len(kandidat),
                        "beginner": sum(c["level"] == "Beginner" for c in kandidat),
                        "capaian_menyebut_skill": sum(c["bukti"] is not None for c in kandidat),
                        **{f"muat_{a}_jam": sum(c["jam"] <= a for c in kandidat) for a in ANGGARAN},
                        "jam_terpendek": min((c["jam"] for c in kandidat), default="")})
    for peran in PERAN_UJI:
        acuan = katalog.cari_peran(peran)
        teratas = (peringkat_skill_peran(acuan) or [{}])[0]
        kandidat = kandidat_urut(katalog, teratas["skill"], peran) if teratas else []
        cakupan.append({"jenis": "peran", "input": peran, "kandidat": len(kandidat),
                        "beginner": sum(c["level"] == "Beginner" for c in kandidat),
                        "capaian_menyebut_skill": sum(c["bukti"] is not None for c in kandidat),
                        **{f"muat_{a}_jam": sum(c["jam"] <= a for c in kandidat) for a in ANGGARAN},
                        "jam_terpendek": min((c["jam"] for c in kandidat), default=""),
                        "kursus_acuan": len(acuan), "skill_teratas": teratas.get("skill", "")})
    tulis(keluar / "cakupan.csv", [{"kursus_acuan": "", "skill_teratas": "", **b} for b in cakupan])

    kestabilan = []
    for peran in PERAN_UJI:
        baris = {"peran": peran}
        for batas in BATAS_ACUAN:
            peringkat = peringkat_skill_peran(katalog.cari_peran(peran, batas))
            baris[f"acuan_{batas}"] = len(katalog.cari_peran(peran, batas))
            baris[f"teratas_{batas}"] = " > ".join(f"{p['skill']} ({p['skor']})" for p in peringkat[:2])
        tops = {baris[f"teratas_{b}"].split(" (")[0] for b in BATAS_ACUAN if baris[f"teratas_{b}"]}
        baris["stabil"] = "ya" if len(tops) == 1 else ("-" if not tops else "tidak")
        kestabilan.append(baris)
    tulis(keluar / "kestabilan.csv", kestabilan)

    acak = random.Random(args.seed)
    lembar, kunci = [], []
    for nomor, skill in enumerate(map(canonical_skill, SKILL_UJI), start=1):
        kandidat = [c for c in kandidat_urut(katalog, skill) if c["jam"] <= 20]
        if not kandidat:
            continue
        sistem = kandidat[0]
        pembanding = min(kandidat, key=lambda c: (c["jam"], c["judul"]))
        pasangan = [("sistem", sistem), ("pembanding", pembanding)]
        acak.shuffle(pasangan)
        for huruf, (asal, kursus) in zip("AB", pasangan):
            lembar.append({"no": nomor, "skill": skill, "opsi": huruf, "judul": kursus["judul"], "level": kursus["level"],
                           "jam": kursus["jam"], "url": kursus["url"], "capaian": kursus["capaian"][:300],
                           "nilai (relevan/sebagian/tidak)": ""})
            kunci.append({"no": nomor, "opsi": huruf, "asal": asal, "sama_dengan_pasangan": sistem is pembanding})
    tulis(keluar / "lembar_nilai.csv", lembar)
    tulis(keluar / "kunci_nilai.csv", kunci)

    print("\nCakupan (kandidat / muat 8, 16, 20 jam):")
    for b in cakupan:
        print(f"  {b['jenis']:5} {b['input']:26} {b['kandidat']:>3} | {b['muat_8_jam']:>2} {b['muat_16_jam']:>2} "
              f"{b['muat_20_jam']:>2} | capaian menyebut skill: {b['capaian_menyebut_skill']}")
    print("\nKestabilan skill teratas mode peran (batas 5/8/12):")
    for b in kestabilan:
        print(f"  {b['peran']:26} {b['stabil']:5} " + " | ".join(b[f"teratas_{x}"] for x in BATAS_ACUAN))
    print(f"\nFile ditulis ke {keluar.resolve()}")


if __name__ == "__main__":
    main()
