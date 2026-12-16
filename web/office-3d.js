import * as THREE from "/vendor/three.module.min.js";

const STATUS_HEX = {
  idle: 0x3f6e56,
  active: 0x2fa866,
  running: 0x2fa866,
  revising: 0xd48f2a,
  done: 0x2fa866,
  ready: 0x2fa866,
  standby: 0xd48f2a,
  bypassed: 0x6d7f76,
  missing: 0xd6544d,
  error: 0xd6544d,
  assigned: 0x5b8fd6,
  waiting: 0x7fb7a0,
};

// Empat meja pekerja mengelilingi konsol Koordinator (pola supervisor / hub-and-spoke LangGraph).
const CREW_POSITIONS = {
  Pemetaan_Skill: { x: 1.5, z: -2.3, title: "Pemetaan Skill", short: "Pemetaan", role: "Skill Gap & CSV", shirt: 0x257a55 },
  Pencarian_Kursus_RAG: { x: 4.7, z: -2.3, title: "Pencarian RAG", short: "RAG Agent", role: "FAISS + LLM", shirt: 0x246b7d },
  Validasi_Kursus: { x: 4.7, z: 2.3, title: "Validasi Kursus", short: "Validasi", role: "Mutu & Bahasa", shirt: 0x6d55a3 },
  Penyusun_Roadmap: { x: 1.5, z: 2.3, title: "Penyusun Roadmap", short: "Roadmap", role: "Waktu & Jadwal", shirt: 0xb06b2c },
};
const HUB = { x: 3.1, z: 0.0 };
const AGENT_SHORT = {
  Koordinator: "Koordinator",
  Pemetaan_Skill: "Pemetaan",
  Pencarian_Kursus_RAG: "Pencarian",
  Validasi_Kursus: "Validasi",
  Penyusun_Roadmap: "Roadmap",
  selesai: "Selesai",
};
const PERINTAH_ULANG = new Set(["cari_lebih_singkat", "cari_pengganti_bahasa", "cari_pengganti", "ganti_skill"]);

const GATEWAY_POSITIONS = {
  "gw-catalog-csv": { x: 6.9, z: -4.2, title: "CSV 400", subtitle: "Dataset Lokal" },
  "gw-faiss-bge": { x: 8.3, z: -4.2, title: "FAISS · BGE", subtitle: "Vektor 384d" },
  "gw-qwen-llama": { x: 9.7, z: -4.2, title: "LLM", subtitle: "Groq / Qwen" },
};

const COORDINATOR_HOME = { x: 3.1, z: 0.95 };

// Titik berdiri Koordinator saat menyerahkan tugas: di samping kursi agen, sisi yang menghadap konsol.
function standPosition(id) {
  const p = CREW_POSITIONS[id];
  if (!p) return COORDINATOR_HOME;
  return { x: p.x + (p.x < HUB.x ? 1.3 : -1.3), z: p.z < 0 ? p.z + 0.75 : p.z + 0.55 };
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

function makeSpritePill(text, bgColor, textColor, borderColor = null) {
  const { tex } = makeCanvasTexture(384, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(12, 16, w - 24, h - 32, 26);
    ctx.fill();
    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.fillStyle = textColor;
    ctx.font = "700 32px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 1);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.48, 1);
  sprite.renderOrder = 10;
  return { sprite, tex };
}

function updateSpeechSprite(spriteObj, text, bg = "#111b17", fg = "#eef3ed", border = "#4cc380") {
  const canvas = spriteObj.canvas;
  const ctx = spriteObj.ctx;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 28, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = "600 28px 'DM Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.slice(0, 28), w / 2, (h - 14) / 2);
  spriteObj.tex.needsUpdate = true;
}

function createCharacter({ shirtColor, hairColor = 0x26211e, skinColor = 0xe3baa0, seated = false }) {
  const root = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.58 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x232d29, roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.75 });

  const body = new THREE.Group();
  root.add(body);

  // Legs
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), pantsMat);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), pantsMat);
  if (seated) {
    leftLeg.position.set(-0.11, 0.42, 0.18);
    leftLeg.rotation.x = -Math.PI / 2;
    rightLeg.position.set(0.11, 0.42, 0.18);
    rightLeg.rotation.x = -Math.PI / 2;
  } else {
    leftLeg.position.set(-0.11, 0.24, 0);
    rightLeg.position.set(0.11, 0.24, 0);
  }
  leftLeg.castShadow = true;
  rightLeg.castShadow = true;
  body.add(leftLeg, rightLeg);

  // Torso
  const torsoY = seated ? 0.68 : 0.74;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.24), shirtMat);
  torso.position.set(0, torsoY, 0);
  torso.castShadow = true;
  body.add(torso);

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), skinMat);
  head.position.set(0, torsoY + 0.42, 0);
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.3), hairMat);
  hair.position.set(0, torsoY + 0.55, -0.01);
  body.add(hair);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, torsoY + 0.16, 0);
  const leftLimb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.12), shirtMat);
  leftLimb.position.set(0, -0.15, seated ? 0.1 : 0);
  if (seated) leftLimb.rotation.x = -0.85;
  leftLimb.castShadow = true;
  leftArm.add(leftLimb);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, torsoY + 0.16, 0);
  const rightLimb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.12), shirtMat);
  rightLimb.position.set(0, -0.15, seated ? 0.1 : 0);
  if (seated) rightLimb.rotation.x = -0.85;
  rightLimb.castShadow = true;
  rightArm.add(rightLimb);
  body.add(rightArm);

  return { root, body, head, leftArm, rightArm, leftLeg, rightLeg };
}

function createPlant(x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.22, 0.45, 14),
    new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.75 }),
  );
  pot.position.y = 0.225;
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 0.04, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.95 }),
  );
  soil.position.y = 0.44;
  g.add(soil);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7a4f, roughness: 0.65 });
  for (let i = 0; i < 7; i += 1) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.65, 6), leafMat);
    const a = (i / 7) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.14, 0.68, Math.sin(a) * 0.14);
    leaf.rotation.z = -Math.cos(a) * 0.42;
    leaf.rotation.x = Math.sin(a) * 0.42;
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

function createChair(x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const mat = new THREE.MeshStandardMaterial({ color: 0x242c29, roughness: 0.65 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), mat);
  seat.position.y = 0.44;
  seat.castShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.07), mat);
  back.position.set(0, 0.72, -0.21);
  back.castShadow = true;
  g.add(back);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), mat);
  stem.position.y = 0.22;
  g.add(stem);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12), mat);
  base.position.y = 0.02;
  g.add(base);
  return g;
}

export class Office3D {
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

    // Walkable CEO & Coordinator state
    this.ceoPos = new THREE.Vector3(-0.9, 0, 1.3);
    this.ceoWalkTarget = null;
    this.ceoInput = { x: 0, z: 0 };
    this.coordPos = new THREE.Vector3(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);
    this.coordTarget = new THREE.Vector3(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);

    this.cameraGoal = {
      theta: 0.54,
      phi: 0.90,
      radius: 20.6,
      target: new THREE.Vector3(1.6, 0.5, -0.4),
    };
    this.cameraCurrent = {
      theta: 0.54,
      phi: 0.90,
      radius: 20.6,
      target: new THREE.Vector3(1.6, 0.5, -0.4),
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
    this.scene.background = new THREE.Color(0x151c19);

    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);
  }

  _buildDiorama() {
    // Bright interior architectural lighting
    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x7b8b82, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e4, 1.35);
    key.position.set(11, 16, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 42;
    key.shadow.camera.left = -14;
    key.shadow.camera.right = 14;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -12;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xd6eee0, 0.45);
    fill.position.set(-10, 8, -8);
    this.scene.add(fill);

    // Base slab
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(22.4, 0.36, 13.0),
      new THREE.MeshStandardMaterial({ color: 0x222b27, roughness: 0.85 }),
    );
    slab.position.set(0, -0.18, 0);
    slab.receiveShadow = true;
    this.scene.add(slab);

    // Main Warm Light-Oak Wood Floor (Center & Right workspace)
    const oakTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#d9c6a6";
      ctx.fillRect(0, 0, w, h);
      const rows = 12;
      const rh = h / rows;
      for (let r = 0; r < rows; r += 1) {
        ctx.fillStyle = r % 2 === 0 ? "#d5c09e" : "#ddcca9";
        ctx.fillRect(0, r * rh, w, rh - 2);
        ctx.fillStyle = "rgba(120, 95, 62, 0.22)";
        ctx.fillRect(0, (r + 1) * rh - 2, w, 2);
      }
    });
    oakTex.tex.wrapS = THREE.RepeatWrapping;
    oakTex.tex.wrapT = THREE.RepeatWrapping;
    oakTex.tex.repeat.set(4, 3);

    const mainFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(15.6, 12.2),
      new THREE.MeshStandardMaterial({ map: oakTex.tex, roughness: 0.68 }),
    );
    mainFloor.rotation.x = -Math.PI / 2;
    mainFloor.position.set(3.0, 0.005, 0);
    mainFloor.receiveShadow = true;
    this.scene.add(mainFloor);
    this.walkMeshes.push(mainFloor);

    // Sage-Mint Meeting Room Floor (Left Wing: x -10.8..-4.2, z -5.9..5.9)
    const sageTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#a5c0b1";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(40, 68, 54, 0.16)";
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
    sageTex.tex.repeat.set(3, 4);

    const meetingFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 12.2),
      new THREE.MeshStandardMaterial({ map: sageTex.tex, roughness: 0.72 }),
    );
    meetingFloor.rotation.x = -Math.PI / 2;
    meetingFloor.position.set(-7.6, 0.006, 0);
    meetingFloor.receiveShadow = true;
    this.scene.add(meetingFloor);
    this.walkMeshes.push(meetingFloor);

    // Gateway Server Alcove Cool Slate Tile Floor (Back-Right)
    const serverFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.3),
      new THREE.MeshStandardMaterial({ color: 0xb5c3bc, roughness: 0.65 }),
    );
    serverFloor.rotation.x = -Math.PI / 2;
    serverFloor.position.set(8.2, 0.012, -4.3);
    serverFloor.receiveShadow = true;
    this.scene.add(serverFloor);

    // Cutaway Exterior Walls (Warm Off-White Plaster + Dark Charcoal Top Cap)
    this._addWall(0, -6.15, 22.0, 2.9, 0.24, 0xeeebe4);
    this._addWall(-10.9, 0, 0.24, 2.9, 12.5, 0xeeebe4);

    // Glass Partitions for Meeting Room (x = -4.4) with open doorway at z = 0.2..2.4
    this._addGlassPartition(-4.4, -3.1, 0.1, 2.5, 6.0);
    this._addGlassPartition(-4.4, 4.2, 0.1, 2.5, 3.6);

    // Glass Partitions for CEO Office (x: -4.4..0.2, z: -6.0..-1.6) with doorway at z=-1.6 (x=-1.6..0.0)
    this._addGlassPartition(0.2, -3.8, 0.1, 2.5, 4.4);
    this._addGlassPartition(-3.0, -1.6, 2.8, 2.5, 0.1);

    // Architectural Studio Signage on North Wall
    const signTex = makeCanvasTexture(640, 150, (ctx, w, h) => {
      ctx.fillStyle = "#153e30";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#4cc380";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#eef3ed";
      ctx.font = "700 42px 'Bricolage Grotesque', sans-serif";
      ctx.fillText("NGEAI YUK · VIRTUAL OFFICE", 34, 68);
      ctx.fillStyle = "#bfe8cf";
      ctx.font = "600 22px 'DM Sans', sans-serif";
      ctx.fillText("LANGGRAPH + FAISS + LLM GROQ/QWEN", 34, 112);
    });
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.02),
      new THREE.MeshBasicMaterial({ map: signTex.tex }),
    );
    signMesh.position.set(3.2, 1.9, -5.98);
    this.scene.add(signMesh);

    // Meeting Room Furniture & Live Roadmap Whiteboard
    const confTable = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 0.09, 28),
      new THREE.MeshStandardMaterial({ color: 0x1c382c, roughness: 0.45 }),
    );
    confTable.position.set(-7.6, 0.74, 1.2);
    confTable.castShadow = true;
    confTable.receiveShadow = true;
    this.scene.add(confTable);
    const confLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.36, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: 0x232927, roughness: 0.7 }),
    );
    confLeg.position.set(-7.6, 0.36, 1.2);
    this.scene.add(confLeg);

    this.scene.add(createChair(-7.6, -0.5, 0));
    this.scene.add(createChair(-7.6, 2.9, Math.PI));
    this.scene.add(createChair(-9.3, 1.2, Math.PI / 2));
    this.scene.add(createChair(-5.9, 1.2, -Math.PI / 2));

    this.roadmapBoard = makeCanvasTexture(560, 300, (ctx, w, h) => {
      ctx.fillStyle = "#f7faf8";
      ctx.fillRect(0, 0, w, h);
    });
    const wbFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.68, 3.15),
      new THREE.MeshStandardMaterial({ color: 0x232b27 }),
    );
    wbFrame.position.set(-10.74, 1.65, 1.0);
    this.scene.add(wbFrame);
    const wbPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 1.56),
      new THREE.MeshBasicMaterial({ map: this.roadmapBoard.tex }),
    );
    wbPlane.rotation.y = Math.PI / 2;
    wbPlane.position.set(-10.69, 1.65, 1.0);
    this.scene.add(wbPlane);
    this._redrawRoadmapBoard();

    // CEO Office Desk + Bookshelf
    const ceoDesk = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.08, 1.05),
      new THREE.MeshStandardMaterial({ color: 0xc49c6e, roughness: 0.52 }),
    );
    ceoDesk.position.set(-2.2, 0.74, -4.1);
    ceoDesk.castShadow = true;
    ceoDesk.receiveShadow = true;
    this.scene.add(ceoDesk);
    this.scene.add(createChair(-2.2, -4.9, 0));

    const ceoMonitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.56, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 0.4 }),
    );
    ceoMonitor.position.set(-2.2, 1.08, -3.85);
    ceoMonitor.castShadow = true;
    this.scene.add(ceoMonitor);

    const credenza = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.9, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x4b3a2d, roughness: 0.7 }),
    );
    credenza.position.set(-3.4, 0.45, -5.65);
    credenza.castShadow = true;
    this.scene.add(credenza);

    // Indoor Plants
    this.scene.add(createPlant(-10.0, -5.2, 1.15));
    this.scene.add(createPlant(-10.0, 5.1, 1.05));
    this.scene.add(createPlant(-0.5, -5.3, 0.95));
    this.scene.add(createPlant(10.0, 5.0, 1.15));

    // Four worker desks around the Koordinator console, plus the live decision board
    for (const [id, info] of Object.entries(CREW_POSITIONS)) {
      this._buildCrewStation(id, info);
    }
    this._buildCoordinatorHub();
    this._buildDecisionBoard();

    // Build 3 Gateway Racks
    for (const [id, info] of Object.entries(GATEWAY_POSITIONS)) {
      this._buildGatewayRack(id, info);
    }

    // Build Conduits
    this._buildConduits();

    // Build Walkable CEO Character + Target Ring
    this.ceoModel = createCharacter({ shirtColor: 0x153e30, hairColor: 0x1c1714, seated: false });
    this.ceoModel.root.position.copy(this.ceoPos);
    const ceoLabel = makeSpritePill("Kamu · CEO", "#f2c94c", "#1a1608", "#9c7a12");
    ceoLabel.sprite.position.set(0, 1.85, 0);
    this.ceoModel.root.add(ceoLabel.sprite);
    this.scene.add(this.ceoModel.root);

    this.walkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.4, 24),
      new THREE.MeshBasicMaterial({ color: 0x2fa866, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    this.walkRing.rotation.x = -Math.PI / 2;
    this.walkRing.position.y = 0.03;
    this.walkRing.visible = false;
    this.scene.add(this.walkRing);

    // Build Coordinator (supervisor) character: walks from the console to each desk to hand over a task card
    this.coordModel = createCharacter({ shirtColor: 0x2a7d6d, hairColor: 0x2d241e, seated: false });
    this.coordModel.root.position.copy(this.coordPos);
    this.coordModel.root.rotation.y = Math.PI;
    const coordLabel = makeSpritePill("Koordinator", "#162922", "#eef3ed", "#4cc380");
    coordLabel.sprite.position.set(0, 1.82, 0);
    this.coordModel.root.add(coordLabel.sprite);
    const cardCanvas = makeCanvasTexture(440, 108, () => {});
    const cardSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: cardCanvas.tex, transparent: true, depthTest: false }),
    );
    cardSprite.position.set(0, 2.36, 0);
    cardSprite.scale.set(2.4, 0.58, 1);
    cardSprite.renderOrder = 12;
    cardSprite.visible = false;
    this.coordModel.root.add(cardSprite);
    this.coordCard = { sprite: cardSprite, ...cardCanvas };
    this.scene.add(this.coordModel.root);
  }

  _buildCoordinatorHub() {
    const group = new THREE.Group();
    group.position.set(HUB.x, 0, HUB.z);

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.0, 1.5),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.0, 0);
    hitbox.userData = { entityId: "Koordinator", entityType: "crew" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.56, 0.9, 24),
      new THREE.MeshStandardMaterial({ color: 0x1f2b26, roughness: 0.45, metalness: 0.3 }),
    );
    base.position.y = 0.45;
    base.castShadow = true;
    group.add(base);
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.06, 32),
      new THREE.MeshStandardMaterial({ color: 0x2a7d6d, roughness: 0.4 }),
    );
    top.position.y = 0.93;
    top.castShadow = true;
    group.add(top);

    const ringMat = new THREE.MeshBasicMaterial({ color: STATUS_HEX.idle, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 0.96, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    group.add(ring);

    const holo = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.018, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x4cc380, transparent: true, opacity: 0.75 }),
    );
    holo.rotation.x = Math.PI / 2;
    holo.position.y = 1.08;
    group.add(holo);

    const screenData = makeCanvasTexture(384, 216, () => {});
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.65),
      new THREE.MeshBasicMaterial({ map: screenData.tex, transparent: true }),
    );
    screen.position.set(0, 1.5, 0);
    screen.rotation.x = -0.18;
    group.add(screen);

    this.scene.add(group);
    this.hub = { group, ringMat, holo, screenData };
    this._redrawHubScreen();
  }

  _buildDecisionBoard() {
    const group = new THREE.Group();
    group.position.set(8.1, 0, 0.9);
    group.rotation.y = 0.5;
    this.decisionBoard = makeCanvasTexture(768, 480, () => {});
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 2.05, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x232b27, roughness: 0.5 }),
    );
    frame.position.y = 1.72;
    frame.castShadow = true;
    group.add(frame);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 1.95),
      new THREE.MeshBasicMaterial({ map: this.decisionBoard.tex }),
    );
    plane.position.set(0, 1.72, 0.045);
    group.add(plane);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x232b27, roughness: 0.6 });
    for (const lx of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), legMat);
      leg.position.set(lx, 0.36, 0);
      group.add(leg);
    }
    this.scene.add(group);
    this._redrawDecisionBoard();
  }

  _redrawHubScreen() {
    if (!this.hub) return;
    const { ctx, tex, canvas } = this.hub.screenData;
    const w = canvas.width;
    const h = canvas.height;
    const st = this.agentStates.Koordinator || { status: "idle", detail: "Siaga di konsol" };
    const color = `#${(STATUS_HEX[st.status] || STATUS_HEX.idle).toString(16).padStart(6, "0")}`;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(14, 23, 19, 0.94)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = "700 22px sans-serif";
    ctx.fillText("KOORDINATOR · SUPERVISOR", 22, 42);
    ctx.fillStyle = "#eef3ed";
    ctx.font = "600 21px sans-serif";
    ctx.fillText((st.detail || "Siaga").slice(0, 30), 22, 86);
    const b = this.budget;
    ctx.fillStyle = "#a5b8ae";
    ctx.font = "500 19px sans-serif";
    if (b) {
      ctx.fillText(`Langkah ${b.langkah[0]}/${b.langkah[1]} · Revisi ${b.revisi[0]}/${b.revisi[1]}`, 22, 136);
      ctx.fillText(`Mutu ${b.mutu[0]}/${b.mutu[1]} · Ganti skill ${b.skill[0]}/${b.skill[1]}`, 22, 170);
    } else {
      ctx.fillText("Menunggu misi baru", 22, 136);
    }
    tex.needsUpdate = true;
  }

  _redrawDecisionBoard() {
    if (!this.decisionBoard) return;
    const { ctx, tex, canvas } = this.decisionBoard;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#f7faf8";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#153e30";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#153e30";
    ctx.font = "700 30px sans-serif";
    ctx.fillText("Papan Keputusan Koordinator", 28, 50);
    const b = this.budget;
    if (b) {
      const chips = [
        [`Langkah ${b.langkah[0]}/${b.langkah[1]}`, b.langkah[0] >= b.langkah[1]],
        [`Revisi ${b.revisi[0]}/${b.revisi[1]}`, b.revisi[0] >= b.revisi[1] && b.revisi[1] > 0],
        [`Mutu ${b.mutu[0]}/${b.mutu[1]}`, b.mutu[0] >= b.mutu[1]],
        [`Skill ${b.skill[0]}/${b.skill[1]}`, b.skill[0] >= b.skill[1]],
      ];
      let x = 28;
      ctx.font = "700 19px sans-serif";
      for (const [text, used] of chips) {
        const tw = ctx.measureText(text).width + 24;
        ctx.fillStyle = used ? "#f3dfbf" : "#dcefe3";
        ctx.beginPath();
        ctx.roundRect(x, 70, tw, 34, 17);
        ctx.fill();
        ctx.fillStyle = used ? "#7a4e0c" : "#1d5a3b";
        ctx.fillText(text, x + 12, 94);
        x += tw + 10;
      }
    }
    const rows = this.decisions.slice(-7);
    ctx.font = "600 25px sans-serif";
    if (!rows.length) {
      ctx.fillStyle = "#486155";
      ctx.fillText("Belum ada keputusan. Jalankan misi baru.", 28, 160);
    }
    rows.forEach((d, i) => {
      const y = 150 + i * 46;
      const loop = PERINTAH_ULANG.has(d.perintah);
      ctx.fillStyle = loop ? "#b7741a" : d.ke === "selesai" ? "#153e30" : "#286346";
      ctx.fillText(`${d.nomor}.`, 26, y);
      ctx.fillStyle = "#1c2b24";
      const text = `${laporanSingkat(d.laporan)}  →  ${AGENT_SHORT[d.ke] || d.ke}`;
      ctx.fillText(text.slice(0, 44), 70, y);
    });
    tex.needsUpdate = true;
  }

  _showCoordCard(text, bg, border) {
    this.coordCard.sprite.visible = true;
    updateSpeechSprite(this.coordCard, text, bg, "#eef3ed", border);
  }

  _flashPipe(key, seconds = 1.6) {
    const pipe = this.conduits.get(key);
    if (!pipe) return;
    pipe.mat.color.setHex(0xd48f2a);
    pipe.mat.opacity = 0.98;
    this.pipeFlashes.push({ pipe, until: this.clock.elapsedTime + seconds });
  }

  dispatch(toId, label, kind = "maju") {
    const loop = kind === "ulang";
    if (toId === "selesai" || !CREW_POSITIONS[toId]) {
      this.coordDelivering = null;
      this.coordReturnAt = null;
      this.coordTarget.set(COORDINATOR_HOME.x, 0, COORDINATOR_HOME.z);
      this._showCoordCard("Selesai · hasil dikirim", "#153e30", "#4cc380");
      this.coordCardHideAt = this.clock.elapsedTime + 2.4;
      return;
    }
    const stand = standPosition(toId);
    this.coordTarget.set(stand.x, 0, stand.z);
    this.coordDelivering = toId;
    this.coordReturnAt = null;
    this.coordCardHideAt = null;
    this._showCoordCard(label, loop ? "#2e210e" : "#101c17", loop ? "#e0a448" : "#5b8fd6");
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
      new THREE.BoxGeometry(w + 0.04, 0.08, d + 0.04),
      new THREE.MeshStandardMaterial({ color: 0x242927, roughness: 0.6 }),
    );
    cap.position.set(x, h + 0.04, z);
    this.scene.add(cap);
  }

  _addGlassPartition(x, z, w, h, d) {
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: 0xcbe4dc,
        transparent: true,
        opacity: 0.34,
        roughness: 0.15,
        metalness: 0.1,
      }),
    );
    glass.position.set(x, h / 2, z);
    this.scene.add(glass);

    const topFrame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.04, 0.07, d + 0.04),
      new THREE.MeshStandardMaterial({ color: 0x242927, roughness: 0.5 }),
    );
    topFrame.position.set(x, h, z);
    this.scene.add(topFrame);
  }

  _buildCrewStation(id, info) {
    const group = new THREE.Group();
    group.position.set(info.x, 0, info.z);

    // Hitbox
    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.1, 2.3),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.0, 0.2);
    hitbox.userData = { entityId: id, entityType: "crew" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    // Warm Oak Desk
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.25, 0.08, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xc9a87e, roughness: 0.55 }),
    );
    deskTop.position.set(0, 0.74, -0.2);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    group.add(deskTop);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x242927, roughness: 0.65 });
    for (const lx of [-0.98, 0.98]) {
      for (const lz of [-0.62, 0.22]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), legMat);
        leg.position.set(lx, 0.36, lz);
        leg.castShadow = true;
        group.add(leg);
      }
    }

    // Status floor ring
    const ringMat = new THREE.MeshBasicMaterial({ color: STATUS_HEX.idle, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.28, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.02, 0.15);
    group.add(ring);

    // Monitor screen
    const screenData = makeCanvasTexture(384, 200, (ctx, w, h) => {
      ctx.fillStyle = "#101b17";
      ctx.fillRect(0, 0, w, h);
    });
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.72, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1d2421, roughness: 0.4 }),
    );
    frame.position.set(0, 1.18, -0.45);
    frame.castShadow = true;
    group.add(frame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.64),
      new THREE.MeshBasicMaterial({ map: screenData.tex }),
    );
    screen.position.set(0, 1.18, -0.42);
    group.add(screen);

    // Chair + Seated Agent facing North (-z)
    group.add(createChair(0, 0.56, Math.PI));
    const avatar = createCharacter({ shirtColor: info.shirt, seated: true });
    avatar.root.position.set(0, 0, 0.56);
    avatar.root.rotation.y = Math.PI;
    group.add(avatar.root);

    // Nameplate sprite
    const nameplate = makeSpritePill(info.short, "#14221c", "#eef3ed", "#456b58");
    nameplate.sprite.position.set(0, 1.85, 0.56);
    nameplate.sprite.scale.set(1.55, 0.38, 1);
    group.add(nameplate.sprite);

    // Dynamic Speech Bubble (hidden when idle)
    const speechCanvas = makeCanvasTexture(440, 108, () => {});
    const speechMat = new THREE.SpriteMaterial({ map: speechCanvas.tex, transparent: true, depthTest: false });
    const speechSprite = new THREE.Sprite(speechMat);
    speechSprite.position.set(0, 2.38, 0.56);
    speechSprite.scale.set(2.4, 0.58, 1);
    speechSprite.renderOrder = 11;
    speechSprite.visible = false;
    group.add(speechSprite);

    this.scene.add(group);
    this.crewModels[id] = {
      id,
      info,
      group,
      ringMat,
      screenData,
      avatar,
      speech: { sprite: speechSprite, ...speechCanvas },
      status: "idle",
      detail: "Siaga",
    };
    this._redrawCrewScreen(id);
  }

  _buildGatewayRack(id, info) {
    const group = new THREE.Group();
    group.position.set(info.x, 0, info.z);

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 2.1, 1.2),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.set(0, 1.0, 0);
    hitbox.userData = { entityId: id, entityType: "gateway" };
    group.add(hitbox);
    this.interactables.push(hitbox);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.78, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x1f2b26, roughness: 0.42, metalness: 0.35 }),
    );
    body.position.y = 0.89;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const ledMat = new THREE.MeshBasicMaterial({ color: STATUS_HEX.standby });
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.05), ledMat);
    ledBar.position.set(0, 1.62, 0.43);
    group.add(ledBar);

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x111916, roughness: 0.6 });
    for (let y = 0.35; y <= 1.35; y += 0.25) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 0.88), bladeMat);
      blade.position.y = y;
      group.add(blade);
    }

    const labelData = makeCanvasTexture(256, 112, () => {});
    const labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelData.tex, transparent: true, depthTest: false }),
    );
    labelSprite.position.set(0, 2.25, 0);
    labelSprite.scale.set(1.55, 0.66, 1);
    labelSprite.renderOrder = 10;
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
    const addPipe = (key, points, color, radius = 0.036) => {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      const geo = new THREE.TubeGeometry(curve, 24, radius, 8, false);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.68 });
      const mesh = new THREE.Mesh(geo, mat);
      this.scene.add(mesh);
      this.conduits.set(key, { curve, mesh, mat, baseColor: color, baseOpacity: 0.68 });
    };

    // Spokes: Koordinator -> agen (tugas, hijau) and agen -> Koordinator (laporan, biru muda), side by side.
    for (const [id, p] of Object.entries(CREW_POSITIONS)) {
      const dx = p.x - HUB.x;
      const dz = p.z - HUB.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz * 0.16;
      const nz = ux * 0.16;
      const start = [HUB.x + ux * 0.95, HUB.z + uz * 0.95];
      const end = [p.x - ux * 1.05, p.z + 0.15 - uz * 1.05];
      const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
      addPipe(`Koordinator->${id}`, [
        [start[0] + nx, 0.05, start[1] + nz], [mid[0] + nx, 0.22, mid[1] + nz], [end[0] + nx, 0.05, end[1] + nz],
      ], 0x2fa866);
      addPipe(`${id}->Koordinator`, [
        [end[0] - nx, 0.05, end[1] - nz], [mid[0] - nx, 0.22, mid[1] - nz], [start[0] - nx, 0.05, start[1] - nz],
      ], 0x4f9fc4);
    }

    addPipe("Pemetaan_Skill->gw-catalog-csv", [[1.5, 0.04, -3.1], [3.8, 0.04, -3.6], [6.5, 0.08, -4.2]], 0x2a7a52, 0.028);
    addPipe("Pencarian_Kursus_RAG->gw-faiss-bge", [[4.7, 0.04, -3.1], [6.4, 0.04, -3.7], [8.3, 0.08, -3.8]], 0x2a7a52, 0.028);
    addPipe("Pencarian_Kursus_RAG->gw-qwen-llama", [[5.1, 0.04, -3.1], [7.6, 0.04, -3.5], [9.7, 0.08, -3.8]], 0x2a7a52, 0.028);
    addPipe(
      "Validasi_Kursus->gw-catalog-csv",
      [[5.95, 0.04, 2.2], [6.5, 0.04, 0.4], [6.7, 0.04, -2.6], [6.9, 0.08, -3.7]],
      0x2a7a52,
      0.028,
    );
  }

  _redrawCrewScreen(id) {
    const model = this.crewModels[id];
    if (!model) return;
    const { ctx, tex, canvas } = model.screenData;
    const w = canvas.width;
    const h = canvas.height;
    const state = this.agentStates[id] || { status: "idle", detail: "Siaga" };
    const statusMap = {
      idle: { label: "SIAGA", color: "#8fb39f" },
      running: { label: "AKTIF", color: "#4cc380" },
      revising: { label: "REVISI", color: "#e0a448" },
      done: { label: "SELESAI", color: "#4cc380" },
      error: { label: "GALAT", color: "#e26b63" },
      assigned: { label: "DITUGASI", color: "#7fa9e6" },
    };
    const st = statusMap[state.status] || statusMap.idle;

    ctx.fillStyle = "#0e1713";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = st.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = st.color;
    ctx.font = "700 22px sans-serif";
    ctx.fillText(st.label, 22, 42);
    ctx.fillStyle = "#eef3ed";
    ctx.font = "700 26px sans-serif";
    ctx.fillText(model.info.title, 22, 88);
    ctx.fillStyle = "#a5b8ae";
    ctx.font = "500 20px sans-serif";
    ctx.fillText((state.detail || model.info.role).slice(0, 30), 22, 134);
    tex.needsUpdate = true;
  }

  _redrawGatewayLabel(id) {
    const model = this.gatewayModels[id];
    if (!model) return;
    const { ctx, tex, canvas } = model.labelData;
    const w = canvas.width;
    const h = canvas.height;
    const gw = this.gatewayStates[id] || { status: "standby", status_label: "Siap" };
    const color = `#${(STATUS_HEX[gw.status] || STATUS_HEX.standby).toString(16).padStart(6, "0")}`;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(17, 27, 23, 0.94)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#eef3ed";
    ctx.font = "700 26px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(model.info.title, w / 2, 44);
    ctx.fillStyle = color;
    ctx.font = "600 20px 'DM Sans', sans-serif";
    ctx.fillText((gw.status_label || gw.status).slice(0, 18), w / 2, 82);
    tex.needsUpdate = true;
  }

  _redrawRoadmapBoard() {
    const { ctx, tex, canvas } = this.roadmapBoard;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#f7faf8";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#153e30";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = "#153e30";
    ctx.font = "700 26px sans-serif";
    ctx.fillText("Papan Roadmap Belajar", 26, 48);

    if (!this.schedule.length) {
      ctx.fillStyle = "#486155";
      ctx.font = "500 20px sans-serif";
      ctx.fillText("Menunggu hasil Penyusun Roadmap...", 26, 130);
      tex.needsUpdate = true;
      return;
    }

    ctx.fillStyle = "#246e48";
    ctx.font = "600 18px sans-serif";
    ctx.fillText((this.activeCourse?.judul || "Kursus terpilih").slice(0, 44), 26, 82);

    const maxBars = Math.min(this.schedule.length, 6);
    const maxHours = Math.max(1, ...this.schedule.map((wk) => wk.reduce((s, p) => s + p.jam, 0)));
    const barW = Math.floor((w - 72) / maxBars) - 12;
    for (let i = 0; i < maxBars; i += 1) {
      const hours = this.schedule[i].reduce((s, p) => s + p.jam, 0);
      const barH = Math.round((hours / maxHours) * 118);
      const bx = 36 + i * (barW + 12);
      const by = 240 - barH;
      ctx.fillStyle = "#226b46";
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = "#153e30";
      ctx.font = "700 17px sans-serif";
      ctx.fillText(`${hours}j`, bx + 4, by - 8);
      ctx.fillStyle = "#486155";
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
        const st = agentStates[id]?.status || "idle";
        const detail = agentStates[id]?.detail || "Siaga";
        model.status = st;
        model.detail = detail;
        const hex = STATUS_HEX[st] || STATUS_HEX.idle;
        model.ringMat.color.setHex(this.selectedId === id ? 0x153e30 : hex);
        this._redrawCrewScreen(id);

        if (st === "running" || st === "revising" || st === "assigned") {
          model.speech.sprite.visible = true;
          const border = st === "revising" ? "#e0a448" : st === "assigned" ? "#5b8fd6" : "#4cc380";
          updateSpeechSprite(model.speech, detail, st === "revising" ? "#2e210e" : "#101c17", "#eef3ed", border);
        } else {
          model.speech.sprite.visible = false;
        }
      }
      if (this.hub) {
        const hubSt = agentStates.Koordinator?.status || "idle";
        this.hub.ringMat.color.setHex(this.selectedId === "Koordinator" ? 0x153e30 : STATUS_HEX[hubSt] || STATUS_HEX.idle);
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
      const qwenPipe = this.conduits.get("Pencarian_Kursus_RAG->gw-qwen-llama");
      if (qwenPipe) {
        qwenPipe.mat.color.setHex(llmBypassed ? 0x7a8580 : 0x2a7a52);
        qwenPipe.mat.opacity = llmBypassed ? 0.25 : 0.72;
      }
    }

    if (typeof revisionActive === "boolean") this.revisionActive = revisionActive;

    if (activeCourse !== undefined) this.activeCourse = activeCourse;
    if (Array.isArray(schedule)) {
      this.schedule = schedule;
      this._redrawRoadmapBoard();
    }
  }

  spawnPacket(fromId, toId, variant = "flow") {
    if (this.paused) return;
    const conduit = this.conduits.get(`${fromId}->${toId}`);
    if (!conduit) return;
    const color = { revisi: 0xd48f2a, report: 0x6cc4ec, gateway: 0x9fe0b8 }[variant] || 0x2fa866;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(variant === "gateway" ? 0.09 : 0.12, 12, 12),
      new THREE.MeshBasicMaterial({ color }),
    );
    this.scene.add(mesh);
    this.packets.push({ mesh, curve: conduit.curve, progress: 0, speed: variant === "revisi" ? 0.95 : 1.3 });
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
      this.cameraGoal = { theta: 0.3, phi: 0.86, radius: 14.2, target: new THREE.Vector3(4.6, 0.8, 0.2) };
    } else if (preset === "gateways") {
      this.cameraGoal = { theta: 0.55, phi: 0.9, radius: 8.6, target: new THREE.Vector3(8.3, 0.9, -4.1) };
    } else {
      this.cameraGoal = { theta: 0.54, phi: 0.90, radius: 20.6, target: new THREE.Vector3(1.6, 0.5, -0.4) };
    }
  }

  focusEntity(id) {
    const pos = id === "Koordinator" ? HUB : CREW_POSITIONS[id] || GATEWAY_POSITIONS[id];
    if (!pos) return;
    this.cameraGoal = {
      theta: 0.5,
      phi: 0.9,
      radius: 8.2,
      target: new THREE.Vector3(pos.x, 0.85, pos.z),
    };
  }

  _clampWalkable(x, z) {
    return {
      x: THREE.MathUtils.clamp(x, -9.8, 9.8),
      z: THREE.MathUtils.clamp(z, -5.2, 5.2),
    };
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
          this.cameraGoal.target.x = THREE.MathUtils.clamp(this.cameraGoal.target.x - dx * 0.018, -10, 10);
          this.cameraGoal.target.z = THREE.MathUtils.clamp(this.cameraGoal.target.z - dy * 0.018, -7, 7);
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
      this.cameraGoal.radius = THREE.MathUtils.clamp(this.cameraGoal.radius + e.deltaY * 0.012, 7.2, 26);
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
      // CEO walking (keyboard or click-to-walk)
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

      // Coordinator: walk to the assigned desk, hand over the task card, then return to the console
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

      // Console hologram spins while the Koordinator is deciding
      const hubActive = this.agentStates.Koordinator?.status === "running";
      this.hub.holo.rotation.z += delta * (hubActive ? 3.2 : 0.4);
      this.hub.holo.position.y = 1.08 + (hubActive ? Math.sin(elapsed * 6) * 0.04 : 0);

      for (let i = this.pipeFlashes.length - 1; i >= 0; i -= 1) {
        const flash = this.pipeFlashes[i];
        if (elapsed >= flash.until) {
          flash.pipe.mat.color.setHex(flash.pipe.baseColor);
          flash.pipe.mat.opacity = flash.pipe.baseOpacity;
          this.pipeFlashes.splice(i, 1);
        }
      }

      // Seated crew typing animation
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

      // Data packets along conduits
      for (let i = this.packets.length - 1; i >= 0; i -= 1) {
        const pkt = this.packets[i];
        pkt.progress += delta * pkt.speed;
        if (pkt.progress >= 1) {
          this.scene.remove(pkt.mesh);
          pkt.mesh.geometry.dispose();
          pkt.mesh.material.dispose();
          this.packets.splice(i, 1);
          continue;
        }
        pkt.curve.getPointAt(pkt.progress, pkt.mesh.position);
      }
    }

    // Smooth camera interpolation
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
