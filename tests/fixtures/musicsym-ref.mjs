// musicsym.js — reference client for the handwritten music-symbol recogniser.
// Plain ES module, no dependencies. Pass in an onnxruntime-web InferenceSession and the `ort` namespace
// (for ort.Tensor) and the parsed labels.json.
//
// Stroke format (app coordinates, y down, any unit):
//   strokes = [ { points: [ {x, y, t}, ... ] }, ... ]     (t optional, not used)
// staffSpace = distance between two adjacent staff lines in the same unit.
//
// render(strokes, staffSpace) -> { img: Float32Array(64*64), feat: Float32Array(2), tf }
//   exactly mirrors scripts/gpu_render.py (training renderer).
// groupStrokes(strokes, staffSpace) -> [ { strokes, strokeIdx, bbox, kind } ]   (SPATIAL grouping, never temporal)
// classify(session, group, staffSpace, labels, ort) -> { label, prob, top3:[{label,prob}], heads:[{x,y,score}], bbox }
// classifyBatch(session, groups, staffSpace, labels, ort) -> [same as classify]   (one session.run for a whole stave)
// applyStaffContext(results, groups, staffSpace, {top,bottom}, labels) -> re-ranks stem/barline, beam/ledger using the stave
// splitVertical(group) -> {top, bottom} stroke lists (stacked time signatures)
//
// Round 2 (99 classes; the first 54 are round 1's, unchanged and in the same order; labels.json lists the new ones
// and `round1_equivalent` maps each new class onto a round-1 class). Grouping changes: stroke straightness ignores
// pen hooks; tremolo slashes crossing a stem stay apart from it and join each other (group.kind "tremolo"); stacked
// parallel beams join (beam_2 / beam_3); double/final barline lines join; dots and small flecks join a nearby big
// curved symbol (clef dots); loose sharp bars that stop just short of an upright still join it.
// applyStaffContext works with either class list.
// Learned grouping (round 2): setPairModel(JSON of grouping.json) makes groupStrokes join two strokes when a small
// gradient-boosted tree model (pairFeatures -> treeScore) says they are one symbol with p > 0.6 (the rules' own decision
// is one of its features). Trained on synthetic handwritten scenes of the pieces' other bars.

export const IMG = 64, INNER = 56.0, MIN_SIDE = 2.0, RADIUS_K = 0.08, RADIUS_MIN = 0.9, RADIUS_MAX = 2.2, HEAT = 32;

function toSegs(strokes, ss) {
  // -> array of [x1,y1,x2,y2] in staff-space units
  const segs = [];
  for (const s of strokes) {
    const p = s.points || s;
    if (!p.length) continue;
    if (p.length === 1) { segs.push([p[0].x / ss, p[0].y / ss, p[0].x / ss, p[0].y / ss]); continue; }
    for (let i = 0; i + 1 < p.length; i++) {
      segs.push([p[i].x / ss, p[i].y / ss, p[i + 1].x / ss, p[i + 1].y / ss]);
    }
  }
  return segs;
}

export function render(strokes, staffSpace) {
  const segs = toSegs(strokes, staffSpace);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of segs) {
    x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]);
    y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]);
  }
  const w = x1 - x0, h = y1 - y0;
  const L = Math.max(w, h, MIN_SIDE);
  const sc = INNER / L;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const r = Math.min(Math.max(RADIUS_K * sc, RADIUS_MIN), RADIUS_MAX);
  const img = new Float32Array(IMG * IMG);
  const reach = r + 0.5;
  for (const s of segs) {
    const ax = (s[0] - cx) * sc + IMG / 2, ay = (s[1] - cy) * sc + IMG / 2;
    const bx = (s[2] - cx) * sc + IMG / 2, by = (s[3] - cy) * sc + IMG / 2;
    const dx = bx - ax, dy = by - ay, ll = Math.max(dx * dx + dy * dy, 1e-9);
    const i0 = Math.max(0, Math.floor(Math.min(ay, by) - reach - 1)), i1 = Math.min(IMG - 1, Math.ceil(Math.max(ay, by) + reach + 1));
    const j0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach - 1)), j1 = Math.min(IMG - 1, Math.ceil(Math.max(ax, bx) + reach + 1));
    for (let i = i0; i <= i1; i++) {
      const gy = i + 0.5;
      for (let j = j0; j <= j1; j++) {
        const gx = j + 0.5;
        let t = ((gx - ax) * dx + (gy - ay) * dy) / ll;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = gx - (ax + t * dx), ey = gy - (ay + t * dy);
        const v = r + 0.5 - Math.sqrt(ex * ex + ey * ey);
        if (v > img[i * IMG + j]) img[i * IMG + j] = v > 1 ? 1 : v;
      }
    }
  }
  const feat = new Float32Array([Math.log(w + 0.1), Math.log(h + 0.1)]);
  return { img, feat, tf: { cx, cy, sc, ss: staffSpace } };
}

// ---------------- spatial grouping ----------------
// Round 2: straightness ignores pen-down/pen-up hooks; tremolo slashes are kept apart from the stem they cross;
// parallel beams join (beam_2 / beam_3); the two lines of a double/final barline join; a dot joins a nearby big
// curved symbol (bass-clef dots, clef flecks); loose sharp bars that stop just short of an upright still join it.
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

export const GROUP_PARAMS = { touch: 0.3, overlap: 0.5, pairModel: null, pairThreshold: 0.6, textBelow: 6.0 };
// Round 2: the learned stroke-pair grouper. Load grouping.json once and pass it here; from then on groupStrokes uses it
// (without it the hand-written rules are used, as before).
export function setPairModel(model, threshold = 0.6) { GROUP_PARAMS.pairModel = model; GROUP_PARAMS.pairThreshold = threshold; }

// per-stroke analysis shared by the rules and the learned pair scorer
export function analyseStrokes(strokes, staffSpace) {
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
export function ruleJoin(ctx, i, j, params = GROUP_PARAMS) {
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
export function pairFeatures(ctx, i, j) {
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
export function treeScore(model, x) {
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
export function groupStrokes(strokes, staffSpace, params = GROUP_PARAMS) {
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

// split a stacked time signature (or any group) into top / bottom halves by stroke centre
export function splitVertical(group) {
  const mid = (group.bbox.y0 + group.bbox.y1) / 2;
  const top = [], bot = [];
  for (const s of group.strokes) {
    const p = s.points || s;
    const cy = p.reduce((a, q) => a + q.y, 0) / p.length;
    (cy < mid ? top : bot).push(s);
  }
  return { top, bottom: bot };
}

function softmax(a, T) {
  let m = -Infinity;
  for (const v of a) m = Math.max(m, v / T);
  const e = a.map((v) => Math.exp(v / T - m));
  const z = e.reduce((x, y) => x + y, 0);
  return e.map((v) => v / z);
}

export function findHeads(heat, tf, thr = 0.3) {
  // heat: Float32Array(32*32) of probabilities. returns centres in app units
  const H = HEAT, out = [];
  for (let i = 0; i < H; i++) for (let j = 0; j < H; j++) {
    const v = heat[i * H + j];
    if (v < thr) continue;
    let isMax = true, sw = 0, sx = 0, sy = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= H || jj >= H) continue;
      const u = heat[ii * H + jj];
      if ((di || dj) && (u > v || (u === v && (di < 0 || (di === 0 && dj < 0))))) isMax = false;
      sw += u; sx += u * jj; sy += u * ii;
    }
    if (!isMax) continue;
    const hx = sx / sw, hy = sy / sw;                       // heat-cell coords
    const ix = (hx + 0.5) * (IMG / H), iy = (hy + 0.5) * (IMG / H); // image px
    const x = ((ix - IMG / 2) / tf.sc + tf.cx) * tf.ss, y = ((iy - IMG / 2) / tf.sc + tf.cy) * tf.ss;
    out.push({ x, y, score: v });
  }
  out.sort((a, b) => a.y - b.y);
  return out;
}

function decode(logits, heat, tf, labels, bbox) {
  const probs = softmax(logits, labels.temperature || 1.0);
  const order = probs.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
  const top3 = order.slice(0, 3).map(([p, i]) => ({ label: labels.classes[i], prob: p }));
  const heads = findHeads(heat, tf, labels.head_threshold || 0.3);
  return { label: top3[0].label, prob: top3[0].prob, top3, probs, heads, bbox };
}

// Classify many groups with ONE session.run (faster than calling classify() in a loop).
export async function classifyBatch(session, groups, staffSpace, labels, ort) {
  const n = groups.length;
  if (!n) return [];
  const img = new Float32Array(n * IMG * IMG), feat = new Float32Array(n * 2), tfs = [];
  groups.forEach((g, k) => {
    const r = render(g.strokes || g, staffSpace);
    img.set(r.img, k * IMG * IMG); feat.set(r.feat, k * 2); tfs.push(r.tf);
  });
  const res = await session.run({
    img: new ort.Tensor("float32", img, [n, 1, IMG, IMG]),
    feat: new ort.Tensor("float32", feat, [n, 2]),
  });
  const C = labels.classes.length, out = [];
  for (let k = 0; k < n; k++) {
    const lo = Array.from(res.logits.data.subarray(k * C, (k + 1) * C));
    const he = res.heat.data.subarray(k * HEAT * HEAT, (k + 1) * HEAT * HEAT);
    out.push(decode(lo, he, tfs[k], labels, groups[k].bbox));
  }
  return out;
}

export async function classify(session, group, staffSpace, labels, ort) {
  const strokes = group.strokes || group;
  const { img, feat, tf } = render(strokes, staffSpace);
  const feeds = {
    img: new ort.Tensor("float32", img, [1, 1, IMG, IMG]),
    feat: new ort.Tensor("float32", feat, [1, 2]),
  };
  const res = await session.run(feeds);
  return decode(Array.from(res.logits.data), res.heat.data, tf, labels, group.bbox);
}

// ---------------- optional context re-ranking ----------------
// staff = { top, bottom } : y of the top and bottom staff lines (app units). Re-ranks each result's probs with
// simple geometric facts the image model cannot see, then recomputes label/top3. Mutates and returns results.
//  - barline vs stem: a vertical line reaching both outer staff lines (±0.6 ss) with no notehead near its ends is a barline;
//    otherwise it is a stem.
//  - ledger_line is impossible inside the staff; beam is unlikely far from any stem end.
//  - whole_note vs notehead_hollow / half_note are left to the app (needs the stem join), as is staccato vs augmentation dot.
export function applyStaffContext(results, groups, staffSpace, staff, labels) {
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
