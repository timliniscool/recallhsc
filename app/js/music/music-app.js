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
  if(!x.length)return'<p><b>Self-marked:</b> nothing — everything in this figure is checked automatically.</p>';
  return`<p><b>Self-marked after Check</b> (you tick what you wrote; it counts in the score). Untick anything you don't need to write:</p>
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
  R={task,fig,mode,hint,label};
  const ctx=contextText(task);
  promptEl.innerHTML=`<div class="frec" id="frec">
<div class="frec-h"><b class="frec-n">${h(label)}</b><span class="frec-cue">${ctx?`…${h(ctx)}`:''}</span><span class="spacer"></span>
<div class="seg frec-mode" role="radiogroup" aria-label="Answer by"><button type="button" role="radio" data-mode="write">✎ Write</button><button type="button" role="radio" data-mode="tap">Tap notes</button><button type="button" role="radio" data-mode="self">Self-check</button></div></div>
<div class="frec-opts"><span class="frec-l">Given:</span><div class="seg frec-hint" role="radiogroup" aria-label="What's given">${Object.entries(HINTS).map(([k,v])=>`<button type="button" role="radio" data-hint="${k}">${v}</button>`).join('')}</div></div>
<div class="frec-area" id="frecArea"></div></div>`;
  $('frecFoot').innerHTML='';
  promptEl.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('on',on);b.setAttribute('aria-checked',on);if(b.dataset.mode!=='self'&&!checkable(fig))b.disabled=true});
  promptEl.querySelectorAll('[data-hint]').forEach(b=>{const on=b.dataset.hint===hint;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  promptEl.querySelector('.frec-mode').onclick=e=>{const b=e.target.closest('[data-mode]');if(!b||b.disabled||b.dataset.mode===R.mode)return;R.mode=b.dataset.mode;lsTry('figMode',R.mode);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-hint').onclick=e=>{const b=e.target.closest('[data-hint]');if(!b)return;setHintFor(fig.id,b.dataset.hint);renderTask(task,promptEl)};
  promptEl.querySelector('.frec-opts').hidden=mode!=='write';
  const area=$('frecArea'),nx=(fig.extras||[]).length,xnote=nx?` After checking, you tick off ${nx} thing${nx>1?'s':''} the app can’t check (like ${h((t=>t[0].toLowerCase()+t.slice(1))(fig.extras[0].text.replace(/\s*\(b\..*\)$/,'')).slice(0,60))}).`:'';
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
  if(R.mode!=='tap'){const am=M.attemptMarks(R.fig,got);ink=R.pad.snapshot(R.read.overlay.map(o=>Object.assign({},o,{status:am[o.s+':'+o.b+':'+o.i]||'extra'})))}
  showResult(res,got,ink);
}
/* the score: auto-marked events + self-marked items, all counted (an unticked item counts as not written) */
function combined(res,ticked,nx){
  const auto=res?res.counts.ok+.5*(res.counts.pitch+res.counts.rhythm):0,den=(res?res.n+.5*res.counts.extra:0)+nx;
  return den?Math.max(0,Math.round(100*(auto+ticked)/den)):0;
}
function showResult(res,got,ink){
  const area=$('frecArea');if(!area)return;
  const w=Math.max(300,area.clientWidth-10),x=R.fig.extras||[];
  const c=res.counts,bits=[c.pitch&&`<span class="fk pitch">${c.pitch} wrong pitch</span>`,c.rhythm&&`<span class="fk rhythm">${c.rhythm} wrong rhythm</span>`,c.wrong&&`<span class="fk pitch">${c.wrong} wrong pitch and rhythm</span>`,c.missing&&`<span class="fk missing">${c.missing} missing</span>`,c.extra&&`<span class="fk extra">${c.extra} extra</span>`].filter(Boolean).join('');
  const expr=res.expr.n?`<span class="fk soft">Dynamics &amp; articulation: ${res.expr.ok}/${res.expr.n}</span>`:'';
  const readNote=R.read&&R.read.notes&&R.read.notes.length?`<p class="frec-readnote">${R.read.notes.map(h).join(' ')}</p>`:'';
  const pct0=x.length?combined(res,0,x.length):res.pct;
  area.innerHTML=`<div class="frec-res"><div class="frec-sum"><b class="${pct0>=80?'ok':'bad'}" id="frecPct">${pct0}%</b> <span>${c.ok} of ${res.n} right</span>${bits}${expr}${x.length?`<span class="fk soft" id="frecSelfSum">Self-marked: 0 of ${x.length}</span>`:''}</div>
${x.length?selfList(x,'Also in the figure — the app can’t check these. Tick each one you wrote correctly:'):''}
<div class="frec-cmp stack"><figure><figcaption>Correct</figcaption><div class="frec-vrv" id="frecRight"></div></figure><figure><figcaption>${ink?'Your writing':'Your answer'}</figcaption>${ink?ink:'<div class="frec-vrv" id="frecMine"></div>'}</figure></div>${readNote}</div>`;
  MusicVrv.show($('frecRight'),R.fig,{width:w,marks:res.marks,exprMarks:res.exprMarks,label:'Correct figure with your mistakes marked'});
  if(!ink)MusicVrv.show($('frecMine'),M.normalise(Object.assign({},got,{id:R.fig.id,src:null,extras:null})),{width:w,label:'Your answer'});
  document.querySelector('.frec-opts')&&(document.querySelector('.frec-opts').hidden=true);
  if(!x.length){$('frecFoot').innerHTML='';if(self.figDone)figDone({pct:res.pct,pass:res.pass,res});return}
  bindSelf(x,ticked=>combined(res,ticked,x.length),{res});
}
// self-check mode: reveal, then tick bar by bar (and the extras)
function selfReveal(){
  const area=$('frecArea'),f=R.fig,w=Math.max(300,area.clientWidth-10),x=f.extras||[];
  const items=[];if(checkable(f))for(let b=0;b<f.bars;b++)items.push({text:`Bar ${b+1}: every note, rest and rhythm right`+(f.staves.length>1?' (all staves)':'')});
  const all=items.concat(x);
  area.innerHTML=`<div class="frec-res"><div class="frec-sum"><b class="bad" id="frecPct">0%</b> <span id="frecSelfSum">Self-marked: 0 of ${all.length}</span></div>
${selfList(all,'Compare with what you wrote. Tick each thing you got right:')}
<div class="frec-cmp stack"><figure><figcaption>Correct</figcaption><div class="frec-vrv" id="frecRight"></div></figure></div></div>`;
  MusicVrv.show($('frecRight'),f,{width:w,label:'Correct figure'});
  document.querySelector('.frec-opts')&&(document.querySelector('.frec-opts').hidden=true);
  bindSelf(all,t=>all.length?Math.round(100*t/all.length):0,{self:true});
}
function selfList(x,head){
  return`<div class="frec-x"><p class="frec-xh">${h(head)}</p><ul>${x.map((it,i)=>`<li><label><input type="checkbox" data-sx="${i}"> <span>${h(staveName(R.fig,it.s==null?-1:it.s))}${h(it.text)}</span></label></li>`).join('')}</ul></div>`;
}
function bindSelf(x,pctOf,o){
  const boxes=[...document.querySelectorAll('[data-sx]')],upd=()=>{const t=boxes.filter(b=>b.checked).length,p=pctOf(t);const el=$('frecPct');if(el){el.textContent=p+'%';el.className=p>=80?'ok':'bad'}const s=$('frecSelfSum');if(s)s.textContent=`Self-marked: ${t} of ${x.length}`;return p};
  boxes.forEach(b=>b.addEventListener('change',upd));
  // highlight an extra in the engraving while its line is hovered or focused
  boxes.forEach(b=>{const it=x[+b.dataset.sx];if(!it||!it.ids||!it.ids.length)return;const li=b.closest('li');const on=v=>{const el=$('frecRight');if(!el)return;let st=el.querySelector('style.hl');if(!st){st=document.createElement('style');st.className='hl';el.prepend(st)}st.textContent=v?it.ids.filter(i=>/^[A-Za-z0-9_.-]+$/.test(i)).map(i=>`#frecRight [id="${i}"]{color:#2563eb}`).join(''):''};
    li.addEventListener('mouseenter',()=>on(true));li.addEventListener('mouseleave',()=>on(false));b.addEventListener('focus',()=>on(true));b.addEventListener('blur',()=>on(false))});
  $('frecFoot').innerHTML=`<span class="frec-note">Self-marked items count in the score: tick only what you really wrote.</span><span class="spacer"></span><button class="btn primary" id="frecDone">Done marking</button>`;
  $('frecDone').onclick=()=>{const p=upd();boxes.forEach(b=>b.disabled=true);$('frecFoot').innerHTML='';
    if(self.figDone)figDone({pct:p,pass:p>=80,res:o.res||null,self:boxes.filter(b=>b.checked).length,selfN:x.length})};
}
function leaveTask(){document.body.classList.remove('figtask');if($('frecFoot'))$('frecFoot').innerHTML='';if(R&&R.ed)R.ed.destroy();if(R&&R.pad&&R.pad.destroy)R.pad.destroy();R=null}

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
      $('mxSum').innerHTML=`<p><b>Checked automatically:</b> ${sum.auto} notes, chords and rests (first voice of each stave).</p>${(fig.extras||[]).length?`<p><b>Self-marked after Check</b> (untick anything you don’t need to write):</p><ul class="fx-list">${fig.extras.map((it,i)=>`<li><label><input type="checkbox" data-mx="${i}" checked> <span>${h(staveName(fig,it.s))}${h(it.text)}</span></label></li>`).join('')}</ul>`:'<p><b>Self-marked:</b> nothing.</p>'}`;
      await MusicVrv.show($('mxPrev'),fig,{label:'Preview of the excerpt'});
      if(my===gen)$('mxOk').disabled=false;
    }catch(e){if(my!==gen)return;fig=null;$('mxErr').textContent=e.message;$('mxPrev').innerHTML='';$('mxSum').innerHTML=''}
  };
  // re-preview only when the choice really changed (a number field also fires "change" when it loses focus)
  let lastKey='';const keyNow=()=>sel().join(',')+'|'+$('mxFrom').value+'|'+$('mxTo').value;
  const later=()=>{if(keyNow()===lastKey)return;clearTimeout(tm);$("mxOk").disabled=true;tm=setTimeout(preview,300)};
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

self.MusicApp={busy:()=>!!(R&&((R.pad&&R.pad.hasInk())||(R.ed&&!M.isEmpty(R.ed.fig))||document.querySelector('#frecDone'))),getFig,putFig,numbers,labelOf,html,plain,renderTask,leaveTask,check,openFigure,viewFigure,get figs(){return FIGS},set figs(v){FIGS={};for(const[k,f]of Object.entries(v||{})){const c=M.normalise(Object.assign({},f,{id:k}));if(c)FIGS[k]=c}lsTry('figs',FIGS)},reload:loadFigs,_R:()=>R,insertFigure,serialise};
})();
