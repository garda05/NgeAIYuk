import csv
import re
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

import faiss
import numpy as np
from fastembed import TextEmbedding
from langchain_core.documents import Document

DATASET = Path(__file__).resolve().parent / "dataset" / "coursera_sample_400.csv"
EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
JUMLAH_KURSUS_ACUAN = 8
ALIASES = {
    "apache spark": "spark",
    "data analytics": "data analysis",
    "data visualisation": "data visualization",
    "analisis data": "data analysis",
    "visualisasi data": "data visualization",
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


def normalisasi(teks):
    return " ".join(re.sub(r"[^\w+#.]+", " ", teks.casefold()).split())


def canonical_skill(teks):
    skill = normalisasi(teks)
    return ALIASES.get(skill, skill)


def tampil_skill(skill):
    return {"sql": "SQL", "power bi": "Power BI", "python": "Python", "excel": "Excel", "r": "R"}.get(skill, skill)


class KatalogKursus:
    def __init__(self, cache: Path):
        with DATASET.open(encoding="utf-8-sig", newline="") as file:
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
                for row in csv.DictReader(file)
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
    def cari_peran(self, target):
        peran = normalisasi(target)
        if not any(huruf.isalnum() for huruf in peran):
            return ()
        peran = ROLE_ALIASES.get(peran, peran)
        istilah = ROLE_TERMS.get(peran, (peran,))
        pola_peran = re.compile(r"(?<!\w)" + re.escape(peran) + r"s?(?!\w)")
        pola_rumpun = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(i) for i in istilah) + r")s?(?!\w)")
        hasil = []
        for kursus, skor in self.urutkan_kursus(f"{peran} beginner career learning path"):
            if kursus["level"] == "Advanced":
                continue
            bidang = (("judul", normalisasi(kursus["judul"])), ("capaian belajar", normalisasi(kursus["capaian"])))
            matches = (
                (peringkat, label, match[0])
                for peringkat, pola in enumerate((pola_peran, pola_rumpun))
                for label, teks in bidang
                if (match := pola.search(teks))
            )
            if bukti := next(matches, None):
                peringkat, label, term = bukti
                hasil.append((peringkat, -skor, {**kursus, "bukti": {"atribut": label, "istilah": term}}))
        hasil.sort(key=lambda item: (item[0], item[1]))
        return tuple(item[2] for item in hasil[:JUMLAH_KURSUS_ACUAN])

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
