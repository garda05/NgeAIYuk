# NgeAIYuk

**Navigator Skill & Karier di Era AI** membantu mahasiswa memilih kursus Coursera berdasarkan skill yang ingin dipelajari dan waktu yang tersedia. Pengguna bisa mulai dari satu skill, seperti SQL, atau dari peran yang ingin dituju, seperti Data Analyst. Aplikasi menampilkan draft tujuan, kursus dengan tautan sumber, dan jadwal mingguan.

## Dataset

Versi ini memakai satu-satunya dataset [Coursera Dataset oleh Elvin Rustamov](https://www.kaggle.com/datasets/elvinrustam/coursera-dataset), berlisensi CC0. Dari 9.595 baris pada `CourseraDataset-Unclean.csv`, kami memilih kursus individual pada empat bidang dengan judul, skill, capaian belajar, level, dan estimasi total jam. Setelah duplikat URL dihapus, tersisa 838 kursus. Kami mengambil sampel 400 kursus secara proporsional menurut bidang dan level dengan seed `42`. [CSV yang dipakai aplikasi](dataset/coursera_sample_400.csv)

Kolom skill dan capaian belajar mendukung pencarian kursus. Level Beginner dan Intermediate dipakai untuk rencana awal, sedangkan estimasi total jam menentukan apakah kursus muat dalam waktu yang tersedia. Untuk target karier, judul dan capaian belajar kursus memberi dasar untuk menyarankan hingga tiga skill awal. Penilaian kesiapan kerja memerlukan asesmen terpisah.

## Jalankan di Windows x64

Buka PowerShell di folder `NgeAI Yuk`. Setup memakai [uv](https://docs.astral.sh/uv/getting-started/installation/) untuk menyiapkan Python 3.12 dan dependensi. Setup pertama memerlukan internet dan mengunduh model Qwen berukuran sekitar 491 MB serta model embedding dan runtime lokal.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\.venv\Scripts\python.exe -X utf8 app.py
```

Buka [UI Navigator Karier](http://127.0.0.1:8765). Pilih **Satu skill** atau **Target karier**, lalu klik **Isi contoh** dan **Buat rencana belajar**. Ringkasan menampilkan draft tujuan dan kursus acuan. Tab **Jejak agen** memperlihatkan hasil setiap pencarian. Menu **Alur agen** menampilkan graf LangGraph. Tekan `Ctrl+C` di terminal untuk menghentikan server.

Setup menyimpan model dan indeks di `%LOCALAPPDATA%\NgeAI Yuk`. `llama-server` memproses jawaban secara lokal tanpa API key. Di UI, proses model ditutup setelah setiap jawaban selesai.

## Demo terminal

```powershell
.\.venv\Scripts\python.exe -X utf8 main.py --demo
```

Demo menjalankan contoh belajar SQL dan rencana awal menuju Data Analyst. [Hasil demo terminal](hasil_demo.txt)

## Coba profil sendiri

```powershell
.\.venv\Scripts\python.exe -X utf8 main.py --target-skill SQL --jam 4 --minggu 5
.\.venv\Scripts\python.exe -X utf8 main.py --peran 'Data Analyst' --skill 'Excel, Python' --jam 4 --minggu 8
```

`--jam` dan `--minggu` menerima bilangan bulat positif. Skill yang sudah dikuasai dipisah dengan koma. `--json` menampilkan hasil yang dapat dibaca program lain. `--graf` mengekspor Mermaid dari graf LangGraph yang dikompilasi.

## Cara kerja

| Agen | Input dan hasil |
| --- | --- |
| Pemetaan Skill | Mengecek satu skill dalam katalog atau menemukan hingga delapan kursus dengan bukti di judul atau capaian belajar untuk target karier. Mode karier mengurutkan skill berdasarkan frekuensi di kursus acuan dan menyisihkan skill yang sudah dikuasai. |
| Pencarian Kursus RAG | Mencari kemiripan semantik dengan BGE dan FAISS, lalu memeriksa kecocokan dengan skill yang tercatat. Mode karier memakai kelompok kursus acuan yang sama. Qwen menjawab dari kandidat yang masuk jadwal. |
| Penyusun Roadmap | Membagi jam kursus ke minggu yang tersedia. Jika total melebihi anggaran, percobaan berikutnya memilih kursus lebih singkat. Percobaan terakhir menjadwalkan prioritas yang muat dan menunjukkan sisanya. |

![Graf tiga agen dengan jalur revisi dari penyusun roadmap ke pencarian kursus](graf.png)

Katalog memuat beberapa bahasa. Buka tautan kursus untuk memeriksa bahasa, prasyarat, dan perkiraan durasi terbaru. Ide portofolio merupakan kegiatan lanjutan di luar alokasi jam kursus.

## Model lokal

Model embedding adalah BGE Small English v1.5. Model percakapan adalah Qwen2.5-0.5B-Instruct Q4_K_M dengan runtime llama.cpp b12753. [BGE](https://huggingface.co/BAAI/bge-small-en-v1.5) · [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b12753)
