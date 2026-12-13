/* RecallHSC · the opening (about 1.9 s), built from the logo mark: the tile's outline draws itself, the sky tile fills
   in, the caret and the line of text slide into place, a light sweeps across it, then the mark glides aside as
   "RecallHSC" rises letter by letter, and the lockup scales and fades while the curtain lifts into the app. The curtain
   is the page's own colour in each theme, so nothing flashes before or after it. Transform and opacity only (plus one
   small stroke), so it stays smooth on old iPads. Timings live in the CSS (app.css, "the opening").
   Plays on every launch of the app: a new tab, a home-screen launch, opening it again after it was closed. A reload or
   moving around inside the same session doesn't replay it (sessionStorage). Skipped only by an explicit choice:
   reduced motion (the device setting, or Settings), or lighter visuals switched on in Settings. Lighter visuals that a
   tablet gets by default, or that were switched on automatically, do NOT skip it. Also skipped for a deep link,
   ?nointro and automated browsers; ?intro forces it. A tap, click or key skips it. decide() and deepLink() are pure
   and tested. The app writes the open page into the address (#guide, #stats, the add-on's #mguide and #aural), so a
   launch on one of those is a launch, not a deep link; so is the old music site's redirect (?music=1). */
(function(){
'use strict';
const NS='essayRecall2.',SEEN=NS+'introShown';
function decide(o){
  if(o.force)return true;
  if(o.reduce||o.liteChosen||o.deep||o.webdriver)return false;
  return !o.shownThisSession;
}
// the app's own pages (VIEWS in js/boot.js, and the Music add-on's), which boot.js keeps in the address
const VIEW_HASH=/^#(mem|guide|stats|mguide|aural|maths)(\/[\w-]+)?$/; // a page, and its own part (#maths/flagged)
function deepLink(search,hash){
  const q=String(search||'').replace(/^\?/,'').split('&').filter(p=>p&&!/^(intro|music)(=|$)/.test(p));
  return q.length>0||(String(hash||'').length>1&&!VIEW_HASH.test(hash));
}
self.RecallIntro={decide,deepLink};
const el=document.getElementById('intro');if(!el)return;
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
let shown=false;try{shown=sessionStorage.getItem(SEEN)==='1';sessionStorage.setItem(SEEN,'1')}catch(_){}
const q=location.search,force=/[?&]intro(=|&|$)/.test(q);
let set={};try{set=JSON.parse(get(NS+'settings')||'{}')||{}}catch(_){}
const reduce=set.reduce===true||(set.reduce!==false&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const liteChosen=set.lite===true; // only the student's own choice; not the tablet default, not auto-lite
const deep=deepLink(q,location.hash);
if(!decide({force,reduce,liteChosen,deep,webdriver:!!navigator.webdriver,shownThisSession:shown})){el.remove();return}
const root=document.documentElement;
// the wordmark, one letter at a time ("HSC" in the accent, as in the header)
const w=document.getElementById('introWord'),word=w.textContent.trim();
w.setAttribute('aria-label',word);w.textContent='';
word.split('').forEach((c,i)=>{const s=document.createElement('span');s.textContent=c;s.style.setProperty('--d',(680+i*24)+'ms');if(i>5)s.className=i===6?'hsc hsc0':'hsc';w.appendChild(s)});
el.hidden=false;root.classList.add('introing');
// the mark starts centred on its own, then glides left by half the wordmark: measured, so the lockup ends centred
const centre=()=>{const g=parseFloat(getComputedStyle(el.firstElementChild).columnGap)||0;el.style.setProperty('--shift',((w.offsetWidth+g)/2).toFixed(1)+'px')};
// Inter may still be on its way on a first visit: measure again when it lands, and if it isn't in before the word
// rises, stay on the system face for this run (no swap, no reflow mid-animation)
const F='600 40px Inter',fonts=document.fonts;let fontWait=0;
if(fonts&&fonts.check&&!fonts.check(F)){
  fonts.load(F).then(()=>{if(fontWait&&fonts.check(F)){clearTimeout(fontWait);fontWait=0;centre()}},()=>{});
  fontWait=setTimeout(()=>{fontWait=0;el.classList.add('nofont');centre()},620);
}
centre();
// start at once (not a frame later): the app's scripts run next and can keep the main thread busy for a moment on an
// old iPad, but transform/opacity animations that have started carry on on the compositor regardless
void el.offsetWidth;el.classList.add('go');
let done=false;
function out(fast){
  if(done)return;done=true;clearTimeout(tm);clearTimeout(fontWait);if(mo)mo.disconnect();
  el.classList.add(fast?'skip':'out');root.classList.add('introout');
  setTimeout(()=>el.remove(),fast?280:580);
  setTimeout(()=>root.classList.remove('introing','introout'),640); // after the app's settle (0.58 s) has finished
}
// lift at 1.34 s; if the app is still filling in (html.booting, an old iPad), hold the finished lockup a moment
// longer rather than lift onto an empty page (at most 1.2 s more)
let mo=null;
const tm=setTimeout(()=>{
  if(!root.classList.contains('booting'))return out(false);
  mo=new MutationObserver(()=>{if(!root.classList.contains('booting'))out(false)});mo.observe(root,{attributes:true,attributeFilter:['class']});
  setTimeout(()=>out(false),1200);
},1340);
const skip=()=>out(true);
addEventListener('keydown',skip,{capture:true,once:true});
el.addEventListener('pointerdown',e=>{e.preventDefault();skip()});
})();
