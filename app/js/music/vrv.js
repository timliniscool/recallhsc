/* RecallHSC Music · engraving with Verovio (www.verovio.org, LGPL-3.0; js/vendor/verovio/).
   Nothing loads with the page: the first figure that is shown starts a worker (js/music/vrv.worker.js) that loads the
   toolkit (~7.4 MB, ~2.4 MB compressed; cached by the service worker for offline use). Every engraving is cached by its
   notation and size, in memory and in Cache Storage, so a figure is engraved once per device and later shown at once,
   even before (or without) the engraver loading again.

   MusicVrv.toMEI(text)              MusicXML or MEI -> Verovio's MEI (Promise)
   MusicVrv.svg(mei, {width})        -> SVG string (Promise; cached)
   MusicVrv.meiOf(fig)               the figure's stored excerpt (fig.src) or MEI generated from its notes
   MusicVrv.show(el, fig, {width, marks, extraIds, label})
                                     engrave a figure into el. Until Verovio is ready (or if it can't load, e.g. offline
                                     before the first download) the built-in engraver (js/music/render.js) draws the
                                     checkable notes, with a note saying so. marks {'s:b:i': status} colour events.
   MusicVrv.status()                 'idle' | 'loading' | 'ready' | 'failed' */
(function(){
'use strict';
const M=self.RecallMusic;
const VER='6.4.1',REV=VER+'-r1',SVG_CACHE='recallhsc-musicsvg-1';
let worker=null,seq=0,state='idle',bootP=null;const pend=new Map();
function boot(){
  if(bootP)return bootP;
  state='loading';
  bootP=new Promise((res,rej)=>{
    try{worker=new Worker('js/music/vrv.worker.js')}catch(e){state='failed';rej(e);return}
    worker.onmessage=e=>{const m=e.data,p=pend.get(m.id);if(!p)return;pend.delete(m.id);clearTimeout(p.t);m.ok?p.res(m.out):p.rej(new Error(m.err))};
    worker.onerror=e=>{state='failed';const err=new Error('The engraver couldn’t load'+(navigator.onLine===false?' (offline: open the app once online first)':'')+'.');for(const p of pend.values()){clearTimeout(p.t);p.rej(err)}pend.clear();bootP=null;try{worker.terminate()}catch(_){}worker=null;if(e&&e.preventDefault)e.preventDefault()};
    call('version',null,null,90000).then(v=>{state='ready';res(v)},e=>{state='failed';bootP=null;rej(e)});
  });
  bootP.catch(()=>{});
  return bootP;
}
function call(op,data,opts,ms){
  return new Promise((res,rej)=>{
    if(!worker){rej(new Error('The engraver isn’t loaded.'));return}
    const id=++seq,t=setTimeout(()=>{pend.delete(id);rej(new Error('The engraver took too long.'))},ms||30000);
    pend.set(id,{res,rej,t});worker.postMessage({id,op,data,opts});
  });
}
async function run(op,data,opts,ms){await boot();return call(op,data,opts,ms)}
const toMEI=text=>run('mei',text,null,60000);

/* ---------- sizes and options ---------- */
function optsFor(width){
  const w=Math.max(280,Math.min(1600,Math.round((width||800)/40)*40));
  const scale=w>=900?40:w>=640?37:32;
  return{w,opts:{scale,pageWidth:Math.round(w*100/scale),pageHeight:60000,adjustPageHeight:true,breaks:'auto',header:'none',footer:'none',
    svgViewBox:true,svgRemoveXlink:true,svgFormatRaw:true,condense:'none',pageMarginTop:40,pageMarginBottom:40,pageMarginLeft:30,pageMarginRight:30,
    justifyVertically:false,spacingSystem:10}};
}
/* ---------- cache ---------- */
function hash(s){let a=0x811c9dc5,b=0x2f6b1a3d;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519)}return(a>>>0).toString(36)+(b>>>0).toString(36)+s.length.toString(36)}
const mem=new Map();
const memPut=(k,v)=>{mem.set(k,v);if(mem.size>40)mem.delete(mem.keys().next().value)};
const cacheReq=k=>new Request(new URL('vrv-svg/'+k,location.href).href);
async function cacheGet(k){try{if(!self.caches)return null;const c=await caches.open(SVG_CACHE);const r=await c.match(cacheReq(k));return r?await r.text():null}catch(_){return null}}
async function cachePut(k,v){try{if(!self.caches)return;const c=await caches.open(SVG_CACHE);await c.put(cacheReq(k),new Response(v,{headers:{'content-type':'image/svg+xml'}}));
  const ks=await c.keys();if(ks.length>80)for(const r of ks.slice(0,ks.length-80))await c.delete(r)}catch(_){}}
function keyOf(mei,width){const o=optsFor(width);return{key:hash(REV+'|'+o.w+'|'+mei),o}}
// the cached SVG if there is one (memory, then Cache Storage), without loading the engraver
async function cached(mei,width){const {key}=keyOf(mei,width);if(mem.has(key))return mem.get(key);const v=await cacheGet(key);if(v)memPut(key,v);return v}
async function svg(mei,o){
  o=o||{};const {key,o:op}=keyOf(mei,o.width);
  if(mem.has(key))return mem.get(key);
  const c=await cacheGet(key);if(c){memPut(key,c);return c}
  let out=await run('svg',mei,op.opts,40000);
  out=out.replace(/^<\?xml[^>]*>\s*/,'');
  memPut(key,out);cachePut(key,out);
  return out;
}
const meiOf=fig=>fig.src&&fig.src.data?fig.src.data:M.toMEI(fig);

/* ---------- showing a figure ---------- */
let uid=0;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function marksCss(fig,cls,marks,extraIds){
  const rules=[];
  if(marks)for(const [k,st] of Object.entries(marks)){if(st==='ok'&&!marks._showOk)continue;const [s,b,i]=k.split(':').map(Number);const col=M.COL[st];if(!col)continue;
    for(const id of M.evIds(fig,s,b,i))if(/^[A-Za-z0-9_.-]+$/.test(id))rules.push(`.${cls} [id="${id}"]{color:${col}}`)}
  if(extraIds)for(const id of extraIds)if(/^[A-Za-z0-9_.-]+$/.test(id))rules.push(`.${cls} [id="${id}"]{color:#2563eb}`);
  return rules.length?`<style>${rules.join('')}</style>`:'';
}
function finish(el,fig,s,o,cls){
  const label=esc(o.label||'Engraved figure');
  s=s.replace(/<svg\b/,`<svg role="img" aria-label="${label}"`);
  el.innerHTML=marksCss(fig,cls,o.marks,o.extraIds)+s;
  el.classList.remove('vrv-loading','vrv-fallback');el.classList.add('vrv-ok');
  // keep the drawn size close to the size it was laid out for (no huge staves on wide screens)
  const root=el.querySelector('svg');if(root){root.removeAttribute('width');root.removeAttribute('height')}
}
function fallback(el,fig,o,why){
  const r=M.render(fig,{sp:o.sp||10,maxW:Math.max(280,(o.width||800)-10),marks:o.marks,exprMarks:o.exprMarks,label:o.label||'Figure'});
  el.innerHTML=r.svg+(why?`<p class="vrv-note">${esc(why)}</p>`:'');
}
async function show(el,fig,o){
  o=o||{};const cls='vrvk'+(++uid);el.classList.add('vrv',cls);el._vrvFig=fig;
  const width=o.width||Math.max(280,el.clientWidth||(el.parentNode&&el.parentNode.clientWidth)||800);o.width=width;
  let mei;try{mei=meiOf(fig)}catch(e){fallback(el,fig,o,'');return'fallback'}
  const hit=await cached(mei,width);
  if(hit){finish(el,fig,hit,o,cls);return'ready'}
  // until the engraver is ready: the built-in engraving of the checkable notes
  el.classList.add('vrv-loading');fallback(el,fig,o,fig.src?'Loading the full engraving…':'');
  try{const s=await svg(mei,{width});if(el._vrvFig!==fig)return'stale';finish(el,fig,s,o,cls);return'ready'}
  catch(e){if(el._vrvFig!==fig)return'stale';el.classList.remove('vrv-loading');el.classList.add('vrv-fallback');
    fallback(el,fig,o,fig.src?'Simplified engraving: only the auto-checked notes are drawn. '+(e.message||'')+' The full engraving appears once the engraver has loaded (go online once).':'');return'fallback'}
}
// warm up the worker (e.g. when a figure editor opens) without waiting
const warm=()=>{boot().catch(()=>{})};
self.MusicVrv={toMEI,svg,cached,meiOf,show,warm,ready:boot,status:()=>state,optsFor,version:VER,_hash:hash};
})();
