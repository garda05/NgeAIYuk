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
};

const NODES_2D = [
  { id: "Pemetaan_Skill", type: "crew", x: 1.6, y: -2.0, w: 2.35, h: 1.45, label: "Pemetaan Skill" },
  { id: "Pencarian_Kursus_RAG", type: "crew", x: 4.8, y: -2.0, w: 2.35, h: 1.45, label: "Pencarian RAG" },
  { id: "Penyusun_Roadmap", type: "crew", x: 4.8, y: 1.5, w: 2.35, h: 1.45, label: "Roadmap" },
  { id: "gw-catalog-csv", type: "gateway", x: 6.7, y: -4.2, w: 1.75, h: 1.25, label: "CSV 400" },
  { id: "gw-faiss-bge", type: "gateway", x: 8.65, y: -4.2, w: 1.75, h: 1.25, label: "FAISS · BGE" },
  { id: "gw-qwen-llama", type: "gateway", x: 10.6, y: -4.2, w: 1.95, h: 1.25, label: "LLM" },
];

const EDGES_2D = [
  { from: "Pemetaan_Skill", to: "Pencarian_Kursus_RAG", kind: "flow" },
  { from: "Pencarian_Kursus_RAG", to: "Penyusun_Roadmap", kind: "flow" },
  { from: "Penyusun_Roadmap", to: "Pencarian_Kursus_RAG", kind: "revisi" },
  { from: "Penyusun_Roadmap", to: "Pemetaan_Skill", kind: "revisi" },
  { from: "Pemetaan_Skill", to: "gw-catalog-csv", kind: "gateway" },
  { from: "Pencarian_Kursus_RAG", to: "gw-faiss-bge", kind: "gateway" },
  { from: "Pencarian_Kursus_RAG", to: "gw-qwen-llama", kind: "gateway" },
];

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

  updateState({ agentStates, gatewayStates, revisionActive, llmBypassed } = {}) {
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

  focusPreset(preset) {
    if (preset === "crews") {
      this.pan = { x: -3.2, y: 0.4 };
      this.zoom = 1.25;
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
    if (edge.kind === "revisi") {
      ctx.strokeStyle = this.revisionActive ? "#d48f2a" : "#b87a24";
      ctx.lineWidth = this.revisionActive ? 3 : 2;
      ctx.setLineDash([7, 5]);
      const ctrl = this._worldToScreen(7.0, -0.35);
      ctx.beginPath();
      ctx.moveTo(a.x + from.w * 0.48 * a.scale, a.y);
      ctx.quadraticCurveTo(ctrl.x, ctrl.y, b.x + to.w * 0.48 * b.scale, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#7a4e0c";
      ctx.font = "700 11.5px 'DM Sans', sans-serif";
      ctx.fillText("Revisi jika > batas", ctrl.x - 42, ctrl.y);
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

    // Koordinator marker
    const coordScreen = this._worldToScreen(-5.4, 2.3);
    ctx.fillStyle = "#2a7d6d";
    ctx.strokeStyle = "#eef3ed";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(coordScreen.x, coordScreen.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#14221c";
    ctx.fillRect(coordScreen.x - 36, coordScreen.y + 12, 72, 15);
    ctx.fillStyle = "#eef3ed";
    ctx.font = "600 10px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Koordinator", coordScreen.x, coordScreen.y + 23);
    ctx.textAlign = "left";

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
      const a = this._worldToScreen(from.x, from.y);
      const b = this._worldToScreen(to.x, to.y);
      const px = a.x + (b.x - a.x) * pkt.progress;
      const py = a.y + (b.y - a.y) * pkt.progress;
      ctx.fillStyle = pkt.variant === "revisi" ? "#d48f2a" : "#2fa866";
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
      const state = node.type === "crew" ? this.agentStates[node.id] : this.gatewayStates[node.id];
      const status = state?.status || (node.type === "crew" ? "idle" : "standby");
      const color = STATUS_HEX[status] || STATUS_HEX.idle;
      const isSelected = this.selectedId === node.id;

      ctx.fillStyle = "#14201b";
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

      const sub = node.type === "crew"
        ? (state?.detail || "Siaga")
        : (state?.status_label || "Siap");
      ctx.fillStyle = "#a5b8ae";
      ctx.font = "500 11px 'DM Sans', sans-serif";
      ctx.fillText(sub, x + 10, y + rh - 12, rw - 20);
    }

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
