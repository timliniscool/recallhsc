/* RecallHSC · Maths add-on: the try-it pad. "Try" on a question opens a full-screen sheet to work it out by hand: the
   question pinned at the top (it can be written on too, like the essay prompt) and below it a page that grows as you
   write. Pen and eraser, undo, clear; Esc or Done closes. The ink is kept on this device per question
   (localStorage essayRecall2.mathsInk.<id>), never synced or read.
   The pen works like the answer sheet's (js/handwriting/handwriting.js): pressure sets the width, coalesced events
   keep fast strokes smooth (Apple Pencil), and once a pen is seen a finger scrolls instead of drawing (palm rejection;
   a very large contact never draws). Only the canvas is drawn on; the sheet itself moves with transform/opacity. */
(function(){
'use strict';
const KEY='essayRecall2.mathsInk.',INK='#2a2c31',GROW=900,PALM=30,MAXPX=15e6;
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}},put=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(_){}};
let penNow=false,ui=null;

// one drawing surface: a canvas over a box, strokes in CSS px [x,y,pressure]
function Surface(cv,strokes,onChange){
  const cx=cv.getContext('2d');let dpr=1,cur=null;const S={strokes,cv,erasing:false};
  function seg(s){const p=s.pts;if(!p.length)return;cx.lineCap=cx.lineJoin='round';cx.strokeStyle=cx.fillStyle=INK;
    if(p.length===1){cx.beginPath();cx.arc(p[0][0]*dpr,p[0][1]*dpr,(1+p[0][2]*1.6)*dpr,0,7);cx.fill();return}
    for(let i=Math.max(1,s.drawn||1);i<p.length;i++){const a=p[i-1],b=p[i];cx.lineWidth=(1.1+((a[2]+b[2])/2)*2.6)*dpr;cx.beginPath();cx.moveTo(a[0]*dpr,a[1]*dpr);cx.lineTo(b[0]*dpr,b[1]*dpr);cx.stroke()}
    s.drawn=p.length}
  S.redraw=()=>{cx.clearRect(0,0,cv.width,cv.height);for(const s of S.strokes){s.drawn=0;seg(s)}};
  S.fit=()=>{const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
    dpr=Math.min(2,devicePixelRatio||1,Math.sqrt(MAXPX/(w*h))); // long pages: keep the canvas within the browser's limits
    const W=Math.round(w*dpr),H=Math.round(h*dpr);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}S.redraw()};
  const at=e=>{const r=cv.getBoundingClientRect();return[+(e.clientX-r.left).toFixed(1),+(e.clientY-r.top).toFixed(1),e.pressure>0&&e.pointerType!=='mouse'?+e.pressure.toFixed(2):.5]};
  const draws=e=>e.pointerType==='pen'||(e.pointerType==='mouse'&&e.button===0)||(e.pointerType==='touch'&&!penNow&&!((+e.width||0)>PALM||(+e.height||0)>PALM));
  function eraseAt(p){const hit=S.strokes.filter(s=>s.pts.some(q=>Math.abs(q[0]-p[0])<10&&Math.abs(q[1]-p[1])<10));
    if(hit.length){S.strokes=S.strokes.filter(s=>!hit.includes(s));S.redraw();onChange({erase:hit,surface:S})}}
  cv.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'&&!penNow){penNow=true;if(ui)ui.root.classList.add('pen')}
    if(!draws(e))return;e.preventDefault();try{cv.setPointerCapture(e.pointerId)}catch(_){}
    if(S.erasing||e.button===5||(e.buttons&32)){cur={erase:true,pid:e.pointerId};eraseAt(at(e));return}
    cur={pts:[at(e)],pid:e.pointerId};S.strokes.push(cur);seg(cur)});
  cv.addEventListener('pointermove',e=>{if(!cur||e.pointerId!==cur.pid)return;e.preventDefault();
    if(e.pointerType==='pen'&&!(e.buttons&1)&&!(e.pressure>0)){end();return} // Apple Pencil hover: not a stroke
    if(cur.erase){eraseAt(at(e));return}
    let evs=e.getCoalescedEvents?e.getCoalescedEvents():[];if(!evs.length)evs=[e];
    for(const ev of evs)cur.pts.push(at(ev));seg(cur);if(S.onDraw)S.onDraw(cur.pts[cur.pts.length-1][1])});
  function end(){if(!cur)return;const c=cur;cur=null;if(!c.erase){delete c.pid;onChange({add:c,surface:S})}}
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',()=>{if(cur&&!cur.erase){S.strokes=S.strokes.filter(s=>s!==cur);S.redraw()}cur=null});
  return S;
}

function open(q,html){
  close();
  let saved={};try{saved=JSON.parse(get(KEY+q.id)||'{}')||{}}catch(_){}
  const clean=a=>(Array.isArray(a)?a:[]).filter(s=>s&&Array.isArray(s.pts)).map(s=>({pts:s.pts}));
  const root=document.createElement('div');root.className='mx-pad'+(penNow?' pen':'');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Try it: work out the question by hand');
  root.innerHTML=`<div class="mx-pad-bar" role="toolbar" aria-label="Pen tools">
    <button type="button" class="mx-pad-b on" data-pad="pen" aria-pressed="true">Pen</button><button type="button" class="mx-pad-b" data-pad="erase" aria-pressed="false">Eraser</button>
    <span class="mx-pad-sep"></span><button type="button" class="mx-pad-b" data-pad="undo" disabled>Undo</button><button type="button" class="mx-pad-b" data-pad="clear">Clear</button>
    <span class="mx-pad-sep" style="flex:1"></span><button type="button" class="mx-pad-b mx-pad-done" data-pad="close">Done</button></div>
    <div class="mx-pad-q"><div class="mx-body mx-pad-qb">${html}</div><canvas class="mx-pad-cv" aria-hidden="true"></canvas></div>
    <div class="mx-pad-page"><div class="mx-pad-sheet"><canvas class="mx-pad-cv" aria-hidden="true"></canvas></div></div>`;
  document.body.appendChild(root);document.body.classList.add('mx-padding');
  const [qcv,wcv]=root.querySelectorAll('canvas'),sheet=root.querySelector('.mx-pad-sheet'),page=root.querySelector('.mx-pad-page');
  const hist=[],undoB=root.querySelector('[data-pad="undo"]');let saveT=0;
  const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>{const d={q:qS.strokes.map(s=>({pts:s.pts})),w:wS.strokes.map(s=>({pts:s.pts})),h:sheet.offsetHeight};put(KEY+q.id,d.q.length||d.w.length?JSON.stringify(d):null)},300)};
  const changed=a=>{hist.push(a);if(hist.length>200)hist.shift();undoB.disabled=false;save()};
  const qS=Surface(qcv,clean(saved.q),changed),wS=Surface(wcv,clean(saved.w),changed);
  // the page grows downward as you write near its end
  const minH=()=>Math.max(page.clientHeight+GROW/2,+saved.h||0);
  sheet.style.height=minH()+'px';
  wS.onDraw=y=>{if(y>sheet.offsetHeight-300){sheet.style.height=(sheet.offsetHeight+GROW)+'px';wS.fit()}};
  const fitAll=()=>{qcv.style.height=root.querySelector('.mx-pad-qb').scrollHeight+'px';qS.fit();wS.fit()};
  requestAnimationFrame(fitAll);
  const tool=t=>{for(const S of [qS,wS])S.erasing=t==='erase';root.querySelectorAll('[data-pad="pen"],[data-pad="erase"]').forEach(b=>{const on=b.dataset.pad===t;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))})};
  root.addEventListener('click',e=>{const b=e.target.closest('[data-pad]');if(!b)return;const a=b.dataset.pad;
    if(a==='pen'||a==='erase')tool(a);
    else if(a==='close')close();
    else if(a==='clear'){if(!qS.strokes.length&&!wS.strokes.length)return;changed({clear:[[qS,qS.strokes],[wS,wS.strokes]]});qS.strokes=[];wS.strokes=[];qS.redraw();wS.redraw()}
    else if(a==='undo'){const h=hist.pop();if(!h)return;
      if(h.add){h.surface.strokes=h.surface.strokes.filter(s=>s!==h.add);h.surface.redraw()}
      else if(h.erase){h.surface.strokes=h.surface.strokes.concat(h.erase);h.surface.redraw()}
      else if(h.clear){for(const[S,st]of h.clear){S.strokes=st;S.redraw()}}
      undoB.disabled=!hist.length;save()}});
  const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undoB.click()}};
  const onResize=()=>requestAnimationFrame(fitAll);
  addEventListener('keydown',onKey,true);addEventListener('resize',onResize);
  const was=document.activeElement;
  ui={root,q,flush:()=>{clearTimeout(saveT);const d={q:qS.strokes.map(s=>({pts:s.pts})),w:wS.strokes.map(s=>({pts:s.pts})),h:sheet.offsetHeight};put(KEY+q.id,d.q.length||d.w.length?JSON.stringify(d):null)},
    off:()=>{removeEventListener('keydown',onKey,true);removeEventListener('resize',onResize);if(was&&was.focus)try{was.focus({preventScroll:true})}catch(_){}}};
  root.querySelector('.mx-pad-done').focus({preventScroll:true});
}
function close(){
  if(!ui)return;const u=ui;ui=null;u.flush();u.off();document.body.classList.remove('mx-padding');
  u.root.classList.add('out');setTimeout(()=>u.root.remove(),160);
  if(self.MathsApp&&MathsApp._inked)MathsApp._inked(u.q.id);
}
const has=id=>!!get(KEY+id);
self.MathsPad={open,close,has,isOpen:()=>!!ui};
})();
