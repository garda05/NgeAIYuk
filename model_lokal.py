import json
import os
import socket
import subprocess
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from langchain_core.prompts import ChatPromptTemplate

MODEL_FILE = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
RUNTIME = "llama-b12753"
PROMPT = ChatPromptTemplate.from_messages([
    ("system", "You are a Coursera catalog assistant. Answer by returning the ID of the option that best "
     "answers the question. Use only the provided title, skills, and learning outcomes. Return 'tidak_tersedia' for questions the catalog "
     "cannot answer, such as prices or unrelated topics. For a general recommendation, choose a listed option."),
    ("human", "Question: {question}\nCatalog options: {options}"),
])


class ModelLokal:
    def __init__(self, cache: Path):
        self.cache = cache
        self.server = None
        self.log = None
        self.base_url = None
        self.last_telemetry = None

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        if self.server and self.server.poll() is None:
            self.server.terminate()
            try:
                self.server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.server.kill()
                self.server.wait()
        if self.log:
            self.log.close()

    def mulai(self):
        binary = Path(os.environ.get("NGEAI_LLAMA_SERVER", self.cache / RUNTIME / "llama-server.exe"))
        weights = Path(os.environ.get("NGEAI_GGUF_MODEL", self.cache / MODEL_FILE))
        if not binary.is_file() or not weights.is_file():
            raise RuntimeError("Runtime atau bobot model lokal belum tersedia. Jalankan setup.ps1 terlebih dahulu.")
        with socket.socket() as port_socket:
            port_socket.bind(("127.0.0.1", 0))
            port = port_socket.getsockname()[1]
        self.base_url = f"http://127.0.0.1:{port}"
        log_path = self.cache / "llama-server.log"
        self.log = log_path.open("wb")
        self.server = subprocess.Popen(
            [str(binary), "--model", str(weights), "--host", "127.0.0.1", "--port", str(port),
             "--ctx-size", "2048", "--threads", "4", "--parallel", "1", "--no-webui", "--no-repack"],
            stdout=self.log,
            stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        until = time.monotonic() + 55
        while self.server.poll() is None and time.monotonic() < until:
            try:
                with urlopen(self.base_url + "/health", timeout=1) as reply:
                    if reply.status == 200:
                        return
            except (URLError, TimeoutError):
                time.sleep(0.25)
        try:
            tail = log_path.read_text(encoding="utf-8", errors="ignore").splitlines()[-12:]
        except OSError:
            tail = []
        detail = next((ln for ln in reversed(tail) if "failed to allocate" in ln or "error:" in ln or "unable to allocate" in ln), "")
        if "allocate" in detail:
            raise RuntimeError("Memori/virtual memory penuh saat memuat Qwen lokal. Tutup aplikasi berat atau aktifkan 'Lewati LLM' di panel Gateways.")
        raise RuntimeError(f"Model lokal gagal siap. Lihat {log_path}.")

    def jawab(self, kursus: list[dict], pertanyaan: str):
        if self.server is None:
            self.mulai()
        opsi = {}
        for i, course in enumerate(kursus, start=1):
            for j, skill in enumerate(course["skill_dituju"], start=1):
                opsi[f"K{i}S{j}"] = {
                    "kursus": course["judul"], "skill": skill, "jam": course["jam"],
                    "level": course["level"], "url": course["url"],
                    "capaian": course["capaian"][:420],
                }
        konteks = [{"id": key, **{k: v for k, v in val.items() if k != "url"}} for key, val in opsi.items()]
        pesan = PROMPT.format_messages(question=pertanyaan, options=json.dumps(konteks, ensure_ascii=False))
        payload = json.dumps({
            "messages": [{"role": role, "content": msg.content} for role, msg in zip(("system", "user"), pesan, strict=True)],
            "temperature": 0,
            "max_tokens": 40,
            "response_format": {
                "type": "json_schema",
                "schema": {
                    "type": "object",
                    "properties": {"pilihan": {"enum": [*opsi, "tidak_tersedia"]}},
                    "required": ["pilihan"],
                    "additionalProperties": False,
                },
            },
        }).encode("utf-8")
        request = Request(self.base_url + "/v1/chat/completions", data=payload,
                          headers={"Content-Type": "application/json"})
        started = time.perf_counter()
        try:
            with urlopen(request, timeout=90) as response:
                result = json.load(response)
            selected = json.loads(result["choices"][0]["message"]["content"])["pilihan"]
        except (HTTPError, URLError, TimeoutError, KeyError, IndexError, ValueError) as exc:
            raise RuntimeError("Model lokal gagal menjawab dari katalog.") from exc
        duration_ms = round((time.perf_counter() - started) * 1000, 1)
        usage = result.get("usage") or {}
        timings = result.get("timings") or {}
        prompt_tokens = int(usage.get("prompt_tokens") if usage.get("prompt_tokens") is not None else timings.get("prompt_n") or 0)
        completion_tokens = int(usage.get("completion_tokens") if usage.get("completion_tokens") is not None else timings.get("predicted_n") or 0)
        total_tokens = int(usage.get("total_tokens") if usage.get("total_tokens") is not None else prompt_tokens + completion_tokens)
        self.last_telemetry = {
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": total_tokens,
            "ctx_size": 2048,
            "prompt_ms": round(float(timings.get("prompt_ms") or 0.0), 1),
            "predicted_ms": round(float(timings.get("predicted_ms") or 0.0), 1),
            "predicted_per_second": round(float(timings.get("predicted_per_second") or 0.0), 2),
            "duration_ms": duration_ms,
            "model": MODEL_FILE,
            "runtime": RUNTIME,
        }
        if selected == "tidak_tersedia":
            return {"status": "tidak_tersedia"}
        if selected not in opsi:
            raise RuntimeError("ID rekomendasi model tidak ditemukan di kandidat hasil retrieval.")
        return {"status": "ditemukan", **opsi[selected]}


def cek_aset_model(cache: Path) -> dict:
    """Inspect real disk presence and file sizes for the local llama.cpp binary and GGUF weights."""
    binary = Path(os.environ.get("NGEAI_LLAMA_SERVER", cache / RUNTIME / "llama-server.exe"))
    weights = Path(os.environ.get("NGEAI_GGUF_MODEL", cache / MODEL_FILE))
    return {
        "runtime": RUNTIME,
        "model": MODEL_FILE,
        "binary_exists": binary.is_file(),
        "binary_bytes": binary.stat().st_size if binary.is_file() else 0,
        "weights_exists": weights.is_file(),
        "weights_bytes": weights.stat().st_size if weights.is_file() else 0,
        "ready": binary.is_file() and weights.is_file(),
    }
