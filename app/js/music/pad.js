/* RecallHSC Music · the writing pad for recalling a figure by hand.
   MusicPad.create(host, figure, {hint}) -> {hasInk, read(), snapshot(), undo(), clear(), setStrokes(), destroy()}
   The staves (with clefs, key and time, or lines only, or nothing, by hint level) are drawn underneath and the student
   writes over them. Apple Pencil draws; once a pencil has been used, fingers and palms are ignored (fingers scroll the
   page). On a device without a pencil, a finger or mouse draws and two fingers scroll. Ink is kept in staff-space units
   of the layout, so recognition (js/music/recog.js) sees exactly where each stroke sits on the staves. Nothing is
   judged while writing.

   The pad never runs out of room: after the figure's own systems there is always at least one empty extra system (the
   same staves, with the clefs, key and time in force at the end), and as soon as ink reaches the last system another
   is added below. Extra systems have no bars (layout.systems[i].extra, bars:[]); see recog.js for how they are read. */
(function(){
'use strict';
const M=self.RecallMusic;
const PEN_KEY='essayRecall2m.penSeen';
const MAX_EXTRA=200;   // practically endless
const penKnown=()=>{try{return localStorage.getItem(PEN_KEY)==='1'}catch(_){return false}};
// the nearest ancestor that scrolls vertically (the modal body, or the page)
function scroller(el){for(let p=el.parentElement;p;p=p.parentElement){const cs=getComputedStyle(p);if(/(auto|scroll)/.test(cs.overflowY)&&p.scrollHeight>p.clientHeight+1)return p}return document.scrollingElement||document.documentElement}
const inner=svg=>svg.replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');
const inkSVG=strokes=>strokes.map(s=>s.length===1?`<circle cx="${s[0][0]}" cy="${s[0][1]}" r=".12" fill="#1e3a8a"/>`:`<polyline points="${s.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#1e3a8a" stroke-width=".16" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
function create(host,fig,o){
  o=o||{};const hint=o.hint||'a';
  const wrap=document.createElement('div');wrap.className='mpad';wrap.setAttribute('role','group');
  wrap.setAttribute('aria-label',o.label||'Writing area: write the figure with Apple Pencil, then press Check. More staves appear below as you write.');
  host.appendChild(wrap);
  let mw=0,sp=12,base=null,L=null,nExtra=1,strokes=[],meta=[],cur=null,curM=null,t0=0,penSeen=penKnown(),dpr=1,exEl=null,sheetSvg='';
  const cv=document.createElement('canvas'),cx=cv.getContext('2d');
  function layout(){
    const w=Math.max(300,host.clientWidth-2);
    // a fixed answer sheet (o.sheet(width) -> {svg, L, sp}, js/aural/sheet.js): its bars are the layout, no extra room
    if(o.sheet){const r=o.sheet(w);sp=r.sp;mw=w/sp;base=r.L;L=Object.assign({},base,{base:base.systems.length});exEl=null;sheetSvg=r.svg;
      wrap.style.width=(base.W*sp).toFixed(1)+'px';wrap.innerHTML=r.svg.replace('class="mscore"','class="mscore" aria-hidden="true"');wrap.dataset.systems=L.systems.length;wrap.dataset.extra=0;
      wrap.appendChild(cv);requestAnimationFrame(fit);return}
    // writing size: as big as fits the width and the screen height, 11–20 px per staff space (handwriting is bigger
    // than print); below 11 px the bars wrap onto more lines instead
    const nat=M.padLayout(fig,{hint}).L,availH=Math.max(260,innerHeight-(o.reserve||300));
    sp=Math.min(20,w/nat.W,availH/nat.H);if(sp<11)sp=Math.min(20,Math.max(11,w/nat.W*1.9),availH/nat.H*1.6);sp=Math.max(11,sp);
    mw=w/sp+.01;const r=M.padLayout(fig,{hint,maxW:mw*sp,sp,fixed:true}); // mw: width in staff spaces (maxW is in px)
    base=r.L;wrap.style.width=(base.W*sp).toFixed(1)+'px';wrap.innerHTML=r.svg.replace('class="mscore"','class="mscore" aria-hidden="true"');
    exEl=null;extra();wrap.appendChild(cv);
    requestAnimationFrame(fit);
  }
  // (re)draw the extra systems under the figure's own and extend the layout with them
  function extra(){
    const ex=M.padExtra(fig,base,nExtra,{hint,sp,fixed:true});
    const el=document.createElement('div');el.className='mpad-more';el.innerHTML=ex.svg.replace('class="mscore"','class="mscore" aria-hidden="true"');
    if(exEl)exEl.replaceWith(el);else wrap.insertBefore(el,wrap.querySelector('canvas'));exEl=el;
    L=M.withExtra(base,ex);wrap.dataset.systems=L.systems.length;wrap.dataset.extra=nExtra;
  }
  // ink in the last system -> one more below (and enough for strokes set from a draft)
  function grow(){
    if(o.sheet)return false;
    const maxY=strokes.reduce((m,s)=>s.reduce((a,p)=>Math.max(a,p[1]),m),-1e9),n0=nExtra;
    while(nExtra<MAX_EXTRA&&maxY>=L.systems[L.systems.length-1].y){nExtra++;extra()}
    if(nExtra===n0)return false;
    fit();o.onGrow&&o.onGrow(L.systems.length);return true;
  }
  function fit(){const r=wrap.getBoundingClientRect();if(!r.width)return;dpr=Math.min(2,devicePixelRatio||1);cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr);redraw()}
  const scale=()=>{const r=wrap.getBoundingClientRect();return r.width/L.W};
  function redraw(){
    cx.setTransform(1,0,0,1,0,0);cx.clearRect(0,0,cv.width,cv.height);if(!L)return;const k=scale()*dpr;
    cx.lineCap='round';cx.lineJoin='round';cx.strokeStyle='#0b1324';cx.fillStyle='#0b1324';
    for(const s of strokes.concat(cur?[cur]:[])){
      if(s.length===1){cx.beginPath();cx.arc(s[0][0]*k,s[0][1]*k,1.6*dpr,0,7);cx.fill();continue}
      cx.lineWidth=Math.max(1.6,.16*scale())*dpr;cx.beginPath();cx.moveTo(s[0][0]*k,s[0][1]*k);for(let i=1;i<s.length;i++)cx.lineTo(s[i][0]*k,s[i][1]*k);cx.stroke();
    }
  }
  // time since the first stroke (ms) and pen pressure, per point
  const tp=e=>{const now=e.timeStamp||performance.now();if(!t0)t0=now;return[Math.round(now-t0),+(e.pressure||0).toFixed(2)]};
  const at=e=>{const r=wrap.getBoundingClientRect(),u=L.W/r.width;return[(e.clientX-r.left)*u,(e.clientY-r.top)*u]};
  let pid=null,scrolling=null,erasing=false,locked=false,mkEl=null;
  // eraser: touching a stroke removes it (the Eraser button turns it on; a pencil's eraser end too, where reported)
  const eraseAt=p=>{const n=strokes.length,keep=strokes.map(s=>!s.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<.45));strokes=strokes.filter((_,i)=>keep[i]);meta=meta.filter((_,i)=>keep[i]);if(strokes.length!==n){redraw();o.onInk&&o.onInk(strokes.length)}};
  wrap.addEventListener('pointerdown',e=>{
    if(locked)return; // marked: the ink is kept as it was written
    if(e.pointerType==='pen'){if(!penSeen){penSeen=true;wrap.style.touchAction='';try{localStorage.setItem(PEN_KEY,'1')}catch(_){}}wrap.classList.add('pen')}
    else if(e.pointerType==='touch'&&(penSeen||Math.max(e.width||0,e.height||0)>30))return; // palm rejection (and big contacts)
    if(e.pointerType==='pen'&&pid!=null&&wrap._ptype==='touch'){try{wrap.releasePointerCapture(pid)}catch(_){}pid=null;cur=null} // the pencil wins over a finger stroke
    if(pid!=null||scrolling)return;
    wrap._ptype=e.pointerType;if(e.pointerType==='pen')wrap.style.touchAction='none';
    e.preventDefault();pid=e.pointerId;try{wrap.setPointerCapture(pid)}catch(_){}
    if(erasing||e.button===5||(e.buttons&32)){cur=null;wrap._er=1;eraseAt(at(e));return}
    wrap._er=0;cur=[at(e)];curM=[tp(e)];redraw();
  });
  wrap.addEventListener('pointermove',e=>{
    if(e.pointerId===pid&&wrap._er){eraseAt(at(e));return}
    if(e.pointerId!==pid||!cur)return;
    // Apple Pencil hover (newer iPads) sends moves with nothing pressed: never draw then; the stroke ends
    if(e.pointerType!=='mouse'&&!(e.buttons&1)&&!(e.pressure>0)){end(e);return}
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];for(const q of evs){const p=at(q),l=cur[cur.length-1],d=Math.hypot(p[0]-l[0],p[1]-l[1]);
      if(d>3){if(cur.length>1){strokes.push(cur.map(v=>[+v[0].toFixed(3),+v[1].toFixed(3)]));meta.push(curM)}cur=[p];curM=[tp(q)];continue} // a jump: a new stroke, not a stray line
      if(d>.03){cur.push(p);curM.push(tp(q))}}
    redraw();
  });
  function end(e){if(e.pointerId!==pid)return;pid=null;if(penSeen)wrap.style.touchAction='';if(cur&&cur.length){strokes.push(cur.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]));meta.push(curM);cur=null;grow();o.onInk&&o.onInk(strokes.length)}cur=null;redraw()}
  wrap.addEventListener('pointerup',end);wrap.addEventListener('pointercancel',end);
  // two fingers scroll (finger-drawing mode, where one finger writes): the stroke the first finger began is dropped
  const mid=t=>({y:(t[0].clientY+t[1].clientY)/2,x:(t[0].clientX+t[1].clientX)/2});
  wrap.addEventListener('touchstart',e=>{
    if(!penSeen&&e.touches.length>=2&&![...e.touches].some(t=>t.touchType==='stylus')){
      if(pid!=null){try{wrap.releasePointerCapture(pid)}catch(_){}pid=null;cur=null;redraw()}
      scrolling={el:scroller(wrap),...mid(e.touches)};e.preventDefault();return}
    if(!penSeen||[...e.touches].some(t=>t.touchType==='stylus'))e.preventDefault(); // keep iPad from scrolling under the pencil
  },{passive:false});
  wrap.addEventListener('touchmove',e=>{if(!scrolling||e.touches.length<2)return;e.preventDefault();const m=mid(e.touches);
    scrolling.el.scrollBy(scrolling.x-m.x,scrolling.y-m.y);scrolling.x=m.x;scrolling.y=m.y},{passive:false});
  const stopScroll=e=>{if(scrolling&&e.touches.length===0)scrolling=null};
  wrap.addEventListener('touchend',stopScroll);wrap.addEventListener('touchcancel',stopScroll);
  if(penSeen)wrap.classList.add('pen');else wrap.style.touchAction='none';
  // the area can still be settling when the pad is made (and the window can turn): lay out again while it's empty
  let rT=0,lastW=0;const onResize=()=>{clearTimeout(rT);rT=setTimeout(()=>{const w=host.clientWidth;if(!strokes.length&&Math.abs(w-lastW)>8){lastW=w;nExtra=1;layout()}else fit()},120)};addEventListener('resize',onResize);
  const ro=self.ResizeObserver?new ResizeObserver(onResize):null;if(ro)ro.observe(host);
  layout();
  return{
    hasInk:()=>strokes.length>0,
    read(){return M.readInk(strokes,L,fig,{hint,headsOnly:!!o.headsOnly})},
    // the same, with the trained symbol classifier's help when it can be loaded (js/music/symnet.js)
    readAsync(){const ro={hint,headsOnly:!!o.headsOnly};return self.MusicSymNet?MusicSymNet.readInk(strokes,L,fig,ro):Promise.resolve(M.readInk(strokes,L,fig,ro))},
    // the student's writing as an SVG (their ink over the same staves, down to the last system written in), for the result
    snapshot(over){
      if(o.sheet){const W=L.W,H=L.H,paths=inkSVG(strokes),marks=(over||[]).map(m=>`<circle cx="${m.x.toFixed(2)}" cy="${m.y.toFixed(2)}" r=".95" fill="none" stroke="${M.COL[m.status]||M.COL.ok}" stroke-width=".22" opacity=".9"/>`).join('');
        return`<svg xmlns="http://www.w3.org/2000/svg" class="mscore" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" width="${(W*10).toFixed(2)}" height="${(H*10).toFixed(2)}" style="width:100%;height:auto;max-width:${(W*16).toFixed(2)}px" role="img" aria-label="Your writing">${inner(sheetSvg)}<g>${paths}</g><g>${marks}</g></svg>`}
      const h2=hint==='c'?'b':hint,r=M.padLayout(fig,{hint:h2,maxW:mw*10,sp:10});
      const used=L.systems.reduce((k,sy,i)=>i>=L.base&&strokes.some(s=>s.some(p=>p[1]>=sy.y))?i-L.base+1:k,0);
      let body=inner(r.svg),H=r.L.H;
      if(used){const ex=M.padExtra(fig,r.L,used,{hint:h2,sp:10});body+=`<g transform="translate(0 ${r.L.H.toFixed(2)})">${inner(ex.svg)}</g>`;H+=ex.H}
      const W=r.L.W,paths=inkSVG(strokes);
      const marks=(over||[]).map(m=>`<circle cx="${m.x.toFixed(2)}" cy="${m.y.toFixed(2)}" r=".95" fill="none" stroke="${M.COL[m.status]||M.COL.ok}" stroke-width=".22" opacity=".9"/>`).join('');
      return`<svg xmlns="http://www.w3.org/2000/svg" class="mscore" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" width="${(W*10).toFixed(2)}" height="${(H*10).toFixed(2)}" style="width:100%;height:auto;max-width:${(W*16).toFixed(2)}px" role="img" aria-label="Your writing">${body}<g>${paths}</g><g>${marks}</g></svg>`;
    },
    undo(){if(locked)return;strokes.pop();meta.pop();redraw()},
    // after Check: no more writing, and the marking drawn in place over the ink
    lock(v){locked=!!v;wrap.classList.toggle('locked',locked)},
    mark(items){if(mkEl)mkEl.remove();mkEl=null;if(!items||!L)return;
      const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('class','mpad-marks');el.setAttribute('viewBox',`0 0 ${L.W.toFixed(2)} ${L.H.toFixed(2)}`);el.setAttribute('preserveAspectRatio','none');el.setAttribute('aria-hidden','true');
      el.innerHTML=marksSVG(items);wrap.appendChild(el);mkEl=el;wrap.classList.add('marked')},
    setEraser(v){erasing=!!v;wrap.classList.toggle('erasing',erasing)},get erasing(){return erasing},
    clear(){if(locked)return;strokes=[];meta=[];t0=0;if(nExtra!==1){nExtra=1;extra();fit()}redraw()},
    setStrokes(s,m){strokes=s.map(x=>x.slice());meta=strokes.map((_,i)=>m&&m[i]?m[i].slice():null);grow();redraw()},
    get layout(){return L},get strokes(){return strokes},get meta(){return meta},get extraSystems(){return nExtra},
    destroy(){removeEventListener('resize',onResize);if(ro)ro.disconnect();wrap.remove()},
  };
}
/* the marking over the ink, in staff spaces: one box per note or symbol read (all heads of a chord), tinted and
   underlined like a marked word in the essay (right, nearly right, wrong); missing: a dashed box where it belongs;
   extra: grey and struck through. Fixed colours: the pad is always white paper. */
function marksSVG(items){
  const F=v=>v.toFixed(2);
  return items.map(it=>{const xs=it.pts.map(p=>p[0]),ys=it.pts.map(p=>p[1]);
    const x0=Math.min(...xs)-(it.rest?.9:1.05),x1=Math.max(...xs)+(it.rest?.9:1.05),y0=Math.min(...ys)-(it.rest?1.6:.85),y1=Math.max(...ys)+(it.rest?1.6:.85);
    const box=`<rect class="mk-box" x="${F(x0)}" y="${F(y0)}" width="${F(x1-x0)}" height="${F(y1-y0)}" rx=".35"/>`;
    const extra=it.kind==='extra'?`<path class="mk-strike" d="M${F(x0+.2)} ${F(y1-.2)}L${F(x1-.2)} ${F(y0+.2)}"/>`:it.kind==='miss'?'':`<rect class="mk-under" x="${F(x0)}" y="${F(y1-.24)}" width="${F(x1-x0)}" height=".24" rx=".1"/>`;
    return`<g class="mk mk-${it.kind}" data-ev="${it.k}" data-status="${it.status}">${box}${extra}</g>`}).join('');
}
self.MusicPad={create,marksSVG};
})();
