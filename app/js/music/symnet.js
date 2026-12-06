/* RecallHSC Music · trained symbol classifier for handwritten notation, as an assistant to the guided reader (recog.js).
   Model: a small CNN (54 symbol classes + a notehead-centre heat map, js/music/model/music-symbols.onnx, ~1 MB), run on
   the device with ONNX Runtime Web (js/vendor/ort/, using the wasm files the handwriting reader already ships in
   js/vendor/transformers/). Nothing is uploaded. Weights are derived from CC BY-NC-SA data: non-commercial use only
   (see docs/MUSIC_MODE.md, Credits).

   MusicSymNet.readInk(strokes, layout, expected, opts) -> Promise of the same result as RecallMusic.readInk.
     The first call starts loading the model (never at page load) and waits for it up to WAIT_MS; if it can't load
     (offline before the first download, no wasm, an error) the rule-based reader is used and the result is exactly
     what it would have been without the model.

   How it is combined with the rules (the model assists, it never overrides blindly)
     1 group the strokes spatially (the model's own grouping: a stem touching its head is one "quarter_note"; beams never
       join stems; with model/grouping.json a learned stroke-pair scorer decides, else the rules), then classify every group of a stave in one batch (classifyBatch) and re-rank stem/barline and
       beam/ledger with the stave (applyStaffContext)
     2 pick a label per group against the expected figure: below MIN_PROB top-1 -> rules; top-1 >= SURE -> that label;
       otherwise the most likely label in the top 3 (>= ALT_PROB) that the expected stave could contain; none -> rules
     3 turn the label into recog.js's vocabulary. Notes are split back into parts by geometry (recog's own stroke
       segmentation): head(s) at the heat-map centres (count capped by the biggest expected chord), the stem as a
       vline carrying the model's flag count, flag ink consumed. Accidentals, rests, dots and flags become one group
       each (acc/rest/dot/curve); clefs, time signatures, dynamics and other marks become 'mark' (never notes or
       rests). Beams, ledger lines, barlines, ties, hairpins, text and "other" stay with the rules (they're decided by
       position, which recog already does well)
     4 recog.js then assembles, pitches and settles exactly as before. */
(function(M){
'use strict';
const R=M._recog;
const MODEL_REV='s5';       // bump with MUSICSYM in sw.js when the model changes
const MIN_PROB=.3,SURE=.8,ALT_PROB=.1,WAIT_MS=8000;

/* ---------- port of the reference client (musicsym.js); strokes are [[x,y],…] in staff spaces, so ss = 1 ---------- */
const IMG=64,INNER=56,MIN_SIDE=2,RADIUS_K=.08,RADIUS_MIN=.9,RADIUS_MAX=2.2,HEAT=32;
function render(strokes){
  const segs=[];
  for(const p of strokes){if(!p.length)continue;if(p.length===1){segs.push([p[0][0],p[0][1],p[0][0],p[0][1]]);continue}for(let i=0;i+1<p.length;i++)segs.push([p[i][0],p[i][1],p[i+1][0],p[i+1][1]])}
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const s of segs){x0=Math.min(x0,s[0],s[2]);x1=Math.max(x1,s[0],s[2]);y0=Math.min(y0,s[1],s[3]);y1=Math.max(y1,s[1],s[3])}
  const w=x1-x0,h=y1-y0,sc=INNER/Math.max(w,h,MIN_SIDE),cx=(x0+x1)/2,cy=(y0+y1)/2;
  const r=Math.min(Math.max(RADIUS_K*sc,RADIUS_MIN),RADIUS_MAX),reach=r+.5,img=new Float32Array(IMG*IMG);
  for(const s of segs){
    const ax=(s[0]-cx)*sc+IMG/2,ay=(s[1]-cy)*sc+IMG/2,bx=(s[2]-cx)*sc+IMG/2,by=(s[3]-cy)*sc+IMG/2;
    const dx=bx-ax,dy=by-ay,ll=Math.max(dx*dx+dy*dy,1e-9);
    const i0=Math.max(0,Math.floor(Math.min(ay,by)-reach-1)),i1=Math.min(IMG-1,Math.ceil(Math.max(ay,by)+reach+1));
    const j0=Math.max(0,Math.floor(Math.min(ax,bx)-reach-1)),j1=Math.min(IMG-1,Math.ceil(Math.max(ax,bx)+reach+1));
    for(let i=i0;i<=i1;i++){const gy=i+.5;for(let j=j0;j<=j1;j++){const gx=j+.5;
      let t=((gx-ax)*dx+(gy-ay)*dy)/ll;t=t<0?0:t>1?1:t;
      const ex=gx-(ax+t*dx),ey=gy-(ay+t*dy),v=r+.5-Math.sqrt(ex*ex+ey*ey);
      if(v>img[i*IMG+j])img[i*IMG+j]=v>1?1:v}}
  }
  return{img,feat:new Float32Array([Math.log(w+.1),Math.log(h+.1)]),tf:{cx,cy,sc}};
}
/* ---------- grouping (round 2): a verbatim copy of the reference client's (training repo out/musicsym.js of the current drop), so the
   groups are identical. With the learned pair model (model/grouping.json) two strokes join when a small tree model
   says they are one symbol (p > 0.6; the rules' own decision is one of its inputs); without it, the rules. */
function trimmed(p, ss) {
  // drop the first/last ~12% of the path length (at most 0.25 ss each end): pen hooks
  const n = p.length;
  if (n < 4) return p;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  const L = cum[n - 1], cut = Math.min(0.12 * L, 0.25 * ss);
  let i0 = 0, i1 = n - 1;
  while (i0 < n - 2 && cum[i0] < cut) i0++;
  while (i1 > i0 + 1 && L - cum[i1] < cut) i1--;
  return p.slice(i0, i1 + 1);
}

function strokeInfo(s, ss) {
  const p = s.points || s;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  for (let i = 0; i < p.length; i++) {
    x0 = Math.min(x0, p[i].x); x1 = Math.max(x1, p[i].x); y0 = Math.min(y0, p[i].y); y1 = Math.max(y1, p[i].y);
    if (i) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  }
  const q = trimmed(p, ss);
  let qlen = 0;
  for (let i = 1; i < q.length; i++) qlen += Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y);
  const a = q[0], b = q[q.length - 1];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  const straight = qlen > 0 ? chord / qlen : 0;
  const angS = Math.atan2(b.y - a.y, b.x - a.x);
  const ang = Math.abs(angS) * 180 / Math.PI; // 0..180
  const fromH = Math.min(ang, 180 - ang); // 0 = horizontal, 90 = vertical
  const w = (x1 - x0) / ss, h = (y1 - y0) / ss;
  const Lq = chord / ss;
  let kind = "blob";
  if (straight > 0.85 && fromH > 65 && h >= 1.8) kind = "vline";                  // stem, barline, clef spine, accidental upright
  else if (straight > 0.85 && fromH < 14 && Lq >= 1.0 && Lq < 2.8) kind = "hline"; // ledger line (or accidental bar)
  else if (fromH < 35 && w >= 1.5 && h < 0.45 * w + 0.8 && (straight > 0.85 || w >= 2.5)) kind = "beamlike"; // beam / hairpin arm / tie
  const upright = straight > 0.7 && fromH > 55 && h >= 1.0;
  // principal axis (robust to a slash drawn back and forth): thinness, length, direction
  let mx = 0, my = 0;
  for (const t of p) { mx += t.x; my += t.y; }
  mx /= p.length; my /= p.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const t of p) { sxx += (t.x - mx) ** 2; syy += (t.y - my) ** 2; sxy += (t.x - mx) * (t.y - my); }
  sxx /= p.length; syy /= p.length; sxy /= p.length;
  const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc, l2 = Math.max(0, tr / 2 - disc);
  const thin = l1 > 0 ? Math.sqrt(l2 / l1) : 1, Lmaj = Math.sqrt(12 * l1) / ss;
  let dir = Math.atan2(l1 - sxx, sxy) * 180 / Math.PI;                                       // unsigned direction 0..180
  if (Math.abs(sxy) < 1e-12) dir = sxx >= syy ? 0 : 90;
  if (dir < 0) dir += 180; if (dir >= 180) dir -= 180;
  const pf = Math.min(dir, 180 - dir);
  const slashy = thin < 0.2 && pf >= 12 && pf <= 60 && Lmaj >= 0.45 && Lmaj <= 1.9;           // tremolo slash candidate
  return { x0, y0, x1, y1, w, h, len: len / ss, straight, fromH, kind, upright, slashy, dir, pts: p };
}

function minDist(A, B, ss) {
  // min point-to-point distance (ss units) on sub-sampled points
  const step = (P) => Math.max(1, Math.floor(P.length / 40));
  let best = Infinity;
  const sa = step(A.pts), sb = step(B.pts);
  for (let i = 0; i < A.pts.length; i += sa) {
    const p = A.pts[i];
    for (let j = 0; j < B.pts.length; j += sb) {
      const q = B.pts[j];
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < best) best = d;
    }
  }
  // include last points
  for (const p of [A.pts[A.pts.length - 1]]) for (const q of B.pts) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
  for (const q of [B.pts[B.pts.length - 1]]) for (const p of A.pts) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
  return best / ss;
}

function bboxOverlap(A, B) {
  const ix = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), iy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
  if (ix <= 0 || iy <= 0) return 0;
  const aa = Math.max((A.x1 - A.x0) * (A.y1 - A.y0), 1e-6), ab = Math.max((B.x1 - B.x0) * (B.y1 - B.y0), 1e-6);
  return (ix * iy) / Math.min(aa, ab);
}

function crossesInterior(H, V, ss, reach = 0.1) {
  // horizontal-ish stroke H crosses (or stops within `reach` ss of) vertical-ish V, away from V's ends
  const midx = (V.x0 + V.x1) / 2;
  if (midx < H.x0 - reach * ss || midx > H.x1 + reach * ss) return false;
  const hy = (H.y0 + H.y1) / 2;
  return hy > V.y0 + 0.3 * ss && hy < V.y1 - 0.3 * ss;
}

const dirDiff = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 180 - d); };
const xOverlap = (A, B) => (Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0)) / Math.max(1e-6, Math.min(A.x1 - A.x0, B.x1 - B.x0));
function lineGap(A, B, ss) {
  // vertical distance between two near-parallel straight strokes at the middle of their x-overlap (ss)
  const xm = (Math.max(A.x0, B.x0) + Math.min(A.x1, B.x1)) / 2;
  const yAt = (S) => { const a = S.pts[0], b = S.pts[S.pts.length - 1]; const t = Math.abs(b.x - a.x) < 1e-9 ? 0.5 : (xm - a.x) / (b.x - a.x); return a.y + t * (b.y - a.y); };
  return Math.abs(yAt(A) - yAt(B)) / ss;
}

const GROUP_PARAMS = { touch: 0.3, overlap: 0.5, pairModel: null, pairThreshold: 0.6, textBelow: 6.0 };
// Round 2: the learned stroke-pair grouper. Load grouping.json once and pass it here; from then on groupStrokes uses it
// (without it the hand-written rules are used, as before).

// per-stroke analysis shared by the rules and the learned pair scorer
function analyseStrokes(strokes, staffSpace) {
  const ss = staffSpace;
  const info = strokes.map((s) => strokeInfo(s, ss));
  // tremolo slashes: a slash crossing exactly one long upright (a stem) with no second upright beside it (a sharp)
  const trem = info.map((A) => {
    if (!A.slashy) return false;
    const crossed = info.filter((B) => B !== A && B.upright && crossesInterior(A, B, ss, 0.05));
    if (crossed.length !== 1 || crossed[0].h < 2.5) return false;
    const U = crossed[0], ux = (U.x0 + U.x1) / 2;
    if (ux < A.x0 + 0.15 * ss || ux > A.x1 - 0.15 * ss) return false;   // must cross the stem (a flag only starts at it)
    return !info.some((B) => B !== A && B !== U && B.upright && Math.abs((B.x0 + B.x1) / 2 - ux) < 1.1 * ss &&
      Math.min(B.y1, U.y1) - Math.max(B.y0, U.y0) > 0.5 * ss);
  });
  // sharps/naturals: a short flat-ish stroke that crosses the interior of >= 2 upright strokes belongs with them
  // (beams attach at stem ENDS, so they never satisfy this)
  const isBar = (A) => !A.upright && A.w < 3.6 && A.h < 1.6;
  const sloped = (A) => A.fromH >= 8 && A.fromH <= 45;
  const hCross = info.map((A, i) => { if (!isBar(A) || trem[i]) return 0; const c = info.filter((B) => B !== A && B.upright && crossesInterior(A, B, ss, 0.25)).length; return c >= 1 && sloped(A) ? Math.max(c, 2) : c; });
  return { ss, info, trem, hCross };
}
const near = (A, B, ss) => !(A.x0 > B.x1 + ss || B.x0 > A.x1 + ss || A.y0 > B.y1 + ss || B.y0 > A.y1 + ss);
const big = (X) => Math.max(X.w, X.h) >= 4.0;
const bigCurve = (X) => X.kind === "blob" && X.w >= 1.7 && X.h >= 2.6;   // clef body, text word
const lineish = (X) => X.kind === "beamlike" || X.kind === "hline";
const tinyS = (X) => X.w < 0.35 && X.h < 0.35;

// the hand-written rules: should strokes i and j be in one group?
function ruleJoin(ctx, i, j, params = GROUP_PARAMS) {
  const { ss, info, trem, hCross } = ctx, A = info[i], B = info[j];
  const ka = A.kind, kb = B.kind;
  if (trem[i] || trem[j])                                          // tremolo slashes join only each other
    return A.slashy && B.slashy && dirDiff(A.dir, B.dir) < 18 && xOverlap(A, B) > 0.4 &&
      Math.hypot((A.x0 + A.x1 - B.x0 - B.x1) / 2, (A.y0 + A.y1 - B.y0 - B.y1) / 2) < 1.0 * ss;
  if ((hCross[i] >= 2 && B.upright && crossesInterior(A, B, ss, 0.25)) ||
      (hCross[j] >= 2 && A.upright && crossesInterior(B, A, ss, 0.25))) return true;
  if (hCross[i] >= 2 && hCross[j] >= 2) return true;               // the two bars of one sharp
  // double / final barline: two long parallel uprights side by side
  if (ka === "vline" && kb === "vline" && A.h >= 3 && B.h >= 3 && Math.abs((A.x0 + A.x1 - B.x0 - B.x1) / 2) < 0.65 * ss &&
      (Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0)) > 0.75 * Math.min(A.y1 - A.y0, B.y1 - B.y0)) return true;
  const ov = bboxOverlap(A, B);
  // stacked parallel beams (beam_2 / beam_3); ledger lines are 1 ss apart, so two short lines need < 0.85 ss
  if (lineish(A) && lineish(B) && dirDiff(A.dir, B.dir) < 8 && xOverlap(A, B) > 0.5) {
    const g = lineGap(A, B, ss);
    if (g > 0.25 && g < (ka === "beamlike" || kb === "beamlike" ? 1.05 : 0.85)) return true;
  }
  if (ka === "beamlike" || kb === "beamlike") {
    // beams never join stems/heads; two beam-like strokes join if they overlap a lot (double beam, hairpin)
    if (ka === kb) return ov > params.overlap || minDist(A, B, ss) < 0.2;
    const Bm = ka === "beamlike" ? A : B;
    return Bm.w < 2.6 && ov > 0.6;                                  // short bar laid over another symbol
  }
  if (ka === "hline" || kb === "hline") {
    const H = ka === "hline" ? A : B, hi = ka === "hline" ? i : j, O = ka === "hline" ? B : A;
    if (hCross[hi] >= 2 && O.upright && crossesInterior(H, O, ss, 0.25)) return true; // sharp bars
    if (O.kind === "hline" && ov > 0.3) return true;
    return O.kind === "blob" && H.x0 >= O.x0 - 0.15 * ss && H.x1 <= O.x1 + 0.15 * ss &&
      H.y0 >= O.y0 - 0.15 * ss && H.y1 <= O.y1 + 0.15 * ss;          // fill stroke inside a head / rest; ledger lines stay separate
  }
  if (ov > params.overlap) return true;
  const d = minDist(A, B, ss);
  const small = (X) => Math.max(X.w, X.h) < 0.6;
  if ((small(A) && bigCurve(B)) || (small(B) && bigCurve(A))) return d < 0.9;  // clef dots / flecks
  if (tinyS(A) || tinyS(B)) {                                      // dots only join when really touching
    const O = tinyS(A) ? B : A;
    return d < 0.12 || (big(O) && d < 0.5) || (bigCurve(O) && d < 0.9);
  }
  return d < params.touch;
}

// endpoint-to-stroke distance (ss): how close one stroke's start/end comes to the other stroke's ink
function endDist(A, B, ss) {
  let best = Infinity;
  const st = Math.max(1, Math.floor(B.pts.length / 60));
  for (const p of [A.pts[0], A.pts[A.pts.length - 1]]) for (let k = 0; k < B.pts.length; k += st) { const q = B.pts[k]; best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y)); }
  return best / ss;
}
const KIND_CODE = { blob: 0, vline: 1, hline: 2, beamlike: 3 };
// features of a stroke pair for the learned "same symbol?" scorer; the larger stroke (by bbox side) comes first
function pairFeatures(ctx, i, j) {
  const { ss, info, trem, hCross } = ctx;
  let A = info[i], B = info[j], ia = i, ib = j;
  if (Math.max(B.w, B.h) > Math.max(A.w, A.h)) { const t = A; A = B; B = t; ia = j; ib = i; }
  const yOverlap = (P, Q) => (Math.min(P.y1, Q.y1) - Math.max(P.y0, Q.y0)) / Math.max(1e-6 * ss, Math.min(P.y1 - P.y0, Q.y1 - Q.y0));
  const clip = (v, a, b) => Math.max(a, Math.min(b, v));
  const inside = B.x0 >= A.x0 - 0.15 * ss && B.x1 <= A.x1 + 0.15 * ss && B.y0 >= A.y0 - 0.15 * ss && B.y1 <= A.y1 + 0.15 * ss;
  return [
    minDist(A, B, ss), bboxOverlap(A, B), clip(xOverlap(A, B), -3, 1), clip(yOverlap(A, B), -3, 1),
    Math.abs((A.x0 + A.x1 - B.x0 - B.x1) / 2) / ss, Math.abs((A.y0 + A.y1 - B.y0 - B.y1) / 2) / ss,
    A.w, A.h, B.w, B.h, A.straight, B.straight, KIND_CODE[A.kind], KIND_CODE[B.kind],
    +A.upright, +B.upright, +A.slashy, +B.slashy, +tinyS(A), +tinyS(B), dirDiff(A.dir, B.dir),
    lineish(A) && lineish(B) && xOverlap(A, B) > 0 ? lineGap(A, B, ss) : -1,
    +(crossesInterior(A, B, ss, 0.25) || crossesInterior(B, A, ss, 0.25)), hCross[ia], hCross[ib], +(trem[ia] || trem[ib]),
    +ruleJoin(ctx, i, j), A.len, B.len, +inside, endDist(A, B, ss), endDist(B, A, ss), A.fromH, B.fromH, +bigCurve(A),
  ];
}
// small gradient-boosted tree model: {base, trees:[{f:[],t:[],l:[],r:[],v:[]}]}; f < 0 marks a leaf
function treeScore(model, x) {
  let s = model.base;
  for (const T of model.trees) {
    let k = 0;
    while (T.f[k] >= 0) k = x[T.f[k]] <= T.t[k] ? T.l[k] : T.r[k];
    s += T.v[k];
  }
  return 1 / (1 + Math.exp(-s));
}

// written words and dynamics under the stave: the rules (touching letters join) are kept there, because the learned
// scorer tends to split letters. params.textBelow: staff spaces below a stave's top line from which this applies (null: off)
function textPair(ctx, i, j, params) {
  const yb = params.textBelow;
  if (yb == null) return false;
  const A = ctx.info[i], B = ctx.info[j], ss = ctx.ss;
  // stave-relative: y measured from the top line of the nearest stave above (params.staffTops, staff spaces; default [0])
  const tops = params.staffTops && params.staffTops.length ? params.staffTops : [0];
  const rel = (y) => { let t = -Infinity; for (const v of tops) if (v * ss <= y && v > t) t = v; if (t === -Infinity) t = Math.min(...tops); return y / ss - t; };
  if (A.kind !== "blob" || B.kind !== "blob" || rel((A.y0 + A.y1) / 2) < yb || rel((B.y0 + B.y1) / 2) < yb) return false;
  if (Math.max(A.w, A.h) > 3 || Math.max(B.w, B.h) > 3) return false;
  return ruleJoin(ctx, i, j, params);
}
// params.pairModel (from grouping.json) switches from the rules to the learned scorer (pairThreshold, default 0.5)
function groupStrokesRef(strokes, staffSpace, params = GROUP_PARAMS) {
  const ctx = analyseStrokes(strokes, staffSpace), { ss, info, trem } = ctx;
  const n = info.length;
  const parent = info.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const model = params.pairModel || null, thr = (model && model.threshold) || (params.pairThreshold ?? 0.5); // the model's own threshold if it has one
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!near(info[i], info[j], ss)) continue;                     // quick reject
      if (model ? (treeScore(model, pairFeatures(ctx, i, j)) > thr || textPair(ctx, i, j, params)) : ruleJoin(ctx, i, j, params)) join(i, j);
    }
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  const out = [];
  for (const idx of groups.values()) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of idx) { x0 = Math.min(x0, info[i].x0); y0 = Math.min(y0, info[i].y0); x1 = Math.max(x1, info[i].x1); y1 = Math.max(y1, info[i].y1); }
    out.push({ strokeIdx: idx, strokes: idx.map((i) => strokes[i]), bbox: { x0, y0, x1, y1 },
               kind: idx.every((i) => trem[i]) ? "tremolo" : (idx.length === 1 ? info[idx[0]].kind : "group") });
  }
  out.sort((a, b) => a.bbox.x0 - b.bbox.x0);
  return out;
}

let GROUPING=null; // the learned pair model (grouping.json), or null: the rules
// strokes [[x,y],…] in staff spaces -> [{strokeIdx, strokes, bbox, kind}] sorted by x. model: the pair model to use
// (default: the loaded one; null: the rules). tops: the y of each stave's top line (for words and dynamics under a stave)
function groupStrokes(strokes,model,tops){
  const pm=model===undefined?GROUPING:model;
  const P=Object.assign({},GROUP_PARAMS,{pairModel:pm||null,staffTops:tops||[0]});
  const pts=strokes.map(p=>({points:p.map(q=>({x:q[0],y:q[1]}))}));
  return groupStrokesRef(pts,1,P).map(g=>({strokeIdx:g.strokeIdx,strokes:g.strokeIdx.map(i=>strokes[i]),bbox:g.bbox,kind:g.kind}));
}
function softmax(a,T){let m=-Infinity;for(const v of a)m=Math.max(m,v/T);const e=a.map(v=>Math.exp(v/T-m)),z=e.reduce((x,y)=>x+y,0);return e.map(v=>v/z)}
function findHeads(heat,tf,thr){
  const out=[];
  for(let i=0;i<HEAT;i++)for(let j=0;j<HEAT;j++){const v=heat[i*HEAT+j];if(v<thr)continue;let isMax=true,sw=0,sx=0,sy=0;
    for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=HEAT||jj>=HEAT)continue;const u=heat[ii*HEAT+jj];
      if((di||dj)&&(u>v||(u===v&&(di<0||(di===0&&dj<0)))))isMax=false;sw+=u;sx+=u*jj;sy+=u*ii}
    if(!isMax)continue;
    const ix=(sx/sw+.5)*(IMG/HEAT),iy=(sy/sw+.5)*(IMG/HEAT);
    out.push({x:(ix-IMG/2)/tf.sc+tf.cx,y:(iy-IMG/2)/tf.sc+tf.cy,score:v})}
  return out.sort((a,b)=>a.y-b.y);
}
// all groups of one stave in ONE session.run
async function classifyBatch(net,groups){
  const n=groups.length;if(!n)return[];
  const {ort,session,labels}=net,img=new Float32Array(n*IMG*IMG),feat=new Float32Array(n*2),tfs=[];
  groups.forEach((g,k)=>{const r=render(g.strokes);img.set(r.img,k*IMG*IMG);feat.set(r.feat,k*2);tfs.push(r.tf)});
  const res=await session.run({img:new ort.Tensor('float32',img,[n,1,IMG,IMG]),feat:new ort.Tensor('float32',feat,[n,2])});
  const C=labels.classes.length;
  return groups.map((g,k)=>{
    const probs=softmax(Array.from(res.logits.data.subarray(k*C,(k+1)*C)),labels.temperature||1);
    const top3=probs.map((p,i)=>[p,i]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([p,i])=>({label:labels.classes[i],prob:p}));
    return{label:top3[0].label,prob:top3[0].prob,top3,probs,heads:findHeads(res.heat.data.subarray(k*HEAT*HEAT,(k+1)*HEAT*HEAT),tfs[k],labels.head_threshold||.3),bbox:g.bbox};
  });
}
// re-rank what the image can't see from the stave (barline vs stem, ledger line vs beam, …): the reference client's
// version, which reads classes the model doesn't have as 0 (works with 54 or 99 classes)
function applyStaffContextRef(results, groups, staffSpace, staff, labels) {
  const ss = staffSpace, C = labels.classes, idx0 = (n) => C.indexOf(n);
  // works with the round-1 (54) and round-2 (99) class lists: a missing class reads 0 and writes go to a scratch slot
  const SCR = C.length, idx = (n) => { const i = idx0(n); return i < 0 ? SCR : i; };
  const headLike = new Set(["notehead_filled", "notehead_hollow", "whole_note", "quarter_note", "half_note", "eighth_note", "sixteenth_note",
    "notehead_x", "notehead_diamond", "notehead_slash", "grace_note", "grace_slash"]);
  const heads = [];
  results.forEach((r) => { if (headLike.has(r.label)) for (const h of r.heads) heads.push(h); });
  const stemEnds = [];
  results.forEach((r, k) => {
    if (["stem", "quarter_note", "half_note", "eighth_note", "sixteenth_note", "stem_flag_single", "stem_flag_multi", "grace_note", "grace_slash"].includes(r.label)) {
      const b = groups[k].bbox; stemEnds.push({ x0: b.x0, x1: b.x1, y: b.y0 }, { x0: b.x0, x1: b.x1, y: b.y1 });
    }
  });
  results.forEach((r, k) => {
    const b = groups[k].bbox, p = r.probs.slice();
    p[SCR] = 0;
    const w = (b.x1 - b.x0) / ss, h = (b.y1 - b.y0) / ss;
    const vertical = h > 1.8 && w < 0.6 * h;
    if (vertical && (p[idx("stem")] + p[idx("barline")]) > 0.3) {
      const spans = b.y0 <= staff.top + 0.6 * ss && b.y1 >= staff.bottom - 0.6 * ss;
      const headNear = heads.some((hd) => Math.abs(hd.x - (b.x0 + b.x1) / 2) < 1.2 * ss &&
        (Math.abs(hd.y - b.y0) < 1.0 * ss || Math.abs(hd.y - b.y1) < 1.0 * ss));
      const s = p[idx("stem")] + p[idx("barline")];
      if (spans && !headNear) { p[idx("barline")] = s * 0.9; p[idx("stem")] = s * 0.1; }
      else { p[idx("stem")] = s * 0.9; p[idx("barline")] = s * 0.1; }
    }
    const cy = (b.y0 + b.y1) / 2;
    if (cy > staff.top + 0.3 * ss && cy < staff.bottom - 0.3 * ss) p[idx("ledger_line")] *= 0.05;
    const ex = (x) => stemEnds.some((e) => Math.min(Math.abs(e.x0 - x), Math.abs(e.x1 - x)) < 0.8 * ss &&
      (Math.abs(e.y - b.y0) < 1.0 * ss || Math.abs(e.y - b.y1) < 1.0 * ss));
    const bothEnds = w > 1.2 && ex(b.x0) && ex(b.x1);
    const headOn = heads.some((hd) => hd.x > b.x0 - 0.2 * ss && hd.x < b.x1 + 0.2 * ss && Math.abs(hd.y - (b.y0 + b.y1) / 2) < 0.7 * ss);
    if (headOn && w < 3.0) { const t = p[idx("beam")] + p[idx("ledger_line")]; if (t > 0.3) { p[idx("ledger_line")] = t * 0.9; p[idx("beam")] = t * 0.1; } }
    if (bothEnds && !headOn && p[idx("gliss_line")] > 0.05) { p[idx("beam")] += p[idx("gliss_line")] * 0.9; p[idx("gliss_line")] *= 0.1; } // a line joining two stem ends is a beam
    const sbl = p[idx("beam")] + p[idx("ledger_line")];
    if (!headOn && bothEnds && sbl > 0.3) { p[idx("beam")] = sbl * 0.9; p[idx("ledger_line")] = sbl * 0.1; }  // joins two stem ends
    else if (!bothEnds && !ex(b.x0) && !ex(b.x1)) { p[idx("beam")] *= 0.3; p[idx("beam_2")] *= 0.3; p[idx("beam_3")] *= 0.3; } // touches no stem end
    p.length = SCR;
    const z = p.reduce((a, c) => a + c, 0);
    r.probs = p.map((v) => v / z);
    const order = r.probs.map((v, i) => [v, i]).sort((a, c) => c[0] - a[0]);
    r.top3 = order.slice(0, 3).map(([v, i]) => ({ label: C[i], prob: v }));
    r.label = r.top3[0].label; r.prob = r.top3[0].prob;
  });
  return results;
}
function applyStaffContext(results,groups,staff,labels){return applyStaffContextRef(results,groups,1,staff,labels)}

/* ---------- the model's classes in recog.js's terms ---------- */
const KIND={notehead_filled:{k:'note',filled:1},notehead_hollow:{k:'note'},whole_note:{k:'note'},
  quarter_note:{k:'note',filled:1,stem:1},half_note:{k:'note',stem:1},eighth_note:{k:'note',filled:1,stem:1,flags:1},sixteenth_note:{k:'note',filled:1,stem:1,flags:2},
  stem:{k:'stem'},stem_flag_single:{k:'stem',flags:1},stem_flag_multi:{k:'stem',flags:2},flag_single:{k:'flag',flags:1},flag_multi:{k:'flag',flags:2},
  dot:{k:'dot'},sharp:{k:'acc',acc:1},flat:{k:'acc',acc:-1},natural:{k:'acc',acc:0},double_sharp:{k:'acc',acc:'?'},
  rest_whole_half:{k:'rest',rest:'wh'},rest_quarter:{k:'rest',rest:'q'},rest_eighth:{k:'rest',rest:'8'},rest_sixteenth:{k:'rest',rest:'16'}};
for(const c of ['treble_clef','bass_clef','alto_clef','timesig_common','timesig_cut','timesig_stack','accent','fermata','dyn_p','dyn_pp','dyn_mp','dyn_mf','dyn_f','dyn_ff','dyn_sfz'])KIND[c]={k:'mark'};
for(let d=0;d<10;d++)KIND['digit_'+d]={k:'mark'};
KIND.other={k:'mark'}; // text, trills, 8va, brackets: never a note
// left to the rules: beam, ledger_line, barline, tie_slur, cresc_hairpin, dim_hairpin, text, other
const RECOG_LABEL={note:'head',stem:'vline',flag:'curve',dot:'dot',acc:'acc',rest:'rest',mark:'mark'};

// what the expected stave could contain, in the model's classes (for choosing among the top 3). Clefs, time signatures
// and digits are never expected: groups in the clef/key/time area aren't classified, so out in the bars they're a
// misread (a quaver rest read as a 7)
const ALWAYS=['barline','ledger_line','tie_slur'];
const NOTE_CLASSES={w:['whole_note','notehead_hollow'],h:['half_note','notehead_hollow','stem'],q:['quarter_note','notehead_filled','stem'],
  '8':['eighth_note','stem_flag_single','flag_single','beam','quarter_note','notehead_filled','stem'],
  '16':['sixteenth_note','stem_flag_multi','flag_multi','beam','quarter_note','notehead_filled','stem']};
NOTE_CLASSES['32']=NOTE_CLASSES['16'];
const REST_CLASS={w:'rest_whole_half',h:'rest_whole_half',q:'rest_quarter','8':'rest_eighth','16':'rest_sixteenth','32':'rest_sixteenth'};
const ACC_CLASS={'1':'sharp','-1':'flat','0':'natural','2':'double_sharp','-2':'flat'};
function expectedOf(exp,s){
  const E=new Set(ALWAYS),st=exp.staves[s];let chord=1;
  if(!st)return{E,chord};
  for(let b=0;b<exp.bars;b++){const evs=st.bars[b]||[],plan=M.accidentalPlan?M.accidentalPlan(exp,s,b):[];
    evs.forEach((e,i)=>{
      if(e.dots||e.art==='staccato')E.add('dot');
      if(e.art==='accent')E.add('accent');
      if(e.dyn)for(const d of ['dyn_p','dyn_pp','dyn_mp','dyn_mf','dyn_f','dyn_ff','dyn_sfz'])E.add(d); // only presence is checked
      if(e.hp){E.add('cresc_hairpin');E.add('dim_hairpin')}
      if(e.rest){E.add(REST_CLASS[e.dur]||'rest_quarter');return}
      for(const c of NOTE_CLASSES[e.dur]||NOTE_CLASSES.q)E.add(c);
      chord=Math.max(chord,(e.notes||[]).length);
      for(const a of plan[i]||[])if(a!=null&&ACC_CLASS[a])E.add(ACC_CLASS[a]);
    })}
  return{E,chord};
}
// the label to use for one group, or null (the rules decide)
function choose(r,E){
  const t=r.top3[0];if(!t||t.prob<MIN_PROB)return null;
  if(t.prob>=SURE)return t;
  for(const c of r.top3)if(c.prob>=ALT_PROB&&E.has(c.label))return c;
  return null;
}

/* ---------- one classified group -> recog.js groups ---------- */
const plen=pts=>{let l=0;for(let i=1;i<pts.length;i++)l+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);return l};
// pieces keep the index of their stroke (si): groups go to the reader in stroke order, like the rules' own grouping
const piecesOf=mg=>{const out=[];mg.strokes.forEach((s,k)=>{if(s&&s.length)for(const p of R.segment(s))out.push({pts:p,bb:R.bbox(p),len:plen(p),si:mg.strokeIdx[k]})});return out};
function mk(pieces,cls){const pts=pieces.flatMap(p=>p.pts);return{pieces,pts,bb:R.bbox(pts),len:pieces.reduce((a,p)=>a+p.len,0),_cls:cls,ord:Math.min(...pieces.map(p=>p.si))}}
// the rules' grouping of some strokes (or pieces), with stroke order kept
const ruled=(strokes,idx)=>R.defaultGroup(strokes).map(g=>Object.assign(g,{ord:Math.min(...g.pieces.map(p=>idx[p.si]))}));
const beamish=p=>p.bb.w>=1.5&&p.bb.h<.45*p.bb.w+.8&&R.straightness(p.pts)>.85;
// a stem: tall and straight, or tall and narrow (a stem drawn down and back up over itself isn't 'straight' end to end)
const isStem=p=>p.stemOk||p.bb.h>=1.5&&(p.bb.w<=.5||(p.bb.w<=.8&&R.straightness(p.pts)>.85));
// heat-map peaks -> notehead centres: only on the head ink, near-duplicates merged, at most the biggest expected chord
function pickHeads(peaks,ink,most){
  const b=R.bbox(ink.flatMap(p=>p.pts)),hs=[];
  for(const p of (peaks||[]).slice().sort((a,c)=>c.score-a.score)){
    if(p.x<b.x0-.5||p.x>b.x1+.5||p.y<b.y0-.5||p.y>b.y1+.5)continue;
    if(hs.some(h=>Math.abs(h.y-p.y)<.6&&Math.abs(h.x-p.x)<.9))continue;
    hs.push(p);if(hs.length>=most)break}
  return hs.map(h=>({x:h.x,y:h.y}));
}
// the longest run of one piece that goes straight up or down (x within .45, at least 1.6 tall): split it out (in place)
function splitStem(ps,minH=1.6,xt=.45){
  let best=null;
  ps.forEach((p,k)=>{const P=p.pts;for(let i=0;i<P.length;i++){let x0=P[i][0],x1=x0,y0=P[i][1],y1=y0;
    for(let j=i+1;j<P.length;j++){x0=Math.min(x0,P[j][0]);x1=Math.max(x1,P[j][0]);y0=Math.min(y0,P[j][1]);y1=Math.max(y1,P[j][1]);if(x1-x0>xt)break;
      if(y1-y0>=minH&&(!best||y1-y0>best.h))best={k,i,j,h:y1-y0}}}});
  if(!best)return false;
  const p=ps[best.k],P=p.pts,mkP=pts=>({pts,bb:R.bbox(pts),len:plen(pts),si:p.si});
  const parts=[P.slice(0,best.i+1),P.slice(best.i,best.j+1),P.slice(best.j)].filter(q=>q.length>1||q===P.slice(best.i,best.j+1));
  const stemPts=P.slice(best.i,best.j+1),out=[];if(best.i>0)out.push(mkP(P.slice(0,best.i+1)));const sp=mkP(stemPts);if(minH<1.6)sp.stemOk=true;out.push(sp);if(best.j<P.length-1)out.push(mkP(P.slice(best.j)));
  ps.splice(best.k,1,...out);return true;
}
// how thin a piece of ink is across its main direction (0 = a line, 1 = round), robust to a line gone over twice
function thinness(P){let mx=0,my=0;for(const q of P){mx+=q[0];my+=q[1]}mx/=P.length;my/=P.length;let a=0,b=0,c=0;
  for(const q of P){const dx=q[0]-mx,dy=q[1]-my;a+=dx*dx;b+=dy*dy;c+=dx*dy}const t=(a+b)/2,d=Math.sqrt(Math.max(0,t*t-(a*b-c*c)));
  return t+d>0?Math.sqrt(Math.max(0,t-d)/(t+d)):1}
function toRecog(mg,pick,r,ctx){
  const K=KIND[pick.label];if(!K)return null;
  const prob=pick.prob,ps=piecesOf(mg);if(!ps.length)return null;
  // one symbol; a long upright swept in with it (a barline the bars of a sharp cross) goes back to the rules
  const one=label=>{const long=ps.filter(p=>isStem(p)&&p.bb.h>=3.4),rest=ps.filter(p=>!long.includes(p));if(!rest.length)return null;
    return[mk(rest,{label,prob,model:{acc:K.acc,rest:K.rest}}),...(long.length?ruled(long.map(p=>p.pts),long.map(p=>p.si)):[])]};
  // a dynamic, digit or word read INSIDE the stave, small enough to be an accidental: dynamics and words sit above or below
  // the stave, so it may be a hurried accidental (a double flat read as "mp", a flat as a 6). recog.js takes it as an
  // accidental only if it stands just left of a head at about the same height
  if(K.k==='mark'&&mg.st&&/^(dyn_|digit_|other|text)/.test(pick.label)){const b=mg.bbox,cy=(b.y0+b.y1)/2,t=mg.st.top;
    if(cy>t-.3&&cy<t+4.3&&b.x1-b.x0<=2.2&&b.y1-b.y0<=3.2){const o=one('mark');if(o)o[0]._cls.model.accLike=true;return o}}
  if(K.k==='dot'||K.k==='acc'||K.k==='rest'||K.k==='mark'||K.k==='flag')return one(RECOG_LABEL[K.k]);
  // a head and stem drawn in one go: cut the straight upright run out of the stroke so it can be the stem
  if((K.stem||K.k==='stem')&&!ps.some(isStem))splitStem(ps);
  // the model is sure it is a stemmed note but no upright run is long enough: a short (or slanted) stem
  if(K.stem&&prob>=.9&&!ps.some(isStem))splitStem(ps,1,.6);
  const stems=ps.filter(isStem),stem=stems[0]||null,others=ps.filter(p=>p!==stem),flags=K.flags||0;
  // the model sees a stem the geometry doesn't, or the grouping joined two notes (a short beam touching both stems):
  // let the rules read it
  if((K.stem||K.k==='stem')&&!stem||stems.length>1)return null;
  // ink that is neither head, stem nor flag (a neighbour the grouping swept in: a rest touching a flag) goes back
  // to the rules
  const out=[],leftover=ps=>{if(ps.length)out.push(...ruled(ps.map(p=>p.pts),ps.map(p=>p.si)))};
  const near=(x,y,b)=>Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.y0-y,0,y-b.y1));
  const flagPiece=(p,free)=>flags&&near(stem.bb.cx,free,p.bb)<=1&&p.bb.cx>=stem.bb.cx-.3;
  if(K.k==='stem'){
    // no head here, so either end may carry the flag
    const fp=others.filter(p=>[stem.bb.y0,stem.bb.y1].some(y=>flagPiece(p,y)));
    out.push(mk([stem],{label:'vline',prob,model:{stemFlags:fp.length?0:flags}}));if(fp.length)out.push(mk(fp,{label:'curve',prob,model:{}}));
    leftover(others.filter(p=>!fp.includes(p)));
    return out;
  }
  // a note: head(s), maybe a stem, maybe flags. Ledger lines the grouping swept in with it (short and flat, above or
  // below the stave; often gone over twice) go back to the rules, which count them for the pitch
  const top=mg.st?mg.st.top:null,ledg=top==null?[]:others.filter(p=>p.bb.w>=.8&&p.bb.h<=.4&&p.bb.h<=.4*p.bb.w&&(p.bb.cy<top-.6||p.bb.cy>top+4.6));
  const oth=ledg.length<others.length?others.filter(p=>!ledg.includes(p)):others;if(oth===others)ledg.length=0;
  let heads=pickHeads(r.heads,oth.length?oth:ps,ctx.chord);const headP=[],flagP=[],rest=[];
  // no peak on the ink beside the stem, but one at an end of the stem itself: the head drawn in the same stroke as its
  // stem (cut out below)
  if(!heads.length&&stem&&oth.length&&prob>=.8)heads=pickHeads(r.heads,ps,1).filter(h=>Math.abs(h.x-stem.bb.cx)<=.9&&Math.min(Math.abs(h.y-stem.bb.y0),Math.abs(h.y-stem.bb.y1))<=.8);
  // a chord's heads share the root end of the stem: a heat-map peak at the free end (nearer it than the root, within
  // 1.2) is a beam or flag swept into the group, not a second head. The root is the end nearer the strongest peak
  if(stem&&heads.length>1){const e0=stem.bb.y0,e1=stem.bb.y1,root=Math.abs(heads[0].y-e0)<=Math.abs(heads[0].y-e1)?e0:e1,fr=root===e0?e1:e0;
    heads=heads.filter((h,k)=>!k||!(Math.abs(h.y-fr)<Math.abs(h.y-root)&&Math.abs(h.y-fr)<1.2))}
  const hy=heads.length?heads.reduce((a,h)=>a+h.y,0)/heads.length:(R.bbox(oth.flatMap(p=>p.pts)).cy||0);
  const free=stem?(Math.abs(stem.bb.y0-hy)>Math.abs(stem.bb.y1-hy)?stem.bb.y0:stem.bb.y1):0;
  for(const p of oth){
    const dh=heads.length?Math.min(...heads.map(h=>near(h.x,h.y,p.bb))):0,df=stem&&flags?near(stem.bb.cx,free,p.bb):1e9;
    if(stem&&flagPiece(p,free)&&df<dh)flagP.push(p);else if(dh<=.5)headP.push(p);
    // a short extra flag on the stem's free half (the model is sure of the note and its flags)
    else if(stem&&flags&&prob>=.9&&p.bb.cx>=stem.bb.cx-.3&&p.bb.x0<=stem.bb.cx+1&&Math.abs(p.bb.cy-free)<Math.abs(p.bb.cy-hy))flagP.push(p);
    else rest.push(p);
  }
  // the head drawn in the same stroke as its stem (a quick loop at the top, then straight down): the upright run took the
  // head's ink with it. The model is sure of the note and its peak sits at one end of the stem: that end of the stroke is the head
  if(!headP.length&&stem&&heads.length&&prob>=.8){const h=heads[0];
    if(Math.abs(h.x-stem.bb.cx)<=.9&&Math.min(Math.abs(h.y-stem.bb.y0),Math.abs(h.y-stem.bb.y1))<=.8){const hp=stem.pts.filter(q=>Math.hypot(q[0]-h.x,q[1]-h.y)<=.55);
      if(hp.length>=2)headP.push({pts:hp,bb:R.bbox(hp),len:plen(hp),si:stem.si})}}
  if(!headP.length)return null;
  // tremolo slashes across the stem's free half (short, thin, slanted strokes the stem passes through; often gone over
  // twice, so thin rather than straight): a mark, not heads or a beam for the rules (a written tremolo is not part of
  // the figure's rhythm)
  const trem=stem?rest.filter(p=>{const L=Math.hypot(p.bb.w,p.bb.h),a=Math.atan2(p.bb.h,p.bb.w)*180/Math.PI;
    return L>=.45&&L<=1.9&&a>=8&&a<=60&&thinness(p.pts)<.25&&p.bb.x0<stem.bb.cx&&p.bb.x1>stem.bb.cx&&Math.abs(p.bb.cy-free)<Math.abs(p.bb.cy-hy)}):[];
  if(trem.length){for(const p of trem)rest.splice(rest.indexOf(p),1);out.push(mk(trem,{label:'mark',prob,model:{}}))}
  // a beam the grouping swept into this note (a short beam over two close stems) is not a flag: the rules read it
  let sf=flags;if(flagP.some(beamish)){rest.push(...flagP);flagP.length=0;sf=0}
  // one head: across from the middle of its ink, as the rules place it (stems and chords are joined by x), at the
  // heat map's height (pitch); no peak: the middle of the ink
  const hb=R.bbox(headP.flatMap(p=>p.pts));
  if(!heads.length)heads=[{x:hb.cx,y:hb.cy}];else if(heads.length===1)heads[0].x=hb.cx;
  out.push(mk(headP,{label:K.filled?'head-filled':'head-hollow',prob,heads,model:{}}));
  if(stem)out.push(mk([stem],{label:'vline',prob,model:{stemFlags:flagP.length?0:sf}}));
  if(flagP.length)out.push(mk(flagP,{label:'curve',prob,model:{flags:sf}})); // all the flags as one group: the model's count
  leftover(rest);
  for(const p of ledg)out.push(mk([p],{label:'hline',prob:.8}));
  return out;
}

/* ---------- reading with the model ---------- */
// classify every group, one batch per stave. Returns the plan read() turns into recog groups.
// a stem and its beam drawn in one go (straight up or down, then straight across, or the other way): cut at the corner,
// so the grouping sees a stem and a beam as if the pen had been lifted (else the beam ties the next note into the group).
// Returns the strokes and, for each, the index of the stroke it came from
function cutCorners(S){const out=[],from=[];
  const V=p=>p.bb.h>=1.5&&p.bb.w<=.6&&R.straightness(p.pts)>.85,F=p=>p.bb.w>=1.2&&p.bb.h<=.7*p.bb.w&&R.straightness(p.pts)>.85;
  S.forEach((st,i)=>{const ps=st.length>=8?R.segment(st).map(q=>({pts:q,bb:R.bbox(q)})):null;
    if(!ps||ps.length<2){out.push(st);from.push(i);return}
    let cur=ps[0].pts.slice();for(let k=1;k<ps.length;k++){const a=ps[k-1],b=ps[k];
      if((V(a)&&F(b))||(F(a)&&V(b))){out.push(cur);from.push(i);cur=b.pts.slice()}else cur=cur.concat(b.pts.slice(1))}
    out.push(cur);from.push(i)});
  return{S:out,from}}
async function analyse(net,S0,L,exp){
  const cc=cutCorners(S0),S=cc.S;
  const tg=now(),mgs=groupStrokes(S,undefined,L.systems.flatMap(sy=>sy.staves.map(st=>st.top))),groupMs=+(now()-tg).toFixed(1),byStave=new Map(),timing=[];
  for(const g of mgs){const cx=(g.bbox.x0+g.bbox.x1)/2,cy=(g.bbox.y0+g.bbox.y1)/2,f=R.staffOf(L,cx,cy);
    if(!f||f.d>6||cx<f.sy.prefix-.2)continue; // ignored by the reader anyway (clef/key/time area, far away)
    g.st=f;const k=f.si+':'+f.s;if(!byStave.has(k))byStave.set(k,[]);byStave.get(k).push(g)}
  let out=mgs;
  for(const[k,gs]of byStave){const t0=now(),top=gs[0].st.top,staff={top,bottom:top+4};
    const raw=await classifyBatch(net,gs),res=applyStaffContext(raw.map(cloneR),gs,staff,net.labels);
    gs.forEach((g,i)=>{g.r=res[i];g.raw=raw[i]});
    const fixed=await repair(net,gs,staff);
    if(fixed!==gs){const keep=new Set(gs);out=out.filter(g=>!keep.has(g)).concat(fixed)}
    timing.push({stave:k,groups:fixed.length,ms:+(now()-t0).toFixed(1)})}
  out.sort((a,b)=>a.bbox.x0-b.bbox.x0);
  for(const g of out)g.origIdx=[...new Set(g.strokeIdx.map(j=>cc.from[j]))];
  return{mgs:out,timing,groupMs,n:S.length,from:cc.from};
}
const cloneR=r=>Object.assign({},r,{probs:r.probs.slice(),top3:r.top3.slice()});
/* group repair: a group the grouping got wrong (two notes swept together, a note with its accidental or a neighbour's
   dot) reads as a poor match for any one symbol. Such a group (top-1 below SPLIT_TRY, 2–8 strokes) is tried in two
   parts, cut left to right between its strokes, or with one small speck taken out; the parts replace it when they
   explain the ink better than the whole: log p(part 1) + log p(part 2) + SPLIT_COST > log p(whole). Parts are tried
   again (three notes swept together), at most SPLIT_ROUNDS times. A part is never read as a stacked time signature (that
   class is itself two symbols together: two hollow heads cut from their stem look like one). */
const SPLIT_TRY=.9,SPLIT_COST=Math.log(.9),SPLIT_ROUNDS=2;
function subGroup(g,idx){const k=idx.map(i=>g.strokeIdx.indexOf(i)),st=k.map(j=>g.strokes[j]);let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of st)for(const q of p){if(q[0]<x0)x0=q[0];if(q[0]>x1)x1=q[0];if(q[1]<y0)y0=q[1];if(q[1]>y1)y1=q[1]}
  return{strokeIdx:idx,strokes:st,bbox:{x0,y0,x1,y1},kind:idx.length===1?'single':'group',st:g.st}}
function splitsOf(g){
  const n=g.strokeIdx.length;if(n<2||n>8)return[];
  const info=g.strokeIdx.map((si,j)=>{const p=g.strokes[j];let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const q of p){if(q[0]<x0)x0=q[0];if(q[0]>x1)x1=q[0];if(q[1]<y0)y0=q[1];if(q[1]>y1)y1=q[1]}return{si,cx:(x0+x1)/2,w:x1-x0,h:y1-y0}});
  const byX=info.slice().sort((a,b)=>a.cx-b.cx),out=[],seen=new Set();
  const push=(a,b)=>{const key=a.map(x=>x.si).sort((p,q)=>p-q).join(',');if(seen.has(key))return;seen.add(key);out.push([a.map(x=>x.si),b.map(x=>x.si)])};
  for(let c=1;c<n;c++)push(byX.slice(0,c),byX.slice(c));
  for(const t of info)if(Math.max(t.w,t.h)<.5)push([t],info.filter(x=>x!==t));
  return out;
}
// a label the group's place makes unlikely: a dynamic inside the stave (dynamics go below it), or a rest one of whose
// upright strokes ends where a beam starts or stops (rests are never beamed: a note merged with its neighbours).
// Such a group is tried in parts even when the classifier is sure, and the whole is scored by its best likely label
function unlikely(g,gs,staff,C){const b=g.bbox,cy=(b.y0+b.y1)/2,l=g.r.label;
  if(/^dyn_/.test(l))return cy>staff.top+.3&&cy<staff.bottom-.3?(i=>/^dyn_/.test(C[i])):null;
  if(/^rest_/.test(l)&&g.strokeIdx.length>1){const ups=g.strokes.map(st=>R.bbox(st)).filter(q=>q.h>=1.6&&q.w<=.6);
    const beams=gs.filter(o=>o!==g&&o.r&&/^beam/.test(o.r.label));
    // the beam meets the upright within a staff space of either end
    if(ups.some(q=>beams.some(o=>o.strokes.some(st=>st.some(p=>p[0]>=q.x0-.3&&p[0]<=q.x1+.3&&((p[1]>=q.y0-.5&&p[1]<=q.y0+1)||(p[1]>=q.y1-1&&p[1]<=q.y1+.5)))))))return i=>/^rest_/.test(C[i])}
  return null}
async function repair(net,gs,staff){
  const C=net.labels.classes;
  for(const g of gs){g.unl=null;if(g.r){const bad=unlikely(g,gs,staff,C);if(bad){let p=0;g.r.probs.forEach((q,i)=>{if(!bad(i)&&q>p)p=q});g.unl=Math.max(p,1e-6)}}}
  let cur=gs;const ts=net.labels.classes.indexOf('timesig_stack'),part=r=>{let b=0;r.probs.forEach((p,i)=>{if(i!==ts&&p>b)b=p});return Math.max(b,1e-9)};
  // a part's classification depends only on its strokes: each set of strokes is classified once per read (the second
  // round tries the groups the first round kept again, with the same cuts)
  const seen=new Map(),key=g=>g.strokeIdx.slice().sort((p,q)=>p-q).join(',');
  for(const g of gs)if(g.raw)seen.set(key(g),g.raw);
  for(let round=0;round<SPLIT_ROUNDS;round++){
    const cand=[];
    // (not a word, dynamic, hairpin or ornament wholly above or below the stave: splitting it cannot give a note, and
    // skipping it saves classifier time)
    for(const g of cur)if(g.r&&(g.r.prob<SPLIT_TRY||g.unl)&&!((g.bbox.y0>staff.bottom+.6||g.bbox.y1<staff.top-.6)&&/^(dyn_|text|other|cresc|dim|fermata|accent|tie|digit)/.test(g.r.label)))for(const [a,b] of splitsOf(g))cand.push({g,A:subGroup(g,a),B:subGroup(g,b)});
    if(!cand.length)break;
    const parts=cand.flatMap(c=>[c.A,c.B]),todo=[],tk=[];
    for(const p of parts){const k=key(p);if(!seen.has(k)&&!tk.includes(k)){tk.push(k);todo.push(p)}}
    (await classifyBatch(net,todo)).forEach((r,i)=>seen.set(tk[i],r));
    const raw=parts.map(p=>cloneR(seen.get(key(p))));
    // the stave context for the parts, as if each part stood among the other groups
    const all=cur.concat(parts),ctx=applyStaffContext(cur.map(g=>cloneR(g.raw)).concat(raw.map(cloneR)),all,staff,net.labels).slice(cur.length);
    cand.forEach((c,i)=>{c.A.r=ctx[2*i];c.A.raw=raw[2*i];c.B.r=ctx[2*i+1];c.B.raw=raw[2*i+1];c.gain=Math.log(part(c.A.r))+Math.log(part(c.B.r))+SPLIT_COST-Math.log(c.g.unl||c.g.r.prob)});
    const best=new Map();for(const c of cand)if(c.gain>0&&(!best.has(c.g)||c.gain>best.get(c.g).gain))best.set(c.g,c);
    if(!best.size)break;
    cur=cur.flatMap(g=>best.has(g)?[best.get(g).A,best.get(g).B]:[g]);
  }
  return cur;
}
// a short dash (under 1.3 staff spaces across) touching the end of a stem-like stroke of another group
function dashHead(g,all){const b=g.bbox;if(b.x1-b.x0>=1.3)return false;
  return all.some(o=>o!==g&&o.strokes.some(st=>{let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const q of st){if(q[0]<x0)x0=q[0];if(q[0]>x1)x1=q[0];if(q[1]<y0)y0=q[1];if(q[1]>y1)y1=q[1]}
    if(y1-y0<1.5||x1-x0>.6)return false;const cx=(x0+x1)/2;return cx>=b.x0-.4&&cx<=b.x1+.4&&Math.min(Math.abs(y0-(b.y0+b.y1)/2),Math.abs(y1-(b.y0+b.y1)/2))<=.7}))}
// the strokes of a group (their positions in it) that are tremolo slashes: short, thin, slanted, crossing the interior of a
// tall narrow stroke of the same group (a stem, even one gone over twice)
function tremOf(g){const B=g.strokes.map(st=>R.bbox(st)),tall=B.filter(b=>b.h>=2.5&&b.w<=.6),out=[];if(!tall.length)return out;
  g.strokes.forEach((st,k)=>{const b=B[k];if(tall.includes(b))return;const L=Math.hypot(b.w,b.h),a=Math.atan2(b.h,b.w)*180/Math.PI;
    if(L>=.45&&L<=1.9&&a>=8&&a<=60&&thinness(st)<.25&&tall.some(t=>b.x0<t.cx-.15&&b.x1>t.cx+.15&&b.cy>t.y0+.3&&b.cy<t.y1-.3))out.push(k)});
  return out}
function build(plan,exp){
  const out=[],stats={model:0,rules:0,parts:[]},cache={};
  for(const g of plan.mgs){
    let gs=null;
    if(g.r){const s=g.st.s,ex=cache[s]||(cache[s]=expectedOf(exp,s));let pick=choose(g.r,ex.E);
      // an unsure stemless "head" just left of a sure stemmed note, at about its head's height, that could be an
      // accidental: the accidental (it stands where the note's accidental goes; a head there would crowd the note)
      if(pick&&/^notehead_/.test(pick.label)&&g.r.prob<SURE){const acc=g.r.top3.find(c=>/^(sharp|flat|natural)$/.test(c.label)&&c.prob>=.2),b=g.bbox,cy=(b.y0+b.y1)/2;
        if(acc&&plan.mgs.some(o=>o!==g&&o.r&&o.r.prob>=.9&&/^(quarter|half|eighth|sixteenth)_note$/.test(o.r.label)&&o.r.heads.length&&o.bbox.x0>=b.x1-.6&&o.bbox.x0<=b.x1+1.2&&o.r.heads.some(h=>h.x>b.x1-.2&&h.x<b.x1+1.6&&Math.abs(h.y-cy)<=1)))pick=acc}
      if(pick)gs=toRecog(g,pick,g.r,ex);
      // the model is sure it is none of the music symbols (a word, "tr", 8va, a bracket): a mark, not a note for the rules
      if(!gs&&(g.r.label==='other'||g.r.label==='text')&&g.r.prob>=.85)gs=toRecog(g,{label:'other',prob:g.r.prob},g.r,ex);
      // sure it is a tie or slur: a curve (the rules would make a small one a hollow head). Not when it is short and at
      // a stem's end: that is a notehead written as one quick dash
      else if(!gs&&g.r.label==='tie_slur'&&g.r.prob>=.9&&!dashHead(g,plan.mgs)){const ps=piecesOf(g);if(ps.length)gs=[mk(ps,{label:'longcurve',prob:g.r.prob,model:{}})]}
      // a ledger line (short and flat; often gone over twice, so not straight end to end): a line for the rules' ledger
      // count, not a curve
      // sure it is a barline (it spans the stave, no head at its ends) but slanted or wobbly: an upright line for the
      // rules' barlines, not a rest or a head
      else if(!gs&&g.r.label==='barline'&&g.r.prob>=.8&&g.strokeIdx.length===1){const ps=piecesOf(g);if(ps.length)gs=[mk(ps,{label:'vline',prob:g.r.prob})]}
      else if(!gs&&g.r.label==='ledger_line'&&g.r.prob>=.5&&g.bbox.y1-g.bbox.y0<=.45&&g.bbox.x1-g.bbox.x0>=.7){const ps=piecesOf(g);if(ps.length)gs=[mk(ps,{label:'hline',prob:g.r.prob})]}
      stats.parts.push({label:g.r.label,prob:+g.r.prob.toFixed(3),used:gs?(pick?pick.label:gs[0]._cls.label):null})}
    if(gs){stats.model++;out.push(...gs)}
    else{stats.rules++;const tr=tremOf(g);
      // left to the rules, with tremolo slashes across a stem: the slashes are a mark, the rest is read without them
      if(tr.length&&tr.length<g.strokeIdx.length){const keep=g.strokeIdx.filter((_,k)=>!tr.includes(k));
        out.push(...ruled(keep.map(i=>g.strokes[g.strokeIdx.indexOf(i)]),keep));
        out.push(mk(tr.flatMap(k=>R.segment(g.strokes[k]).map(q=>({pts:q,bb:R.bbox(q),len:plen(q),si:g.strokeIdx[k]}))),{label:'mark',prob:.6,model:{}}))}
      else out.push(...ruled(g.strokes,g.strokeIdx))}
  }
  out.forEach((g,i)=>{g.i=i});out.sort((a,b)=>a.ord-b.ord||a.i-b.i);
  return{groups:out,stats};
}
const now=()=>typeof performance!=='undefined'?performance.now():Date.now();

let NET=null,LOADING=null,FAILED=null,last=null;
// the model and runtime: {ort, session, labels}. In the browser load() fetches them; tests call init() directly.
async function init(o){
  const ort=o.ort;
  const session=await ort.InferenceSession.create(o.model,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  GROUPING=o.grouping&&Array.isArray(o.grouping.trees)?o.grouping:null; // no (or a broken) grouping model: the rules
  NET={ort,session,labels:o.labels};FAILED=null;return NET;
}
const BASE=typeof document!=='undefined'&&document.currentScript?document.currentScript.src:null;
function load(){
  if(NET)return Promise.resolve(NET);if(FAILED)return Promise.reject(FAILED);if(LOADING)return LOADING;
  if(!BASE)return Promise.reject(new Error('no model here'));
  const t0=now();
  LOADING=(async()=>{
    const ort=await import(new URL('../vendor/ort/ort.webgpu.min.mjs',BASE).href);
    ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false; // GitHub Pages can't be cross-origin isolated: no threads
    ort.env.wasm.wasmPaths=new URL('../vendor/transformers/',BASE).href; // the handwriting reader's runtime files: one download for both
    const get=async(f,how)=>{const r=await fetch(new URL('model/'+f,BASE).href);if(!r.ok)throw new Error(f+': '+r.status);return r[how]()};
    // the learned grouping (grouping.json) is optional: if it can't be fetched, grouping falls back to the rules
    const[model,labels,grouping]=await Promise.all([get('music-symbols.onnx','arrayBuffer'),get('labels.json','json'),get('grouping.json','json').catch(()=>null)]);
    const net=await init({ort,model:new Uint8Array(model),labels,grouping});net.loadMs=Math.round(now()-t0);return net;
  })().then(n=>{LOADING=null;return n},e=>{LOADING=null;FAILED=e;throw e});
  return LOADING;
}
function sameStrokes(a,b){if(a===b)return true;if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++){const p=a[i],q=b[i];if(p.length!==q.length||p[0][0]!==q[0][0]||p[0][1]!==q[0][1])return false}return true}
// read with the model's help; exactly the rule-based read if the model isn't (or can't be) loaded
async function readInk(strokes,L,exp,opts){
  opts=opts||{};strokes=strokes.map(s=>s.slice());
  let net=NET;
  if(!net&&!opts.noLoad){try{net=await Promise.race([load(),new Promise(r=>setTimeout(()=>r(null),opts.wait??WAIT_MS))])}catch(e){net=null}}
  if(!net){last={model:false,reason:FAILED?String(FAILED.message||FAILED):'not loaded'};return M.readInk(strokes,L,exp,opts)}
  let S=strokes;
  if(opts.hint==='c'){const own=R.ownStaves(strokes,L,exp.staves.length);if(own)S=own.strokes}
  const t0=now();let plan;
  try{plan=await analyse(net,S,L,exp)}catch(e){last={model:false,reason:String(e&&e.message||e)};return M.readInk(strokes,L,exp,opts)}
  const prev=R.getClassifier();let built=null;
  M.setClassifier({groupStrokes(s2){if(!sameStrokes(s2,S))return R.defaultGroup(s2);built=build(plan,exp);return built.groups},classify:g=>g._cls||null});
  let res;try{res=M.readInk(strokes,L,exp,opts)}finally{M.setClassifier(prev)}
  last={model:true,ms:+(now()-t0).toFixed(1),timing:plan.timing,groupMs:plan.groupMs,grouping:!!GROUPING,loadMs:net.loadMs,stats:built&&built.stats};
  res.model=last;
  return res;
}

/* ---------- the clef, key and time step: read what was written before the notes and compare with the figure ----------
   Every blob of ink on a stave is classified; the clef is the blob most like a clef, the time signature the digits (or
   C / cut C) to its right, the key the sharps, flats or naturals in between. Returns one row per stave and part. */
const SIGCLEF={treble:'treble_clef',treble8vb:'treble_clef',bass:'bass_clef',alto:'alto_clef',tenor:'alto_clef'};
const sum=(r,ls)=>ls.reduce((a,l)=>a+(r.p[l]||0),0);
async function readSig(strokes,L,exp,o){
  o=o||{};const net=NET||await load();
  const S=strokes.map(x=>x.slice()),tops=L.systems.flatMap(sy=>sy.staves.map(st=>st.top));
  // blobs: strokes whose boxes touch (or nearly) belong together (a sharp's four lines, a digit's two strokes)
  const gs=sigBlobs(S),byS=new Map();
  for(const g of gs){const cx=(g.bbox.x0+g.bbox.x1)/2,cy=(g.bbox.y0+g.bbox.y1)/2,f=R.staffOf(L,cx,cy);if(!f||f.d>4||f.si!==0)continue;
    if(!byS.has(f.s))byS.set(f.s,[]);byS.get(f.s).push(Object.assign(g,{st:f,cx,cy}))}
  const rows=[],C=net.labels.classes;
  const tt=Array.isArray(exp.time)?exp.time:[4,4];
  for(let s=0;s<exp.staves.length;s++){
    const list=(byS.get(s)||[]).sort((a,b)=>a.cx-b.cx),name=exp.staves.length>1?(exp.staves[s].name||'Stave '+(s+1))+': ':'';
    if(!list.length){rows.push({what:name+'Clef',ok:false,got:'nothing written',want:clefName(exp.staves[s].clef)});continue}
    // pieces of one sign that don't touch (a 4 in two strokes, a sharp's lines): join blobs that overlap across by at
    // least half, when the result is no taller than one digit or accidental (stacked time digits stay apart)
    for(let again=true;again;){again=false;
      for(let i=0;i<list.length&&!again;i++)for(let j=i+1;j<list.length&&!again;j++){const a=list[i].bbox,c=list[j].bbox;
        const ov=Math.min(a.x1,c.x1)-Math.max(a.x0,c.x0),wmin=Math.min(a.x1-a.x0,c.x1-c.x0),u={x0:Math.min(a.x0,c.x0),y0:Math.min(a.y0,c.y0),x1:Math.max(a.x1,c.x1),y1:Math.max(a.y1,c.y1)};
        if(ov>=.5*Math.max(wmin,.2)&&u.y1-u.y0<=3&&a.y1-a.y0<4.5&&c.y1-c.y0<4.5){list[i]={strokes:list[i].strokes.concat(list[j].strokes),bbox:u,st:list[i].st,cx:(u.x0+u.x1)/2,cy:(u.y0+u.y1)/2};list.splice(j,1);again=true}}}
    const res=o.careful?await classifyCareful(net,list):await classifyBatch(net,list);
    res.forEach((r,i)=>{r.p={};C.forEach((c,k)=>r.p[c]=r.probs[k]);list[i].r=r});
    // clef: the blob most like any clef (in the first half of what was written)
    const clefs=['treble_clef','bass_clef','alto_clef'];
    let ci=0;list.forEach((g,i)=>{if(sum(g.r,clefs)>sum(list[ci].r,clefs))ci=i});
    const cg=list[ci],gotClef=clefs.reduce((a,c)=>cg.r.p[c]>cg.r.p[a]?c:a),wantClef=SIGCLEF[exp.staves[s].clef]||'treble_clef';
    rows.push({what:name+'Clef',ok:gotClef===wantClef&&sum(cg.r,clefs)>.2,got:sum(cg.r,clefs)>.2?clefName(gotClef.replace('_clef','')):'not clear',want:clefName(exp.staves[s].clef)});
    const rest=list.slice(ci+1).filter(g=>g.cx>cg.bbox.x1-.1),dig=d=>'digit_'+d,mid0=cg.st.top+2;
    // time signature: from the right, the last blob and any blob stacked with it (one above the middle line, one below,
    // overlapping across), or a single C / cut C; the key is everything between the clef and the time signature
    let k=rest.length;
    if(k){const last=rest[k-1],ov=(a,b)=>Math.min(a.bbox.x1,b.bbox.x1)-Math.max(a.bbox.x0,b.bbox.x0)>-.3;
      const stack=rest.filter(g=>ov(g,last)&&g.cx>last.cx-1.6);
      const hasTop=stack.some(g=>g.cy<mid0),hasBot=stack.some(g=>g.cy>=mid0);
      const symC=last.r.p.timesig_common+last.r.p.timesig_cut>.35;
      if(hasTop&&hasBot)k=rest.indexOf(stack.reduce((a,g)=>rest.indexOf(g)<rest.indexOf(a)?g:a));else if(symC)k=k-1}
    const accLike=g=>sum(g.r,['sharp','flat','natural','double_sharp']),digLike=g=>sum(g.r,['timesig_common','timesig_cut','timesig_stack',...Array.from({length:10},(_,d)=>dig(d))]);
    let keyG=rest.slice(0,k),timeG=rest.slice(k);
    // a digit-like blob left over in the key area belongs to the time signature
    const moved=keyG.filter(g=>digLike(g)>accLike(g));if(moved.length){keyG=keyG.filter(g=>!moved.includes(g));timeG=moved.concat(timeG)}
    // key: count sharps and flats
    let sh=0,fl=0;for(const g of keyG){if(g.r.p.sharp>=g.r.p.flat)sh++;else fl++}
    const wantK=exp.key|0,gotK=sh&&!fl?sh:fl&&!sh?-fl:sh||fl?NaN:0;
    rows.push({what:name+'Key',ok:gotK===wantK,got:keyText(gotK,sh,fl),want:keyText(wantK)});
    // time: C / cut C, or two digits stacked (top = beats, bottom = note value); digits read best of all ten
    if(s===0||!o.timeOnce){
      let got='nothing written',ok=false;
      if(timeG.length){
        const sym=timeG.length===1&&(timeG[0].r.p.timesig_common>.35||timeG[0].r.p.timesig_cut>.35)?(timeG[0].r.p.timesig_common>=timeG[0].r.p.timesig_cut?'C':'¢'):null;
        if(sym){got=sym==='C'?'C (4/4)':'cut C (2/2)';ok=(sym==='C'&&tt[0]===4&&tt[1]===4)||(sym==='¢'&&tt[0]===2&&tt[1]===2)}
        else{const mid=cg.st.top+2,dval=g=>{let b=0,bp=-1;for(let d=0;d<10;d++){const v=g.r.p[dig(d)]||0;if(v>bp){bp=v;b=d}}return b};
          const top=timeG.filter(g=>g.cy<mid).sort((a,b)=>a.cx-b.cx).map(dval).join(''),bot=timeG.filter(g=>g.cy>=mid).sort((a,b)=>a.cx-b.cx).map(dval).join('');
          got=top&&bot?top+'/'+bot:'not clear';ok=+top===tt[0]&&+bot===tt[1]}
      }
      rows.push({what:name+'Time',ok,got,want:tt[0]+'/'+tt[1]});
    }
  }
  return{rows,ok:rows.filter(r=>r.ok).length,n:rows.length};
}
function sigBlobs(S){
  const it=S.filter(x=>x&&x.length).map(x=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of x){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}return{st:x,b:{x0,y0,x1,y1}}});
  const par=it.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i])),m=.08;
  for(let i=0;i<it.length;i++)for(let j=i+1;j<it.length;j++){const a=it[i].b,c=it[j].b;if(a.x0-m<=c.x1&&c.x0-m<=a.x1&&a.y0-m<=c.y1&&c.y0-m<=a.y1)par[find(i)]=find(j)}
  const g=new Map();it.forEach((v,i)=>{const r=find(i);if(!g.has(r))g.set(r,[]);g.get(r).push(v)});
  return[...g.values()].map(vs=>{const b={x0:Math.min(...vs.map(v=>v.b.x0)),y0:Math.min(...vs.map(v=>v.b.y0)),x1:Math.max(...vs.map(v=>v.b.x1)),y1:Math.max(...vs.map(v=>v.b.y1))};return{strokes:vs.map(v=>v.st),bbox:b}});
}
function clefName(c){return({treble:'treble',treble8vb:'treble (8vb)',bass:'bass',alto:'alto',tenor:'tenor'})[c]||c}
function keyText(k,sh,fl){if(Number.isNaN(k))return`${sh} sharp${sh===1?'':'s'} and ${fl} flat${fl===1?'':'s'}`;if(!k)return'no sharps or flats';const n=Math.abs(k);return`${n} ${k>0?'sharp':'flat'}${n>1?'s':''}`}
// a careful look: each blob classified at its own size and at four small shifts and resizes, probabilities averaged
async function classifyCareful(net,groups){
  const V=[[1,0,0],[.9,0,0],[1.1,0,0],[1,.12,0],[1,0,.12]];
  const outs=[];
  for(const [sc,dx,dy] of V){
    const gv=groups.map(g=>{const cx=(g.bbox.x0+g.bbox.x1)/2,cy=(g.bbox.y0+g.bbox.y1)/2,st=g.strokes.map(st=>st.map(q=>[cx+(q[0]-cx)*sc+dx,cy+(q[1]-cy)*sc+dy]));
      return Object.assign({},g,{strokes:st,bbox:{x0:cx+(g.bbox.x0-cx)*sc+dx,x1:cx+(g.bbox.x1-cx)*sc+dx,y0:cy+(g.bbox.y0-cy)*sc+dy,y1:cy+(g.bbox.y1-cy)*sc+dy}})});
    outs.push(await classifyBatch(net,gv))}
  const C=net.labels.classes;
  return outs[0].map((r0,i)=>{const probs=r0.probs.map((_,k)=>outs.reduce((a,o)=>a+o[i].probs[k],0)/outs.length);
    const top3=probs.map((p,k)=>[p,k]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([p,k])=>({label:C[k],prob:p}));
    return Object.assign({},r0,{probs,top3,label:top3[0].label,prob:top3[0].prob})});
}
const api={readInk,readSig,classifyCareful:(g)=>classifyCareful(NET,g),load,init,_reset(){NET=LOADING=FAILED=last=GROUPING=null},grouping:()=>!!GROUPING,status:()=>NET?'ready':FAILED?'failed':LOADING?'loading':'idle',get last(){return last},rev:MODEL_REV,
  _:{render,groupStrokes,classifyBatch,applyStaffContext,expectedOf,choose,toRecog,KIND,build,analyse,repair,cutCorners,tremOf,unlikely}};
M.symnet=api;
if(typeof self!=='undefined')self.MusicSymNet=api;
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic.symnet;
