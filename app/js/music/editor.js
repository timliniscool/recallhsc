/* RecallHSC Music · tap-entry notation editor (Apple Pencil, finger, mouse, keyboard).
   createEditor(host, {fig, mode:'edit'|'answer', onChange(fig), sp, maxW})
     edit    making or changing a figure: staves, clefs, key, time and bars can be set, and MusicXML imported
     answer  recalling a figure by tapping: the staves are fixed (given), only notes are entered
   Entering notes: pick a duration, then tap a stave on a line or space. The note goes into the next free beat of that
   bar (a pale ghost shows where and at what pitch while the pencil hovers or the finger is down). Tap above or below a
   note to add to its chord; tap a note to select it, then change its duration, accidental, pitch (↑ ↓), tie or
   expression, or delete it. Fingers and palms are ignored on the score once an Apple Pencil has been used.
   Desktop keys: A–G note · 1–6 duration (semibreve…demisemiquaver) · . or 7 dot · R rest · ↑↓ pitch · ←→ select
   · + - = sharp/flat/natural · T tie · Backspace delete · Ctrl+Z / Ctrl+Y undo/redo. */
(function(M){
'use strict';
const {render,ticks,barTicks,usedTicks,pitchAt,barStateBefore,posOf,fromDn,CLEFS,dn,clone,normalise,DUR_NAME,eventLabel,KEY_NAMES,PRESETS,HEADW,DYNS}=M;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const DUR_BTNS=[['w','𝅝','Semibreve','1'],['h','𝅗𝅥','Minim','2'],['q','♩','Crotchet','3'],['8','♪','Quaver','4'],['16','𝅘𝅥𝅯','Semiquaver','5'],['32','𝅘𝅥𝅰','Demisemiquaver','6']];
// small SVG icons for the duration buttons (system fonts draw the musical symbols very unevenly)
const ICO={
  w:'<ellipse cx="12" cy="14" rx="6" ry="4" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  h:'<ellipse cx="10" cy="17" rx="5" ry="3.4" transform="rotate(-22 10 17)" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14.6 16V3" stroke="currentColor" stroke-width="1.6"/>',
  q:'<ellipse cx="10" cy="17" rx="5" ry="3.4" transform="rotate(-22 10 17)" fill="currentColor"/><path d="M14.6 16V3" stroke="currentColor" stroke-width="1.6"/>',
  '8':'<ellipse cx="9" cy="17" rx="5" ry="3.4" transform="rotate(-22 9 17)" fill="currentColor"/><path d="M13.6 16V3" stroke="currentColor" stroke-width="1.6"/><path d="M13.6 3c.4 3 5 4 4 9 -.5-3-2-4-4-4.5z" fill="currentColor"/>',
  '16':'<ellipse cx="9" cy="18" rx="5" ry="3.4" transform="rotate(-22 9 18)" fill="currentColor"/><path d="M13.6 17V2" stroke="currentColor" stroke-width="1.6"/><path d="M13.6 2c.4 3 5 4 4 8 -.5-3-2-3.5-4-4z M13.6 7c.4 3 5 4 4 8 -.5-3-2-3.5-4-4z" fill="currentColor"/>',
  '32':'<ellipse cx="9" cy="19" rx="5" ry="3.4" transform="rotate(-22 9 19)" fill="currentColor"/><path d="M13.6 18V1" stroke="currentColor" stroke-width="1.6"/><path d="M13.6 1c.4 3 5 4 4 7 -.5-2.5-2-3-4-3.5z M13.6 5.5c.4 3 5 4 4 7 -.5-2.5-2-3-4-3.5z M13.6 10c.4 3 5 4 4 7 -.5-2.5-2-3-4-3.5z" fill="currentColor"/>',
  rest:'<path d="M9 3l5 6-4 4 5 6c-3-1-5 0-3 3-4-2-4-5 0-5l-5-5 4-4z" fill="currentColor"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${ICO[k]}</svg>`;

function createEditor(host,opts){
  opts=opts||{};
  const mode=opts.mode||'edit';
  let fig=normalise(opts.fig||M.newFigure());
  const st={sel:null,cur:{s:0,b:0},dur:'q',dots:0,acc:null,hist:[],fut:[],ghost:null,penAt:0,L:null};
  const root=document.createElement('div');root.className='med'+(mode==='answer'?' answer':'');
  root.innerHTML=`
${mode==='edit'?`<details class="med-setup" ${M.isEmpty(fig)?'open':''}><summary>Staves, clefs, key &amp; time</summary><div class="med-setup-b"></div></details>`:''}
<div class="med-bar" role="toolbar" aria-label="Notes">
  <div class="med-grp" data-g="dur">${DUR_BTNS.map(([d,,n,k])=>`<button type="button" class="mb dur" data-dur="${d}" aria-label="${n}" title="${n} (${k})">${icon(d)}</button>`).join('')}
  <button type="button" class="mb" data-act="dot" aria-label="Dot" title="Dotted (.)"><span class="mdot">•</span></button></div>
  <div class="med-grp"><button type="button" class="mb" data-act="rest" aria-label="Rest" title="Rest (R)">${icon('rest')}</button>
  <button type="button" class="mb t" data-acc="1" aria-label="Sharp" title="Sharp (+)">♯</button><button type="button" class="mb t" data-acc="-1" aria-label="Flat" title="Flat (-)">♭</button><button type="button" class="mb t" data-acc="0" aria-label="Natural" title="Natural (=)">♮</button>
  <button type="button" class="mb t sm" data-act="tie" aria-label="Tie to the next note" title="Tie (T)">⁀</button></div>
  <div class="med-grp"><button type="button" class="mb t" data-act="up" aria-label="Pitch up" title="Up a step (↑)">↑</button><button type="button" class="mb t" data-act="down" aria-label="Pitch down" title="Down a step (↓)">↓</button>
  <button type="button" class="mb t" data-act="prev" aria-label="Previous note" title="Previous (←)">←</button><button type="button" class="mb t" data-act="next" aria-label="Next note" title="Next (→)">→</button>
  <button type="button" class="mb t" data-act="del" aria-label="Delete" title="Delete (Backspace)">⌫</button>
  <button type="button" class="mb t" data-act="undo" aria-label="Undo" title="Undo (Ctrl+Z)">↶</button><button type="button" class="mb t" data-act="redo" aria-label="Redo" title="Redo (Ctrl+Y)">↷</button></div>
  <div class="med-grp med-expr"><select class="msel" data-act="dyn" aria-label="Dynamic under the selected note"><option value="">dyn.</option>${DYNS.map(d=>`<option>${d}</option>`).join('')}</select>
  <select class="msel" data-act="art" aria-label="Articulation on the selected note"><option value="">art.</option><option value="accent">&gt; accent</option><option value="staccato">· staccato</option><option value="tenuto">– tenuto</option><option value="marcato">^ marcato</option></select>
  <select class="msel" data-act="hp" aria-label="Hairpin from the selected note"><option value="">hairpin</option><option value="&lt;">&lt; cresc.</option><option value="&gt;">&gt; dim.</option><option value="end">end here</option></select></div>
</div>
<div class="med-score" tabindex="0" aria-label="Score. Tap a stave to add a note at that pitch; use the keyboard: letters A to G add notes, arrows move."></div>
<div class="med-status" role="status" aria-live="polite"></div>`;
  host.appendChild(root);
  const score=root.querySelector('.med-score'),status=root.querySelector('.med-status');
  const say=t=>{status.textContent=t||''};
  // bar length in ticks; a "loose" figure (tuplets: the student enters the plain note values) never fills up
  const BTof=b=>fig.loose?1e9:M.barTicksAt(fig,b);

  /* ---------- history ---------- */
  const snap=()=>{st.hist.push(JSON.stringify(fig));if(st.hist.length>200)st.hist.shift();st.fut=[]};
  const changed=()=>{paint();opts.onChange&&opts.onChange(fig)};
  function undo(){if(!st.hist.length)return;st.fut.push(JSON.stringify(fig));fig=JSON.parse(st.hist.pop());st.sel=null;changed();say('Undone')}
  function redo(){if(!st.fut.length)return;st.hist.push(JSON.stringify(fig));fig=JSON.parse(st.fut.pop());st.sel=null;changed();say('Redone')}

  /* ---------- drawing ---------- */
  // staff-space size: big enough to tap a line or space (11–16 px), and the whole figure on one line when it fits
  const SP=w=>{if(opts.sp)return opts.sp;const nat=M.layout(fig,{openSlots:true,minBarW:mode==='answer'?18:16}).W;return Math.max(11,Math.min(innerWidth<600?13:16,w/nat))};
  function paint(){
    const w=Math.max(280,(score.clientWidth||host.clientWidth||800)-8);
    const sel=st.sel?st.sel.s+':'+st.sel.b+':'+st.sel.i:null;
    const r=render(fig,{sp:SP(w),maxW:w,fixed:true,openSlots:true,loose:!!fig.loose,minBarW:mode==='answer'?18:16,sel,ghost:st.ghost,label:'Figure being edited'});
    score.innerHTML=r.svg;st.L=r.L;
    root.querySelectorAll('.dur').forEach(b=>b.classList.toggle('on',b.dataset.dur===currentDur().dur));
    root.querySelector('[data-act=dot]').classList.toggle('on',!!currentDur().dots);
    root.querySelectorAll('[data-acc]').forEach(b=>b.classList.toggle('on',st.acc!=null&&+b.dataset.acc===st.acc));
    const ev=selEvent();
    for(const k of ['dyn','art','hp']){const s=root.querySelector(`[data-act=${k}]`);s.disabled=!ev;s.value=ev?(k==='hp'?(ev.hp||(ev.hpEnd?'end':'')):ev[k]||''):''}
    if(mode==='edit')paintSetup();
  }
  function currentDur(){const e=selEvent();return e?{dur:e.dur,dots:e.dots|0}:{dur:st.dur,dots:st.dots}}
  function selEvent(){const s=st.sel;return s&&fig.staves[s.s]&&fig.staves[s.s].bars[s.b]&&fig.staves[s.s].bars[s.b][s.i]||null}

  /* ---------- hit testing: pointer -> stave, bar, staff position, event ---------- */
  function hit(ev){
    const L=st.L;if(!L)return null;const svg=score.querySelector('svg');if(!svg)return null;
    const r=svg.getBoundingClientRect(),u=L.W/r.width,x=(ev.clientX-r.left)*u,y=(ev.clientY-r.top)*u;
    let best=null;
    L.systems.forEach((sy,si)=>sy.staves.forEach((sv,s)=>{const d=y<sv.top?sv.top-y:y>sv.top+4?y-(sv.top+4):0;if(!best||d<best.d)best={d,sy,si,s,top:sv.top}}));
    if(!best||best.d>4.5)return null;
    const bar=best.sy.bars.find(b=>x>=b.x0&&x<b.x1);if(!bar)return null;
    const pos=Math.round((best.top+4-y)*2),s=best.s,b=bar.b;
    // an existing event under the pointer (within its head area)
    let near=null;for(const e of L.events)if(e.s===s&&e.b===b){const dx=x-(e.x+HEADW/2);if(Math.abs(dx)<1.3&&(!near||Math.abs(dx)<near.dx))near={dx:Math.abs(dx),i:e.i,x:e.x,t:e.t}}
    const bt=fig.staves[s].bars[b],used=usedTicks(bt),slot=bar.slots.find(z=>z.t===used);
    return{s,b,pos:Math.max(-14,Math.min(22,pos)),near,used,slotX:slot?slot.x:null,x};
  }
  function ghostFor(h){
    if(!h)return null;const bar=fig.staves[h.s].bars[h.b],cd=currentDur();
    if(h.near){const e=bar[h.near.i];return{s:h.s,b:h.b,t:h.near.t,x:h.near.x,pos:h.pos,dur:e.rest?cd.dur:e.dur,acc:st.acc}}
    if(h.used>=BTof(h.b)||h.slotX==null)return null;
    return{s:h.s,b:h.b,t:h.used,x:h.slotX,pos:h.pos,dur:st.dur,acc:st.acc};
  }

  /* ---------- edits ---------- */
  function noteAt(s,b,pos,i){
    const bar=fig.staves[s].bars[b],clef=M.clefAt(fig,s,b,i==null?bar.length-1:i);
    const p=pitchAt(pos,clef,fig.key,barStateBefore(bar,i==null?bar.length:i));
    if(st.acc!=null){p.alter=st.acc;st.acc=null}
    return{step:p.step,alter:p.alter,oct:p.oct,tie:false};
  }
  function place(h){
    const bar=fig.staves[h.s].bars[h.b];st.cur={s:h.s,b:h.b};
    if(h.near){
      const e=bar[h.near.i],n=noteAt(h.s,h.b,h.pos,h.near.i);
      if(e.rest){snap();delete e.rest;e.notes=[n];st.sel={s:h.s,b:h.b,i:h.near.i};changed();say('Rest replaced: '+eventLabel(e));return}
      const k=e.notes.findIndex(m=>m.step===n.step&&m.oct===n.oct);
      if(k>=0){st.sel={s:h.s,b:h.b,i:h.near.i,n:k};st.selNoteExplicit=e.notes.length>1;paint();say('Selected '+eventLabel(e));return}
      snap();e.notes.push(n);e.notes.sort((a,c)=>dn(a)-dn(c));st.sel={s:h.s,b:h.b,i:h.near.i,n:e.notes.indexOf(n)};changed();say('Chord: '+eventLabel(e));return;
    }
    add(h.s,h.b,{notes:[noteAt(h.s,h.b,h.pos)]});
  }
  function add(s,b,body){
    const bar=fig.staves[s].bars[b],BT=BTof(b),e=Object.assign({dur:st.dur,dots:st.dots},body),need=ticks(e),free=BT-usedTicks(bar);
    if(bar.length>=64){say(`Bar ${b+1} is full.`);flash();return}
    if(need>free){
      if(free<=0){
        // bar full: carry on in the next bar of this stave
        if(b+1<fig.bars&&!body.rest&&usedTicks(fig.staves[s].bars[b+1])===0){return add(s,b+1,body)}
        say(`Bar ${b+1} is full.`);flash();return}
      const fit=M.durOfTicks(free);say(`Only ${fit?(fit.dots?'a dotted ':'a ')+DUR_NAME[fit.dur]:'a little'} left in bar ${b+1}.`);flash();return;
    }
    snap();bar.push(e);st.sel={s,b,i:bar.length-1,n:0};st.cur={s,b};st.selNoteExplicit=false;
    // the bar is now full: the next note goes into the next bar
    if(usedTicks(bar)>=BT&&b+1<fig.bars)st.cur={s,b:b+1};
    changed();say('Added '+eventLabel(e)+` · bar ${b+1}`);
  }
  function flash(){score.classList.remove('nope');void score.offsetWidth;score.classList.add('nope')}
  function setDur(d,dots){
    const e=selEvent();
    if(e){const bar=fig.staves[st.sel.s].bars[st.sel.b],old={dur:e.dur,dots:e.dots};const nd={dur:d,dots:dots==null?e.dots|0:dots};
      if(usedTicks(bar)-ticks(e)+ticks(nd)>BTof(st.sel.b)){say('That doesn’t fit in the bar.');flash();return}
      snap();Object.assign(e,nd);changed();say('Now '+eventLabel(e));st.dur=d;st.dots=nd.dots;void old;return}
    st.dur=d;if(dots!=null)st.dots=dots;paint();say(DUR_NAME[d]+(st.dots?' (dotted)':''));
  }
  function setAcc(a){
    const e=selEvent();
    if(e&&e.notes){const n=e.notes[st.sel.n||0]||e.notes[e.notes.length-1];snap();n.alter=n.alter===a&&a!==0?0:a;changed();say(eventLabel(e));return}
    st.acc=st.acc===a?null:a;paint();say(st.acc==null?'':['Flat','Natural','Sharp'][st.acc+1]+' for the next note');
  }
  function move(d){
    const s=st.sel?st.sel.s:st.cur.s,flat=[];fig.staves[s].bars.forEach((bar,b)=>bar.forEach((_,i)=>flat.push({b,i})));
    if(!flat.length)return;let k=st.sel?flat.findIndex(z=>z.b===st.sel.b&&z.i===st.sel.i):d>0?-1:flat.length;
    k=Math.max(0,Math.min(flat.length-1,k+d));st.sel={s,b:flat[k].b,i:flat[k].i,n:0};paint();const e=selEvent();say(`Bar ${flat[k].b+1}: `+eventLabel(e));
  }
  function step(d){
    const e=selEvent();if(!e||!e.notes)return;const n=e.notes[st.sel.n||0];snap();
    const p=fromDn(dn(n)+d);n.step=p.step;n.oct=p.oct;n.alter=M.keyMap(fig.key)[p.step]||0;e.notes.sort((a,c)=>dn(a)-dn(c));st.sel.n=e.notes.indexOf(n);changed();say(eventLabel(e));
  }
  function del(){
    let e=selEvent();
    if(!e){const bar=fig.staves[st.cur.s].bars[st.cur.b];if(!bar.length)return;st.sel={s:st.cur.s,b:st.cur.b,i:bar.length-1}}
    const bar=fig.staves[st.sel.s].bars[st.sel.b];snap();
    e=bar[st.sel.i];
    if(e.notes&&e.notes.length>1&&st.sel.n!=null&&st.sel.n<e.notes.length&&st.selNoteExplicit){e.notes.splice(st.sel.n,1)}
    else bar.splice(st.sel.i,1);
    st.cur={s:st.sel.s,b:st.sel.b};st.sel=bar.length?{s:st.cur.s,b:st.cur.b,i:Math.min(st.sel.i,bar.length-1),n:0}:null;changed();say('Deleted');
  }
  function tie(){const e=selEvent();if(!e||!e.notes)return;snap();const on=!e.notes.every(n=>n.tie);e.notes.forEach(n=>n.tie=on);changed();say(on?'Tied to the next note':'Tie removed')}
  function rest(){const e=selEvent();if(e&&!e.rest&&st.restReplace){snap();delete e.notes;e.rest=true;changed();return}add(st.cur.s,st.cur.b,{rest:true})}
  function letter(L){
    const s=st.cur.s,clef=fig.staves[s].clef;
    // nearest octave to the last note on this stave (or the middle of the stave)
    let ref=(CLEFS[clef].bottom+4);for(const bar of fig.staves[s].bars)for(const e of bar)if(e.notes)ref=dn(e.notes[e.notes.length-1]);
    let best=null;for(let o=0;o<9;o++){const d=o*7+M.STEPS.indexOf(L);if(best==null||Math.abs(d-ref)<Math.abs(best-ref))best=d}
    add(s,st.cur.b,{notes:[noteAt(s,st.cur.b,best-CLEFS[clef].bottom)]});
  }
  function expr(k,v){
    const e=selEvent();if(!e)return;snap();
    if(k==='hp'){delete e.hp;delete e.hpEnd;if(v==='end')e.hpEnd=true;else if(v)e.hp=v}else{if(v)e[k]=v;else delete e[k]}
    changed();
  }

  /* ---------- input ---------- */
  root.querySelector('.med-bar').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.dur){setDur(b.dataset.dur);return}
    if(b.dataset.acc!=null){setAcc(+b.dataset.acc);return}
    ({dot:()=>{const c=currentDur();setDur(c.dur,c.dots?0:1)},rest,tie,up:()=>step(1),down:()=>step(-1),prev:()=>move(-1),next:()=>move(1),del,undo,redo})[b.dataset.act]?.();
  });
  root.querySelector('.med-bar').addEventListener('change',e=>{const s=e.target.closest('select');if(s)expr(s.dataset.act,s.value)});
  let down=null,raf=0;
  const penActive=()=>Date.now()-st.penAt<1500||st.penSeen;
  score.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'){st.penAt=Date.now();st.penSeen=true;score.classList.add('pen')}
    else if(e.pointerType==='touch'&&penActive())return; // palm rejection: once a pencil is in use, fingers don't place notes
    down={x:e.clientX,y:e.clientY,id:e.pointerId,type:e.pointerType};
    if(e.pointerType!=='touch'){e.preventDefault();try{score.setPointerCapture(e.pointerId)}catch(_){}}
    hover(e);
  });
  function hover(e){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const g=ghostFor(hit(e));if(JSON.stringify(g)!==JSON.stringify(st.ghost)){st.ghost=g;paint()}})}
  score.addEventListener('pointermove',e=>{if(e.pointerType==='touch'&&(!down||penActive()))return;if(e.pointerType==='pen')st.penAt=Date.now();if(down&&down.type==='touch'&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>12){down=null;st.ghost=null;paint();return}hover(e)});
  score.addEventListener('pointerleave',()=>{if(st.ghost){st.ghost=null;paint()}});
  score.addEventListener('pointercancel',()=>{down=null;if(st.ghost){st.ghost=null;paint()}});
  score.addEventListener('pointerup',e=>{
    if(!down||down.id!==e.pointerId)return;const d=down;down=null;
    if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>(d.type==='touch'?12:30)){st.ghost=null;paint();return}
    const h=hit(e);
    if(!h){st.sel=null;st.ghost=null;paint();return}
    // a tap on an existing notehead: select it (a second tap on a selected note at the same pitch keeps it selected)
    st.ghost=e.pointerType==='mouse'?st.ghost:null;place(h);
  });
  score.addEventListener('keydown',e=>{
    if(e.target.closest('input,select,textarea'))return;
    const k=e.key,ctl=e.ctrlKey||e.metaKey;let done=true;
    if(ctl&&(k==='z'||k==='Z')){e.shiftKey?redo():undo()}
    else if(ctl&&(k==='y'||k==='Y'))redo();
    else if(ctl||e.altKey)done=false;
    else if(/^[a-gA-G]$/.test(k))letter(k.toUpperCase());
    else if(/^[1-6]$/.test(k))setDur(['w','h','q','8','16','32'][+k-1]);
    else if(k==='.'||k==='7'){const c=currentDur();setDur(c.dur,c.dots?0:1)}
    else if(k==='r'||k==='R')rest();
    else if(k==='ArrowUp')step(e.shiftKey?7:1);
    else if(k==='ArrowDown')step(e.shiftKey?-7:-1);
    else if(k==='ArrowLeft')move(-1);
    else if(k==='ArrowRight')move(1);
    else if(k==='+'||k==='#')setAcc(1);
    else if(k==='-'||k==='_')setAcc(-1);
    else if(k==='=')setAcc(0);
    else if(k==='t'||k==='T')tie();
    else if(k==='Backspace'||k==='Delete')del();
    else if(k==='Escape'&&st.sel){st.sel=null;paint()}
    else done=false;
    if(done){e.preventDefault();e.stopPropagation()}
  });

  /* ---------- setup (edit mode) ---------- */
  function paintSetup(){
    const box=root.querySelector('.med-setup-b');if(!box||box.contains(document.activeElement))return;
    const clefOpts=c=>Object.keys(CLEFS).map(k=>`<option value="${k}"${k===c?' selected':''}>${CLEFS[k].label}</option>`).join('');
    box.innerHTML=`<div class="mset-row"><label>Preset <select data-set="preset"><option value="">Choose…</option>${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('')}</select></label>
<label>Key <select data-set="key">${Object.entries(KEY_NAMES).sort((a,b)=>a[0]-b[0]).map(([k,n])=>`<option value="${k}"${+k===fig.key?' selected':''}>${n}</option>`).join('')}</select></label>
<label>Time <select data-set="tnum">${Array.from({length:12},(_,i)=>`<option${i+1===fig.time[0]?' selected':''}>${i+1}</option>`).join('')}</select> / <select data-set="tden">${[2,4,8,16].map(d=>`<option${d===fig.time[1]?' selected':''}>${d}</option>`).join('')}</select></label>
<label>Bars <select data-set="bars">${Array.from({length:12},(_,i)=>`<option${i+1===fig.bars?' selected':''}>${i+1}</option>`).join('')}</select></label>
<label>Join <select data-set="group">${[['auto','Auto'],['bracket','Bracket'],['brace','Brace'],['none','None']].map(([v,n])=>`<option value="${v}"${v===fig.group?' selected':''}>${n}</option>`).join('')}</select></label></div>
<div class="mset-staves">${fig.staves.map((s,i)=>`<div class="mset-st" data-s="${i}"><span class="msn">${i+1}</span><input data-set="name" value="${esc(s.name)}" placeholder="Instrument (optional)" maxlength="30" aria-label="Stave ${i+1} instrument name"><select data-set="clef" aria-label="Stave ${i+1} clef">${clefOpts(s.clef)}</select>
<button type="button" class="mb t sm" data-set="upst" ${i?'':'disabled'} aria-label="Move stave ${i+1} up">↑</button><button type="button" class="mb t sm" data-set="rmst" ${fig.staves.length>1?'':'disabled'} aria-label="Remove stave ${i+1}">✕</button></div>`).join('')}
<button type="button" class="btn small" data-set="addst" ${fig.staves.length>=6?'disabled':''}>+ Add stave</button></div>`;
  }
  if(mode==='edit'){
    const box=root.querySelector('.med-setup-b');
    box.addEventListener('change',e=>{
      const t=e.target,k=t.dataset.set,row=t.closest('[data-s]'),i=row?+row.dataset.s:-1;snap();
      if(k==='preset'&&PRESETS[t.value]){const p=PRESETS[t.value];const keep=fig.staves.map(s=>s.bars);fig.staves=p.staves.map((s,j)=>({name:s.name,clef:s.clef,bars:keep[j]||[]}));fig.group=p.group||'auto'}
      else if(k==='key'){fig.key=+t.value;refit()}
      else if(k==='tnum')fig.time=[+t.value,fig.time[1]];
      else if(k==='tden')fig.time=[fig.time[0],+t.value];
      else if(k==='bars')fig.bars=+t.value;
      else if(k==='group')fig.group=t.value;
      else if(k==='name')fig.staves[i].name=t.value.slice(0,30);
      else if(k==='clef')fig.staves[i].clef=t.value;
      fig=normalise(fig);st.sel=null;st.cur={s:Math.min(st.cur.s,fig.staves.length-1),b:Math.min(st.cur.b,fig.bars-1)};
      t.blur();changed();
    });
    box.addEventListener('click',e=>{
      const t=e.target.closest('button');if(!t)return;const k=t.dataset.set,row=t.closest('[data-s]'),i=row?+row.dataset.s:-1;
      if(k==='addst'){snap();fig.staves.push({name:'',clef:'treble',bars:[]});}
      else if(k==='rmst'){snap();fig.staves.splice(i,1)}
      else if(k==='upst'&&i>0){snap();const a=fig.staves;[a[i-1],a[i]]=[a[i],a[i-1]]}
      else return;
      fig=normalise(fig);st.sel=null;st.cur={s:0,b:0};changed();
    });
  }
  // a new key signature changes which notes are implied: keep the written pitches, just respell nothing (pitches stay)
  function refit(){}

  addEventListener('resize',onResize);let rT=0;function onResize(){clearTimeout(rT);rT=setTimeout(paint,120)}
  paint();
  return{
    get fig(){return fig},
    set(f){fig=normalise(f);st.sel=null;st.hist=[];st.fut=[];paint()},
    replace(f){snap();fig=normalise(f);st.sel=null;changed()},
    paint,undo,redo,focus(){score.focus({preventScroll:true})},
    destroy(){removeEventListener('resize',onResize);root.remove()},
    _hit:hit,_place:place,_st:st,el:root,
  };
}
Object.assign(M,{createEditor});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
