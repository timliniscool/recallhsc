/* RecallHSC service worker.
   Caching strategy
   - App shell (HTML, JS, icons, images, manifest, booklet data): precached as one versioned set and served
     cache-first. A new deploy changes ASSET_HASH below (stamped by `npm run stamp`), the browser sees a new
     sw.js, installs the new set alongside the old one, and waits. The page shows "An update is available";
     nothing reloads until the student taps Update. Old and new files are never mixed.
   - Google Fonts: stylesheet stale-while-revalidate, font files cache-first (open-licence fonts).
   - Handwriting model: the music site (/recallhsc/music/) has no copy of its own; it uses the main site's model at
     ../models/ (/recallhsc/models/), cache-first from the same cache name as the main site (MODEL below), so the
     ~107 MB download is shared. That path is outside this worker's scope, but it still sees every request its pages
     and workers make.
   - Music symbol model (js/music/model/, ~1 MB): this site's own, fetched only after the first handwritten Check, then
     served cache-first from its own cache (MUSICSYM below), kept across app updates and replaced only when the model
     changes. Its runtime (js/vendor/ort/ + the wasm in js/vendor/transformers/) is cached with the shell when first used.
   - Verovio, the music engraver (js/vendor/verovio/, ~7.4 MB, ~2.4 MB compressed): not precached; fetched the first
     time a figure is engraved, then served cache-first from its own cache (VEROVIO below), kept across app updates and
     replaced only when the vendored version changes. Engraved figures are cached by the page (recallhsc-musicsvg-…).
   - Aural (js/aural/): the page's scripts are in the shell. Its piano (audio/piano/, ~490 KB of Salamander Grand Piano
     samples) and the sampler library (js/vendor/smplr/, ~170 KB) are not precached: fetched the first time something
     plays, then served cache-first from their own cache (AURAL below), kept across app updates. The dictation
     library's recordings (audio/dictation/) are not handled by this worker at all: they always stream from the network.
   - Everything else (including any cloud-sync / Supabase requests): not intercepted, never cached.
   Scope: only requests under this worker's own directory (/recallhsc/ on GitHub Pages). */
'use strict';
const VERSION='2.0.0';
const ASSET_HASH='7274e549fbf6';
// main (/recallhsc/) and beta (/recallhsc/beta/) share one origin and so one Cache Storage: each site's shell cache is
// named after its own scope, so updating one never deletes the other's offline copy
const SITE=new URL(self.registration.scope).pathname.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'root';
const SHELL='recallhsc-shell-'+SITE+'@'+VERSION+'-'+ASSET_HASH; // '@' ends the site name, so 'recallhsc@' never matches 'recallhsc-beta@'
const FONTS='recallhsc-fonts-v1';
// the handwriting reader's model (~107 MB, models/): its own cache, kept across app updates and replaced only when
// the model changes. Bump this together with MODEL_VERSION in js/handwriting/handwriting.js.
// the beta's own model cache (same files, same name as the beta's worker uses), so the 107 MB model is stored once and
// neither worker deletes it. Keep in step with MODEL in the beta's sw.js.
const MODEL='recallhsc-model-recallhsc@r8'; // the main site's model cache (same files, at ../models/ from /recallhsc/music/)
const MODELS_PATH=new URL('../models/',self.registration.scope).pathname; // the parent site's models/
// the music symbol classifier (js/music/model/). Not 'recallhsc-model-…': the main and beta workers delete every
// model cache but their own by that prefix. Bump with MODEL_REV in js/music/symnet.js.
const MUSICSYM='recallhsc-musicsym-s5';
const MUSICSYM_PATH=new URL('js/music/model/',self.registration.scope).pathname;
// Verovio (js/vendor/verovio/): its own cache, named after the vendored version. Bump with VER in js/music/vrv.js.
const VEROVIO='recallhsc-verovio-6.4.1';
const VEROVIO_PATH=new URL('js/vendor/verovio/',self.registration.scope).pathname;
// the dictation library's recordings (audio/dictation/, ~270 MB in all): never cached, never intercepted. They stream
// from the network each time (the student chose not to store them offline); the page says when it needs internet.
const DICTATION_PATH=new URL('audio/dictation/',self.registration.scope).pathname;
// the Aural page's piano samples and sampler (js/vendor/smplr/, audio/): bump when either changes
const AURAL='recallhsc-aural-1';
const AURAL_PATHS=['js/vendor/smplr/','audio/piano/','audio/ensemble/'].map(p=>new URL(p,self.registration.scope).pathname);
const PRECACHE=[
  './','index.html','manifest.webmanifest',
  'js/engine/text.js','js/engine/chunker.js','js/engine/parser.js','js/engine/marking.js','js/engine/policies.js','js/engine/recall.js',
  'js/workers/worker-manager.js','js/workers/compute.worker.js',
  'css/app.css','css/views.css','css/arcade.css','css/music.css','css/fonts/recall-notation.woff2','css/fonts/OFL.txt',
  'js/theme-boot.js','js/intro.js','js/app.js','js/pet.js','js/game.js','js/shell.js','js/viewport.js','js/boot.js','js/a11y/dialogs.js','js/pwa/pwa.js','js/analytics.js','js/beta-invite.js','js/feedback.js','js/toolkit.js','js/toolkit.vault.json','js/handwriting/handwriting.js','js/handwriting/hw.worker.js','privacy.html','js/sync/config.js','js/sync/conflict.js','js/sync/sync.js',
  'js/music/figure.js','js/music/render.js','js/music/match.js','js/music/editor.js','js/music/musicxml.js','js/music/recog.js','js/music/symnet.js','js/music/bardec.js','js/music/pad.js','js/music/music-app.js','js/music/calib.js',
  'js/music/ensemble.js','js/music/piecemap.js','js/music/guide.js','js/music/guide-journey.json','js/music/guide-docs.json','js/music/guide-scores.json',
  'js/music/score.js','js/music/vrv.js','js/music/vrv.worker.js','js/vendor/tiny-inflate/tiny-inflate.js',
  'css/aural.css','js/aural/melody.js','js/aural/notation.js','js/aural/sheet.js','js/aural/sound.js','js/aural/aural.js','js/aural/library.json',
  
  'icons/icon.svg','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png','icons/favicon-32.png',
  'img/adapt-5.png','img/adapt-6.png',
];
const FONT_CSS='https://fonts.googleapis.com/';
const FONT_FILES='https://fonts.gstatic.com/';

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(SHELL);
    // cache:'reload' bypasses the HTTP cache so a new version never precaches stale files
    await c.addAll(PRECACHE.map(u=>new Request(u,{cache:'reload'})));
    // music trial: take over straight away, so one reload always gives the newest version (exam this week)
    self.skipWaiting();
  })());
  // no skipWaiting here: the page decides when to switch. Right after it opens it switches straight away;
  // once the student is using it, it offers an Update button instead (see js/pwa/pwa.js)
});

self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    // remove only this site's old shells (and the unscoped shell names used before sites were separated);
    // the other site's shell and other caches on the origin are left alone
    for(const k of await caches.keys())if((((k.startsWith('recallhsc-shell-'+SITE+'@')&&k!==SHELL)||/^recallhsc-shell-\d/.test(k)))||/^recallhsc-model-r\d/.test(k)||(k.startsWith('recallhsc-musicsym-')&&k!==MUSICSYM)||(k.startsWith('recallhsc-verovio-')&&k!==VEROVIO)||(k.startsWith('recallhsc-aural-')&&k!==AURAL))await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message',e=>{
  if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();
  if(e.data&&e.data.type==='VERSION')e.source&&e.source.postMessage({type:'VERSION',version:VERSION,hash:ASSET_HASH});
});

const scope=new URL(self.registration.scope);
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.href.startsWith(FONT_CSS)){e.respondWith(staleWhileRevalidate(req,FONTS));return}
  if(url.href.startsWith(FONT_FILES)){e.respondWith(cacheFirst(req,FONTS));return}
  if(url.origin===scope.origin&&url.pathname.startsWith(MODELS_PATH)){e.respondWith(cacheFirst(req,MODEL));return} // shared handwriting model
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return; // outside our scope: browser handles it
  if(url.pathname.startsWith(MUSICSYM_PATH)){e.respondWith(cacheFirst(req,MUSICSYM));return} // music symbol model
  if(url.pathname.startsWith(VEROVIO_PATH)){e.respondWith(cacheFirst(req,VEROVIO));return} // music engraver
  if(url.pathname.startsWith(DICTATION_PATH))return; // dictation recordings: straight to the network
  if(AURAL_PATHS.some(p=>url.pathname.startsWith(p))){e.respondWith(cacheFirst(req,AURAL));return} // aural piano + sampler
  // the beta site has its own service worker and files: /recallhsc/beta and /recallhsc/beta/… go to the network
  // (without the slash, GitHub Pages redirects to /beta/)
  if(url.pathname===scope.pathname+'beta'||url.pathname.startsWith(scope.pathname+'beta/'))return;
  if(req.mode==='navigate'){e.respondWith(navigate(req));return}
  e.respondWith(shell(req));
});

async function navigate(req){
  const c=await caches.open(SHELL);
  // other pages (e.g. privacy.html) are served as themselves; everything else is the app
  const path=new URL(req.url).pathname;
  if(path.endsWith('.html')&&!path.endsWith('/index.html')){
    const page=await c.match(req,{ignoreSearch:true});if(page)return page;
    try{return await fetch(req)}catch(err){}
  }
  const hit=await c.match('index.html');
  if(hit)return hit;                       // installed: same version as the cached scripts
  try{return await fetch(req)}catch(err){return new Response('<h1>Offline</h1><p>Open RecallHSC once while online so it can be saved for offline use.</p>',{status:503,headers:{'content-type':'text/html; charset=utf-8'}})}
}
async function shell(req){
  const c=await caches.open(SHELL);
  const hit=await c.match(req,{ignoreSearch:true});
  if(hit)return hit;
  try{
    const res=await fetch(req);
    // only same-origin, successful, basic responses are added (e.g. a file missing from PRECACHE)
    if(res.ok&&res.type==='basic')c.put(req,res.clone());
    return res;
  }catch(err){return new Response('',{status:504,statusText:'offline'})}
}
async function cacheFirst(req,name){
  const c=await caches.open(name);const hit=await c.match(req);if(hit)return hit;
  try{const res=await fetch(req);if(res.ok||res.type==='opaque')c.put(req,res.clone());return res}catch(err){return new Response('',{status:504})}
}
async function staleWhileRevalidate(req,name){
  const c=await caches.open(name);const hit=await c.match(req);
  const net=fetch(req).then(res=>{if(res.ok)c.put(req,res.clone());return res}).catch(()=>null);
  return hit||(await net)||new Response('',{status:504});
}
