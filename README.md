# NgeAIYuk

**Navigator Skill & Karier di Era AI** membantu mahasiswa menemukan satu kursus Coursera untuk satu skill prioritas. Pengguna bisa mulai dari satu skill, seperti SQL, atau dari peran yang ingin dituju, seperti Data Analyst. Rekomendasi dilengkapi tautan sumber dan pembagian jam belajar.

## Dataset

Versi ini memakai satu-satunya dataset [Coursera Dataset oleh Elvin Rustamov](https://www.kaggle.com/datasets/elvinrustam/coursera-dataset), berlisensi CC0. Dari 9.595 baris pada `CourseraDataset-Unclean.csv`, kami memilih kursus individual pada empat bidang dengan judul, skill, capaian belajar, level, dan estimasi total jam. Setelah duplikat URL dihapus, tersisa 838 kursus. Dari situ diambil 400 kursus secara acak berstrata menurut bidang dan level dengan seed `42` (270 Beginner, 113 Intermediate, 17 Advanced). [CSV yang dipakai aplikasi](dataset/coursera_sample_400.csv)

Kuota tiap kombinasi bidang dan level sebanding dengan jumlahnya di 838 kursus; sisa pembulatan diberikan ke pecahan terbesar. Penyaringan dan pengundian bisa diulang dari CSV mentah Kaggle (atau file .zip unduhannya), dan hasilnya identik dengan CSV di repo:

```powershell
.\.venv\Scripts\python.exe -X utf8 dataset\siapkan_dataset.py CourseraDataset-Unclean.csv
```

[838 kursus sebelum sampling](dataset/coursera_filtered_838.csv) juga tersedia. Aplikasi bisa memakainya, atau CSV lain berkolom sama, lewat variabel `NGEAI_DATASET`.

Kolom skill dan capaian belajar mendukung pencarian kursus. Level Beginner dan Intermediate dipakai untuk rencana awal, sedangkan estimasi total jam menentukan apakah kursus muat dalam waktu yang tersedia. Untuk target karier, judul dan capaian belajar kursus memberi dasar untuk mengusulkan satu skill. Dataset tidak punya data prasyarat atau kebutuhan kerja, jadi usulan itu berasal dari frekuensi di katalog, bukan urutan belajar baku dan bukan panduan karier.

## Jalankan di Windows x64

Buka PowerShell di folder `NgeAI Yuk`. Setup memakai [uv](https://docs.astral.sh/uv/getting-started/installation/) untuk menyiapkan Python 3.12 dan dependensi. Setup pertama memerlukan internet dan mengunduh model Qwen berukuran sekitar 491 MB serta model embedding dan runtime lokal.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\.venv\Scripts\python.exe -X utf8 app.py
```

Buka [UI Navigator Karier](http://127.0.0.1:8765). Pada **Pilih skill** atau **Bantu pilihkan skill**, pilih contoh yang ditampilkan atau ketik untuk mencari. Jika tujuan belum tercakup, aplikasi menjelaskan batas katalog dan menawarkan pilihan yang didukung. Jika waktunya kurang, aplikasi menunjukkan durasi minimum kursus yang cocok. Menu **Alur agen** menampilkan graf LangGraph, dan tab **Jejak agen** menampilkan hasil Validasi dan setiap keputusan Koordinator. Halaman [Office](http://127.0.0.1:8765/office) memperlihatkan Koordinator berjalan ke meja tiap agen untuk menyerahkan tugas, beserta papan keputusan dan sisa batasnya. Tekan `Ctrl+C` di terminal untuk menghentikan server.

Agen Pencarian memakai Groq jika API key tersedia. Buat file `.env` di folder `NgeAI Yuk` berisi satu baris `GROQ_API_KEY=...`; file ini tidak ikut commit. Tanpa key, atau jika Groq gagal karena tidak ada internet, batas pemakaian habis, atau key salah, aplikasi otomatis memakai Qwen lokal dan menuliskan alasannya di hasil.

Setup menyimpan model dan indeks di `%LOCALAPPDATA%\NgeAI Yuk`. Saat Groq tidak dipakai, `llama-server` memproses jawaban secara lokal tanpa API key, dan prosesnya ditutup setelah setiap jawaban selesai.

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

Keputusan utamanya: di antara kursus yang punya tag skill S, berlevel Beginner atau Intermediate, dan total jamnya ≤ jam per minggu × jumlah minggu, pilih yang urutan relevansinya tertinggi: capaian belajar menyebut skill, lalu level Beginner, lalu skor kemiripan BGE. Pada mode peran, kandidat dibatasi ke kursus acuan peran itu. Relevansi adalah satu-satunya kriteria pemeringkat; tag, level, dan waktu adalah syarat kelayakan. Jika tidak ada kursus yang memenuhi, aplikasi tidak memberi rekomendasi dan menjelaskan alasannya.

Graf LangGraph memakai pola supervisor: `START → Koordinator`, Koordinator mengirim tugas ke salah satu dari empat agen pekerja atau ke `END`, dan setiap pekerja selalu kembali ke Koordinator. Pekerja hanya melaporkan fakta (`alasan`); Koordinator yang memutuskan langkah berikutnya, memberi perintah, dan memegang semua batas.

| Agen | Tugas | Laporan ke Koordinator |
| --- | --- | --- |
| Koordinator (supervisor) | Membaca laporan terakhir, memilih agen dan perintah berikutnya, dan mencatat keputusannya di `keputusan`. Memegang batas: 1 revisi durasi (bisa 0 sampai 2 lewat Office), 1 pemeriksaan ulang mutu, 1 pindah skill, dan maksimal 20 langkah. | Tidak melapor; keputusannya dibaca router `berikutnya`. |
| Pemetaan Skill | Skill apa. Mode skill: cocokkan input ke tag katalog. Mode peran: ambil hingga delapan kursus acuan dari judul atau capaian belajar, sisihkan skill yang sudah dikuasai, lalu urutkan skill menurut frekuensi (kursus Beginner berbobot ganda). Atas perintah `ganti_skill`, ambil skill berikutnya dari peringkat. | `cocok`, `bukti_lemah` (selisih skor dua teratas ≤ 1, pembanding ditampilkan), `ganti_skill`, `tidak_didukung` (kurang dari 3 kursus acuan atau skill tidak ada di katalog), `sudah_dikuasai`. |
| Pencarian Kursus RAG | Kursus mana. Kandidat wajib bertag skill, lalu diurutkan: capaian belajar menyebut skill, level Beginner, skor kemiripan BGE + FAISS. LLM (Groq `openai/gpt-oss-20b`, atau Qwen lokal sebagai cadangan) memilih satu dari hingga tiga kandidat teratas yang muat dan sama relevannya (sama-sama menyebut, atau sama-sama tidak menyebut, skill di capaian belajar), lalu menunjuk nomor capaian belajar sebagai bukti. Perintah `cari_lebih_singkat` dan `cari_pengganti_bahasa` mengecualikan kursus yang ditolak. | `ada`, `kosong`. |
| Validasi Kursus | Periksa usulan sebelum dijadwalkan: judul, jam, dan level sama dengan baris CSV; tag skill; level; bukti capaian belajar; dan bahasa (heuristik dari judul dan capaian, karena dataset tidak punya kolom bahasa). Hasilnya daftar cek dan tingkat kepercayaan. | `lolos`, `bahasa_lain` (bukan bahasa Inggris dan ada alternatif berbahasa Inggris yang muat), `tidak_valid`. |
| Penyusun Roadmap | Muat atau tidak, lalu bagi jam per minggu. | `muat`, `terlalu_panjang`, `tidak_ada_yang_muat`, `kosong`. |

Kebijakan Koordinator:

| Laporan | Langkah berikutnya |
| --- | --- |
| Profil baru | Pemetaan Skill |
| Pemetaan: `cocok`, `bukti_lemah`, `ganti_skill` | Pencarian (`cari_kursus`) |
| Pemetaan: `tidak_didukung`, `sudah_dikuasai` | Selesai tanpa rekomendasi |
| Pencarian: `ada` | Validasi |
| Pencarian: `kosong` | Penyusun Roadmap (menilai waktu) |
| Validasi: `lolos` | Penyusun Roadmap |
| Validasi: `bahasa_lain` atau `tidak_valid` | Pencarian (`cari_pengganti_bahasa`) jika batas pemeriksaan ulang masih ada; jika habis, Roadmap dengan catatan |
| Roadmap: `muat` | Selesai |
| Roadmap: `terlalu_panjang` | Pencarian (`cari_lebih_singkat`) jika batas revisi masih ada |
| Roadmap: `tidak_ada_yang_muat`, `kosong`, atau revisi habis | Mode peran: Pemetaan (`ganti_skill`) jika masih bisa; selain itu selesai dengan jam minimum |

Model hanya boleh mengembalikan ID kandidat dan nomor capaian. Groq membatasinya dengan skema JSON ketat, dan aplikasi tetap memeriksa keduanya, lalu membaca judul, jam, level, dan URL langsung dari CSV. Jika capaian belajar kursus terpilih tidak menyebut skill, hasil menyatakannya. Setiap hasil menyimpan `keputusan` (log Koordinator), `jalur` (laporan pekerja), `validasi` (daftar cek), dan `upaya` (kandidat beserta skor dan bahasa) untuk ditelusuri.

Contoh SQL, 4 jam × 5 minggu: Pencarian mengusulkan *Herramientas del oficio: Linux y SQL*, Validasi melaporkan kursus berbahasa Spanyol, Koordinator meminta pengganti berbahasa Inggris, dan hasilnya *Data Wrangling, Analysis and AB Testing with SQL* (15/20 jam). [Hasil demo terminal](hasil_demo.txt)

![Graf supervisor: Koordinator dan empat agen pekerja](graf.svg)

Gambar ini dihasilkan dari graf yang dikompilasi dengan `python graf_svg.py`; `main.py --graf` mengekspor versi Mermaid.

Katalog memuat beberapa bahasa (29 dari 400 kursus terdeteksi bukan bahasa Inggris). Buka tautan kursus untuk memeriksa bahasa, prasyarat, dan perkiraan durasi terbaru.

## Uji dan analisis katalog

```powershell
.\.venv\Scripts\python.exe -X utf8 -m unittest -v
.\.venv\Scripts\python.exe -X utf8 eval_katalog.py
```

Uji menjalankan rekomendasi SQL, percabangan karena anggaran (termasuk pembanding tanpa revisi), input yang tidak didukung katalog, pola supervisor Koordinator (setiap pekerja diapit Koordinator, batas revisi, batas langkah), dan Validasi (deteksi bahasa, penggantian kursus berbahasa lain). LLM diganti stub agar hasil bisa diulang, dan panggilan Groq diuji dengan respons server tiruan, jadi uji tidak memerlukan jaringan. `main.py --demo` menjalankan model asli.

`eval_katalog.py` menulis ke folder `eval/`: cakupan kandidat per skill dan peran pada anggaran 8, 16, dan 20 jam, serta kestabilan skill teratas mode peran dengan batas 5, 8, dan 12 kursus acuan.

`eval/838/` berisi cakupan dan kestabilan yang sama untuk 838 kursus sebelum sampling. Skill teratas Data Analyst, Data Scientist, dan Data Engineer tidak berubah, dan jumlah kandidat per skill kira-kira dua kali lipat. Tableau, Java, dan Machine Learning Engineer tetap tanpa kursus, jadi kekosongan itu berasal dari dataset, bukan dari sampling.

## Model

Model embedding adalah BGE Small English v1.5 yang berjalan lokal. Model bahasa utama adalah `openai/gpt-oss-20b` di Groq dengan keluaran terstruktur ketat; ganti lewat baris `GROQ_MODEL=...` di `.env`. Yang dikirim ke Groq hanya pertanyaan pengguna dan paling banyak tiga kandidat kursus (judul, skill, jam, level, capaian belajar). Cadangannya Qwen2.5-0.5B-Instruct Q4_K_M dengan runtime llama.cpp b12753. [BGE](https://huggingface.co/BAAI/bge-small-en-v1.5) · [Model Groq](https://console.groq.com/docs/models) · [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b12753)
