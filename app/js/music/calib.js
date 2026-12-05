/* RecallHSC Music · "Train the reader on my writing": collects labelled samples of one student's handwriting so the
   symbol classifier (js/music/symnet.js) can be fine-tuned to it offline (scripts/adapt.py in the training repo).

   The student writes each symbol their figures need a few times, one per box on an app-drawn stave (the label comes
   from the prompt), then writes their own figures on the usual writing pad. Ink is kept in staff-space units: for a
   symbol, x = 0 at the left edge of its box and y = 0 on the top stave line (y = 4 on the bottom line); a figure keeps
   the pad's own layout units (the same as recognition uses) together with the figure and the layout.
   Nothing is uploaded and nothing in the app's data changes: a draft is kept in this browser until it is saved, and
   "Save" hands one JSON file to the iPad share sheet (Save to Files / OneDrive …) or, where sharing files isn't
   supported, downloads it. About 10–15 minutes of writing.

   Pure parts (plan, assignToBoxes, buildExport, fileName) work in Node for the tests (module.exports). */
(function(){
'use strict';
const REPS=4;                       // boxes (samples) per symbol
const BOXW=6,X0=0.6;                // box width and left margin of the symbol stave (staff spaces)
const DRAFT_KEY='recallhsc.musicCalib.v1';

// [class, what to write]. Class names are the classifier's (labels.json).
const CORE=[
  ['quarter_note','a crotchet: filled notehead with a stem'],
  ['half_note','a minim: hollow notehead with a stem'],
  ['eighth_note','a quaver: filled notehead, stem and one flag'],
  ['sixteenth_note','a semiquaver: notehead, stem and two flags'],
  ['whole_note','a semibreve (no stem)'],
  ['notehead_filled','a filled notehead on its own (no stem)'],
  ['notehead_hollow','a hollow notehead on its own (no stem)'],
  ['stem','a stem on its own (a short upright line)'],
  ['dot','a dot'],
  ['sharp','a sharp ♯'],['flat','a flat ♭'],['natural','a natural ♮'],
  ['rest_quarter','a crotchet rest'],['rest_eighth','a quaver rest'],['rest_whole_half','a minim or semibreve rest (a small block)'],
  ['tie_slur','a slur or tie (a curve)'],
  ['beam_2','two parallel beams (as between semiquavers), on their own'],
  ['barline','a barline'],
  ['treble_clef','a treble clef'],
  ['digit_3','the number 3 (as in a triplet or 3/4)'],['digit_4','the number 4'],
  ['text','“Fig. 1” (any figure number)'],
];
// the student's quotations also use these (string tremolo, grace notes, harmonics, tuplets, 8va, fermata, trill)
const EXTRA=[
  ['tremolo_3','three tremolo slashes (on their own, no note)'],
  ['grace_slash','a small grace note with a slash through its stem'],
  ['notehead_diamond','a diamond (harmonic) notehead'],
  ['tuplet_bracket','a triplet bracket with the 3 in it'],
  ['ottava','8va'],
  ['fermata','a pause (fermata)'],
  ['trill','tr (trill)'],
  ['cresc_hairpin','a crescendo hairpin <'],['dim_hairpin','a diminuendo hairpin >'],
  ['accent','an accent >'],
];
const DYN_CLASS={ppp:'dyn_ppp',pp:'dyn_pp',p:'dyn_p',mp:'dyn_mp',mf:'dyn_mf',f:'dyn_f',ff:'dyn_ff',fff:'dyn_fff',sf:'dyn_sf',sfz:'dyn_sfz',fp:'dyn_fp'};
const ART_CLASS={accent:['accent','an accent >'],tenuto:['tenuto','a tenuto line'],marcato:['marcato','a marcato ^']};
const CLEF_CLASS={bass:['bass_clef','a bass clef'],alto:['alto_clef','an alto/tenor (C) clef'],tenor:['alto_clef','an alto/tenor (C) clef'],treble8vb:['treble_clef','a treble clef']};

/* the prompts for these figures: the core set, what the figures use (clefs, time-signature digits, dynamics,
   articulations, rests), then the extras. No duplicates. */
function plan(figs){
  const out=[],seen=new Set();
  const add=(c,t)=>{if(!seen.has(c)){seen.add(c);out.push({label:c,text:t})}};
  for(const[c,t]of CORE)add(c,t);
  const list=Array.isArray(figs)?figs:Object.values(figs||{});
  for(const f of list){
    if(!f||!Array.isArray(f.staves))continue;
    for(const s of f.staves){
      if(CLEF_CLASS[s.clef])add(...CLEF_CLASS[s.clef]);
      for(const bar of s.bars||[])for(const e of bar||[]){
        if(e.rest&&(e.dur==='16'||e.dur==='32'))add('rest_sixteenth','a semiquaver rest');
        if(e.dyn&&DYN_CLASS[e.dyn])add(DYN_CLASS[e.dyn],e.dyn+' (dynamic)');
        if(e.art&&ART_CLASS[e.art])add(...ART_CLASS[e.art]);
        if(e.notes)for(const n of e.notes)if(Math.abs(n.alter)===2)add(n.alter>0?'double_sharp':'double_flat',n.alter>0?'a double sharp':'a double flat');
      }
    }
    for(const d of String((f.time||[])[0]||'')+String((f.time||[])[1]||''))add('digit_'+d,'the number '+d);
  }
  for(const d of ['p','mp','mf','f'])add(DYN_CLASS[d],d+' (dynamic)');
  for(const[c,t]of EXTRA)add(c,t);
  return out;
}

// strokes ([[x,y],…] in staff spaces from the stave's left edge, y = 0 on the top line) -> one stroke list per box,
// by where each stroke's ink centre falls; each box's strokes are shifted so x = 0 is the box's left edge
function assignToBoxes(strokes,nBoxes,boxW,x0){
  x0=x0||0;const boxes=Array.from({length:nBoxes},()=>[]);
  for(const s of strokes){
    if(!s||!s.length)continue;
    let cx=0;for(const p of s)cx+=p[0];cx/=s.length;
    const k=Math.floor((cx-x0)/boxW);if(k<0||k>=nBoxes)continue;
    boxes[k].push(s.map(p=>[+(p[0]-x0-k*boxW).toFixed(3),+p[1].toFixed(3)]));
  }
  return boxes;
}

const pad2=n=>String(n).padStart(2,'0');
function fileName(d){d=d||new Date();return `recallhsc-music-samples-${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`}

// the exported file (no names, ids of people, or device details)
// state: {prompts:[{label,text}], rows:{promptIndex: strokes}, figures:[…]}
function samplesOf(state){
  const out=[];
  for(const[k,strokes]of Object.entries(state.rows||{})){
    const p=(state.prompts||[])[+k];if(!p||!strokes||!strokes.length)continue;
    assignToBoxes(strokes,REPS,BOXW,X0).forEach((b,rep)=>{if(b.length)out.push({label:p.label,prompt:+k,rep,strokes:b})});
  }
  return out;
}
function buildExport(state,d){
  d=d||new Date();
  return{format:'recallhsc-music-samples',version:1,created:d.toISOString(),reps:REPS,
    units:'staff spaces. samples: x = 0 at the left edge of the box, y = 0 on the top stave line, y = 4 on the bottom line. figures: the writing pad layout units (layout.systems[].staves[].top is each stave\'s top line).',
    samples:samplesOf(state),
    figures:(state.figures||[]).filter(f=>f.strokes&&f.strokes.length).map(f=>({id:f.id,label:f.label||'',figure:f.figure,layout:f.layout,strokes:f.strokes}))};
}

const api={plan,assignToBoxes,samplesOf,buildExport,fileName,REPS,BOXW,X0,CORE,EXTRA};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}

/* ------------------------------------------------------------------ the page */
const $=id=>document.getElementById(id);
const h=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const say=t=>{if(typeof toast==='function')toast(t)};
let modal=null,st=null,stage=null;

function loadDraft(){try{const v=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');return v&&v.v===1?v:null}catch(_){return null}}
function saveDraft(){try{localStorage.setItem(DRAFT_KEY,JSON.stringify(st))}catch(_){}}
function clearDraft(){try{localStorage.removeItem(DRAFT_KEY)}catch(_){}}
function figList(){
  const figs=self.MusicApp?MusicApp.figs:{};const nums=self.MusicApp&&typeof essayText==='function'&&typeof ACTIVE!=='undefined'?MusicApp.numbers(essayText(ACTIVE)||''):{};
  return Object.values(figs||{}).filter(f=>self.RecallMusic&&!RecallMusic.isEmpty(f)).map(f=>({id:f.id,label:f.label||(nums[f.id]?'Fig. '+nums[f.id]:''),fig:f}))
    .sort((a,b)=>(nums[a.id]||99)-(nums[b.id]||99));
}

function ensureModal(){
  if(modal)return modal;
  modal=document.createElement('div');modal.className='modal calmodal';modal.id='calModal';modal.hidden=true;
  modal.innerHTML=`<div class="sheet calsheet" role="dialog" aria-labelledby="calH" style="max-width:980px;width:100%;max-height:94vh">
<div class="sheet-head" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 id="calH" style="margin:0;flex:1 1 auto">Train the reader on my writing</h2>
<span id="calProg" class="snote" aria-live="polite"></span><button class="btn" id="calSave">Save my samples</button><button class="btn" id="calClose">Close</button></div>
<div id="calBody" style="margin-top:12px"></div></div>`;
  document.body.appendChild(modal);
  $('calClose').onclick=close;
  $('calSave').onclick=()=>save();
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close()}});
  return modal;
}
function open(){
  ensureModal();
  const d=loadDraft();
  st=d||fresh(-1);
  modal.hidden=false;render();
}
function fresh(step){return{v:1,step,rows:{},figures:[],prompts:plan(figList().map(x=>x.fig))}}
const commit=()=>{if(stage&&stage.commit)stage.commit(true)};
function close(){commit();if(stage&&stage.destroy)stage.destroy();stage=null;if(st)saveDraft();if(modal)modal.hidden=true}
function total(){return st.prompts.length+figList().length}

function render(){
  if(stage&&stage.destroy)stage.destroy();stage=null;
  const body=$('calBody'),nf=figList().length;
  $('calProg').textContent=st.step<0?'':`${Math.min(st.step+1,total())} of ${total()}`;
  if(st.step<0){
    const resumed=Object.keys(st.rows).length||st.figures.length;
    body.innerHTML=`<p>The handwriting reader learns your writing best from your own samples. You'll write each symbol your figures use <b>${REPS} times</b>, one in each box, then write your ${nf?nf+' ':''}figures once. It takes about 10–15 minutes. Write the way you normally do in the exam.</p>
<p class="snote">Nothing is uploaded. When you're done (or whenever you stop), press <b>Save my samples</b>: on iPad choose <b>Save to Files</b> and put the file in the <b>RecallHSC music samples</b> folder in OneDrive.</p>
<p><button class="btn primary" id="calGo">${resumed?'Carry on where I stopped':'Start'}</button>${resumed?' <button class="btn" id="calRestart">Start again</button>':''}</p>`;
    $('calGo').onclick=()=>{st.step=resumed?Math.max(0,st.lastStep||0):0;saveDraft();render()};
    if($('calRestart'))$('calRestart').onclick=()=>{st=fresh(0);saveDraft();render()};
    return;
  }
  st.lastStep=st.step;
  if(st.step<st.prompts.length)return renderSymbol(body,st.prompts[st.step]);
  const fi=st.step-st.prompts.length,figs=figList();
  if(fi<figs.length)return renderFigure(body,figs[fi],fi,figs.length);
  body.innerHTML=`<p><b>All done — thank you.</b> Press <b>Save my samples</b> and save the file into the <b>RecallHSC music samples</b> folder in OneDrive.</p>
<p class="snote">${Object.keys(st.rows).length} symbol rows and ${st.figures.length} figures written.</p><p><button class="btn primary" id="calSave2">Save my samples</button> <button class="btn" id="calBack">Back</button></p>`;
  $('calSave2').onclick=()=>save();$('calBack').onclick=()=>{st.step--;render()};
}
function nav(body,onNext){
  stage.commit=onNext;   // keeps what is on screen (Next, Back, Save, Close, go)
  const bar=document.createElement('p');bar.className='calnav';bar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:10px';
  bar.innerHTML=`<button class="btn" data-a="back">Back</button><button class="btn" data-a="undo">Undo</button><button class="btn" data-a="clear">Clear</button><span style="flex:1"></span><button class="btn" data-a="skip">Skip</button><button class="btn primary" data-a="next">Next</button>`;
  body.appendChild(bar);
  bar.addEventListener('click',e=>{const a=e.target.closest('[data-a]');if(!a)return;const k=a.dataset.a;
    if(k==='undo')stage.undo();else if(k==='clear')stage.clear();
    else if(k==='back'){onNext(false);st.step=Math.max(-1,st.step-1);saveDraft();render()}
    else if(k==='skip'){st.step++;saveDraft();render()}
    else if(k==='next'){onNext(true);st.step++;saveDraft();render()}});
}

/* one symbol: a stave with REPS boxes, one sample per box */
function renderSymbol(body,p){
  body.innerHTML=`<p style="font-size:1.15em">Write <b>${h(p.text)}</b> — once in each box.</p><div class="calpad"></div>`;
  stage=boxPad(body.querySelector('.calpad'),REPS,st.rows[st.step]||null);
  nav(body,()=>{const strokes=stage.strokes();if(strokes.length)st.rows[st.step]=strokes.map(s=>s.slice());else delete st.rows[st.step]});
}
// a canvas with one stave and n boxes; ink in staff spaces (x from the stave's left edge, y from the top line)
function boxPad(host,n,init){
  const wrap=document.createElement('div');wrap.className='mpad';wrap.style.width='100%';host.appendChild(wrap);
  const cv=document.createElement('canvas');wrap.appendChild(cv);cv.style.position='relative';cv.style.display='block';cv.style.width='100%';
  const cx=cv.getContext('2d');
  const TOPM=4.5,BOTM=8.5,W=X0*2+BOXW*n;   // staff spaces: room above and below the stave (ledger lines, dynamics)
  let strokes=init?init.map(s=>s.slice()):[],cur=null,pid=null,sp=16,dpr=1;
  const penKey='essayRecall2m.penSeen';let penSeen=false;try{penSeen=localStorage.getItem(penKey)==='1'}catch(_){}
  wrap.style.touchAction='none';
  function size(){const w=Math.max(300,host.clientWidth||600);sp=Math.min(22,w/W);dpr=Math.min(2,devicePixelRatio||1);
    cv.style.height=((TOPM+4+BOTM)*sp).toFixed(0)+'px';cv.width=Math.round(W*sp*dpr);cv.height=Math.round((TOPM+4+BOTM)*sp*dpr);cv.style.width=(W*sp).toFixed(0)+'px';draw()}
  function draw(){
    cx.setTransform(dpr*sp,0,0,dpr*sp,0,TOPM*sp*dpr);cx.clearRect(-1,-TOPM-1,W+2,TOPM+BOTM+6);
    cx.lineWidth=.07;cx.strokeStyle='#64748b';
    for(let i=0;i<5;i++){cx.beginPath();cx.moveTo(X0,i);cx.lineTo(W-X0,i);cx.stroke()}
    cx.setLineDash([.25,.25]);cx.strokeStyle='#cbd5e1';
    for(let k=0;k<=n;k++){const x=X0+k*BOXW;cx.beginPath();cx.moveTo(x,-TOPM+.4);cx.lineTo(x,4+BOTM-.4);cx.stroke()}
    cx.setLineDash([]);cx.fillStyle='#94a3b8';cx.font='0.8px sans-serif';
    for(let k=0;k<n;k++)cx.fillText(String(k+1),X0+k*BOXW+.25,-TOPM+1.1);
    cx.lineCap='round';cx.lineJoin='round';cx.strokeStyle='#0b1324';cx.fillStyle='#0b1324';cx.lineWidth=.16;
    for(const s of strokes.concat(cur?[cur]:[])){if(s.length===1){cx.beginPath();cx.arc(s[0][0],s[0][1],.1,0,7);cx.fill();continue}
      cx.beginPath();cx.moveTo(s[0][0],s[0][1]);for(let i=1;i<s.length;i++)cx.lineTo(s[i][0],s[i][1]);cx.stroke()}
  }
  const at=e=>{const r=cv.getBoundingClientRect(),u=W/r.width;return[(e.clientX-r.left)*u,(e.clientY-r.top)*u-TOPM]};
  cv.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'){if(!penSeen){penSeen=true;try{localStorage.setItem(penKey,'1')}catch(_){}}}
    else if(e.pointerType==='touch'&&penSeen)return;
    if(pid!=null)return;e.preventDefault();pid=e.pointerId;try{cv.setPointerCapture(pid)}catch(_){}
    cur=[at(e)];draw()});
  cv.addEventListener('pointermove',e=>{if(e.pointerId!==pid||!cur)return;
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];for(const q of evs){const p=at(q),l=cur[cur.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>.03)cur.push(p)}draw()});
  const end=e=>{if(e.pointerId!==pid)return;pid=null;if(cur&&cur.length)strokes.push(cur.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]));cur=null;draw()};
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
  cv.addEventListener('touchstart',e=>{if(!penSeen||[...e.touches].some(t=>t.touchType==='stylus'))e.preventDefault()},{passive:false});
  const onR=()=>size();addEventListener('resize',onR);
  requestAnimationFrame(size);size();
  return{boxW:BOXW,x0:X0,strokes:()=>strokes,setStrokes(s){strokes=s.map(x=>x.slice());draw()},undo(){strokes.pop();draw()},clear(){strokes=[];draw()},destroy(){removeEventListener('resize',onR);wrap.remove()}};
}

/* one of the student's own figures, on the normal writing pad (staves, clefs, key and time drawn; no notes) */
function renderFigure(body,item,i,nfig){
  const M=self.RecallMusic;
  const svg=M&&M.render?M.render(item.fig,{sp:8,hint:'full'}).svg:'';
  body.innerHTML=`<p style="font-size:1.15em">Now write <b>${h(item.label||'figure '+(i+1))}</b> (${i+1} of ${nfig}) the way you would in the exam.</p>
<div class="calfig" style="max-width:640px;opacity:.85">${svg}</div><div class="calpad" style="margin-top:8px"></div>`;
  const pad=self.MusicPad.create(body.querySelector('.calpad'),item.fig,{hint:'a',reserve:420});
  const prev=st.figures.find(f=>f.id===item.id);
  if(prev)pad.setStrokes(prev.strokes);
  stage={undo:()=>pad.undo(),clear:()=>pad.clear(),destroy:()=>pad.destroy()};
  nav(body,()=>{
    st.figures=st.figures.filter(f=>f.id!==item.id);
    if(!pad.hasInk())return;
    const L=pad.layout;
    st.figures.push({id:item.id,label:item.label,figure:item.fig,strokes:pad.strokes.map(s=>s.slice()),
      layout:{W:L.W,H:L.H,systems:(L.systems||[]).map(sy=>({y:sy.y,x0:sy.x0,x1:sy.x1,prefix:sy.prefix,staves:sy.staves,bars:(sy.bars||[]).map(b=>({b:b.b,x0:b.x0,x1:b.x1}))}))}});
  });
}

/* save: one JSON file to the share sheet (iPad: Save to Files -> OneDrive) or a download */
function save(){
  commit();
  saveDraft();
  const data=buildExport(st),name=fileName();
  if(!data.samples.length&&!data.figures.length){say('Nothing written yet');return Promise.resolve('empty')}
  const text=JSON.stringify(data),blob=new Blob([text],{type:'application/json'});
  let file=null;try{file=new File([blob],name,{type:'application/json'})}catch(_){}
  const download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.rel='noopener';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);say('Saved '+name);return'downloaded'};
  if(file&&navigator.canShare&&navigator.share){
    let ok=false;try{ok=navigator.canShare({files:[file]})}catch(_){}
    if(ok)return navigator.share({files:[file],title:name}).then(()=>{say('Saved');return'shared'},e=>e&&e.name==='AbortError'?'cancelled':download());
  }
  return Promise.resolve(download());
}

// the menu entry: "Train the reader on my writing" in the ⋯ menu (narrow screens), and the same entry added to the
// essay menu's actions (wide screens and iPad, where the ⋯ menu isn't shown); the essay menu is re-rendered by
// app.js, so the entry is put back whenever its contents change
function hook(){
  const b=document.getElementById('mCalib');
  if(b&&!b._cal){b._cal=1;b.addEventListener('click',e=>{e.stopPropagation();const m=document.getElementById('moreMenu');if(m)m.hidden=true;open()})}
  const pop=document.getElementById('essPop');
  if(pop&&!pop._cal){pop._cal=1;
    const put=()=>{const act=pop.querySelector('.act');if(!act||act.querySelector('#essCalib'))return;
      const x=document.createElement('button');x.className='btn small';x.id='essCalib';x.type='button';x.textContent='Train the reader on my writing';
      x.addEventListener('click',e=>{e.stopPropagation();pop.hidden=true;const eb=document.getElementById('essBtn');if(eb)eb.classList.remove('open');open()});
      act.appendChild(x)};
    new MutationObserver(put).observe(pop,{childList:true});put()}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hook);else hook();
self.MusicCalib=Object.assign({open,close,save,state:()=>st,go(n){if(!st)return;commit();st.step=n;saveDraft();render()},_build:()=>buildExport(st)},api);
})();
