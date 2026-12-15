import argparse
import json
import logging
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from threading import Lock, Thread
from urllib.parse import urlsplit

from alur import bangun_alur
from katalog import KatalogKursus, daftar_peran, daftar_skill
from main import CACHE, jam_positif
from model_bahasa import buat_model, pengaturan_groq
from office_state import OfficeStore

BASE = Path(__file__).resolve().parent
WEB = BASE / "web"
FILES = {
    "/app.css": (WEB / "app.css", "text/css; charset=utf-8"),
    "/app.js": (WEB / "app.js", "text/javascript; charset=utf-8"),
    "/office.css": (WEB / "office.css", "text/css; charset=utf-8"),
    "/office.js": (WEB / "office.js", "text/javascript; charset=utf-8"),
    "/office-3d.js": (WEB / "office-3d.js", "text/javascript; charset=utf-8"),
    "/office-2d.js": (WEB / "office-2d.js", "text/javascript; charset=utf-8"),
    "/vendor/three.module.min.js": (WEB / "vendor" / "three.module.min.js", "text/javascript; charset=utf-8"),
    "/graf.svg": (BASE / "graf.svg", "image/svg+xml"),
    **{
        f"/fonts/{name}-latin-wght-normal.woff2": (WEB / "fonts" / f"{name}-latin-wght-normal.woff2", "font/woff2")
        for name in ("dm-sans", "bricolage-grotesque")
    },
}
PERTANYAAN_DEFAULT = "Kursus mana yang paling cocok untuk mulai mempelajari skill yang dituju?"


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
    skill = data.get("skill", "")
    if isinstance(skill, list):
        skill_list = [str(item).strip() for item in skill if str(item).strip()]
    else:
        skill_text = ambil_teks("skill", "Daftar skill", 500)
        skill_list = [item.strip() for item in skill_text.split(",") if item.strip()]
    pertanyaan = ambil_teks("pertanyaan", "Pertanyaan", 300)
    return {
        "jurusan": jurusan,
        "preferensi": preferensi,
        "target": target,
        "skill": skill_list,
        "jam": jam,
        "minggu": minggu,
        "pertanyaan": pertanyaan or PERTANYAAN_DEFAULT,
    }


def jawab_model(kursus, pertanyaan, collector=None):
    with buat_model(CACHE) as model:
        hasil = model.jawab(kursus, pertanyaan)
        if collector is not None and model.last_telemetry:
            collector.append(model.last_telemetry)
        return hasil


class ServerNavigator(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, alamat):
        self.telemetry_buffer = []
        self._katalog = None
        self._katalog_lock = Lock()
        self.alur = bangun_alur(CACHE, lambda k, p: jawab_model(k, p, self.telemetry_buffer), katalog=self.get_katalog())
        self.office = OfficeStore(CACHE)
        self.kunci = Lock()
        super().__init__(alamat, HalamanNavigator)

    def get_katalog(self):
        with self._katalog_lock:
            if self._katalog is None:
                self._katalog = KatalogKursus(CACHE)
            return self._katalog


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

    def read_json_body(self, max_bytes=8192):
        if self.headers.get_content_type() != "application/json":
            self.json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Gunakan format JSON."})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= max_bytes:
                raise ValueError("Ukuran payload melebihi batas atau kosong.")
            return json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.json(HTTPStatus.BAD_REQUEST, {"error": "Format JSON tidak dapat dibaca."})
            return None
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return None

    def send_sse_event(self, payload):
        data = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
        self.wfile.write(data)
        self.wfile.flush()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.kirim(HTTPStatus.OK, "text/html; charset=utf-8", (WEB / "index.html").read_bytes())
            return
        if path == "/office":
            self.kirim(HTTPStatus.OK, "text/html; charset=utf-8", (WEB / "office.html").read_bytes())
            return
        if path == "/api/skill":
            self.json(HTTPStatus.OK, list(daftar_skill().values()))
            return
        if path == "/api/peran":
            self.json(HTTPStatus.OK, daftar_peran())
            return
        if path == "/api/model":
            self.json(HTTPStatus.OK, pengaturan_groq())
            return
        if path == "/api/office/state":
            self.json(HTTPStatus.OK, self.server.office.snapshot())
            return
        if path == "/favicon.ico":
            self.send_response(HTTPStatus.NO_CONTENT)
            self.end_headers()
            return
        if path in FILES:
            file, content_type = FILES[path]
            if file.is_file():
                self.kirim(HTTPStatus.OK, content_type, file.read_bytes())
                return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/rencana":
            self.handle_rencana()
            return
        if path == "/api/office/tasks":
            self.handle_create_task()
            return
        if path == "/api/office/gateways/check":
            self.json(HTTPStatus.OK, self.server.office.cek_gateways(record_log=True))
            return
        if path == "/api/office/run":
            self.handle_office_run()
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_PATCH(self):
        path = urlsplit(self.path).path
        if path != "/api/office/config":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        body = self.read_json_body()
        if body is None:
            return
        try:
            updated = self.server.office.update_config(
                maks_revisi=body.get("maks_revisi"),
                llm_enabled=body.get("llm_enabled"),
            )
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        self.json(HTTPStatus.OK, updated)

    def do_DELETE(self):
        path = urlsplit(self.path).path
        prefix = "/api/office/tasks/"
        if not path.startswith(prefix):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        task_id = path[len(prefix):]
        if not task_id or "/" in task_id:
            self.json(HTTPStatus.BAD_REQUEST, {"error": "ID task tidak valid."})
            return
        if not self.server.office.delete_task(task_id):
            self.json(HTTPStatus.NOT_FOUND, {"error": "Task tidak ditemukan."})
            return
        self.json(HTTPStatus.OK, {"deleted": task_id})

    def handle_rencana(self):
        input_data = self.read_json_body()
        if input_data is None:
            return
        try:
            profil = validasi_profil(input_data)
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        try:
            with self.server.kunci:
                self.server.telemetry_buffer.clear()
                hasil = self.server.alur.invoke({"profil": profil})
                telemetry = self.server.telemetry_buffer[-1] if self.server.telemetry_buffer else None
                self.server.office.record_external_run(profil, hasil, telemetry)
        except Exception:
            logging.exception("Gagal menjalankan alur Navigator")
            self.json(HTTPStatus.INTERNAL_SERVER_ERROR, {
                "error": "Rencana gagal dibuat. Coba lagi atau cek apakah setup model lokal sudah selesai.",
            })
            return
        self.json(HTTPStatus.OK, hasil)

    def handle_create_task(self):
        body = self.read_json_body()
        if body is None:
            return
        try:
            profil = validasi_profil(body)
        except ValueError as error:
            self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        task = self.server.office.create_task(profil)
        self.json(HTTPStatus.CREATED, {"task": task})

    def handle_office_run(self):
        body = self.read_json_body()
        if body is None:
            return

        if "task_id" in body and isinstance(body["task_id"], str):
            task = self.server.office.get_task(body["task_id"])
            if not task:
                self.json(HTTPStatus.NOT_FOUND, {"error": "Task tidak ditemukan."})
                return
            profil = task["profil"]
        else:
            try:
                profil = validasi_profil(body.get("profil") if "profil" in body else body)
            except ValueError as error:
                self.json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
                return
            task = self.server.office.create_task(profil)

        if not self.server.kunci.acquire(blocking=False):
            self.json(HTTPStatus.CONFLICT, {"error": "Alur agen sedang berjalan. Tunggu hingga selesai."})
            return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        queue = Queue()
        trace = []
        gateway_events = []
        telemetry_holder = []
        rag_ms_holder = [0.0]
        config = self.server.office.get_config()
        maks_revisi = config["maks_revisi"]
        llm_enabled = config["llm_enabled"]

        self.server.office.mark_task_running(task["id"])

        def on_event(event):
            if event["type"] in ("node_start", "node_end", "edge_revisi", "gateway_call"):
                trace.append(event)
            if event["type"] == "gateway_call":
                gateway_events.append(event)
            if event["type"] == "node_end" and event.get("rag_ms") is not None:
                rag_ms_holder[0] = round(rag_ms_holder[0] + float(event["rag_ms"]), 1)
            queue.put(event)

        def jawab_office(kursus, pertanyaan):
            if not llm_enabled:
                return {"status": "bypassed"}
            with buat_model(CACHE) as model:
                ans = model.jawab(kursus, pertanyaan)
                if model.last_telemetry:
                    telemetry_holder.append(model.last_telemetry)
                return ans

        def worker():
            try:
                queue.put({"type": "run_started", "task_id": task["id"], "profil": profil, "config": config})
                graph = bangun_alur(
                    CACHE,
                    jawab_office,
                    maks_revisi=maks_revisi,
                    on_event=on_event,
                    katalog=self.server.get_katalog(),
                )
                hasil = graph.invoke({"profil": profil})
                telemetry = telemetry_holder[-1] if telemetry_holder else None
                updated_task, token_entry = self.server.office.complete_task(
                    task["id"],
                    hasil,
                    trace,
                    gateway_events,
                    telemetry,
                    rag_ms=rag_ms_holder[0],
                )
                if token_entry:
                    queue.put({"type": "token_usage", "token": token_entry})
                queue.put({"type": "run_done", "task": updated_task, "snapshot": self.server.office.snapshot()})
            except Exception as exc:
                logging.exception("Gagal menjalankan alur Office")
                err_msg = str(exc) or "Alur gagal dijalankan. Cek setup model lokal."
                failed_task = self.server.office.fail_task(task["id"], err_msg, trace)
                queue.put({"type": "run_error", "error": err_msg, "task": failed_task})
            finally:
                self.server.kunci.release()
                queue.put(None)

        Thread(target=worker, daemon=True).start()

        try:
            while True:
                try:
                    item = queue.get(timeout=4.0)
                except Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    continue
                if item is None:
                    break
                self.send_sse_event(item)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            try:
                self.close_connection = True
            except Exception:
                pass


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
