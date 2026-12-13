/* RecallHSC · the HSC Music add-on: the Music HSC guide, Aural (sight-singing and dictation), notated figures in essays
   and the music handwriting reader. Off unless switched on in Settings › App (stored as essayRecall2.music = '1'), or by
   opening the site with ?music=1 (where the old music site, /recallhsc/music/, now sends its students).
   This file is the only part that always loads: it runs before app.js (so a stored view or essay list is right from the
   start) and only reads storage until it's on. Everything else loads with lazyScript/lazyStyle (js/lazy.js) when used:
     figures   an essay with [[fig:…]] in it, the essay editors, the figures-only drill, Train the reader
     guide     the Music HSC guide view (mguide)
     aural     the Aural view (aural)
   Turning it on the first time copies the music site's saved work (essayRecall2m.*) into this site: see migrate(). */
(function(){
'use strict';
const P='essayRecall2.',OLD='essayRecall2m.',KEY=P+'music',DONE=P+'musicMigrated';
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(_){return false}};
const json=k=>{try{return JSON.parse(get(k))}catch(_){return null}};
// on: switched on in Settings, or for this visit only (a link straight to one of its pages; Settings stay as they are)
let visiting=false;
const on=()=>visiting||get(KEY)==='1';
function visit(){if(on())return;visiting=true;show()}

/* ---------- the music site's saved work -> this site (once; the essayRecall2m.* keys are never deleted) ----------
   Essays merge by id: a music essay whose id is new is added; the same id with the same text is already here; the same
   id with different text is added under a new id (its progress moves with it). Progress (state.*), figures, per-figure
   hints, the figure answer mode and step-by-step choice, and Aural's keys are copied where this site has none yet.
   Settings: only the music-only ones (the figure hint; the guide document open). */
function migrate(){
  let n=0,keys=[];try{for(let i=0;i<localStorage.length;i++)keys.push(localStorage.key(i))}catch(_){return 0}
  if(!keys.some(k=>k&&k.startsWith(OLD))){put(DONE,JSON.stringify({at:Date.now(),essays:0}));return 0}
  const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
  const lib=Array.isArray(json(P+'lib'))?json(P+'lib'):[],ids=new Set(lib.map(e=>e&&e.id)),moved={};
  for(const e of Array.isArray(json(OLD+'lib'))?json(OLD+'lib'):[]){
    if(!e||typeof e.id!=='string'||typeof e.text!=='string')continue;
    const same=lib.find(x=>x&&x.id===e.id);
    if(same&&norm(same.text)===norm(e.text))continue;
    if(!same&&lib.some(x=>x&&norm(x.text)===norm(e.text)))continue; // the same essay under another id
    let id=e.id;
    if(same){let k=1;do id=(e.id.slice(0,36)+'-m'+(k>1?k:'')).slice(0,40);while(ids.has(id)&&++k<99);moved[e.id]=id}
    lib.push(Object.assign({},e,{id}));ids.add(id);n++;
  }
  if(n&&!put(P+'lib',JSON.stringify(lib)))return -1;
  for(const k of keys){
    if(!k||!k.startsWith(OLD))continue;
    const r=k.slice(OLD.length);let to=r;
    if(r.startsWith('state.')){const id=r.slice(6);if(moved[id])to='state.'+moved[id]}
    else if(!/^(figMode|figLearn|aural\..*)$/.test(r))continue;
    if(get(P+to)==null)put(P+to,get(k));
  }
  for(const r of ['figs','figHints']){const a=json(OLD+r);if(a&&typeof a==='object')put(P+r,JSON.stringify(Object.assign({},a,json(P+r)||{})))}
  const os=json(OLD+'settings')||{},ms=json(P+'settings');
  if(['b','c'].includes(os.figHint)&&ms&&(!ms.figHint||ms.figHint==='a')){ms.figHint=os.figHint;put(P+'settings',JSON.stringify(ms))}
  else if(['b','c'].includes(os.figHint)&&!ms)put(P+'settings',JSON.stringify({figHint:os.figHint}));
  if(typeof os.gsec==='string'&&get(P+'mgsec')==null)put(P+'mgsec',JSON.stringify(os.gsec));
  put(DONE,JSON.stringify({at:Date.now(),essays:n}));
  return n;
}
if(/[?&]music=1(&|$)/.test(location.search)){put(KEY,'1');
  try{const u=new URL(location.href);u.searchParams.delete('music');history.replaceState(history.state,'',u.pathname+u.search+u.hash)}catch(_){}}
if(on()&&!get(DONE))migrate();

/* ---------- loading the add-on's parts ---------- */
const $=id=>document.getElementById(id);
const CORE=['figure','render','match','editor','musicxml','../vendor/tiny-inflate/tiny-inflate','score','vrv','recog','symnet','bardec','pad'].map(f=>'js/music/'+f+'.js');
const css=()=>lazyStyle('css/music.css');
const core=()=>Promise.all([css(),lazyScript(CORE)]);
let figP=null;
function figures(){
  return figP||(figP=core().then(()=>{upgrade('upText');upgrade('mgText');rows(true);
    const ck=$('btnCheck');if(ck&&!$('frecFoot'))ck.insertAdjacentHTML('beforebegin','<div class="frec-foot" id="frecFoot" role="toolbar" aria-label="Figure actions"></div>');
    return lazyScript(['js/music/music-app.js','js/music/calib.js'])}).then(()=>{if(typeof ACTIVE!=='undefined')MusicAddon.essay(essayText(ACTIVE)||'')}).catch(e=>{figP=null;throw e}));
}
const guide=()=>core().then(()=>lazyScript(['js/music/ensemble.js','js/music/piecemap.js','js/music/guide.js']));
const aural=()=>Promise.all([core(),lazyStyle('css/aural.css')]).then(()=>lazyScript(['js/aural/melody.js','js/aural/notation.js','js/aural/sheet.js','js/aural/sound.js','js/aural/aural.js']));
const fail=e=>{if(self.toast)toast(e&&e.message||'Couldn’t load the music add-on (offline?)')};
/* everything its pages need, fetched the moment the add-on is switched on (js/addon-load.js), so the guide, Aural and
   the figure editor open at once: code, styles, the guide's data and the handwriting model (same URLs the parts use) */
const PRE=['css/music.css','css/aural.css',...CORE,'js/music/music-app.js','js/music/calib.js','js/music/ensemble.js','js/music/piecemap.js','js/music/guide.js',
  'js/aural/melody.js','js/aural/notation.js','js/aural/sheet.js','js/aural/sound.js','js/aural/aural.js','js/aural/library.json',
  'js/music/guide-docs.json','js/music/guide-journey.json','js/music/guide-scores.json',
  'js/music/model/music-symbols.onnx','js/music/model/labels.json','js/music/model/grouping.json','js/music/model/bardec.json?v=b1'];
function preload(){
  if(!self.AddonLoad)return;
  AddonLoad.start('music',{label:'Music',files:PRE});
  const sw=$('sMusic'),row=sw&&sw.closest('.set');AddonLoad.attach('music',row&&(row.querySelector('.sl')||row),'row');
}
const waitPre=()=>self.AddonLoad?AddonLoad.wait('music'):Promise.resolve();

// the essay boxes become the figure-chip editor (js/music/music-app.js): a div with the textarea's id. Its .value works
// like the textarea's (music-app.js redefines it), and its input events reach app.js's listeners on the old box.
function upgrade(id){
  const t=$(id);if(!t||t.tagName!=='TEXTAREA')return;
  const d=document.createElement('div');d.id=id;d.className='figed';d.setAttribute('role','textbox');d.setAttribute('aria-multiline','true');
  d.setAttribute('aria-label',t.getAttribute('aria-label')||'Essay text');if(t.placeholder)d.dataset.placeholder=t.placeholder;
  d.textContent=t.value;Object.defineProperty(d,'value',{configurable:true,get(){return d.textContent},set(v){d.textContent=v||''}});
  d.addEventListener('input',()=>t.dispatchEvent(new Event('input')));
  t.replaceWith(d);
}

/* ---------- what shows while it's on ---------- */
const NAV=[['mguide','Music HSC guide'],['aural','Aural']];
function rows(learn){
  const hints=$('sgHints');if(!hints)return;
  if(!$('sFigHint'))hints.insertAdjacentHTML('beforeend','<div class="set stack music-row"><span class="sl"><span class="st" id="lblFigHint">Figures: what’s given</span><small>When you write a figure from memory. Each figure can change it too</small></span><div class="seg seg3 sfig3" id="sFigHint" role="radiogroup" aria-labelledby="lblFigHint"><button type="button" data-v="a" role="radio" data-d="The staves, clefs, key and time signatures are given; you write the notes.">Staves + clefs</button><button type="button" data-v="b" role="radio" data-d="Just the stave lines: you add the clefs, signatures and notes.">Lines only</button><button type="button" data-v="c" role="radio" data-d="A blank space: you write the whole figure, staves and all.">Blank</button></div></div>');
  if(learn&&!$('sFigLearn'))hints.insertAdjacentHTML('beforeend','<div class="set stack music-row" id="sFigLearn"><span class="sl"><span class="st" id="lblFigLearn">Figures: learn step by step</span><small>A new figure is built up layer by layer, in the order below, a chunk at a time (beat 1, then beats 1–2…), then written whole</small></span><div class="seg sopt2" role="radiogroup" aria-labelledby="lblFigLearn"><button type="button" data-on="1" role="radio">Step by step</button><button type="button" data-on="0" role="radio">Whole figure only</button></div><div class="flset-row"><span class="flset-l" id="lblFigChunk">Chunk</span><div class="seg seg3" role="radiogroup" aria-labelledby="lblFigChunk"><button type="button" data-chunk="1" role="radio">1 beat</button><button type="button" data-chunk="2" role="radio">2 beats</button><button type="button" data-chunk="bar" role="radio">1 bar</button></div></div><div class="flset-row"><span class="flset-l">Order</span><ol class="flset-order" id="sFigOrder"></ol><button type="button" class="btn small" id="sFigOrderReset">Default order</button></div></div>');
  const fh=$('sFigHint');if(fh&&!fh.onclick){
    const paint=()=>fh.querySelectorAll('button').forEach(b=>{const v=typeof SET!=='undefined'?SET.figHint:'a',x=b.dataset.v===v;b.classList.toggle('on',x);b.setAttribute('aria-checked',String(x))});
    fh.onclick=e=>{const b=e.target.closest('button');if(!b)return;SET.figHint=b.dataset.v;saveSettings();paint()};fh._paint=paint;paint()}
}
function show(){
  const pages=document.querySelector('.side-pages'),g=pages&&pages.querySelector('[data-view="guide"]');
  if(g&&!pages.querySelector('[data-view="mguide"]'))for(const[v,l]of NAV.slice().reverse()){
    const b=document.createElement('button');b.className='nav tab music-nav';b.type='button';b.dataset.view=v;b.innerHTML='<span class="nl">'+l+'</span>';
    b.addEventListener('click',()=>setView(v));g.after(b)}
  const m=$('moreMenu'),gi=$('mGameItem');
  if(m&&gi&&!$('mFigDrill')){gi.insertAdjacentHTML('afterend','<button class="mitem mem-item music-item" data-more="figdrill" id="mFigDrill"><span>Figures only (drill)</span></button><button class="mitem music-item" id="mCalib" type="button">Train the reader on my writing</button>');
    const c=$('mCalib');c._cal=1;c.addEventListener('click',e=>{e.stopPropagation();m.hidden=true;calib()})}
  rows(false);
  if(self.Shell)Shell.sync();
}
function hide(){
  document.querySelectorAll('.music-nav,.music-item,.music-row').forEach(n=>n.remove());
  document.body.classList.remove('music-on');
}
const calib=()=>figures().then(()=>MusicCalib.open()).catch(fail);

/* ---------- the views ---------- */
function ensure(id,html,after){
  if($(id))return $(id);
  const v=document.createElement('main');v.id=id;v.className='layer view';v.innerHTML=html;
  const a=$(after);if(a)a.after(v);else document.body.appendChild(v);return v;
}
function view(v,was){
  if(self.Aural&&(v==='aural'||was==='aural'))Aural.view(v);
  if(was==='mguide'&&v!=='mguide'&&self.MusicGuide)MusicGuide.stopPlay();
  if(!on())return;
  if(v==='mguide'){ensure('viewMguide','<div class="gwrap"><div class="gmain" id="mguideMain"><p class="hgload" role="status">Loading the Music HSC guide…</p></div></div>','viewGuide');
    if(self.AddonLoad)AddonLoad.attach('music',$('viewMguide'),'page');
    waitPre().then(guide).then(()=>{if(SET.view==='mguide')MusicGuide.show()}).catch(fail)}
  else if(v==='aural'){ensure('viewAural','<div class="page au" id="auralRoot"><p class="hgload" role="status">Loading Aural…</p></div>','viewStats');
    if(self.AddonLoad)AddonLoad.attach('music',$('viewAural'),'page');
    waitPre().then(aural).then(()=>{if(SET.view==='aural')Aural.view('aural')}).catch(fail)}
}

/* ---------- Ctrl K (js/shell.js) ---------- */
function palette(add){
  const mem=()=>{if(SET.view!=='mem')setView('mem')};
  if(self.figDrill&&figDrill.any())add('Modes','music',figDrill.on()?'Leave figures only':'Figures only (drill)',()=>{mem();figDrill.on()?figDrill.stop():figDrill.start()},'','music figure notation drill','figdrill',true);
  add('Modes','pen','Train the reader on my writing',calib,'','music calibrate handwriting symbols','calib');
  add('Pages','music','Aural: sight-singing & dictation',()=>setView('aural'),SET.view==='aural'?'Current':'','aural ear sight singing melodic dictation listening','aural');
  add('Pages','book','Music HSC guide',()=>setView('mguide'),SET.view==='mguide'?'Current':'','music guide concepts sculthorpe','mguide');
  if(self.MusicGuide)for(const[id,a,b]of MusicGuide.nav)add('Music HSC guide','book',a,()=>{MusicGuide.open(id);setView('mguide')},b,'music guide','mguide:'+id);
}

/* ---------- the switch (Settings › App) ---------- */
function set(v){
  put(KEY,v?'1':'0');
  if(v){
    let n=0;if(!get(DONE)){n=migrate();
      if(n>0&&typeof cleanLib==='function'){LIB=cleanLib(ls.get('lib'));const s=cleanSettings(ls.get('settings'));SET.figHint=s.figHint;saveSettings();renderSwitcher();if(!answering()){loadEssay(ACTIVE);loadTask()}}}
    show();preload();if(self.toast)toast('Music add-on on: the Music HSC guide and Aural are in the sidebar'+(n>0?`. ${n} essay${n===1?'':'s'} from the music site added.`:'.'));
    MusicAddon.essay(typeof ACTIVE!=='undefined'?essayText(ACTIVE)||'':'');
  }else{if(self.AddonLoad)AddonLoad.cancel('music');hide();if(SET.view==='mguide'||SET.view==='aural')setView('mem');if(self.toast)toast('Music add-on off.')}
  if(self.track)track(v?'music-on':'music-off');
}
function bindSwitch(){
  const s=$('sMusic');if(!s)return;s.checked=on();
  s.addEventListener('change',()=>set(s.checked));
}

self.MusicAddon={on,visit,migrate,figures,guide,aural,view,palette,set,
  // an essay was opened: one with figures loads the figure tools (and the tablet layout that goes with them)
  essay(text){const f=on()&&/\[\[fig:/.test(text||'');document.body.classList.toggle('music-on',f);if(f)figures().catch(fail)},
  // an essay editor opened: chips and Insert figure
  editing(){if(on())figures().catch(fail)}};
bindSwitch();
if(on())show();
})();
