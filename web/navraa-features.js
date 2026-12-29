// Fitur interaktif terinspirasi Navraa yang diadaptasi 100% ke identitas monokromatik dingin
// dan data survei CSV karier teknologi Indonesia pada NgeAI Yuk:
// 1. Peta Tahapan Melengkung (Curved Milestone Trail) dengan maskot rubah tekno "Nara"
// 2. Uji Keputusan Karier CSV ("Salah itu tidak masalah" - umpan balik ramah non-punitif)
// 3. Pelacak Runtunan Belajar Mingguan (Sen..Min) & Liga Praktisi XP tersimpan di localStorage
// 4. Footer Panorama Mercusuar AI & Nara Berselancar bolak-balik di atas ombak perak-slate
// 5. Pengamat ScrollReveal & ViewportPause (hemat baterai 60fps, patuh prefers-reduced-motion)

const STORAGE_STREAK_KEY = "ngeai_runtunan_v1";

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function loadStreakState() {
  try {
    const raw = localStorage.getItem(STORAGE_STREAK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          days: Array.isArray(parsed.days) ? parsed.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [],
          xp: Math.max(0, Number(parsed.xp) || 0),
          answeredIds: Array.isArray(parsed.answeredIds) ? parsed.answeredIds : [],
          weekStamp: String(parsed.weekStamp || ""),
        };
      }
    }
  } catch (_e) {}
  return { days: [], xp: 0, answeredIds: [], weekStamp: "" };
}

function saveStreakState(st) {
  try {
    localStorage.setItem(STORAGE_STREAK_KEY, JSON.stringify(st));
  } catch (_e) {}
}

function currentMondayStamp() {
  const now = new Date();
  const day = now.getDay(); // 0=Min, 1=Sen..6=Sab
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const y = mon.getFullYear();
  const m = String(mon.getMonth() + 1).padStart(2, "0");
  const d = String(mon.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function todayMonIndex() {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 6 : jsDay - 1; // 0=Sen .. 6=Min
}

function ensureCurrentWeekState() {
  const st = loadStreakState();
  const stamp = currentMondayStamp();
  if (st.weekStamp && st.weekStamp !== stamp) {
    st.days = [];
    st.weekStamp = stamp;
    saveStreakState(st);
  } else if (!st.weekStamp) {
    st.weekStamp = stamp;
    saveStreakState(st);
  }
  return st;
}

// ============================================================================
// 1. Maskot Resmi NgeAI Yuk (Robot AI Nusantara: Helm Putih-Merah & Rompi Emas)
// ============================================================================

export function createNaraMascotSvg(pose = "perch") {
  const wrapper = document.createElement("span");
  wrapper.className = `nara-mascot nara-pose-${pose}`;
  wrapper.setAttribute("aria-hidden", "true");

  const isHint = pose === "hint";
  const isCheer = pose === "cheer";
  const isThink = pose === "think";

  const headTilt = isThink ? "rotate(-4 60 44)" : isHint ? "rotate(3 60 44)" : "rotate(0 60 44)";

  // Lengan putih robot dengan manset merah marun (#b91c1c)
  const leftArmSvg = isCheer
    ? `<g>
         <path d="M35 76 L20 55" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
         <path d="M35 76 L20 55" stroke="#18181b" stroke-width="10" stroke-linecap="round" opacity="0.12"/>
         <path d="M23 59 L18 52" stroke="#b91c1c" stroke-width="10.5" stroke-linecap="round"/>
       </g>`
    : isThink
      ? `<g>
           <path d="M35 78 Q24 72 36 63" stroke="#ffffff" stroke-width="9.5" stroke-linecap="round" fill="none"/>
           <circle cx="38" cy="62" r="5" fill="#b91c1c"/>
         </g>`
      : `<g>
           <path d="M36 76 L25 97" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
           <path d="M27 92 L24 98" stroke="#b91c1c" stroke-width="10.5" stroke-linecap="round"/>
         </g>`;

  const rightArmSvg = isCheer
    ? `<g>
         <path d="M85 76 L100 55" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
         <path d="M97 59 L102 52" stroke="#b91c1c" stroke-width="10.5" stroke-linecap="round"/>
       </g>`
    : pose === "perch"
      ? `<g>
           <path d="M84 76 L101 66" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
           <path d="M96 69 L103 65" stroke="#b91c1c" stroke-width="10.5" stroke-linecap="round"/>
         </g>`
      : `<g>
           <path d="M84 76 L95 97" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
           <path d="M93 92 L96 98" stroke="#b91c1c" stroke-width="10.5" stroke-linecap="round"/>
         </g>`;

  // Ekspresi mata OLED pada layar visor hitam
  const eyesOnVisor = isCheer
    ? `<g class="nara-eyes">
         <path d="M42 35 Q49 29 56 35" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" fill="none"/>
         <path d="M64 35 Q71 29 78 35" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" fill="none"/>
         <ellipse cx="49" cy="46" rx="5.8" ry="8.5" fill="#ffffff"/>
         <ellipse cx="49" cy="46.5" rx="3.7" ry="5.8" fill="#2c3e55"/>
         <circle cx="50.5" cy="43.5" r="1.6" fill="#ffffff"/>
         <ellipse cx="71" cy="46" rx="5.8" ry="8.5" fill="#ffffff"/>
         <ellipse cx="71" cy="46.5" rx="3.7" ry="5.8" fill="#2c3e55"/>
         <circle cx="72.5" cy="43.5" r="1.6" fill="#ffffff"/>
         <path d="M55 57 Q60 62 65 57" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" fill="none"/>
       </g>`
    : isHint
      ? `<g class="nara-eyes">
           <path d="M43 37 Q49 34 55 36" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" fill="none"/>
           <path d="M65 36 Q71 34 77 37" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" fill="none"/>
           <ellipse cx="49" cy="47" rx="5.4" ry="7.6" fill="#ffffff"/>
           <ellipse cx="49" cy="48" rx="3.4" ry="5" fill="#2c3e55"/>
           <ellipse cx="71" cy="47" rx="5.4" ry="7.6" fill="#ffffff"/>
           <ellipse cx="71" cy="48" rx="3.4" ry="5" fill="#2c3e55"/>
         </g>`
      : `<g class="nara-eyes">
           <path d="M43 ${isThink ? "33" : "35"} Q49 30 55 35" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" fill="none"/>
           <path d="M65 35 Q71 ${isThink ? "32" : "30"} 77 35" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" fill="none"/>
           <ellipse cx="49" cy="46.5" rx="5.6" ry="8.4" fill="#ffffff"/>
           <ellipse cx="49.3" cy="47.2" rx="3.6" ry="5.7" fill="#2c3e55"/>
           <circle cx="50.6" cy="44.2" r="1.4" fill="#ffffff"/>
           <ellipse cx="71" cy="46.5" rx="5.6" ry="8.4" fill="#ffffff"/>
           <ellipse cx="71.3" cy="47.2" rx="3.6" ry="5.7" fill="#2c3e55"/>
           <circle cx="72.6" cy="44.2" r="1.4" fill="#ffffff"/>
         </g>`;

  const sparkles = isCheer
    ? `<g class="nara-sparkles">
         <path d="M14 22 L17 16 L20 22 L17 28 Z" fill="#475569"/>
         <path d="M103 20 L106 14 L109 20 L106 26 Z" fill="#334155"/>
         <circle cx="22" cy="12" r="2" fill="#94a3b8"/>
         <circle cx="98" cy="11" r="2" fill="#64748b"/>
       </g>`
    : "";

  wrapper.innerHTML = `
    <svg viewBox="0 0 120 120" width="70" height="70" fill="none" xmlns="http://www.w3.org/2000/svg">
      ${sparkles}
      <!-- Lengan Kiri & Kanan Robot -->
      ${leftArmSvg}
      ${rightArmSvg}

      <!-- Badan: Kemeja Putih, Sabuk Merah-Hijau Tua, & Rompi Hitam Motif Emas Nusantara -->
      <g>
        <!-- Bahu & Kemeja Dalam Putih -->
        <path d="M36 74 C36 69, 44 67, 60 67 C76 67, 84 69, 84 74 L86 104 H34 Z" fill="#ffffff" stroke="#27272a" stroke-width="1.8"/>
        <!-- Kerah Kemeja -->
        <path d="M54 68 V74 H57 L60 80 L63 74 H66 V68" stroke="#71717a" stroke-width="1.3" fill="none"/>
        <!-- Sabuk Pinggang Hijau Gelap & Merah Marun -->
        <rect x="46" y="96" width="28" height="3.5" fill="#134e4a"/>
        <rect x="45" y="99.5" width="30" height="5" fill="#b91c1c"/>

        <!-- Rompi Adat Hitam Kiri -->
        <path d="M37 70 L50 69 L55 89 L50 105 H35 Z" fill="#111318" stroke="#18181b" stroke-width="1.2"/>
        <!-- Motif Oval & Bintang Berlian Emas Batik Asli Maskot Kiri -->
        <path d="M44 73 L46 75.5 L44 78 L42 75.5 Z" fill="#f4b04f"/>
        <ellipse cx="44.5" cy="86" rx="4.6" ry="7.2" stroke="#f4b04f" stroke-width="1.7" fill="none"/>
        <ellipse cx="44.5" cy="86" rx="2.3" ry="4.4" fill="#f4b04f"/>
        <path d="M44 96 L46 98.5 L44 101 L42 98.5 Z" fill="#f4b04f"/>

        <!-- Rompi Adat Hitam Kanan -->
        <path d="M83 70 L70 69 L65 89 L70 105 H85 Z" fill="#111318" stroke="#18181b" stroke-width="1.2"/>
        <!-- Motif Oval & Bintang Berlian Emas Batik Asli Maskot Kanan -->
        <path d="M76 73 L78 75.5 L76 78 L74 75.5 Z" fill="#f4b04f"/>
        <ellipse cx="75.5" cy="86" rx="4.6" ry="7.2" stroke="#f4b04f" stroke-width="1.7" fill="none"/>
        <ellipse cx="75.5" cy="86" rx="2.3" ry="4.4" fill="#f4b04f"/>
        <path d="M76 96 L78 98.5 L76 101 L74 98.5 Z" fill="#f4b04f"/>

        <!-- Kaki Dasar Robot -->
        <rect x="43" y="105" width="12" height="6" rx="3" fill="#18181b"/>
        <rect x="65" y="105" width="12" height="6" rx="3" fill="#18181b"/>
      </g>

      <!-- Kepala Helm Robot Putih-Merah & Layar Visor OLED Hitam -->
      <g transform="${headTilt}">
        <!-- Kubah Sensor Merah Atas -->
        <path d="M51 19 C51 14.5, 69 14.5, 69 19 L71 22 H49 Z" fill="#b91c1c" stroke="#18181b" stroke-width="1.6"/>

        <!-- Modul Telinga Kiri (Bawah Putih, Puncak Bertingkat Merah) -->
        <rect x="16" y="29" width="9" height="31" rx="4" fill="#ffffff" stroke="#18181b" stroke-width="1.7"/>
        <path d="M16 22 C16 19.5, 22 19.5, 22 22 V25 H25 V35 H16 Z" fill="#b91c1c" stroke="#18181b" stroke-width="1.6"/>

        <!-- Modul Telinga Kanan (Bawah Putih, Puncak Bertingkat Merah) -->
        <rect x="95" y="29" width="9" height="31" rx="4" fill="#ffffff" stroke="#18181b" stroke-width="1.7"/>
        <path d="M104 22 C104 19.5, 98 19.5, 98 22 V25 H95 V35 H104 Z" fill="#b91c1c" stroke="#18181b" stroke-width="1.6"/>

        <!-- Cangkang Helm Utama Putih -->
        <rect x="23" y="20" width="74" height="47" rx="21" fill="#ffffff" stroke="#18181b" stroke-width="2"/>
        <!-- Bayangan Halus Bawah Helm -->
        <path d="M30 61 C42 66, 78 66, 90 61" stroke="#e4e4e7" stroke-width="3" stroke-linecap="round"/>

        <!-- Layar Visor OLED Hitam Pekat -->
        <rect x="29" y="26" width="62" height="35" rx="15" fill="#090b10"/>

        <!-- Mata Digital & Alis -->
        ${eyesOnVisor}
      </g>
    </svg>
  `;
  return wrapper;
}

function createNodeIconSvg(kind) {
  if (kind === "check") {
    return `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.5 10.5L8.2 14.2L15.5 6.5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (kind === "trophy") {
    return `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6 3.5H14V8.2C14 10.4 12.2 12.2 10 12.2C7.8 12.2 6 10.4 6 8.2V3.5Z" stroke="currentColor" stroke-width="1.9"/><path d="M6 5.2H3.8C3.8 7.6 4.8 8.8 6 9.1M14 5.2H16.2C16.2 7.6 15.2 8.8 14 9.1M10 12.2V15.5M7 16.2H13" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
  }
  if (kind === "lock") {
    return `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="4.8" y="9" width="10.4" height="7.5" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M7 9V6.8C7 5.1 8.3 3.8 10 3.8C11.7 3.8 13 5.1 13 6.8V9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  return `<svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="4.5" y="3.8" width="11" height="12.4" rx="2" stroke="currentColor" stroke-width="1.9"/><path d="M7.5 7.8H12.5M7.5 10.8H12.5M7.5 13.5H10.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

// ============================================================================
// 2. Peta Tahapan Melengkung Dinamis & Mesin Animasi Alur S-Curve 60fps
// ============================================================================

let curvedStageInstanceSeq = 0;

function buildPlanTrailNodes(cappedWeeks, studiedSet, targetLabel) {
  const nodes = [];
  let activeIdx = -1;

  for (let i = 1; i <= cappedWeeks; i += 1) {
    const done = studiedSet.has(i);
    if (!done && activeIdx === -1) activeIdx = i - 1;
    nodes.push({
      index: i - 1,
      weekNo: i,
      label: `Minggu ${String(i).padStart(2, "0")}`,
      sub: done ? "Selesai dipelajari" : "Klik buka praktik",
      state: done ? "done" : "locked",
    });
  }

  const allDone = activeIdx === -1;
  const gateIdx = nodes.length;
  nodes.push({
    index: gateIdx,
    weekNo: null,
    label: "Siap Melamar",
    sub: allDone ? "Portofolio tuntas!" : `Target ${targetLabel}`,
    state: allDone ? "gate-active" : "gate",
  });

  if (allDone) {
    activeIdx = gateIdx;
  } else {
    nodes[activeIdx].state = "active";
    nodes[activeIdx].sub = "Tahap aktif saat ini";
  }

  return { nodes, activeIdx, allDone };
}

export function renderPlanCurvedTrail({ totalWeeks, studiedSet, targetLabel, onSelectWeek }) {
  const container = el("div", "", "plan-curved-trail-box");
  container.setAttribute("data-reveal", "");
  container.setAttribute("data-ambient-scene", "");
  container.dataset.shown = "true";

  const cappedWeeks = Math.min(Math.max(1, totalWeeks), 6);
  const initial = buildPlanTrailNodes(cappedWeeks, studiedSet, targetLabel);

  const headerRow = el("div", "", "curved-trail-head");
  const titleSpan = el(
    "span",
    "Peta langkah persiapanmu (klik titik minggu untuk langsung membuka panduan praktik)",
    "curved-trail-title",
  );
  const badgeSpan = el(
    "span",
    initial.allDone
      ? "Seluruh minggu inti tuntas dipelajari!"
      : `Posisi aktif: Minggu ${String(initial.activeIdx + 1).padStart(2, "0")} dari ${cappedWeeks}`,
    "curved-trail-badge",
  );
  headerRow.append(titleSpan, badgeSpan);
  container.append(headerRow);

  const stageCtrl = createCurvedNodesStageController(
    initial.nodes,
    initial.activeIdx,
    (nd) => {
      if (nd.weekNo && typeof onSelectWeek === "function") {
        onSelectWeek(nd.weekNo);
      }
    },
    { introFromStart: true },
  );
  container.append(stageCtrl.root);

  container.updateStudied = (nextStudiedSet) => {
    const next = buildPlanTrailNodes(cappedWeeks, nextStudiedSet, targetLabel);
    badgeSpan.textContent = next.allDone
      ? "Seluruh minggu inti tuntas dipelajari!"
      : `Posisi aktif: Minggu ${String(next.activeIdx + 1).padStart(2, "0")} dari ${cappedWeeks}`;
    stageCtrl.update(next.nodes, next.activeIdx, { animate: true });
  };

  return container;
}

function createSCurveSampler(coords) {
  const segCount = Math.max(0, coords.length - 1);
  const SAMPLES = 28;
  const segments = [];

  for (let i = 0; i < segCount; i += 1) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const midX = (p0.x + p1.x) / 2;

    const evalAt = (u) => {
      const inv = 1 - u;
      const b0 = inv * inv * inv;
      const b1 = 3 * inv * inv * u;
      const b2 = 3 * inv * u * u;
      const b3 = u * u * u;
      return {
        x: b0 * p0.x + (b1 + b2) * midX + b3 * p1.x,
        y: (b0 + b1) * p0.y + (b2 + b3) * p1.y,
      };
    };

    const lut = [{ u: 0, len: 0, x: p0.x, y: p0.y }];
    let accLen = 0;
    let prev = { x: p0.x, y: p0.y };
    for (let s = 1; s <= SAMPLES; s += 1) {
      const u = s / SAMPLES;
      const pt = evalAt(u);
      accLen += Math.hypot(pt.x - prev.x, pt.y - prev.y);
      lut.push({ u, len: accLen, x: pt.x, y: pt.y });
      prev = pt;
    }
    segments.push({ lut, totalLen: Math.max(1e-6, accLen), evalAt });
  }

  return function sampleAtCursor(cursor) {
    if (!coords.length) return { x: 0, y: 0, slopeDeg: 0 };
    if (segCount === 0 || cursor <= 0) {
      const nextY = coords[1] ? coords[1].y - coords[0].y : 0;
      const nextX = coords[1] ? coords[1].x - coords[0].x : 1;
      return { x: coords[0].x, y: coords[0].y, slopeDeg: (Math.atan2(nextY, nextX) * 180) / Math.PI };
    }
    if (cursor >= segCount) {
      const last = coords[segCount];
      const prev = coords[segCount - 1];
      return { x: last.x, y: last.y, slopeDeg: (Math.atan2(last.y - prev.y, last.x - prev.x) * 180) / Math.PI };
    }

    const segIdx = Math.min(segCount - 1, Math.floor(cursor));
    const localFrac = cursor - segIdx;
    const seg = segments[segIdx];
    const targetLen = localFrac * seg.totalLen;

    let lo = 0;
    let hi = seg.lut.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (seg.lut[mid].len <= targetLen) lo = mid;
      else hi = mid;
    }
    const a = seg.lut[lo];
    const b = seg.lut[hi];
    const span = Math.max(1e-6, b.len - a.len);
    const alpha = Math.min(1, Math.max(0, (targetLen - a.len) / span));
    const u = a.u + (b.u - a.u) * alpha;
    const pt = seg.evalAt(u);
    const ahead = seg.evalAt(Math.min(1, u + 0.02));
    const behind = seg.evalAt(Math.max(0, u - 0.02));
    const slopeDeg = (Math.atan2(ahead.y - behind.y, Math.max(0.5, ahead.x - behind.x)) * 180) / Math.PI;
    return { x: pt.x, y: pt.y, slopeDeg };
  };
}

function createCurvedNodesStageController(initialNodes, initialActiveIndex, onNodeClick, opts = {}) {
  const uid = ++curvedStageInstanceSeq;
  const wrap = el("div", "", "curved-map-stage");
  let currentNodes = initialNodes.map((n) => ({ ...n }));
  const count = currentNodes.length;
  const width = 880;
  const height = 164;
  const padX = 76;
  const stepX = count > 1 ? (width - padX * 2) / (count - 1) : 0;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  const coords = currentNodes.map((_, idx) => ({
    x: Math.round(padX + idx * stepX),
    y: idx % 2 === 0 ? 104 : 62,
  }));

  const sampleCurve = createSCurveSampler(coords);

  let fullPathD = "";
  if (count > 1) {
    fullPathD = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 0; i < count - 1; i += 1) {
      const p0 = coords[i];
      const p1 = coords[i + 1];
      const midX = ((p0.x + p1.x) / 2).toFixed(1);
      fullPathD += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
  }

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "curved-map-svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");

  const defs = document.createElementNS(svgNS, "defs");
  const gradId = `curved-navy-grad-${uid}`;
  const maskId = `curved-active-mask-${uid}`;

  const grad = document.createElementNS(svgNS, "linearGradient");
  grad.setAttribute("id", gradId);
  grad.setAttribute("x1", "0%");
  grad.setAttribute("y1", "0%");
  grad.setAttribute("x2", "100%");
  grad.setAttribute("y2", "0%");
  for (const [offset, color] of [["0%", "#243754"], ["52%", "#33435d"], ["100%", "#8b2b2c"]]) {
    const stop = document.createElementNS(svgNS, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", color);
    grad.append(stop);
  }
  defs.append(grad);

  const mask = document.createElementNS(svgNS, "mask");
  mask.setAttribute("id", maskId);
  const maskPath = document.createElementNS(svgNS, "path");
  if (fullPathD) maskPath.setAttribute("d", fullPathD);
  maskPath.setAttribute("pathLength", "100");
  maskPath.setAttribute("fill", "none");
  maskPath.setAttribute("stroke", "#ffffff");
  maskPath.setAttribute("stroke-width", "16");
  maskPath.setAttribute("stroke-linecap", "round");
  maskPath.setAttribute("stroke-dasharray", "100");
  maskPath.setAttribute("stroke-dashoffset", "100");
  mask.append(maskPath);
  defs.append(mask);
  svg.append(defs);

  let solidPath = null;
  let leadSparkOuter = null;
  let leadSparkCore = null;

  if (fullPathD) {
    const dotted = document.createElementNS(svgNS, "path");
    dotted.setAttribute("d", fullPathD);
    dotted.setAttribute("class", "curved-track-dotted");
    svg.append(dotted);

    solidPath = document.createElementNS(svgNS, "path");
    solidPath.setAttribute("d", fullPathD);
    solidPath.setAttribute("class", "curved-track-solid");
    solidPath.setAttribute("pathLength", "100");
    solidPath.setAttribute("stroke", `url(#${gradId})`);
    svg.append(solidPath);

    const pulseGroup = document.createElementNS(svgNS, "g");
    pulseGroup.setAttribute("mask", `url(#${maskId})`);
    const flowPulse = document.createElementNS(svgNS, "path");
    flowPulse.setAttribute("d", fullPathD);
    flowPulse.setAttribute("pathLength", "100");
    flowPulse.setAttribute("class", "curved-track-flow-pulse");
    pulseGroup.append(flowPulse);
    svg.append(pulseGroup);

    leadSparkOuter = document.createElementNS(svgNS, "circle");
    leadSparkOuter.setAttribute("r", "9");
    leadSparkOuter.setAttribute("class", "curved-lead-spark-halo");
    leadSparkCore = document.createElementNS(svgNS, "circle");
    leadSparkCore.setAttribute("r", "4.5");
    leadSparkCore.setAttribute("class", "curved-lead-spark-core");
    svg.append(leadSparkOuter, leadSparkCore);
  }

  const trackFrame = el("div", "", "curved-map-track");
  trackFrame.append(svg);

  // Maskot Penjelajah Persisten (Meluncur Mulus Mengikuti Lengkungan S-Curve)
  const travelerMascot = el("div", "", "curved-traveler-mascot");
  travelerMascot.setAttribute("aria-hidden", "true");
  let currentMascotPose = "";
  function setTravelerPose(pose) {
    if (currentMascotPose === pose) return;
    currentMascotPose = pose;
    travelerMascot.replaceChildren(createNaraMascotSvg(pose));
  }

  const list = el("ol", "", "curved-nodes-list");
  list.style.setProperty("--node-count", String(count));
  const slotRefs = [];

  currentNodes.forEach((nd, idx) => {
    const li = el("li", "", `curved-node-slot is-${nd.state} ${idx % 2 === 0 ? "is-valley" : "is-crest"}`);
    const leftPct = count > 1 ? ((coords[idx].x / width) * 100).toFixed(2) : "50";
    const topPct = ((coords[idx].y / height) * 100).toFixed(2);
    li.style.setProperty("--nx", `${leftPct}%`);
    li.style.setProperty("--ny", `${topPct}%`);

    const btn = el("button", "", "curved-node-btn");
    btn.type = "button";

    const haloPrimary = el("span", "", "curved-node-halo");
    const haloSecondary = el("span", "", "curved-node-halo is-wave-two");
    const plate = el("span", "", "curved-node-plate");
    const core = el("span", "", "curved-node-core");
    plate.append(core);
    btn.append(haloPrimary, haloSecondary, plate);

    btn.addEventListener("click", () => {
      if (typeof onNodeClick === "function") onNodeClick(currentNodes[idx], idx);
    });

    const caption = el("div", "", "curved-node-caption");
    const labelEl = el("strong", nd.label, "curved-node-label");
    const subEl = el("span", nd.sub, "curved-node-sub");
    caption.append(labelEl, subEl);

    const mobileMascot = el("div", "", "curved-slot-mobile-mascot");
    mobileMascot.setAttribute("aria-hidden", "true");

    li.append(btn, caption, mobileMascot);
    list.append(li);
    slotRefs.push({
      li,
      btn,
      haloPrimary,
      haloSecondary,
      core,
      labelEl,
      subEl,
      mobileMascot,
      lastIconKind: "",
    });
  });

  trackFrame.append(list, travelerMascot);
  wrap.append(trackFrame);

  let activeIdx = Math.max(0, Math.min(count - 1, initialActiveIndex));
  let animCursor = opts.introFromStart && !reducedMotion && activeIdx > 0 ? 0 : activeIdx;
  let rafId = 0;

  function iconKindForState(state) {
    if (state === "done") return "check";
    if (state === "gate" || state === "gate-active") return "trophy";
    if (state === "locked") return "lock";
    return "practice";
  }

  function syncSlotDom(nodesList, targetActiveIdx) {
    nodesList.forEach((nd, idx) => {
      const ref = slotRefs[idx];
      if (!ref) return;
      const valleyClass = idx % 2 === 0 ? "is-valley" : "is-crest";
      const currentClass = idx === targetActiveIdx ? "is-current" : "";
      ref.li.className = `curved-node-slot is-${nd.state} ${valleyClass} ${currentClass}`.trim();

      ref.btn.setAttribute("aria-label", `${nd.label}: ${nd.sub}`);
      if (idx === targetActiveIdx) {
        ref.btn.setAttribute("aria-current", "step");
      } else {
        ref.btn.removeAttribute("aria-current");
      }

      const showHalo = nd.state === "active" || nd.state === "gate-active";
      ref.haloPrimary.hidden = !showHalo;
      ref.haloSecondary.hidden = !showHalo;

      const iconKind = iconKindForState(nd.state);
      if (ref.lastIconKind !== iconKind) {
        ref.lastIconKind = iconKind;
        ref.core.innerHTML = createNodeIconSvg(iconKind);
      }

      ref.labelEl.textContent = nd.label;
      ref.subEl.textContent = nd.sub;

      if (idx === targetActiveIdx) {
        ref.mobileMascot.replaceChildren(
          createNaraMascotSvg(nd.state === "gate-active" ? "cheer" : "perch"),
        );
      } else if (ref.mobileMascot.childElementCount > 0) {
        ref.mobileMascot.replaceChildren();
      }
    });
  }

  function renderCursorPosition(cursor, hopPx = 0, tiltDeg = 0) {
    const segCount = Math.max(1, count - 1);
    const clamped = Math.max(0, Math.min(segCount, cursor));
    const pctDone = count > 1 ? (clamped / segCount) * 100 : 100;
    const dashOffset = Math.max(0, 100 - pctDone);

    if (solidPath) {
      solidPath.style.strokeDashoffset = dashOffset.toFixed(3);
    }
    maskPath.setAttribute("stroke-dashoffset", dashOffset.toFixed(3));

    const pt = sampleCurve(clamped);
    if (leadSparkOuter && leadSparkCore) {
      leadSparkOuter.setAttribute("cx", pt.x.toFixed(2));
      leadSparkOuter.setAttribute("cy", pt.y.toFixed(2));
      leadSparkCore.setAttribute("cx", pt.x.toFixed(2));
      leadSparkCore.setAttribute("cy", pt.y.toFixed(2));
      const hideSpark = clamped <= 0.01;
      leadSparkOuter.style.opacity = hideSpark ? "0" : "1";
      leadSparkCore.style.opacity = hideSpark ? "0" : "1";
    }

    const leftPct = count > 1 ? (pt.x / width) * 100 : 50;
    const topPct = (pt.y / height) * 100;
    travelerMascot.style.setProperty("--mx", `${leftPct.toFixed(3)}%`);
    travelerMascot.style.setProperty("--my", `${topPct.toFixed(3)}%`);
    travelerMascot.style.setProperty("--mhop", `${hopPx.toFixed(2)}px`);
    travelerMascot.style.setProperty("--mtilt", `${tiltDeg.toFixed(2)}deg`);
  }

  function triggerArrivePop(idx) {
    const ref = slotRefs[idx];
    if (!ref) return;
    ref.li.classList.remove("is-arriving");
    void ref.li.offsetWidth;
    ref.li.classList.add("is-arriving");
  }

  function glideTo(targetIdx, { animate = true } = {}) {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    const destNode = currentNodes[targetIdx];
    const finalPose = destNode?.state === "gate-active" ? "cheer" : "perch";

    if (!animate || reducedMotion || Math.abs(targetIdx - animCursor) < 0.005) {
      animCursor = targetIdx;
      setTravelerPose(finalPose);
      travelerMascot.classList.remove("is-gliding");
      renderCursorPosition(animCursor, 0, 0);
      return;
    }

    const fromCursor = animCursor;
    const delta = targetIdx - fromCursor;
    const dir = delta >= 0 ? 1 : -1;
    const durationMs = Math.min(1150, 560 + Math.abs(delta) * 175);
    const startTs = performance.now();

    travelerMascot.classList.add("is-gliding");
    setTravelerPose(dir > 0 ? "perch" : "think");

    const tick = (now) => {
      const rawT = Math.min(1, Math.max(0, (now - startTs) / durationMs));
      const eased = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      animCursor = fromCursor + delta * eased;
      const arcSin = Math.sin(rawT * Math.PI);
      const hopPx = -arcSin * 9.5;
      const pt = sampleCurve(animCursor);
      const tiltDeg = dir * arcSin * 5.5 + pt.slopeDeg * 0.14 * arcSin;

      renderCursorPosition(animCursor, hopPx, tiltDeg);

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
        animCursor = targetIdx;
        travelerMascot.classList.remove("is-gliding");
        setTravelerPose(finalPose);
        renderCursorPosition(targetIdx, 0, 0);
        triggerArrivePop(targetIdx);
      }
    };

    rafId = requestAnimationFrame(tick);
  }

  // Inisialisasi posisi awal
  syncSlotDom(currentNodes, activeIdx);
  setTravelerPose(currentNodes[activeIdx]?.state === "gate-active" ? "cheer" : "perch");
  renderCursorPosition(animCursor, 0, 0);
  if (animCursor !== activeIdx) {
    requestAnimationFrame(() => glideTo(activeIdx, { animate: true }));
  }

  return {
    root: wrap,
    update(nextNodes, nextActiveIdx, { animate = true } = {}) {
      currentNodes = nextNodes.map((n) => ({ ...n }));
      activeIdx = Math.max(0, Math.min(count - 1, nextActiveIdx));
      syncSlotDom(currentNodes, activeIdx);
      glideTo(activeIdx, { animate });
    },
  };
}

// ============================================================================
// 3. Seksi Interaktif Halaman Utama: Peta 5 Langkah, Kuis Fakta CSV & Runtunan
// ============================================================================

const BASE_CSV_QUIZ_BANK = [
  {
    id: "q-ai-adoption",
    tag: "Tren Kerja · Adopsi AI",
    question: "Berapa porsi praktisi teknologi di Indonesia yang sudah aktif memakai alat bantu AI dalam pekerjaan harian?",
    choices: [
      { label: "Sekitar 32,5% praktisi", correct: false },
      { label: "84,8% praktisi aktif memakai AI", correct: true },
      { label: "Hanya 14,0% di level Senior", correct: false },
    ],
    hint: "Petunjuk: mayoritas besar praktisi dari jenjang Junior hingga Lead di Indonesia sudah mengintegrasikan AI harian dalam alur kerjanya.",
    explanation: "Sekitar 84,8% praktisi teknologi di Indonesia sudah aktif menggunakan alat bantu AI dalam pekerjaan sehari-hari.",
  },
  {
    id: "q-uiux-junior",
    tag: "Standar Gaji Awal · UI/UX Designer",
    question: "Berapa kisaran median gaji pokok awal (Junior / Entry-Level) untuk UI/UX Designer di Indonesia?",
    choices: [
      { label: "Rp 4,2 jt/bulan", correct: false },
      { label: "Rp 9,0 jt/bulan", correct: true },
      { label: "Rp 23,0 jt/bulan", correct: false },
    ],
    hint: "Petunjuk: angka Rp 23,0 jt/bulan adalah median gabungan seluruh jenjang hingga Lead. Untuk jenjang Junior angkanya berada di kisaran satu digit atas.",
    explanation: "Di pasar teknologi Indonesia, median gaji awal Junior UI/UX Designer berada di Rp 9.000.000/bulan, sedangkan median lintas seluruh jenjang mencapai Rp 23.000.000/bulan.",
  },
  {
    id: "q-work-model",
    tag: "Pola Kerja · WFH, Hybrid & WFO",
    question: "Bagaimana porsi pola kerja fleksibel (WFH Remote atau Hybrid) dibandingkan wajib WFO penuh di industri teknologi Indonesia?",
    choices: [
      { label: "75,8% bekerja WFH Remote atau Hybrid", correct: true },
      { label: "90,0% wajib WFO penuh setiap hari", correct: false },
      { label: "Hanya perusahaan luar negeri yang mengenal Hybrid", correct: false },
    ],
    hint: "Petunjuk: gabungan praktisi yang bekerja secara WFH Remote maupun Hybrid 2-3 hari kantor mendominasi lebih dari tiga perempat responden.",
    explanation: "Sekitar 75,8% praktisi teknologi bekerja secara WFH Remote atau Hybrid 2-3 hari kantor, sementara sisanya bekerja penuh dari kantor.",
  },
  {
    id: "q-uiux-tools",
    tag: "Pemetaan Skill · Ekosistem Desain",
    question: "Kombinasi keterampilan teknis mana yang paling banyak dipakai praktisi Junior UI/UX Designer saat ini?",
    choices: [
      { label: "C++, Rust, dan Bash", correct: false },
      { label: "Design Tokens, Figma System, dan CSS3", correct: true },
      { label: "Scala dan Terraform", correct: false },
    ],
    hint: "Petunjuk: perhatikan tool sistem antarmuka, komponen desain, dan styling web yang menghubungkan desainer produk dengan tim frontend.",
    explanation: "Tiga keterampilan utama teratas untuk Junior UI/UX Designer di Indonesia adalah Design Tokens, Figma System, dan CSS3.",
  },
];

const SHOWCASE_STEPS = [
  {
    title: "01 · Pemetaan Karier & Skill",
    label: "Pemetaan Skill",
    shortSub: "12 pilihan karier",
    detail: "Pilih profesi tujuan atau satu skill yang ingin kamu kuasai. Skill yang sudah kamu bisa otomatis dilewati, lalu sisanya diurutkan dari yang paling penting.",
    preset: "karier|UI/UX Designer|CSS3|4|4",
    cta: "Coba Petakan UI/UX Designer",
  },
  {
    title: "02 · Fondasi Tool & Contoh Kerja",
    label: "Fondasi Tool",
    shortSub: "Contoh kerja nyata",
    detail: "Lihat gambaran kerja nyata di Indonesia, mulai dari pengalaman harian, pola kerja, kota, sampai kisaran gaji yang sesuai dengan waktumu.",
    preset: "skill|SQL||4|5",
    cta: "Coba Fokus Skill SQL",
  },
  {
    title: "03 · Kebiasaan Kerja Pakai AI",
    label: "Workflow AI",
    shortSub: "84,8% pakai AI",
    detail: "Pahami cara pekerja di bidangmu memakai alat bantu AI sehari-hari supaya latihanmu relevan dengan kebutuhan kerja sekarang.",
    preset: "skill|Python||4|5",
    cta: "Coba Strategi Python + AI",
  },
  {
    title: "04 · Studi Kasus Portofolio Nyata",
    label: "Studi Kasus",
    shortSub: "20-35 menit/sesi",
    detail: "Tiap minggu ada panduan latihan singkat berbahasa Indonesia untuk membuat satu karya portofolio yang siap ditampilkan.",
    preset: "skill|Figma System||4|4",
    cta: "Coba Latihan Figma System",
  },
  {
    title: "05 · Siap Melamar & Nego Gaji",
    label: "Siap Melamar",
    shortSub: "Kisaran gaji umum",
    detail: "Dengan portofolio yang selesai dan gambaran gaji dari level Junior sampai Lead, kamu siap melamar dengan ekspektasi yang lebih terarah.",
    preset: "karier|Data Scientist|SQL|4|5",
    cta: "Simulasikan Karier Data Scientist",
  },
];

function computeLeagueInfo(xp) {
  if (xp >= 200) {
    return { name: "Liga Arsitek AI", rankNote: "Konsistensi tinggi · Siap bangun portofolio unggulan", nextXp: 300 };
  }
  if (xp >= 75) {
    return { name: "Liga Analis Data", rankNote: "Langkah stabil · Terus cicil target mingguanmu", nextXp: 200 };
  }
  return { name: "Liga Perintis Karier", rankNote: "Mulai tandai hari latihan atau jawab kuis karier (+25 XP)", nextXp: 75 };
}

export function initNavraaInteractiveSection({
  initialWeeklyHours = 4,
  onRunPreset,
  onApplyWeeklyHours,
  onOpenPlanWeek,
  onJumpToPlanner,
} = {}) {
  const mapHost = document.querySelector("#navraa-showcase-map");
  const quizHost = document.querySelector("#navraa-quiz-card");
  const streakHost = document.querySelector("#navraa-streak-card");

  let customPlanQuestion = null;
  let activePlanProgress = null;
  let plannedWeeklyHours = Math.max(1, Number(initialWeeklyHours) || 4);
  let quizIndex = 0;
  let selectedChoiceIdx = null;
  let activeStepIdx = 0; // Diam di tahap 01 (Pemetaan Skill), berpindah mengikuti progres pengguna atau klik manual
  let userPickedShowcaseStep = false;

  const showcaseCard = document.querySelector("#curved-showcase-card") || mapHost?.closest(".curved-showcase-card");
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  let showcaseStageCtrl = null;
  let showcaseDetailRefs = null;

  const DAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

  function renderStreakWidget() {
    if (!streakHost) return;
    const st = ensureCurrentWeekState();
    const todayIdx = todayMonIndex();
    const checkedSet = new Set(st.days);
    const streakCount = checkedSet.size;
    const league = computeLeagueInfo(st.xp);

    streakHost.replaceChildren();

    // Baris 1: Auto Layout Vertikal Terpusat ([Api + Angka] Sejajar Horizontal + Label di Bawah)
    const heroCounter = el("div", "", "streak-hero-counter");
    const countRow = el("div", "", "streak-count-row");
    const isLit = streakCount > 0;
    const flameWrap = el("span", "", `streak-flame-icon ${isLit ? "is-lit" : "is-idle"}`);
    flameWrap.setAttribute("aria-hidden", "true");
    const outerFill = "url(#mascot-flame-outer)";
    const midFill = "url(#mascot-flame-inner)";
    const coreFill = "#fff8f5";
    const sparksMarkup = isLit
      ? `
        <circle class="flame-spark spark-a" cx="22" cy="14" r="1.5" fill="#d0534d"/>
        <circle class="flame-spark spark-b" cx="34" cy="12" r="1.2" fill="#f0c4bc"/>
        <circle class="flame-spark spark-c" cx="29" cy="8" r="1.3" fill="#b93a3c"/>
      `
      : "";
    flameWrap.innerHTML = `
      <svg width="36" height="48" viewBox="10 4 36 47" fill="none" overflow="visible" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="mascot-flame-outer" x1="28" y1="49" x2="28" y2="6" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#5e191b"/>
            <stop offset="52%" stop-color="#8b2b2c"/>
            <stop offset="100%" stop-color="#c44542"/>
          </linearGradient>
          <linearGradient id="mascot-flame-inner" x1="28" y1="45" x2="28" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#9e2f31"/>
            <stop offset="60%" stop-color="#d0534d"/>
            <stop offset="100%" stop-color="#f0c4bc"/>
          </linearGradient>
        </defs>
        ${sparksMarkup}
        <path class="flame-outer" d="M29.5 6C29.5 6 44 17.2 44 32.2C44 41.8 36.8 49 28 49C19.2 49 12 41.8 12 32.2C12 24.4 16.8 17.4 20.6 14.2C20.2 18.5 22.4 21.6 25.2 22.4C23.8 16.2 26.2 10.2 29.5 6Z" fill="${outerFill}"/>
        <path class="flame-inner" d="M28.4 23.5C28.4 23.5 36 29.4 36 36.8C36 41.4 32.4 45 28 45C23.6 45 20 41.4 20 36.8C20 32.2 23.8 27.6 28.4 23.5Z" fill="${midFill}"/>
        <circle class="flame-core" cx="28" cy="38.5" r="4.1" fill="${coreFill}"/>
      </svg>
    `;
    const targetHours = Math.max(1, Number(activePlanProgress?.weeklyHours || plannedWeeklyHours || 4));
    const targetSessions = Math.min(7, targetHours);
    const hoursPerSession = targetHours / targetSessions;
    const fmtJam = (val) => String(Math.round(val * 10) / 10).replace(".", ",");
    const loggedHours = Math.round(streakCount * hoursPerSession * 10) / 10;
    const remainingHours = Math.max(0, Math.round((targetHours - loggedHours) * 10) / 10);
    const extraHours = Math.max(0, Math.round((loggedHours - targetHours) * 10) / 10);
    const isTargetMet = streakCount >= targetSessions;

    countRow.append(
      flameWrap,
      el("strong", fmtJam(loggedHours), "streak-giant-num"),
    );
    heroCounter.append(
      countRow,
      el(
        "span",
        `dari target ${fmtJam(targetHours)} jam minggu ini`,
        "streak-unit-label",
      ),
    );
    streakHost.append(heroCounter);

    // Baris 2: 7 Lingkaran Hari (Sen .. Min) 44x44px Interaktif
    const daysGrid = el("div", "", "streak-days-grid");
    daysGrid.setAttribute("role", "group");
    daysGrid.setAttribute("aria-label", "Catatan hari latihan minggu ini, klik untuk menandai");

    DAY_LABELS.forEach((lbl, idx) => {
      const isDone = checkedSet.has(idx);
      const isToday = idx === todayIdx;
      const cell = el("div", "", "streak-day-col");

      const btn = el(
        "button",
        "",
        `streak-day-circle ${isDone ? "is-done" : ""} ${isToday ? "is-today" : ""}`,
      );
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(isDone));
      btn.setAttribute("aria-label", `${lbl}${isToday ? " (hari ini)" : ""}: ${isDone ? "sudah latihan" : "belum ditandai"}`);
      btn.innerHTML = isDone
        ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5L9.6 17L19 7.8" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        : `<span class="streak-dot-empty" aria-hidden="true"></span>`;

      btn.addEventListener("click", () => {
        const curr = ensureCurrentWeekState();
        const set = new Set(curr.days);
        if (set.has(idx)) {
          set.delete(idx);
          curr.xp = Math.max(0, curr.xp - 15);
        } else {
          set.add(idx);
          curr.xp += 15;
        }
        curr.days = Array.from(set).sort((a, b) => a - b);
        saveStreakState(curr);
        renderStreakWidget();
      });

      const dayText = el("span", lbl, `streak-day-label ${isToday ? "is-today" : ""}`);
      cell.append(btn, dayText);
      daysGrid.append(cell);
    });
    streakHost.append(daysGrid);

    // Baris 3: Ringkasan Korelasi Langsung dengan Waktu Luang Mingguan User
    const todayDone = checkedSet.has(todayIdx);
    const selectedDayNames = st.days.map((d) => DAY_LABELS[d]).filter(Boolean).join(", ");
    const budgetStatusLine = streakCount === 0
      ? `Targetmu ${fmtJam(targetHours)} jam/minggu (${targetSessions} hari × ${fmtJam(hoursPerSession)} jam). Pilih hari apa saja saat kamu belajar.`
      : isTargetMet
        ? (extraHours > 0
          ? `Target ${fmtJam(targetHours)} jam tercapai di hari ${selectedDayNames} (+${fmtJam(extraHours)} jam tambahan).`
          : `Target ${fmtJam(targetHours)} jam minggu ini tercapai di hari ${selectedDayNames}.`)
        : `Tercatat ${fmtJam(loggedHours)} dari ${fmtJam(targetHours)} jam (${selectedDayNames}). Kurang ${fmtJam(remainingHours)} jam lagi.`;

    const outcomeBox = el("div", "", `streak-outcome-box ${streakCount > 0 ? "is-ready" : ""}`);
    const actionsRow = el("div", "", "streak-actions-row");

    const addResetButton = () => {
      const resetBtn = el("button", "Reset", "tactile-btn-secondary streak-reset-btn");
      resetBtn.type = "button";
      resetBtn.setAttribute("aria-label", "Kosongkan pilihan hari latihan minggu ini");
      resetBtn.addEventListener("click", () => {
        const curr = ensureCurrentWeekState();
        const removed = curr.days.length;
        curr.days = [];
        curr.xp = Math.max(0, curr.xp - removed * 15);
        saveStreakState(curr);
        renderStreakWidget();
      });
      actionsRow.append(resetBtn);
    };

    const markTodayNow = () => {
      const curr = ensureCurrentWeekState();
      const set = new Set(curr.days);
      if (!set.has(todayIdx)) {
        set.add(todayIdx);
        curr.xp += 15;
        curr.days = Array.from(set).sort((a, b) => a - b);
        saveStreakState(curr);
        renderStreakWidget();
      }
    };

    if (activePlanProgress) {
      const { targetLabel, totalWeeks, nextWeekNo, nextWeekHeadline } = activePlanProgress;
      if (nextWeekNo !== null) {
        const wkCode = String(nextWeekNo).padStart(2, "0");
        outcomeBox.append(
          el("strong", `Fokus Minggu ${wkCode} · ${targetLabel}`, "streak-outcome-title"),
          el(
            "p",
            `${nextWeekHeadline}. ${budgetStatusLine}`,
            "streak-outcome-copy",
          ),
        );
        const openWeekBtn = el(
          "button",
          `Buka Praktik Minggu ${wkCode}`,
          "tactile-btn-primary streak-cta-btn",
        );
        openWeekBtn.type = "button";
        openWeekBtn.addEventListener("click", () => {
          if (!todayDone) markTodayNow();
          if (typeof onOpenPlanWeek === "function") onOpenPlanWeek(nextWeekNo);
        });
        actionsRow.append(openWeekBtn);
        if (streakCount > 0) addResetButton();
      } else {
        outcomeBox.append(
          el("strong", `Seluruh ${totalWeeks} Minggu Inti Tuntas · ${targetLabel}`, "streak-outcome-title"),
          el(
            "p",
            `Semua panduan praktik mingguan sudah selesai. ${budgetStatusLine}`,
            "streak-outcome-copy",
          ),
        );
        const newGoalBtn = el("button", "Susun Target Berikutnya", "tactile-btn-primary streak-cta-btn");
        newGoalBtn.type = "button";
        newGoalBtn.addEventListener("click", () => {
          if (typeof onJumpToPlanner === "function") onJumpToPlanner();
        });
        actionsRow.append(newGoalBtn);
        if (streakCount > 0) addResetButton();
      }
    } else if (streakCount === 0) {
      outcomeBox.append(
        el("strong", `Target saat ini: ${fmtJam(targetHours)} jam/minggu`, "streak-outcome-title"),
        el("p", budgetStatusLine, "streak-outcome-copy"),
      );
      const startTodayBtn = el(
        "button",
        `Mulai Hari Ini (${DAY_LABELS[todayIdx]} · +15 XP)`,
        "tactile-btn-primary streak-cta-btn",
      );
      startTodayBtn.type = "button";
      startTodayBtn.addEventListener("click", markTodayNow);
      actionsRow.append(startTodayBtn);
    } else {
      const syncedHours = Math.max(1, streakCount);
      const paceHeading = isTargetMet
        ? (extraHours > 0
          ? `Melebihi target (${fmtJam(loggedHours)} / ${fmtJam(targetHours)} jam)`
          : `Target ${fmtJam(targetHours)} jam minggu ini tercapai`)
        : `Progres minggu ini: ${fmtJam(loggedHours)} / ${fmtJam(targetHours)} jam`;

      outcomeBox.append(
        el("strong", paceHeading, "streak-outcome-title"),
        el("p", budgetStatusLine, "streak-outcome-copy"),
      );

      if (syncedHours !== targetHours) {
        const applyBtn = el(
          "button",
          `Ubah Waktu Luang jadi ${syncedHours} jam/mgg`,
          "tactile-btn-primary streak-cta-btn",
        );
        applyBtn.type = "button";
        applyBtn.addEventListener("click", () => {
          if (typeof onApplyWeeklyHours === "function") {
            onApplyWeeklyHours(syncedHours, selectedDayNames);
          }
        });
        actionsRow.append(applyBtn);
      } else {
        const planBtn = el(
          "button",
          "Susun Rencana Sesuai Jadwal Ini",
          "tactile-btn-primary streak-cta-btn",
        );
        planBtn.type = "button";
        planBtn.addEventListener("click", () => {
          if (typeof onJumpToPlanner === "function") onJumpToPlanner();
        });
        actionsRow.append(planBtn);
      }
      addResetButton();
    }

    streakHost.append(outcomeBox, actionsRow);

    // Baris 4: Kartu Liga Praktisi & XP (Motif Rompi Batik Emas & Marun Maskot)
    const leagueCard = el("div", "", "streak-league-card");
    const crest = el("span", "", "league-crest-hex");
    crest.setAttribute("aria-hidden", "true");
    crest.innerHTML = `
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <path d="M18 2.5L31.5 10.2V25.8L18 33.5L4.5 25.8V10.2L18 2.5Z" fill="#14161d" stroke="#e59a2e" stroke-width="1.7"/>
        <ellipse cx="18" cy="18" rx="5.5" ry="8.5" stroke="#f4b04f" stroke-width="1.6"/>
        <path d="M18 13L21.2 18L18 23L14.8 18Z" fill="#b91c1c"/>
      </svg>
    `;
    const leagueCopy = el("div", "", "league-copy-col");
    leagueCopy.append(
      el("strong", league.name, "league-title"),
      el("span", league.rankNote, "league-sub"),
    );
    const xpBadge = el("span", `${st.xp} XP`, "league-xp-pill");
    leagueCard.append(crest, leagueCopy, xpBadge);
    streakHost.append(leagueCard);
  }

  function buildShowcaseNodes(stepIdx) {
    return SHOWCASE_STEPS.map((st, idx) => ({
      index: idx,
      label: st.label,
      sub: st.shortSub,
      state: idx < stepIdx
        ? "done"
        : idx === stepIdx
          ? (idx === SHOWCASE_STEPS.length - 1 ? "gate-active" : "active")
          : (idx === SHOWCASE_STEPS.length - 1 ? "gate" : "locked"),
    }));
  }

  function setShowcaseStep(nextIdx, { animate = true, fromUser = false } = {}) {
    activeStepIdx = ((nextIdx % SHOWCASE_STEPS.length) + SHOWCASE_STEPS.length) % SHOWCASE_STEPS.length;
    if (fromUser) {
      userPickedShowcaseStep = true;
    }
    if (!showcaseStageCtrl || !showcaseDetailRefs) {
      renderShowcaseMap();
      return;
    }

    showcaseStageCtrl.update(buildShowcaseNodes(activeStepIdx), activeStepIdx, { animate });

    const activeData = SHOWCASE_STEPS[activeStepIdx];
    const { detailCard, titleEl, descEl, tryBtn } = showcaseDetailRefs;
    if (animate && !reducedMotionQuery?.matches) {
      detailCard.classList.add("is-switching");
      setTimeout(() => {
        titleEl.textContent = activeData.title;
        descEl.textContent = activeData.detail;
        tryBtn.textContent = activeData.cta;
        detailCard.classList.remove("is-switching");
      }, 150);
    } else {
      titleEl.textContent = activeData.title;
      descEl.textContent = activeData.detail;
      tryBtn.textContent = activeData.cta;
    }
  }

  function renderShowcaseMap() {
    if (!mapHost) return;
    mapHost.replaceChildren();

    showcaseStageCtrl = createCurvedNodesStageController(
      buildShowcaseNodes(activeStepIdx),
      activeStepIdx,
      (_nd, idx) => {
        setShowcaseStep(idx, { animate: true, fromUser: true });
      },
      { introFromStart: false },
    );

    const activeData = SHOWCASE_STEPS[activeStepIdx];
    const detailCard = el("div", "", "showcase-step-detail");
    const detailText = el("div", "", "showcase-step-copy");
    const titleEl = el("strong", activeData.title);
    const descEl = el("p", activeData.detail);
    detailText.append(titleEl, descEl);

    const tryBtn = el("button", activeData.cta, "tactile-btn-primary");
    tryBtn.type = "button";
    tryBtn.addEventListener("click", () => {
      const currData = SHOWCASE_STEPS[activeStepIdx];
      if (typeof onRunPreset === "function" && currData) {
        onRunPreset(currData.preset);
      }
    });

    detailCard.append(detailText, tryBtn);
    showcaseDetailRefs = { detailCard, titleEl, descEl, tryBtn };
    mapHost.append(showcaseStageCtrl.root, detailCard);
  }

  function computeProgressShowcaseStep(progressInfo) {
    if (!progressInfo || !progressInfo.totalWeeks) return 0;
    const total = Number(progressInfo.totalWeeks) || 0;
    const done = Number(progressInfo.studiedCount) || 0;
    if (done <= 0) return 1;
    if (done >= total) return 4;
    if (done * 2 < total) return 2;
    return 3;
  }

  function getQuizQuestions() {
    return customPlanQuestion ? [customPlanQuestion, ...BASE_CSV_QUIZ_BANK] : BASE_CSV_QUIZ_BANK;
  }

  function renderQuizWidget() {
    if (!quizHost) return;
    quizHost.replaceChildren();

    const bank = getQuizQuestions();
    const q = bank[quizIndex % bank.length];
    const chosen = selectedChoiceIdx !== null ? q.choices[selectedChoiceIdx] : null;
    const isCorrect = Boolean(chosen && chosen.correct);
    const isWrong = Boolean(chosen && !chosen.correct);

    const pose = isCorrect ? "cheer" : isWrong ? "hint" : "think";
    const bubbleText = isCorrect
      ? "Tepat sekali! Angka ini sesuai dengan potret nyata karier teknologi di Indonesia."
      : isWrong
        ? "Belum tepat, tidak masalah! Cek petunjuk di bawah lalu coba pilih lagi."
        : "Tebak saja dulu tanpa takut salah. Setiap percobaan memberi gambaran pasar kerja nyata!";

    const topMeta = el("div", "", "quiz-top-meta");
    topMeta.append(
      el("span", q.tag, "quiz-topic-pill"),
      el("span", `Soal ${(quizIndex % bank.length) + 1}/${bank.length}`, "quiz-counter-label"),
    );

    const mascotRow = el("div", "", "quiz-mascot-row");
    mascotRow.append(
      createNaraMascotSvg(pose),
      el("p", bubbleText, `quiz-speech-bubble ${isCorrect ? "is-correct" : isWrong ? "is-hint" : ""}`),
    );

    const questionEl = el("h4", q.question, "quiz-question-heading");

    const choicesGrid = el("div", "", "quiz-choices-stack");
    q.choices.forEach((ch, idx) => {
      const isThisSelected = selectedChoiceIdx === idx;
      let stateCls = "";
      if (isThisSelected && ch.correct) stateCls = "is-correct";
      else if (isThisSelected && !ch.correct) stateCls = "is-hint";

      const btn = el("button", "", `tactile-choice-btn ${stateCls}`);
      btn.type = "button";
      btn.append(el("span", ch.label, "choice-label-text"));
      if (stateCls === "is-correct") {
        btn.append(el("span", "Tepat", "choice-state-tag"));
      } else if (stateCls === "is-hint") {
        btn.append(el("span", "Cek petunjuk", "choice-state-tag"));
      }
      if (isCorrect && !ch.correct) {
        btn.disabled = true;
      }
      btn.addEventListener("click", () => {
        selectedChoiceIdx = idx;
        if (ch.correct) {
          const st = ensureCurrentWeekState();
          if (!st.answeredIds.includes(q.id)) {
            st.answeredIds.push(q.id);
            st.xp += 25;
            saveStreakState(st);
            renderStreakWidget();
          }
        }
        renderQuizWidget();
      });
      choicesGrid.append(btn);
    });

    quizHost.append(topMeta, mascotRow, questionEl, choicesGrid);

    if (isCorrect || isWrong) {
      const feedbackWrap = el("div", "", "quiz-feedback-wrap");
      const footerBar = el(
        "div",
        "",
        `quiz-feedback-bar ${isCorrect ? "is-correct" : "is-hint"}`,
      );
      footerBar.setAttribute("aria-live", "polite");

      if (isCorrect) {
        const msg = el("p", `Benar (+25 XP)! ${q.explanation}`, "quiz-feedback-text");
        const nextBtn = el("button", "Soal Berikutnya", "tactile-btn-primary quiz-next-btn");
        nextBtn.type = "button";
        nextBtn.addEventListener("click", () => {
          quizIndex = (quizIndex + 1) % bank.length;
          selectedChoiceIdx = null;
          renderQuizWidget();
        });
        footerBar.append(msg, nextBtn);
      } else {
        footerBar.append(el("p", q.hint, "quiz-feedback-text"));
      }

      feedbackWrap.append(footerBar);
      quizHost.append(feedbackWrap);
    }
  }

  renderShowcaseMap();
  renderQuizWidget();
  renderStreakWidget();

  return {
    recordPracticeProgress() {
      const st = ensureCurrentWeekState();
      const todayIdx = todayMonIndex();
      if (!st.days.includes(todayIdx)) {
        st.days.push(todayIdx);
        st.days.sort((a, b) => a - b);
      }
      st.xp += 20;
      saveStreakState(st);
      renderStreakWidget();
    },
    syncWeeklyBudget(hours) {
      plannedWeeklyHours = Math.max(1, Number(hours) || 4);
      if (activePlanProgress) {
        activePlanProgress = { ...activePlanProgress, weeklyHours: plannedWeeklyHours };
      }
      renderStreakWidget();
    },
    syncPlanProgress(progressInfo) {
      activePlanProgress = progressInfo || null;
      if (progressInfo?.weeklyHours) {
        plannedWeeklyHours = Math.max(1, Number(progressInfo.weeklyHours) || 4);
      }
      if (!userPickedShowcaseStep && mapHost) {
        const targetStep = computeProgressShowcaseStep(progressInfo);
        if (targetStep !== activeStepIdx) {
          setShowcaseStep(targetStep, { animate: true, fromUser: false });
        }
      }
      renderStreakWidget();
    },
    syncWithPlanResult(data) {
      const c = data?.kursus?.[0];
      const pasar = data?.analisis_gaji;
      const dampak = data?.analisis_ai;
      if (!c || !pasar?.median_gaji_junior_idr) return;

      const labelTarget = data.peran_resmi || data.skill_gap?.[0]?.label || data.profil?.target || c.posisi;
      const medJr = Math.round(pasar.median_gaji_junior_idr / 100_000) / 10;
      const lowFake = Math.max(3.5, Math.round((medJr * 0.48) * 10) / 10);
      const highFake = Math.round((medJr * 2.45) * 10) / 10;
      const fmtJt = (v) => `Rp ${String(v).replace(".", ",")} jt/bulan`;

      customPlanQuestion = {
        id: `q-plan-${c.record_id}`,
        tag: `Wawasan Karier · ${labelTarget}`,
        question: `Berdasarkan potret pasar untuk ${labelTarget}, berapa kisaran median gaji awal (Junior / Entry-Level) di Indonesia?`,
        choices: [
          { label: fmtJt(lowFake), correct: false },
          { label: fmtJt(medJr), correct: true },
          { label: fmtJt(highFake), correct: false },
        ],
        hint: `Petunjuk dari laporanmu: perhatikan kartu KPI Gaji Awal (Junior) pada Bagian 01 (${dampak?.persen_adopsi_ai_aktif ?? 80}% praktisi bidang ini juga aktif memakai AI).`,
        explanation: `Median gaji awal Junior untuk ${labelTarget} adalah ${fmtJt(medJr)} berdasarkan data praktisi aktif di Indonesia.`,
      };
      quizIndex = 0;
      selectedChoiceIdx = null;
      renderQuizWidget();
    },
  };
}

// ============================================================================
// 4. Pengamat ScrollReveal & ViewportPause Hemat Baterai (60fps Compositor)
// ============================================================================

export function initAmbientMotionObservers() {
  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const revealNodes = Array.from(document.querySelectorAll("[data-reveal]"));
  const ambientScenes = Array.from(document.querySelectorAll("[data-ambient-scene]"));

  let manualPaused = false;

  if (reducedQuery.matches || !("IntersectionObserver" in window)) {
    for (const n of revealNodes) n.dataset.shown = "true";
  } else {
    const revealObs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.dataset.shown = "true";
          revealObs.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -10% 0px" });

    for (const n of revealNodes) revealObs.observe(n);
  }

  const sceneVisibleMap = new Map();
  function applyScenePauseState() {
    const forcePause = manualPaused || reducedQuery.matches;
    for (const sc of ambientScenes) {
      const inView = sceneVisibleMap.get(sc) ?? true;
      sc.dataset.paused = String(forcePause || !inView);
    }
  }

  if ("IntersectionObserver" in window) {
    const pauseObs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        sceneVisibleMap.set(entry.target, entry.isIntersecting);
      }
      applyScenePauseState();
    }, { rootMargin: "140px 0px" });

    for (const sc of ambientScenes) {
      sceneVisibleMap.set(sc, true);
      pauseObs.observe(sc);
    }
  }

  reducedQuery.addEventListener?.("change", applyScenePauseState);
  applyScenePauseState();

  return {
    setManualPaused(paused) {
      manualPaused = Boolean(paused);
      applyScenePauseState();
    },
    isManualPaused() {
      return manualPaused;
    },
  };
}
