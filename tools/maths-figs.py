"""Included figures for the Maths add-on's question bank (run before tools/maths-bank.cjs).
Usage: py tools/maths-figs.py <source folder> <out folder>
  fig/*.pdf (figures the .tex includes) -> <out>/<name>.svg (vector, as drawn).
The drawings LaTeX makes itself (TikZ/pgfplots) are compiled to SVG by tools/maths-tikz.cjs.
Needs PyMuPDF (py -m pip install pymupdf)."""
import sys, os
import pymupdf

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
n = 0
for f in os.listdir(os.path.join(src, 'fig')):
    if not f.lower().endswith('.pdf'):
        continue
    d = pymupdf.open(os.path.join(src, 'fig', f))
    svg = d[0].get_svg_image(text_as_path=True)
    open(os.path.join(out, f[:-4] + '.svg'), 'w', encoding='utf-8').write(svg)
    n += 1
print('included figures:', n)
