# Signature effects (`app/js/fx.js`)

`fx.mp4` is a 30-second run through all four on an iPad-sized page (1180×820). The PNGs are frames from it, named
`<effect>-<ms after the action>.png`. Re-make them with `node tools/serve.cjs 8795`, then
`BASE=http://localhost:8795/recallhsc/ node tools/fx-capture.cjs`.

| Effect | Where | Lighter visuals (chosen, or auto after slow typing) | Reduced motion |
|---|---|---|---|
| Clip-path reveal | Memorise / Stats / Rubric guide, Settings, the outline sheet: a circle grows from the tapped control (a sweep for keys, Back and links). A new chunk's words wipe in from left to right | fade | none |
| Dust | A passed answer breaks into 24–48 sky-blue specks on a canvas over the box (about 600 ms). The next chunk is already live, and the first key clears the dust. Skipped for handwriting, plain input and tap-to-pick | the words fade | none |
| Momentum | Buttons squash to 0.94 and spring back with a slight overshoot (WAAPI `scale`). Don can be flicked: he stretches on a rubber band and springs home. Palms, and fingers while the Pencil is writing, never move him | opacity dip | none |
| Cylinder | "Choose a sentence" is a 3D drum with only about 13 rows in the DOM. Swipe with momentum, use the wheel, ↑ ↓ PgUp PgDn Home End, or Enter. Tapping a row turns it to the front; tapping the front row starts there. It's a listbox for screen readers | flat list, fades between rows | jumps instead of spinning |

On a tablet, the default Auto setting for lighter visuals does **not** turn these down (the opening works the same
way). They only animate transform, opacity and clip-path.

Frame timings with the CPU slowed 4× are in `frame-timings-cpu4x.json`. On every effect, in both modes, the p95 frame is
7.1 ms and at most 2.7% of frames go over 17 ms. Those slow frames are the single frame where the view changes (Stats
rendering itself), not the animation. From Enter to "ready for keys" takes about 15 ms, and a key typed straight after
lands while the dust is still running (`keyAfterCheck`).

Tests: `tests/e2e/fx.spec.cjs` (state classes: `fx-wipe` / `fx-sweep` / `fx-side` / `fx-fadein`, `fx-chunk`,
`.fx-dust`, `fx-press` / `fx-spring`, `fx-flick`, `.cyl[data-pos]`, `cyl-moving`). The a11y suite scans the open
cylinder.
