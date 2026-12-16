const STATUS_HEX = {
  idle: "#3f6e56",
  active: "#2fa866",
  running: "#2fa866",
  revising: "#d48f2a",
  done: "#2fa866",
  ready: "#2fa866",
  standby: "#d48f2a",
  bypassed: "#6d7f76",
  missing: "#d6544d",
  error: "#d6544d",
  assigned: "#5b8fd6",
  waiting: "#7fb7a0",
};

// Same world coordinates as the 3D office: four desks around the Koordinator console.
const NODES_2D = [
  { id: "Koordinator", type: "hub", x: 3.1, y: 0.0, w: 1.9, h: 1.1, label: "Koordinator" },
  { id: "Pemetaan_Skill", type: "crew", x: 1.5, y: -2.3, w: 2.35, h: 1.45, label: "Pemetaan Skill" },
  { id: "Pencarian_Kursus_RAG", type: "crew", x: 4.7, y: -2.3, w: 2.35, h: 1.45, label: "Pencarian RAG" },
  { id: "Validasi_Kursus", type: "crew", x: 4.7, y: 2.3, w: 2.35, h: 1.45, label: "Validasi Kursus" },
  { id: "Penyusun_Roadmap", type: "crew", x: 1.5, y: 2.3, w: 2.35, h: 1.45, label: "Roadmap" },
  { id: "gw-catalog-csv", type: "gateway", x: 6.7, y: -4.2, w: 1.75, h: 1.25, label: "CSV 400" },
  { id: "gw-faiss-bge", type: "gateway", x: 8.65, y: -4.2, w: 1.75, h: 1.25, label: "FAISS · BGE" },
  { id: "gw-qwen-llama", type: "gateway", x: 10.6, y: -4.2, w: 1.95, h: 1.25, label: "LLM" },
];
const WORKERS = ["Pemetaan_Skill", "Pencarian_Kursus_RAG", "Validasi_Kursus", "Penyusun_Roadmap"];
const EDGES_2D = [
  ...WORKERS.map((id) => ({ from: "Koordinator", to: id, kind: "dispatch" })),
  ...WORKERS.map((id) => ({ from: id, to: "Koordinator", kind: "report" })),
  { from: "Pemetaan_Skill", to: "gw-catalog-csv", kind: "gateway" },
  { from: "Pencarian_Kursus_RAG", to: "gw-faiss-bge", kind: "gateway" },
  { from: "Pencarian_Kursus_RAG", to: "gw-qwen-llama", kind: "gateway" },
  { from: "Validasi_Kursus", to: "gw-catalog-csv", kind: "gateway" },
];
const AGENT_SHORT = {
  Koordinator: "Koordinator",
  Pemetaan_Skill: "Pemetaan",
  Pencarian_Kursus_RAG: "Pencarian",
  Validasi_Kursus: "Validasi",
  Penyusun_Roadmap: "Roadmap",
  selesai: "Selesai",
};
const PERINTAH_ULANG = new Set(["cari_lebih_singkat", "cari_pengganti_bahasa", "cari_pengganti", "ganti_skill"]);
const COORD_HOME = { x: 3.1, z: 0.85 };

function laporanSingkat(laporan) {
  if (!laporan || laporan === "profil baru") return "Profil baru";
  const [agent, reason = ""] = laporan.split(":");
  return `${AGENT_SHORT[agent] || agent}: ${reason.replaceAll("_", " ")}`;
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

export class Office2D {
  constructor(container, { onSelect, onHover, onWalk } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onWalk = onWalk;
    this.controlMode = "watcher";
    this.paused = false;
    this.disposed = false;
    this.selectedId = null;
    this.hoveredId = null;

    this.agentStates = {};
    this.gatewayStates = {};
    this.decisions = [];
    this.budget = null;
    this.coordPos = { ...COORD_HOME };
    this.coordTarget = { ...COORD_HOME };
    this.coordCard = null;
    this.coordReturnAt = null;
    this.llmBypassed = false;
    this.revisionActive = false;
    this.packets = [];

    this.ceoPos = { x: -0.9, z: 1.3 };
    this.ceoTarget = null;
    this.ceoInput = { x: 0, z: 0 };

    this.pan = { x: -0.6, y: 0.2 };
    this.zoom = 0.92;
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

  _worldToScreen(wx, wy) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const scale = Math.min(w / 24.5, h / 14.5) * this.zoom;
    return {
      x: w / 2 + (wx + this.pan.x) * scale,
      y: h / 2 + (wy + this.pan.y) * scale,
      scale,
    };
  }

  _screenToWorld(sx, sy) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const scale = Math.min(w / 24.5, h / 14.5) * this.zoom;
    return {
      x: (sx - w / 2) / scale - this.pan.x,
      y: (sy - h / 2) / scale - this.pan.y,
    };
  }

  _hitTest(sx, sy) {
    const pt = this._screenToWorld(sx, sy);
    return NODES_2D.find(
      (n) => pt.x >= n.x - n.w / 2 && pt.x <= n.x + n.w / 2 && pt.y >= n.y - n.h / 2 && pt.y <= n.y + n.h / 2,
    );
  }

  setControlMode(mode) {
    this.controlMode = mode === "ceo" ? "ceo" : "watcher";
    if (this.controlMode !== "ceo") {
      this.ceoInput = { x: 0, z: 0 };
      this.ceoTarget = null;
    }
  }

  setMoveInput(dx, dz) {
    this.ceoInput = { x: dx, z: dz };
  }

  nudgeCeo(dx, dz) {
    if (this.controlMode !== "ceo" || this.paused) return;
    this.ceoPos.x = Math.max(-9.8, Math.min(9.8, this.ceoPos.x + dx));
    this.ceoPos.z = Math.max(-5.2, Math.min(5.2, this.ceoPos.z + dz));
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

  setSelected(id) {
    this.selectedId = id;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  spawnPacket(fromId, toId, variant = "flow") {
    if (this.paused) return;
    this.packets.push({ fromId, toId, variant, progress: 0 });
  }

  dispatch(toId, label, kind = "maju") {
    const loop = kind === "ulang";
    const node = NODES_2D.find((n) => n.id === toId);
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
      this.pan = { x: -5.6, y: -0.6 };
      this.zoom = 1.3;
    } else if (preset === "gateways") {
      this.pan = { x: -8.2, y: 3.4 };
      this.zoom = 1.45;
    } else {
      this.pan = { x: -0.6, y: 0.2 };
      this.zoom = 0.92;
    }
  }

  focusEntity(id) {
    const node = NODES_2D.find((n) => n.id === id);
    if (!node) return;
    this.pan = { x: -node.x, y: -node.y };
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
        const scale = Math.min(rect.width / 24.5, rect.height / 14.5) * this.zoom;
        this.pan.x += dx / scale;
        this.pan.y += dy / scale;
        return;
      }
      const hit = this._hitTest(sx, sy);
      const hitId = hit?.id || null;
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
        const hit = this._hitTest(sx, sy);
        if (hit) {
          this.setSelected(hit.id);
          this.onSelect?.(hit.id);
        } else if (this.controlMode === "ceo") {
          const wpt = this._screenToWorld(sx, sy);
          const clampedX = Math.max(-9.8, Math.min(9.8, wpt.x));
          const clampedZ = Math.max(-5.2, Math.min(5.2, wpt.y));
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
      ctx.fillStyle = "#1c2b24";
      ctx.font = "700 12px 'DM Sans', sans-serif";
      ctx.fillText(label, a.x + 12, a.y + 20);
    }
  }

  _drawEdge(edge) {
    const ctx = this.ctx;
    const from = NODES_2D.find((n) => n.id === edge.from);
    const to = NODES_2D.find((n) => n.id === edge.to);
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
      ctx.strokeStyle = edge.kind === "dispatch" ? (this.revisionActive ? "#d48f2a" : "#1d7a4a") : "#4f9fc4";
      ctx.lineWidth = 2.2;
      if (edge.kind === "report") ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else {
      const bypassed = edge.to === "gw-qwen-llama" && this.llmBypassed;
      ctx.strokeStyle = bypassed ? "#7b8781" : edge.kind === "gateway" ? "#2e6d4d" : "#1d7a4a";
      ctx.lineWidth = edge.kind === "gateway" ? 1.8 : 2.6;
      if (bypassed) ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawScene() {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "#151c19";
    ctx.fillRect(0, 0, w, h);

    // Move CEO if keyboard held or click target set
    if (this.controlMode === "ceo" && !this.paused && (this.ceoInput.x !== 0 || this.ceoInput.z !== 0)) {
      this.ceoTarget = null;
      this.ceoPos.x = Math.max(-9.8, Math.min(9.8, this.ceoPos.x + this.ceoInput.x * 0.11));
      this.ceoPos.z = Math.max(-5.2, Math.min(5.2, this.ceoPos.z + this.ceoInput.z * 0.11));
    } else if (this.ceoTarget && !this.paused) {
      const dx = this.ceoTarget.x - this.ceoPos.x;
      const dz = this.ceoTarget.z - this.ceoPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        this.ceoTarget = null;
      } else {
        this.ceoPos.x += (dx / dist) * 0.1;
        this.ceoPos.z += (dz / dist) * 0.1;
      }
    }

    // Architectural rooms matching 3D diorama
    this._drawRoomRect(-4.4, -6.0, 12.1, 6.0, "#d9c6a6", "#2c3631", "");
    this._drawRoomRect(-10.8, -6.0, -4.4, 6.0, "#a5c0b1", "#2c3631", "Ruang Rapat & Roadmap");
    this._drawRoomRect(-4.4, -6.0, 0.2, -1.6, "#dfd0b4", "#3d5449", "Kantor CEO");
    this._drawRoomRect(5.45, -5.6, 11.9, -2.95, "#b5c3bc", "#355e49", "Zona Server Gateway");

    const wsLbl = this._worldToScreen(0.55, -5.35);
    ctx.fillStyle = "#1c2b24";
    ctx.font = "700 12px 'DM Sans', sans-serif";
    ctx.fillText("Ruang Kerja Agen", wsLbl.x, wsLbl.y);

    // Meeting table marker
    const mt = this._worldToScreen(-7.6, 1.2);
    ctx.fillStyle = "#1c382c";
    ctx.beginPath();
    ctx.arc(mt.x, mt.y, 1.3 * mt.scale, 0, Math.PI * 2);
    ctx.fill();

    this._drawDecisionPanel();

    // Edges
    for (const edge of EDGES_2D) this._drawEdge(edge);

    // Packets
    for (let i = this.packets.length - 1; i >= 0; i -= 1) {
      const pkt = this.packets[i];
      if (!this.paused) pkt.progress += 0.026;
      if (pkt.progress >= 1) {
        this.packets.splice(i, 1);
        continue;
      }
      const from = NODES_2D.find((n) => n.id === pkt.fromId);
      const to = NODES_2D.find((n) => n.id === pkt.toId);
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
      const px = a.x + (b.x - a.x) * pkt.progress;
      const py = a.y + (b.y - a.y) * pkt.progress;
      ctx.fillStyle = { revisi: "#d48f2a", report: "#6cc4ec", gateway: "#9fe0b8" }[pkt.variant] || "#2fa866";
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nodes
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
      const isSelected = this.selectedId === node.id;

      ctx.fillStyle = node.type === "hub" ? "#153e30" : "#14201b";
      ctx.strokeStyle = isSelected ? "#f2c94c" : color;
      ctx.lineWidth = isSelected ? 2.8 : 2;
      ctx.beginPath();
      ctx.roundRect(x, y, rw, rh, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 12, y + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#eef3ed";
      ctx.font = "700 12px 'DM Sans', sans-serif";
      ctx.fillText(node.label, x + 21, y + 20, rw - 28);

      const sub = isAgent
        ? (state?.detail || (node.type === "hub" ? "Siaga di konsol" : "Siaga"))
        : (state?.status_label || "Siap");
      ctx.fillStyle = "#a5b8ae";
      ctx.font = "500 11px 'DM Sans', sans-serif";
      ctx.fillText(sub, x + 10, y + rh - 12, rw - 20);
    }

    this._drawCoordinator();

    // Draw Kamu · CEO marker
    const ceoScreen = this._worldToScreen(this.ceoPos.x, this.ceoPos.z);
    ctx.fillStyle = "#f2c94c";
    ctx.strokeStyle = "#1a1608";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ceoScreen.x, ceoScreen.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f2c94c";
    ctx.fillRect(ceoScreen.x - 36, ceoScreen.y - 30, 72, 16);
    ctx.fillStyle = "#1a1608";
    ctx.font = "700 10px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Kamu · CEO", ceoScreen.x, ceoScreen.y - 19);
    ctx.textAlign = "left";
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
    ctx.fillStyle = "#2a7d6d";
    ctx.strokeStyle = "#eef3ed";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (this.coordCard) {
      ctx.font = "600 10.5px 'DM Sans', sans-serif";
      const text = this.coordCard.text.slice(0, 34);
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = this.coordCard.loop ? "#2e210e" : "#101c17";
      ctx.strokeStyle = this.coordCard.loop ? "#e0a448" : "#5b8fd6";
      ctx.beginPath();
      ctx.roundRect(c.x - tw / 2, c.y - 30, tw, 17, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#eef3ed";
      ctx.textAlign = "center";
      ctx.fillText(text, c.x, c.y - 18);
      ctx.textAlign = "left";
    }
  }

  _drawDecisionPanel() {
    const ctx = this.ctx;
    const a = this._worldToScreen(7.25, -2.35);
    const b = this._worldToScreen(11.95, 5.7);
    ctx.fillStyle = "#f7faf8";
    ctx.strokeStyle = "#153e30";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 10);
    ctx.fill();
    ctx.stroke();
    const width = b.x - a.x - 20;
    ctx.fillStyle = "#153e30";
    ctx.font = "700 12px 'DM Sans', sans-serif";
    ctx.fillText("Papan Keputusan Koordinator", a.x + 10, a.y + 20, width);
    let y = a.y + 38;
    if (this.budget) {
      const bt = this.budget;
      ctx.fillStyle = "#486155";
      ctx.font = "600 10.5px 'DM Sans', sans-serif";
      ctx.fillText(`Langkah ${bt.langkah[0]}/${bt.langkah[1]} · Revisi ${bt.revisi[0]}/${bt.revisi[1]} · Mutu ${bt.mutu[0]}/${bt.mutu[1]} · Skill ${bt.skill[0]}/${bt.skill[1]}`, a.x + 10, y, width);
      y += 18;
    }
    const lineH = Math.max(14, Math.min(19, (b.y - y - 8) / 9));
    ctx.font = "500 10.5px 'DM Sans', sans-serif";
    if (!this.decisions.length) {
      ctx.fillStyle = "#486155";
      ctx.fillText("Belum ada keputusan.", a.x + 10, y + 4, width);
    }
    for (const d of this.decisions.slice(-9)) {
      ctx.fillStyle = PERINTAH_ULANG.has(d.perintah) ? "#9a5f12" : "#1c2b24";
      ctx.fillText(`${d.nomor}. ${laporanSingkat(d.laporan)} → ${AGENT_SHORT[d.ke] || d.ke}`, a.x + 10, y + 4, width);
      y += lineH;
    }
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
