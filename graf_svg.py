"""Gambar SVG graf agen langsung dari graf LangGraph yang dikompilasi (bukan gambar manual).

    .\\.venv\\Scripts\\python.exe -X utf8 graf_svg.py   -> menulis graf.svg
"""

from html import escape
from pathlib import Path

POSISI = {"__start__": (210, 50), "Pemetaan_Skill": (210, 170), "Pencarian_Kursus_RAG": (210, 400),
          "Penyusun_Roadmap": (210, 630), "__end__": (210, 800)}
NAMA = {"__start__": "Mulai", "__end__": "Selesai", "Pemetaan_Skill": "Pemetaan Skill",
        "Pencarian_Kursus_RAG": "Pencarian Kursus RAG", "Penyusun_Roadmap": "Penyusun Roadmap"}
LABEL = {"lanjut": "cocok / bukti lemah", "selesai": "selesai", "revisi": "terlalu panjang",
         "ganti_skill": "tidak ada yang muat|(mode peran)"}
W, H = 160, 56


def jalur(asal, tujuan, label):
    (x1, y1), (x2, y2) = POSISI[asal], POSISI[tujuan]
    if asal == "Pemetaan_Skill" and tujuan == "__end__":
        return f"M{x1 - W / 2},{y1} C{x1 - 190},{y1} {x2 - 190},{y2} {x2 - 30},{y2 - 18}", (x1 - 175, (y1 + y2) / 2)
    if y2 < y1:  # rute balik
        sisi = 1 if tujuan == "Pencarian_Kursus_RAG" else 1.75
        dx = 110 * sisi
        return (f"M{x1 + W / 2},{y1 - 10} C{x1 + dx + 40},{y1} {x2 + dx + 40},{y2} {x2 + W / 2},{y2 + 10}",
                (x1 + 18 if tujuan == "Pencarian_Kursus_RAG" else x1 + dx + 52, (y1 + y2) / 2))
    return f"M{x1},{y1 + H / 2 if asal != '__start__' else y1 + 18} L{x2},{y2 - (H / 2 if tujuan != '__end__' else 18)}", \
        (x1 + 8, (y1 + y2) / 2)


def svg_dari_graf(graph) -> str:
    g = graph.get_graph()
    bagian = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 880" width="600" height="880" '
              'font-family="Segoe UI, sans-serif" font-size="13">',
              '<defs><marker id="p" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
              'orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#555"/></marker></defs>',
              '<rect width="600" height="880" fill="#fbfaf6"/>']
    for edge in g.edges:
        label = LABEL.get(edge.data, "") if edge.conditional else ""
        d, (lx, ly) = jalur(edge.source, edge.target, label)
        warna = "#d48f2a" if POSISI[edge.target][1] < POSISI[edge.source][1] else "#555"
        garis = ' stroke-dasharray="6 4"' if edge.conditional else ""
        bagian.append(f'<path d="{d}" fill="none" stroke="{warna}" stroke-width="1.8"{garis} marker-end="url(#p)"/>')
        if label:
            baris = "".join(f'<tspan x="{lx}" dy="{0 if i == 0 else 16}">{escape(t)}</tspan>'
                            for i, t in enumerate(label.split("|")))
            bagian.append(f'<text x="{lx}" y="{ly}" fill="{warna}">{baris}</text>')
    for node in g.nodes:
        x, y = POSISI[node]
        if node.startswith("__"):
            bagian.append(f'<ellipse cx="{x}" cy="{y}" rx="46" ry="18" fill="#e7e3f8" stroke="#7a6fc0"/>')
        else:
            bagian.append(f'<rect x="{x - W / 2}" y="{y - H / 2}" width="{W}" height="{H}" rx="10" fill="#e9f5ee" '
                          f'stroke="#2f7d55" stroke-width="1.5"/>')
        bagian.append(f'<text x="{x}" y="{y + 5}" text-anchor="middle" font-weight="600">{escape(NAMA[node])}</text>')
    bagian.append('<text x="16" y="848" fill="#666" font-size="11">Garis putus-putus: conditional edge. Oranye: rute balik.'
                  '<tspan x="16" dy="15">Dihasilkan dari graf LangGraph yang dikompilasi (graf_svg.py).</tspan></text></svg>')
    return "\n".join(bagian)


if __name__ == "__main__":
    import os

    from alur import bangun_alur

    cache = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
    graph = bangun_alur(cache, lambda *_: None)
    out = Path(__file__).resolve().parent / "graf.svg"
    out.write_text(svg_dari_graf(graph), encoding="utf-8")
    print(f"Menulis {out}")
