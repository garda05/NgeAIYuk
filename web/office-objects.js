// Objek kantor yang bisa diklik (3D dan 2D) atau dipakai lewat tombol E saat berjalan di mode CEO.
// Setiap objek fungsional membuka data asli dari backend; tanaman hanya bergoyang saat disentuh.
// x/z memakai koordinat dunia yang sama dengan office-3d.js; rect2d = [x1, z1, x2, z2] area klik di denah 2D.

export const OFFICE_OBJECTS = [
  {
    id: "obj-decision-board",
    label: "Papan Keputusan",
    action: "decisions",
    x: 14.35,
    z: 0.4,
    rect2d: [12.5, -2.6, 16.2, 4.6],
    hint: "Lihat urutan keputusan Koordinator dan tim saat menyusun rencanamu.",
  },
  {
    id: "obj-roadmap-board",
    label: "Papan Tahapan",
    action: "calendar",
    x: -16.45,
    z: 3.8,
    rect2d: [-16.65, 2.1, -15.85, 5.5],
    hint: "Buka pembagian tahapan persiapan mingguan di Kalender.",
  },
  {
    id: "obj-meeting-table",
    label: "Meja Rapat",
    action: "tasks",
    x: -12.5,
    z: 3.8,
    rect2d: [-14.1, 2.2, -10.9, 5.4],
    hint: "Tinjau daftar strategi karier, acuan gaji Rupiah, dan profil praktisi yang telah disusun.",
  },
  {
    id: "obj-ceo-desk",
    label: "Meja Kamu",
    action: "mission",
    x: -12.4,
    z: -6.2,
    rect2d: [-13.7, -6.9, -11.1, -5.5],
    hint: "Buat rencana karier atau pilihan skill baru untuk disusun oleh tim.",
  },
  {
    id: "obj-catalog-shelf",
    label: "Rak Data Karier",
    action: "catalog",
    x: -13.8,
    z: -9.15,
    rect2d: [-14.8, -9.6, -12.8, -8.7],
    hint: "Jelajahi daftar profesi dan skill dari profil praktisi teknologi Indonesia.",
  },
  {
    id: "obj-light-switch",
    label: "Saklar Lampu",
    action: "lights",
    x: -9.4,
    z: -9.75,
    rect2d: [-9.8, -9.9, -9.0, -9.35],
    hint: "Ubah suasana studio antara terang siang atau lampu malam.",
  },
];

const DECOR_OBJECTS = [
  { id: "obj-plant-1", label: "Tanaman", action: "plant", x: -15.6, z: -8.8, rect2d: [-16.0, -9.2, -15.2, -8.4] },
  { id: "obj-plant-2", label: "Tanaman", action: "plant", x: -15.6, z: 8.6, rect2d: [-16.0, 8.2, -15.2, 9.0] },
  { id: "obj-plant-3", label: "Tanaman", action: "plant", x: -7.4, z: -8.8, rect2d: [-7.8, -9.2, -7.0, -8.4] },
  { id: "obj-plant-4", label: "Tanaman", action: "plant", x: 15.3, z: 8.4, rect2d: [14.9, 8.0, 15.7, 8.8] },
];

export const ALL_OBJECTS = [...OFFICE_OBJECTS, ...DECOR_OBJECTS];

export function findObject(id) {
  return ALL_OBJECTS.find((o) => o.id === id) || null;
}

export function nearestPoint(points, x, z) {
  let best = null;
  let bestDist = Infinity;
  for (const p of points) {
    const dist = Math.hypot(p.x - x, p.z - z);
    if (dist <= p.radius && dist < bestDist) {
      best = p;
      bestDist = dist;
    }
  }
  return best;
}
