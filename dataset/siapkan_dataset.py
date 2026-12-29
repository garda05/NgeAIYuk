"""Penyaringan profil unik dan pengundian sampel berstrata 480 baris dari CSV Kaggle Indonesia.

    python dataset/siapkan_dataset.py indonesia_gaji_profesi_digital_tech_career_enriched_2026.csv
    python dataset/siapkan_dataset.py indonesia-tech-salary-career-survey-2026.zip

Sumber: https://www.kaggle.com/datasets/luthfimuthathohirin/indonesia-tech-salary-career-survey-2026 (CC0).
Skrip ini menulis karier_indonesia_filtered.csv dan karier_indonesia_sample_480.csv ke folder dataset
tanpa mengubah satu pun nilai asli dari kolom CSV Kaggle, hanya memakai pustaka standar Python.
"""

import argparse
import csv
import io
import random
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
FILE_MENTAH = "indonesia_gaji_profesi_digital_tech_career_enriched_2026.csv"
SENIORITAS = [
    "Junior / Entry-Level",
    "Mid-Level",
    "Senior",
    "Lead / Principal",
]
KOLOM = [
    "record_id",
    "posisi_pekerjaan",
    "level_senioritas",
    "tahun_pengalaman_kerja",
    "gaji_pokok_bulanan_idr",
    "total_kompensasi_tahunan_idr",
    "skala_perusahaan",
    "tipe_pendanaan",
    "lokasi_kantor",
    "model_kerja",
    "status_dampak_tech_winter",
    "pesangon_diterima_bulan",
    "durasi_pencarian_kerja_bulan",
    "skor_kepuasan_karir",
    "skor_stres_dan_burnout",
    "ekspektasi_kenaikan_gaji_persen",
    "aktivitas_pekerjaan_sampingan",
    "bahasa_pemrograman_utama",
    "adopsi_alat_bantu_ai",
    "teks_ulasan_pengalaman_kerja",
    "indeks_stabilitas_finansial",
    "premi_keahlian_ai",
    "risiko_attrition_karyawan",
    "rasio_kompensasi_pengalaman",
    "penalaran_karir_cot",
    "posterior_confidence",
]
UKURAN_SAMPEL = 480
SEED = 42


def baca_mentah(path: Path) -> list[dict]:
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as arsip:
            nama = next((n for n in arsip.namelist() if n.lower().endswith(".csv")), FILE_MENTAH)
            teks = arsip.read(nama).decode("utf-8-sig")
    else:
        teks = path.read_text(encoding="utf-8-sig")
    return list(csv.DictReader(io.StringIO(teks)))


def rapi(teks: str) -> str:
    return " ".join((teks or "").split())


def saring(mentah: list[dict]) -> list[dict]:
    """Pertahankan baris praktisi unik di 4 jenjang karier utama dengan seluruh atribut penting terisi."""
    unik = {}
    for baris in sorted(mentah, key=lambda b: b.get("record_id", "")):
        level = rapi(baris.get("level_senioritas", ""))
        posisi = rapi(baris.get("posisi_pekerjaan", ""))
        tool = rapi(baris.get("bahasa_pemrograman_utama", ""))
        ulasan = rapi(baris.get("teks_ulasan_pengalaman_kerja", ""))
        penalaran = rapi(baris.get("penalaran_karir_cot", ""))
        gaji = rapi(baris.get("gaji_pokok_bulanan_idr", ""))

        if level not in SENIORITAS or not (posisi and tool and ulasan and penalaran and gaji):
            continue

        kunci = (
            posisi,
            level,
            tool,
            rapi(baris.get("skala_perusahaan", "")),
            rapi(baris.get("model_kerja", "")),
        )
        if kunci not in unik:
            unik[kunci] = {kol: rapi(baris.get(kol, "")) for kol in KOLOM}
    return list(unik.values())


def strata(baris: dict) -> tuple[str, str]:
    return baris["posisi_pekerjaan"], baris["level_senioritas"]


def kuota_proporsional(data: list[dict], ukuran: int) -> dict:
    jumlah = Counter(strata(b) for b in data)
    kasar = {s: ukuran * n / len(data) for s, n in jumlah.items()}
    kuota = {s: max(1, int(v)) for s, v in kasar.items()}
    selisih = ukuran - sum(kuota.values())
    if selisih > 0:
        urut = sorted(kasar, key=lambda s: (kasar[s] - kuota[s], jumlah[s]), reverse=True)
        for s in urut[:selisih]:
            kuota[s] += 1
    elif selisih < 0:
        urut = sorted(kasar, key=lambda s: (kuota[s] - kasar[s], -kuota[s]), reverse=True)
        for s in urut:
            if selisih == 0:
                break
            if kuota[s] > 1:
                kuota[s] -= 1
                selisih += 1
    return kuota


def undi(data: list[dict], kuota: dict, seed: int) -> list[dict]:
    rng = random.Random(seed)
    per_strata = defaultdict(list)
    for b in sorted(data, key=lambda x: x["record_id"]):
        per_strata[strata(b)].append(b)
    terpilih = []
    for s in sorted(per_strata):
        terpilih += rng.sample(per_strata[s], min(len(per_strata[s]), kuota[s]))
    return sorted(terpilih, key=lambda x: x["record_id"])


def tulis(path: Path, data: list[dict]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        penulis = csv.DictWriter(file, fieldnames=KOLOM)
        penulis.writeheader()
        penulis.writerows(sorted(data, key=lambda x: x["record_id"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("sumber", type=Path, help="File .csv atau .zip dari Kaggle")
    parser.add_argument("--keluar", type=Path, default=FOLDER, help="Folder keluaran (bawaan: folder dataset)")
    args = parser.parse_args()

    mentah = baca_mentah(args.sumber)
    tersaring = saring(mentah)
    kuota = kuota_proporsional(tersaring, UKURAN_SAMPEL)
    sampel = undi(tersaring, kuota, SEED)

    args.keluar.mkdir(parents=True, exist_ok=True)
    tulis(args.keluar / "karier_indonesia_filtered.csv", tersaring)
    tulis(args.keluar / "karier_indonesia_sample_480.csv", sampel)

    print(f"{len(mentah)} baris mentah -> {len(tersaring)} profil unik -> {len(sampel)} sampel berstrata (seed {SEED})")
    per_posisi = Counter(b["posisi_pekerjaan"] for b in sampel)
    for pos, n in sorted(per_posisi.items()):
        rincian = ", ".join(
            f"{lvl.split()[0]}={sum(1 for b in sampel if b['posisi_pekerjaan'] == pos and b['level_senioritas'] == lvl)}"
            for lvl in SENIORITAS
        )
        print(f"  {pos:<30}: {n:>3} baris ({rincian})")


if __name__ == "__main__":
    main()
