/* RecallHSC · the opening (about 1.9 s): a dark curtain, the wordmark rising letter by letter through a mask, a sky
   light sweeping across it, a line of copy and a counter running to 100 along a hairline, then the curtain lifts into
   the app. Transform and opacity only, so it stays smooth on old iPads.
   Plays on every launch of the app: a new tab, a home-screen launch, opening it again after it was closed. A reload or
   moving around inside the same session doesn't replay it (sessionStorage). Skipped only by an explicit choice:
   reduced motion (the device setting, or Settings), or lighter visuals switched on in Settings. Lighter visuals that a
   tablet gets by default, or that were switched on automatically, do NOT skip it. Also skipped for a deep link,
   ?nointro and automated browsers; ?intro forces it. A tap, click or key skips it. decide() is pure and tested. */
(function(){
'use strict';
const NS='essayRecall2m.',SEEN=NS+'introShown';
function decide(o){
  if(o.force)return true;
  if(o.reduce||o.liteChosen||o.deep||o.webdriver)return false;
  return !o.shownThisSession;
}
self.RecallIntro={decide};
const el=document.getElementById('intro');if(!el)return;
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
let shown=false;try{shown=sessionStorage.getItem(SEEN)==='1';sessionStorage.setItem(SEEN,'1')}catch(_){}
const q=location.search,force=/[?&]intro(=|&|$)/.test(q);
let set={};try{set=JSON.parse(get(NS+'settings')||'{}')||{}}catch(_){}
const reduce=set.reduce===true||(set.reduce!==false&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const liteChosen=set.lite===true; // only the student's own choice; not the tablet default, not auto-lite
const deep=(!!q&&!force)||location.hash.length>1;
if(!decide({force,reduce,liteChosen,deep,webdriver:!!navigator.webdriver,shownThisSession:shown})){el.remove();return}
// the word, one letter at a time
const w=document.getElementById('introWord'),sweep=w.querySelector('.intro-sweep');
const word=w.textContent.trim();w.setAttribute('aria-label',word);w.textContent='';
word.split('').forEach((c,i)=>{const s=document.createElement('span');s.textContent=c;s.style.setProperty('--d',(80+i*46)+'ms');if(i>5)s.className='hsc';w.appendChild(s)});
if(sweep)w.appendChild(sweep);
el.hidden=false;document.documentElement.classList.add('introing');
// start at once (not a frame later): the app's scripts run next and can keep the main thread busy for a moment on an old
// iPad, but transform/opacity animations that have started carry on on the compositor regardless
void el.offsetWidth;el.classList.add('go');
// the counter: 00 to 100 while the hairline runs (text only, a few frames a second is plenty)
const cnt=document.getElementById('introCount'),t0=performance.now(),RUN=1350;
let raf=0;const tick=t=>{const p=Math.min(1,(t-t0)/RUN),e=1-Math.pow(1-p,3);if(cnt)cnt.textContent=String(Math.round(e*100)).padStart(2,'0');if(p<1)raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick);
let done=false;
function out(fast){
  if(done)return;done=true;cancelAnimationFrame(raf);if(cnt)cnt.textContent='100';
  el.classList.add(fast?'skip':'out');document.documentElement.classList.add('introout');
  setTimeout(()=>{el.remove();document.documentElement.classList.remove('introing','introout')},fast?260:640);
}
const tm=setTimeout(()=>out(false),1450);
const skip=()=>{clearTimeout(tm);out(true)};
addEventListener('keydown',skip,{capture:true,once:true});
el.addEventListener('pointerdown',e=>{e.preventDefault();skip()});
})();
