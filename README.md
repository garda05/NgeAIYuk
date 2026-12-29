# NgeAI Yuk

**Navigator Karier, Gaji & Strategi Skill Teknologi Indonesia di Era AI** memetakan standar gaji Rupiah, keterampilan teknis utama, dampak adopsi AI, bukti profil praktisi nyata, dan tahapan persiapan mingguan 100% murni dari dataset CSV Indonesia tanpa mengalihkan pengguna ke tautan kursus berbayar eksternal.

## Dataset Kaggle Indonesia

Proyek ini memakai satu sumber data murni berbahasa Indonesia dari Kaggle: [Indonesian Tech Salary & Career Survey 2026 oleh Luthfi Muthathohirin](https://www.kaggle.com/datasets/luthfimuthathohirin/indonesia-tech-salary-career-survey-2026) berlisensi **CC0: Public Domain** (`indonesia_gaji_profesi_digital_tech_career_enriched_2026.csv`, `10.000` baris survei, `0` URL eksternal).

Dari `10.000` baris mentah, skrip [siapkan_dataset.py](dataset/siapkan_dataset.py) menyaring baris lengkap yang memiliki ulasan pengalaman kerja dan penalaran karier dalam Bahasa Indonesia, lalu menghapus profil duplikat komposit sehingga tersisa **2.603 profil unik** di [karier_indonesia_filtered.csv](dataset/karier_indonesia_filtered.csv). Dari populasi tersebut ditarik **480 profil berstrata proporsional** menurut kombinasi `posisi_pekerjaan` (12 karier digital) dan `level_senioritas` (4 jenjang: `122` Junior / Entry-Level, `138` Mid-Level, `129` Senior, `91` Lead / Principal) menggunakan seed deterministik `42` ke dalam [karier_indonesia_sample_480.csv](dataset/karier_indonesia_sample_480.csv).

Penyaringan dan penarikan sampel berstrata dapat diulang dari berkas CSV atau `.zip` Kaggle:

```powershell
.\.venv\Scripts\python.exe -X utf8 dataset\siapkan_dataset.py indonesia-tech-salary-career-survey-2026.zip
```

Cakupan 480 profil mencakup:
- **12 karier digital Indonesia**: `UI/UX Designer`, `Data Scientist`, `Data Engineer`, `Machine Learning Engineer`, `Product Manager`, `Software Engineer Frontend`, `Software Engineer Backend`, `Fullstack Engineer`, `Cybersecurity Specialist`, `DevOps / SRE`, `QA Automation Engineer`, dan `Technical Writer`.
- **23 keterampilan & tool teknis**: `Figma System`, `Design Tokens`, `CSS3`, `SQL`, `Python`, `Data Analytics`, `Typescript`, `Javascript`, `PHP/Laravel`, `Go`, `Java`, `Rust`, `R`, `Dart`, `Bash / Terraform`, `Bash`, `Notion / JIRA Framework`, `API OpenAPI Specs`, `Markdown`, `Scala`, `C++`, `C#`, dan `C`.
- **Atribut lengkap hingga hasil akhir**: `gaji_pokok_bulanan_idr`, `total_kompensasi_tahunan_idr`, `skala_perusahaan`, `lokasi_kantor`, `model_kerja` (WFH Remote, Hybrid, WFO), `adopsi_alat_bantu_ai`, `premi_keahlian_ai`, `durasi_pencarian_kerja_bulan`, `skor_kepuasan_karir` (`1-5`), `skor_stres_dan_burnout` (`1-5`), `teks_ulasan_pengalaman_kerja`, dan `penalaran_karir_cot`.

## Jalankan di Windows x64

Buka PowerShell di folder `NgeAI Yuk`:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\.venv\Scripts\python.exe -X utf8 app.py
```

- **Halaman Pengguna** (`http://127.0.0.1:8765/`): Menyusun rencana persiapan karier atau fokus 1 skill lengkap dengan kuartil gaji Rupiah, adopsi & premi AI, kutipan pengalaman praktisi terverifikasi (`record_id` CSV), tahapan mingguan fleksibel + lembar panduan praktik per tahap, tangga gaji 4 jenjang senioritas, penjelajah 480 profil CSV Indonesia, serta **Chat Asisten Karier Multi-Turn berbasis RAG** (`/api/chat`, `chatbot.py`) yang langsung terhubung ke orkestrasi 7 agen LangGraph.
- **3D & 2D Virtual AI Office** (`http://127.0.0.1:8765/office`): Memvisualisasikan `Koordinator` beserta 6 meja agen spesialis secara waktu nyata melalui streaming SSE (`run_started`, `dispatch`, `node_start`, `gateway_call`, `node_end`, `run_done`), lengkap dengan mode 3D/2D, kontrol kebijakan revisi, monitor gateway & token, serta inspeksi rincian tugas.

Untuk mengaktifkan inferensi cloud Groq (`openai/gpt-oss-20b`), tambahkan baris `GROQ_API_KEY=...` pada file `.env` di folder `NgeAI Yuk`. Tanpa API key atau saat kuota habis, sistem otomatis beralih ke `Qwen2.5-0.5B-Instruct` lokal melalui `llama-server` di `%LOCALAPPDATA%\NgeAI Yuk`.

## Demo Terminal, Simulasi Otonom & CLI

```powershell
# 1. Simulasi otonom multi-putaran (Loop Luar Pengguna_Simulasi <-> Loop Dalam 7 Agen)
.\.venv\Scripts\python.exe -X utf8 simulasi.py
.\.venv\Scripts\python.exe -X utf8 simulasi.py --mode skenario
.\.venv\Scripts\python.exe -X utf8 simulasi.py --mode terus --jumlah 6 --jeda 0.3
.\.venv\Scripts\python.exe -X utf8 simulasi.py --pakai-llm
.\.venv\Scripts\python.exe -X utf8 simulasi.py --graf

# 2. Contoh eksekusi langsung satu profil
.\.venv\Scripts\python.exe -X utf8 main.py --demo
.\.venv\Scripts\python.exe -X utf8 main.py --target-skill SQL --jam 4 --minggu 5
.\.venv\Scripts\python.exe -X utf8 main.py --peran "UI/UX Designer" --skill "CSS3" --jam 4 --minggu 6
```

- [simulasi.py](simulasi.py) menjalankan graf LangGraph bertingkat tanpa input manual lewat web: `Pengguna_Simulasi` membaca hasil dari 7 agen, membuat keluhan atau penyesuaian otomatis (pindah target di luar katalog, tambah waktu, lewati skill, fokus 1 skill, atau cek dampak AI), lalu memutar ulang alur hingga puas atau mencapai batas putaran.
- Mode `persona` menghasilkan laporan di [eval/hasil_simulasi.json](eval/hasil_simulasi.json) dan [eval/hasil_simulasi.txt](eval/hasil_simulasi.txt), sedangkan mode `skenario` memverifikasi matriks cakupan **8/8 (100%)** cabang orkestrasi di [eval/cakupan_cabang.json](eval/cakupan_cabang.json) dan [eval/cakupan_cabang.txt](eval/cakupan_cabang.txt).
- Keluaran contoh `main.py --demo` tersimpan di [hasil_demo.txt](hasil_demo.txt). Gunakan `--json` untuk keluaran terstruktur JSON atau `--graf` untuk mengekspor diagram Mermaid dari graf LangGraph yang dikompilasi.

## Arsitektur Multi-Agen (7 Agen Supervisor Hub-and-Spoke)

Graf LangGraph memakai pola supervisor terpusat: `START -> Koordinator`, `Koordinator` menugaskan salah satu dari **6 agen spesialis** atau menutup ke `END`, dan setiap agen spesialis selalu kembali melapor ke `Koordinator`.

| Agen | Tanggung Jawab Utama | Laporan ke Koordinator |
| --- | --- | --- |
| `Koordinator` | Membaca laporan fakta terakhir, menentukan agen dan perintah berikutnya, mencatat log `keputusan`, serta memegang anggaran revisi (`maks_revisi`), verifikasi ulang mutu, pindah skill, dan batas `24` langkah. | Router kondisional `berikutnya` |
| `Pemetaan_Karier` | Memetakan input pengguna (termasuk sinonim Bahasa Indonesia) ke 12 karier atau 23 skill CSV, menyisihkan skill yang sudah dikuasai, dan mengurutkan prioritas skill karier berdasarkan frekuensi bobot Junior di CSV. | `cocok`, `bukti_lemah`, `ganti_skill`, `tidak_didukung`, `sudah_dikuasai` |
| `Pencarian_Profil_RAG` | Mengambil kandidat profil praktisi nyata dari indeks vektor FAISS + `BAAI/bge-small-en-v1.5`, lalu meminta LLM memilih satu profil terbaik dari maksimal 3 kandidat teratas yang setara beserta nomor kalimat bukti dari CSV. | `ada`, `kosong` |
| `Analis_Pasar_Gaji` | Menghitung median dan kuartil gaji Rupiah (`P25`, `Median`, `P75`), gaji awal Junior, tangga gaji 4 jenjang senioritas, sebaran skala perusahaan, kota, dan pola kerja, serta mendeteksi bila kandidat awal berjenjang Mid-Level melebihi anggaran waktu saat opsi Junior tersedia. | `pasar_siap`, `jenjang_tinggi` |
| `Analis_Dampak_AI` | Menghitung persentase praktisi yang aktif memakai AI harian, rata-rata indeks premi keahlian AI terhadap kompensasi, skor kepuasan karier (`/5`), tingkat stres (`/5`), dan ketahanan karier dari CSV. | `dampak_siap` |
| `Validasi_Data` | Memverifikasi 5 fakta langsung terhadap baris CSV asli: kecocokan `record_id`/posisi/gaji IDR/jam, kesesuaian tool utama, jenjang persiapan, nomor kutipan kalimat pengalaman, dan kelengkapan lokasi/model kerja Indonesia. | `lolos`, `tidak_valid` |
| `Penyusun_Strategi` | Mengevaluasi kecukupan jam persiapan terhadap kuota mingguan pengguna, membagi alokasi mingguan fleksibel, dan menyusun 4 tahapan strategi aksi berbasis standar perusahaan Indonesia di CSV. | `muat`, `terlalu_panjang`, `tidak_ada_yang_muat`, `kosong` |

![Graf supervisor 7 agen: Koordinator dan enam agen spesialis](graf.svg)

Diagram [graf.svg](graf.svg) dan [graf.mmd](graf.mmd) dihasilkan langsung dari graf LangGraph yang dikompilasi melalui `.\.venv\Scripts\python.exe -X utf8 graf_svg.py`.

## Pengujian & Evaluasi Katalog

```powershell
.\.venv\Scripts\python.exe -X utf8 -m unittest -v
.\.venv\Scripts\python.exe -X utf8 eval_katalog.py
```

- Suite `unittest` menjalankan **38 pengujian otomatis** mencakup rekomendasi fakta CSV, seluruh rute revisi multi-agen (`cari_level_pemula`, `cari_lebih_singkat`, `cari_pengganti`, `ganti_skill`), penolakan input luar katalog, invarian hub-and-spoke 7 agen, simulasi otonom multi-putaran (`test_simulasi.py`), endpoint HTTP `/api/katalog`, `/api/tanya`, `/api/rencana`, `/api/belajar_bab`, `/api/office/state`, dan streaming SSE `/api/office/run`.
- `eval_katalog.py` menghasilkan matriks cakupan kandidat dan kestabilan peringkat skill karier pada [eval/cakupan.csv](eval/cakupan.csv) dan [eval/kestabilan.csv](eval/kestabilan.csv).
