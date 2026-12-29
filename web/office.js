import { Office3D } from "/office-3d.js?v=20261220s";
import { Office2D } from "/office-2d.js?v=20261220s";
import { OFFICE_OBJECTS, findObject } from "/office-objects.js?v=20261220s";

const CREW_ORDER = [
  "Koordinator",
  "Pemetaan_Karier",
  "Pencarian_Profil_RAG",
  "Analis_Pasar_Gaji",
  "Analis_Dampak_AI",
  "Validasi_Data",
  "Penyusun_Strategi",
];
const AGENT_LABELS = {
  Koordinator: "Koordinator",
  Pemetaan_Karier: "Pemetaan Karier",
  Pencarian_Profil_RAG: "Pencari Profil",
  Analis_Pasar_Gaji: "Analis Pasar & Gaji",
  Analis_Dampak_AI: "Analis Alat AI",
  Validasi_Data: "Pemeriksa Data",
  Penyusun_Strategi: "Penyusun Rencana",
  selesai: "Selesai",
};

function generalizeText(text) {
  return String(text || "")
    .replace(/\s*\[TECH_\d+_\d+\]\s*/gi, " ")
    .replace(/\bTECH_\d+_\d+\b/gi, "Profil acuan")
    .replace(/\bValidasi Data CSV\b/gi, "Pemeriksa Data")
    .replace(/\bValidasi CSV\b/gi, "Pemeriksaan data")
    .replace(/\bVerifikasi CSV lolos\b/gi, "Pemeriksaan data sesuai")
    .replace(/\bVerifikasi CSV\b/gi, "Pemeriksaan data")
    .replace(/\bPencari(?:an)? Profil RAG\b/gi, "Pencari Profil")
    .replace(/\bAnalis Dampak AI\b/gi, "Analis Alat AI")
    .replace(/\bPenyusun Strategi\b/gi, "Penyusun Rencana")
    .replace(/\bBenchmark gaji Rupiah\b/gi, "Kisaran gaji")
    .replace(/\bMetrik dampak AI\b/gi, "Ringkasan alat AI")
    .replace(/\badopsi & premi AI\b/gi, "penggunaan alat AI")
    .replace(/\bbaris CSV\b/gi, "data asli")
    .replace(/\bdata CSV\b/gi, "data asli")
    .replace(/\bCSV\b/g, "data")
    .replace(/\s*\(kepercayaan\s+([^)]+)\)/gi, " ($1)")
    .replace(/\s{2,}/g, " ")
    .trim();
}
// Jeda putar ulang per jenis event agar setiap langkah Koordinator terlihat di kantor.
const PLAYBACK_DELAY = { dispatch: 580, node_start: 140, node_end: 210, gateway_call: 230 };
const WEEKDAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

const AGENT_ICONS = {
  // Ikon duotone geometris spesifik peran (tanpa ikon AI generik sparkle/robot)
  Koordinator: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="rgba(255,255,255,0.25)" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="4.2" r="1.9" fill="#fff"/><circle cx="5.2" cy="18.2" r="1.9" fill="#fff"/><circle cx="18.8" cy="18.2" r="1.9" fill="#fff"/><path d="M12 6.1V8.8M9.3 13.8L6.8 16.8M14.7 13.8L17.2 16.8" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  Pemetaan_Karier: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7.2" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" fill="#fff"/><path d="M12 2.8V5.5M12 18.5V21.2M2.8 12H5.5M18.5 12H21.2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  Pencarian_Profil_RAG: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M5 4.5H13.5L16.5 7.5V19.5H5V4.5Z" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 9H13M8 12.2H11.5" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="16.2" cy="16.2" r="3.2" fill="#1f2430" stroke="#fff" stroke-width="1.8"/><path d="M18.6 18.6L21 21" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  Analis_Pasar_Gaji: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><rect x="4" y="12.5" width="4" height="7.5" rx="1" fill="rgba(255,255,255,0.28)" stroke="#fff" stroke-width="1.6"/><rect x="10" y="7.5" width="4" height="12.5" rx="1" fill="rgba(255,255,255,0.42)" stroke="#fff" stroke-width="1.6"/><rect x="16" y="4" width="4" height="16" rx="1" fill="#fff"/><path d="M3 20H21" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  Analis_Dampak_AI: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M4 17.5A8 8 0 0 1 20 17.5" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M12 17.5L16.4 10.6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.5" r="2" fill="#fff"/><path d="M7.2 12.8L8.6 14M12 9.5V11.3" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  Validasi_Data: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="M12 3.2L19 6.2V11.8C19 16.3 15.9 19.6 12 21C8.1 19.6 5 16.3 5 11.8V6.2L12 3.2Z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.8 12.1L11.1 14.4L15.4 9.7" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  Penyusun_Strategi: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><rect x="3.8" y="5.5" width="16.4" height="14.7" rx="2.2" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.8"/><path d="M3.8 10H20.2M8 3.5V7M16 3.5V7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M8.5 14.8L10.8 17L15.6 12.7" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

const ROSTER_META = [
  { id: "Koordinator", short: "Koordinator", role: "Pengarah Alur", color: "#8b2b2c", init: "KO" },
  { id: "Pemetaan_Karier", short: "Pemetaan", role: "Karier & Skill", color: "#14161d", init: "PK" },
  { id: "Pencarian_Profil_RAG", short: "Pencari Profil", role: "Profil Acuan", color: "#33435d", init: "PR" },
  { id: "Analis_Pasar_Gaji", short: "Analis Gaji", role: "Kisaran Gaji", color: "#1f2430", init: "AG" },
  { id: "Analis_Dampak_AI", short: "Alat AI", role: "Pemakaian AI", color: "#33435d", init: "AI" },
  { id: "Validasi_Data", short: "Pemeriksa Data", role: "Cek Kesesuaian", color: "#58667d", init: "PD" },
  { id: "Penyusun_Strategi", short: "Rencana", role: "Jadwal Mingguan", color: "#14161d", init: "PR" },
];

const PANEL_TITLES = {
  dashboard: "Ringkasan Studio",
  tasks: "Daftar Rencana",
  calendar: "Kalender Belajar",
  tokens: "Riwayat Analisis",
  crews: "Tim Asisten",
  gateways: "Sumber Data",
  inspector: "Detail Asisten & Sumber",
  objects: "Ruang & Objek",
  catalog: "Daftar Karier & Skill",
  decisions: "Catatan Keputusan",
};
const WORKERS = [
  "Pemetaan_Karier",
  "Pencarian_Profil_RAG",
  "Analis_Pasar_Gaji",
  "Analis_Dampak_AI",
  "Validasi_Data",
  "Penyusun_Strategi",
];
const SEARCH_LABELS = {
  awal: "Pencarian awal",
  durasi: "Penyesuaian waktu",
  jenjang: "Penyesuaian jenjang pemula",
  mutu: "Cari ulang profil sesuai",
};
const STATUS_TEXT = {
  idle: "Siaga",
  assigned: "Ditugasi",
  running: "Aktif",
  revising: "Menyesuaikan",
  waiting: "Menunggu",
  done: "Selesai",
  blocked: "Perhatian",
  error: "Galat",
};

function toLocalISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const state = {
  viewMode: "3d",
  controlMode: "watcher",
  activeNav: "",
  drawerOpen: false,
  taskFilter: "all",
  selectedTaskId: null,
  expandedTaskId: null,
  selectedEntityId: null,
  paused: false,
  running: false,
  calendarMode: "weekly",
  calendarStartDate: toLocalISODate(new Date()),
  studyDays: new Set([1, 3, 5]),
  selectedCalSession: null,

  snapshot: null,
  skillCatalog: [],
  roleCatalog: [],
  agentStates: Object.fromEntries(CREW_ORDER.map((id) => [id, { status: "idle", detail: "Siaga" }])),
  gatewayStates: {},
  gatewayOverlay: {},
  revisionActive: false,
  liveDecisions: [],
  liveBudget: null,
  handoffs: [],
  currentProfil: null,
  lightsOn: true,
  nearId: null,
  feedOpen: true,
  catalogQuery: "",
  calendarTaskId: null,
  keysHeld: new Set(),
};

function freshAgentStates(detail = "Siaga") {
  return Object.fromEntries(CREW_ORDER.map((id) => [id, { status: "idle", detail }]));
}

function fmtMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "";
  if (ms < 1) return "< 1 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")} dtk`;
}

function fmtRupiah(nominal) {
  const n = Math.round(Number(nominal) || 0);
  if (!n) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

// Hambatan nyata dari kode `alasan` + angka yang dikirim node_end (alur.py). null = tidak terhambat.
function describeBlocker(agent, alasan, info = {}) {
  if (agent === "Pemetaan_Karier") {
    if (alasan === "tidak_didukung") {
      return { tone: "err", kind: "katalog", title: "Target belum tersedia di daftar",
        detail: info.catatan || "Daftar karier dan skill belum memuat pilihan ini." };
    }
    if (alasan === "sudah_dikuasai") {
      return { tone: "err", kind: "katalog", title: "Semua skill utama sudah dikuasai",
        detail: info.catatan || "Semua skill utama pada karier ini sudah ada di profilmu." };
    }
    if (alasan === "bukti_lemah") {
      return { tone: "warn", kind: "katalog", title: "Selisih pilihan skill cukup tipis", detail: info.catatan || "" };
    }
  }
  if (agent === "Pencarian_Profil_RAG") {
    if (alasan === "kosong") {
      return { tone: "err", kind: "waktu", title: "Belum ada profil yang cocok",
        detail: `${info.jumlah_kandidat ?? 0} kandidat, ${info.jumlah_muat ?? 0} sesuai dalam ${info.batas ?? "-"} jam.` };
    }
    if (info.cadangan) {
      return { tone: "warn", kind: "llm", title: "Beralih ke pencocokan cadangan", detail: "Rekomendasi tetap diambil dari data asli." };
    }
  }
  if (agent === "Analis_Pasar_Gaji") {
    if (alasan === "jenjang_tinggi") {
      return { tone: "warn", kind: "mutu", title: `Disesuaikan: profil ${info.senioritas || "Menengah"} (${info.jam}j > ${info.batas}j)`,
        detail: "Koordinator mengarahkan ulang ke profil jenjang pemula yang lebih sesuai." };
    }
  }
  if (agent === "Validasi_Data") {
    if (alasan === "tidak_valid") {
      return { tone: "err", kind: "mutu", title: "Detail profil belum sesuai data asli",
        detail: `Perlu dicek: ${(info.gagal || []).join(", ") || "-"}.` };
    }
  }
  if (agent === "Penyusun_Strategi") {
    const anggaran = `${info.jam} jam x ${info.minggu} minggu = ${info.batas} jam`;
    if (alasan === "terlalu_panjang") {
      return { tone: "warn", kind: "waktu", need: info.total_jam,
        title: `Terhambat: ${info.total_jam} jam > kuota ${info.batas} jam`,
        detail: `Estimasi persiapan melebihi kuota waktu (${anggaran}).` };
    }
    if (alasan === "tidak_ada_yang_muat") {
      return { tone: "err", kind: "waktu", need: info.terpendek ?? info.total_jam,
        title: "Terhambat: kuota waktu belum mencukupi",
        detail: info.terpendek ? `Persiapan terpendek ${info.terpendek} jam, kuota ${anggaran}.` : `Kuota ${anggaran}.` };
    }
    if (alasan === "kosong") {
      return { tone: "err", kind: "waktu", title: "Tidak ada profil untuk dijadwalkan", detail: `Kuota ${anggaran}.` };
    }
  }
  return null;
}

function handoffEntry(ev) {
  return {
    nomor: ev.nomor, from: ev.from, to: ev.to, perintah: ev.perintah, label: ev.label,
    keterangan: ev.keterangan, kind: ev.kind,
  };
}

// Reducer murni: terapkan satu event alur ke `target` (dipakai saat live dan saat memutar ulang trace tersimpan).
function applyFlowEvent(target, ev) {
  const agents = target.agentStates;
  if (ev.type === "dispatch") {
    target.decisions.push({
      nomor: ev.nomor, laporan: ev.laporan, ke: ev.to, perintah: ev.perintah, alasan: ev.keterangan, anggaran: ev.anggaran,
    });
    target.budget = ev.anggaran || target.budget;
    target.handoffs.push(handoffEntry(ev));
    if (ev.to === "selesai") {
      agents.Koordinator = { status: "done", detail: "Hasil dikirim", step: ev.langkah };
    } else {
      agents.Koordinator = { status: "waiting", detail: `Menunggu laporan ${AGENT_LABELS[ev.to]}`, step: ev.langkah };
      const prev = agents[ev.to] || {};
      agents[ev.to] = { ...prev, status: "assigned", detail: `Tugas: ${ev.label}`, step: ev.langkah, task: ev.label };
    }
  } else if (ev.type === "node_start") {
    const prev = agents[ev.agent] || {};
    agents[ev.agent] = {
      status: ev.revisi ? "revising" : "running",
      detail: ev.label || "Bekerja",
      step: prev.step,
      task: prev.task || ev.label,
      timing: ev,
      blocker: null,
    };
  } else if (ev.type === "node_end") {
    const prev = agents[ev.agent] || {};
    if (ev.agent === "Koordinator") {
      agents.Koordinator = { ...prev, lastMs: ev.duration_ms };
      return;
    }
    const blocker = describeBlocker(ev.agent, ev.alasan, ev.info || {});
    agents[ev.agent] = {
      ...prev,
      status: blocker ? "blocked" : "done",
      detail: ev.summary || "Selesai",
      durationMs: ev.duration_ms,
      alasan: ev.alasan,
      blocker,
    };
  } else if (ev.type === "gateway_call") {
    if (ev.gateway === "gw-qwen-llama") {
      if (ev.status === "fallback") {
        target.gatewayOverlay[ev.gateway] = { status: "fallback", status_label: "Cadangan aktif", detail: "Pencocokan cadangan sedang dipakai." };
      } else if (ev.status === "ok") {
        delete target.gatewayOverlay[ev.gateway];
      }
    }
  }
}

function emptyFlowTarget() {
  return { agentStates: freshAgentStates(), decisions: [], budget: null, handoffs: [], gatewayOverlay: {} };
}

const replayCache = new Map();
// Putar ulang trace tugas tersimpan (tanpa animasi) untuk tahu agen mana yang terhambat di akhir.
function replayTask(task) {
  if (!task) return emptyFlowTarget();
  const key = `${task.id}:${task.updated_at}`;
  if (replayCache.has(key)) return replayCache.get(key);
  const target = emptyFlowTarget();
  for (const ev of task.trace || []) applyFlowEvent(target, ev);
  if (task.status === "error") {
    const lastStart = [...(task.trace || [])].reverse().find((e) => e.type === "node_start");
    const agent = lastStart?.agent || "Koordinator";
    target.agentStates[agent] = {
      ...(target.agentStates[agent] || {}),
      status: "error",
      blocker: { tone: "err", kind: "error", title: "Galat saat menjalankan alur", detail: task.error || "" },
    };
    if (agent === "Pencarian_Profil_RAG") {
      target.gatewayOverlay["gw-qwen-llama"] = { status: "error", status_label: "Perlu dicek", detail: task.error || "" };
    }
  }
  replayCache.set(key, target);
  return target;
}

function taskStats(task) {
  const trace = task.trace || [];
  const totalMs = trace.filter((e) => e.type === "node_end").reduce((sum, e) => sum + (e.duration_ms || 0), 0);
  const replay = replayTask(task);
  const blocked = WORKERS.filter((id) => replay.agentStates[id]?.blocker);
  return { totalMs, replay, blocked };
}

let office3d = null;
let office2d = null;

// DOM refs
const sidebar = document.querySelector("#office-sidebar");
const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
const mobileMenuBtn = document.querySelector("#mobile-menu-btn");
const closeSidebarBtn = document.querySelector("#close-sidebar-btn");
const navButtons = Array.from(document.querySelectorAll(".sidebar-nav .nav-item"));
const rosterListEl = document.querySelector("#sidebar-roster-list");

const stage3dHost = document.querySelector("#stage-3d");
const stage2dHost = document.querySelector("#stage-2d");
const btnModeWatcher = document.querySelector("#btn-mode-watcher");
const btnModeCeo = document.querySelector("#btn-mode-ceo");
const btnView3d = document.querySelector("#btn-view-3d");
const btnView2d = document.querySelector("#btn-view-2d");
const btnPause = document.querySelector("#btn-pause-motion");
const btnReset = document.querySelector("#btn-reset-view");
const hoverReadout = document.querySelector("#hover-readout");

const hudTitle = document.querySelector("#hud-mission-title");
const hudSub = document.querySelector("#hud-mission-sub");
const hudActivityBtn = document.querySelector("#hud-activity-btn");
const hudStepCount = document.querySelector("#hud-step-count");
const hudAiDot = document.querySelector("#hud-ai-dot");
const hudTokenText = document.querySelector("#hud-token-text");
const hudTokenBtn = document.querySelector("#hud-token-btn");
const hudQuickDemo = document.querySelector("#hud-quick-demo");
const hudAutoSimBtn = document.querySelector("#hud-auto-sim-btn");
const hudStopSimBtn = document.querySelector("#hud-stop-sim-btn");
const simLiveCard = document.querySelector("#sim-live-card");
const simLiveBadge = document.querySelector("#sim-live-badge");
const simLivePersona = document.querySelector("#sim-live-persona");
const simLiveQuote = document.querySelector("#sim-live-quote");
const simLiveLoops = document.querySelector("#sim-live-loops");
const simLiveLog = document.querySelector("#sim-live-log");
const simCardStopBtn = document.querySelector("#sim-card-stop-btn");
const simCardCloseBtn = document.querySelector("#sim-card-close-btn");
const simDialog = document.querySelector("#sim-dialog");
const simForm = document.querySelector("#sim-form");
const closeSimDialogBtn = document.querySelector("#close-sim-dialog-btn");
const cancelSimBtn = document.querySelector("#cancel-sim-btn");
const simPersonaWrap = document.querySelector("#sim-persona-wrap");
const simPersonaSelect = document.querySelector("#sim-persona-select");
const simPersonaHint = document.querySelector("#sim-persona-hint");
const simCountWrap = document.querySelector("#sim-count-wrap");
const simCountInput = document.querySelector("#sim-count-input");
const simLlmToggle = document.querySelector("#sim-llm-toggle");
const simFormError = document.querySelector("#sim-form-error");
const startSimBtn = document.querySelector("#start-sim-btn");
const simState = { running: false, abortCtrl: null, personas: [], loops: {} };
const streamPill = document.querySelector("#stream-pill");
const streamDot = document.querySelector("#stream-dot");
const streamText = document.querySelector("#stream-text");
const streamRetryBtn = document.querySelector("#stream-retry-btn");
const clockTimeEl = document.querySelector("#office-clock-time");
const quickMissionForm = document.querySelector("#quick-mission-form");
const quickMissionInput = document.querySelector("#quick-mission-input");
const quickSubmitBtn = document.querySelector("#quick-submit-btn");
const quickOptionsBtn = document.querySelector("#quick-options-btn");

const drawerEl = document.querySelector("#console-drawer");
const drawerTitle = document.querySelector("#drawer-title");
const closeDrawerBtn = document.querySelector("#close-drawer-btn");
const catalogMeta = document.querySelector("#catalog-meta");
const consoleError = document.querySelector("#console-error");
const announcer = document.querySelector("#live-announcer");

const missionDialog = document.querySelector("#mission-dialog");
const missionForm = document.querySelector("#mission-form");
const openMissionBtn = document.querySelector("#open-mission-btn");
const mobileMissionBtn = document.querySelector("#mobile-mission-btn");
const closeDialogBtn = document.querySelector("#close-dialog-btn");
const saveQueueBtn = document.querySelector("#btn-save-queue");
const missionChips = document.querySelector("#mission-chips");
const missionHint = document.querySelector("#mission-target-hint");
const missionFormError = document.querySelector("#mission-form-error");
const handoffList = document.querySelector("#handoff-list");
const feedToggle = document.querySelector("#feed-toggle");
const interactPrompt = document.querySelector("#interact-prompt");
const interactPromptText = document.querySelector("#interact-prompt-text");
const taskDialog = document.querySelector("#task-dialog");
const taskDialogTitle = document.querySelector("#task-dialog-title");
const taskDialogMeta = document.querySelector("#task-dialog-meta");
const taskDialogBody = document.querySelector("#task-dialog-body");
const hudCost = document.querySelector(".hud-cost");

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function safeCourseLink(title, _url) {
  return el("strong", title);
}

function announce(msg) {
  announcer.textContent = msg;
}

function formatNetworkError(err) {
  if (window.location.protocol === "file:") {
    return "Halaman dibuka langsung dari file. Jalankan app.py lalu buka http://127.0.0.1:8765/office.";
  }
  const msg = String(err?.message || "");
  if (/failed to fetch|networkerror|load failed|fetch/i.test(msg)) {
    return "Server lokal tidak dapat dihubungi. Pastikan app.py berjalan di port 8765, lalu klik Coba Lagi.";
  }
  return msg || "Terjadi kesalahan jaringan.";
}

function isNetworkFailure(err) {
  return window.location.protocol === "file:" || /failed to fetch|networkerror|load failed/i.test(String(err?.message || ""));
}

function setError(msg = "", showRetry = false) {
  consoleError.textContent = msg;
  consoleError.hidden = !msg;
  if (msg) {
    streamPill.hidden = false;
    streamDot.dataset.state = "error";
    streamText.textContent = msg;
    streamRetryBtn.hidden = !showRetry;
  } else {
    streamRetryBtn.hidden = true;
  }
}

function updateClock() {
  const now = new Date();
  const datePart = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  clockTimeEl.textContent = `${datePart} · ${timePart}`;
}

function setSidebarMobileOpen(open) {
  sidebar.dataset.open = open ? "true" : "false";
  sidebarBackdrop.hidden = !open;
  mobileMenuBtn.setAttribute("aria-expanded", String(open));
}

function openDrawerPanel(panelKey) {
  state.activeNav = panelKey === "inspector" ? state.activeNav : panelKey;
  state.drawerOpen = true;
  drawerEl.hidden = false;
  drawerTitle.textContent = PANEL_TITLES[panelKey] || "Panel";
  const cat = state.snapshot?.catalog;
  if (panelKey !== "inspector" && cat && catalogMeta) {
    catalogMeta.textContent = `${cat.total_courses} profil praktisi · ${cat.total_skills} skill · ${cat.total_roles} karier`;
  }

  for (const btn of navButtons) {
    const isCurr = btn.dataset.nav === state.activeNav;
    if (isCurr) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }

  for (const p of document.querySelectorAll(".drawer-panel")) {
    p.hidden = p.id !== `panel-${panelKey}`;
  }
  setSidebarMobileOpen(false);
}

function closeDrawer() {
  state.drawerOpen = false;
  drawerEl.hidden = true;
  state.activeNav = "";
  state.selectedEntityId = null;
  office3d?.setSelected(null);
  office2d?.setSelected(null);
  for (const btn of navButtons) {
    btn.removeAttribute("aria-current");
  }
}

function selectedTask() {
  const tasks = state.snapshot?.tasks || [];
  return tasks.find((t) => t.id === state.selectedTaskId) || tasks[0] || null;
}

function mergedGatewayStates() {
  const merged = {};
  for (const [id, gw] of Object.entries(state.gatewayStates)) {
    merged[id] = state.gatewayOverlay[id] ? { ...gw, ...state.gatewayOverlay[id] } : gw;
  }
  return merged;
}

// Saat tidak ada alur berjalan, kantor menampilkan keadaan akhir tugas yang dipilih (dari trace aslinya).
function restoreFromSelectedTask() {
  if (state.running) return;
  const replay = replayTask(selectedTask());
  state.agentStates = structuredClone(replay.agentStates);
  state.gatewayOverlay = { ...replay.gatewayOverlay };
  state.handoffs = [...replay.handoffs];
  renderHandoffFeed();
}

function missionInfo() {
  if (state.running && state.currentProfil) {
    const active = CREW_ORDER.find((id) => ["running", "revising"].includes(state.agentStates[id]?.status));
    return {
      status: "BERJALAN",
      title: state.currentProfil.target,
      sub: active ? `${AGENT_LABELS[active]}: ${state.agentStates[active].detail}` : "Koordinator membagi tugas",
      tone: "ok",
    };
  }
  const task = selectedTask();
  if (!task) return null;
  const [label, tone] = taskStatusBadge(task.status);
  const blocked = WORKERS.find((id) => state.agentStates[id]?.blocker);
  return {
    status: label.toUpperCase(),
    title: task.profil.target,
    sub: task.result?.kursus?.[0]
      ? `${task.result.kursus[0].judul} (${task.result.total_jam} jam)`
      : blocked ? state.agentStates[blocked].blocker.title : task.error || "Menunggu eksekusi",
    tone: tone === "err" ? "err" : tone === "warn" ? "warn" : "ok",
  };
}

function syncStageState() {
  const tasks = state.snapshot?.tasks || [];
  const latestDone = tasks.find((t) => t.result?.jadwal?.length);
  const activeTask = tasks.find((t) => t.id === state.selectedTaskId) || latestDone;
  const decisions = state.running ? state.liveDecisions : (activeTask?.result?.keputusan || tasks[0]?.result?.keputusan || []);
  const payload = {
    agentStates: state.agentStates,
    gatewayStates: mergedGatewayStates(),
    activeCourse: activeTask?.result?.kursus?.[0] || null,
    schedule: activeTask?.result?.jadwal || [],
    revisionActive: state.revisionActive,
    llmBypassed: !(state.snapshot?.config?.llm_enabled ?? true),
    decisions,
    budget: state.running ? state.liveBudget : (decisions[decisions.length - 1]?.anggaran || null),
  };
  office3d?.updateState(payload);
  office2d?.updateState(payload);
  const info = missionInfo();
  office3d?.setMission(info);
  office2d?.setMission(info);
}

function spawnStagePacket(fromId, toId, variant, options) {
  office3d?.spawnPacket(fromId, toId, variant, options);
  office2d?.spawnPacket(fromId, toId, variant, options);
}

function stageHandoff(fromId, toId, text, kind) {
  office3d?.handoff(fromId, toId, text, kind);
  office2d?.handoff(fromId, toId, text, kind);
}

function stageDispatch(toId, label, kind) {
  office3d?.dispatch(toId, label, kind);
  office2d?.dispatch(toId, label, kind);
}

function setControlMode(mode) {
  state.controlMode = mode;
  const isCeo = mode === "ceo";
  btnModeWatcher.setAttribute("aria-pressed", String(!isCeo));
  btnModeCeo.setAttribute("aria-pressed", String(isCeo));
  office3d?.setControlMode(mode);
  office2d?.setControlMode(mode);
  if (!isCeo) setNearObject(null);
  hoverReadout.textContent = isCeo
    ? "Mode Jelajah: klik lantai untuk berjalan atau gunakan WASD / tombol panah, lalu tekan E di dekat objek."
    : "Mode Pantau: seret untuk putar kamera, lalu klik meja atau papan untuk melihat detail.";
  announce(`Mode ${isCeo ? "Jelajah" : "Pantau"} aktif.`);
}

function setViewMode(mode) {
  if (state.viewMode === mode) return;
  if (mode === "2d" && office3d) {
    const p = office3d.getCeoPosition();
    office2d?.setCeoPosition(p.x, p.z);
  } else if (mode === "3d" && office2d) {
    const p = office2d.getCeoPosition();
    office3d?.setCeoPosition(p.x, p.z);
  }
  state.viewMode = mode;
  const is3d = mode === "3d";
  stage3dHost.hidden = !is3d;
  stage2dHost.hidden = is3d;
  btnView3d.setAttribute("aria-pressed", String(is3d));
  btnView2d.setAttribute("aria-pressed", String(!is3d));
  office3d?.setActive(is3d);
  office2d?.setActive(!is3d);
  setNearObject(null);
  if (is3d) office3d?.resize();
  else office2d?.resize();
  announce(`Tampilan ${mode.toUpperCase()} aktif.`);
}

function initRenderers() {
  const handlers = {
    onSelect: (id) => interactWith(id),
    onHover: (id) => {
      if (!id) {
        hoverReadout.textContent = state.controlMode === "ceo"
          ? "Mode Jelajah: klik lantai untuk berjalan atau gunakan WASD / tombol panah, lalu tekan E di dekat objek."
          : "Mode Pantau: seret untuk putar kamera, lalu klik meja atau papan untuk melihat detail.";
        return;
      }
      hoverReadout.textContent = entityHint(id);
    },
    onProximity: (id, source) => {
      if (source !== state.viewMode) return;
      setNearObject(id);
    },
    onWalk: (pt) => {
      if (state.viewMode === "3d") office2d?.setCeoPosition(pt.x, pt.z);
      else office3d?.setCeoPosition(pt.x, pt.z);
    },
  };

  office3d = new Office3D(stage3dHost, handlers);
  office2d = new Office2D(stage2dHost, handlers);
  office3d.setActive(true);
  office2d.setActive(false);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    state.paused = true;
    btnPause.setAttribute("aria-pressed", "true");
    btnPause.textContent = "Lanjut";
    office3d.setPaused(true);
    office2d.setPaused(true);
  }

  window.addEventListener("resize", () => {
    office3d?.resize();
    office2d?.resize();
  });
}

function entityHint(id) {
  const crew = state.snapshot?.crews?.find((c) => c.id === id);
  if (crew) {
    const live = state.agentStates[id];
    return live?.blocker ? `${crew.name}: ${live.blocker.title}` : `${crew.name}: ${crew.role}`;
  }
  const gw = mergedGatewayStates()[id];
  if (gw) return `${gw.name}: ${gw.status_label}`;
  const obj = findObject(id);
  if (obj) return obj.hint ? `${obj.label}: ${obj.hint}` : `${obj.label}: sentuh untuk menggoyangkan.`;
  return id;
}

function setNearObject(id) {
  state.nearId = id;
  if (!id || state.controlMode !== "ceo") {
    interactPrompt.hidden = true;
    return;
  }
  interactPromptText.textContent = entityHint(id);
  interactPrompt.hidden = false;
}

function button(text, onClick, className = "secondary-btn") {
  const b = el("button", text, className);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

// Satu pintu untuk klik di kantor 3D/2D, tombol E di mode CEO, dan daftar Objek Kantor.
function interactWith(id) {
  const obj = findObject(id);
  if (!obj) {
    office3d?.setSelected(id);
    office2d?.setSelected(id);
    openInspector(id);
    return;
  }
  office3d?.poke(id);
  office2d?.poke(id);
  if (obj.action === "decisions") {
    renderDecisionsPanel();
    openDrawerPanel("decisions");
  } else if (obj.action === "calendar") {
    openDrawerPanel("calendar");
  } else if (obj.action === "tasks") {
    openDrawerPanel("tasks");
  } else if (obj.action === "mission") {
    openMissionDialog();
  } else if (obj.action === "catalog") {
    renderCatalogPanel();
    openDrawerPanel("catalog");
  } else if (obj.action === "lights") {
    setLights(!state.lightsOn);
  } else if (obj.action === "plant") {
    hoverReadout.textContent = "Tanaman bergoyang. Tim tetap fokus menyusun rencanamu.";
  }
}

function setLights(on) {
  state.lightsOn = on;
  office3d?.setLights(on);
  office2d?.setLights(on);
  announce(on ? "Lampu kantor dinyalakan." : "Lampu kantor diredupkan.");
}

function profilForRerun() {
  if (state.running) return null;
  return state.currentProfil || selectedTask()?.profil || null;
}

function rerunWith(profil) {
  if (!profil || state.running) return;
  closeTaskDialog();
  runOfficeStream({ ...profil, skill: profil.skill || [] });
}

// Tombol intervensi langsung untuk agen yang terhambat, dihitung dari angka asli hambatannya.
function buildInterventions(agentId, blocker) {
  const box = el("div", "", "intervene-box");
  box.append(el("div", "Penyesuaian Cepat", "row-title"));
  const profil = profilForRerun();
  const actions = el("div", "", "inline-actions");
  const maksRevisi = state.snapshot?.config?.maks_revisi ?? 1;
  const llmEnabled = state.snapshot?.config?.llm_enabled ?? true;

  if (blocker.kind === "waktu" && profil && blocker.need) {
    const weeks = Math.ceil(blocker.need / profil.jam);
    if (weeks > profil.minggu && weeks <= 520) {
      actions.append(button(`Jadikan ${weeks} minggu, jalankan ulang`, () => rerunWith({ ...profil, minggu: weeks })));
    }
    const hours = Math.ceil(blocker.need / profil.minggu);
    if (hours > profil.jam && hours <= 168) {
      actions.append(button(`Jadikan ${hours} jam/minggu, jalankan ulang`, () => rerunWith({ ...profil, jam: hours })));
    }
  }
  if (blocker.kind === "waktu" || blocker.kind === "mutu") {
    const seg = el("div", "", "segmented");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "Batas penyesuaian ulang waktu");
    for (const val of [0, 1, 2]) {
      const b = el("button", `${val}x ulang`);
      b.type = "button";
      b.disabled = state.running;
      b.setAttribute("aria-pressed", String(maksRevisi === val));
      b.addEventListener("click", () => updateConfig({ maks_revisi: val }));
      seg.append(b);
    }
    box.append(el("p", "Batas penyesuaian ulang waktu belajar:", "row-sub"), seg);
  }
  if (blocker.kind === "llm" || blocker.kind === "error") {
    actions.append(
      button(llmEnabled ? "Gunakan mode cepat" : "Aktifkan Asisten AI", () => updateConfig({ llm_enabled: !llmEnabled })),
      button("Periksa sumber data", () => checkGateways()),
    );
  }
  if (blocker.kind === "katalog") {
    actions.append(
      button("Buka Daftar Karier & Skill", () => interactWith("obj-catalog-shelf")),
      button("Coba Fokus 1 Skill", () => openMissionDialog({ preferensi: "skill", target: "" })),
    );
  }
  if (profil) {
    actions.append(button("Jalankan ulang rencana ini", () => rerunWith(profil)));
  }
  for (const b of actions.querySelectorAll("button")) b.disabled = state.running;
  box.append(actions);
  return box;
}

function blockerCard(blocker) {
  const card = el("div", "", "blocker-card");
  card.dataset.tone = blocker.tone;
  card.append(el("strong", blocker.title), el("p", blocker.detail || ""));
  return card;
}

function inspectorMeta(rows) {
  const dl = el("dl", "", "inspector-meta");
  for (const [k, v] of rows) {
    const row = el("div");
    row.append(el("dt", k), el("dd", v));
    dl.append(row);
  }
  return dl;
}

function openInspector(id) {
  state.selectedEntityId = id;
  office3d?.setSelected(id);
  office2d?.setSelected(id);

  const crew = state.snapshot?.crews?.find((c) => c.id === id);
  const gw = mergedGatewayStates()[id];
  if (!crew && !gw) return;

  const panel = document.querySelector("#panel-inspector");
  panel.replaceChildren();
  const card = el("div", "", "inspector-card");

  if (crew) {
    const live = state.agentStates[crew.id] || { status: "idle", detail: "Siaga" };
    const meta = ROSTER_META.find((m) => m.id === crew.id);
    const task = selectedTask();
    const timerText = agentTimerText(live);
    const missionTarget = state.running && state.currentProfil ? state.currentProfil.target : task ? task.profil.target : "Belum ada";
    const statusLabel = STATUS_TEXT[live.status] || live.status;
    const tone = live.blocker ? (live.blocker.tone === "err" ? "err" : "warn") : live.status === "idle" ? "muted" : "ok";

    // 1. Header identitas agen (ikon peran + nama + status pill)
    const head = el("div", "", "inspector-hero");
    const iconBox = el("span", "", "inspector-avatar");
    iconBox.setAttribute("aria-hidden", "true");
    iconBox.style.background = meta?.color || "#14161d";
    if (AGENT_ICONS[crew.id]) {
      iconBox.innerHTML = AGENT_ICONS[crew.id];
    } else {
      iconBox.textContent = meta?.init || crew.name.slice(0, 2).toUpperCase();
    }
    const idText = el("div", "", "inspector-id-text");
    idText.append(
      el("div", crew.name, "inspector-title"),
      el("div", `${crew.role} · ${crew.station}`, "inspector-role"),
    );
    const st = el("span", statusLabel, "inspector-status-pill");
    st.dataset.tone = tone;
    head.append(iconBox, idText, st);
    card.append(head);

    // 2. Ringkasan peran singkat
    if (crew.description) {
      card.append(el("p", crew.description, "inspector-desc"));
    }

    if (live.blocker) card.append(blockerCard(live.blocker));

    // 3. Ringkasan 3 metrik ringkas (sejajar, tanpa baris kosong "-")
    const kpiStrip = el("div", "", "inspector-kpi-strip");
    const kpis = [
      ["Target aktif", missionTarget],
      ["Langkah", live.step ? `#${live.step}` : (live.status === "idle" ? "Siaga" : "Aktif")],
      ["Durasi", timerText || (live.status === "done" ? "Tuntas" : "Siaga")],
    ];
    for (const [k, v] of kpis) {
      const cell = el("div", "", "inspector-kpi-cell");
      cell.append(el("span", k, "inspector-kpi-label"), el("strong", v, "inspector-kpi-val"));
      kpiStrip.append(cell);
    }
    card.append(kpiStrip);

    // 4. Rincian status tanpa duplikasi teks
    const taskTxt = generalizeText(live.task || live.detail || "Siaga");
    const reportTxt = generalizeText(live.status === "done" || live.blocker ? (live.detail || "") : "");
    const sourceLabels = {
      "gw-catalog-csv": "Data Karier",
      "gw-faiss-bge": "Pencari Cepat",
      "gw-qwen-llama": "Asisten AI",
    };
    const readableSources = crew.gateways.length
      ? crew.gateways.map((gid) => sourceLabels[gid] || gid).join(", ")
      : "Alur tim";
    const detailRows = [["Status tugas", taskTxt]];
    if (reportTxt && reportTxt !== taskTxt) {
      detailRows.push(["Laporan terakhir", reportTxt]);
    }
    detailRows.push(["Sumber data", readableSources]);
    card.append(inspectorMeta(detailRows));

    // 5. Hierarki aksi jelas: Buka Rincian Rencana (utama) & Fokus Kamera (sekunder)
    const actions = el("div", "", "inspector-actions");
    if (task) {
      const openBtn = button("Buka Rincian Rencana", () => openTaskDialog(task.id));
      openBtn.className = "primary-cta inspector-action-primary";
      actions.append(openBtn);
    }
    const focusBtn = button("Fokus Kamera", () => {
      office3d?.focusEntity(crew.id);
      office2d?.focusEntity(crew.id);
    });
    focusBtn.className = "secondary-btn inspector-action-secondary";
    actions.append(focusBtn);
    card.append(actions);

    if (live.blocker) card.append(buildInterventions(crew.id, live.blocker));
  } else {
    const sourceLabels = {
      "gw-catalog-csv": "Data Karier",
      "gw-faiss-bge": "Pencari Cepat",
      "gw-qwen-llama": "Asisten AI",
    };
    const head = el("div", "", "inspector-hero");
    const idText = el("div", "", "inspector-id-text");
    idText.append(
      el("div", sourceLabels[gw.id] || gw.name, "inspector-title"),
      el("div", gw.kind, "inspector-role"),
    );
    const tone = gw.status === "ready" ? "ok" : gw.status === "missing" || gw.status === "error" ? "err"
      : gw.status === "bypassed" ? "muted" : "warn";
    const st = el("span", gw.status_label, "inspector-status-pill");
    st.dataset.tone = tone;
    head.append(idText, st);
    card.append(head, el("p", gw.detail, "inspector-desc"));
    if (state.gatewayOverlay[id]) {
      card.append(blockerCard({
        tone: gw.status === "error" ? "err" : "warn",
        title: gw.status === "error" ? "Sumber data sedang bermasalah" : "Beralih ke pencocokan cadangan",
        detail: "Rekomendasi tetap aman diambil dari data utama.",
      }));
    }
    const kpiStrip = el("div", "", "inspector-kpi-strip inspector-kpi-two");
    for (const [k, v] of [["Waktu cek", `${gw.latency_ms} ms`], ["Dipakai oleh", `${gw.agents.length} asisten`]]) {
      const cell = el("div", "", "inspector-kpi-cell");
      cell.append(el("span", k, "inspector-kpi-label"), el("strong", v, "inspector-kpi-val"));
      kpiStrip.append(cell);
    }
    card.append(kpiStrip);
    card.append(inspectorMeta([["Tim pemakai", gw.agents.map((aid) => AGENT_LABELS[aid] || aid).join(", ")]]));

    const actions = el("div", "", "inspector-actions");
    const checkBtn = button("Periksa Sumber", () => checkGateways());
    checkBtn.className = "primary-cta inspector-action-primary";
    const openGwBtn = button("Semua Sumber Data", () => openDrawerPanel("gateways"));
    openGwBtn.className = "secondary-btn inspector-action-secondary";
    actions.append(checkBtn, openGwBtn);
    if (id === "gw-qwen-llama") {
      const llmEnabled = state.snapshot?.config?.llm_enabled ?? true;
      const toggleBtn = button(llmEnabled ? "Mode Cepat" : "Aktifkan AI", () => updateConfig({ llm_enabled: !llmEnabled }));
      toggleBtn.className = "secondary-btn inspector-action-secondary";
      actions.append(toggleBtn);
    }
    for (const b of actions.querySelectorAll("button")) b.disabled = state.running && b.textContent.includes("AI");
    card.append(actions);
  }

  panel.append(card);
  openDrawerPanel("inspector");
  drawerTitle.textContent = crew ? "Detail Asisten" : "Detail Sumber Data";
  if (catalogMeta) {
    catalogMeta.textContent = crew
      ? "Peran aktif & alur kerja tim"
      : "Status dan kesiapan sumber data";
  }
}

function agentTimerText(live) {
  if (!live) return "";
  if (live.timing && (live.status === "running" || live.status === "revising")) {
    const ms = live.timing._endMs ?? (performance.now() - (live.timing._recvAt || performance.now()));
    return fmtMs(ms);
  }
  if (live.durationMs !== undefined) return fmtMs(live.durationMs);
  return "";
}

function renderHandoffFeed() {
  handoffList.replaceChildren();
  if (hudStepCount) hudStepCount.textContent = String(state.handoffs.length);
  const items = [...state.handoffs].reverse().slice(0, 6);
  if (!items.length) {
    handoffList.append(el("li", "Belum ada aktivitas kolaborasi. Susun rencana baru untuk melihat tim saling menyerahkan pekerjaan.", "feed-empty"));
    return;
  }
  for (const h of items) {
    const kind = h.to === "selesai" ? "selesai" : h.kind;
    const li = el("li", "", "feed-timeline-item");
    li.dataset.kind = kind;
    const marker = el("span", "", "feed-node-col");
    marker.append(el("span", "", "feed-dot"));
    const body = el("div", "", "feed-body");
    const topRow = el("div", "", "feed-top-row");
    const from = h.from === "__start__" ? "Target Belajar" : AGENT_LABELS[h.from] || h.from;
    const to = h.to === "selesai" ? "Selesai" : AGENT_LABELS[h.to] || h.to;
    const route = h.to === "selesai" ? `${from} → Rencana Siap` : `${from} → ${to}`;
    topRow.append(el("strong", route));
    const badges = el("span", "", "feed-badges");
    if (kind === "ulang") {
      badges.append(el("span", "Revisi", "feed-rev-pill"));
    }
    badges.append(el("span", `#${h.nomor}`, "feed-no"));
    topRow.append(badges);
    body.append(topRow, el("span", generalizeText(h.keterangan), "feed-text"));
    li.append(marker, body);
    handoffList.append(li);
  }
}

function updateHudAndSidebar() {
  const tasks = state.snapshot?.tasks || [];
  const tokens = state.snapshot?.tokens || [];
  const gateways = state.snapshot?.gateways || [];
  const latestTask = tasks.find((t) => t.id === state.selectedTaskId) || tasks[0];

  document.querySelector("#nav-count-tasks").textContent = String(tasks.length);
  document.querySelector("#nav-count-calendar").textContent = `${latestTask?.result?.jadwal?.length || 0}m`;
  document.querySelector("#nav-count-tokens").textContent = `${tokens.length} sesi`;
  document.querySelector("#nav-count-crews").textContent = `${ROSTER_META.length}/${ROSTER_META.length}`;
  document.querySelector("#nav-count-gateways").textContent = String(gateways.length || 3);
  if (hudStepCount) hudStepCount.textContent = String(state.handoffs.length);

  const qwenGw = mergedGatewayStates()["gw-qwen-llama"];
  const aiStatusText = state.running ? "Menyusun..."
    : qwenGw?.status === "bypassed" ? "Mode Cepat"
    : qwenGw?.status === "fallback" ? "Cadangan"
    : qwenGw?.status === "error" || qwenGw?.status === "missing" ? "Perlu Cek"
    : "Siap";
  hudTokenText.textContent = "Asisten AI";
  hudCost.textContent = aiStatusText;
  if (hudAiDot && qwenGw) hudAiDot.dataset.state = qwenGw.status;

  if (latestTask && !state.running) {
    const mode = latestTask.profil.preferensi === "skill" ? "Fokus 1 Skill" : "Jalur Karier";
    hudTitle.textContent = `${latestTask.profil.target} · ${mode}`;
    hudSub.textContent = latestTask.result?.kursus?.[0]
      ? `Profil acuan: ${latestTask.result.kursus[0].judul} · ${fmtRupiah(latestTask.result.kursus[0].gaji_bulanan_idr)}/bln`
      : (latestTask.result?.draft_tujuan || "Siap menyusun rencana kariermu.");
  }

  // LLM footer chip dengan bahasa ramah pengguna
  const llmDot = document.querySelector("#sidebar-llm-dot");
  const llmLbl = document.querySelector("#sidebar-llm-label");
  if (qwenGw) {
    llmDot.dataset.state = qwenGw.status;
    llmLbl.textContent = `Asisten AI · ${aiStatusText}`;
  }

  // Sidebar Tim Asisten AI: status langsung, peran jelas, tanpa kebisingan angka milidetik saat diam
  rosterListEl.replaceChildren();
  for (const agent of ROSTER_META) {
    const live = state.agentStates[agent.id] || { status: "idle", detail: "Siaga" };
    const li = el("li");
    const btn = el("button", "", "roster-btn");
    btn.type = "button";
    btn.dataset.status = live.blocker ? "blocked" : live.status;
    const av = el("span", "", "roster-avatar");
    av.setAttribute("aria-hidden", "true");
    av.style.background = agent.color;
    if (AGENT_ICONS[agent.id]) {
      av.innerHTML = AGENT_ICONS[agent.id];
    } else {
      av.textContent = agent.init;
    }
    const info = el("span", "", "roster-info");
    const working = ["running", "revising", "assigned"].includes(live.status);
    const second = live.blocker ? live.blocker.title : working ? live.detail : agent.role;
    const roleEl = el("span", second, "roster-role");
    if (live.blocker) roleEl.dataset.tone = live.blocker.tone;
    info.append(el("span", agent.short, "roster-name"), roleEl);
    const stWrap = el("span", "", "roster-state-wrap");
    const stSpan = el("span", live.blocker ? (live.status === "error" ? "Galat" : "Perhatian") : STATUS_TEXT[live.status] || "Siaga",
      "roster-state");
    stSpan.dataset.tone = live.blocker ? live.blocker.tone : live.status === "revising" ? "warn"
      : ["running", "assigned", "done"].includes(live.status) ? "ok" : "muted";
    const activeTimer = (live.status === "running" || live.status === "revising") ? agentTimerText(live) : "";
    const timerEl = el("span", activeTimer, "roster-timer");
    timerEl.dataset.timerFor = agent.id;
    stWrap.append(stSpan, timerEl);
    btn.setAttribute("aria-label", `${agent.short}: ${stSpan.textContent}. ${second}`);
    btn.append(av, info, stWrap);
    btn.addEventListener("click", () => {
      office3d?.focusEntity(agent.id);
      office2d?.focusEntity(agent.id);
      openInspector(agent.id);
    });
    li.append(btn);
    rosterListEl.append(li);
  }
}

// Data fetching & mutations
async function fetchSnapshot({ preserveError = false } = {}) {
  try {
    const res = await fetch("/api/office/state");
    if (!res.ok) throw new Error("Gagal memuat status Office.");
    const data = await res.json();
    if (!preserveError) {
      streamPill.hidden = true;
      setError("");
    }
    applySnapshot(data);
  } catch (err) {
    setError(formatNetworkError(err), isNetworkFailure(err));
  }
}

function applySnapshot(data) {
  state.snapshot = data;
  state.gatewayStates = Object.fromEntries((data.gateways || []).map((gw) => [gw.id, gw]));
  if (data.tasks?.length && !data.tasks.some((t) => t.id === state.selectedTaskId)) state.selectedTaskId = null;
  const cat = data.catalog_summary;
  if (cat) {
    catalogMeta.textContent = `${cat.total_courses} profil praktisi · ${cat.total_skills} skill · ${cat.total_roles} karier`;
  }
  if (!state.selectedTaskId && data.tasks?.length) {
    const withSchedule = data.tasks.find((t) => t.result?.jadwal?.length);
    state.selectedTaskId = withSchedule ? withSchedule.id : data.tasks[0].id;
  }
  restoreFromSelectedTask();
  syncStageState();
  updateHudAndSidebar();
  renderAllPanels();
}

async function checkGateways() {
  try {
    setError("");
    const res = await fetch("/api/office/gateways/check", { method: "POST" });
    if (!res.ok) throw new Error("Pemeriksaan sumber data gagal.");
    const data = await res.json();
    if (state.snapshot) {
      state.snapshot.gateways = data.gateways;
      state.snapshot.gateway_logs = data.gateway_logs;
      state.snapshot.catalog_summary = data.catalog_summary;
      state.gatewayStates = Object.fromEntries(data.gateways.map((gw) => [gw.id, gw]));
      syncStageState();
      updateHudAndSidebar();
      renderGatewaysPanel();
      if (state.selectedEntityId) openInspector(state.selectedEntityId);
      announce("Status sumber data diperbarui.");
    }
  } catch (err) {
    setError(formatNetworkError(err), isNetworkFailure(err));
  }
}

async function updateConfig(patch) {
  try {
    setError("");
    const res = await fetch("/api/office/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal memperbarui konfigurasi.");
    if (state.snapshot) {
      state.snapshot.config = data.config;
      state.snapshot.gateways = data.gateways;
      state.snapshot.gateway_logs = data.gateway_logs;
      state.gatewayStates = Object.fromEntries(data.gateways.map((gw) => [gw.id, gw]));
      syncStageState();
      updateHudAndSidebar();
      renderCrewsPanel();
      renderGatewaysPanel();
      if (state.selectedEntityId) openInspector(state.selectedEntityId);
      announce("Pengaturan tim diperbarui.");
    }
  } catch (err) {
    setError(formatNetworkError(err), isNetworkFailure(err));
  }
}

async function deleteTask(taskId) {
  try {
    const res = await fetch(`/api/office/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Gagal menghapus tugas.");
    if (state.selectedTaskId === taskId) state.selectedTaskId = null;
    if (state.expandedTaskId === taskId) state.expandedTaskId = null;
    await fetchSnapshot();
  } catch (err) {
    setError(formatNetworkError(err), isNetworkFailure(err));
  }
}

async function runOfficeStream(payload) {
  if (state.running) return;
  state.running = true;
  // Tutup laci dan arahkan kamera ke ruang agen agar perjalanan Koordinator terlihat.
  if (state.drawerOpen) closeDrawer();
  office3d?.focusPreset("crews");
  office2d?.focusPreset("crews");
  state.revisionActive = false;
  hudQuickDemo.disabled = true;
  if (quickSubmitBtn) quickSubmitBtn.disabled = true;
  if (quickMissionInput) quickMissionInput.disabled = true;
  setError("");
  streamRetryBtn.hidden = true;
  streamPill.hidden = false;
  streamDot.dataset.state = "running";
  streamText.textContent = "Koordinator menyiapkan tim asisten belajar...";
  state.liveDecisions = [];
  state.liveBudget = null;
  state.handoffs = [];
  state.gatewayOverlay = {};
  state.activeAgent = null;
  state.currentProfil = payload.task_id
    ? (state.snapshot?.tasks || []).find((t) => t.id === payload.task_id)?.profil || null
    : payload;
  state.agentStates = freshAgentStates("Menunggu");
  renderHandoffFeed();
  syncStageState();
  updateHudAndSidebar();

  try {
    const res = await fetch("/api/office/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || "Gagal memulai penyusunan rencana.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const parseChunk = (chunk) => {
      const line = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (!line) return;
      try {
        enqueueStreamEvent(JSON.parse(line.slice(6)));
      } catch (_err) {
        // Ignore partial or malformed SSE keepalive frames
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const chunk of parts) parseChunk(chunk);
    }
    if (buffer.trim()) parseChunk(buffer);
  } catch (err) {
    const friendly = formatNetworkError(err);
    setError(friendly, isNetworkFailure(err));
  } finally {
    await playbackIdle();
    state.running = false;
    state.revisionActive = false;
    state.currentProfil = null;
    hudQuickDemo.disabled = false;
    if (quickSubmitBtn) quickSubmitBtn.disabled = false;
    if (quickMissionInput) quickMissionInput.disabled = false;
    syncStageState();
    updateHudAndSidebar();
    renderAllPanels();
    if (state.selectedEntityId && state.drawerOpen) openInspector(state.selectedEntityId);
  }
}

async function replayTaskTrace(task) {
  if (!task || state.running || !task.trace?.length) return;
  state.running = true;
  if (state.drawerOpen) closeDrawer();
  closeTaskDialog();
  office3d?.focusPreset("crews");
  office2d?.focusPreset("crews");
  state.revisionActive = false;
  hudQuickDemo.disabled = true;
  if (quickSubmitBtn) quickSubmitBtn.disabled = true;
  if (quickMissionInput) quickMissionInput.disabled = true;
  setError("");
  streamRetryBtn.hidden = true;
  streamPill.hidden = false;
  streamDot.dataset.state = "running";
  streamText.textContent = `Memutar ulang kolaborasi tim untuk ${task.profil?.target || "rencana"}...`;
  state.liveDecisions = [];
  state.liveBudget = null;
  state.handoffs = [];
  state.gatewayOverlay = {};
  state.activeAgent = null;
  state.currentProfil = task.profil || null;
  state.agentStates = freshAgentStates("Menunggu");
  renderHandoffFeed();
  syncStageState();
  updateHudAndSidebar();

  try {
    enqueueStreamEvent({
      type: "run_started",
      task_id: task.id,
      profil: task.profil,
      config: state.snapshot?.config || { maks_revisi: 1, llm_enabled: true },
    });
    for (const ev of task.trace) {
      enqueueStreamEvent({ ...ev });
    }
    enqueueStreamEvent({ type: "run_done", task, snapshot: state.snapshot });
    await playbackIdle();
  } finally {
    state.running = false;
    state.revisionActive = false;
    state.currentProfil = null;
    hudQuickDemo.disabled = false;
    if (quickSubmitBtn) quickSubmitBtn.disabled = false;
    if (quickMissionInput) quickMissionInput.disabled = false;
    syncStageState();
    updateHudAndSidebar();
    renderAllPanels();
  }
}

// Event SSE diputar berurutan dengan jeda singkat: alur aslinya selesai dalam hitungan detik,
// jadi tanpa jeda perjalanan Koordinator ke tiap meja tidak sempat terlihat.
const playback = { queue: [], busy: false, waiters: [] };

// Waktu berjalan asli: dicatat saat event TIBA dari server (bukan saat diputar), lalu diganti
// duration_ms dari backend begitu node_end agen itu tiba.
const openStarts = {};

function enqueueStreamEvent(ev) {
  if (ev.type === "node_start") {
    ev._recvAt = performance.now();
    openStarts[ev.agent] = ev;
  } else if (ev.type === "node_end" && openStarts[ev.agent]) {
    openStarts[ev.agent]._endMs = ev.duration_ms;
    delete openStarts[ev.agent];
  }
  playback.queue.push(ev);
  if (!playback.busy) drainPlayback();
}

async function drainPlayback() {
  playback.busy = true;
  while (playback.queue.length) {
    const ev = playback.queue.shift();
    try {
      handleStreamEvent(ev);
    } catch (err) {
      console.error("Gagal memutar event", ev.type, err);
    }
    const base = PLAYBACK_DELAY[ev.type] || 0;
    const speedFactor = simState.running ? 0.42 : 1;
    const wait = state.paused ? 0 : Math.round((ev.agent === "Koordinator" ? base / 2 : base) * speedFactor);
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  }
  playback.busy = false;
  for (const resolve of playback.waiters.splice(0)) resolve();
}

function playbackIdle() {
  if (!playback.busy && !playback.queue.length) return Promise.resolve();
  return new Promise((resolve) => playback.waiters.push(resolve));
}

function liveTarget() {
  return {
    agentStates: state.agentStates,
    decisions: state.liveDecisions,
    budget: state.liveBudget,
    handoffs: state.handoffs,
    gatewayOverlay: state.gatewayOverlay,
  };
}

function applyLive(ev) {
  const target = liveTarget();
  applyFlowEvent(target, ev);
  state.liveBudget = target.budget;
}

function handleStreamEvent(ev) {
  if (ev.type === "run_started") {
    state.selectedTaskId = ev.task_id;
    state.expandedTaskId = ev.task_id;
    state.currentProfil = ev.profil;
    hudTitle.textContent = `${ev.profil.target} · Berjalan`;
    hudSub.textContent = `${ev.profil.jam} jam/minggu selama ${ev.profil.minggu} minggu`;
    streamText.textContent = `Memproses ${ev.profil.target}...`;
    announce(`Eksekusi dimulai untuk ${ev.profil.target}.`);
    syncStageState();
  } else if (ev.type === "node_start") {
    applyLive(ev);
    state.activeAgent = ev.agent;
    streamDot.dataset.state = ev.revisi ? "revising" : "running";
    streamText.textContent = `${AGENT_LABELS[ev.agent] || ev.agent}: ${ev.label || "Aktif"}`;
    syncStageState();
    updateHudAndSidebar();
    renderCrewsPanel();
  } else if (ev.type === "dispatch") {
    applyLive(ev);
    const loopBack = ev.kind === "ulang";
    if (loopBack) state.revisionActive = true;
    stageDispatch(ev.to, ev.label, ev.kind);
    // Serah-terima logis antar meja: agen pelapor -> agen berikutnya, membawa alasan Koordinator.
    if (WORKERS.includes(ev.from) && WORKERS.includes(ev.to)) {
      const tag = ev.to === "Pemetaan_Karier" ? "Ganti skill"
        : !loopBack ? "Berkas lolos"
        : ev.from === "Analis_Pasar_Gaji" ? "Sesuaikan jenjang"
        : ev.from === "Validasi_Data" ? "Verifikasi ulang" : "Revisi durasi";
      stageHandoff(ev.from, ev.to, tag, ev.kind);
    }
    renderHandoffFeed();
    streamDot.dataset.state = loopBack ? "revising" : "running";
    streamText.textContent = ev.to === "selesai"
      ? `Koordinator menutup alur: ${ev.keterangan}`
      : `Koordinator → ${AGENT_LABELS[ev.to] || ev.to}: ${ev.label}`;
    syncStageState();
    updateHudAndSidebar();
    if (state.drawerOpen && state.activeNav === "decisions") renderDecisionsPanel();
  } else if (ev.type === "gateway_call") {
    applyLive(ev);
    const variant = ev.status === "fallback" ? "fallback" : ev.status === "error" ? "error" : "gateway";
    spawnStagePacket(ev.agent, ev.gateway, variant);
    if (ev.status !== "bypassed") spawnStagePacket(ev.agent, ev.gateway, "reply", { reverse: true, delay: 0.75 });
    if (state.gatewayStates[ev.gateway]) {
      state.gatewayStates[ev.gateway].latency_ms = ev.duration_ms;
    }
    if (ev.status === "fallback") {
      streamDot.dataset.state = "revising";
      streamText.textContent = "Beralih ke pencocokan cadangan otomatis.";
    }
    syncStageState();
  } else if (ev.type === "node_end") {
    applyLive(ev);
    if (ev.agent !== "Koordinator") {
      spawnStagePacket(ev.agent, "Koordinator", "report");
      const live = state.agentStates[ev.agent];
      if (live?.blocker) {
        streamDot.dataset.state = live.blocker.tone === "err" ? "error" : "revising";
        streamText.textContent = `${AGENT_LABELS[ev.agent]}: ${live.blocker.title}`;
        announce(`${AGENT_LABELS[ev.agent]} terhambat. ${live.blocker.title}.`);
      }
    }
    syncStageState();
    updateHudAndSidebar();
    if (state.selectedEntityId === ev.agent && state.drawerOpen && state.activeNav !== "decisions") {
      openInspector(ev.agent);
    }
  } else if (ev.type === "run_done") {
    if (ev.snapshot) applySnapshot(ev.snapshot);
    state.selectedTaskId = ev.task?.id || state.selectedTaskId;
    state.expandedTaskId = ev.task?.id || state.expandedTaskId;
    const hasil = ev.task?.result;
    const blocked = WORKERS.find((id) => state.agentStates[id]?.blocker);
    streamDot.dataset.state = hasil?.kursus?.length ? "idle" : "revising";
    streamText.textContent = hasil?.kursus?.length
      ? `Selesai · ${hasil.kursus[0].judul}`
      : `Selesai tanpa profil · ${blocked ? state.agentStates[blocked].blocker.title : hasil?.status_rencana || "perlu penyesuaian"}`;
    announce("Rencana selesai disusun.");
  } else if (ev.type === "sim_started") {
    simState.loops = {};
    if (simLiveCard) simLiveCard.hidden = false;
    if (simCardStopBtn) simCardStopBtn.hidden = false;
    if (simLiveBadge) simLiveBadge.textContent = ev.llm_enabled ? "Simulasi · AI Aktif" : "Simulasi Otomatis";
    if (simLivePersona) simLivePersona.textContent = `Memulai ${ev.total_persona} contoh pengguna...`;
    if (simLiveQuote) simLiveQuote.textContent = "Menyiapkan profil awal untuk simulasi.";
    if (simLiveLoops) simLiveLoops.replaceChildren();
    if (simLiveLog) simLiveLog.replaceChildren();
  } else if (ev.type === "sim_persona_start") {
    if (simLiveBadge) simLiveBadge.textContent = `Contoh ${ev.index}/${ev.total}`;
    if (simLivePersona) simLivePersona.textContent = `${ev.nama}${ev.uji_anomali ? " · Uji Pemeriksa Data" : ""}`;
    if (simLiveQuote) simLiveQuote.textContent = ev.latar || "";
    hudTitle.textContent = `Simulasi · ${ev.nama}`;
    hudSub.textContent = ev.latar || "Simulasi penyesuaian rencana sedang berjalan...";
  } else if (ev.type === "sim_turn_start") {
    state.agentStates = freshAgentStates("Menunggu");
    state.liveDecisions = [];
    state.handoffs = [];
    state.revisionActive = false;
    if (simLiveBadge) simLiveBadge.textContent = `Putaran ${ev.putaran}/${ev.maks_putaran}`;
    if (simLivePersona) simLivePersona.textContent = `${ev.nama} · ${ev.profil?.target || "-"}`;
    if (simLiveQuote) simLiveQuote.textContent = `"${ev.pesan_pengguna || ""}"`;
    streamDot.dataset.state = "running";
    streamText.textContent = `[Putaran ${ev.putaran}/${ev.maks_putaran}] ${ev.nama}: ${ev.mutasi}`;
    renderHandoffFeed();
    syncStageState();
  } else if (ev.type === "sim_turn_end") {
    for (const lp of (ev.loop_dalam || [])) {
      simState.loops[lp] = (simState.loops[lp] || 0) + 1;
    }
    if (simLiveLoops) {
      simLiveLoops.replaceChildren();
      const entries = Object.entries(simState.loops);
      if (entries.length) {
        for (const [k, v] of entries) {
          simLiveLoops.append(el("span", `${k.replaceAll("_", " ")}: ${v}x`, "sim-loop-pill"));
        }
      } else {
        simLiveLoops.append(el("span", "Alur langsung (belum ada penyesuaian)", "sim-loop-pill is-ok"));
      }
    }
    if (simLiveLog) {
      const loopTxt = (ev.loop_dalam || []).length ? ` · ulang: ${ev.loop_dalam.map((x) => x.replaceAll("_", " ")).join(", ")}` : "";
      const li = el(
        "li",
        `P${ev.putaran} ${ev.nama}: ${ev.status_rencana} (${ev.langkah} langkah${loopTxt}) -> ${ev.mutasi_berikut}`,
      );
      simLiveLog.prepend(li);
    }
    if (simLiveQuote && ev.reaksi) {
      simLiveQuote.textContent = `"${ev.reaksi}"`;
    }
  } else if (ev.type === "sim_persona_done") {
    if (simLiveLog) {
      const label = ev.status_simulasi === "puas" ? "SESUAI" : ev.status_simulasi.toUpperCase();
      simLiveLog.prepend(el("li", `Selesai ${ev.nama}: ${label} dalam ${ev.jumlah_putaran} putaran.`));
    }
  } else if (ev.type === "sim_done") {
    if (simCardStopBtn) simCardStopBtn.hidden = true;
    if (simLiveBadge) simLiveBadge.textContent = ev.dihentikan ? "Dihentikan" : "Selesai";
    if (simLivePersona) {
      simLivePersona.textContent = `${ev.jumlah_puas}/${ev.jumlah_persona} contoh sesuai · ${ev.total_putaran} putaran`;
    }
    streamDot.dataset.state = ev.dihentikan ? "revising" : "idle";
    streamText.textContent = ev.dihentikan
      ? "Simulasi dihentikan."
      : `Simulasi selesai: ${ev.jumlah_puas}/${ev.jumlah_persona} sesuai (${ev.total_putaran} putaran).`;
    announce(streamText.textContent);
  } else if (ev.type === "run_error") {
    const agent = state.activeAgent || "Koordinator";
    state.agentStates[agent] = {
      ...(state.agentStates[agent] || {}),
      status: "error",
      blocker: { tone: "err", kind: "error", title: "Kendala saat menyusun rencana", detail: ev.error || "" },
    };
    if (agent === "Pencarian_Profil_RAG") {
      state.gatewayOverlay["gw-qwen-llama"] = { status: "error", status_label: "Perlu dicek", detail: ev.error || "" };
    }
    syncStageState();
    updateHudAndSidebar();
    setError(ev.error || "Terjadi kesalahan saat menjalankan alur.");
    fetchSnapshot({ preserveError: true });
  }
}

// Render Panels
function renderAllPanels() {
  renderDashboardPanel();
  renderTasksPanel();
  renderCalendarPanel();
  renderTokensPanel();
  renderCrewsPanel();
  renderGatewaysPanel();
  renderObjectsPanel();
  if (state.activeNav === "decisions") renderDecisionsPanel();
  if (state.activeNav === "catalog") renderCatalogPanel();
}

function renderDashboardPanel() {
  const panel = document.querySelector("#panel-dashboard");
  if (!panel) return;
  panel.replaceChildren();

  const tasks = state.snapshot?.tasks || [];
  const latestTask = selectedTask();
  const workingCount = CREW_ORDER.filter((id) => ["running", "revising", "assigned"].includes(state.agentStates[id]?.status)).length;
  const blockedCount = WORKERS.filter((id) => state.agentStates[id]?.blocker).length;

  const kpi = el("div", "", "kpi-strip");
  const kpiItems = [
    ["Rencana Tersimpan", String(tasks.length)],
    ["Target Aktif", latestTask ? latestTask.profil.target : "Belum ada"],
    ["Jadwal Mingguan", latestTask?.result?.jadwal?.length ? `${latestTask.result.jadwal.length} minggu` : "Siap disusun"],
    ["Status Tim", workingCount > 0 ? `${workingCount} aktif` : blockedCount > 0 ? `${blockedCount} perhatian` : "7 siaga"],
  ];
  for (const [label, val] of kpiItems) {
    const box = el("div", "", "kpi-box");
    box.append(el("span", label), el("strong", val));
    kpi.append(box);
  }
  panel.append(kpi);

  if (latestTask) {
    const card = el("div", "", "row-card");
    const head = el("div", "", "row-head");
    const left = el("div");
    const modeLabel = latestTask.profil.preferensi === "skill" ? "Fokus Skill" : "Jalur Karier";
    left.append(
      el("div", `${latestTask.profil.target} · ${modeLabel}`, "row-title"),
      el("div", `${latestTask.profil.jam} jam/minggu · ${latestTask.profil.minggu} minggu`, "row-sub"),
    );
    const [badgeText, tone] = taskStatusBadge(latestTask.status);
    const statusEl = el("span", badgeText, "status-text");
    statusEl.dataset.tone = tone;
    head.append(left, statusEl);
    card.append(head);

    const course = latestTask.result?.kursus?.[0];
    if (course) {
      const courseWrap = el("div", "", "detail-box");
      courseWrap.append(
        safeCourseLink(course.judul, course.url),
        el("p", `Gaji: ${fmtRupiah(course.gaji_bulanan_idr)}/bln · Tool: ${course.tool_utama || "-"} · ${course.lokasi || "Indonesia"} (${course.model_kerja || "-"})`),
      );
      card.append(courseWrap);
    } else if (latestTask.result?.draft_tujuan) {
      card.append(el("p", latestTask.result.draft_tujuan, "row-sub"));
    }

    const actions = el("div", "", "inline-actions");
    actions.append(
      button("Buka Rincian", () => openTaskDialog(latestTask.id), "primary-cta compact-open"),
      button("Lihat Kalender", () => openDrawerPanel("calendar")),
    );
    if (latestTask.trace?.length) {
      const replayBtn = button("Putar Ulang 3D", () => replayTaskTrace(latestTask));
      replayBtn.disabled = state.running;
      actions.append(replayBtn);
    }
    actions.append(button("+ Rencana Baru", () => openMissionDialog()));
    card.append(actions);
    panel.append(card);
  } else {
    const empty = el("div", "", "empty-box");
    empty.append(
      el("h3", "Belum ada rencana karier aktif"),
      el("p", "Buat rencana baru atau jalankan contoh UI/UX Designer untuk melihat tim bekerja bersama di ruang 3D."),
    );
    const actions = el("div", "", "inline-actions");
    const newBtn = button("+ Buat Rencana Baru", () => openMissionDialog(), "primary-cta compact-open");
    const demoBtn = button("Contoh UI/UX Designer", () => hudQuickDemo.click());
    demoBtn.disabled = state.running;
    actions.append(newBtn, demoBtn);
    empty.append(actions);
    panel.append(empty);
  }

  const camCard = el("div", "", "row-card");
  camCard.append(
    el("div", "Sudut Kamera Ruang 3D", "row-title"),
    el("p", "Pindahkan fokus kamera langsung ke area kerja utama di dalam studio.", "row-sub"),
  );
  const camActions = el("div", "", "inline-actions");
  camActions.append(
    button("Studio Penuh", () => {
      office3d?.focusPreset("all");
      office2d?.focusPreset("all");
    }),
    button("Meja Tim", () => {
      office3d?.focusPreset("crews");
      office2d?.focusPreset("crews");
    }),
    button("Meja Rapat", () => {
      office3d?.focusEntity("obj-meeting-table");
      office2d?.focusEntity("obj-meeting-table");
    }),
    button("Meja Kamu", () => {
      office3d?.focusEntity("obj-ceo-desk");
      office2d?.focusEntity("obj-ceo-desk");
    }),
  );
  camCard.append(camActions);
  panel.append(camCard);

  const navCard = el("div", "", "row-card");
  navCard.append(
    el("div", "Pintasan Panel", "row-title"),
    el("p", "Buka daftar seluruh rencana, jadwal kalender, atau kembali ke halaman utama.", "row-sub"),
  );
  const quickNav = el("div", "", "inline-actions");
  quickNav.append(
    button("Semua Rencana", () => openDrawerPanel("tasks")),
    button("Status Tim", () => openDrawerPanel("crews")),
  );
  const homeLink = el("a", "Halaman Utama", "secondary-btn");
  homeLink.href = "/";
  homeLink.style.textDecoration = "none";
  homeLink.style.display = "inline-flex";
  homeLink.style.alignItems = "center";
  quickNav.append(homeLink);
  navCard.append(quickNav);
  panel.append(navCard);
}

function modelShort(model) {
  const name = String(model || "");
  if (!name) return "-";
  if (/qwen/i.test(name)) return "Cadangan lokal";
  return "Asisten AI";
}

function taskStatusBadge(status) {
  const map = {
    queued: ["Antrean", "muted"],
    running: ["Berjalan", "ok"],
    done: ["Selesai", "ok"],
    needs_review: ["Perlu Penyesuaian", "warn"],
    error: ["Gagal", "err"],
  };
  return map[status] || ["Siaga", "muted"];
}

function renderTasksPanel() {
  const panel = document.querySelector("#panel-tasks");
  panel.replaceChildren();

  const presetBar = el("div", "", "preset-bar");
  const p1 = el("button", "Contoh: SQL (4 jam x 5 minggu)", "secondary-btn");
  p1.type = "button";
  p1.disabled = state.running;
  p1.addEventListener("click", () => runOfficeStream({
    preferensi: "skill",
    target: "SQL",
    skill: "",
    jam: 4,
    minggu: 5,
    pertanyaan: "Profil praktisi mana yang memakai SQL untuk analisis data di Indonesia?",
  }));

  const p2 = el("button", "Contoh: UI/UX Designer (Jenjang Pemula)", "secondary-btn");
  p2.type = "button";
  p2.disabled = state.running;
  p2.addEventListener("click", () => runOfficeStream({
    preferensi: "karier",
    target: "UI/UX Designer",
    skill: "CSS3",
    jam: 4,
    minggu: 4,
    pertanyaan: "Utamakan profil Junior / Entry-Level di Indonesia.",
  }));

  presetBar.append(p1, p2);
  panel.append(presetBar);

  const filterRow = el("div", "", "filter-row");
  const seg = el("div", "", "segmented");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Filter daftar tugas");
  for (const [val, label] of [["all", "Semua"], ["queued", "Antrean"], ["done", "Selesai"]]) {
    const b = el("button", label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(state.taskFilter === val));
    b.addEventListener("click", () => {
      state.taskFilter = val;
      renderTasksPanel();
    });
    seg.append(b);
  }
  filterRow.append(seg);
  panel.append(filterRow);

  const allTasks = state.snapshot?.tasks || [];
  const filtered = allTasks.filter((t) => {
    if (state.taskFilter === "queued") return t.status === "queued" || t.status === "running";
    if (state.taskFilter === "done") return t.status === "done" || t.status === "needs_review";
    return true;
  });

  if (!filtered.length) {
    const empty = el("div", "", "empty-box");
    empty.append(
      el("h3", "Belum ada rencana di antrean"),
      el("p", "Klik + Rencana Baru atau pilih salah satu contoh di atas untuk melihat tim menyusun rencana kariermu."),
    );
    panel.append(empty);
    return;
  }

  const list = el("ul", "", "list-stack");
  for (const task of filtered) {
    const li = el("li", "", "row-card");
    if (task.id === state.selectedTaskId) li.dataset.selected = "true";
    const head = el("div", "", "row-head");
    const left = el("div");
    left.append(
      el("div", `${task.profil.target} (${task.profil.preferensi === "skill" ? "Fokus 1 Skill" : "Jalur Karier"})`, "row-title"),
      el("div", `${task.profil.jam} jam/minggu · ${task.profil.minggu} minggu`, "row-sub"),
    );
    const [badgeText, tone] = taskStatusBadge(task.status);
    const statusEl = el("span", badgeText, "status-text");
    statusEl.dataset.tone = tone;
    head.append(left, statusEl);
    li.append(head);

    const stats = taskStats(task);
    const running = state.running && task.id === state.selectedTaskId;
    const holderId = running
      ? CREW_ORDER.find((id) => ["running", "revising", "assigned"].includes(state.agentStates[id]?.status))
      : stats.blocked[stats.blocked.length - 1];
    const blocker = running ? state.agentStates[holderId]?.blocker : stats.replay.agentStates[holderId]?.blocker;
    const quick = el("dl", "", "quick-meta");
    const rows = [
      ["Penanggung jawab", running ? AGENT_LABELS[holderId] || "Koordinator"
        : holderId ? AGENT_LABELS[holderId] : task.status === "queued" ? "Antrean" : "Selesai"],
      ["Catatan", blocker ? blocker.title : task.error ? "Ada kendala" : "Berjalan lancar"],
      ["Waktu proses", stats.totalMs ? fmtMs(stats.totalMs) : "-"],
      ["Mode", task.token_usage ? modelShort(task.token_usage.model)
        : task.result?.jawaban?.status === "bypassed" ? "Mode cepat" : "-"],
    ];
    for (const [k, v] of rows) {
      const row = el("div");
      row.append(el("dt", k), el("dd", v));
      if (k === "Catatan" && (blocker || task.error)) row.dataset.tone = blocker?.tone === "warn" ? "warn" : "err";
      quick.append(row);
    }
    li.append(quick);

    const actions = el("div", "", "inline-actions");
    const openBtn = button("Buka Rencana", () => openTaskDialog(task.id), "primary-cta compact-open");
    const runBtn = button(task.status === "queued" ? "Jalankan" : "Jalankan Ulang", () => runOfficeStream({ task_id: task.id }));
    runBtn.disabled = state.running;
    const replayBtn = task.trace?.length
      ? button("Putar Ulang 3D", () => replayTaskTrace(task))
      : null;
    if (replayBtn) replayBtn.disabled = state.running;
    const detailBtn = button(state.expandedTaskId === task.id ? "Tutup Ringkasan" : "Ringkasan Cepat", () => {
      state.expandedTaskId = state.expandedTaskId === task.id ? null : task.id;
      if (!state.running) {
        state.selectedTaskId = task.id;
        restoreFromSelectedTask();
        syncStageState();
        updateHudAndSidebar();
      }
      renderTasksPanel();
    });
    detailBtn.setAttribute("aria-expanded", String(state.expandedTaskId === task.id));
    const delBtn = button("Hapus", () => deleteTask(task.id));
    delBtn.disabled = state.running;
    actions.append(openBtn, ...(replayBtn ? [replayBtn] : []), detailBtn, runBtn, delBtn);
    li.append(actions);

    if (state.expandedTaskId === task.id) {
      const box = el("div", "", "detail-box");
      if (task.error) {
        box.append(el("p", `Kendala: ${task.error}`));
      } else if (task.result) {
        const res = task.result;
        box.append(el("p", res.draft_tujuan || ""));
        if (res.kursus?.length) {
          const c = res.kursus[0];
          const courseRow = el("div");
          courseRow.append(
            safeCourseLink(c.judul, c.url),
            el("p", `${c.senioritas || c.level} · Gaji ${fmtRupiah(c.gaji_bulanan_idr)}/bln · ${c.jam} jam persiapan`),
          );
          box.append(courseRow);
        } else {
          box.append(el("p", `Status rencana: ${res.status_rencana || "belum tersedia"}`));
        }
        if (res.validasi) {
          box.append(el("p", `Pemeriksaan data: ${res.validasi.status.replace("_", " ")}, keyakinan ${res.validasi.kepercayaan}`));
        }
        const steps = (task.trace || []).filter((e) => e.type === "dispatch");
        if (steps.length) {
          const ol = el("ol", "", "mini-trace");
          for (const st of steps) {
            ol.append(el("li", `${AGENT_LABELS[st.to] || st.to}: ${generalizeText(st.label)}`, st.kind === "ulang" ? "trace-loop" : ""));
          }
          box.append(ol);
        }
      } else {
        box.append(el("p", "Rencana masih dalam antrean dan belum dijalankan."));
      }
      li.append(box);
    }

    list.append(li);
  }
  panel.append(list);
}

function buildCalendarSessions(jadwal) {
  const sessions = [];
  if (!jadwal?.length) return sessions;
  const start = new Date(`${state.calendarStartDate}T00:00:00`);
  const activeDays = Array.from(state.studyDays).sort((a, b) => a - b);
  const daysPerWeek = Math.max(1, activeDays.length);

  for (let wIdx = 0; wIdx < jadwal.length; wIdx += 1) {
    const parts = jadwal[wIdx];
    const totalWeekHours = parts.reduce((acc, p) => acc + p.jam, 0);
    const baseHours = Math.floor(totalWeekHours / daysPerWeek);
    let rem = totalWeekHours % daysPerWeek;

    const weekStart = new Date(start);
    weekStart.setDate(start.getDate() + wIdx * 7);

    activeDays.forEach((dow, i) => {
      const h = baseHours + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      if (h <= 0) return;
      const offset = (dow - weekStart.getDay() + 7) % 7;
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + offset);
      sessions.push({
        dateStr: toLocalISODate(date),
        week: wIdx + 1,
        dayName: WEEKDAY_NAMES[date.getDay()],
        hours: h,
        course: parts[Math.min(i, parts.length - 1)]?.kursus || parts[0]?.kursus,
      });
    });
  }
  return sessions;
}

function renderCalendarPanel() {
  const panel = document.querySelector("#panel-calendar");
  panel.replaceChildren();

  const scheduledTasks = (state.snapshot?.tasks || []).filter((t) => t.result?.jadwal?.length);
  if (!scheduledTasks.length) {
    const empty = el("div", "", "empty-box");
    empty.append(
      el("h3", "Kalender belajar masih kosong"),
      el("p", "Buat minimal satu rencana di Daftar Rencana agar jadwal belajarmu tersusun otomatis."),
    );
    panel.append(empty);
    return;
  }

  // Kalender punya pilihan sendiri agar tugas tanpa jadwal (mis. waktu_kurang) tetap bisa dipilih di kantor.
  const activeTask = scheduledTasks.find((t) => t.id === state.calendarTaskId)
    || scheduledTasks.find((t) => t.id === state.selectedTaskId) || scheduledTasks[0];
  state.calendarTaskId = activeTask.id;

  const controls = el("div", "", "cal-controls");
  const taskLabel = el("label", "Rencana");
  const taskSel = el("select");
  for (const t of scheduledTasks) {
    const opt = el("option", `${t.profil.target} · ${t.result.total_jam} jam`);
    opt.value = t.id;
    opt.selected = t.id === activeTask.id;
    taskSel.append(opt);
  }
  taskSel.addEventListener("change", () => {
    state.calendarTaskId = taskSel.value;
    state.selectedTaskId = taskSel.value;
    restoreFromSelectedTask();
    state.selectedCalSession = null;
    syncStageState();
    updateHudAndSidebar();
    renderCalendarPanel();
  });
  taskLabel.append(taskSel);

  const dateLabel = el("label", "Tanggal mulai");
  const dateInput = el("input");
  dateInput.type = "date";
  dateInput.value = state.calendarStartDate;
  dateInput.addEventListener("change", () => {
    if (dateInput.value) {
      state.calendarStartDate = dateInput.value;
      renderCalendarPanel();
    }
  });
  dateLabel.append(dateInput);

  const modeSeg = el("div", "", "segmented");
  modeSeg.setAttribute("role", "group");
  modeSeg.setAttribute("aria-label", "Tampilan kalender");
  for (const [val, txt] of [["weekly", "Mingguan"], ["monthly", "Kalender Bulanan"]]) {
    const b = el("button", txt);
    b.type = "button";
    b.setAttribute("aria-pressed", String(state.calendarMode === val));
    b.addEventListener("click", () => {
      state.calendarMode = val;
      renderCalendarPanel();
    });
    modeSeg.append(b);
  }

  controls.append(taskLabel, dateLabel, modeSeg);
  panel.append(controls);

  const daysRow = el("div", "", "weekday-picks");
  for (const [idx, name] of WEEKDAY_NAMES.entries()) {
    const lbl = el("label");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = state.studyDays.has(idx);
    cb.addEventListener("change", () => {
      if (cb.checked) state.studyDays.add(idx);
      else if (state.studyDays.size > 1) state.studyDays.delete(idx);
      else cb.checked = true;
      renderCalendarPanel();
    });
    lbl.append(cb, document.createTextNode(name));
    daysRow.append(lbl);
  }
  panel.append(daysRow);

  const jadwal = activeTask.result.jadwal;
  const course = activeTask.result.kursus[0];
  const sessions = buildCalendarSessions(jadwal);

  if (state.calendarMode === "weekly") {
    const list = el("ul", "", "list-stack");
    jadwal.forEach((parts, idx) => {
      const li = el("li", "", "row-card");
      const weekTotal = parts.reduce((s, p) => s + p.jam, 0);
      const head = el("div", "", "row-head");
      head.append(el("span", `Minggu ${idx + 1}`, "row-title"), el("span", `${weekTotal} jam`, "status-text"));
      li.append(head);
      for (const part of parts) {
        const btn = el("button", `${part.kursus} (${part.jam} jam)`, "secondary-btn");
        btn.type = "button";
        btn.addEventListener("click", () => {
          state.selectedCalSession = { title: `Minggu ${idx + 1}`, course, hours: part.jam };
          renderCalendarPanel();
        });
        li.append(btn);
      }
      list.append(li);
    });
    panel.append(list);
  } else {
    const refDate = new Date(`${state.calendarStartDate}T00:00:00`);
    const year = refDate.getFullYear();
    const month = refDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const sessionByDate = new Map(sessions.map((s) => [s.dateStr, s]));

    panel.append(el("h3", refDate.toLocaleDateString("id-ID", { month: "long", year: "numeric" })));
    const grid = el("div", "", "month-grid");
    for (const d of WEEKDAY_NAMES) grid.append(el("div", d, "month-head"));
    for (let i = 0; i < firstDay; i += 1) grid.append(el("div", "", "month-cell"));
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const hit = sessionByDate.get(iso);
      const cell = el("div", "", hit ? "month-cell has-study" : "month-cell");
      cell.append(el("strong", String(day)));
      if (hit) {
        const b = el("button", `${hit.hours}j`, "secondary-btn cal-hour-btn");
        b.type = "button";
        b.addEventListener("click", () => {
          state.selectedCalSession = { title: `${hit.dayName}, ${iso}`, course, hours: hit.hours };
          renderCalendarPanel();
        });
        cell.append(b);
      }
      grid.append(cell);
    }
    panel.append(grid);
  }

  if (state.selectedCalSession && course) {
    const info = el("div", "", "row-card");
    info.append(
      el("div", `${state.selectedCalSession.title} · ${state.selectedCalSession.hours} jam belajar`, "row-title"),
      safeCourseLink(course.judul, course.url),
      el("p", `${course.level} · estimasi total ${course.jam} jam`, "row-sub"),
    );
    panel.append(info);
  }
}

function renderTokensPanel() {
  const panel = document.querySelector("#panel-tokens");
  panel.replaceChildren();

  const tokens = state.snapshot?.tokens || [];
  if (!tokens.length) {
    const empty = el("div", "", "empty-box");
    empty.append(
      el("h3", "Belum ada riwayat analisis"),
      el("p", "Buat satu rencana dengan Asisten AI aktif untuk melihat ringkasan aktivitas dan kecepatan proses."),
    );
    panel.append(empty);
    return;
  }

  const totalPrompt = tokens.reduce((s, t) => s + t.prompt_tokens, 0);
  const totalComp = tokens.reduce((s, t) => s + t.completion_tokens, 0);
  const totalAll = totalPrompt + totalComp;
  const latest = tokens[0];

  const kpi = el("div", "", "kpi-strip");
  for (const [label, val] of [
    ["Sesi Tercatat", String(tokens.length)],
    ["Total Masukan", String(totalPrompt)],
    ["Total Keluaran", String(totalComp)],
    ["Mode Terakhir", modelShort(latest.model)],
  ]) {
    const box = el("div", "", "kpi-box");
    box.append(el("span", label), el("strong", val));
    kpi.append(box);
  }
  panel.append(kpi);

  const meter = el("div", "", "meter-box");
  const pct = Math.min(100, (latest.total_tokens / latest.ctx_size) * 100);
  const mRow = el("div", "", "meter-row");
  mRow.append(
    el("span", `Kapasitas analisis terakhir (${latest.target})`),
    el("strong", `${latest.total_tokens} / ${latest.ctx_size}`),
  );
  const track = el("div", "", "meter-track");
  const fill = el("span", "", "meter-fill");
  fill.style.width = `${pct}%`;
  track.append(fill);
  const perf = el(
    "p",
    `${modelShort(latest.model)} · waktu pencarian ${latest.rag_ms} ms · waktu proses ${latest.predicted_ms} ms`,
    "row-sub",
  );
  meter.append(mRow, track, perf);
  panel.append(meter);

  const chartCard = el("div", "", "chart-card");
  chartCard.append(el("h3", "Aktivitas analisis terbaru"));
  const recent = tokens.slice(0, 6).reverse();
  const maxVal = Math.max(10, ...recent.map((r) => r.total_tokens));
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 420 150");
  svg.setAttribute("class", "token-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Grafik aktivitas analisis per rencana");

  const barWidth = 42;
  const gap = 22;
  recent.forEach((item, idx) => {
    const x = 18 + idx * (barWidth + gap);
    const pH = Math.max(4, Math.round((item.prompt_tokens / maxVal) * 102));
    const cH = Math.max(3, Math.round((item.completion_tokens / maxVal) * 102));

    const rPrompt = document.createElementNS(svgNS, "rect");
    rPrompt.setAttribute("x", String(x));
    rPrompt.setAttribute("y", String(120 - pH));
    rPrompt.setAttribute("width", String(barWidth));
    rPrompt.setAttribute("height", String(pH));
    rPrompt.setAttribute("rx", "3");
    rPrompt.setAttribute("fill", "#14161d");

    const rComp = document.createElementNS(svgNS, "rect");
    rComp.setAttribute("x", String(x));
    rComp.setAttribute("y", String(120 - pH - cH));
    rComp.setAttribute("width", String(barWidth));
    rComp.setAttribute("height", String(cH));
    rComp.setAttribute("rx", "3");
    rComp.setAttribute("fill", "#68778f");

    const txt = document.createElementNS(svgNS, "text");
    txt.setAttribute("x", String(x + barWidth / 2));
    txt.setAttribute("y", "138");
    txt.setAttribute("text-anchor", "middle");
    txt.setAttribute("fill", "#58667d");
    txt.setAttribute("font-size", "10");
    txt.textContent = item.target.slice(0, 8);

    const valTxt = document.createElementNS(svgNS, "text");
    valTxt.setAttribute("x", String(x + barWidth / 2));
    valTxt.setAttribute("y", String(Math.max(12, 114 - pH - cH)));
    valTxt.setAttribute("text-anchor", "middle");
    valTxt.setAttribute("fill", "#14161d");
    valTxt.setAttribute("font-size", "10");
    valTxt.setAttribute("font-weight", "700");
    valTxt.textContent = String(item.total_tokens);

    svg.append(rPrompt, rComp, txt, valTxt);
  });
  chartCard.append(svg);
  panel.append(chartCard);

  const table = el("table", "", "data-table");
  const thead = el("thead");
  const hr = el("tr");
  for (const h of ["Target", "Mode", "Masukan", "Keluaran", "Total"]) hr.append(el("th", h));
  thead.append(hr);
  table.append(thead);

  const tbody = el("tbody");
  for (const t of tokens.slice(0, 10)) {
    const tr = el("tr");
    tr.append(
      el("td", t.target),
      el("td", modelShort(t.model)),
      el("td", String(t.prompt_tokens)),
      el("td", String(t.completion_tokens)),
      el("td", String(t.total_tokens)),
    );
    tbody.append(tr);
  }
  table.append(tbody);
  panel.append(table);
}

function renderCrewsPanel() {
  const panel = document.querySelector("#panel-crews");
  panel.replaceChildren();

  const crews = state.snapshot?.crews || [];
  const edges = state.snapshot?.edges || [];
  const maksRevisi = state.snapshot?.config?.maks_revisi ?? 1;

  const logicCard = el("div", "", "row-card");
  logicCard.append(
    el("div", "Batas Penyesuaian Ulang Waktu", "row-title"),
    el("p", "Tentukan berapa kali Koordinator boleh meminta pencarian profil ulang jika waktu persiapan melebihi waktu luangmu.", "row-sub"),
  );
  const seg = el("div", "", "segmented");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Batas maksimum penyesuaian ulang");
  for (const val of [0, 1, 2]) {
    const b = el("button", `${val}x Ulang`);
    b.type = "button";
    b.disabled = state.running;
    b.setAttribute("aria-pressed", String(maksRevisi === val));
    b.addEventListener("click", () => updateConfig({ maks_revisi: val }));
    seg.append(b);
  }
  logicCard.append(seg);
  panel.append(logicCard);

  const list = el("ul", "", "list-stack");
  for (const crew of crews) {
    const live = state.agentStates[crew.id] || { status: "idle", detail: "Siaga" };
    const li = el("li", "", "row-card");
    const head = el("div", "", "row-head");
    const left = el("div");
    left.append(el("div", AGENT_LABELS[crew.id] || crew.name, "row-title"), el("div", `${crew.role} · ${crew.station}`, "row-sub"));
    const stEl = el("span", STATUS_TEXT[live.status] || live.status, "status-text");
    stEl.dataset.tone = live.status === "revising" ? "warn" : live.status === "error" ? "err" : "ok";
    head.append(left, stEl);
    li.append(head, el("p", crew.description, "row-sub"));

    const focusBtn = el("button", "Sorot Meja di Studio", "secondary-btn");
    focusBtn.type = "button";
    focusBtn.addEventListener("click", () => {
      office3d?.focusEntity(crew.id);
      office2d?.focusEntity(crew.id);
      openInspector(crew.id);
    });
    li.append(focusBtn);
    list.append(li);
  }
  panel.append(list);

  const edgeBox = el("div", "", "row-card");
  edgeBox.append(el("div", "Alur Kolaborasi Tim", "row-title"));
  const edgeList = el("ul", "", "list-stack");
  for (const edge of edges) {
    const fromName = AGENT_LABELS[edge.from] || edge.from;
    const toName = AGENT_LABELS[edge.to] || edge.to;
    edgeList.append(el("li", `${fromName} → ${toName} (${edge.label})`, "row-sub"));
  }
  edgeBox.append(edgeList);
  panel.append(edgeBox);
}

function renderGatewaysPanel() {
  const panel = document.querySelector("#panel-gateways");
  panel.replaceChildren();

  const merged = mergedGatewayStates();
  const gateways = (state.snapshot?.gateways || []).map((gw) => merged[gw.id] || gw);
  const logs = state.snapshot?.gateway_logs || [];
  const llmEnabled = state.snapshot?.config?.llm_enabled ?? true;
  const sourceLabels = {
    "gw-catalog-csv": "Data Karier",
    "gw-faiss-bge": "Pencari Cepat",
    "gw-qwen-llama": "Asisten AI",
  };

  const ctrlCard = el("div", "", "row-card");
  const ctrlHead = el("div", "", "row-head");
  const checkBtn = el("button", "Periksa Semua Sumber", "secondary-btn");
  checkBtn.type = "button";
  checkBtn.addEventListener("click", () => checkGateways());
  ctrlHead.append(el("div", "Pengaturan Sumber Data", "row-title"), checkBtn);

  const llmSeg = el("div", "", "segmented");
  llmSeg.setAttribute("role", "group");
  llmSeg.setAttribute("aria-label", "Mode Asisten AI");
  for (const [val, txt] of [[true, "AI Aktif"], [false, "Mode Cepat"]]) {
    const b = el("button", txt);
    b.type = "button";
    b.disabled = state.running;
    b.setAttribute("aria-pressed", String(llmEnabled === val));
    b.addEventListener("click", () => updateConfig({ llm_enabled: val }));
    llmSeg.append(b);
  }
  ctrlCard.append(ctrlHead, llmSeg);
  panel.append(ctrlCard);

  const gwList = el("ul", "", "list-stack");
  for (const gw of gateways) {
    const li = el("li", "", "row-card");
    const head = el("div", "", "row-head");
    const left = el("div");
    const users = gw.agents.map((aid) => AGENT_LABELS[aid] || aid).join(", ");
    left.append(el("div", sourceLabels[gw.id] || gw.name, "row-title"), el("div", `${gw.kind} · ${users}`, "row-sub"));
    const tone = gw.status === "ready" ? "ok" : gw.status === "missing" || gw.status === "error" ? "err"
      : gw.status === "bypassed" ? "muted" : "warn";
    const st = el("span", gw.status_label, "status-text");
    st.dataset.tone = tone;
    head.append(left, st);

    const focusBtn = el("button", "Sorot di Ruang 3D", "secondary-btn");
    focusBtn.type = "button";
    focusBtn.addEventListener("click", () => {
      office3d?.focusEntity(gw.id);
      office2d?.focusEntity(gw.id);
      openInspector(gw.id);
    });

    li.append(head, el("p", `${gw.detail} · cek ${gw.latency_ms} ms`, "row-sub"), focusBtn);
    gwList.append(li);
  }
  panel.append(gwList);

  const logCard = el("div", "", "row-card");
  logCard.append(el("div", "Riwayat Pemeriksaan Terbaru", "row-title"));
  if (!logs.length) {
    logCard.append(el("p", "Belum ada riwayat. Klik Periksa Semua Sumber atau buat rencana baru.", "row-sub"));
  } else {
    const table = el("table", "", "data-table");
    const tbody = el("tbody");
    for (const item of logs.slice(0, 8)) {
      const tr = el("tr");
      tr.append(
        el("td", sourceLabels[item.gateway_id] || item.gateway_id.replace("gw-", "")),
        el("td", item.status === "ready" || item.status === "ok" ? "Siap" : item.status === "bypassed" ? "Cepat" : item.status),
        el("td", `${item.duration_ms} ms`),
        el("td", generalizeText(item.detail || "").slice(0, 32)),
      );
      tbody.append(tr);
    }
    table.append(tbody);
    logCard.append(table);
  }
  panel.append(logCard);
}

// Objek Kantor, Daftar Karier, Papan Keputusan
function renderObjectsPanel() {
  const panel = document.querySelector("#panel-objects");
  panel.replaceChildren();
  panel.append(el("p", "Klik benda di ruang 3D/2D, atau masuk mode Jelajah lalu berjalan mendekat dan tekan E.", "row-sub"));
  const list = el("ul", "", "list-stack");
  for (const obj of OFFICE_OBJECTS) {
    const li = el("li", "", "row-card");
    const head = el("div", "", "row-head");
    head.append(el("div", obj.label, "row-title"));
    if (obj.action === "lights") head.append(el("span", state.lightsOn ? "Menyala" : "Redup", "status-text"));
    li.append(head, el("p", obj.hint, "row-sub"));
    const actions = el("div", "", "inline-actions");
    actions.append(
      button("Gunakan", () => interactWith(obj.id)),
      button("Lihat di kantor", () => {
        office3d?.focusEntity(obj.id);
        office2d?.focusEntity(obj.id);
        office3d?.setSelected(obj.id);
        office2d?.setSelected(obj.id);
      }),
    );
    li.append(actions);
    list.append(li);
  }
  panel.append(list);
}

function renderCatalogPanel() {
  const panel = document.querySelector("#panel-catalog");
  panel.replaceChildren();
  const cat = state.snapshot?.catalog_summary;
  if (cat) {
    const kpi = el("div", "", "kpi-strip");
    for (const [label, val] of [
      ["Profil Praktisi", cat.total_courses], ["Skill", cat.total_skills], ["Karier", cat.total_roles],
      ["Bahasa", "Indonesia"],
    ]) {
      const box = el("div", "", "kpi-box");
      box.append(el("span", label), el("strong", String(val)));
      kpi.append(box);
    }
    panel.append(kpi);
  }
  const search = el("label", "Cari di katalog", "catalog-search");
  const input = el("input");
  input.type = "search";
  input.value = state.catalogQuery;
  input.placeholder = "Misalnya SQL atau Data";
  input.addEventListener("input", () => {
    state.catalogQuery = input.value;
    renderCatalogLists(lists);
  });
  search.append(input);
  panel.append(search);
  const lists = el("div", "", "catalog-lists");
  panel.append(lists);
  renderCatalogLists(lists);
}

function renderCatalogLists(host) {
  host.replaceChildren();
  const q = state.catalogQuery.trim().toLowerCase();
  const sections = [
    ["Tool & Skill (Fokus 1 Skill)", "skill", state.skillCatalog],
    ["Profesi Karier (Jalur Karier)", "karier", state.roleCatalog],
  ];
  for (const [title, pref, items] of sections) {
    const filtered = items
      .filter((i) => !q || (i.label || "").toLowerCase().includes(q))
      .sort((a, b) => (b.kursus || 0) - (a.kursus || 0))
      .slice(0, 18);
    const card = el("div", "", "row-card");
    card.append(el("div", `${title} · ${items.length}`, "row-title"));
    if (!filtered.length) {
      card.append(el("p", items.length ? "Tidak ada yang cocok." : "Daftar katalog belum termuat.", "row-sub"));
    } else {
      const ul = el("ul", "", "catalog-chips");
      for (const item of filtered) {
        const li = el("li");
        li.append(button(`${item.label} · ${item.kursus}`, () => openMissionDialog({ preferensi: pref, target: item.label })));
        ul.append(li);
      }
      card.append(ul);
    }
    host.append(card);
  }
}

function budgetChips(b) {
  const row = el("div", "", "budget-chips");
  if (!b) return row;
  for (const [label, key] of [["Langkah", "langkah"], ["Revisi", "revisi"], ["Mutu", "mutu"], ["Ganti skill", "skill"]]) {
    const [used, max] = b[key];
    const chip = el("span", `${label} ${used}/${max}`, "budget-chip");
    if (max > 0 && used >= max) chip.dataset.used = "true";
    row.append(chip);
  }
  return row;
}

function renderDecisionsPanel() {
  const panel = document.querySelector("#panel-decisions");
  panel.replaceChildren();
  const task = selectedTask();
  const decisions = state.running ? state.liveDecisions : task?.result?.keputusan || [];
  const budget = state.running ? state.liveBudget : decisions[decisions.length - 1]?.anggaran;
  panel.append(el("p", task ? `Target: ${task.profil.target} (${task.profil.jam} jam x ${task.profil.minggu} minggu)` : "Belum ada rencana.", "row-sub"));
  panel.append(budgetChips(budget));
  if (!decisions.length) {
    const empty = el("div", "", "empty-box");
    empty.append(el("h3", "Papan masih kosong"), el("p", "Buat rencana baru agar setiap keputusan tim tercatat di sini."));
    panel.append(empty);
    return;
  }
  const ol = el("ol", "", "decision-log");
  for (const d of decisions) {
    const li = el("li");
    if (["cari_lebih_singkat", "cari_level_pemula", "cari_pengganti", "ganti_skill"].includes(d.perintah)) {
      li.dataset.kind = "ulang";
    }
    const [agent, alasan = ""] = String(d.laporan).split(":");
    const laporan = d.laporan === "profil baru" ? "Profil baru" : `${AGENT_LABELS[agent] || agent}: ${alasan.replaceAll("_", " ")}`;
    li.append(
      el("strong", `${d.nomor}. ${laporan} → ${AGENT_LABELS[d.ke] || d.ke}`),
      el("span", generalizeText(d.alasan), "row-sub"),
    );
    ol.append(li);
  }
  panel.append(ol);
  if (task) panel.append(button("Buka Rincian Lengkap", () => openTaskDialog(task.id)));
}

// Tampilan tugas penuh: seluruh state LangGraph yang tersimpan untuk tugas ini.
function section(title, ...children) {
  const sec = el("section", "", "task-section");
  sec.append(el("h3", title), ...children);
  return sec;
}

function simpleTable(headers, rows) {
  const wrap = el("div", "", "table-wrap");
  const table = el("table", "", "data-table");
  const thead = el("thead");
  const tr = el("tr");
  for (const h of headers) tr.append(el("th", h));
  thead.append(tr);
  const tbody = el("tbody");
  for (const row of rows) {
    const r = el("tr");
    for (const cell of row) {
      const td = el("td");
      if (cell instanceof Node) td.append(cell);
      else td.textContent = String(cell ?? "-");
      r.append(td);
    }
    tbody.append(r);
  }
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function closeTaskDialog() {
  if (taskDialog.open) taskDialog.close();
}

function openTaskDialog(taskId) {
  const task = (state.snapshot?.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  const r = task.result || {};
  const p = task.profil;
  const stats = taskStats(task);
  const [badge] = taskStatusBadge(task.status);
  taskDialogTitle.textContent = `${p.target} · ${p.preferensi === "skill" ? "Pilih skill" : "Bantu pilihkan skill"}`;
  taskDialogMeta.textContent = `${badge} · ${task.id} · diperbarui ${new Date(task.updated_at).toLocaleString("id-ID")}`;
  taskDialogBody.replaceChildren();

  // Ringkasan dan catatan
  const kpi = el("div", "", "kpi-strip task-kpi");
  for (const [label, val] of [
    ["Status rencana", r.status_rencana || (task.error ? "kendala" : "-")],
    ["Waktu proses", stats.totalMs ? fmtMs(stats.totalMs) : "-"],
    ["Langkah keputusan", String(r.keputusan?.length || 0)],
    ["Mode proses", task.token_usage ? modelShort(task.token_usage.model) : "Mode cepat"],
  ]) {
    const box = el("div", "", "kpi-box");
    box.append(el("span", label), el("strong", val));
    kpi.append(box);
  }
  taskDialogBody.append(kpi);
  if (task.error) taskDialogBody.append(blockerCard({ tone: "err", title: "Galat runtime", detail: task.error }));
  for (const id of stats.blocked) {
    const b = stats.replay.agentStates[id].blocker;
    taskDialogBody.append(blockerCard({ ...b, title: `${AGENT_LABELS[id]}: ${b.title}` }));
  }

  // Profil
  const profilRows = [
    ["Mode", p.preferensi === "skill" ? "Pilih skill" : "Bantu pilihkan skill"],
    ["Target", p.target],
    ["Skill dikuasai", p.skill?.length ? p.skill.join(", ") : "-"],
    ["Waktu belajar", `${p.jam} jam x ${p.minggu} minggu = ${p.jam * p.minggu} jam`],
    ["Pertanyaan", p.pertanyaan || "-"],
  ];
  taskDialogBody.append(section("Profil belajar", inspectorMeta(profilRows),
    el("p", r.draft_tujuan || "", "task-draft"), el("p", r.catatan_tujuan || "", "row-sub")));

  // Skill
  if (r.kandidat_skill?.length || r.skill_gap?.length) {
    const children = [];
    if (r.kandidat_skill?.length) {
      children.push(simpleTable(["#", "Skill", "Kursus acuan", "Beginner", "Skor"], r.kandidat_skill.slice(0, 6).map((k, i) => [
        i === r.skill_ke ? `${i + 1} (dipakai)` : i + 1, k.label, `${k.jumlah_kursus}/${k.total_kursus}`, k.jumlah_beginner, k.skor,
      ])));
    } else {
      const g = r.skill_gap[0];
      children.push(el("p", `${g.label}: ${g.jumlah_kursus} kursus mencantumkan skill ini.`, "row-sub"));
    }
    if (r.skill_pembanding) {
      children.push(el("p", `Pembanding: ${r.skill_pembanding.label} (${r.skill_pembanding.jumlah_kursus} kursus), selisih tipis sehingga bukti ditandai lemah.`, "row-sub"));
    }
    if (r.bukti_tujuan?.length) {
      const ul = el("ul", "", "list-stack compact");
      for (const b of r.bukti_tujuan) {
        const li = el("li");
        li.append(safeCourseLink(b.judul, b.url), el("span", ` · ${b.atribut || "skill"} memuat ${b.istilah || "-"}`, "row-sub"));
        ul.append(li);
      }
      children.push(el("h4", "Bukti dari katalog"), ul);
    }
    taskDialogBody.append(section("Skill dan bukti katalog", ...children));
  }

  // Percobaan pencarian
  if (r.upaya?.length) {
    const urlTitle = new Map();
    for (const u of r.upaya) for (const k of u.kandidat || []) if (k.url) urlTitle.set(k.url, k.judul);
    const rows = r.upaya.map((u, i) => [
      i + 1, SEARCH_LABELS[u.alasan_cari] || u.alasan_cari, u.skill || "-", `${u.jumlah_muat}/${u.jumlah_kandidat}`,
      `${u.jam}/${u.batas} jam`, u.sumber_pilihan === "llm" ? modelShort(u.model) : "Pencocokan otomatis",
    ]);
    const children = [simpleTable(["#", "Percobaan", "Skill", "Muat/kandidat", "Jam", "Pemilih"], rows)];
    r.upaya.forEach((u, i) => {
      const det = el("details", "", "upaya-detail");
      det.append(el("summary", `Kandidat percobaan ${i + 1} (${u.kandidat?.length || 0})`));
      det.append(simpleTable(["Kursus", "Level", "Jam", "Bahasa", "Bukti"], (u.kandidat || []).slice(0, 8).map((k) => [
        k.judul, k.level, k.jam, k.bahasa || "-", k.bukti_capaian ? "ada" : "tidak",
      ])));
      children.push(det);
    });
    if (r.ditolak?.length) {
      const ul = el("ul", "", "list-stack compact");
      for (const url of r.ditolak) {
        const li = el("li");
        li.append(safeCourseLink(urlTitle.get(url) || url, url));
        ul.append(li);
      }
      children.push(el("h4", "Kursus yang ditolak Koordinator"), ul);
    }
    taskDialogBody.append(section("Riwayat percobaan", ...children));
  }

  // Ringkasan Pasar Gaji & Penggunaan Alat AI
  if (r.analisis_gaji) {
    const ps = r.analisis_gaji;
    const rowsGaji = [
      ["Jumlah profil acuan", `${ps.jumlah_sampel} praktisi`],
      ["Gaji tengah awal (Junior)", `${fmtRupiah(ps.median_gaji_junior_idr)}/bulan`],
      ["Kisaran gaji umum semua jenjang", `${fmtRupiah(ps.p25_gaji_bulanan_idr)} s.d. ${fmtRupiah(ps.p75_gaji_bulanan_idr)}/bulan (tengah ${fmtRupiah(ps.median_gaji_bulanan_idr)})`],
      ["Pendapatan tahunan", `${fmtRupiah(ps.median_kompensasi_tahunan_idr)}/tahun`],
      ["Rata-rata mencari kerja", `${ps.rata_pencarian_kerja_bulan} bulan`],
    ];
    taskDialogBody.append(section("Ringkasan pasar & kisaran gaji", inspectorMeta(rowsGaji)));
  }

  if (r.analisis_ai) {
    const ai = r.analisis_ai;
    const rowsAi = [
      ["Praktisi aktif memakai alat AI", `${ai.persen_adopsi_ai_aktif}%`],
      ["Skor nilai tambah alat AI", String(ai.rata_premi_keahlian_ai)],
      ["Gaji tengah pengguna alat AI aktif", `${fmtRupiah(ai.median_gaji_pengguna_ai_idr)}/bulan`],
      ["Rata-rata kepuasan karier", `${ai.rata_kepuasan_karir} / 5`],
      ["Rata-rata stres & beban kerja", `${ai.rata_stres_burnout} / 5`],
    ];
    taskDialogBody.append(section("Penggunaan alat bantu AI & kenyamanan kerja", inspectorMeta(rowsAi)));
  }

  // Pemeriksaan kesesuaian data
  if (r.validasi) {
    const ul = el("ul", "", "check-list");
    for (const c of r.validasi.cek) {
      const li = el("li");
      li.dataset.ok = String(c.lolos);
      li.append(el("strong", `${c.lolos ? "Sesuai" : "Perlu cek"} · ${generalizeText(c.nama)}`), el("span", generalizeText(c.keterangan), "row-sub"));
      ul.append(li);
    }
    taskDialogBody.append(section(`Pemeriksaan kesesuaian data: ${r.validasi.status.replace("_", " ")} (${r.validasi.kepercayaan})`, ul));
  }

  // Rekomendasi Profil Acuan
  if (r.kursus?.length) {
    const c = r.kursus[0];
    const rows = [
      ["Jenjang & pengalaman", `${c.senioritas || c.level} (${c.pengalaman_tahun ?? 0} tahun)`],
      ["Gaji pokok bulanan", `${fmtRupiah(c.gaji_bulanan_idr)}/bulan`],
      ["Lokasi & pola kerja", `${c.lokasi || "-"} · ${c.model_kerja || "-"}`],
      ["Tool utama & Alat AI", `${c.tool_utama || "-"} · ${c.adopsi_ai || "-"}`],
      ["Estimasi persiapan", `${c.jam} jam`],
      ["Cara pemilihan", r.jawaban?.status === "bypassed" ? "Mode cepat" : r.jawaban?.model ? modelShort(r.jawaban.model) : "Pencocokan otomatis"],
    ];
    const kids = [safeCourseLink(c.judul, c.url), inspectorMeta(rows)];
    if (c.ulasan) {
      kids.push(el("blockquote", `Ulasan praktisi: "${c.ulasan}"`, "evidence-quote"));
    }
    const bukti = r.bukti_relevansi;
    if (bukti?.terverifikasi && bukti.kalimat) {
      kids.push(el("p", `Kutipan pendukung #${bukti.nomor}: ${bukti.kalimat}`, "row-sub"));
    }
    taskDialogBody.append(section("Profil praktisi acuan", ...kids));
  }

  // Jadwal
  if (r.jadwal?.length) {
    const ol = el("ol", "", "list-stack compact");
    r.jadwal.forEach((week, i) => {
      ol.append(el("li", `Minggu ${i + 1}: ${week.map((w) => `${w.kursus} (${w.jam} jam)`).join(", ")}`));
    });
    const calBtn = button("Lihat di Kalender", () => {
      state.selectedTaskId = task.id;
      state.calendarTaskId = task.id;
      restoreFromSelectedTask();
      closeTaskDialog();
      syncStageState();
      renderCalendarPanel();
      openDrawerPanel("calendar");
    });
    taskDialogBody.append(section(`Jadwal belajar · cadangan ${r.minggu_cadangan ?? 0} minggu`, ol, calBtn));
  }

  // Linimasa serah-terima
  if (task.trace?.length) {
    const ol = el("ol", "", "timeline");
    const sourceLabels = {
      "gw-catalog-csv": "Data Karier",
      "gw-faiss-bge": "Pencari Cepat",
      "gw-qwen-llama": "Asisten AI",
    };
    for (const ev of task.trace) {
      let text = "";
      if (ev.type === "dispatch") text = `Koordinator → ${AGENT_LABELS[ev.to] || ev.to}: ${generalizeText(ev.label)}. ${generalizeText(ev.keterangan)}`;
      else if (ev.type === "node_end") text = `${AGENT_LABELS[ev.agent] || ev.agent} selesai${ev.alasan ? ` (${ev.alasan.replaceAll("_", " ")})` : ""}: ${generalizeText(ev.summary)} · ${fmtMs(ev.duration_ms)}`;
      else if (ev.type === "gateway_call") text = `${AGENT_LABELS[ev.agent] || ev.agent} ↔ ${sourceLabels[ev.gateway] || ev.gateway.replace("gw-", "")}: ${generalizeText(ev.detail)} · ${fmtMs(ev.duration_ms)}${ev.status !== "ok" ? ` · ${ev.status === "bypassed" ? "mode cepat" : ev.status}` : ""}`;
      else continue;
      const li = el("li", text);
      li.dataset.type = ev.type;
      if (ev.type === "dispatch" && ev.kind === "ulang") li.dataset.loop = "true";
      ol.append(li);
    }
    taskDialogBody.append(section("Riwayat langkah tim", ol));
  }

  // Edit cepat lalu jalankan ulang
  const form = el("form", "", "rerun-form");
  const field = (label, name, type, value, extra = {}) => {
    const lab = el("label", label);
    const inp = el(type === "textarea" ? "textarea" : "input");
    if (type !== "textarea") inp.type = type;
    inp.name = name;
    inp.value = value;
    Object.assign(inp, extra);
    lab.append(inp);
    return lab;
  };
  form.append(
    field(p.preferensi === "skill" ? "Skill" : "Peran", "target", "text", p.target, { maxLength: 100, required: true }),
    field("Jam per minggu", "jam", "number", p.jam, { min: 1, max: 168, required: true }),
    field("Jumlah minggu", "minggu", "number", p.minggu, { min: 1, max: 520, required: true }),
    field("Catatan preferensi kerja", "pertanyaan", "textarea", p.pertanyaan || "", { maxLength: 300, rows: 2 }),
  );
  const submit = el("button", "Jalankan ulang dengan parameter ini", "primary-cta");
  submit.type = "submit";
  submit.disabled = state.running;
  form.append(submit);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    rerunWith({
      ...p,
      target: String(fd.get("target") || "").trim() || p.target,
      jam: Number(fd.get("jam")),
      minggu: Number(fd.get("minggu")),
      pertanyaan: String(fd.get("pertanyaan") || ""),
    });
  });
  taskDialogBody.append(section("Ubah parameter dan jalankan ulang", el("p", "Hasilnya disimpan sebagai tugas baru agar bisa dibandingkan.", "row-sub"), form));

  if (!taskDialog.open) taskDialog.showModal();
  taskDialogBody.scrollTop = 0;
}

// Mission Dialog
function updateMissionFormMode() {
  const pref = missionForm.elements.preferensi.value;
  const career = pref === "karier";
  document.querySelector("#mission-target-label").textContent = career ? "Peran yang dituju" : "Skill yang ingin dipelajari";
  missionForm.elements.target.placeholder = career
    ? "Misalnya UI/UX Designer atau Data Scientist"
    : "Misalnya SQL, Python, atau Figma System";
  document.querySelector("#mission-known-wrap").hidden = !career;
  missionForm.elements.skill.disabled = !career;
  renderMissionChips();
}

function renderMissionChips() {
  missionChips.replaceChildren();
  const career = missionForm.elements.preferensi.value === "karier";
  const catalog = career ? state.roleCatalog : state.skillCatalog;
  const query = missionForm.elements.target.value.trim().toLowerCase();
  const items = query
    ? catalog.filter((i) => (i.label || "").toLowerCase().includes(query)).slice(0, 5)
    : catalog.filter((i) => i.kegiatan).slice(0, 5);
  const shown = items.length ? items : catalog.slice(0, 5);
  for (const opt of shown) {
    const btn = el("button", opt.label);
    btn.type = "button";
    btn.addEventListener("click", () => {
      missionForm.elements.target.value = opt.label;
      missionHint.textContent = career
        ? `${opt.kursus} profil praktisi terkait tersedia.`
        : `${opt.kursus} profil praktisi terkait tersedia.`;
    });
    const li = el("li");
    li.append(btn);
    missionChips.append(li);
  }
}

function readMissionPayload() {
  const fd = new FormData(missionForm);
  return {
    preferensi: fd.get("preferensi"),
    target: String(fd.get("target") || "").trim(),
    skill: String(fd.get("skill") || ""),
    jam: Number(fd.get("jam")),
    minggu: Number(fd.get("minggu")),
    pertanyaan: String(fd.get("pertanyaan") || ""),
  };
}

// Sidebar & Dock Events
for (const btn of navButtons) {
  btn.addEventListener("click", () => {
    const dest = btn.dataset.nav;
    if (state.drawerOpen && state.activeNav === dest) {
      closeDrawer();
      if (dest === "dashboard") {
        office3d?.focusPreset("all");
        office2d?.focusPreset("all");
      }
    } else {
      if (dest === "dashboard") renderDashboardPanel();
      openDrawerPanel(dest);
    }
  });
}

function detectQuickPreference(rawTarget) {
  const clean = String(rawTarget || "").trim();
  const lower = clean.toLowerCase();
  const matchedRole = state.roleCatalog.find((r) => (r.label || "").toLowerCase() === lower || (r.alias || []).includes(lower));
  if (matchedRole) return { preferensi: "karier", target: matchedRole.label };
  const careerKeywords = [
    "ui/ux designer", "ui ux", "data analyst", "data scientist", "data engineer",
    "machine learning engineer", "product manager", "software engineer frontend",
    "software engineer backend", "fullstack engineer", "cybersecurity specialist",
    "devops / sre", "devops", "qa automation engineer", "technical writer",
  ];
  if (careerKeywords.includes(lower)) return { preferensi: "karier", target: clean };
  const matchedSkill = state.skillCatalog.find((s) => (s.label || "").toLowerCase() === lower || (s.alias || []).includes(lower));
  return { preferensi: "skill", target: matchedSkill ? matchedSkill.label : clean };
}

document.querySelector("#manage-crews-btn").addEventListener("click", () => openDrawerPanel("crews"));
hudActivityBtn?.addEventListener("click", () => {
  if (state.drawerOpen && state.activeNav === "dashboard") {
    closeDrawer();
  } else {
    renderDashboardPanel();
    openDrawerPanel("dashboard");
  }
});
hudTokenBtn.addEventListener("click", () => openDrawerPanel("tokens"));
closeDrawerBtn.addEventListener("click", closeDrawer);

quickOptionsBtn?.addEventListener("click", () => {
  const val = quickMissionInput?.value.trim() || "";
  if (val) {
    const detected = detectQuickPreference(val);
    openMissionDialog(detected);
  } else {
    openMissionDialog();
  }
});

quickMissionForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (state.running) return;
  const raw = quickMissionInput?.value.trim() || "";
  if (!raw) {
    streamRetryBtn.hidden = true;
    streamPill.hidden = false;
    streamDot.dataset.state = "revising";
    streamText.textContent = "Ketik nama skill atau profesi karier terlebih dahulu, misalnya UI/UX Designer atau SQL.";
    announce(streamText.textContent);
    quickMissionInput?.focus();
    return;
  }
  const detected = detectQuickPreference(raw);
  quickMissionInput.value = "";
  runOfficeStream({
    preferensi: detected.preferensi,
    target: detected.target,
    skill: detected.preferensi === "karier" ? "CSS3" : "",
    jam: 4,
    minggu: 5,
    pertanyaan: "",
  });
});

mobileMenuBtn.addEventListener("click", () => setSidebarMobileOpen(true));
closeSidebarBtn.addEventListener("click", () => setSidebarMobileOpen(false));
sidebarBackdrop.addEventListener("click", () => setSidebarMobileOpen(false));

btnModeWatcher.addEventListener("click", () => setControlMode("watcher"));
btnModeCeo.addEventListener("click", () => setControlMode("ceo"));
btnView3d.addEventListener("click", () => setViewMode("3d"));
btnView2d.addEventListener("click", () => setViewMode("2d"));

btnReset.addEventListener("click", () => {
  office3d?.focusPreset("all");
  office2d?.focusPreset("all");
});

btnPause.addEventListener("click", () => {
  state.paused = !state.paused;
  btnPause.setAttribute("aria-pressed", String(state.paused));
  btnPause.textContent = state.paused ? "Lanjut" : "Jeda";
  office3d?.setPaused(state.paused);
  office2d?.setPaused(state.paused);
});

function renderSimLoopPlaceholder() {
  if (!simPersonaHint) return;
  const selected = simState.personas.find((p) => p.id === simPersonaSelect?.value);
  if (selected) {
    simPersonaHint.textContent = `${selected.latar} (maks ${selected.maks_putaran} putaran)`;
  }
}

function syncSimModeUI() {
  const mode = simForm?.elements.sim_mode?.value || "persona";
  if (simPersonaWrap) simPersonaWrap.hidden = mode !== "persona";
  if (simPersonaHint) simPersonaHint.hidden = mode !== "persona";
  if (simCountWrap) simCountWrap.hidden = mode !== "acak";
  if (mode === "persona") renderSimLoopPlaceholder();
}

async function loadSimulationPersonas() {
  if (!simPersonaSelect) return;
  try {
    const res = await fetch("/api/office/personas");
    if (!res.ok) return;
    const data = await res.json();
    simState.personas = Array.isArray(data.personas) ? data.personas : [];
    simPersonaSelect.replaceChildren();
    for (const p of simState.personas) {
      const opt = el("option", `${p.nama} - ${p.profil_awal?.target || p.id}`);
      opt.value = p.id;
      simPersonaSelect.append(opt);
    }
    renderSimLoopPlaceholder();
  } catch (_err) {
    if (simPersonaHint) simPersonaHint.textContent = "Daftar persona belum bisa dimuat.";
  }
}

function stopAutoSimulation() {
  if (simState.abortCtrl) {
    simState.abortCtrl.abort();
  }
  playback.queue.length = 0;
  if (simCardStopBtn) simCardStopBtn.hidden = true;
  if (hudStopSimBtn) hudStopSimBtn.hidden = true;
}

async function runAutoSimulation(payload) {
  if (state.running || simState.running) return;
  state.running = true;
  simState.running = true;
  simState.abortCtrl = new AbortController();
  if (state.drawerOpen) closeDrawer();
  office3d?.focusPreset("crews");
  office2d?.focusPreset("crews");
  hudQuickDemo.disabled = true;
  if (hudAutoSimBtn) hudAutoSimBtn.disabled = true;
  if (hudStopSimBtn) hudStopSimBtn.hidden = false;
  if (quickSubmitBtn) quickSubmitBtn.disabled = true;
  if (quickMissionInput) quickMissionInput.disabled = true;
  setError("");
  streamRetryBtn.hidden = true;
  streamPill.hidden = false;
  streamDot.dataset.state = "running";
  streamText.textContent = "Menyiapkan simulasi otomatis...";
  state.liveBudget = null;
  state.liveDecisions = [];
  state.handoffs = [];
  state.gatewayOverlay = {};
  state.activeAgent = null;
  state.agentStates = freshAgentStates("Menunggu");
  renderHandoffFeed();
  syncStageState();
  updateHudAndSidebar();

  try {
    const res = await fetch("/api/office/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: simState.abortCtrl.signal,
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || "Gagal memulai simulasi otomatis.");
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const parseChunk = (chunk) => {
      const line = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (!line) return;
      try {
        enqueueStreamEvent(JSON.parse(line.slice(6)));
      } catch (_err) {
        // Ignore SSE keepalive ping frames
      }
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const chunk of parts) parseChunk(chunk);
    }
    if (buffer.trim()) parseChunk(buffer);
  } catch (err) {
    if (err?.name === "AbortError") {
      if (simLiveBadge) simLiveBadge.textContent = "Dihentikan";
      streamDot.dataset.state = "revising";
      streamText.textContent = "Simulasi otomatis dihentikan.";
    } else {
      setError(formatNetworkError(err), isNetworkFailure(err));
    }
  } finally {
    await playbackIdle();
    simState.running = false;
    simState.abortCtrl = null;
    state.running = false;
    state.revisionActive = false;
    state.currentProfil = null;
    hudQuickDemo.disabled = false;
    if (hudAutoSimBtn) hudAutoSimBtn.disabled = false;
    if (hudStopSimBtn) hudStopSimBtn.hidden = true;
    if (simCardStopBtn) simCardStopBtn.hidden = true;
    if (quickSubmitBtn) quickSubmitBtn.disabled = false;
    if (quickMissionInput) quickMissionInput.disabled = false;
    syncStageState();
    updateHudAndSidebar();
    renderAllPanels();
  }
}

hudQuickDemo.addEventListener("click", () => {
  runOfficeStream({
    preferensi: "karier",
    target: "UI/UX Designer",
    skill: "CSS3",
    jam: 4,
    minggu: 4,
    pertanyaan: "Utamakan profil Junior / Entry-Level di Indonesia.",
  });
});

hudAutoSimBtn?.addEventListener("click", () => {
  if (simFormError) simFormError.hidden = true;
  if (!simState.personas.length) loadSimulationPersonas();
  syncSimModeUI();
  simDialog?.showModal();
});
hudStopSimBtn?.addEventListener("click", stopAutoSimulation);
simCardStopBtn?.addEventListener("click", stopAutoSimulation);
simCardCloseBtn?.addEventListener("click", () => {
  if (simLiveCard) simLiveCard.hidden = true;
});
closeSimDialogBtn?.addEventListener("click", () => simDialog?.close());
cancelSimBtn?.addEventListener("click", () => simDialog?.close());
simPersonaSelect?.addEventListener("change", renderSimLoopPlaceholder);
simForm?.querySelectorAll('input[name="sim_mode"]').forEach((radio) => {
  radio.addEventListener("change", syncSimModeUI);
});
simForm?.addEventListener("submit", (ev) => {
  ev.preventDefault();
  if (simFormError) simFormError.hidden = true;
  const mode = simForm.elements.sim_mode.value || "persona";
  const maksPersona = Math.max(1, Math.min(10, Number(simCountInput?.value) || 3));
  const payload = {
    mode,
    persona_id: simPersonaSelect?.value || "",
    maks_persona: maksPersona,
    llm_enabled: Boolean(simLlmToggle?.checked),
  };
  if (startSimBtn) startSimBtn.disabled = true;
  simDialog?.close();
  if (startSimBtn) startSimBtn.disabled = false;
  runAutoSimulation(payload);
});

// Keyboard navigation + WASD in CEO mode
function updateCeoKeyboardVector() {
  let dx = 0;
  let dz = 0;
  if (state.keysHeld.has("KeyA") || state.keysHeld.has("ArrowLeft")) dx -= 1;
  if (state.keysHeld.has("KeyD") || state.keysHeld.has("ArrowRight")) dx += 1;
  if (state.keysHeld.has("KeyW") || state.keysHeld.has("ArrowUp")) dz -= 1;
  if (state.keysHeld.has("KeyS") || state.keysHeld.has("ArrowDown")) dz += 1;
  const len = Math.hypot(dx, dz) || 1;
  office3d?.setMoveInput(dx / len, dz / len);
  office2d?.setMoveInput(dx / len, dz / len);
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (sidebar.dataset.open === "true") setSidebarMobileOpen(false);
    else if (state.drawerOpen) closeDrawer();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || missionDialog.open || taskDialog.open || simDialog?.open) return;
  if (e.code === "KeyE" && state.controlMode === "ceo" && state.nearId) {
    e.preventDefault();
    interactWith(state.nearId);
    return;
  }
  if (state.controlMode === "ceo" && ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    state.keysHeld.add(e.code);
    updateCeoKeyboardVector();
    const step = {
      ArrowLeft: [-0.28, 0], KeyA: [-0.28, 0],
      ArrowRight: [0.28, 0], KeyD: [0.28, 0],
      ArrowUp: [0, -0.28], KeyW: [0, -0.28],
      ArrowDown: [0, 0.28], KeyS: [0, 0.28],
    }[e.code];
    if (step) {
      office3d?.nudgeCeo?.(step[0], step[1]);
      office2d?.nudgeCeo?.(step[0], step[1]);
    }
  }
});

document.addEventListener("keyup", (e) => {
  if (state.keysHeld.delete(e.code)) updateCeoKeyboardVector();
});

// Dialog Events
function openMissionDialog(prefill = null) {
  missionFormError.hidden = true;
  if (prefill?.preferensi) {
    for (const r of missionForm.querySelectorAll('[name="preferensi"]')) r.checked = r.value === prefill.preferensi;
    updateMissionFormMode();
  }
  if (prefill && "target" in prefill) missionForm.elements.target.value = prefill.target;
  renderMissionChips();
  closeTaskDialog();
  if (!missionDialog.open) missionDialog.showModal();
  setSidebarMobileOpen(false);
  if (prefill?.target) missionForm.elements.jam.focus();
}
openMissionBtn.addEventListener("click", () => openMissionDialog());
mobileMissionBtn.addEventListener("click", () => openMissionDialog());
document.querySelector("#close-task-dialog-btn").addEventListener("click", closeTaskDialog);
interactPrompt.addEventListener("click", () => {
  if (state.nearId) interactWith(state.nearId);
});
feedToggle.addEventListener("click", () => {
  state.feedOpen = !state.feedOpen;
  handoffList.hidden = !state.feedOpen;
  feedToggle.textContent = state.feedOpen ? "Sembunyikan" : "Tampilkan";
  feedToggle.setAttribute("aria-expanded", String(state.feedOpen));
});
closeDialogBtn.addEventListener("click", () => missionDialog.close());

for (const r of missionForm.querySelectorAll('[name="preferensi"]')) {
  r.addEventListener("change", updateMissionFormMode);
}
missionForm.elements.target.addEventListener("input", renderMissionChips);

saveQueueBtn.addEventListener("click", async () => {
  missionFormError.hidden = true;
  try {
    const res = await fetch("/api/office/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(readMissionPayload()),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyimpan ke antrean.");
    missionDialog.close();
    await fetchSnapshot();
    openDrawerPanel("tasks");
  } catch (err) {
    missionFormError.textContent = formatNetworkError(err);
    missionFormError.hidden = false;
  }
});

function loadCatalogLists() {
  Promise.all([
    fetch("/api/skill").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch("/api/peran").then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]).then(([skills, roles]) => {
    state.skillCatalog = skills;
    state.roleCatalog = roles;
    renderMissionChips();
  });
}

streamRetryBtn.addEventListener("click", () => {
  fetchSnapshot();
  loadCatalogLists();
  loadSimulationPersonas();
});

missionForm.addEventListener("submit", (e) => {
  e.preventDefault();
  missionFormError.hidden = true;
  const payload = readMissionPayload();
  if (!payload.target) {
    missionFormError.textContent = "Isi target skill atau peran terlebih dahulu.";
    missionFormError.hidden = false;
    return;
  }
  missionDialog.close();
  runOfficeStream(payload);
});

// Waktu berjalan agen di monitor meja diperbarui 4x per detik (roster hanya tampil saat agen sedang bekerja).
function tickTimers() {
  const map = {};
  for (const id of CREW_ORDER) {
    const live = state.agentStates[id];
    const text = agentTimerText(live);
    map[id] = text;
    const activeOnly = (live?.status === "running" || live?.status === "revising") ? text : "";
    const node = rosterListEl.querySelector(`[data-timer-for="${id}"]`);
    if (node && node.textContent !== activeOnly) node.textContent = activeOnly;
  }
  office3d?.setTimers(map);
  office2d?.setTimers(map);
}

// Boot
initRenderers();
renderHandoffFeed();
updateClock();
setInterval(updateClock, 15000);
setInterval(tickTimers, 250);
fetchSnapshot().then(() => {
  const params = new URLSearchParams(window.location.search);
  const queryTaskId = params.get("task");
  const wantReplay = params.get("replay") === "1";
  if (!queryTaskId || !state.snapshot?.tasks) return;
  const targetTask = state.snapshot.tasks.find((t) => t.id === queryTaskId);
  if (!targetTask) return;
  state.selectedTaskId = targetTask.id;
  state.expandedTaskId = targetTask.id;
  restoreFromSelectedTask();
  syncStageState();
  updateHudAndSidebar();
  renderAllPanels();
  if (wantReplay) {
    if (targetTask.trace?.length) {
      replayTaskTrace(targetTask);
    } else {
      runOfficeStream({ task_id: targetTask.id });
    }
  }
});
loadCatalogLists();
loadSimulationPersonas();
