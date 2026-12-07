"""Crop the few passages the engraver can't draw faithfully (the cello's "seagull" harmonic glissandi with their free
repeats) from the scans of the printed score, for the Music HSC guide's "As printed" panels.

   py -3.11 -I tools/music-guide-scans.py "<Transcription/work/pages folder>" "<out folder: app/img/guide>"

Only these small excerpts are written (greyscale WebP); the scans themselves are never copied."""
import sys, os
from PIL import Image, ImageOps

PAGES, OUT = sys.argv[1], sys.argv[2]
# id: (page image, (left, top, right, bottom) in page pixels, caption)
CROPS = {
    'LON-04': ('loneliness/p01.png', None, 'As printed: bb. 0–1, Violin I and violoncello'),
    'FRE-06': ('freedom/p06.png', (268, 860, 1432, 1312), 'As printed: bb. 62–64'),
    'FRE-09': ('freedom/p11.png', (268, 1398, 1440, 1872), 'As printed: bb. 110–112'),
}
os.makedirs(OUT, exist_ok=True)
for cid, (page, box, cap) in CROPS.items():
    if box is None:
        # Loneliness: the first system of page 1, as located for the score analysis (bb. 0–1, above the footnote)
        im = Image.open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(PAGES))), 'work', 'hsc-score-analysis', 'LON', 'c_b0-1.png'))
        im = im.crop((0, 0, im.width, 404))
    else:
        im = Image.open(os.path.join(PAGES, page)).crop(box)
    im = ImageOps.autocontrast(ImageOps.grayscale(im), cutoff=1)
    if im.width > 1200: im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
    im.save(os.path.join(OUT, cid + '.webp'), 'WEBP', quality=72, method=6)
    print(cid, im.size, os.path.getsize(os.path.join(OUT, cid + '.webp')) // 1024, 'KB', cap)
