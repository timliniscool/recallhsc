@supabase/supabase-js 2.117.3 (MIT) — UMD build copied from node_modules/@supabase/supabase-js/dist/umd/supabase.js.
Loaded on demand only when cloud sync is configured in js/sync/config.js. Update with: npm i -D @supabase/supabase-js@<version> and re-copy.

onnxruntime-web 1.31.0-dev.20260914-8d85527a0 (MIT, LICENSE in ort/) — ort/ort.webgpu.min.mjs copied from
node_modules/onnxruntime-web/dist/ (the same build transformers.js 4.3.2 bundles). Only the JS API: it runs the music
symbol model (js/music/symnet.js) with the wasm files already in transformers/ (ort-wasm-simd-threaded.asyncify.*), so
the handwriting reader and the symbol reader share one runtime download. Keep its version equal to the ort inside
transformers.min.js (npm ls onnxruntime-web) and re-copy when transformers is updated.
