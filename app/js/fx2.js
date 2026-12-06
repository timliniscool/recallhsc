/* RecallHSC · extra effects, by the Graphics setting (Settings > Display; body classes set in applyA11y, app.js).
   Medium and High (only while the signature effects run in full, body.fx-full):
     roll     numbers that change (memorised %, words to go, words a minute…) roll to the new value
     rise     a page's title and section headings rise in word by word, from behind a mask
     cascade  a Settings section's rows come in one after another
     wave     a sentence just learnt sends a wave along the progress strip
     theme    a new theme spreads out in a circle from the click; a choice's highlight slides to the new option
     sparks   a paragraph learnt sends sparks off the progress ring (a bigger burst at 100%)
     warp     Jump to opens over a field of stars; picking a result jumps through hyperspace to it
   High only (computers with a mouse or trackpad):
     magnet   primary buttons and the navigation lean towards the pointer, then spring back
     sheen    a small soft light inside the card or button under the pointer (nothing spreads across the page)
     rings    a ring spreads from each click on a button or card
     tilt     cards tilt a little under the pointer
   Reduced motion and Low graphics turn all of it off. Everything is transform/opacity on a few elements, run by the
   Web Animations API, and nothing listens while you type. Test hooks: FX2.level(), FX2.burst(), .fx-rise, .fx-spot, .fx-ring, .fx-pill. */
(function(){
'use strict';
const body=document.body,$=id=>document.getElementById(id);
// computers only: on iPads and phones none of this runs, whatever the setting (typing and the pen stay smooth)
const UA=navigator.userAgent,TOUCHDEV=/iPad|iPhone|iPod|Android/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1)||!matchMedia('(hover:hover) and (pointer:fine)').matches;
const level=()=>TOUCHDEV||self.__FX2_OFF||!body.classList.contains('fx-full')?'off':body.classList.contains('gfx-high')?'high':body.classList.contains('gfx-medium')?'medium':'off';
if(!TOUCHDEV)body.classList.add('fx-pc'); // computers: the glass banners (css) and the extras below
const on=()=>level()!=='off',high=()=>level()==='high';
const FINE=matchMedia('(hover:hover) and (pointer:fine)');
const EASE='cubic-bezier(.2,.8,.2,1)';
const anim=(el,k,o)=>{try{return el.animate(k,Object.assign({easing:EASE,fill:'backwards'},o))}catch(_){return null}};

/* ---------- roll: numbers count to their new value ---------- */
const ROLL=['ringPct','mpPct','wordsLeft','sentDone','paraDone','lWpm'];
const num=t=>{const m=/^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/.exec((t||'').trim());return m?{pre:m[1],v:parseFloat(m[2].replace(/,/g,'')),dp:(m[2].split('.')[1]||'').length,post:m[3],comma:m[2].includes(',')}:null};
function roll(el){
  // (MutationObserver reports after the fact, so the roll's own writes are recognised by their text, not a flag)
  let last=el.textContent,mine=new Set();
  new MutationObserver(()=>{
    const now=el.textContent;if(mine.has(now)){mine.clear();mine.add(now);return}
    const a=num(last),b=num(now);last=now;
    if(!on()||!a||!b||a.v===b.v||a.post!==b.post||el.offsetParent===null)return;
    cancelAnimationFrame(el._roll);const t0=performance.now(),ms=Math.min(900,380+Math.abs(b.v-a.v)*12);
    const fmt=v=>{let s=v.toFixed(b.dp);if(b.comma)s=Number(s).toLocaleString('en-AU',{minimumFractionDigits:b.dp,maximumFractionDigits:b.dp});return b.pre+s+b.post};
    const step=t=>{const k=Math.min(1,(t-t0)/ms),e=1-Math.pow(1-k,4),s=k<1?fmt(a.v+(b.v-a.v)*e):now;if(el.textContent!==s){mine.add(s);el.textContent=s}if(k<1)el._roll=requestAnimationFrame(step)};
    el._roll=requestAnimationFrame(step);
  }).observe(el,{childList:true,characterData:true,subtree:true});
}
ROLL.forEach(id=>{const el=$(id);if(el)roll(el)});

/* ---------- rise: headings come up word by word ---------- */
function split(h){
  if(h._fxw)return h._fxw;
  const words=[];
  for(const n of [...h.childNodes]){
    if(n.nodeType!==3||!n.textContent.trim())continue;
    const f=document.createDocumentFragment();
    n.textContent.split(/(\s+)/).forEach(w=>{if(!w)return;if(/^\s+$/.test(w)){f.appendChild(document.createTextNode(w));return}
      const m=document.createElement('span');m.className='fx-wm';const i=document.createElement('span');i.className='fx-w';i.textContent=w;m.appendChild(i);f.appendChild(m);words.push(i)});
    n.replaceWith(f);
  }
  h._fxw=words;return words;
}
function rise(scope){
  if(!on()||!scope)return;
  const hs=[...scope.querySelectorAll('h1,h2.sh,.set-mainhead h3,.scard>h3')].filter(h=>h.offsetParent!==null).slice(0,6);
  let d=0;
  for(const h of hs){
    if(h.querySelector('*:not(.fx-wm):not(.fx-w)'))continue; // keep headings with markup inside as they are
    h.classList.add('fx-rise');
    for(const w of split(h)){anim(w,[{transform:'translateY(105%)'},{transform:'none'}],{duration:620,delay:d});d+=45}
    d+=40;
  }
}
// a Settings section's rows, one after another
function cascade(panel){
  if(!on()||!panel)return;
  [...panel.querySelectorAll('.set,.mode')].filter(r=>r.offsetParent!==null).slice(0,14)
    .forEach((r,i)=>anim(r,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:420,delay:60+i*28}));
}
/* ---------- pages: each one moves its own way instead of the same wipe ----------
   Memorise, Stats and the Rubric guide sit in that order: going right slides the new page in from the right, going back
   slides it in from the left, with a slight zoom, and the titles rise after it. */
const VIEWQ={mem:'#viewMem .center',stats:'#viewStats .page',guide:'#viewGuide .gwrap'},ORDER=['mem','stats','guide'];
const unwipe=el=>{if(el){el.classList.remove('fx-wipe','fx-sweep','fx-side','fx-fadein');el.classList.add('fx-done')}};
if(self.FX&&FX.view){const v0=FX.view;FX.view=function(v,was){const r=v0.apply(this,arguments);
  if(v!==was&&VIEWQ[v]&&on()){const el=document.querySelector(VIEWQ[v]);unwipe(el);
    const dir=ORDER.indexOf(v)>=ORDER.indexOf(was)?1:-1;
    if(el)anim(el,[{opacity:0,transform:`translateX(${dir*48}px) scale(.985)`},{opacity:1,transform:'none'}],{duration:520});
    if(v==='stats')requestAnimationFrame(()=>{rise(el);[...el.querySelectorAll('.facts>div,.pbars>*')].slice(0,12).forEach((c,i)=>anim(c,[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:480,delay:120+i*40}))})}
  return r}}

/* ---------- dialogs: their own way in, and a way out ----------
   Settings zooms up from just below; the confirm box pops on a spring; the start picker drops from the top; the essay
   manager and upload rise from the bottom; How it works unfolds step by step; the command menu drops in.
   Closing: the dialog is hidden at once (nothing in the app waits), and a copy of it (no ids, inert) plays the way out. */
const KIND={setModal:'zoom',cfModal:'pop',modal:'drop',essayModal:'rise',upModal:'rise',howto:'unfold',cmdk:'cmd'};
const IN={
  zoom:[{opacity:0,transform:'translateY(18px) scale(.94)'},{opacity:1,transform:'none'}],
  drop:[{opacity:0,transform:'translateY(-28px)'},{opacity:1,transform:'none'}],
  rise:[{opacity:0,transform:'translateY(40px)'},{opacity:1,transform:'none'}],
  unfold:[{opacity:0,transform:'perspective(900px) rotateX(-14deg) translateY(-10px)',transformOrigin:'50% 0'},{opacity:1,transform:'none',transformOrigin:'50% 0'}],
  cmd:[{opacity:0,transform:'translateY(-12px) scale(.98)'},{opacity:1,transform:'none'}]};
const OUT={
  zoom:[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(10px) scale(.95)'}],
  pop:[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.9)'}],
  drop:[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-22px)'}],
  rise:[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(36px)'}],
  unfold:[{opacity:1,transform:'none',transformOrigin:'50% 0'},{opacity:0,transform:'perspective(900px) rotateX(10deg) translateY(-8px)',transformOrigin:'50% 0'}],
  cmd:[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-10px) scale(.98)'}],
  warp:[{opacity:1,transform:'none',filter:'none'},{opacity:0,transform:'scale(1.35)',filter:'blur(4px)'}]};
function popIn(sh){const sp=self.FX&&FX.spring?FX.spring(.86,1,{zeta:.42,ms:560}):[.86,1];
  try{sh.animate(sp.map((k,i)=>({transform:`scale(${k.toFixed(4)})`,opacity:Math.min(1,i/4)})),{duration:560,easing:'linear'})}catch(_){}}
// scroll positions, remembered so the copy shows the dialog exactly as it was (a hidden element reports 0)
addEventListener('scroll',e=>{const t=e.target;if(t&&t.nodeType===1&&t.closest&&t.closest('.modal'))t._fxst=t.scrollTop},{capture:true,passive:true});
function ghost(m,kind){
  const sheet=m.querySelector('.sheet');if(!sheet)return;
  const g=m.cloneNode(true);g.removeAttribute('id');g.hidden=false;g.classList.add('fx-ghost');g.setAttribute('aria-hidden','true');g.inert=true;
  const src=[m,...m.querySelectorAll('*')],dst=[g,...g.querySelectorAll('*')];
  dst.forEach((d,i)=>{if(d.id)d.removeAttribute('id');if(d.name&&d.type==='radio')d.name='fxg-'+d.name;const s=src[i];if(s&&s._fxst)d._fxst=s._fxst});
  body.appendChild(g);
  dst.forEach(d=>{if(d._fxst)d.scrollTop=d._fxst});
  const gs=g.querySelector('.sheet');
  const a=anim(gs,OUT[kind]||OUT.zoom,{duration:kind==='pop'?180:kind==='warp'?380:240,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
  const b=anim(g,[{opacity:1},{opacity:0}],{duration:260,easing:'linear',fill:'forwards'});
  const done=()=>g.remove();if(b)b.onfinish=done;setTimeout(done,400);
}
/* ---------- Jump to: hyperspace ---------- */
// opening Jump to pulls a field of stars in behind it; picking a result jumps: the stars stretch into streaks past you,
// the dialog flies towards you and the page you land on zooms in from the distance. About half a second, then gone.
let warpCv=null,warpRaf=0;
function warp(dir){ // dir 1: out past you (a jump); -1: in towards the middle (opening)
  if(!on())return;cancelAnimationFrame(warpRaf);if(warpCv)warpCv.remove();
  const cv=document.createElement('canvas');cv.className='fx-warp';cv.setAttribute('aria-hidden','true');warpCv=cv;
  const dpr=Math.min(2,devicePixelRatio||1),W=innerWidth,H=innerHeight;cv.width=W*dpr;cv.height=H*dpr;body.appendChild(cv);
  const g=cv.getContext('2d');g.scale(dpr,dpr);
  const cs=getComputedStyle(body),acc=cs.getPropertyValue('--accent').trim()||'#0ea5e9',ink=body.classList.contains('dark')?'#e5e7eb':'#334155';
  const cx=W/2,cy=H*.42,R=Math.hypot(W,H)/2,N=dir>0?170:110,stars=[];
  for(let i=0;i<N;i++)stars.push({a:Math.random()*Math.PI*2,r:.04+Math.random()*.96,w:.6+Math.random()*1.6,c:Math.random()<.35?acc:ink});
  const T=dir>0?620:460,t0=performance.now();
  const frame=t=>{const k=Math.min(1,(t-t0)/T);g.clearRect(0,0,W,H);
    const ease=dir>0?k*k*k:1-Math.pow(1-k,3),fade=dir>0?(k<.7?1:1-(k-.7)/.3):(k<.6?k/.6*.8:.8*(1-(k-.6)/.4));
    for(const s of stars){
      let r0,r1;
      if(dir>0){r0=s.r*R*(1+ease*2.4);r1=r0*(1+.02+ease*.9)}            // streaks stretch outwards, longer as you speed up
      else{r1=s.r*R*(1-ease*.85);r0=r1*(1-(1-ease)*.35)}                // stars drift in and settle towards the middle
      const ca=Math.cos(s.a),sa=Math.sin(s.a);
      g.globalAlpha=Math.max(0,fade)*(.35+s.r*.65);g.strokeStyle=s.c;g.lineWidth=s.w*(dir>0?1+ease:1);g.lineCap='round';
      g.beginPath();g.moveTo(cx+ca*r0,cy+sa*r0);g.lineTo(cx+ca*r1,cy+sa*r1);g.stroke()}
    if(k<1)warpRaf=requestAnimationFrame(frame);else{cv.remove();if(warpCv===cv)warpCv=null}};
  warpRaf=requestAnimationFrame(frame);
}
let jumpT=0;
const cmdkIn=$('cmdkInput'),cmdkList=$('cmdkList');
if(cmdkIn)cmdkIn.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&cmdkList&&cmdkList.querySelector('.co'))jumpT=performance.now()},true);
if(cmdkList)cmdkList.addEventListener('click',e=>{if(e.target.closest('.co'))jumpT=performance.now()},true);
const jumping=()=>performance.now()-jumpT<300;
// the page you land on comes in from the distance
function arrive(){const m=[...document.querySelectorAll('main.view')].find(v=>v.getBoundingClientRect().width>0);if(!m)return;
  anim(m,[{transform:'scale(.92)',opacity:.2,filter:'blur(6px)'},{transform:'none',opacity:1,filter:'none'}],{duration:520,delay:120,easing:'cubic-bezier(.16,1,.3,1)'})}

for(const[id,kind]of Object.entries(KIND)){
  const m=$(id);if(!m)continue;let was=m.hidden;
  new MutationObserver(()=>{const now=m.hidden;if(now===was)return;was=now;if(!on())return;
    const sh=m.querySelector('.sheet');if(!sh)return;
    if(now){if(id==='cmdk'&&jumping()){ghost(m,'warp');warp(1);setTimeout(arrive,20)}else ghost(m,kind);return}
    if(id==='cmdk')warp(-1);
    unwipe(sh);
    if(kind==='pop')popIn(sh);else anim(sh,IN[kind]||IN.zoom,{duration:kind==='rise'?460:420});
    if(kind==='unfold')[...sh.querySelectorAll('.steps>li')].forEach((li,i)=>anim(li,[{opacity:0,transform:'translateX(-12px)'},{opacity:1,transform:'none'}],{duration:400,delay:160+i*70}));
    if(kind==='drop')[...sh.querySelectorAll('.sbig')].forEach((b,i)=>anim(b,[{opacity:0,transform:'translateY(-10px)'},{opacity:1,transform:'none'}],{duration:380,delay:120+i*60}));
  }).observe(m,{attributes:true,attributeFilter:['hidden']});
}
// Settings opens through FX.sheet (a circle wipe): on Medium and High it zooms instead (above), so the wipe is dropped
// the outline sheet (iPad-width layouts and narrow windows): slides in from the right, and back out when closed
let railBox=null;
if(self.FX&&FX.sheet){const s0=FX.sheet;FX.sheet=function(el,side){const r=s0.apply(this,arguments);
  if(on()&&el&&el.closest&&el.closest('#setModal'))unwipe(el);
  if(on()&&el&&el.id==='colR'){unwipe(el);anim(el,[{transform:'translateX(56px)',opacity:0},{transform:'none',opacity:1}],{duration:440});
    requestAnimationFrame(()=>{const b=el.getBoundingClientRect(),cs=getComputedStyle(el);railBox=b.width?{b,bg:cs.backgroundColor,br:cs.borderRadius,sh:cs.boxShadow,bl:cs.borderLeft}:null})}
  return r}}
if(self.FX&&FX.unsheet){const u0=FX.unsheet;FX.unsheet=function(el){const r=u0.apply(this,arguments);
  if(on()&&el&&el.id==='colR'&&railBox){const{b,bg,br,sh,bl}=railBox,g=el.cloneNode(true);
    g.removeAttribute('id');g.querySelectorAll('[id]').forEach(d=>d.removeAttribute('id'));g.classList.add('fx-ghost');g.setAttribute('aria-hidden','true');g.inert=true;
    Object.assign(g.style,{position:'fixed',left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px',margin:'0',background:bg,borderRadius:br,boxShadow:sh,borderLeft:bl,display:'block',overflow:'hidden',zIndex:'45'});
    body.appendChild(g);const a=anim(g,[{transform:'none',opacity:1},{transform:'translateX(64px)',opacity:0}],{duration:260,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
    const done=()=>g.remove();if(a)a.onfinish=done;setTimeout(done,400)}
  return r}}

/* ---------- the Rubric guide ---------- */
let io=null;
function guide(){
  const g=$('gmain');if(!on()||!g)return;
  const hero=g.querySelector('.ghero')||g.firstElementChild;
  rise(hero||g);
  // the format facts and the NESA verbs pop in one after another
  [...g.querySelectorAll('.fmt>div,.chips.verbs>span,.glinks>.btn')].slice(0,30)
    .forEach((c,i)=>anim(c,[{opacity:0,transform:'translateY(8px) scale(.94)'},{opacity:1,transform:'none'}],{duration:440,delay:220+i*32}));
  // the rest of the page reveals as it scrolls into view: each section rises, its rubric keywords are highlighted with a
  // marker sweep, and bars fill
  if(io)io.disconnect();
  io=new IntersectionObserver(es=>{for(const e of es){if(!e.isIntersecting)continue;const s=e.target;io.unobserve(s);if(!on()){s.classList.remove('fx-wait');continue}
    s.classList.remove('fx-wait');anim(s,[{opacity:0,transform:'translateY(28px)'},{opacity:1,transform:'none'}],{duration:700});
    [...s.querySelectorAll('mark.rk')].slice(0,40).forEach((m,i)=>{m.classList.add('fx-mark');m.style.animationDelay=(300+i*40)+'ms'});
    [...s.querySelectorAll('h3,.tag')].slice(0,8).forEach((t,i)=>anim(t,[{opacity:0,transform:'translateX(-10px)'},{opacity:1,transform:'none'}],{duration:480,delay:150+i*50}));
  }},{rootMargin:'0px 0px -12% 0px',threshold:.06});
  [...g.querySelectorAll('.gsec')].forEach((s,i)=>{if(i===0&&s===hero)return;const r=s.getBoundingClientRect();if(r.top<innerHeight*.9){[...s.querySelectorAll('mark.rk')].slice(0,40).forEach((m,j)=>{m.classList.add('fx-mark');m.style.animationDelay=(500+j*40)+'ms'});return}s.classList.add('fx-wait');io.observe(s)});
  // the module list: the chosen one's marker slides there (CSS), the list itself cascades on first show
  const nav=$('gnav');if(nav&&!nav._fxd){nav._fxd=1;[...nav.children].slice(0,14).forEach((b,i)=>anim(b,[{opacity:0,transform:'translateX(-8px)'},{opacity:1,transform:'none'}],{duration:380,delay:i*30}))}
}
const gmain=$('gmain');
if(gmain)new MutationObserver(()=>{if(body.classList.contains('view-guide'))requestAnimationFrame(guide)}).observe(gmain,{childList:true});
// High: a thin bar along the top shows how far down the guide you've read
let gbar=null;
addEventListener('scroll',()=>{
  if(!high()||!body.classList.contains('view-guide')){if(gbar){gbar.remove();gbar=null}return}
  if(!gbar){gbar=document.createElement('div');gbar.className='fx-gbar';gbar.setAttribute('aria-hidden','true');body.appendChild(gbar)}
  const h=document.documentElement.scrollHeight-innerHeight;gbar.style.transform=`scaleX(${h>0?Math.min(1,scrollY/h).toFixed(4):0})`;
},{passive:true});
const setTabs=$('setTabs');
if(setTabs)setTabs.addEventListener('click',e=>{if(!e.target.closest('[role=tab]'))return;requestAnimationFrame(()=>{const p=document.querySelector('#setModal .spanel:not([hidden])');if(p){rise(document.querySelector('#setModal .set-mainhead'));cascade(p)}})});
const setModal=$('setModal');
if(setModal)new MutationObserver(()=>{if(!setModal.hidden)requestAnimationFrame(()=>{rise(setModal);cascade(setModal.querySelector('.spanel:not([hidden])'))})}).observe(setModal,{attributes:true,attributeFilter:['hidden']});
const statTabs=$('statTabs');
if(statTabs)statTabs.addEventListener('click',e=>{if(!e.target.closest('[role=tab]'))return;requestAnimationFrame(()=>rise(document.querySelector('.stpanel:not([hidden])')))});

/* ---------- wave: a sentence learnt ripples along the strip ---------- */
const strip=$('strip');
if(strip)new MutationObserver(()=>{
  if(!on())return;const all=[...strip.querySelectorAll('i')],c=all.findIndex(i=>i.classList.contains('pop'));if(c<0)return;
  all.forEach((i,k)=>{const d=Math.abs(k-c);if(!d||d>10)return;anim(i,[{transform:'scaleY(1)'},{transform:'scaleY('+(2.1-d*.1).toFixed(2)+')'},{transform:'scaleY(1)'}],{duration:520,delay:120+d*38,fill:'none'})});
}).observe(strip,{childList:true});

/* ---------- Medium and High: theme reveal, sliding option highlight, a burst for each paragraph learnt ---------- */
// a new theme spreads out in a circle from where you clicked (where the browser has view transitions)
const th=$('sTheme');
if(th)th.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!on()||!b||b.classList.contains('on')||!document.startViewTransition||e._fx3||typeof th.onclick!=='function')return;
  e.stopImmediatePropagation();const x=e.clientX||innerWidth/2,y=e.clientY||innerHeight/2,h=th.onclick;
  const r=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  let vt;try{vt=document.startViewTransition(()=>{e._fx3=1;h.call(th,e)})}catch(_){h.call(th,e);return}
  vt.ready.then(()=>{try{document.documentElement.animate({clipPath:['circle(0px at '+x+'px '+y+'px)','circle('+r+'px at '+x+'px '+y+'px)']},{duration:700,easing:'cubic-bezier(.65,0,.35,1)',pseudoElement:'::view-transition-new(root)'})}catch(_){}}).catch(()=>{});
},true);
// the highlight of a choice slides across to the new option instead of jumping
const segOld=new WeakMap();
document.addEventListener('pointerdown',e=>{const sg=e.target.closest&&e.target.closest('.seg');if(sg){const o=sg.querySelector('button.on');segOld.set(sg,o?o.getBoundingClientRect():null)}},true);
document.addEventListener('click',e=>{
  const sg=e.target.closest&&e.target.closest('.seg');if(!sg||!on())return;const from=segOld.get(sg);segOld.delete(sg);if(!from)return;
  requestAnimationFrame(()=>{const n=sg.querySelector('button.on');if(!n)return;const to=n.getBoundingClientRect();if(Math.abs(to.left-from.left)<2&&Math.abs(to.top-from.top)<2)return;
    const sr=sg.getBoundingClientRect(),cs=getComputedStyle(n),p=document.createElement('i');p.className='fx-pill';p.setAttribute('aria-hidden','true');
    Object.assign(p.style,{left:(to.left-sr.left)+'px',top:(to.top-sr.top)+'px',width:to.width+'px',height:to.height+'px',background:cs.backgroundColor,boxShadow:cs.boxShadow,borderRadius:cs.borderRadius});
    sg.classList.add('fx-pilled');sg.prepend(p);
    const sp=self.FX&&FX.spring?FX.spring(0,1,{zeta:.62,ms:480}):[0,1],dx=from.left-to.left,dy=from.top-to.top,sx=from.width/to.width;
    const an=anim(p,sp.map(k=>({transform:'translate('+(dx*(1-k)).toFixed(2)+'px,'+(dy*(1-k)).toFixed(2)+'px) scaleX('+(sx+(1-sx)*k).toFixed(4)+')'})),{duration:480,easing:'linear',fill:'none'});
    const done=()=>{p.remove();if(!sg.querySelector('.fx-pill'))sg.classList.remove('fx-pilled')};if(an)an.onfinish=done;setTimeout(done,600)});
});
// sparks fly from the progress ring when a paragraph is learnt (only straight after you answer, never on loading or
// switching essays), and a bigger burst at 100%
let lastAct=0;addEventListener('keydown',()=>{lastAct=performance.now()},true);addEventListener('pointerup',()=>{lastAct=performance.now()},true);
function burst(el,n,big){
  if(!on()||!el)return;const r=el.getBoundingClientRect();if(!r.width)return;const cx=r.left+r.width/2,cy=r.top+r.height/2;
  const box=document.createElement('div');box.className='fx-burst';box.setAttribute('aria-hidden','true');body.appendChild(box);
  for(let i=0;i<n;i++){const d=document.createElement('i'),ang=(i/n)*Math.PI*2+Math.random()*.5,dist=(big?90:56)+Math.random()*(big?90:40),sz=3+Math.random()*(big?5:3);
    d.style.cssText='left:'+cx+'px;top:'+cy+'px;width:'+sz.toFixed(1)+'px;height:'+sz.toFixed(1)+'px'+(i%3===1?';border-radius:1px':'');if(i%4===3)d.classList.add('alt');box.appendChild(d);
    const tx=Math.cos(ang)*dist,ty=Math.sin(ang)*dist;
    anim(d,[{transform:'translate(-50%,-50%) scale(0)',opacity:1},{transform:'translate(calc(-50% + '+(tx*.7).toFixed(1)+'px),calc(-50% + '+(ty*.7).toFixed(1)+'px)) scale(1.2) rotate(90deg)',opacity:1,offset:.45},{transform:'translate(calc(-50% + '+tx.toFixed(1)+'px),calc(-50% + '+(ty+24).toFixed(1)+'px)) scale(.4) rotate(200deg)',opacity:0}],{duration:(big?1100:800)+Math.random()*250,easing:'cubic-bezier(.15,.7,.3,1)',fill:'forwards'})}
  anim(el,[{transform:'scale(1)'},{transform:'scale(1.14)'},{transform:'scale(1)'}],{duration:520,fill:'none'});
  setTimeout(()=>box.remove(),1500);
}
const pd=$('paraDone'),rp=$('ringPct');let pdv=null,pdOf=null;
const pdRead=()=>{const m=/^(\d+) of (\d+)/.exec(pd.textContent||'');return m?[+m[1],+m[2]]:null};
if(pd){const v=pdRead();if(v){pdv=v[0];pdOf=v[1]}
  new MutationObserver(()=>{const v=pdRead();if(!v)return;const was=pdv,of=pdOf;pdv=v[0];pdOf=v[1];
    if(was==null||of!==v[1]||v[0]!==was+1||performance.now()-lastAct>4000)return;
    const all=v[0]===v[1];setTimeout(()=>burst(rp,all?34:16,all),260);
  }).observe(pd,{childList:true,characterData:true,subtree:true})}

/* ---------- High: magnet, sheen, tilt, click rings (mouse and trackpad only) ---------- */
const MAG='.btn.primary,.nav,.ibtn,.sbig';
let magEl=null;
function magOff(el){if(!el)return;const t=el._mag||[0,0];el._mag=null;
  const sp=self.FX&&FX.spring?FX.spring(1,0,{ms:520}):[1,0];
  try{el.animate(sp.map(k=>({translate:(t[0]*k).toFixed(2)+'px '+(t[1]*k).toFixed(2)+'px'})),{duration:520,easing:'linear'})}catch(_){}
  el.style.translate=''}
const TILT='.sbig,.facts>div,.mode,.mopt';
let tiltEl=null;
function tiltOff(el){if(!el)return;el.style.transform='';el.style.transition='transform .45s '+EASE;setTimeout(()=>{if(el!==tiltEl)el.style.transition=''},460)}
// sheen: a small soft light inside the card or button under the pointer only (it never spreads across the page)
const SPOT='.sbig,.facts>div,.mode,.mopt,.btn,.nav,.mitem';
let spotEl=null;
const spotOff=el=>{if(el)el.classList.remove('fx-spot')};
addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||!FINE.matches)return;
  if(!high()){if(magEl){magOff(magEl);magEl=null}if(tiltEl){tiltOff(tiltEl);tiltEl=null}if(spotEl){spotOff(spotEl);spotEl=null}return}
  const m=e.target.closest&&e.target.closest(MAG);
  if(m!==magEl){magOff(magEl);magEl=m}
  if(m&&!m.disabled){const r=m.getBoundingClientRect(),k=m.classList.contains('sbig')?.06:.22,max=m.classList.contains('sbig')?3:7;
    const dx=Math.max(-max,Math.min(max,(e.clientX-r.left-r.width/2)*k)),dy=Math.max(-max,Math.min(max,(e.clientY-r.top-r.height/2)*k));
    m._mag=[dx,dy];m.style.translate=dx.toFixed(2)+'px '+dy.toFixed(2)+'px'}
  const t=e.target.closest&&e.target.closest(TILT);
  if(t!==tiltEl){tiltOff(tiltEl);tiltEl=t}
  if(t){const r=t.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;t.style.transition='transform .12s linear';
    t.style.transform='perspective(700px) rotateX('+(-y*5).toFixed(2)+'deg) rotateY('+(x*6).toFixed(2)+'deg)'}
  const sp=e.target.closest&&e.target.closest(SPOT);
  if(sp!==spotEl){spotOff(spotEl);spotEl=sp}
  if(sp&&!sp.disabled){const r=sp.getBoundingClientRect();sp.style.setProperty('--mx',(e.clientX-r.left).toFixed(0)+'px');sp.style.setProperty('--my',(e.clientY-r.top).toFixed(0)+'px');sp.classList.add('fx-spot')}
},{passive:true});
document.addEventListener('pointerleave',()=>{magOff(magEl);magEl=null;tiltOff(tiltEl);tiltEl=null;spotOff(spotEl);spotEl=null});
// a ring spreads from the click on buttons and cards
const RING='.btn,.sbig,.mopt,.mode,.nav,.ibtn,.mitem,.seg>button';
addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'||e.button!==0||!high())return;const t=e.target.closest&&e.target.closest(RING);if(!t||t.disabled)return;
  const r=t.getBoundingClientRect(),d=document.createElement('i');d.className='fx-ring';d.setAttribute('aria-hidden','true');
  const sz=Math.max(r.width,r.height)*1.1;d.style.cssText='left:'+e.clientX+'px;top:'+e.clientY+'px;width:'+sz.toFixed(0)+'px;height:'+sz.toFixed(0)+'px';body.appendChild(d);
  const a=anim(d,[{transform:'translate(-50%,-50%) scale(.1)',opacity:.55},{transform:'translate(-50%,-50%) scale(1)',opacity:0}],{duration:560,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'});
  const done=()=>d.remove();if(a)a.onfinish=done;setTimeout(done,700);
},{capture:true,passive:true});

self.FX2={level,rise,cascade,burst};
})();
