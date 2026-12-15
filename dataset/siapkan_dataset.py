"""Ulangi penyaringan 9.595 -> 838 kursus dan pengundian sampel 400 kursus dari CSV mentah Kaggle.

    python dataset/siapkan_dataset.py CourseraDataset-Unclean.csv
    python dataset/siapkan_dataset.py coursera-dataset.zip          (file unduhan Kaggle juga bisa)

Sumber: https://www.kaggle.com/datasets/elvinrustam/coursera-dataset (CC0). Skrip ini menulis
coursera_filtered_838.csv dan coursera_sample_400.csv ke folder dataset, lalu mencetak jumlah per strata.
Hanya memakai pustaka standar Python.
"""

import argparse
import ast
import csv
import io
import random
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
# Urutan ini juga menentukan kelompok sampling kursus yang tercatat di beberapa bidang.
BIDANG = ["Data Science", "Computer Science", "Information Technology", "Business"]
LEVEL = ["Beginner", "Intermediate", "Advanced"]
DURASI = re.compile(r"^(?:Approx\. (\d+) hours? to complete|(\d+) hours? \(approximately\))$")
KOLOM = ["title", "level", "sampling_category", "categories", "skills", "learning_outcomes",
         "duration_hours", "duration_source", "course_url"]
UKURAN_SAMPEL = 400
SEED = 42


def baca_mentah(path: Path) -> list[dict]:
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as arsip:
            teks = arsip.read("CourseraDataset-Unclean.csv").decode("utf-8-sig")
    else:
        teks = path.read_text(encoding="utf-8-sig")
    return list(csv.DictReader(io.StringIO(teks)))


def rapi(teks: str) -> str:
    """Satukan spasi ganda dan spasi tak-putus (\\xa0) menjadi satu spasi."""
    return " ".join(teks.split())


def bidang(baris: dict) -> str:
    return "Data Science" if baris["Keyword"] == "DataScience" else baris["Keyword"]


def daftar_skill(teks: str) -> list[str]:
    try:
        isi = ast.literal_eval(teks) if teks.strip().startswith("[") else []
    except (ValueError, SyntaxError):
        return []
    return [skill.strip() for skill in isi if skill.strip()]


def saring(mentah: list[dict]) -> list[dict]:
    """Kursus individual (/learn/) di empat bidang dengan level, skill, capaian belajar, dan total jam."""
    per_url = defaultdict(list)
    for baris in mentah:
        durasi = DURASI.match(baris["Duration"].strip())
        if ("/learn/" in baris["Course Url"] and bidang(baris) in BIDANG and baris["Level"].strip()
                and daftar_skill(baris["Skill gain"]) and baris["What you will learn"].strip() not in ("", "[]")
                and durasi):
            per_url[baris["Course Url"]].append(baris)
    kursus = []
    for url, entri in per_url.items():
        baris = entri[0]
        kategori = [b for b in BIDANG if b in {bidang(e) for e in entri}]
        durasi = DURASI.match(baris["Duration"].strip())
        kursus.append({
            "title": rapi(baris["Course Title"]),
            "level": baris["Level"].removesuffix(" level"),
            "sampling_category": kategori[0],
            "categories": " | ".join(kategori),
            "skills": " | ".join(daftar_skill(baris["Skill gain"])),
            "learning_outcomes": rapi(baris["What you will learn"]),
            "duration_hours": durasi.group(1) or durasi.group(2),
            "duration_source": baris["Duration"].strip(),
            "course_url": url,
        })
    return kursus


def strata(kursus: dict) -> tuple[str, str]:
    return kursus["sampling_category"], kursus["level"]


def kuota_proporsional(kursus: list[dict], ukuran: int) -> dict:
    """Kuota per strata sebanding jumlahnya; sisa pembulatan diberikan ke pecahan terbesar."""
    jumlah = Counter(strata(k) for k in kursus)
    kasar = {s: ukuran * n / len(kursus) for s, n in jumlah.items()}
    kuota = {s: int(v) for s, v in kasar.items()}
    for s in sorted(kasar, key=lambda s: kasar[s] - kuota[s], reverse=True)[:ukuran - sum(kuota.values())]:
        kuota[s] += 1
    return kuota


def undi(kursus: list[dict], kuota: dict, seed: int) -> list[dict]:
    rng = random.Random(seed)
    per_strata = defaultdict(list)
    for k in sorted(kursus, key=lambda k: k["course_url"]):
        per_strata[strata(k)].append(k)
    terpilih = []
    for s in sorted(per_strata):
        terpilih += rng.sample(per_strata[s], kuota[s])
    return terpilih


def tulis(path: Path, kursus: list[dict]):
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        penulis = csv.DictWriter(file, fieldnames=KOLOM)
        penulis.writeheader()
        penulis.writerows(sorted(kursus, key=lambda k: (k["title"].casefold(), k["course_url"])))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("sumber", type=Path, help="CourseraDataset-Unclean.csv atau file .zip dari Kaggle")
    parser.add_argument("--keluar", type=Path, default=FOLDER, help="Folder hasil (bawaan: folder dataset)")
    args = parser.parse_args()

    mentah = baca_mentah(args.sumber)
    kursus = saring(mentah)
    kuota = kuota_proporsional(kursus, UKURAN_SAMPEL)
    sampel = undi(kursus, kuota, SEED)
    args.keluar.mkdir(parents=True, exist_ok=True)
    tulis(args.keluar / "coursera_filtered_838.csv", kursus)
    tulis(args.keluar / "coursera_sample_400.csv", sampel)

    jumlah = Counter(strata(k) for k in kursus)
    print(f"{len(mentah)} baris mentah -> {len(kursus)} kursus unik -> {len(sampel)} sampel (seed {SEED})")
    print(f"{'Kategori sampling':<24}{'Level':<14}{'838':>6}{'Kuota tepat':>13}{'Sampel':>8}")
    for s in sorted(jumlah, key=lambda s: (BIDANG.index(s[0]), LEVEL.index(s[1]))):
        print(f"{s[0]:<24}{s[1]:<14}{jumlah[s]:>6}{UKURAN_SAMPEL * jumlah[s] / len(kursus):>13.2f}{kuota[s]:>8}")


if __name__ == "__main__":
    main()
