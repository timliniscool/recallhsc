/* RecallHSC · handwriting: write answers by hand, like the exam.
   HSC exams are handwritten, so students can practise writing their recall by hand.
   - Who gets it: ON by default on tablets (iPad, Android tablets, Windows/Chromebook tablets in tablet use, or any
     device a pen has been used on); OFF by default on phones and on laptops/desktops (touch screens included), where
     Settings (Study > Write answers by hand) and the menus (the mode switcher, or ⋯) switch it on. The student's own choice always wins and is remembered.
   - A sheet (lined or blank) in the card. A pen (Apple Pencil, S Pen, a Windows pen) always draws. Fingers and a
     mouse draw too, until a pen is seen: from then on touches are treated as a resting hand (palm rejection) and a
     finger scrolls the page. Very large touches (a palm) never draw.
   - No live recognition while writing: the student writes the whole answer, then presses Check. Only then is the
     page read, on the device itself (js/handwriting/hw.worker.js: a small open handwriting model, free, private,
     offline after a one-time download). The model (~107 MB) is only fetched once handwriting is really used: the
     student switches it on, or starts writing on the sheet. Typing-only students never download it.
   - Normal mode only (no game mode), and a focus-style screen: the stats panels are hidden; after each check the
     student sees their writing speed (wpm and strokes per second, from the time taken). */
(function(){
'use strict';
const UA=navigator.userAgent||'';
const $=id=>document.getElementById(id);
const SRC=(document.currentScript&&document.currentScript.src)||location.href; // to find hw.worker.js next to this file
const KEY='essayRecall2m.hw',SEEN='essayRecall2m.penSeen',PAPER='essayRecall2m.hwPaper',OFFER='essayRecall2m.hwOffer';
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}},put=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(_){}};
let penSeen=get(SEEN)==='1'; // a pen has been used on this device at some point (remembered): a strong tablet/pen signal
let penNow=false;            // a pen has been used in this visit

/* ---------- what kind of device is this? ----------
   'tablet' | 'phone' | 'desktop'. Signals, strongest first: the user agent (iPhone, iPad, Android with or without
   "Mobile"), iPadOS presenting as a Mac (a Mac with more than one touch point is an iPad: real Macs report 0),
   the browser's own mobile hint, then the input hardware: a coarse primary pointer with no hover anywhere (no mouse or
   trackpad attached) on a screen at least 600 CSS px on its short side is a tablet in tablet use. A remembered pen
   also counts as a tablet unless the screen is phone-sized. */
const mq=q=>{try{return matchMedia(q).matches}catch(_){return false}};
function deviceClass(){
  const tp=navigator.maxTouchPoints|0,uad=navigator.userAgentData;
  const short=Math.min(screen.width||innerWidth,screen.height||innerHeight)||Math.min(innerWidth,innerHeight);
  if(/iPhone|iPod/.test(UA))return 'phone';
  if(/iPad/.test(UA)||navigator.platform==='iPad'||(/Macintosh|Mac OS X/.test(UA)&&tp>1))return 'tablet';
  if(/Android/.test(UA))return /Mobile/.test(UA)||short<600?'phone':'tablet';
  if((uad&&uad.mobile)||/Mobi|Windows Phone/.test(UA))return short<600?'phone':'tablet';
  const coarse=mq('(pointer: coarse)'),noHover=mq('(any-hover: none)');
  if(tp>0&&coarse&&noHover)return short<600?'phone':'tablet';
  if(penSeen&&short>=600)return 'tablet';
  return 'desktop';
}
// for handwriting samples: the device class, with iPads named (they're most of the handwriting so far)
const deviceName=()=>{const c=deviceClass();return c==='tablet'&&(/iPad/.test(UA)||/Macintosh|Mac OS X/.test(UA))?'iPad':c};
// explicit choice ('1' on, '0' off) wins; otherwise on for tablets, unless game mode is on (handwriting is normal mode only)
const choice=()=>{const v=get(KEY);return v==='1'?true:v==='0'?false:null};
const byDefault=()=>deviceClass()==='tablet'&&!(typeof SET!=='undefined'&&SET.gamify);
let on=choice()??byDefault(),paper=get(PAPER)==='blank'?'blank':'lined';
let erasing=false,strokes=[],cur=null,busy=false,tStart=0,sid=0,preT=0;const sent=new Set(); // line keys already encoded in the background
let RULE=52,RULE0=24; // ruled line spacing, set from the sheet size (closer to real writing paper on bigger iPads)

/* ---------- markup ---------- */
const tb=$('typebox'),promptEl=$('prompt');if(!tb||!promptEl)return;
const promptHome={parent:promptEl.parentNode,next:promptEl.nextSibling};
const sw=document.createElement('button');
sw.className='btn small hwtoggle';sw.id='hwToggle';sw.type='button';sw.hidden=true;
tb.parentNode.insertBefore(sw,tb);
const offer=document.createElement('div');offer.className='hwoffer';offer.id='hwOffer';offer.hidden=true;
offer.innerHTML=`<span class="hwo-ic" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-pen"/></svg></span><span class="hwo-t"><b>Write it by hand</b><small>Practise your recall by hand on lined paper, like the exam. Read on your device, marked in seconds.</small></span><button class="btn small primary" id="hwTry" type="button">Try it</button><button class="btn small" id="hwNo" type="button">Not now</button>`;
offer.setAttribute('role','dialog');offer.setAttribute('aria-label','Try handwriting');
document.body.appendChild(offer); // a popup at the bottom, like the update bar
// the ⋯ menu's input switcher (next to Tap-to-pick words); the mode switcher in the header (#mHwT) and Settings have
// the same switch: an unobtrusive way in on computers, and back out
const mItem=document.createElement('button');mItem.className='mitem mem-item';mItem.id='mHw';mItem.type='button';mItem.textContent='Write by hand';
{const mc=$('mChoice'),mm=$('moreMenu');if(mc&&mc.parentNode)mc.parentNode.insertBefore(mItem,mc.nextSibling);else if(mm)mm.appendChild(mItem)}
mItem.onclick=()=>{const m=$('moreMenu');if(m)m.hidden=true;setOn(!on)};
const mSw=$('mHwT'),mRow=mSw&&mSw.closest('.mhw'); // in the header's mode switcher: answer by hand or by keyboard
const pad=document.createElement('div');pad.className='hwpad';pad.id='hwPad';pad.hidden=true;
pad.setAttribute('role','group');pad.setAttribute('aria-label','Handwriting sheet');
// part of the normal page: it takes the typing box's place in the card, just much bigger. The paper scrolls and grows.
pad.innerHTML=`<div class="hwsheet lined" id="hwSheet"><div class="hwpage" id="hwPage"><canvas id="hwCanvas" role="img" aria-label="Handwriting area. Write your answer with a pen or your finger, then press Check."></canvas><div class="hwscan" id="hwScan" aria-hidden="true"></div></div></div>
<div class="hwbar"><span class="hwnote" id="hwNote" role="status"></span>
<button class="btn small" id="hwPaper" type="button" aria-label="Paper style"></button>
<button class="btn small" id="hwUndo" type="button" title="Undo the last stroke"><svg class="ic" aria-hidden="true"><use href="#i-undo"/></svg>Undo</button>
<button class="btn small" id="hwErase" type="button" aria-pressed="false" title="Eraser: removes whole strokes. Two-finger tap on the sheet switches it on and off."><svg class="ic" aria-hidden="true"><use href="#i-eraser"/></svg>Eraser</button><button class="btn small" id="hwClear" type="button" title="Clear the whole sheet"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>Clear</button>
<button class="btn small" id="hwRetry" type="button" title="Clear the sheet and try this again"><svg class="ic" aria-hidden="true"><use href="#i-retry"/></svg>Retry</button>
<button class="btn small" id="hwType" type="button" title="Back to typing"><svg class="ic" aria-hidden="true"><use href="#i-type"/></svg>Type instead</button><button class="btn primary small" id="hwDone" type="button">Check</button></div>`;
const bar=pad.querySelector('.hwbar'),head=document.querySelector('#card .card-head');
if(head)head.appendChild(bar);else pad.insertBefore(bar,pad.firstChild); // the tools and Check join the card's top row: one compact line
pad.querySelector('#hwSheet').appendChild(bar.querySelector('#hwNote')); // status: a small label in the paper's corner, no extra row
// after Check, the marked answer and the result line (Next / Retry) show at the top, above the paper
const footEl=$('foot'),footHome={parent:footEl&&footEl.parentNode,next:footEl&&footEl.nextSibling};
function resultsOnTop(onTop){
  const s=pad.querySelector('.hwsheet');
  if(onTop){pad.insertBefore(tb,s);if(footEl)pad.insertBefore(footEl,s)}
  else{if(tb.parentNode===pad)pad.parentNode.insertBefore(tb,pad.nextSibling);if(footEl&&footEl.parentNode===pad)footHome.parent.insertBefore(footEl,footHome.next&&footHome.next.parentNode===footHome.parent?footHome.next:null)}
}
tb.parentNode.insertBefore(pad,tb); // the marked answer (the typing box) then shows below the paper after Check
/* The reader's progress card, floating above everything at the bottom of the screen (never behind the sheet): what's
   happening, an always-visible percentage, a bar, and one line of detail.
     download  "Downloading the handwriting reader" · 42% · "45 of 107 MB · one-off, then it works offline"
     prepare   "Getting it ready…" (the files are here; the reader is starting)
     read      "Reading your writing… line 2 of 5" (during Check) */
const loadBar=document.createElement('div');loadBar.className='hwload';loadBar.id='hwLoad';loadBar.hidden=true;
loadBar.setAttribute('role','progressbar');loadBar.setAttribute('aria-valuemin','0');loadBar.setAttribute('aria-valuemax','100');loadBar.setAttribute('aria-label','Handwriting reader');
loadBar.innerHTML='<div class="hwl-top"><span class="hwl-stage" id="hwLoadText">Getting the handwriting reader ready…</span><b class="hwl-pct" id="hwLoadPct">0%</b></div><div class="hwl-bar"><i id="hwLoadFill"></i></div><div class="hwl-sub" id="hwLoadSub"></div>';
document.body.appendChild(loadBar);
let loadPct=0,loadStage=null;
const MB=b=>(b/1048576).toFixed(b>=10485760?0:1);
function card(stage,pct,text,sub){
  if(stage==null){loadBar.hidden=true;loadStage=null;loadBar.className='hwload';return}
  if(stage!==loadStage){loadPct=0;loadStage=stage}
  pct=Math.max(stage==='download'?loadPct:0,Math.min(100,pct)); // a download never goes backwards
  if(stage==='download')loadPct=pct;
  loadBar.hidden=false;loadBar.className='hwload '+stage;
  $('hwLoadText').textContent=text;$('hwLoadPct').textContent=Math.round(pct)+'%';$('hwLoadSub').textContent=sub||'';
  $('hwLoadFill').style.transform=`scaleX(${Math.max(.02,pct/100)})`;loadBar.setAttribute('aria-valuenow',String(Math.round(pct)));loadBar.setAttribute('aria-valuetext',`${text} ${Math.round(pct)}%`);
}
function loading(pct,loaded,total){
  if(pct==null){if(loadStage!=='read')card(null);return}
  if(loadStage==='read')return;
  if(pct>=99.5)card('prepare',100,'Getting it ready…','Downloaded. Starting the reader on your device (only the first time takes this long).');
  else card('download',pct,'Downloading the handwriting reader',total?`${MB(loaded)} of ${MB(total)} MB · one-off, then it works offline`:'One-off download, then it works offline');
}
const cv=$('hwCanvas'),cx=cv.getContext('2d'),note=$('hwNote'),sheet=$('hwSheet'),page=$('hwPage'),scan=$('hwScan');
/* Line spacing is about 10 mm on the glass on every iPad, in either orientation (writing size shouldn't change when
   the iPad is turned): 54 CSS px on standard iPads (132 px per inch). iPad mini 6/7 (744 px short side) packs CSS px
   tighter (163 per inch), so it gets 62 to keep the same physical size. The margin follows the sheet's width.
   Only changed while the sheet is empty, so ink and rules stay aligned. */
const MINI=Math.min(screen.width,screen.height)===744;
const DEVICE_RULE=MINI?62:54;
function ruling(){
  if(strokes.length)return;
  const w=sheet.clientWidth||800;
  RULE=DEVICE_RULE;RULE0=Math.round(RULE*.45);
  sheet.style.setProperty('--rule',RULE+'px');sheet.style.setProperty('--rule0',RULE0+'px');
  sheet.style.setProperty('--margin',Math.round(Math.min(110,Math.max(40,w*.07)))+'px');
  pageH=0;page.style.height='';grow();
}
let pageH=0; // the paper grows as the student writes near the bottom: no end to it
let fitH=0; // the sheet's height before any writing: the screen below the pinned toolbar
function grow(minH){const want=Math.max(minH||0,fitH,RULE0+RULE*16);if(want>pageH){pageH=Math.ceil((want-RULE0)/RULE)*RULE+RULE0;page.style.height=pageH+'px';requestAnimationFrame(fit)}}
const say=t=>{note.textContent=t||''};

/* ---------- canvas ---------- */
let DPR=1;
function fit(){
  const r=cv.getBoundingClientRect();if(!r.width||!r.height)return;
  DPR=Math.min(1.5,devicePixelRatio||1); // long pages: keep the canvas memory sensible
  const w=Math.round(r.width*DPR),h=Math.round(r.height*DPR);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;redraw()}
}
function seg(s){
  const p=s.pts;if(!p.length)return;
  cx.lineCap='round';cx.lineJoin='round';cx.strokeStyle=cx.fillStyle=s.red?'#dc2626':'#0b1324';
  if(s.red){ // red marking pen: a fine, even ballpoint line for annotating after marking
    if(p.length===1){cx.beginPath();cx.arc(p[0][0]*DPR,p[0][1]*DPR,1.4*DPR,0,7);cx.fill();return}
    cx.lineWidth=1.5*DPR;cx.beginPath();cx.moveTo(p[0][0]*DPR,p[0][1]*DPR);for(let i=1;i<p.length;i++)cx.lineTo(p[i][0]*DPR,p[i][1]*DPR);cx.stroke();return}
  if(p.length===1){cx.beginPath();cx.arc(p[0][0]*DPR,p[0][1]*DPR,(1+p[0][2]*1.6)*DPR,0,7);cx.fill();return}
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i];cx.lineWidth=(1.1+((a[2]+b[2])/2)*2.6)*DPR;
    cx.beginPath();cx.moveTo(a[0]*DPR,a[1]*DPR);cx.lineTo(b[0]*DPR,b[1]*DPR);cx.stroke();
  }
}
function redraw(){cx.clearRect(0,0,cv.width,cv.height);strokes.forEach(seg)}
const at=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top,e.pressure>0?e.pressure:.5]};
/* Which pointers draw (palm rejection). A pen always draws. Until a pen has been seen IN THIS VISIT, a finger or a
   mouse draws too: laptops, and tablets used without a pen (a pen from an earlier visit may have gone flat, so the
   remembered pen only counts towards the tablet default, never against a finger). Once a pen is seen,
   touches are a hand resting on the screen: they never draw, and a finger scrolls the page (touch-action: pan-y).
   A touch with a large contact area is a palm and never draws; nor does a second finger (that's a gesture: two-finger
   scroll, or a two-finger tap for the eraser), which also takes back the stroke the first finger had just started. */
const PALM=30; // CSS px of contact: a fingertip reports well under this, a resting hand far more
const penMode=()=>penNow;
const palm=e=>e.pointerType==='touch'&&((+e.width||0)>PALM||(+e.height||0)>PALM);
const touches=new Set(); // touch pointers currently down on the sheet
function drop(s){const i=strokes.indexOf(s);if(i>=0){strokes.splice(i,1);redraw()}if(cur===s)cur=null}
function draws(e){
  if(e.pointerType==='pen')return true;
  if(e.pointerType==='mouse')return e.button===0;
  if(e.pointerType==='touch')return !penMode()&&!palm(e)&&touches.size<=1;
  return false;
}
function penUI(){sheet.classList.toggle('fingers',!penMode());sw.hidden=!(on||penSeen)} // fingers draw: the canvas mustn't pan
cv.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){touches.add(e.pointerId);if(touches.size>1&&cur&&cur.kind==='touch'){drop(cur);return}} // a second finger: a gesture
  if(e.pointerType==='pen'&&cur&&cur.kind==='touch')drop(cur); // the pen arrived: what the hand drew wasn't writing
  if(!draws(e)||(busy&&!document.body.classList.contains('hwmarked')))return;
  if(!W)reader(); // writing has started: get the reader ready (the one-time download starts here at the latest)
  e.preventDefault();try{cv.setPointerCapture(e.pointerId)}catch(_){}
  {const r=cv.getBoundingClientRect();if(Math.abs(cv.width-Math.round(r.width*DPR))>1||Math.abs(cv.height-Math.round(r.height*DPR))>1)fit()} // never draw on a stale canvas size
  if(erasing){cur={erase:true,pid:e.pointerId,kind:e.pointerType};eraseAt(at(e));return}
  if(!tStart)tStart=performance.now();
  try{if(task&&task.type==='build'&&SET.hide)prompt.classList.add('veil')}catch(_){} // hide the prompt as you write, like typing
  // after marking, the pen becomes a red marking pen: annotations only, never read or marked
  if(document.body.classList.contains('hwmarked')){cur={id:++sid,pts:[at(e)],red:true,pid:e.pointerId,kind:e.pointerType};strokes.push(cur);seg(cur);return}
  cur={id:++sid,pts:[at(e)],pid:e.pointerId,kind:e.pointerType};strokes.push(cur);seg(cur);say('');clearReading();clearTimeout(preT);
  if(marks.length||mkCur){marks=[];mkCur=null;mkx.clearRect(0,0,mk.width,mk.height)} // starting the answer clears the markup on the sentence
});
cv.addEventListener('pointermove',e=>{
  if(!cur||e.pointerId!==cur.pid||e.pointerType!==cur.kind)return;e.preventDefault();
  if(palm(e)){if(!cur.erase)drop(cur);cur=null;return} // the contact spread out: a palm landing, not a finger writing
  // Apple Pencil hover (newer iPads) sends moves with nothing pressed: never draw then; the stroke ends there
  if(e.pointerType==='pen'&&!(e.buttons&1)&&!(e.pressure>0)){end(e);return}
  if(cur.erase){eraseAt(at(e));return}
  let evs=e.getCoalescedEvents?e.getCoalescedEvents():[];if(!evs.length)evs=[e]; // some browsers return none
  const start=Math.max(0,cur.pts.length-1);
  for(const ev of evs)cur.pts.push(at(ev));
  seg({pts:cur.pts.slice(start),red:cur.red}); // keep the pen: red after marking, black before
});
const end=e=>{if(e.pointerType==='touch')touches.delete(e.pointerId);if(cur&&e.pointerId===cur.pid&&e.pointerType===cur.kind){const was=cur;cur=null;if(!was.erase&&!was.red){clearTimeout(preT);preT=setTimeout(preEncode,600);
  // writing near the bottom: add ten more lines of paper
  let maxY=0;for(const p of was.pts)if(p[1]>maxY)maxY=p[1];if(maxY>pageH-RULE*4)grow(pageH+RULE*10)}}};
/* Eraser: object by object. Any stroke the pen (or finger) passes within ~10px of is removed whole. */
function eraseAt([x,y]){
  const r2=100,before=strokes.length;
  for(let i=strokes.length-1;i>=0;i--){const p=strokes[i].pts;
    for(let k=0;k<p.length;k++){const a=p[k],b=p[k+1]||a,dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy;let t=L?((x-a[0])*dx+(y-a[1])*dy)/L:0;t=t<0?0:t>1?1:t;const qx=a[0]+t*dx-x,qy=a[1]+t*dy-y;if(qx*qx+qy*qy<=r2){strokes.splice(i,1);break}}}
  if(strokes.length!==before){redraw();clearReading()}
}
function setErase(v){erasing=!!v;const b=$('hwErase');b.setAttribute('aria-pressed',String(erasing));b.classList.toggle('on',erasing);sheet.classList.toggle('erasing',erasing);say(erasing?'Eraser on: touch strokes to remove them.':'')}
// Safari doesn't give websites the Apple Pencil double-tap, so a two-finger tap on the sheet toggles the eraser instead
// While fingers draw, the browser doesn't pan over the paper, so two fingers scroll the page here instead.
{let t0=0,moved=false,midY=null;
  sheet.addEventListener('touchstart',e=>{midY=null;if(e.touches.length===2&&[...e.touches].every(t=>t.touchType!=='stylus')){t0=performance.now();moved=false}},{passive:true});
  sheet.addEventListener('touchmove',e=>{moved=true;
    if(e.touches.length===2&&sheet.classList.contains('fingers')){const y=(e.touches[0].clientY+e.touches[1].clientY)/2;if(midY!=null)scrollBy(0,midY-y);midY=y}else midY=null},{passive:true});
  sheet.addEventListener('touchend',e=>{midY=null;if(t0&&e.touches.length===0){if(!moved&&performance.now()-t0<350)setErase(!erasing);t0=0}},{passive:true});}
cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('lostpointercapture',e=>{if(e.pointerType==='touch')touches.delete(e.pointerId)});
cv.addEventListener('touchstart',e=>{if(e.touches.length===1&&e.touches[0].touchType==='stylus')e.preventDefault()},{passive:false});
/* The sheet is part of the page, not a box that scrolls inside it: a finger anywhere (on the paper too) scrolls the
   page, and the paper grows as the student writes. The toolbar with Check stays pinned at the top while scrolling, and
   the paper alone fills the screen below it (portrait or landscape, Safari's bars shown or hidden). */
function fitHeight(){
  if(!on)return;
  const vh=(window.visualViewport&&visualViewport.height)||innerHeight;
  const top=document.querySelector('.top'),topH=top?top.getBoundingClientRect().height:0,headH=head?head.getBoundingClientRect().height:0;
  document.documentElement.style.setProperty('--toph',Math.round(topH)+'px');
  const h=Math.round(Math.min(1600,Math.max(430,vh-topH-headH-24)));
  if(Math.abs(fitH-h)>2){fitH=h;if(!strokes.length){pageH=0;page.style.height=''}grow()}
}
addEventListener('resize',()=>requestAnimationFrame(()=>{ruling();fitHeight();fit()}));
addEventListener('orientationchange',()=>setTimeout(()=>{ruling();fitHeight();fit()},300));
if(window.visualViewport)visualViewport.addEventListener('resize',()=>requestAnimationFrame(fitHeight));
// the sheet can change width without the window resizing (results moving to the top, panels, fonts, rotation):
// re-fit then too, or the ink is drawn scaled and lands away from the pencil tip
if(self.ResizeObserver)new ResizeObserver(()=>requestAnimationFrame(fit)).observe(cv);

/* ---------- splitting the page into written lines ----------
   Lined paper: each stroke belongs to the ruled line its middle sits on. Blank paper: strokes are grouped by height. */
/* Scribbles: a dense back-and-forth stroke is a crossing-out. It's left out of the reading, along with whatever
   ink it covers (the crossed-out words). */
// Joined-up (cursive) words loop back and forth too, so only an extremely dense stroke counts: its path goes over
// the same spot many times (at least 6x its own width, with 8+ long sweeps), AND it either covers other ink
// (a crossing-out) or is an obvious scrawl (12x its width, 14+ sweeps). A cursive word is ~3-4x its width.
function scribbled(){
  const out=new Set(),cands=[];
  for(const s of strokes){const p=s.pts;if(p.length<20||s.red)continue;
    let len=0,x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    for(let i=1;i<p.length;i++)len+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);
    for(const[x,y] of p){if(x<x0)x0=x;if(y<y0)y0=y;if(x>x1)x1=x;if(y>y1)y1=y}
    const w=Math.max(12,x1-x0);
    // long sweeps: horizontal direction changes that come after a run of at least 30% of the stroke's width
    let sweeps=0,dir=0,run=0;
    for(let i=1;i<p.length;i++){const dx=p[i][0]-p[i-1][0];if(Math.abs(dx)<1)continue;const d=Math.sign(dx);
      if(d===dir)run+=Math.abs(dx);else{if(dir&&run>=w*.3)sweeps++;dir=d;run=Math.abs(dx)}}
    if(len>=w*6&&sweeps>=8)cands.push({s,box:[x0-4,y0-4,x1+4,y1+4],obvious:len>=w*12&&sweeps>=14});
  }
  for(const c of cands){
    const covered=strokes.filter(o=>o!==c.s&&!cands.some(k=>k.s===o)&&o.pts.filter(([x,y])=>x>=c.box[0]&&x<=c.box[2]&&y>=c.box[1]&&y<=c.box[3]).length>=o.pts.length*.7);
    if(covered.length||c.obvious){out.add(c.s);covered.forEach(o=>out.add(o))}
  }
  return out;
}
function lineGroups(){
  const skip=scribbled();
  const items=strokes.filter(s=>!skip.has(s)&&!s.red).map(s=>{let y0=1e9,y1=-1e9,x0=1e9,x1=-1e9;for(const[x,y] of s.pts){if(y<y0)y0=y;if(y>y1)y1=y;if(x<x0)x0=x;if(x>x1)x1=x}return{s,y0,y1,x0,x1,mid:(y0+y1)/2}});
  const groups=[];
  if(paper==='lined'){
    // each stroke belongs to the line where most of its ink sits in the writing band (just above that line's rule),
    // so tails (p, g, y) and tall letters (l, d, f) stay with their own word
    const m=new Map();
    for(const it of items){
      const votes=new Map();
      for(const[,y] of it.s.pts){const base=Math.round((y-RULE0)/RULE); // nearest rule below/above
        for(const L of [base-1,base]){const rule=RULE0+(L+1)*RULE;if(y>=rule-RULE*.8&&y<=rule+RULE*.12)votes.set(L,(votes.get(L)||0)+1)}}
      let li=Math.max(0,Math.floor((it.mid-RULE0)/RULE)),best=-1;for(const[L,v] of votes)if(v>best){best=v;li=Math.max(0,L)}
      if(!m.has(li))m.set(li,[]);m.get(li).push(it)}
    for(const k of [...m.keys()].sort((a,b)=>a-b))groups.push(m.get(k));
  }else{
    const hs=items.map(i=>i.y1-i.y0).sort((a,b)=>a-b),h=Math.max(18,hs[hs.length>>1]||24);
    for(const it of items.slice().sort((a,b)=>a.mid-b.mid)){
      const g=groups[groups.length-1];
      if(g&&Math.abs(it.mid-g.mid)<h*.9){g.push(it);g.mid=g.reduce((a,b)=>a+b.mid,0)/g.length}else{const n=[it];n.mid=it.mid;groups.push(n)}
    }
  }
  return groups.map(g=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,n=0;for(const i of g){x0=Math.min(x0,i.x0);y0=Math.min(y0,i.y0);x1=Math.max(x1,i.x1);y1=Math.max(y1,i.y1);n+=i.s.pts.length}
    const ss=g.map(i=>i.s);return{strokes:ss,x0,y0,x1,y1,key:paper[0]+ss.map(s=>s.id).sort((p,q)=>p-q).join(',')+':'+n}});
}
function lineImage(L){
  const pad=10,x0=L.x0-pad,y0=L.y0-pad,x1=L.x1+pad,y1=L.y1+pad;
  const k=Math.min(2,96/Math.max(1,y1-y0)); // about 96px tall: plenty for the model, quick to process
  const o=document.createElement('canvas');o.width=Math.max(8,Math.round((x1-x0)*k));o.height=Math.max(8,Math.round((y1-y0)*k));
  const g=o.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,o.width,o.height);
  g.lineCap='round';g.lineJoin='round';g.strokeStyle='#000';g.fillStyle='#000';
  for(const s of L.strokes){const p=s.pts;
    if(p.length===1){g.beginPath();g.arc((p[0][0]-x0)*k,(p[0][1]-y0)*k,2.2*k,0,7);g.fill();continue}
    for(let i=1;i<p.length;i++){g.lineWidth=(1.6+((p[i-1][2]+p[i][2])/2)*2.2)*k;g.beginPath();g.moveTo((p[i-1][0]-x0)*k,(p[i-1][1]-y0)*k);g.lineTo((p[i][0]-x0)*k,(p[i][1]-y0)*k);g.stroke()}}
  return new Promise(r=>o.toBlob(b=>r(b),'image/png'));
}

/* ---------- live "reading" view: a scan beam per line, then the words it read under each line ---------- */
function clearReading(){scan.innerHTML='';sheet.classList.remove('reading')}
function showLines(lines){
  scan.innerHTML=lines.map((L,i)=>`<div class="hwl" data-i="${i}" style="top:${L.y0-6}px;height:${L.y1-L.y0+12}px;left:${Math.max(0,L.x0-8)}px;width:${L.x1-L.x0+16}px"><i></i><span class="hwread"></span></div>`).join('');
  sheet.classList.add('reading');
}
function markLine(i,state,text){
  const el=scan.querySelector(`.hwl[data-i="${i}"]`);if(!el)return;
  el.classList.remove('wait','now','read','done','fix');el.classList.add(state);
  if(text!=null)el.querySelector('.hwread').textContent=text;
}

/* ---------- the on-device reader (Web Worker) ---------- */
const MODEL_VERSION='r8'; // bump when the reader model changes (with MODEL in sw.js)
/* The card no longer depends on a "downloaded before" flag: that flag was shared by the main site and the beta (one
   origin) while each site keeps its own copy of the model, so after the main site's download the beta downloaded
   107 MB with no percentage at all. Now the card follows what really happens: download progress when bytes arrive,
   "Getting it ready…" when the files are already here and the reader takes a moment to start. */
let slowT=0,startT=0;
let W=null,ready=false,seq=0,lastBeat=0,dog=0,restarts=0;const waiting=new Map();
const WASM_KEY='essayRecall2.hwCpu',appleTouch=/iPad/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const cpuOnly=()=>appleTouch||(()=>{try{return localStorage.getItem(WASM_KEY)==='1'}catch(_){return false}})();
function stuck(){ // no bytes and no 'ready' for 40 s: start again on the CPU path (files already here are kept)
  if(ready||!W)return;try{W.terminate()}catch(_){}W=null;try{localStorage.setItem(WASM_KEY,'1')}catch(_){}
  if(restarts++<1){reader();return}
  card('prepare',100,'The handwriting reader didn’t start','Check your connection, then tap Retry.');
  const sub=document.getElementById('hwLoadSub');if(sub&&!document.getElementById('hwRetry')){const b=document.createElement('button');b.className='btn small';b.id='hwRetry';b.type='button';b.textContent='Retry';b.onclick=()=>{b.remove();restarts=0;reader()};sub.appendChild(b)}
}
/* The reader (and its ~107 MB model, plus the runtime) is only started once handwriting is really used: the student
   switches it on, starts writing on the sheet, or presses Check. Never on page load, so a tablet where handwriting is
   on by default but the student just types downloads nothing. */
function reader(){
  if(W)return W;
  try{W=new Worker(new URL('hw.worker.js',SRC),{type:'module'})}catch(_){W=null;return null}
  powerCheck();
  // already downloaded: the reader usually starts in a second or two; if it takes longer, say so (with a rough %)
  startT=performance.now();clearTimeout(slowT);
  const starting=()=>{if(ready||loadStage==='download'||loadStage==='read')return;const k=Math.min(.92,(performance.now()-startT-1200)/4000);card('prepare',Math.max(5,k*100),'Getting the handwriting reader ready…','It’s on your device already. This takes a moment the first time each visit.');slowT=setTimeout(starting,250)};
  slowT=setTimeout(starting,1200);
  lastBeat=performance.now();clearInterval(dog);dog=setInterval(()=>{if(ready){clearInterval(dog);return}if(performance.now()-lastBeat>40000){clearInterval(dog);stuck()}},2000);
  W.onmessage=e=>{const m=e.data||{};if(m.type==='progress'||m.type==='ready')lastBeat=performance.now();
    if(m.type==='progress'&&!ready&&m.total)loading(m.loaded/m.total*100,m.loaded,m.total);
    else if(m.type==='ready'){ready=true;loading(null);clearTimeout(slowT);if(!busy)say('')}
    else if(m.type==='line'){const w=waiting.get(m.id);if(w&&w.onLine)w.onLine(m)}
    else if(m.type==='result'||m.type==='error'){const w=waiting.get(m.id);if(w){waiting.delete(m.id);m.type==='result'?w.ok(m):w.no(new Error(m.message))}else if(m.type==='error'&&!busy)say('The handwriting reader couldn’t start. Check your connection, then try again.')}
  };
  W.onerror=()=>{for(const w of waiting.values())w.no(new Error('worker'));waiting.clear();W=null;ready=false;clearInterval(dog);if(restarts<2)stuck()};
  W.postMessage({type:'load',wasm:cpuOnly()});
  return W;
}
function checkLines(lines,expected,onLine){
  const w=reader();if(!w)return Promise.reject(new Error('no-worker'));
  const id=++seq;return new Promise((ok,no)=>{waiting.set(id,{ok,no,onLine});w.postMessage({type:'check',id,expected,lines})});
}
/* While the student writes, quietly read every finished line (all but the one being written) in the background, so
   Check only has the last line left to do: the marking appears almost at once, with exactly the same reading. Nothing
   is shown: this is not live recognition, just getting ahead. To save battery it only prepares the lines (the costly
   picture step), without reading them, when the iPad looks like it's saving power. */
let saving=false,powerChecked=false;
function powerCheck(){if(powerChecked)return;powerChecked=true;
  // Low Power Mode isn't visible to websites, but it halves the screen's frame rate (to 30 a second): measure that.
  // Also: a low battery that isn't charging (where the browser says), or data saver.
  try{if(navigator.connection&&navigator.connection.saveData)saving=true}catch(_){}
  try{if(navigator.getBattery)navigator.getBattery().then(b=>{const f=()=>{saving=saving||(!b.charging&&b.level<=.2)};f();b.addEventListener('levelchange',f);b.addEventListener('chargingchange',()=>{saving=!b.charging&&b.level<=.2})})}catch(_){}
  const ts=[];const tick=t=>{ts.push(t);if(ts.length<40){requestAnimationFrame(tick);return}
    const d=ts.slice(1).map((x,i)=>x-ts[i]).sort((a,b)=>a-b),med=d[d.length>>1];if(med>28&&med<40&&!document.hidden)saving=true};
  setTimeout(()=>{if(!document.hidden)requestAnimationFrame(tick)},1500);
}
async function preEncode(){
  if(!on||busy||!strokes.length)return;
  const w=reader();if(!w)return;
  const last=strokes[strokes.length-1],lines=lineGroups(),cur=lines.findIndex(L=>L.strokes.includes(last));
  const done=lines.slice(0,cur<0?lines.length:cur); // the lines above the one being written
  if(!done.length)return;
  if(saving||!task){
    for(const L of done){if(sent.has(L.key))continue;sent.add(L.key);w.postMessage({type:'encode',key:L.key,blob:await lineImage(L)})}
    return;
  }
  const sig=done.map(L=>L.key).join(';')+'|'+task.text.length;if(sig===preSig)return;preSig=sig;
  const blobs=await Promise.all(done.map(lineImage));
  w.postMessage({type:'preread',expected:task.text,lines:done.map((L,i)=>({key:L.key,blob:blobs[i]}))});
}
let preSig='';

/* ---------- reading + marking ---------- */
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// scrolled down the paper: back up to the top of the card (results, or the next sentence)
function toCard(){const c=document.getElementById('card');if(!c)return;const t=c.getBoundingClientRect().top;if(t<0)scrollTo({top:Math.max(0,t+scrollY-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toph'))||0)-6),behavior:'smooth'})}
async function read(){
  if(busy)return;
  if(!strokes.length){say('Write your answer on the sheet first.');return}
  if(typeof phase==='undefined'||phase!=='type')return;
  const secs=Math.max(1,(performance.now()-(tStart||performance.now()))/1000),nStrokes=strokes.length;
  busy=true;$('hwDone').disabled=true;pad.classList.add('busy');
  if(self.track)track('hw-check');
  const lines=lineGroups();showLines(lines);lines.forEach((_,i)=>markLine(i,'wait'));
  say(ready?'Reading your writing…':'Getting the handwriting reader ready…');
  try{
    const blobs=await Promise.all(lines.map(lineImage));
    const rawRead=[];last=null;
    markLine(0,'now');
    const reading=(i)=>{if(!ready)return;card('read',i/lines.length*100,i<lines.length?`Reading your writing… line ${i+1} of ${lines.length}`:'Checking against your essay…','On your device. Nothing is uploaded.')};
    reading(0);
    const r=await checkLines(lines.map((L,i)=>({key:L.key,blob:blobs[i],width:L.x1-L.x0})),task.text,m=>{if(m.ok===null){rawRead[m.i]=m.text||'';markLine(m.i,'read',m.text||'·');markLine(m.i+1,'now');reading(m.i+1);say(m.i+1<lines.length?`Reading your writing… line ${m.i+2} of ${lines.length}`:'Checking against your essay…')}else markLine(m.i,m.ok?'done':'fix',m.text||'·')});
    card(null);
    r.texts.forEach((t,i)=>markLine(i,r.oks[i]?'done':'fix',t||'·'));
    const text=r.texts.join(' ').replace(/\s+/g,' ').trim();
    if(!text){say('Couldn’t make out any words. Try writing a little larger, on the lines.');return}
    say(`Read in ${(r.ms/1000).toFixed(1)}s. Marking…`);
    await sleep(650); // a moment to see what was read
    const words=tokens(text).length,wpm=Math.round(words/(secs/60)),sps=(nStrokes/secs).toFixed(1);
    // progress counts (sentences learnt, position), but the typing statistics don't: keep a copy and put it back
    // after the marking, then record this attempt in the handwriting statistics instead
    const typingStats=JSON.parse(JSON.stringify(S.stats)),typingTime=S.stats.time;
    typed=text;if(typeof taSet==="function")taSet(text);else ta.value=text;renderTyped();
    if(self.track)track('handwriting');
    document.body.classList.add('hwmarked');resultsOnTop(true);sheet.classList.add('redpen');toCard();
    say('Red pen on: notes you add now aren’t marked');note.classList.add('red'); // the ink stays; the marked answer shows at the top
    check();
    for(let i=0;i<80&&phase==='marking';i++)await sleep(50);
    S.stats=typingStats;S.stats.time=typingTime;
    const hs=S.hw||(S.hw={att:0,pass:0,words:0,secs:0,strokes:0,bestWpm:0});
    hs.att++;if(phase==='ok'||phase==='review'){hs.pass++;if(self.track)track('hw-pass')}hs.words+=words;hs.secs+=secs;hs.strokes+=nStrokes;hs.bestWpm=Math.max(hs.bestWpm,wpm);
    save();if(typeof renderSide==='function')renderSide();
    // for a marking report (and the writing samples): the pictures of each line, what was read, what was marked
    last={images:await Promise.all(blobs.map(toDataURL)),read:rawRead.join(' / '),final:text,ok:phase==='ok'||phase==='review'};
    sendSample(last);
    const f=$('foot');
    if(f){const s=document.createElement('span');s.className='hwstats';s.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-pen"/></svg>';s.append(`${wpm} words a minute · ${Math.round(secs)}s · ${hs.pass} of ${hs.att} passed by hand`);f.querySelectorAll('.resmsg~span:not(.spacer):not(.hwstats)').forEach(x=>x.remove());f.insertBefore(s,f.querySelector('.spacer')||null);
      askSamples(f,hs.pass)}
    if(self.announce)announce(`Handwriting: ${wpm} words per minute, ${sps} strokes per second.`);
  }catch(err){
    say('Couldn’t read the writing just now. Your ink is still here: try Check again.');clearReading();
  }finally{busy=false;$('hwDone').disabled=false;pad.classList.remove('busy');if(loadStage==='read')card(null)}
}

/* ---------- writing samples: help improve the reader ----------
   Signed in (linked to the account) or anonymous. At most 120 a day from one device. Sends the line pictures, what was
   read and marked, and the expected words, write-only to the feedback table.
   THE BETA: on unless switched off (Settings > App > Privacy). Beta testers agreed to share by joining the beta. On the main
   site sharing is opt-in instead (Settings, or a one-line invitation under the result after a few passed checks; that
   invitation is kept here but never shows while the default is on). The setting is shared by both sites (one origin): 'on', 'off', or unset (the site's default). */
let last=null;
const toDataURL=b=>new Promise(res=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.onerror=()=>res('');r.readAsDataURL(b)});
const SAMPLES='essayRecall2m.hwSamples';
const SAMPLES_DEFAULT=true; // this is the beta branch: samples are on unless switched off (main: false, opt-in)
const samplesOn=()=>{const v=get(SAMPLES);return v==='on'||(SAMPLES_DEFAULT&&v!=='off')};
function setSamples(v){put(SAMPLES,v?'on':'off');put(ASKED,'1');const ss=$('sHwSamples');if(ss)ss.checked=v}
/* After a few passed handwriting checks, one unobtrusive line under the result invites the student to share samples.
   Shown until they answer (either way) or dismiss it; never once they've decided. */
const ASKED='essayRecall2m.hwSampleAsk',ASK_AFTER=3;
function askSamples(f,passes){
  if(SAMPLES_DEFAULT||get(SAMPLES)!=null||get(ASKED)==='1'||passes<ASK_AFTER||$('hwAsk'))return;
  const a=document.createElement('span');a.className='hwask';a.id='hwAsk';
  a.innerHTML='<label><input type="checkbox" class="sw" id="hwAskSw"> <span>Share my handwriting samples to improve the reader</span></label> <a href="privacy.html" target="_blank" rel="noopener">What’s sent?</a> <button type="button" class="hwaskx" id="hwAskNo" aria-label="Not now"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg></button>';
  f.insertBefore(a,f.querySelector('.spacer')||null);
  $('hwAskSw').onchange=e=>{setSamples(e.target.checked);if(self.toast)toast(e.target.checked?'Thanks! Samples will be shared. Change this any time in Settings.':'Samples won’t be shared.')};
  $('hwAskNo').onclick=()=>{put(ASKED,'1');a.remove()};
}
async function sendSample(s){
  try{
    if(!samplesOn()||!s||!s.images.length)return;
    const c=self.RECALL_CLOUD;if(!c||!c.url||!c.anonKey||!c.feedback)return;
    // signed in: the sample is linked to the account (so it's deleted with it); signed out: sent anonymously
    const t=(self.RecallCloudAuth?await self.RecallCloudAuth():null)||c.anonKey;
    const day=new Date().toISOString().slice(0,10),n=JSON.parse(get('essayRecall2m.hwSampleDay')||'{}');
    if(n.d===day&&n.c>=120)return;put('essayRecall2m.hwSampleDay',JSON.stringify({d:day,c:(n.d===day?n.c:0)+1}));
    await fetch(c.url.replace(/\/$/,'')+'/rest/v1/feedback',{method:'POST',headers:{'apikey':c.anonKey,'Authorization':'Bearer '+t,'Content-Type':'application/json','Prefer':'return=minimal'},
      body:JSON.stringify({kind:'hw_sample',mode:typeof attemptMode!=='undefined'?String(attemptMode).slice(0,20):null,task_type:task?String(task.type).slice(0,20):null,
        expected:String(task?task.text:'').slice(0,20000),answer:String(s.final||'').slice(0,20000),read_text:String(s.read||'').slice(0,20000),ok:!!s.ok,
        images:s.images.slice(0,40),device:deviceName(),app_version:(/\/beta(\/|$)/.test(location.pathname)?'beta':'main')+' · reader '+MODEL_VERSION})}); // the site and which model read it
  }catch(_){} // samples are best-effort: never interrupt studying
}
/* ---------- on/off, paper, per-task reset ---------- */
function setPaper(p){paper=p==='blank'?'blank':'lined';put(PAPER,paper==='blank'?'blank':null);sheet.classList.toggle('lined',paper==='lined');$('hwPaper').innerHTML=paper==='lined'?'<svg class="ic" aria-hidden="true"><use href="#i-list"/></svg>Lined':'<svg class="ic" aria-hidden="true"><use href="#i-doc"/></svg>Blank';$('hwPaper').title=paper==='lined'?'Lined paper. Tap for blank paper':'Blank paper. Tap for lined paper';$('hwPaper').setAttribute('aria-label',paper==='lined'?'Paper: lined (switch to blank)':'Paper: blank (switch to lined)');clearReading()}
let shown=false; // the on/off state the page was last laid out for (the page starts as plain typing)
function apply(){
  const changed=on!==shown;shown=on;
  document.body.classList.toggle('hw',on);
  if(changed){
    try{if(typeof task!=='undefined'&&task&&phase==='type'&&typeof renderPrompt==='function')renderPrompt()}catch(_){} // titles say Write/Type
    try{ta.readOnly=on||(typeof choiceOn==='function'&&choiceOn());if(on)ta.blur()}catch(_){} // no keyboard or Scribble text box under the paper
    if(typeof applyPanels==='function')applyPanels(); // focus-style while handwriting: the stats panels step aside
  }
  pad.hidden=!on;penUI();
  sw.innerHTML=on?'<svg class="ic" aria-hidden="true"><use href="#i-type"/></svg>Type instead':'<svg class="ic" aria-hidden="true"><use href="#i-pen"/></svg>Handwrite';sw.setAttribute('aria-pressed',String(on));
  // the popup only where handwriting is meant to be the default but isn't on (a tablet in game mode); never on computers
  offer.hidden=on||get(OFFER)==='no'||choice()!==null||deviceClass()!=='tablet';
  mItem.textContent=on?'Switch to typing':'Write by hand';mItem.hidden=!on&&deviceClass()==='phone';
  if(mSw){mSw.checked=on;mRow.hidden=mItem.hidden} // the mode switcher's switch: not offered on phones (unless it's on)
  const s=$('sHw');if(s)s.checked=on;
  if(on){ruling();fitHeight();grow(); /* sized at once (not a frame later, and even in a background tab) */requestAnimationFrame(()=>{ruling();fitHeight();grow();fit();mkPlace()})}
  else{loading(null);mk.remove()}
}
// the student's own choice: remembered ('1' or '0') and always wins over the device default
function setOn(v){
  v=!!v;put(KEY,v?'1':'0');
  const was=on;on=v;
  if(on&&!was&&typeof SET!=='undefined'&&SET.gamify&&typeof setGame==='function'){document.body.classList.remove('hw');setGame(false)} // normal mode only
  apply();
  if(on){reader();if(!was){put(OFFER,'no');if(self.track)track('hw-on');if(self.announce)announce('Handwriting on. Write your answer on the sheet, then press Check.')}}
  else if(was&&self.focusTa)focusTa();
}
function reset(){strokes=[];cur=null;tStart=0;clearTimeout(preT);if(erasing)setErase(false);redraw();clearReading();say('');busy=false;pad.classList.remove('busy');document.body.classList.remove('hwmarked');resultsOnTop(false);sheet.classList.remove('redpen');note.classList.remove('red');pageH=0;page.style.height='';if(on){ruling();grow();toCard()}$('hwDone').disabled=false}
sw.onclick=()=>setOn(!on);
$('hwType').onclick=()=>setOn(false);
$('hwTry').onclick=()=>setOn(true);
$('hwNo').onclick=()=>{put(OFFER,'no');offer.hidden=true};
$('hwPaper').onclick=()=>setPaper(paper==='lined'?'blank':'lined');
$('hwUndo').onclick=()=>{if(busy||!strokes.length)return;strokes.pop();redraw();clearReading()};
// starting again shows the sentence again (it hides while you write, like typing)
const showPrompt=()=>{try{prompt.classList.remove('veil')}catch(_){}};
$('hwRetry').onclick=()=>{if(busy)return;if(typeof phase!=='undefined'&&phase!=='type'&&typeof retry==='function')retry();else{strokes=[];tStart=0;redraw();clearReading();say('');showPrompt()}};
$('hwErase').onclick=()=>{if(!busy)setErase(!erasing)};
$('hwClear').onclick=async()=>{
  if(busy||!strokes.length)return;
  const sure=typeof askConfirm==='function'?await askConfirm('Everything on this sheet will be wiped. This can’t be undone.',{title:'Clear the sheet?',ok:'Clear',danger:true}):true;
  if(sure){strokes=[];tStart=0;redraw();clearReading();say('');showPrompt()}
};
$('hwDone').onclick=read;
// a pen anywhere: palm rejection from now on, remembered as a pen device; the first ever pen touch offers handwriting
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='pen'||penNow)return;penNow=true;
  const first=!penSeen;if(first){penSeen=true;put(SEEN,'1')}penUI();
  if(first&&!on&&self.toast)toast('Pen found: tap Handwrite to write your answers by hand')},true);
// a 2-in-1 switching between laptop and tablet use: follow the default, unless the student chose (or is mid-answer)
try{matchMedia('(any-hover: none)').addEventListener('change',()=>{
  if(choice()!==null||strokes.length||(typeof typed==='string'&&typed.trim())||(typeof phase!=='undefined'&&phase!=='type'))return;
  const d=byDefault();if(d!==on){on=d;apply()}})}catch(_){}
if(mSw)mSw.onchange=()=>setOn(mSw.checked);
{const row=$('hwRow');if(row)row.hidden=false;const s=$('sHw');if(s)s.onchange=()=>setOn(s.checked);
 const sr=$('hwSampleRow'),ss=$('sHwSamples');if(sr)sr.hidden=false;if(ss){ss.checked=samplesOn();ss.onchange=()=>setSamples(ss.checked)}}
/* Mark up the sentence you're memorising: Apple Pencil ink on the prompt (circle a word, underline a phrase) that
   fades away after a few seconds. It never touches the answer and is never read or marked. */
const MARK_HOLD=5000,MARK_FADE=2500;
const mk=document.createElement('canvas');mk.className='hwmarkup';mk.setAttribute('aria-hidden','true');
const mkx=mk.getContext('2d');let marks=[],mkCur=null,mkAnim=0;
function mkPlace(){
  if(!on){mk.remove();return}
  if(promptEl.parentNode&&mk.parentNode!==promptEl.parentNode){promptEl.parentNode.style.position=promptEl.parentNode.style.position||'relative';promptEl.parentNode.insertBefore(mk,promptEl.nextSibling)}
  const r=promptEl.getBoundingClientRect(),pr=promptEl.parentNode.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);
  // never reach over the writing sheet: a stroke started at the top of the paper must be ink, not blue markup
  const sr=sheet.getBoundingClientRect();let bottom=r.bottom+8;if(sr.height&&sr.top>r.top)bottom=Math.min(bottom,sr.top-2);
  const H=Math.max(8,bottom-(r.top-8));
  Object.assign(mk.style,{left:(r.left-pr.left-8)+'px',top:(r.top-pr.top-8)+'px',width:(r.width+16)+'px',height:H+'px'});
  const w=Math.round((r.width+16)*d),h=Math.round(H*d);if(mk.width!==w||mk.height!==h){mk.width=w;mk.height=h}
}
function mkDraw(){
  const now=performance.now(),d=mk.width/Math.max(1,mk.getBoundingClientRect().width);
  mkx.clearRect(0,0,mk.width,mk.height);
  if(mkCur&&now-(mkCur.last||mkCur.t)>800){mkCur.t=mkCur.last||now;mkCur=null} // pen-up never arrived: treat 0.8 s without movement as the end
  marks=marks.filter(m=>m===mkCur||now-m.t<MARK_HOLD+MARK_FADE);
  for(const m of marks){const age=m===mkCur?0:now-m.t,a=age<MARK_HOLD?1:1-(age-MARK_HOLD)/MARK_FADE;
    mkx.globalAlpha=Math.max(0,a)*.9;mkx.strokeStyle='#2563eb';mkx.lineWidth=2.6*d;mkx.lineCap=mkx.lineJoin='round';
    mkx.beginPath();m.pts.forEach(([x,y],i)=>i?mkx.lineTo(x*d,y*d):mkx.moveTo(x*d,y*d));mkx.stroke()}
  mkx.globalAlpha=1;
  mkAnim=marks.length?requestAnimationFrame(mkDraw):0;
}
const mkAt=e=>{const r=mk.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
// The markup layer never takes touches itself: a pen-down counts as markup only over the sentence, and never on or
// below the top of the paper (which is only for the answer) or on a button.
function onSentence(e){
  if(!on||e.pointerType!=='pen'||!mk.parentNode)return false;
  if(e.target&&e.target.closest&&e.target.closest('#hwPad,button,a,input,select,textarea,.tools,.hwbar'))return false;
  const r=mk.getBoundingClientRect(),s=sheet.getBoundingClientRect();
  return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom&&e.clientY<s.top-2;
}
document.addEventListener('pointerdown',e=>{if(!onSentence(e))return;e.preventDefault();
  mkCur={pts:[mkAt(e)],t:performance.now()};marks.push(mkCur);if(!mkAnim)mkAnim=requestAnimationFrame(mkDraw)},true);
document.addEventListener('pointermove',e=>{if(!mkCur||e.pointerType!=='pen')return;e.preventDefault();
  let evs=e.getCoalescedEvents?e.getCoalescedEvents():[];if(!evs.length)evs=[e];for(const ev of evs)mkCur.pts.push(mkAt(ev));mkCur.last=performance.now()},true);
const mkEnd=e=>{if(mkCur&&e.pointerType==='pen'){mkCur.t=performance.now();mkCur=null}};
for(const t of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(t,mkEnd,true);
// the pencil on the sentence marks it up rather than scrolling the page
document.addEventListener('touchstart',e=>{const t=e.touches[0];if(e.touches.length===1&&t.touchType==='stylus'&&onSentence({pointerType:'pen',target:e.target,clientX:t.clientX,clientY:t.clientY}))e.preventDefault()},{passive:false,capture:true});
new MutationObserver(()=>{if(on)requestAnimationFrame(mkPlace)}).observe(promptEl,{childList:true,subtree:true,characterData:true});
if(self.ResizeObserver){const ro=new ResizeObserver(()=>{if(on)requestAnimationFrame(()=>{mkPlace();fitHeight()})});ro.observe(promptEl);ro.observe(sheet);if(head)ro.observe(head)} // layout changes move the sentence or the paper
addEventListener('resize',()=>{if(on)requestAnimationFrame(mkPlace)});
/* Hint while handwriting: read what's written so far in the background (finished lines are already prepared, so
   it's quick), then show the next word after where the student is really up to, exactly like typing mode. */
async function quickRead(){
  const lines=lineGroups();if(!lines.length)return '';
  const blobs=await Promise.all(lines.map(lineImage));
  const r=await checkLines(lines.map((L,i)=>({key:L.key,blob:blobs[i],width:L.x1-L.x0})),task.text,null);
  return r.texts.join(' ').replace(/\s+/g,' ').trim();
}
if(typeof hint==='function'){
  const plainHint=hint;
  const hwHint=function(){
    if(!on||!strokes.length||busy||typeof phase==='undefined'||phase!=='type'){plainHint();return}
    say('Reading so far…');
    quickRead().then(t=>{say('');const keep=typed;typed=t;try{plainHint()}finally{typed=keep}}).catch(()=>{say('');plainHint()});
  };
  hint=hwHint;const hb=$('btnHint');if(hb)hb.onclick=hwHint;
}
// read pictures of handwritten lines with the same reader (the music site's instrument name and figure number)
function readBlobs(blobs,expected){return checkLines(blobs.map((b,i)=>({key:'x'+(++seq)+':'+i,blob:b.blob,width:b.width})),expected||'',null).then(r=>r.texts)}
self.HW={modelVersion:MODEL_VERSION,readBlobs,_fitHeight:fitHeight,_toCard:toCard,_marks:()=>marks,_mkPlace:mkPlace,_quickRead:quickRead,_lastReport:()=>last,_sendSample:sendSample,_scribbled:scribbled,_rule:()=>[RULE,RULE0],setErase,_erase:eraseAt,task:reset,on:()=>on,hasInk:()=>on&&strokes.length>0,setOn,deviceClass,_penMode:penMode,_started:()=>!!W,setPaper,_strokes:()=>strokes,_lines:lineGroups,_pre:preEncode,_saving:v=>{if(v!=null)saving=!!v;return saving},_redraw:redraw,_img:lineImage};
setPaper(paper);apply();
})();
