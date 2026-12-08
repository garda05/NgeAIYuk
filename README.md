# NgeAIYuk

**Navigator Skill & Karier di Era AI** membantu mahasiswa menemukan satu kursus Coursera untuk satu skill prioritas. Pengguna bisa mulai dari satu skill, seperti SQL, atau dari peran yang ingin dituju, seperti Data Analyst. Rekomendasi dilengkapi tautan sumber dan pembagian jam belajar.

## Dataset

Versi ini memakai satu-satunya dataset [Coursera Dataset oleh Elvin Rustamov](https://www.kaggle.com/datasets/elvinrustam/coursera-dataset), berlisensi CC0. Dari 9.595 baris pada `CourseraDataset-Unclean.csv`, kami memilih kursus individual pada empat bidang dengan judul, skill, capaian belajar, level, dan estimasi total jam. Setelah duplikat URL dihapus, tersisa 838 kursus. Kami mengambil sampel 400 kursus secara proporsional menurut bidang dan level dengan seed `42`. [CSV yang dipakai aplikasi](dataset/coursera_sample_400.csv)

Kolom skill dan capaian belajar mendukung pencarian kursus. Level Beginner dan Intermediate dipakai untuk rencana awal, sedangkan estimasi total jam menentukan apakah kursus muat dalam waktu yang tersedia. Untuk target karier, judul dan capaian belajar kursus memberi dasar untuk menyarankan satu skill awal. Penilaian kesiapan kerja memerlukan asesmen terpisah.

## Jalankan di Windows x64

Buka PowerShell di folder `NgeAI Yuk`. Setup memakai [uv](https://docs.astral.sh/uv/getting-started/installation/) untuk menyiapkan Python 3.12 dan dependensi. Setup pertama memerlukan internet dan mengunduh model Qwen berukuran sekitar 491 MB serta model embedding dan runtime lokal.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\.venv\Scripts\python.exe -X utf8 app.py
```

Buka [UI Navigator Karier](http://127.0.0.1:8765). Pada **Satu skill** atau **Target karier**, pilih contoh yang ditampilkan atau ketik untuk mencari. Jika tujuan belum tercakup, aplikasi menjelaskan batas katalog dan menawarkan pilihan yang didukung. Jika waktunya kurang, aplikasi menunjukkan durasi minimum kursus yang cocok. Menu **Alur agen** menampilkan graf LangGraph. Tekan `Ctrl+C` di terminal untuk menghentikan server.

Setup menyimpan model dan indeks di `%LOCALAPPDATA%\NgeAI Yuk`. `llama-server` memproses jawaban secara lokal tanpa API key. Di UI, proses model ditutup setelah setiap jawaban selesai.

## Demo terminal

```powershell
.\.venv\Scripts\python.exe -X utf8 main.py --demo
```

Demo menjalankan contoh belajar SQL dan rencana awal menuju Data Analyst. [Hasil demo terminal](hasil_demo.txt) · [Naskah presentasi Word](Naskah%20Presentasi%20NgeAIYuk.docx)

## Coba profil sendiri

```powershell
.\.venv\Scripts\python.exe -X utf8 main.py --target-skill SQL --jam 4 --minggu 5
.\.venv\Scripts\python.exe -X utf8 main.py --peran 'Data Analyst' --skill 'Excel, Python' --jam 4 --minggu 8
```

`--jam` dan `--minggu` menerima bilangan bulat positif. Skill yang sudah dikuasai dipisah dengan koma. `--json` menampilkan hasil yang dapat dibaca program lain. `--graf` mengekspor Mermaid dari graf LangGraph yang dikompilasi.

## Cara kerja

| Agen | Input dan hasil |
| --- | --- |
| Pemetaan Skill | Mengecek satu skill dalam katalog. Untuk target karier, agen mencari hingga delapan kursus acuan dari judul atau capaian belajar, menyisihkan skill yang sudah dikuasai, lalu memilih satu skill berdasarkan frekuensinya. |
| Pencarian Kursus RAG | Memastikan skill tercatat dan memakai BGE serta FAISS untuk memilih satu kursus berdasarkan relevansi. Qwen menjawab menggunakan bukti dari kursus yang lolos pemeriksaan waktu. |
| Penyusun Roadmap | Membagi jam kursus ke minggu yang tersedia. Jika kursus melebihi anggaran, agen mengirim satu permintaan pencarian ulang. Pencarian ulang memilih kursus paling relevan dari kandidat yang muat. |

![Graf tiga agen dengan jalur revisi dari penyusun roadmap ke pencarian kursus](graf.png)

Katalog memuat beberapa bahasa. Buka tautan kursus untuk memeriksa bahasa, prasyarat, dan perkiraan durasi terbaru.

## Model lokal

Model embedding adalah BGE Small English v1.5. Model percakapan adalah Qwen2.5-0.5B-Instruct Q4_K_M dengan runtime llama.cpp b12753. [BGE](https://huggingface.co/BAAI/bge-small-en-v1.5) · [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b12753)
