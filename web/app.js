const form = document.querySelector("#profile-form");
const sample = document.querySelector("#isi-contoh");
const submit = document.querySelector("#submit-profile");
const errorMessage = document.querySelector("#form-error");
const announcement = document.querySelector("#pengumuman");
const statusLabel = document.querySelector("#result-label");
const emptyState = document.querySelector("#empty-state");
const emptyTitle = document.querySelector("#empty-title");
const emptyCopy = document.querySelector("#empty-copy");
const noPlan = document.querySelector("#no-plan");
const noPlanActions = document.querySelector("#no-plan-actions");
const results = document.querySelector("#result-content");
const tabs = Array.from(results.querySelectorAll('[role="tab"]'));
const skillOptions = document.querySelector("#skill-options");
const targetHint = document.querySelector("#target-hint");
let hasResult = false;
let working = false;
let skillCatalog = [];
let roleCatalog = [];
const targets = { skill: "", karier: "" };
let activePreference = "skill";

function searchText(value) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}_+#.]+/gu, " ").trim();
}

function targetNames(option) {
  return [option.skill ?? option.peran, option.label, ...option.alias].map(searchText);
}

function relatedTargets(catalog, query) {
  return catalog.filter((item) => [...item.kata_kunci, ...targetNames(item)].some(
    (word) => word.length > 2 && ` ${query} `.includes(` ${word} `),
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
  skillOptions.replaceChildren();
  skillOptions.hidden = true;
  const preference = activePreference;
  const career = preference === "karier";
  const catalog = career ? roleCatalog : skillCatalog;
  const kind = career ? "peran" : "skill";
  skillOptions.setAttribute("aria-label", `Pilihan ${kind} dari katalog`);
  if (!catalog.length) {
    targetHint.textContent = career ? "Masukkan peran yang ingin kamu jelajahi, misalnya Data Analyst." : "Masukkan satu skill, misalnya Excel, SQL, atau Python.";
    return;
  }
  const query = searchText(form.elements.target.value);
  const exact = catalog.find((item) => targetNames(item).includes(query));
  if (exact) {
    targetHint.textContent = career ? `${exact.kursus} kursus terkait dari katalog. Sistem akan memilih satu skill awal.` : `${exact.kursus} kursus tersedia. Durasi mulai ${exact.jam_minimum} jam.`;
    return;
  }

  const matching = query ? catalog.filter((item) => targetNames(item).some((name) => name.includes(query))) : [];
  const related = query ? relatedTargets(catalog, query) : [];
  const starters = catalog.filter((item) => item.kegiatan);
  const options = matching.length ? matching : related.length ? related : starters;
  if (!query) {
    targetHint.textContent = career ? "Pilih contoh peran atau ketik nama peran untuk mengecek dukungan katalog." : "Belum tahu mau belajar apa? Pilih kegiatan di bawah, atau cari skill lain.";
  } else if (matching.length) {
    targetHint.textContent = `Pilih ${kind} dari hasil pencarian.`;
  } else if (related.length) {
    targetHint.textContent = `Belum ada pilihan dengan nama itu. Coba ${kind} terkait dari katalog.`;
  } else {
    targetHint.textContent = career ? "Belum ada di daftar contoh. Jalankan pencarian untuk mengecek judul dan capaian kursus." : "Belum ada hasil pencarian. Coba nama skill lain atau pilih dari katalog.";
  }
  for (const option of options.slice(0, 4)) {
    const row = element("li");
    const button = element("button");
    button.type = "button";
    button.append(element("strong", option.label), element("span", option.kegiatan || `Mulai ${option.jam_minimum} jam`));
    button.addEventListener("click", () => chooseTarget(option, preference));
    row.append(button);
    skillOptions.append(row);
  }
  skillOptions.hidden = skillOptions.childElementCount === 0;
}

function updatePreference() {
  const selected = form.elements.preferensi.value;
  targets[activePreference] = form.elements.target.value;
  activePreference = selected;
  form.elements.target.value = targets[selected];
  const career = selected === "karier";
  document.querySelector("#target-label").textContent = career ? "Peran yang dituju" : "Skill yang ingin dipelajari";
  form.elements.target.placeholder = career ? "Cari peran, misalnya Data Analyst" : "Cari skill atau kegiatan yang ingin dicoba";
  document.querySelector("#known-skills").hidden = !career;
  form.elements.skill.disabled = !career;
  renderTargetGuide();
}

for (const choice of form.querySelectorAll('[name="preferensi"]')) {
  choice.addEventListener("change", updatePreference);
}
updatePreference();
form.elements.target.addEventListener("input", renderTargetGuide);
for (const [route, save] of [["/api/skill", (items) => { skillCatalog = items; }], ["/api/peran", (items) => { roleCatalog = items; }]]) {
  fetch(route)
    .then((response) => response.ok ? response.json() : [])
    .then((items) => {
      save(items);
      renderTargetGuide();
    })
    .catch(() => renderTargetGuide());
}

const modelStatus = document.querySelector(".local-status");
fetch("/api/model")
  .then((response) => response.ok ? response.json() : null)
  .then((info) => {
    if (!info) return;
    modelStatus.lastChild.textContent = info.aktif ? " LLM: Groq" : " LLM: lokal";
    modelStatus.title = info.aktif ? `${info.model} lewat API Groq, Qwen2.5-0.5B lokal sebagai cadangan` : "Qwen2.5-0.5B berjalan lokal";
  })
  .catch(() => {});

function element(tag, text = "", name = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  if (name) item.className = name;
  return item;
}

function selectTab(tab, focus = false) {
  for (const option of tabs) {
    const active = option === tab;
    option.setAttribute("aria-selected", String(active));
    option.tabIndex = active ? 0 : -1;
    document.getElementById(option.getAttribute("aria-controls")).hidden = !active;
  }
  if (focus) tab.focus();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next], true);
  });
}

function courseLink(title, url) {
  const link = element("a", title);
  link.href = url;
  if (link.protocol !== "https:" || link.hostname !== "www.coursera.org") return element("span", title);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function skillList(skills) {
  const list = element("ul", "", "skill-list");
  for (const skill of skills) {
    const row = element("li");
    const jumlah = skill.total_kursus ? `${skill.jumlah_kursus}/${skill.total_kursus}` : skill.jumlah_kursus;
    row.append(element("span", skill.label), element("span", `${jumlah} kursus`));
    list.append(row);
  }
  return list;
}

function renderSummary(data) {
  const panel = document.querySelector("#panel-ringkasan");
  const { profil, total_jam: hours, skill_gap: gaps, prioritas: priorities } = data;
  const budget = profil.jam * profil.minggu;
  panel.replaceChildren(
    element("h3", profil.target),
    element("p", `${profil.preferensi === "skill" ? "Pilih skill" : "Bantu pilihkan skill"} · ${profil.jam} jam per minggu · ${profil.minggu} minggu`, "result-context"),
  );
  const course = data.kursus[0];
  const recommendation = element("div", "", "recommendation");
  const lastAttempt = data.upaya[data.upaya.length - 1];
  recommendation.append(element("h4", "Rekomendasi kursus"), courseLink(course.judul, course.url),
    element("p", `${course.level} · ${course.jam} jam · dipilih dari ${lastAttempt.jumlah_muat} kandidat yang muat`));
  const proof = data.bukti_relevansi;
  if (proof && proof.terverifikasi) {
    recommendation.append(element("p", `Bukti relevansi (capaian #${proof.nomor}, ${proof.sumber}): “${proof.kalimat}”`, "detail-note"));
  } else {
    recommendation.append(element("p", "Capaian belajar kursus ini tidak menyebut skill secara langsung; relevansi hanya dari tag dan skor kemiripan.", "detail-note"));
  }
  const check = data.validasi;
  if (check) {
    const passed = check.cek.filter((item) => item.lolos).length;
    recommendation.append(element("p", `Validasi kursus: ${passed}/${check.cek.length} cek lolos, kepercayaan ${check.kepercayaan}. Rinciannya ada di tab Jejak agen.`, "detail-note"));
  }
  panel.append(recommendation);
  const tujuan = element("div", "", "goal-draft");
  tujuan.append(element("h4", "Draft tujuan"), element("p", data.draft_tujuan));
  if (data.catatan_tujuan) tujuan.append(element("p", data.catatan_tujuan, "detail-note"));
  if (data.bukti_tujuan.length) {
    const evidence = element("details", "", "all-skills");
    const courses = element("ul", "", "evidence-list");
    for (const course of data.bukti_tujuan) {
      const row = element("li");
      row.append(courseLink(course.judul, course.url), element("p", `Atribut ${course.atribut} memuat “${course.istilah}”.`));
      courses.append(row);
    }
    evidence.append(element("summary", "Lihat kursus acuan"), courses);
    tujuan.append(evidence);
  }
  panel.append(tujuan);

  const allocation = element("div", "", "allocation");
  const allocationText = element("div", "", "allocation-text");
  allocationText.append(element("span", "Waktu untuk kursus"), element("strong", `${hours} / ${budget} jam`));
  const track = element("div", "", "meter-track");
  track.setAttribute("aria-hidden", "true");
  track.style.setProperty("--filled", `${Math.min(100, 100 * hours / budget)}%`);
  track.append(element("span"));
  allocation.append(allocationText, track);
  panel.append(allocation);

  if (priorities.length) {
    panel.append(element("h4", profil.preferensi === "skill" ? "Skill fokus" : "Skill awal dari katalog"),
      skillList(gaps.filter((gap) => priorities.includes(gap.skill))));
  }
  if (data.belum_dijadwalkan.length) {
    panel.append(element("p", `Belum muat di jadwal: ${data.belum_dijadwalkan.join(", ")}.`, "detail-note"));
  }
}

function renderCourses(data) {
  const panel = document.querySelector("#panel-kursus");
  panel.replaceChildren(element("h3", "Kursus rekomendasi"));
  if (!data.kursus.length) {
    panel.append(element("p", "Belum ada kursus yang bisa dijadwalkan untuk profil dan waktu ini.", "detail-note"));
    return;
  }
  const list = element("ul", "", "course-list");
  for (const course of data.kursus) {
    const row = element("li");
    row.append(courseLink(course.judul, course.url), element("p", `${course.level} · ${course.jam} jam · ${course.skill_dituju.join(", ")}`));
    list.append(row);
  }
  panel.append(list, element("p", "Durasi berasal dari snapshot katalog. Cek bahasa kursus di tautannya.", "detail-note"));
  if (data.jawaban) {
    const answer = element("div", "", "rag-answer");
    answer.append(element("h4", "Jawaban dari katalog"), element("p", data.profil.pertanyaan));
    if (data.jawaban.status === "ditemukan") {
      answer.append(courseLink(data.jawaban.kursus, data.jawaban.url),
        element("p", `Membahas ${data.jawaban.skill}. Estimasi ${data.jawaban.jam} jam, level ${data.jawaban.level}.`));
      if (data.jawaban.butir_capaian?.length) {
        // Bernomor agar "capaian #n" pada bukti relevansi bisa dicocokkan dengan butir ke-n.
        const butir = element("ol", "", "detail-note");
        for (const kalimat of data.jawaban.butir_capaian) butir.append(element("li", kalimat));
        answer.append(element("h4", "Capaian belajar dari katalog"), butir);
      } else if (data.jawaban.capaian) {
        answer.append(element("h4", "Capaian belajar dari katalog"), element("p", data.jawaban.capaian, "detail-note"));
      }
    } else {
      answer.append(element("p", "Katalog tidak memuat informasi untuk menjawab pertanyaan ini, misalnya harga atau sertifikat. Rekomendasi di atas tetap dipilih dari urutan relevansi."));
    }
    panel.append(answer);
  }
}

function renderSchedule(data) {
  const panel = document.querySelector("#panel-jadwal");
  panel.replaceChildren(element("h3", "Jadwal mingguan"));
  panel.append(element("p", `Batas belajar ${data.profil.jam} jam per minggu.`, "detail-note"));
  if (!data.jadwal.length) {
    panel.append(element("p", "Jadwal kosong. Sesuaikan profil atau tambahkan waktu belajar jika diperlukan.", "detail-note"));
    return;
  }
  const list = element("ol", "", "week-list");
  for (const [index, parts] of data.jadwal.entries()) {
    const week = element("li");
    const heading = element("h4", `Minggu ${index + 1}`);
    heading.append(element("span", `${parts.reduce((total, part) => total + part.jam, 0)} jam`));
    week.append(heading);
    for (const part of parts) {
      const line = element("p");
      line.append(element("span", part.kursus), element("span", `${part.jam} jam`));
      week.append(line);
    }
    list.append(week);
  }
  panel.append(list);
  if (data.minggu_cadangan > 0) {
    panel.append(element("p", `${data.minggu_cadangan} minggu terakhir menjadi cadangan untuk mengulang atau mengejar ketertinggalan.`, "detail-note"));
  }
}

const SEARCH_LABELS = { awal: "Pencarian awal", durasi: "Revisi durasi", bahasa: "Cari ulang: bahasa", mutu: "Cari ulang: mutu" };
const AGENT_NAMES = {
  Koordinator: "Koordinator",
  Pemetaan_Skill: "Pemetaan Skill",
  Pencarian_Kursus_RAG: "Pencarian Kursus RAG",
  Validasi_Kursus: "Validasi Kursus",
  Penyusun_Roadmap: "Penyusun Roadmap",
  selesai: "Selesai",
};

function reportLabel(report) {
  if (report === "profil baru") return "Profil baru";
  const [agent, reason] = report.split(":");
  return `${AGENT_NAMES[agent] || agent}: ${reason.replaceAll("_", " ")}`;
}

function renderAttempts(data) {
  const panel = document.querySelector("#panel-jejak");
  panel.replaceChildren(element("h3", "Jejak pencarian kursus"));
  panel.append(element("p", "Penyusun roadmap membandingkan total durasi dengan waktu belajar yang tersedia.", "detail-note"));
  const list = element("ol", "", "attempt-list");
  for (const [index, attempt] of data.upaya.entries()) {
    const row = element("li");
    const heading = element("h4", SEARCH_LABELS[attempt.alasan_cari] || "Pencarian awal");
    heading.append(element("span", `${attempt.jam} / ${attempt.batas} jam`));
    const next = data.upaya[index + 1];
    const action = !next
      ? (attempt.jam > attempt.batas ? "Tidak muat dalam waktu belajar." : "Total durasi masuk anggaran.")
      : next.skill !== attempt.skill ? "Tidak ada yang muat, Koordinator memindahkan ke skill berikutnya."
        : next.alasan_cari === "bahasa" ? "Validasi menolak karena bukan bahasa Inggris, Koordinator meminta pengganti."
          : next.alasan_cari === "mutu" ? "Validasi menolak, Koordinator meminta pengganti."
            : "Melebihi waktu belajar, Koordinator meminta kursus yang lebih singkat.";
    const source = attempt.sumber_pilihan === "llm" ? `dipilih ${attempt.model} dari ${attempt.jumlah_opsi} kandidat setara` : "urutan BGE";
    row.append(heading, element("p", `Skill ${attempt.skill}: ${attempt.jumlah_kandidat} kandidat, ${attempt.jumlah_muat} muat, ${source}. ${action}`));
    list.append(row);
  }
  panel.append(list);
  if (data.di_luar_katalog.length) {
    panel.append(element("p", `Skill tanpa kursus yang cocok: ${data.di_luar_katalog.join(", ")}.`, "detail-note"));
  }
  if (data.validasi) {
    panel.append(element("h4", `Validasi kursus · kepercayaan ${data.validasi.kepercayaan}`));
    const checks = element("ul", "", "check-list");
    for (const item of data.validasi.cek) {
      const row = element("li", "", item.lolos ? "is-pass" : "is-warn");
      row.append(element("strong", `${item.lolos ? "Lolos" : "Catatan"} · ${item.nama}`), element("span", item.keterangan));
      checks.append(row);
    }
    panel.append(checks);
  }
  if (data.keputusan && data.keputusan.length) {
    panel.append(element("h4", "Keputusan Koordinator"),
      element("p", "Setiap agen melapor ke Koordinator; Koordinator memutuskan agen berikutnya dan memegang batas revisi.", "detail-note"));
    const decisions = element("ol", "", "decision-list");
    for (const item of data.keputusan) {
      const row = element("li");
      row.append(element("strong", `${reportLabel(item.laporan)} → ${AGENT_NAMES[item.ke] || item.ke}`), element("span", item.alasan));
      decisions.append(row);
    }
    panel.append(decisions);
  }
}

function renderResult(data) {
  renderSummary(data);
  renderCourses(data);
  renderSchedule(data);
  renderAttempts(data);
  selectTab(tabs[0]);
}

function action(text, onClick) {
  const button = element("button", text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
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

  if (status === "waktu_kurang") {
    const weeks = Math.ceil(minimum / profil.jam);
    title.textContent = "Waktu belajarmu belum cukup";
    copy.textContent = `Kursus terpendek yang cocok memerlukan ${minimum} jam. Kamu punya ${profil.jam * profil.minggu} jam. Dengan ${profil.jam} jam per minggu, siapkan setidaknya ${weeks} minggu.`;
    noPlanActions.append(action(`Atur ${weeks} minggu`, () => {
      form.elements.jam.value = profil.jam;
      form.elements.minggu.value = weeks;
      form.elements.minggu.focus();
    }));
  } else if (status === "skill_sudah_dikuasai") {
    title.textContent = "Skill dari kursus acuan sudah tercakup";
    copy.textContent = "Untuk menyusun rencana baru, pilih satu skill yang masih ingin kamu dalami atau coba target lain.";
  } else {
    title.textContent = career ? "Peran belum tercakup di katalog" : "Skill belum tercakup di katalog";
    copy.textContent = career
      ? `Belum ada bukti yang cukup di judul atau capaian kursus untuk “${profil.target}”. Pilih contoh peran yang didukung katalog atau pilih skill sendiri.`
      : `Katalog proyek belum mencantumkan “${profil.target}” sebagai skill kursus. Katalog mencakup bidang data, komputer, TI, dan bisnis.`;
    const catalog = career ? roleCatalog : skillCatalog;
    const related = relatedTargets(catalog, searchText(profil.target));
    const options = (related.length ? related : catalog.filter((item) => item.kegiatan)).slice(0, 2);
    for (const option of options) {
      noPlanActions.append(action(career ? `Coba ${option.label}` : `Coba ${option.label} · mulai ${option.jam_minimum} jam`,
        () => chooseTarget(option, profil.preferensi)));
    }
  }
  if (career && status !== "waktu_kurang") {
    noPlanActions.append(action("Pilih skill sendiri", () => {
      form.elements.preferensi.value = "skill";
      updatePreference();
      editTarget();
    }));
  }
  noPlanActions.append(action(career ? "Ubah target karier" : "Cari skill lain", editTarget));
  noPlan.hidden = false;
  return title.textContent;
}

function setResultStatus(text, state) {
  statusLabel.textContent = text;
  statusLabel.dataset.status = state;
}

sample.addEventListener("click", () => {
  const career = activePreference === "karier";
  form.elements.target.value = career ? "Data Analyst" : "SQL";
  form.elements.skill.value = "Excel";
  form.elements.jam.value = "4";
  form.elements.minggu.value = career ? "4" : "5";
  form.elements.pertanyaan.value = career ? "Kursus mana yang cocok untuk memulai?" : "Kursus mana yang membahas SQL?";
  renderTargetGuide();
  errorMessage.hidden = true;
  announcement.textContent = `Contoh ${form.elements.target.value} sudah diisi.`;
});

const linkAlur = document.querySelector("#link-alur");
const diagram = document.querySelector("#alur-agen");
const linkProfil = document.querySelector('nav a[href="#profil"]');

function updateNavigation() {
  const showDiagram = location.hash === "#alur-agen";
  if (showDiagram) diagram.open = true;
  linkProfil.removeAttribute("aria-current");
  linkAlur.removeAttribute("aria-current");
  (showDiagram ? linkAlur : linkProfil).setAttribute("aria-current", "location");
}

linkAlur.addEventListener("click", () => { diagram.open = true; });
window.addEventListener("hashchange", updateNavigation);
updateNavigation();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (working) return;

  const data = Object.fromEntries(new FormData(form));
  data.jam = Number(data.jam);
  data.minggu = Number(data.minggu);
  working = true;
  submit.disabled = true;
  sample.disabled = true;
  submit.firstElementChild.textContent = "Sedang menyusun rencana…";
  errorMessage.hidden = true;
  results.hidden = true;
  noPlan.hidden = true;
  emptyState.hidden = false;
  emptyState.dataset.busy = "true";
  emptyTitle.textContent = "Menyusun rencana belajarmu…";
  emptyCopy.textContent = "Koordinator dan empat agen sedang memproses profil dan waktu belajarmu. Percobaan pertama bisa lebih lama.";
  setResultStatus("Diproses", "busy");
  announcement.textContent = "Rencana sedang dibuat.";

  try {
    const response = await fetch("/api/rencana", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    emptyState.hidden = true;
    hasResult = result.kursus.length > 0;
    if (hasResult) {
      renderResult(result);
      results.hidden = false;
      setResultStatus("Siap dilihat", "ready");
      announcement.textContent = `Rencana siap. ${result.kursus.length} kursus dengan total ${result.total_jam} jam.`;
      tabs[0].focus();
    } else {
      announcement.textContent = renderNoPlan(result);
      setResultStatus("Perlu disesuaikan", "empty");
      noPlan.focus();
    }
  } catch (error) {
    errorMessage.textContent = error.message === "Failed to fetch" ? "Server lokal tidak dapat dihubungi. Pastikan app.py masih berjalan, lalu coba lagi." : error.message;
    errorMessage.hidden = false;
    emptyTitle.textContent = "Rencana belum berhasil dibuat.";
    emptyCopy.textContent = "Periksa pesan di formulir, lalu coba lagi.";
    results.hidden = !hasResult;
    emptyState.hidden = hasResult;
    setResultStatus(hasResult ? "Hasil sebelumnya" : "Gagal", "error");
  } finally {
    emptyState.dataset.busy = "false";
    submit.firstElementChild.textContent = "Buat rencana belajar";
    submit.disabled = false;
    sample.disabled = false;
    working = false;
  }
});
