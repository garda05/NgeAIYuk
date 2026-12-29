import {
  initFieldUnitHeroVideo,
  initHeroCampusCanvas,
} from "/simile-visuals.js?v=20261220h";
import {
  initAmbientMotionObservers,
  initNavraaInteractiveSection,
} from "/navraa-features.js?v=20261220j";

function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function searchText(value) {
  return String(value || "").toLowerCase().replace(/[^\p{L}\p{N}_+#./-]+/gu, " ").trim();
}

function formatRupiahFull(nominal) {
  const n = Math.round(Number(nominal) || 0);
  if (!n) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function formatRupiahShort(nominal) {
  const n = Number(nominal) || 0;
  if (!n) return "Rp 0";
  if (n >= 1_000_000_000) {
    return `Rp ${(n / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  }
  if (n >= 1_000_000) {
    const jt = n / 1_000_000;
    const formatted = jt >= 100 ? Math.round(jt).toString() : jt.toFixed(1).replace(/\.0$/, "").replace(".", ",");
    return `Rp ${formatted} jt`;
  }
  return formatRupiahFull(n);
}

function formatGeneralWorkMode(raw) {
  const text = String(raw || "").trim();
  if (!text) return "Hybrid";
  if (/wfh|remote/i.test(text)) return "WFH Remote";
  if (/wfo|kantor/i.test(text) && !/hybrid/i.test(text)) return "WFO";
  if (/hybrid/i.test(text)) return "Hybrid";
  return text;
}

function formatGeneralLocation(raw) {
  const text = String(raw || "").trim();
  if (!text) return "Indonesia";
  if (/luar negeri|remote global/i.test(text)) return "Remote Global";
  return text.split("/")[0].trim();
}

function formatGeneralSeniority(raw) {
  const text = String(raw || "").trim();
  if (!text) return "Umum";
  if (/junior|entry/i.test(text)) return "Junior";
  if (/mid/i.test(text)) return "Mid";
  if (/lead|principal/i.test(text)) return "Lead";
  if (/senior/i.test(text)) return "Senior";
  return text.split("/")[0].trim();
}

function formatGeneralCompanyScale(raw) {
  const text = String(raw || "").trim();
  if (!text) return "Perusahaan";
  if (/decacorn|unicorn/i.test(text)) return "Unicorn";
  if (/bumn/i.test(text)) return "BUMN";
  if (/fintech|bank digital/i.test(text)) return "FinTech";
  if (/remote global|luar negeri/i.test(text)) return "Remote Global";
  if (/software house|agency/i.test(text)) return "IT Agency";
  if (/early-stage|seed|pre-a/i.test(text)) return "Startup Early";
  if (/growth|series/i.test(text)) return "Startup Growth";
  return text.split("/")[0].trim();
}

function formatGeneralAiAdoption(raw) {
  const text = String(raw || "").trim();
  if (!text) return "Alat Bantu AI: Tidak tercatat";
  return `Alat Bantu AI: ${text}`;
}

function formatGeneralCardTitle(course) {
  const role = String(course?.posisi || "").trim();
  if (!role) return cleanHumanText(course?.judul || "Profil Praktisi");
  const level = course?.senioritas ? ` (${formatGeneralSeniority(course.senioritas)})` : "";
  const scale = course?.skala_perusahaan ? ` · ${formatGeneralCompanyScale(course.skala_perusahaan)}` : "";
  return `${role}${level}${scale}`;
}

function makeProfileDetailButton(course, labelText = null, className = "inline-title-btn", contextData = null) {
  const btn = element("button", labelText || course?.judul || "Lihat Profil", className);
  btn.type = "button";
  btn.title = "Buka rincian lengkap profil praktisi";
  btn.addEventListener("click", () => openSyllabusModal(course, contextData));
  return btn;
}

function cleanHumanText(raw) {
  let out = String(raw || "").trim();
  if (!out) return "";
  out = out.replace(/\u2014/g, ", ");
  out = out.replace(/\[TECH_2026_\d+\]\s*/g, "");
  out = out.replace(/\s*\(TECH_2026_\d+\)/g, "");
  out = out.replace(/Rp\s*(\d{1,3}(?:,\d{3})+)/g, (_m, digits) => `Rp ${digits.replace(/,/g, ".")}`);
  for (let pass = 0; pass < 2; pass += 1) {
    out = out.replace(/(^|[\s(])'([^'\n]{1,220})'(?=[\s).,;:!?]|$)/g, "$1$2");
  }
  out = out.replace(/\.\s+(?=ke\s|untuk\s|dengan\s|agar\s)/g, " ");
  out = out.replace(/\.{2,}/g, ".");
  return out.trim();
}

function cleanStageTopic(raw) {
  const base = String(raw || "").split(".")[0].split("(")[0].trim();
  return cleanHumanText(base || raw);
}

// 1. Pembuka 2-Fase Berurutan (Video Hero Memudar Penuh ke 0 -> Diorama 3D Studio Naik Bersih)
const heroController = initFieldUnitHeroVideo();
const cityController = initHeroCampusCanvas(
  document.querySelector("#campus-city-canvas"),
  null,
);
const ambientMotion = initAmbientMotionObservers();

heroController?.onPauseChange?.((isPaused) => {
  cityController?.setPaused?.(isPaused);
  ambientMotion?.setManualPaused?.(isPaused);
});

const siteHeader = document.querySelector("#site-header");
const darkOpeningSuite = document.querySelector("#dark-opening-suite");
const heroStage = document.querySelector("#hero-stage");
const heroCopy = document.querySelector("#hero-copy");
const heroCityStage = document.querySelector("#hero-city-stage");

let scrollTicking = false;
let currentSpaView = "home";
const SPA_HASH_MAP = {
  "": "home",
  "#": "home",
  "#beranda": "home",
  "#home": "home",
  "#rencana": "rencana",
  "#perencana": "rencana",
  "#tanya-ai": "chat",
  "#asisten-chat": "chat",
  "#chat": "chat",
  "#latihan": "latihan",
  "#latihan-interaktif": "latihan",
  "#karier": "karier",
  "#katalog": "karier",
};
const SPA_VIEW_HASH = {
  home: "#beranda",
  rencana: "#rencana",
  chat: "#tanya-ai",
  latihan: "#latihan",
  karier: "#karier",
};

function setSpaView(view, { updateHash = true, scrollTop = true } = {}) {
  const valid = SPA_VIEW_HASH[view] ? view : "home";
  currentSpaView = valid;
  const viewNodes = document.querySelectorAll("[data-spa-view]");
  for (const node of viewNodes) {
    const active = node.dataset.spaView === valid;
    node.hidden = !active;
    node.classList.remove("is-entering");
    if (active) {
      // Picu animasi masuk halus setiap berpindah tampilan
      void node.offsetWidth;
      node.classList.add("is-entering");
    }
  }
  for (const link of document.querySelectorAll("a[data-view-link]")) {
    if (link.classList.contains("brand")) {
      link.removeAttribute("aria-current");
      continue;
    }
    if (link.dataset.viewLink === valid) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  if (siteHeader) {
    if (valid === "home") {
      siteHeader.dataset.pastHero = String(window.scrollY >= ((darkOpeningSuite || heroStage)?.offsetHeight || 600) - 68);
      siteHeader.dataset.scrolled = String(window.scrollY > 24);
    } else {
      siteHeader.dataset.pastHero = "true";
      siteHeader.dataset.scrolled = "true";
    }
  }
  if (updateHash && window.location.hash !== SPA_VIEW_HASH[valid]) {
    try {
      window.history.pushState({ view: valid }, "", valid === "home" ? "/" : SPA_VIEW_HASH[valid]);
    } catch (_err) {
      window.location.hash = SPA_VIEW_HASH[valid];
    }
  }
  setMobileMenu(false);
  if (scrollTop) {
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  if (valid === "home") {
    requestAnimationFrame(syncScrollChoreography);
  }
  if (valid === "chat") {
    setTimeout(() => document.querySelector("#chat-input")?.focus({ preventScroll: true }), 180);
  }
}

function syncScrollChoreography() {
  scrollTicking = false;
  if (currentSpaView !== "home") {
    if (siteHeader) {
      siteHeader.dataset.pastHero = "true";
      siteHeader.dataset.scrolled = "true";
    }
    return;
  }
  const y = window.scrollY;
  const vh = Math.max(1, window.innerHeight);
  if (siteHeader) {
    siteHeader.dataset.scrolled = String(y > 24);
  }
  if (!heroStage) return;

  const darkAnchor = darkOpeningSuite || heroStage;
  const darkBottom = darkAnchor.offsetTop + darkAnchor.offsetHeight;
  if (siteHeader) {
    siteHeader.dataset.pastHero = String(y >= darkBottom - 68);
  }

  const heroH = Math.max(1, heroStage.offsetHeight);
  const pHero = Math.min(1, Math.max(0, y / (heroH * 0.86)));
  const copyOp = Math.max(0, 1 - pHero * 1.12);
  const videoOp = Math.max(0.18, 1 - pHero * 0.82);

  heroStage.style.setProperty("--copy-op", copyOp.toFixed(4));
  heroStage.style.setProperty("--video-op", videoOp.toFixed(4));
  if (heroCopy) heroCopy.style.pointerEvents = copyOp < 0.15 ? "none" : "auto";

  if (heroCityStage) {
    const rect = heroCityStage.getBoundingClientRect();
    const dioramaP = Math.min(1, Math.max(0, (vh * 0.96 - rect.top) / (vh * 0.62)));
    heroCityStage.style.setProperty("--diorama-p", dioramaP.toFixed(4));
  }
}

for (const elLink of document.querySelectorAll("[data-view-link]")) {
  elLink.addEventListener("click", (event) => {
    event.preventDefault();
    const targetView = elLink.dataset.viewLink || "home";
    setSpaView(targetView);
  });
}

window.addEventListener("popstate", () => {
  const next = SPA_HASH_MAP[window.location.hash.toLowerCase()] || "home";
  setSpaView(next, { updateHash: false, scrollTop: true });
});
window.addEventListener("hashchange", () => {
  const next = SPA_HASH_MAP[window.location.hash.toLowerCase()] || "home";
  setSpaView(next, { updateHash: false, scrollTop: true });
});

window.addEventListener("scroll", () => {
  if (!scrollTicking) {
    scrollTicking = true;
    requestAnimationFrame(syncScrollChoreography);
  }
}, { passive: true });
window.addEventListener("resize", syncScrollChoreography);
syncScrollChoreography();

// 2. Navigasi Seluler
const mobileToggle = document.querySelector("#mobile-menu-toggle");
const mobileSheet = document.querySelector("#mobile-nav-sheet");

function setMobileMenu(open) {
  if (!mobileToggle || !mobileSheet) return;
  mobileSheet.hidden = !open;
  mobileToggle.setAttribute("aria-expanded", String(open));
}

mobileToggle?.addEventListener("click", () => setMobileMenu(mobileSheet.hidden));
for (const link of mobileSheet?.querySelectorAll("a") || []) {
  link.addEventListener("click", () => setMobileMenu(false));
}

// 3. Komposer Perencana Strategi Karier & Skill
const form = document.querySelector("#profile-form");
const sampleBtn = document.querySelector("#isi-contoh");
const submitBtn = document.querySelector("#submit-profile");
const errorMessage = document.querySelector("#form-error");
const announcement = document.querySelector("#pengumuman");
const statusLabel = document.querySelector("#result-label");
const resultSubcopy = document.querySelector("#result-subcopy");
const emptyState = document.querySelector("#empty-state");
const noPlan = document.querySelector("#no-plan");
const noPlanMarket = document.querySelector("#no-plan-market");
const noPlanActions = document.querySelector("#no-plan-actions");
const resultsFlow = document.querySelector("#result-content");
const skillOptions = document.querySelector("#skill-options");
const targetHint = document.querySelector("#target-hint");
const totalBudgetReadout = document.querySelector("#total-budget-readout");

const spotlightHost = document.querySelector("#plan-spotlight-host");
const kpiHost = document.querySelector("#plan-kpi-host");
const contextHost = document.querySelector("#plan-context-host");
const contextBand = document.querySelector("#plan-context-band");
const marketLadderHost = document.querySelector("#plan-market-ladder-host");
const calendarToggleBtn = document.querySelector("#act-toggle-calendar");
const calendarDrawer = document.querySelector("#wb-calendar-drawer");
const calendarHost = document.querySelector("#wb-calendar-host");
const proofTabButtons = Array.from(document.querySelectorAll("[data-wb-tab]"));
const proofTabPanels = Array.from(document.querySelectorAll("[data-wb-panel]"));
const caseTitleEl = document.querySelector("#band-01-case-title");
const caseDescEl = document.querySelector("#band-01-case-desc");
const planModeTag = document.querySelector("#plan-mode-tag");
const scheduleHost = document.querySelector("#plan-schedule-host");
const alternativesHost = document.querySelector("#plan-alternatives-host");

let hasResult = false;
let working = false;
let skillCatalog = [];
let roleCatalog = [];
const targets = { skill: "", karier: "" };
let activePreference = form?.elements.preferensi?.value || "karier";
let currentPlanResult = null;
let openActivePlanWeek = null;
let navraaInteractive = null;
let chatSessionId = "";
let chatBusy = false;

function updateBudgetReadout() {
  if (!form || !totalBudgetReadout) return;
  const jam = Math.max(1, Number(form.elements.jam.value) || 4);
  const minggu = Math.max(1, Number(form.elements.minggu.value) || 5);
  totalBudgetReadout.textContent = `= ${jam * minggu} jam`;
  navraaInteractive?.syncWeeklyBudget?.(jam);
}

form?.elements.jam?.addEventListener("input", updateBudgetReadout);
form?.elements.minggu?.addEventListener("input", updateBudgetReadout);
updateBudgetReadout();

function targetNames(option) {
  return [option.skill ?? option.peran, option.label, ...(option.alias || [])].map(searchText);
}

function relatedTargets(catalog, query) {
  return catalog.filter((item) => [...(item.kata_kunci || []), ...targetNames(item)].some(
    (word) => word.length > 1 && ` ${query} `.includes(` ${word} `),
  ));
}

function chooseTarget(option, preference) {
  if (activePreference !== preference) {
    form.elements.preferensi.value = preference;
    updatePreference();
  }
  form.elements.target.value = option.label;
  renderTargetGuide();
  form.elements.target.focus();
}

function renderTargetGuide() {
  if (!skillOptions || !targetHint || !form) return;
  skillOptions.replaceChildren();
  skillOptions.hidden = true;
  const preference = activePreference;
  const career = preference === "karier";
  const catalog = career ? roleCatalog : skillCatalog;
  const kind = career ? "profesi karier" : "skill teknis";

  if (!catalog.length) {
    targetHint.textContent = career
      ? "Ketik karier tujuanmu, misalnya UI/UX Designer, Data Scientist, atau Backend."
      : "Ketik skill tujuanmu, misalnya SQL, Python, Figma System, atau Typescript.";
    return;
  }

  const query = searchText(form.elements.target.value);
  const exact = catalog.find((item) => targetNames(item).includes(query));
  if (exact) {
    const payHint = exact.median_gaji_awal_idr
      ? `, median gaji awal ${formatRupiahShort(exact.median_gaji_awal_idr)}/bln`
      : (exact.median_gaji_idr ? `, median gaji praktisi ${formatRupiahShort(exact.median_gaji_idr)}/bln` : "");
    targetHint.textContent = career
      ? `${exact.kursus} profil praktisi tersedia untuk ${exact.label}${payHint}.`
      : `${exact.kursus} profil praktisi memakai ${exact.label} (persiapan mulai ${exact.jam_minimum} jam${payHint}).`;
    return;
  }

  if (!query) {
    targetHint.textContent = career
      ? "Pilih salah satu karier populer di bawah atau ketik profesi tujuanmu."
      : "Pilih salah satu skill populer di bawah atau mulai mengetik.";
    return;
  }

  const matching = catalog.filter((item) => targetNames(item).some((name) => name.includes(query)));
  const related = relatedTargets(catalog, query);
  const options = matching.length ? matching : related;

  if (options.length) {
    targetHint.textContent = `Saran ${kind} di data survei Indonesia:`;
    for (const option of options.slice(0, 5)) {
      const row = element("li");
      const btn = element("button");
      btn.type = "button";
      const subText = option.median_gaji_awal_idr
        ? `${formatRupiahShort(option.median_gaji_awal_idr)}/bln`
        : `mulai ${option.jam_minimum} jam`;
      btn.append(
        element("strong", option.label),
        element("span", subText),
      );
      btn.addEventListener("click", () => chooseTarget(option, preference));
      row.append(btn);
      skillOptions.append(row);
    }
    skillOptions.hidden = false;
  } else {
    targetHint.textContent = "Klik Susun Strategi untuk memeriksa ketersediaan topik ini di data survei.";
  }
}

function updatePreference() {
  if (!form) return;
  const selected = form.elements.preferensi.value;
  targets[activePreference] = form.elements.target.value;
  activePreference = selected;
  form.elements.target.value = targets[selected];
  const career = selected === "karier";
  document.querySelector("#target-label").textContent = career
    ? "Profesi karier yang ingin kamu capai"
    : "Skill atau tool teknis yang ingin kamu kuasai";
  form.elements.target.placeholder = career
    ? "Ketik karier, misalnya UI/UX Designer, Data Scientist, atau Backend..."
    : "Ketik skill, misalnya SQL, Python, Figma System, atau Typescript...";
  const knownWrap = document.querySelector("#known-skills");
  if (knownWrap) knownWrap.hidden = !career;
  form.elements.skill.disabled = !career;
  renderTargetGuide();
}

for (const choice of form?.querySelectorAll('[name="preferensi"]') || []) {
  choice.addEventListener("change", updatePreference);
}
updatePreference();
form?.elements.target?.addEventListener("input", renderTargetGuide);

for (const [route, save] of [
  ["/api/skill", (items) => { skillCatalog = items; }],
  ["/api/peran", (items) => { roleCatalog = items; }],
]) {
  fetch(route)
    .then((res) => (res.ok ? res.json() : []))
    .then((items) => {
      save(items);
      renderTargetGuide();
    })
    .catch(() => renderTargetGuide());
}

fetch("/api/model")
  .then((res) => (res.ok ? res.json() : null))
  .then((info) => {
    if (!info) return;
    heroController?.setDefaultSub("Navigator Karier, Gaji & Skill Teknologi Indonesia");
  })
  .catch(() => {});

function applyProfileToSimulator(payload, autoRun = false) {
  if (!form) return;
  if (activePreference !== payload.preferensi) {
    form.elements.preferensi.value = payload.preferensi;
    updatePreference();
  }
  form.elements.target.value = payload.target;
  targets[payload.preferensi] = payload.target;
  if (payload.preferensi === "karier") {
    form.elements.skill.value = payload.skill ?? "";
  }
  form.elements.jam.value = String(payload.jam ?? 4);
  form.elements.minggu.value = String(payload.minggu ?? 5);
  form.elements.pertanyaan.value = payload.pertanyaan ?? "";
  updateBudgetReadout();
  renderTargetGuide();

  setSpaView("rencana", { scrollTop: true });
  if (autoRun) {
    submitPlan();
  } else {
    form.elements.target.focus({ preventScroll: true });
  }
}

function parseGoalSpec(spec) {
  const [preferensi, target, skill, jam, minggu] = String(spec || "").split("|");
  return {
    preferensi: preferensi === "karier" ? "karier" : "skill",
    target: target || "UI/UX Designer",
    skill: skill ?? "",
    jam: Number(jam) || 4,
    minggu: Number(minggu) || 5,
    pertanyaan: preferensi === "karier"
      ? `Profil praktisi mana yang paling relevan untuk mulai menembus karier ${target} di Indonesia?`
      : `Bagaimana standar gaji dan penggunaan ${target} pada profesi digital di Indonesia?`,
  };
}

for (const starterBtn of document.querySelectorAll("[data-starter], [data-hero-goal]")) {
  starterBtn.addEventListener("click", () => {
    const raw = starterBtn.dataset.starter || starterBtn.dataset.heroGoal;
    applyProfileToSimulator(parseGoalSpec(raw), true);
  });
}

sampleBtn?.addEventListener("click", () => {
  const career = activePreference === "karier";
  form.elements.target.value = career ? "UI/UX Designer" : "SQL";
  form.elements.skill.value = career ? "CSS3" : "";
  form.elements.jam.value = "4";
  form.elements.minggu.value = career ? "4" : "5";
  form.elements.pertanyaan.value = career
    ? "Utamakan profil Junior / Entry-Level dengan adopsi AI aktif di Indonesia."
    : "Profil praktisi mana yang memakai SQL untuk analisis data di Indonesia?";
  updateBudgetReadout();
  renderTargetGuide();
  errorMessage.hidden = true;
  announcement.textContent = `Contoh ${form.elements.target.value} telah diisi.`;
});

// 4. Dialog Simulasi Cepat (#sim-modal)
const simModal = document.querySelector("#sim-modal");
const modalForm = document.querySelector("#modal-sim-form");
const modalTarget = document.querySelector("#modal-target");
const modalKnownWrap = document.querySelector("#modal-known-wrap");
const modalSkill = document.querySelector("#modal-skill");
const modalJam = document.querySelector("#modal-jam");
const modalMinggu = document.querySelector("#modal-minggu");
const modalPertanyaan = document.querySelector("#modal-pertanyaan");
let modalPref = "karier";

function setModalPref(pref) {
  modalPref = pref;
  for (const btn of simModal?.querySelectorAll("[data-modal-pref]") || []) {
    btn.setAttribute("aria-pressed", String(btn.dataset.modalPref === pref));
  }
  const isCareer = pref === "karier";
  const labelEl = document.querySelector("#modal-target-sr");
  if (labelEl) labelEl.textContent = isCareer ? "Profesi karier tujuan" : "Skill teknis yang ingin dikuasai";
  if (modalTarget) {
    modalTarget.placeholder = isCareer
      ? "Contoh: UI/UX Designer atau Data Scientist"
      : "Contoh: SQL, Python, atau Figma System";
  }
  if (modalKnownWrap) modalKnownWrap.hidden = !isCareer;
}

function openSimModal() {
  setMobileMenu(false);
  if (simModal && !simModal.open) {
    simModal.showModal();
    modalTarget?.focus();
  }
}

document.querySelector("#nav-open-sim")?.addEventListener("click", openSimModal);
document.querySelector("#mobile-open-sim")?.addEventListener("click", openSimModal);
document.querySelector("#footer-open-sim")?.addEventListener("click", openSimModal);
document.querySelector("#sim-modal-close")?.addEventListener("click", () => simModal?.close());
simModal?.addEventListener("click", (e) => {
  if (e.target === simModal) simModal.close();
});

for (const btn of simModal?.querySelectorAll("[data-modal-pref]") || []) {
  btn.addEventListener("click", () => setModalPref(btn.dataset.modalPref));
}

for (const qbtn of simModal?.querySelectorAll("[data-quick]") || []) {
  qbtn.addEventListener("click", () => {
    if (qbtn.dataset.quick === "uiux") {
      setModalPref("karier");
      modalTarget.value = "UI/UX Designer";
      modalSkill.value = "CSS3";
      modalJam.value = "4";
      modalMinggu.value = "4";
      modalPertanyaan.value = "Utamakan profil Junior / Entry-Level di Indonesia.";
    } else {
      setModalPref("skill");
      modalTarget.value = "SQL";
      modalJam.value = "4";
      modalMinggu.value = "5";
      modalPertanyaan.value = "Profil praktisi mana yang memakai SQL di Indonesia?";
    }
  });
}

modalForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!modalTarget?.value.trim()) {
    modalTarget?.focus();
    return;
  }
  simModal?.close();
  applyProfileToSimulator({
    preferensi: modalPref,
    target: modalTarget.value.trim(),
    skill: modalSkill.value,
    jam: Number(modalJam.value) || 4,
    minggu: Number(modalMinggu.value) || 5,
    pertanyaan: modalPertanyaan.value.trim(),
  }, true);
});

function setCalendarDrawerOpen(open) {
  if (!calendarDrawer || !calendarToggleBtn) return;
  calendarDrawer.hidden = !open;
  calendarToggleBtn.setAttribute("aria-expanded", String(open));
}

calendarToggleBtn?.addEventListener("click", () => {
  setCalendarDrawerOpen(Boolean(calendarDrawer?.hidden));
});

function activateProofTab(tabKey, moveFocus = false) {
  for (const btn of proofTabButtons) {
    const active = btn.dataset.wbTab === tabKey;
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && moveFocus) btn.focus();
  }
  for (const panel of proofTabPanels) {
    panel.hidden = panel.dataset.wbPanel !== tabKey;
  }
}

proofTabButtons.forEach((btn, idx) => {
  btn.addEventListener("click", () => activateProofTab(btn.dataset.wbTab, false));
  btn.addEventListener("keydown", (ev) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(ev.key)) return;
    ev.preventDefault();
    let nextIdx = idx;
    if (ev.key === "ArrowRight") nextIdx = (idx + 1) % proofTabButtons.length;
    else if (ev.key === "ArrowLeft") nextIdx = (idx - 1 + proofTabButtons.length) % proofTabButtons.length;
    else if (ev.key === "Home") nextIdx = 0;
    else if (ev.key === "End") nextIdx = proofTabButtons.length - 1;
    const targetBtn = proofTabButtons[nextIdx];
    if (targetBtn) activateProofTab(targetBtn.dataset.wbTab, true);
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (mobileSheet && !mobileSheet.hidden) setMobileMenu(false);
    if (calendarDrawer && !calendarDrawer.hidden) {
      setCalendarDrawerOpen(false);
      calendarToggleBtn?.focus();
    }
  }
});

// 5. Penyimpanan Progres Tahapan Mingguan & Ekspor (.ics / Catatan Teks)
const STORAGE_PROGRESS_KEY = "ngeai_career_stage_progress_v4";
const STORAGE_STEP_CHECKS_KEY = "ngeai_stage_step_checks_v1";
const STORAGE_STARTDATE_KEY = "ngeai_start_date_v1";

function translateCourseLevel(lvl, senioritas = "") {
  if (senioritas) return senioritas;
  const map = {
    Beginner: "Junior / Entry-Level",
    Intermediate: "Mid-Level",
    Advanced: "Senior / Lead",
  };
  return map[lvl] || lvl || "Semua jenjang";
}

function formatSkillDisplay(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^ui\s*\/?\s*ux$/i.test(s)) return "UI/UX Designer";
  const exactMap = {
    sql: "SQL",
    css3: "CSS3",
    "php/laravel": "PHP/Laravel",
    "api openapi specs": "API OpenAPI Specs",
    "notion / jira framework": "Notion / JIRA Framework",
    "bash / terraform": "Bash / Terraform",
    "c++": "C++",
    "c#": "C#",
  };
  const lowFull = s.toLowerCase();
  if (exactMap[lowFull]) return exactMap[lowFull];
  return s;
}

function loadJSONStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_err) {
    return fallback;
  }
}

function saveJSONStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (_err) {
    // Abaikan bila kuota penyimpanan lokal penuh
  }
}

function defaultNextMondayISO() {
  const saved = localStorage.getItem(STORAGE_STARTDATE_KEY);
  if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) return saved;
  const now = new Date();
  const day = now.getDay();
  const add = day === 1 ? 0 : ((8 - day) % 7) || 7;
  now.setDate(now.getDate() + add);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function planProgressKey(data) {
  const pref = data.profil?.preferensi || "karier";
  const tgt = searchText(data.peran_resmi || data.profil?.target || "target");
  const c = data.kursus?.[0]?.url || "none";
  return `${pref}|${tgt}|${c}|${data.profil.jam}x${data.profil.minggu}`;
}

function stripLeadingListMarker(raw) {
  return cleanHumanText(raw)
    .replace(/^\s*(?:(?:langkah|tahap|poin)\s*\d+\s*[:.)-]|\d+\s*[.)]|[-•*])\s*/i, "")
    .trim();
}

function createCheckmarkSvg() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M3.5 8.3L6.6 11.4L12.6 4.8");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2.1");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function buildHumanPractitionerTakeaways(course, contextData = null) {
  if (!course) return [];
  const pasar = contextData?.analisis_gaji || {};
  const items = [];

  const expYears = Number(course.pengalaman_tahun) || 0;
  const expText = expYears > 0 ? `${expYears} tahun pengalaman` : "pengalaman tingkat awal";
  const annualPart = course.kompensasi_tahunan_idr
    ? ` (setara ${formatRupiahShort(course.kompensasi_tahunan_idr)}/tahun)`
    : "";
  let marketCompare = "";
  if (pasar.median_gaji_junior_idr && course.senioritas === "Junior / Entry-Level") {
    marketCompare = `, dibandingkan median awal pasar ${formatRupiahShort(pasar.median_gaji_junior_idr)}/bulan`;
  } else if (pasar.median_gaji_bulanan_idr) {
    marketCompare = `, dengan median pasar lintas jenjang di ${formatRupiahShort(pasar.median_gaji_bulanan_idr)}/bulan`;
  }
  items.push(
    `Pada jenjang ${course.senioritas || "Praktisi"} (${expText}) di ${course.skala_perusahaan || "perusahaan teknologi"}, gaji pokok tercatat ${formatRupiahFull(course.gaji_bulanan_idr)}/bulan${annualPart}${marketCompare}.`,
  );

  const aiHabit = String(course.adopsi_ai || "terukur").toLowerCase();
  items.push(
    `Pekerjaan sehari-hari bertumpu pada ${course.tool_utama || "keahlian teknis utama"} dengan sistem kerja ${course.model_kerja || "Hybrid"} di ${course.lokasi || "Indonesia"}, disertai pemakaian AI pada intensitas ${aiHabit}.`,
  );

  const searchMonths = course.durasi_cari_kerja_bulan !== undefined
    ? `${String(course.durasi_cari_kerja_bulan).replace(".", ",")} bulan`
    : "beberapa bulan";
  const winterStatus = cleanHumanText(course.dampak_tech_winter || "Stabil");
  const satPart = course.skor_kepuasan ? ` dan tingkat kepuasan kerja ${course.skor_kepuasan}/5` : "";
  items.push(
    `Proses mendapatkan posisi ini memakan waktu sekitar ${searchMonths}, dengan kondisi tim ${winterStatus.toLowerCase()}${satPart}.`,
  );

  return items;
}

function buildStagesForCourse(course, data) {
  if (Array.isArray(data.tahapan_strategi) && data.tahapan_strategi.length) {
    return data.tahapan_strategi;
  }
  const pasar = data.analisis_gaji || {};
  const dampak = data.analisis_ai || {};
  const topSkala = (pasar.top_skala_perusahaan || []).slice(0, 2).map((s) => s.skala_perusahaan).join(", ") || course.skala_perusahaan;
  const topKota = (pasar.top_lokasi || []).slice(0, 2).map((l) => l.lokasi).join(", ") || course.lokasi;
  return [
    {
      tahap: 1,
      judul: `Fondasi Teknis ${course.tool_utama} untuk ${course.posisi}`,
      fokus: `Kuasai penggunaan praktis ${course.tool_utama} sesuai standar jenjang ${course.senioritas} di Indonesia.`,
    },
    {
      tahap: 2,
      judul: `Integrasi Workflow AI (${dampak.persen_adopsi_ai_aktif || 80}% Praktisi Aktif Memakai AI)`,
      fokus: `Biasakan memakai alat bantu AI secara terukur (pola '${course.adopsi_ai}') untuk meningkatkan kecepatan kerja dan nilai premi AI (${course.premi_ai}).`,
    },
    {
      tahap: 3,
      judul: `Studi Kasus Portofolio Berstandar ${course.skala_perusahaan}`,
      fokus: `Bangun 1 proyek portofolio nyata menggunakan ${course.tool_utama} yang menjawab kebutuhan bisnis di sektor ${topSkala}.`,
    },
    {
      tahap: 4,
      judul: `Persiapan Melamar & Negosiasi Gaji (~${pasar.rata_pencarian_kerja_bulan ?? course.durasi_cari_kerja_bulan} Bulan)`,
      fokus: `Targetkan posisi ${course.posisi} (${course.model_kerja}) di ${topKota} dengan acuan gaji awal ${formatRupiahFull(pasar.median_gaji_junior_idr || course.gaji_bulanan_idr)}/bulan.`,
    },
  ];
}

function buildWeeklySchedule(course, jamPerMinggu, stages) {
  const jadwal = [];
  let ruang = 0;
  let sisa = Math.max(1, Number(course.jam) || 12);
  const totalWeeksEst = Math.max(1, Math.ceil(sisa / jamPerMinggu));
  while (sisa > 0) {
    if (ruang === 0) {
      jadwal.push([]);
      ruang = jamPerMinggu;
    }
    const alokasi = Math.min(ruang, sisa);
    const stageIdx = Math.min(stages.length - 1, Math.floor(((jadwal.length - 1) * stages.length) / totalWeeksEst));
    jadwal[jadwal.length - 1].push({
      kursus: stages[stageIdx].judul,
      fokus: stages[stageIdx].fokus,
      jam: alokasi,
    });
    ruang -= alokasi;
    sisa -= alokasi;
  }
  return jadwal;
}

function computeFlexibleWeeklyPlan(data, startIso) {
  const [y0, m0, d0] = startIso.split("-").map(Number);
  const totalCourseHours = Math.max(1, Number(data.total_jam) || 1);
  const course = data.kursus?.[0];
  const stages = course ? buildStagesForCourse(course, data) : [];
  const rawSchedule = data.jadwal || [];
  const weeks = [];
  let cumulativeEnd = 0;

  rawSchedule.forEach((parts, wIdx) => {
    const weekHours = parts.reduce((sum, pt) => sum + pt.jam, 0);
    const cumulativeStart = cumulativeEnd + 1;
    cumulativeEnd += weekHours;
    const pct = Math.min(100, Math.round((cumulativeEnd / totalCourseHours) * 100));
    const wStart = new Date(y0, m0 - 1, d0 + wIdx * 7);
    const wEnd = new Date(y0, m0 - 1, d0 + wIdx * 7 + 6);
    const stageIdx = stages.length
      ? Math.min(stages.length - 1, Math.floor((wIdx * stages.length) / Math.max(1, rawSchedule.length)))
      : 0;
    const matchedStage = stages[stageIdx];
    const headline = parts[0]?.kursus || matchedStage?.judul || `Tahap Persiapan Minggu ${wIdx + 1}`;
    const detail = parts[0]?.fokus || matchedStage?.fokus || "";

    weeks.push({
      weekIndex: wIdx,
      weekNumber: wIdx + 1,
      weekHours,
      cumulativeStart,
      cumulativeEnd,
      pct,
      wStart,
      wEnd,
      weekHeadline: headline,
      weekDetail: detail,
    });
  });

  const lastWeek = weeks[weeks.length - 1];
  const finishDate = lastWeek ? lastWeek.wEnd : new Date(y0, m0 - 1, d0 + 6);
  return { weeks, finishDate };
}

function buildGoogleCalendarFlexibleWeeklyUrl(data, flexPlan) {
  const c = data.kursus?.[0];
  const firstWeek = flexPlan.weeks[0];
  if (!firstWeek) return "https://calendar.google.com/calendar/r";

  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtAllDay = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  const nextDay = new Date(firstWeek.wStart.getFullYear(), firstWeek.wStart.getMonth(), firstWeek.wStart.getDate() + 1);

  const title = `Target Mingguan NgeAI Yuk: ${data.profil.jam} jam persiapan ${formatSkillDisplay(data.profil.target)}`;
  const detailLines = [
    "Bebas dicicil hari dan jam kapan saja minggu ini sesuai waktu senggangmu.",
    c ? `Profil Acuan: ${c.posisi} di ${c.skala_perusahaan} (Tool: ${c.tool_utama}, Gaji acuan ${formatRupiahFull(c.gaji_bulanan_idr)}/bln)` : "",
    "",
    "Tahapan persiapan per minggu:",
    ...flexPlan.weeks.map((w) => `- Minggu ${w.weekNumber} (${w.weekHours} jam): ${w.weekHeadline} (${w.pct}% selesai)`),
  ].filter(Boolean).join("\n");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${fmtAllDay(firstWeek.wStart)}/${fmtAllDay(nextDay)}`,
    details: detailLines,
    recur: `RRULE:FREQ=WEEKLY;COUNT=${flexPlan.weeks.length}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadBlob(filename, mimeType, textContent) {
  const blob = new Blob([textContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatPlanICS(data) {
  const startIso = defaultNextMondayISO();
  const flexPlan = computeFlexibleWeeklyPlan(data, startIso);
  const c = data.kursus?.[0];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtDate = (dt) => `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}`;

  const events = flexPlan.weeks.map((wk) => {
    const nextDay = new Date(wk.wStart.getFullYear(), wk.wStart.getMonth(), wk.wStart.getDate() + 1);
    const summary = `Minggu ${wk.weekNumber}: ${wk.weekHeadline} (${wk.weekHours} jam)`;
    const topicText = wk.weekDetail ? `Fokus praktik: ${wk.weekDetail}\n` : "";
    const desc = `Bebas dicicil hari dan jam kapan saja minggu ini.\n${c ? `Acuan Praktisi: ${c.posisi} di ${c.skala_perusahaan}\n` : ""}${topicText}Capaian kumulatif: ${wk.cumulativeEnd} dari ${data.total_jam} jam (${wk.pct}%).`;
    return [
      "BEGIN:VEVENT",
      `UID:ngeai-${Date.now()}-w${wk.weekNumber}@local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${fmtDate(wk.wStart)}`,
      `DTEND;VALUE=DATE:${fmtDate(nextDay)}`,
      `SUMMARY:${esc(summary)}`,
      `DESCRIPTION:${esc(desc)}`,
      "END:VEVENT",
    ].join("\r\n");
  });

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NgeAI Yuk//Navigator Karier Indonesia//ID",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}

function formatHumanChecklistNote(data) {
  const startIso = defaultNextMondayISO();
  const flexPlan = computeFlexibleWeeklyPlan(data, startIso);
  const c = data.kursus?.[0];
  const pasar = data.analisis_gaji || {};
  const dampak = data.analisis_ai || {};
  const fmtFull = (d) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const fmtShort = (d) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });

  const lines = [
    `LAPORAN STRATEGI KARIER & GAJI INDONESIA: ${formatSkillDisplay(data.profil.target).toUpperCase()}`,
    pasar.median_gaji_junior_idr
      ? `Standar Gaji Awal (Junior): ${formatRupiahFull(pasar.median_gaji_junior_idr)}/bln | Median Pasar: ${formatRupiahFull(pasar.median_gaji_bulanan_idr)}/bln (${pasar.jumlah_sampel} profil praktisi)`
      : "",
    dampak.persen_adopsi_ai_aktif !== undefined
      ? `Adopsi AI Aktif di Indonesia: ${dampak.persen_adopsi_ai_aktif}% | Indeks Premi AI: ${dampak.rata_premi_keahlian_ai} | Kepuasan: ${dampak.rata_kepuasan_karir}/5`
      : "",
    c
      ? `Profil Acuan: ${c.posisi} di ${c.skala_perusahaan} | Tool Utama: ${c.tool_utama} | ${c.lokasi} (${c.model_kerja}) | Gaji: ${formatRupiahFull(c.gaji_bulanan_idr)}/bln`
      : "",
    c?.ulasan ? `Kutipan Praktisi: "${cleanHumanText(c.ulasan)}"` : "",
    `Target Selesai Persiapan: ${fmtFull(flexPlan.finishDate)} (Kuota fleksibel maks. ${data.profil.jam} jam/minggu)`,
    "",
    "TAHAPAN PERSIAPAN MINGGUAN (HARI & JAM BEBAS):",
    ...flexPlan.weeks.map((w) => (
      `[ ] Minggu ${String(w.weekNumber).padStart(2, "0")} (${fmtShort(w.wStart)} - ${fmtShort(w.wEnd)}, kuota ${w.weekHours} jam): ${w.weekHeadline} (${w.pct}% selesai)`
    )),
  ].filter(Boolean);

  if (Array.isArray(pasar.tangga_senioritas) && pasar.tangga_senioritas.length) {
    lines.push(
      "",
      "TANGGA KENAIKAN GAJI PER JENJANG DI INDONESIA:",
      ...pasar.tangga_senioritas.map((t) => `- ${t.senioritas}: Median ${formatRupiahFull(t.median_gaji_bulanan_idr)}/bln (Tool dominan: ${t.tools_dominan.join(", ")})`),
    );
  }
  return lines.join("\n");
}

// 6. Modal Rincian Lengkap Baris CSV (#syllabus-modal)
const syllabusModal = document.querySelector("#syllabus-modal");
const syllabusModalMeta = document.querySelector("#syllabus-modal-meta");
const syllabusModalTitle = document.querySelector("#syllabus-modal-title");
const syllabusModalBody = document.querySelector("#syllabus-modal-body");
const syllabusModalActions = document.querySelector("#syllabus-modal-actions");
const syllabusModalClose = document.querySelector("#syllabus-modal-close");

function closeSyllabusModal() {
  if (syllabusModal?.open) syllabusModal.close();
}

syllabusModalClose?.addEventListener("click", closeSyllabusModal);
syllabusModal?.addEventListener("click", (e) => {
  if (e.target === syllabusModal) closeSyllabusModal();
});

function openSyllabusModal(course, contextData = null) {
  if (!syllabusModal || !course || !syllabusModalBody || !syllabusModalActions) return;

  if (syllabusModalMeta) {
    syllabusModalMeta.textContent = `${course.senioritas || "Praktisi"} · ${course.lokasi || "Indonesia"} · ${course.model_kerja || "Hybrid"}`;
  }
  if (syllabusModalTitle) {
    syllabusModalTitle.textContent = course.posisi && course.skala_perusahaan
      ? `${course.posisi} · ${course.skala_perusahaan}`
      : course.judul;
  }

  syllabusModalBody.replaceChildren();

  const metaStrip = element("div", "", "syllabus-meta-strip");
  for (const [lbl, val] of [
    ["Gaji Pokok Bulanan", `${formatRupiahFull(course.gaji_bulanan_idr)}/bln`],
    ["Kompensasi Tahunan", `${formatRupiahShort(course.kompensasi_tahunan_idr)}/thn`],
    ["Tool / Skill Utama", course.tool_utama || (course.skill || [])[0] || "-"],
    ["Pengalaman Kerja", `${course.pengalaman_tahun ?? 0} tahun (${course.senioritas || translateCourseLevel(course.level)})`],
    ["Adopsi & Premi AI", `${course.adopsi_ai || "-"} (Premi ${course.premi_ai ?? "-"})`],
    ["Waktu Dapat Kerja", `${course.durasi_cari_kerja_bulan ?? 0} bulan`],
    ["Kepuasan & Stres", `Puas ${course.skor_kepuasan ?? "-"}/5 · Stres ${course.skor_stres ?? "-"}/5`],
    ["Dampak Tech Winter", course.dampak_tech_winter || "Stabil"],
  ]) {
    const cell = element("div", "", "syllabus-meta-cell");
    cell.append(element("span", lbl), element("strong", val));
    metaStrip.append(cell);
  }
  syllabusModalBody.append(metaStrip);

  if (course.ulasan) {
    const quoteBox = element("div", "", "csv-quote-box");
    quoteBox.append(
      element("span", `Catatan Pengalaman Kerja Praktisi (${course.posisi} di ${course.skala_perusahaan})`, "csv-quote-head"),
      element("p", `"${cleanHumanText(course.ulasan)}"`, "csv-quote-text"),
    );
    syllabusModalBody.append(quoteBox);
  }

  const humanTakeaways = buildHumanPractitionerTakeaways(course, contextData || currentPlanResult);
  if (humanTakeaways.length) {
    const secCot = element("div", "", "syllabus-section-block");
    secCot.append(element("h3", "Pelajaran Utama dari Profil Praktisi Ini"));
    const ol = element("ol", "", "syllabus-numbered-list");
    for (const item of humanTakeaways) {
      ol.append(element("li", item));
    }
    secCot.append(ol);
    syllabusModalBody.append(secCot);
  }

  syllabusModalActions.replaceChildren();
  const activeUrl = currentPlanResult?.kursus?.[0]?.url || "";
  const isCurrentActive = Boolean(activeUrl && course.url === activeUrl);

  if (isCurrentActive) {
    const copyBtn = element("button", "Salin Ringkasan ke Catatan", "btn-light-secondary");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(formatHumanChecklistNote(currentPlanResult));
        copyBtn.textContent = "Tersalin!";
        setTimeout(() => { copyBtn.textContent = "Salin Ringkasan ke Catatan"; }, 1400);
      } catch (_e) {}
    });
    const printBtn = element("button", "Simpan Laporan (PDF)", "btn-dark-primary");
    printBtn.type = "button";
    printBtn.addEventListener("click", () => {
      closeSyllabusModal();
      window.print();
    });
    syllabusModalActions.append(copyBtn, printBtn);
  } else {
    const budget = currentPlanResult
      ? currentPlanResult.profil.jam * currentPlanResult.profil.minggu
      : 0;
    if (currentPlanResult && course.jam <= budget && course.tool_utama === currentPlanResult.kursus?.[0]?.tool_utama) {
      const useBtn = element("button", "Jadikan Profil Acuan Utama", "btn-dark-primary");
      useBtn.type = "button";
      useBtn.addEventListener("click", () => {
        swapActiveCandidate(currentPlanResult, course);
        closeSyllabusModal();
      });
      syllabusModalActions.append(useBtn);
    } else {
      const weeklyHours = Math.max(1, Number(form?.elements.jam?.value) || 4);
      const targetRole = course.posisi || "UI/UX Designer";
      const planBtn = element("button", `Susun Strategi ${targetRole}`, "btn-dark-primary");
      planBtn.type = "button";
      planBtn.addEventListener("click", () => {
        closeSyllabusModal();
        applyProfileToSimulator({
          preferensi: "karier",
          target: targetRole,
          skill: "",
          jam: weeklyHours,
          minggu: Math.max(4, Math.ceil((Number(course.jam) || 16) / weeklyHours)),
          pertanyaan: `Gunakan tolok ukur karier ${targetRole} di ${course.skala_perusahaan}.`,
        }, true);
      });
      syllabusModalActions.append(planBtn);
    }
  }

  if (typeof syllabusModal.showModal === "function") {
    if (!syllabusModal.open) syllabusModal.showModal();
  } else {
    syllabusModal.setAttribute("open", "");
  }
}

document.querySelector("#act-print-pdf")?.addEventListener("click", () => {
  if (!currentPlanResult) return;
  window.print();
});

document.querySelector("#act-copy-plan")?.addEventListener("click", async (e) => {
  if (!currentPlanResult) return;
  const btn = e.currentTarget;
  const origText = btn.textContent || "Salin Ringkasan";
  try {
    await navigator.clipboard.writeText(formatHumanChecklistNote(currentPlanResult));
    btn.textContent = "Tersalin!";
    setTimeout(() => { btn.textContent = origText; }, 1400);
  } catch (_err) {
    btn.textContent = "Gagal Menyalin";
    setTimeout(() => { btn.textContent = origText; }, 1400);
  }
});

// 7. Rendering Lembar Strategi Karier, Gaji & Tahapan Mingguan (Murni CSV Indonesia)
function setResultStatus(text, state) {
  if (!statusLabel) return;
  statusLabel.textContent = text;
  statusLabel.dataset.status = state;
}

function swapActiveCandidate(data, cand) {
  const newCourse = {
    ...data.kursus[0],
    ...cand,
  };
  const stages = buildStagesForCourse(newCourse, { ...data, kursus: [newCourse], tahapan_strategi: null });
  const newJadwal = buildWeeklySchedule(newCourse, data.profil.jam, stages);
  const updated = {
    ...data,
    kursus: [newCourse],
    total_jam: cand.jam,
    tahapan_strategi: stages,
    jadwal: newJadwal,
    minggu_cadangan: Math.max(0, data.profil.minggu - newJadwal.length),
  };
  currentPlanResult = updated;
  renderResult(updated);
  announcement.textContent = `Profil acuan diganti ke ${cand.judul}.`;
}

function buildSelectionReason(data, course) {
  const budget = data.profil.jam * data.profil.minggu;
  const focusLabel = formatSkillDisplay(data.skill_gap?.[0]?.label || course.tool_utama || data.profil.target);
  const attempts = data.upaya || [];
  const lastUpaya = attempts[attempts.length - 1];
  const totalCand = lastUpaya?.jumlah_kandidat || 1;
  const alasanCari = lastUpaya?.alasan_cari || "awal";

  if (alasanCari === "jenjang") {
    return `Diselaraskan ke tolok ukur jenjang ${course.senioritas} agar target penguasaan ${focusLabel} (${course.jam} jam persiapan) muat nyaman dalam kuota ${budget} jammu.`;
  }
  if (alasanCari === "durasi" || (data.revisi && data.revisi > 0)) {
    return `Disesuaikan ke tolok ukur jenjang ${course.senioritas} (${course.jam} jam persiapan) agar realistis diselesaikan dalam kuota ${budget} jammu.`;
  }
  if (data.profil.preferensi === "karier") {
    const gap = data.skill_gap?.[0];
    const porsi = gap?.total_kursus ? ` (${gap.jumlah_kursus} dari ${gap.total_kursus} praktisi memakainya)` : "";
    return `Menunjukkan standar kerja nyata ${data.peran_resmi || data.profil.target} dengan keahlian utama ${focusLabel}${porsi}.`;
  }
  return `Dipilih dari ${totalCand} profil praktisi pemakai ${focusLabel} di Indonesia yang sesuai dengan kuota persiapan ${budget} jammu.`;
}

const chapterLessonMemCache = new Map();

function renderSpotlightSection(data) {
  if (!spotlightHost) return;
  spotlightHost.replaceChildren();
  const course = data.kursus?.[0];
  if (!course) return;

  const isCareer = data.profil.preferensi === "karier";
  const activeSkill = formatSkillDisplay(data.skill_gap?.[0]?.label || course.tool_utama || data.profil.target);
  const roleTitle = data.peran_resmi || data.profil.target;

  if (caseTitleEl) {
    caseTitleEl.textContent = isCareer
      ? `Bukti pasar & tolok ukur praktisi ${roleTitle}`
      : `Bukti pasar & pemakaian nyata ${activeSkill} di dunia kerja`;
  }
  if (caseDescEl) {
    caseDescEl.textContent = isCareer
      ? `Periksa contoh profil praktisi ${roleTitle}, tangga kenaikan gaji per jenjang, atau bandingkan tolok ukur lainnya di Indonesia.`
      : `Periksa contoh pekerjaan nyata yang mengandalkan ${activeSkill}, perbandingan gaji per jenjang, serta pilihan acuan praktisi lainnya.`;
  }

  const card = element("article", "", "case-study-card");

  const head = element("div", "", "case-study-head");
  const headMain = element("div", "", "case-head-main");
  const caseTitleText = course.posisi && course.skala_perusahaan
    ? `${course.posisi} · ${course.skala_perusahaan}`
    : cleanHumanText(course.judul);
  headMain.append(
    element("span", `Tolok Ukur Praktisi Indonesia · Jenjang ${course.senioritas}`, "case-eyebrow"),
    element("h5", caseTitleText),
    element("p", buildSelectionReason(data, course), "case-reason-copy"),
  );

  const headActions = element("div", "", "case-head-actions");
  headActions.append(
    element("span", `${formatRupiahFull(course.gaji_bulanan_idr)}/bln`, "course-meta-pill"),
    makeProfileDetailButton(course, "Rincian Profil", "btn-light-secondary", data),
  );
  head.append(headMain, headActions);
  card.append(head);

  const bodyGrid = element("div", "", "case-study-grid");

  const leftCol = element("div", "", "case-col-stack");
  const factsGrid = element("div", "", "case-facts-grid");
  for (const [label, val] of [
    ["Skill Utama", course.tool_utama],
    ["Kompensasi Tahunan", course.kompensasi_tahunan_idr ? `${formatRupiahShort(course.kompensasi_tahunan_idr)}/thn` : ""],
    ["Lokasi Kerja", course.lokasi],
    ["Pola Kerja", course.model_kerja],
    ["Alat Bantu AI", course.adopsi_ai],
    ["Pengalaman Kerja", course.pengalaman_tahun !== undefined ? `${course.pengalaman_tahun} tahun` : ""],
  ]) {
    if (!val) continue;
    const cell = element("div", "", "case-fact-cell");
    cell.append(
      element("span", label, "case-fact-label"),
      element("strong", String(val), "case-fact-val"),
    );
    factsGrid.append(cell);
  }
  leftCol.append(factsGrid);

  if (course.ulasan) {
    const quoteBox = element("div", "", "csv-quote-box");
    quoteBox.append(
      element("span", `Catatan Pengalaman Kerja di ${course.skala_perusahaan}`, "csv-quote-head"),
      element("p", `"${cleanHumanText(course.ulasan)}"`, "csv-quote-text"),
    );
    leftCol.append(quoteBox);
  }

  const rightCol = element("div", "", "case-col-stack");
  const humanTakeaways = buildHumanPractitionerTakeaways(course, data);
  if (humanTakeaways.length) {
    const cotBox = element("div", "", "case-takeaways-box");
    cotBox.append(element("strong", "Pelajaran Utama untuk Persiapanmu", "case-subhead"));
    const ol = element("ol", "", "lesson-points-list");
    for (const item of humanTakeaways) {
      ol.append(element("li", item));
    }
    cotBox.append(ol);
    rightCol.append(cotBox);
  }

  const peers = (data.profil_rujukan || []).filter((p) => p.record_id !== course.record_id).slice(0, 2);
  if (peers.length) {
    const peerBlock = element("div", "", "peer-profiles-block");
    peerBlock.append(element("strong", "Praktisi Pembanding Sejenis", "case-subhead"));
    const peerList = element("ul", "", "peer-profile-list");
    for (const peer of peers) {
      const li = element("li", "", "peer-profile-row");
      const info = element("div", "", "peer-profile-info");
      const peerTitle = peer.posisi && peer.skala_perusahaan
        ? `${peer.posisi} · ${formatGeneralCompanyScale(peer.skala_perusahaan)}`
        : cleanHumanText(peer.judul);
      info.append(
        element("strong", peerTitle),
        element("span", `${formatGeneralSeniority(peer.senioritas)} · ${formatRupiahShort(peer.gaji_bulanan_idr)}/bln · ${formatGeneralLocation(peer.lokasi)} (${formatGeneralWorkMode(peer.model_kerja)})`),
      );
      li.append(info, makeProfileDetailButton(peer, "Lihat", "btn-light-secondary peer-view-btn", data));
      peerList.append(li);
    }
    peerBlock.append(peerList);
    rightCol.append(peerBlock);
  }

  bodyGrid.append(leftCol, rightCol);
  card.append(bodyGrid);

  const budget = data.profil.jam * data.profil.minggu;
  const spareHours = Math.max(0, budget - data.total_jam);
  const fitText = spareHours > 0
    ? `Target persiapan inti ${course.jam} jam dari kuota ${budget} jammu (tersisa ${spareHours} jam cadangan untuk memperdalam portofolio).`
    : `Target persiapan inti ${course.jam} jam sesuai penuh dengan kuota ${budget} jam yang kamu siapkan.`;
  const footer = element("div", "", "case-study-foot");
  footer.append(element("span", fitText, "course-fit-note"));
  card.append(footer);

  spotlightHost.append(card);
}

function renderMarketLadderSection(data) {
  if (!marketLadderHost) return;
  marketLadderHost.replaceChildren();
  const course = data.kursus?.[0];
  if (!course) return;

  const isCareer = data.profil.preferensi === "karier";
  const pasar = data.analisis_gaji || {};
  const activeGap = data.skill_gap?.[0];
  const activeSkill = formatSkillDisplay(activeGap?.label || course.tool_utama || data.profil.target);
  const roleTitle = data.peran_resmi || data.profil.target;
  const tangga = Array.isArray(pasar.tangga_senioritas) ? pasar.tangga_senioritas : [];

  const grid = element("div", "", "wb-ladder-two-col");

  const leftPanel = element("div", "", "overview-panel-card");
  const leftHead = element("div", "", "overview-panel-head");
  leftHead.append(
    element("h5", "Tangga Gaji Pokok per Jenjang"),
    element(
      "p",
      isCareer
        ? `Perbandingan median gaji bulanan ${roleTitle} dari level awal hingga senior di Indonesia.`
        : `Perbandingan median gaji bulanan praktisi pemakai ${activeSkill} per jenjang pengalaman di Indonesia.`,
    ),
  );
  leftPanel.append(leftHead);

  if (tangga.length) {
    const maxPay = Math.max(...tangga.map((t) => t.median_gaji_bulanan_idr), 1);
    const ladderList = element("ol", "", "salary-ladder-list");
    for (const tier of tangga) {
      const row = element("li", "", "salary-ladder-row");
      const isCurrTier = tier.senioritas === course.senioritas;
      row.dataset.current = String(isCurrTier);

      const tierCol = element("div", "", "ladder-tier-col");
      tierCol.append(element("span", tier.senioritas, "ladder-tier-name"));
      if (isCurrTier) {
        tierCol.append(element("span", "Acuanmu", "ladder-tier-tag"));
      }

      const barCol = element("div", "", "ladder-bar-col");
      const track = element("div", "", "ladder-bar-track");
      const fill = element("div", "", "ladder-bar-fill");
      const widthPct = Math.max(14, Math.round((tier.median_gaji_bulanan_idr / maxPay) * 100));
      fill.style.width = `${widthPct}%`;
      track.append(fill);

      const toolsText = `${tier.jumlah_profil} praktisi · Rata-rata ${String(tier.rata_pengalaman_tahun).replace(".", ",")} thn · ${tier.tools_dominan.slice(0, 2).join(", ")}`;
      barCol.append(track, element("span", toolsText, "ladder-tools-meta"));

      const payEl = element("span", `${formatRupiahShort(tier.median_gaji_bulanan_idr)}/bln`, "ladder-pay-val");
      row.append(tierCol, barCol, payEl);
      ladderList.append(row);
    }
    leftPanel.append(ladderList);
  } else {
    leftPanel.append(element("p", "Data perbandingan jenjang belum tersedia untuk pilihan ini.", "detail-note"));
  }

  const rightPanel = element("div", "", "overview-panel-card");
  const rightHead = element("div", "", "overview-panel-head");
  rightHead.append(
    element("h5", "Sektor Perusahaan dengan Kompensasi Tertinggi"),
    element("p", "Diurutkan dari median gaji bulanan tertinggi berdasarkan profil praktisi di Indonesia."),
  );
  rightPanel.append(rightHead);

  const sortedSectors = [...(pasar.top_skala_perusahaan || [])]
    .sort((a, b) => (b.median_gaji_idr || 0) - (a.median_gaji_idr || 0))
    .slice(0, 4);

  if (sortedSectors.length) {
    const sectorList = element("ol", "", "wb-sector-rank-list");
    sortedSectors.forEach((sk, idx) => {
      const li = element("li", "", "wb-sector-rank-row");
      const rankBadge = element("span", `#${idx + 1}`, "wb-sector-rank-num");
      const info = element("div", "", "wb-sector-rank-info");
      info.append(
        element("strong", sk.skala_perusahaan),
        element("span", `${sk.jumlah} praktisi pada cakupan ini`),
      );
      const pay = element("strong", `${formatRupiahShort(sk.median_gaji_idr)}/bln`, "wb-sector-rank-pay");
      li.append(rankBadge, info, pay);
      sectorList.append(li);
    });
    rightPanel.append(sectorList);
  }

  const workModes = Array.isArray(pasar.distribusi_model_kerja) ? pasar.distribusi_model_kerja.slice(0, 3) : [];
  const topLocations = Array.isArray(pasar.top_lokasi) ? pasar.top_lokasi.slice(0, 3) : [];
  if (workModes.length || topLocations.length) {
    const metaBox = element("div", "", "wb-market-footnote");
    if (workModes.length) {
      const wmText = workModes.map((m) => `${m.model_kerja} (${m.jumlah})`).join(" · ");
      const row1 = element("div", "", "wb-market-footnote-row");
      row1.append(element("span", "Pola kerja"), element("strong", wmText));
      metaBox.append(row1);
    }
    if (topLocations.length) {
      const locText = topLocations.map((l) => `${l.lokasi} (${l.jumlah})`).join(" · ");
      const row2 = element("div", "", "wb-market-footnote-row");
      row2.append(element("span", "Kota utama"), element("strong", locText));
      metaBox.append(row2);
    }
    rightPanel.append(metaBox);
  }

  grid.append(leftPanel, rightPanel);
  marketLadderHost.append(grid);
}

function renderPacingScheduleSection(data) {
  if (!scheduleHost) return;
  scheduleHost.replaceChildren();
  if (calendarHost) calendarHost.replaceChildren();

  const course = data.kursus?.[0];
  if (!data.jadwal?.length || !course) {
    scheduleHost.append(element("p", "Tahapan persiapan mingguan belum tersedia untuk rencana ini.", "detail-note"));
    return;
  }

  let startDateVal = defaultNextMondayISO();
  const totalPlanWeeks = data.jadwal.length;
  const progressMap = loadJSONStorage(STORAGE_PROGRESS_KEY, {});
  const stepChecksAll = loadJSONStorage(STORAGE_STEP_CHECKS_KEY, {});
  const pKey = planProgressKey(data);
  const studiedSet = new Set(
    (Array.isArray(progressMap[pKey]) ? progressMap[pKey] : [])
      .map(Number)
      .filter((n) => n >= 1 && n <= totalPlanWeeks),
  );

  const isCareer = data.profil.preferensi === "karier";
  const roleTitle = data.peran_resmi || data.profil.target;
  const activeGap = data.skill_gap?.[0];
  const activeSkill = formatSkillDisplay(activeGap?.label || course.tool_utama || data.profil.target);
  const planTargetLabel = data.peran_resmi || data.skill_gap?.[0]?.label || data.profil.target;

  const fmtWithYear = (d) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const fmtShort = (d) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const pad2 = (n) => String(n).padStart(2, "0");

  // Pilih otomatis minggu pertama yang belum selesai (Minggu 01 saat baru membuat rencana)
  let selectedKey = 1;
  for (let i = 1; i <= totalPlanWeeks; i += 1) {
    if (!studiedSet.has(i)) {
      selectedKey = i;
      break;
    }
    if (i === totalPlanWeeks) {
      selectedKey = 1;
    }
  }

  let activeLoadToken = 0;

  // Laci Pengingat Kalender Ringkas di Bawah Topbar (Tidak Mengganggu Fokus Minggu 01)
  const calFinishTitle = element("strong", "");
  const calGcalLink = element("a", "Google Calendar", "btn-dark-primary");
  calGcalLink.target = "_blank";
  calGcalLink.rel = "noopener noreferrer";

  if (calendarHost) {
    const calBar = element("div", "", "wb-calendar-bar");
    const calCopy = element("div", "", "wb-calendar-copy");
    calCopy.append(
      calFinishTitle,
      element("span", `Kuota fleksibel maks. ${data.profil.jam} jam/minggu · Bebas dicicil hari apa saja sesuai waktu luangmu.`),
    );

    const calControls = element("div", "", "wb-calendar-controls");
    const dateField = element("div", "", "wb-date-field");
    const dateLabel = element("label", "Mulai minggu", "schedule-date-label");
    dateLabel.setAttribute("for", "wb-start-date-input");
    const dateInput = element("input");
    dateInput.id = "wb-start-date-input";
    dateInput.type = "date";
    dateInput.value = startDateVal;
    dateInput.addEventListener("change", () => {
      if (dateInput.value) {
        startDateVal = dateInput.value;
        try { localStorage.setItem(STORAGE_STARTDATE_KEY, startDateVal); } catch (_e) {}
        renderWorkbenchState(false);
      }
    });
    dateField.append(dateLabel, dateInput);

    const icsBtn = element("button", "Unduh .ics", "btn-light-secondary");
    icsBtn.type = "button";
    icsBtn.addEventListener("click", () => {
      const slug = searchText(data.profil.target).replace(/\s+/g, "-") || "karier";
      downloadBlob(`strategi-mingguan-${slug}.ics`, "text/calendar;charset=utf-8", formatPlanICS(data));
    });

    calControls.append(dateField, calGcalLink, icsBtn);
    calBar.append(calCopy, calControls);
    calendarHost.append(calBar);
  }

  // Struktur Utama Workbench Belajar 2-Kolom (Master-Detail)
  const shell = element("div", "", "wb-learning-shell");

  const topbar = element("div", "", "wb-learning-topbar");
  const headingCol = element("div", "", "wb-learning-heading");
  headingCol.append(
    element("span", "Panduan Praktik & Portofolio Mingguan", "wb-zone-kicker"),
    element("h4", `Langkah belajar tahap demi tahap (${totalPlanWeeks} minggu · total ${data.total_jam} jam)`),
  );

  const progressCluster = element("div", "", "wb-progress-cluster");
  const progressCountEl = element("strong", "", "wb-progress-count");
  const progressTrack = element("div", "", "wb-progress-bar");
  progressTrack.setAttribute("aria-hidden", "true");
  const progressFill = element("div", "", "wb-progress-bar-fill");
  progressTrack.append(progressFill);
  progressCluster.append(progressCountEl, progressTrack);
  topbar.append(headingCol, progressCluster);

  const masterDetail = element("div", "", "wb-master-detail");
  const weekRail = element("div", "", "wb-week-rail");
  weekRail.setAttribute("role", "tablist");
  weekRail.setAttribute("aria-label", "Pilih tahapan minggu belajar");

  const stageCanvas = element("div", "", "wb-stage-canvas");
  stageCanvas.setAttribute("role", "tabpanel");

  masterDetail.append(weekRail, stageCanvas);
  shell.append(topbar, masterDetail);
  scheduleHost.append(shell);

  function saveStudiedProgress() {
    progressMap[pKey] = Array.from(studiedSet).sort((a, b) => a - b);
    saveJSONStorage(STORAGE_PROGRESS_KEY, progressMap);
  }

  function syncStreakAndHeaderProgress(flexPlan) {
    const doneCount = studiedSet.size;
    const pctDone = Math.round((doneCount / Math.max(1, totalPlanWeeks)) * 100);
    progressCountEl.textContent = `${doneCount} dari ${totalPlanWeeks} minggu selesai`;
    progressFill.style.width = `${pctDone}%`;

    let nextWeek = null;
    for (const wk of flexPlan.weeks) {
      if (!studiedSet.has(wk.weekNumber)) {
        nextWeek = wk;
        break;
      }
    }
    navraaInteractive?.syncPlanProgress?.({
      targetLabel: planTargetLabel,
      totalWeeks: totalPlanWeeks,
      studiedCount: doneCount,
      weeklyHours: data.profil.jam,
      nextWeekNo: nextWeek ? nextWeek.weekNumber : null,
      nextWeekHeadline: nextWeek ? cleanHumanText(nextWeek.weekHeadline) : "",
    });
  }

  function toggleWeekCompletion(weekNo, forceDone = null) {
    const willBeDone = forceDone !== null ? forceDone : !studiedSet.has(weekNo);
    const wasDone = studiedSet.has(weekNo);
    if (willBeDone) {
      studiedSet.add(weekNo);
    } else {
      studiedSet.delete(weekNo);
    }
    saveStudiedProgress();
    if (willBeDone && !wasDone) {
      navraaInteractive?.recordPracticeProgress?.();
    }
  }

  function selectWeekKey(newKey, { scrollIntoView = false, focusActiveTab = false } = {}) {
    selectedKey = newKey;
    renderWorkbenchState(focusActiveTab);
    if (scrollIntoView) {
      shell.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  openActivePlanWeek = (weekNo) => {
    const validKey = (Number(weekNo) >= 1 && Number(weekNo) <= totalPlanWeeks) ? Number(weekNo) : 1;
    selectWeekKey(validKey, { scrollIntoView: true, focusActiveTab: true });
  };

  function renderReadyMilestoneCanvas(flexPlan) {
    stageCanvas.replaceChildren();
    stageCanvas.id = "wb-stage-panel-ready";
    stageCanvas.setAttribute("aria-labelledby", "wb-week-tab-ready");

    const pasar = data.analisis_gaji || {};
    const topCities = (pasar.top_lokasi || []).slice(0, 2).map((l) => l.lokasi).join(", ") || course.lokasi;
    const allDone = studiedSet.size >= totalPlanWeeks;

    const head = element("div", "", "wb-stage-head");
    const headLeft = element("div", "", "wb-stage-head-copy");
    headLeft.append(
      element(
        "span",
        `TAHAP AKHIR · Target ${fmtWithYear(flexPlan.finishDate)} · ${studiedSet.size}/${totalPlanWeeks} minggu ditandai selesai`,
        "wb-stage-eyebrow",
      ),
      element("h5", `Pegangan Melamar & Negosiasi Gaji ${isCareer ? roleTitle : activeSkill}`, "wb-stage-title"),
    );
    head.append(headLeft);

    const leadText = allDone
      ? `Seluruh ${totalPlanWeeks} minggu persiapan inti telah kamu selesaikan. Gunakan rangkuman portofolio dan standar gaji di bawah ini saat mulai melamar.`
      : ` Ini adalah rangkuman target akhirmu setelah menuntaskan Minggu 01 hingga Minggu ${pad2(totalPlanWeeks)}. Selesaikan tiap minggu satu per satu agar portofoliomu siap diuji.`;
    const summaryP = element("p", leadText.trim(), "wb-stage-summary");
    stageCanvas.append(head, summaryP);

    if (data.minggu_cadangan > 0) {
      stageCanvas.append(element(
        "p",
        `Waktu persiapan inti selesai pada Minggu ${pad2(totalPlanWeeks)}. Kamu masih memiliki ${data.minggu_cadangan} minggu cadangan dari batas ${data.profil.minggu} minggumu untuk merapikan portofolio dan mengirim lamaran.`,
        "wb-buffer-callout",
      ));
    }

    const cardsGrid = element("div", "", "wb-ready-grid");
    for (const [kicker, title, desc] of [
      [
        "1. Target Peran & Lokasi",
        `${course.posisi} (${course.senioritas})`,
        `Fokuskan pencarian pada pola kerja ${course.model_kerja} di ${topCities} atau perusahaan bertipe ${course.skala_perusahaan}.`,
      ],
      [
        "2. Acuan Negosiasi Gaji",
        `${formatRupiahFull(pasar.median_gaji_junior_idr || course.gaji_bulanan_idr)}/bln`,
        `Gaji awal level Junior di Indonesia. Secara umum di semua level berkisar ${formatRupiahShort(pasar.p25_gaji_bulanan_idr)} sampai ${formatRupiahShort(pasar.p75_gaji_bulanan_idr)}/bln.`,
      ],
      [
        "3. Bukti Portofolio Utama",
        `${totalPlanWeeks} Artefak Praktik ${course.tool_utama}`,
        `Gabungkan hasil tugas 30 menit dari Minggu 01-${pad2(totalPlanWeeks)} menjadi satu studi kasus ringkas yang menjelaskan masalah, proses AI, dan hasil akhirnya.`,
      ],
    ]) {
      const box = element("div", "", "wb-ready-card");
      box.append(
        element("span", kicker, "wb-ready-kicker"),
        element("strong", title, "wb-ready-title"),
        element("p", desc, "wb-ready-desc"),
      );
      cardsGrid.append(box);
    }
    stageCanvas.append(cardsGrid);

    const footer = element("div", "", "wb-stage-footer");
    const backBtn = element("button", `Kembali ke Minggu ${pad2(totalPlanWeeks)}`, "btn-light-secondary");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => selectWeekKey(totalPlanWeeks));
    footer.append(backBtn);

    const ownedSkills = (data.profil.skill || []).map((s) => s.trim()).filter(Boolean);
    const allRanked = data.kandidat_skill?.length ? data.kandidat_skill : (activeGap ? [activeGap] : []);
    const activeIdx = Math.max(0, allRanked.findIndex((s) => s.skill === activeGap?.skill));
    const nextSkill = isCareer ? allRanked[activeIdx + 1] : null;
    const topCareerForSkill = !isCareer ? (pasar.peran_terkait?.[0] || { posisi: course.posisi }) : null;

    if (nextSkill) {
      const nextSkillBtn = element(
        "button",
        `Lanjut Pelajari Skill Berikutnya: ${formatSkillDisplay(nextSkill.label)} →`,
        "btn-dark-primary wb-advance-btn",
      );
      nextSkillBtn.type = "button";
      nextSkillBtn.addEventListener("click", () => {
        const learnedSoFar = Array.from(new Set([
          ...ownedSkills,
          ...allRanked.slice(0, activeIdx + 1).map((item) => item.label),
        ])).join(", ");
        applyProfileToSimulator({
          preferensi: "karier",
          target: roleTitle,
          skill: learnedSoFar,
          jam: data.profil.jam,
          minggu: data.profil.minggu,
          pertanyaan: `Utamakan tolok ukur ${nextSkill.label} untuk karier ${roleTitle}.`,
        }, true);
      });
      footer.append(nextSkillBtn);
    } else if (topCareerForSkill?.posisi) {
      const careerBtn = element(
        "button",
        `Buka Jalur Karier Lengkap: ${topCareerForSkill.posisi} →`,
        "btn-dark-primary wb-advance-btn",
      );
      careerBtn.type = "button";
      careerBtn.addEventListener("click", () => {
        applyProfileToSimulator({
          preferensi: "karier",
          target: topCareerForSkill.posisi,
          skill: activeGap?.label || data.profil.target,
          jam: data.profil.jam,
          minggu: data.profil.minggu,
          pertanyaan: `Saya sudah mempelajari ${activeSkill}, apa skill berikutnya untuk ${topCareerForSkill.posisi}?`,
        }, true);
      });
      footer.append(careerBtn);
    }

    stageCanvas.append(footer);
  }

  function renderWeekLessonCanvas(wk, materi, flexPlan) {
    const babNo = wk.weekNumber;
    const isStudied = studiedSet.has(babNo);
    const sameYear = wk.wStart.getFullYear() === wk.wEnd.getFullYear();
    const rangeText = sameYear
      ? `${fmtShort(wk.wStart)} - ${fmtWithYear(wk.wEnd)}`
      : `${fmtWithYear(wk.wStart)} - ${fmtWithYear(wk.wEnd)}`;

    stageCanvas.replaceChildren();
    stageCanvas.id = `wb-stage-panel-${babNo}`;
    stageCanvas.setAttribute("aria-labelledby", `wb-week-tab-${babNo}`);

    const head = element("div", "", "wb-stage-head");
    const headCopy = element("div", "", "wb-stage-head-copy");
    headCopy.append(
      element(
        "span",
        `MINGGU ${pad2(babNo)} DARI ${pad2(totalPlanWeeks)} · ${rangeText} · Kuota fleksibel ${wk.weekHours} jam`,
        "wb-stage-eyebrow",
      ),
      element(
        "h5",
        cleanHumanText(materi?.judul_id || wk.weekHeadline),
        "wb-stage-title",
      ),
    );

    const completeToggle = element("button", "", `wb-complete-toggle${isStudied ? " is-done" : ""}`);
    completeToggle.type = "button";
    completeToggle.setAttribute("aria-pressed", String(isStudied));
    if (isStudied) {
      completeToggle.append(createCheckmarkSvg(), element("span", `Minggu ${pad2(babNo)} Selesai`));
    } else {
      completeToggle.append(element("span", `Tandai Minggu ${pad2(babNo)} Selesai`));
    }
    completeToggle.addEventListener("click", () => {
      toggleWeekCompletion(babNo);
      renderWorkbenchState(false);
    });

    head.append(headCopy, completeToggle);
    stageCanvas.append(head);

    const summaryText = cleanHumanText(materi?.ringkasan || wk.weekDetail);
    if (summaryText) {
      stageCanvas.append(element("p", summaryText, "wb-stage-summary"));
    }

    const worksheetGrid = element("div", "", "wb-worksheet-grid");

    const rawPoints = Array.isArray(materi?.poin_penting) && materi.poin_penting.length
      ? materi.poin_penting
      : [wk.weekDetail].filter(Boolean);
    const cleanSteps = rawPoints.map(stripLeadingListMarker).filter(Boolean);

    if (cleanSteps.length) {
      const stepsCard = element("div", "", "wb-steps-card");
      const stepsHead = element("div", "", "wb-steps-head");
      stepsHead.append(element("strong", "Langkah latihan & pemanfaatan AI"));

      const stepStorageKey = `${pKey}|w${babNo}`;
      const checkedIndices = new Set(
        (Array.isArray(stepChecksAll[stepStorageKey]) ? stepChecksAll[stepStorageKey] : []).map(Number),
      );

      const tallyEl = element("span", "", "wb-steps-tally");
      const updateTally = () => {
        tallyEl.textContent = `${checkedIndices.size}/${cleanSteps.length} langkah dicentang`;
      };
      updateTally();
      stepsHead.append(tallyEl);
      stepsCard.append(stepsHead);

      const checkList = element("div", "", "wb-step-checklist");
      cleanSteps.forEach((stepText, sIdx) => {
        const rowLabel = element("label", "", `wb-step-check-item${checkedIndices.has(sIdx) ? " is-checked" : ""}`);
        const cb = element("input");
        cb.type = "checkbox";
        cb.checked = checkedIndices.has(sIdx);
        cb.addEventListener("change", () => {
          if (cb.checked) checkedIndices.add(sIdx);
          else checkedIndices.delete(sIdx);
          rowLabel.classList.toggle("is-checked", cb.checked);
          stepChecksAll[stepStorageKey] = Array.from(checkedIndices).sort((a, b) => a - b);
          saveJSONStorage(STORAGE_STEP_CHECKS_KEY, stepChecksAll);
          updateTally();
        });
        const numBadge = element("span", pad2(sIdx + 1), "wb-step-num");
        const textSpan = element("span", stepText, "wb-step-copy");
        rowLabel.append(cb, numBadge, textSpan);
        checkList.append(rowLabel);
      });

      stepsCard.append(checkList);
      worksheetGrid.append(stepsCard);
    }

    const practiceBrief = cleanHumanText(
      materi?.latihan_praktik
      || `Luangkan 30 menit minggu ini untuk mempraktikkan ${course.tool_utama} pada studi kasus ${course.posisi}.`,
    );
    const deliverableCard = element("div", "", "wb-deliverable-card");
    const delivTop = element("div", "", "wb-deliverable-top");
    delivTop.append(
      element("span", "Tugas Praktik Mandiri (30 Menit)", "wb-deliverable-kicker"),
      element("p", practiceBrief, "wb-deliverable-desc"),
    );
    deliverableCard.append(delivTop);

    const targetArtifact = cleanHumanText(
      materi?.target_hasil
      || `1 dokumentasi latihan ${course.tool_utama} yang siap dimasukkan ke portofolio ${isCareer ? roleTitle : activeSkill}.`,
    );
    const outcomeBox = element("div", "", "wb-deliverable-target");
    outcomeBox.append(
      element("span", "Target Hasil Portofolio", "wb-deliverable-target-label"),
      element("strong", targetArtifact, "wb-deliverable-target-val"),
    );
    deliverableCard.append(outcomeBox);
    worksheetGrid.append(deliverableCard);

    stageCanvas.append(worksheetGrid);

    const footer = element("div", "", "wb-stage-footer");
    const footerLeft = element("div", "", "wb-stage-footer-left");
    if (babNo > 1) {
      const prevBtn = element("button", `Minggu ${pad2(babNo - 1)}`, "btn-light-secondary");
      prevBtn.type = "button";
      prevBtn.addEventListener("click", () => selectWeekKey(babNo - 1));
      footerLeft.append(prevBtn);
    }
    footerLeft.append(
      element("span", "Bebas dicicil hari apa saja sesuai waktu senggangmu.", "wb-pace-hint"),
    );

    const nextKey = babNo < totalPlanWeeks ? babNo + 1 : "ready";
    const advanceLabel = babNo < totalPlanWeeks
      ? (isStudied ? `Lanjut ke Minggu ${pad2(babNo + 1)} →` : `Selesaikan Minggu ${pad2(babNo)} & Lanjut ke Minggu ${pad2(babNo + 1)} →`)
      : (isStudied ? "Buka Pegangan Siap Melamar →" : `Selesaikan Minggu ${pad2(babNo)} & Buka Pegangan Melamar →`);
    const advanceBtn = element("button", advanceLabel, "btn-dark-primary wb-advance-btn");
    advanceBtn.type = "button";
    advanceBtn.addEventListener("click", () => {
      if (!studiedSet.has(babNo)) {
        toggleWeekCompletion(babNo, true);
      }
      selectWeekKey(nextKey);
    });

    footer.append(footerLeft, advanceBtn);
    stageCanvas.append(footer);
  }

  async function loadAndShowActiveStage(flexPlan) {
    if (selectedKey === "ready") {
      renderReadyMilestoneCanvas(flexPlan);
      return;
    }

    const wk = flexPlan.weeks.find((w) => w.weekNumber === selectedKey) || flexPlan.weeks[0];
    if (!wk) return;
    const babNo = wk.weekNumber;
    const promptTopic = cleanStageTopic(wk.weekHeadline);
    const memKey = `${course.url}|${babNo}|${promptTopic}`;

    if (chapterLessonMemCache.has(memKey)) {
      renderWeekLessonCanvas(wk, chapterLessonMemCache.get(memKey), flexPlan);
      return;
    }

    const token = ++activeLoadToken;
    stageCanvas.replaceChildren();
    const loadingBox = element("div", "", "wb-stage-loading");
    loadingBox.append(
      element("strong", `Menyiapkan panduan praktik Minggu ${pad2(babNo)}...`),
      element("p", `Menyusun langkah latihan ${course.tool_utama} dan tugas portofolio 30 menit yang sesuai targetmu.`, "detail-note"),
    );
    stageCanvas.append(loadingBox);

    try {
      const res = await fetch("/api/belajar_bab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: course.url,
          bab_nomor: babNo,
          bab_teks: promptTopic,
          target: planTargetLabel,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.materi) {
        throw new Error(payload.error || "Gagal memuat panduan praktik.");
      }
      chapterLessonMemCache.set(memKey, payload.materi);
      if (token !== activeLoadToken) return;
      renderWeekLessonCanvas(wk, payload.materi, flexPlan);
    } catch (_err) {
      if (token !== activeLoadToken) return;
      renderWeekLessonCanvas(wk, null, flexPlan);
    }
  }

  function renderWorkbenchState(focusActiveTab = false) {
    const flexPlan = computeFlexibleWeeklyPlan(data, startDateVal);
    calFinishTitle.textContent = `Target siap portofolio & melamar: ${fmtWithYear(flexPlan.finishDate)} (${totalPlanWeeks} minggu)`;
    calGcalLink.href = buildGoogleCalendarFlexibleWeeklyUrl(data, flexPlan);

    syncStreakAndHeaderProgress(flexPlan);

    weekRail.replaceChildren();
    const railButtons = [];

    for (const wk of flexPlan.weeks) {
      const babNo = wk.weekNumber;
      const isSelected = selectedKey === babNo;
      const isStudied = studiedSet.has(babNo);

      const tabBtn = element("button", "", "wb-week-tab");
      tabBtn.type = "button";
      tabBtn.id = `wb-week-tab-${babNo}`;
      tabBtn.setAttribute("role", "tab");
      tabBtn.setAttribute("aria-selected", String(isSelected));
      tabBtn.setAttribute("aria-controls", `wb-stage-panel-${babNo}`);
      tabBtn.tabIndex = isSelected ? 0 : -1;
      tabBtn.dataset.studied = String(isStudied);

      const topLine = element("div", "", "wb-week-tab-top");
      topLine.append(element("span", `Minggu ${pad2(babNo)}`, "wb-week-num"));

      const stateChip = element("span", "", `wb-week-state${isStudied ? " is-done" : (isSelected ? " is-open" : "")}`);
      if (isStudied) {
        stateChip.append(createCheckmarkSvg(), element("span", "Selesai"));
      } else if (isSelected) {
        stateChip.textContent = "Dibuka";
      } else {
        stateChip.textContent = `${wk.weekHours} jam`;
      }
      topLine.append(stateChip);

      const titleLine = element("strong", cleanStageTopic(wk.weekHeadline), "wb-week-tab-title");
      const dateLine = element("span", `${fmtShort(wk.wStart)} - ${fmtShort(wk.wEnd)} · Alokasi ${wk.weekHours} jam`, "wb-week-tab-dates");

      tabBtn.append(topLine, titleLine, dateLine);
      tabBtn.addEventListener("click", () => selectWeekKey(babNo));
      weekRail.append(tabBtn);
      railButtons.push({ key: babNo, btn: tabBtn });
    }

    // Tab Milestone Akhir: Siap Melamar
    const isReadySelected = selectedKey === "ready";
    const allCompleted = studiedSet.size >= totalPlanWeeks;
    const readyBtn = element("button", "", "wb-week-tab is-milestone");
    readyBtn.type = "button";
    readyBtn.id = "wb-week-tab-ready";
    readyBtn.setAttribute("role", "tab");
    readyBtn.setAttribute("aria-selected", String(isReadySelected));
    readyBtn.setAttribute("aria-controls", "wb-stage-panel-ready");
    readyBtn.tabIndex = isReadySelected ? 0 : -1;
    readyBtn.dataset.studied = String(allCompleted);

    const readyTop = element("div", "", "wb-week-tab-top");
    readyTop.append(element("span", "Tahap Akhir", "wb-week-num"));
    const readyChip = element("span", "", `wb-week-state${allCompleted ? " is-done" : (isReadySelected ? " is-open" : "")}`);
    if (allCompleted) {
      readyChip.append(createCheckmarkSvg(), element("span", "Siap"));
    } else {
      readyChip.textContent = `${studiedSet.size}/${totalPlanWeeks}`;
    }
    readyTop.append(readyChip);

    readyBtn.append(
      readyTop,
      element("strong", "Siap Melamar & Gaji", "wb-week-tab-title"),
      element("span", `Target ${fmtShort(flexPlan.finishDate)}`, "wb-week-tab-dates"),
    );
    readyBtn.addEventListener("click", () => selectWeekKey("ready"));
    weekRail.append(readyBtn);
    railButtons.push({ key: "ready", btn: readyBtn });

    railButtons.forEach((item, idx) => {
      item.btn.addEventListener("keydown", (ev) => {
        if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"].includes(ev.key)) return;
        ev.preventDefault();
        let nextIdx = idx;
        if (ev.key === "ArrowDown" || ev.key === "ArrowRight") nextIdx = (idx + 1) % railButtons.length;
        else if (ev.key === "ArrowUp" || ev.key === "ArrowLeft") nextIdx = (idx - 1 + railButtons.length) % railButtons.length;
        else if (ev.key === "Home") nextIdx = 0;
        else if (ev.key === "End") nextIdx = railButtons.length - 1;
        selectWeekKey(railButtons[nextIdx].key, { focusActiveTab: true });
      });
      if (focusActiveTab && item.key === selectedKey) {
        item.btn.focus();
      }
    });

    loadAndShowActiveStage(flexPlan);
  }

  renderWorkbenchState(false);
}

function renderModeContextSection(data) {
  if (!contextHost) return;
  contextHost.replaceChildren();
  if (kpiHost) kpiHost.replaceChildren();
  const course = data.kursus?.[0];
  if (!course) return;

  const { profil } = data;
  const isCareer = profil.preferensi === "karier";
  const pasar = data.analisis_gaji || {};
  const dampak = data.analisis_ai || {};
  const activeGap = data.skill_gap?.[0];
  const activeSkill = formatSkillDisplay(activeGap?.label || course.tool_utama || profil.target);
  const roleTitle = data.peran_resmi || profil.target;

  if (contextBand) contextBand.hidden = false;

  // Strip 4 Metrik Pasar Satu Garis Halus (@blocks-so/stats-01, Tanpa Kontradiksi Subteks)
  if (kpiHost && pasar.jumlah_sampel) {
    const kpiStrip = element("div", "", "wb-kpi-strip");
    const topCities = (pasar.top_lokasi || []).slice(0, 2).map((l) => l.lokasi).join(", ") || course.lokasi;
    const satNote = dampak.rata_kepuasan_karir
      ? `Rata-rata kepuasan kerja ${String(dampak.rata_kepuasan_karir).replace(".", ",")}/5`
      : "Integrasi AI di alur kerja harian";
    const topModelObj = (pasar.distribusi_model_kerja || [])[0] || null;
    const topModelLabel = topModelObj
      ? `${topModelObj.model_kerja}`
      : (course.model_kerja || "Hybrid");
    const topModelPct = topModelObj && pasar.jumlah_sampel
      ? Math.round((topModelObj.jumlah / pasar.jumlah_sampel) * 100)
      : 0;
    const fourthSub = topModelPct
      ? `${topModelPct}% pekerja · Pusat: ${topCities}`
      : `Pusat peluang: ${topCities}`;

    const kpiItems = [
      [
        "Gaji Awal (Junior)",
        `${formatRupiahShort(pasar.median_gaji_junior_idr)}/bln`,
        "Pengalaman 0-2 tahun",
      ],
      [
        "Kisaran Gaji Umum",
        `${formatRupiahShort(pasar.p25_gaji_bulanan_idr)} - ${formatRupiahShort(pasar.p75_gaji_bulanan_idr)}`,
        `Nilai tengah ${formatRupiahShort(pasar.median_gaji_bulanan_idr)}/bln dari ${pasar.jumlah_sampel} pekerja`,
      ],
      [
        "Adopsi AI di Kerja",
        `${dampak.persen_adopsi_ai_aktif ?? 0}% aktif AI`,
        satNote,
      ],
      [
        "Pola Kerja Terbanyak",
        topModelLabel,
        fourthSub,
      ],
    ];

    for (const [lbl, val, sub] of kpiItems) {
      const cell = element("div", "", "wb-kpi-cell");
      cell.append(
        element("span", lbl, "wb-kpi-label"),
        element("strong", val, "wb-kpi-value"),
        element("span", sub, "wb-kpi-sub"),
      );
      kpiStrip.append(cell);
    }
    kpiHost.append(kpiStrip);
  }

  // Baris Konteks Prioritas Skill (Jalur Karier) atau Lensa Profesi Pemakai (Fokus 1 Skill)
  const focusBar = element("div", "", "wb-focus-bar");
  const focusHead = element("div", "", "wb-focus-head");
  const track = element("div", "", "wb-priority-track");

  if (isCareer) {
    focusHead.append(
      element("strong", `Urutan Prioritas Skill ${roleTitle}`),
      element("span", "Kuasai satu per satu dari prioritas pertama. Klik urutan berikutnya kapan saja untuk berganti fokus."),
    );

    const ownedSkills = (profil.skill || []).map((s) => s.trim()).filter(Boolean);
    if (ownedSkills.length) {
      const ownedChip = element("div", "", "wb-priority-chip is-owned");
      ownedChip.append(
        element("span", "Sudah dikuasai", "wb-chip-step"),
        element("strong", ownedSkills.map(formatSkillDisplay).join(", "), "wb-chip-title"),
        element("span", "Dilewati otomatis", "wb-chip-meta"),
      );
      track.append(ownedChip);
    }

    const allRanked = data.kandidat_skill?.length ? data.kandidat_skill : (activeGap ? [activeGap] : []);
    const activeIdx = Math.max(0, allRanked.findIndex((s) => s.skill === activeGap?.skill));
    const visibleStages = allRanked.slice(activeIdx, activeIdx + 4);

    visibleStages.forEach((sk, idx) => {
      const isCurrent = idx === 0;
      const stepNo = idx + 1;
      const freqMeta = sk.total_kursus
        ? `${sk.jumlah_kursus}/${sk.total_kursus} praktisi memakai`
        : "Keahlian inti";

      if (isCurrent) {
        const activeChip = element("div", "", "wb-priority-chip is-active");
        activeChip.append(
          element("span", `Prioritas ${stepNo} · Fokus Rencana Ini`, "wb-chip-step"),
          element("strong", formatSkillDisplay(sk.label), "wb-chip-title"),
          element("span", freqMeta, "wb-chip-meta"),
        );
        track.append(activeChip);
      } else {
        const stepBtn = element("button", "", "wb-priority-chip is-action");
        stepBtn.type = "button";
        stepBtn.append(
          element("span", `Prioritas ${stepNo}`, "wb-chip-step"),
          element("strong", formatSkillDisplay(sk.label), "wb-chip-title"),
          element("span", `${freqMeta} · Ganti ke skill ini`, "wb-chip-cta"),
        );
        stepBtn.addEventListener("click", () => {
          const learnedSoFar = [
            ...ownedSkills,
            ...allRanked.slice(0, activeIdx + idx).map((item) => item.label),
          ];
          const uniqueLearned = Array.from(new Set(learnedSoFar)).join(", ");
          applyProfileToSimulator({
            preferensi: "karier",
            target: roleTitle,
            skill: uniqueLearned,
            jam: profil.jam,
            minggu: profil.minggu,
            pertanyaan: `Utamakan tolok ukur ${sk.label} untuk karier ${roleTitle}.`,
          }, true);
        });
        track.append(stepBtn);
      }
    });
  } else {
    focusHead.append(
      element("strong", `Peluang Karier Pemakai ${activeSkill}`),
      element("span", `Latihan minggu ini memakai studi kasus ${course.posisi}. Klik profesi mana pun untuk menyusun jalur karier lengkapnya.`),
    );

    const relatedRoles = Array.isArray(pasar.peran_terkait) && pasar.peran_terkait.length
      ? pasar.peran_terkait.slice(0, 4)
      : [{ posisi: course.posisi, jumlah: pasar.jumlah_sampel || 1 }];

    relatedRoles.forEach((rk, idx) => {
      const isActiveContext = rk.posisi === course.posisi;
      const roleBtn = element("button", "", `wb-priority-chip is-action${isActiveContext ? " is-active-lens" : ""}`);
      roleBtn.type = "button";
      roleBtn.append(
        element("span", isActiveContext ? "Konteks Latihan Saat Ini" : `Peluang Karier #${idx + 1}`, "wb-chip-step"),
        element("strong", rk.posisi, "wb-chip-title"),
        element("span", `${rk.jumlah} praktisi · Buka jalur karier`, "wb-chip-cta"),
      );
      roleBtn.addEventListener("click", () => {
        applyProfileToSimulator({
          preferensi: "karier",
          target: rk.posisi,
          skill: activeGap?.label || profil.target,
          jam: profil.jam,
          minggu: profil.minggu,
          pertanyaan: `Saya sudah mempelajari ${activeSkill}, apa skill berikutnya untuk ${rk.posisi}?`,
        }, true);
      });
      track.append(roleBtn);
    });
  }

  focusBar.append(focusHead, track);
  contextHost.append(focusBar);
}

function renderAlternativesAndAdvisor(data) {
  if (!alternativesHost) return;
  alternativesHost.replaceChildren();

  const activeUrl = data.kursus?.[0]?.url || "";
  const budget = data.profil.jam * data.profil.minggu;
  const lastAttempt = data.upaya?.[data.upaya.length - 1];
  const allCands = lastAttempt?.kandidat || [];
  const candidateUrls = allCands.filter((c) => c.jam <= budget).slice(0, 3).map((c) => c.url);
  if (!candidateUrls.length && activeUrl) candidateUrls.push(activeUrl);

  const advisorShell = element("div", "", "wb-advisor-shell");

  const qaBox = element("div", "", "followup-qa-box");
  const qaLabel = element("label", "Tanya asisten seputar perbandingan gaji, lokasi, atau pola kerja kandidat", "wb-qa-label");
  qaLabel.setAttribute("for", "wb-followup-qa-input");
  qaBox.append(
    qaLabel,
    element("p", "Jawaban diambil murni dari data profil kandidat praktisi yang terverifikasi untuk targetmu.", "detail-note"),
  );
  const qaForm = element("form", "", "followup-qa-form");
  const qaInput = element("input");
  qaInput.id = "wb-followup-qa-input";
  qaInput.type = "text";
  qaInput.maxLength = 300;
  qaInput.required = true;
  qaInput.placeholder = "Contoh: Profil mana yang kerja remote atau punya gaji awal tertinggi?";
  const qaBtn = element("button", "Tanya Asisten", "btn-dark-primary");
  qaBtn.type = "submit";
  const qaReply = element("div", "", "followup-qa-reply");
  qaReply.hidden = true;

  qaForm.append(qaInput, qaBtn);
  qaForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const qVal = qaInput.value.trim();
    if (!qVal) return;
    qaBtn.disabled = true;
    qaBtn.textContent = "Mencari...";
    qaReply.hidden = false;
    qaReply.replaceChildren(element("p", "Memeriksa profil praktisi...", "detail-note"));
    try {
      const res = await fetch("/api/tanya", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pertanyaan: qVal,
          urls: candidateUrls,
          skill: data.skill_gap?.[0]?.skill || data.profil.target,
          llm_enabled: true,
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Gagal memproses pertanyaan.");
      qaReply.replaceChildren();
      if (out.status === "tidak_tersedia") {
        qaReply.append(element("p", "Pertanyaan tersebut belum termuat pada data profil kandidat ini. Coba tanyakan soal gaji, tool utama, lokasi, pola kerja, atau adopsi AI."));
      } else if (out.rekomendasi) {
        const rec = out.rekomendasi;
        const recLabel = rec.posisi && rec.skala_perusahaan
          ? `${rec.posisi} · ${rec.skala_perusahaan}`
          : cleanHumanText(rec.judul);
        qaReply.append(
          element("strong", "Tolok ukur praktisi paling relevan:"),
          makeProfileDetailButton(rec, recLabel, "inline-title-btn", data),
          element("p", `${rec.senioritas} · ${formatRupiahFull(rec.gaji_bulanan_idr)}/bln · ${rec.lokasi} (${rec.model_kerja})`),
        );
        if (out.bukti?.kalimat) {
          qaReply.append(element("p", `Kutipan pengalaman: "${cleanHumanText(out.bukti.kalimat)}"`, "detail-note"));
        }
      }
    } catch (err) {
      qaReply.replaceChildren(element("p", err.message, "detail-note"));
    } finally {
      qaBtn.disabled = false;
      qaBtn.textContent = "Tanya Asisten";
    }
  });
  qaBox.append(qaForm, qaReply);
  advisorShell.append(qaBox);

  if (allCands.length > 1) {
    const altWrap = element("div", "", "wb-candidates-block");
    altWrap.append(
      element("h5", `Pilih Kandidat Praktisi Acuan Lainnya (${Math.min(6, allCands.length)} profil)`),
    );

    const tableWrap = element("div", "", "table-scroll-wrap");
    const tbl = element("table", "", "candidate-table");
    const thead = element("thead");
    const htr = element("tr");
    for (const col of ["Peran & Sektor", "Jenjang & Kota", "Gaji Bulanan", "Persiapan", "Tindakan"]) {
      htr.append(element("th", col));
    }
    thead.append(htr);

    const tbody = element("tbody");
    for (const cand of allCands.slice(0, 6)) {
      const tr = element("tr");
      const isCurrent = cand.url === activeUrl;
      const fitsBudget = cand.jam <= budget;

      const tdTitle = element("td");
      const candLabel = cand.posisi && cand.skala_perusahaan
        ? `${cand.posisi} · ${cand.skala_perusahaan}`
        : cleanHumanText(cand.judul);
      tdTitle.append(makeProfileDetailButton(cand, candLabel, "inline-title-btn", data));
      const tdLvl = element("td", `${cand.senioritas} · ${cand.lokasi}`);
      const tdPay = element("td", formatRupiahShort(cand.gaji_bulanan_idr));
      const tdJam = element("td", `${cand.jam} jam`);
      const tdAct = element("td");

      if (isCurrent) {
        tdAct.append(element("strong", "Sedang dipakai"));
      } else if (!fitsBudget) {
        tdAct.append(element("span", `Butuh ${cand.jam} jam`, "detail-note"));
      } else {
        const swapBtn = element("button", "Pakai acuan ini", "cand-swap-btn");
        swapBtn.type = "button";
        swapBtn.addEventListener("click", () => swapActiveCandidate(data, cand));
        tdAct.append(swapBtn);
      }

      tr.append(tdTitle, tdLvl, tdPay, tdJam, tdAct);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    tableWrap.append(tbl);
    altWrap.append(tableWrap);
    advisorShell.append(altWrap);
  }

  alternativesHost.append(advisorShell);
}

function renderResult(data) {
  currentPlanResult = data;
  const isCareer = data.profil.preferensi === "karier";
  const activeSkill = formatSkillDisplay(data.skill_gap?.[0]?.label || data.kursus?.[0]?.tool_utama || data.profil.target);
  const roleTitle = data.peran_resmi || data.profil.target;

  const openOfficeLink = document.querySelector("#act-open-office");
  if (openOfficeLink) {
    openOfficeLink.href = data.task_id ? `/office?task=${encodeURIComponent(data.task_id)}&replay=1` : "/office";
  }
  if (planModeTag) {
    planModeTag.textContent = isCareer ? "Jalur Karier Indonesia" : "Fokus 1 Skill Teknis";
  }
  const titleEl = document.querySelector("#rencana-title");
  if (titleEl) {
    titleEl.textContent = isCareer
      ? `Strategi Karier: ${roleTitle}`
      : `Strategi Penguasaan Skill: ${formatSkillDisplay(data.profil.target)}`;
  }
  if (resultSubcopy) {
    const budget = data.profil.jam * data.profil.minggu;
    const sampleCount = data.analisis_gaji?.jumlah_sampel;
    const sampleInfo = sampleCount ? ` · Acuan ${sampleCount} praktisi di Indonesia` : "";
    const focusInfo = isCareer ? `Fokus pertama: ${activeSkill} · ` : "";
    resultSubcopy.textContent = `${focusInfo}Target ${data.profil.jam} jam/minggu × ${data.profil.minggu} minggu (kuota ${budget} jam)${sampleInfo}`;
  }

  setCalendarDrawerOpen(false);
  activateProofTab("case", false);

  renderModeContextSection(data);
  renderPacingScheduleSection(data);
  renderSpotlightSection(data);
  renderMarketLadderSection(data);
  renderAlternativesAndAdvisor(data);
  navraaInteractive?.syncWithPlanResult?.(data);
}

function makePlanActionBtn(text, onClick, primary = false) {
  const btn = element("button", text, primary ? "btn-dark-primary" : "btn-light-secondary");
  btn.type = "button";
  btn.addEventListener("click", onClick);
  return btn;
}

function renderNoPlan(data) {
  const { profil, status_rencana: status, jam_kursus_terpendek: minimum } = data;
  const career = profil.preferensi === "karier";
  const title = document.querySelector("#no-plan-title");
  const copy = document.querySelector("#no-plan-copy");
  const editTarget = () => {
    form.elements.target.focus();
    form.elements.target.select();
  };
  noPlanActions.replaceChildren();
  if (noPlanMarket) noPlanMarket.replaceChildren();

  if (noPlanMarket && data.analisis_gaji?.jumlah_sampel) {
    const ps = data.analisis_gaji;
    const ai = data.analisis_ai || {};
    const note = element(
      "p",
      `Gambaran pasar untuk ${data.peran_resmi || profil.target}: Median gaji awal ${formatRupiahFull(ps.median_gaji_junior_idr)}/bln (median keseluruhan ${formatRupiahFull(ps.median_gaji_bulanan_idr)}/bln, ${ai.persen_adopsi_ai_aktif ?? 0}% praktisi aktif memakai AI).`,
      "detail-note",
    );
    noPlanMarket.append(note);
  }

  if (status === "waktu_kurang" && minimum) {
    const weeks = Math.ceil(minimum / profil.jam);
    title.textContent = "Kuota waktu persiapanmu perlu ditambah sedikit";
    copy.textContent = `Tolok ukur persiapan paling ringkas untuk target ini membutuhkan ${minimum} jam, sedangkan total waktu yang kamu siapkan ${profil.jam * profil.minggu} jam. Dengan ${profil.jam} jam per minggu, cukup siapkan ${weeks} minggu.`;
    noPlanActions.append(makePlanActionBtn(`Ubah jadi ${weeks} minggu & susun strategi`, () => {
      form.elements.jam.value = String(profil.jam);
      form.elements.minggu.value = String(weeks);
      updateBudgetReadout();
      submitPlan();
    }, true));
  } else if (status === "skill_sudah_dikuasai") {
    title.textContent = "Seluruh skill utama pada karier ini sudah kamu miliki";
    copy.textContent = "Semua tool utama untuk karier ini di data survei sudah tercantum pada daftar skill yang kamu kuasai. Kosongkan sebagian skill untuk melihat tolok ukur portofolio atau pilih karier lanjutan.";
  } else {
    title.textContent = career ? "Profesi karier ini belum tercakup di data survei" : "Skill teknis ini belum tercakup di data survei";
    copy.textContent = career
      ? `Data survei saat ini mencakup 12 profesi teknologi utama di Indonesia (seperti UI/UX Designer, Data Scientist, Backend, Frontend, ML Engineer, Product Manager, dan Cybersecurity) serta belum memuat "${profil.target}".`
      : `Data survei belum memuat tool khusus "${profil.target}". Pilih salah satu dari 23 tool teknis yang dipakai praktisi Indonesia di bawah ini.`;
    const catalog = career ? roleCatalog : skillCatalog;
    const related = relatedTargets(catalog, searchText(profil.target));
    const options = (related.length ? related : catalog).slice(0, 3);
    for (const option of options) {
      noPlanActions.append(makePlanActionBtn(
        `Coba ${option.label}`,
        () => chooseTarget(option, profil.preferensi),
        true,
      ));
    }
  }

  if (career && status !== "waktu_kurang") {
    noPlanActions.append(makePlanActionBtn("Pilih 1 skill teknis", () => {
      form.elements.preferensi.value = "skill";
      updatePreference();
      editTarget();
    }));
  }
  noPlanActions.append(makePlanActionBtn(career ? "Ubah karier tujuan" : "Ganti skill tujuan", editTarget));
  noPlan.hidden = false;
  return title.textContent;
}

// 8. Pelacak Live 6 Agen Spesialis di Bawah Koordinator
const USER_PROGRESS_STEPS = [
  ["Pemetaan_Karier", "1. Pemetaan karier"],
  ["Pencarian_Profil_RAG", "2. Pencarian acuan praktisi"],
  ["Analis_Pasar_Gaji", "3. Benchmark gaji IDR"],
  ["Analis_Dampak_AI", "4. Dampak & premi AI"],
  ["Validasi_Data", "5. Verifikasi data"],
  ["Penyusun_Strategi", "6. Tahapan mingguan"],
];
const USER_STEP_STAGE_COPY = {
  Pemetaan_Karier: "Memetakan target karier dan urutan prioritas skill di pasar kerja Indonesia...",
  Pencarian_Profil_RAG: "Mencari profil praktisi nyata yang sesuai dengan target dan kuota waktumu...",
  Analis_Pasar_Gaji: "Menghitung median gaji Rupiah, tangga senioritas, dan kecocokan jenjang...",
  Analis_Dampak_AI: "Menganalisis tingkat adopsi AI harian dan premi keahlian AI di Indonesia...",
  Validasi_Data: "Memverifikasi kecocokan gaji, tool utama, dan pengalaman kerja praktisi...",
  Penyusun_Strategi: "Menyusun tahapan persiapan mingguan dan target portofolio sesuai waktu luangmu...",
};

const liveStageEl = document.querySelector("#live-console-stage");
const liveGridEl = document.querySelector("#live-agent-grid");

function resetLiveProgress() {
  if (!liveGridEl) return;
  if (liveStageEl) liveStageEl.textContent = "Koordinator sedang membagi tugas ke 6 agen spesialis...";
  liveGridEl.replaceChildren();

  for (const [id, label] of USER_PROGRESS_STEPS) {
    const li = element("li", "", "live-step-item");
    li.dataset.agentBox = id;
    li.dataset.state = "idle";
    const st = element("span", "Menunggu");
    st.dataset.agentMeta = id;
    li.append(element("strong", label), st);
    liveGridEl.append(li);
  }
}

function applyLiveProgressEvent(ev) {
  if (ev.type === "node_start") {
    const box = liveGridEl?.querySelector(`[data-agent-box="${ev.agent}"]`);
    const meta = liveGridEl?.querySelector(`[data-agent-meta="${ev.agent}"]`);
    if (box) box.dataset.state = ev.revisi ? "revising" : "running";
    if (meta) meta.textContent = ev.revisi ? "Menyesuaikan..." : "Diproses";
    if (liveStageEl && USER_STEP_STAGE_COPY[ev.agent]) {
      liveStageEl.textContent = USER_STEP_STAGE_COPY[ev.agent];
    }
  } else if (ev.type === "node_end") {
    const box = liveGridEl?.querySelector(`[data-agent-box="${ev.agent}"]`);
    const meta = liveGridEl?.querySelector(`[data-agent-meta="${ev.agent}"]`);
    if (box) box.dataset.state = "done";
    if (meta) meta.textContent = "Selesai";
  }
}

async function runPlanStreamOrFallback(payload) {
  const res = await fetch("/api/office/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    if (res.status === 409) {
      const syncRes = await fetch("/api/rencana", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const syncJson = await syncRes.json();
      if (!syncRes.ok) throw new Error(syncJson.error || "Gagal menyusun strategi karier.");
      return syncJson;
    }
    const errObj = await res.json().catch(() => ({}));
    throw new Error(errObj.error || "Gagal memulai analisis strategi karier.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult = null;
  let streamErr = null;

  const handleChunk = (chunk) => {
    const line = chunk.split("\n").find((l) => l.startsWith("data: "));
    if (!line) return;
    let ev;
    try {
      ev = JSON.parse(line.slice(6));
    } catch (_e) {
      return;
    }
    applyLiveProgressEvent(ev);
    if (ev.type === "run_done" && ev.task?.result) {
      finalResult = {
        ...ev.task.result,
        task_id: ev.task.id,
        token_usage: ev.task.token_usage,
        trace: ev.task.trace || [],
      };
    } else if (ev.type === "run_error") {
      streamErr = new Error(ev.error || "Terjadi kendala saat menjalankan alur agen.");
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
    for (const chunk of parts) handleChunk(chunk);
  }
  if (buffer.trim()) handleChunk(buffer);
  if (streamErr) throw streamErr;
  if (!finalResult) throw new Error("Analisis selesai tanpa data hasil.");
  return finalResult;
}

async function submitPlan() {
  if (working || !form) return;

  const raw = Object.fromEntries(new FormData(form));
  const payload = {
    preferensi: raw.preferensi,
    target: String(raw.target || "").trim(),
    skill: raw.skill || "",
    jam: Number(raw.jam),
    minggu: Number(raw.minggu),
    pertanyaan: raw.pertanyaan || "",
    maks_revisi: 1,
    llm_enabled: true,
  };

  working = true;
  submitBtn.disabled = true;
  if (sampleBtn) sampleBtn.disabled = true;
  submitBtn.firstElementChild.textContent = "Menganalisis...";
  errorMessage.hidden = true;
  resultsFlow.hidden = true;
  noPlan.hidden = true;
  emptyState.hidden = false;
  resetLiveProgress();
  setResultStatus("Sedang dianalisis", "busy");
  announcement.textContent = "Sedang menganalisis data karier dan gaji Indonesia.";

  try {
    const result = await runPlanStreamOrFallback(payload);
    emptyState.hidden = true;
    hasResult = (result.kursus?.length || 0) > 0;
    if (hasResult) {
      renderResult(result);
      resultsFlow.hidden = false;
      announcement.textContent = "Strategi karier dan tahapan mingguanmu sudah siap.";
    } else {
      currentPlanResult = result;
      announcement.textContent = renderNoPlan(result);
      noPlan.focus({ preventScroll: true });
    }
  } catch (error) {
    errorMessage.textContent = /failed to fetch|networkerror/i.test(error.message)
      ? "Koneksi ke server lokal terputus. Pastikan aplikasi berjalan lalu coba lagi."
      : error.message;
    errorMessage.hidden = false;
    emptyState.hidden = true;
    resultsFlow.hidden = !hasResult;
  } finally {
    submitBtn.firstElementChild.textContent = "Susun Strategi";
    submitBtn.disabled = false;
    if (sampleBtn) sampleBtn.disabled = false;
    working = false;
  }
}

form?.addEventListener("submit", (event) => {
  event.preventDefault();
  submitPlan();
});

// 9. Direktori & Pembanding 480 Profil Karier & Gaji Indonesia (#katalog)
const catalogFormEl = document.querySelector("#catalog-filter-form");
const catalogQueryEl = document.querySelector("#catalog-query");
const catalogKategoriEl = document.querySelector("#catalog-kategori");
const catalogLevelEl = document.querySelector("#catalog-level");
const catalogModelKerjaEl = document.querySelector("#catalog-model-kerja");
const catalogMaksJamEl = document.querySelector("#catalog-maks-jam");
const catalogResetBtn = document.querySelector("#catalog-reset-btn");
const catalogGridEl = document.querySelector("#catalog-results-grid");
const catalogMetaEl = document.querySelector("#catalog-status-meta");
const catalogPaginationEl = document.querySelector("#catalog-pagination");
const topicChipButtons = Array.from(document.querySelectorAll("[data-cat-topic]"));

const compareTrayEl = document.querySelector("#compare-tray");
const compareTitleEl = document.querySelector("#compare-tray-title");
const compareHostEl = document.querySelector("#compare-table-host");
const compareClearBtn = document.querySelector("#compare-clear-btn");
const compareQaForm = document.querySelector("#compare-qa-form");
const compareQaInput = document.querySelector("#compare-qa-input");
const compareQaSubmit = document.querySelector("#compare-qa-submit");
const compareQaOutput = document.querySelector("#compare-qa-output");

const CATALOG_PAGE_SIZE = 9;
let catalogPage = 1;
let catalogTotalPages = 1;
let catalogDebounce = null;
let comparedCourses = [];
let lastCatalogCourses = [];

function syncTopicChipPressed(activeCategory) {
  const norm = String(activeCategory || "").trim().toLowerCase();
  for (const chip of topicChipButtons) {
    const targetCat = String(chip.dataset.catTopic || "").trim().toLowerCase();
    const isPressed = norm ? norm === targetCat : targetCat === "";
    chip.setAttribute("aria-pressed", String(isPressed));
  }
}

for (const chip of topicChipButtons) {
  chip.addEventListener("click", () => {
    const topic = chip.dataset.catTopic || "";
    if (catalogKategoriEl) {
      catalogKategoriEl.value = topic || "all";
    }
    if (catalogQueryEl && !topic) {
      catalogQueryEl.value = "";
    }
    syncTopicChipPressed(topic);
    catalogPage = 1;
    fetchCatalogExplorer();
  });
}

function toggleCompareCourse(course) {
  const idx = comparedCourses.findIndex((c) => c.url === course.url);
  if (idx >= 0) {
    comparedCourses.splice(idx, 1);
  } else {
    if (comparedCourses.length >= 3) comparedCourses.shift();
    comparedCourses.push(course);
  }
  renderCompareTray();
  renderCatalogGrid(lastCatalogCourses);
}

function renderCompareTray() {
  if (!compareTrayEl || !compareHostEl) return;
  if (!comparedCourses.length) {
    compareTrayEl.hidden = true;
    if (compareQaOutput) compareQaOutput.hidden = true;
    return;
  }
  compareTrayEl.hidden = false;
  if (compareTitleEl) {
    compareTitleEl.textContent = `Perbandingan Profil Praktisi (${comparedCourses.length} dari maks 3 profil)`;
  }

  const weeklyHours = Math.max(1, Number(form?.elements.jam?.value) || 4);
  const tbl = element("table", "", "compare-matrix");
  const thead = element("thead");
  const headRow = element("tr");
  headRow.append(element("th", "Aspek Perbandingan"));
  for (const c of comparedCourses) {
    const td = element("td");
    const box = element("div", "", "compare-col-head");
    const colLabel = c.posisi && c.skala_perusahaan ? `${c.posisi} · ${c.skala_perusahaan}` : cleanHumanText(c.judul);
    box.append(makeProfileDetailButton(c, colLabel, "inline-title-btn"));
    const rm = element("button", "Hapus", "compare-remove-btn");
    rm.type = "button";
    rm.addEventListener("click", () => toggleCompareCourse(c));
    box.append(rm);
    td.append(box);
    headRow.append(td);
  }
  thead.append(headRow);

  const tbody = element("tbody");
  const rowsSpec = [
    ["Jenjang & Pengalaman", (c) => `${c.senioritas} (${c.pengalaman_tahun ?? 0} tahun)`],
    ["Gaji Pokok Bulanan", (c) => `${formatRupiahFull(c.gaji_bulanan_idr)}/bln`],
    ["Kompensasi Tahunan", (c) => `${formatRupiahFull(c.kompensasi_tahunan_idr)}/thn`],
    ["Tool / Skill Utama", (c) => c.tool_utama || (c.skill || []).join(", ") || "-"],
    ["Perusahaan & Lokasi", (c) => `${c.skala_perusahaan} · ${c.lokasi} (${c.model_kerja})`],
    ["Adopsi & Premi AI", (c) => `${c.adopsi_ai} (Indeks premi ${c.premi_ai})`],
    ["Kepuasan & Cari Kerja", (c) => `Kepuasan ${c.skor_kepuasan}/5 · Cari kerja ${c.durasi_cari_kerja_bulan} bln`],
    ["Ulasan Praktisi", (c) => c.ulasan || "-"],
  ];
  for (const [label, getter] of rowsSpec) {
    const tr = element("tr");
    tr.append(element("th", label));
    for (const c of comparedCourses) {
      tr.append(element("td", getter(c)));
    }
    tbody.append(tr);
  }

  const actTr = element("tr");
  actTr.append(element("th", "Tindakan"));
  for (const c of comparedCourses) {
    const td = element("td");
    const btn = element("button", `Susun Karier ${c.posisi}`, "btn-dark-primary");
    btn.type = "button";
    btn.addEventListener("click", () => {
      const neededWeeks = Math.max(4, Math.ceil((c.jam || 16) / weeklyHours));
      applyProfileToSimulator({
        preferensi: "karier",
        target: c.posisi,
        skill: "",
        jam: weeklyHours,
        minggu: neededWeeks,
        pertanyaan: `Gunakan acuan karier ${c.posisi} di ${c.skala_perusahaan}.`,
      }, true);
    });
    td.append(btn);
    actTr.append(td);
  }
  tbody.append(actTr);

  tbl.append(thead, tbody);
  compareHostEl.replaceChildren(tbl);
}

compareClearBtn?.addEventListener("click", () => {
  comparedCourses = [];
  renderCompareTray();
  renderCatalogGrid(lastCatalogCourses);
});

compareQaForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!comparedCourses.length || !compareQaInput || !compareQaOutput) return;
  const q = compareQaInput.value.trim();
  if (!q) return;
  compareQaSubmit.disabled = true;
  compareQaSubmit.textContent = "Membandingkan...";
  compareQaOutput.hidden = false;
  compareQaOutput.replaceChildren(element("p", "Membandingkan profil praktisi yang kamu tandai...", "detail-note"));
  try {
    const res = await fetch("/api/tanya", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pertanyaan: q,
        urls: comparedCourses.map((c) => c.url),
        llm_enabled: true,
      }),
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || "Gagal membandingkan profil.");
    compareQaOutput.replaceChildren();
    if (out.status === "tidak_tersedia") {
      compareQaOutput.append(element("p", "Aspek tersebut belum termuat pada data profil. Coba tanyakan perbandingan gaji, pola kerja, lokasi, tool utama, atau adopsi AI."));
    } else if (out.rekomendasi) {
      const rec = out.rekomendasi;
      const recLabel = rec.posisi && rec.skala_perusahaan ? `${rec.posisi} · ${rec.skala_perusahaan}` : cleanHumanText(rec.judul);
      compareQaOutput.append(
        element("strong", "Profil praktisi paling sesuai:"),
        makeProfileDetailButton(rec, recLabel, "inline-title-btn"),
        element("p", `${rec.senioritas} · ${formatRupiahFull(rec.gaji_bulanan_idr)}/bln · ${rec.lokasi} (${rec.model_kerja})`),
      );
      if (out.bukti?.kalimat) {
        compareQaOutput.append(element("p", `Catatan pengalaman: "${cleanHumanText(out.bukti.kalimat)}"`, "detail-note"));
      }
    }
  } catch (err) {
    compareQaOutput.replaceChildren(element("p", err.message, "detail-note"));
  } finally {
    compareQaSubmit.disabled = false;
    compareQaSubmit.textContent = "Tanya Asisten";
  }
});

function renderCatalogGrid(items) {
  if (!catalogGridEl) return;
  catalogGridEl.replaceChildren();
  if (!items.length) {
    catalogGridEl.append(element(
      "div",
      "Belum ada profil praktisi yang cocok dengan kombinasi filter ini. Klik Reset atau gunakan kata kunci profesi dan skill lain.",
      "catalog-empty",
    ));
    return;
  }

  const weeklyHours = Math.max(1, Number(form?.elements.jam?.value) || 4);
  for (const course of items) {
    const isCompared = comparedCourses.some((c) => c.url === course.url);
    const card = element("article", "", "catalog-course-card");
    card.dataset.compared = String(isCompared);

    const top = element("div", "", "cc-top");

    const metaLine = element("div", "", "cc-meta-line");
    metaLine.append(element("span", `${formatGeneralLocation(course.lokasi)} · ${formatGeneralWorkMode(course.model_kerja)}`, "cc-meta-text"));
    if (typeof course.skor === "number") {
      metaLine.append(element("span", `${Math.round(course.skor * 100)}% relevan`, "cc-score-tag"));
    }

    const titleBtn = makeProfileDetailButton(course, formatGeneralCardTitle(course), "cc-title-link");
    const payStrip = element(
      "p",
      `${formatRupiahShort(course.gaji_bulanan_idr)}/bln · ${formatRupiahShort(course.kompensasi_tahunan_idr)}/thn`,
      "cc-pay-strip",
    );
    top.append(metaLine, titleBtn, payStrip);

    const toolName = course.tool_utama || (course.skill || [])[0];
    const skillsWrap = element("div", "", "cc-skills");
    if (toolName) {
      const chip = element("button", `Tool: ${toolName}`, "cc-skill-chip");
      chip.type = "button";
      chip.title = `Susun strategi penguasaan ${toolName}`;
      chip.addEventListener("click", () => {
        applyProfileToSimulator({
          preferensi: "skill",
          target: toolName,
          skill: "",
          jam: weeklyHours,
          minggu: Math.max(4, Math.ceil((course.jam || 16) / weeklyHours)),
          pertanyaan: `Bagaimana prospek gaji dan penerapan ${toolName} di Indonesia?`,
        }, true);
      });
      skillsWrap.append(chip);
    }
    if (course.adopsi_ai) {
      const aiTag = element("span", formatGeneralAiAdoption(course.adopsi_ai), "cc-ai-tag");
      aiTag.title = `Adopsi alat bantu AI sesuai data survei: ${course.adopsi_ai}`;
      skillsWrap.append(aiTag);
    }
    if (skillsWrap.childNodes.length) {
      top.append(skillsWrap);
    }

    if (course.ulasan) {
      top.append(element("p", `"${course.ulasan}"`, "cc-quote-preview"));
    }

    const actions = element("div", "", "cc-actions");
    const simBtn = element("button", "Susun Karier Ini", "btn-dark-primary");
    simBtn.type = "button";
    simBtn.addEventListener("click", () => {
      applyProfileToSimulator({
        preferensi: "karier",
        target: course.posisi,
        skill: "",
        jam: weeklyHours,
        minggu: Math.max(4, Math.ceil((course.jam || 16) / weeklyHours)),
        pertanyaan: `Gunakan acuan karier ${course.posisi} (${course.model_kerja}) di Indonesia.`,
      }, true);
    });

    const cmpBtn = element("button", isCompared ? "Dibandingkan" : "Bandingkan", "btn-light-secondary");
    cmpBtn.type = "button";
    cmpBtn.setAttribute("aria-pressed", String(isCompared));
    cmpBtn.addEventListener("click", () => toggleCompareCourse(course));

    actions.append(simBtn, cmpBtn);
    card.append(top, actions);
    catalogGridEl.append(card);
  }
}

function buildPaginationSlots(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis-end", totalPages];
  }
  if (currentPage >= totalPages - 3) {
    return [1, "ellipsis-start", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "ellipsis-start", currentPage - 1, currentPage, currentPage + 1, "ellipsis-end", totalPages];
}

function goToCatalogPage(nextPage) {
  const clamped = Math.max(1, Math.min(catalogTotalPages, Number(nextPage) || 1));
  if (clamped === catalogPage) return;
  catalogPage = clamped;
  fetchCatalogExplorer({ scrollToGrid: true });
}

function renderCatalogPagination(currentPage, totalPages, totalCocok) {
  if (!catalogPaginationEl) return;
  catalogPaginationEl.replaceChildren();
  if (totalCocok <= CATALOG_PAGE_SIZE || totalPages <= 1) {
    catalogPaginationEl.hidden = true;
    return;
  }
  catalogPaginationEl.hidden = false;

  const infoSpan = element(
    "span",
    `Halaman ${currentPage.toLocaleString("id-ID")} dari ${totalPages.toLocaleString("id-ID")} (${totalCocok.toLocaleString("id-ID")} profil)`,
    "pagination-summary-text",
  );

  const controls = element("div", "", "pagination-pages-cluster");

  const prevBtn = element("button", "Sebelumnya", "pagination-nav-btn");
  prevBtn.type = "button";
  prevBtn.disabled = currentPage <= 1;
  prevBtn.setAttribute("aria-label", "Ke halaman sebelumnya");
  prevBtn.addEventListener("click", () => goToCatalogPage(currentPage - 1));
  controls.append(prevBtn);

  const slots = buildPaginationSlots(currentPage, totalPages);
  for (const slot of slots) {
    if (typeof slot === "string") {
      const dots = element("span", "...", "pagination-ellipsis");
      dots.setAttribute("aria-hidden", "true");
      controls.append(dots);
    } else {
      const pageBtn = element("button", slot.toLocaleString("id-ID"), "pagination-page-btn");
      pageBtn.type = "button";
      const isCurrent = slot === currentPage;
      if (isCurrent) {
        pageBtn.setAttribute("aria-current", "page");
        pageBtn.classList.add("is-active");
      }
      pageBtn.setAttribute("aria-label", `Halaman ${slot}`);
      pageBtn.addEventListener("click", () => goToCatalogPage(slot));
      controls.append(pageBtn);
    }
  }

  const nextBtn = element("button", "Berikutnya", "pagination-nav-btn");
  nextBtn.type = "button";
  nextBtn.disabled = currentPage >= totalPages;
  nextBtn.setAttribute("aria-label", "Ke halaman berikutnya");
  nextBtn.addEventListener("click", () => goToCatalogPage(currentPage + 1));
  controls.append(nextBtn);

  catalogPaginationEl.append(infoSpan, controls);

  if (totalPages > 7) {
    const jumpForm = element("form", "", "pagination-jump-form");
    const jumpLabel = element("label", "Ke hal.", "pagination-jump-label");
    jumpLabel.setAttribute("for", "catalog-page-jump-input");
    const jumpInput = element("input", "", "pagination-jump-input");
    jumpInput.id = "catalog-page-jump-input";
    jumpInput.type = "number";
    jumpInput.min = "1";
    jumpInput.max = String(totalPages);
    jumpInput.value = String(currentPage);
    jumpInput.setAttribute("aria-label", `Masukkan nomor halaman antara 1 sampai ${totalPages}`);
    const jumpBtn = element("button", "Buka", "pagination-jump-btn");
    jumpBtn.type = "submit";
    jumpForm.append(jumpLabel, jumpInput, jumpBtn);
    jumpForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      goToCatalogPage(Number(jumpInput.value));
    });
    catalogPaginationEl.append(jumpForm);
  }
}

async function fetchCatalogExplorer({ scrollToGrid = false } = {}) {
  if (!catalogGridEl) return;
  const params = new URLSearchParams();
  const q = catalogQueryEl?.value.trim() || "";
  if (q) params.set("q", q);
  if (catalogKategoriEl?.value && catalogKategoriEl.value !== "all") params.set("kategori", catalogKategoriEl.value);
  if (catalogLevelEl?.value && catalogLevelEl.value !== "all") params.set("level", catalogLevelEl.value);
  if (catalogModelKerjaEl?.value && catalogModelKerjaEl.value !== "all") params.set("model_kerja", catalogModelKerjaEl.value);
  if (catalogMaksJamEl?.value) params.set("maks_jam", catalogMaksJamEl.value);
  params.set("limit", String(CATALOG_PAGE_SIZE));
  params.set("page", String(catalogPage));

  if (catalogMetaEl) catalogMetaEl.textContent = "Memuat profil...";

  try {
    const res = await fetch(`/api/katalog?${params.toString()}`);
    if (!res.ok) throw new Error("Gagal memuat data profil.");
    const data = await res.json();
    lastCatalogCourses = data.kursus || [];
    catalogPage = Number(data.page) || catalogPage;
    catalogTotalPages = Number(data.total_pages) || Math.max(1, Math.ceil((data.total_cocok || 0) / CATALOG_PAGE_SIZE));
    renderCatalogGrid(lastCatalogCourses);

    if (catalogMetaEl) {
      if (data.total_cocok > 0) {
        const startNo = ((catalogPage - 1) * CATALOG_PAGE_SIZE) + 1;
        const endNo = Math.min(data.total_cocok, startNo + lastCatalogCourses.length - 1);
        catalogMetaEl.textContent = `Menampilkan ${startNo.toLocaleString("id-ID")}-${endNo.toLocaleString("id-ID")} dari ${data.total_cocok.toLocaleString("id-ID")} profil cocok`;
      } else {
        catalogMetaEl.textContent = "0 profil cocok";
      }
    }
    renderCatalogPagination(catalogPage, catalogTotalPages, data.total_cocok || 0);

    if (scrollToGrid) {
      const anchorEl = catalogFormEl || catalogGridEl;
      anchorEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (_err) {
    if (catalogMetaEl) catalogMetaEl.textContent = "Data profil belum dapat dimuat";
    if (catalogPaginationEl) catalogPaginationEl.hidden = true;
    catalogGridEl.replaceChildren(
      element("div", "Gagal memuat data survei. Pastikan server lokal berjalan lalu muat ulang halaman.", "catalog-empty"),
    );
  }
}

if (catalogFormEl) {
  catalogFormEl.addEventListener("submit", (e) => {
    e.preventDefault();
    catalogPage = 1;
    fetchCatalogExplorer();
  });
  catalogQueryEl?.addEventListener("input", () => {
    catalogPage = 1;
    clearTimeout(catalogDebounce);
    catalogDebounce = setTimeout(() => fetchCatalogExplorer(), 220);
  });
  catalogKategoriEl?.addEventListener("change", () => {
    syncTopicChipPressed(catalogKategoriEl.value === "all" ? "" : catalogKategoriEl.value);
    catalogPage = 1;
    fetchCatalogExplorer();
  });
  for (const sel of [catalogLevelEl, catalogModelKerjaEl, catalogMaksJamEl]) {
    sel?.addEventListener("change", () => {
      catalogPage = 1;
      fetchCatalogExplorer();
    });
  }
  catalogResetBtn?.addEventListener("click", () => {
    catalogFormEl.reset();
    syncTopicChipPressed("");
    catalogPage = 1;
    fetchCatalogExplorer();
  });
  fetchCatalogExplorer();
}

// 10. Ilustrasi Mosaik Visual Bergaya Simile (18x6 Palet Maskot Nusantara Non-Interaktif)
function initCatalogMosaicShowcase() {
  const grid = document.querySelector("#catalog-mosaic-grid");
  if (!grid) return;

  const COLS = 18;
  const ROWS = 6;
  const tiles = [];

  function targetShade(r, c) {
    const wave = Math.sin(c * 0.62 + r * 0.95) + Math.cos(c * 0.37 - r * 1.15);
    const hash = ((r * 31 + c * 17 + 11) % 17) / 17;
    const score = wave * 0.36 + hash * 0.64;
    if (score > 0.78) return 5;
    if (score > 0.56) return 4;
    if (score > 0.35) return 3;
    if (score > 0.16) return 2;
    if (score > -0.04) return 1;
    return 0;
  }

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const cell = document.createElement("span");
      cell.className = "simile-tile";
      const finalShade = targetShade(r, c);
      cell.dataset.shade = String(reducedMotion ? finalShade : (finalShade + 2) % 6);
      grid.append(cell);
      tiles.push({ cell, r, c, finalShade });
    }
  }

  if (reducedMotion || typeof IntersectionObserver === "undefined") {
    for (const t of tiles) t.cell.dataset.shade = String(t.finalShade);
    return;
  }

  let revealed = false;
  const observer = new IntersectionObserver((entries) => {
    if (revealed || !entries.some((e) => e.isIntersecting)) return;
    revealed = true;
    observer.disconnect();
    for (const t of tiles) {
      const delayMs = (t.c * 65) + (t.r * 45);
      setTimeout(() => {
        t.cell.dataset.shade = String((t.finalShade + 1) % 6);
      }, delayMs);
      setTimeout(() => {
        t.cell.dataset.shade = String(t.finalShade);
      }, delayMs + 950);
    }
  }, { threshold: 0.25 });

  observer.observe(grid);
}

navraaInteractive = initNavraaInteractiveSection({
  initialWeeklyHours: Math.max(1, Number(form?.elements.jam?.value) || 4),
  onRunPreset(rawSpec) {
    applyProfileToSimulator(parseGoalSpec(rawSpec), true);
  },
  onApplyWeeklyHours(hours, dayNames) {
    if (!form) return;
    form.elements.jam.value = String(hours);
    updateBudgetReadout();
    const existingTarget = (form.elements.target.value || "").trim();
    if (existingTarget) {
      submitPlan();
      return;
    }
    setSpaView("rencana", { scrollTop: true });
    setTimeout(() => {
      form.elements.target?.focus({ preventScroll: true });
      if (targetHint) {
        const dayInfo = dayNames ? ` (${dayNames})` : "";
        targetHint.textContent = `Kuota ${hours} jam/minggu dari hari pilihanmu${dayInfo} sudah diterapkan. Pilih karier atau skill tujuanmu lalu klik Susun Strategi.`;
      }
    }, 260);
  },
  onOpenPlanWeek(weekNo) {
    setSpaView("rencana", { scrollTop: false });
    if (typeof openActivePlanWeek === "function") {
      openActivePlanWeek(weekNo);
    }
  },
  onJumpToPlanner() {
    setSpaView("rencana", { scrollTop: true });
    setTimeout(() => form?.elements.target?.focus({ preventScroll: true }), 260);
  },
});

initCatalogMosaicShowcase();

// 10. Chatbot Karier Multi-Turn berbasis Data Praktisi & Tim 7 Agen (#asisten-chat)
const CHAT_DEFAULT_SUGGESTIONS = [
  "Saya mau jadi UI/UX Designer, waktu luang 4 jam/minggu",
  "Bandingkan gaji UI/UX Designer dan Data Scientist",
  "Karier apa yang banyak WFH Remote untuk pemula?",
  "Bagaimana pengaruh alat bantu AI untuk Data Analyst?",
];

function createChatAvatarSvg() {
  const box = element("span", "", "chat-avatar");
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H11l-4 3.5V15h-.5A2.5 2.5 0 0 1 5 12.5v-6Z" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/><circle cx="9.5" cy="9.5" r="1.2" fill="#fff"/><circle cx="14.5" cy="9.5" r="1.2" fill="#fff"/></svg>`;
  return box;
}

function initRagChatbot() {
  const thread = document.querySelector("#chat-thread");
  const formEl = document.querySelector("#chat-form");
  const inputEl = document.querySelector("#chat-input");
  const submitEl = document.querySelector("#chat-submit");
  const resetEl = document.querySelector("#chat-reset-btn");
  const suggEl = document.querySelector("#chat-suggestions");
  const contextPill = document.querySelector("#chat-context-pill");
  if (!thread || !formEl || !inputEl || !submitEl || !suggEl) return;

  try {
    chatSessionId = window.sessionStorage.getItem("ngeai_chat_sid") || "";
  } catch (_err) {
    chatSessionId = "";
  }

  function persistSession(id) {
    chatSessionId = id || "";
    try {
      if (chatSessionId) window.sessionStorage.setItem("ngeai_chat_sid", chatSessionId);
      else window.sessionStorage.removeItem("ngeai_chat_sid");
    } catch (_err) {
      // Abaikan jika penyimpanan sesi tidak tersedia
    }
  }

  function scrollThreadBottom() {
    thread.scrollTop = thread.scrollHeight;
  }

  function renderSuggestions(items) {
    suggEl.replaceChildren();
    const list = Array.isArray(items) && items.length ? items : CHAT_DEFAULT_SUGGESTIONS;
    for (const text of list) {
      const btn = element("button", text, "chat-chip-btn");
      btn.type = "button";
      btn.disabled = chatBusy;
      btn.addEventListener("click", () => {
        if (chatBusy) return;
        sendMessage(text);
      });
      suggEl.append(btn);
    }
  }

  function syncSuggestionsDisabled(disabled) {
    for (const b of suggEl.querySelectorAll("button")) b.disabled = disabled;
  }

  function updateContextPill(profil) {
    if (!contextPill) return;
    if (profil && profil.target) {
      const jam = Number(profil.jam) || 4;
      const minggu = Number(profil.minggu) || 4;
      contextPill.textContent = `Konteks: ${profil.target} · ${jam} jam × ${minggu} minggu`;
      contextPill.hidden = false;
    } else {
      contextPill.textContent = "";
      contextPill.hidden = true;
    }
  }

  function appendUserMessage(text) {
    const row = element("div", "", "chat-msg is-user");
    const wrap = element("div", "", "chat-bubble-wrap");
    wrap.append(element("div", text, "chat-bubble"));
    row.append(wrap);
    thread.append(row);
    scrollThreadBottom();
  }

  function appendAssistantMessage(text, extra = {}) {
    const row = element("div", "", "chat-msg is-assistant");
    const wrap = element("div", "", "chat-bubble-wrap");
    wrap.append(element("div", cleanHumanText(text), "chat-bubble"));

    if (Array.isArray(extra.sumber_rag) && extra.sumber_rag.length) {
      const sourcesRow = element("div", "", "chat-sources-row");
      for (const prof of extra.sumber_rag.slice(0, 3)) {
        const card = element("button", "", "chat-source-card");
        card.type = "button";
        card.title = "Buka rincian profil praktisi";
        card.append(
          element("span", formatGeneralCardTitle(prof), "chat-source-title"),
          element(
            "span",
            `${formatRupiahShort(prof.gaji_bulanan_idr)}/bln · ${formatGeneralLocation(prof.lokasi)} · ${formatGeneralWorkMode(prof.model_kerja)}`,
            "chat-source-meta",
          ),
          element("span", formatGeneralAiAdoption(prof.adopsi_ai), "chat-source-ai"),
        );
        card.addEventListener("click", () => openSyllabusModal(prof, extra.rencana || null));
        sourcesRow.append(card);
      }
      wrap.append(sourcesRow);
    }

    if (extra.rencana && (extra.rencana.kursus?.length || extra.jejak_agen?.length)) {
      const callout = element("div", "", "chat-plan-callout");
      const actRow = element("div", "", "chat-plan-actions");
      if (extra.rencana.kursus?.length) {
        actRow.append(element("strong", "Jadwal mingguan & analisis lengkap siap dilihat"));
        const jumpBtn = element("button", "Lihat Rencana Lengkap", "btn-dark-primary chat-plan-jump-btn");
        jumpBtn.type = "button";
        jumpBtn.addEventListener("click", () => {
          setSpaView("rencana", { scrollTop: false });
          setTimeout(() => {
            document.querySelector("#result-content")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        });
        actRow.append(jumpBtn);
      } else {
        actRow.append(element("strong", "Catatan hasil penelusuran tim"));
      }
      callout.append(actRow);

      if (Array.isArray(extra.jejak_agen) && extra.jejak_agen.length) {
        const det = element("details", "", "chat-trace-details");
        det.append(element("summary", `Lihat alur tim (${extra.jejak_agen.length} langkah)`));
        const ol = element("ol", "", "chat-trace-list");
        for (const step of extra.jejak_agen) {
          const li = element("li", `${step.agen}: ${cleanHumanText(step.ringkas)}`, step.ulang ? "is-loop" : "");
          ol.append(li);
        }
        det.append(ol);
        callout.append(det);
      }
      wrap.append(callout);
    }

    row.append(createChatAvatarSvg(), wrap);
    thread.append(row);
    scrollThreadBottom();
    return row;
  }

  function appendTypingIndicator() {
    const row = element("div", "", "chat-msg is-assistant");
    const bubble = element("div", "", "chat-bubble chat-typing");
    bubble.append(
      element("span", "", "chat-typing-dot"),
      element("span", "", "chat-typing-dot"),
      element("span", "", "chat-typing-dot"),
      element("span", "Mencari data praktisi..."),
    );
    const wrap = element("div", "", "chat-bubble-wrap");
    wrap.append(bubble);
    row.append(createChatAvatarSvg(), wrap);
    thread.append(row);
    scrollThreadBottom();
    return row;
  }

  function seedWelcome() {
    thread.replaceChildren();
    appendAssistantMessage(
      "Halo! Saya Asisten Karier NgeAI Yuk. Kamu bisa tanya kisaran gaji, pola kerja WFH/Hybrid, penggunaan alat bantu AI, bandingkan dua profesi, atau langsung minta susunkan rencana belajar mingguan.",
    );
    renderSuggestions(CHAT_DEFAULT_SUGGESTIONS);
    updateContextPill(null);
  }

  function syncPlannerFromChat(profil, rencana) {
    if (form && profil && profil.target) {
      const pref = profil.preferensi === "skill" ? "skill" : "karier";
      if (form.elements.preferensi) {
        for (const r of form.querySelectorAll('input[name="preferensi"]')) {
          r.checked = r.value === pref;
        }
        activePreference = pref;
        updatePreference();
      }
      form.elements.target.value = profil.target;
      targets[pref] = profil.target;
      if (form.elements.jam && profil.jam) form.elements.jam.value = String(profil.jam);
      if (form.elements.minggu && profil.minggu) form.elements.minggu.value = String(profil.minggu);
      if (form.elements.skill && Array.isArray(profil.skill)) {
        form.elements.skill.value = profil.skill.join(", ");
      }
      updateBudgetReadout();
    }
    if (rencana && (rencana.kursus?.length || 0) > 0) {
      hasResult = true;
      renderResult(rencana);
      resultsFlow.hidden = false;
      noPlan.hidden = true;
      emptyState.hidden = true;
    }
  }

  async function sendMessage(rawText) {
    const pesan = String(rawText || "").trim();
    if (!pesan || chatBusy) return;
    chatBusy = true;
    inputEl.value = "";
    inputEl.disabled = true;
    submitEl.disabled = true;
    syncSuggestionsDisabled(true);
    appendUserMessage(pesan);
    const typingRow = appendTypingIndicator();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pesan,
          session_id: chatSessionId || undefined,
          llm_enabled: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      typingRow.remove();
      if (!res.ok) {
        appendAssistantMessage(data.error || "Maaf, pesan belum bisa diproses saat ini. Silakan coba lagi.");
        return;
      }
      if (data.session_id) persistSession(data.session_id);
      if (data.profil_aktif) updateContextPill(data.profil_aktif);
      if (data.rencana) syncPlannerFromChat(data.profil_aktif, data.rencana);
      appendAssistantMessage(data.jawaban || "Tidak ada balasan.", {
        sumber_rag: data.sumber_rag,
        rencana: data.rencana,
        jejak_agen: data.jejak_agen,
      });
      renderSuggestions(data.saran_lanjutan);
    } catch (_err) {
      typingRow.remove();
      appendAssistantMessage("Koneksi ke server lokal terputus. Pastikan aplikasi berjalan lalu coba lagi.");
    } finally {
      chatBusy = false;
      inputEl.disabled = false;
      submitEl.disabled = false;
      syncSuggestionsDisabled(false);
      inputEl.focus({ preventScroll: true });
    }
  }

  formEl.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(inputEl.value);
  });

  resetEl?.addEventListener("click", async () => {
    if (chatBusy) return;
    try {
      const res = await fetch("/api/chat/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: chatSessionId || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.session_id) persistSession(data.session_id);
      else persistSession("");
    } catch (_err) {
      persistSession("");
    }
    seedWelcome();
    inputEl.focus({ preventScroll: true });
  });

  seedWelcome();
}

initRagChatbot();

// Terapkan tampilan awal sesuai hash URL (default: beranda ringkas)
setSpaView(SPA_HASH_MAP[window.location.hash.toLowerCase()] || "home", { updateHash: false, scrollTop: false });
