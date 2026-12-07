/* RecallHSC Music · the piece map at the top of each score analysis: the whole work on one strip.
   Sections (A, B, A′…) as bands, every note as a short line (time across, pitch up, one colour per instrument), and a
   pin for each example on the page. Play plays the whole piece on the ensemble (js/music/ensemble.js), the playhead
   moves, the section and example being played light up. Drag or tap the strip to move the playhead; tap a pin to go
   to that example. Nothing animates unless it is playing.
   Data: js/music/guide-journey.json (tools/music-guide-journey.py). MusicPieceMap.mount(figure, work, examples). */
(function(){
'use strict';
const COL={violin:'#2563eb',viola:'#0d9488',cello:'#c2410c',recorder:'#7c3aed',piano:'#334155'};
let DATA=null,dataP=null,cur=null;
const load=()=>dataP||(dataP=fetch('js/music/guide-journey.json').then(r=>{if(!r.ok)throw new Error('map');return r.json()}).then(d=>DATA=d).catch(e=>{dataP=null;throw e}));
// one colour per part: a second violin is a lighter blue than the first
const colOf=(W,i)=>{const ins=W.parts[i].inst;return ins==='violin'&&W.parts.slice(0,i).some(p=>p.inst==='violin')?'#60a5fa':COL[ins]};
const fmt=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const reduced=()=>!!self.RECALL_REDUCE||matchMedia('(prefers-reduced-motion: reduce)').matches;

async function mount(fig,work,examples){
  const W=(await load())[work];if(!W||!fig.isConnected)return;
  const st={fig,W,pos:0,playing:false,t0:0,next:0,raf:0,timer:0,examples:examples||[]};
  // pins: the examples on the page, placed at their first bar
  const barT=Object.fromEntries(W.bars.map(([lab,t])=>[lab,t]));
  st.pins=st.examples.map(e=>({...e,t:barT[String(e.bar)]??0})).filter(e=>e.t<=W.end).sort((a,b)=>a.t-b.t);
  // pins closer than 3.5% of the strip stack upwards instead of covering each other
  {let last=-1,row=0;for(const p of st.pins){row=last>=0&&(p.t-last)/W.end<.035?row+1:0;p.row=row;if(!row)last=p.t}}
  fig.innerHTML=`<div class="pm-head"><button type="button" class="btn pm-play" aria-pressed="false"><svg class="ic" aria-hidden="true"><use href="#i-play"/></svg><i class="hgstop" aria-hidden="true"></i><span>Play the piece</span></button>
<span class="pm-now" aria-live="off"><b class="pm-sec"></b> <span class="pm-time">0:00 / ${fmt(W.end)}</span></span></div>
<div class="pm-strip" role="slider" tabindex="0" aria-label="Position in the piece" aria-valuemin="0" aria-valuemax="${Math.round(W.end)}" aria-valuenow="0" aria-valuetext="0:00">
<canvas class="pm-canvas" aria-hidden="true"></canvas><div class="pm-head-line"></div></div>
<div class="pm-pins" style="height:${(Math.max(0,...st.pins.map(p=>p.row))+1)*32}px">${st.pins.map((p,i)=>`<button type="button" class="pm-pin" data-i="${i}" style="left:${(p.t/W.end*100).toFixed(2)}%;top:${p.row*32}px" aria-label="Go to ${p.name.replace(/"/g,'&quot;')}, bar ${p.bar}" title="${p.name.replace(/"/g,'&quot;')} · bar ${p.bar}"><span>${i+1}</span></button>`).join('')}</div>
<p class="pm-legend">${W.parts.map((p,i)=>`<span><i style="background:${colOf(W,i)}"></i>${p.name.replace('Violoncello','Cello')}</span>`).join('')}<span class="pm-tip">Tap a number to go to that example.</span></p>`;
  st.canvas=fig.querySelector('canvas');st.strip=fig.querySelector('.pm-strip');st.line=fig.querySelector('.pm-head-line');
  st.btn=fig.querySelector('.pm-play');st.secEl=fig.querySelector('.pm-sec');st.timeEl=fig.querySelector('.pm-time');
  draw(st);new ResizeObserver(()=>draw(st)).observe(st.strip);
  st.btn.onclick=()=>st.playing?pause(st):play(st);
  // seek: tap or drag the strip; arrow keys move 5 s
  const seek=e=>{const r=st.strip.getBoundingClientRect();setPos(st,Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*W.end)};
  st.strip.addEventListener('pointerdown',e=>{if(e.target.closest('.pm-pin'))return;st.strip.setPointerCapture(e.pointerId);seek(e);
    const mv=ev=>seek(ev),up=()=>{st.strip.removeEventListener('pointermove',mv);st.strip.removeEventListener('pointerup',up)};
    st.strip.addEventListener('pointermove',mv);st.strip.addEventListener('pointerup',up)});
  st.strip.addEventListener('keydown',e=>{const k={ArrowRight:5,ArrowLeft:-5,PageUp:30,PageDown:-30}[e.key];if(k==null)return;e.preventDefault();setPos(st,Math.max(0,Math.min(W.end,st.pos+k)))});
  fig.querySelector('.pm-pins').onclick=e=>{const b=e.target.closest('.pm-pin');if(!b)return;const p=st.pins[+b.dataset.i];
    const el=document.querySelector(`.hgscore[data-ex="${p.id}"]`);if(el){el.scrollIntoView({block:'center',behavior:reduced()?'auto':'smooth'});el.classList.remove('hgflash');void el.offsetWidth;el.classList.add('hgflash')}};
  paintNow(st);
  return st;
}
function draw(st){
  const c=st.canvas,W=st.W,r=st.strip.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
  if(!r.width)return;
  c.width=Math.round(r.width*dpr);c.height=Math.round(r.height*dpr);
  const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,r.width,r.height);
  const x=t=>t/W.end*r.width,top=22,h=r.height-top-6;
  const ms=W.notes.map(n=>n[2]),lo=Math.min(...ms)-1,hi=Math.max(...ms)+1,y=m=>top+h-(m-lo)/(hi-lo)*h;
  // sections: alternate shades, label at the start
  W.sections.forEach(([lab,t],i)=>{const t1=i+1<W.sections.length?W.sections[i+1][1]:W.end;
    g.fillStyle=i%2?'rgba(120,130,150,.07)':'rgba(120,130,150,.14)';g.fillRect(x(t),0,x(t1)-x(t),r.height);
    g.fillStyle='#64748b';g.font='600 12px Inter,system-ui,sans-serif';if(g.measureText(lab).width+8<x(t1)-x(t))g.fillText(lab,x(t)+4,14)});
  st.secX=W.sections.map(s=>s[1]);
  // notes
  const cols=W.parts.map((_,i)=>colOf(W,i));for(const [t,d,m,p] of W.notes){g.fillStyle=cols[p];g.globalAlpha=.75;g.fillRect(x(t),y(m)-1,Math.max(1.2,x(d)),2.2)}
  g.globalAlpha=1;
}
function secAt(st,t){let s=st.W.sections[0];for(const x of st.W.sections)if(x[1]<=t+1e-3)s=x;return s}
function paintNow(st){
  const W=st.W,f=st.pos/W.end;
  st.line.style.transform=`translateX(${(f*st.strip.clientWidth).toFixed(1)}px)`;
  const s=secAt(st,st.pos);st.secEl.textContent=s?`Section ${s[0]}`:'';
  st.timeEl.textContent=`${fmt(st.pos)} / ${fmt(W.end)}`;
  st.strip.setAttribute('aria-valuenow',Math.round(st.pos));st.strip.setAttribute('aria-valuetext',`${fmt(st.pos)}, section ${s?s[0]:''}`);
  // the example being played: the last pin passed within 12 s
  let on=-1;st.pins.forEach((p,i)=>{if(p.t<=st.pos&&st.pos-p.t<12)on=i});
  st.fig.querySelectorAll('.pm-pin').forEach((b,i)=>b.classList.toggle('on',i===on));
}
function setPos(st,t){
  const was=st.playing;if(was)pause(st,true);st.pos=t;paintNow(st);if(was)play(st);
}
const instOf=(st,n)=>{const fam=st.W.parts[n[3]].inst;return n[4]&&fam!=='piano'&&fam!=='recorder'?fam+'-pizz':fam};
async function play(st){
  if(cur&&cur!==st)pause(cur);cur=st;
  const E=self.MusicEnsemble;if(!E)return;
  if(self.MusicGuide&&MusicGuide.stopPlay)MusicGuide.stopPlay();
  E.unlock();st.playing=true;st.btn.setAttribute('aria-pressed','true');st.fig.classList.add('pm-playing');
  st.btn.querySelector('span').textContent='Loading…';
  const names=[...new Set(st.W.notes.map(n=>instOf(st,n)))];
  try{await Promise.all(names.map(n=>E.load(n)))}catch(e){pause(st);st.btn.querySelector('span').textContent='Couldn’t load the sound';return}
  if(!st.playing)return;
  st.btn.querySelector('span').textContent='Pause';
  const mock=E.mock(),speed=mock?((self.__AURAL_MOCK__&&self.__AURAL_MOCK__.speed)||1):1;
  const clock=()=>mock?performance.now()/1000*speed:E.now();
  st.t0=clock()+.1-st.pos;st.next=st.W.notes.findIndex(n=>n[0]>=st.pos);if(st.next<0)st.next=st.W.notes.length;
  const pump=()=>{ // schedule the next 1.5 s of notes
    const now=clock()-st.t0;
    while(st.next<st.W.notes.length&&st.W.notes[st.next][0]<now+1.5){const n=st.W.notes[st.next++];if(!mock)E.note(instOf(st,n),n[2],st.t0+n[0],n[1],.7);else E.note(instOf(st,n),n[2],0,n[1])}
  };
  pump();st.timer=setInterval(pump,250);
  const tick=()=>{if(!st.playing)return;st.pos=Math.min(st.W.end,clock()-st.t0);paintNow(st);
    if(st.pos>=st.W.end){pause(st);st.pos=0;paintNow(st);return}st.raf=requestAnimationFrame(tick)};
  st.raf=requestAnimationFrame(tick);
}
function pause(st,quiet){
  st.playing=false;clearInterval(st.timer);cancelAnimationFrame(st.raf);
  if(self.MusicEnsemble)MusicEnsemble.stop();
  st.btn.setAttribute('aria-pressed','false');st.fig.classList.remove('pm-playing');
  if(!quiet)st.btn.querySelector('span').textContent=st.pos>0&&st.pos<st.W.end?'Play from here':'Play the piece';
}
self.MusicPieceMap={mount,stop:()=>{if(cur)pause(cur)}};
})();
