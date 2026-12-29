import * as THREE from "/vendor/three.module.min.js";
import { ALL_OBJECTS, findObject, nearestPoint } from "/office-objects.js";

const STATUS_HEX = {
  idle: 0x8e9cb2,
  active: 0x14161d,
  running: 0x14161d,
  revising: 0x8b2b2c,
  blocked: 0x8b2b2c,
  fallback: 0x8b2b2c,
  done: 0x1f2430,
  ready: 0x14161d,
  standby: 0x68778f,
  bypassed: 0x8e9cb2,
  missing: 0x702022,
  error: 0x702022,
  assigned: 0x33435d,
  waiting: 0x68778f,
};

// Enam pod komando spesialis ditata dalam amfiteater dua sayap berjarak lega (6m x 9.6m) mengelilingi plaza terbuka Koordinator
// searah jarum jam (01 -> 02 -> 03 di Sayap Utara, 04 -> 05 -> 06 di Sayap Selatan) agar seluruh jalur alur terlihat utuh.
const CREW_POSITIONS = {
  Pemetaan_Karier: {
    x: -2.8,
    z: -4.2,
    rotY: 0.22,
    stepNo: "01",
    title: "Pemetaan Karier",
    short: "01 · Pemetaan",
    role: "Target & Prioritas Skill",
    shirt: 0x1f2430,
    accent: 0x33435d,
    hair: 0x14161d,
  },
  Pencarian_Profil_RAG: {
    x: 3.2,
    z: -4.8,
    rotY: 0,
    stepNo: "02",
    title: "Pencari Profil",
    short: "02 · Pencari Profil",
    role: "Cari Profil Acuan",
    shirt: 0x33435d,
    accent: 0x58667d,
    hair: 0x14161d,
  },
  Analis_Pasar_Gaji: {
    x: 9.2,
    z: -4.2,
    rotY: -0.22,
    stepNo: "03",
    title: "Analis Pasar & Gaji",
    short: "03 · Analis Gaji",
    role: "Kisaran Gaji & Jenjang",
    shirt: 0x1f2430,
    accent: 0x58667d,
    hair: 0x1f2430,
  },
  Analis_Dampak_AI: {
    x: 9.2,
    z: 4.8,
    rotY: -0.18,
    stepNo: "04",
    title: "Analis Alat AI",
    short: "04 · Alat Bantu AI",
    role: "Penggunaan Alat AI",
    shirt: 0x33435d,
    accent: 0x68778f,
    hair: 0x14161d,
  },
  Validasi_Data: {
    x: 3.2,
    z: 5.4,
    rotY: 0,
    stepNo: "05",
    title: "Pemeriksa Data",
    short: "05 · Pemeriksa Data",
    role: "Cek Kesesuaian Data",
    shirt: 0x58667d,
    accent: 0x68778f,
    hair: 0x1f2430,
  },
  Penyusun_Strategi: {
    x: -2.8,
    z: 4.8,
    rotY: 0.18,
    stepNo: "06",
    title: "Penyusun Rencana",
    short: "06 · Rencana",
    role: "Jadwal Mingguan",
    shirt: 0x1f2430,
    accent: 0x33435d,
    hair: 0x14161d,
  },
};
const PIPELINE_SEQUENCE = [
  "Pemetaan_Karier",
  "Pencarian_Profil_RAG",
  "Analis_Pasar_Gaji",
  "Analis_Dampak_AI",
  "Validasi_Data",
  "Penyusun_Strategi",
];
const HUB = { x: 3.2, z: 0.3 };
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

// Modul layanan data & AI berjarak lega di panggung timur laut studio
const GATEWAY_POSITIONS = {
  "gw-catalog-csv": { x: 7.8, z: -8.0, title: "Data Karier", subtitle: "Profil Praktisi", kind: "drum" },
  "gw-faiss-bge": { x: 10.8, z: -8.0, title: "Pencari Cepat", subtitle: "Cocok Otomatis", kind: "matrix" },
  "gw-qwen-llama": { x: 13.8, z: -8.0, title: "Asisten AI", subtitle: "Utama / Cadangan", kind: "core" },
};

const COORDINATOR_HOME = { x: 3.2, z: 1.85 };

const LOOP_ARCS = [
  ["Analis_Pasar_Gaji", "Pencarian_Profil_RAG", "sesuaikan jenjang"],
  ["Validasi_Data", "Pencarian_Profil_RAG", "verifikasi ulang"],
  ["Penyusun_Strategi", "Pencarian_Profil_RAG", "revisi durasi"],
  ["Penyusun_Strategi", "Pemetaan_Karier", "ganti skill"],
];
const ACTIVE_STATUSES = new Set(["running", "revising"]);
const BLOCK_STATUSES = new Set(["blocked", "error"]);

function disableRaycast(obj) {
  obj.traverse((child) => {
    if (child.isMesh) child.raycast = () => {};
  });
  return obj;
}

function makeAOShadow(radiusX, radiusZ, opacity = 0.13) {
  const geo = new THREE.CircleGeometry(1, 28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x33435d,
    transparent: true,
    opacity: Math.min(opacity, 0.15),
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(radiusX, radiusZ, 1);
  mesh.position.y = 0.009;
  mesh.raycast = () => {};
  return mesh;
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}...`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}...`;
  }
  return lines;
}

function standPosition(id) {
  const p = CREW_POSITIONS[id];
  if (!p) return COORDINATOR_HOME;
  const dx = HUB.x - p.x;
  const dz = HUB.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: p.x + (dx / len) * 1.78, z: p.z + (dz / len) * 1.58 };
}

function laporanSingkat(laporan) {
  if (!laporan || laporan === "profil baru") return "Profil baru";
  const [agent, reason = ""] = laporan.split(":");
  return `${AGENT_SHORT[agent] || agent}: ${reason.replaceAll("_", " ")}`;
}

function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { canvas, ctx, tex };
}

// Pil label 3D ringkas bergaya studio terang (kontras tajam dan tidak menutupi monitor)
function makeSpritePill(text, bgColor = "rgba(255, 255, 255, 0.96)", textColor = "#14161d", dotColor = "#33435d") {
  const { tex } = makeCanvasTexture(420, 88, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(10, 12, w - 20, h - 24, 32);
    ctx.fill();
    ctx.strokeStyle = "rgba(142, 156, 178, 0.78)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(38, h / 2, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.font = "700 24px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2 + 12, h / 2 + 1);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.56, 0.33, 1);
  sprite.renderOrder = 10;
  sprite.raycast = () => {};
  return { sprite, tex };
}

function makeFloorStepMedallion(stepNo) {
  const { tex } = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#14161d";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#cfd7e3";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 48px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(stepNo, w / 2, h / 2 + 2);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.76),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.024;
  mesh.raycast = () => {};
  return mesh;
}

function makeFloorChevron(x, z, dirAngleRad, colorHex = "#33435d") {
  const { tex } = makeCanvasTexture(96, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(30, 20);
    ctx.lineTo(66, 48);
    ctx.lineTo(30, 76);
    ctx.stroke();
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.56),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.74, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = -dirAngleRad;
  mesh.position.set(x, 0.021, z);
  mesh.raycast = () => {};
  return mesh;
}

function makeFloorZoneLabel(text, width = 3.2) {
  const { tex } = makeCanvasTexture(512, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(51, 67, 93, 0.56)";
    ctx.font = "700 30px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * (96 / 512)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.016;
  mesh.raycast = () => {};
  return mesh;
}

function updateSpeechSprite(spriteObj, text, bg = "rgba(255, 255, 255, 0.97)", fg = "#14161d", border = "#14161d") {
  const canvas = spriteObj.canvas;
  const ctx = spriteObj.ctx;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 26, 20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = "700 24px 'DM Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrapLines(ctx, text, w - 48, 2);
  if (lines.length > 1) {
    ctx.font = "600 21px 'DM Sans', sans-serif";
    ctx.fillText(lines[0], w / 2, (h - 14) / 2 - 13);
    ctx.fillText(lines[1], w / 2, (h - 14) / 2 + 15);
  } else {
    ctx.fillText(lines[0] || "", w / 2, (h - 14) / 2);
  }
  spriteObj.tex.needsUpdate = true;
}

// Karakter 3D bergaya tactile clay studio (inspirasi Dribbble unicorn.arts & Adrian Sanders)
function createCharacter({
  shirtColor,
  hairColor = 0x1f2430,
  skinColor = 0xdce3ed,
  seated = false,
  headset = false,
  lanyardColor = 0xcfd7e3,
}) {
  const root = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.68 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.78 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.64 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 });

  if (!seated) {
    root.add(makeAOShadow(0.32, 0.28, 0.25));
  }

  const body = new THREE.Group();
  root.add(body);

  const legGeo = new THREE.CylinderGeometry(0.075, 0.068, 0.44, 12);
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const leftLegMesh = new THREE.Mesh(legGeo, pantsMat);
  const rightLegMesh = new THREE.Mesh(legGeo, pantsMat);
  const shoeGeo = new THREE.BoxGeometry(0.13, 0.07, 0.2);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(0, -0.22, 0.03);
  rightShoe.position.set(0, -0.22, 0.03);
  leftLeg.add(leftLegMesh, leftShoe);
  rightLeg.add(rightLegMesh, rightShoe);

  if (seated) {
    leftLeg.position.set(-0.11, 0.43, 0.17);
    leftLeg.rotation.x = -Math.PI / 2.08;
    rightLeg.position.set(0.11, 0.43, 0.17);
    rightLeg.rotation.x = -Math.PI / 2.08;
  } else {
    leftLeg.position.set(-0.1, 0.24, 0);
    rightLeg.position.set(0.1, 0.24, 0);
  }
  leftLegMesh.castShadow = true;
  rightLegMesh.castShadow = true;
  body.add(leftLeg, rightLeg);

  const torsoY = seated ? 0.69 : 0.75;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.21, 0.48, 16), shirtMat);
  torso.scale.set(1.08, 1, 0.78);
  torso.position.set(0, torsoY, 0);
  torso.castShadow = true;
  body.add(torso);

  // Bahu lembut & kerah putih + kartu tanda pengenal agen
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 12), shirtMat);
  shoulders.scale.set(1.12, 0.45, 0.76);
  shoulders.position.set(0, torsoY + 0.21, 0);
  body.add(shoulders);

  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.11, 0.02),
    new THREE.MeshBasicMaterial({ color: lanyardColor }),
  );
  badge.position.set(0.07, torsoY + 0.06, 0.16);
  body.add(badge);

  // Kepala bulat taktil + mata + gaya rambut
  const headGroup = new THREE.Group();
  headGroup.position.set(0, torsoY + 0.44, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 16), skinMat);
  head.scale.set(1, 1.05, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x14161d });
  for (const ex of [-0.055, 0.055]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), eyeMat);
    eye.position.set(ex, 0.01, 0.15);
    headGroup.add(eye);
  }

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.174, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.position.set(0, 0.02, -0.015);
  hairCap.rotation.x = -0.18;
  headGroup.add(hairCap);

  if (headset) {
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.35, metalness: 0.4 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.176, 0.016, 8, 24, Math.PI), bandMat);
    band.position.set(0, 0.01, 0);
    headGroup.add(band);
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), bandMat);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(0.172, -0.01, 0.01);
    headGroup.add(ear);
  }
  body.add(headGroup);

  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.235, torsoY + 0.17, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.34, 10), shirtMat);
    sleeve.position.set(0, -0.14, seated ? 0.09 : 0);
    if (seated) sleeve.rotation.x = -0.88;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 10), skinMat);
    hand.position.set(0, seated ? -0.25 : -0.32, seated ? 0.22 : 0);
    arm.add(sleeve, hand);
    return arm;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  return { root, body, head: headGroup, leftArm, rightArm, leftLeg, rightLeg };
}

function createPlant(x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  g.add(makeAOShadow(0.38, 0.38, 0.24));

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.22, 0.46, 18),
    new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.68 }),
  );
  pot.position.y = 0.23;
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.275, 0.022, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.68 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.46;
  g.add(rim);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.95 }),
  );
  soil.position.y = 0.44;
  g.add(soil);

  const leafColors = [0x33435d, 0x58667d, 0x1f2430];
  for (let i = 0; i < 9; i += 1) {
    const leafMat = new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], roughness: 0.58 });
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), leafMat);
    const a = (i / 9) * Math.PI * 2;
    const tier = i % 2 === 0 ? 0.76 : 0.96;
    leaf.scale.set(0.82, 1.55, 0.42);
    leaf.position.set(Math.cos(a) * 0.16, tier, Math.sin(a) * 0.16);
    leaf.rotation.y = -a;
    leaf.rotation.x = 0.36;
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

// Kursi kerja studio ergonomis dengan kaki aluminium & sandaran mesh modern
function createChair(x, z, rotY = 0, accentHex = 0x58667d) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.add(makeAOShadow(0.36, 0.36, 0.12));

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x8e9cb2, roughness: 0.42, metalness: 0.35 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.72 });

  for (let i = 0; i < 5; i += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.26), frameMat);
    const a = (i / 5) * Math.PI * 2;
    spoke.position.set(Math.sin(a) * 0.12, 0.035, Math.cos(a) * 0.12);
    spoke.rotation.y = a;
    g.add(spoke);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.045, 0.38, 10), frameMat);
  stem.position.y = 0.22;
  g.add(stem);

  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.24, 0.08, 18), fabricMat);
  seat.scale.set(1.06, 1, 1);
  seat.position.y = 0.44;
  seat.castShadow = true;
  g.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.07), fabricMat);
  back.position.set(0, 0.74, -0.2);
  back.rotation.x = -0.08;
  back.castShadow = true;
  g.add(back);

  for (const sx of [-0.24, 0.24]) {
    const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.035), frameMat);
    armPost.position.set(sx, 0.53, -0.02);
    const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.24), frameMat);
    armPad.position.set(sx, 0.62, 0.02);
    g.add(armPost, armPad);
  }
  return g;
}

export class Office3D {
  constructor(container, { onSelect, onHover, onWalk, onProximity } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onWalk = onWalk;
    this.onProximity = onProximity;
    this.objectModels = {};
    this.pokes = [];
    this.arcs = [];
    this.loopArcs = new Map();
    this.timers = {};
    this.lightsOn = true;
    this.nearId = null;
    this.active = true;
    this.controlMode = "watcher";
    this.paused = false;
    this.disposed = false;
    this.selectedId = null;
    this.hoveredId = null;

    this.agentStates = {};
    this.gatewayStates = {};
    this.decisions = [];
    this.budget = null;
    this.pipeFlashes = [];
    this.coordDelivering = null;
    this.coordReturnAt = null;
    this.coordCardHideAt = null;
    this.schedule = [];
    this.activeCourse = null;
    this.llmBypassed = false;
    this.revisionActive = false;

    this.interactables = [];
    this.walkMeshes = [];
    this.crewModels = {};
    this.gatewayModels = {};
    this.conduits = new Map();
    this.packets = [];
    this.clock = new THREE.Clock();

    this.ceoPos = new THREE.Vector3(-6.2, 0, 0.4);
    this.ceoWalkTarget = null;
    this.ceoInput = { x: 0, z: 0 };
    this.coordPos = new THREE.Vector3(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);
    this.coordTarget = new THREE.Vector3(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);

    this.cameraGoal = {
      theta: 0.42,
      phi: 0.85,
      radius: 29.8,
      target: new THREE.Vector3(2.4, 0.55, 0.25),
    };
    this.cameraCurrent = {
      theta: 0.42,
      phi: 0.85,
      radius: 29.8,
      target: new THREE.Vector3(2.4, 0.55, 0.25),
    };
    this.pointerDown = null;
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    this._initRenderer();
    this._buildDiorama();
    this._bindEvents();
    this.resize();
    this._animate();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4f6f9);

    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(39, w / h, 0.1, 140);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.container.appendChild(this.renderer.domElement);
  }

  _buildDiorama() {
    // Pencahayaan studio arsitektural siang hari: natural daylight + soft sky bounce
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcfd7e3, 1.12);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.28);
    key.position.set(-16, 22, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 68;
    key.shadow.camera.left = -22;
    key.shadow.camera.right = 22;
    key.shadow.camera.top = 17;
    key.shadow.camera.bottom = -17;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xdce3ed, 0.52);
    fill.position.set(16, 12, -13);
    this.scene.add(fill);
    this.lights = { hemi, key, fill };

    // Plinth Diorama Arsitektural 2 Tingkat yang Diperluas (34.2m x 21.0m)
    const lowerPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(35.0, 0.48, 21.8),
      new THREE.MeshStandardMaterial({ color: 0xc0cad8, roughness: 0.84 }),
    );
    lowerPlinth.position.set(0, -0.35, 0);
    this.scene.add(lowerPlinth);

    const upperPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(34.2, 0.24, 21.0),
      new THREE.MeshStandardMaterial({ color: 0xdce3ed, roughness: 0.76 }),
    );
    upperPlinth.position.set(0, -0.11, 0);
    upperPlinth.receiveShadow = true;
    this.scene.add(upperPlinth);

    // Lantai Utama Ash-Stone Terang Arsitektural (Arena Amfiteater Alur Agen)
    const oakTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, w, h);
      const rows = 12;
      const rh = h / rows;
      for (let r = 0; r < rows; r += 1) {
        ctx.fillStyle = r % 2 === 0 ? "#f4f6f9" : "#f4f6f9";
        ctx.fillRect(0, r * rh, w, rh - 1.5);
        ctx.fillStyle = "rgba(142, 156, 178, 0.24)";
        ctx.fillRect(0, (r + 1) * rh - 1.5, w, 1.5);
      }
    });
    oakTex.tex.wrapS = THREE.RepeatWrapping;
    oakTex.tex.wrapT = THREE.RepeatWrapping;
    oakTex.tex.repeat.set(6, 5);

    const mainFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(25.0, 19.6),
      new THREE.MeshStandardMaterial({ map: oakTex.tex, roughness: 0.72 }),
    );
    mainFloor.rotation.x = -Math.PI / 2;
    mainFloor.position.set(4.1, 0.005, 0);
    mainFloor.receiveShadow = true;
    this.scene.add(mainFloor);
    this.walkMeshes.push(mainFloor);

    // Karpet Akustik Cool Sky-Slate Sayap Barat (Ruang CEO & Ruang Rapat)
    const sageTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#e6ebf2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(88, 102, 125, 0.12)";
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    });
    sageTex.tex.wrapS = THREE.RepeatWrapping;
    sageTex.tex.wrapT = THREE.RepeatWrapping;
    sageTex.tex.repeat.set(4, 6);

    const meetingFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 19.6),
      new THREE.MeshStandardMaterial({ map: sageTex.tex, roughness: 0.82 }),
    );
    meetingFloor.rotation.x = -Math.PI / 2;
    meetingFloor.position.set(-12.5, 0.006, 0);
    meetingFloor.receiveShadow = true;
    this.scene.add(meetingFloor);
    this.walkMeshes.push(meetingFloor);

    // Karpet Wol Ruang Kamu (CEO) di Sayap Barat Laut
    const ceoRug = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 4.8),
      new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.86 }),
    );
    ceoRug.rotation.x = -Math.PI / 2;
    ceoRug.position.set(-12.4, 0.011, -6.1);
    ceoRug.receiveShadow = true;
    ceoRug.raycast = () => {};
    this.scene.add(ceoRug);

    // Panggung Modul Layanan Data & AI di Timur Laut
    const serverPad = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.05, 2.6),
      new THREE.MeshStandardMaterial({ color: 0xdce3ed, roughness: 0.68 }),
    );
    serverPad.position.set(10.8, 0.025, -8.0);
    serverPad.receiveShadow = true;
    serverPad.raycast = () => {};
    this.scene.add(serverPad);

    const serverTrim = new THREE.Mesh(
      new THREE.PlaneGeometry(8.72, 2.72),
      new THREE.MeshBasicMaterial({ color: 0x8e9cb2, transparent: true, opacity: 0.32 }),
    );
    serverTrim.rotation.x = -Math.PI / 2;
    serverTrim.position.set(10.8, 0.012, -8.0);
    serverTrim.raycast = () => {};
    this.scene.add(serverTrim);

    // Plaza Bundar Pusat Hub Koordinator
    const hubCarpet = new THREE.Mesh(
      new THREE.CircleGeometry(2.35, 56),
      new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.85 }),
    );
    hubCarpet.rotation.x = -Math.PI / 2;
    hubCarpet.position.set(HUB.x, 0.011, HUB.z);
    hubCarpet.receiveShadow = true;
    hubCarpet.raycast = () => {};
    this.scene.add(hubCarpet);

    const hubOuterCompass = new THREE.Mesh(
      new THREE.RingGeometry(2.44, 2.52, 56),
      new THREE.MeshBasicMaterial({ color: 0x8e9cb2, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }),
    );
    hubOuterCompass.rotation.x = -Math.PI / 2;
    hubOuterCompass.position.set(HUB.x, 0.014, HUB.z);
    hubOuterCompass.raycast = () => {};
    this.scene.add(hubOuterCompass);

    // Label Zona Lantai 3D Perspektif
    const lblMeeting = makeFloorZoneLabel("RUANG RAPAT & KALENDER", 3.8);
    lblMeeting.position.set(-12.5, 0.017, 7.8);
    const lblCeo = makeFloorZoneLabel("RUANG KAMU", 2.8);
    lblCeo.position.set(-12.4, 0.017, -3.1);
    const lblHub = makeFloorZoneLabel("ARENA ALUR TIM AI (01 → 06)", 4.4);
    lblHub.position.set(3.2, 0.017, 8.6);
    const lblServer = makeFloorZoneLabel("INFRASTRUKTUR DATA & AI", 3.4);
    lblServer.position.set(10.8, 0.017, -6.3);
    this.scene.add(lblMeeting, lblCeo, lblHub, lblServer);

    // Dinding Cutaway Putih Matte L-Shape yang Diperluas
    this._addWall(0, -9.98, 33.6, 3.35, 0.36, 0xf4f6f9);
    this._addWall(-16.68, 0, 0.36, 3.35, 20.3, 0xf4f6f9);
    this._addWoodSlatFeatureWall(3.2, -9.76, 7.4, 3.05);
    this._addSunlitWindow(-16.46, -5.4);
    this._addSunlitWindow(-16.46, 4.2);

    // Partisi Kaca Arsitektural Berbingkai Slate dengan Portal Lebar 4.4m ke Arena Utama
    this._addGlassPartition(-8.4, -6.2, 0.09, 2.7, 7.2);
    this._addGlassPartition(-8.4, 5.8, 0.09, 2.7, 8.0);
    this._addGlassPartition(-13.6, -1.6, 5.8, 2.7, 0.09);

    // Cove LED Linear di Sepanjang Dinding Belakang
    const coveBar = new THREE.Mesh(
      new THREE.BoxGeometry(16.8, 0.05, 0.06),
      new THREE.MeshStandardMaterial({
        color: 0xdce3ed,
        emissive: 0xf4f6f9,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      }),
    );
    coveBar.position.set(3.2, 3.12, -9.72);
    coveBar.raycast = () => {};
    this.scene.add(coveBar);

    // Papan Identitas Studio Kontras Tinggi
    const signTex = makeCanvasTexture(680, 156, (ctx, w, h) => {
      ctx.fillStyle = "#14161d";
      ctx.beginPath();
      ctx.roundRect(4, 4, w - 8, h - 8, 16);
      ctx.fill();
      ctx.strokeStyle = "#33435d";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 42px 'DM Sans', sans-serif";
      ctx.fillText("NGEAI YUK · AI STUDIO", 36, 68);
      ctx.fillStyle = "#cfd7e3";
      ctx.font = "600 22px 'DM Sans', sans-serif";
      ctx.fillText("ARENA KENDALI ALUR KARIER & GAJI INDONESIA", 36, 114);
    });
    const signBacking = new THREE.Mesh(
      new THREE.BoxGeometry(5.1, 1.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.45 }),
    );
    signBacking.position.set(3.2, 2.1, -9.68);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.98, 1.08),
      new THREE.MeshBasicMaterial({ map: signTex.tex, transparent: true }),
    );
    signMesh.position.set(3.2, 2.1, -9.63);
    this.scene.add(signBacking, signMesh);

    // Meja Rapat Putih Matte di Sayap Barat Daya
    const meeting = new THREE.Group();
    meeting.position.set(-12.5, 0, 3.8);
    meeting.add(makeAOShadow(1.62, 1.62, 0.13));
    const confRim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.48, 0.07, 36),
      new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.52 }),
    );
    confRim.position.y = 0.73;
    const confTable = new THREE.Mesh(
      new THREE.CylinderGeometry(1.41, 1.41, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }),
    );
    confTable.position.y = 0.745;
    confTable.castShadow = true;
    confTable.receiveShadow = true;
    meeting.add(confRim, confTable);

    const confLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 0.72, 20),
      new THREE.MeshStandardMaterial({ color: 0x68778f, roughness: 0.52 }),
    );
    confLeg.position.y = 0.36;
    meeting.add(confLeg);

    const folderColors = [0x14161d, 0x33435d, 0x8e9cb2];
    folderColors.forEach((color, i) => {
      const folder = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.035, 0.36),
        new THREE.MeshStandardMaterial({ color, roughness: 0.58 }),
      );
      folder.position.set(-0.14 + i * 0.08, 0.8 + i * 0.036, 0.06 - i * 0.05);
      folder.rotation.y = i * 0.28;
      meeting.add(folder);
    });
    this.scene.add(meeting);
    this._registerObject("obj-meeting-table", meeting, [3.0, 1.1, 3.0], [0, 0.55, 0]);

    this.scene.add(createChair(-12.5, 1.95, 0, 0x58667d));
    this.scene.add(createChair(-12.5, 5.65, Math.PI, 0x58667d));
    this.scene.add(createChair(-14.35, 3.8, Math.PI / 2, 0x58667d));
    this.scene.add(createChair(-10.65, 3.8, -Math.PI / 2, 0x58667d));

    // Papan Roadmap di Dinding Ruang Rapat (buka Calendar)
    this.roadmapBoard = makeCanvasTexture(560, 300, (ctx, w, h) => {
      ctx.fillStyle = "#f4f6f9";
      ctx.fillRect(0, 0, w, h);
    });
    const roadmapGroup = new THREE.Group();
    roadmapGroup.position.set(-16.45, 1.72, 3.8);
    const wbFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 1.68, 3.15),
      new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.5 }),
    );
    roadmapGroup.add(wbFrame);
    const wbPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 1.56),
      new THREE.MeshBasicMaterial({ map: this.roadmapBoard.tex }),
    );
    wbPlane.rotation.y = Math.PI / 2;
    wbPlane.position.x = 0.052;
    roadmapGroup.add(wbPlane);
    this.scene.add(roadmapGroup);
    this._registerObject("obj-roadmap-board", roadmapGroup, [0.5, 1.8, 3.3], [0.2, 0, 0]);
    this._redrawRoadmapBoard();

    // Meja Eksekutif CEO Putih Matte di Sayap Barat Laut
    const ceoGroup = new THREE.Group();
    ceoGroup.position.set(-12.4, 0, -6.2);
    ceoGroup.add(makeAOShadow(1.35, 0.82, 0.13));
    const ceoDesk = new THREE.Mesh(
      new THREE.BoxGeometry(2.25, 0.08, 1.08),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }),
    );
    ceoDesk.position.y = 0.74;
    ceoDesk.castShadow = true;
    ceoDesk.receiveShadow = true;
    ceoGroup.add(ceoDesk);

    const modestyPanel = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.48, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.58 }),
    );
    modestyPanel.position.set(0, 0.48, 0.42);
    ceoGroup.add(modestyPanel);

    const ceoLegMat = new THREE.MeshStandardMaterial({ color: 0x68778f, roughness: 0.52 });
    for (const lx of [-1.0, 1.0]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.92), ceoLegMat);
      leg.position.set(lx, 0.36, 0);
      ceoGroup.add(leg);
    }
    const ceoMonitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.58, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.38 }),
    );
    ceoMonitor.position.set(0, 1.09, 0.24);
    ceoMonitor.castShadow = true;
    ceoGroup.add(ceoMonitor);
    this.ceoScreen = makeCanvasTexture(320, 188, () => {});
    const ceoScreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.51),
      new THREE.MeshBasicMaterial({ map: this.ceoScreen.tex }),
    );
    ceoScreenMesh.position.set(0, 1.09, 0.272);
    ceoGroup.add(ceoScreenMesh);

    // Lampu meja hangat CEO
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 14), ceoLegMat);
    lampBase.position.set(-0.78, 0.79, 0.2);
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), ceoLegMat);
    lampStem.position.set(-0.78, 0.96, 0.2);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0xdce3ed, emissive: 0xf4f6f9, emissiveIntensity: 0.25, roughness: 0.42 }),
    );
    lampShade.position.set(-0.72, 1.12, 0.2);
    ceoGroup.add(lampBase, lampStem, lampShade);

    this.scene.add(ceoGroup);
    this.scene.add(createChair(-12.4, -7.06, 0, 0x33435d));
    this._registerObject("obj-ceo-desk", ceoGroup, [2.4, 1.5, 1.3], [0, 0.75, 0]);
    this.missionInfo = null;
    this._redrawCeoScreen();

    // Rak Katalog Credenza Slate Terang (buka penjelajah skill & peran)
    const shelf = new THREE.Group();
    shelf.position.set(-13.8, 0, -9.15);
    shelf.add(makeAOShadow(1.05, 0.46, 0.13));
    const credenza = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 1.05, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xdce3ed, roughness: 0.62 }),
    );
    credenza.position.y = 0.525;
    credenza.castShadow = true;
    shelf.add(credenza);
    const bookColors = [0x14161d, 0x1f2430, 0x33435d, 0x58667d, 0x68778f, 0x8e9cb2, 0x33435d, 0x1f2430];
    bookColors.forEach((color, i) => {
      const height = 0.26 + ((i * 37) % 5) * 0.026;
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, height, 0.32),
        new THREE.MeshStandardMaterial({ color, roughness: 0.66 }),
      );
      book.position.set(-0.62 + i * 0.145, 1.05 + height / 2, 0);
      book.castShadow = true;
      shelf.add(book);
    });
    this.scene.add(shelf);
    this._registerObject("obj-catalog-shelf", shelf, [1.9, 1.5, 0.8], [0, 0.75, 0]);

    // Saklar Lampu Studio
    const switchGroup = new THREE.Group();
    switchGroup.position.set(-9.4, 1.28, -9.78);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.38, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.48 }),
    );
    switchGroup.add(plate);
    this.switchToggle = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.14, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.38 }),
    );
    this.switchToggle.position.set(0, 0.05, 0.04);
    switchGroup.add(this.switchToggle);
    this.scene.add(switchGroup);
    this._registerObject("obj-light-switch", switchGroup, [0.6, 0.7, 0.5], [0, 0, 0.2]);

    // Tanaman Studio
    for (const obj of ALL_OBJECTS.filter((o) => o.action === "plant")) {
      const scale = { "obj-plant-1": 1.15, "obj-plant-2": 1.08, "obj-plant-3": 0.96, "obj-plant-4": 1.15 }[obj.id];
      const plant = createPlant(obj.x, obj.z, scale);
      this.scene.add(plant);
      this._registerObject(obj.id, plant, [0.7, 1.25, 0.7], [0, 0.6, 0]);
    }

    // Empat Pod Meja Agen Pekerja, Hub Koordinator, dan Papan Keputusan
    for (const [id, info] of Object.entries(CREW_POSITIONS)) {
      this._buildCrewStation(id, info);
    }
    this._buildCoordinatorHub();
    this._buildDecisionBoard();

    // Tiga Unit Infrastruktur Gateway Berbeda Siluet (Drum CSV, Matriks FAISS, Core LLM)
    for (const [id, info] of Object.entries(GATEWAY_POSITIONS)) {
      this._buildGatewayRack(id, info);
    }

    this._buildConduits();

    // Karakter CEO yang Bisa Dikendalikan
    this.ceoModel = createCharacter({
      shirtColor: 0x14161d,
      hairColor: 0x14161d,
      seated: false,
      lanyardColor: 0xcfd7e3,
    });
    this.ceoModel.root.position.copy(this.ceoPos);
    const ceoLabel = makeSpritePill("Kamu", "rgba(255, 255, 255, 0.96)", "#14161d", "#14161d");
    ceoLabel.sprite.position.set(0, 1.72, 0);
    this.ceoModel.root.add(ceoLabel.sprite);
    this.scene.add(this.ceoModel.root);

    this.walkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 28),
      new THREE.MeshBasicMaterial({ color: 0x14161d, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    this.walkRing.rotation.x = -Math.PI / 2;
    this.walkRing.position.y = 0.03;
    this.walkRing.visible = false;
    this.walkRing.raycast = () => {};
    this.scene.add(this.walkRing);

    // Karakter Koordinator dengan Headset Supervisor
    this.coordModel = createCharacter({
      shirtColor: 0x1f2430,
      hairColor: 0x14161d,
      seated: false,
      headset: true,
      lanyardColor: 0x8e9cb2,
    });
    this.coordModel.root.position.copy(this.coordPos);
    this.coordModel.root.rotation.y = Math.PI;
    const coordLabel = makeSpritePill("Koordinator", "rgba(255, 255, 255, 0.96)", "#14161d", "#33435d");
    coordLabel.sprite.position.set(0, 1.72, 0);
    this.coordModel.root.add(coordLabel.sprite);

    const cardCanvas = makeCanvasTexture(420, 102, () => {});
    const cardSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: cardCanvas.tex, transparent: true, depthTest: false }),
    );
    cardSprite.position.set(0, 2.2, 0);
    cardSprite.scale.set(1.95, 0.48, 1);
    cardSprite.renderOrder = 12;
    cardSprite.visible = false;
    cardSprite.raycast = () => {};
    this.coordModel.root.add(cardSprite);
    this.coordCard = { sprite: cardSprite, ...cardCanvas };
    this.scene.add(this.coordModel.root);
  }

  _addWoodSlatFeatureWall(x, z, width, height) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xdce3ed, roughness: 0.8 }),
    );
    backing.position.y = height / 2 + 0.14;
    group.add(backing);

    const slatMat = new THREE.MeshStandardMaterial({ color: 0x8e9cb2, roughness: 0.52 });
    const count = 24;
    const step = width / count;
    for (let i = 0; i < count; i += 1) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(step * 0.56, height, 0.055), slatMat);
      slat.position.set(-width / 2 + (i + 0.5) * step, height / 2 + 0.14, 0.03);
      slat.castShadow = true;
      group.add(slat);
    }
    this.scene.add(disableRaycast(group));
  }

  _addSunlitWindow(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 1.72, z);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x68778f, roughness: 0.5 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 1.85), frameMat);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.3),
      new THREE.MeshBasicMaterial({ color: 0xdce3ed }),
    );
    glass.rotation.y = Math.PI / 2;
    glass.position.x = 0.046;
    group.add(frame, glass);

    const blindMat = new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.6 });
    for (let y = -0.54; y <= 0.56; y += 0.14) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, 1.68), blindMat);
      slat.position.set(0.06, y, 0);
      slat.rotation.z = 0.25;
      group.add(slat);
    }

    const sunPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 1.75),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.26, depthWrite: false }),
    );
    sunPatch.rotation.x = -Math.PI / 2;
    sunPatch.position.set(1.55, -1.705, 0.18);
    group.add(sunPatch);

    this.scene.add(disableRaycast(group));
  }

  _buildCoordinatorHub() {
    const group = new THREE.Group();
    group.position.set(HUB.x, 0, HUB.z);

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 2.0, 1.65),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.0, 0);
    hitbox.userData = { entityId: "Koordinator", entityType: "crew" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    group.add(makeAOShadow(0.95, 0.95, 0.14));

    // Meja komando melengkung dua lapis (putih matte + aluminium slate)
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.66, 0.86, 28),
      new THREE.MeshStandardMaterial({ color: 0x58667d, roughness: 0.48, metalness: 0.22 }),
    );
    plinth.position.y = 0.43;
    plinth.castShadow = true;
    group.add(plinth);

    const woodBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.61, 0.61, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.5 }),
    );
    woodBand.position.y = 0.72;
    group.add(woodBand);

    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.74, 0.07, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38 }),
    );
    top.position.y = 0.91;
    top.castShadow = true;
    group.add(top);

    const ringMat = new THREE.MeshBasicMaterial({
      color: STATUS_HEX.idle,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.38,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.62, 1.71, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.018;
    group.add(ring);

    const holo = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.02, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0x68778f, transparent: true, opacity: 0.68 }),
    );
    holo.rotation.x = Math.PI / 2;
    holo.position.y = 1.07;
    group.add(holo);

    const screenData = makeCanvasTexture(384, 216, () => {});
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.65),
      new THREE.MeshBasicMaterial({ map: screenData.tex, transparent: true }),
    );
    screen.position.set(0, 1.48, 0);
    screen.rotation.x = -0.18;
    group.add(screen);

    this.scene.add(group);
    this.hub = { group, ringMat, holo, screenData };
    this._redrawHubScreen();
  }

  _buildDecisionBoard() {
    const group = new THREE.Group();
    group.position.set(14.35, 0, 0.4);
    group.rotation.y = -0.38;
    group.add(makeAOShadow(1.85, 0.65, 0.24));

    this.decisionBoard = makeCanvasTexture(768, 480, () => {});
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 2.05, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.48 }),
    );
    frame.position.y = 1.72;
    frame.castShadow = true;
    group.add(frame);

    const oakTray = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.06, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x8e9cb2, roughness: 0.5 }),
    );
    oakTray.position.set(0, 0.69, 0.05);
    group.add(oakTray);

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 1.94),
      new THREE.MeshBasicMaterial({ map: this.decisionBoard.tex }),
    );
    plane.position.set(0, 1.72, 0.05);
    group.add(plane);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.58 });
    for (const lx of [-1.22, 1.22]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), legMat);
      leg.position.set(lx, 0.36, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.56), legMat);
      foot.position.set(lx, 0.02, 0);
      group.add(leg, foot);
    }
    this.scene.add(group);
    this._registerObject("obj-decision-board", group, [3.4, 2.4, 0.7], [0, 1.45, 0]);
    this._redrawDecisionBoard();
  }

  _registerObject(id, group, size, offset = [0, 0, 0]) {
    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(offset[0], offset[1], offset[2]);
    hitbox.userData = { entityId: id, entityType: "object" };
    group.add(hitbox);
    this.interactables.push(hitbox);
    this.objectModels[id] = { group, baseScale: group.scale.x, baseRotZ: group.rotation.z };
  }

  poke(id) {
    const model = this.objectModels[id];
    if (!model || this.paused) return;
    const obj = findObject(id);
    this.pokes = this.pokes.filter((pk) => pk.id !== id);
    this.pokes.push({ id, model, start: this.clock.elapsedTime, plant: obj?.action === "plant" });
  }

  setLights(on) {
    this.lightsOn = Boolean(on);
    const { hemi, key, fill } = this.lights;
    hemi.intensity = on ? 1.12 : 0.34;
    key.intensity = on ? 1.28 : 0.26;
    fill.intensity = on ? 0.52 : 0.16;
    this.scene.background.setHex(on ? 0xf4f6f9 : 0x14161d);
    this.switchToggle.position.y = on ? 0.05 : -0.05;
    this.switchToggle.material.color.setHex(on ? 0x14161d : 0x68778f);
  }

  setMission(info) {
    this.missionInfo = info || null;
    this._redrawCeoScreen();
  }

  _redrawCeoScreen() {
    if (!this.ceoScreen) return;
    const { ctx, tex, canvas } = this.ceoScreen;
    const w = canvas.width;
    const h = canvas.height;
    const info = this.missionInfo;
    const color = info?.tone === "err" ? "#d96b68" : info?.tone === "warn" ? "#cfd7e3" : "#dce3ed";
    ctx.fillStyle = "#14161d";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = color;
    ctx.font = "700 19px 'DM Sans', sans-serif";
    ctx.fillText(info ? info.status : "RENCANA BELAJAR", 18, 36);
    ctx.fillStyle = "#f4f6f9";
    ctx.font = "700 22px 'DM Sans', sans-serif";
    ctx.fillText((info?.title || "Klik meja untuk mulai").slice(0, 24), 18, 80);
    ctx.fillStyle = "#cfd7e3";
    ctx.font = "500 17px 'DM Sans', sans-serif";
    wrapLines(ctx, info?.sub || "Tim asisten siap menyusun jadwal.", w - 36, 3).forEach((line, i) => {
      ctx.fillText(line, 18, 116 + i * 24);
    });
    tex.needsUpdate = true;
  }

  _redrawHubScreen() {
    if (!this.hub) return;
    const { ctx, tex, canvas } = this.hub.screenData;
    const w = canvas.width;
    const h = canvas.height;
    const st = this.agentStates.Koordinator || { status: "idle", detail: "Siaga di konsol" };
    const color = st.status === "running" ? "#ffffff" : st.status === "waiting" ? "#cfd7e3" : "#8e9cb2";
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(20, 22, 29, 0.96)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = "700 21px 'DM Sans', sans-serif";
    ctx.fillText("KOORDINATOR · PENGARAH", 22, 42);
    ctx.fillStyle = "#f4f6f9";
    ctx.font = "600 21px 'DM Sans', sans-serif";
    ctx.fillText((st.detail || "Siaga").slice(0, 30), 22, 86);
    const b = this.budget;
    ctx.fillStyle = "#cfd7e3";
    ctx.font = "500 18px 'DM Sans', sans-serif";
    if (b) {
      ctx.fillText(`Langkah ${b.langkah[0]}/${b.langkah[1]} · Revisi ${b.revisi[0]}/${b.revisi[1]}`, 22, 136);
      ctx.fillText(`Mutu ${b.mutu[0]}/${b.mutu[1]} · Ganti skill ${b.skill[0]}/${b.skill[1]}`, 22, 170);
    } else {
      ctx.fillText("Siap menerima target belajar", 22, 136);
    }
    tex.needsUpdate = true;
  }

  _redrawDecisionBoard() {
    if (!this.decisionBoard) return;
    const { ctx, tex, canvas } = this.decisionBoard;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#cfd7e3";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#14161d";
    ctx.font = "700 30px 'DM Sans', sans-serif";
    ctx.fillText("Papan Keputusan Tim", 28, 50);
    const b = this.budget;
    if (b) {
      const chips = [
        [`Langkah ${b.langkah[0]}/${b.langkah[1]}`, b.langkah[0] >= b.langkah[1]],
        [`Revisi ${b.revisi[0]}/${b.revisi[1]}`, b.revisi[0] >= b.revisi[1] && b.revisi[1] > 0],
        [`Mutu ${b.mutu[0]}/${b.mutu[1]}`, b.mutu[0] >= b.mutu[1]],
        [`Skill ${b.skill[0]}/${b.skill[1]}`, b.skill[0] >= b.skill[1]],
      ];
      let x = 28;
      ctx.font = "700 19px 'DM Sans', sans-serif";
      for (const [text, used] of chips) {
        const tw = ctx.measureText(text).width + 24;
        ctx.fillStyle = used ? "#dce3ed" : "#edf1f6";
        ctx.beginPath();
        ctx.roundRect(x, 70, tw, 34, 17);
        ctx.fill();
        ctx.fillStyle = used ? "#33435d" : "#14161d";
        ctx.fillText(text, x + 12, 94);
        x += tw + 10;
      }
    }
    const rows = this.decisions.slice(-7);
    ctx.font = "600 24px 'DM Sans', sans-serif";
    if (!rows.length) {
      ctx.fillStyle = "#68778f";
      ctx.fillText("Belum ada keputusan. Susun rencana baru.", 28, 160);
    }
    rows.forEach((d, i) => {
      const y = 150 + i * 46;
      const loop = PERINTAH_ULANG.has(d.perintah);
      ctx.fillStyle = loop ? "#8b2b2c" : "#14161d";
      ctx.fillText(`${d.nomor}.`, 26, y);
      ctx.fillStyle = "#14161d";
      const text = `${laporanSingkat(d.laporan)}  →  ${AGENT_SHORT[d.ke] || d.ke}`;
      ctx.fillText(text.slice(0, 44), 70, y);
    });
    tex.needsUpdate = true;
  }

  _showCoordCard(text, bg, border) {
    this.coordCard.sprite.visible = true;
    updateSpeechSprite(this.coordCard, text, bg, "#14161d", border);
  }

  _flashPipe(key, seconds = 1.6) {
    const pipe = this.conduits.get(key);
    if (!pipe) return;
    pipe.mat.color.setHex(0x33435d);
    pipe.mat.opacity = 0.92;
    this.pipeFlashes.push({ pipe, until: this.clock.elapsedTime + seconds });
  }

  dispatch(toId, label, kind = "maju") {
    const loop = kind === "ulang";
    if (toId === "selesai" || !CREW_POSITIONS[toId]) {
      this.coordDelivering = null;
      this.coordReturnAt = null;
      this.coordTarget.set(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);
      this._showCoordCard("Selesai · rencana siap", "rgba(255, 255, 255, 0.98)", "#14161d");
      this.coordCardHideAt = this.clock.elapsedTime + 2.4;
      return;
    }
    const stand = standPosition(toId);
    this.coordTarget.set(stand.x, 0, stand.z);
    this.coordDelivering = toId;
    this.coordReturnAt = null;
    this.coordCardHideAt = null;
    this._showCoordCard(label, loop ? "rgba(249, 238, 238, 0.98)" : "rgba(255, 255, 255, 0.98)", loop ? "#8b2b2c" : "#14161d");
    this.spawnPacket("Koordinator", toId, loop ? "revisi" : "flow");
    if (loop) this._flashPipe(`Koordinator->${toId}`);
  }

  _addWall(x, z, w, h, d, color) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.84 }),
    );
    wall.position.set(x, h / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.scene.add(wall);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.06, 0.1, d + 0.06),
      new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.6 }),
    );
    cap.position.set(x, h + 0.05, z);
    this.scene.add(cap);

    const baseBoard = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, 0.14, d + 0.03),
      new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.62 }),
    );
    baseBoard.position.set(x, 0.07, z);
    this.scene.add(baseBoard);
  }

  // Partisi kaca arsitektural berbingkai aluminium slate
  _addGlassPartition(x, z, w, h, d) {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x58667d, roughness: 0.45, metalness: 0.3 });

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: 0xdce3ed,
        transparent: true,
        opacity: 0.24,
        roughness: 0.12,
        metalness: 0.12,
      }),
    );
    glass.position.set(x, h / 2, z);
    group.add(glass);

    // Pita privasi kaca buram di tengah
    const frost = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.008, 0.44, d + 0.008),
      new THREE.MeshStandardMaterial({
        color: 0xf4f6f9,
        transparent: true,
        opacity: 0.42,
        roughness: 0.5,
      }),
    );
    frost.position.set(x, 1.22, z);
    group.add(frost);

    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.08, d + 0.05), frameMat);
    topFrame.position.set(x, h, z);
    const botFrame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.09, d + 0.05), frameMat);
    botFrame.position.set(x, 0.045, z);
    group.add(topFrame, botFrame);

    const alongZ = d > w;
    const span = alongZ ? d : w;
    const mullions = Math.max(2, Math.round(span / 1.45) + 1);
    for (let i = 0; i < mullions; i += 1) {
      const offset = -span / 2 + (i / (mullions - 1)) * span;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.065, h, 0.065), frameMat);
      post.position.set(alongZ ? x : x + offset, h / 2, alongZ ? z + offset : z);
      post.castShadow = true;
      group.add(post);
    }

    this.scene.add(disableRaycast(group));
  }

  _buildCrewStation(id, info) {
    const group = new THREE.Group();
    group.position.set(info.x, 0, info.z);
    group.rotation.y = info.rotY || 0;

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.2, 2.5),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.0, 0.2);
    hitbox.userData = { entityId: id, entityType: "crew" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    group.add(makeAOShadow(1.52, 1.16, 0.13));

    // Pod Komando Melengkung Eksekutif (Meja Utama + Dua Sayap Samping Sudut)
    const deskMatWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.05 });
    const deskTrimMat = new THREE.MeshStandardMaterial({ color: 0xcfd7e3, roughness: 0.52, metalness: 0.15 });

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 1.08), deskMatWhite);
    deskTop.position.set(0, 0.74, -0.22);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    group.add(deskTop);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.078, 0.62), deskMatWhite);
      wing.position.set(side * 1.1, 0.739, 0.14);
      wing.rotation.y = -side * 0.34;
      wing.castShadow = true;
      wing.receiveShadow = true;
      group.add(wing);
    }

    const frontEdgeTrim = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 0.05), deskTrimMat);
    frontEdgeTrim.position.set(0, 0.73, -0.77);
    group.add(frontEdgeTrim);

    // Sekat akustik rendah melengkung berwarna khas per divisi
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(2.26, 0.38, 0.055),
      new THREE.MeshStandardMaterial({ color: info.shirt, roughness: 0.78 }),
    );
    divider.position.set(0, 0.93, -0.76);
    divider.castShadow = true;
    group.add(divider);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x68778f, roughness: 0.5, metalness: 0.25 });
    for (const lx of [-1.08, 1.08]) {
      const legFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.96), legMat);
      legFrame.position.set(lx, 0.36, -0.18);
      legFrame.castShadow = true;
      group.add(legFrame);
    }

    // Medali Nomor Urutan Alur (01 .. 06) di Lantai Menghadap Plaza Pusat
    if (info.stepNo) {
      const medallion = makeFloorStepMedallion(info.stepNo);
      const towardHubZ = info.z < HUB.z ? 1.56 : -1.32;
      medallion.position.set(0, 0.024, towardHubZ);
      group.add(medallion);
    }

    // Pendar cahaya lembut layar pada permukaan meja putih
    const deskBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.55),
      new THREE.MeshBasicMaterial({
        color: info.accent,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );
    deskBounce.rotation.x = -Math.PI / 2;
    deskBounce.position.set(0, 0.784, -0.22);
    group.add(deskBounce);

    // Keyboard, alas meja slate, dan cangkir kopi keramik
    const deskMat = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.012, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x33435d, roughness: 0.82 }),
    );
    deskMat.position.set(0, 0.785, 0.06);
    const keyboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.022, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.45 }),
    );
    keyboard.position.set(-0.04, 0.798, 0.06);
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.05, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.38 }),
    );
    mug.position.set(0.66, 0.835, 0.08);
    group.add(deskMat, keyboard, mug);

    // Properti penceritaan spesifik tiap agen spesialis (palet monokromatik cool-slate)
    if (id === "Pemetaan_Karier") {
      [0x14161d, 0x33435d, 0x68778f].forEach((c, idx) => {
        const binder = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.28, 0.24),
          new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }),
        );
        binder.position.set(-0.84 + idx * 0.095, 0.92, -0.35);
        group.add(binder);
      });
    } else if (id === "Pencarian_Profil_RAG") {
      const sideMon = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.56, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.4 }),
      );
      sideMon.position.set(-0.82, 1.12, -0.34);
      sideMon.rotation.y = 0.35;
      const vecCube = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x8e9cb2, emissive: 0x33435d, roughness: 0.3 }),
      );
      vecCube.position.set(0.82, 0.86, -0.32);
      vecCube.rotation.set(0.4, 0.6, 0);
      group.add(sideMon, vecCube);
    } else if (id === "Analis_Pasar_Gaji") {
      [0.18, 0.3, 0.42].forEach((bh, idx) => {
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, bh, 0.09),
          new THREE.MeshStandardMaterial({ color: idx === 2 ? 0x14161d : 0x58667d, roughness: 0.48 }),
        );
        bar.position.set(-0.86 + idx * 0.12, 0.78 + bh / 2, -0.32);
        group.add(bar);
      });
    } else if (id === "Analis_Dampak_AI") {
      const nodeCore = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshStandardMaterial({ color: 0xcfd7e3, emissive: 0x33435d, roughness: 0.32 }),
      );
      nodeCore.position.set(-0.8, 0.92, -0.3);
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.15, 0.03, 16),
        new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.5 }),
      );
      pad.position.set(-0.8, 0.795, -0.3);
      group.add(pad, nodeCore);
    } else if (id === "Validasi_Data") {
      const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.36, 8), legMat);
      lampPost.position.set(-0.84, 0.96, -0.32);
      const lampHead = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.14, 14),
        new THREE.MeshStandardMaterial({ color: 0xdce3ed, emissive: 0xf4f6f9, emissiveIntensity: 0.25, roughness: 0.45 }),
      );
      lampHead.position.set(-0.78, 1.14, -0.28);
      const clipBoard = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.02, 0.32),
        new THREE.MeshStandardMaterial({ color: 0xdce3ed, roughness: 0.6 }),
      );
      clipBoard.position.set(0.76, 0.79, -0.18);
      group.add(lampPost, lampHead, clipBoard);
    } else if (id === "Penyusun_Strategi") {
      const clockBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.12, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.4 }),
      );
      clockBox.position.set(-0.78, 0.84, -0.28);
      clockBox.rotation.y = 0.25;
      const notebook = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.05, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x33435d, roughness: 0.65 }),
      );
      notebook.position.set(0.78, 0.805, -0.22);
      group.add(clockBox, notebook);
    }

    // Cincin status lantai lebar & jelas
    const ringMat = new THREE.MeshBasicMaterial({
      color: STATUS_HEX.idle,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.38,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.5, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.02, 0.12);
    group.add(ring);

    const glowMat = new THREE.MeshBasicMaterial({
      color: STATUS_HEX.running,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.015, 0.12);
    group.add(glow);

    const haloMat = new THREE.MeshBasicMaterial({
      color: STATUS_HEX.blocked,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(1.58, 1.72, 48), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0, 0.025, 0.12);
    group.add(halo);

    // Monitor utama berstandar logam modern
    const screenData = makeCanvasTexture(384, 200, (ctx, w, h) => {
      ctx.fillStyle = "#14161d";
      ctx.fillRect(0, 0, w, h);
    });
    const monStand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.24, 10), legMat);
    monStand.position.set(0, 0.88, -0.46);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.7, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.36 }),
    );
    frame.position.set(0, 1.2, -0.45);
    frame.castShadow = true;
    group.add(monStand, frame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.62),
      new THREE.MeshBasicMaterial({ map: screenData.tex }),
    );
    screen.position.set(0, 1.2, -0.42);
    group.add(screen);

    // Kursi ergonomis + Agen duduk menghadap monitor
    group.add(createChair(0, 0.56, Math.PI, 0x58667d));
    const avatar = createCharacter({
      shirtColor: info.shirt,
      hairColor: info.hair,
      seated: true,
      lanyardColor: info.accent,
    });
    avatar.root.position.set(0, 0, 0.56);
    avatar.root.rotation.y = Math.PI;
    group.add(avatar.root);

    // Papan nama putih kontras tinggi
    const nameplate = makeSpritePill(info.short, "rgba(255, 255, 255, 0.96)", "#14161d", `#${info.accent.toString(16).padStart(6, "0")}`);
    nameplate.sprite.position.set(0, 1.72, 0.56);
    group.add(nameplate.sprite);

    const speechCanvas = makeCanvasTexture(420, 102, () => {});
    const speechMat = new THREE.SpriteMaterial({ map: speechCanvas.tex, transparent: true, depthTest: false });
    const speechSprite = new THREE.Sprite(speechMat);
    speechSprite.position.set(0, 2.18, 0.56);
    speechSprite.scale.set(1.95, 0.48, 1);
    speechSprite.renderOrder = 11;
    speechSprite.visible = false;
    speechSprite.raycast = () => {};
    group.add(speechSprite);

    const badgeData = makeCanvasTexture(96, 96, () => {});
    const badge = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: badgeData.tex, transparent: true, depthTest: false }),
    );
    badge.position.set(0.76, 1.72, 0.56);
    badge.scale.set(0.34, 0.34, 1);
    badge.renderOrder = 12;
    badge.visible = false;
    badge.raycast = () => {};
    group.add(badge);

    this.scene.add(group);
    this.crewModels[id] = {
      id,
      info,
      group,
      ringMat,
      screenData,
      avatar,
      deskBounce,
      speech: { sprite: speechSprite, ...speechCanvas },
      glowMat,
      haloMat,
      badge: { sprite: badge, ...badgeData },
      status: "idle",
      detail: "Siaga",
    };
    this._redrawCrewScreen(id);
  }

  // Tiga unit infrastruktur data dengan siluet 3D berbeda (inspirasi Dribbble Stefan Savić)
  _buildGatewayRack(id, info) {
    const group = new THREE.Group();
    group.position.set(info.x, 0, info.z);

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 2.15, 1.18),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.05, 0);
    hitbox.userData = { entityId: id, entityType: "gateway" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    const shellMat = new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.38, metalness: 0.22 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x33435d, roughness: 0.52 });
    const ledMat = new THREE.MeshBasicMaterial({ color: STATUS_HEX.ready });

    if (info.kind === "drum") {
      // Silinder Katalog 400 Kursus
      for (let tier = 0; tier < 3; tier += 1) {
        const y = 0.34 + tier * 0.52;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.42, 24), shellMat);
        drum.position.y = y;
        drum.castShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.465, 0.022, 8, 28), ledMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y + 0.14;
        group.add(drum, ring);
      }
    } else if (info.kind === "matrix") {
      // Modul Pencari Topik Pintar
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.76, 0.84), shellMat);
      body.position.y = 0.9;
      body.castShadow = true;
      group.add(body);
      for (let r = 0; r < 5; r += 1) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.18, 0.88), darkMat);
        blade.position.y = 0.36 + r * 0.28;
        group.add(blade);
        for (const cx of [-0.24, 0, 0.24]) {
          const cell = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.04), ledMat);
          cell.position.set(cx, 0.36 + r * 0.28, 0.44);
          group.add(cell);
        }
      }
    } else {
      // Modul Mesin AI Asisten Belajar
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.84, 0.86), darkMat);
      base.position.y = 0.94;
      base.castShadow = true;
      group.add(base);
      for (const sx of [-0.34, 0.34]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.72, 0.9), shellMat);
        fin.position.set(sx, 0.94, 0);
        fin.castShadow = true;
        group.add(fin);
      }
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.46, 0.08), ledMat);
      core.position.set(0, 0.96, 0.42);
      group.add(core);
    }

    const labelData = makeCanvasTexture(300, 102, () => {});
    const labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelData.tex, transparent: true, depthTest: false }),
    );
    labelSprite.position.set(0, 2.22, 0);
    labelSprite.scale.set(1.38, 0.47, 1);
    labelSprite.renderOrder = 10;
    labelSprite.raycast = () => {};
    group.add(labelSprite);

    this.scene.add(group);
    this.gatewayModels[id] = {
      id,
      info,
      group,
      ledMat,
      labelData,
      status: "standby",
      statusLabel: "Siap",
    };
    this._redrawGatewayLabel(id);
  }

  _buildConduits() {
    const addPipe = (key, points, color, radius = 0.036, baseOpacity = 0.48) => {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      const geo = new THREE.TubeGeometry(curve, 32, radius, 10, false);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: baseOpacity });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.raycast = () => {};
      this.scene.add(mesh);
      this.conduits.set(key, { curve, mesh, mat, baseColor: color, baseOpacity });
      return curve;
    };

    // 1. Jalur Radial Terbuka dari Plaza Pusat Koordinator ke 6 Pod Spesialis (Bentang 3.2m - 5.4m Tanpa Tertutup Meja)
    for (const [id, p] of Object.entries(CREW_POSITIONS)) {
      const dx = p.x - HUB.x;
      const dz = p.z - HUB.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz * 0.22;
      const nz = ux * 0.22;
      const start = [HUB.x + ux * 1.72, HUB.z + uz * 1.72];
      const end = [p.x - ux * 1.56, p.z + 0.12 - uz * 1.56];
      const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];

      const dispatchCurve = addPipe(`Koordinator->${id}`, [
        [start[0] + nx, 0.032, start[1] + nz],
        [mid[0] + nx, 0.06, mid[1] + nz],
        [end[0] + nx, 0.032, end[1] + nz],
      ], 0x68778f, 0.034, 0.5);

      const midPt = dispatchCurve.getPointAt(0.52);
      const tan = dispatchCurve.getTangentAt(0.52);
      this.scene.add(makeFloorChevron(midPt.x, midPt.z, Math.atan2(tan.z, tan.x), "#58667d"));

      addPipe(`${id}->Koordinator`, [
        [end[0] - nx, 0.028, end[1] - nz],
        [mid[0] - nx, 0.05, mid[1] - nz],
        [start[0] - nx, 0.028, start[1] - nz],
      ], 0x8e9cb2, 0.028, 0.42);
    }

    // 2. Sabuk Alur Pipeline Berurutan Searah Jarum Jam (01 -> 02 -> 03 -> 04 -> 05 -> 06) + Panah Arah Lantai
    for (let i = 0; i < PIPELINE_SEQUENCE.length - 1; i += 1) {
      const fromId = PIPELINE_SEQUENCE[i];
      const toId = PIPELINE_SEQUENCE[i + 1];
      const a = CREW_POSITIONS[fromId];
      const b = CREW_POSITIONS[toId];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const sPt = [a.x + ux * 1.62, 0.034, a.z + 0.1 + uz * 1.52];
      const ePt = [b.x - ux * 1.62, 0.034, b.z + 0.1 - uz * 1.52];
      const bowOutX = Math.abs(dx) < 0.5 ? (a.x > HUB.x ? 1.35 : -1.35) : 0;
      const bowOutZ = Math.abs(dz) < 1.2 ? (a.z < HUB.z ? -0.55 : 0.55) : 0;
      const mPt = [(sPt[0] + ePt[0]) / 2 + bowOutX, 0.04, (sPt[2] + ePt[2]) / 2 + bowOutZ];

      const seqCurve = addPipe(`seq:${fromId}->${toId}`, [sPt, mPt, ePt], 0x33435d, 0.046, 0.56);
      for (const t of [0.3, 0.52, 0.74]) {
        const pt = seqCurve.getPointAt(t);
        const tg = seqCurve.getTangentAt(t);
        this.scene.add(makeFloorChevron(pt.x, pt.z, Math.atan2(tg.z, tg.x), "#1f2430"));
      }
    }

    // 3. Jalur Layanan Infrastruktur Data & AI di Timur Laut
    const gwCsv = GATEWAY_POSITIONS["gw-catalog-csv"];
    const gwFaiss = GATEWAY_POSITIONS["gw-faiss-bge"];
    const gwLlm = GATEWAY_POSITIONS["gw-qwen-llama"];

    addPipe("Pemetaan_Karier->gw-catalog-csv", [[-2.2, 0.03, -5.2], [2.8, 0.03, -6.9], [gwCsv.x - 0.35, 0.06, gwCsv.z + 0.5]], 0x8e9cb2, 0.024, 0.42);
    addPipe("Pencarian_Profil_RAG->gw-faiss-bge", [[3.6, 0.03, -5.8], [7.2, 0.03, -6.9], [gwFaiss.x, 0.06, gwFaiss.z + 0.5]], 0x8e9cb2, 0.024, 0.42);
    addPipe("Pencarian_Profil_RAG->gw-qwen-llama", [[4.1, 0.03, -5.8], [9.2, 0.03, -6.8], [gwLlm.x, 0.06, gwLlm.z + 0.5]], 0x8e9cb2, 0.024, 0.42);
    addPipe("Analis_Pasar_Gaji->gw-catalog-csv", [[8.8, 0.03, -5.2], [8.3, 0.03, -6.6], [gwCsv.x + 0.2, 0.06, gwCsv.z + 0.5]], 0x8e9cb2, 0.024, 0.42);
    addPipe(
      "Analis_Dampak_AI->gw-catalog-csv",
      [[10.3, 0.03, 4.4], [11.6, 0.03, 0.2], [10.4, 0.03, -5.8], [gwCsv.x + 0.35, 0.06, gwCsv.z + 0.5]],
      0x8e9cb2,
      0.022,
      0.38,
    );
    addPipe(
      "Validasi_Data->gw-catalog-csv",
      [[4.5, 0.03, 5.1], [7.1, 0.03, 1.4], [7.5, 0.03, -5.6], [gwCsv.x, 0.06, gwCsv.z + 0.5]],
      0x8e9cb2,
      0.022,
      0.38,
    );

    for (const [fromId, toId] of LOOP_ARCS) {
      const curve = this._arcCurve(fromId, toId);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(56));
      const mat = new THREE.LineDashedMaterial({
        color: 0x58667d,
        dashSize: 0.32,
        gapSize: 0.2,
        transparent: true,
        opacity: 0.28,
      });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      line.raycast = () => {};
      this.scene.add(line);
      this.loopArcs.set(`${fromId}->${toId}`, { curve, line, mat });
    }
  }

  _arcCurve(fromId, toId) {
    const a = CREW_POSITIONS[fromId];
    const b = CREW_POSITIONS[toId];
    const midX = (a.x + b.x) / 2;
    const midZ = (a.z + b.z) / 2;
    let bend = 0;
    if (Math.abs(a.x - b.x) < 0.4) bend = a.x < HUB.x ? -1.7 : 1.7;
    const lift = Math.abs(a.x - b.x) < 0.4 ? 3.55 : 4.15;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(a.x, 1.9, a.z + 0.15),
      new THREE.Vector3(midX + bend * 0.6, lift - 0.45, (a.z + midZ) / 2),
      new THREE.Vector3(midX + bend, lift, midZ),
      new THREE.Vector3(midX + bend * 0.6, lift - 0.45, (b.z + midZ) / 2),
      new THREE.Vector3(b.x, 1.9, b.z + 0.15),
    ]);
  }

  handoff(fromId, toId, text, kind = "maju") {
    if (!CREW_POSITIONS[fromId] || !CREW_POSITIONS[toId] || fromId === toId) return;
    const loop = kind === "ulang";
    const color = loop ? 0x8b2b2c : 0x14161d;
    const now = this.clock.elapsedTime;
    const seqKey = `seq:${fromId}->${toId}`;
    if (this.conduits.has(seqKey)) {
      this._flashPipe(seqKey, 2.2);
      this.spawnPacket(`seq:${fromId}`, toId, "flow");
    }
    const fixed = this.loopArcs.get(`${fromId}->${toId}`);
    const curve = fixed ? fixed.curve : this._arcCurve(fromId, toId);
    if (fixed) {
      fixed.mat.opacity = 0.95;
      fixed.mat.color.setHex(color);
      fixed.flashUntil = now + 3.4;
    }
    const tempLine = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 48, 0.038, 8, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    tempLine.raycast = () => {};
    this.scene.add(tempLine);

    const folder = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.05, 0.24),
      new THREE.MeshBasicMaterial({ color }),
    );
    folder.raycast = () => {};
    const labelData = makeCanvasTexture(420, 102, () => {});
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelData.tex, transparent: true, depthTest: false }));
    label.scale.set(1.9, 0.46, 1);
    label.renderOrder = 13;
    label.raycast = () => {};
    updateSpeechSprite({ sprite: label, ...labelData }, text, loop ? "rgba(249, 238, 238, 0.98)" : "rgba(255, 255, 255, 0.98)", loop ? "#8b2b2c" : "#14161d",
      loop ? "#8b2b2c" : "#14161d");
    this.scene.add(folder, label);
    if (this.paused) {
      curve.getPointAt(0.5, folder.position);
      label.position.copy(folder.position).setY(folder.position.y + 0.46);
    }
    this.arcs.push({ curve, tempLine, folder, label, progress: 0, until: now + 3.6 });
  }

  _redrawCrewScreen(id) {
    const model = this.crewModels[id];
    if (!model) return;
    const { ctx, tex, canvas } = model.screenData;
    const w = canvas.width;
    const h = canvas.height;
    const state = this.agentStates[id] || { status: "idle", detail: "Siaga" };
    const statusMap = {
      idle: { label: "SIAGA", color: "#8e9cb2" },
      running: { label: "AKTIF", color: "#ffffff" },
      revising: { label: "MENYESUAIKAN", color: "#cfd7e3" },
      done: { label: "SELESAI", color: "#dce3ed" },
      blocked: { label: "PERHATIAN", color: "#cfd7e3" },
      error: { label: "GALAT", color: "#d96b68" },
      assigned: { label: "DITUGASI", color: "#cfd7e3" },
      waiting: { label: "MENUNGGU", color: "#8e9cb2" },
    };
    const st = statusMap[state.status] || statusMap.idle;

    ctx.fillStyle = "#14161d";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = st.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = st.color;
    ctx.font = "700 20px 'DM Sans', sans-serif";
    ctx.fillText(st.label, 20, 36);
    const timer = this.timers[id];
    if (timer) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#dce3ed";
      ctx.fillText(timer, w - 20, 36);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = "#f4f6f9";
    ctx.font = "700 23px 'DM Sans', sans-serif";
    ctx.fillText(model.info.title, 20, 70);
    const blocker = state.blocker;
    ctx.fillStyle = blocker ? (blocker.tone === "err" ? "#edf1f6" : "#dce3ed") : "#cfd7e3";
    ctx.font = "500 18px 'DM Sans', sans-serif";
    const body = blocker ? `${blocker.title}. ${blocker.detail || ""}` : state.detail || model.info.role;
    wrapLines(ctx, body, w - 40, 3).forEach((line, i) => ctx.fillText(line, 20, 104 + i * 24));
    if (state.step) {
      ctx.fillStyle = "#8e9cb2";
      ctx.font = "600 16px 'DM Sans', sans-serif";
      ctx.fillText(`Langkah ${state.step}`, 20, h - 18);
    }
    tex.needsUpdate = true;
  }

  setTimers(map) {
    for (const id of Object.keys(this.crewModels)) {
      const next = map?.[id] || "";
      if ((this.timers[id] || "") !== next) {
        this.timers[id] = next;
        this._redrawCrewScreen(id);
      }
    }
  }

  _redrawBadge(model, tone) {
    const { ctx, tex, canvas } = model.badge;
    const w = canvas.width;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = tone === "err" ? "#14161d" : "#33435d";
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 60px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", w / 2, w / 2 + 3);
    tex.needsUpdate = true;
  }

  _redrawGatewayLabel(id) {
    const model = this.gatewayModels[id];
    if (!model) return;
    const { ctx, tex, canvas } = model.labelData;
    const w = canvas.width;
    const h = canvas.height;
    const gw = this.gatewayStates[id] || { status: "ready", status_label: "Siap" };
    const stText = gw.status === "ready" ? "Siap"
      : gw.status === "bypassed" ? "Mode Cepat"
      : gw.status === "fallback" ? "Cadangan Aktif"
      : gw.status === "error" || gw.status === "missing" ? "Perlu Cek"
      : "Siap";
    const dotHex = gw.status === "ready" ? "#14161d"
      : gw.status === "error" || gw.status === "missing" ? "#1f2430"
      : gw.status === "fallback" ? "#58667d" : "#68778f";

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.strokeStyle = "rgba(142, 156, 178, 0.72)";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#14161d";
    ctx.font = "700 24px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(model.info.title, w / 2, 42);
    ctx.fillStyle = dotHex;
    ctx.font = "700 18px 'DM Sans', sans-serif";
    ctx.fillText(`● ${stText}`, w / 2, 74);
    tex.needsUpdate = true;
  }

  _redrawRoadmapBoard() {
    const { ctx, tex, canvas } = this.roadmapBoard;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#cfd7e3";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = "#14161d";
    ctx.font = "700 26px 'DM Sans', sans-serif";
    ctx.fillText("Papan Tahapan Mingguan", 26, 48);

    if (!this.schedule.length) {
      ctx.fillStyle = "#68778f";
      ctx.font = "500 20px 'DM Sans', sans-serif";
      ctx.fillText("Menunggu pembagian tahapan mingguan...", 26, 130);
      tex.needsUpdate = true;
      return;
    }

    ctx.fillStyle = "#33435d";
    ctx.font = "600 18px 'DM Sans', sans-serif";
    ctx.fillText((this.activeCourse?.judul || "Profil acuan praktisi").slice(0, 44), 26, 82);

    const maxBars = Math.min(this.schedule.length, 6);
    const maxHours = Math.max(1, ...this.schedule.map((wk) => wk.reduce((s, p) => s + p.jam, 0)));
    const barW = Math.floor((w - 72) / maxBars) - 12;
    for (let i = 0; i < maxBars; i += 1) {
      const hours = this.schedule[i].reduce((s, p) => s + p.jam, 0);
      const barH = Math.round((hours / maxHours) * 118);
      const bx = 36 + i * (barW + 12);
      const by = 240 - barH;
      ctx.fillStyle = "#14161d";
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = "#14161d";
      ctx.font = "700 17px 'DM Sans', sans-serif";
      ctx.fillText(`${hours}j`, bx + 4, by - 8);
      ctx.fillStyle = "#58667d";
      ctx.fillText(`M${i + 1}`, bx + 4, 268);
    }
    tex.needsUpdate = true;
  }

  setControlMode(mode) {
    this.controlMode = mode === "ceo" ? "ceo" : "watcher";
    if (this.controlMode === "ceo") {
      this.cameraGoal.target.copy(this.ceoPos).setY(0.8);
      this.cameraGoal.radius = 12.2;
      this.cameraGoal.phi = 0.94;
    } else {
      this.ceoWalkTarget = null;
      this.walkRing.visible = false;
    }
  }

  setMoveInput(dx, dz) {
    this.ceoInput = { x: dx, z: dz };
  }

  nudgeCeo(dx, dz) {
    if (this.controlMode !== "ceo" || this.paused) return;
    const clamped = this._clampWalkable(this.ceoPos.x + dx, this.ceoPos.z + dz);
    this.ceoPos.set(clamped.x, 0, clamped.z);
    this.ceoModel.root.position.copy(this.ceoPos);
    this.cameraGoal.target.set(clamped.x, 0.8, clamped.z);
  }

  getCeoPosition() {
    return { x: this.ceoPos.x, z: this.ceoPos.z };
  }

  setCeoPosition(x, z) {
    this.ceoPos.set(x, 0, z);
    this.ceoModel.root.position.copy(this.ceoPos);
  }

  updateState({ agentStates, gatewayStates, activeCourse, schedule, revisionActive, llmBypassed, decisions, budget } = {}) {
    if (Array.isArray(decisions)) {
      this.decisions = decisions;
      this.budget = budget || null;
      this._redrawDecisionBoard();
    }
    if (agentStates) {
      this.agentStates = agentStates;
      for (const [id, model] of Object.entries(this.crewModels)) {
        const live = agentStates[id] || {};
        const st = live.status || "idle";
        const detail = live.detail || "Siaga";
        model.status = st;
        model.detail = detail;
        const hex = STATUS_HEX[st] || STATUS_HEX.idle;
        model.ringMat.color.setHex(this.selectedId === id ? 0x14161d : hex);
        model.ringMat.opacity = this.selectedId === id ? 0.92 : ACTIVE_STATUSES.has(st) ? 0.78 : 0.28;
        this._redrawCrewScreen(id);

        const blocked = BLOCK_STATUSES.has(st) || Boolean(live.blocker);
        const tone = st === "error" || live.blocker?.tone === "err" ? "err" : "warn";
        model.haloMat.color.setHex(tone === "err" ? STATUS_HEX.error : STATUS_HEX.blocked);
        model.blocked = blocked;
        model.badge.sprite.visible = blocked;
        if (blocked) this._redrawBadge(model, tone);

        if (blocked && live.blocker) {
          model.speech.sprite.visible = true;
          updateSpeechSprite(model.speech, live.blocker.title, tone === "err" ? "rgba(220, 227, 237, 0.98)" : "rgba(237, 241, 246, 0.98)", "#14161d",
            tone === "err" ? "#14161d" : "#58667d");
        } else if (st === "running" || st === "revising") {
          model.speech.sprite.visible = true;
          const border = st === "revising" ? "#58667d" : "#14161d";
          updateSpeechSprite(model.speech, detail, st === "revising" ? "rgba(237, 241, 246, 0.98)" : "rgba(255, 255, 255, 0.98)", "#14161d", border);
        } else {
          model.speech.sprite.visible = false;
        }
      }
      if (this.hub) {
        const hubSt = agentStates.Koordinator?.status || "idle";
        this.hub.ringMat.color.setHex(this.selectedId === "Koordinator" ? 0x8b2b2c : STATUS_HEX[hubSt] || STATUS_HEX.idle);
        this.hub.ringMat.opacity = this.selectedId === "Koordinator" ? 0.92 : hubSt === "running" ? 0.78 : 0.34;
      }
    }
    this._redrawHubScreen();

    if (gatewayStates) {
      this.gatewayStates = gatewayStates;
      for (const [id, model] of Object.entries(this.gatewayModels)) {
        const gw = gatewayStates[id];
        if (!gw) continue;
        model.status = gw.status;
        const hex = STATUS_HEX[gw.status] || STATUS_HEX.standby;
        model.ledMat.color.setHex(this.selectedId === id ? 0xffffff : hex);
        this._redrawGatewayLabel(id);
      }
    }

    if (typeof llmBypassed === "boolean") {
      this.llmBypassed = llmBypassed;
      const qwenPipe = this.conduits.get("Pencarian_Profil_RAG->gw-qwen-llama");
      if (qwenPipe) {
        qwenPipe.mat.color.setHex(llmBypassed ? 0xcfd7e3 : 0x8e9cb2);
        qwenPipe.mat.opacity = llmBypassed ? 0.16 : 0.36;
      }
    }

    if (typeof revisionActive === "boolean") this.revisionActive = revisionActive;

    if (activeCourse !== undefined) this.activeCourse = activeCourse;
    if (Array.isArray(schedule)) {
      this.schedule = schedule;
      this._redrawRoadmapBoard();
    }
  }

  spawnPacket(fromId, toId, variant = "flow", { reverse = false, delay = 0 } = {}) {
    if (this.paused) return;
    const conduit = this.conduits.get(`${fromId}->${toId}`);
    if (!conduit) return;
    this._flashPipe(`${fromId}->${toId}`, 1.2);
    const color = {
      revisi: 0x8b2b2c, report: 0x33435d, gateway: 0x68778f, reply: 0x8e9cb2, fallback: 0x8b2b2c, error: 0x702022,
    }[variant] || 0x14161d;
    const small = variant === "gateway" || variant === "reply" || variant === "fallback" || variant === "error";
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(small ? 0.12 : 0.17, 14, 14),
      new THREE.MeshBasicMaterial({ color }),
    );
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(small ? 0.16 : 0.22, small ? 0.24 : 0.34, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.48 }),
    );
    aura.rotation.x = -Math.PI / 2;
    mesh.add(core, aura);
    mesh.visible = delay <= 0;
    disableRaycast(mesh);
    this.scene.add(mesh);
    this.packets.push({
      mesh, curve: conduit.curve, progress: 0, reverse, wait: delay, speed: variant === "revisi" ? 0.82 : 1.08,
    });
  }

  setActive(active) {
    this.active = Boolean(active);
    if (!this.active && this.nearId) {
      this.nearId = null;
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  setSelected(id) {
    this.selectedId = id;
    this.updateState({ agentStates: this.agentStates, gatewayStates: this.gatewayStates });
  }

  focusPreset(preset) {
    if (preset === "crews") {
      this.cameraGoal = { theta: 0.28, phi: 0.84, radius: 22.8, target: new THREE.Vector3(3.2, 0.8, 0.4) };
    } else if (preset === "gateways") {
      this.cameraGoal = { theta: 0.46, phi: 0.88, radius: 11.4, target: new THREE.Vector3(10.8, 0.9, -7.8) };
    } else {
      this.cameraGoal = { theta: 0.42, phi: 0.85, radius: 29.8, target: new THREE.Vector3(2.4, 0.55, 0.25) };
    }
  }

  focusEntity(id) {
    const pos = id === "Koordinator" ? HUB : CREW_POSITIONS[id] || GATEWAY_POSITIONS[id] || findObject(id);
    if (!pos) return;
    this.cameraGoal = {
      theta: 0.44,
      phi: 0.88,
      radius: 10.2,
      target: new THREE.Vector3(pos.x, 0.85, pos.z),
    };
  }

  _clampWalkable(x, z) {
    return {
      x: THREE.MathUtils.clamp(x, -15.4, 15.4),
      z: THREE.MathUtils.clamp(z, -8.8, 8.8),
    };
  }

  _proximityPoints() {
    if (!this._points) {
      this._points = [
        ...ALL_OBJECTS.map((o) => ({ id: o.id, x: o.x, z: o.z, radius: o.action === "plant" ? 1.2 : 1.9 })),
        ...Object.entries(CREW_POSITIONS).map(([id, p]) => ({ id, x: p.x, z: p.z + 0.2, radius: 1.9 })),
        { id: "Koordinator", x: HUB.x, z: HUB.z, radius: 1.5 },
        ...Object.entries(GATEWAY_POSITIONS).map(([id, p]) => ({ id, x: p.x, z: p.z, radius: 1.3 })),
      ];
    }
    return this._points;
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    this._onPointerDown = (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey, moved: false };
      dom.setPointerCapture?.(e.pointerId);
    };

    this._onPointerMove = (e) => {
      if (this.pointerDown) {
        const dx = e.clientX - this.pointerDown.x;
        const dy = e.clientY - this.pointerDown.y;
        if (Math.hypot(dx, dy) > 4) this.pointerDown.moved = true;
        this.pointerDown.x = e.clientX;
        this.pointerDown.y = e.clientY;
        if (this.pointerDown.button === 2 || this.pointerDown.shift) {
          this.cameraGoal.target.x = THREE.MathUtils.clamp(this.cameraGoal.target.x - dx * 0.022, -16, 16);
          this.cameraGoal.target.z = THREE.MathUtils.clamp(this.cameraGoal.target.z - dy * 0.022, -10, 10);
        } else {
          this.cameraGoal.theta -= dx * 0.007;
          this.cameraGoal.phi = THREE.MathUtils.clamp(this.cameraGoal.phi - dy * 0.006, 0.38, 1.32);
        }
        return;
      }

      const hit = this._pick(e, this.interactables);
      const hitId = hit?.object?.userData?.entityId || null;
      if (hitId !== this.hoveredId) {
        this.hoveredId = hitId;
        dom.style.cursor = hitId || this.controlMode === "ceo" ? "pointer" : "grab";
        this.onHover?.(hitId);
      }
    };

    this._onPointerUp = (e) => {
      if (this.pointerDown && !this.pointerDown.moved && this.pointerDown.button === 0) {
        const hit = this._pick(e, this.interactables);
        if (hit?.object?.userData?.entityId) {
          this.setSelected(hit.object.userData.entityId);
          this.onSelect?.(hit.object.userData.entityId);
        } else if (this.controlMode === "ceo") {
          const floorHit = this._pick(e, this.walkMeshes);
          if (floorHit) {
            const pt = this._clampWalkable(floorHit.point.x, floorHit.point.z);
            this.ceoWalkTarget = new THREE.Vector3(pt.x, 0, pt.z);
            this.walkRing.position.set(pt.x, 0.03, pt.z);
            this.walkRing.visible = true;
            this.onWalk?.(pt);
          }
        }
      }
      this.pointerDown = null;
    };

    this._onWheel = (e) => {
      e.preventDefault();
      this.cameraGoal.radius = THREE.MathUtils.clamp(this.cameraGoal.radius + e.deltaY * 0.015, 7.6, 42);
    };

    this._onContext = (e) => e.preventDefault();

    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointerup", this._onPointerUp);
    dom.addEventListener("wheel", this._onWheel, { passive: false });
    dom.addEventListener("contextmenu", this._onContext);
  }

  _pick(event, targets) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits[0] || null;
  }

  resize() {
    if (this.disposed) return;
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animateCharacterWalk(charObj, moving, elapsed) {
    if (moving) {
      charObj.leftLeg.rotation.x = Math.sin(elapsed * 10) * 0.45;
      charObj.rightLeg.rotation.x = -Math.sin(elapsed * 10) * 0.45;
      charObj.leftArm.rotation.x = -Math.sin(elapsed * 10) * 0.4;
      charObj.rightArm.rotation.x = Math.sin(elapsed * 10) * 0.4;
    } else {
      charObj.leftLeg.rotation.x = 0;
      charObj.rightLeg.rotation.x = 0;
      charObj.leftArm.rotation.x = 0;
      charObj.rightArm.rotation.x = 0;
    }
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.1);
    const elapsed = this.clock.elapsedTime;

    if (!this.paused) {
      let ceoMoving = false;
      if (this.controlMode === "ceo" && (this.ceoInput.x !== 0 || this.ceoInput.z !== 0)) {
        this.ceoWalkTarget = null;
        this.walkRing.visible = false;
        const step = 3.8 * delta;
        const clamped = this._clampWalkable(this.ceoPos.x + this.ceoInput.x * step, this.ceoPos.z + this.ceoInput.z * step);
        const angle = Math.atan2(this.ceoInput.x, this.ceoInput.z);
        this.ceoModel.root.rotation.y = angle;
        this.ceoPos.set(clamped.x, 0, clamped.z);
        ceoMoving = true;
      } else if (this.ceoWalkTarget) {
        const dx = this.ceoWalkTarget.x - this.ceoPos.x;
        const dz = this.ceoWalkTarget.z - this.ceoPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.12) {
          this.ceoWalkTarget = null;
          this.walkRing.visible = false;
        } else {
          const step = Math.min(dist, 3.6 * delta);
          this.ceoPos.x += (dx / dist) * step;
          this.ceoPos.z += (dz / dist) * step;
          this.ceoModel.root.rotation.y = Math.atan2(dx, dz);
          ceoMoving = true;
        }
      }
      this.ceoModel.root.position.copy(this.ceoPos);
      this._animateCharacterWalk(this.ceoModel, ceoMoving, elapsed);
      if (this.controlMode === "ceo" && ceoMoving) {
        this.cameraGoal.target.set(this.ceoPos.x, 0.8, this.ceoPos.z);
      }

      const cdx = this.coordTarget.x - this.coordPos.x;
      const cdz = this.coordTarget.z - this.coordPos.z;
      const cdist = Math.hypot(cdx, cdz);
      let coordMoving = false;
      if (cdist > 0.14) {
        const cstep = Math.min(cdist, 4.2 * delta);
        this.coordPos.x += (cdx / cdist) * cstep;
        this.coordPos.z += (cdz / cdist) * cstep;
        this.coordModel.root.rotation.y = Math.atan2(cdx, cdz);
        coordMoving = true;
      } else if (this.coordDelivering) {
        const desk = CREW_POSITIONS[this.coordDelivering];
        this.coordModel.root.rotation.y = Math.atan2(desk.x - this.coordPos.x, desk.z + 0.56 - this.coordPos.z);
        this.coordDelivering = null;
        this.coordReturnAt = elapsed + 0.45;
        this.coordCardHideAt = elapsed + 0.45;
      } else if (this.coordReturnAt === null) {
        const atHome = Math.hypot(COORDINATOR_HOME.x - this.coordPos.x, COORDINATOR_HOME.z - this.coordPos.z) < 0.2;
        if (atHome) this.coordModel.root.rotation.y = Math.PI;
      }
      if (this.coordReturnAt !== null && elapsed >= this.coordReturnAt) {
        this.coordReturnAt = null;
        this.coordTarget.set(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);
      }
      if (this.coordCardHideAt !== null && elapsed >= this.coordCardHideAt) {
        this.coordCardHideAt = null;
        this.coordCard.sprite.visible = false;
      }
      this.coordModel.root.position.copy(this.coordPos);
      this._animateCharacterWalk(this.coordModel, coordMoving, elapsed);

      const hubActive = this.agentStates.Koordinator?.status === "running";
      this.hub.holo.rotation.z += delta * (hubActive ? 3.2 : 0.45);
      this.hub.holo.position.y = 1.07 + (hubActive ? Math.sin(elapsed * 6) * 0.04 : 0);

      for (let i = this.pipeFlashes.length - 1; i >= 0; i -= 1) {
        const flash = this.pipeFlashes[i];
        if (elapsed >= flash.until) {
          flash.pipe.mat.color.setHex(flash.pipe.baseColor);
          flash.pipe.mat.opacity = flash.pipe.baseOpacity;
          this.pipeFlashes.splice(i, 1);
        }
      }

      for (const model of Object.values(this.crewModels)) {
        const active = model.status === "running" || model.status === "revising";
        if (active) {
          model.avatar.leftArm.rotation.x = Math.sin(elapsed * 14) * 0.22;
          model.avatar.rightArm.rotation.x = Math.cos(elapsed * 14) * 0.22;
          model.avatar.head.rotation.y = Math.sin(elapsed * 2.5) * 0.14;
        } else {
          model.avatar.leftArm.rotation.x = 0;
          model.avatar.rightArm.rotation.x = 0;
          model.avatar.head.rotation.y = 0;
        }
      }

      for (let i = this.packets.length - 1; i >= 0; i -= 1) {
        const pkt = this.packets[i];
        if (pkt.wait > 0) {
          pkt.wait -= delta;
          continue;
        }
        pkt.mesh.visible = true;
        pkt.progress += delta * pkt.speed;
        if (pkt.progress >= 1) {
          this.scene.remove(pkt.mesh);
          pkt.mesh.traverse((ch) => {
            if (ch.isMesh) {
              ch.geometry?.dispose();
              ch.material?.dispose();
            }
          });
          this.packets.splice(i, 1);
          continue;
        }
        pkt.curve.getPointAt(pkt.reverse ? 1 - pkt.progress : pkt.progress, pkt.mesh.position);
      }

      for (const arc of this.arcs) {
        if (arc.progress < 1) {
          arc.progress = Math.min(1, arc.progress + delta * 0.55);
          arc.curve.getPointAt(arc.progress, arc.folder.position);
          arc.folder.rotation.y += delta * 2;
          arc.label.position.copy(arc.folder.position).setY(arc.folder.position.y + 0.46);
        }
      }

      for (let i = this.pokes.length - 1; i >= 0; i -= 1) {
        const pk = this.pokes[i];
        const t = elapsed - pk.start;
        if (t > 1.2) {
          pk.model.group.scale.setScalar(pk.model.baseScale);
          pk.model.group.rotation.z = pk.model.baseRotZ;
          this.pokes.splice(i, 1);
          continue;
        }
        const decay = 1 - t / 1.2;
        if (pk.plant) {
          pk.model.group.rotation.z = pk.model.baseRotZ + Math.sin(t * 18) * 0.16 * decay;
        } else {
          pk.model.group.scale.setScalar(pk.model.baseScale * (1 + Math.sin(t * 14) * 0.035 * decay));
        }
      }
    }

    const pulse = this.paused ? 0.5 : (Math.sin(elapsed * 4.2) + 1) / 2;
    for (const model of Object.values(this.crewModels)) {
      const working = ACTIVE_STATUSES.has(model.status);
      if (working) {
        model.glowMat.color.setHex(model.status === "revising" ? STATUS_HEX.revising : STATUS_HEX.running);
        model.glowMat.opacity = 0.18 + pulse * 0.22;
        model.deskBounce.material.opacity = 0.28 + pulse * 0.14;
      } else if (model.status === "assigned") {
        model.glowMat.color.setHex(STATUS_HEX.assigned);
        model.glowMat.opacity = 0.14;
        model.deskBounce.material.opacity = 0.22;
      } else {
        model.glowMat.opacity = 0;
        model.deskBounce.material.opacity = 0.14;
      }
      model.haloMat.opacity = model.blocked ? 0.45 + pulse * 0.45 : 0;
    }
    for (const model of Object.values(this.gatewayModels)) {
      if (model.status === "fallback" || model.status === "error") {
        model.ledMat.color.setHex(pulse > 0.5 ? STATUS_HEX[model.status] : 0xcfd7e3);
      }
    }

    for (const arc of this.loopArcs.values()) {
      if (arc.flashUntil && elapsed >= arc.flashUntil) {
        arc.flashUntil = null;
        arc.mat.opacity = 0.34;
        arc.mat.color.setHex(0x68778f);
      }
    }
    for (let i = this.arcs.length - 1; i >= 0; i -= 1) {
      const arc = this.arcs[i];
      if (elapsed < arc.until) continue;
      if (arc.tempLine) {
        this.scene.remove(arc.tempLine);
        arc.tempLine.geometry.dispose();
        arc.tempLine.material.dispose();
      }
      this.scene.remove(arc.folder, arc.label);
      arc.folder.geometry.dispose();
      arc.folder.material.dispose();
      arc.label.material.map.dispose();
      arc.label.material.dispose();
      this.arcs.splice(i, 1);
    }

    if (this.active && this.controlMode === "ceo") {
      const near = nearestPoint(this._proximityPoints(), this.ceoPos.x, this.ceoPos.z);
      const nearId = near?.id || null;
      if (nearId !== this.nearId) {
        this.nearId = nearId;
        this.onProximity?.(nearId, "3d");
      }
    } else if (this.nearId) {
      this.nearId = null;
      if (this.active) this.onProximity?.(null, "3d");
    }

    this.cameraCurrent.theta = THREE.MathUtils.lerp(this.cameraCurrent.theta, this.cameraGoal.theta, 0.12);
    this.cameraCurrent.phi = THREE.MathUtils.lerp(this.cameraCurrent.phi, this.cameraGoal.phi, 0.12);
    this.cameraCurrent.radius = THREE.MathUtils.lerp(this.cameraCurrent.radius, this.cameraGoal.radius, 0.12);
    this.cameraCurrent.target.lerp(this.cameraGoal.target, 0.12);

    const { theta, phi, radius, target } = this.cameraCurrent;
    this.camera.position.set(
      target.x + radius * Math.sin(phi) * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * Math.sin(phi) * Math.cos(theta),
    );
    this.camera.lookAt(target);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    const dom = this.renderer.domElement;
    dom.removeEventListener("pointerdown", this._onPointerDown);
    dom.removeEventListener("pointermove", this._onPointerMove);
    dom.removeEventListener("pointerup", this._onPointerUp);
    dom.removeEventListener("wheel", this._onWheel);
    dom.removeEventListener("contextmenu", this._onContext);
    this.renderer.dispose();
    dom.remove();
  }
}
