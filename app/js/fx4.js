/* RecallHSC · the High-graphics page effects. Loaded only on High graphics and never with reduced motion
   (js/features.js, and applyA11y when High is chosen later); each checks again when it runs, so switching to Medium,
   Low or reduced motion stops them at once.
     singularity  turning Focus on: the whole page collapses into a single bright point, then jumps to hyperspeed
                  (js/fx3.js) as it comes back. No bend on the way in.
     genie        opening a page (Memorise, Stats, the guides, Aural): it pours out of the point that was tapped; the
                  page being left pours back into the point it was opened from.
     fly          moving to another document in the Rubric guide or the Music HSC guide: the page tilts back into a 3D
                  plane, the camera glides along to the next document, which settles flat (CSS 3D transforms only).
   Everything runs on the Web Animations API (transform, opacity, clip-path), so it stays off the main thread where the
   browser can. Test hooks: body.fx4-sing, .fx4-genie, .fx4-fly, FX4.on(). */
(function(){
'use strict';
const body=document.body,$=id=>document.getElementById(id);
const on=()=>!self.__FX2_OFF&&body.classList.contains('gfx-high')&&body.classList.contains('fx-full')&&!body.classList.contains('reduce')&&!self.RECALL_REDUCE&&
  !matchMedia('(prefers-reduced-motion: reduce)').matches;
const anim=(el,k,o)=>{try{return el.animate(k,o)}catch(_){return null}};
const done=a=>a&&a.finished?a.finished.catch(()=>{}):Promise.resolve();
const clamp=(v,a,b)=>v<a?a:v>b?b:v,smooth=t=>t*t*(3-2*t);
const css=document.createElement('style');
css.textContent='.view.fx4-leaving{display:block!important;position:fixed!important;left:0;right:0;z-index:5;pointer-events:none}'+
  '.fx4-dot{position:fixed;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#fff;z-index:2147483646;pointer-events:none;box-shadow:0 0 12px 6px var(--accent,#0ea5e9),0 0 40px 18px rgba(255,255,255,.6)}'+
  '.fx4-ghost{position:absolute;pointer-events:none;z-index:3;margin:0}'+
  'html.fx4-flying,html.fx4-flying body{overflow-x:clip}'; // nothing scrolls sideways while a page is in flight
document.head.appendChild(css);

/* ---------- singularity: Focus ---------- */
let singBusy=false;
function singularity(){
  if(singBusy)return Promise.resolve(false);singBusy=true;
  const ox=scrollX+innerWidth/2,oy=scrollY+innerHeight/2,o0=body.style.transformOrigin;
  body.style.transformOrigin=ox+'px '+oy+'px';body.classList.add('fx4-sing');
  const fin=()=>{body.style.transformOrigin=o0;body.classList.remove('fx4-sing');singBusy=false};
  // in: everything is pulled to the middle, faster and faster, and goes bright as it vanishes
  const a=anim(body,[{transform:'scale(1)',filter:'brightness(1)'},{transform:'scale(.35)',filter:'brightness(1.15)',offset:.55},{transform:'scale(.002)',filter:'brightness(2.2)'}],
    {duration:460,easing:'cubic-bezier(.55,0,.85,.35)',fill:'forwards'});
  return done(a).then(()=>{
    const d=document.createElement('i');d.className='fx4-dot';d.setAttribute('aria-hidden','true');d.style.left=innerWidth/2+'px';d.style.top=innerHeight/2+'px';
    document.documentElement.appendChild(d);
    const p=anim(d,[{transform:'scale(.4)',opacity:1},{transform:'scale(1.8)',opacity:1,offset:.6},{transform:'scale(.2)',opacity:0}],{duration:240,easing:'ease-out'});
    return done(p).then(()=>{d.remove();
      // out: the page comes back from the point as the jump starts
      if(self.hyperspeed)try{hyperspeed()}catch(_){}
      // (transform only: the jump's bend is a filter on the page, which an animated filter here would replace)
      const b=anim(body,[{transform:'scale(.002)'},{transform:'scale(1)'}],{duration:520,easing:'cubic-bezier(.16,1,.3,1)'});
      if(a)a.cancel();
      return done(b).then(()=>{fin();return true});
    });
  }).catch(()=>{if(a)a.cancel();fin();return false});
}
if(typeof self.lockIn==='function'){const lock0=self.lockIn;
  self.lockIn=function(){if(!on())return lock0.apply(this,arguments);singularity()}}

/* ---------- genie: pages open from / close into a point ---------- */
// the visible part of el as a funnel: rows nearest the point squeeze into it first, then the rest slides down into it
function genieFrames(el,pt,n){
  const r=el.getBoundingClientRect();
  const top=Math.max(0,r.top),bot=Math.min(innerHeight,r.bottom),W=r.width;
  const y0=top-r.top,y1=bot-r.top,H=Math.max(1,y1-y0);
  const ox=clamp(pt.x-r.left,0,W),oy=clamp(pt.y-r.top,y0,y1),below=oy>y0+H/2;
  const ROWS=14,frames=[];
  for(let i=0;i<=n;i++){const s=i/n;
    const sq=clamp(s/.62,0,1),L=[],R=[];
    for(let j=0;j<=ROWS;j++){const t=j/ROWS,y=y0+t*H,u=below?1-t:t;
      const q=smooth(clamp((sq*1.7-u)/.7,0,1)),cx=W/2+(ox-W/2)*q,hw=W/2*(1-q)+1;
      L.push((cx-hw).toFixed(1)+'px '+y.toFixed(1)+'px');R.unshift((cx+hw).toFixed(1)+'px '+y.toFixed(1)+'px')}
    const sy=Math.max(.002,1-smooth(clamp((s-.3)/.7,0,1)));
    frames.push({clipPath:'polygon('+L.concat(R).join(',')+')',transform:'scaleY('+sy.toFixed(3)+')',transformOrigin:ox.toFixed(1)+'px '+oy.toFixed(1)+'px',opacity:s>.92?(1-s)/.08:1});
  }
  return frames;
}
function genie(el,pt,dir){
  if(!el||!pt)return Promise.resolve();
  const f=genieFrames(el,pt,16);if(dir==='out')f.reverse();
  el.classList.add('fx4-genie');
  const a=anim(el,f,{duration:dir==='out'?520:380,easing:dir==='out'?'cubic-bezier(.2,.75,.25,1)':'cubic-bezier(.6,0,.8,.4)'});
  return done(a).then(()=>el.classList.remove('fx4-genie'));
}
// the page on screen in each view (as js/fx.js reveals it)
const page=v=>{const m=$('view'+v.charAt(0).toUpperCase()+v.slice(1));if(!m)return null;return m.querySelector('.center,.page,.gwrap')||m.firstElementChild||m};
const from={}; // where each page was opened from, so it closes back into the same point
let tap=null;
addEventListener('pointerdown',e=>{tap={x:e.clientX,y:e.clientY,t:performance.now()}},{capture:true,passive:true});
function point(){
  if(tap&&performance.now()-tap.t<900)return{x:tap.x,y:tap.y};
  const a=document.activeElement;if(a&&a!==body&&a.getBoundingClientRect){const r=a.getBoundingClientRect();if(r.width)return{x:r.left+r.width/2,y:r.top+r.height/2}}
  return{x:innerWidth/2,y:innerHeight-24};
}
if(self.FX&&FX.view){const view0=FX.view;
  FX.view=function(v,was){
    const r=view0.apply(this,arguments);
    if(!on()||v===was||document.documentElement.classList.contains('booting'))return r;
    const pt=point(),nu=page(v);
    // the page being left: kept on screen (fixed, where it was) while it pours into the point it came from
    const oldView=was&&$('view'+was.charAt(0).toUpperCase()+was.slice(1));
    if(oldView){const y=scrollY;oldView.classList.add('fx4-leaving');oldView.style.top=(-y)+'px';oldView.setAttribute('aria-hidden','true');oldView.inert=true;
      const el=page(was)||oldView;
      genie(el,from[was]||pt,'in').then(()=>{oldView.classList.remove('fx4-leaving');oldView.style.top='';oldView.removeAttribute('aria-hidden');oldView.inert=false})}
    if(nu){from[v]=pt;
      nu.classList.remove('fx-wipe','fx-sweep','fx-side','fx-fadein'); // the genie replaces the wipe
      requestAnimationFrame(()=>genie(nu,pt,'out'))}
    return r;
  };
}

/* ---------- fly: the next document in a guide ---------- */
// swap() replaces box's content; the old content (a copy) tilts away along a 3D plane while the new one glides in
const P='perspective(1600px) ';
function fly(box,swap,back){
  if(!box||!on()||!box.offsetParent){swap();return Promise.resolve()}
  const r=box.getBoundingClientRect(),host=box.offsetParent,hr=host.getBoundingClientRect();
  const g=box.cloneNode(true);g.removeAttribute('id');g.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
  g.classList.add('fx4-ghost','fx4-fly');g.setAttribute('aria-hidden','true');g.inert=true;
  g.style.cssText+=';left:'+(r.left-hr.left+host.scrollLeft)+'px;top:'+(r.top-hr.top+host.scrollTop)+'px;width:'+r.width+'px';
  swap();
  host.appendChild(g);
  // the camera looks at the middle of the screen, wherever that is on a long page
  const oy=clamp(innerHeight/2-r.top,0,Math.max(1,r.height)),og='50% '+oy.toFixed(0)+'px';
  g.style.transformOrigin=og;box.style.transformOrigin=og;
  const d=back?-1:1,T=900,E='cubic-bezier(.65,0,.35,1)';
  const plane='rotateX(42deg) translateZ(-520px)';
  const a=anim(g,[{transform:P+'translate3d(0,0,0)',opacity:1},{transform:P+'translate3d(0,0,0) '+plane,opacity:1,offset:.3},{transform:P+'translate3d(0,'+(-d*120)+'vh,0) '+plane,opacity:0}],{duration:T,easing:E,fill:'forwards'});
  box.classList.add('fx4-fly');document.documentElement.classList.add('fx4-flying');
  const b=anim(box,[{transform:P+'translate3d(0,'+(d*120)+'vh,0) '+plane,opacity:0},{transform:P+'translate3d(0,0,0) '+plane,opacity:1,offset:.68},{transform:P+'translate3d(0,0,0)',opacity:1}],{duration:T,easing:E});
  return Promise.all([done(a),done(b)]).then(()=>{g.remove();box.classList.remove('fx4-fly');document.documentElement.classList.remove('fx4-flying');box.style.transformOrigin=''});
}
// the Rubric guide: a different document (section) is a flight; the first render and re-renders of the same one aren't
if(typeof self.renderGuide==='function'){const rg0=self.renderGuide;let last=null;
  self.renderGuide=function(){
    const args=arguments,self_=this,g=typeof SET!=='undefined'?SET.gsec:null,was=last;last=g;
    const box=$('gmain');
    if(was&&g!==was&&on()&&box&&box.childElementCount&&typeof SET!=='undefined'&&SET.view==='guide'){
      const nav=[...document.querySelectorAll('#gnav [data-g]')].map(b=>b.dataset.g);
      return void fly(box,()=>rg0.apply(self_,args),nav.indexOf(g)<nav.indexOf(was));
    }
    return rg0.apply(self_,args);
  };
}

self.FX4={on,singularity,genie,fly};
})();
