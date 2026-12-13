/* RecallHSC service worker.
   Caching strategy
   - App shell (HTML, JS, icons, images, manifest, booklet data): precached as one versioned set and served
     cache-first. A new deploy changes ASSET_HASH below (stamped by `npm run stamp`), the browser sees a new
     sw.js, installs the new set alongside the old one, and waits. The page shows "An update is available";
     nothing reloads until the student taps Update. Old and new files are never mixed.
   - Google Fonts: stylesheet stale-while-revalidate, font files cache-first (open-licence fonts).
   - Handwriting model (models/) and its runtime (js/vendor/transformers/: ONNX Runtime's .wasm and .mjs loaders,
     Transformers.js): never precached. Cache-first, on first use only, in their own cache that survives app updates
     (named by model version), so a new app version never downloads them again.
   - The HSC Music add-on (off unless switched on in Settings): none of its files are precached. Its scripts, styles
     and guide data load on demand and are kept in the shell cache the first time (shell() below). Its heavy parts get
     their own caches that survive app updates, filled on first use: the music symbol model (js/music/model/, MUSICSYM),
     the Verovio engraver (js/vendor/verovio/, ~7.4 MB, VEROVIO), and the Aural piano and ensemble samples with their
     sampler (audio/piano/, audio/ensemble/, js/vendor/smplr/, AURAL). The dictation recordings (audio/dictation/,
     ~270 MB) are never cached or intercepted: they always stream from the network.
   - Everything else (including any cloud-sync / Supabase requests): not intercepted, never cached.
   Scope: only requests under this worker's own directory (/recallhsc/ on GitHub Pages). */
'use strict';
const VERSION='2.0.0';
const ASSET_HASH='9d981d641776';
// main (/recallhsc/) and beta (/recallhsc/beta/) share one origin and so one Cache Storage: each site's shell cache is
// named after its own scope, so updating one never deletes the other's offline copy
const SITE=new URL(self.registration.scope).pathname.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'root';
const SHELL='recallhsc-shell-'+SITE+'@'+VERSION+'-'+ASSET_HASH; // '@' ends the site name, so 'recallhsc@' never matches 'recallhsc-beta@'
const FONTS='recallhsc-fonts-v1';
// the handwriting reader's model (~107 MB, models/) and runtime (js/vendor/transformers/, ~70 MB of .wasm): their own
// cache, kept across app updates and replaced only when it's renamed. Bump this together with MODEL_VERSION in
// js/handwriting/handwriting.js, and ALSO whenever anything in js/vendor/transformers/ changes.
const MODEL='recallhsc-model-'+SITE+'@r8'; // per site, like the shell: one site's update never deletes another's model
// the music add-on's runtime caches (see above). Not 'recallhsc-model-…': model caches are pruned by that prefix.
// MUSICSYM: bump with MODEL_REV in js/music/symnet.js. VEROVIO: bump with VER in js/music/vrv.js. AURAL: bump when the
// samples or the sampler change.
const MUSICSYM='recallhsc-musicsym-s5';
const VEROVIO='recallhsc-verovio-6.4.1';
const AURAL='recallhsc-aural-1';
const MATHS='recallhsc-maths-1'; // the Maths question banks and figures: served from here, refreshed in the background
const PRECACHE=[
  './','index.html','manifest.webmanifest',
  'js/engine/text.js','js/engine/chunker.js','js/engine/parser.js','js/engine/marking.js','js/engine/policies.js','js/engine/recall.js',
  'js/workers/worker-manager.js','js/workers/compute.worker.js',
  'css/app.css','css/views.css','css/arcade.css',
  'js/theme-boot.js','js/intro.js','js/addon-load.js','js/music/addon.js','js/maths/addon.js','js/app.js','js/lazy.js','js/features.js','js/fx4.js','js/pet.js','js/game.js','js/shell.js','js/fx.js','js/fx2.js','js/fx3.js','js/viewport.js','js/boot.js','js/a11y/dialogs.js','js/pwa/pwa.js','js/analytics.js','js/feedback.js','js/toolkit.js','js/toolkit.vault.json','js/handwriting/handwriting.js','js/handwriting/hw.worker.js','privacy.html','js/sync/config.js','js/sync/conflict.js','js/sync/sync.js',
  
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
  })());
  // no skipWaiting here: the page decides when to switch. Right after it opens it switches straight away;
  // once the student is using it, it offers an Update button instead (see js/pwa/pwa.js)
});

self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    // remove only this site's old shells (and the unscoped shell names used before sites were separated);
    // the other site's shell and other caches on the origin are left alone
    for(const k of await caches.keys())if((((k.startsWith('recallhsc-shell-'+SITE+'@')&&k!==SHELL)||/^recallhsc-shell-\d/.test(k)))||(k.startsWith('recallhsc-model-'+SITE+'@')&&k!==MODEL)||/^recallhsc-model-r\d/.test(k)||
      (k.startsWith('recallhsc-musicsym-')&&k!==MUSICSYM)||(k.startsWith('recallhsc-verovio-')&&k!==VEROVIO)||(k.startsWith('recallhsc-aural-')&&k!==AURAL))await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message',e=>{
  if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();
  if(e.data&&e.data.type==='VERSION')e.source&&e.source.postMessage({type:'VERSION',version:VERSION,hash:ASSET_HASH});
});

const scope=new URL(self.registration.scope);
// the beta and the classic design load the main site's handwriting model and runtime (see hw.worker.js): cache-first
// here too, in this site's own model cache, so handwriting keeps working offline
const SHARED_ROOT=/\/(beta|legacy)\/$/.test(scope.pathname)?new URL('../',scope).pathname:scope.pathname;
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.href.startsWith(FONT_CSS)){e.respondWith(staleWhileRevalidate(req,FONTS));return}
  if(url.href.startsWith(FONT_FILES)){e.respondWith(cacheFirst(req,FONTS));return}
  if(SHARED_ROOT!==scope.pathname&&url.origin===scope.origin&&(url.pathname.startsWith(SHARED_ROOT+'models/')||url.pathname.startsWith(SHARED_ROOT+'js/vendor/transformers/'))){e.respondWith(cacheFirst(req,MODEL));return}
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return; // outside our scope: browser handles it
  // the beta site has its own service worker and files: /recallhsc/beta and /recallhsc/beta/… go to the network
  // (without the slash, GitHub Pages redirects to /beta/)
  if(url.pathname===scope.pathname+'beta'||url.pathname.startsWith(scope.pathname+'beta/'))return;
  // the classic design (/recallhsc/legacy/) has its own service worker and files too
  if(url.pathname===scope.pathname+'legacy'||url.pathname.startsWith(scope.pathname+'legacy/'))return;
  // /music/ (the old music site, now a redirect to ?music=1) has its own small worker
  if(url.pathname===scope.pathname+'music'||url.pathname.startsWith(scope.pathname+'music/'))return;
  if(url.pathname.startsWith(scope.pathname+'models/')||url.pathname.startsWith(scope.pathname+'js/vendor/transformers/')){e.respondWith(cacheFirst(req,MODEL));return}
  // the music add-on's heavy files: their own caches; the dictation recordings always come from the network
  const rel=url.pathname.slice(scope.pathname.length);
  if(rel.startsWith('audio/dictation/'))return;
  if(rel.startsWith('js/music/model/')){e.respondWith(cacheFirst(req,MUSICSYM));return}
  if(rel.startsWith('js/vendor/verovio/')){e.respondWith(cacheFirst(req,VEROVIO));return}
  if(rel.startsWith('js/vendor/smplr/')||rel.startsWith('audio/piano/')||rel.startsWith('audio/ensemble/')){e.respondWith(cacheFirst(req,AURAL));return}
  if(rel.startsWith('maths/')){e.respondWith(staleWhileRevalidate(req,MATHS));return} // a rebuilt bank shows up on the next visit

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
