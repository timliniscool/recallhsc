/* RecallHSC · four signature effects, all in service of the study flow:
   1. Reveal: a new page (Memorise, Stats, Rubric guide), Settings and the outline sheet open with a clip-path wipe, a
      circle growing from the control that was tapped (or a sweep when there's no tap: a key, Back, a link); a new
      chunk of the essay wipes in left to right.
   2. Dust: an answer that passed dissolves into a few dozen sky-blue specks drifting up, on a small canvas over the
      answer box, while the next chunk is already there and the box is already taking keys (nothing waits for it).
   3. Momentum: buttons press in and spring back past their size a touch; Don can be flicked and settles back.
   4. Cylinder: "Choose a sentence" is a 3D drum (CSS 3D transforms), swiped with momentum, wheel and keys too.
   One switch for all of it, worked out in applyA11y (app.js) as a body class:
     fx-full  everything;
     fx-fade  lighter visuals switched on in Settings (or turned on because typing measured slow): each effect is a
              simple fade instead (no clip-path, no particles, no springs, a flat picker);
     fx-off   reduced motion (the device setting, or Settings): none of it.
   The tablet default of lighter visuals does NOT reduce these (as with the opening): they animate transform,
   opacity and clip-path only, and the dust is a ~600 ms canvas the size of the answer box.
   Hooks for tests are classes (fx-wipe / fx-sweep / fx-side / fx-fadein, fx-chunk, .fx-dust, fx-press / fx-spring, fx-flick,
   .cyl[data-pos], cyl-moving), never timings. */
(function(){
'use strict';
const $=id=>document.getElementById(id),body=document.body,root=document.documentElement;
const mode=()=>body.classList.contains('fx-off')?'off':body.classList.contains('fx-fade')?'fade':'full';
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const CAN_SCALE=!!(window.CSS&&CSS.supports&&CSS.supports('scale','1')&&Element.prototype.animate);
if(CAN_SCALE)root.classList.add('fx-scale'); // the CSS :active squash gives way to the spring only where it can run
// computers (a mouse or trackpad, not a touch device): the glass banners (css) and the extras in js/fx2.js and js/fx3.js,
// which load once the page is idle (js/features.js)
{const UA=navigator.userAgent;if(!(/iPad|iPhone|iPod|Android/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1)||!matchMedia('(hover:hover) and (pointer:fine)').matches))body.classList.add('fx-pc')}

/* a damped spring from a to b, sampled for a linear-eased keyframe animation (WAAPI runs it off the main thread) */
function spring(a,b,{zeta=.36,w=24,ms=560,n=28}={}){
  const wd=w*Math.sqrt(1-zeta*zeta),out=[];
  for(let i=0;i<=n;i++){const t=i/n*ms/1000,e=Math.exp(-zeta*w*t);out.push(b+(a-b)*e*(Math.cos(wd*t)+zeta*w/wd*Math.sin(wd*t)))}
  out[n]=b;return out;
}

/* ---------- 1. reveal ---------- */
let tap=null,kb=false;
addEventListener('pointerdown',e=>{tap={x:e.clientX,y:e.clientY,t:performance.now()};kb=false},{capture:true,passive:true});
addEventListener('keydown',e=>{if(!e.repeat)kb=true},true);
// where the wipe starts: the point just tapped, or the focused control when a key pressed it; otherwise no origin (a sweep)
function origin(){
  const now=performance.now();
  if(!kb&&tap&&now-tap.t<900)return{x:tap.x,y:tap.y};
  const a=document.activeElement;
  if(kb&&a&&a!==body&&a.id!=='ta'&&a.matches&&a.matches('button,[role=tab],a')){const r=a.getBoundingClientRect();if(r.width)return{x:r.left+r.width/2,y:r.top+r.height/2}}
  return null;
}
const FXC=['fx-wipe','fx-sweep','fx-side','fx-fadein','fx-done'];
function settle(el){el.classList.remove('fx-wipe','fx-sweep','fx-side','fx-fadein');el.classList.add('fx-done')}
// side: a sheet that comes in from the right sweeps from that edge when there's no tap to grow from
function reveal(el,o,side){
  if(!el)return;
  el.classList.remove(...FXC);clearTimeout(el._fxT);
  const m=mode();if(m==='off'||root.classList.contains('booting'))return;
  let cls='fx-fadein';
  if(m==='full'){
    const r=el.getBoundingClientRect();
    if(o&&r.width&&r.height){
      // the circle's radius reaches the farthest corner of the part that's on screen (a tall page below the fold
      // uncovers when the animation ends, unseen)
      const top=Math.max(r.top,0),bot=Math.min(r.bottom,innerHeight),left=Math.max(r.left,0),right=Math.min(r.right,innerWidth);
      const R=Math.hypot(Math.max(o.x-left,right-o.x),Math.max(o.y-top,bot-o.y))+4;
      el.style.setProperty('--fx-x',(o.x-r.left).toFixed(1)+'px');el.style.setProperty('--fx-y',(o.y-r.top).toFixed(1)+'px');el.style.setProperty('--fx-r',R.toFixed(1)+'px');
      cls='fx-wipe';
    }else cls=side?'fx-side':'fx-sweep';
  }
  void el.offsetWidth;el.classList.add(cls);
  const done=e=>{if(e&&e.target!==el)return;el.removeEventListener('animationend',done);clearTimeout(el._fxT);if(el.classList.contains(cls))settle(el)};
  el.addEventListener('animationend',done);el._fxT=setTimeout(done,900);
}
const VIEW_EL={mem:()=>document.querySelector('#viewMem .center'),stats:()=>document.querySelector('#viewStats .page'),guide:()=>document.querySelector('#viewGuide .gwrap')};
function view(v,was){
  if(v===was)return;
  for(const k in VIEW_EL){const el=VIEW_EL[k]();if(el&&k!==v){el.classList.remove(...FXC);clearTimeout(el._fxT)}}
  reveal(VIEW_EL[v]&&VIEW_EL[v](),origin());
}
const sheet=(el,side)=>reveal(el,origin(),side);
const unsheet=el=>{if(el){el.classList.remove(...FXC);clearTimeout(el._fxT)}};

/* ---------- 2. dust: the passed answer dissolves ---------- */
const DUST=['#0ea5e9','#38bdf8','#7dd3fc','#0284c7'];
let dust=null;
function stopDust(){if(!dust)return;cancelAnimationFrame(dust.raf);dust.c.remove();body.classList.remove('fx-dissolving');dust=null}
function dissolve(){
  stopDust();
  const m=mode();if(m==='off'||document.hidden)return false;
  // skipped where there's no typed text on show: handwriting (ink, not text), the plain answer box, tap-to-pick
  if(body.classList.contains('hw')||body.classList.contains('plain')||body.classList.contains('choice'))return false;
  const tEl=$('typed'),box=$('typebox'),node=tEl&&tEl.firstChild;
  if(!node||node.nodeType!==3||!node.data.trim())return false;
  const br=box.getBoundingClientRect();if(br.width<20||br.height<20||br.bottom<0||br.top>innerHeight)return false;
  // the words on show (the last 80 at most: a long answer is scrolled to its end), measured once
  const txt=node.data,rx=/\S+/g,words=[];let w;
  const starts=[];while((w=rx.exec(txt)))starts.push([w.index,w.index+w[0].length,w[0]]);
  const rg=document.createRange();
  for(const[a,b,s] of starts.slice(-80)){rg.setStart(node,a);rg.setEnd(node,b);const r=rg.getBoundingClientRect();
    if(r.width&&r.bottom>br.top+2&&r.top<br.bottom-2&&r.left<br.right)words.push({x:r.left-br.left,y:r.top-br.top,w:r.width,h:r.height,s})}
  if(!words.length)return false;
  const cs=getComputedStyle(tEl),zoom=br.width/Math.max(1,box.offsetWidth);
  const W=Math.ceil(br.width),H=Math.ceil(br.height),dpr=Math.min(2,devicePixelRatio||1);
  const c=document.createElement('canvas');c.className='fx-dust'+(m==='fade'?' fade':'');c.setAttribute('aria-hidden','true');
  c.width=Math.ceil(W*dpr);c.height=Math.ceil(H*dpr);c.style.cssText=`left:${br.left}px;top:${br.top}px;width:${W}px;height:${H}px`;
  // the words themselves, drawn once into a second canvas; each frame shows what the sweep hasn't reached yet
  const snap=document.createElement('canvas');snap.width=c.width;snap.height=c.height;
  const sx=snap.getContext('2d');sx.scale(dpr,dpr);sx.font=`${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize)*zoom}px ${cs.fontFamily}`;sx.fillStyle=cs.color;sx.textBaseline='middle';
  for(const q of words)sx.fillText(q.s,q.x,q.y+q.h/2);
  const x=c.getContext('2d');x.scale(dpr,dpr);x.drawImage(snap,0,0,W,H);
  document.body.appendChild(c);body.classList.add('fx-dissolving');
  if(m==='fade'){ // lighter visuals: the words just fade (CSS), no particles
    const me={c,raf:0};dust=me;setTimeout(()=>{if(dust===me)stopDust()},360);return true;
  }
  let x0=1e9,x1=0;for(const q of words){x0=Math.min(x0,q.x);x1=Math.max(x1,q.x+q.w)}
  const span=Math.max(1,x1-x0),N=clamp(Math.round(words.length*5),24,48),total=words.reduce((a,q)=>a+q.w,0),P=[];
  // particles spread over the words by width; each leaves when the sweep passes its spot
  for(let i=0;i<N;i++){let t=Math.random()*total,q=words[0];for(const k of words){if(t<k.w){q=k;break}t-=k.w}
    const px=q.x+Math.random()*q.w,py=q.y+q.h*(.25+Math.random()*.55);
    P.push({x:px,y:py,vx:(Math.random()-.5)*36,vy:-(28+Math.random()*70),r:1+Math.random()*1.6,d:(px-x0)/span*220,life:300+Math.random()*120,c:DUST[i%DUST.length]})}
  const t0=performance.now(),me={c,raf:0};dust=me;
  const f=now=>{if(dust!==me)return;const t=now-t0;x.clearRect(0,0,W,H);
    const sweep=x0+span*clamp(t/240,0,1); // the text goes left to right, under the specks
    if(sweep<x1+2){x.globalAlpha=1-clamp(t/600,0,1)*.4;x.drawImage(snap,sweep*dpr,0,(W-sweep)*dpr,H*dpr,sweep,0,W-sweep,H)}
    let live=false;
    for(const p of P){const a=t-p.d;if(a<0){live=true;continue}
      const k=a/p.life;if(k>=1)continue;live=true;const s=a/1000;
      x.globalAlpha=(1-k)*(1-k);x.fillStyle=p.c;x.beginPath();x.arc(p.x+p.vx*s+Math.sin(a/70+p.d)*1.5,p.y+p.vy*s-18*s*s,p.r*(1-k*.4),0,6.283);x.fill()}
    if(!live||t>700){stopDust();return}
    me.raf=requestAnimationFrame(f)};
  me.raf=requestAnimationFrame(f);
  return true;
}
// the next answer's first key clears what's left straight away: the dust never sits over new typing
const ta=$('ta');if(ta)ta.addEventListener('input',()=>{if(dust){dust.c.classList.add('out');const me=dust;setTimeout(()=>{if(dust===me)stopDust()},120)}});

/* ---------- 3. momentum: presses spring back ---------- */
const PRESS='.btn,.tb,.ibtn,.tbtn,.xbtn,.ch,.sbig,.mopt,.mitem,.stab,.ptab,.seg>button,.nav,.cyl-go';
const held=new WeakMap();
function press(b){
  const m=mode();if(m==='off'||held.has(b))return;
  const prev=b._fxSpring;if(prev){prev.cancel();b._fxSpring=null}
  b.classList.remove('fx-spring');b.classList.add('fx-press');
  const full=m==='full'&&CAN_SCALE,a=b.animate(full?{scale:['1','0.94']}:{opacity:[1,.62]},{duration:90,easing:'cubic-bezier(.3,.7,.4,1)',fill:'forwards'});
  held.set(b,{a,t:performance.now(),full});
}
function release(b){
  const st=held.get(b);if(!st)return;held.delete(b);
  const k=clamp((performance.now()-st.t)/90,0,1);st.a.cancel();b.classList.remove('fx-press');
  const a=st.full?b.animate(spring(1-.06*k,1).map(v=>({scale:v.toFixed(4)})),{duration:560,easing:'linear'}):b.animate({opacity:[1-.38*k,1]},{duration:200,easing:'ease-out'});
  b.classList.add('fx-spring');b._fxSpring=a;
  a.onfinish=a.oncancel=()=>{if(b._fxSpring===a){b._fxSpring=null;b.classList.remove('fx-spring')}};
}
document.addEventListener('pointerdown',e=>{
  if(e.button>0)return;const b=e.target.closest&&e.target.closest(PRESS);
  if(!b||b.disabled||b.getAttribute('aria-disabled')==='true')return;
  press(b);
  const up=()=>{removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);release(b)};
  addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true);
},{capture:true,passive:true});
// a key press on a focused button gives the same little push (Space / Enter)
document.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){const b=document.activeElement;if(b&&b.matches&&b.matches(PRESS)&&!b.disabled){press(b);setTimeout(()=>release(b),70)}}},true);

/* Don: pressed like a button, and he can be flicked. Dragged, he stretches out on a rubber band; let go, he flies with
   the flick's speed and a spring brings him home (rAF integration of translate/rotate; independent properties, so his
   own entrance transform is untouched). A resting palm while writing with the Pencil never moves him; neither do
   very large touches. A flick isn't a click (no cookie). */
(function don(){
  const cv=$('petCv'),pet=$('pet');if(!cv||!pet)return;
  let d=null,raf=0,px=0,py=0,vx=0,vy=0,eat=false;
  const paint=()=>{cv.style.translate=`${px.toFixed(1)}px ${py.toFixed(1)}px`;cv.style.rotate=clamp(px*.09+vx*.006,-16,16).toFixed(2)+'deg'};
  const band=v=>{const L=120,s=Math.sign(v),a=Math.abs(v);return s*L*(1-1/(a/L+1))};
  const home=()=>{cancelAnimationFrame(raf);px=py=vx=vy=0;cv.style.translate=cv.style.rotate='';pet.classList.remove('fx-flick')};
  function fly(){
    let last=performance.now();
    const step=now=>{let dt=Math.min(.05,(now-last)/1000);last=now;
      while(dt>0){const h=Math.min(dt,1/120);dt-=h;const k=150,c=2*.42*Math.sqrt(k); // under-damped: a bounce or two
        vx+=(-k*px-c*vx)*h;vy+=(-k*py-c*vy)*h;px+=vx*h;py+=vy*h}
      if(Math.abs(px)<.4&&Math.abs(py)<.4&&Math.hypot(vx,vy)<6){home();return}
      paint();raf=requestAnimationFrame(step)};
    raf=requestAnimationFrame(step);
  }
  cv.style.touchAction='none';
  cv.addEventListener('pointerdown',e=>{
    if(e.button>0||mode()==='off')return;
    if(e.pointerType==='touch'&&((+e.width||0)>40||(+e.height||0)>40||(body.classList.contains('hw')&&self.HW&&HW._penMode&&HW._penMode())))return;
    press(cv);if(mode()!=='full'){d={id:e.pointerId,still:true};return}
    cancelAnimationFrame(raf);
    d={id:e.pointerId,x:e.clientX-px*1.6,y:e.clientY-py*1.6,still:true,s:[[performance.now(),px,py]]};
    try{cv.setPointerCapture(e.pointerId)}catch(_){}
  });
  cv.addEventListener('pointermove',e=>{
    if(!d||e.pointerId!==d.id||d.x==null)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(d.still&&Math.hypot(dx,dy)<6)return;
    if(d.still){d.still=false;pet.classList.add('fx-flick');release(cv)}
    px=band(dx);py=band(dy);const now=performance.now();d.s.push([now,px,py]);while(d.s.length>2&&now-d.s[0][0]>90)d.s.shift();
    const o=d.s[0],dt=Math.max(.016,(now-o[0])/1000);vx=(px-o[1])/dt;vy=(py-o[2])/dt;paint();
  });
  const up=e=>{
    if(!d||e.pointerId!==d.id)return;const was=d;d=null;release(cv);
    if(was.still)return;
    eat=true;setTimeout(()=>{eat=false},400); // the click that follows a drag isn't a cookie
    vx=clamp(vx,-2400,2400);vy=clamp(vy,-2400,2400);fly();
  };
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  pet.addEventListener('click',e=>{if(eat&&e.target===cv){eat=false;e.stopPropagation();e.preventDefault()}},true);
  new MutationObserver(()=>{if(mode()!=='full'&&(px||py))home()}).observe(body,{attributes:true,attributeFilter:['class']});
})();

/* ---------- 4. the cylinder: choose where to start ----------
   A drum of rows (rotateX around a horizontal axis, CSS 3D), only ~13 rows in the DOM at a time whatever the essay's
   length (rows are added and removed as it turns; each frame moves one element, the drum). Drag or swipe with
   momentum (it snaps to a row), a mouse wheel or trackpad, or the keys: ↑ ↓, Page Up / Down (5), Home / End, Enter or
   Space to pick the row at the front. Tapping a row that isn't at the front turns it there; tapping the front row
   picks it. A listbox with aria-activedescendant for screen readers. Lighter visuals: a flat list that fades between
   rows. Reduced motion: no momentum or spin (it jumps). */
function cylinder(host,items,opt){
  opt=opt||{};
  const ROW=46,STEP=20,RAD=+(ROW/2/Math.tan(STEP/2*Math.PI/180)).toFixed(1),WIN=6,n=items.length;
  host.innerHTML='';host.className='cyl';host.tabIndex=0;host.setAttribute('role','listbox');host.setAttribute('aria-label',opt.label||'Choose');
  host.style.setProperty('--row',ROW+'px');host.style.setProperty('--rad',RAD+'px');
  const lens=document.createElement('div');lens.className='cyl-lens';lens.setAttribute('aria-hidden','true');
  const drum=document.createElement('div');drum.className='cyl-drum';
  host.append(lens,drum);
  const flat=()=>mode()!=='full';
  let pos=clamp(opt.start|0,0,n-1),goal=pos,vel=0,raf=0,rows=new Map(),front=-1,drag=null;
  function row(i){
    let el=rows.get(i);if(el)return el;
    el=document.createElement('div');el.className='cyl-row';el.id='cyl-'+i;el.setAttribute('role','option');el.dataset.i=i;
    el.innerHTML=opt.render(items[i],i);rows.set(i,el);drum.appendChild(el);return el;
  }
  function paint(){
    const f=flat(),lo=Math.max(0,Math.floor(pos)-WIN),hi=Math.min(n-1,Math.ceil(pos)+WIN);
    for(const[i,el] of rows)if(i<lo||i>hi){el.remove();rows.delete(i)}
    for(let i=lo;i<=hi;i++){const el=row(i),k=i-pos;
      // rows sit on the drum once (their own angle); only the drum turns. Flat: rows stacked, faded by distance
      const want=f?`translateY(${(i*ROW).toFixed(1)}px)`:`rotateX(${(-i*STEP)}deg) translateZ(${RAD}px)`;
      if(el._t!==want){el.style.transform=want;el._t=want}
      if(f){const o=Math.max(0,1-Math.abs(k)*.28).toFixed(2);if(el._o!==o){el.style.opacity=o;el._o=o}}else if(el._o){el.style.opacity='';el._o=''}
    }
    drum.style.transform=f?`translateY(${(-pos*ROW).toFixed(2)}px)`:`translateZ(${-RAD}px) rotateX(${(pos*STEP).toFixed(3)}deg)`;
    host.classList.toggle('flat',f);
    const fr=clamp(Math.round(pos),0,n-1);
    if(fr!==front){const old=rows.get(front);if(old){old.classList.remove('front');old.setAttribute('aria-selected','false')}
      front=fr;host.dataset.pos=fr;host.setAttribute('aria-activedescendant','cyl-'+fr);
      if(f&&mode()==='fade'&&!drag){drum.classList.remove('cyl-step');void drum.offsetWidth;drum.classList.add('cyl-step')}
      if(opt.onFront)opt.onFront(fr,items[fr])}
    for(const[i,el] of rows){const on=i===fr;if(el.classList.contains('front')!==on){el.classList.toggle('front',on);el.setAttribute('aria-selected',String(on))}}
  }
  function stop(){cancelAnimationFrame(raf);raf=0;host.classList.remove('cyl-moving')}
  // spin to a row: a critically damped spring (no momentum with reduced motion: it jumps)
  function go(i,inst){
    i=clamp(Math.round(i),0,n-1);goal=i;stop();
    if(inst||mode()==='off'||flat()){pos=i;vel=0;paint();return}
    host.classList.add('cyl-moving');let last=performance.now();
    const f=now=>{let dt=Math.min(.05,(now-last)/1000);last=now;
      while(dt>0){const h=Math.min(dt,1/120);dt-=h;const k=120,c=2*Math.sqrt(k);vel+=(-k*(pos-i)-c*vel)*h;pos+=vel*h}
      if(Math.abs(pos-i)<.002&&Math.abs(vel)<.02){pos=i;vel=0;paint();stop();return}
      paint();raf=requestAnimationFrame(f)};
    raf=requestAnimationFrame(f);
  }
  // let go with speed: coast (friction), with a rubber band past the ends, then settle on the nearest row
  function coast(){
    if(mode()!=='full'){go(pos,true);return}
    host.classList.add('cyl-moving');let last=performance.now();
    const f=now=>{const dt=Math.min(.05,(now-last)/1000);last=now;
      pos+=vel*dt;vel*=Math.exp(-dt*3.2);
      if(pos<0||pos>n-1){vel*=Math.exp(-dt*18);if(Math.abs(vel)<4){go(clamp(pos,0,n-1));return}}
      if(Math.abs(vel)<2.2){go(pos);return}
      goal=Math.round(pos);
      paint();raf=requestAnimationFrame(f)};
    raf=requestAnimationFrame(f);
  }
  host.addEventListener('pointerdown',e=>{
    if(e.button>0)return;if(e.pointerType==='touch'&&((+e.width||0)>40||(+e.height||0)>40))return; // a palm
    stop();drag={id:e.pointerId,y:e.clientY,p:pos,moved:false,s:[[performance.now(),pos]],t:e.target.closest('.cyl-row')};
  });
  host.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;const dy=e.clientY-drag.y;
    if(!drag.moved&&Math.abs(dy)<6)return;
    if(!drag.moved){drag.moved=true;try{host.setPointerCapture(e.pointerId)}catch(_){}host.classList.add('cyl-moving')}
    let p=drag.p-dy/ROW;if(p<0)p=p/3;else if(p>n-1)p=n-1+(p-n+1)/3;pos=p; // past the ends it gives, not slides
    const now=performance.now();drag.s.push([now,pos]);while(drag.s.length>2&&now-drag.s[0][0]>100)drag.s.shift();paint();
  });
  const end=e=>{
    if(!drag||e.pointerId!==drag.id)return;const dr=drag;drag=null;
    if(!dr.moved){ // a tap: the front row picks, another row turns to the front
      if(e.type==='pointercancel')return;
      const r=dr.t&&dr.t.isConnected?dr.t:null;if(!r)return;const i=+r.dataset.i;
      if(i===front&&Math.abs(pos-front)<.05){if(opt.onPick)opt.onPick(i,items[i])}else go(i);
      return;
    }
    const o=dr.s[0],now=performance.now(),dt=Math.max(.016,(now-o[0])/1000);
    vel=clamp((pos-o[1])/dt,-40,40);if(now-dr.s[dr.s.length-1][0]>80)vel=0; // held still before letting go: no fling
    coast();
  };
  host.addEventListener('pointerup',end);host.addEventListener('pointercancel',end);
  let wheelT=0;
  host.addEventListener('wheel',e=>{e.preventDefault();stop();
    pos=clamp(pos+(e.deltaMode===1?e.deltaY/3:e.deltaY/ROW),0,n-1);paint();clearTimeout(wheelT);wheelT=setTimeout(()=>go(pos),90)},{passive:false});
  host.addEventListener('keydown',e=>{
    const d={ArrowDown:1,ArrowUp:-1,PageDown:5,PageUp:-5}[e.key];
    const target=raf?goal:front;
    if(d!=null){e.preventDefault();go(target+d)}
    else if(e.key==='Home'){e.preventDefault();go(0)}
    else if(e.key==='End'){e.preventDefault();go(n-1)}
    else if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();go(front,true);if(opt.onPick)opt.onPick(front,items[front])}
  });
  paint();
  return{go,get front(){return front},get pos(){return pos},repaint:paint};
}

self.FX={mode,view,sheet,unsheet,reveal,dissolve,stopDust,cylinder,spring,_press:press,_release:release};
})();
