# Music mode (RecallHSC Music beta)

The music beta is published at `/recallhsc/beta/music/`. It is the normal RecallHSC memorise flow plus **figures**:
the notated quotations a music essay refers to ("…the cello's descending line (Fig. 1) creates…"). In the exam the
student writes the figure straight after the words that cite it, so the app treats each figure as its own recall unit
at exactly that point.

## Figures in the essay

* In the upload and edit boxes, put the cursor where the figure belongs and tap **Insert figure**. The text box shows
  each figure as a chip (`♫ Fig. 1`); tap a chip to edit it. Chips can be deleted like a character.
* In the stored essay text a figure is a token: `[[fig:ID]]` (ID: 1–24 letters, digits or `_`). The notes are stored
  separately under the storage key `figs` (`{ID: figure}`), so the text stays small and the token survives copy/paste.
* Figures number themselves in order of appearance (`Fig. 1`, `Fig. 2`…) unless the figure has its own label.
* Essays without tokens behave exactly as before (the golden tests cover this).

### How the engines treat a token (`js/engine/*`)

* `items()` (and the verbatim tokeniser) return a token as `{fig:ID, norm:''}`: it is never a word, never counted,
  never marked. A token glued to punctuation (`line[[fig:a]].`) is split off first.
* `parseEssay()` cuts sentences at every token (`splitFigs`): the text before it, the figure as its own entry
  (`role:'figure'`, `fig:ID`, `wc:0`), then the rest. Punctuation straight after a token joins the text before it. The
  IQTVE/unit end of the sentence before a figure moves onto the figure, so the figure stays in the unit that quotes it.
* `buildQueue()` gives a figure one task, `{type:'figure', fig}`; at the end of its paragraph the full-paragraph recall
  follows. Text recalls that span a figure show it as a chip but only mark the words. At paragraph ends an earlier
  figure is sometimes asked again (`review:true`), so figures get spaced practice like sentences.
* Progress: a learnt figure counts as 12 words towards "% memorised". **Figures only** (essay menu at the top, or ⋯ on phones) cycles through every
  figure in the essay.

## Figure data format (`js/music/figure.js`)

```json
{"v":1,"id":"f…","label":"","key":-3,"time":[4,4],"bars":2,"group":"auto",
 "staves":[{"name":"Violin I","clef":"treble","bars":[[
   {"dur":"q","dots":0,"notes":[{"step":"G","alter":0,"oct":5,"tie":false}],"dyn":"p","hp":"<","art":"accent"},
   {"dur":"8","dots":0,"rest":true}
 ], [ … ]]}]}
```

* `key`: fifths (−7…7). `time`: `[beats, beat-unit]`. `group`: `auto` (brace for piano-like pairs, bracket for
  ensembles), `brace`, `bracket`, `none`. Up to 6 staves; clefs `treble`, `alto`, `tenor`, `bass`, `treble8vb`.
* `dur`: `w h q 8 16 32` (semibreve … demisemiquaver), `dots` 0–2. `alter` is the sounding pitch (F sharp in G major
  is `alter:1`); the engraver decides which accidentals to print (key signature and earlier accidentals in the bar).
* Optional expression on an event: `dyn` (p, mf, …), `art` (accent, staccato, tenuto, marcato), `hp` (`<`/`>` hairpin
  starts) and `hpEnd`.
* Everything read from storage, backups or imports goes through `normalise()` (types, ranges, lengths checked).
* Backups (**Manage essays → Back up**) include the figures.

## Entering figures

**Tap entry** (`js/music/editor.js`, also used to answer by tapping): pick a duration, tap a stave on a line or space.
The note goes into the next free beat of that bar; a pale ghost under the pencil shows pitch and place first. Tap above
or below a note to add to its chord, tap a note to select it, then change duration, accidental (♯ ♭ ♮), pitch (↑ ↓), tie,
dynamic, articulation or hairpin, or delete it. Undo/redo keep 200 steps. Once an Apple Pencil has touched the score,
fingers and palms are ignored. Keyboard: A–G notes, 1–6 durations, `.` dot, R rest, arrows, `+ - =` accidentals, T tie,
Backspace, Ctrl+Z / Ctrl+Y.

**Import MusicXML** (`js/music/musicxml.js`): uncompressed `.musicxml`/`.xml` (score-partwise). Choose parts and a bar
range; a preview shows the result. Handles divisions, backup/forward, chords, multi-stave parts (each staff becomes a
stave), clefs including alto/tenor/treble-8vb, key and time, ties, dots, whole-bar rests, dynamics, wedges and common
articulations. Per stave only the lowest-numbered voice is kept. Not handled: compressed `.mxl`, timewise files, grace
and cue notes (skipped), tuplets (rounded to the nearest plain value), transposing instruments (kept as written),
clef/key changes inside the chosen bars. No score data is stored in the repository.

## Engraving (`js/music/render.js`)

A small SVG engraver with no fonts or libraries (a few KB). Glyphs (clefs, rests, flags) are drawn as calligraphic
outlines: a spline swept by a broad pen, which gives printed-looking thick and thin strokes. It draws staves with
brace/bracket, names, clefs, key and time signatures, filled and open noteheads, stems, flags, beams within a beat
(dotted-crotchet beats in compound time), dots, accidentals, rests, ties, ledger lines, barlines, dynamics, hairpins and
articulations, and wraps bars onto more lines when narrow. `render(fig, opts)` also returns the layout used for
hit-testing and for the writing pad.

## Recalling a figure

When the recall reaches a figure the card shows **Fig. N**, the words that lead into it, and a writing area. What is
given (Settings → Study, and per figure): **a** staves, clefs, key, time and barlines; **b** stave lines only; **c**
blank paper (the student draws stave lines too). The student writes with Apple Pencil, then presses **Check**. **Tap
notes** is always available as a reliable alternative, marked the same way.

### Marking (`js/music/match.js`)

For each stave and bar the written events are aligned with the expected ones left to right by dynamic programming
(substitute / insert / delete), so one missing or extra note doesn't shift every later note into "wrong". Each expected
event is **ok**, **wrong pitch**, **wrong rhythm**, **both** or **missing**; unpaired written events are **extra**.
Score = (ok + half of pitch-only/rhythm-only) / (events + half the extras); 80% passes. Dynamics, hairpins and
articulations are a separate, softer check shown beside the score but not counted in it. Ties are not marked.
The result shows the engraved correct figure with mistakes coloured, next to (or above) the student's own writing with
each recognised note ringed in the same colours.

### Reading handwriting (`js/music/recog.js`)

Guided verification, not free reading: the expected figure is known. Everything is spatial and order-independent
(students write all the noteheads, then go back for stems, beams and dots, then accidentals and dynamics), and nothing
is judged until Check.

1. **Group**: strokes are split at long straight runs (a stem drawn on from its head, a beam drawn on from a stem), and
   small touching pieces are joined (a head coloured in with several strokes, the bars of a sharp).
2. **Classify** each group: filled head (dense blob, ink in its middle), open head (closed loop, empty middle), vertical
   line, flat line, dot, zigzag, small block, curve.
3. **Assemble** by position: vertical lines with a head at one end are stems; flat lines reaching the free ends of stems
   are beams (counted per stem); curves from a free stem end are flags; dots right of a head are rhythm dots (above or
   below: staccato); what sits just left of a head is an accidental (two uprights + two bars: ♯; two uprights + one or
   two bars offset: ♮; an upright with a bowl: ♭); vertical lines spanning a stave with no head are barlines; zigzags
   and blocks inside a stave are rests; marks below a stave are dynamics/hairpins (presence and hairpin direction only).
4. **Pitch** = notehead centre on the stave's lines and spaces (clef aware). **Rhythm** = head type + stem + flags/beams
   + dots. Bars come from the given barlines (a), the student's own barlines when there are the right number (b, c), or
   otherwise by filling bars with the note lengths.
5. **Settle** against the expected figure: detected events are aligned with expected ones per stave and bar; a head
   within 0.3 staff spaces of the expected line/space takes that pitch, and an accidental that is clearly written but
   hard to read takes the expected one. Blank paper (c): stave lines are found (long flat strokes in groups of 3–5) and
   everything else is mapped onto the pad's staves before reading.

A trained symbol classifier can replace steps 1–2 without touching the rest:
`RecallMusic.setClassifier({groupStrokes(strokes, ctx), classify(group, ctx)})`, where `classify` returns
`{label, prob, heads:[{x,y}]}` using the labels above (`head-filled`, `head-hollow`, `vline`, `hline`, `dot`, `zigzag`,
`block`, `curve`, `longcurve`). Returning `null` falls back to the heuristics for that group.

### Limits (be honest with students)

* It reads what a careful student writes on the given staves. Very small, overlapping or heavily slanted writing,
  heads drawn as a single dot, beams drawn as several loose strokes, or notes crammed against a barline can be misread.
  The ringed overlay shows what was read; **Tap notes** is the fallback.
* Rests other than crotchet, quaver/semiquaver and the semibreve/minim blocks are rarely read correctly. Double sharps
  and flats aren't read. Clefs, key and time signatures, instrument names and the figure label are not checked in
  handwriting (with hint level a they are given). Dynamics are only checked for presence, not which letters.
* Only one voice per stave. Chords must share a stem (or be stacked at the same place).
* Accuracy has been tested on synthetic ink (tests/unit/music-recog.test.cjs) and by hand on screen, not on a large
  set of real students' writing.

## Isolation from the other sites

* Storage namespace `essayRecall2m.` (the main and beta sites use `essayRecall2.` on the same origin), so neither
  side ever reads, migrates or strips the other's data. Every key the app writes directly uses the same prefix.
* **Cloud sync is off** on this site (`sync:false` in `js/sync/config.js`). The cloud tables hold one row per account
  and essay id, and one preferences row per account, with no site column, so syncing here could mix music essays into,
  or overwrite settings of, the main site. Turning it on needs a backend change (a `site` column in the keys, or a
  separate project). Backups move essays and figures between devices meanwhile.
* The handwriting text reader's model is not shipped here: the worker loads the beta site's copy
  (`../../../models/` from `js/handwriting/` = `/recallhsc/beta/models/`), and this site's service worker serves those
  requests cache-first from the beta's model cache (`recallhsc-model-r8`), so the ~107 MB download is shared. Keep
  `MODEL` in `sw.js` and `MODEL_VERSION` in `js/handwriting/handwriting.js` in step with the beta. Locally,
  `tools/serve.cjs` serves `/models/` from `RECALL_MODELS` (or a sibling beta checkout); the browser tests use a
  stand-in reader.
* Installable as its own home-screen app: manifest name "RecallHSC Music (beta)", relative `id`/`scope`/`start_url`.
