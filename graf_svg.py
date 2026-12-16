"""Gambar SVG graf agen langsung dari graf LangGraph yang dikompilasi (bukan gambar manual).

    .\\.venv\\Scripts\\python.exe -X utf8 graf_svg.py   -> menulis graf.svg
"""

from html import escape
import math
from pathlib import Path

POSISI = {"__start__": (300, 52), "Koordinator": (300, 330), "Pemetaan_Skill": (112, 180),
          "Pencarian_Kursus_RAG": (488, 180), "Validasi_Kursus": (488, 480), "Penyusun_Roadmap": (112, 480),
          "__end__": (300, 618)}
NAMA = {"__start__": "Mulai", "__end__": "Selesai", "Koordinator": "Koordinator|(supervisor)",
        "Pemetaan_Skill": "Pemetaan Skill", "Pencarian_Kursus_RAG": "Pencarian Kursus|RAG + LLM",
        "Validasi_Kursus": "Validasi Kursus|mutu & bahasa", "Penyusun_Roadmap": "Penyusun Roadmap"}
LABEL = {"Pemetaan_Skill": "petakan|ganti skill", "Pencarian_Kursus_RAG": "cari|cari ulang",
         "Validasi_Kursus": "periksa mutu", "Penyusun_Roadmap": "susun jadwal", "selesai": "selesai"}
# Posisi label conditional edge (x, y, text-anchor), di sisi garis putus-putus.
POSISI_LABEL = {"Pemetaan_Skill": (156, 250, "end"), "Pencarian_Kursus_RAG": (384, 226, "end"),
                "Validasi_Kursus": (418, 394, "start"), "Penyusun_Roadmap": (226, 438, "start"),
                "selesai": (318, 488, "start")}
KEBIJAKAN = [
    ("Profil baru", "Pemetaan"),
    ("Pemetaan: cocok / bukti lemah", "Pencarian"),
    ("Pemetaan: tidak didukung", "Selesai"),
    ("Pencarian: ada usulan", "Validasi"),
    ("Pencarian: kosong", "Roadmap"),
    ("Validasi: lolos", "Roadmap"),
    ("Validasi: bahasa lain*", "Pencarian"),
    ("Roadmap: muat", "Selesai"),
    ("Roadmap: terlalu panjang*", "Pencarian"),
    ("Roadmap: tidak ada yang muat", "Pemetaan**"),
]
W, H = 168, 56
WK, HK = 150, 64


def ukuran(node):
    if node.startswith("__"):
        return 92, 36
    return (WK, HK) if node == "Koordinator" else (W, H)


def tepi(node, arah_x, arah_y):
    """Titik di tepi kotak `node` pada arah (arah_x, arah_y) dari pusatnya."""
    x, y = POSISI[node]
    w, h = ukuran(node)
    skala = min((w / 2) / abs(arah_x) if arah_x else math.inf, (h / 2) / abs(arah_y) if arah_y else math.inf)
    return x + arah_x * skala, y + arah_y * skala


def garis(asal, tujuan, geser):
    """Garis lurus antar-tepi, digeser tegak lurus agar panah pergi dan pulang tidak bertumpuk."""
    (x1, y1), (x2, y2) = POSISI[asal], POSISI[tujuan]
    panjang = math.hypot(x2 - x1, y2 - y1)
    ux, uy = (x2 - x1) / panjang, (y2 - y1) / panjang
    nx, ny = -uy * geser, ux * geser
    ax, ay = tepi(asal, ux, uy)
    bx, by = tepi(tujuan, -ux, -uy)
    return (ax + nx, ay + ny), (bx + nx, by + ny)


def teks(x, y, isi, **attr):
    extra = "".join(f' {k.replace("_", "-")}="{v}"' for k, v in attr.items())
    baris = "".join(f'<tspan x="{x}" dy="{0 if i == 0 else 15}">{escape(t)}</tspan>' for i, t in enumerate(isi.split("|")))
    return f'<text x="{x}" y="{y}"{extra}>{baris}</text>'


def svg_dari_graf(graph) -> str:
    g = graph.get_graph()
    bagian = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 680" width="920" height="680" '
              'font-family="Segoe UI, sans-serif" font-size="13">',
              '<defs>'
              '<marker id="p" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
              '<path d="M0,0 L10,5 L0,10 z" fill="#555"/></marker>'
              '<marker id="o" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
              '<path d="M0,0 L10,5 L0,10 z" fill="#c27a1c"/></marker></defs>',
              '<rect width="920" height="680" fill="#fbfaf6"/>']
    for edge in g.edges:
        target = "__end__" if edge.target == "__end__" else edge.target
        if edge.conditional:
            (ax, ay), (bx, by) = garis(edge.source, target, -9)
            bagian.append(f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" fill="none" stroke="#c27a1c" '
                          f'stroke-width="1.8" stroke-dasharray="6 4" marker-end="url(#o)"/>')
            kunci = edge.data or target
            if kunci in LABEL:
                lx, ly, anchor = POSISI_LABEL[kunci]
                bagian.append(teks(lx, ly, LABEL[kunci], fill="#9a5f12", font_size="12", text_anchor=anchor))
        else:
            # Geseran bertanda sama dengan panah pergi: arah garis terbalik, jadi jatuh di sisi seberang.
            (ax, ay), (bx, by) = garis(edge.source, target, -9 if edge.source != "__start__" else 0)
            bagian.append(f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" fill="none" stroke="#555" '
                          f'stroke-width="1.6" marker-end="url(#p)"/>')
    for node in g.nodes:
        x, y = POSISI[node]
        w, h = ukuran(node)
        if node.startswith("__"):
            bagian.append(f'<ellipse cx="{x}" cy="{y}" rx="{w / 2}" ry="{h / 2}" fill="#e7e3f8" stroke="#7a6fc0"/>')
        elif node == "Koordinator":
            bagian.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="14" fill="#153e30" '
                          f'stroke="#4cc380" stroke-width="2"/>')
        else:
            bagian.append(f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="10" fill="#e9f5ee" '
                          f'stroke="#2f7d55" stroke-width="1.5"/>')
        isi = NAMA[node]
        warna = "#eef3ed" if node == "Koordinator" else "#1d2b24"
        dy = -3 if "|" in isi else 5
        bagian.append(teks(x, y + dy, isi, text_anchor="middle", font_weight="600", fill=warna))

    kiri, atas = 628, 70
    bagian.append(f'<rect x="{kiri - 14}" y="{atas - 34}" width="290" height="{len(KEBIJAKAN) * 26 + 108}" rx="10" '
                  'fill="#ffffff" stroke="#d9d4c7"/>')
    bagian.append(f'<text x="{kiri}" y="{atas - 10}" font-weight="700" fill="#153e30">Kebijakan Koordinator</text>')
    bagian.append(f'<text x="{kiri}" y="{atas + 10}" font-size="11" fill="#666">laporan pekerja → tugas berikutnya</text>')
    for i, (laporan, ke) in enumerate(KEBIJAKAN):
        y = atas + 36 + i * 26
        bagian.append(f'<text x="{kiri}" y="{y}" font-size="12" fill="#333">{escape(laporan)}</text>')
        bagian.append(f'<text x="{kiri + 262}" y="{y}" font-size="12" font-weight="600" fill="#9a5f12" '
                      f'text-anchor="end">{escape(ke)}</text>')
    y = atas + 36 + len(KEBIJAKAN) * 26
    bagian.append(teks(kiri, y, "* bila anggaran masih ada (1 kali)|** mode peran: skill berikutnya, selain itu Selesai",
                       font_size="11", fill="#666"))
    bagian.append(teks(16, 650, "Hijau tua: supervisor. Putus-putus oranye: conditional edge dari Koordinator; "
                       "abu-abu: laporan pekerja kembali ke Koordinator.|"
                       "Dihasilkan dari graf LangGraph yang dikompilasi (graf_svg.py).",
                       fill="#666", font_size="11"))
    bagian.append("</svg>")
    return "\n".join(bagian)


if __name__ == "__main__":
    import os

    from alur import bangun_alur

    cache = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
    graph = bangun_alur(cache, lambda *_: None)
    out = Path(__file__).resolve().parent / "graf.svg"
    out.write_text(svg_dari_graf(graph), encoding="utf-8")
    print(f"Menulis {out}")
