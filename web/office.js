import { Office3D } from "/office-3d.js";
import { Office2D } from "/office-2d.js";

const CREW_ORDER = ["Koordinator", "Pemetaan_Skill", "Pencarian_Kursus_RAG", "Validasi_Kursus", "Penyusun_Roadmap"];
const AGENT_LABELS = {
  Koordinator: "Koordinator",
  Pemetaan_Skill: "Pemetaan Skill",
  Pencarian_Kursus_RAG: "Pencarian RAG",
  Validasi_Kursus: "Validasi Kursus",
  Penyusun_Roadmap: "Penyusun Roadmap",
  selesai: "Selesai",
};
// Jeda putar ulang per jenis event agar setiap langkah Koordinator terlihat di kantor.
const PLAYBACK_DELAY = { dispatch: 700, node_start: 160, node_end: 240, gateway_call: 280 };
const WEEKDAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

const ROSTER_META = [
  { id: "Koordinator", short: "Koordinator", role: "Supervisor LangGraph", color: "#2a7d6d", init: "KO" },
  { id: "Pemetaan_Skill", short: "Pemetaan", role: "Skill Gap & CSV", color: "#257a55", init: "PS" },
  { id: "Pencarian_Kursus_RAG", short: "Pencarian RAG", role: "FAISS + LLM", color: "#246b7d", init: "PR" },
  { id: "Validasi_Kursus", short: "Validasi", role: "Mutu & Bahasa", color: "#6d55a3", init: "VK" },
  { id: "Penyusun_Roadmap", short: "Roadmap", role: "Waktu & Jadwal", color: "#9c5f27", init: "RD" },
];

const PANEL_TITLES = {
  tasks: "Tasks",
  calendar: "Calendar",
  tokens: "Tokens",
  crews: "Crews",
  gateways: "Gateways",
  inspector: "Inspektor Objek",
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
  activeNav: "dashboard",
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
  revisionActive: false,
  liveDecisions: [],
  liveBudget: null,
  keysHeld: new Set(),
};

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
const hudTokenText = document.querySelector("#hud-token-text");
const hudTokenBtn = document.querySelector("#hud-token-btn");
const hudQuickDemo = document.querySelector("#hud-quick-demo");
const streamPill = document.querySelector("#stream-pill");
const streamDot = document.querySelector("#stream-dot");
const streamText = document.querySelector("#stream-text");
const streamRetryBtn = document.querySelector("#stream-retry-btn");
const clockTimeEl = document.querySelector("#office-clock-time");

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

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function safeCourseLink(title, url) {
  const a = el("a", title);
  a.href = url;
  if (a.protocol !== "https:" || a.hostname !== "www.coursera.org") {
    return el("span", title);
  }
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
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
  state.activeNav = "dashboard";
  state.selectedEntityId = null;
  office3d?.setSelected(null);
  office2d?.setSelected(null);
  for (const btn of navButtons) {
    if (btn.dataset.nav === "dashboard") btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
}

function syncStageState() {
  const tasks = state.snapshot?.tasks || [];
  const latestDone = tasks.find((t) => t.result?.jadwal?.length);
  const activeTask = tasks.find((t) => t.id === state.selectedTaskId) || latestDone;
  const decisions = state.running ? state.liveDecisions : (activeTask?.result?.keputusan || tasks[0]?.result?.keputusan || []);
  const payload = {
    agentStates: state.agentStates,
    gatewayStates: state.gatewayStates,
    activeCourse: activeTask?.result?.kursus?.[0] || null,
    schedule: activeTask?.result?.jadwal || [],
    revisionActive: state.revisionActive,
    llmBypassed: !(state.snapshot?.config?.llm_enabled ?? true),
    decisions,
    budget: state.running ? state.liveBudget : (decisions[decisions.length - 1]?.anggaran || null),
  };
  office3d?.updateState(payload);
  office2d?.updateState(payload);
}

function spawnStagePacket(fromId, toId, variant) {
  office3d?.spawnPacket(fromId, toId, variant);
  office2d?.spawnPacket(fromId, toId, variant);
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
  hoverReadout.textContent = isCeo
    ? "Mode CEO: klik lantai untuk berjalan atau gunakan WASD / tombol panah."
    : "Mode Watcher: seret untuk putar kamera, klik meja atau rak untuk inspeksi.";
  announce(`Mode kendali ${isCeo ? "CEO" : "Watcher"} aktif.`);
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
  if (is3d) office3d?.resize();
  else office2d?.resize();
  announce(`Tampilan ${mode.toUpperCase()} aktif.`);
}

function initRenderers() {
  const handlers = {
    onSelect: (id) => openInspector(id),
    onHover: (id) => {
      if (!id) {
        hoverReadout.textContent = state.controlMode === "ceo"
          ? "Mode CEO: klik lantai untuk berjalan atau gunakan WASD / tombol panah."
          : "Mode Watcher: seret untuk putar kamera, klik meja atau rak untuk inspeksi.";
        return;
      }
      const crew = state.snapshot?.crews?.find((c) => c.id === id);
      const gw = state.snapshot?.gateways?.find((g) => g.id === id);
      hoverReadout.textContent = crew ? `${crew.name}: ${crew.role}` : gw ? `${gw.name}: ${gw.status_label}` : id;
    },
    onWalk: (pt) => {
      if (state.viewMode === "3d") office2d?.setCeoPosition(pt.x, pt.z);
      else office3d?.setCeoPosition(pt.x, pt.z);
    },
  };

  office3d = new Office3D(stage3dHost, handlers);
  office2d = new Office2D(stage2dHost, handlers);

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

function openInspector(id) {
  state.selectedEntityId = id;
  office3d?.setSelected(id);
  office2d?.setSelected(id);

  const crew = state.snapshot?.crews?.find((c) => c.id === id);
  const gw = state.snapshot?.gateways?.find((g) => g.id === id);
  if (!crew && !gw) return;

  const panel = document.querySelector("#panel-inspector");
  panel.replaceChildren();

  const card = el("div", "", "row-card");
  if (crew) {
    const live = state.agentStates[crew.id] || { status: "idle", detail: "Siaga" };
    card.append(
      el("div", crew.name, "row-title"),
      el("div", `${crew.role} · ${crew.station}`, "row-sub"),
      el("p", `Status: ${live.status.toUpperCase()} (${live.detail})`, "status-text"),
      el("p", crew.description, "row-sub"),
    );
    const dl = el("dl", "", "inspector-meta");
    for (const [k, v] of [
      ["Gateway terhubung", crew.gateways.length ? crew.gateways.join(", ") : "Internal state"],
      ["Maks. revisi", String(state.snapshot?.config?.maks_revisi ?? 1)],
    ]) {
      const row = el("div");
      row.append(el("dt", k), el("dd", v));
      dl.append(row);
    }
    card.append(dl);

    const actions = el("div", "", "inline-actions");
    const focusBtn = el("button", "Fokus Kamera", "secondary-btn");
    focusBtn.type = "button";
    focusBtn.addEventListener("click", () => {
      office3d?.focusEntity(crew.id);
      office2d?.focusEntity(crew.id);
    });
    const crewsBtn = el("button", "Buka Panel Crews", "secondary-btn");
    crewsBtn.type = "button";
    crewsBtn.addEventListener("click", () => openDrawerPanel("crews"));
    actions.append(focusBtn, crewsBtn);
    card.append(actions);
  } else if (gw) {
    card.append(
      el("div", gw.name, "row-title"),
      el("div", gw.kind, "row-sub"),
      el("p", `Status: ${gw.status_label}`, "status-text"),
      el("p", gw.detail, "row-sub"),
    );
    const dl = el("dl", "", "inspector-meta");
    for (const [k, v] of [
      ["Agen pemakai", gw.agents.join(", ")],
      ["Latensi cek", `${gw.latency_ms} ms`],
    ]) {
      const row = el("div");
      row.append(el("dt", k), el("dd", v));
      dl.append(row);
    }
    card.append(dl);

    const actions = el("div", "", "inline-actions");
    const checkBtn = el("button", "Cek Gateway", "secondary-btn");
    checkBtn.type = "button";
    checkBtn.addEventListener("click", () => checkGateways());
    const gwBtn = el("button", "Buka Panel Gateways", "secondary-btn");
    gwBtn.type = "button";
    gwBtn.addEventListener("click", () => openDrawerPanel("gateways"));
    actions.append(checkBtn, gwBtn);
    card.append(actions);
  }

  panel.append(card);
  openDrawerPanel("inspector");
}

function updateHudAndSidebar() {
  const tasks = state.snapshot?.tasks || [];
  const tokens = state.snapshot?.tokens || [];
  const gateways = state.snapshot?.gateways || [];
  const latestTask = tasks.find((t) => t.id === state.selectedTaskId) || tasks[0];

  document.querySelector("#nav-count-tasks").textContent = String(tasks.length);
  document.querySelector("#nav-count-calendar").textContent = `${latestTask?.result?.jadwal?.length || 0}m`;
  const totalTok = tokens.reduce((s, t) => s + t.total_tokens, 0);
  document.querySelector("#nav-count-tokens").textContent = String(totalTok);
  document.querySelector("#nav-count-crews").textContent = `${ROSTER_META.length}/${ROSTER_META.length}`;
  document.querySelector("#nav-count-gateways").textContent = String(gateways.length || 3);

  const latestToken = tokens[0];
  hudTokenText.textContent = latestToken ? `${latestToken.total_tokens} / ${latestToken.ctx_size} tok` : "0 / 2048 tok";

  if (latestTask && !state.running) {
    const mode = latestTask.profil.preferensi === "skill" ? "Pilih skill" : "Bantu pilihkan skill";
    hudTitle.textContent = `${latestTask.profil.target} · ${mode}`;
    hudSub.textContent = latestTask.result?.kursus?.[0]
      ? `Kursus: ${latestTask.result.kursus[0].judul} (${latestTask.result.total_jam} jam)`
      : (latestTask.result?.draft_tujuan || "Menunggu eksekusi agen.");
  }

  // LLM footer chip
  const qwenGw = gateways.find((g) => g.id === "gw-qwen-llama");
  const llmDot = document.querySelector("#sidebar-llm-dot");
  const llmLbl = document.querySelector("#sidebar-llm-label");
  if (qwenGw) {
    llmDot.dataset.state = qwenGw.status;
    llmLbl.textContent = `${qwenGw.name} · ${qwenGw.status_label}`;
  }

  // Sidebar AGENT AI roster
  rosterListEl.replaceChildren();
  for (const agent of ROSTER_META) {
    const live = state.agentStates[agent.id] || { status: state.running ? "running" : "idle", detail: "Siaga" };
    const li = el("li");
    const btn = el("button", "", "roster-btn");
    btn.type = "button";
    const av = el("span", agent.init, "roster-avatar");
    av.style.background = agent.color;
    const info = el("span", "", "roster-info");
    info.append(el("span", agent.short, "roster-name"), el("span", agent.role, "roster-role"));
    const stText = live.status === "revising" ? "Ulang" : live.status === "running" ? "Aktif"
      : live.status === "assigned" ? "Ditugasi" : live.status === "waiting" ? "Menunggu" : "Online";
    const stSpan = el("span", stText, "roster-state");
    if (live.status === "revising") stSpan.dataset.tone = "warn";
    btn.append(av, info, stSpan);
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
  const cat = data.catalog_summary;
  if (cat) {
    catalogMeta.textContent = `${cat.total_courses} kursus · ${cat.total_skills} skill · ${cat.total_roles} peran`;
  }
  if (!state.selectedTaskId && data.tasks?.length) {
    const withSchedule = data.tasks.find((t) => t.result?.jadwal?.length);
    state.selectedTaskId = withSchedule ? withSchedule.id : data.tasks[0].id;
  }
  syncStageState();
  updateHudAndSidebar();
  renderAllPanels();
}

async function checkGateways() {
  try {
    setError("");
    const res = await fetch("/api/office/gateways/check", { method: "POST" });
    if (!res.ok) throw new Error("Pemeriksaan gateway gagal.");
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
      announce("Status gateway diperbarui.");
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
      announce("Konfigurasi agen diperbarui.");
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
  setError("");
  streamRetryBtn.hidden = true;
  streamPill.hidden = false;
  streamDot.dataset.state = "running";
  streamText.textContent = "Koordinator menyiapkan 4 agen LangGraph...";
  state.liveDecisions = [];
  state.liveBudget = null;

  for (const id of CREW_ORDER) {
    state.agentStates[id] = { status: "idle", detail: "Menunggu" };
  }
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
      throw new Error(errJson.error || "Gagal memulai eksekusi agen.");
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
    hudQuickDemo.disabled = false;
    syncStageState();
    updateHudAndSidebar();
    renderAllPanels();
  }
}

// Event SSE diputar berurutan dengan jeda singkat: alur aslinya selesai dalam hitungan detik,
// jadi tanpa jeda perjalanan Koordinator ke tiap meja tidak sempat terlihat.
const playback = { queue: [], busy: false, waiters: [] };

function enqueueStreamEvent(ev) {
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
    const wait = state.paused ? 0 : ev.agent === "Koordinator" ? base / 2 : base;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  }
  playback.busy = false;
  for (const resolve of playback.waiters.splice(0)) resolve();
}

function playbackIdle() {
  if (!playback.busy && !playback.queue.length) return Promise.resolve();
  return new Promise((resolve) => playback.waiters.push(resolve));
}

function handleStreamEvent(ev) {
  if (ev.type === "run_started") {
    state.selectedTaskId = ev.task_id;
    state.expandedTaskId = ev.task_id;
    hudTitle.textContent = `${ev.profil.target} · Berjalan`;
    hudSub.textContent = `${ev.profil.jam} jam/minggu selama ${ev.profil.minggu} minggu`;
    streamText.textContent = `Memproses ${ev.profil.target}...`;
    announce(`Eksekusi dimulai untuk ${ev.profil.target}.`);
  } else if (ev.type === "node_start") {
    state.agentStates[ev.agent] = {
      status: ev.revisi ? "revising" : "running",
      detail: ev.label || "Bekerja...",
    };
    streamDot.dataset.state = ev.revisi ? "revising" : "running";
    streamText.textContent = `${AGENT_LABELS[ev.agent] || ev.agent}: ${ev.label || "Aktif"}`;
    syncStageState();
    updateHudAndSidebar();
    renderCrewsPanel();
  } else if (ev.type === "dispatch") {
    state.liveDecisions = [...state.liveDecisions, {
      nomor: ev.nomor, laporan: ev.laporan, ke: ev.to, perintah: ev.perintah, alasan: ev.keterangan, anggaran: ev.anggaran,
    }];
    state.liveBudget = ev.anggaran || state.liveBudget;
    const loopBack = ev.kind === "ulang";
    if (loopBack) state.revisionActive = true;
    if (ev.to === "selesai") {
      state.agentStates.Koordinator = { status: "done", detail: "Hasil dikirim" };
    } else {
      state.agentStates.Koordinator = { status: "waiting", detail: `Menunggu laporan ${AGENT_LABELS[ev.to]}` };
      state.agentStates[ev.to] = { status: "assigned", detail: `Tugas: ${ev.label}` };
    }
    stageDispatch(ev.to, ev.label, ev.kind);
    streamDot.dataset.state = loopBack ? "revising" : "running";
    streamText.textContent = `Koordinator → ${AGENT_LABELS[ev.to] || ev.to}: ${ev.label}`;
    syncStageState();
    updateHudAndSidebar();
  } else if (ev.type === "gateway_call") {
    spawnStagePacket(ev.agent, ev.gateway, "gateway");
    if (state.gatewayStates[ev.gateway]) {
      state.gatewayStates[ev.gateway].latency_ms = ev.duration_ms;
    }
  } else if (ev.type === "node_end") {
    // Status Koordinator sudah diatur oleh event dispatch.
    if (ev.agent !== "Koordinator") {
      state.agentStates[ev.agent] = { status: "done", detail: ev.summary || "Selesai" };
      spawnStagePacket(ev.agent, "Koordinator", "report");
    }
    syncStageState();
    updateHudAndSidebar();
  } else if (ev.type === "run_done") {
    if (ev.snapshot) applySnapshot(ev.snapshot);
    state.selectedTaskId = ev.task?.id || state.selectedTaskId;
    state.expandedTaskId = ev.task?.id || state.expandedTaskId;
    streamDot.dataset.state = "idle";
    const hasil = ev.task?.result;
    streamText.textContent = hasil?.kursus?.length
      ? `Selesai · ${hasil.kursus[0].judul}`
      : "Selesai · perlu penyesuaian waktu/target";
    announce("Eksekusi agen selesai.");
  } else if (ev.type === "run_error") {
    setError(ev.error || "Terjadi kesalahan saat menjalankan alur.");
    fetchSnapshot({ preserveError: true });
  }
}

// Render Panels
function renderAllPanels() {
  renderTasksPanel();
  renderCalendarPanel();
  renderTokensPanel();
  renderCrewsPanel();
  renderGatewaysPanel();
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
  const p1 = el("button", "Preset: SQL (4j x 5m)", "secondary-btn");
  p1.type = "button";
  p1.disabled = state.running;
  p1.addEventListener("click", () => runOfficeStream({
    preferensi: "skill",
    target: "SQL",
    skill: "",
    jam: 4,
    minggu: 5,
    pertanyaan: "Kursus mana yang membahas SQL?",
  }));

  const p2 = el("button", "Preset: Data Analyst (Revisi)", "secondary-btn");
  p2.type = "button";
  p2.disabled = state.running;
  p2.addEventListener("click", () => runOfficeStream({
    preferensi: "karier",
    target: "Data Analyst",
    skill: "Excel",
    jam: 4,
    minggu: 4,
    pertanyaan: "Kursus mana yang cocok untuk memulai?",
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
      el("h3", "Belum ada tugas di antrean"),
      el("p", "Klik + Misi Baru atau pilih salah satu preset di atas untuk menjalankan Koordinator dan 4 agen NgeAI Yuk."),
    );
    panel.append(empty);
    return;
  }

  const list = el("ul", "", "list-stack");
  for (const task of filtered) {
    const li = el("li", "", "row-card");
    const head = el("div", "", "row-head");
    const left = el("div");
    left.append(
      el("div", `${task.profil.target} (${task.profil.preferensi === "skill" ? "Pilih skill" : "Bantu pilihkan skill"})`, "row-title"),
      el("div", `${task.profil.jam} jam/minggu · ${task.profil.minggu} minggu`, "row-sub"),
    );
    const [badgeText, tone] = taskStatusBadge(task.status);
    const statusEl = el("span", badgeText, "status-text");
    statusEl.dataset.tone = tone;
    head.append(left, statusEl);
    li.append(head);

    const actions = el("div", "", "inline-actions");
    const runBtn = el("button", task.status === "queued" ? "Jalankan" : "Jalankan Ulang", "secondary-btn");
    runBtn.type = "button";
    runBtn.disabled = state.running;
    runBtn.addEventListener("click", () => runOfficeStream({ task_id: task.id }));

    const detailBtn = el("button", state.expandedTaskId === task.id ? "Tutup Detail" : "Detail", "secondary-btn");
    detailBtn.type = "button";
    detailBtn.addEventListener("click", () => {
      state.expandedTaskId = state.expandedTaskId === task.id ? null : task.id;
      if (task.result?.jadwal?.length) {
        state.selectedTaskId = task.id;
        syncStageState();
        updateHudAndSidebar();
      }
      renderTasksPanel();
    });

    const delBtn = el("button", "Hapus", "secondary-btn");
    delBtn.type = "button";
    delBtn.disabled = state.running;
    delBtn.addEventListener("click", () => deleteTask(task.id));

    actions.append(runBtn, detailBtn, delBtn);
    li.append(actions);

    if (state.expandedTaskId === task.id) {
      const box = el("div", "", "detail-box");
      if (task.error) {
        box.append(el("p", `Galat: ${task.error}`));
      } else if (task.result) {
        const res = task.result;
        box.append(el("p", res.draft_tujuan || ""));
        if (res.kursus?.length) {
          const c = res.kursus[0];
          const courseRow = el("div");
          courseRow.append(safeCourseLink(c.judul, c.url), el("p", `${c.level} · ${c.jam} jam · status ${res.status_rencana}`));
          box.append(courseRow);
        } else {
          box.append(el("p", `Status rencana: ${res.status_rencana || "belum tersedia"}`));
        }
        if (res.jawaban?.status === "ditemukan") {
          box.append(el("p", `Jawaban ${res.jawaban.model || "LLM"}: ${res.jawaban.kursus} (${res.jawaban.skill}, ${res.jawaban.jam} jam)`));
        } else if (res.jawaban?.status === "bypassed") {
          box.append(el("p", "Jawaban LLM: dilewati (mode hemat gateway)."));
        }
        if (task.trace?.length) {
          const steps = task.trace.filter((e) => e.type === "dispatch" || (e.type === "node_end" && e.agent !== "Koordinator"));
          const traceUl = el("ul", "", "list-stack");
          for (const st of steps) {
            const label = st.type === "dispatch"
              ? `${st.nomor}. Koordinator → ${AGENT_LABELS[st.to] || st.to}: ${st.label}. ${st.keterangan}`
              : `   ${AGENT_LABELS[st.agent] || st.agent} melapor: ${st.summary} (${st.duration_ms} ms)`;
            traceUl.append(el("li", label, st.type === "dispatch" ? "row-sub trace-dispatch" : "row-sub"));
          }
          box.append(traceUl);
        }
      } else {
        box.append(el("p", "Tugas masih dalam antrean dan belum dijalankan."));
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
      el("p", "Jalankan minimal satu tugas di panel Tasks agar Penyusun Roadmap membagi jam belajar ke kalender."),
    );
    panel.append(empty);
    return;
  }

  const activeTask = scheduledTasks.find((t) => t.id === state.selectedTaskId) || scheduledTasks[0];
  state.selectedTaskId = activeTask.id;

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
    state.selectedTaskId = taskSel.value;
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
        const b = el("button", `${hit.hours}j`, "secondary-btn");
        b.type = "button";
        b.style.minHeight = "28px";
        b.style.padding = "0.1rem 0.3rem";
        b.style.fontSize = "0.75rem";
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
      el("h3", "Belum ada data inferensi LLM"),
      el("p", "Jalankan satu misi dengan LLM aktif untuk mencatat jumlah prompt token, completion token, dan kecepatan inferensi."),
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
    ["Total Prompt Token", String(totalPrompt)],
    ["Total Completion Token", String(totalComp)],
    ["Total Token Sesi", String(totalAll)],
    ["Biaya Inferensi", "≈ Rp 0"],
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
    el("span", `Context window terakhir (${latest.target})`),
    el("strong", `${latest.total_tokens} / ${latest.ctx_size} ctx`),
  );
  const track = el("div", "", "meter-track");
  const fill = el("span", "", "meter-fill");
  fill.style.width = `${pct}%`;
  track.append(fill);
  const perf = el(
    "p",
    `Kecepatan ${latest.predicted_per_second} tok/dtk · prompt ${latest.prompt_ms} ms · generate ${latest.predicted_ms} ms · FAISS ${latest.rag_ms} ms`,
    "row-sub",
  );
  meter.append(mRow, track, perf);
  panel.append(meter);

  const chartCard = el("div", "", "chart-card");
  chartCard.append(el("h3", "Pemakaian token LLM per eksekusi (Prompt vs Completion)"));
  const recent = tokens.slice(0, 6).reverse();
  const maxVal = Math.max(10, ...recent.map((r) => r.total_tokens));
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 420 150");
  svg.setAttribute("class", "token-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Grafik batang token prompt dan completion per eksekusi");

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
    rPrompt.setAttribute("fill", "#2f6e4d");

    const rComp = document.createElementNS(svgNS, "rect");
    rComp.setAttribute("x", String(x));
    rComp.setAttribute("y", String(120 - pH - cH));
    rComp.setAttribute("width", String(barWidth));
    rComp.setAttribute("height", String(cH));
    rComp.setAttribute("rx", "3");
    rComp.setAttribute("fill", "#4cc380");

    const txt = document.createElementNS(svgNS, "text");
    txt.setAttribute("x", String(x + barWidth / 2));
    txt.setAttribute("y", "138");
    txt.setAttribute("text-anchor", "middle");
    txt.setAttribute("fill", "#a6b9af");
    txt.setAttribute("font-size", "10");
    txt.textContent = item.target.slice(0, 8);

    const valTxt = document.createElementNS(svgNS, "text");
    valTxt.setAttribute("x", String(x + barWidth / 2));
    valTxt.setAttribute("y", String(Math.max(12, 114 - pH - cH)));
    valTxt.setAttribute("text-anchor", "middle");
    valTxt.setAttribute("fill", "#eef3ed");
    valTxt.setAttribute("font-size", "10");
    valTxt.textContent = String(item.total_tokens);

    svg.append(rPrompt, rComp, txt, valTxt);
  });
  chartCard.append(svg);
  panel.append(chartCard);

  const table = el("table", "", "data-table");
  const thead = el("thead");
  const hr = el("tr");
  for (const h of ["Target", "Prompt", "Comp", "Total", "tok/s"]) hr.append(el("th", h));
  thead.append(hr);
  table.append(thead);

  const tbody = el("tbody");
  for (const t of tokens.slice(0, 10)) {
    const tr = el("tr");
    tr.append(
      el("td", t.target),
      el("td", String(t.prompt_tokens)),
      el("td", String(t.completion_tokens)),
      el("td", String(t.total_tokens)),
      el("td", String(t.predicted_per_second)),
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
    el("div", "Anggaran Revisi Koordinator", "row-title"),
    el("p", "Tentukan berapa kali Koordinator boleh meminta Pencarian Kursus RAG mencari ulang jika Penyusun Roadmap melaporkan total jam melebihi anggaran.", "row-sub"),
  );
  const seg = el("div", "", "segmented");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Batas maksimum revisi LangGraph");
  for (const val of [0, 1, 2]) {
    const b = el("button", `${val}x Revisi`);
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
    left.append(el("div", crew.name, "row-title"), el("div", `${crew.role} · ${crew.station}`, "row-sub"));
    const stEl = el("span", live.status.toUpperCase(), "status-text");
    stEl.dataset.tone = live.status === "revising" ? "warn" : live.status === "error" ? "err" : "ok";
    head.append(left, stEl);
    li.append(head, el("p", crew.description, "row-sub"));

    const focusBtn = el("button", "Sorot Meja di Kantor", "secondary-btn");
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
  edgeBox.append(el("div", "Topologi Edge LangGraph", "row-title"));
  const edgeList = el("ul", "", "list-stack");
  for (const edge of edges) {
    edgeList.append(el("li", `${edge.from} -> ${edge.to} (${edge.label})`, "row-sub"));
  }
  edgeBox.append(edgeList);
  panel.append(edgeBox);
}

function renderGatewaysPanel() {
  const panel = document.querySelector("#panel-gateways");
  panel.replaceChildren();

  const gateways = state.snapshot?.gateways || [];
  const logs = state.snapshot?.gateway_logs || [];
  const llmEnabled = state.snapshot?.config?.llm_enabled ?? true;

  const ctrlCard = el("div", "", "row-card");
  const ctrlHead = el("div", "", "row-head");
  const checkBtn = el("button", "Cek Semua Gateway", "secondary-btn");
  checkBtn.type = "button";
  checkBtn.addEventListener("click", () => checkGateways());
  ctrlHead.append(el("div", "Kontrol Gateway Lokal", "row-title"), checkBtn);

  const llmSeg = el("div", "", "segmented");
  llmSeg.setAttribute("role", "group");
  llmSeg.setAttribute("aria-label", "Mode Gateway LLM");
  for (const [val, txt] of [[true, "LLM Aktif"], [false, "Lewati LLM (Mode Cepat)"]]) {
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
    left.append(el("div", gw.name, "row-title"), el("div", `${gw.kind} · ${gw.agents.join(", ")}`, "row-sub"));
    const tone = gw.status === "ready" ? "ok" : gw.status === "missing" ? "err" : gw.status === "bypassed" ? "muted" : "warn";
    const st = el("span", gw.status_label, "status-text");
    st.dataset.tone = tone;
    head.append(left, st);

    const focusBtn = el("button", "Sorot Rak Gateway", "secondary-btn");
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
  logCard.append(el("div", "Log Permintaan Gateway Terbaru", "row-title"));
  if (!logs.length) {
    logCard.append(el("p", "Belum ada log. Klik Cek Semua Gateway atau jalankan misi.", "row-sub"));
  } else {
    const table = el("table", "", "data-table");
    const tbody = el("tbody");
    for (const item of logs.slice(0, 8)) {
      const tr = el("tr");
      tr.append(
        el("td", item.gateway_id.replace("gw-", "")),
        el("td", item.status),
        el("td", `${item.duration_ms} ms`),
        el("td", (item.detail || "").slice(0, 32)),
      );
      tbody.append(tr);
    }
    table.append(tbody);
    logCard.append(table);
  }
  panel.append(logCard);
}

// Mission Dialog
function updateMissionFormMode() {
  const pref = missionForm.elements.preferensi.value;
  const career = pref === "karier";
  document.querySelector("#mission-target-label").textContent = career ? "Peran yang dituju" : "Skill yang ingin dipelajari";
  missionForm.elements.target.placeholder = career ? "Misalnya Data Analyst" : "Misalnya SQL atau Python";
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
      missionHint.textContent = career ? `${opt.kursus} kursus terkait di katalog.` : `${opt.kursus} kursus tersedia.`;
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
    if (dest === "dashboard") closeDrawer();
    else openDrawerPanel(dest);
  });
}

document.querySelector("#manage-crews-btn").addEventListener("click", () => openDrawerPanel("crews"));
hudTokenBtn.addEventListener("click", () => openDrawerPanel("tokens"));
closeDrawerBtn.addEventListener("click", closeDrawer);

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

hudQuickDemo.addEventListener("click", () => {
  runOfficeStream({
    preferensi: "karier",
    target: "Data Analyst",
    skill: "Excel",
    jam: 4,
    minggu: 4,
    pertanyaan: "Kursus mana yang cocok untuk memulai?",
  });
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
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || missionDialog.open) return;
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
function openMissionDialog() {
  missionFormError.hidden = true;
  renderMissionChips();
  missionDialog.showModal();
  setSidebarMobileOpen(false);
}
openMissionBtn.addEventListener("click", openMissionDialog);
mobileMissionBtn.addEventListener("click", openMissionDialog);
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

// Boot
initRenderers();
updateClock();
setInterval(updateClock, 15000);
fetchSnapshot();
loadCatalogLists();
