@supabase/supabase-js 2.117.3 (MIT) — UMD build copied from node_modules/@supabase/supabase-js/dist/umd/supabase.js.
Loaded on demand only when cloud sync is configured in js/sync/config.js. Update with: npm i -D @supabase/supabase-js@<version> and re-copy.

onnxruntime-web 1.31.0-dev.20260914-8d85527a0 (MIT, LICENSE in ort/) — ort/ort.webgpu.min.mjs copied from
node_modules/onnxruntime-web/dist/ (the same build transformers.js 4.3.2 bundles). Only the JS API: it runs the music
symbol model (js/music/symnet.js) with the wasm files already in transformers/ (ort-wasm-simd-threaded.asyncify.*), so
the handwriting reader and the symbol reader share one runtime download. Keep its version equal to the ort inside
transformers.min.js (npm ls onnxruntime-web) and re-copy when transformers is updated.

verovio 6.4.1 (LGPL-3.0-only; COPYING.LESSER and COPYING in verovio/) — verovio/verovio-toolkit-wasm.js copied unmodified
from the npm package verovio@6.4.1 (dist/verovio-toolkit-wasm.js, published 2026-11-03; WebAssembly embedded, fonts
Leipzig etc. under the SIL OFL). sha256 682b0917fa3b1a4977ed69cc19615816c21a95a71334be261e64d0aa5fa8a584. Source:
https://github.com/rism-digital/verovio (tag version-6.4.1). Loaded on demand in js/music/vrv.worker.js and cached by
sw.js under its own cache name (VEROVIO): when updating, bump VER in js/music/vrv.js and VEROVIO in sw.js together.
Anyone may swap in their own build of the same file (LGPL relinking): the page only uses the toolkit's public API.

tiny-inflate 1.0.3 (MIT, Devon Govett; LICENSE in tiny-inflate/) — index.js from npm tiny-inflate@1.0.3 with a small
wrapper added (global tinyInflate). Opens compressed MusicXML (.mxl) in js/music/score.js.

smplr 1.2.0 (MIT, danigb; LICENSE in smplr/) — smplr/smplr-1.2.0.mjs copied unmodified from the npm package smplr@1.2.0
(dist/index.mjs, published 2026-11-06). sha256 58d9e8f312e57af146ac8e0f342cf9567d087f656cc2f14aef54997b613572ad.
Only its Sampler is used (js/aural/sound.js), with this site's own piano samples (audio/piano/, Salamander Grand Piano,
CC BY 3.0, see audio/piano/CREDITS.txt). Loaded with import() the first time the Aural page plays a note, then cached by
sw.js under its own cache name (AURAL): when updating, bump AURAL in sw.js.
