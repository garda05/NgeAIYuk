import argparse
import json
import logging
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

from alur import bangun_alur
from katalog import daftar_peran, daftar_skill
from main import CACHE, jam_positif
from model_lokal import ModelLokal

BASE = Path(__file__).resolve().parent
WEB = BASE / "web"
FILES = {
    "/app.css": (WEB / "app.css", "text/css; charset=utf-8"),
    "/app.js": (WEB / "app.js", "text/javascript; charset=utf-8"),
    "/graf.png": (BASE / "graf.png", "image/png"),
    **{
        f"/fonts/{name}-latin-wght-normal.woff2": (WEB / "fonts" / f"{name}-latin-wght-normal.woff2", "font/woff2")
        for name in ("dm-sans", "bricolage-grotesque")
    },
}
PERTANYAAN_DEFAULT = "Kursus mana yang sesuai dengan skill prioritas saya?"


def validasi_profil(data):
    if not isinstance(data, dict):
        raise ValueError("Kirim profil belajar dengan format yang valid.")

    def ambil_teks(kolom, label, batas):
        nilai = data.get(kolom, "")
        if not isinstance(nilai, str) or len(nilai) > batas:
            raise ValueError(f"{label} maksimal {batas} karakter.")
        return nilai.strip()

    preferensi = data.get("preferensi", "karier")
    if preferensi not in ("skill", "karier"):
        raise ValueError("Pilih tujuan belajar satu skill atau menuju peran.")
    kolom = "peran" if "target" not in data and preferensi == "karier" else "target"
    target = ambil_teks(kolom, "Target", 100)
    if not target or (preferensi == "skill" and "," in target):
        raise ValueError("Isi satu nama skill." if preferensi == "skill" else "Isi nama peran yang dituju.")
    jam, minggu = data.get("jam"), data.get("minggu")
    if type(jam) is not int or type(minggu) is not int or not (1 <= jam <= 168 and 1 <= minggu <= 520):
        raise ValueError("Isi jam per minggu (1–168) dan jumlah minggu (1–520) dengan bilangan bulat.")
    jurusan = ambil_teks("jurusan", "Jurusan", 100)
    skill = ambil_teks("skill", "Daftar skill", 500)
    pertanyaan = ambil_teks("pertanyaan", "Pertanyaan", 300)
    return {
        "jurusan": jurusan,
        "preferensi": preferensi,
        "target": target,
        "skill": [item.strip() for item in skill.split(",") if item.strip()],
        "jam": jam,
        "minggu": minggu,
        "pertanyaan": pertanyaan or PERTANYAAN_DEFAULT,
    }


def jawab_lokal(kursus, pertanyaan):
    with ModelLokal(CACHE) as model:
        return model.jawab(kursus, pertanyaan)


class ServerNavigator(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, alamat):
        self.alur = bangun_alur(CACHE, jawab_lokal)
        self.kunci = Lock()
        super().__init__(alamat, HalamanNavigator)


class HalamanNavigator(BaseHTTPRequestHandler):
    def kirim(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def json(self, status, payload):
        self.kirim(status, "application/json; charset=utf-8", json.dumps(payload, ensure_ascii=False).encode())

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.kirim(HTTPStatus.OK, "text/html; charset=utf-8", (WEB / "index.html").read_bytes())
            return
        if path == "/api/skill":
            self.json(HTTPStatus.OK, list(daftar_skill().values()))
            return
        if path == "/api/peran":
            self.json(HTTPStatus.OK, daftar_peran())
            return
        if path in FILES:
            file, content_type = FILES[path]
            self.kirim(HTTPStatus.OK, content_type, file.read_bytes())
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        if self.path != "/api/rencana":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if self.headers.get_content_type() != "application/json":
            self.json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Gunakan format JSON untuk mengirim profil."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= 8192:
                raise ValueError("Ukuran profil melebihi batas atau kosong.")
            input_data = json.loads(self.rfile.read(length))
            profil = validasi_profil(input_data)
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Format profil tidak dapat dibaca."})
            return
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        try:
            with self.server.kunci:
                hasil = self.server.alur.invoke({"profil": profil})
        except Exception:
            logging.exception("Gagal menjalankan alur Navigator")
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {
                "error": "Rencana gagal dibuat. Coba lagi atau cek apakah setup model lokal sudah selesai.",
            })
            return
        self.json(HTTPStatus.OK, hasil)


def main():
    parser = argparse.ArgumentParser(description="Jalankan UI lokal Navigator Karier.")
    parser.add_argument("--port", type=jam_positif, default=8765)
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with ServerNavigator(("127.0.0.1", args.port)) as server:
        print(f"NgeAI Yuk siap di http://127.0.0.1:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
