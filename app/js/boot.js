/* RecallHSC start-up: views, first paint */
/* ---------- views: Memorise (the canvas), Stats, Rubric guide ---------- */
function setView(v){
if(!['mem','guide','stats'].includes(v))v='mem';
SET.view=v;saveSettings();
document.body.classList.toggle('guide',v==='guide');
for(const k of ['mem','guide','stats'])document.body.classList.toggle('view-'+k,v===k);
if(self.Shell)Shell.sync();
if(v==='guide')renderGuide();
else if(v==='stats'){if(self.Shell)Shell.statsShown();}
else{requestAnimationFrame(()=>{placeCaret();drawSpark()});focusTa()}
}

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
setView(SET.view);
if(!ls.get('seen'))showHowto();
else if(!S.started&&!hasProgress()&&SET.view==='mem')openModal();
else if(!S.started&&hasProgress()){S.started=true;save()}
