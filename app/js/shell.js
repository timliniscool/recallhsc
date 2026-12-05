/* RecallHSC · the frame around the essay: navigation (a sheet, or a quiet column on a wide computer screen), the
   mode switcher, the outline sheet, the Stats tabs and the command palette (Ctrl/⌘ K). Loaded after app.js, before
   boot.js. Everything it calls in app.js is a plain global (SET, setView, loadTask, switchEssay, openSettings…).
   A new study mode is one MODES entry plus one button in #modeMenu (data-study); the palette picks it up. */
(function(){
'use strict';
const $=id=>document.getElementById(id),body=document.body,root=document.documentElement;
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const escH=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const APPLE=/Mac|iPhone|iPad|iPod/.test(navigator.platform||'')||/Macintosh/.test(navigator.userAgent);

/* ---------- study modes ---------- */
const MODES={chunks:{name:'Memorise chunks',icon:'chunks'},para:{name:'Paragraph',icon:'para'},essay:{name:'Full essay',icon:'essay'}};
let modeAt=0;
function setStudy(m,quiet){
  if(!MODES[m])m='chunks';
  const same=m===SET.study&&SET.view==='mem';
  SET.study=m;DRILLP=null;saveSettings();
  if(SET.view!=='mem')setView('mem');else sync();
  if(quiet)return;
  // picking the mode you're already in (or a double tap) doesn't throw away an answer in progress
  if(same&&(answering()||performance.now()-modeAt<400))return;
  modeAt=performance.now();
  loadTask();
  announce(MODES[m].name+(m==='chunks'?'.':' mode.'));
}
self.setStudy=setStudy;
// the mode switcher in the header
const modeBtn=$('modeBtn'),modeMenu=$('modeMenu');
function modeOpen(o,focus){
  o=o==null?modeMenu.hidden:!!o;modeMenu.hidden=!o;modeBtn.setAttribute('aria-expanded',String(o));
  if(o){for(const id of ['panelMenu','moreMenu'])$(id).hidden=true;if(focus){const b=modeMenu.querySelector('.mopt.on')||modeMenu.querySelector('.mopt');if(b)b.focus({preventScroll:true})}}
}
modeBtn.onclick=e=>{e.stopPropagation();modeOpen(null,e.detail===0)};
modeMenu.addEventListener('click',e=>{const b=e.target.closest('.mopt');if(!b)return;e.stopPropagation();modeOpen(false);modeBtn.focus({preventScroll:true});setStudy(b.dataset.study)});
modeMenu.addEventListener('keydown',e=>{
  const it=[...modeMenu.querySelectorAll('.mopt')],i=it.indexOf(document.activeElement);
  if(e.key==='ArrowDown'){e.preventDefault();(it[i+1]||it[0]).focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();(it[i-1]||it[it.length-1]).focus()}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();modeOpen(false);modeBtn.focus()}
});
document.addEventListener('pointerdown',e=>{if(!modeMenu.hidden&&!e.target.closest('#modeWrap'))modeOpen(false)},true);

/* ---------- navigation: docked on a wide screen with a mouse, a sheet everywhere else ---------- */
const SIDE_KEY='essayRecall2.sideOff';
let sideOff=root.classList.contains('side-off');
const dockMQ=matchMedia('(min-width:1280px) and (hover:hover) and (pointer:fine)');
const narrow=()=>!dockMQ.matches||body.classList.contains('hw'); // handwriting: a sheet too, every millimetre is paper
function paintSide(){
  if(!narrow())body.classList.remove('side-open');
  root.classList.toggle('side-off',sideOff);
  const open=narrow()?body.classList.contains('side-open'):!sideOff;
  paintScrim();
  const b=$('btnSide');b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',open?'Hide the menu':'Show the menu');
  // a closed sidebar is out of the tab order (unless a dialog has already made the page inert)
  if(!body.querySelector('.modal:not([hidden])'))$('side').inert=!open;
}
function toggleSide(force,refocus){
  if(narrow()){const o=force==null?!body.classList.contains('side-open'):!!force;if(o)closeRail();body.classList.toggle('side-open',o);paintSide();
    if(o)setTimeout(()=>{const a=$('side').querySelector('.nav.on')||$('btnCmdk');if(a)a.focus({preventScroll:true})},60);else if(refocus)$('btnSide').focus({preventScroll:true})}
  else{sideOff=force==null?!sideOff:!force;try{localStorage.setItem(SIDE_KEY,sideOff?'1':'0')}catch(_){}paintSide();if(refocus)$(sideOff?'btnSide':'sideClose').focus({preventScroll:true})}
  requestAnimationFrame(()=>{try{placeCaret()}catch(_){}});
}
$('btnSide').onclick=()=>toggleSide(null,true);
$('sideClose').onclick=()=>toggleSide(false,true);
$('scrim').onclick=()=>{if(body.classList.contains('rail-open'))closeRail(true);else toggleSide(false,true)};
dockMQ.addEventListener('change',()=>{body.classList.remove('side-open');paintSide()});
// turning the iPad, Split View or a window resize closes the menu sheet (it would otherwise cover the essay at the new size)
let lastW=innerWidth;addEventListener('resize',()=>{if(Math.abs(innerWidth-lastW)<40)return;lastW=innerWidth;if(body.classList.contains('side-open')){body.classList.remove('side-open');paintSide()}if(!modeMenu.hidden)modeOpen(false)});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;
  if(!modeMenu.hidden){e.stopPropagation();modeOpen(false);modeBtn.focus({preventScroll:true})}
  else if(body.classList.contains('rail-open')){e.stopPropagation();closeRail(true)}
  else if(narrow()&&body.classList.contains('side-open')){e.stopPropagation();toggleSide(false,true)}},true);
// handwriting on/off changes what "narrow" means
let wasHw=body.classList.contains('hw');
new MutationObserver(()=>{const hw=body.classList.contains('hw');if(hw!==wasHw){wasHw=hw;body.classList.remove('side-open');paintSide()}}).observe(body,{attributes:true,attributeFilter:['class']});
function paintScrim(){$('scrim').hidden=!((narrow()&&body.classList.contains('side-open'))||body.classList.contains('rail-open'))}

/* ---------- the outline: a sheet from the right, opened from the strip or the Outline button ---------- */
function paintRail(){
  const o=body.classList.contains('rail-open');
  $('btnOutline').setAttribute('aria-expanded',String(o));$('stripOpen').setAttribute('aria-expanded',String(o));
  paintScrim();
}
let railFrom=null;
function openRail(){
  if(SET.view!=='mem')return;
  if(narrow()&&body.classList.contains('side-open'))toggleSide(false);
  railFrom=document.activeElement;
  body.classList.add('rail-open');paintRail();try{renderSide()}catch(_){}
  setTimeout(()=>{const c=$('map').querySelector('.dot.cur')||$('map').querySelector('.dot');if(c){c.scrollIntoView({block:'center'});c.focus({preventScroll:true,focusVisible:false})}},40);
}
function closeRail(refocus){
  if(!body.classList.contains('rail-open'))return;
  body.classList.remove('rail-open');paintRail();
  if(refocus){const f=railFrom&&document.contains(railFrom)&&railFrom.offsetParent?railFrom:$('btnOutline');if(f&&f.offsetParent)f.focus({preventScroll:true})}
  else try{focusTa()}catch(_){}
}
$('stripOpen').onclick=openRail;
$('btnOutline').onclick=()=>body.classList.contains('rail-open')?closeRail(true):openRail();
$('map').addEventListener('click',e=>{if(body.classList.contains('rail-open')&&e.target.closest('.dot'))setTimeout(()=>closeRail(),0)});
$('colR').addEventListener('click',e=>{if(body.classList.contains('rail-open')&&e.target.closest('.panel[data-panel=map] .ph .x')){e.stopPropagation();e.preventDefault();closeRail(true)}},true);
// picking something in the sheet closes it
$('side').addEventListener('click',e=>{if(narrow()&&body.classList.contains('side-open')&&e.target.closest('.nav,.eitem,#btnUpload,#btnCmdk'))toggleSide(false)});
document.querySelectorAll('.side .nav[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
$('btnCmdk').onclick=()=>openPalette();
$('btnToMem').onclick=()=>setView('mem');
document.querySelectorAll('.k-cmd').forEach(k=>k.textContent=APPLE?'⌘K':'Ctrl K');
// a hairline under the header once the page has scrolled
let scT=0;addEventListener('scroll',()=>{if(scT)return;scT=requestAnimationFrame(()=>{scT=0;body.classList.toggle('scrolled',scrollY>4)})},{passive:true});

/* the navigation, the mode switcher and body classes follow the current view and mode */
function sync(){
  const v=SET.view,st=SET.study;
  document.querySelectorAll('.side .nav[data-view]').forEach(b=>{const on=b.dataset.view===v;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  modeMenu.querySelectorAll('.mopt').forEach(b=>{const on=b.dataset.study===st;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
  $('crumbMode').textContent=MODES[st].name;
  body.classList.toggle('drill',v==='mem'&&st!=='chunks');
  if(v!=='mem'){closeRail();modeOpen(false)}
  paintSide();
}

/* ---------- Stats: tabs ---------- */
const ST_KEY='essayRecall2.statTab';
function statTab(t,focus){
  const tabs=[...$('statTabs').querySelectorAll('[role=tab]')];if(!tabs.some(b=>b.dataset.st===t))t='progress';
  tabs.forEach(b=>{const on=b.dataset.st===t;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;$(b.getAttribute('aria-controls')).hidden=!on;if(on&&focus)b.focus()});
  try{localStorage.setItem(ST_KEY,t)}catch(_){}
  if(t==='live')requestAnimationFrame(()=>{try{renderLive();drawSpark()}catch(_){}});
}
$('statTabs').addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(b)statTab(b.dataset.st)});
$('statTabs').addEventListener('keydown',e=>{
  const tabs=[...$('statTabs').querySelectorAll('[role=tab]')],i=tabs.findIndex(b=>b.getAttribute('aria-selected')==='true');
  const j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];if(j==null)return;e.preventDefault();
  statTab(tabs[(j+tabs.length)%tabs.length].dataset.st,true);
});
function statsShown(tab){let t=tab;if(!t)try{t=localStorage.getItem(ST_KEY)}catch(_){}statTab(t||'progress');try{renderSide()}catch(_){}scrollTo(0,0)}

/* ---------- command palette ---------- */
let rows=[],sel=0,scope=null;
const input=$('cmdkInput'),list=$('cmdkList');
function sources(){
  const out=[],add=(g,icon,label,run,meta,kw)=>out.push({g,icon,label,run,meta:meta||'',kw:kw||''});
  allEssays().forEach((e,i)=>add('Essays','doc',e.title,()=>{if(SET.view!=='mem')setView('mem');switchEssay(e.id)},`${e.id===ACTIVE?'Current · ':''}${pctOf(e.id)}%${i<9?` · ${APPLE?'⌥':'Alt+'}${i+1}`:''}`,'essay switch'));
  add('Essays','plus','Upload an essay',openUpload,'','new add paste');
  add('Essays','list','Manage essays',()=>openEssay(),'','library edit delete back up restore');
  add('Essays','top','Choose where to start',()=>{if(SET.view!=='mem')setView('mem');openModal()},'','start sentence beginning');
  if(scope==='essays')return out;
  for(const[k,m]of Object.entries(MODES))add('Modes',m.icon,m.name,()=>setStudy(k),SET.view==='mem'&&SET.study===k?'Current':'','study mode memorise recall');
  add('Pages','list','Outline',()=>{if(SET.view!=='mem')setView('mem');openRail()},'','sentence map outline jump');
  add('Pages','stats','Stats',()=>setView('stats'),SET.view==='stats'?'Current':'','progress');
  add('Pages','book','Rubric guide',()=>setView('guide'),SET.view==='guide'?'Current':'','rubric nesa module');
  for(const[id,a,b]of GNAV)add('Rubric guide','book',a,()=>{SET.gsec=id;saveSettings();setView('guide')},b,'guide');
  [['progress','Progress'],['live','Live typing'],['memory','Memory profile'],['deep','Deep stats']].forEach(([t,n])=>add('Stats','stats',n,()=>{setView('stats');statsShown(t)},'','stats'));
  add('View','moon',focusOn()?'Turn Focus off':'Turn Focus on',()=>{SET.focus=!focusOn();hwPanels=!SET.focus;applyPanels()},'','focus panels live');
  add('View','sidebar',narrow()?'Open the menu':sideOff?'Show the sidebar':'Hide the sidebar',()=>toggleSide(narrow()?true:null),'','sidebar navigation menu');
  add('View','game',SET.gamify?'Leave arcade mode':'Arcade mode',()=>{if(SET.view!=='mem')setView('mem');setGame(!SET.gamify)},'','game gamify retro');
  add('View','tap',choiceOn()?'Answer by typing':'Answer by tapping words',()=>setChoice(!choiceOn()),'','choice tap pick');
  if(self.HW)add('View','pen',HW.on()?'Switch to typing':'Write answers by hand',()=>{if(SET.view!=='mem')setView('mem');HW.setOn(!HW.on())},'','handwriting pen pencil write hand stylus');
  [['study','Study','chunks'],['marking','Marking','target'],['display','Display','eye'],['sync','Sync','cloud'],['app','App','install']].forEach(([t,n,i])=>add('Settings',i,n,()=>openSettings(t),'Settings','settings preferences'));
  [['auto','Theme: match device'],['light','Theme: light'],['dark','Theme: dark']].forEach(([v,n])=>add('Settings',v==='dark'?'moon':'sun',n,()=>{SET.theme=v==='auto'?null:v;saveSettings();applyA11y();const b=$('sTheme').querySelector(`[data-v="${v}"]`);if(b)b.click()},(SET.theme||'auto')===v?'Current':'','appearance dark light mode'));
  add('Help','keys','Keyboard shortcuts',()=>{if(SET.view!=='mem')setView('mem');setTimeout(()=>toggleKeys(true),30)},'','keys');
  add('Help','help','How it works',showHowto,'','help intro');
  if(!$('mInstall').hidden)add('Help','install','Install app',()=>self.RecallPWA&&RecallPWA.install(),'','pwa offline');
  return out;
}
function score(r,q){
  if(!q)return 1;
  const hay=(r.label+' '+r.g+' '+r.kw).toLowerCase(),lab=r.label.toLowerCase();
  let s=0;for(const t of q.split(/\s+/).filter(Boolean)){const i=hay.indexOf(t);if(i<0){ // initials / in-order letters
      let k=0;for(const c of lab)if(c===t[k])k++;if(k<t.length)return 0;s+=1}else s+=i===0||lab.startsWith(t)?6:lab.includes(t)?4:2}
  return s;
}
function render(){
  const q=input.value.trim().toLowerCase();
  rows=sources().map(r=>({...r,s:score(r,q)})).filter(r=>r.s>0);
  if(q)rows.sort((a,b)=>b.s-a.s);
  sel=Math.min(sel,Math.max(0,rows.length-1));
  let html='',g='';
  rows.forEach((r,i)=>{if(!q&&r.g!==g){g=r.g;html+=`<div class="cg" role="presentation">${escH(g)}</div>`}
    html+=`<button type="button" class="co" role="option" id="co-${i}" data-i="${i}" aria-selected="${i===sel}" tabindex="-1">${ic(r.icon)}<span class="cl">${escH(r.label)}</span>${r.meta?`<span class="cm">${escH(r.meta)}</span>`:''}</button>`});
  list.innerHTML=html||`<div class="cmdk-empty">Nothing matches “${escH(input.value)}”</div>`;
  input.setAttribute('aria-activedescendant',rows.length?'co-'+sel:'');
  $('cmdkCount').textContent=rows.length?`${rows.length} result${rows.length>1?'s':''}`:'';
  const el=$('co-'+sel);if(el)el.scrollIntoView({block:'nearest'});
}
function move(d){if(!rows.length)return;sel=(sel+d+rows.length)%rows.length;list.querySelectorAll('.co').forEach(b=>b.setAttribute('aria-selected',String(+b.dataset.i===sel)));input.setAttribute('aria-activedescendant','co-'+sel);const el=$('co-'+sel);if(el)el.scrollIntoView({block:'nearest'})}
function run(i){const r=rows[i];if(!r)return;closePalette();setTimeout(()=>r.run(),0)}
function openPalette(sc){
  if(narrow()&&body.classList.contains('side-open'))toggleSide(false);
  closeRail();modeOpen(false);
  scope=sc||null;sel=0;input.value='';
  input.placeholder=scope==='essays'?'Switch to an essay…':'Jump to an essay, mode or setting…';
  if(scope==='essays'){const i=allEssays().findIndex(e=>e.id===ACTIVE);sel=Math.max(0,i)}
  render();$('cmdk').hidden=false;
  requestAnimationFrame(()=>input.focus({preventScroll:true}));
}
function closePalette(){$('cmdk').hidden=true}
self.openPalette=openPalette;
input.addEventListener('input',()=>{sel=0;render()});
input.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'){e.preventDefault();move(1)}
  else if(e.key==='ArrowUp'){e.preventDefault();move(-1)}
  else if(e.key==='Enter'){e.preventDefault();if(!e.isComposing)run(sel)}
  else if(e.key==='Escape'){e.preventDefault();closePalette()}
  else if(e.key==='Backspace'&&!input.value&&scope){scope=null;input.placeholder='Jump to an essay, mode or setting…';render()}
  else if(e.key==='Home'&&e.ctrlKey){e.preventDefault();sel=0;move(0)}
  e.stopPropagation(); // the study screen's own shortcuts never see palette keys
});
list.addEventListener('click',e=>{const b=e.target.closest('.co');if(b)run(+b.dataset.i)});
list.addEventListener('pointermove',e=>{const b=e.target.closest('.co');if(b&&+b.dataset.i!==sel&&e.pointerType==='mouse'){sel=+b.dataset.i;move(0)}});
$('cmdk').addEventListener('click',e=>{if(e.target.id==='cmdk')closePalette()});
$('cmdk').addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closePalette()}});
$('cmdkX').onclick=closePalette;
document.addEventListener('keydown',e=>{
  if(e.code!=='KeyK'||!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return;
  if(!$('cmdk').hidden){e.preventDefault();closePalette();return}
  if(self.RecallDialogs&&RecallDialogs.openCount()>0)return; // another window is open
  e.preventDefault();openPalette();
},true);

self.Shell={sync,statsShown,statTab,toggleSide,openPalette,closePalette,openRail,closeRail,modeOpen,narrow,MODES};
paintSide();paintRail();
})();
