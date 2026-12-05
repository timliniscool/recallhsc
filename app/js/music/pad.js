/* RecallHSC Music · the writing pad for recalling a figure by hand.
   MusicPad.create(host, figure, {hint}) -> {hasInk, read(), snapshot(), undo(), clear(), setStrokes(), destroy()}
   The staves (with clefs, key and time, or lines only, or nothing, by hint level) are drawn underneath and the student
   writes over them. Apple Pencil draws; once a pencil has been used, fingers and palms are ignored (fingers scroll the
   page). On a device without a pencil, a finger or mouse draws. Ink is kept in staff-space units of the layout, so
   recognition (js/music/recog.js) sees exactly where each stroke sits on the staves. Nothing is judged while writing. */
(function(){
'use strict';
const M=self.RecallMusic;
const PEN_KEY='essayRecall2m.penSeen';
const penKnown=()=>{try{return localStorage.getItem(PEN_KEY)==='1'}catch(_){return false}};
function create(host,fig,o){
  o=o||{};const hint=o.hint||'a';
  const wrap=document.createElement('div');wrap.className='mpad';wrap.setAttribute('role','group');
  wrap.setAttribute('aria-label','Writing area: write the figure with Apple Pencil, then press Check');
  host.appendChild(wrap);
  let mw=0,L=null,svgW=0,strokes=[],cur=null,penSeen=penKnown(),dpr=1;
  const cv=document.createElement('canvas'),cx=cv.getContext('2d');
  function layout(){
    const w=Math.max(300,host.clientWidth-2);
    // writing size: as big as fits the width and the screen height, 11–20 px per staff space (handwriting is bigger
    // than print); below 11 px the bars wrap onto more lines instead
    const nat=M.padLayout(fig,{hint}).L,availH=Math.max(260,innerHeight-(o.reserve||300));
    let sp=Math.min(20,w/nat.W,availH/nat.H);if(sp<11)sp=Math.min(20,Math.max(11,w/nat.W*1.9),availH/nat.H*1.6);sp=Math.max(11,sp);
    mw=w/sp+.01;const r=M.padLayout(fig,{hint,maxW:mw*sp,sp,fixed:true}); // mw: width in staff spaces (maxW is in px)
    L=r.L;svgW=w;wrap.style.width=(L.W*sp).toFixed(1)+'px';wrap.innerHTML=r.svg.replace('class="mscore"','class="mscore" aria-hidden="true"');wrap.appendChild(cv);
    requestAnimationFrame(fit);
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
  const at=e=>{const r=wrap.getBoundingClientRect(),u=L.W/r.width;return[(e.clientX-r.left)*u,(e.clientY-r.top)*u]};
  let pid=null;
  wrap.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'){if(!penSeen){penSeen=true;wrap.style.touchAction='';try{localStorage.setItem(PEN_KEY,'1')}catch(_){}}wrap.classList.add('pen')}
    else if(e.pointerType==='touch'&&penSeen)return; // palm rejection
    if(pid!=null)return;
    e.preventDefault();pid=e.pointerId;try{wrap.setPointerCapture(pid)}catch(_){}
    cur=[at(e)];redraw();
  });
  wrap.addEventListener('pointermove',e=>{
    if(e.pointerId!==pid||!cur)return;
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];for(const q of evs){const p=at(q),l=cur[cur.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>.03)cur.push(p)}
    redraw();
  });
  const end=e=>{if(e.pointerId!==pid)return;pid=null;if(cur&&cur.length){strokes.push(cur.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]));o.onInk&&o.onInk(strokes.length)}cur=null;redraw()};
  wrap.addEventListener('pointerup',end);wrap.addEventListener('pointercancel',end);
  wrap.addEventListener('touchstart',e=>{if(!penSeen||[...e.touches].some(t=>t.touchType==='stylus'))e.preventDefault()},{passive:false}); // keep iPad from scrolling under the pencil
  if(penSeen)wrap.classList.add('pen');else wrap.style.touchAction='none';
  // the area can still be settling when the pad is made (and the window can turn): lay out again while it's empty
  let rT=0,lastW=0;const onResize=()=>{clearTimeout(rT);rT=setTimeout(()=>{const w=host.clientWidth;if(!strokes.length&&Math.abs(w-lastW)>8){lastW=w;layout()}else fit()},120)};addEventListener('resize',onResize);
  const ro=self.ResizeObserver?new ResizeObserver(onResize):null;if(ro)ro.observe(host);
  layout();
  return{
    hasInk:()=>strokes.length>0,
    read(){return M.readInk(strokes,L,fig,{hint})},
    // the same, with the trained symbol classifier's help when it can be loaded (js/music/symnet.js)
    readAsync(){return self.MusicSymNet?MusicSymNet.readInk(strokes,L,fig,{hint}):Promise.resolve(M.readInk(strokes,L,fig,{hint}))},
    // the student's writing as an SVG (their ink over the same staves), for the result
    snapshot(over){
      const r=M.padLayout(fig,{hint:hint==='c'?'b':hint,maxW:mw*10,sp:10});
      const paths=strokes.map(s=>s.length===1?`<circle cx="${s[0][0]}" cy="${s[0][1]}" r=".12" fill="#1e3a8a"/>`:`<polyline points="${s.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#1e3a8a" stroke-width=".16" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
      const marks=(over||[]).map(m=>`<circle cx="${m.x.toFixed(2)}" cy="${m.y.toFixed(2)}" r=".95" fill="none" stroke="${M.COL[m.status]||M.COL.ok}" stroke-width=".22" opacity=".9"/>`).join('');
      return r.svg.replace('</svg>',`<g>${paths}</g><g>${marks}</g></svg>`).replace('aria-label="Writing area"','aria-label="Your writing"');
    },
    undo(){strokes.pop();redraw()},
    clear(){strokes=[];redraw()},
    setStrokes(s){strokes=s.map(x=>x.slice());redraw()},
    get layout(){return L},get strokes(){return strokes},
    destroy(){removeEventListener('resize',onResize);if(ro)ro.disconnect();wrap.remove()},
  };
}
self.MusicPad={create};
})();
