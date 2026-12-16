from datetime import datetime, timezone
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
import time
from uuid import uuid4

from katalog import ringkasan_katalog
from model_bahasa import pengaturan_groq
from model_lokal import cek_aset_model

MAX_GATEWAY_LOGS = 80
MAX_TOKENS_HISTORY = 40
MAX_TASKS = 40


def sekarang_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


CREW_METADATA = [
    {
        "id": "Koordinator",
        "name": "Koordinator",
        "role": "Supervisor LangGraph: kirim tugas & pegang anggaran",
        "station": "Konsol Tengah",
        "gateways": [],
        "description": (
            "Menerima profil, mengirim tugas ke satu agen, lalu membaca laporannya untuk memutuskan langkah "
            "berikutnya. Memegang batas revisi durasi, pemeriksaan ulang mutu, pindah skill, dan jumlah langkah."
        ),
    },
    {
        "id": "Pemetaan_Skill",
        "name": "Pemetaan Skill",
        "role": "Analisis skill gap & bukti katalog",
        "station": "Meja Barat-Utara",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Mencocokkan satu skill langsung ke katalog atau menyaring hingga delapan kursus acuan "
            "berdasarkan judul dan capaian belajar untuk memilih satu skill prioritas."
        ),
    },
    {
        "id": "Pencarian_Kursus_RAG",
        "name": "Pencarian Kursus RAG",
        "role": "Retrieval FAISS + BGE & LLM (Groq, cadangan Qwen lokal)",
        "station": "Meja Timur-Utara",
        "gateways": ["gw-faiss-bge", "gw-qwen-llama"],
        "description": (
            "Mengurutkan kandidat kursus Beginner/Intermediate dengan BGE Small English v1.5 dan FAISS, "
            "lalu meminta LLM (Groq gpt-oss-20b, atau Qwen2.5-0.5B lokal sebagai cadangan) memilih satu kursus."
        ),
    },
    {
        "id": "Validasi_Kursus",
        "name": "Validasi Kursus",
        "role": "Pemeriksaan mutu: data, skill, level, bukti, bahasa",
        "station": "Meja Timur-Selatan",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Mencocokkan usulan dengan baris CSV, memeriksa tag skill, level, bukti capaian belajar, dan bahasa. "
            "Kursus berbahasa selain Inggris dilaporkan agar Koordinator meminta pengganti bila ada yang muat."
        ),
    },
    {
        "id": "Penyusun_Roadmap",
        "name": "Penyusun Roadmap",
        "role": "Cek waktu belajar & jadwal mingguan",
        "station": "Meja Barat-Selatan",
        "gateways": [],
        "description": (
            "Membandingkan total jam kursus dengan waktu belajar, lalu membagi jam ke jadwal mingguan. "
            "Bila tidak muat, agen melapor ke Koordinator yang memutuskan cari ulang, pindah skill, atau berhenti."
        ),
    },
]

CREW_EDGES = [
    {"from": "__start__", "to": "Koordinator", "kind": "flow", "label": "Profil masuk"},
    {"from": "Koordinator", "to": "Pemetaan_Skill", "kind": "dispatch", "label": "petakan skill / ganti skill"},
    {"from": "Koordinator", "to": "Pencarian_Kursus_RAG", "kind": "dispatch",
     "label": "cari kursus / cari lebih singkat / cari pengganti bahasa"},
    {"from": "Koordinator", "to": "Validasi_Kursus", "kind": "dispatch", "label": "periksa mutu"},
    {"from": "Koordinator", "to": "Penyusun_Roadmap", "kind": "dispatch", "label": "susun jadwal / nilai waktu"},
    {"from": "Koordinator", "to": "__end__", "kind": "end", "label": "tutup alur"},
    {"from": "Pemetaan_Skill", "to": "Koordinator", "kind": "report", "label": "cocok / bukti lemah / tidak didukung"},
    {"from": "Pencarian_Kursus_RAG", "to": "Koordinator", "kind": "report", "label": "ada / kosong"},
    {"from": "Validasi_Kursus", "to": "Koordinator", "kind": "report", "label": "lolos / bahasa lain / tidak valid"},
    {"from": "Penyusun_Roadmap", "to": "Koordinator", "kind": "report",
     "label": "muat / terlalu panjang / tidak ada yang muat"},
]


class OfficeStore:
    """Thread-safe persistent store for 3D Office tasks, token telemetry, gateways, and crew config."""

    def __init__(self, cache: Path):
        self.cache = cache
        self.path = cache / "office_state.json"
        self._lock = Lock()
        self._state = self._load()

    def _default_state(self) -> dict:
        return {
            "config": {"maks_revisi": 1, "llm_enabled": True},
            "tasks": [],
            "tokens": [],
            "gateway_logs": [],
        }

    def _load(self) -> dict:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return self._default_state()
        if not isinstance(raw, dict):
            return self._default_state()
        base = self._default_state()
        cfg = raw.get("config")
        if isinstance(cfg, dict):
            revisi = cfg.get("maks_revisi", 1)
            if isinstance(revisi, int) and 0 <= revisi <= 2:
                base["config"]["maks_revisi"] = revisi
            if isinstance(cfg.get("llm_enabled"), bool):
                base["config"]["llm_enabled"] = cfg["llm_enabled"]
        for key in ("tasks", "tokens", "gateway_logs"):
            if isinstance(raw.get(key), list):
                base[key] = raw[key]
        for task in base["tasks"]:
            if isinstance(task, dict) and task.get("status") == "running":
                task["status"] = "error"
                task["updated_at"] = sekarang_iso()
                task["error"] = "Proses terhenti saat server ditutup. Jalankan ulang tugas ini."
        return base

    def _save_locked(self) -> None:
        self.cache.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(self._state, ensure_ascii=False, indent=2)
        with NamedTemporaryFile("w", encoding="utf-8", dir=self.cache, suffix=".tmp", delete=False) as tmp:
            tmp.write(payload)
            temp_path = Path(tmp.name)
        temp_path.replace(self.path)

    def _probe_gateways(self, config: dict) -> tuple[list[dict], dict]:
        started = time.perf_counter()
        catalog = ringkasan_katalog(self.cache)
        model = cek_aset_model(self.cache)
        probe_ms = round((time.perf_counter() - started) * 1000, 1)

        llm_enabled = bool(config.get("llm_enabled", True))
        groq = pengaturan_groq()
        if not llm_enabled:
            qwen_status = "bypassed"
            qwen_status_label = "Dilewati"
        elif groq["aktif"]:
            qwen_status = "ready"
            qwen_status_label = "Groq siap, cadangan lokal " + ("siap" if model["ready"] else "belum ada")
        elif model["ready"]:
            qwen_status = "standby"
            qwen_status_label = "Siap (on-demand)"
        else:
            qwen_status = "missing"
            qwen_status_label = "Aset belum lengkap"

        gateways = [
            {
                "id": "gw-catalog-csv",
                "name": "Katalog CSV Coursera",
                "kind": "Dataset Lokal",
                "status": "ready" if catalog["dataset_exists"] else "missing",
                "status_label": "Aktif" if catalog["dataset_exists"] else "Dataset hilang",
                "agents": ["Pemetaan_Skill", "Validasi_Kursus"],
                "latency_ms": probe_ms,
                "detail": (
                    f"{catalog['total_courses']} kursus, {catalog['total_skills']} skill, "
                    f"{catalog['total_roles']} peran ({round(catalog['dataset_bytes'] / 1024, 1)} KB)"
                ),
                "bytes": catalog["dataset_bytes"],
            },
            {
                "id": "gw-faiss-bge",
                "name": "Indeks FAISS & BGE-Small",
                "kind": "Retrieval Vektor",
                "status": "ready" if catalog["vector_cache_exists"] else "standby",
                "status_label": "Cache siap" if catalog["vector_cache_exists"] else "Bangun saat jalan",
                "agents": ["Pencarian_Kursus_RAG"],
                "latency_ms": probe_ms,
                "detail": (
                    f"{catalog['embedding_model']} · vektor "
                    f"{round(catalog['vector_cache_bytes'] / 1024, 1)} KB"
                    if catalog["vector_cache_exists"]
                    else f"{catalog['embedding_model']} · indeks akan dibuat saat run pertama"
                ),
                "bytes": catalog["vector_cache_bytes"],
            },
            {
                "id": "gw-qwen-llama",
                "name": f"Groq {groq['model'].split('/')[-1]}" if groq["aktif"] else "Qwen2.5-0.5B llama-server",
                "kind": "Inferensi LLM via API, cadangan lokal" if groq["aktif"] else "Inferensi LLM Lokal",
                "status": qwen_status,
                "status_label": qwen_status_label,
                "agents": ["Pencarian_Kursus_RAG"],
                "latency_ms": probe_ms,
                "detail": (
                    (f"{groq['model']} via api.groq.com · cadangan " if groq["aktif"] else "")
                    + (
                        f"{model['model']} · {round(model['weights_bytes'] / (1024 * 1024), 1)} MB · "
                        f"ctx 2048 ({model['runtime']})"
                        if model["ready"]
                        else "Jalankan setup.ps1 untuk mengunduh llama-server & Qwen GGUF"
                    )
                ),
                "bytes": model["weights_bytes"],
                "llm_enabled": llm_enabled,
            },
        ]
        return gateways, catalog

    def cek_gateways(self, record_log: bool = True) -> dict:
        with self._lock:
            config = dict(self._state["config"])
        gateways, catalog = self._probe_gateways(config)
        if record_log:
            with self._lock:
                ts = sekarang_iso()
                for gw in gateways:
                    self._append_log_locked(
                        {
                            "timestamp": ts,
                            "gateway_id": gw["id"],
                            "agent": "System",
                            "action": "health_check",
                            "status": gw["status"],
                            "duration_ms": gw["latency_ms"],
                            "detail": gw["detail"],
                        }
                    )
                self._save_locked()
                logs = list(self._state["gateway_logs"])
        else:
            with self._lock:
                logs = list(self._state["gateway_logs"])
        return {"gateways": gateways, "gateway_logs": logs, "catalog_summary": catalog}

    def _append_log_locked(self, entry: dict) -> None:
        self._state["gateway_logs"].insert(0, entry)
        del self._state["gateway_logs"][MAX_GATEWAY_LOGS:]

    def snapshot(self) -> dict:
        with self._lock:
            config = dict(self._state["config"])
            tasks = list(self._state["tasks"])
            tokens = list(self._state["tokens"])
            logs = list(self._state["gateway_logs"])
        gateways, catalog = self._probe_gateways(config)
        return {
            "crews": CREW_METADATA,
            "edges": CREW_EDGES,
            "gateways": gateways,
            "tasks": tasks,
            "tokens": tokens,
            "gateway_logs": logs,
            "config": config,
            "catalog_summary": catalog,
        }

    def get_config(self) -> dict:
        with self._lock:
            return dict(self._state["config"])

    def update_config(self, maks_revisi=None, llm_enabled=None) -> dict:
        with self._lock:
            if maks_revisi is not None:
                if type(maks_revisi) is not int or not (0 <= maks_revisi <= 2):
                    raise ValueError("Batas revisi harus bilangan bulat antara 0 sampai 2.")
                self._state["config"]["maks_revisi"] = maks_revisi
            if llm_enabled is not None:
                if type(llm_enabled) is not bool:
                    raise ValueError("Status LLM harus berupa boolean.")
                self._state["config"]["llm_enabled"] = llm_enabled
            config = dict(self._state["config"])
            self._append_log_locked(
                {
                    "timestamp": sekarang_iso(),
                    "gateway_id": "gw-qwen-llama" if llm_enabled is not None else "gw-catalog-csv",
                    "agent": "Crew_Logic",
                    "action": "config_update",
                    "status": "ok",
                    "duration_ms": 0.0,
                    "detail": (
                        f"maks_revisi={config['maks_revisi']}, "
                        f"llm_enabled={'aktif' if config['llm_enabled'] else 'dilewati'}"
                    ),
                }
            )
            self._save_locked()
        gateways, _ = self._probe_gateways(config)
        return {"config": config, "gateways": gateways, "gateway_logs": self.snapshot()["gateway_logs"]}

    def create_task(self, profil: dict) -> dict:
        now = sekarang_iso()
        task = {
            "id": f"tsk-{uuid4().hex[:8]}",
            "created_at": now,
            "updated_at": now,
            "status": "queued",
            "profil": profil,
            "result": None,
            "trace": [],
            "token_usage": None,
            "error": None,
        }
        with self._lock:
            self._state["tasks"].insert(0, task)
            del self._state["tasks"][MAX_TASKS:]
            self._save_locked()
        return task

    def get_task(self, task_id: str) -> dict | None:
        with self._lock:
            for item in self._state["tasks"]:
                if item["id"] == task_id:
                    return dict(item)
        return None

    def delete_task(self, task_id: str) -> bool:
        with self._lock:
            before = len(self._state["tasks"])
            self._state["tasks"] = [item for item in self._state["tasks"] if item["id"] != task_id]
            removed = len(self._state["tasks"]) < before
            if removed:
                self._save_locked()
            return removed

    def mark_task_running(self, task_id: str) -> None:
        with self._lock:
            for item in self._state["tasks"]:
                if item["id"] == task_id:
                    item["status"] = "running"
                    item["updated_at"] = sekarang_iso()
                    item["error"] = None
                    break
            self._save_locked()

    def complete_task(
        self,
        task_id: str,
        hasil: dict,
        trace: list[dict],
        gateway_events: list[dict],
        telemetry: dict | None,
        rag_ms: float = 0.0,
    ) -> tuple[dict, dict | None]:
        now = sekarang_iso()
        status = "done" if hasil.get("kursus") else "needs_review"
        token_entry = None
        if telemetry:
            token_entry = {
                "run_id": f"run-{uuid4().hex[:8]}",
                "task_id": task_id,
                "target": hasil.get("profil", {}).get("target", "-"),
                "timestamp": now,
                "prompt_tokens": telemetry["prompt_tokens"],
                "completion_tokens": telemetry["completion_tokens"],
                "total_tokens": telemetry["total_tokens"],
                "ctx_size": telemetry["ctx_size"],
                "prompt_ms": telemetry["prompt_ms"],
                "predicted_ms": telemetry["predicted_ms"],
                "predicted_per_second": telemetry["predicted_per_second"],
                "rag_ms": rag_ms,
                "model": telemetry["model"],
                "llm_used": True,
            }

        with self._lock:
            updated_task = None
            for item in self._state["tasks"]:
                if item["id"] == task_id:
                    item["status"] = status
                    item["updated_at"] = now
                    item["result"] = hasil
                    item["trace"] = trace
                    item["token_usage"] = token_entry
                    item["error"] = None
                    updated_task = dict(item)
                    break
            if token_entry:
                self._state["tokens"].insert(0, token_entry)
                del self._state["tokens"][MAX_TOKENS_HISTORY:]
            for ev in gateway_events:
                self._append_log_locked(
                    {
                        "timestamp": now,
                        "gateway_id": ev.get("gateway", "gw-catalog-csv"),
                        "agent": ev.get("agent", "System"),
                        "action": "pipeline_call",
                        "status": ev.get("status", "ok"),
                        "duration_ms": ev.get("duration_ms", 0.0),
                        "detail": ev.get("detail", ""),
                    }
                )
            self._save_locked()
        return updated_task, token_entry

    def fail_task(self, task_id: str, error_message: str, trace: list[dict]) -> dict | None:
        now = sekarang_iso()
        with self._lock:
            updated = None
            for item in self._state["tasks"]:
                if item["id"] == task_id:
                    item["status"] = "error"
                    item["updated_at"] = now
                    item["error"] = error_message
                    item["trace"] = trace
                    updated = dict(item)
                    break
            self._append_log_locked(
                {
                    "timestamp": now,
                    "gateway_id": "gw-qwen-llama",
                    "agent": "Pipeline",
                    "action": "run_error",
                    "status": "error",
                    "duration_ms": 0.0,
                    "detail": error_message,
                }
            )
            self._save_locked()
            return updated

    def record_external_run(self, profil: dict, hasil: dict, telemetry: dict | None) -> None:
        """Record runs triggered from the primary / Navigator UI so Office views stay synchronized."""
        task = self.create_task(profil)
        self.complete_task(task["id"], hasil, [], [], telemetry, rag_ms=0.0)
