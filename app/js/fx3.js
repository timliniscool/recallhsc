/* RecallHSC · liquid glass, words that sweep in together, and haptics.
   Liquid glass (computers with a mouse or trackpad, any Graphics level but Low; body.fx-pc is set by js/fx2.js):
     the banners (hints, "Switched to…", tooltips, update and invitation bars) are clear glass that bends what's behind
     it (an SVG displacement filter where the browser can use one in backdrop-filter), with a rim that catches the light
     on the side facing the pointer. A banner drops in like a bead of liquid and wobbles when its text changes.
     The sidebar's selected page and essay sit on a glass pill that flows to the new choice, stretching as it goes,
     leans towards the item under the pointer and squishes when pressed.
   Words (every device, while the signature effects run in full): a new prompt's words sweep in together, left to right,
     the new words' underline with them (no more plain words first, then the highlight a moment later).
   Haptics (phones only, never iPads or computers; a light tap, never a buzz): Check right, Check wrong, a paragraph or
     the whole essay learnt, and tapping a word in Tap words. Android vibrates; on iPhone (iOS 18+) a hidden switch
     gives the system tick.
   Reduced motion turns the motion off (the glass stays, still). Test hooks: .lg-pill, .fx-wd, FX3.haptic, FX3.refract. */
(function(){
'use strict';
const body=document.body,$=id=>document.getElementById(id),UA=navigator.userAgent;
const IPAD=/iPad/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1);
const PHONE=!IPAD&&(/iPhone|iPod/.test(UA)||/Android.*Mobile/.test(UA)||(matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600));
const full=()=>body.classList.contains('fx-full')&&!self.RECALL_REDUCE;
const glassOn=()=>body.classList.contains('fx-pc')&&body.classList.contains('gfx-high')&&!body.classList.contains('hc'); // backdrop blurs cost GPU time: High only
const spring=(a,b,o)=>self.FX&&FX.spring?FX.spring(a,b,o):[a,b];
const anim=(el,k,o)=>{try{return el.animate(k,o)}catch(_){return null}};

/* ---------- words sweep in together ---------- */
const prompt=$('prompt');
function sweep(){
  if(!prompt||self.__FX2_OFF||!full()||!prompt.classList.contains('enter')||prompt.querySelector('.fx-wd'))return;
  if(!prompt.querySelector('mark.fx-chunk'))return; // only the build prompt (old words + the new chunk)
  const tw=document.createTreeWalker(prompt,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement&&n.parentElement.closest('.phint')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const nodes=[];while(tw.nextNode())nodes.push(tw.currentNode);
  let i=0;const words=[];
  for(const n of nodes){const parts=n.nodeValue.split(/(\s+)/);if(parts.length<2&&!parts[0].trim())continue;
    const f=document.createDocumentFragment();
    for(const p of parts){if(!p)continue;if(/^\s+$/.test(p)){f.appendChild(document.createTextNode(p));continue}
      const s=document.createElement('span');s.className='fx-wd';s.textContent=p;s.style.setProperty('--i',i++);f.appendChild(s);words.push(s)}
    n.parentNode.replaceChild(f,n)}
  const n=words.length,step=n>1?Math.min(22,420/n):0;
  body.classList.add('fx-words');
  words.forEach((w,k)=>anim(w,[{opacity:0,filter:'blur(5px)',top:'.42em'},{opacity:1,filter:'blur(0)',top:'0'}],{duration:440,delay:k*step,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'}));
}
if(prompt)new MutationObserver(sweep).observe(prompt,{childList:true});

/* ---------- haptics (phones only) ---------- */
let ios=null;
function iosTick(){ // iOS 18+: toggling a switch control gives the system haptic; nothing on older versions
  if(!ios){const l=document.createElement('label');l.setAttribute('aria-hidden','true');l.style.cssText='position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const c=document.createElement('input');c.type='checkbox';c.setAttribute('switch','');c.tabIndex=-1;l.appendChild(c);body.appendChild(l);ios=l}
  try{ios.click()}catch(_){}
}
let lastBuzz=0;
function haptic(kind){
  if(!PHONE)return false;const now=performance.now();if(now-lastBuzz<90)return false;lastBuzz=now;
  const pat={tick:8,ok:12,bad:[10,60,10],big:[14,40,22]}[kind]||8;
  if(navigator.vibrate){try{navigator.vibrate(pat)}catch(_){}}
  else if(/iPhone|iPod/.test(UA)){iosTick();if(Array.isArray(pat))setTimeout(iosTick,pat[0]+pat[1])}
  return true;
}
const card=$('card');
if(card)new MutationObserver(()=>{if(card.classList.contains('flash-ok'))haptic('ok');else if(card.classList.contains('flash-bad'))haptic('bad')}).observe(card,{attributes:true,attributeFilter:['class']});
const pd=$('paraDone');let pdv=null;
if(pd){const rd=()=>{const m=/^(\d+) of (\d+)/.exec(pd.textContent||'');return m?+m[1]:null};pdv=rd();
  new MutationObserver(()=>{const v=rd();if(v!=null&&pdv!=null&&v===pdv+1)setTimeout(()=>haptic('big'),140);pdv=v}).observe(pd,{childList:true,characterData:true,subtree:true})}
const chRow=$('chRow');
if(chRow)chRow.addEventListener('click',e=>{if(e.target.closest('.ch'))haptic('tick')});

/* ---------- liquid glass ---------- */
// refraction: where backdrop-filter can take an SVG filter (Chromium), the glass bends what's behind it a little
const REFRACT=(()=>{try{return /Chrome\//.test(UA)&&CSS.supports('backdrop-filter','url(#lg-refract) blur(2px)')}catch(_){return false}})();
if(REFRACT){
  const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('width','0');svg.setAttribute('height','0');svg.style.cssText='position:absolute;width:0;height:0';
  svg.innerHTML='<filter id="lg-refract" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">'+
    '<feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="11" result="n"/>'+
    '<feGaussianBlur in="n" stdDeviation="3" result="nb"/>'+
    '<feDisplacementMap in="SourceGraphic" in2="nb" scale="34" xChannelSelector="R" yChannelSelector="G" result="d"/>'+
    '<feGaussianBlur in="d" stdDeviation="0.6"/></filter>';
  body.appendChild(svg);body.classList.add('lg-refract');
}
// the rim catches the light on the side facing the pointer, and a soft highlight sits under it
const GLASS='#cmdk:not([hidden]) .sheet.cmdk,.menu-pop:not([hidden]),.toast.show,.tip.show,.updbar:not([hidden]),.hwoffer:not([hidden]),.betainvite:not([hidden]),.lg-pill';
let px=-1e4,py=-1e4,graf=0;
function light(){graf=0;if(!glassOn())return;
  for(const el of document.querySelectorAll(GLASS)){const r=el.getBoundingClientRect();if(!r.width)continue;
    const x=px-r.left,y=py-r.top,a=Math.atan2(py-(r.top+r.height/2),px-(r.left+r.width/2))*180/Math.PI+90;
    el.style.setProperty('--lx',x.toFixed(0)+'px');el.style.setProperty('--ly',y.toFixed(0)+'px');el.style.setProperty('--la',a.toFixed(1)+'deg');
    const d=Math.hypot(Math.max(r.left-px,0,px-r.right),Math.max(r.top-py,0,py-r.bottom));el.style.setProperty('--lp',Math.max(.25,1-d/600).toFixed(3))}}
addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;px=e.clientX;py=e.clientY;if(!graf)graf=requestAnimationFrame(light)},{passive:true});
// a banner drops in like a bead of liquid; new text in a banner that's already up makes it wobble
const toast=$('toast');
if(toast){let was=false,txt='';
  new MutationObserver(()=>{const on=toast.classList.contains('show');if(!glassOn()||!full()){was=on;txt=toast.textContent;return}
    if(on&&!was){light();anim(toast,spring(0,1,{zeta:.5,ms:620}).map((k,i,a)=>({scale:(.55+.45*k).toFixed(4)+' '+(.35+.65*k).toFixed(4),opacity:Math.min(1,i/(a.length*.25))})),{duration:620,easing:'linear'})}
    else if(on&&was&&toast.textContent!==txt)anim(toast,spring(0,1,{zeta:.35,ms:520}).map(k=>{const w=(1-k);return{scale:(1+.06*w).toFixed(4)+' '+(1-.08*w).toFixed(4)}}),{duration:520,easing:'linear'});
    was=on;txt=toast.textContent;
  }).observe(toast,{attributes:true,attributeFilter:['class'],childList:true,characterData:true,subtree:true})}
// the sidebar's glass pill: one under the chosen page, one under the chosen essay
function pill(box,sel,items){
  if(!box)return;let p=null,cur=null,lean=0,busy=null;
  const place=(el,go)=>{
    if(!glassOn()){if(p){p.remove();p=null;box.classList.remove('lg-host')}cur=null;return}
    if(!el||!el.offsetParent){if(p)p.style.opacity='0';cur=null;return}
    if(!p||!p.isConnected){if(!p){p=document.createElement('i');p.className='lg-pill';p.setAttribute('aria-hidden','true')}else go=false;box.classList.add('lg-host');box.prepend(p)}
    const bx=box.getBoundingClientRect(),r=el.getBoundingClientRect(),x=r.left-bx.left+box.scrollLeft,y=r.top-bx.top+box.scrollTop;
    const from=cur&&p.isConnected?{x:parseFloat(p.style.left),y:parseFloat(p.style.top),h:parseFloat(p.style.height)}:null;
    Object.assign(p.style,{left:x+'px',top:y+'px',width:r.width+'px',height:r.height+'px',opacity:'1'});
    if(go&&from&&full()&&(Math.abs(from.y-y)>1||Math.abs(from.x-x)>1)){const dy=from.y-y,dx=from.x-x,st=Math.min(.5,Math.abs(dy)/(r.height*6));
      if(busy)busy.cancel();
      busy=anim(p,spring(0,1,{zeta:.58,ms:560}).map(k=>{const s=Math.sin(Math.min(1,k)*Math.PI)*st;return{transform:'translate('+(dx*(1-k)).toFixed(2)+'px,'+(dy*(1-k)).toFixed(2)+'px) scale('+(1-s*.25).toFixed(4)+','+(1+s).toFixed(4)+')'}}),{duration:560,easing:'linear'})}
    cur=el};
  const sync=go=>place(box.querySelector(sel),go);
  new MutationObserver(()=>requestAnimationFrame(()=>sync(true))).observe(box,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  addEventListener('resize',()=>sync(false));new MutationObserver(()=>requestAnimationFrame(()=>sync(false))).observe(body,{attributes:true,attributeFilter:['class']});
  // it leans a little towards the item under the pointer, and squishes when you press
  box.addEventListener('pointermove',e=>{if(!p||!cur||e.pointerType!=='mouse'||!full())return;const t=e.target.closest(items);
    const want=t&&t!==cur?Math.max(-5,Math.min(5,(t.getBoundingClientRect().top-cur.getBoundingClientRect().top)*.08)):0;
    if(Math.abs(want-lean)>.5){lean=want;p.style.translate='0 '+lean.toFixed(1)+'px'}});
  box.addEventListener('pointerleave',()=>{lean=0;if(p)p.style.translate=''});
  box.addEventListener('pointerdown',e=>{if(!p||!full()||e.button!==0)return;const t=e.target.closest(items);if(!t)return;
    anim(p,spring(0,1,{zeta:.4,ms:480}).map(k=>{const w=1-k;return{scale:(1+.035*w).toFixed(4)+' '+(1-.09*w).toFixed(4)}}),{duration:480,easing:'linear'})});
  sync(false);
}
pill(document.querySelector('.side-pages'),'.nav.on','.nav');
pill($('essPop'),'.eitem.on','.eitem');

// inside the dropdowns and Jump to, a glass pill flows to the item under the pointer (or chosen with the arrow keys)
function hoverPill(box,items,selSel){
  if(!box)return;let p=null,at=null,busy=null;
  const go=el=>{
    if(!glassOn()||!el||!el.offsetParent){if(p)p.style.opacity='0';at=null;return}
    if(!p||!p.isConnected){p=p||document.createElement('i');p.className='lg-pill lg-hover';p.setAttribute('aria-hidden','true');box.classList.add('lg-host');box.prepend(p);at=null}
    const bx=box.getBoundingClientRect(),r=el.getBoundingClientRect(),x=r.left-bx.left+box.scrollLeft,y=r.top-bx.top+box.scrollTop;
    const was=at&&p.style.opacity!=='0'?{x:parseFloat(p.style.left),y:parseFloat(p.style.top),h:parseFloat(p.style.height),w:parseFloat(p.style.width)}:null;
    Object.assign(p.style,{left:x+'px',top:y+'px',width:r.width+'px',height:r.height+'px',opacity:'1'});
    if(was&&full()&&(Math.abs(was.y-y)>1||Math.abs(was.x-x)>1)){const dy=was.y-y,dx=was.x-x,sy=was.h/r.height,st=Math.min(.35,Math.abs(dy)/(r.height*5));if(busy)busy.cancel();
      busy=anim(p,spring(0,1,{zeta:.62,ms:420}).map(k=>{const s=Math.sin(Math.min(1,k)*Math.PI)*st;return{transform:'translate('+(dx*(1-k)).toFixed(2)+'px,'+(dy*(1-k)).toFixed(2)+'px) scale('+(1-s*.2).toFixed(4)+','+((sy+(1-sy)*k)*(1+s)).toFixed(4)+')'}}),{duration:420,easing:'linear'})}
    at=el};
  box.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const t=e.target.closest(items);if(t&&t!==at&&box.contains(t))go(t)},{passive:true});
  box.addEventListener('pointerleave',()=>{const s=selSel&&box.querySelector(selSel);if(s)go(s);else if(p){p.style.opacity='0';at=null}});
  if(selSel)new MutationObserver(()=>{const s=box.querySelector(selSel);if(s&&s!==at)requestAnimationFrame(()=>go(s))}).observe(box,{subtree:true,attributes:true,attributeFilter:['aria-selected'],childList:true});
}
for(const m of document.querySelectorAll('.menu-pop'))hoverPill(m,'button:not(:disabled),label,a,[role=menuitem],.mopt');
hoverPill($('cmdkList'),'.co','.co[aria-selected="true"]');

/* ---------- High: Focus jumps to hyperspeed ---------- */
// turning Focus on (High graphics, computers): the whole page bends like a sheet being pulled into the jump. First it
// pinches back towards the middle as we speed up, then stretches out from the middle like a tunnel at light speed, with
// stars streaking past and a flash, then snaps flat. About 1.2 s, run frame by frame (nothing else can cancel it).
// The bend is an SVG displacement filter over the whole page (a radial map: each point moves along its line from the
// middle, more the further out it is). Medium keeps the "Locked in" rings.
const gfxHigh=()=>glassOn()&&body.classList.contains('gfx-high')&&full();
let hyperMap=null,hyperBusy=false;
function radialMap(){ // R/G = 0.5 + x/y offset from the middle, growing with distance (squared): a lens / tunnel
  if(hyperMap)return hyperMap;const n=256,c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d'),im=g.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=(x+.5)/n*2-1,dy=(y+.5)/n*2-1,r=Math.min(1,Math.hypot(dx,dy)/1.4142),f=r*r*.5+r*.5,a=Math.atan2(dy,dx);
    const i=(y*n+x)*4;im.data[i]=Math.round(127.5+127*Math.cos(a)*f);im.data[i+1]=Math.round(127.5+127*Math.sin(a)*f);im.data[i+2]=128;im.data[i+3]=255}
  g.putImageData(im,0,0);return hyperMap=c.toDataURL()}
function hyperFilter(W,H){
  let svg=$('fx-hyper-svg');const NS='http://www.w3.org/2000/svg';
  if(!svg){svg=document.createElementNS(NS,'svg');svg.id='fx-hyper-svg';svg.setAttribute('aria-hidden','true');svg.setAttribute('width','0');svg.setAttribute('height','0');svg.style.cssText='position:absolute;width:0;height:0';document.documentElement.appendChild(svg)}
  svg.innerHTML='<filter id="fx-hyper" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" width="'+W+'" height="'+H+'" color-interpolation-filters="sRGB">'+
    '<feImage href="'+radialMap()+'" x="0" y="0" width="'+W+'" height="'+H+'" preserveAspectRatio="none" result="m"/>'+
    '<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/>'+
    '<feGaussianBlur in="d" stdDeviation="0"/></filter>';
  return {disp:svg.querySelector('feDisplacementMap'),blur:svg.querySelector('feGaussianBlur')};
}
function hyperspeed(){
  if(hyperBusy)return;hyperBusy=true;
  const W=innerWidth,H=innerHeight,cx=W/2,cy=H/2,R=Math.hypot(W,H)/2;
  const f=hyperFilter(document.documentElement.clientWidth,Math.max(H,body.scrollHeight));
  // the stars and flash sit outside the page, so they don't bend with it
  const cv=document.createElement('canvas');cv.className='fx-hyper';cv.setAttribute('aria-hidden','true');
  const dpr=Math.min(2,devicePixelRatio||1);cv.width=W*dpr;cv.height=H*dpr;document.documentElement.appendChild(cv);
  const g=cv.getContext('2d');g.scale(dpr,dpr);
  const acc=getComputedStyle(body).getPropertyValue('--accent').trim()||'#0ea5e9',dark=body.classList.contains('dark');
  const ink=dark?'#f1f5f9':'#1e293b',st=[];
  for(let i=0;i<300;i++)st.push({a:Math.random()*Math.PI*2,r:.03+Math.pow(Math.random(),.7),w:.5+Math.random()*1.7,c:Math.random()<.4?acc:ink,s:.6+Math.random()*.8});
  const sy=scrollY,f0=body.style.filter;body.style.filter='url(#fx-hyper)';
  // the filter works in page coordinates: keep its middle on the middle of the screen
  {const im=f.disp.parentNode.querySelector('feImage');im.setAttribute('y',String(sy));im.setAttribute('height',String(H))}
  const T=1200,t0=performance.now();
  const frame=t=>{const k=Math.min(1,(t-t0)/T);
    // pinch back (0–35%), stretch out to light speed (35–62%), snap flat (62–100%)
    let s;if(k<.35)s=60*Math.sin(k/.35*Math.PI/2);else if(k<.62)s=60-260*Math.pow((k-.35)/.27,1.6);else s=-200*Math.pow(1-(k-.62)/.38,2.4);
    f.disp.setAttribute('scale',s.toFixed(1));f.blur.setAttribute('stdDeviation',(Math.max(0,-s)/60).toFixed(2));
    const sp=k<.6?Math.pow(k/.6,2):1-Math.pow((k-.6)/.4,1.4),fade=k<.08?k/.08:k>.82?1-(k-.82)/.18:1;
    g.clearRect(0,0,W,H);
    for(const q of st){const base=q.r*R*(1+k*1.5*q.s),len=3+sp*R*.6*q.s*q.r,ca=Math.cos(q.a),sa=Math.sin(q.a);
      g.globalAlpha=Math.max(0,fade)*(.25+q.r*.75)*Math.min(1,.3+sp);g.strokeStyle=q.c;g.lineWidth=q.w*(1+sp*1.3);g.lineCap='round';
      g.beginPath();g.moveTo(cx+ca*base,cy+sa*base);g.lineTo(cx+ca*(base+len),cy+sa*(base+len));g.stroke()}
    if(k>.52&&k<.72){const fl=1-Math.abs(k-.62)/.1;g.globalAlpha=Math.max(0,fl)*.5;const gr=g.createRadialGradient(cx,cy,0,cx,cy,R);gr.addColorStop(0,'#fff');gr.addColorStop(.4,acc);gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,W,H)}
    g.globalAlpha=1;
    if(k<1)requestAnimationFrame(frame);else{cv.remove();body.style.filter=f0;hyperBusy=false}};
  requestAnimationFrame(frame);
  setTimeout(()=>{if(hyperBusy){cv.remove();body.style.filter=f0;hyperBusy=false}},T+800); // never left bent
}
if(typeof self.lockIn==='function'){const lock0=self.lockIn;
  self.lockIn=function(x,y){if(!gfxHigh())return lock0.apply(this,arguments);hyperspeed()}}
self.hyperspeed=hyperspeed;

self.FX3={haptic,refract:REFRACT,phone:PHONE};
})();
