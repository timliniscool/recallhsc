/* RecallHSC · the Maths add-on: HSC Mathematics questions (Advanced, Extension 1, Extension 2) by course, topic,
   subtopic and level; generate a set, tick them off or flag them. Off unless switched on in Settings › App (stored as
   essayRecall2.maths = '1'). This file is the only part that always loads: the view (js/maths/maths.js), its styles,
   KaTeX and the question banks (maths/*.json) load when the Maths view is first opened.
   Also here: the banner that points people to the add-ons in Settings (until 2027-03-13, or until dismissed). */
(function(){
'use strict';
const P='essayRecall2.',KEY=P+'maths',BANNER=P+'addonsBanner',BANNER_END=Date.parse('2027-03-14T00:00:00+11:00');
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v)}catch(_){}};
const $=id=>document.getElementById(id);
// on: switched on in Settings, or for this visit only (a link straight to one of its pages; Settings stay as they are)
let visiting=false;
const on=()=>visiting||get(KEY)==='1';
function visit(){if(on())return;visiting=true;show()}
const fail=e=>{if(self.toast)toast(e&&e.message||'Couldn’t load the Maths add-on (offline?)')};
let appP=null;
const load=()=>appP||(appP=Promise.all([lazyStyle('css/maths.css'),lazyScript(['js/maths/select.js','js/maths/maths.js'])]).catch(e=>{appP=null;throw e}));

/* ---------- the sidebar entry and the view ---------- */
function show(){
  const pages=document.querySelector('.side-pages'),g=pages&&pages.querySelector('[data-view="guide"]');
  if(g&&!pages.querySelector('[data-view="maths"]')){
    const b=document.createElement('button');b.className='nav tab maths-nav';b.type='button';b.dataset.view='maths';b.innerHTML='<span class="nl">Maths questions</span>';
    b.addEventListener('click',()=>setView('maths'));
    const last=[...pages.querySelectorAll('.music-nav')].pop()||g;last.after(b);
  }
  if(self.Shell)Shell.sync();
}
function hide(){document.querySelectorAll('.maths-nav').forEach(n=>n.remove())}
function view(v){
  if(v!=='maths'||!on())return;
  if(!$('viewMaths')){const m=document.createElement('main');m.id='viewMaths';m.className='layer view';m.innerHTML='<div class="page mx" id="mathsRoot"><p class="hgload" role="status">Loading Maths questions…</p></div>';
    const a=$('viewStats');if(a)a.after(m);else document.body.appendChild(m)}
  // still loading from the switch: its bar shows here too, and the page waits for it (nothing is fetched twice)
  if(self.AddonLoad){AddonLoad.attach('maths',$('viewMaths'),'page')}
  (self.AddonLoad?AddonLoad.wait('maths'):Promise.resolve()).then(load).then(()=>{if(SET.view==='maths')MathsApp.show($('mathsRoot'))}).catch(fail);
}
/* everything the page needs, fetched the moment the add-on is switched on (js/addon-load.js): its code and styles,
   KaTeX and the fonts it uses, the text font, and every question bank */
const KXF='js/vendor/katex-0.16.11/';
async function files(signal){
  const m=await fetch('maths/banks.json',{signal}).then(r=>{if(!r.ok)throw new Error('maths/banks.json: '+r.status);return r.json()});
  return ['css/maths.css','js/maths/select.js','js/maths/maths.js',KXF+'katex.min.css',KXF+'katex.min.js',KXF+'auto-render.min.js',
    ...['Main-Regular','Main-Italic','Main-Bold','Math-Italic','AMS-Regular','Size1-Regular','Size2-Regular'].map(f=>KXF+'fonts/KaTeX_'+f+'.woff2'),
    ...['regular','italic','bold'].map(f=>'fonts/stix/stix-two-text-'+f+'.woff2'),
    'maths/banks.json',...m.banks.map(b=>'maths/'+b.file)];
}
function preload(){
  if(!self.AddonLoad)return;
  AddonLoad.start('maths',{label:'Maths',files});
  const sw=$('sMaths'),row=sw&&sw.closest('.set'),txt=row&&(row.querySelector('.sl')||row);
  AddonLoad.attach('maths',txt,'row');
}
function palette(add){
  add('Pages','book','Maths questions',()=>setView('maths'),SET.view==='maths'?'Current':'','maths math mathematics questions advanced extension practice','maths');
}
function set(v){
  put(KEY,v?'1':'0');
  if(v){show();preload();if(self.toast)toast('Maths add-on on: Maths questions is in the sidebar.')}
  else{if(self.AddonLoad)AddonLoad.cancel('maths');hide();if(SET.view==='maths')setView('mem');if(self.toast)toast('Maths add-on off.')}
  if(self.track)track(v?'maths-on':'maths-off');
  banner();
}
const sw=$('sMaths');if(sw){sw.checked=on();sw.addEventListener('change',()=>set(sw.checked))}

/* ---------- "Try our new add-ons" ---------- */
function openAddons(){
  if(typeof openSettings!=='function')return;
  openSettings();
  const el=$('sMaths'),panel=el&&el.closest('[role=tabpanel]'),tab=panel&&document.querySelector('[aria-controls="'+panel.id+'"]');
  if(tab)tab.click();
  if(el)setTimeout(()=>{el.scrollIntoView({block:'center'});el.focus()},60);
}
// never with onboarding: only once it was finished on an earlier visit (a first-time visitor sees it next time),
// and while none of its steps (how it works, adding an essay, where to start) is open
const ONBOARDED=get(P+'seen')!=null;
// nor on a visit that came by a link straight to a page (#guide, #maths…)
const LINKED=/^#(guide|stats|mguide|aural|maths)(\/|$)/.test(location.hash);
const onboarding=()=>['howto','upModal','modal'].some(id=>{const e=$(id);return e&&!e.hidden})||!!$('intro');
let waiting=0;
function banner(){
  const b=$('addonsBanner'),music=get(P+'music')==='1';
  const want=ONBOARDED&&!LINKED&&Date.now()<BANNER_END&&get(BANNER)!=='no'&&!(on()&&music)&&(!navigator.webdriver||self.__addonsBanner);
  if(!want){if(b)b.remove();return}
  if(b)return;
  if(onboarding()){clearTimeout(waiting);waiting=setTimeout(banner,1500);return} // try again once it's closed
  const d=document.createElement('div');d.id='addonsBanner';d.className='addonsbar';d.setAttribute('role','region');d.setAttribute('aria-label','New add-ons');
  d.innerHTML='<span>New: try our <b>Maths</b> and <b>Music</b> add-ons in Settings.</span><button type="button" class="btn small primary" id="addonsGo">Open Settings</button><button type="button" class="btn small" id="addonsNo" aria-label="Dismiss">Not now</button>';
  document.body.appendChild(d);
  const close=()=>{put(BANNER,'no');d.remove()};
  $('addonsGo').onclick=()=>{close();openAddons()};$('addonsNo').onclick=close;
}

self.MathsAddon={on,visit,set,view,palette,load,banner,openAddons};
if(on())show();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',banner);else setTimeout(banner,0);
})();
