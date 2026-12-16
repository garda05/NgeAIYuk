import csv
import re
from collections import Counter
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

import faiss
import numpy as np
from fastembed import TextEmbedding
from langchain_core.documents import Document

import os

# NGEAI_DATASET boleh menunjuk CSV lain dengan kolom yang sama, misalnya 838 kursus sebelum sampling.
DATASET = Path(os.environ.get("NGEAI_DATASET") or Path(__file__).resolve().parent / "dataset" / "coursera_sample_400.csv")
EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
JUMLAH_KURSUS_ACUAN = 8
# Bukti minimum mode peran: peran dianggap didukung katalog jika punya minimal 3 kursus acuan.
MIN_KURSUS_ACUAN = 3
# Jika selisih skor dua skill teratas <= 1, usulan ditandai "bukti lemah" dan pembandingnya ditampilkan.
SELISIH_BUKTI_LEMAH = 1
ALIASES = {
    "apache spark": "spark",
    "data analytics": "data analysis",
    "data visualisation": "data visualization",
    "analisis data": "data analysis",
    "visualisasi data": "data visualization",
    "desain grafis": "graphic design",
    "microsoft excel": "excel",
    "ms excel": "excel",
    "microsoft power bi": "power bi",
    "powerbi": "power bi",
    "python programming": "python",
    "pemrograman python": "python",
    "r programming": "r",
}
ROLE_TERMS = {
    "data analyst": ("data analyst", "data analysis", "data analytics"),
    "data engineer": ("data engineer", "data engineering"),
    "data scientist": ("data scientist", "data science"),
}
ROLE_ALIASES = {"analis data": "data analyst", "insinyur data": "data engineer", "ilmuwan data": "data scientist"}
PANDUAN_PERAN = {
    "Data Analyst": "Menganalisis data dan menyampaikan temuan",
    "Data Engineer": "Membangun alur pemrosesan data",
    "Data Scientist": "Membuat model dari data",
}
PANDUAN_SKILL = {
    "excel": ("Excel", "Mengolah angka di spreadsheet", ("tabel", "olah angka")),
    "python": ("Python", "Mulai belajar pemrograman", ("coding", "programming")),
    "sql": ("SQL", "Mengambil data dari database", ("basis data", "database")),
    "data visualization": ("Visualisasi data", "Menyajikan data dalam grafik", ("grafik", "diagram")),
    "graphic design": ("Desain grafis", "Mencoba ide visual dan tipografi", ("desain", "menggambar", "gambar", "ilustrasi")),
}


def normalisasi(teks):
    return " ".join(re.sub(r"[^\w+#.]+", " ", teks.casefold()).split())


def canonical_skill(teks):
    skill = normalisasi(teks)
    return ALIASES.get(skill, skill)


def tampil_skill(skill):
    return {"sql": "SQL", "power bi": "Power BI", "python": "Python", "excel": "Excel", "r": "R"}.get(skill, skill)


def peringkat_skill_peran(acuan, sudah_dikuasai=frozenset()):
    """Urutkan skill dari kursus acuan peran.

    Skor = jumlah kursus acuan yang memuat skill + jumlah kursus acuan level Beginner yang memuatnya,
    jadi skill yang diajarkan di kursus Beginner berbobot ganda (lebih dekat ke arti "skill awal").
    Setiap kursus dihitung sekali per skill; sinonim digabung lewat canonical_skill.
    """
    hitung, pemula = Counter(), Counter()
    for kursus in acuan:
        for skill in {canonical_skill(tag) for tag in kursus["skill"]} - {""}:
            hitung[skill] += 1
            pemula[skill] += kursus["level"] == "Beginner"
    urut = sorted(hitung.keys() - set(sudah_dikuasai), key=lambda s: (-(hitung[s] + pemula[s]), -hitung[s], s))
    return [
        {"skill": s, "label": tampil_skill(s), "jumlah_kursus": hitung[s], "jumlah_beginner": pemula[s],
         "skor": hitung[s] + pemula[s], "total_kursus": len(acuan)}
        for s in urut
    ]


KATA_GABUNG = {"javascript", "typescript", "powerpoint", "github", "gitlab", "youtube", "linkedin", "pytorch",
               "tensorflow", "bigquery", "postgresql", "mysql", "nosql", "dataframe", "dataframes", "powershell",
               "sharepoint", "onedrive", "wordpress", "scikit", "matplotlib", "openai", "chatgpt", "devops", "mongodb"}
SAMBUNGAN = re.compile(r"(?<=[a-z0-9)])(?=[A-Z][a-z])|(?<=[A-Z])(?=[A-Z][a-z]{2,} )")


def _pecah_sambungan(teks):
    """CSV sering menyambung butir tanpa tanda baca: "Validate a datasetAssess ..." atau "using SQLBuild ..."."""
    potong, awal = [], 0
    for m in SAMBUNGAN.finditer(teks):
        kiri = re.search(r"[\w+#]*$", teks[:m.start()])[0]
        kanan = re.match(r"[\w+#]*", teks[m.start():])[0]
        if (kiri + kanan).casefold() not in KATA_GABUNG:
            potong.append(teks[awal:m.start()])
            awal = m.start()
    return [*potong, teks[awal:]]


def _kalimat(teks, pecah_sambungan):
    bagian = re.split(r"(?<=[.!?。])\s*(?=[A-Z぀-ヿ一-鿿])", teks or "")
    if pecah_sambungan:
        bagian = [p for b in bagian for p in _pecah_sambungan(b)]
    return [b.strip() for b in bagian if len(b.strip()) > 3]


def kalimat_capaian(teks):
    """Pecah teks capaian belajar menjadi butir/kalimat."""
    return _kalimat(teks, pecah_sambungan=True)


def istilah_skill(skill):
    return {skill, *(alias for alias, utama in ALIASES.items() if utama == skill)}


def bukti_capaian(kursus, skill):
    """Butir capaian belajar pertama yang menyebut skill (atau aliasnya), atau None."""
    pola = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(i) for i in istilah_skill(skill)) + r")(?!\w)")
    for pecah in (True, False):  # tanpa pemecahan sambungan untuk kata seperti "JavaScript"
        for nomor, kalimat in enumerate(_kalimat(kursus["capaian"], pecah), start=1):
            if pola.search(normalisasi(kalimat)):
                return {"nomor": nomor, "kalimat": kalimat}
    return None


# Kata fungsi yang khas tiap bahasa (tidak dipakai sebagai kata biasa dalam bahasa Inggris).
KATA_BAHASA = {
    "Spanyol": {"el", "la", "los", "las", "del", "para", "con", "una", "y", "por", "como", "datos", "sus", "su"},
    "Portugis": {"do", "da", "dos", "das", "com", "uma", "em", "não", "você", "seu", "sua"},
    "Prancis": {"le", "les", "des", "du", "pour", "avec", "une", "et", "vous", "votre"},
    "Jerman": {"der", "die", "das", "und", "für", "mit", "von", "sie", "ihre"},
    "Italia": {"il", "di", "della", "delle", "per", "gli", "che"},
}
KATA_INGGRIS = {"the", "of", "and", "to", "for", "with", "in", "on", "your", "you", "how", "is", "this", "learn",
                "are", "from", "by"}
PENANDA_JUDUL = {"español": "Spanyol", "italiano": "Italia", "português": "Portugis", "français": "Prancis",
                 "deutsch": "Jerman", "日本語": "Jepang"}
AKSARA = (("Jepang", re.compile(r"[぀-ヿ]")), ("Mandarin", re.compile(r"[一-鿿]")),
          ("Arab", re.compile(r"[؀-ۿ]")), ("Rusia", re.compile(r"[Ѐ-ӿ]")),
          ("Korea", re.compile(r"[가-힯]")))


def bahasa_kursus(kursus):
    """Tebak bahasa pengantar dari judul dan capaian belajar: "Inggris" atau nama bahasa lain.

    Katalog Kaggle tidak punya kolom bahasa, jadi agen Validasi memakai heuristik ini:
    penanda di judul (misalnya "- Español"), aksara non-Latin, lalu perbandingan kata fungsi."""
    judul = kursus["judul"].lower()
    for penanda, bahasa in PENANDA_JUDUL.items():
        if penanda in judul:
            return bahasa
    teks = f"{kursus['judul']} {kursus.get('capaian', '')}"
    huruf = [c for c in teks if c.isalpha()]
    for bahasa, pola in AKSARA:
        if huruf and len(pola.findall(teks)) / len(huruf) > 0.2:
            return bahasa
    kata = re.findall(r"[^\W\d_]+", teks.lower())
    inggris = sum(k in KATA_INGGRIS for k in kata)
    skor = {bahasa: sum(k in daftar for k in kata) for bahasa, daftar in KATA_BAHASA.items()}
    asing = sum(skor.values())
    if asing >= 3 and asing > inggris:
        return max(skor, key=skor.get)
    return "Inggris"


@lru_cache(maxsize=1)
def baris_katalog():
    with DATASET.open(encoding="utf-8-sig", newline="") as file:
        return tuple(csv.DictReader(file))


def pola_peran(target):
    nama = normalisasi(target)
    peran = ROLE_ALIASES.get(nama, nama)
    istilah = ROLE_TERMS.get(peran, (peran,))
    tepat = re.compile(r"(?<!\w)" + re.escape(peran) + r"s?(?!\w)")
    terkait = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(i) for i in istilah) + r")s?(?!\w)")
    return peran, (tepat, terkait)


def bukti_peran(judul, capaian, pola):
    bidang = (("judul", normalisasi(judul)), ("capaian belajar", normalisasi(capaian)))
    for peringkat, tipe in enumerate(pola):
        for label, teks in bidang:
            if match := tipe.search(teks):
                return peringkat, {"atribut": label, "istilah": match[0]}
    return None


@lru_cache(maxsize=1)
def daftar_peran():
    hasil = []
    for label, kegiatan in PANDUAN_PERAN.items():
        peran, pola = pola_peran(label)
        jumlah = sum(
            bukti_peran(row["title"], row["learning_outcomes"], pola) is not None
            for row in baris_katalog() if row["level"] != "Advanced"
        )
        if jumlah:
            hasil.append({"peran": peran, "label": label, "kegiatan": kegiatan, "kursus": jumlah,
                          "alias": [alias for alias, utama in ROLE_ALIASES.items() if utama == peran],
                          "kata_kunci": list(ROLE_TERMS[peran])})
    return hasil


@lru_cache(maxsize=1)
def daftar_skill():
    hasil = {}
    for row in baris_katalog():
        if row["level"] == "Advanced":
            continue
        jam = int(row["duration_hours"])
        for skill in {canonical_skill(tag) for tag in row["skills"].split(" | ")} - {""}:
            info = hasil.setdefault(skill, {"skill": skill, "kursus": 0, "jam_minimum": jam})
            info["kursus"] += 1
            info["jam_minimum"] = min(info["jam_minimum"], jam)

    for skill, info in hasil.items():
        panduan = PANDUAN_SKILL.get(skill)
        label, kegiatan, kata_kunci = panduan or (tampil_skill(skill), "", ())
        info.update(label=label, kegiatan=kegiatan, kata_kunci=kata_kunci,
                    alias=[alias for alias, utama in ALIASES.items() if utama == skill])
    return dict(sorted(hasil.items(), key=lambda item: (-item[1]["kursus"], item[0])))


class KatalogKursus:
    def __init__(self, cache: Path):
        self.documents = [
            Document(
                page_content=f"{row['title']}. Skills: {row['skills']}. {row['learning_outcomes'][:420]}",
                metadata={
                    "judul": row["title"],
                    "level": row["level"],
                    "jam": int(row["duration_hours"]),
                    "skill": row["skills"].split(" | "),
                    "capaian": row["learning_outcomes"],
                    "url": row["course_url"],
                },
            )
            for row in baris_katalog()
        ]
        self.embedding = TextEmbedding(model_name=EMBEDDING_MODEL, cache_dir=str(cache / "embeddings"), threads=2)
        digest = sha256("\n".join(doc.page_content for doc in self.documents).encode("utf-8")).hexdigest()[:20]
        vectors = self.vektor_katalog(cache / f"bge-small-v1.5-{digest}.npy")
        self.index = faiss.IndexFlatIP(vectors.shape[1])
        self.index.add(vectors)

    def vektor_katalog(self, path: Path):
        try:
            return np.load(path, allow_pickle=False)
        except (OSError, ValueError):
            vectors = np.array(list(self.embedding.embed(doc.page_content for doc in self.documents)), dtype="float32")
            faiss.normalize_L2(vectors)
            with NamedTemporaryFile(dir=path.parent, suffix=".npy", delete=False) as file:
                np.save(file, vectors, allow_pickle=False)
            Path(file.name).replace(path)
            return vectors

    def urutkan_kursus(self, query):
        vector = np.array(list(self.embedding.query_embed(query)), dtype="float32")
        faiss.normalize_L2(vector)
        scores, ids = self.index.search(vector, len(self.documents))
        return ((self.documents[int(index)].metadata, float(score)) for index, score in zip(ids[0], scores[0], strict=True))

    @lru_cache(maxsize=64)
    def cari_peran(self, target, batas=JUMLAH_KURSUS_ACUAN):
        peran, pola = pola_peran(target)
        if not any(huruf.isalnum() for huruf in peran):
            return ()
        hasil = []
        for kursus, skor in self.urutkan_kursus(f"{peran} beginner career learning path"):
            if kursus["level"] == "Advanced":
                continue
            if bukti := bukti_peran(kursus["judul"], kursus["capaian"], pola):
                peringkat, data_bukti = bukti
                hasil.append((peringkat, -skor, {**kursus, "bukti": data_bukti}))
        hasil.sort(key=lambda item: (item[0], item[1]))
        return tuple(item[2] for item in hasil[:batas])

    @lru_cache(maxsize=128)
    def cari(self, skill, peran=""):
        konteks = f" for a {peran}" if peran else ""
        tautan_peran = {kursus["url"] for kursus in self.cari_peran(peran)} if peran else None
        return tuple(
            {**kursus, "skor": skor}
            for kursus, skor in self.urutkan_kursus(f"Beginner course to learn {skill}{konteks}")
            if kursus["level"] != "Advanced"
            and (tautan_peran is None or kursus["url"] in tautan_peran)
            and skill in {canonical_skill(s) for s in kursus["skill"]}
        )


def ringkasan_katalog(cache: Path) -> dict:
    """Return real counts and disk sizes for the Coursera CSV, skills, roles, and FAISS vector cache."""
    rows = baris_katalog()
    vector_files = sorted(cache.glob("bge-small-v1.5-*.npy")) if cache.exists() else []
    embeddings_dir = cache / "embeddings"
    return {
        "total_courses": len(rows),
        "total_skills": len(daftar_skill()),
        "total_roles": len(daftar_peran()),
        "dataset_exists": DATASET.is_file(),
        "dataset_bytes": DATASET.stat().st_size if DATASET.is_file() else 0,
        "vector_cache_exists": bool(vector_files),
        "vector_cache_bytes": vector_files[0].stat().st_size if vector_files else 0,
        "embeddings_cached": embeddings_dir.is_dir() and any(embeddings_dir.iterdir()),
        "embedding_model": EMBEDDING_MODEL,
    }
