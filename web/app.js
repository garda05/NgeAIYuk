const form = document.querySelector("#profile-form");
const sample = document.querySelector("#isi-contoh");
const submit = document.querySelector("#submit-profile");
const errorMessage = document.querySelector("#form-error");
const announcement = document.querySelector("#pengumuman");
const statusLabel = document.querySelector("#result-label");
const emptyState = document.querySelector("#empty-state");
const emptyTitle = document.querySelector("#empty-title");
const emptyCopy = document.querySelector("#empty-copy");
const results = document.querySelector("#result-content");
const tabs = Array.from(results.querySelectorAll('[role="tab"]'));
let hasResult = false;
let working = false;
const targets = { skill: "SQL", karier: "Data Analyst" };
let activePreference = "skill";

function updatePreference() {
  const selected = form.elements.preferensi.value;
  targets[activePreference] = form.elements.target.value;
  activePreference = selected;
  form.elements.target.value = targets[selected];
  const career = selected === "karier";
  document.querySelector("#target-label").textContent = career ? "Peran yang dituju" : "Skill yang ingin dipelajari";
  document.querySelector("#target-hint").textContent = career ? "Misalnya Data Analyst atau Data Engineer." : "Masukkan satu skill, misalnya SQL atau Python.";
  document.querySelector("#known-skills").hidden = !career;
  form.elements.skill.disabled = !career;
}

for (const choice of form.querySelectorAll('[name="preferensi"]')) {
  choice.addEventListener("change", updatePreference);
}
updatePreference();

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
    element("p", `${profil.preferensi === "skill" ? "Satu skill" : "Target karier"} · ${profil.jam} jam per minggu · ${profil.minggu} minggu`, "result-context"),
  );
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
  const otherSkills = gaps.filter((gap) => gap.jumlah_kursus && !priorities.includes(gap.skill));
  if (otherSkills.length) {
    const rest = element("details", "", "all-skills");
    rest.append(element("summary", "Lihat skill lainnya"), skillList(otherSkills));
    panel.append(rest);
  }
  if (data.belum_dijadwalkan.length) {
    panel.append(element("p", `Belum muat di jadwal: ${data.belum_dijadwalkan.join(", ")}.`, "detail-note"));
  }
  if (data.portofolio) {
    const portfolio = element("div", "", "portfolio");
    portfolio.append(element("h4", "Ide portofolio lanjutan"), element("p", data.portofolio));
    panel.append(portfolio);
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
    } else {
      answer.append(element("p", "Informasi yang ditanyakan belum tersedia dalam kandidat kursus."));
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
}

function renderAttempts(data) {
  const panel = document.querySelector("#panel-jejak");
  panel.replaceChildren(element("h3", "Jejak pencarian kursus"));
  panel.append(element("p", "Penyusun roadmap membandingkan total durasi dengan waktu belajar yang tersedia.", "detail-note"));
  const list = element("ol", "", "attempt-list");
  for (const attempt of data.upaya) {
    const row = element("li");
    const heading = element("h4", attempt.revisi ? `Revisi ${attempt.revisi}` : "Pencarian awal");
    heading.append(element("span", `${attempt.jam} / ${attempt.batas} jam`));
    const action = attempt.jam > attempt.batas ? "Mencari alternatif yang lebih singkat." : "Total durasi masuk anggaran.";
    row.append(heading, element("p", `${attempt.jumlah_kursus} kursus. ${action}`));
    list.append(row);
  }
  panel.append(list);
  if (data.di_luar_katalog.length) {
    panel.append(element("p", `Skill tanpa kursus yang cocok: ${data.di_luar_katalog.join(", ")}.`, "detail-note"));
  }
}

function renderResult(data) {
  renderSummary(data);
  renderCourses(data);
  renderSchedule(data);
  renderAttempts(data);
  selectTab(tabs[0]);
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
  form.elements.minggu.value = career ? "8" : "5";
  form.elements.pertanyaan.value = career ? "Kursus mana yang cocok untuk memulai?" : "Kursus mana yang membahas SQL?";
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
  emptyState.hidden = false;
  emptyState.dataset.busy = "true";
  emptyTitle.textContent = "Menyusun rencana belajarmu…";
  emptyCopy.textContent = "Tiga agen sedang memproses profil dan waktu belajarmu. Percobaan pertama bisa lebih lama.";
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
    renderResult(result);
    results.hidden = false;
    emptyState.hidden = true;
    hasResult = true;
    setResultStatus("Siap dilihat", "ready");
    announcement.textContent = `Rencana siap. ${result.kursus.length} kursus dengan total ${result.total_jam} jam.`;
    tabs[0].focus();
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
