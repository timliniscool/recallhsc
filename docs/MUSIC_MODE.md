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
  ensembles), `brace`, `bracket`, `none`. Up to 8 staves; clefs `treble`, `alto`, `tenor`, `bass`, `treble8vb`.
* `dur`: `w h q 8 16 32` (semibreve … demisemiquaver), `dots` 0–2. `alter` is the sounding pitch (F sharp in G major
  is `alter:1`); the engraver decides which accidentals to print (key signature and earlier accidentals in the bar).
* Optional expression on an event: `dyn` (p, mf, …), `art` (accent, staccato, tenuto, marcato), `hp` (`<`/`>` hairpin
  starts) and `hpEnd`.
* Imported figures add `src:{fmt:'mei',data}` (the excerpt, at most 900 KB), `extras:[{k,s,text,ids}]` (self-marked
  items; `s` = stave, or -1 for the whole figure), `times` (time signature per bar when it changes), `loose`, `from`
  (source and bars); events may carry `tup`, `clef` (a clef change), `id` (element ids in the engraving) and notes
  `mt` (microtonal). Blank copies keep clef changes as `cc:[{b,t,clef}]` per stave.
* Everything read from storage, backups or imports goes through `normalise()` (types, ranges, lengths checked).
* Backups (**Manage essays → Back up**) include the figures.

## Entering figures

**Tap entry** (`js/music/editor.js`, also used to answer by tapping): pick a duration, tap a stave on a line or space.
The note goes into the next free beat of that bar; a pale ghost under the pencil shows pitch and place first. Tap above
or below a note to add to its chord, tap a note to select it, then change duration, accidental (♯ ♭ ♮), pitch (↑ ↓), tie,
dynamic, articulation or hairpin, or delete it. Undo/redo keep 200 steps. Once an Apple Pencil has touched the score,
fingers and palms are ignored. Keyboard: A–G notes, 1–6 durations, `.` dot, R rest, arrows, `+ - =` accidentals, T tie,
Backspace, Ctrl+Z / Ctrl+Y.

**Import a score** (`js/music/score.js`, `js/music/vrv.js`; the button **Import MusicXML / MEI** in the figure window).
For anything beyond simple notes the authoring path is: **notate it in MuseScore → File → Export → MusicXML (`.musicxml`
or compressed `.mxl`) → import here and choose the bars and staves.** The figure window says this in one line.

1. The file is read as bytes: `.mxl` is unzipped (`META-INF/container.xml` names the score; tiny-inflate decodes it),
   `.musicxml`/`.xml` (score-partwise) and `.mei` are read as text (UTF-8/UTF-16). Timewise MusicXML is refused.
2. Verovio reads the whole score once and returns MEI (every element gets an `xml:id`).
3. **Excerpt picker**: staves are listed by part (a piano's upper and lower staves separately), bars by their printed
   numbers when those are unique whole numbers (otherwise 1, 2, 3…). Up to 16 bars and 8 staves. The preview is the
   real Verovio engraving of the excerpt, with a summary of what will be checked automatically and the list of
   self-marked items (each can be unticked, e.g. editorial notes the student doesn't need to write).
4. `excerpt()` cuts the MEI: the chosen measures and staves (renumbered), with the clefs, keys and time signatures in
   force at the first bar (from earlier score/staff definitions and clef changes inside earlier bars), page headers
   removed, spanners that run past the last bar ended on its last note (ties to nothing dropped). Scores exported
   without beams get beams by the beat. The excerpt's MEI is stored in the figure (`src`, typically 4–20 KB), so it
   is engraved identically later and on other devices (backups include it).
5. `extract()` builds the checkable figure model from the excerpt and the list of extras (see "Complex figures").

On iPad the file input has no `accept` list (iPadOS greys out `.mxl`/`.mei` otherwise); elsewhere it lists the
MusicXML/MEI extensions and types. If the engraver can't load (offline before its first download) a MusicXML file
falls back to the old simple import (`js/music/musicxml.js`: one voice per stave, tuplets rounded, no extras).

**Imported figures in the figure window** show the engraving, what is checked automatically, and the self-marked
list (untick to leave items out). Their notes are not edited in the app: change the score in MuseScore and import
again. **Edit as a simple figure…** converts one into a tap-editor figure (keeps only the checkable notes).

**In-browser editors considered** (Dec 2026): abcjs (MIT; ABC text, no practical glissandi/harmonics/microtones,
typing on iPad), mei-friend (AGPL-3.0; MEI text editing, desktop-oriented), Verovio's own editor actions
(experimental, very limited), VexFlow / OpenSheetMusicDisplay (renderers, not editors), Flat / Noteflight
(proprietary). None is solid for this repertoire on an iPad with a compatible licence, so none is embedded; MuseScore
stays the authoring tool and the tap editor stays for quick simple figures.

## Engraving

**Verovio** (`js/music/vrv.js`, `js/music/vrv.worker.js`; Verovio 6.4.1, LGPL-3.0, vendored unmodified in
`js/vendor/verovio/` with its licence) engraves every figure wherever it is shown: the figure window (imported figures,
and an "As printed" preview under the tap editor), the excerpt picker, the recall result (correct figure with mistakes
coloured, and the tapped answer), and the figure viewer (tap a figure chip in the essay text, a peek or a marking).
Tapped figures are turned into MEI (`toMEI()`: beams by the beat, tuplets, accidentals as the built-in engraver would
print them, ties, dynamics, hairpins, articulations, clef and time changes; each event gets the id `e{stave}_{bar}_{i}`).

* **Loading**: nothing loads with the page. The first figure shown starts a worker that loads the toolkit
  (`verovio-toolkit-wasm.js`, 7.4 MB, about 2.4 MB gzipped; WebAssembly embedded). Measured locally (desktop Edge,
  local server): first engraving including the load ≈1 s; later excerpts of 4 bars × 4–5 staves ≈20–160 ms; reading a
  whole 0.7–1.3 MB MusicXML score for the picker ≈1–6 s. Old iPads are several times slower; the work runs in a worker
  so the page stays responsive. Not yet measured on a real iPad.
* **Caching**: the service worker serves `js/vendor/verovio/` cache-first from its own cache
  (`recallhsc-verovio-6.4.1`, kept across app updates; bump with `VER` in `vrv.js`). Each engraving is cached by its
  MEI and width (rounded to 40 px) in memory and in Cache Storage (`recallhsc-musicsvg-1`, newest 80 kept), so a figure
  is engraved once per device and later appears at once, without loading the engraver at all.
* **Look**: sized for the container, one ink colour (`#0b1324`, via `currentColor`) on the site's white score cards
  in both themes (`.vrv .note{color:inherit}` keeps the site's `.note` callout colour off Verovio's notes in dark mode);
  marks recolour elements by id (`[id="…"]{color:…}`). Verovio's text music font (Leipzig) is embedded in the SVG as a
  `data:` font, so the page's CSP allows `font-src data:`.
* **Fallback**: until Verovio is ready, or if it can't load (offline before the first download, very old browser), the
  built-in engraver (`js/music/render.js`) draws the checkable notes, with a note saying so.

The **built-in engraver** (`js/music/render.js`) is still used for the tap editor (hit-testing), the writing pad
(the recogniser needs its layout) and the learning steps. Its music symbols are SMuFL glyphs from **RecallHSC
Notation** (`css/fonts/recall-notation.woff2`, ~10 KB, precached): a subset of Leland (MuseScore, SIL OFL 1.1),
renamed because "Leland" is a Reserved Font Name (`css/fonts/OFL.txt`). Text and glyphs are drawn at 10x inside a 0.1
scale, since browsers lay out tiny SVG font sizes badly (that smeared the instrument label). The page's CSP allows
`font-src 'self'` for it. It now also draws time-signature changes after a barline, clef changes (smaller
clefs, at a bar start or before their note; on the blank pad in proportion to the beat), tuplet numbers, and bars that
hold more than the time allows (tuplets entered as plain values).

## Complex figures: what is checked and what is self-marked

`extract()` turns the excerpt into the existing figure model, so the matcher, the handwriting reader, the pad and the
tap editor work unchanged on it:

* **Checked automatically** (handwriting or tapping), per stave in the first voice (the layer with the most notes in
  each bar): notes, chords, rests and whole-bar rests; written pitch (letter, octave, and the sounding alteration from
  written/gestural accidentals, the key and earlier accidentals); note values and dots; ties (not marked, as before);
  and as the soft check, dynamics from the reader's list, hairpins and accent/staccato/tenuto/marcato. Tuplets are kept
  (`tup:[num,numbase]`) so bars add up, but the student writes/taps the plain note values (`loose` figures let bars
  overflow in the tap editor). Microtonal notes (`mt`) are checked by letter name and octave only. Clef changes
  (`e.clef`) and time changes (`times`) are in the model, drawn on the pad and used for reading pitches.
* **Self-marked extras** (`fig.extras`, grouped per stave and kind, with bar numbers as printed): grace notes,
  tuplet brackets/numbers, other voices, glissandi, slurs/phrase marks, octave lines, harmonics and other
  articulations (bowings, snap/left-hand pizz.…), unusual noteheads (diamond, x, slash…), microtonal and unusual
  accidentals, tremolos, text instructions and tempo marks, dynamics outside the reader's list, unmatched hairpins,
  fermatas, trills/ornaments, arpeggios, breath marks, pedal, fingering, l.v. ties, rehearsal marks, repeat signs,
  clef/key/time changes, unusual clefs and any element the extractor doesn't know (listed by name, never dropped).
* **Not checked (Dec 2026):** the extras are no longer ticked or counted. After Check they are listed in one quiet line,
  **Not checked: …**; the score is only what the app checks itself (see Marking). The figure window and the excerpt
  picker still let the student untick extras they don't need to write (that only shortens the note).
* **Self-check mode** (third answer mode, chosen by the student, and the only one for a figure with nothing checkable):
  write on paper, **Reveal**, tick each bar that is completely right (or "Everything written correctly"); score =
  ticked / items. The extras are only noted there too.
* The writing pad and the tap editor get the figure's staves (names, clefs), bars, key, time changes and clef changes.

What the student's own transcriptions showed (tried locally only; nothing from them is in the repository): Verovio
engraves the quartet and piano excerpts well, including tuplets (also nested and hidden "sim." tuplets), cross-staff
and multi-voice piano writing, tremolos, harmonics with diamond heads, 8va lines, courtesy accidentals, rehearsal marks
and text. Not shown: glissandi whose end note isn't in the file (a MusicXML glissando start with no stop), repeat
signs and wavy "keep repeating" lines that exist only as editorial text. Long editorial text can overlap.

## Learning a figure step by step

A figure the student hasn't learnt yet (in the sentence chain or in **Figures only**) starts with learning steps, like
the essay's chunk building (`js/music/music-app.js`, *learning a figure step by step*):

* **Layers**, in the order the student writes (Settings → Hints → *Figures: learn step by step*, reorderable; default):
  clef, key & time · noteheads · rhythm (stems, flags, beams, dots, rests) · dynamics & articulation (only if the figure
  has any) · instrument name & figure number.
* **Chunks** inside a layer: 1 beat (default), 2 beats or 1 bar, growing: beat 1, beats 1–2, … the bar, then the next
  bar, then the whole layer (with 1-bar chunks: bars 1, 1–2, … up to four, then the whole figure). A beat with no note
  starting in it joins the chunk before.
* Each step: **see** it (the layers already learnt pale, drawn by render.js with `layers`/`faint`), then **Hide and
  write**, with the learnt layers as a pale guide above a pad (or tap editor) for just those bars. Only that layer is
  checked, against just those beats: noteheads with `pitchOnly` (rests left out, any note value), rhythm with
  `rhythmOnly`, dynamics/articulation by the soft check. 80% moves on (or **Next anyway**). Clef/key/time and the name
  aren't read by the reader, so those steps are compared by eye and not marked.
* Then the whole figure is recalled as before (that recall is what counts and marks it learnt). **Skip to the whole
  figure** at any time; **Learn step by step** under any figure recall starts the steps again.

## Recalling a figure

When the recall reaches a figure the card shows **Fig. N**, the words that lead into it, and a writing area. What is
given (Settings → Study, and per figure): **a** staves, clefs, key, time and barlines; **b** stave lines only; **c**
blank paper (the student draws stave lines too). The student writes with Apple Pencil, then presses **Check**. **Tap
notes** is always available as a reliable alternative, marked the same way.

**Writing screens on iPad** (figure recall, and every step of "Train the reader on my writing"): the actions are a bar
that never scrolls away — Undo, Clear and Check under the pad in practice (sticky at the bottom of the screen); Back,
Undo, Clear, Skip and Next in the training window, whose last step says **Finish and save** (it opens the save at
once), with **Save my samples** always in its header. The training window is sized to the height really visible
(`visualViewport` / `dvh`), so Safari's toolbars can't hide its bottom, and it sits above the iPad handwriting offer.
Once a pencil has been used, fingers scroll over the pad; without a pencil one finger writes and two fingers scroll.

**The pad never runs out of room** (`js/music/pad.js`, `padExtra`/`withExtra` in `js/music/recog.js`): after the
figure's own systems there is always one empty extra system (the same staves, with the clefs, key and time in force at
the end, no time signature, no barlines inside), and as soon as ink reaches the last system another is added below
(up to 200). Extra systems are in the stored layout as `systems[i].extra:true` with `bars:[]`. Reading: empty extra
systems change nothing. With stave lines only or blank paper (b, c), a stave with writing in the extra room is read as
one line of music across its systems (the student's barlines split it when there are the right number, otherwise bars
are filled by note lengths). With the bars given (a), writing after the last bar isn't marked, and the result says so.
On blank paper the drawn staves fill the pad's staves a whole system at a time. The result shows the writing down to
the last system used. The training window's symbol stave now fills its box (the boxes widen; each sample stores its
`boxW`).

### Marking (`js/music/match.js`)

For each stave and bar the written events are aligned with the expected ones left to right by dynamic programming
(substitute / insert / delete), so one missing or extra note doesn't shift every later note into "wrong". Each expected
event is **ok**, **wrong pitch**, **wrong rhythm**, **both** or **missing**; unpaired written events are **extra**.
Each stave is aligned as a whole (its bars flattened in order, pairing across a barline costing a little more), so a
note the reader put in the wrong bar is still marked wrong pitch/rhythm, not one missing plus one extra.
Score = (ok + half of pitch-only/rhythm-only) / (events + half the extras); 80% passes. Dynamics, hairpins and
articulations are a separate, softer check shown beside the score but not counted in it. Ties are not marked.

**How the result looks** (like the handwriting essay marking): the student's ink stays on the pad (locked), and each
note or rest read from it is marked in place, a tinted box underlined in the essay marking's colours: right (green),
wrong pitch or wrong rhythm (amber, half credit), both wrong (red), missing (a dashed red box where the note belongs),
extra (grey, struck through). Above it one line: the score, `n/N right · pitch p/N · rhythm r/N` (dynamics noted, not
counted) and a legend; under it the Verovio engraving with the same differences coloured. Tapped answers are engraved
with each note coloured. The guided settle only treats a head within 0.2 staff spaces of the expected line or space as
aiming at it; a head nearer another line or space keeps that pitch (it is never pulled onto the right one).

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
`block`, `curve`, `longcurve`). Returning `null` falls back to the heuristics for that group. A classifier may also
return `acc`, `rest` or `mark` with `model:{acc, rest, stemFlags}` (an accidental it read, a rest and its length, a
symbol that is neither a note nor a rest, a stem with its flags drawn in); groups without `model` are read exactly as
before.

### Symbol classifier (`js/music/symnet.js`)

A small trained CNN helps the guided reader; it never replaces it. It classifies a group of strokes into one of 54
symbol classes (noteheads, whole/half/quarter/eighth/sixteenth notes, stems, flags, beams, dots, sharp/flat/natural/
double sharp, rests, ties, barlines, clefs, time signatures and digits, ledger lines, accent, fermata, dynamics,
hairpins, text, other) and marks notehead centres on a heat map. It was trained on handwritten-symbol datasets and
synthetic pencil strokes (see Credits); on held-out writers it gets the top-1 class right 88% of the time and has the
right class in its top 3 98% of the time, but it confidently mislabels fragments, so its answers are always checked
against geometry and the expected figure.

* **Files**: `js/music/model/music-symbols.onnx` (fp32, ~1 MB) and `labels.json` (classes, temperature 0.75,
  notehead threshold, input and rendering spec). Not in `models/`: the Pages workflow removes this site's `models/`.
* **Runtime**: ONNX Runtime Web (`js/vendor/ort/ort.webgpu.min.mjs`, the same version transformers.js bundles) with
  the wasm files already in `js/vendor/transformers/`, so the handwriting reader and the symbol reader share one
  runtime download. One thread, on the page.
* **When**: nothing loads with the page. The first handwritten **Check** starts loading the model and waits for it
  (up to 8 s); later checks reuse it. If it can't load (offline before the first download, no wasm, an error), or
  fails while reading, the rule-based reader is used and the result is exactly what it was without the model.
* **Grouping model**: `js/music/model/grouping.json` (~200 KB), a learned stroke-pair "same symbol?" scorer (see
  *Learned grouping* below). It is fetched with the classifier; if it can't be fetched (or is broken) the hand-written
  grouping rules are used, exactly as before.
* **Caching**: the service worker serves `js/music/model/` cache-first from its own cache (`recallhsc-musicsym-s5`, not
  `recallhsc-model-…`, which the main and beta workers clean up), kept across app updates. Bump `MODEL_REV` in
  `symnet.js` and `MUSICSYM` in `sw.js` together when the model changes.

How it is combined with the rules (all after Check, never per stroke):

1. **Group** the strokes spatially with the model's own grouping (a stem touching its head becomes one note; beams
   never join stems; with `grouping.json`, the learned pair scorer below decides), then **classify each stave in one batch** and re-rank stem/barline and beam/ledger line with the
   stave's geometry. Groups in the clef/key/time area are not classified (the reader ignores them anyway).
2. **Choose a label** for each group against the expected figure: top-1 probability below 0.3 → the rules decide;
   top-1 0.8 or more (about 95% right on held-out writers) → that label, even if unexpected (a real mistake stays a
   mistake); otherwise the most likely class in the top 3 (probability 0.1 or more) that the expected stave can
   contain (from its durations, rests, printed accidentals, dots and dynamics); none → the rules decide. Clefs, time
   signatures and digits are never "expected" out in the bars, so a quaver rest that looks like a 7 is not read as one.
3. **Translate** into the reader's vocabulary. Notes are split back into parts by geometry (recog's own stroke
   segmentation): the head ink (filled or hollow from the class) with the heat-map centre as its height (at most as
   many heads as the biggest expected chord), the stem as a `vline` (which still has to meet its head to count), and
   flag ink as a `curve` the rules attach and count; a flag drawn in one go with the stem is counted from the class.
   Ink that is none of these (a neighbour swept into the group), a group with two stems (two notes joined by a short
   beam), or a note whose stem the geometry can't find goes back to the rules. Accidentals, rests, dots and flags
   become one group each (a long upright swept in with them, such as a barline crossed by a sharp, goes back to the
   rules); clefs, time signatures, digits, dynamics, accents and fermatas become `mark` (never a note or a rest; under
   a stave still a dynamic). Beams, ledger lines, barlines, ties, hairpins, text and `other` are left to the rules,
   which decide them by position.
4. The reader then **assembles, pitches and settles** exactly as before (steps 3–5 above). Groups go to it in stroke
   order, as the rules' own grouping does.

Speed: one stave of 11 symbols takes about 30 ms in desktop Edge (3 symbols: about 8 ms) once loaded; loading the
model and runtime the first time took about 0.5 s from a local server. Older iPads are several times slower per core;
not yet measured on one.

#### Learned grouping (`grouping.json`, round 2)

Grouping, not classification, was the main source of misreads in dense figures. Two strokes now join when a small
gradient-boosted tree model says they belong to one symbol (probability over 0.6; union-find over all nearby pairs).
Its 35 inputs are pair geometry: distances (closest ink, end point to ink), box overlaps and offsets, sizes, straightness, the
stroke kinds (upright, ledger-like, beam-like, tremolo slash, dot), the parallel-line gap, sharp-bar crossings and
the hand-written rules' own decision. The other round-2 grouping changes are in the same code: tremolo slashes stay
off their stem, stacked beams and the two lines of a double barline join, clef dots join the clef, pen hooks no
longer spoil straightness, and loose sharp bars that stop just short still join. It was trained on synthetic
handwritten scenes built from the *other* bars of the student's pieces (the quoted bars and their neighbours
excluded), written with held-out-split writers' clefs, accidentals and rests (HOMUS), letters (UJI Pen Characters)
and a pencil-stroke generator. The code is a verbatim copy of the training repository's reference client
(`out/musicsym.js` of the current drop), so the groups are identical to what was evaluated.

**Drop 3 (round 3).** The pair model was retrained on the synthetic scenes plus MUSCIMA++ pages from its training
writers, turned into strokes the same way as scanned writing (skeletons), so it also sees real, fragmented
handwriting; it carries its own threshold (`threshold` in `grouping.json`, 0.7). The classifier is the round-1 network
fine-tuned on the student's own 143 iPad samples (reps 1–3; rep 4 held out) with replay of real training handwriting.
Results, all against round 1 (rules + round-1 classifier) and the previous drop:
held-out writers 88.8% top-1 (round 1 88.3%); the student's held-out samples 94.4% (86.1%); synthetic renditions of
the quotations read right end to end 76.5% (round 1 50.3%, drop 2 75.7%); MUSCIMA++ test writers as skeleton strokes,
grouped exactly 61% (rules 54%, drop 2 39%); the scanned student figures, read right end to end 24.5% (round 1
18.5%, drop 2 13.9%).

**Drop 4 (grouping only).** The student's own dense bars (two sets of 4 passages, neat and fast, hand-labelled)
showed that the drop-3 grouping, trained on synthetic and scanned-style strokes, was worse than the plain rules on her
real pen strokes. The pair model was retrained with set 1 added (weighted ×150), threshold 0.7. On set 2 (held out):
exactly grouped 75% (rules 67%, drop 3 59%), read right end to end 56.6% (rules 55.2%, drop 3 43.9%). On the
synthetic quotation test it is about a point behind drop 3 (75.4% vs 76.5%). The classifier is unchanged.

**Drop 5.** Grouping retrained with both sets of the student's dense bars (each take augmented 40 times with small
affine changes and jitter), threshold 0.5. Held out by passage (a model that never saw that passage in either set):
exactly grouped 75.8% (rules 69.0%). Trained on set 1 only and tested on set 2: exactly grouped 77.4%, read right end to
end 61.1% (rules 55.2%, drop 4 56.6%). On the synthetic quotation test the grouping is weaker (about 70–73% against 75–76%):
the student's real writing is what it is tuned for. Classifier: drop 3's, adapted again on her symbol samples (reps 1–3)
and averaged with drop 3's weights (0.3 / 0.7) so held-out writers do not drop (88.9%, drop 3 88.8%); her held-out
rep 4: 92.9% (drop 3 90.5%).

* **Effect** (300 synthetic handwritten renditions of the ten planned quotations, held-out writers, 9,813 elements,
  the same round-1 classifier): elements grouped exactly 63% → 87%; read right end to end 50% → 76% (top 3: 55% →
  83%). On round 1's own synthetic test bars (different generator, real held-out HOMUS symbols): grouped exactly 82% →
  91%, read right 75% → 84%. The classifier is unchanged (held-out writers: 88% top-1, 98% top-3).
* **Dynamics and words**: the learned scorer tends to split letters (mp, mf and f lost 10–20 points in the figure
  test). Mitigation: for small curved strokes more than 6 staff spaces below a stave's top line (where dynamics and
  words are written), the old rule (touching letters join) is also allowed to join them. With it, mp and mf read
  better than with the rules alone (68% and 63% against 59% and 62%). Dynamics or words written closer to the stave
  can still split into letters.
* **Speed**: about 2 ms for 56 strokes (two staves, two bars) in desktop Edge, 11 ms for a dense 76-stroke figure in
  Node; expect several times that on an old iPad, once per Check.
* **Not yet tested on real student writing**: the scenes are synthetic, so real Apple Pencil figures may group
  differently; the samples from "Train the reader on my writing" will be used to check and retrain it.

Tests: `tests/unit/music-grouping.test.cjs` checks that symnet's groups are identical to the reference client's
(`tests/fixtures/musicsym-ref.mjs`) on inked figures with and without the pair model, that the rules are used when
`grouping.json` is missing or broken, and that inked figures read at least as well with it;
`tests/e2e/music-grouping.spec.cjs` times the grouping in the browser and checks the fallback when `grouping.json` is
blocked. `tests/unit/music-symnet.test.cjs` runs the real model in Node (ONNX Runtime Web's wasm backend, from
`node_modules`; skipped if it isn't installed): the class mapping, the fallbacks (no model, a failing model: identical
to the rules), a bar written heads-first with stems drawn separately, a sharp and a beamed quaver pair, wrong notes
staying wrong, hint levels b and c, and the test figures reading at least as well as without the model. The browser
tests check that it loads only on the first Check and that a blocked model gives exactly the rule-based reading.

### Limits (be honest with students)

* It reads what a careful student writes on the given staves. Very small, overlapping or heavily slanted writing,
  heads drawn as a single dot, beams drawn as several loose strokes, or notes crammed against a barline can be misread.
  The ringed overlay shows what was read; **Tap notes** is the fallback.
* Rests other than crotchet, quaver/semiquaver and the semibreve/minim blocks are rarely read correctly. Double sharps
  and flats aren't read. Clefs, key and time signatures, instrument names and the figure label are not checked in
  handwriting (with hint level a they are given). Dynamics are only checked for presence, not which letters.
* Only one voice per stave is read (other voices of imported figures are self-marked). Chords must share a stem (or be
  stacked at the same place). Tuplet brackets, grace notes and other extras are not read: they are self-marked.
* Accuracy has been tested on synthetic ink (tests/unit/music-recog.test.cjs) and by hand on screen, not on a large
  set of real students' writing.
* The symbol classifier was trained without any iPad or student writing (tablet-stylus strokes, scanned manuscripts
  turned into strokes, synthetic strokes), so expect a gap on real Apple Pencil writing. It is weakest on messy
  writing, loose filled heads read as hollow, multiple flags (often read as one), crotchet rests vs 3 and quaver rests
  vs 7, and rarely seen dynamics; the guided choice and the geometry checks above are there because of this.
  Collecting (anonymised) strokes with the expected answers from the trial would allow a fine-tune.

## Isolation from the other sites

* Storage namespace `essayRecall2m.` (the main and beta sites use `essayRecall2.` on the same origin), so neither
  side ever reads, migrates or strips the other's data. Every key the app writes directly uses the same prefix.
* **Cloud sync is off** on this site (`sync:false` in `js/sync/config.js`). The cloud tables hold one row per account
  and essay id, and one preferences row per account, with no site column, so syncing here could mix music essays into,
  or overwrite settings of, the main site. Turning it on needs a backend change (a `site` column in the keys, or a
  separate project). Backups move essays and figures between devices meanwhile.
* The handwriting text reader's model is not shipped here: the worker loads the beta site's copy
  (`../../../models/` from `js/handwriting/` = `/recallhsc/beta/models/`), and this site's service worker serves those
  requests cache-first from the beta's model cache (`recallhsc-model-recallhsc-beta@r8`), so the ~107 MB download is shared. Keep
  `MODEL` in `sw.js` and `MODEL_VERSION` in `js/handwriting/handwriting.js` in step with the beta. Locally,
  `tools/serve.cjs` serves `/models/` from `RECALL_MODELS` (or a sibling beta checkout); the browser tests use a
  stand-in reader.
* Installable as its own home-screen app: manifest name "RecallHSC Music (beta)", relative `id`/`scope`/`start_url`.

## Credits and licences (engraver)

Verovio 6.4.1 (Laurent Pugin, RISM Digital Center and contributors; www.verovio.org) is used unmodified under the
LGPL-3.0 (`js/vendor/verovio/COPYING.LESSER`, with the GPL-3.0 text in `COPYING`); its source is at
github.com/rism-digital/verovio and the vendored file can be replaced with any build of the same version. Its music
fonts are SIL OFL. tiny-inflate 1.0.3 (MIT, `js/vendor/tiny-inflate/LICENSE`) opens `.mxl` files. Both are credited on
the privacy page.

Tests: `tests/unit/music-score.test.cjs` (reading files incl. `.mxl`, excerpts, extraction, MEI from tapped figures,
microtone marking, clef changes; runs the vendored Verovio in Node) and `tests/e2e/music-import.spec.cjs` (import →
excerpt → engraving → recall by tapping and in self-check mode → extras ticked and counted; `.mxl`; the pad's staves),
both on `tests/fixtures/modern-synthetic.musicxml`, a synthetic score written for the tests.

## Credits and licences (symbol classifier)

The symbol classifier's training data came from these datasets and fonts; please keep this attribution with the model:
HOMUS (Calvo-Zaragoza & Oncina 2014); MUSCIMA++ (Hajič & Pecina 2017) / CVC-MUSCIMA (Fornés et al. 2012); Fornés et
al. 2008 music symbols ("We acknowledge the Document Analysis Group of the Computer Vision Center"); Rebelo et al.
2010; Calvo-Zaragoza, Rizo & Iñesta 2016 (bimodal); Bravura/Petaluma (Steinberg, OFL), Leland (MuseScore, OFL).

**Licence of the weights.** MUSCIMA++ and CVC-MUSCIMA are CC BY-NC-SA 4.0 (non-commercial, share-alike); HOMUS, the
Fornés symbols and the Calvo-Zaragoza bimodal set are made available for research, with a request to cite them. The
trained weights (`js/music/model/music-symbols.onnx`) are derived from this data, so they are shared under CC BY-NC-SA
4.0, for non-commercial use only, with the attribution above. RecallHSC is free and non-commercial; any commercial or
wider use needs a model retrained without those datasets (or the authors' permission). The fonts are SIL OFL 1.1 and
Rebelo dataset 1 is CC BY-SA 4.0. ONNX Runtime Web is MIT (`js/vendor/ort/LICENSE-onnxruntime`).

**Grouping model** (`js/music/model/grouping.json`): trained on synthetic scenes that use HOMUS symbols (research use,
cite Calvo-Zaragoza & Oncina 2014) and letters from UJI Pen Characters v2 (Prat, Castro, Llorens, Marzal & Vilar;
CC BY 4.0); shared on the same non-commercial terms as the classifier.

## The Music HSC guide (replaces the Rubric guide on this site only)

* The **Music HSC guide** view (`js/music/guide.js`) takes over `renderGuide()` and the guide's nav list (`GNAV`, which
  the Ctrl K list reads) from `app.js`. The main and beta sites keep the English rubric guide.
* Content: `js/music/guide-docs.json`, built from the student's Markdown files by
  `node tools/music-guide.cjs "<folder with the .md files>" --workbook "<updated workbook .md>"` (the student's updated
  workbook, kept whole with its "My example" column). Text is verbatim; the tool only cleans conversion
  artefacts (navigation lines, page headers and numbers, broken tables, bullets run together, page-break splits).
  Each document carries its group, title, source line and an optional note.
* It is public (no toolkit password). Left out: the two commercial web articles (MasterClass, School of Composition),
  Music Concepts Book, the scraped glossary (`ozgy.md`), `motif-development.md` (repeated in the workbook) and the NESA
  teacher guide. The student essays have names and numbers stripped and skip the copy of the concepts guide they repeat.
* The current Music 2 syllabus ends in 2026: the two NESA documents (from the new 2025 syllabus) carry a note, keep only
  the musicology-essay marking guidelines, and drop exam logistics (playings, pauses, timing, mark allocations,
  score attachments, mapping grid).
* Rendering: a small Markdown renderer (headings, lists, tables, emphasis; HTML is escaped). Contents per document: a
  column at 1280 px and wider, otherwise a **Contents** button that opens a sheet. Search matches every word inside one
  paragraph, list, table or heading across all documents. Tests: `tests/e2e/music-guide.spec.cjs`.
* **Order and groups** (landing page headings): *Top Tier guide* (the aural-exam guide, the best place to start), *Score
  analysis*, *Notes and guides*, and last the *2025 NSBHS student essays* (kept, but they contain errors; the score
  analyses correct them). Set by `tools/music-guide-analysis.cjs`, run after `music-guide.cjs`.
* **Score analyses**: `node tools/music-guide-analysis.cjs "<HSC Music 2 Score Analysis and Essay Evidence.md>"` adds five
  documents (writing about the scores, then one per work: Loneliness, Freedom, Re-Invention No. 2, Élégie). Text as
  written; working notes are left out (file paths, verification and provenance lines, sources read, disputed details,
  the verification appendix).
* **Engraved examples**: each evidence card (LON-, FRE-, MAN2-, FAU-) shows its bars engraved by Verovio, with Play (the
  aural piano) lighting each note as it sounds. `node tools/music-guide-scores.cjs "<folder with the four .musicxml
  study scores>"` cuts only those bars and parts (`tools/music-guide-excerpts.py`: clef, key, time and 8va in force are
  carried in; layout breaks and editorial notes dropped) into `js/music/guide-scores.json` (MEI + note timings, ~95 KB
  compressed). Where the engraving can't show the notation (the cello seagull glissandi: LON-04, FRE-06, FRE-09) a crop
  of the printed score is shown under it (`tools/music-guide-scans.py` -> `img/guide/*.webp`). Short excerpts only;
  the scores themselves are never stored here.
* **Plain English**: the five score-analysis documents are rewritten for students (`--rewrites <folder>` on
  `music-guide-analysis.cjs` uses those files; each must keep every `::score` line, the tool warns otherwise). The 2025
  NSBHS essays' claims are collected in a last section of each, checked against the score.
* **Instruments**: Play uses real recordings (`js/music/ensemble.js`): cello, violin and viola, bowed and plucked (pizz.
  as marked), and a non-vibrato flute for the tenor recorder, from the University of Iowa Musical Instrument Samples (free
  for any use), cut by `tools/music-guide-samples.py` into `audio/ensemble/` (~1.3 MB, one note every minor third); the
  Fauré uses the Aural piano. Excerpts play at the tempo in force at their first bar. Nothing sounds until loaded.
* **Piece map** (`js/music/piecemap.js`, data `js/music/guide-journey.json` from `tools/music-guide-journey.py`): at the
  top of each work's analysis, the whole piece on one strip (sections, every note coloured by part, a numbered pin per
  example). Play plays the whole piece, scheduled 1.5 s ahead; tap or drag to move; a pin scrolls to its example.
* **Aural**: Check marks at once (the "This is what I read" step and the kept-takes export are gone); after marking,
  **Flag a misread** sends that take (strokes, pen timing, the reading, the blank) to the feedback table (kind
  `marking`, reason `misread`; no name). The excerpt's source is always shown.
* **Motion**: rows and headings rise in, blocks below the screen rise as they scroll in, notes appear left to right
  when an example is drawn. None of it with reduced motion.

## Aural (sight-singing and melodic dictation)

The **Aural** page (navigation, palette, `#aural`; `js/aural/`, `css/aural.css`) has four tabs.

* **Excerpts**: 203 melodic dictations from orchestral, chamber and vocal repertoire. The melodies were transcribed for
  this site (text notation in `js/aural/library.json`, read by `js/aural/notation.js`) from the answer sheets of
  *Dictation Resources* by Dr Derek K. Remes; the sheets themselves are never shown or stored here, the site engraves
  its own transcription with Verovio. The recordings (`audio/dictation/<id>.mp3`, the collection's files unchanged,
  about 266 MB in all) stream from the network every time: the service worker does not intercept or cache them, and
  the page says when an excerpt needs the internet. Excerpts come in one fixed shuffled order for everyone (seed in the
  file; a unit test pins the order). Progress per excerpt (done, best, attempts, last date) is kept on the device
  (`aural.lib`) and shown under **Progress** by Year 11 (diatonic topics) and Year 12 (chromatic, modulating, modal, bass
  and outer-voice topics). The source line is hidden until asked for or checked, so the piece isn't recognised.
  One excerpt of the collection (`brahms3mov2`) duplicates another and is left out. `tools/dictation-review.cjs` builds
  a local review sheet (answer images beside the engravings; not committed or published).
* **Practice dictation**: generated melodies (`js/aural/melody.js`, original, by level: keys, metres, rhythms, leaps,
  range) on the sampled piano; works offline.
* **Sight-singing**: a generated melody, key and starting note, a bar's count-in (optionally the pulse throughout and a
  recording of the student, kept in memory only), **Hear it**, then the student ticks the bars that were right.
* **Playback** for Excerpts and Practice: *Exam* (the HSC procedure: six playings with pauses of 10 s, 30 s, 1 min, 1 min,
  2 min and 2 min; source in `aural.js`, NESA Music 2 sample examination, Question 2 (c)), *6 playings* (the student
  starts each) or *Unlimited*. Answers are written on the music pad (read by the guided reader against the known
  melody) or tapped in; Check marks them with the figure matcher and shows the differences on the engraving.

**Sound**: Salamander Grand Piano (Alexander Holm, CC BY 3.0; 17 samples C2–C6 every minor third, cut to 4 s, mono
56 kbit/s MP3, 486 KB, `audio/piano/CREDITS.txt`) through smplr 1.2.0 (MIT, `js/vendor/smplr/`), which pitch-shifts up to
1.5 semitones between samples, with a generated room reverb and a limiter. Loaded on the first Play and cached by the
service worker (`recallhsc-aural-1`). Compared: Tone.js Sampler (similar quality, ~10× the code), soundfont-player /
MusyngKite (smaller per note but a lower-quality piano). A voice-like tone is available for the starting note and chord.
