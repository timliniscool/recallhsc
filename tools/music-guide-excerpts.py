"""Cut the short score excerpts the Music HSC guide engraves (one per evidence card) out of the four study scores.

   py -3.11 -I tools/music-guide-excerpts.py "<folder with the .musicxml files>" "<out folder>"

Called by tools/music-guide-scores.cjs. Each excerpt keeps only the listed parts and bars. The clef, key, time,
divisions and any 8va line in force at the first bar are carried into it; layout breaks, credits and editorial
notes are dropped. Only these few bars per card are ever written out: the full scores are never copied."""
import copy, json, sys, os
from lxml import etree

SRC, OUT = sys.argv[1], sys.argv[2]
FILES = {'LON': '1. Loneliness.musicxml', 'FRE': '5. Freedom.musicxml',
         'MAN2': 'Re-Invention2.musicxml', 'FAU': 'Elegie, Op.24.musicxml'}
# id: (first bar, last bar, parts)
LON = {'LON-01': (0, 1, 'P1'), 'LON-02': (3, 3, 'P1'), 'LON-03': (8, 8, 'P1'), 'LON-04': (1, 1, 'P1 P4'),
       'LON-05': (3, 4, 'P4'), 'LON-06': (9, 9, 'P1'), 'LON-07': (9, 9, 'P2 P3'), 'LON-08': (17, 18, 'P1 P4'),
       'LON-09': (15, 15, 'P1'), 'LON-10': (11, 11, 'P1'), 'LON-11': (7, 7, 'P1'), 'LON-12': (16, 16, 'P1'),
       'LON-13': (8, 8, 'P4'), 'LON-14': (12, 12, 'P1 P2 P3 P4'), 'LON-15': (17, 18, 'P1')}
FRE = {'FRE-01': (2, 3, 'P1'), 'FRE-02': (6, 6, 'P1 P2'), 'FRE-03': (31, 31, 'P3'), 'FRE-04': (32, 33, 'P1 P2 P4'),
       'FRE-05': (42, 43, 'P1'), 'FRE-06': (62, 64, 'P4'), 'FRE-07': (58, 59, 'P1'), 'FRE-08': (105, 108, 'P1'),
       'FRE-09': (111, 112, 'P1 P2 P3 P4'), 'FRE-10': (17, 17, 'P1'), 'FRE-11': (23, 24, 'P1 P4'),
       'FRE-12': (55, 55, 'P3 P4'), 'FRE-13': (107, 109, 'P2'), 'FRE-14': (13, 13, 'P4'), 'FRE-15': (42, 42, 'P1')}
MAN2 = {'MAN2-01': (30, 33, 'P1 P2'), 'MAN2-02': (18, 21, 'P1 P2'), 'MAN2-03': (30, 31, 'P2 P3 P4 P5'),
        'MAN2-04': (52, 55, 'P1 P5'), 'MAN2-05': (68, 71, 'P2'), 'MAN2-06': (69, 70, 'P1'),
        'MAN2-07': (84, 87, 'P2'), 'MAN2-08': (1, 5, 'P2 P3 P4 P5'), 'MAN2-09': (135, 138, 'P1 P5'),
        'MAN2-11': (44, 45, 'P1'), 'MAN2-12': (22, 25, 'P1 P3'), 'MAN2-13': (34, 35, 'P3'),
        'MAN2-14': (98, 98, 'P5'), 'MAN2-15': (109, 109, 'P1'), 'MAN2-16': (50, 51, 'P1'),
        'MAN2-17': (64, 67, 'P1 P2 P3 P4 P5'), 'MAN2-18': (126, 126, 'P1 P2 P3 P4 P5')}
FAU = {'FAU-01': (2, 2), 'FAU-02': (2, 2), 'FAU-03': (8, 9), 'FAU-04': (21, 22), 'FAU-05': (15, 16), 'FAU-06': (23, 24),
       'FAU-07': (39, 39), 'FAU-08': (42, 45), 'FAU-09': (45, 45), 'FAU-10': (1, 1), 'FAU-11': (18, 18),
       'FAU-12': (11, 11), 'FAU-13': (28, 29), 'FAU-14': (30, 30), 'FAU-15': (35, 35), 'FAU-16': (38, 38),
       'FAU-17': (51, 53)}
CARDS = {**{k: ('LON',) + v for k, v in LON.items()}, **{k: ('FRE',) + v for k, v in FRE.items()},
         **{k: ('MAN2',) + v for k, v in MAN2.items()}, **{k: ('FAU', a, b, 'P1') for k, (a, b) in FAU.items()}}

def num(m):
    try: return int(m.get('number'))
    except (TypeError, ValueError): return None

def cut(tree, a, b, parts):
    root = copy.deepcopy(tree.getroot())
    for tag in ('credit', 'work', 'movement-number', 'movement-title', 'defaults'):
        for e in root.findall(tag): root.remove(e)
    pl = root.find('part-list')
    for e in list(pl):
        if e.tag == 'part-group' or (e.tag == 'score-part' and e.get('id') not in parts): pl.remove(e)
    # the tempo in force at the first bar (the last <sound tempo> before it, in any part): without it the excerpt
    # plays at the default 120 crotchets a minute
    tempo = None
    for p in root.findall('part'):
        for m in p.findall('measure'):
            n = num(m)
            if n is None or n > a: break
            for snd in m.iter('sound'):
                if snd.get('tempo'): tempo = None if n == a else snd.get('tempo')
            if n == a: break
        if tempo: break
    # (the first bar sets its own tempo in some part: nothing to carry)
    if any(snd.get('tempo') for p in root.findall('part') for m in p.findall('measure') if num(m) == a for snd in m.iter('sound')):
        tempo = None
    for p in root.findall('part'):
        if p.get('id') not in parts: root.remove(p); continue
        st = {'divisions': None, 'key': None, 'time': None, 'staves': None, 'transpose': None, 'clef': {}}
        shift = {}  # staff number -> octave-shift element in force
        pizz = False
        kept = []
        for m in list(p.findall('measure')):
            n = num(m)
            inside = n is not None and a <= n <= b
            if not inside:
                # bars before the excerpt only update what is in force
                if n is not None and n < a or (n is None and not kept):
                    for at in m.findall('attributes'):
                        for c in at:
                            if c.tag == 'clef': st['clef'][c.get('number', '1')] = copy.deepcopy(c)
                            elif c.tag in st: st[c.tag] = copy.deepcopy(c)
                    for dt in m.iter('octave-shift'):
                        d = dt.getparent().getparent(); s = (d.findtext('staff') or '1')
                        if dt.get('type') == 'stop': shift.pop(s, None)
                        else: shift[s] = dt
                    for w in m.iter('words'):   # plucked or bowed, as last marked
                        t = (w.text or '').lower()
                        if 'pizz' in t: pizz = True
                        elif 'arco' in t: pizz = False
                p.remove(m); continue
            kept.append(m)
        if not kept: raise SystemExit(f'no bars {a}-{b} in {p.get("id")}')
        first = kept[0]
        # the attributes in force, merged with the first bar's own (if it opens with them)
        # (every attributes block before the first note: a bar can open with a time change and then a clef change)
        kids = list(first); firstnote = next((k for k, c in enumerate(kids) if c.tag in ('note', 'backup', 'forward')), len(kids))
        for own in [c for c in kids[:firstnote] if c.tag == 'attributes']:
            for c in own:
                if c.tag == 'clef': st['clef'][c.get('number', '1')] = copy.deepcopy(c)
                elif c.tag in st: st[c.tag] = copy.deepcopy(c)
            first.remove(own)
        at = etree.Element('attributes')
        for k in ('divisions', 'key', 'time', 'staves'):
            if st[k] is not None: at.append(copy.deepcopy(st[k]))
        for k in sorted(st['clef']): at.append(copy.deepcopy(st['clef'][k]))
        if st['transpose'] is not None: at.append(copy.deepcopy(st['transpose']))
        first.insert(0, at)
        pos = 1
        first_words = ' '.join((w.text or '').lower() for c in list(first)[:firstnote + 1] for w in c.iter('words'))
        if pizz and 'arco' not in first_words and 'pizz' not in first_words:
            d = etree.Element('direction', placement='above'); etree.SubElement(etree.SubElement(d, 'direction-type'), 'words').text = '(pizz.)'
            first.insert(pos, d); pos += 1
        if tempo and not any(c.tag == 'direction' and c.find('sound[@tempo]') is not None for c in list(first)[:firstnote + 1]):
            d = etree.Element('direction'); etree.SubElement(etree.SubElement(d, 'direction-type'), 'words').text = ''
            etree.SubElement(d, 'sound', tempo=tempo); first.insert(pos, d); pos += 1
        for s, e in shift.items():
            d = etree.Element('direction'); dt = etree.SubElement(d, 'direction-type')
            o = etree.SubElement(dt, 'octave-shift', type=e.get('type'), size=e.get('size', '8'), number=e.get('number', '1'))
            if s != '1' or (st['staves'] is not None and st['staves'].text != '1'): etree.SubElement(d, 'staff').text = s
            first.insert(pos, d); pos += 1
        for m in kept:
            for e in m.findall('print'): m.remove(e)
            for w in m.iter('words'):
                t = (w.text or '').strip()
                # the free-repeat signs are written as text with an editorial note: keep only the sign
                if t[:2] in ('‖:', ':‖') and '[' in t: w.text = t[:2]; continue
                if t in ('lead', '(short slide line before note)', 'Sydney, August 2005') or t.startswith('[') or t.startswith('*') or len(t) > 48 or 'sign printed' in t:
                    d = w.getparent().getparent()
                    if d.getparent() is not None: d.getparent().remove(d)
            m.attrib.pop('width', None)
        # an 8va line still open at the end of the excerpt is closed there
        open_ = {}
        for m in kept:
            for dt in m.iter('octave-shift'):
                k = dt.get('number', '1')
                if dt.get('type') == 'stop': open_.pop(k, None)
                else: open_[k] = dt
        for k, e in open_.items():
            d = etree.SubElement(kept[-1], 'direction'); dt = etree.SubElement(d, 'direction-type')
            etree.SubElement(dt, 'octave-shift', type='stop', size=e.get('size', '8'), number=k)
            st_ = e.getparent().getparent().findtext('staff')
            if st_: etree.SubElement(d, 'staff').text = st_
    return root

os.makedirs(OUT, exist_ok=True)
parser = etree.XMLParser(remove_blank_text=True, load_dtd=False, no_network=True, resolve_entities=False)
trees = {k: etree.parse(os.path.join(SRC, f), parser) for k, f in FILES.items()}
index = {}
for cid, (w, a, b, parts) in CARDS.items():
    root = cut(trees[w], a, b, parts.split())
    path = os.path.join(OUT, cid + '.musicxml')
    etree.ElementTree(root).write(path, xml_declaration=True, encoding='UTF-8')
    names = [(sp.findtext('part-name') or '').strip() or 'Piano' for sp in root.find('part-list').findall('score-part')]
    index[cid] = {'work': w, 'bars': [a, b], 'parts': names}
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), indent=0)
print(len(index), 'excerpts')
