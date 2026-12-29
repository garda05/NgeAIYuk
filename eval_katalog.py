"""Analisis kecukupan dataset survei karier teknologi Indonesia (480 profil berstrata dari Kaggle CC0).

Keluaran (folder eval/):
- cakupan.csv      : untuk tiap skill/peran uji, jumlah kandidat profil dan yang muat pada anggaran 12, 16, 24 jam.
- kestabilan.csv   : skill teratas mode karier dengan batas 8, 12, dan 16 profil acuan.

Jalankan:
    .\\.venv\\Scripts\\python.exe -X utf8 eval_katalog.py [--keluar eval]
"""

import argparse
import csv
import os
from pathlib import Path

from alur import urutan_pilihan
from katalog import DATASET, KatalogKursus, bukti_capaian, canonical_skill, peringkat_skill_peran

CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
SKILL_UJI = [
    "Figma System",
    "Design Tokens",
    "CSS3",
    "SQL",
    "Python",
    "Data Analytics",
    "Typescript",
    "Javascript",
    "PHP/Laravel",
    "Go",
    "Java",
    "Rust",
    "R",
    "Dart",
    "Bash / Terraform",
    "Notion / JIRA Framework",
    "API OpenAPI Specs",
    "Markdown",
    "C++",
    "C#",
]
PERAN_UJI = [
    "UI/UX Designer",
    "Data Scientist",
    "Data Engineer",
    "Machine Learning Engineer",
    "Product Manager",
    "Software Engineer Frontend",
    "Software Engineer Backend",
    "Fullstack Engineer",
    "Cybersecurity Specialist",
    "DevOps / SRE",
    "QA Automation Engineer",
    "Technical Writer",
]
ANGGARAN = (12, 16, 24)
BATAS_ACUAN = (8, 12, 16)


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
    args = parser.parse_args()
    keluar = Path(args.keluar)
    keluar.mkdir(exist_ok=True)
    katalog = KatalogKursus(CACHE)
    print(f"Dataset: {DATASET} ({len(katalog.documents)} profil karier Indonesia)")

    cakupan = []
    for skill_asli in SKILL_UJI:
        skill = canonical_skill(skill_asli)
        kandidat = kandidat_urut(katalog, skill)
        cakupan.append({
            "jenis": "skill",
            "input": skill_asli,
            "kandidat": len(kandidat),
            "beginner": sum(c["level"] == "Beginner" for c in kandidat),
            "capaian_menyebut_skill": sum(c["bukti"] is not None for c in kandidat),
            **{f"muat_{a}_jam": sum(c["jam"] <= a for c in kandidat) for a in ANGGARAN},
            "jam_terpendek": min((c["jam"] for c in kandidat), default=""),
        })
    for peran in PERAN_UJI:
        acuan = katalog.cari_peran(peran)
        teratas = (peringkat_skill_peran(acuan) or [{}])[0]
        kandidat = kandidat_urut(katalog, teratas["skill"], peran) if teratas else []
        cakupan.append({
            "jenis": "peran",
            "input": peran,
            "kandidat": len(kandidat),
            "beginner": sum(c["level"] == "Beginner" for c in kandidat),
            "capaian_menyebut_skill": sum(c["bukti"] is not None for c in kandidat),
            **{f"muat_{a}_jam": sum(c["jam"] <= a for c in kandidat) for a in ANGGARAN},
            "jam_terpendek": min((c["jam"] for c in kandidat), default=""),
            "kursus_acuan": len(acuan),
            "skill_teratas": teratas.get("label", ""),
        })
    tulis(keluar / "cakupan.csv", [{"kursus_acuan": "", "skill_teratas": "", **b} for b in cakupan])

    kestabilan = []
    for peran in PERAN_UJI:
        baris = {"peran": peran}
        for batas in BATAS_ACUAN:
            acuan_b = katalog.cari_peran(peran, batas)
            peringkat = peringkat_skill_peran(acuan_b)
            baris[f"acuan_{batas}"] = len(acuan_b)
            baris[f"teratas_{batas}"] = " > ".join(f"{p['label']} ({p['skor']})" for p in peringkat[:2])
        tops = {baris[f"teratas_{b}"].split(" (")[0] for b in BATAS_ACUAN if baris[f"teratas_{b}"]}
        baris["stabil"] = "ya" if len(tops) == 1 else ("-" if not tops else "tidak")
        kestabilan.append(baris)
    tulis(keluar / "kestabilan.csv", kestabilan)

    print("\nCakupan (kandidat / muat 12, 16, 24 jam):")
    for b in cakupan:
        print(
            f"  {b['jenis']:5} {b['input']:28} {b['kandidat']:>3} | "
            f"{b['muat_12_jam']:>2} {b['muat_16_jam']:>2} {b['muat_24_jam']:>2} | "
            f"kutipan relevan: {b['capaian_menyebut_skill']}"
        )
    print("\nKestabilan skill teratas mode karier (batas 8/12/16):")
    for b in kestabilan:
        print(f"  {b['peran']:28} {b['stabil']:5} " + " | ".join(b[f"teratas_{x}"] for x in BATAS_ACUAN))
    print(f"\nFile evaluasi ditulis ke {keluar.resolve()}")


if __name__ == "__main__":
    main()
