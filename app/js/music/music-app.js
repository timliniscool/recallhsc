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

/* ---------- figure editor window ----------
   A figure entered by tapping is edited with the tap editor (js/music/editor.js), with the engraved result (Verovio)
   underneath. An imported figure (fig.src: an excerpt from a MusicXML/MEI file) is shown engraved, with what is checked
   automatically and what is self-marked; to change its notes, edit the score in MuseScore and import it again. */
const IMPORT_HELP='Anything beyond simple notes (tuplets, glissandi, harmonics, quarter-tones, text…): notate it in MuseScore, export it as MusicXML (File → Export → MusicXML, .musicxml or .mxl), then import it here and choose the bars and staves.';
const isIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// iPadOS greys out files whose type it doesn't know (.mxl, .mei) when an accept list is given, so there it takes any file
const ACCEPT=()=>isIOS()?'':'.musicxml,.xml,.mxl,.mei,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml,application/xml,text/xml';
let modal=null,ed=null,cur=null,prevT=0;
function ensureModal(){
  if(modal)return modal;
  modal=document.createElement('div');modal.className='modal figmodal';modal.id='figModal';modal.hidden=true;
  modal.innerHTML=`<div class="sheet figsheet" role="dialog" aria-labelledby="figH"><div class="sheet-head"><h2 id="figH">Figure</h2>
<input id="figLabel" class="etitle figlabel" maxlength="40" placeholder="Label" aria-label="Figure label (leave empty to number it automatically)">
<span class="spacer"></span><label class="btn small figimp">Import MusicXML / MEI<input type="file" id="figXml" hidden></label>
<button class="btn" id="figCancel">Cancel</button><button class="btn primary" id="figDone">Done</button></div>
<p class="fighelp" id="figHelp">${h(IMPORT_HELP)}</p>
<div class="figbody" id="figBody"></div></div>`;
  document.body.appendChild(modal);
  const acc=ACCEPT();if(acc)$('figXml').setAttribute('accept',acc);
  $('figCancel').onclick=()=>closeFigure(false);
  $('figDone').onclick=()=>closeFigure(true);
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'&&!($('mxModal')&&!$('mxModal').hidden)){e.stopPropagation();closeFigure(false)}});
  $('figXml').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(file&&self.MusicImport)MusicImport.open(file,f=>{if(!cur)return;const nf=M.normalise(Object.assign(f,{id:cur.id,label:$('figLabel').value.trim()}));if(nf.src)showImported(nf);else showTap(nf);toast('Imported')})};
  return modal;
}
function openFigure(id,o){
  o=o||{};ensureModal();
  const f=getFig(id)||M.newFigure({id});cur={id,o,orig:JSON.stringify(f),fig:f};
  $('figH').textContent='Fig. '+(o.num||'');$('figLabel').value=f.label||'';$('figLabel').placeholder='Fig. '+(o.num||'')+' (label)';
  modal.hidden=false;
  if(self.MusicVrv)MusicVrv.warm();
  if(f.src)showImported(f);else showTap(f);
}
function clearBody(){if(ed){ed.destroy();ed=null}$('figBody').innerHTML=''}
function showTap(f){
  clearBody();cur.fig=f;
  ed=M.createEditor($('figBody'),{fig:f,mode:'edit',onChange:()=>{clearTimeout(prevT);prevT=setTimeout(preview,350)}});
  $('figBody').insertAdjacentHTML('beforeend','<div class="figprev"><div class="figprev-h">As printed</div><div class="figprev-s" id="figPrev"></div></div>');
  preview();
  setTimeout(()=>ed&&ed.focus(),60);
}
function preview(){const el=$('figPrev');if(!el||!ed)return;if(M.isEmpty(ed.fig)){el.innerHTML='<p class="frec-note">The engraved figure appears here.</p>';return}
  if(self.MusicVrv)MusicVrv.show(el,M.normalise(ed.fig),{label:'Engraved figure preview'})}
function showImported(f){
  clearBody();cur.fig=f;
  const sum=M.scoreSummary(f);
  $('figBody').innerHTML=`<div class="fimp">
<p class="uphelp">${f.from?h(f.from)+' · ':''}${f.staves.length} stave${f.staves.length>1?'s':''}, ${f.bars} bar${f.bars>1?'s':''}. Imported notation: to change the notes, edit the score in MuseScore and import it again.</p>
<div class="fimp-score" id="fimpScore"></div>
<div class="fimp-sum"><p><b>Checked automatically</b> (handwriting or tapping): ${sum.auto} notes, chords and rests in the first voice of each stave — pitch and rhythm, with dynamics, hairpins and accents as a soft check.</p>
${extrasEditor(f)}</div>
<div class="fimp-act"><button type="button" class="btn small" id="fimpSimple">Edit as a simple figure…</button></div></div>`;
  MusicVrv.show($('fimpScore'),f,{label:'Imported figure'});
  bindExtrasEditor($('figBody'),f);
  $('fimpSimple').onclick=async()=>{if(!await askConfirm('This keeps only the checkable notes (one voice per stave, no tuplets, glissandi, text or other extras) and opens them in the tap editor. The imported notation is removed from this figure.',{title:'Edit as a simple figure?',ok:'Convert'}))return;
    const g=M.clone(cur.fig);delete g.src;delete g.extras;delete g.from;g.staves.forEach(s=>s.bars.forEach(b=>b.forEach(e=>{delete e.id;delete e.tup})));delete g.loose;showTap(M.normalise(g))};
}
// the self-marked list, with a switch per item (untick to leave it out of recall)
function extrasEditor(f){
  const x=f.extras||[];
  if(!x.length)return'<p><b>Not checked:</b> nothing — everything in this figure is checked automatically.</p>';
  return`<p><b>Not checked by the app</b> (listed after Check as a reminder; never counted in the score). Untick anything you don't need to write:</p>
<ul class="fx-list">${x.map((it,i)=>`<li><label><input type="checkbox" data-x="${i}" checked> <span>${h(staveName(f,it.s))}${h(it.text)}</span></label></li>`).join('')}</ul>`;
}
function bindExtrasEditor(root,f){
  const all=(f.extras||[]).slice();
  root.querySelectorAll('[data-x]').forEach(cb=>cb.addEventListener('change',()=>{const keep=[...root.querySelectorAll('[data-x]')].filter(c=>c.checked).map(c=>all[+c.dataset.x]);cur.fig=Object.assign({},cur.fig,{extras:keep})}));
}
const staveName=(f,s)=>s<0||!f.staves[s]?'':(f.staves[s].name||(f.staves.length>1?'Stave '+(s+1):''))+(s>=0&&f.staves[s]&&(f.staves[s].name||f.staves.length>1)?': ':'');
function closeFigure(keep){
  if(!cur)return;const c=cur;cur=null;
  if(keep){const f=ed?ed.fig:c.fig;f.label=$('figLabel').value.trim().slice(0,40);putFig(f);c.o.onDone&&c.o.onDone()}
  else if(c.o.isNew&&c.o.onCancelNew)c.o.onCancelNew();
  modal.hidden=true;clearBody();
}

/* ---------- viewing a figure (tap a figure chip in the essay, a peek or the marking) ---------- */
function viewFigure(id){
  const f=getFig(id);if(!f||M.isEmpty(f)&&!f.src)return;
  let dlg=$('figView');
  if(!dlg){dlg=document.createElement('div');dlg.className='modal figviewmodal';dlg.id='figView';dlg.hidden=true;document.body.appendChild(dlg)}
  dlg.innerHTML=`<div class="sheet figviewsheet" role="dialog" aria-labelledby="figViewH"><div class="sheet-head"><h2 id="figViewH">${h(labelOf(id))}</h2><span class="spacer"></span><button class="btn" id="figViewX">Close</button></div>
${f.from?`<p class="uphelp">${h(f.from)}</p>`:''}<div class="figview-s" id="figViewS"></div></div>`;
  dlg.hidden=false;
  const close=()=>{dlg.hidden=true};$('figViewX').onclick=close;dlg.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  dlg.onclick=e=>{if(e.target===dlg)close()};
  MusicVrv.show($('figViewS'),f,{label:labelOf(id)});setTimeout(()=>$('figViewX').focus(),30);
}
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('.figref');if(!c||c.closest('button,a,[contenteditable=true],[contenteditable=plaintext-only]'))return;viewFigure(c.dataset.fig)});

/* ---------- recalling a figure ---------- */
const HINTS={a:'Staves, clefs, key & time',b:'Stave lines only',c:'Blank'};
let R=null; // the figure recall in progress: {task, fig, mode, hint, ed, pad, result}
function hintFor(id){const m=ls.get('figHints')||{};return HINTS[m[id]]?m[id]:(HINTS[SET.figHint]?SET.figHint:'a')}
function setHintFor(id,v){const m=ls.get('figHints')||{};m[id]=v;lsTry('figHints',m)}
const checkable=f=>f.staves.some(s=>s.bars.some(b=>b.length));
const defaultMode=f=>{if(f&&!checkable(f))return'self';const m=ls.get('figMode');return m==='tap'||m==='write'||m==='self'?m:(self.RecallPen||navigator.maxTouchPoints>1?'write':'tap')};
function renderTask(task,promptEl){
  const fig=getFig(task.fig),nums=activeNumbers(),label=labelOf(task.fig,nums);
  document.body.classList.add('figtask');if($('frecFoot'))$('frecFoot').innerHTML='';
  if(!fig||(M.isEmpty(fig)&&!fig.src)){
    promptEl.innerHTML=`<div class="frec"><div class="frec-h"><b>${h(label)}</b><span>This figure has no notes yet.</span></div><p class="frec-empty">Open <b>Manage essays → Edit</b> and tap the ${h(label)} chip to enter it (or import MusicXML). It’s skipped until then.</p></div>`;
    R={task,fig:null};return;
  }
  let mode=R&&R.task===task&&R.mode?R.mode:defaultMode(fig);if(mode!=='self'&&!checkable(fig))mode='self';
  const hint=hintFor(fig.id);
  // a new figure is first learnt step by step (layer by layer, a beat at a time); then it is recalled whole
  const LS=checkable(fig)?learnFor(task,fig):null;
  if(LS&&!LS.done){R={task,fig,mode,hint,label,learn:LS};renderLearn(promptEl);return}
  R={task,fig,mode,hint,label};
  const ctx=contextText(task);
  promptEl.innerHTML=`<div class="frec" id="frec">
<div class="frec-h"><b class="frec-n">${h(label)}</b><span class="frec-cue">${ctx?`…${h(ctx)}`:''}</span><span class="spacer"></span>
<div class="seg frec-mode" role="radiogroup" aria-label="Answer by"><button type="button" role="radio" data-mode="write">✎ Write</button><button type="button" role="radio" data-mode="tap">Tap notes</button><button type="button" role="radio" data-mode="self">Self-check</button></div></div>
${LS&&LS.done?'<p class="flearn-done">Learnt step by step. Now write the whole figure.</p>':''}
<div class="frec-opts"><span class="frec-l">Given:</span><div class="seg frec-hint" role="radiogroup" aria-label="What's given">${Object.entries(HINTS).map(([k,v])=>`<button type="button" role="radio" data-hint="${k}">${v}</button>`).join('')}</div></div>
<div class="frec-area" id="frecArea"></div></div>`;
  $('frecFoot').innerHTML='';
  promptEl.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('on',on);b.setAttribute('aria-checked',on);if(b.dataset.mode!=='self'&&!checkable(fig))b.disabled=true});
  promptEl.querySelectorAll('[data-hint]').forEach(b=>{const on=b.dataset.hint===hint;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  promptEl.querySelector('.frec-mode').onclick=e=>{const b=e.target.closest('[data-mode]');if(!b||b.disabled||b.dataset.mode===R.mode)return;R.mode=b.dataset.mode;lsTry('figMode',R.mode);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-hint').onclick=e=>{const b=e.target.closest('[data-hint]');if(!b)return;setHintFor(fig.id,b.dataset.hint);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-opts').hidden=mode!=='write';
  const area=$('frecArea'),xnote='';
  if(mode==='self'){
    area.innerHTML=`<p class="frec-note">Write the figure on paper (or in your head), then reveal it and tick off what you got right.${checkable(fig)?'':' (This figure has nothing the app can read automatically.)'}</p>`;
    $('frecFoot').innerHTML=`<span class="spacer"></span><button class="btn primary" id="frecCheck">Reveal</button>`;
  }else if(mode==='tap'){
    R.ed=M.createEditor(area,{fig:M.blankOf(fig),mode:'answer'});
    $('frecFoot').innerHTML=`<span class="frec-note">Tap the notes in, then check.${fig.loose?' Tuplets: tap the plain note values.':''}${xnote}</span><span class="spacer"></span><button class="btn primary" id="frecCheck">Check</button>`;
  }else{
    R.pad=self.MusicPad?MusicPad.create(area,fig,{hint}):null;
    if(R.pad&&hint==='c')$('frecArea').insertAdjacentHTML('beforeend','<p class="frec-note">Blank paper: draw your own stave lines (five long lines per stave), clef, key and time, then the notes.</p>');
    $('frecFoot').innerHTML=`<button class="btn small" id="frecUndo">↶ Undo</button><button class="btn small" id="frecErase" aria-pressed="false">Eraser</button><button class="btn small" id="frecClear">Clear</button><span class="frec-note">${self.RecallPen?'':'Write with Apple Pencil, a stylus or your finger. '}Write it all, then check.${xnote}</span><span class="spacer"></span><button class="btn primary" id="frecCheck">Check</button>`;
    $('frecUndo').onclick=()=>R.pad&&R.pad.undo();$('frecErase').onclick=e=>{const x=e.currentTarget,on=x.getAttribute('aria-pressed')!=='true';x.setAttribute('aria-pressed',String(on));x.classList.toggle('primary',on);x.textContent=on?'Eraser on':'Eraser';R.pad&&R.pad.setEraser&&R.pad.setEraser(on)};$('frecClear').onclick=()=>R.pad&&R.pad.clear();
  }
  $('frecCheck').onclick=check;
  // learn (again) step by step, whenever the student wants
  if(checkable(fig)&&mode!=='self'){$('frecFoot').insertAdjacentHTML('afterbegin','<button class="btn small" id="frecLearn">Learn step by step</button>');
    $('frecLearn').onclick=()=>{if(startLearn(task,fig))renderTask(task,promptEl)}}
  if(self.MusicVrv)MusicVrv.warm();
}
// the words just before the figure, as a cue
function contextText(task){
  const g=task.a,x=SENTS[g];if(!x)return'';let k=g-1;while(k>=0&&SENTS[k].role==='figure')k--;
  if(k<0||SENTS[k].p!==x.p)return'';const w=SENTS[k].text.split(/\s+/);return w.slice(-8).join(' ');
}
let reading=false;
async function check(){
  if(!R||!R.fig||reading)return;
  if(R.mode==='self'){selfReveal();return}
  let got,ink=null;const r0=R;
  if(R.mode==='tap')got=R.ed.fig;
  else{if(!R.pad||!R.pad.hasInk()){toast('Write the figure first');return}
    // handwriting: read after Check (never while writing). The first Check also loads the symbol classifier.
    const b=$('frecCheck'),label=b&&b.textContent;reading=true;if(b){b.disabled=true;b.textContent='Reading…'}
    let rd;try{rd=await R.pad.readAsync()}catch(e){rd=R.pad.read()}finally{reading=false;if(b&&b.isConnected){b.disabled=false;b.textContent=label}}
    if(R!==r0)return; // moved on while reading
    got=rd.fig;R.read=rd}
  const res=M.match(R.fig,got);R.result=res;R.got=got;
  if(R.mode!=='tap'){const am=M.attemptMarks(R.fig,got);ink=inkMarks(R.fig,res,am,R.read.overlay,R.pad.layout)}
  showResult(res,got,ink);
}
/* ---------- marking, shown like the handwriting essay marking ----------
   The student's own ink stays on the pad, and every note or symbol read from it is marked in place: right (green),
   nearly right (amber: right pitch or right rhythm), wrong (red), missing (a dashed red box where it should be) and
   extra (grey, struck through). The correct engraving underneath has the same differences coloured. The score counts
   only what the app checks itself; anything it can't check is listed in a quiet "Not checked" note. */
const KIND={ok:'ok',pitch:'near',rhythm:'near',wrong:'bad',missing:'miss',extra:'extra'};

function inkMarks(fig,res,am,overlay,L){
  const by=new Map();
  for(const o of overlay||[]){const k=o.s+':'+o.b+':'+o.i;if(!by.has(k))by.set(k,{k,pts:[],rest:!!o.rest,status:am[k]||'extra'});by.get(k).pts.push([o.x,o.y])}
  const items=[...by.values()].map(g=>({k:g.k,kind:KIND[g.status]||'extra',status:g.status,pts:g.pts,rest:g.rest}));
  // missing notes: where they should have been (the bar's share of the beat, the expected line or space)
  for(const [k,st] of Object.entries(res.marks)){if(st!=='missing')continue;const [s,b,i]=k.split(':').map(Number);
    const sy=L.systems.find(z=>!z.extra&&z.bars.some(x=>x.b===b));if(!sy||!sy.staves[s])continue;const bar=sy.bars.find(x=>x.b===b),top=sy.staves[s].top;
    const E=fig.staves[s].bars[b]||[];let t=0;for(let j=0;j<i;j++)t+=M.ticks(E[j]);const e=E[i],BT=bar.BT||M.barTicksAt(fig,b),x0=bar.x0+(bar.pre||0)+1.6,w=Math.max(1,bar.x1-x0-1.2);
    const x=x0+w*t/BT,ys=e.rest?[top+2]:e.notes.map(nn=>top+4-M.posOf(nn,M.clefAt(fig,s,b,i))/2);
    items.push({k,kind:'miss',status:'missing',pts:ys.map(y=>[x,y]),rest:!!e.rest})}
  return items;
}
function notCheckedNote(f,x){return x&&x.length?`<p class="frec-nc"><b>Not checked:</b> ${h(x.map(it=>staveName(f,it.s==null?-1:it.s)+it.text).join('; '))}</p>`:''}
function summaryHTML(res,x){
  const c=res.counts,n=res.n,pitchOk=c.ok+c.rhythm,rhyOk=c.ok+c.pitch;
  const bits=[`<span class="fsum-main"><strong>${c.ok}/${n}</strong> right</span>`,`<span class="fsum-main">pitch <strong>${pitchOk}/${n}</strong></span>`,`<span class="fsum-main">rhythm <strong>${rhyOk}/${n}</strong></span>`];
  if(res.expr.n)bits.push(`<span class="fsum-soft">dynamics &amp; articulation ${res.expr.ok}/${res.expr.n} (not counted)</span>`);
  // amber (half credit) for a wrong pitch or a wrong rhythm, red for both wrong or missing, as in the essay marking
  const leg=[['ok',c.ok,'right'],['near',c.pitch,'wrong pitch'],['near',c.rhythm,'wrong rhythm'],['bad',c.wrong,'wrong pitch and rhythm'],['miss',c.missing,'missing'],['extra',c.extra,'extra']].filter(x=>x[1]).map(([k,v,l])=>`<span class="fk ${k}"><i></i>${v} ${l}</span>`).join('');
  return`<div class="frec-sum" id="frecSum"><b class="frec-pct ${res.pct>=80?'ok':'bad'}" id="frecPct">${res.pct}%</b>${bits.join('<span class="fsum-dot" aria-hidden="true">·</span>')}<span class="frec-legend">${leg}</span></div>${notCheckedNote(R.fig,x)}`;
}
function showResult(res,got,ink){
  const area=$('frecArea');if(!area)return;
  const w=Math.max(300,area.clientWidth-10),x=R.fig.extras||[];
  const readNote=R.read&&R.read.notes&&R.read.notes.length?`<p class="frec-readnote">${R.read.notes.map(h).join(' ')}</p>`:'';
  const sum=document.createElement('div');sum.className='frec-res';sum.innerHTML=summaryHTML(res,x);
  const right=`<figure class="frec-right"><figcaption>Correct, with the differences coloured</figcaption><div class="frec-vrv" id="frecRight"></div></figure>`;
  if(ink&&R.pad){
    // handwriting: the ink stays where it was written; the marks go on top of it
    R.pad.lock(true);R.pad.mark(ink);
    area.prepend(sum);
    area.querySelectorAll(':scope > .frec-note').forEach(e=>e.remove());
    area.insertAdjacentHTML('beforeend',`<div class="frec-cmp stack">${right}</div>${readNote}`);
  }else{
    // tapped: the answer engraved, each note coloured in place
    const am=M.attemptMarks(R.fig,got);
    const mine=M.render(M.normalise(Object.assign({},got,{id:R.fig.id,src:null,extras:null})),{sp:10,maxW:w,marks:am,showOk:true,maxScale:1.1,label:'Your answer, marked'}).svg;
    area.innerHTML='';area.appendChild(sum);
    area.insertAdjacentHTML('beforeend',`<div class="frec-cmp stack"><figure class="frec-mine"><figcaption>Your answer</figcaption><div class="frec-vrv frec-tapped">${mine}</div></figure>${right}</div>${readNote}`);
  }
  MusicVrv.show($('frecRight'),R.fig,{width:w,marks:res.marks,exprMarks:res.exprMarks,label:'Correct figure with your mistakes coloured'});
  document.querySelector('.frec-opts')&&(document.querySelector('.frec-opts').hidden=true);
  $('frecFoot').innerHTML='';
  if(self.figDone)figDone({pct:res.pct,pass:res.pass,res});
}
// self-check mode (chosen by the student): reveal, then tick each bar that is completely right
function selfReveal(){
  const area=$('frecArea'),f=R.fig,w=Math.max(300,area.clientWidth-10),x=f.extras||[];
  const items=[];if(checkable(f))for(let b=0;b<f.bars;b++)items.push({text:`Bar ${b+1}: every note, rest and rhythm right`+(f.staves.length>1?' (all staves)':'')});
  else items.push({text:'Everything written correctly'});
  area.innerHTML=`<div class="frec-res"><div class="frec-sum"><b class="frec-pct bad" id="frecPct">0%</b> <span id="frecSelfSum">Ticked: 0 of ${items.length}</span></div>
${selfList(items,'Compare with what you wrote. Tick each bar you got completely right:')}${notCheckedNote(f,x)}
<div class="frec-cmp stack"><figure><figcaption>Correct</figcaption><div class="frec-vrv" id="frecRight"></div></figure></div></div>`;
  MusicVrv.show($('frecRight'),f,{width:w,label:'Correct figure'});
  document.querySelector('.frec-opts')&&(document.querySelector('.frec-opts').hidden=true);
  bindSelf(items,t=>items.length?Math.round(100*t/items.length):0);
}
function selfList(x,head){
  return`<div class="frec-x"><p class="frec-xh">${h(head)}</p><ul>${x.map((it,i)=>`<li><label><input type="checkbox" data-sx="${i}"> <span>${h(it.text)}</span></label></li>`).join('')}</ul></div>`;
}
function bindSelf(x,pctOf){
  const boxes=[...document.querySelectorAll('[data-sx]')],upd=()=>{const t=boxes.filter(b=>b.checked).length,p=pctOf(t);const el=$('frecPct');if(el){el.textContent=p+'%';el.className='frec-pct '+(p>=80?'ok':'bad')}const s=$('frecSelfSum');if(s)s.textContent=`Ticked: ${t} of ${x.length}`;return p};
  boxes.forEach(b=>b.addEventListener('change',upd));
  $('frecFoot').innerHTML=`<span class="frec-note">Tick only what you really wrote.</span><span class="spacer"></span><button class="btn primary" id="frecDone">Done marking</button>`;
  $('frecDone').onclick=()=>{const p=upd();boxes.forEach(b=>b.disabled=true);$('frecFoot').innerHTML='';
    if(self.figDone)figDone({pct:p,pass:p>=80,res:null,self:boxes.filter(b=>b.checked).length,selfN:x.length})};
}
function leaveTask(){document.body.classList.remove('figtask');if($('frecFoot'))$('frecFoot').innerHTML='';if(R&&R.ed)R.ed.destroy();if(R&&R.pad&&R.pad.destroy)R.pad.destroy();R=null}

/* ---------- learning a figure step by step (like the essay's chunk building) ----------
   A new figure is built up in the order the student writes it, one layer at a time (Settings: clef, key and time;
   noteheads; rhythm; dynamics and articulation; instrument name and figure number), and inside a layer a chunk at a
   time (1 beat, 2 beats or 1 bar), growing: beat 1, then beats 1–2, … to the end of the bar (with 1-bar chunks: up to
   four bars), then the whole layer. Each step shows the target (the layers already learnt pale), then the student
   writes (or taps) it from memory and only that layer is checked against just those beats. After the last step the
   whole figure is recalled as before; that recall is what counts. Nothing here is stored except the settings. */
const LAYERS={sig:'Clef, key & time',heads:'Noteheads',rhythm:'Rhythm',expr:'Dynamics & articulation',name:'Name & figure number'};
const LAYER_SAY={sig:'the clef, key and time signature',heads:'the noteheads (the pitches)',rhythm:'the rhythm: stems, flags, beams, dots and rests',expr:'the dynamics and articulations',name:'the instrument name and the figure number'};
const DEF_ORDER=['sig','heads','rhythm','expr','name'];
function validOrder(a){const r=Array.isArray(a)?a.filter((k,i)=>DEF_ORDER.includes(k)&&a.indexOf(k)===i):[];for(const k of DEF_ORDER)if(!r.includes(k))r.push(k);return r}
function learnPrefs(){const o=ls.get('figLearn')||{};return{on:o.on!==false,chunk:['1','2','bar'].includes(o.chunk)?o.chunk:'1',order:validOrder(o.order)}}
function setLearnPrefs(p){lsTry('figLearn',{on:!!p.on,chunk:p.chunk,order:validOrder(p.order)})}
const hasExpr=f=>f.staves.some(s=>s.bars.some(b=>b.some(e=>e.dyn||e.hp||e.art)));
// the chunks of a figure: [{b, t0, t1}], a beat (or two, or a bar) each; a stretch with no note starting in it joins the chunk before
function chunksOf(fig,mode){
  const out=[];
  for(let b=0;b<fig.bars;b++){
    const BT=M.barTicksAt(fig,b),beat=M.beamBeat(M.timeAt(fig,b)),c=mode==='bar'?BT:mode==='2'?beat*2:beat,on=[];
    fig.staves.forEach(st=>{let t=0;for(const e of st.bars[b]||[]){on.push(t);t+=M.ticks(e)}});
    let cur=null;
    for(let t0=0;t0<BT-1e-6;t0+=c){const t1=Math.min(BT,t0+c);if(on.some(t=>t>=t0-1e-6&&t<t1-1e-6)){cur={b,t0,t1};out.push(cur)}else if(cur)cur.t1=t1}
    if(cur)cur.t1=Infinity; // the bar's last chunk takes everything left (bars of tuplets entered plainly can run over)
  }
  return out;
}
function buildSteps(fig,p){
  const units=chunksOf(fig,p.chunk),segs=[],steps=[],all={b0:0,b1:fig.bars-1,t1:Infinity,whole:true};
  for(const u of units){const last=segs[segs.length-1];if(last&&(p.chunk==='bar'?last.length<4:last[0].b===u.b))last.push(u);else segs.push([u])}
  for(const layer of p.order){
    if(layer==='expr'&&!hasExpr(fig))continue;
    if(layer==='sig'){steps.push({layer,study:true,b0:0,b1:0,t1:Infinity,whole:fig.bars===1});continue} // the first bar is enough to see them
    if(layer==='name'){steps.push(Object.assign({layer,study:true},all));continue}
    if(layer==='expr'){steps.push(Object.assign({layer},all));continue}
    for(const sg of segs)for(let k=0;k<sg.length;k++)steps.push({layer,b0:sg[0].b,b1:sg[k].b,t1:sg[k].t1,whole:segs.length===1&&k===sg.length-1});
    if(segs.length>1)steps.push(Object.assign({layer},all));
  }
  return steps;
}
// bars b0..b1 of the figure, the last one cut at t1, as a figure of its own (with the clefs and time in force)
function subFig(fig,st){
  const f={id:fig.id,key:fig.key,time:M.timeAt(fig,st.b0),bars:st.b1-st.b0+1,group:fig.group,label:'',loose:fig.loose};
  if(fig.times)f.times=fig.times.slice(st.b0,st.b1+1);
  f.staves=fig.staves.map((s,i)=>{const r={name:s.name,clef:M.clefAt(fig,i,st.b0,-1),bars:[]};
    for(let b=st.b0;b<=st.b1;b++){let t=0;const bar=[];for(const e of s.bars[b]||[]){if(b===st.b1&&t>=st.t1-1e-6)break;const c=M.clone(e);if(b===st.b0&&bar.length===0&&c.clef===r.clef)delete c.clef;bar.push(c);t+=M.ticks(e)}r.bars.push(bar)}
    if(s.cc){const cc=s.cc.filter(x=>x.b>=st.b0&&x.b<=st.b1).map(x=>({b:x.b-st.b0,t:x.t,clef:x.clef}));if(cc.length)r.cc=cc}
    return r});
  if(st.layer==='heads')f.staves.forEach(s=>{s.bars=s.bars.map(bar=>bar.filter(e=>!e.rest))}); // noteheads only: no rests to write
  return M.normalise(f);
}
function stepRange(fig,st){
  if(st.whole)return'the whole figure';
  if(st.b0!==st.b1)return`bars ${st.b0+1}–${st.b1+1}`;
  const BT=M.barTicksAt(fig,st.b1),beat=M.beamBeat(M.timeAt(fig,st.b1));
  if(st.t1>=BT)return`bar ${st.b0+1}`;
  const n=Math.max(1,Math.round(st.t1/beat));return`bar ${st.b0+1}, beat${n>1?'s 1–'+n:' 1'}`;
}
const LEARN=new WeakMap(); // task -> {steps, k, phase, done}
function learnFor(task,fig){
  if(LEARN.has(task))return LEARN.get(task);
  const p=learnPrefs();
  if(!p.on||!checkable(fig)||task.review||(typeof S!=='undefined'&&S.learned&&S.learned[task.a]))return null;
  return startLearn(task,fig);
}
function startLearn(task,fig){const p=learnPrefs(),steps=buildSteps(fig,p);if(!steps.length)return null;const LS={steps,k:0,phase:'see',done:false,order:p.order};LEARN.set(task,LS);return LS}
function layersBefore(LS,st){const used=new Set(LS.steps.map(x=>x.layer));return LS.order.filter(k=>used.has(k)).slice(0,LS.order.filter(k=>used.has(k)).indexOf(st.layer))}
function clearInput(){if(R&&R.ed){R.ed.destroy();R.ed=null}if(R&&R.pad){R.pad.destroy&&R.pad.destroy();R.pad=null}}
function engr(fig,o){return M.render(fig,Object.assign({sp:11,maxW:Math.max(300,($('frecArea')||document.body).clientWidth-12),maxScale:1.25},o)).svg}
function renderLearn(promptEl){
  const LS=R.learn,st=LS.steps[LS.k],fig=R.fig,prev=layersBefore(LS,st),sub=subFig(fig,st),ctx=contextText(R.task);
  R.sub=sub;R.step=st;clearInput();
  const mode=R.mode==='self'?(self.RecallPen||navigator.maxTouchPoints>1?'write':'tap'):R.mode;
  promptEl.innerHTML=`<div class="frec flearn" id="frec" data-layer="${st.layer}" data-phase="${LS.phase}">
<div class="frec-h"><b class="frec-n">${h(R.label)}</b><span class="frec-cue">${ctx?`…${h(ctx)}`:''}</span><span class="spacer"></span>
<div class="seg frec-mode" role="radiogroup" aria-label="Answer by"><button type="button" role="radio" data-mode="write">✎ Write</button><button type="button" role="radio" data-mode="tap">Tap notes</button></div></div>
<div class="flearn-top"><span class="flearn-step" id="flStep">Learning step ${LS.k+1} of ${LS.steps.length} · <b>${h(LAYERS[st.layer])}</b>${st.study?'':' · '+h(stepRange(fig,st))}</span>
<span class="flearn-track" aria-hidden="true"><i style="width:${Math.round(100*LS.k/LS.steps.length)}%"></i></span></div>
<div class="flearn-layers" aria-label="Layers">${LS.order.filter(k=>LS.steps.some(x=>x.layer===k)).map(k=>`<span class="fl-l ${k===st.layer?'cur':prev.includes(k)?'done':''}">${h(LAYERS[k])}</span>`).join('')}</div>
<div class="frec-area" id="frecArea"></div></div>`;
  promptEl.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  promptEl.querySelector('.frec-mode').onclick=e=>{const b=e.target.closest('[data-mode]');if(!b||b.dataset.mode===mode)return;R.mode=b.dataset.mode;lsTry('figMode',R.mode);if(LS.phase!=='see')LS.phase='recall';renderLearn(promptEl)};
  const area=$('frecArea'),foot=$('frecFoot'),skipAll=`<button class="btn small" id="flSkipAll">Skip to the whole figure</button>`;
  const go=ph=>{LS.phase=ph;renderLearn(promptEl)};
  const next=()=>{if(LS.k+1<LS.steps.length){LS.k++;LS.phase='see';renderLearn(promptEl)}else{LS.done=true;renderTask(R.task,promptEl)}};
  if(LS.phase==='see'){
    area.innerHTML=`<p class="flearn-say">Look at ${h(LAYER_SAY[st.layer])}${st.study?'':' in '+h(stepRange(fig,st))}${prev.length?' (what you have learnt already is pale)':''}. Then hide it and write it from memory.</p>
<div class="flearn-show" id="flShow">${engr(st.layer==='name'?fig:sub,{layers:prev.concat(st.layer),faint:prev,final:st.whole,label:'Learn this'})}</div>
${st.layer==='name'?`<p class="flearn-name">${h(R.label)}${fig.staves.some(s=>s.name)?' · '+h(fig.staves.map(s=>s.name).filter(Boolean).join(', ')):''}</p>`:''}`;
    foot.innerHTML=`${skipAll}<span class="spacer"></span><button class="btn primary" id="flGo">Hide and write</button>`;
    $('flGo').onclick=()=>go('recall');
  }else if(LS.phase==='recall'){
    // a small pale guide with what is learnt already (only when it has notes in it: the pad gives the clefs anyway)
    const guide=prev.some(k=>k==='heads'||k==='rhythm'||k==='expr')?`<div class="flearn-guide"><span class="flearn-gl">Learnt so far</span>${engr(sub,{layers:prev,faint:prev,sp:8,maxScale:.9,label:'Learnt so far'})}</div>`:'';
    area.innerHTML=`<p class="flearn-say">Now write ${h(LAYER_SAY[st.layer])}${st.study?'':' in '+h(stepRange(fig,st))}.${st.layer==='heads'?' Just the noteheads: stems and rhythm come next.':''}</p>${guide}<div id="flIn"></div>`;
    const blank=M.blankOf(sub);if(st.layer==='heads')blank.loose=true;
    if(st.study||mode==='write'){
      R.pad=self.MusicPad?MusicPad.create($('flIn'),st.layer==='name'?Object.assign({},sub,{staves:sub.staves.map(x=>Object.assign({},x,{name:'',abbr:''}))}):sub,{hint:st.layer==='sig'?'b':'a',reserve:380,headsOnly:st.layer==='heads'}):null;
      foot.innerHTML=`<button class="btn small" id="frecUndo">↶ Undo</button><button class="btn small" id="frecClear">Clear</button><span class="spacer"></span><button class="btn small" id="flSee">Show again</button><button class="btn primary" id="frecCheck">${st.study?'Compare':'Check'}</button>`;
      $('frecUndo').onclick=()=>R.pad&&R.pad.undo();$('frecClear').onclick=()=>R.pad&&R.pad.clear();
    }else{
      R.ed=M.createEditor($('flIn'),{fig:blank,mode:'answer'});
      foot.innerHTML=`<span class="spacer"></span><button class="btn small" id="flSee">Show again</button><button class="btn primary" id="frecCheck">Check</button>`;
    }
    $('flSee').onclick=()=>go('see');
    $('frecCheck').onclick=()=>st.study?compareStudy(promptEl,next):checkLearn(promptEl,next,mode);
  }
  if($('flSkipAll'))$('flSkipAll').onclick=()=>{LS.done=true;renderTask(R.task,promptEl)};
}
// (the clef/key/time and name steps are read and marked: see compareStudy)
// the clef/key/time step and the name step: read and marked (the music reader for the clef, key and time; the
// handwriting reader for the instrument name and figure number). If a reader can't run, compare by eye as before.
let studyReading=false;
async function compareStudy(promptEl,next){
  const st=R.step,fig=R.fig,r0=R;if(studyReading)return;
  if(R.pad&&!R.pad.hasInk()){toast('Write it first');return}
  const b=$('frecCheck');studyReading=true;if(b){b.disabled=true;b.textContent='Reading carefully…'}
  let rows=null;
  const within=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(()=>r(null),ms))]);
  try{rows=st.layer==='sig'?await within(readSigRows(),20000):st.layer==='name'?await within(readNameRows(),30000):null}catch(e){rows=null}
  finally{studyReading=false;if(b&&b.isConnected){b.disabled=false;b.textContent='Check'}}
  if(R!==r0||R.step!==st)return;
  if(R.pad)R.pad.lock(true);
  const ans=`<div class="flearn-show">${engr(st.layer==='name'?fig:R.sub,{layers:[st.layer],label:'The answer'})}</div>`;
  let pass=true;
  if(rows&&rows.length){
    const ok=rows.filter(r=>r.ok).length,pct=Math.round(100*ok/rows.length);pass=ok===rows.length;
    const list=rows.map(r=>`<li class="${r.ok?'ok':'bad'}"><b>${h(r.what)}</b> ${r.ok?'✓ '+h(r.want):`✗ you wrote ${h(r.got)}; it's ${h(r.want)}`}</li>`).join('');
    $('frecArea').querySelector('.flearn-say').insertAdjacentHTML('afterend',`<div class="frec-sum" id="frecSum"><b class="frec-pct ${pass?'ok':'bad'}" id="frecPct">${pct}%</b><span class="fsum-main"><strong>${ok}/${rows.length}</strong> right</span><span class="fsum-soft">${pass?'Well done.':'All of them to move on.'}</span></div><ul class="flearn-rows">${list}</ul>`);
    $('frecArea').insertAdjacentHTML('beforeend',`<div class="flearn-res">${ans}</div>`);
  }else $('frecArea').insertAdjacentHTML('beforeend',`<div class="flearn-res"><p class="frec-nc">The reader couldn't check this one: compare with what you wrote.</p>${ans}</div>`);
  $('frecFoot').innerHTML=pass?`<span class="spacer"></span><button class="btn small" id="flRetry">Again</button><button class="btn primary" id="flNext">Next step</button>`
    :`<span class="spacer"></span><button class="btn small" id="flNext">Next anyway</button><button class="btn primary" id="flRetry">Try again</button>`;
  $('flRetry').onclick=()=>{R.learn.phase='recall';renderLearn(promptEl)};$('flNext').onclick=next;
}
async function readSigRows(){
  if(!R.pad||!self.MusicSymNet||!MusicSymNet.readSig)return null;
  const r=await MusicSymNet.readSig(R.pad.strokes,R.pad.layout,R.sub,{careful:true});return r&&r.rows;
}
// the name step: each line of writing (by height) is read by the handwriting reader; the instrument name and the
// figure number are each right if they're found, allowing a letter or two out
async function readNameRows(){
  if(!R.pad||!self.HW||!HW.readBlobs)return null;
  const S=R.pad.strokes.filter(x=>x&&x.length);if(!S.length)return null;
  const bx=s=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of s){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}return{x0,y0,x1,y1}};
  const items=S.map(s=>({s,b:bx(s)})).sort((a,b)=>(a.b.y0+a.b.y1)-(b.b.y0+b.b.y1)),lines=[];
  for(const it of items){const m=(it.b.y0+it.b.y1)/2,L=lines.find(L=>m>L.y0-.6&&m<L.y1+.6);if(L){L.items.push(it);L.y0=Math.min(L.y0,it.b.y0);L.y1=Math.max(L.y1,it.b.y1)}else lines.push({items:[it],y0:it.b.y0,y1:it.b.y1})}
  const blobs=await Promise.all(lines.map(L=>new Promise(res=>{
    const x0=Math.min(...L.items.map(i=>i.b.x0))-.5,x1=Math.max(...L.items.map(i=>i.b.x1))+.5,y0=L.y0-.5,y1=L.y1+.5,k=Math.min(40,96/Math.max(.5,y1-y0));
    const c=document.createElement('canvas');c.width=Math.max(8,Math.round((x1-x0)*k));c.height=Math.max(8,Math.round((y1-y0)*k));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.strokeStyle='#000';g.lineCap='round';g.lineJoin='round';g.lineWidth=Math.max(2,.16*k);
    for(const it of L.items){g.beginPath();it.s.forEach((p,i)=>i?g.lineTo((p[0]-x0)*k,(p[1]-y0)*k):g.moveTo((p[0]-x0)*k,(p[1]-y0)*k));if(it.s.length===1)g.lineTo((it.s[0][0]-x0)*k+.5,(it.s[0][1]-y0)*k);g.stroke()}
    c.toBlob(bl=>res({blob:bl,width:c.width}),'image/png')})));
  const names=R.fig.staves.map(s=>s.name).filter(Boolean),want=[R.label,...names].join(' ');
  const texts=await HW.readBlobs(blobs,want),all=texts.join(' ');
  const norm=t=>String(t).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const found=(w)=>{const W=norm(w),A=norm(all);if(!W)return true;if(A.includes(W))return true;const tol=Math.max(1,Math.floor(W.length/5));
    for(let i=0;i+W.length-tol<=A.length;i++)for(const len of [W.length-1,W.length,W.length+1]){if(len<1)continue;if(lev(A.substr(i,len),W)<=tol)return true}return false};
  const rows=[];const fn=(String(R.label).match(/\d+[a-z]?/i)||[''])[0];
  if(fn)rows.push({what:'Figure number',ok:new RegExp('(^|[^0-9])'+fn+'([^0-9]|$)','i').test(norm(all)),got:all||'nothing readable',want:R.label});
  for(const n of names)rows.push({what:'Instrument',ok:found(n),got:all||'nothing readable',want:n});
  return rows;
}
function lev(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]}
let learnReading=false;
async function checkLearn(promptEl,next,mode){
  if(learnReading)return;const st=R.step,sub=R.sub,r0=R;let got,read=null;
  if(mode==='tap'||!R.pad)got=R.ed?R.ed.fig:null;
  else{if(!R.pad.hasInk()){toast('Write it first');return}
    const b=$('frecCheck');learnReading=true;if(b){b.disabled=true;b.textContent='Reading…'}
    try{read=await R.pad.readAsync()}catch(e){read=R.pad.read()}finally{learnReading=false;if(b&&b.isConnected){b.disabled=false;b.textContent='Check'}}
    if(R!==r0||R.step!==st)return;got=read.fig}
  if(!got)return;
  const o=st.layer==='heads'?{pitchOnly:true}:st.layer==='rhythm'?{rhythmOnly:true}:{},res=M.match(sub,got,o);
  let right=res.counts.ok,total=res.n,pct=res.pct;
  if(st.layer==='expr'){right=res.expr.ok;total=res.expr.n;pct=total?Math.round(100*right/total):100}
  const pass=pct>=80;R.learn.last={pct,pass,right,total};
  // inside one layer a wrong pitch (or rhythm) is simply wrong
  const one=v=>v==='pitch'||v==='rhythm'?'wrong':v,am={},marks={};
  for(const [k,v] of Object.entries(M.attemptMarks(sub,got,o)))am[k]=one(v);for(const [k,v] of Object.entries(res.marks))marks[k]=one(v);
  const noun={heads:'pitches',rhythm:'rhythms',expr:'dynamics & articulations'}[st.layer];
  const sum=`<div class="frec-sum" id="frecSum"><b class="frec-pct ${pass?'ok':'bad'}" id="frecPct">${pct}%</b><span class="fsum-main"><strong>${right}/${total}</strong> ${noun} right</span><span class="fsum-soft">${pass?'Well done.':'80% to move on.'}</span></div>`;
  const area=$('frecArea');
  if(read&&R.pad){R.pad.lock(true);R.pad.mark(inkMarks(sub,{marks},am,read.overlay,R.pad.layout));area.querySelector('.flearn-say').insertAdjacentHTML('afterend',sum)}
  else{area.innerHTML=sum+`<div class="flearn-cmp"><figure class="frec-mine"><figcaption>Your answer</figcaption><div class="flearn-show">${engr(M.normalise(Object.assign({},got,{id:sub.id})),{marks:am,showOk:true,layers:st.layer==='heads'?['sig','heads']:undefined,label:'Your answer, marked'})}</div></figure></div>`}
  area.insertAdjacentHTML('beforeend',`<div class="flearn-cmp"><figure class="frec-right"><figcaption>Correct</figcaption><div class="flearn-show">${engr(sub,{marks,layers:layersBefore(R.learn,st).concat(st.layer),faint:layersBefore(R.learn,st),label:'Correct, with the differences coloured'})}</div></figure></div>`);
  $('frecFoot').innerHTML=pass?`<span class="spacer"></span><button class="btn small" id="flRetry">Again</button><button class="btn primary" id="flNext">${R.learn.k+1<R.learn.steps.length?'Next step':'Now the whole figure'}</button>`
    :`<span class="spacer"></span><button class="btn small" id="flSkip">Next anyway</button><button class="btn small" id="flSee">Show again</button><button class="btn primary" id="flRetry">Try again</button>`;
  if($('flNext'))$('flNext').onclick=next;if($('flSkip'))$('flSkip').onclick=next;
  if($('flSee'))$('flSee').onclick=()=>{R.learn.phase='see';renderLearn(promptEl)};
  $('flRetry').onclick=()=>{R.learn.phase='recall';renderLearn(promptEl)};
}
// Settings → Hints: learning figures step by step, the chunk size and the order of the layers
function bindLearnSettings(){
  const box=$('sFigLearn');if(!box)return;
  const paint=()=>{const p=learnPrefs();
    box.querySelectorAll('[data-on]').forEach(b=>{const on=(b.dataset.on==='1')===p.on;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
    box.querySelectorAll('[data-chunk]').forEach(b=>{const on=b.dataset.chunk===p.chunk;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
    $('sFigOrder').innerHTML=p.order.map((k,i)=>`<li data-k="${k}"><span>${i+1}. ${h(LAYERS[k])}</span><button type="button" class="btn small" data-up="${i}" aria-label="Move ${h(LAYERS[k])} earlier" ${i?'':'disabled'}>↑</button><button type="button" class="btn small" data-down="${i}" aria-label="Move ${h(LAYERS[k])} later" ${i<p.order.length-1?'':'disabled'}>↓</button></li>`).join('')};
  box.onclick=e=>{const p=learnPrefs(),b=e.target.closest('button');if(!b)return;
    if(b.dataset.on)p.on=b.dataset.on==='1';else if(b.dataset.chunk)p.chunk=b.dataset.chunk;
    else if(b.dataset.up||b.dataset.down){const i=+(b.dataset.up||b.dataset.down),j=b.dataset.up?i-1:i+1;if(j<0||j>=p.order.length)return;[p.order[i],p.order[j]]=[p.order[j],p.order[i]]}
    else if(b.id==='sFigOrderReset')p.order=DEF_ORDER.slice();
    setLearnPrefs(p);paint()};
  paint();
}
bindLearnSettings();

/* ---------- import: MusicXML (.musicxml/.xml), compressed .mxl or MEI -> choose bars and staves -> excerpt ----------
   The whole score is read once by Verovio (MEI). The excerpt (chosen bars and staves, with the clefs, key and time in
   force) is stored as MEI in the figure, so it is engraved identically later; its checkable subset becomes the figure's
   notes and everything else its self-marked extras. Without the engraver (offline before the first download) a
   MusicXML file is imported as a simple figure the old way. */
self.MusicImport={async open(file,done){
  let dlg=$('mxModal');
  if(!dlg){dlg=document.createElement('div');dlg.className='modal mxmodal';dlg.id='mxModal';dlg.hidden=true;document.body.appendChild(dlg)}
  const close=()=>{dlg.hidden=true};
  dlg.innerHTML=`<div class="sheet mxsheet" role="dialog" aria-labelledby="mxH"><div class="sheet-head"><h2 id="mxH">Import a score</h2><span class="spacer"></span><button class="btn" id="mxCancel">Cancel</button><button class="btn primary" id="mxOk" disabled>Import</button></div>
<p class="uphelp" id="mxStatus" role="status">Reading ${h(file.name)}…</p><div id="mxBody"></div></div>`;
  dlg.hidden=false;$('mxCancel').onclick=close;dlg.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  let rf;
  try{if(file.size>40e6)throw new Error('That file is too big.');rf=M.readFile(new Uint8Array(await file.arrayBuffer()),file.name)}
  catch(e){close();notice(e.message||'Couldn’t read that file.','Import');return}
  let mei=null;
  if(MusicVrv.status()!=='ready')$('mxStatus').textContent='Loading the engraver (first time only, about 2.4 MB)…';
  try{mei=await MusicVrv.toMEI(rf.text)}
  catch(e){
    if(rf.fmt==='musicxml'){close();oldImport(rf.text,file,done,'The engraver couldn’t load ('+(e.message||'error')+'), so this is the simple import: one voice per stave, no tuplets or extras.');return}
    close();notice((e.message||'The engraver couldn’t load.')+' MEI files need it: try again online.','Import');return;
  }
  if(dlg.hidden)return;
  let doc,inf;try{doc=M.parseXML(mei);inf=M.info(doc)}catch(e){close();notice(e.message||'No music found in that file.','Import');return}
  if(!inf.measures.length){close();notice('No bars found in that file.','Import');return}
  // bar numbers as printed when they are unique whole numbers, otherwise counted 1, 2, 3…
  const labels=inf.measures.map(m=>m.n),printed=labels.every(n=>/^-?\d+$/.test(n))&&new Set(labels).size===labels.length;
  const toIdx=v=>{if(!printed)return Math.max(1,Math.min(labels.length,v|0));const i=labels.indexOf(String(v|0));return i<0?null:i+1};
  const first=printed?+labels[0]:1,last=printed?+labels[labels.length-1]:labels.length;
  $('mxStatus').textContent=`${inf.title||file.name} · ${labels.length} bars${printed?` (numbered ${first}–${last})`:''} · ${inf.staves.length} staves. Choose the staves and bars for this figure, check the preview, then import.`;
  const defOn=new Set(inf.staves.slice(0,Math.min(4,inf.staves.length)).map(s=>s.n));
  $('mxBody').innerHTML=`<fieldset class="mxparts"><legend>Staves</legend>${inf.parts.map(p=>p.staves.length>1?`<div class="mxgrp"><span class="mxgl">${h(p.label)}</span>${p.staves.map((n,k)=>`<label class="mxp"><input type="checkbox" value="${n}" ${defOn.has(n)?'checked':''}> ${k===0?'upper':k===p.staves.length-1?'lower':'stave '+(k+1)}</label>`).join('')}</div>`:`<label class="mxp"><input type="checkbox" value="${p.staves[0]}" ${defOn.has(p.staves[0])?'checked':''}> ${h(p.label)}</label>`).join('')}</fieldset>
<div class="mset-row"><label>From bar <input type="number" id="mxFrom" min="${first}" max="${last}" value="${first}" inputmode="numeric"></label><label>to <input type="number" id="mxTo" min="${first}" max="${last}" value="${Math.min(last,first+1)}" inputmode="numeric"></label><span class="frec-note">Up to 16 bars and 8 staves.</span></div>
<p class="mxerr" id="mxErr" role="alert"></p><div class="mxprev vrvbox" id="mxPrev"></div><div class="mxsum" id="mxSum"></div>`;
  let fig=null,ex=null,tm=0,gen=0;
  const sel=()=>[...dlg.querySelectorAll('.mxp input:checked')].map(i=>+i.value);
  const preview=async()=>{
    const my=++gen;$('mxOk').disabled=true;lastKey=keyNow();
    try{
      const a=toIdx(+$('mxFrom').value),b=toIdx(+$('mxTo').value);
      if(a==null||b==null)throw new Error(`There’s no bar ${a==null?$('mxFrom').value:$('mxTo').value} in this score.`);
      if(b<a)throw new Error('The last bar is before the first.');if(b-a>15)throw new Error('Choose 16 bars or fewer.');
      const st=sel();if(!st.length)throw new Error('Choose at least one stave.');if(st.length>8)throw new Error('Choose 8 staves or fewer.');
      ex=M.excerpt(doc,{staves:st,from:a,to:b});if(ex.length>880000)throw new Error('That excerpt is too big to store. Choose fewer bars or staves.');
      fig=M.normalise(Object.assign(M.extract(ex),{src:{fmt:'mei',data:ex},from:`${inf.title||file.name.replace(/\.[^.]+$/,'')} · b. ${labels[a-1]}–${labels[b-1]}`}));
      $('mxErr').textContent='';
      const sum=M.scoreSummary(fig);
      $('mxSum').innerHTML=`<p><b>Checked automatically:</b> ${sum.auto} notes, chords and rests (first voice of each stave).</p>${(fig.extras||[]).length?`<p><b>Not checked by the app</b> (listed after Check as a reminder, not counted; untick anything you don’t need to write):</p><ul class="fx-list">${fig.extras.map((it,i)=>`<li><label><input type="checkbox" data-mx="${i}" checked> <span>${h(staveName(fig,it.s))}${h(it.text)}</span></label></li>`).join('')}</ul>`:'<p><b>Not checked:</b> nothing.</p>'}`;
      await MusicVrv.show($('mxPrev'),fig,{label:'Preview of the excerpt'});
      if(my===gen)$('mxOk').disabled=false;
    }catch(e){if(my!==gen)return;fig=null;$('mxErr').textContent=e.message;$('mxPrev').innerHTML='';$('mxSum').innerHTML=''}
  };
  // re-preview only when the choice really changed (a number field also fires "change" when it loses focus)
  let lastKey='';const keyNow=()=>sel().join(',')+'|'+$('mxFrom').value+'|'+$('mxTo').value;
  const later=()=>{if(keyNow()===lastKey)return;clearTimeout(tm);gen++;$("mxOk").disabled=true;tm=setTimeout(preview,300)}; // gen++: a preview still running for the old choice can't turn Import back on
  $('mxBody').addEventListener('change',e=>{if(e.target.matches('[data-mx]'))return;later()});
  $('mxBody').addEventListener('input',e=>{if(e.target.type==='number')later()});
  $('mxOk').onclick=()=>{if(!fig)return;const keep=[...dlg.querySelectorAll('[data-mx]')];if(keep.length)fig.extras=fig.extras.filter((_,i)=>keep[i]&&keep[i].checked);close();done(fig)};
  preview();setTimeout(()=>$('mxFrom').focus(),50);
}};
// the simple import (no engraver): parts and bars into the plain figure model (js/music/musicxml.js)
function oldImport(text,file,done,why){
  let score;
  try{score=M.readScore(text)}catch(e){notice(e.message||'Couldn’t read that file.','Import MusicXML');return}
  if(!score.parts.length||!score.measures){notice('No music found in that file.','Import MusicXML');return}
  const dlg=$('mxModal');
  dlg.innerHTML=`<div class="sheet mxsheet" role="dialog" aria-labelledby="mxH"><div class="sheet-head"><h2 id="mxH">Import MusicXML</h2><span class="spacer"></span><button class="btn" id="mxCancel">Cancel</button><button class="btn primary" id="mxOk">Import</button></div>
<p class="uphelp">${why?h(why)+' ':''}${h(score.title||file.name)} · ${score.measures} bars. Choose the parts and bars for this figure (bars count 1, 2, 3… from the start of the file).</p>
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
  dlg.onchange=preview;dlg.oninput=e=>{if(e.target.type==='number')preview()};
  const close=()=>{dlg.hidden=true};
  $('mxCancel').onclick=close;$('mxOk').onclick=()=>{if(!fig)return;close();done(fig)};
  dlg.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  preview();setTimeout(()=>$('mxOk').focus(),50);
}

/* ---------- boot: chip editors for the upload and edit boxes ---------- */
for(const id of ['upText','mgText']){const el=$(id);if(el){chipEditor(el);addFigBar(el)}}

self.MusicApp={busy:()=>!!(R&&((R.pad&&R.pad.hasInk())||(R.ed&&!M.isEmpty(R.ed.fig))||document.querySelector('#frecDone'))),getFig,putFig,numbers,labelOf,html,plain,renderTask,leaveTask,check,openFigure,viewFigure,get figs(){return FIGS},set figs(v){FIGS={};for(const[k,f]of Object.entries(v||{})){const c=M.normalise(Object.assign({},f,{id:k}));if(c)FIGS[k]=c}lsTry('figs',FIGS)},reload:loadFigs,_R:()=>R,_learn:{buildSteps,subFig,chunksOf,learnPrefs,setLearnPrefs},insertFigure,serialise};
})();
