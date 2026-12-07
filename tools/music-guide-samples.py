"""Instrument samples for the Music HSC guide's playback, from the University of Iowa Musical Instrument Samples
(theremin.music.uiowa.edu, "may be downloaded and used for any projects, without restrictions").

   py -3.11 -I tools/music-guide-samples.py "<folder of Iowa .aiff files>" "<out: app/audio/ensemble>"

Each Iowa file is a chromatic run on one string (e.g. Cello.arco.mf.sulC.C2Ab2.aiff = C2 up to A♭2, one note at a
time with silence between). The notes are found from the loudness envelope, one note every minor third is kept,
trimmed, levelled and encoded as mono MP3 with ffmpeg. Writes <inst>/<midi>.mp3 and index.json {inst: [midi, …]}."""
import sys, os, re, json, subprocess, warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
import aifc
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def mid(n):
    m = re.match(r'([A-G])(b|#)?(\d)$', n); return 12 * (int(m[3]) + 1) + NAMES[m[1]] + (-1 if m[2] == 'b' else 1 if m[2] == '#' else 0)
# instrument -> (file pattern, seconds kept, which notes: every 3 semitones from this midi)
SETS = {'cello': (r'^Cello\.arco\.mf\.', 3.2), 'cello-pizz': (r'^Cello\.pizz\.mf\.', 1.6),
        'viola': (r'^Viola\.arco\.(sul.\.)?mf\.', 3.0), 'viola-pizz': (r'^Viola\.pizz\.(sul.\.)?mf\.', 1.4),
        'violin': (r'^Violin\.arco\.mf\.', 3.0), 'violin-pizz': (r'^Violin\.pizz\.mf\.', 1.2),
        'recorder': (r'^Flute\.nonvib\.mf\.', 3.0)}

def load(path):
    a = aifc.open(path, 'rb'); n = a.getnframes(); ch = a.getnchannels(); w = a.getsampwidth(); sr = a.getframerate()
    raw = a.readframes(n); a.close()
    x = np.frombuffer(raw, dtype='>i2' if w == 2 else '>i4').astype(np.float32) / (32768 if w == 2 else 2**31)
    if ch > 1: x = x.reshape(-1, ch).mean(1)
    return x, sr

def pitch_of(seg, sr):
    n = len(seg); a = seg[n // 4: n // 4 + int(sr * 0.25)]
    if len(a) < sr * 0.1: a = seg[: int(sr * 0.25)]
    a = a - a.mean(); a *= np.hanning(len(a))
    f = np.fft.irfft(np.abs(np.fft.rfft(a, 2 * len(a))) ** 2)[: len(a)]   # autocorrelation
    lo, hi = int(sr / 2200), int(sr / 55)
    f = f / (f[0] + 1e-9); k = lo + int(np.argmax(f[lo:hi]))
    # prefer the shortest period that is nearly as strong (avoids octave-low picks)
    for d in (2, 3):
        j = int(round(k / d))
        if j > lo and f[j - 2:j + 3].max() > 0.85 * f[k]: k = j - 2 + int(np.argmax(f[j - 2:j + 3]))
    return 69 + 12 * np.log2(sr / k / 440)

def split(x, sr):
    hop = int(sr * 0.01); env = np.sqrt(np.convolve(x * x, np.ones(hop) / hop, 'same'))[::hop]; on = env > env.max() * 0.03
    segs = []; i = 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and (on[j] or (j + 15 < len(on) and on[j:j + 15].any())): j += 1
            if j - i > 15: segs.append((i * hop, j * hop))
            i = j
        else: i += 1
    return segs

def notes_in(x, sr, count):
    hop = int(sr * 0.01); env = np.sqrt(np.convolve(x * x, np.ones(hop) / hop, 'same'))[::hop]
    peak = env.max()
    for thr in np.geomspace(0.25, 0.005, 40):
        on = env > peak * thr; segs = []; i = 0
        while i < len(on):
            if on[i]:
                j = i
                while j < len(on) and (on[j] or (j + 25 < len(on) and on[j:j + 25].any())): j += 1  # gaps < 250 ms join
                if j - i > 8: segs.append((i, j))
                i = j
            else: i += 1
        if len(segs) == count: return [(a * hop, b * hop) for a, b in segs]
    return None

def run():
    os.makedirs(OUT, exist_ok=True); index = {}
    files = sorted(f for f in os.listdir(SRC) if f.endswith('.aiff'))
    for inst, (pat, keep) in SETS.items():
        got = {}
        for f in [f for f in files if re.search(pat, f)]:
            rng = re.search(r'\.([A-G][b#]?\d)([A-G][b#]?\d)?\.aiff$', f)
            lo = mid(rng[1]); hi = mid(rng[2]) if rng[2] else lo
            x, sr = load(os.path.join(SRC, f))
            for (a, b) in split(x, sr):
                p = pitch_of(x[a:b], sr); m = int(round(p))
                if abs(p - m) > 0.35 or not (lo - 2 <= m <= hi + 14): continue   # unclear pitch: skip
                if m % 3 != 0 or m in got: continue   # every minor third (C, D♯, F♯, A)
                a = max(0, a - int(sr * 0.004)); seg = x[a:min(b + int(sr * 0.3), a + int(sr * keep))].copy()
                fade = min(len(seg) // 3, int(sr * 0.12)); seg[-fade:] *= np.linspace(1, 0, fade)
                seg *= 0.7 / max(1e-6, np.abs(seg).max())
                got[m] = (seg, sr)
        d = os.path.join(OUT, inst); os.makedirs(d, exist_ok=True)
        for m, (seg, sr) in sorted(got.items()):
            pcm = (np.clip(seg, -1, 1) * 32767).astype('<i2').tobytes()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(sr), '-ac', '1', '-i', '-', '-codec:a', 'libmp3lame',
                            '-b:a', '64k', os.path.join(d, f'{m}.mp3')], input=pcm, check=True)
        index[inst] = sorted(got)
        kb = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d)) // 1024
        print(inst, len(got), 'notes', kb, 'KB', sorted(got)[:1], '…', sorted(got)[-1:])
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'))

run()
