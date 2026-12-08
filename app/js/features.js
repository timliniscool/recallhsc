/* RecallHSC · what loads at startup, and what waits. Runs where the optional scripts used to be listed.
   Loaded now (in order, before anything is shown), only when it's in use on this device:
     handwriting   when it's on (chosen, or the tablet default)
     cloud sync    when this device has signed in or synced before, or is coming back from a sign-in link
     arcade mode   when it's on
   Otherwise each waits: handwriting and the effects load once the page is idle; cloud sync when Settings opens; arcade
   mode when it's switched on; the music add-on's parts (js/music/addon.js loads them) when one of its views or a figure is used.
   Fonts: the stylesheet loads without holding up the first paint (system fonts until they arrive). */
(function(){
'use strict';
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const UA=navigator.userAgent;
const TOUCHDEV=/iPad|iPhone|iPod|Android/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1)||!matchMedia('(hover:hover) and (pointer:fine)').matches;
const now=src=>document.write('<script src="'+src+'"><\/script>'); // parser-inserted: runs here, in order, before first paint

/* ---------- handwriting ---------- */
const HW='js/handwriting/handwriting.js';
const tabletish=/iPad|Android/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1)||get('essayRecall2.penSeen')==='1'||
  (navigator.maxTouchPoints>0&&matchMedia('(pointer: coarse)').matches);
const hwChoice=get('essayRecall2.hw');
if(hwChoice==='1'||(hwChoice!=='0'&&tabletish))now(HW);
const later=[]; // loaded together once the page is idle (below)
if(!(hwChoice==='1'||(hwChoice!=='0'&&tabletish)))later.push(()=>lazyScript(HW));

/* ---------- cloud sync ---------- */
const SYNC=['js/sync/conflict.js','js/sync/sync.js'];
const syncUsed=()=>{const c=get('essayRecall2.cloud');if(c&&c!=='null'&&c!=='{}')return true;if(get('essayRecall2.auth'))return true;
  try{for(let i=0;i<localStorage.length;i++)if(/^sb-.*-auth-token$/.test(localStorage.key(i)))return true}catch(_){}
  try{if(sessionStorage.getItem('essayRecall2.syPending'))return true}catch(_){} // waiting for an emailed sign-in code
  return /[?&#](code|access_token|token_hash)=/.test(location.search+location.hash)};
if(syncUsed())SYNC.forEach(now);
self.loadSync=()=>lazyScript(SYNC).then(()=>{if(self.RecallSyncUI)RecallSyncUI.render()});
if(typeof self.openSettings==='function'){const open0=self.openSettings;
  self.openSettings=function(){const r=open0.apply(this,arguments);if(!self.RecallSyncUI)loadSync().catch(()=>{});return r}}

/* ---------- tablet mode ---------- */
// on by default on tablets and phones (js/app.js bareOn): no Don and no extra effects, not even loaded
let set={};try{set=JSON.parse(get('essayRecall2.settings')||'{}')||{}}catch(_){}
const TABLET=/iPad|iPhone|iPod|Android/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1);
const BARE=set.bare===true||(set.bare!==false&&TABLET);

/* ---------- effects ---------- */
// extras for computers (js/fx2.js); liquid glass, haptics and hyperspeed (js/fx3.js); the High-graphics page effects (js/fx4.js)
if(!BARE)later.push(()=>lazyScript(TOUCHDEV?['js/fx3.js']:['js/fx2.js','js/fx3.js']).then(()=>self.loadFx4&&loadFx4()));
self.loadFx4=()=>{if(document.body.classList.contains('gfx-high')&&!document.body.classList.contains('reduce'))return lazyScript('js/fx4.js').catch(()=>{});return Promise.resolve()};

/* ---------- Don the falcon ---------- */
const pet=document.getElementById('pet');
if(pet)pet.style.visibility='hidden'; // an empty box until Don's script is here
if(!BARE)later.push(()=>lazyScript('js/pet.js').finally(()=>{if(pet)pet.style.visibility=''}));

// self.__idleLoaded: everything above that waits for idle is here (the browser tests wait for it)
whenIdle(()=>Promise.all(later.map(f=>f().catch(()=>{})))
  .then(()=>{self.__idleLoaded=true;document.dispatchEvent(new Event('recall:idle-loaded'))}));

/* ---------- fonts ---------- */
// index.html loads the font stylesheet as media="print" (not render-blocking); it applies once it's here
const f=document.getElementById('fontCss');
if(f){const on=()=>{f.media='all'};if(f.sheet)on();else f.addEventListener('load',on,{once:true})}
})();
