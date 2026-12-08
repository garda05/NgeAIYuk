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
             "--ctx-size", "2048", "--threads", "4", "--parallel", "1", "--no-webui"],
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
        try:
            with urlopen(request, timeout=90) as response:
                result = json.load(response)
            selected = json.loads(result["choices"][0]["message"]["content"])["pilihan"]
        except (HTTPError, URLError, TimeoutError, KeyError, IndexError, ValueError) as exc:
            raise RuntimeError("Model lokal gagal menjawab dari katalog.") from exc
        if selected == "tidak_tersedia":
            return {"status": "tidak_tersedia"}
        if selected not in opsi:
            raise RuntimeError("ID rekomendasi model tidak ditemukan di kandidat hasil retrieval.")
        return {"status": "ditemukan", **opsi[selected]}
