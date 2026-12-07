"""The timeline of each whole work for the Music HSC guide's journey view: every note's time, length, pitch and part,
plucked or bowed, plus where each bar starts in seconds.

   py -3.11 -I tools/music-guide-journey.py "<folder with the four .musicxml study scores>" "<out .json>"

Timing follows the score's tempo marks (<sound tempo>, crotchets a minute). Tied notes become one note; grace notes
and the touched (diamond) note of an artificial harmonic are left out. Pitches are as stored in the files (sounding)."""
import sys, os, json
from lxml import etree

SRC, OUT = sys.argv[1], sys.argv[2]
FILES = {'LON': '1. Loneliness.musicxml', 'FRE': '5. Freedom.musicxml',
         'MAN2': 'Re-Invention2.musicxml', 'FAU': 'Elegie, Op.24.musicxml'}
STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
INST = {'Violin I': 'violin', 'Violin II': 'violin', 'Viola': 'viola', 'Violoncello': 'cello', 'Cello': 'cello',
        'Tenor Recorder': 'recorder', '': 'piano'}

def midi(p):
    return 12 * (int(p.findtext('octave')) + 1) + STEP[p.findtext('step')] + int(float(p.findtext('alter') or 0))

def work(path):
    root = etree.parse(path, etree.XMLParser(remove_blank_text=True, no_network=True, resolve_entities=False)).getroot()
    names = {sp.get('id'): (sp.findtext('part-name') or '').strip() for sp in root.find('part-list').findall('score-part')}
    parts = root.findall('part')
    # bar lengths (in crotchets) and tempo changes, from the first part
    bars, tempos = [], []  # bars: [label, start_q, len_q]
    q = 0.0; div = 1
    for m in parts[0].findall('measure'):
        cur = 0; mx = 0
        for c in m:
            if c.tag == 'attributes' and c.findtext('divisions'): div = int(c.findtext('divisions'))
            if c.tag == 'direction':
                s = c.find('sound')
                if s is not None and s.get('tempo'): tempos.append((q + cur / div, float(s.get('tempo'))))
            if c.tag == 'sound' and c.get('tempo'): tempos.append((q + cur / div, float(c.get('tempo'))))
            if c.tag == 'note' and c.find('grace') is None and c.find('chord') is None:
                cur += int(c.findtext('duration') or 0); mx = max(mx, cur)
            elif c.tag == 'backup': cur -= int(c.findtext('duration'))
            elif c.tag == 'forward': cur += int(c.findtext('duration')); mx = max(mx, cur)
        ln = mx / div
        bars.append([m.get('number'), q, ln]); q += ln
    total_q = q
    # other parts may carry tempo marks too
    for p in parts[1:]:
        qq = 0.0; div = 1
        for (lab, start, ln), m in zip(bars, p.findall('measure')):
            cur = 0
            for c in m:
                if c.tag == 'attributes' and c.findtext('divisions'): div = int(c.findtext('divisions'))
                s = c.find('sound') if c.tag == 'direction' else (c if c.tag == 'sound' else None)
                if s is not None and s.get('tempo'): tempos.append((start + cur / div, float(s.get('tempo'))))
                if c.tag == 'note' and c.find('grace') is None and c.find('chord') is None: cur += int(c.findtext('duration') or 0)
                elif c.tag == 'backup': cur -= int(c.findtext('duration'))
                elif c.tag == 'forward': cur += int(c.findtext('duration'))
    tempos = sorted(dict(sorted(tempos)).items()) or [(0.0, 120.0)]
    if tempos[0][0] > 0: tempos.insert(0, (0.0, tempos[0][1]))
    def sec(x):  # crotchet position -> seconds
        t = 0.0
        for i, (at, bpm) in enumerate(tempos):
            nxt = tempos[i + 1][0] if i + 1 < len(tempos) else float('inf')
            if x <= at: break
            t += (min(x, nxt) - at) * 60 / bpm
            if x <= nxt: break
        return t
    notes = []; plist = []
    for pi, p in enumerate(parts):
        name = names.get(p.get('id'), '')
        plist.append({'name': name or 'Piano', 'inst': INST.get(name, 'piano')})
        div = 1; pizz = False; open_ties = {}
        for (lab, start, ln), m in zip(bars, p.findall('measure')):
            cur = 0; last_on = 0
            for c in m:
                if c.tag == 'attributes' and c.findtext('divisions'): div = int(c.findtext('divisions'))
                elif c.tag == 'direction':
                    for w in c.iter('words'):
                        t = (w.text or '').lower()
                        if 'pizz' in t: pizz = True
                        elif 'arco' in t: pizz = False
                elif c.tag == 'backup': cur -= int(c.findtext('duration'))
                elif c.tag == 'forward': cur += int(c.findtext('duration'))
                elif c.tag == 'note':
                    if c.find('grace') is not None: continue
                    d = int(c.findtext('duration') or 0)
                    chord = c.find('chord') is not None
                    on = last_on if chord else cur
                    if not chord: last_on = cur; cur += d
                    pt = c.find('pitch')
                    if pt is None: continue
                    if c.findtext('notehead') == 'diamond': continue
                    k = midi(pt); voice = c.findtext('voice') or '1'
                    t0, t1 = start + on / div, start + (on + d) / div
                    ties = [t.get('type') for t in c.findall('tie')]
                    key = (k, voice)
                    if 'stop' in ties and key in open_ties:
                        n = open_ties[key]; n[1] = t1
                        if 'start' not in ties: del open_ties[key]
                        continue
                    n = [t0, t1, k, pi, 1 if pizz else 0, lab]
                    notes.append(n)
                    if 'start' in ties: open_ties[key] = n
    out = []
    for t0, t1, k, pi, pz, lab in notes:
        a, b = sec(t0), sec(t1)
        out.append([round(a, 3), round(max(0.06, b - a), 3), k, pi, pz])
    out.sort()
    return {'parts': plist, 'bars': [[lab, round(sec(s), 3)] for lab, s, ln in bars], 'end': round(sec(total_q), 3), 'notes': out}

# sections (from the score analyses' section maps): first bar, label
SECTIONS = {
    'LON': [(0, 'A'), (9, 'B'), (13, 'A′')],
    'FRE': [(1, 'Intro'), (2, 'A'), (13, 'A′'), (22, 'Lament'), (31, 'B'), (43, 'B′'), (57, 'C'), (69, 'B'), (81, 'B′'),
            (95, 'C′'), (109, 'Coda')],
    'MAN2': [(1, 'Intro'), (14, 'A'), (30, 'B'), (44, 'C'), (52, 'D'), (60, 'D1'), (68, 'E'), (76, 'E1'), (84, 'F'),
             (91, 'G'), (98, 'H'), (114, 'Coda'), (130, 'I')],
    'FAU': [(1, 'Intro'), (2, 'A'), (23, 'B'), (34, 'Climax'), (39, 'A′'), (45, 'Coda')],
}
data = {k: work(os.path.join(SRC, f)) for k, f in FILES.items()}
for k, v in data.items():
    at = {lab: t for lab, t in v['bars']}
    v['sections'] = [[lab, at[str(b)], b] for b, lab in SECTIONS[k] if str(b) in at]
json.dump(data, open(OUT, 'w'), separators=(',', ':'))
for k, v in data.items():
    print(k, len(v['notes']), 'notes', len(v['bars']), 'bars', round(v['end']), 's', [p['inst'] for p in v['parts']])
