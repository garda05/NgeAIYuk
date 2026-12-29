"""Gambar SVG graf 7 agen langsung dari graf LangGraph yang dikompilasi (1 Koordinator + 6 Agen Spesialis).

    .\\.venv\\Scripts\\python.exe -X utf8 graf_svg.py   -> menulis graf.svg
"""

from html import escape
import math
from pathlib import Path

POSISI = {
    "__start__": (320, 44),
    "Koordinator": (320, 340),
    "Pemetaan_Karier": (110, 155),
    "Pencarian_Profil_RAG": (320, 138),
    "Analis_Pasar_Gaji": (530, 155),
    "Analis_Dampak_AI": (530, 520),
    "Validasi_Data": (320, 538),
    "Penyusun_Strategi": (110, 520),
    "__end__": (320, 646),
}
NAMA = {
    "__start__": "Mulai",
    "__end__": "Selesai",
    "Koordinator": "Koordinator|(Supervisor 7 Agen)",
    "Pemetaan_Karier": "Pemetaan Karier|& skill gap",
    "Pencarian_Profil_RAG": "Pencarian Profil|FAISS + LLM",
    "Analis_Pasar_Gaji": "Analis Pasar|& kuartil gaji IDR",
    "Analis_Dampak_AI": "Analis Dampak AI|& premi skill",
    "Validasi_Data": "Validasi Data|fakta baris CSV",
    "Penyusun_Strategi": "Penyusun Strategi|& roadmap mingguan",
}
LABEL = {
    "Pemetaan_Karier": "petakan|ganti skill",
    "Pencarian_Profil_RAG": "cari|revisi RAG",
    "Analis_Pasar_Gaji": "hitung gaji",
    "Analis_Dampak_AI": "ukur premi AI",
    "Validasi_Data": "cek CSV",
    "Penyusun_Strategi": "susun strategi",
    "selesai": "tutup",
}
POSISI_LABEL = {
    "Pemetaan_Karier": (172, 232, "end"),
    "Pencarian_Profil_RAG": (306, 236, "end"),
    "Analis_Pasar_Gaji": (468, 232, "start"),
    "Analis_Dampak_AI": (468, 444, "start"),
    "Validasi_Data": (336, 446, "start"),
    "Penyusun_Strategi": (172, 444, "end"),
    "selesai": (335, 598, "start"),
}
KEBIJAKAN = [
    ("Profil baru", "Pemetaan Karier"),
    ("Pemetaan: cocok / bukti lemah", "Pencarian RAG"),
    ("Pemetaan: tidak didukung", "Selesai"),
    ("Pencarian: ada profil", "Analis Pasar & Gaji"),
    ("Analis Gaji: jenjang tinggi*", "Pencarian RAG"),
    ("Analis Gaji: pasar siap", "Analis Dampak AI"),
    ("Analis AI: dampak siap", "Validasi Data CSV"),
    ("Validasi: tidak valid*", "Pencarian RAG"),
    ("Validasi: lolos", "Penyusun Strategi"),
    ("Strategi: terlalu panjang*", "Pencarian RAG"),
    ("Strategi: tidak muat", "Pemetaan Karier**"),
    ("Strategi: muat", "Selesai"),
]
W, H = 166, 56
WK, HK = 162, 64


def ukuran(node):
    if node.startswith("__"):
        return 92, 34
    return (WK, HK) if node == "Koordinator" else (W, H)


def tepi(node, arah_x, arah_y):
    x, y = POSISI[node]
    w, h = ukuran(node)
    skala = min((w / 2) / abs(arah_x) if arah_x else math.inf, (h / 2) / abs(arah_y) if arah_y else math.inf)
    return x + arah_x * skala, y + arah_y * skala


def garis(asal, tujuan, geser):
    (x1, y1), (x2, y2) = POSISI[asal], POSISI[tujuan]
    panjang = math.hypot(x2 - x1, y2 - y1)
    ux, uy = (x2 - x1) / panjang, (y2 - y1) / panjang
    nx, ny = -uy * geser, ux * geser
    ax, ay = tepi(asal, ux, uy)
    bx, by = tepi(tujuan, -ux, -uy)
    return (ax + nx, ay + ny), (bx + nx, by + ny)


def teks(x, y, isi, **attr):
    extra = "".join(f' {k.replace("_", "-")}="{v}"' for k, v in attr.items())
    baris = "".join(
        f'<tspan x="{x}" dy="{0 if i == 0 else 15}">{escape(t)}</tspan>'
        for i, t in enumerate(isi.split("|"))
    )
    return f'<text x="{x}" y="{y}"{extra}>{baris}</text>'


def svg_dari_graf(graph) -> str:
    g = graph.get_graph()
    bagian = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 700" width="960" height="700" '
        'font-family="DM Sans, Segoe UI, sans-serif" font-size="13">',
        '<defs>'
        '<marker id="p" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
        '<path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker>'
        '<marker id="o" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
        '<path d="M0,0 L10,5 L0,10 z" fill="#0f172a"/></marker></defs>',
        '<rect width="960" height="700" fill="#f8fafc"/>',
    ]
    for edge in g.edges:
        target = "__end__" if edge.target == "__end__" else edge.target
        if edge.conditional:
            (ax, ay), (bx, by) = garis(edge.source, target, -8)
            bagian.append(
                f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" fill="none" stroke="#0f172a" '
                f'stroke-width="1.8" stroke-dasharray="6 4" marker-end="url(#o)"/>'
            )
            kunci = edge.data or target
            if kunci in LABEL:
                lx, ly, anchor = POSISI_LABEL[kunci]
                bagian.append(teks(lx, ly, LABEL[kunci], fill="#1e293b", font_size="11.5", text_anchor=anchor))
        else:
            (ax, ay), (bx, by) = garis(edge.source, target, -8 if edge.source != "__start__" else 0)
            bagian.append(
                f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" fill="none" stroke="#64748b" '
                f'stroke-width="1.5" marker-end="url(#p)"/>'
            )
    for node in g.nodes:
        x, y = POSISI[node]
        w, h = ukuran(node)
        if node.startswith("__"):
            bagian.append(f'<ellipse cx="{x}" cy="{y}" rx="{w / 2}" ry="{h / 2}" fill="#e2e8f0" stroke="#475569"/>')
        elif node == "Koordinator":
            bagian.append(
                f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="14" fill="#0f172a" '
                f'stroke="#334155" stroke-width="2"/>'
            )
        else:
            bagian.append(
                f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="10" fill="#ffffff" '
                f'stroke="#334155" stroke-width="1.5"/>'
            )
        isi = NAMA[node]
        warna = "#f8fafc" if node == "Koordinator" else "#0f172a"
        dy = -3 if "|" in isi else 5
        bagian.append(teks(x, y + dy, isi, text_anchor="middle", font_weight="600", fill=warna))

    kiri, atas = 650, 64
    bagian.append(
        f'<rect x="{kiri - 14}" y="{atas - 32}" width="302" height="{len(KEBIJAKAN) * 25 + 104}" rx="10" '
        'fill="#ffffff" stroke="#cbd5e1"/>'
    )
    bagian.append(f'<text x="{kiri}" y="{atas - 10}" font-weight="700" fill="#0f172a">Kebijakan Koordinator (7 Agen)</text>')
    bagian.append(f'<text x="{kiri}" y="{atas + 10}" font-size="11" fill="#475569">laporan pekerja -> penugasan berikutnya</text>')
    for i, (laporan, ke) in enumerate(KEBIJAKAN):
        y = atas + 35 + i * 25
        bagian.append(f'<text x="{kiri}" y="{y}" font-size="11.5" fill="#1e293b">{escape(laporan)}</text>')
        bagian.append(
            f'<text x="{kiri + 274}" y="{y}" font-size="11.5" font-weight="600" fill="#0f172a" '
            f'text-anchor="end">{escape(ke)}</text>'
        )
    y = atas + 35 + len(KEBIJAKAN) * 25
    bagian.append(
        teks(
            kiri,
            y,
            "* bila anggaran revisi tersedia (1 kali)|** mode karier: pindah ke skill berikutnya",
            font_size="10.5",
            fill="#475569",
        )
    )
    bagian.append(
        teks(
            18,
            672,
            "Hitam arang: Koordinator (supervisor). Putus-putus gelap: conditional edge dari Koordinator; "
            "abu-abu: laporan 6 agen pekerja.|Dihasilkan otomatis dari graf LangGraph terkompilasi (graf_svg.py).",
            fill="#475569",
            font_size="11",
        )
    )
    bagian.append("</svg>")
    return "\n".join(bagian)


if __name__ == "__main__":
    import os
    from alur import bangun_alur

    cache = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "NgeAI Yuk"
    graph = bangun_alur(cache, lambda *_: None)
    out = Path(__file__).resolve().parent / "graf.svg"
    out.write_text(svg_dari_graf(graph), encoding="utf-8")
    mmd = Path(__file__).resolve().parent / "graf.mmd"
    mmd.write_text(graph.get_graph().draw_mermaid(), encoding="utf-8")
    print(f"Menulis {out} dan {mmd}")
