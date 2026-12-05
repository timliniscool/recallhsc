# Desktop lag: before and after

`node tools/perf-profile.cjs <label>` (MacBook Pro 14" window, 1512×945 at 2×; typing 84 keys at 70 ms; idle 5 s;
CPU at normal speed and slowed 4×). `before.json` is the build before these fixes, `after.json` after.

| | before (1×) | after (1×) | before (4×) | after (4×) |
|---|---|---|---|---|
| Key handler time, p95 (main thread per key) | 4 ms | **1 ms** | 16 ms | **3 ms** |
| Main thread busy while typing | 14.9% | **6.9%** | 52.7% | **23.5%** |
| Style recalculation while typing | 365 ms | **69 ms** | 1731 ms | **230 ms** |
| Script while typing | 97 ms | **43 ms** | 366 ms | **157 ms** |
| Main thread busy when idle | 1.0% | **0.5%** | 4.2% | **1.4%** |
| Animation frames when idle | 0 | 0 | 0 | 0 |

What was slow, found with a CDP trace and a CPU profile while typing:
* **`:has()` selectors** (`body:has(.updbar…)`, `html:has(body.gamify)`, `.dock:has(.resmsg)`): any change on the page,
  including each typed letter in the dock's word count, made the browser re-check styles across the page. Replaced
  by classes set from code. Style work per key fell about 5×.
* **A forced layout on every key**: the background ripple read the caret's position straight after the text changed.
  It now reads it in the frame that lays the caret out anyway.
* **The full-screen ripple canvas** (150% of the window, 1.5× pixels) redrawn every frame for a second after each key.
  The beta now keeps background ripples off unless switched on (stored apart from the main site's setting), and the
  canvas draws at 1× when on.
* **The Stats page and side cards were rebuilt every half second** even when not on screen (and the speed chart's size
  was measured, forcing layout). Now only what's visible is updated.
* The glow layers are static and composited on their own layer.

Event Timing durations (key to next paint) in headless Chromium include software rendering at 2×, so they read high in
both runs; the handler time above is the part that carries over to a real Mac.
