/* RecallHSC · first-load intro (about 1.3 s): the wordmark set in the essay serif, a line of copy, a hairline that
   runs across, then the curtain lifts. Typography only; transform and opacity are the only things animated.
   Plays when the app hasn't been opened for 6 hours (or ever), never on a quick reload. The app boots underneath and
   is usable straight away: a tap, click or any key skips it. Skipped with reduced motion, lighter visuals chosen in
   Settings (or switched on because this device measured slow), a deep link, ?nointro, and in automated browsers.
   ?intro forces it (for checking the animation). decide() is pure, so the rule is tested on its own. */
(function(){
'use strict';
const NS='essayRecall2.',KEY=NS+'lastOpen',GAP=6*3600*1000;
function decide(o){
  if(o.force)return true;
  if(o.reduce||o.lite||o.deep||o.webdriver)return false;
  return !o.last||o.now-o.last>=GAP;
}
self.RecallIntro={decide,GAP};
const el=document.getElementById('intro');if(!el)return;
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const now=Date.now(),last=+get(KEY)||0;
try{localStorage.setItem(KEY,String(now))}catch(_){}
const q=location.search,force=/[?&]intro(=|&|$)/.test(q);
let set={};try{set=JSON.parse(get(NS+'settings')||'{}')||{}}catch(_){}
const reduce=set.reduce===true||(set.reduce!==false&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const lite=set.lite===true||get(NS+'autoLite')==='1';
const deep=(!!q&&!force)||location.hash.length>1;
if(!decide({force,reduce,lite,deep,webdriver:!!navigator.webdriver,last,now})){el.remove();return}
// the word, one letter at a time
const w=document.getElementById('introWord');
w.setAttribute('aria-label',w.textContent);
const word=w.textContent;w.textContent='';
word.split('').forEach((c,i)=>{const s=document.createElement('span');s.textContent=c;s.style.setProperty('--d',(120+i*38)+'ms');if(i>5)s.className='hsc';w.appendChild(s)});
el.hidden=false;
requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('go')));
let done=false;
function out(fast){
  if(done)return;done=true;
  el.classList.add(fast?'skip':'out');
  setTimeout(()=>el.remove(),fast?240:560);
}
const tm=setTimeout(()=>out(false),1150);
const skip=()=>{clearTimeout(tm);out(true)};
addEventListener('keydown',skip,{capture:true,once:true});
el.addEventListener('pointerdown',e=>{e.preventDefault();skip()});
})();
