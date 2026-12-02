/* RecallHSC Music · app glue: figures in the essay text, the figure editor window, and recalling a figure.
   Loaded after js/app.js (uses its storage helpers ls/lsTry, toast, esc, essay state). Exposes self.MusicApp.

   Essay text: a figure sits in the text as [[fig:ID]]; its notes are stored separately under the storage key 'figs'
   ({ID: figure}). In the essay editors the text box shows each figure as a "Fig. N" chip (tap it to edit);
   "Insert figure" puts a new one at the cursor. Figures number themselves in the order they appear. */
(function(){
'use strict';
const M=self.RecallMusic,$=id=>document.getElementById(id);
const h=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- figure store ---------- */
let FIGS={};
function loadFigs(){const raw=ls.get('figs');FIGS={};if(raw&&typeof raw==='object')for(const[k,v]of Object.entries(raw)){if(!/^[A-Za-z0-9_]{1,24}$/.test(k))continue;const f=M.normalise(Object.assign({},v,{id:k}));if(f)FIGS[k]=f}}
loadFigs();
const getFig=id=>FIGS[id]||null;
function putFig(f){f=M.normalise(f);FIGS[f.id]=f;lsTry('figs',FIGS);return f}
// figure numbers in an essay: id -> 1, 2, … in order of appearance
function numbers(text){const m={};let n=0;for(const id of RecallEngine.figIds(text||''))if(!(id in m))m[id]=++n;return m}
const activeNumbers=()=>numbers(essayText(ACTIVE)||'');
function labelOf(id,nums){const f=getFig(id),n=(nums||activeNumbers())[id];return f&&f.label?f.label:'Fig. '+(n||'?')}
// essay text as HTML, figure tokens as chips (for marking, peeks and lists)
function html(text,nums){
  nums=nums||activeNumbers();
  return String(text).split(/(\[\[fig:[A-Za-z0-9_]{1,24}\]\])/).map(p=>{const id=RecallEngine.figOf(p);return id?`<span class="figref" data-fig="${h(id)}">${h(labelOf(id,nums))}</span>`:h(p)}).join('');
}
const plain=(text,nums)=>String(text).replace(/\[\[fig:([A-Za-z0-9_]{1,24})\]\]/g,(_,id)=>'['+labelOf(id,nums||activeNumbers())+']');

/* ---------- the essay text box with figure chips ---------- */
function serialise(el){
  let out='';
  const walk=n=>{for(const c of n.childNodes){
    if(c.nodeType===3){out+=c.nodeValue;continue}
    if(c.nodeType!==1)continue;
    if(c.dataset&&c.dataset.fig){out+=`[[fig:${c.dataset.fig}]]`;continue}
    if(c.tagName==='BR'){out+='\n';continue}
    const block=/^(DIV|P|LI)$/.test(c.tagName);
    if(block&&out&&!out.endsWith('\n'))out+='\n';
    walk(c);
  }};
  walk(el);
  return out.replace(/ /g,' ').replace(/​/g,'');
}
function chipEl(id){const s=document.createElement('span');s.className='figchip';s.contentEditable='false';s.dataset.fig=id;s.setAttribute('role','button');s.tabIndex=-1;return s}
function renumber(el){
  const chips=[...el.querySelectorAll('.figchip')],seen={};let n=0;
  chips.forEach(c=>{const id=c.dataset.fig;if(!(id in seen))seen[id]=++n;const f=getFig(id),empty=!f||M.isEmpty(f);
    c.innerHTML=`<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M6 12.5V3.2l7-1.4v8.7" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="4.3" cy="12.6" rx="2.3" ry="1.7" fill="currentColor"/><ellipse cx="11.3" cy="10.9" rx="2.3" ry="1.7" fill="currentColor"/></svg>${h(f&&f.label?f.label:'Fig. '+seen[id])}${empty?' <i>empty</i>':''}`;
    c.title='Edit '+(f&&f.label||'Fig. '+seen[id]);c.setAttribute('aria-label',c.title)});
}
function setText(el,v){
  el.textContent='';
  for(const p of String(v||'').split(/(\[\[fig:[A-Za-z0-9_]{1,24}\]\])/)){if(!p)continue;const id=RecallEngine.figOf(p);el.appendChild(id?chipEl(id):document.createTextNode(p))}
  renumber(el);
}
const editors=[];
function chipEditor(el){
  el.contentEditable='plaintext-only';if(el.contentEditable!=='plaintext-only')el.contentEditable='true';
  el.spellcheck=false;
  Object.defineProperty(el,'value',{configurable:true,get(){return serialise(el)},set(v){setText(el,v)}});
  el.addEventListener('paste',e=>{ // plain text only (and keeps any [[fig:…]] tokens as chips)
    const t=(e.clipboardData||window.clipboardData).getData('text/plain');if(t==null)return;e.preventDefault();
    insertAtCaret(el,t);
  });
  el.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length)e.preventDefault()});
  el.addEventListener('keydown',e=>{if(e.key==='Enter'&&el.contentEditable==='true'){e.preventDefault();insertAtCaret(el,'\n')}});
  el.addEventListener('click',e=>{const c=e.target.closest('.figchip');if(c)openFigure(c.dataset.fig,{num:+(c.textContent.match(/\d+/)||[1])[0],onDone:()=>{renumber(el);el.dispatchEvent(new Event('input',{bubbles:true}))}})});
  let range=null;
  document.addEventListener('selectionchange',()=>{const s=getSelection();if(s.rangeCount&&el.contains(s.anchorNode))range=s.getRangeAt(0).cloneRange()});
  el._range=()=>range;el._setRange=r=>{range=r};
  editors.push(el);
}
function insertAtCaret(el,text){
  const sel=getSelection();let r=sel.rangeCount&&el.contains(sel.anchorNode)?sel.getRangeAt(0):(el._range&&el._range());
  if(!r||!el.contains(r.startContainer)){r=document.createRange();r.selectNodeContents(el);r.collapse(false)}
  r.deleteContents();
  const frag=document.createDocumentFragment();let last=null;
  for(const p of String(text).split(/(\[\[fig:[A-Za-z0-9_]{1,24}\]\])/)){if(!p)continue;const id=RecallEngine.figOf(p);last=id?chipEl(id):document.createTextNode(p);frag.appendChild(last)}
  if(!last)return;r.insertNode(frag);
  const after=document.createRange();after.setStartAfter(last);after.collapse(true);sel.removeAllRanges();sel.addRange(after);el._setRange(after.cloneRange());
  renumber(el);el.dispatchEvent(new Event('input',{bubbles:true}));
}
function insertFigure(el){
  const f=putFig(M.newFigure());
  const text=serialise(el),before=(()=>{const r=el._range&&el._range();if(!r||!el.contains(r.startContainer))return text;const pre=document.createRange();pre.selectNodeContents(el);pre.setEnd(r.startContainer,r.startOffset);const d=document.createElement('div');d.appendChild(pre.cloneContents());return serialise(d)})();
  const num=RecallEngine.figIds(before).length+1;
  // spaces around the chip keep it a separate token from the words next to it
  insertAtCaret(el,(/\s$/.test(before)||!before?'':' ')+`[[fig:${f.id}]]`+' ');
  openFigure(f.id,{num,isNew:true,onDone:()=>{renumber(el);el.dispatchEvent(new Event('input',{bubbles:true}))},onCancelNew:()=>{const c=el.querySelector(`.figchip[data-fig="${f.id}"]`);if(c){c.remove();renumber(el);el.dispatchEvent(new Event('input',{bubbles:true}))}}});
}
function addFigBar(el){
  const bar=document.createElement('div');bar.className='figbar';
  bar.innerHTML=`<button type="button" class="btn small figins"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 12.5V3.2l7-1.4v8.7" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="4.3" cy="12.6" rx="2.3" ry="1.7" fill="currentColor"/><ellipse cx="11.3" cy="10.9" rx="2.3" ry="1.7" fill="currentColor"/></svg> Insert figure</button><span class="figtip">Put the cursor straight after the words that refer to it (e.g. “…(Fig. 1)”), then insert. Tap a chip to edit it.</span>`;
  const b=bar.querySelector('button');
  b.addEventListener('pointerdown',e=>e.preventDefault()); // keep the caret in the text
  b.addEventListener('mousedown',e=>e.preventDefault());
  b.addEventListener('click',()=>insertFigure(el));
  el.closest('.drop').after(bar);
}

/* ---------- figure editor window ---------- */
let modal=null,ed=null,cur=null;
function ensureModal(){
  if(modal)return modal;
  modal=document.createElement('div');modal.className='modal figmodal';modal.id='figModal';modal.hidden=true;
  modal.innerHTML=`<div class="sheet figsheet" role="dialog" aria-labelledby="figH"><div class="sheet-head"><h2 id="figH">Figure</h2>
<input id="figLabel" class="etitle figlabel" maxlength="40" placeholder="Label" aria-label="Figure label (leave empty to number it automatically)">
<span class="spacer"></span><label class="btn small figimp">Import MusicXML<input type="file" id="figXml" accept=".musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/xml,text/xml" hidden></label>
<button class="btn" id="figCancel">Cancel</button><button class="btn primary" id="figDone">Done</button></div>
<div class="figbody" id="figBody"></div></div>`;
  document.body.appendChild(modal);
  $('figCancel').onclick=()=>closeFigure(false);
  $('figDone').onclick=()=>closeFigure(true);
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closeFigure(false)}});
  $('figXml').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(file&&self.MusicImport)MusicImport.open(file,f=>{ed.replace(Object.assign(f,{id:ed.fig.id,label:ed.fig.label}));toast('Imported')})};
  return modal;
}
function openFigure(id,o){
  o=o||{};ensureModal();
  const f=getFig(id)||M.newFigure({id});cur={id,o,orig:JSON.stringify(f)};
  $('figH').textContent='Fig. '+(o.num||'');$('figLabel').value=f.label||'';$('figLabel').placeholder='Fig. '+(o.num||'')+' (label)';
  $('figBody').innerHTML='';if(ed)ed.destroy();
  modal.hidden=false;
  ed=M.createEditor($('figBody'),{fig:f,mode:'edit',onChange:()=>{}});
  setTimeout(()=>ed.focus(),60);
}
function closeFigure(keep){
  if(!cur)return;const c=cur;cur=null;
  if(keep){const f=ed.fig;f.label=$('figLabel').value.trim().slice(0,40);putFig(f);c.o.onDone&&c.o.onDone()}
  else if(c.o.isNew&&c.o.onCancelNew)c.o.onCancelNew();
  modal.hidden=true;if(ed){ed.destroy();ed=null}
}

/* ---------- recalling a figure ---------- */
const HINTS={a:'Staves, clefs, key & time',b:'Stave lines only',c:'Blank'};
let R=null; // the figure recall in progress: {task, fig, mode, hint, ed, pad, result}
function hintFor(id){const m=ls.get('figHints')||{};return HINTS[m[id]]?m[id]:(HINTS[SET.figHint]?SET.figHint:'a')}
function setHintFor(id,v){const m=ls.get('figHints')||{};m[id]=v;lsTry('figHints',m)}
const defaultMode=()=>{const m=ls.get('figMode');return m==='tap'||m==='write'?m:(self.RecallPen||navigator.maxTouchPoints>1?'write':'tap')};
function renderTask(task,promptEl){
  const fig=getFig(task.fig),nums=activeNumbers(),label=labelOf(task.fig,nums);
  document.body.classList.add('figtask');
  if(!fig||M.isEmpty(fig)){
    promptEl.innerHTML=`<div class="frec"><div class="frec-h"><b>${h(label)}</b><span>This figure has no notes yet.</span></div><p class="frec-empty">Open <b>Manage essays → Edit</b> and tap the ${h(label)} chip to enter it (or import MusicXML). It’s skipped until then.</p></div>`;
    R={task,fig:null};return;
  }
  const mode=R&&R.task===task&&R.mode?R.mode:defaultMode(),hint=hintFor(fig.id);
  R={task,fig,mode,hint,label};
  const ctx=contextText(task);
  promptEl.innerHTML=`<div class="frec" id="frec">
<div class="frec-h"><b class="frec-n">${h(label)}</b><span class="frec-cue">${ctx?`…${h(ctx)}`:''}</span><span class="spacer"></span>
<div class="seg frec-mode" role="radiogroup" aria-label="Answer by"><button type="button" role="radio" data-mode="write">✎ Write</button><button type="button" role="radio" data-mode="tap">Tap notes</button></div></div>
<div class="frec-opts"><span class="frec-l">Given:</span><div class="seg frec-hint" role="radiogroup" aria-label="What's given">${Object.entries(HINTS).map(([k,v])=>`<button type="button" role="radio" data-hint="${k}">${v}</button>`).join('')}</div></div>
<div class="frec-area" id="frecArea"></div>
<div class="frec-foot" id="frecFoot"></div></div>`;
  promptEl.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  promptEl.querySelectorAll('[data-hint]').forEach(b=>{const on=b.dataset.hint===hint;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  promptEl.querySelector('.frec-mode').onclick=e=>{const b=e.target.closest('[data-mode]');if(!b||b.dataset.mode===R.mode)return;R.mode=b.dataset.mode;lsTry('figMode',R.mode);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-hint').onclick=e=>{const b=e.target.closest('[data-hint]');if(!b)return;setHintFor(fig.id,b.dataset.hint);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-opts').hidden=mode==='tap';
  const area=$('frecArea');
  if(mode==='tap'){
    R.ed=M.createEditor(area,{fig:M.blankOf(fig),mode:'answer'});
    $('frecFoot').innerHTML=`<span class="frec-note">Tap the notes in, then check.</span><span class="spacer"></span><button class="btn primary" id="frecCheck">Check</button>`;
  }else{
    R.pad=self.MusicPad?MusicPad.create(area,fig,{hint}):null;
    if(R.pad&&hint==='c')$('frecArea').insertAdjacentHTML('beforeend','<p class="frec-note">Blank paper: draw your own stave lines (five long lines per stave), clef, key and time, then the notes.</p>');
    $('frecFoot').innerHTML=`<button class="btn small" id="frecUndo">↶ Undo</button><button class="btn small" id="frecClear">Clear</button><span class="frec-note">${self.RecallPen?'':'Write with Apple Pencil, a stylus or your finger. '}Write it all, then check.</span><span class="spacer"></span><button class="btn primary" id="frecCheck">Check</button>`;
    $('frecUndo').onclick=()=>R.pad&&R.pad.undo();$('frecClear').onclick=()=>R.pad&&R.pad.clear();
  }
  $('frecCheck').onclick=check;
}
// the words just before the figure, as a cue
function contextText(task){
  const g=task.a,x=SENTS[g];if(!x)return'';let k=g-1;while(k>=0&&SENTS[k].role==='figure')k--;
  if(k<0||SENTS[k].p!==x.p)return'';const w=SENTS[k].text.split(/\s+/);return w.slice(-8).join(' ');
}
let reading=false;
async function check(){
  if(!R||!R.fig||reading)return;
  let got,ink=null;const r0=R;
  if(R.mode==='tap')got=R.ed.fig;
  else{if(!R.pad||!R.pad.hasInk()){toast('Write the figure first');return}
    // handwriting: read after Check (never while writing). The first Check also loads the symbol classifier.
    const b=$('frecCheck'),label=b&&b.textContent;reading=true;if(b){b.disabled=true;b.textContent='Reading…'}
    let rd;try{rd=await R.pad.readAsync()}catch(e){rd=R.pad.read()}finally{reading=false;if(b&&b.isConnected){b.disabled=false;b.textContent=label}}
    if(R!==r0)return; // moved on while reading
    got=rd.fig;R.read=rd}
  const res=M.match(R.fig,got);R.result=res;R.got=got;
  if(R.mode!=='tap'){const am=M.attemptMarks(R.fig,got);ink=R.pad.snapshot(R.read.overlay.map(o=>Object.assign({},o,{status:am[o.s+':'+o.b+':'+o.i]||'extra'})))}
  showResult(res,got,ink);
  if(self.figDone)figDone({pct:res.pct,pass:res.pass,res});
}
function showResult(res,got,ink){
  const area=$('frecArea');if(!area)return;
  const w=Math.max(300,area.clientWidth-10);
  // both drawn at the same scale: the narrower one is stretched to the wider one's width
  const ro={sp:12,maxW:w,marks:res.marks,exprMarks:res.exprMarks,label:'Correct figure with your mistakes marked'};
  let r1=M.render(R.fig,ro),r2=ink?null:M.render(got,{sp:12,maxW:w,stretch:r1.L.W*12,label:'Your answer'});
  if(r2&&r2.L.W>r1.L.W+.5)r1=M.render(R.fig,Object.assign({},ro,{stretch:r2.L.W*12}));
  const right=r1.svg,mine=ink?ink:r2.svg;
  const c=res.counts,bits=[c.pitch&&`<span class="fk pitch">${c.pitch} wrong pitch</span>`,c.rhythm&&`<span class="fk rhythm">${c.rhythm} wrong rhythm</span>`,c.wrong&&`<span class="fk pitch">${c.wrong} wrong pitch and rhythm</span>`,c.missing&&`<span class="fk missing">${c.missing} missing</span>`,c.extra&&`<span class="fk extra">${c.extra} extra</span>`].filter(Boolean).join('');
  const expr=res.expr.n?`<span class="fk soft">Dynamics &amp; articulation: ${res.expr.ok}/${res.expr.n}</span>`:'';
  const readNote=R.read&&R.read.notes&&R.read.notes.length?`<p class="frec-readnote">${R.read.notes.map(h).join(' ')}</p>`:'';
  area.innerHTML=`<div class="frec-res"><div class="frec-sum"><b class="${res.pass?'ok':'bad'}">${res.pct}%</b> <span>${c.ok} of ${res.n} right</span>${bits}${expr}</div>
<div class="frec-cmp${ink?' stack':''}"><figure><figcaption>Correct</figcaption>${right}</figure><figure><figcaption>${ink?'Your writing':'Your answer'}</figcaption>${mine}</figure></div>${readNote}</div>`;
  $('frecFoot').innerHTML='';
  document.querySelector('.frec-opts')&&(document.querySelector('.frec-opts').hidden=true);
}
function leaveTask(){document.body.classList.remove('figtask');if(R&&R.ed)R.ed.destroy();if(R&&R.pad&&R.pad.destroy)R.pad.destroy();R=null}

/* ---------- MusicXML import dialog: choose parts and bars, preview, import ---------- */
self.MusicImport={async open(file,done){
  let score;
  try{if(file.size>15e6)throw new Error('That file is too big.');score=M.readScore(await file.text())}catch(e){notice(e.message||'Couldn’t read that file.','Import MusicXML');return}
  if(!score.parts.length||!score.measures){notice('No music found in that file.','Import MusicXML');return}
  let dlg=$('mxModal');
  if(!dlg){dlg=document.createElement('div');dlg.className='modal mxmodal';dlg.id='mxModal';dlg.hidden=true;document.body.appendChild(dlg)}
  dlg.innerHTML=`<div class="sheet mxsheet" role="dialog" aria-labelledby="mxH"><div class="sheet-head"><h2 id="mxH">Import MusicXML</h2><span class="spacer"></span><button class="btn" id="mxCancel">Cancel</button><button class="btn primary" id="mxOk">Import</button></div>
<p class="uphelp">${h(score.title||file.name)} · ${score.measures} bars. Choose the parts and bars for this figure (bars count 1, 2, 3… from the start of the file).</p>
<div class="mxparts">${score.parts.map((p,i)=>`<label class="mxp"><input type="checkbox" value="${h(p.id)}" ${i<4?'checked':''}> ${h(p.name||p.id)}${p.staves>1?` <small>(${p.staves} staves)</small>`:''}</label>`).join('')}</div>
<div class="mset-row"><label>From bar <input type="number" id="mxFrom" min="1" max="${score.measures}" value="1" inputmode="numeric"></label><label>to <input type="number" id="mxTo" min="1" max="${score.measures}" value="${Math.min(score.measures,2)}" inputmode="numeric"></label></div>
<p class="mxerr" id="mxErr" role="alert"></p><div class="mxprev" id="mxPrev"></div></div>`;
  dlg.hidden=false;
  let fig=null;
  const sel=()=>[...dlg.querySelectorAll('.mxp input:checked')].map(i=>i.value);
  const preview=()=>{
    try{const from=+$('mxFrom').value||1,to=Math.max(from,+$('mxTo').value||from);if(to-from>15)throw new Error('Choose 16 bars or fewer.');
      fig=M.toFigure(score,{parts:sel(),from,to});$('mxErr').textContent='';$('mxPrev').innerHTML=M.render(fig,{sp:9,maxW:Math.max(300,$('mxPrev').clientWidth-10)}).svg;$('mxOk').disabled=false}
    catch(e){fig=null;$('mxErr').textContent=e.message;$('mxPrev').innerHTML='';$('mxOk').disabled=true}
  };
  dlg.addEventListener('change',preview);dlg.addEventListener('input',e=>{if(e.target.type==='number')preview()});
  const close=()=>{dlg.hidden=true};
  $('mxCancel').onclick=close;$('mxOk').onclick=()=>{if(!fig)return;close();done(fig)};
  dlg.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  preview();setTimeout(()=>$('mxOk').focus(),50);
}};

/* ---------- boot: chip editors for the upload and edit boxes ---------- */
for(const id of ['upText','mgText']){const el=$(id);if(el){chipEditor(el);addFigBar(el)}}

self.MusicApp={busy:()=>!!(R&&((R.pad&&R.pad.hasInk())||(R.ed&&!M.isEmpty(R.ed.fig)))),getFig,putFig,numbers,labelOf,html,plain,renderTask,leaveTask,check,openFigure,get figs(){return FIGS},set figs(v){FIGS={};for(const[k,f]of Object.entries(v||{})){const c=M.normalise(Object.assign({},f,{id:k}));if(c)FIGS[k]=c}lsTry('figs',FIGS)},reload:loadFigs,_R:()=>R,insertFigure,serialise};
})();
