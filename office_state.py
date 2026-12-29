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
    """Kembalikan waktu UTC saat ini dalam format ISO-8601."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


CREW_METADATA = [
    {
        "id": "Koordinator",
        "name": "Koordinator",
        "role": "Pengarah utama yang membagi tugas ke 6 spesialis",
        "station": "Meja Tengah",
        "gateways": [],
        "description": (
            "Menerima target belajarmu, membagi tugas ke enam asisten spesialis secara berurutan, "
            "serta mengatur penyesuaian ulang saat jenjang, durasi, atau kesesuaian data belum pas."
        ),
    },
    {
        "id": "Pemetaan_Karier",
        "name": "Pemetaan Karier",
        "role": "Mencocokkan target karier dan prioritas skill",
        "station": "Meja Kiri Atas",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Memetakan target karier atau skill yang kamu pilih ke profil praktisi teknologi Indonesia, "
            "lalu mengurutkan skill utama yang paling perlu dipelajari."
        ),
    },
    {
        "id": "Pencarian_Profil_RAG",
        "name": "Pencari Profil",
        "role": "Mencari profil praktisi yang paling relevan",
        "station": "Meja Tengah Atas",
        "gateways": ["gw-faiss-bge", "gw-qwen-llama"],
        "description": (
            "Menyaring daftar praktisi yang paling sesuai dengan target dan skill yang kamu butuhkan, "
            "lengkap dengan kutipan pengalaman kerja sebagai gambaran nyata."
        ),
    },
    {
        "id": "Analis_Pasar_Gaji",
        "name": "Analis Pasar & Gaji",
        "role": "Menghitung kisaran gaji dan jenjang karier",
        "station": "Meja Kanan Atas",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Menghitung gaji tengah, kisaran gaji umum per bulan, perkiraan pendapatan tahunan, "
            "serta mengecek apakah profil acuan cocok untuk jenjang pemula."
        ),
    },
    {
        "id": "Analis_Dampak_AI",
        "name": "Analis Alat AI",
        "role": "Melihat penggunaan alat bantu AI dan kenyamanan kerja",
        "station": "Meja Kanan Bawah",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Mengukur seberapa sering praktisi di bidang tersebut memakai alat bantu AI, "
            "perbedaan gaji bagi penggunanya, kepuasan karier, dan tingkat beban kerja."
        ),
    },
    {
        "id": "Validasi_Data",
        "name": "Pemeriksa Data",
        "role": "Memastikan seluruh detail profil sudah akurat",
        "station": "Meja Tengah Bawah",
        "gateways": ["gw-catalog-csv"],
        "description": (
            "Mencocokkan posisi, kisaran gaji, tool utama, jenjang, dan kutipan pengalaman kerja "
            "agar rekomendasi yang tampil sesuai dengan data asli."
        ),
    },
    {
        "id": "Penyusun_Strategi",
        "name": "Penyusun Rencana",
        "role": "Membagi waktu belajar menjadi jadwal mingguan",
        "station": "Meja Kiri Bawah",
        "gateways": [],
        "description": (
            "Menyesuaikan waktu luang mingguanmu dengan perkiraan lama persiapan, lalu menyusun "
            "tahapan belajar, latihan, dan persiapan melamar kerja."
        ),
    },
]

CREW_EDGES = [
    {"from": "__start__", "to": "Koordinator", "kind": "flow", "label": "Target masuk"},
    {"from": "Koordinator", "to": "Pemetaan_Karier", "kind": "dispatch", "label": "petakan karier / ganti skill"},
    {
        "from": "Koordinator",
        "to": "Pencarian_Profil_RAG",
        "kind": "dispatch",
        "label": "cari profil / jenjang pemula / lebih singkat",
    },
    {"from": "Koordinator", "to": "Analis_Pasar_Gaji", "kind": "dispatch", "label": "cek kisaran gaji & jenjang"},
    {"from": "Koordinator", "to": "Analis_Dampak_AI", "kind": "dispatch", "label": "cek pemakaian alat AI"},
    {"from": "Koordinator", "to": "Validasi_Data", "kind": "dispatch", "label": "cek kesesuaian data"},
    {"from": "Koordinator", "to": "Penyusun_Strategi", "kind": "dispatch", "label": "susun jadwal / cek waktu"},
    {"from": "Koordinator", "to": "__end__", "kind": "end", "label": "rencana selesai"},
    {
        "from": "Pemetaan_Karier",
        "to": "Koordinator",
        "kind": "report",
        "label": "cocok / bukti tipis / belum tersedia",
    },
    {"from": "Pencarian_Profil_RAG", "to": "Koordinator", "kind": "report", "label": "ada / kosong"},
    {"from": "Analis_Pasar_Gaji", "to": "Koordinator", "kind": "report", "label": "gaji siap / jenjang terlalu tinggi"},
    {"from": "Analis_Dampak_AI", "to": "Koordinator", "kind": "report", "label": "ringkasan siap"},
    {"from": "Validasi_Data", "to": "Koordinator", "kind": "report", "label": "sesuai / perlu ganti"},
    {
        "from": "Penyusun_Strategi",
        "to": "Koordinator",
        "kind": "report",
        "label": "muat / terlalu lama / perlu waktu tambahan",
    },
]

LEGACY_AGENTS = {"Pemetaan_Skill", "Pencarian_Kursus_RAG", "Validasi_Kursus", "Penyusun_Roadmap"}


def _is_legacy_task(task: dict) -> bool:
    if not isinstance(task, dict):
        return True
    res = task.get("result")
    if isinstance(res, dict):
        for item in res.get("kursus") or []:
            if isinstance(item, dict) and str(item.get("url", "")).startswith("http"):
                return True
        for step in res.get("jalur") or []:
            if isinstance(step, str) and step.split(":", 1)[0] in LEGACY_AGENTS:
                return True
    for ev in task.get("trace") or []:
        if isinstance(ev, dict) and (
            ev.get("agent") in LEGACY_AGENTS
            or ev.get("from") in LEGACY_AGENTS
            or ev.get("to") in LEGACY_AGENTS
        ):
            return True
    return False


class OfficeStore:
    """Penyimpanan persisten thread-safe untuk task 3D Office, telemetri token, gateway, dan konfigurasi kru 7 agen."""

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
        if isinstance(raw.get("tasks"), list):
            base["tasks"] = [t for t in raw["tasks"] if not _is_legacy_task(t)]
        valid_task_ids = {t["id"] for t in base["tasks"] if isinstance(t, dict) and "id" in t}
        if isinstance(raw.get("tokens"), list):
            base["tokens"] = [
                tk for tk in raw["tokens"]
                if isinstance(tk, dict) and (not valid_task_ids or tk.get("task_id") in valid_task_ids)
            ]
        if isinstance(raw.get("gateway_logs"), list):
            base["gateway_logs"] = [
                lg for lg in raw["gateway_logs"]
                if isinstance(lg, dict)
                and lg.get("agent") not in LEGACY_AGENTS
                and "http" not in str(lg.get("detail", "")).casefold()
            ]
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
            qwen_status_label = "Mode cepat"
        elif groq["aktif"]:
            qwen_status = "ready"
            qwen_status_label = "Siap"
        elif model["ready"]:
            qwen_status = "standby"
            qwen_status_label = "Siaga"
        else:
            qwen_status = "missing"
            qwen_status_label = "Perlu dicek"

        gateways = [
            {
                "id": "gw-catalog-csv",
                "name": "Data Karier Indonesia",
                "kind": "Arsip profil lokal",
                "status": "ready" if catalog["dataset_exists"] else "missing",
                "status_label": "Aktif" if catalog["dataset_exists"] else "Belum tersedia",
                "agents": ["Pemetaan_Karier", "Analis_Pasar_Gaji", "Analis_Dampak_AI", "Validasi_Data"],
                "latency_ms": probe_ms,
                "detail": (
                    f"{catalog['total_courses']} profil praktisi, {catalog['total_skills']} skill, "
                    f"{catalog['total_roles']} pilihan karier"
                ),
                "bytes": catalog["dataset_bytes"],
            },
            {
                "id": "gw-faiss-bge",
                "name": "Pencari Cepat",
                "kind": "Pencocokan profil",
                "status": "ready" if catalog["vector_cache_exists"] else "standby",
                "status_label": "Siap" if catalog["vector_cache_exists"] else "Menyiapkan",
                "agents": ["Pencarian_Profil_RAG"],
                "latency_ms": probe_ms,
                "detail": (
                    "Siap mencocokkan skill dan profil praktisi secara cepat."
                    if catalog["vector_cache_exists"]
                    else "Akan disiapkan otomatis saat pertama kali dipakai."
                ),
                "bytes": catalog["vector_cache_bytes"],
            },
            {
                "id": "gw-qwen-llama",
                "name": "Asisten AI",
                "kind": "Pemilih rekomendasi otomatis",
                "status": qwen_status,
                "status_label": qwen_status_label,
                "agents": ["Pencarian_Profil_RAG"],
                "latency_ms": probe_ms,
                "detail": (
                    "Membantu memilih profil acuan dan ringkasan pengalaman yang paling sesuai."
                    if groq["aktif"] or model["ready"]
                    else "Pencocokan otomatis cadangan aktif."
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
                    raise ValueError("Pengaturan mode AI harus berupa aktif atau nonaktif.")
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

    def record_external_run(
        self,
        profil: dict,
        hasil: dict,
        telemetry: dict | None,
        trace: list[dict] | None = None,
        gateway_events: list[dict] | None = None,
        rag_ms: float = 0.0,
    ) -> tuple[dict, dict | None]:
        """Catat eksekusi dari halaman utama Navigator agar status 3D Office tetap sinkron."""
        task = self.create_task(profil)
        return self.complete_task(
            task["id"],
            hasil,
            list(trace or []),
            list(gateway_events or []),
            telemetry,
            rag_ms=rag_ms,
        )

    def record_gateway_call(self, gateway_id: str, agent: str, action: str, status: str, duration_ms: float, detail: str) -> None:
        with self._lock:
            self._append_log_locked(
                {
                    "timestamp": sekarang_iso(),
                    "gateway_id": gateway_id,
                    "agent": agent,
                    "action": action,
                    "status": status,
                    "duration_ms": round(float(duration_ms), 1),
                    "detail": detail,
                }
            )
            self._save_locked()
