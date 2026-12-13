/* RecallHSC start-up: views, history, first paint */
/* ---------- views: Memorise (the essay), Stats, Rubric guide ----------
   Each view is a history entry (#stats, #guide), so the browser's Back button and the iPad's back swipe go back to
   the essay instead of leaving the app. Opening a view that's already showing adds nothing. */
// mguide (Music HSC guide) and aural (sight-singing and dictation): the music add-on's views, only while it's on
// maths: the Maths add-on's question page, only while it's on
const VIEWS=['mem','guide','stats','mguide','aural','maths'];
const viewOk=v=>VIEWS.includes(v)&&(!['mguide','aural'].includes(v)||!!(self.MusicAddon&&MusicAddon.on()))&&(v!=='maths'||!!(self.MathsAddon&&MathsAddon.on()));
const viewOfHash=h=>{const v=String(h||'').replace(/^#/,'').split('/')[0];return viewOk(v)&&v!=='mem'?v:null};
/* a link straight to a page: #guide, #stats, #maths, #mguide, #aural, and a page's own part after a slash
   (#maths/flagged, #maths/h3, read by that page). An add-on page whose add-on is off turns the add-on on for this
   visit only (Settings stay as they are). Returns the view, null with no hash, 'mem' for a hash that isn't a page. */
const ADDON_OF={maths:'MathsAddon',mguide:'MusicAddon',aural:'MusicAddon'};
function route(h){
  const v=String(h||'').replace(/^#/,'').split('/')[0];if(!v)return null;
  const a=self[ADDON_OF[v]];if(a&&a.visit&&!a.on())a.visit();
  return viewOfHash('#'+v)||'mem';
}
function setView(v,opt){
if(!viewOk(v))v='mem';
const was=SET.view;
// the page we're leaving stays on screen, pinned where it is, while it fades and lifts away (css: .view-leaving); the
// new one rises in under it, so there's never a blank frame
const leaving=was!==v&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&[...document.querySelectorAll('main.view')].find(m=>getComputedStyle(m).display!=='none');
SET.view=v;saveSettings();
document.body.classList.toggle('guide',v==='guide');
for(const k of VIEWS)document.body.classList.toggle('view-'+k,v===k);
if(self.Shell)Shell.sync();
if(leaving&&leaving.isConnected&&getComputedStyle(leaving).display==='none'){ // only a page that really went away
  const r=leaving.getBoundingClientRect();clearTimeout(leaving._lv);
  Object.assign(leaving.style,{top:r.top+'px',left:r.left+'px',width:r.width+'px',height:Math.max(0,innerHeight-r.top)+'px'});
  leaving.classList.add('view-leaving');
  leaving._lv=setTimeout(()=>{leaving.classList.remove('view-leaving');leaving.style.top=leaving.style.left=leaving.style.width=leaving.style.height=''},140);
}
if(!(opt&&opt.history===false)){
  const want=v==='mem'?'':location.hash.startsWith('#'+v+'/')?location.hash:'#'+v; // a page's own part stays
  try{if(location.hash!==want&&!(want===''&&!location.hash)){if(opt&&opt.replace)history.replaceState({view:v},'',want||location.pathname+location.search);else history.pushState({view:v},'',want||location.pathname+location.search)}}catch(_){}
}
if(self.MusicAddon)MusicAddon.view(v,was); // builds a music view on first show; stops its audio when leaving
if(self.MathsAddon)MathsAddon.view(v,was);
if(v==='guide')renderGuide();
else if(v==='mguide'||v==='aural'){}

else if(v==='stats'){if(self.Shell)Shell.statsShown();}
else{requestAnimationFrame(()=>{placeCaret();drawSpark()});focusTa()}
if(was!==v)scrollTo(0,0);
}
addEventListener('popstate',e=>{
  const v=(e.state&&e.state.view)||route(location.hash)||'mem';
  if(v!==SET.view)setView(v,{history:false});
});

if(document.fonts)document.fonts.ready.then(()=>placeCaret());
window.addEventListener('resize',()=>placeCaret());
function showHowto(){$('howto').hidden=false;setTimeout(()=>$('bHowto').focus(),50)}
$('bHowto').onclick=()=>{const first=!ls.get('seen');$('howto').hidden=true;ls.set('seen',1);if(first&&!LIB.length&&SET.view==='mem')openOnboardUpload();else if(!S.started&&SET.view==='mem')openModal();else focusTa()};
$('btnHelp').onclick=showHowto;
$('howto').addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();$('bHowto').click()}});

bindSettings();
loadEssay(ACTIVE);
renderSwitcher();
applyPanels();
applyChoice();
loadTask();
// a link to a page opens it (an unknown one: home); with no hash, the last one used (recorded without adding history)
const LINKED=route(location.hash);
setView(LINKED||SET.view,{replace:true});
// a link straight to a page lands on it: no onboarding on that visit (and it isn't marked seen, so the home page
// shows it next time)
const DEEP=!!LINKED&&LINKED!=='mem';self.RECALL_DEEP=DEEP;
// shown once every script has run (handwriting, sync… come after this file), so nothing changes after the first frame
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.remove('booting'),{once:true});else document.documentElement.classList.remove('booting');
if(!ls.get('seen')){if(!DEEP)showHowto()}
else if(!S.started&&!hasProgress()&&SET.view==='mem')openModal();
else if(!S.started&&hasProgress()){S.started=true;save()}
