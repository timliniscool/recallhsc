"""Figures for the Maths add-on's question bank (run before tools/maths-bank.cjs).
Usage: py tools/maths-figs.py <source folder> <out folder>
  - fig/*.pdf (figures the .tex includes)        -> <out>/<name>.svg  (vector, as drawn)
  - the drawings LaTeX makes itself (TikZ/pgfplots) can't be drawn in the browser, so each problem's drawing is cut
    out of the compiled course PDF ("Problems in HSC Mathematics <course>.pdf") -> <out>/<course>-<chapter>.<n>.webp,
    named after the problem's printed number. The bank builder uses whichever files exist.
Needs PyMuPDF and Pillow (py -m pip install pymupdf pillow)."""
import sys, os, re, io
import pymupdf
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
COURSES = {'Advanced': 'adv', 'Extension 1': 'mx1', 'Extension 2': 'mx2'}
# drawings the automatic cut misses (made of hairlines and tiny shapes): problem -> (PDF page, box in points)
OVERRIDES = {
    'adv-9.12': (74, (168, 665, 438, 708)),    # the two bulldozers and the bee (Cambridge Ext 1, Ex 15A Q15)
    'mx2-3.110': (193, (170, 226, 425, 383)),  # Argand diagram, P(z) and Q(w) (2009 HSC Q2(c))
    'mx2-6.53': (352, (155, 229, 422, 404)),   # the bungee jumper (2009 HSC Q7(a))
}
HEAD = re.compile(r'Problem (\d+\.\d+)\b')

# 1. included figures
n = 0
for f in os.listdir(os.path.join(src, 'fig')):
    if not f.lower().endswith('.pdf'):
        continue
    d = pymupdf.open(os.path.join(src, 'fig', f))
    svg = d[0].get_svg_image(text_as_path=True)
    open(os.path.join(out, f[:-4] + '.svg'), 'w', encoding='utf-8').write(svg)
    n += 1
print('included figures:', n)

# 2. drawings cut out of the course PDFs
def heads(doc):
    """every problem heading: (label, page, y)"""
    hs = []
    for pn in range(doc.page_count):
        for b in doc[pn].get_text('blocks'):
            m = HEAD.match(b[4])
            if m:
                hs.append((m.group(1), pn, b[1]))
    return hs

for name, code in COURSES.items():
    path = os.path.join(src, f'Problems in HSC Mathematics {name}.pdf')
    if not os.path.exists(path):
        continue
    doc = pymupdf.open(path)
    hs = heads(doc)
    want = set(sys.argv[3].split(',')) if len(sys.argv) > 3 and sys.argv[3] else None
    made = 0
    for i, (label, pn, y) in enumerate(hs):
        if want is not None and f'{code}-{label}' not in want:
            continue
        nxt = hs[i + 1] if i + 1 < len(hs) else None
        # the problem's extent: from its heading to the next one (possibly over a page break)
        best = None
        for q in range(pn, (nxt[1] if nxt else pn) + 1):
            page = doc[q]
            top = y + 12 if q == pn else 40
            bot = nxt[2] - 2 if nxt and q == nxt[1] else page.rect.height - 40
            if bot <= top:
                continue
            rects = []
            for dr in page.get_drawings():
                r = dr['rect']
                if r.y0 < top or r.y1 > bot:
                    continue
                if r.height < 1.5 and r.width > 150:  # rules (tables, lines), not drawings
                    continue
                rects.append(r)
            for im in page.get_image_info():
                r = pymupdf.Rect(im['bbox'])
                if r.y0 >= top and r.y1 <= bot:
                    rects.append(r)
            if not rects:
                continue
            # one picture per drawing: drawings separated by text (a gap down the page) are cut out separately
            rects.sort(key=lambda r: r.y0)
            groups = []
            for r in rects:
                if groups and r.y0 <= groups[-1].y1 + 18:
                    groups[-1] |= r
                else:
                    groups.append(pymupdf.Rect(r))
            groups = [g for g in groups if g.width >= 20 and g.height >= 20]
            area = sum(g.get_area() for g in groups)
            if groups and (best is None or area > best[2]):
                best = (q, groups, area)
        if not best:
            continue
        q, groups, _ = best
        page = doc[q]
        for k, u in enumerate(groups):
            clip = (u + (-14, -10, 14, 10)) & page.rect  # room for the labels around a drawing
            pix = page.get_pixmap(clip=clip, dpi=200)
            img = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
            img.save(os.path.join(out, f'{code}-{label}' + (f'-{k + 1}' if k else '') + '.webp'), 'WEBP', quality=82, method=6)
        made += 1
    for key, (pn, box) in OVERRIDES.items():
        if key.startswith(code + '-') and (want is None or key in want):
            pix = doc[pn].get_pixmap(clip=pymupdf.Rect(box), dpi=200)
            Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB').save(os.path.join(out, key + '.webp'), 'WEBP', quality=82, method=6)
            made += 1
    print(name, 'drawings cut out:', made)
