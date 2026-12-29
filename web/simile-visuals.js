// Mesin Visual Kanvas NgeAI Yuk (Palet Cool-Obsidian, Brushed Titanium & Pearl-Slate):
// 1. Crossfade Video Latar AI Penuh di Hero
// 2. 3D City Isometrik Arsitektural (22x22 Grid, Retina High-DPI, Skyline Downtown, Sungai, Kereta Layang & Taman Kota)

const REDUCED_MOTION = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function shadeHex(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function isoProject(u, v, z, originX, originY, tileW) {
  const halfW = tileW / 2;
  const halfH = tileW / 4;
  return {
    x: originX + (u - v) * halfW,
    y: originY + (u + v) * halfH - z,
  };
}

function drawIsoTile(ctx, u, v, du, dv, originX, originY, tileW, color, z = 0, stroke = null) {
  const p00 = isoProject(u, v, z, originX, originY, tileW);
  const p10 = isoProject(u + du, v, z, originX, originY, tileW);
  const p11 = isoProject(u + du, v + dv, z, originX, originY, tileW);
  const p01 = isoProject(u, v + dv, z, originX, originY, tileW);
  ctx.beginPath();
  ctx.moveTo(p00.x, p00.y);
  ctx.lineTo(p10.x, p10.y);
  ctx.lineTo(p11.x, p11.y);
  ctx.lineTo(p01.x, p01.y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }
}

function drawIsoPrism(ctx, u, v, du, dv, h, originX, originY, tileW, topColor, opts = {}) {
  const z0 = opts.z0 || 0;
  const leftColor = opts.leftColor || shadeHex(topColor, 0.78);
  const rightColor = opts.rightColor || shadeHex(topColor, 0.58);

  const p00 = isoProject(u, v, z0 + h, originX, originY, tileW);
  const p10 = isoProject(u + du, v, z0 + h, originX, originY, tileW);
  const p11 = isoProject(u + du, v + dv, z0 + h, originX, originY, tileW);
  const p01 = isoProject(u, v + dv, z0 + h, originX, originY, tileW);

  const b10 = isoProject(u + du, v, z0, originX, originY, tileW);
  const b11 = isoProject(u + du, v + dv, z0, originX, originY, tileW);
  const b01 = isoProject(u, v + dv, z0, originX, originY, tileW);

  // Sisi Kiri-Depan (menerima cahaya utama)
  ctx.beginPath();
  ctx.moveTo(p01.x, p01.y);
  ctx.lineTo(p11.x, p11.y);
  ctx.lineTo(b11.x, b11.y);
  ctx.lineTo(b01.x, b01.y);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();

  // Sisi Kanan-Depan (bayangan arsitektural)
  ctx.beginPath();
  ctx.moveTo(p11.x, p11.y);
  ctx.lineTo(p10.x, p10.y);
  ctx.lineTo(b10.x, b10.y);
  ctx.lineTo(b11.x, b11.y);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();

  // Atap
  ctx.beginPath();
  ctx.moveTo(p00.x, p00.y);
  ctx.lineTo(p10.x, p10.y);
  ctx.lineTo(p11.x, p11.y);
  ctx.lineTo(p01.x, p01.y);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();

  if (opts.edgeStroke) {
    ctx.strokeStyle = opts.edgeStroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Sabuk Cahaya Sky-Lobby Horizontal
  if (opts.glowBandZ) {
    const zb = z0 + opts.glowBandZ;
    const g01 = isoProject(u, v + dv, zb, originX, originY, tileW);
    const g11 = isoProject(u + du, v + dv, zb, originX, originY, tileW);
    const g10 = isoProject(u + du, v, zb, originX, originY, tileW);
    ctx.strokeStyle = opts.glowBandColor || "rgba(248, 250, 252, 0.78)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(g01.x, g01.y);
    ctx.lineTo(g11.x, g11.y);
    ctx.lineTo(g10.x, g10.y);
    ctx.stroke();
  }

  // Jendela Curtain-Wall Presisi (Perpaduan Cahaya Cool-Ice & Warm-Urban)
  if (opts.windows && h >= 14) {
    const stepZ = 7.2;
    const rows = Math.max(1, Math.floor((h - 6.5) / stepZ));
    const colsL = Math.max(2, Math.floor(du * 2.5));
    const colsR = Math.max(2, Math.floor(dv * 2.5));
    const isLightFacade = opts.lightFacade === true;

    for (let r = 0; r < rows; r += 1) {
      const zWin = z0 + h - 5.2 - r * stepZ;
      if (zWin < z0 + 4.2) break;

      for (let c = 0; c < colsL; c += 1) {
        const hash = ((Math.round(u * 7) + r * 13 + c * 19) % 11);
        if (!isLightFacade && hash <= 1) continue;
        if (isLightFacade) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.56)";
        } else if (hash === 3) {
          ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
        } else {
          ctx.fillStyle = opts.windowColor || "rgba(196, 215, 236, 0.72)";
        }
        const uu = u + ((c + 0.5) / colsL) * du;
        const wp = isoProject(uu, v + dv, zWin, originX, originY, tileW);
        ctx.fillRect(wp.x - 1.1, wp.y - 1.8, 2.1, 3.0);
      }

      for (let c = 0; c < colsR; c += 1) {
        const hash = ((Math.round(v * 11) + r * 17 + c * 7) % 11);
        if (!isLightFacade && hash <= 2) continue;
        if (isLightFacade) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.66)";
        } else if (hash === 4) {
          ctx.fillStyle = "rgba(226, 232, 240, 0.66)";
        } else {
          ctx.fillStyle = "rgba(162, 186, 214, 0.48)";
        }
        const vv = v + ((c + 0.5) / colsR) * dv;
        const wp = isoProject(u + du, vv, zWin, originX, originY, tileW);
        ctx.fillRect(wp.x - 1.0, wp.y - 1.8, 2.0, 2.9);
      }
    }
  }
}

function drawIsoSpire(ctx, u, v, zBase, height, originX, originY, tileW, beaconColor = "#f8fafc") {
  const base = isoProject(u, v, zBase, originX, originY, tileW);
  const tip = isoProject(u, v, zBase + height, originX, originY, tileW);
  ctx.strokeStyle = "rgba(226, 232, 240, 0.85)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();

  ctx.fillStyle = beaconColor;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawIsoNodeTree(ctx, u, v, originX, originY, tileW, zBase = 0, variant = 0) {
  const trunk = isoProject(u, v, zBase, originX, originY, tileW);
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(trunk.x - 1, trunk.y - 7.5, 2, 7.5);

  const coolCrowns = [
    ["#647b96", "#3d4f66"],
    ["#7b92ad", "#4c617a"],
    ["#93a8c2", "#5c728c"],
  ];
  const [cLight, cDark] = coolCrowns[variant % coolCrowns.length];
  ctx.beginPath();
  ctx.arc(trunk.x, trunk.y - 10.5, 4.9, 0, Math.PI * 2);
  ctx.fillStyle = cDark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(trunk.x - 1.2, trunk.y - 11.8, 3.7, 0, Math.PI * 2);
  ctx.fillStyle = cLight;
  ctx.fill();
}

function drawStreetLamp(ctx, u, v, originX, originY, tileW, zBase = 0) {
  const p = isoProject(u, v, zBase, originX, originY, tileW);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - 8.5);
  ctx.stroke();

  ctx.fillStyle = "rgba(226, 236, 248, 0.88)";
  ctx.beginPath();
  ctx.arc(p.x, p.y - 9, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

// 1. Kontrol Video Latar Penuh di Hero
export function initFieldUnitHeroVideo() {
  const videoAgentic = document.querySelector("#hero-video-agentic");
  const videoRag = document.querySelector("#hero-video-rag");
  const pauseBtn = document.querySelector("#hero-video-pause");

  const marqueeTrack = document.querySelector("#hero-marquee-track");
  const baseGroup = marqueeTrack?.querySelector(".hero-marquee-group");
  if (marqueeTrack && baseGroup && marqueeTrack.children.length === 1) {
    const clone = baseGroup.cloneNode(true);
    clone.classList.add("is-clone");
    clone.setAttribute("aria-hidden", "true");
    for (const ctrl of clone.querySelectorAll("button, a")) {
      ctrl.tabIndex = -1;
    }
    marqueeTrack.append(clone);
  }

  const focalItems = Array.from(document.querySelectorAll(".focal-item[data-reel]"));
  const videos = { agentic: videoAgentic, rag: videoRag };
  if (!videoAgentic && !videoRag) return;

  let activeKey = "agentic";
  let paused = REDUCED_MOTION();
  const pauseListeners = [];

  function applyPlaybackState() {
    document.body.dataset.heroPaused = String(paused);
    for (const [key, vid] of Object.entries(videos)) {
      if (!vid) continue;
      vid.classList.toggle("is-active", key === activeKey);
      if (paused) {
        vid.pause();
      } else if (key === activeKey) {
        const p = vid.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    }
    if (pauseBtn) {
      pauseBtn.dataset.paused = String(paused);
      pauseBtn.setAttribute("aria-pressed", String(paused));
      pauseBtn.setAttribute("aria-label", paused ? "Putar animasi latar" : "Jeda animasi latar");
      pauseBtn.setAttribute("title", paused ? "Putar animasi latar" : "Jeda animasi latar");
    }
    for (const fn of pauseListeners) fn(paused);
  }

  function switchReel(nextKey) {
    if (videos[nextKey] && nextKey !== activeKey) {
      activeKey = nextKey;
      const nextVid = videos[nextKey];
      if (!paused && nextVid) {
        const p = nextVid.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
      for (const [k, vid] of Object.entries(videos)) {
        if (vid) vid.classList.toggle("is-active", k === activeKey);
      }
    }
  }

  for (const item of focalItems) {
    const activate = () => {
      switchReel(item.dataset.reel || "agentic");
    };
    item.addEventListener("mouseenter", activate);
    item.addEventListener("focus", activate);
  }

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      paused = !paused;
      applyPlaybackState();
    });
  }

  applyPlaybackState();
  return {
    isPaused() {
      return paused;
    },
    onPauseChange(cb) {
      pauseListeners.push(cb);
    },
    setDefaultSub() {},
  };
}

// 2. 3D City Isometrik Arsitektural (22x22 Grid, Retina High-DPI, Skyline Downtown, Sungai, Kereta Layang & Taman Kota)
export function initHeroCampusCanvas(canvas, pauseButton) {
  if (!canvas) return { setPaused() {} };
  const ctx = canvas.getContext("2d");
  const W = 1180;
  const H = 640;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * DPR;
  canvas.height = H * DPR;

  const GRID = 22;
  const tileW = 46;
  const originX = W * 0.5;
  const originY = 94;
  const Z_TOP = 18;

  // Kanvas Dasar Kota (Fondasi 3 Tingkat, Sungai Kota, Jalan Raya, Zebra Cross, Taman & Plaza)
  const groundCanvas = document.createElement("canvas");
  groundCanvas.width = W * DPR;
  groundCanvas.height = H * DPR;
  const gctx = groundCanvas.getContext("2d");
  gctx.scale(DPR, DPR);

  // Pendaran Atmosferik Halus di Bawah 3D City
  const bgGlow = gctx.createRadialGradient(originX, 336, 40, originX, 336, 520);
  bgGlow.addColorStop(0, "rgba(71, 108, 158, 0.23)");
  bgGlow.addColorStop(0.62, "rgba(30, 48, 74, 0.09)");
  bgGlow.addColorStop(1, "rgba(12, 17, 26, 0)");
  gctx.fillStyle = bgGlow;
  gctx.fillRect(0, 0, W, H);

  // Fondasi Panggung Kota 3 Tingkat (Bevelled Cool-Obsidian Plinth)
  drawIsoPrism(gctx, -0.42, -0.42, GRID + 0.84, GRID + 0.84, 5.5, originX, originY, tileW, "#0d1420", {
    leftColor: "#090e17",
    rightColor: "#060a10",
    edgeStroke: "rgba(148, 179, 214, 0.19)",
  });
  drawIsoPrism(gctx, -0.18, -0.18, GRID + 0.36, GRID + 0.36, 6, originX, originY, tileW, "#131d2c", {
    z0: 5.5,
    leftColor: "#0e1622",
    rightColor: "#090f18",
    edgeStroke: "rgba(164, 194, 228, 0.21)",
  });
  drawIsoPrism(gctx, 0, 0, GRID, GRID, 6.5, originX, originY, tileW, "#1d283a", {
    z0: 11.5,
    leftColor: "#141d2b",
    rightColor: "#0e1520",
    edgeStroke: "rgba(186, 212, 240, 0.26)",
  });

  // Grid Halus Blok Kota
  gctx.strokeStyle = "rgba(148, 179, 214, 0.055)";
  gctx.lineWidth = 0.7;
  for (let i = 1; i < GRID; i += 1) {
    const a = isoProject(i, 0, Z_TOP + 0.08, originX, originY, tileW);
    const b = isoProject(i, GRID, Z_TOP + 0.08, originX, originY, tileW);
    gctx.beginPath();
    gctx.moveTo(a.x, a.y);
    gctx.lineTo(b.x, b.y);
    gctx.stroke();

    const c = isoProject(0, i, Z_TOP + 0.08, originX, originY, tileW);
    const d = isoProject(GRID, i, Z_TOP + 0.08, originX, originY, tileW);
    gctx.beginPath();
    gctx.moveTo(c.x, c.y);
    gctx.lineTo(d.x, d.y);
    gctx.stroke();
  }

  // Taman Kota Tengah (Central Urban Park) & Kolam Air Mancur Monokromatik Dingin
  drawIsoTile(gctx, 7.35, 11.2, 6.95, 4.0, originX, originY, tileW, "#253447", Z_TOP + 0.25, "rgba(186, 212, 240, 0.18)");
  drawIsoTile(gctx, 7.65, 11.45, 6.35, 3.5, originX, originY, tileW, "#1c2838", Z_TOP + 0.34);
  drawIsoTile(gctx, 7.65, 12.92, 6.35, 0.56, originX, originY, tileW, "#334459", Z_TOP + 0.42);
  drawIsoTile(gctx, 10.55, 11.45, 0.56, 3.5, originX, originY, tileW, "#334459", Z_TOP + 0.42);
  drawIsoTile(gctx, 9.7, 12.35, 2.25, 1.7, originX, originY, tileW, "#3b4e66", Z_TOP + 0.46, "rgba(203, 213, 225, 0.26)");
  drawIsoTile(gctx, 10.1, 12.62, 1.45, 1.16, originX, originY, tileW, "#12263c", Z_TOP + 0.54, "rgba(186, 212, 240, 0.38)");

  // Taman Danau Barat-Daya
  drawIsoTile(gctx, 0.7, 17.3, 4.4, 3.95, originX, originY, tileW, "#1c2838", Z_TOP + 0.28, "rgba(148, 179, 214, 0.16)");
  drawIsoTile(gctx, 1.4, 18.0, 3.0, 2.55, originX, originY, tileW, "#122438", Z_TOP + 0.36, "rgba(186, 212, 240, 0.26)");

  // Jaringan Jalan Raya Aspal & Trotoar Kota (3 Boulevard Horizontal + 2 Avenue Utama + Jalan Lokal)
  const hRoads = [4.6, 9.45, 15.5];
  const vRoads = [5.45, 14.75];
  const ROAD_W = 1.45;

  for (const rv of hRoads) {
    drawIsoTile(gctx, 0.2, rv - 0.16, GRID - 0.4, ROAD_W + 0.32, originX, originY, tileW, "#2a384c", Z_TOP + 0.38);
    drawIsoTile(gctx, 0.2, rv, GRID - 0.4, ROAD_W, originX, originY, tileW, "#151e2c", Z_TOP + 0.45);
  }
  for (const ru of vRoads) {
    drawIsoTile(gctx, ru - 0.16, 0.2, ROAD_W + 0.32, GRID - 0.4, originX, originY, tileW, "#2a384c", Z_TOP + 0.38);
    drawIsoTile(gctx, ru, 0.2, ROAD_W, GRID - 0.4, originX, originY, tileW, "#151e2c", Z_TOP + 0.45);
  }
  // Jalan Lokal Distrik Selatan (u = 10.3 .. 11.55, v = 16.95 .. 21.8)
  drawIsoTile(gctx, 10.22, 16.95, 1.4, 4.85, originX, originY, tileW, "#2a384c", Z_TOP + 0.38);
  drawIsoTile(gctx, 10.34, 16.95, 1.16, 4.85, originX, originY, tileW, "#151e2c", Z_TOP + 0.45);

  // Marka Garis Putus-Putus Tengah Jalan
  gctx.strokeStyle = "rgba(203, 213, 225, 0.28)";
  gctx.lineWidth = 0.9;
  for (const rv of hRoads) {
    const midV = rv + ROAD_W * 0.5;
    for (let u = 0.7; u < GRID - 0.9; u += 1.15) {
      if (vRoads.some((ru) => u > ru - 0.45 && u < ru + ROAD_W + 0.3)) continue;
      const p1 = isoProject(u, midV, Z_TOP + 0.5, originX, originY, tileW);
      const p2 = isoProject(u + 0.52, midV, Z_TOP + 0.5, originX, originY, tileW);
      gctx.beginPath();
      gctx.moveTo(p1.x, p1.y);
      gctx.lineTo(p2.x, p2.y);
      gctx.stroke();
    }
  }
  for (const ru of vRoads) {
    const midU = ru + ROAD_W * 0.5;
    for (let v = 0.7; v < GRID - 0.9; v += 1.15) {
      if (v > 6.2 && v < 9.3) continue;
      if (hRoads.some((rv) => v > rv - 0.45 && v < rv + ROAD_W + 0.3)) continue;
      const p1 = isoProject(midU, v, Z_TOP + 0.5, originX, originY, tileW);
      const p2 = isoProject(midU, v + 0.52, Z_TOP + 0.5, originX, originY, tileW);
      gctx.beginPath();
      gctx.moveTo(p1.x, p1.y);
      gctx.lineTo(p2.x, p2.y);
      gctx.stroke();
    }
  }

  // Zebra Cross di Persimpangan Utama
  for (const ru of vRoads) {
    for (const rv of hRoads) {
      for (let s = 0.22; s < ROAD_W - 0.15; s += 0.3) {
        drawIsoTile(gctx, ru - 0.36, rv + s, 0.28, 0.14, originX, originY, tileW, "rgba(226, 232, 240, 0.36)", Z_TOP + 0.5);
        drawIsoTile(gctx, ru + ROAD_W + 0.08, rv + s, 0.28, 0.14, originX, originY, tileW, "rgba(226, 232, 240, 0.36)", Z_TOP + 0.5);
      }
    }
  }

  // Sungai Utama Kota (Grand Urban Waterfront Canal) Membelah Downtown & Midtown (v = 6.35 .. 8.75)
  drawIsoTile(gctx, 0.05, 6.35, GRID - 0.1, 2.4, originX, originY, tileW, "#2b3a4f", Z_TOP + 0.48);
  drawIsoTile(gctx, 0.05, 6.53, GRID - 0.1, 2.04, originX, originY, tileW, "#0d1f33", Z_TOP + 0.54, "rgba(147, 197, 253, 0.24)");
  drawIsoTile(gctx, 0.05, 6.7, GRID - 0.1, 1.7, originX, originY, tileW, "#122942", Z_TOP + 0.58);

  // Kumpulan Sprite Bangunan, Jembatan Sungai & Jalur Kereta Layang (True Isometric Depth Occlusion)
  const staticSprites = [];

  function bakeStructureSprite(u, v, du, dv, minZ, maxZ, drawFn, depthOverride = null) {
    const leftPt = isoProject(u, v + dv, minZ, originX, originY, tileW);
    const rightPt = isoProject(u + du, v, minZ, originX, originY, tileW);
    const topPt = isoProject(u, v, maxZ, originX, originY, tileW);
    const bottomPt = isoProject(u + du, v + dv, minZ, originX, originY, tileW);

    const sx = Math.floor(leftPt.x - 10);
    const sy = Math.floor(topPt.y - 12);
    const sw = Math.ceil(rightPt.x - sx + 10);
    const sh = Math.ceil(bottomPt.y - sy + 10);

    const sc = document.createElement("canvas");
    sc.width = Math.max(1, sw * DPR);
    sc.height = Math.max(1, sh * DPR);
    const sctx = sc.getContext("2d");
    sctx.scale(DPR, DPR);
    sctx.translate(-sx, -sy);
    drawFn(sctx);

    staticSprites.push({
      kind: "sprite",
      canvas: sc,
      x: sx,
      y: sy,
      w: sw,
      h: sh,
      depth: depthOverride !== null ? depthOverride : (u + du * 0.5) + (v + dv * 0.5),
    });
  }

  function addBuilding(u, v, du, dv, tiers, roofExtras = null) {
    const totalH = tiers.reduce((acc, t) => acc + t.h, 0);
    const spireH = roofExtras?.spireH || 0;
    const topZ = Z_TOP + totalH;

    bakeStructureSprite(u, v, du, dv, Z_TOP, topZ + spireH + 14, (sctx) => {
      let curU = u;
      let curV = v;
      let curDu = du;
      let curDv = dv;
      let curZ = Z_TOP;

      for (const tier of tiers) {
        const inU = tier.insetU !== undefined ? tier.insetU : (tier.inset || 0);
        const inV = tier.insetV !== undefined ? tier.insetV : (tier.inset || 0);
        curU += inU;
        curV += inV;
        curDu -= inU * 2;
        curDv -= inV * 2;
        drawIsoPrism(sctx, curU, curV, curDu, curDv, tier.h, originX, originY, tileW, tier.color, {
          z0: curZ,
          windows: tier.windows !== false,
          lightFacade: Boolean(tier.lightFacade),
          glowBandZ: tier.glowBandZ || 0,
          glowBandColor: tier.glowBandColor || null,
          edgeStroke: "rgba(214, 230, 248, 0.16)",
        });
        curZ += tier.h;
      }

      if (roofExtras?.hvac) {
        drawIsoPrism(
          sctx,
          curU + curDu * 0.22,
          curV + curDv * 0.22,
          Math.max(0.35, curDu * 0.32),
          Math.max(0.35, curDv * 0.32),
          4.5,
          originX,
          originY,
          tileW,
          "#64748b",
          { z0: topZ, windows: false },
        );
      }
      if (roofExtras?.helipad) {
        const hp = isoProject(u + du * 0.5, v + dv * 0.5, topZ + 0.3, originX, originY, tileW);
        sctx.strokeStyle = "rgba(226, 232, 240, 0.72)";
        sctx.lineWidth = 1.2;
        sctx.beginPath();
        sctx.ellipse(hp.x, hp.y, 10.5, 5.2, 0, 0, Math.PI * 2);
        sctx.stroke();
        sctx.fillStyle = "rgba(248, 250, 252, 0.78)";
        sctx.font = "700 7px 'DM Sans', sans-serif";
        sctx.textAlign = "center";
        sctx.fillText("H", hp.x, hp.y + 2.4);
      }
      if (roofExtras?.spireH) {
        drawIsoSpire(
          sctx,
          u + du * 0.5,
          v + dv * 0.5,
          topZ,
          roofExtras.spireH,
          originX,
          originY,
          tileW,
          roofExtras.beaconColor || "#f8fafc",
        );
      }
    });
  }

  // Dua Jembatan Suspensi Jalan Raya Melintasi Sungai Kota (di Avenue u = 5.45 & u = 14.75)
  for (const bu of vRoads) {
    bakeStructureSprite(
      bu - 0.16,
      6.2,
      ROAD_W + 0.32,
      2.7,
      Z_TOP,
      Z_TOP + 26,
      (sctx) => {
        drawIsoPrism(sctx, bu - 0.1, 6.25, ROAD_W + 0.2, 2.6, 3.2, originX, originY, tileW, "#222f42", {
          z0: Z_TOP + 5.2,
          leftColor: "#475569",
          rightColor: "#334155",
          windows: false,
          edgeStroke: "rgba(203, 213, 225, 0.28)",
        });
        for (const pv of [6.8, 8.25]) {
          drawIsoPrism(sctx, bu - 0.14, pv, 0.22, 0.22, 16, originX, originY, tileW, "#cbd5e1", {
            z0: Z_TOP + 5.2,
            windows: false,
          });
          drawIsoPrism(sctx, bu + ROAD_W - 0.08, pv, 0.22, 0.22, 16, originX, originY, tileW, "#cbd5e1", {
            z0: Z_TOP + 5.2,
            windows: false,
          });
        }
      },
      bu + ROAD_W * 0.5 + 7.55 + 1.35,
    );
  }

  // Jalur Viaduk Kereta Metro Layang Kota (Melintasi Timur-ke-Barat di v = 8.88, Esplanade Selatan Sungai)
  for (let seg = 0; seg < 11; seg += 1) {
    const su = seg * 2.0;
    bakeStructureSprite(
      su,
      8.82,
      2.02,
      0.5,
      Z_TOP,
      Z_TOP + 22,
      (sctx) => {
        if (seg > 0 && !vRoads.some((ru) => Math.abs(su - (ru + 0.7)) < 0.95)) {
          drawIsoPrism(sctx, su + 0.1, 8.93, 0.28, 0.28, 15.5, originX, originY, tileW, "#475569", {
            z0: Z_TOP,
            windows: false,
          });
        }
        drawIsoPrism(sctx, su, 8.86, 2.02, 0.44, 2.8, originX, originY, tileW, "#94a3b8", {
          z0: Z_TOP + 15.5,
          leftColor: "#64748b",
          rightColor: "#475569",
          windows: false,
        });
      },
      su + 1.0 + 9.08 + 1.4,
    );
  }

  // =========================================================================
  // DISTRIK 1: DOWNTOWN SKYLINE (Utara Sungai, v = 0.65 .. 4.35)
  // =========================================================================

  // Blok Barat-Utara (u = 0.65 .. 5.15)
  addBuilding(0.65, 0.75, 1.85, 3.5, [
    { h: 14, color: "#273549" },
    { h: 44, insetU: 0.15, insetV: 0.25, color: "#94a3b8", lightFacade: true },
  ], { hvac: true });
  addBuilding(
    2.75,
    0.75,
    2.35,
    2.1,
    [
      { h: 15, color: "#1e293b" },
      { h: 62, inset: 0.22, color: "#334155", glowBandZ: 54 },
      { h: 20, inset: 0.26, color: "#cbd5e1", lightFacade: true },
    ],
    { spireH: 15, beaconColor: "#e2e8f0" },
  );
  addBuilding(2.75, 3.05, 2.35, 1.25, [
    { h: 28, color: "#475569" },
    { h: 10, inset: 0.18, color: "#cbd5e1", windows: false },
  ]);

  // Blok Pusat Downtown (u = 7.20 .. 14.45)
  addBuilding(
    7.25,
    0.75,
    1.85,
    3.5,
    [
      { h: 16, color: "#1e293b" },
      { h: 66, insetU: 0.16, insetV: 0.28, color: "#475569", glowBandZ: 58, glowBandColor: "rgba(226, 232, 240, 0.78)" },
      { h: 18, insetU: 0.2, insetV: 0.4, color: "#94a3b8", lightFacade: true },
    ],
    { hvac: true },
  );
  // Landmark Supertall Pencakar Langit Utama
  addBuilding(
    9.35,
    0.75,
    2.45,
    2.35,
    [
      { h: 20, color: "#1e293b", glowBandZ: 17, glowBandColor: "rgba(203, 213, 225, 0.75)" },
      { h: 56, inset: 0.28, color: "#334155", glowBandZ: 50, glowBandColor: "rgba(241, 245, 249, 0.88)" },
      { h: 46, inset: 0.26, color: "#475569", glowBandZ: 41 },
      { h: 24, inset: 0.26, color: "#cbd5e1", lightFacade: true },
      { h: 10, inset: 0.2, color: "#e2e8f0", windows: false },
    ],
    { spireH: 22, beaconColor: "#ffffff" },
  );
  addBuilding(9.35, 3.3, 2.45, 1.0, [
    { h: 22, color: "#334155", glowBandZ: 18, glowBandColor: "rgba(226, 232, 240, 0.78)" },
  ]);
  // Menara Kembar Slab Persegi Panjang + Skybridge Udara
  addBuilding(
    12.05,
    0.75,
    2.35,
    1.5,
    [
      { h: 16, color: "#1e293b" },
      { h: 72, insetU: 0.18, insetV: 0.12, color: "#cbd5e1", lightFacade: true, glowBandZ: 64 },
      { h: 18, insetU: 0.26, insetV: 0.18, color: "#64748b" },
    ],
    { spireH: 16, beaconColor: "#e2e8f0" },
  );
  addBuilding(
    12.05,
    2.65,
    2.35,
    1.65,
    [
      { h: 14, color: "#273549" },
      { h: 58, insetU: 0.18, insetV: 0.14, color: "#3b4d66", glowBandZ: 50 },
    ],
    { helipad: true },
  );
  bakeStructureSprite(12.85, 2.1, 0.75, 0.68, Z_TOP + 50, Z_TOP + 57, (sctx) => {
    drawIsoPrism(sctx, 12.85, 2.1, 0.75, 0.68, 4.5, originX, originY, tileW, "#e2e8f0", {
      z0: Z_TOP + 50,
      windows: false,
    });
  });

  // Blok Timur-Utara Financial District (u = 16.50 .. 21.35)
  addBuilding(
    16.55,
    0.75,
    2.35,
    2.15,
    [
      { h: 18, color: "#1e293b" },
      { h: 68, inset: 0.24, color: "#cbd5e1", lightFacade: true, glowBandZ: 60, glowBandColor: "rgba(226, 232, 240, 0.78)" },
      { h: 22, inset: 0.28, color: "#475569" },
    ],
    { spireH: 18, beaconColor: "#f8fafc" },
  );
  addBuilding(16.55, 3.1, 2.35, 1.2, [
    { h: 36, color: "#334155", glowBandZ: 30 },
  ], { hvac: true });
  addBuilding(19.2, 0.75, 2.1, 3.55, [
    { h: 14, color: "#1e293b" },
    { h: 52, insetU: 0.16, insetV: 0.28, color: "#475569", glowBandZ: 45 },
  ], { hvac: true });

  // =========================================================================
  // DISTRIK 2: MIDTOWN, KOMPLEKS L-SHAPE & CIVIC HALL (v = 11.20 .. 15.20)
  // =========================================================================

  // Kompleks Apartemen L-Shape Barat (Mengelilingi Courtyard)
  addBuilding(0.7, 11.25, 4.35, 1.55, [
    { h: 14, color: "#1e293b" },
    { h: 44, insetU: 0.2, insetV: 0.14, color: "#cbd5e1", lightFacade: true },
  ], { hvac: true });
  addBuilding(0.7, 12.85, 1.65, 2.3, [
    { h: 14, color: "#1e293b" },
    { h: 38, insetU: 0.15, insetV: 0.2, color: "#64748b" },
  ]);
  addBuilding(2.75, 13.35, 2.25, 1.75, [
    { h: 20, color: "#334155", glowBandZ: 16, glowBandColor: "rgba(226, 232, 240, 0.72)" },
  ]);

  // Kompleks Perkantoran & Civic Center Timur Taman (u = 16.50 .. 21.35)
  addBuilding(
    16.55,
    11.25,
    2.35,
    2.0,
    [
      { h: 16, color: "#1e293b" },
      { h: 52, inset: 0.22, color: "#3b4d66", glowBandZ: 45 },
      { h: 16, inset: 0.26, color: "#cbd5e1", lightFacade: true },
    ],
    { helipad: true },
  );
  addBuilding(16.55, 13.45, 2.35, 1.7, [
    { h: 14, color: "#273549" },
    { h: 34, inset: 0.2, color: "#94a3b8", lightFacade: true },
  ], { hvac: true });
  addBuilding(19.2, 11.25, 2.1, 3.9, [
    { h: 14, color: "#1e293b" },
    { h: 42, insetU: 0.16, insetV: 0.3, color: "#475569", glowBandZ: 36 },
  ]);

  // =========================================================================
  // DISTRIK 3: NEIGHBORHOOD TOWNHOUSE, RUKO & PLAZA DEPAN (v = 17.25 .. 21.35)
  // =========================================================================

  // Sub-blok Selatan-Barat (u = 7.25 .. 10.05)
  addBuilding(7.25, 17.35, 1.3, 1.75, [
    { h: 32, color: "#cbd5e1", lightFacade: true },
  ]);
  addBuilding(8.7, 17.35, 1.35, 1.75, [
    { h: 26, color: "#475569" },
  ]);
  addBuilding(7.25, 19.4, 2.8, 1.8, [
    { h: 12, color: "#1e293b" },
    { h: 24, inset: 0.16, color: "#64748b" },
  ], { hvac: true });

  // Sub-blok Selatan-Timur (u = 11.80 .. 14.40)
  addBuilding(11.85, 17.35, 2.5, 1.75, [
    { h: 14, color: "#1e293b" },
    { h: 30, inset: 0.18, color: "#cbd5e1", lightFacade: true },
  ]);
  addBuilding(11.85, 19.4, 1.2, 1.8, [
    { h: 28, color: "#334155" },
  ]);
  addBuilding(13.2, 19.4, 1.2, 1.8, [
    { h: 24, color: "#94a3b8", lightFacade: true },
  ]);

  // Blok Sudut Tenggara (u = 16.50 .. 21.35)
  addBuilding(16.55, 17.35, 2.35, 1.8, [
    { h: 14, color: "#1e293b" },
    { h: 34, inset: 0.2, color: "#475569", glowBandZ: 28 },
  ], { hvac: true });
  addBuilding(16.55, 19.45, 2.35, 1.75, [
    { h: 26, color: "#cbd5e1", lightFacade: true },
  ]);
  addBuilding(19.2, 17.35, 2.1, 3.85, [
    { h: 12, color: "#1e293b" },
    { h: 28, insetU: 0.16, insetV: 0.24, color: "#334155" },
  ]);

  // Pepohonan Taman Kota, Promenade Sungai & Lampu Jalan
  const trees = [
    [8.1, 11.8, 0], [9.2, 11.75, 1], [12.4, 11.75, 2], [13.5, 11.85, 0],
    [8.1, 14.55, 2], [9.25, 14.6, 0], [12.4, 14.6, 1], [13.5, 14.5, 2],
    [8.05, 12.6, 1], [13.55, 13.7, 0],
    [0.95, 17.65, 1], [4.75, 17.65, 2], [0.95, 20.85, 0], [4.75, 20.85, 1], [2.85, 20.95, 2],
    [1.2, 6.2, 0], [3.8, 6.2, 1], [8.2, 6.2, 2], [10.8, 6.2, 0], [13.4, 6.2, 1], [17.6, 6.2, 2],
    [2.6, 13.0, 1], [5.15, 15.25, 0], [7.3, 15.25, 2], [14.3, 15.25, 1],
  ];
  for (const [tu, tv, tvIdx] of trees) {
    staticSprites.push({ kind: "tree", u: tu, v: tv, variant: tvIdx, depth: tu + tv });
  }

  const lamps = [
    [5.3, 4.45], [7.05, 4.45], [14.6, 4.45], [16.35, 4.45],
    [5.3, 11.05], [7.05, 11.05], [14.6, 11.05], [16.35, 11.05],
    [5.3, 15.35], [7.05, 15.35], [14.6, 15.35], [16.35, 15.35],
    [9.55, 13.2], [12.15, 13.2], [10.15, 17.2], [11.65, 17.2],
  ];
  for (const [lu, lv] of lamps) {
    staticSprites.push({ kind: "lamp", u: lu, v: lv, depth: lu + lv });
  }

  // Kendaraan Kota (Mobil Sedan, Bus Kota & Van di Lajur Jalan Raya & Jembatan Sungai)
  const vehicles = [
    { axis: "u", fixed: 4.92, pos: 1.5, min: 0.5, max: 21.2, dir: 1, speed: 1.65, len: 0.44, wid: 0.24, h: 3.8, color: "#e2e8f0" },
    { axis: "u", fixed: 5.65, pos: 18.4, min: 0.5, max: 21.2, dir: -1, speed: 1.45, len: 0.72, wid: 0.26, h: 4.8, color: "#cbd5e1" },
    { axis: "u", fixed: 9.78, pos: 4.2, min: 0.5, max: 21.2, dir: 1, speed: 1.55, len: 0.44, wid: 0.24, h: 3.8, color: "#94a3b8" },
    { axis: "u", fixed: 10.48, pos: 16.0, min: 0.5, max: 21.2, dir: -1, speed: 1.75, len: 0.42, wid: 0.24, h: 3.6, color: "#f8fafc" },
    { axis: "u", fixed: 15.82, pos: 2.6, min: 0.5, max: 21.2, dir: 1, speed: 1.38, len: 0.68, wid: 0.26, h: 4.6, color: "#cbd5e1" },
    { axis: "u", fixed: 16.52, pos: 19.5, min: 0.5, max: 21.2, dir: -1, speed: 1.6, len: 0.44, wid: 0.24, h: 3.8, color: "#64748b" },
    { axis: "v", fixed: 5.8, pos: 2.0, min: 0.5, max: 21.2, dir: 1, speed: 1.5, len: 0.24, wid: 0.44, h: 3.8, color: "#f8fafc", bridgeRoad: true },
    { axis: "v", fixed: 6.52, pos: 19.0, min: 0.5, max: 21.2, dir: -1, speed: 1.42, len: 0.26, wid: 0.68, h: 4.7, color: "#cbd5e1", bridgeRoad: true },
    { axis: "v", fixed: 15.1, pos: 11.5, min: 0.5, max: 21.2, dir: 1, speed: 1.58, len: 0.24, wid: 0.44, h: 3.8, color: "#94a3b8", bridgeRoad: true },
    { axis: "v", fixed: 15.82, pos: 17.2, min: 0.5, max: 21.2, dir: -1, speed: 1.48, len: 0.24, wid: 0.44, h: 3.8, color: "#e2e8f0", bridgeRoad: true },
  ];

  // Kapal Ferry / Water-Taxi Mengalir di Sungai Kota (Melintas di Bawah Kedua Jembatan!)
  const boats = [
    { u: 2.5, v: 7.15, dir: 1, speed: 0.72, color: "#f8fafc" },
    { u: 17.5, v: 7.8, dir: -1, speed: 0.64, color: "#cbd5e1" },
  ];

  // Kereta Metro Kota 3-Gerbong di Atas Jalur Viaduk Layang
  const metroTrain = { u: 1.5, dir: 1, speed: 2.45 };

  // Pejalan Kaki di Trotoar Kota & Jalan Setapak Taman
  const walkers = Array.from({ length: 28 }, (_, i) => {
    if (i < 6) {
      const horiz = i % 2 === 0;
      return {
        axis: horiz ? "u" : "v",
        fixed: horiz ? 13.2 : 10.82,
        pos: horiz ? 8.1 + i * 0.85 : 11.7 + (i % 3) * 1.0,
        min: horiz ? 7.9 : 11.55,
        max: horiz ? 13.8 : 14.8,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 0.34 + (i % 3) * 0.06,
        shirt: ["#cbd5e1", "#94a3b8", "#64748b"][i % 3],
        phase: i * 0.9,
      };
    }
    const onU = i % 2 === 0;
    const hSidewalks = [4.46, 6.14, 11.04, 15.36, 17.08];
    const vSidewalks = [5.32, 7.02, 14.62, 16.32];
    const lane = onU ? hSidewalks[i % hSidewalks.length] : vSidewalks[i % vSidewalks.length];
    return {
      axis: onU ? "u" : "v",
      fixed: lane,
      pos: onU ? ((i * 1.73) % 19.4 + 0.9) : (11.3 + ((i * 1.37) % 9.6)),
      min: onU ? 0.8 : 11.2,
      max: onU ? 21.1 : 21.1,
      dir: i % 3 === 0 ? -1 : 1,
      speed: 0.35 + (i % 5) * 0.06,
      shirt: ["#94a3b8", "#cbd5e1", "#64748b", "#e2e8f0", "#475569"][i % 5],
      phase: i * 0.75,
    };
  });

  let paused = REDUCED_MOTION();
  let lastTime = performance.now();
  const renderList = [];

  function syncPauseBtn() {
    document.body.dataset.heroPaused = String(paused);
    if (!pauseButton) return;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Putar 3D City" : "Jeda 3D City";
  }
  syncPauseBtn();

  if (pauseButton) {
    pauseButton.addEventListener("click", () => {
      paused = !paused;
      syncPauseBtn();
    });
  }

  function bridgeElevationAt(v) {
    if (v < 5.95 || v > 9.15) return Z_TOP + 0.65;
    if (v >= 6.35 && v <= 8.75) return Z_TOP + 8.6;
    if (v < 6.35) {
      const t = (v - 5.95) / 0.4;
      return Z_TOP + 0.65 + t * 7.95;
    }
    const t = (9.15 - v) / 0.4;
    return Z_TOP + 0.65 + t * 7.95;
  }

  function drawFrame(now) {
    const dt = Math.min(0.06, (now - lastTime) / 1000);
    lastTime = now;
    const tSec = now / 1000;

    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(groundCanvas, 0, 0, W, H);

    // Riak Air Halus di Kolam Air Mancur Taman Kota Tengah
    const fountainPt = isoProject(10.82, 13.2, Z_TOP + 0.7, originX, originY, tileW);
    const rippleR = 5 + (paused ? 2 : (tSec * 7) % 9);
    ctx.strokeStyle = "rgba(186, 230, 253, 0.42)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(fountainPt.x, fountainPt.y, rippleR * 1.5, rippleR * 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Susun Daftar Render True Isometric Depth
    renderList.length = 0;
    for (let i = 0; i < staticSprites.length; i += 1) {
      renderList.push(staticSprites[i]);
    }

    for (const b of boats) {
      if (!paused) {
        b.u += b.dir * b.speed * dt;
        if (b.u > 20.6) b.u = 0.6;
        if (b.u < 0.6) b.u = 20.6;
      }
      renderList.push({
        kind: "boat",
        u: b.u,
        v: b.v,
        dir: b.dir,
        color: b.color,
        depth: b.u + b.v + 0.25,
      });
    }

    for (const veh of vehicles) {
      if (!paused) {
        veh.pos += veh.dir * veh.speed * dt;
        if (veh.pos > veh.max) veh.pos = veh.min;
        if (veh.pos < veh.min) veh.pos = veh.max;
      }
      const cu = veh.axis === "u" ? veh.pos : veh.fixed;
      const cv = veh.axis === "v" ? veh.pos : veh.fixed;
      const onBridge = Boolean(veh.bridgeRoad && cv >= 5.95 && cv <= 9.15);
      const cz = veh.bridgeRoad ? bridgeElevationAt(cv) : Z_TOP + 0.65;
      renderList.push({
        kind: "vehicle",
        u: cu,
        v: cv,
        du: veh.len,
        dv: veh.wid,
        h: veh.h,
        z: cz,
        color: veh.color,
        depth: cu + cv + (onBridge ? 1.55 : 0.28),
      });
    }

    if (!paused) {
      metroTrain.u += metroTrain.dir * metroTrain.speed * dt;
      if (metroTrain.u >= 19.2 || metroTrain.u <= 0.4) {
        metroTrain.u = Math.max(0.4, Math.min(19.2, metroTrain.u));
        metroTrain.dir *= -1;
      }
    }
    for (let car = 0; car < 3; car += 1) {
      const carU = metroTrain.u + car * 0.86;
      if (carU < 0.1 || carU > 21.1) continue;
      renderList.push({
        kind: "metro",
        u: carU,
        v: 8.94,
        isLead: (metroTrain.dir > 0 && car === 2) || (metroTrain.dir < 0 && car === 0),
        // Harus selalu >= depth segmen viaduk berikutnya yang tersentuh (su + 11.48, su <= carU + 0.78)
        // agar gerbong tidak pernah terpotong atau berkedip di bawah dek viaduk.
        depth: carU + 1.0 + 9.08 + 2.25,
      });
    }

    for (const w of walkers) {
      if (!paused) {
        w.pos += w.dir * w.speed * dt;
        if (w.pos > w.max || w.pos < w.min) {
          w.dir *= -1;
          w.pos = Math.max(w.min, Math.min(w.max, w.pos));
        }
      }
      const wu = w.axis === "u" ? w.pos : w.fixed;
      const wv = w.axis === "v" ? w.pos : w.fixed;
      renderList.push({
        kind: "walker",
        u: wu,
        v: wv,
        shirt: w.shirt,
        phase: w.phase,
        depth: wu + wv,
      });
    }

    renderList.sort((a, b) => a.depth - b.depth);

    for (let i = 0; i < renderList.length; i += 1) {
      const item = renderList[i];
      if (item.kind === "sprite") {
        ctx.drawImage(item.canvas, item.x, item.y, item.w, item.h);
      } else if (item.kind === "boat") {
        const wakeU = item.dir > 0 ? item.u - 0.35 : item.u + 0.95;
        const wp = isoProject(wakeU, item.v + 0.16, Z_TOP + 0.62, originX, originY, tileW);
        ctx.strokeStyle = "rgba(186, 230, 253, 0.36)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(wp.x - 5, wp.y);
        ctx.lineTo(wp.x + 5, wp.y);
        ctx.stroke();

        drawIsoPrism(ctx, item.u, item.v, 0.82, 0.32, 2.8, originX, originY, tileW, item.color, {
          z0: Z_TOP + 0.6,
          leftColor: "#64748b",
          rightColor: "#475569",
        });
        drawIsoPrism(ctx, item.u + 0.2, item.v + 0.06, 0.38, 0.2, 2.1, originX, originY, tileW, "#1e293b", {
          z0: Z_TOP + 3.4,
        });
      } else if (item.kind === "vehicle") {
        drawIsoPrism(ctx, item.u, item.v, item.du, item.dv, item.h, originX, originY, tileW, item.color, {
          z0: item.z,
        });
      } else if (item.kind === "metro") {
        drawIsoPrism(ctx, item.u, item.v, 0.78, 0.28, 4.8, originX, originY, tileW, "#f1f5f9", {
          z0: Z_TOP + 18.3,
          leftColor: "#cbd5e1",
          rightColor: "#94a3b8",
          glowBandZ: 3.1,
          glowBandColor: item.isLead ? "rgba(248, 250, 252, 0.95)" : "rgba(203, 213, 225, 0.85)",
        });
      } else if (item.kind === "walker") {
        const p = isoProject(item.u, item.v, Z_TOP + 0.55, originX, originY, tileW);
        const bob = paused ? 0 : Math.abs(Math.sin(tSec * 6.5 + item.phase)) * 1.05;
        ctx.fillStyle = "rgba(5, 8, 13, 0.45)";
        ctx.fillRect(p.x - 1.6, p.y - 0.7, 3.5, 1.6);
        ctx.fillStyle = item.shirt;
        ctx.fillRect(p.x - 1.3, p.y - 6 - bob, 2.7, 3.2);
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(p.x - 1.3, p.y - 8.3 - bob, 2.7, 2.3);
      } else if (item.kind === "tree") {
        drawIsoNodeTree(ctx, item.u, item.v, originX, originY, tileW, Z_TOP + 0.3, item.variant);
      } else if (item.kind === "lamp") {
        drawStreetLamp(ctx, item.u, item.v, originX, originY, tileW, Z_TOP + 0.45);
      }
    }

    ctx.restore();
    requestAnimationFrame(drawFrame);
  }

  requestAnimationFrame(drawFrame);
  return {
    setPaused(val) {
      paused = Boolean(val);
      syncPauseBtn();
    },
  };
}
