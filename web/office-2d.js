import { ALL_OBJECTS, OFFICE_OBJECTS, findObject, nearestPoint } from "/office-objects.js";

const STATUS_HEX = {
  idle: "#68778f",
  active: "#14161d",
  running: "#14161d",
  revising: "#33435d",
  blocked: "#58667d",
  fallback: "#58667d",
  done: "#1f2430",
  ready: "#14161d",
  standby: "#68778f",
  bypassed: "#8e9cb2",
  missing: "#1f2430",
  error: "#1f2430",
  assigned: "#33435d",
  waiting: "#68778f",
};

// Koordinat dunia identik dengan 3D office (34.2m x 21.0m): enam pod spesialis ditata dalam amfiteater dua sayap (01..06)
// mengelilingi plaza terbuka Koordinator agar jalur alur terlihat utuh tanpa tumpang tindih.
const NODES_2D = [
  { id: "Koordinator", type: "hub", x: 3.2, y: 0.3, w: 2.35, h: 1.32, label: "Koordinator" },
  { id: "Pemetaan_Karier", type: "crew", x: -2.8, y: -4.2, w: 2.72, h: 1.54, label: "01 · Pemetaan Karier" },
  { id: "Pencarian_Profil_RAG", type: "crew", x: 3.2, y: -4.8, w: 2.72, h: 1.54, label: "02 · Pencari Profil" },
  { id: "Analis_Pasar_Gaji", type: "crew", x: 9.2, y: -4.2, w: 2.72, h: 1.54, label: "03 · Analis Gaji" },
  { id: "Analis_Dampak_AI", type: "crew", x: 9.2, y: 4.8, w: 2.72, h: 1.54, label: "04 · Alat Bantu AI" },
  { id: "Validasi_Data", type: "crew", x: 3.2, y: 5.4, w: 2.72, h: 1.54, label: "05 · Pemeriksa Data" },
  { id: "Penyusun_Strategi", type: "crew", x: -2.8, y: 4.8, w: 2.72, h: 1.54, label: "06 · Penyusun Rencana" },
  { id: "gw-catalog-csv", type: "gateway", x: 7.8, y: -8.0, w: 2.15, h: 1.32, label: "Data Karier" },
  { id: "gw-faiss-bge", type: "gateway", x: 10.8, y: -8.0, w: 2.15, h: 1.32, label: "Pencari Cepat" },
  { id: "gw-qwen-llama", type: "gateway", x: 13.8, y: -8.0, w: 2.25, h: 1.32, label: "Asisten AI" },
];
const WORKERS = [
  "Pemetaan_Karier",
  "Pencarian_Profil_RAG",
  "Analis_Pasar_Gaji",
  "Analis_Dampak_AI",
  "Validasi_Data",
  "Penyusun_Strategi",
];
const EDGES_2D = [
  ...WORKERS.map((id) => ({ from: "Koordinator", to: id, kind: "dispatch" })),
  ...WORKERS.map((id) => ({ from: id, to: "Koordinator", kind: "report" })),
  { from: "Pemetaan_Karier", to: "gw-catalog-csv", kind: "gateway" },
  { from: "Pencarian_Profil_RAG", to: "gw-faiss-bge", kind: "gateway" },
  { from: "Pencarian_Profil_RAG", to: "gw-qwen-llama", kind: "gateway" },
  { from: "Analis_Pasar_Gaji", to: "gw-catalog-csv", kind: "gateway" },
  { from: "Analis_Dampak_AI", to: "gw-catalog-csv", kind: "gateway" },
  { from: "Validasi_Data", to: "gw-catalog-csv", kind: "gateway" },
];
// Jalur serah-terima balik antar meja (logis; perintahnya tetap lewat Koordinator).
const LOOP_ARCS = [
  ["Analis_Pasar_Gaji", "Pencarian_Profil_RAG"],
  ["Validasi_Data", "Pencarian_Profil_RAG"],
  ["Penyusun_Strategi", "Pencarian_Profil_RAG"],
  ["Penyusun_Strategi", "Pemetaan_Karier"],
];
const AGENT_SHORT = {
  Koordinator: "Koordinator",
  Pemetaan_Karier: "Pemetaan",
  Pencarian_Profil_RAG: "Pencari Profil",
  Analis_Pasar_Gaji: "Analis Gaji",
  Analis_Dampak_AI: "Analis AI",
  Validasi_Data: "Pemeriksa Data",
  Penyusun_Strategi: "Rencana",
  selesai: "Selesai",
};
const PERINTAH_ULANG = new Set(["cari_lebih_singkat", "cari_level_pemula", "cari_pengganti", "ganti_skill"]);
const ACTIVE_STATUSES = new Set(["running", "revising"]);
const COORD_HOME = { x: 3.2, z: 1.85 };

function laporanSingkat(laporan) {
  if (!laporan || laporan === "profil baru") return "Profil baru";
  const [agent, reason = ""] = laporan.split(":");
  return `${AGENT_SHORT[agent] || agent}: ${reason.replaceAll("_", " ")}`;
}

function nodeById(id) {
  return NODES_2D.find((n) => n.id === id);
}

// Offset a spoke sideways so the dispatch and report lines run side by side.
function spokeEnds(from, to, side) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 0.17 * side;
  const ny = (dx / len) * 0.17 * side;
  return { ax: from.x + nx, ay: from.y + ny, bx: to.x + nx, by: to.y + ny };
}

// Titik kontrol busur antar meja (koordinat dunia), dibelokkan ke sisi luar bila kedua meja sejajar.
function arcControl(fromId, toId) {
  const a = nodeById(fromId);
  const b = nodeById(toId);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (a.x === b.x) return { a, b, cx: mx + (a.x < 0 ? -2.6 : 2.6), cy: my };
  return { a, b, cx: mx - 0.9, cy: my - 0.6 };
}

function quadPoint(p0, c, p1, t) {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y };
}

function fitText(ctx, text, maxWidth) {
  let out = String(text || "");
  if (ctx.measureText(out).width <= maxWidth) return out;
  while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) out = out.slice(0, -1);
  return `${out}...`;
}

export class Office2D {
  constructor(container, { onSelect, onHover, onWalk, onProximity } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onWalk = onWalk;
    this.onProximity = onProximity;
    this.controlMode = "watcher";
    this.paused = false;
    this.disposed = false;
    this.active = false;
    this.selectedId = null;
    this.hoveredId = null;
    this.nearId = null;

    this.agentStates = {};
    this.gatewayStates = {};
    this.decisions = [];
    this.budget = null;
    this.timers = {};
    this.missionInfo = null;
    this.lightsOn = true;
    this.coordPos = { ...COORD_HOME };
    this.coordTarget = { ...COORD_HOME };
    this.coordCard = null;
    this.coordReturnAt = null;
    this.llmBypassed = false;
    this.revisionActive = false;
    this.packets = [];
    this.arcs = [];
    this.loopFlash = {};
    this.pokes = {};

    this.ceoPos = { x: -6.2, z: 0.4 };
    this.ceoTarget = null;
    this.ceoInput = { x: 0, z: 0 };

    this.pan = { x: 0.0, y: 0.0 };
    this.zoom = 0.88;
    this.drag = null;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "floorplan-canvas";
    this.canvas.setAttribute("aria-label", "Denah arsitektural 2D Virtual Office NgeAI Yuk");
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this._bindEvents();
    this.resize();
    this._loop();
  }

  _scale() {
    return Math.min(this.canvas.clientWidth / 35.5, this.canvas.clientHeight / 21.8) * this.zoom;
  }

  _worldToScreen(wx, wy) {
    const scale = this._scale();
    return {
      x: this.canvas.clientWidth / 2 + (wx + this.pan.x) * scale,
      y: this.canvas.clientHeight / 2 + (wy + this.pan.y) * scale,
      scale,
    };
  }

  _screenToWorld(sx, sy) {
    const scale = this._scale();
    return {
      x: (sx - this.canvas.clientWidth / 2) / scale - this.pan.x,
      y: (sy - this.canvas.clientHeight / 2) / scale - this.pan.y,
    };
  }

  _hitTest(sx, sy) {
    const pt = this._screenToWorld(sx, sy);
    const node = NODES_2D.find(
      (n) => pt.x >= n.x - n.w / 2 && pt.x <= n.x + n.w / 2 && pt.y >= n.y - n.h / 2 && pt.y <= n.y + n.h / 2,
    );
    if (node) return node.id;
    const obj = ALL_OBJECTS.find((o) => {
      const [x1, z1, x2, z2] = o.rect2d;
      return pt.x >= x1 && pt.x <= x2 && pt.y >= z1 && pt.y <= z2;
    });
    return obj?.id || null;
  }

  setControlMode(mode) {
    this.controlMode = mode === "ceo" ? "ceo" : "watcher";
    if (this.controlMode !== "ceo") {
      this.ceoInput = { x: 0, z: 0 };
      this.ceoTarget = null;
    }
  }

  setActive(active) {
    this.active = Boolean(active);
    if (!this.active) this.nearId = null;
  }

  setMoveInput(dx, dz) {
    this.ceoInput = { x: dx, z: dz };
  }

  nudgeCeo(dx, dz) {
    if (this.controlMode !== "ceo" || this.paused) return;
    this.ceoPos.x = Math.max(-15.4, Math.min(15.4, this.ceoPos.x + dx));
    this.ceoPos.z = Math.max(-8.8, Math.min(8.8, this.ceoPos.z + dz));
  }

  setCeoPosition(x, z) {
    this.ceoPos = { x, z };
  }

  getCeoPosition() {
    return { ...this.ceoPos };
  }

  updateState({ agentStates, gatewayStates, revisionActive, llmBypassed, decisions, budget } = {}) {
    if (Array.isArray(decisions)) {
      this.decisions = decisions;
      this.budget = budget || null;
    }
    if (agentStates) this.agentStates = agentStates;
    if (gatewayStates) this.gatewayStates = gatewayStates;
    if (typeof revisionActive === "boolean") this.revisionActive = revisionActive;
    if (typeof llmBypassed === "boolean") this.llmBypassed = llmBypassed;
  }

  setTimers(map) {
    this.timers = { ...(map || {}) };
  }

  setMission(info) {
    this.missionInfo = info || null;
  }

  setLights(on) {
    this.lightsOn = Boolean(on);
  }

  poke(id) {
    if (this.paused) return;
    this.pokes[id] = performance.now();
  }

  setSelected(id) {
    this.selectedId = id;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  spawnPacket(fromId, toId, variant = "flow", { reverse = false, delay = 0 } = {}) {
    if (this.paused) return;
    this.packets.push({ fromId, toId, variant, progress: 0, reverse, startAt: performance.now() + delay * 1000 });
  }

  // Serah-terima logis antar meja: map tugas berjalan di busur dari agen pelapor ke agen berikutnya.
  handoff(fromId, toId, text, kind = "maju") {
    if (!WORKERS.includes(fromId) || !WORKERS.includes(toId) || fromId === toId) return;
    const now = performance.now();
    const key = `${fromId}->${toId}`;
    if (LOOP_ARCS.some(([a, b]) => `${a}->${b}` === key)) this.loopFlash[key] = now + 3400;
    this.arcs = this.arcs.filter((arc) => arc.key !== key);
    this.arcs.push({ key, fromId, toId, text, loop: kind === "ulang", start: now, until: now + 3600 });
  }

  dispatch(toId, label, kind = "maju") {
    const loop = kind === "ulang";
    const node = nodeById(toId);
    if (!node || toId === "selesai") {
      this.coordTarget = { ...COORD_HOME };
      this.coordCard = { text: "Selesai · hasil dikirim", loop: false, hideAt: performance.now() + 2400 };
      this.coordReturnAt = null;
      return;
    }
    // Stand at the edge of the desk that faces the console.
    const dx = COORD_HOME.x - node.x;
    const dy = COORD_HOME.z - node.y;
    const len = Math.hypot(dx, dy) || 1;
    this.coordTarget = { x: node.x + (dx / len) * 1.25, z: node.y + (dy / len) * 1.25 };
    this.coordCard = { text: label, loop, hideAt: null };
    this.coordReturnAt = null;
    this.spawnPacket("Koordinator", toId, loop ? "revisi" : "flow");
  }

  focusPreset(preset) {
    if (preset === "crews") {
      this.pan = { x: -3.2, y: -0.3 };
      this.zoom = 1.24;
    } else if (preset === "gateways") {
      this.pan = { x: -10.8, y: 7.4 };
      this.zoom = 1.52;
    } else {
      this.pan = { x: 0.0, y: 0.0 };
      this.zoom = 0.88;
    }
  }

  focusEntity(id) {
    const node = nodeById(id);
    const obj = node ? null : findObject(id);
    if (!node && !obj) return;
    this.pan = node ? { x: -node.x, y: -node.y } : { x: -obj.x, y: -obj.z };
    this.zoom = 1.4;
  }

  _bindEvents() {
    this._onDown = (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
    };
    this._onMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        const scale = this._scale();
        this.pan.x += dx / scale;
        this.pan.y += dy / scale;
        return;
      }
      const hitId = this._hitTest(sx, sy);
      if (hitId !== this.hoveredId) {
        this.hoveredId = hitId;
        this.canvas.style.cursor = hitId || this.controlMode === "ceo" ? "pointer" : "grab";
        this.onHover?.(hitId);
      }
    };
    this._onUp = (e) => {
      if (this.drag && !this.drag.moved) {
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const hitId = this._hitTest(sx, sy);
        if (hitId) {
          this.setSelected(hitId);
          this.onSelect?.(hitId);
        } else if (this.controlMode === "ceo") {
          const wpt = this._screenToWorld(sx, sy);
          const clampedX = Math.max(-15.4, Math.min(15.4, wpt.x));
          const clampedZ = Math.max(-8.8, Math.min(8.8, wpt.y));
          this.ceoTarget = { x: clampedX, z: clampedZ };
          this.onWalk?.({ x: clampedX, z: clampedZ });
        }
      }
      this.drag = null;
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.65, Math.min(2.4, this.zoom - e.deltaY * 0.0012));
    };

    this.canvas.style.cursor = "grab";
    this.canvas.addEventListener("pointerdown", this._onDown);
    this.canvas.addEventListener("pointermove", this._onMove);
    this.canvas.addEventListener("pointerup", this._onUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
  }

  resize() {
    if (this.disposed) return;
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _drawRoomRect(x1, y1, x2, y2, fill, stroke, label) {
    const ctx = this.ctx;
    const a = this._worldToScreen(x1, y1);
    const b = this._worldToScreen(x2, y2);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 10);
    ctx.fill();
    ctx.stroke();
    if (label) {
      ctx.fillStyle = this.lightsOn ? "#58667d" : "#cfd7e3";
      ctx.font = "700 12px 'DM Sans', sans-serif";
      ctx.fillText(label, a.x + 12, a.y + 20);
    }
  }

  _drawEdge(edge) {
    const ctx = this.ctx;
    const from = nodeById(edge.from);
    const to = nodeById(edge.to);
    if (!from || !to) return;
    const a = this._worldToScreen(from.x, from.y);
    const b = this._worldToScreen(to.x, to.y);

    ctx.save();
    if (edge.kind === "dispatch" || edge.kind === "report") {
      const hub = edge.kind === "dispatch" ? from : to;
      const desk = edge.kind === "dispatch" ? to : from;
      const e = spokeEnds(hub, desk, edge.kind === "dispatch" ? 1 : -1);
      const p1 = this._worldToScreen(e.ax, e.ay);
      const p2 = this._worldToScreen(e.bx, e.by);
      ctx.strokeStyle = edge.kind === "dispatch" ? (this.revisionActive ? "#58667d" : "#68778f") : "#8e9cb2";
      ctx.lineWidth = 2.2;
      if (edge.kind === "report") ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else {
      const gw = this.gatewayStates[edge.to];
      const bypassed = edge.to === "gw-qwen-llama" && this.llmBypassed;
      const warn = gw?.status === "fallback" || gw?.status === "error";
      ctx.strokeStyle = bypassed ? "#8e9cb2" : warn ? STATUS_HEX[gw.status] : "#68778f";
      ctx.lineWidth = 1.8;
      if (bypassed) ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _arcScreen(fromId, toId) {
    const { a, b, cx, cy } = arcControl(fromId, toId);
    return {
      p0: this._worldToScreen(a.x, a.y),
      c: this._worldToScreen(cx, cy),
      p1: this._worldToScreen(b.x, b.y),
    };
  }

  _drawLoopArcs(now) {
    const ctx = this.ctx;
    for (const [fromId, toId] of LOOP_ARCS) {
      const key = `${fromId}->${toId}`;
      const hot = (this.loopFlash[key] || 0) > now;
      const { p0, c, p1 } = this._arcScreen(fromId, toId);
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = hot ? "#33435d" : "rgba(88, 102, 125, 0.36)";
      ctx.lineWidth = hot ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(c.x, c.y, p1.x, p1.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawHandoffs(now) {
    const ctx = this.ctx;
    this.arcs = this.arcs.filter((arc) => arc.until > now);
    for (const arc of this.arcs) {
      const { p0, c, p1 } = this._arcScreen(arc.fromId, arc.toId);
      const color = arc.loop ? "#8b2b2c" : "#14161d";
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(c.x, c.y, p1.x, p1.y);
      ctx.stroke();
      ctx.restore();

      const t = this.paused ? 0.5 : Math.min(1, (now - arc.start) / 1800);
      const pt = quadPoint(p0, c, p1, t);
      ctx.fillStyle = color;
      ctx.fillRect(pt.x - 7, pt.y - 5, 14, 10);
      ctx.font = "600 10.5px 'DM Sans', sans-serif";
      const text = fitText(ctx, arc.text, 190);
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = arc.loop ? "#f9eeee" : "#ffffff";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pt.x - tw / 2, pt.y - 30, tw, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#14161d";
      ctx.textAlign = "center";
      ctx.fillText(text, pt.x, pt.y - 17);
      ctx.textAlign = "left";
    }
  }

  _drawPackets(now) {
    const ctx = this.ctx;
    for (let i = this.packets.length - 1; i >= 0; i -= 1) {
      const pkt = this.packets[i];
      if (now < pkt.startAt) continue;
      if (!this.paused) pkt.progress += 0.026;
      if (pkt.progress >= 1) {
        this.packets.splice(i, 1);
        continue;
      }
      const from = nodeById(pkt.fromId);
      const to = nodeById(pkt.toId);
      if (!from || !to) continue;
      let a = this._worldToScreen(from.x, from.y);
      let b = this._worldToScreen(to.x, to.y);
      if (from.type === "hub" || to.type === "hub") {
        const hub = from.type === "hub" ? from : to;
        const desk = from.type === "hub" ? to : from;
        const e = spokeEnds(hub, desk, from.type === "hub" ? 1 : -1);
        const hubEnd = this._worldToScreen(e.ax, e.ay);
        const deskEnd = this._worldToScreen(e.bx, e.by);
        a = from.type === "hub" ? hubEnd : deskEnd;
        b = from.type === "hub" ? deskEnd : hubEnd;
      }
      const t = pkt.reverse ? 1 - pkt.progress : pkt.progress;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      ctx.fillStyle = {
        revisi: "#8b2b2c", report: "#33435d", gateway: "#68778f", reply: "#8e9cb2", fallback: "#8b2b2c", error: "#702022",
      }[pkt.variant] || "#14161d";
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _pokeOffset(id, now) {
    const start = this.pokes[id];
    if (!start) return 0;
    const t = (now - start) / 1000;
    if (t > 1.2) {
      delete this.pokes[id];
      return 0;
    }
    return Math.sin(t * 18) * 4 * (1 - t / 1.2);
  }

  _drawObjects(now) {
    const ctx = this.ctx;
    for (const obj of ALL_OBJECTS) {
      if (obj.id === "obj-decision-board") continue;
      const [x1, z1, x2, z2] = obj.rect2d;
      const a = this._worldToScreen(x1, z1);
      const b = this._worldToScreen(x2, z2);
      const dx = this._pokeOffset(obj.id, now);
      const selected = this.selectedId === obj.id || this.nearId === obj.id;
      ctx.save();
      ctx.translate(dx, 0);
      if (obj.action === "plant") {
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        const r = (b.x - a.x) / 2;
        ctx.fillStyle = "#dce3ed";
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#58667d";
        for (let i = 0; i < 6; i += 1) {
          const ang = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * r * 0.45, cy + Math.sin(ang) * r * 0.45, r * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (obj.action === "tasks") {
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#8e9cb2";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, (b.x - a.x) * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#14161d";
        ctx.font = "700 11px 'DM Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Meja Rapat", cx, cy + 4);
        ctx.textAlign = "left";
      } else {
        const fill = {
          calendar: "#ffffff", mission: "#f4f6f9", catalog: "#dce3ed", lights: this.lightsOn ? "#ffffff" : "#58667d",
        }[obj.action] || "#dce3ed";
        ctx.fillStyle = fill;
        ctx.strokeStyle = "#8e9cb2";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 4);
        ctx.fill();
        ctx.stroke();
        if (obj.action === "catalog") {
          const colors = ["#14161d", "#1f2430", "#33435d", "#58667d", "#68778f", "#8e9cb2"];
          const bw = (b.x - a.x - 8) / colors.length;
          colors.forEach((c, i) => {
            ctx.fillStyle = c;
            ctx.fillRect(a.x + 4 + i * bw, a.y + 3, bw - 2, b.y - a.y - 6);
          });
        }
        const text = { calendar: "Jadwal", mission: this.missionInfo?.title || "Meja Kamu", catalog: "", lights: "" }[obj.action];
        if (text) {
          ctx.fillStyle = "#14161d";
          ctx.font = "700 10.5px 'DM Sans', sans-serif";
          ctx.save();
          if (obj.action === "calendar") {
            ctx.translate((a.x + b.x) / 2 + 4, (a.y + b.y) / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = "center";
            ctx.fillText(text, 0, 0);
          } else {
            ctx.fillText(fitText(ctx, text, b.x - a.x - 10), a.x + 5, (a.y + b.y) / 2 + 4);
          }
          ctx.restore();
        }
      }
      if (selected) {
        ctx.strokeStyle = "#14161d";
        ctx.lineWidth = 2.4;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(a.x - 3, a.y - 3, b.x - a.x + 6, b.y - a.y + 6);
      }
      ctx.restore();
    }
  }

  _drawBubble(cx, topY, text, tone) {
    const ctx = this.ctx;
    ctx.font = "600 10.5px 'DM Sans', sans-serif";
    const label = fitText(ctx, text, 200);
    const tw = ctx.measureText(label).width + 14;
    const colors = {
      err: ["#dce3ed", "#1f2430", "#14161d"],
      warn: ["#edf1f6", "#58667d", "#14161d"],
      run: ["#ffffff", "#14161d", "#14161d"],
      assigned: ["#ffffff", "#33435d", "#14161d"],
    }[tone];
    ctx.fillStyle = colors[0];
    ctx.strokeStyle = colors[1];
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, topY - 24, tw, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors[2];
    ctx.textAlign = "center";
    ctx.fillText(label, cx, topY - 11);
    ctx.textAlign = "left";
  }

  _drawNodes(now) {
    const ctx = this.ctx;
    const pulse = this.paused ? 0.5 : (Math.sin(now / 240) + 1) / 2;
    const bubbles = [];
    for (const node of NODES_2D) {
      const c = this._worldToScreen(node.x, node.y);
      const rw = node.w * c.scale;
      const rh = node.h * c.scale;
      const x = c.x - rw / 2;
      const y = c.y - rh / 2;
      const isAgent = node.type === "crew" || node.type === "hub";
      const state = isAgent ? this.agentStates[node.id] : this.gatewayStates[node.id];
      const status = state?.status || (isAgent ? "idle" : "standby");
      const color = STATUS_HEX[status] || STATUS_HEX.idle;
      const isSelected = this.selectedId === node.id || this.nearId === node.id;
      const blocker = isAgent ? state?.blocker : null;
      const blocked = status === "blocked" || status === "error" || Boolean(blocker);
      const tone = status === "error" || blocker?.tone === "err" ? "err" : "warn";

      // Pendar slate monokromatik saat bekerja, halo garis putus-putus saat terhambat.
      if (isAgent && ACTIVE_STATUSES.has(status)) {
        ctx.save();
        ctx.shadowColor = status === "revising" ? "#58667d" : "#14161d";
        ctx.shadowBlur = 8 + pulse * 10;
        ctx.strokeStyle = status === "revising" ? "#58667d" : "#14161d";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 3, rw + 6, rh + 6, 11);
        ctx.stroke();
        ctx.restore();
      }
      if (blocked) {
        ctx.save();
        ctx.strokeStyle = tone === "err" ? "#1f2430" : "#58667d";
        ctx.globalAlpha = 0.45 + pulse * 0.55;
        ctx.lineWidth = 2.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.roundRect(x - 6, y - 6, rw + 12, rh + 12, 13);
        ctx.stroke();
        ctx.restore();
      }
      if (!isAgent && (status === "fallback" || status === "error")) {
        ctx.save();
        ctx.globalAlpha = 0.45 + pulse * 0.55;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x - 5, y - 5, rw + 10, rh + 10, 12);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = this.lightsOn
        ? (node.type === "hub" ? "#edf1f6" : "#ffffff")
        : (node.type === "hub" ? "#1f2430" : "#14161d");
      ctx.strokeStyle = isSelected ? "#14161d" : (this.lightsOn ? "#cfd7e3" : color);
      ctx.lineWidth = isSelected ? 2.8 : 1.8;
      ctx.beginPath();
      ctx.roundRect(x, y, rw, rh, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 12, y + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.lightsOn ? "#14161d" : "#f4f6f9";
      ctx.font = "700 12px 'DM Sans', sans-serif";
      const timer = this.timers[node.id];
      ctx.fillText(fitText(ctx, node.label, rw - (timer ? 76 : 30)), x + 21, y + 20);
      if (timer) {
        ctx.font = "600 10.5px 'DM Sans', sans-serif";
        ctx.textAlign = "right";
        ctx.fillStyle = this.lightsOn ? "#58667d" : "#cfd7e3";
        ctx.fillText(timer, x + rw - 8, y + 20);
        ctx.textAlign = "left";
      }

      const sub = isAgent
        ? (blocker ? blocker.title : state?.detail || (node.type === "hub" ? "Siaga di konsol" : "Siaga"))
        : (state?.status_label || "Siap");
      ctx.fillStyle = blocker
        ? (tone === "err" ? "#14161d" : "#33435d")
        : (this.lightsOn ? "#58667d" : "#cfd7e3");
      ctx.font = "500 11px 'DM Sans', sans-serif";
      ctx.fillText(fitText(ctx, sub, rw - 20), x + 10, y + rh - 12);
      if (isAgent && state?.step && node.type === "crew") {
        ctx.fillStyle = this.lightsOn ? "#33435d" : "#8e9cb2";
        ctx.font = "600 10px 'DM Sans', sans-serif";
        ctx.fillText(`Langkah ${state.step}`, x + 10, y + rh - 27);
      }

      if (blocked) {
        ctx.fillStyle = tone === "err" ? "#14161d" : "#33435d";
        ctx.beginPath();
        ctx.arc(x + rw - 4, y + 4, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 13px 'DM Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("!", x + rw - 4, y + 9);
        ctx.textAlign = "left";
      }

      if (isAgent && node.type === "crew") {
        if (blocker) bubbles.push([c.x, y, blocker.title, tone]);
        else if (ACTIVE_STATUSES.has(status)) bubbles.push([c.x, y, state.detail || "Bekerja", "run"]);
      }
    }
    for (const b of bubbles) this._drawBubble(...b);
  }

  _drawPipelineBelt() {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < WORKERS.length - 1; i += 1) {
      const a = nodeById(WORKERS[i]);
      const b = nodeById(WORKERS[i + 1]);
      if (!a || !b) continue;
      const p1 = this._worldToScreen(a.x, a.y);
      const p2 = this._worldToScreen(b.x, b.y);
      const mx = (p1.x + p2.x) / 2 + (Math.abs(a.x - b.x) < 0.5 ? 26 : 0);
      const my = (p1.y + p2.y) / 2 + (Math.abs(a.y - b.y) < 1.2 ? (a.y < 0 ? -12 : 12) : 0);

      ctx.strokeStyle = this.lightsOn ? "rgba(31, 36, 48, 0.42)" : "rgba(142, 156, 178, 0.45)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
      ctx.stroke();

      const mid = quadPoint(p1, { x: mx, y: my }, p2, 0.52);
      const nxt = quadPoint(p1, { x: mx, y: my }, p2, 0.56);
      const ang = Math.atan2(nxt.y - mid.y, nxt.x - mid.x);
      ctx.save();
      ctx.translate(mid.x, mid.y);
      ctx.rotate(ang);
      ctx.fillStyle = this.lightsOn ? "#1f2430" : "#cfd7e3";
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -5.5);
      ctx.lineTo(-5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawScene() {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const now = performance.now();
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = this.lightsOn ? "#f4f6f9" : "#11131a";
    ctx.fillRect(0, 0, w, h);

    // Move CEO if keyboard held or click target set
    if (this.controlMode === "ceo" && !this.paused && (this.ceoInput.x !== 0 || this.ceoInput.z !== 0)) {
      this.ceoTarget = null;
      this.ceoPos.x = Math.max(-15.4, Math.min(15.4, this.ceoPos.x + this.ceoInput.x * 0.14));
      this.ceoPos.z = Math.max(-8.8, Math.min(8.8, this.ceoPos.z + this.ceoInput.z * 0.14));
    } else if (this.ceoTarget && !this.paused) {
      const dx = this.ceoTarget.x - this.ceoPos.x;
      const dz = this.ceoTarget.z - this.ceoPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        this.ceoTarget = null;
      } else {
        this.ceoPos.x += (dx / dist) * 0.13;
        this.ceoPos.z += (dz / dist) * 0.13;
      }
    }

    // Architectural rooms matching expanded 34.2m x 21.0m 3D diorama
    const rMain = this.lightsOn ? "#f4f6f9" : "#1a1f29";
    const rMeet = this.lightsOn ? "#edf1f6" : "#161a23";
    const rCeo = this.lightsOn ? "#edf1f6" : "#1d222e";
    const rData = this.lightsOn ? "#e8edf4" : "#141821";
    const rWall = this.lightsOn ? "#cfd7e3" : "#33435d";
    this._drawRoomRect(-8.4, -9.8, 16.6, 9.8, rMain, rWall, "");
    this._drawRoomRect(-16.6, -1.6, -8.4, 9.8, rMeet, rWall, "Ruang Rapat & Jadwal");
    this._drawRoomRect(-16.6, -9.8, -8.4, -1.6, rCeo, rWall, "Ruang Kamu");
    this._drawRoomRect(6.4, -9.4, 15.2, -6.6, rData, rWall, "Infrastruktur Data & AI");

    const wsLbl = this._worldToScreen(-7.9, -9.1);
    ctx.fillStyle = this.lightsOn ? "#58667d" : "#cfd7e3";
    ctx.font = "700 12px 'DM Sans', sans-serif";
    ctx.fillText("Arena Alur Tim AI (01 → 06)", wsLbl.x + 8, wsLbl.y);

    this._drawObjects(now);
    this._drawDecisionPanel(now);

    this._drawPipelineBelt();
    for (const edge of EDGES_2D) this._drawEdge(edge);
    this._drawLoopArcs(now);
    this._drawPackets(now);
    this._drawNodes(now);
    this._drawHandoffs(now);
    this._drawCoordinator();

    // Draw Kamu · CEO marker
    const ceoScreen = this._worldToScreen(this.ceoPos.x, this.ceoPos.z);
    ctx.fillStyle = "#14161d";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ceoScreen.x, ceoScreen.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cfd7e3";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(ceoScreen.x - 38, ceoScreen.y - 31, 76, 17, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#14161d";
    ctx.font = "700 10px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Kamu", ceoScreen.x, ceoScreen.y - 20);
    ctx.textAlign = "left";

    this._checkProximity();
  }

  _proximityPoints() {
    if (!this._points) {
      this._points = [
        ...ALL_OBJECTS.map((o) => ({ id: o.id, x: o.x, z: o.z, radius: o.action === "plant" ? 1.2 : 1.9 })),
        ...NODES_2D.map((n) => ({ id: n.id, x: n.x, z: n.y, radius: n.type === "gateway" ? 1.3 : n.type === "hub" ? 1.5 : 1.9 })),
      ];
    }
    return this._points;
  }

  _checkProximity() {
    if (this.active && this.controlMode === "ceo") {
      const near = nearestPoint(this._proximityPoints(), this.ceoPos.x, this.ceoPos.z);
      const nearId = near?.id || null;
      if (nearId !== this.nearId) {
        this.nearId = nearId;
        this.onProximity?.(nearId, "2d");
      }
    } else if (this.nearId) {
      this.nearId = null;
      if (this.active) this.onProximity?.(null, "2d");
    }
  }

  _drawCoordinator() {
    const ctx = this.ctx;
    const now = performance.now();
    if (!this.paused) {
      const dx = this.coordTarget.x - this.coordPos.x;
      const dz = this.coordTarget.z - this.coordPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.06) {
        const step = Math.min(dist, 0.12);
        this.coordPos.x += (dx / dist) * step;
        this.coordPos.z += (dz / dist) * step;
      } else if (this.coordCard && this.coordCard.hideAt === null && this.coordReturnAt === null
        && Math.hypot(this.coordPos.x - COORD_HOME.x, this.coordPos.z - COORD_HOME.z) > 0.1) {
        this.coordReturnAt = now + 450;
        this.coordCard.hideAt = now + 450;
      }
      if (this.coordReturnAt !== null && now >= this.coordReturnAt) {
        this.coordReturnAt = null;
        this.coordTarget = { ...COORD_HOME };
      }
      if (this.coordCard?.hideAt && now >= this.coordCard.hideAt) this.coordCard = null;
    }
    const c = this._worldToScreen(this.coordPos.x, this.coordPos.z);
    ctx.fillStyle = "#33435d";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (this.coordCard) {
      ctx.font = "600 10.5px 'DM Sans', sans-serif";
      const text = fitText(ctx, this.coordCard.text, 220);
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = this.coordCard.loop ? "#edf1f6" : "#ffffff";
      ctx.strokeStyle = this.coordCard.loop ? "#58667d" : "#14161d";
      ctx.beginPath();
      ctx.roundRect(c.x - tw / 2, c.y - 30, tw, 17, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#14161d";
      ctx.textAlign = "center";
      ctx.fillText(text, c.x, c.y - 18);
      ctx.textAlign = "left";
    }
  }

  _drawDecisionPanel(now) {
    const ctx = this.ctx;
    const obj = OFFICE_OBJECTS.find((o) => o.id === "obj-decision-board");
    const [x1, z1, x2, z2] = obj.rect2d;
    const dx = this._pokeOffset(obj.id, now);
    const a = this._worldToScreen(x1, z1);
    const b = this._worldToScreen(x2, z2);
    ctx.save();
    ctx.translate(dx, 0);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = this.selectedId === obj.id || this.nearId === obj.id ? "#14161d" : "#cfd7e3";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 10);
    ctx.fill();
    ctx.stroke();
    const width = b.x - a.x - 20;
    ctx.fillStyle = "#14161d";
    ctx.font = "700 12px 'DM Sans', sans-serif";
    ctx.fillText("Papan Keputusan Tim", a.x + 10, a.y + 20, width);
    let y = a.y + 38;
    if (this.budget) {
      const bt = this.budget;
      ctx.fillStyle = "#58667d";
      ctx.font = "600 10.5px 'DM Sans', sans-serif";
      ctx.fillText(`Langkah ${bt.langkah[0]}/${bt.langkah[1]} · Revisi ${bt.revisi[0]}/${bt.revisi[1]} · Mutu ${bt.mutu[0]}/${bt.mutu[1]} · Skill ${bt.skill[0]}/${bt.skill[1]}`, a.x + 10, y, width);
      y += 18;
    }
    const lineH = Math.max(14, Math.min(19, (b.y - y - 8) / 9));
    ctx.font = "500 10.5px 'DM Sans', sans-serif";
    if (!this.decisions.length) {
      ctx.fillStyle = "#68778f";
      ctx.fillText("Belum ada keputusan.", a.x + 10, y + 4, width);
    }
    for (const d of this.decisions.slice(-9)) {
      ctx.fillStyle = PERINTAH_ULANG.has(d.perintah) ? "#58667d" : "#14161d";
      ctx.fillText(`${d.nomor}. ${laporanSingkat(d.laporan)} → ${AGENT_SHORT[d.ke] || d.ke}`, a.x + 10, y + 4, width);
      y += lineH;
    }
    ctx.restore();
  }

  _loop() {
    if (this.disposed) return;
    this._drawScene();
    requestAnimationFrame(() => this._loop());
  }

  dispose() {
    this.disposed = true;
    this.canvas.removeEventListener("pointerdown", this._onDown);
    this.canvas.removeEventListener("pointermove", this._onMove);
    this.canvas.removeEventListener("pointerup", this._onUp);
    this.canvas.removeEventListener("wheel", this._onWheel);
    this.canvas.remove();
  }
}
