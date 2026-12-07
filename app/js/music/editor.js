/* RecallHSC Music · note-entry editor, modelled on MuseScore's note input (Apple Pencil, finger, mouse, keyboard).
   createEditor(host, {fig, mode:'edit'|'answer', onChange(fig), sp})
     edit    making or changing a figure: staves, clefs, key, time and bars can be set
     answer  recalling a figure by tapping: the staves are fixed (given), only notes are entered
   How it works (as in MuseScore):
   * The input duration (and dot, triplet) stays selected until changed. A new duration clears the dot; the dot toggles.
   * Tap a line or space: a note of the input duration goes at the input caret of that bar (after its last note).
     A grey shadow note of exactly that duration shows where and at what pitch first (pencil/mouse hover, or while the
     finger is down: slide to adjust, lift to place). A note too long for the bar is split and tied over the barline.
   * Tap an existing note to select it (accent colour). With a note selected the duration, dot, accidental, tie, rest and
     arrow keys change that note; tap it again on another line to move it. Esc, or a tap in empty space, goes back to
     entering. Nothing earlier in the bar ever moves: shortening leaves a rest, deleting a note in the middle leaves a
     rest, a note entered on a rest replaces the rest.
   * Chord: the Chord button (or Alt+2…9 for an interval above, Alt+Shift below) adds notes to a chord.
   Keys: A–G note · ↑/↓ semitone · Alt+↑/↓ step · Ctrl+↑/↓ octave · 2–7 duration (3 semiquaver, 4 quaver, 5 crotchet,
   6 minim, 7 semibreve, 2 demisemiquaver) · . dot · 0 rest · + tie · # sharp, - flat, = natural · Ctrl+3 triplet ·
   Backspace/Delete · ←/→ select · Esc · Ctrl+Z / Ctrl+Y undo/redo.
   The pure bar logic (write / remove / setDuration / respell) is exported as RecallMusic.noteInput for the unit tests. */
(function(M){
'use strict';
const EPS=.01;
const clone=o=>JSON.parse(JSON.stringify(o));
const T=e=>M.ticks(e);

/* ======================= pure note-input logic (no DOM) ======================= */
// bar length in ticks; a "loose" figure (tuplets entered as plain values) never fills up
const barLen=(fig,b)=>fig.loose?1e9:M.barTicksAt(fig,b);
const used=bar=>M.usedTicks(bar);
const restsOf=t=>M.splitTicks(Math.round(t*1000)/1000).map(d=>({dur:d.dur,dots:d.dots,rest:true}));
// a rest the student may write over (not a printed one: lock)
const freeRest=e=>e.rest&&!e.lock;
function trailingRestStart(bar){let i=bar.length;while(i>0&&freeRest(bar[i-1]))i--;return i}
// where a note entered "at the end" of bar b goes: after the last event while there is room, else over the bar's trailing
// rests; -1 when the bar is full of notes
function appendIndex(fig,s,b){
  const bar=fig.staves[s].bars[b];
  if(used(bar)<barLen(fig,b)-EPS)return bar.length;
  const k=trailingRestStart(bar);return k<bar.length?k:-1;
}
// room for writing at index i of bar b: the run of rests from i, plus the free space at the end if that run reaches it
function roomAt(fig,s,b,i){
  const bar=fig.staves[s].bars[b];let r=0,k=i;
  while(k<bar.length&&freeRest(bar[k])){r+=T(bar[k]);k++}
  const toEnd=k===bar.length;if(toEnd)r+=Math.max(0,barLen(fig,b)-used(bar));
  return{room:Math.round(r*1000)/1000,toEnd,upto:k};
}
function addBar(fig){if(fig.bars>=64)return false;fig.bars++;for(const st of fig.staves)st.bars.push([]);if(fig.times)fig.times.push(null);return true}
const durText=t=>{const d=M.durOfTicks(Math.round(t*1000)/1000);return d?(d.dots?(d.dots===2?'a double-dotted ':'a dotted '):'a ')+M.DUR_NAME[d.dur]:'less than a demisemiquaver'};
// replace rests from index i (inside the room) with `evs`, refilling any part of a rest left over
function putOverRests(bar,i,evs){
  const need=evs.reduce((a,e)=>a+T(e),0);let acc=0,k=i;
  while(acc<need-EPS&&k<bar.length&&freeRest(bar[k])){acc+=T(bar[k]);k++}
  const left=acc-need;bar.splice(i,k-i,...evs,...(left>EPS?restsOf(left):[]));
}
// pieces of duration t carrying proto's notes (or a rest), tied together
function pieces(proto,t){return M.splitTicks(Math.round(t*1000)/1000).map(d=>{const e={dur:d.dur,dots:d.dots};if(proto.rest)e.rest=true;else e.notes=proto.notes.map(n=>Object.assign({},n));return e})}
/* write(fig, s, b, i, ev, {grow}) -> {ok, msg, at:{s,b,i} (first piece), last:{s,b,i}, split}
   Writes ev at index i of bar b (over rests there). A note too long for what is left of the bar is split and tied into
   the next bar (which must be empty there, or rests), as MuseScore does; {grow:true} adds a bar at the end if needed.
   Mutates fig only on success (it works on a copy). */
function write(fig,s,b,i,ev,o){
  o=o||{};const f=clone(fig),r=writeIn(f,s,b,i,ev,o);
  if(r.ok){fig.bars=f.bars;fig.staves=f.staves;if(f.times)fig.times=f.times}
  return r;
}
function writeIn(fig,s,b,i,ev,o){
  const bar=fig.staves[s].bars[b],need=T(ev),R=roomAt(fig,s,b,i);
  if(bar.length>=60)return{ok:false,msg:`Bar ${b+1} has too many notes.`};
  if(need<=R.room+EPS){putOverRests(bar,i,[ev]);return{ok:true,at:{s,b,i},last:{s,b,i}}}
  if(R.room<=EPS)return{ok:false,full:true,msg:`Bar ${b+1} is full.`};
  const later=R.toEnd?'':' (the next note is in the way)';
  if(!R.toEnd||ev.tup)return{ok:false,msg:`Only ${durText(R.room)} fits here${later||(ev.tup?' (triplets can’t cross a barline)':'')}.`};
  // split over the barline
  if(b+1>=fig.bars&&!(o.grow&&addBar(fig)))return{ok:false,msg:`Only ${durText(R.room)} is left in the last bar.`};
  const head=pieces(ev,R.room),tailT=need-R.room;
  const nb=fig.staves[s].bars[b+1],NR=roomAt(fig,s,b+1,0);
  if(NR.room<=EPS||(!NR.toEnd&&tailT>NR.room+EPS))return{ok:false,msg:`Only ${durText(R.room)} is left in bar ${b+1}, and bar ${b+2} already starts with a note.`};
  let tail;
  if(tailT<=NR.room+EPS){tail=pieces(ev,tailT);putOverRests(nb,0,tail);var last={s,b:b+1,i:tail.length-1}}
  else{ // longer than the next bar too: carry on into the bar after it
    const rest=Object.assign({},ev,{tup:undefined});delete rest.tup;
    const d=M.durOfTicks(Math.round(tailT*1000)/1000);
    const proto=d?Object.assign({},rest,d):null;
    if(!proto)return{ok:false,msg:`That note doesn’t fit here.`};
    const r2=writeIn(fig,s,b+1,0,proto,o);if(!r2.ok)return r2;last=r2.last;
  }
  if(!ev.rest){
    // tie every piece to the next; the final piece keeps the tie the note was entered with
    const all=[...head];const seq=[];for(let bb=b+1;bb<=last.b;bb++){const z=fig.staves[s].bars[bb];for(let k=0;k<(bb===last.b?last.i+1:z.length);k++)seq.push(z[k])}
    const chain=[...all,...seq];chain.forEach((e,k)=>{if(e.notes)e.notes.forEach((n,j)=>{n.tie=k<chain.length-1?true:!!(ev.notes[j]&&ev.notes[j].tie)})});
  }
  putOverRests(bar,i,head);
  return{ok:true,at:{s,b,i},last,split:true};
}
/* remove(fig, s, b, i, n) -> {ok, msg, sel}: n = a chord note to remove (only that note). The last event of a bar is
   removed; a note in the middle of a bar becomes a rest (nothing after it moves). */
function remove(fig,s,b,i,n){
  const bar=fig.staves[s].bars[b],e=bar[i];if(!e)return{ok:false};
  if(e.lock)return{ok:false,msg:'That’s printed on the sheet, so it stays.'};
  if(n!=null&&e.notes&&e.notes.length>1&&e.notes[n]){e.notes.splice(n,1);return{ok:true,sel:{s,b,i,n:Math.min(n,e.notes.length-1)}}}
  if(i===bar.length-1){
    bar.splice(i,1);
    // a tie from the note before into this one goes too
    const prev=i>0?bar[i-1]:b>0?fig.staves[s].bars[b-1][fig.staves[s].bars[b-1].length-1]:null;
    if(prev&&prev.notes&&e.notes)prev.notes.forEach(p=>{if(e.notes.some(q=>q.step===p.step&&q.oct===p.oct))p.tie=false});
    return{ok:true,removed:true};
  }
  if(e.rest)return{ok:false,msg:'A rest in the middle of a bar stays (enter a note on it to replace it).'};
  const r={dur:e.dur,dots:e.dots|0,rest:true};if(e.tup)r.tup=e.tup;bar[i]=r;return{ok:true,rested:true};
}
/* setDuration(fig, s, b, i, {dur,dots,tup}) -> {ok,msg}: shorter leaves a rest after it (unless it is the bar's last
   event); longer takes the room from rests after it or the free end of the bar. */
function setDuration(fig,s,b,i,d){
  const bar=fig.staves[s].bars[b],e=bar[i];if(!e)return{ok:false};
  const nd={dur:d.dur,dots:d.dots|0};if(d.tup)nd.tup=d.tup;
  const old=T(e),nw=T(nd);
  const apply=()=>{e.dur=nd.dur;e.dots=nd.dots;if(nd.tup)e.tup=nd.tup;else delete e.tup};
  if(Math.abs(nw-old)<EPS){apply();return{ok:true}}
  if(nw<old){apply();if(i<bar.length-1&&!fig.loose)bar.splice(i+1,0,...restsOf(old-nw));return{ok:true}}
  const R=roomAt(fig,s,b,i+1);
  if(fig.loose||nw-old<=R.room+EPS){
    if(!fig.loose){let acc=0,k=i+1;while(acc<nw-old-EPS&&k<R.upto){acc+=T(bar[k]);k++}const left=acc-(nw-old);bar.splice(i+1,k-i-1,...(left>EPS?restsOf(left):[]))}
    apply();return{ok:true};
  }
  return{ok:false,msg:R.room>EPS?`Only ${durText(old+R.room)} fits there.`:'No room after this note: shorten or delete the next note first.'};
}
// semitone up/down with MuseScore-like spelling: notes of the key first, then naturals, then sharps going up / flats down
const PC=[0,2,4,5,7,9,11];
function respell(n,d,key){
  const m=M.midi(n)+d,km=M.keyMap(key);let best=null;
  for(let oc=n.oct-1;oc<=n.oct+1;oc++)for(let k=0;k<7;k++){const alter=m-(12*(oc+1)+PC[k]);if(alter<-1||alter>1)continue;const step=M.STEPS[k];
    const sc=alter===(km[step]||0)?0:alter===0?1:(d>0&&alter===1)||(d<0&&alter===-1)?2:3;if(!best||sc<best.sc)best={sc,step,oct:oc,alter}}
  return best?{step:best.step,oct:best.oct,alter:best.alter}:{step:n.step,oct:n.oct,alter:n.alter};
}
// where the next note goes from the input caret {s,b}: that bar if it has room, else the next bar with room
function caretTarget(fig,cur,grow){
  for(let b=cur.b;b<fig.bars;b++){const i=appendIndex(fig,cur.s,b);if(i>=0)return{s:cur.s,b,i}}
  if(grow&&fig.bars<64)return{s:cur.s,b:fig.bars,i:0,grow:true};
  return null;
}
const NI={barLen,appendIndex,roomAt,write,remove,setDuration,respell,caretTarget,addBar};

/* ======================= the editor UI ======================= */
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const DURS=[['w','Semibreve','7'],['h','Minim','6'],['q','Crotchet','5'],['8','Quaver','4'],['16','Semiquaver','3'],['32','Demisemiquaver','2']];
const KEYDUR={'2':'32','3':'16','4':'8','5':'q','6':'h','7':'w'};
// toolbar icons drawn as small SVGs in the SMuFL style (system fonts draw music symbols unevenly; this never waits on a font)
const HEAD=(cx,cy,fill)=>`<ellipse cx="${cx}" cy="${cy}" rx="4.6" ry="3.2" transform="rotate(-20 ${cx} ${cy})" ${fill?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="1.8"'}/>`;
const STEM='<path d="M14.3 17.6V3.5" stroke="currentColor" stroke-width="1.5"/>';
const FLAG=y=>`<path d="M14.3 ${y}c.3 2.6 4.6 3.6 3.8 7.6-.6-2.4-1.9-3.4-3.8-3.8z" fill="currentColor"/>`;
const ICO={
  w:'<ellipse cx="12" cy="13" rx="6.2" ry="4" fill="none" stroke="currentColor" stroke-width="2.4" transform="rotate(-15 12 13)"/>',
  h:HEAD(10,18.5,0)+STEM, q:HEAD(10,18.5,1)+STEM, '8':HEAD(10,18.5,1)+STEM+FLAG(3.5), '16':HEAD(10,19,1)+STEM.replace('3.5','2')+FLAG(2)+FLAG(6),
  '32':HEAD(10,19.5,1)+STEM.replace('3.5','1')+FLAG(1)+FLAG(4.6)+FLAG(8.2),
  dot:'<circle cx="12" cy="12" r="3.2" fill="currentColor"/>',
  dot2:'<circle cx="7.5" cy="12" r="3" fill="currentColor"/><circle cx="16.5" cy="12" r="3" fill="currentColor"/>',
  rest:'<path d="M9.5 3l5 5.6-3.6 4 4.6 5.6c-2.8-1-4.6 0-2.8 2.8-3.8-1.9-3.8-4.8 0-4.8l-4.8-4.8 3.6-3.8z" fill="currentColor"/>',
  tie:'<path d="M3 11c4 6 14 6 18 0-4 3.6-14 3.6-18 0z" fill="currentColor"/>',
  chord:HEAD(9,17,1)+HEAD(9,10.5,1)+'<path d="M13.5 16.4V3" stroke="currentColor" stroke-width="1.4"/><path d="M18 3v8M14 7h8" stroke="currentColor" stroke-width="1.8"/>',
  undo:'<path d="M8 7H15a5 5 0 010 10H9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 2.5L3.5 7 9 11.5z" fill="currentColor"/>',
  redo:'<path d="M16 7H9a5 5 0 000 10h6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 2.5l5.5 4.5-5.5 4.5z" fill="currentColor"/>',
  del:'<path d="M9 5h11v14H9l-6-7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M11.5 9l5 6M16.5 9l-5 6" stroke="currentColor" stroke-width="1.8"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${ICO[k]}</svg>`;
const ACCS=[[1,'♯','Sharp','#'],[-1,'♭','Flat','-'],[0,'♮','Natural','='],[2,'𝄪','Double sharp',''],[-2,'𝄫','Double flat','']];

function createEditor(host,opts){
  opts=opts||{};
  const mode=opts.mode||'edit',grow=mode==='edit';
  let fig=M.normalise(opts.fig||M.newFigure());
  // input state (stays until changed, like MuseScore's) and selection
  const st={dur:'q',dots:0,tup:false,acc:null,chord:false,sel:null,last:null,cur:{s:0,b:0},hist:[],fut:[],shadow:null,penAt:0,L:null,sp:0};
  const root=document.createElement('div');root.className='med'+(mode==='answer'?' answer':'');
  const B=(attrs,label,title,inner,cls)=>`<button type="button" class="mb${cls?' '+cls:''}" ${attrs} aria-label="${label}" title="${title}">${inner}</button>`;
  root.innerHTML=`
${mode==='edit'?`<details class="med-setup" ${M.isEmpty(fig)?'open':''}><summary>Staves, clefs, key &amp; time</summary><div class="med-setup-b"></div></details>`:''}
<div class="med-bar" role="toolbar" aria-label="Note input">
  <div class="med-grp" data-g="dur">${DURS.map(([d,n,k])=>B(`data-dur="${d}" aria-pressed="false"`,n,`${n} (${k})`,icon(d),'dur')).join('')}
  ${B('data-act="dot" aria-pressed="false"','Dot','Augmentation dot (.)',icon('dot'))}${B('data-act="dot2" aria-pressed="false"','Double dot','Double dot',icon('dot2'))}
  ${B('data-act="rest"','Rest','Rest (0)',icon('rest'))}</div>
  <div class="med-grp" data-g="acc">${ACCS.map(([a,g,n,k])=>B(`data-acc="${a}" aria-pressed="false"`,n,n+(k?` (${k})`:''),g,'t acc')).join('')}
  ${B('data-act="tie" aria-pressed="false"','Tie','Tie (+)',icon('tie'))}${B('data-act="tup" aria-pressed="false"','Triplet','Triplet (Ctrl+3)','<span class="mtup">3</span>')}
  ${B('data-act="chord" aria-pressed="false"','Add to chord','Add notes to a chord (Alt+2…9)',icon('chord'))}</div>
  <div class="med-grp" data-g="edit">${B('data-act="up"','Up a semitone','Up a semitone (↑)','↑','t')}${B('data-act="down"','Down a semitone','Down a semitone (↓)','↓','t')}
  ${B('data-act="prev"','Select previous','Previous (←)','←','t')}${B('data-act="next"','Select next','Next (→)','→','t')}
  ${B('data-act="undo"','Undo','Undo (Ctrl+Z)',icon('undo'))}${B('data-act="redo"','Redo','Redo (Ctrl+Y)',icon('redo'))}${B('data-act="del"','Delete','Delete (Backspace)',icon('del'))}</div>
  <div class="med-grp med-expr"><select class="msel" data-act="dyn" aria-label="Dynamic under the selected note"><option value="">dyn.</option>${M.DYNS.map(d=>`<option>${d}</option>`).join('')}</select>
  <select class="msel" data-act="art" aria-label="Articulation on the selected note"><option value="">art.</option><option value="accent">&gt; accent</option><option value="staccato">· staccato</option><option value="tenuto">– tenuto</option><option value="marcato">^ marcato</option></select>
  <select class="msel" data-act="hp" aria-label="Hairpin from the selected note"><option value="">hairpin</option><option value="&lt;">&lt; cresc.</option><option value="&gt;">&gt; dim.</option><option value="end">end here</option></select></div>
</div>
<div class="med-mode" aria-hidden="true"></div>
<div class="med-score" tabindex="0" aria-label="Score. Tap a line or space to enter a note; keyboard: letters A to G enter notes, numbers choose the duration, arrows change pitch and selection."><div class="med-canvas"></div></div>
<div class="med-status" role="status" aria-live="polite"></div>`;
  host.appendChild(root);
  const score=root.querySelector('.med-score'),canvas=root.querySelector('.med-canvas'),status=root.querySelector('.med-status'),modeEl=root.querySelector('.med-mode'),bar=root.querySelector('.med-bar');
  // after an edit to printed material is undone, that message stays (the edit's own message is dropped)
  const say=t=>{if(st.kept){st.kept=false;return}status.textContent=t||''};
  // the toolbar sticks under the page header when the page itself scrolls, at the top of a scrolling sheet otherwise
  (function stickTop(){let p=host;while(p&&p!==document.body){const o=getComputedStyle(p).overflowY;if(o==='auto'||o==='scroll'){root.style.setProperty('--med-top','0px');return}p=p.parentElement}root.style.setProperty('--med-top','var(--top-h,0px)')})();

  /* ---------- history ---------- */
  const snap=()=>{st.hist.push(JSON.stringify({fig,cur:st.cur,last:st.last}));if(st.hist.length>200)st.hist.shift();st.fut=[]};
  /* printed material (an answer sheet's given notes, e.lock) never changes: a change that would alter it is undone.
     lock all: as printed; pitch: the pitch (the value is the student's); rhythm: the value (the pitch is the student's) */
  const lockSig=f=>JSON.stringify(f.staves.map(sv=>sv.bars.map(bar=>{let t=0;const o=[];for(const e of bar){if(e.lock)o.push([e.lock,t,e.lock!=='pitch'?[e.dur,e.dots|0,!!e.rest]:0,e.lock!=='rhythm'&&e.notes?e.notes.map(n=>n.step+n.oct+(n.alter|0)):0]);t=Math.round((t+T(e))*1000)/1000}return o})));
  st.lockSig=lockSig(fig);st.safe=JSON.stringify(fig);
  const changed=()=>{
    if(lockSig(fig)!==st.lockSig){fig=JSON.parse(st.safe);if(st.sel&&!evAt(st.sel))st.sel=null;paint();say('That’s printed on the sheet, so it stays.');st.kept=true;setTimeout(()=>{st.kept=false});flash();return}
    st.safe=JSON.stringify(fig);paint();opts.onChange&&opts.onChange(fig)};
  const restore=j=>{const o=JSON.parse(j);fig=o.fig;st.cur=o.cur||{s:0,b:0};st.last=o.last||null;if(st.sel&&!evAt(st.sel))st.sel=null};
  function undo(){if(!st.hist.length){say('Nothing to undo');return}st.fut.push(JSON.stringify({fig,cur:st.cur,last:st.last}));restore(st.hist.pop());changed();say('Undone')}
  function redo(){if(!st.fut.length){say('Nothing to redo');return}st.hist.push(JSON.stringify({fig,cur:st.cur,last:st.last}));restore(st.fut.pop());changed();say('Redone')}

  /* ---------- helpers ---------- */
  const evAt=p=>p&&fig.staves[p.s]&&fig.staves[p.s].bars[p.b]&&fig.staves[p.s].bars[p.b][p.i]||null;
  const selEvent=()=>evAt(st.sel);
  const inputDur=()=>{const d={dur:st.dur,dots:st.dots};if(st.tup)d.tup=[3,2];return d};
  const durName=d=>(d.dots===2?'double-dotted ':d.dots?'dotted ':'')+M.DUR_NAME[d.dur]+(d.tup?' (triplet)':'');
  const accent=()=>getComputedStyle(root).getPropertyValue('--accent').trim()||'#0ea5e9';
  function flash(){score.classList.remove('nope');void score.offsetWidth;score.classList.add('nope')}
  function noteFor(s,b,i,pos){
    const bars=fig.staves[s].bars[b],clef=M.clefAt(fig,s,b,i>=bars.length?null:i);
    const p=M.pitchAt(pos,clef,M.keyAt(fig,b),M.barStateBefore(bars,i));
    if(st.acc!=null){p.alter=st.acc;st.acc=null}
    return{step:p.step,alter:p.alter,oct:p.oct,tie:false};
  }
  // after entering at position p: the caret follows (to the next bar once this one is full)
  function afterEntry(p){
    st.last={s:p.s,b:p.b,i:p.i};st.sel=null;st.cur={s:p.s,b:p.b};
    if(!fig.loose&&appendIndex(fig,p.s,p.b)<0&&p.b+1<fig.bars)st.cur={s:p.s,b:p.b+1};
  }
  // enter an event at {s,b,i}
  function enter(p,body){
    const ev=Object.assign(inputDur(),body);
    const r=write(fig,p.s,p.b,p.i,ev,{grow});
    if(!r.ok){say(r.msg);flash();return false}
    afterEntry(r.last);changed();
    say(M.eventLabel(evAt(r.at))+` · bar ${r.at.b+1}`+(r.split?` (tied into bar ${r.last.b+1})`:''));
    return true;
  }
  function snapThen(fn){const before=JSON.stringify({fig,cur:st.cur,last:st.last});const ok=fn();if(ok){st.hist.push(before);if(st.hist.length>200)st.hist.shift();st.fut=[]}return ok}

  /* ---------- drawing ---------- */
  function chooseSp(){
    if(opts.sp)return opts.sp;
    const w=Math.max(280,(score.clientWidth||host.clientWidth||800)-10);
    const coarse=matchMedia('(pointer:coarse)').matches,big=Math.min(innerWidth,innerHeight)>=600;
    const max=coarse&&big?21:innerWidth<600?14:17,min=coarse?14:11;
    const nat=M.layout(fig,{openSlots:true,minBarW:18,...(opts.render||{})}).W;
    return Math.max(min,Math.min(max,w/nat));
  }
  // room kept above and below the staves so the score never jumps as notes or the shadow go onto ledger lines
  const HEADROOM=7.5;
  function renderOpts(top){
    const N=fig.staves.length;
    return{sp:st.sp,maxW:Math.max(280,(score.clientWidth||800)-10),fixed:true,openSlots:true,loose:!!fig.loose,minBarW:mode==='answer'?18:16,
      sel:st.sel?st.sel.s+':'+st.sel.b+':'+st.sel.i:null,label:'Figure being edited',top,gap:N>1?12:undefined,
      ghost:{s:N-1,b:-1,pos:-7},...(opts.render||{})}; // a ghost in no bar: draws nothing, keeps room for 3 ledger lines under the lowest stave
  }
  let lastSvg='';
  function paintScore(){
    if(!st.sp)st.sp=chooseSp();
    let r=M.render(fig,renderOpts(0));
    const t0=r.L.systems[0]&&r.L.systems[0].staves[0]?r.L.systems[0].staves[0].top:HEADROOM;
    if(t0<HEADROOM-.01)r=M.render(fig,renderOpts(HEADROOM-t0));
    let svg=r.svg;if(M.COL&&M.COL.sel)svg=svg.split(M.COL.sel).join(accent());
    st.L=r.L;
    if(svg!==lastSvg){
      lastSvg=svg;
      const W=r.L.W*st.sp,H=r.L.H*st.sp;
      canvas.style.width=W.toFixed(1)+'px';canvas.style.height=H.toFixed(1)+'px';
      const k=svg.lastIndexOf('</svg>');
      canvas.innerHTML=svg.slice(0,k)+'<g class="med-ov" aria-hidden="true"></g>'+svg.slice(k);
    }
  }
  function paintBar(){
    const e=selEvent(),d=e?{dur:e.dur,dots:e.dots|0,tup:e.tup}:inputDur();
    const on=(el,v)=>{el.classList.toggle('on',!!v);el.setAttribute('aria-pressed',v?'true':'false')};
    bar.querySelectorAll('.dur').forEach(b=>on(b,b.dataset.dur===d.dur));
    on(bar.querySelector('[data-act=dot]'),d.dots===1);on(bar.querySelector('[data-act=dot2]'),d.dots===2);
    on(bar.querySelector('[data-act=tup]'),!!d.tup);on(bar.querySelector('[data-act=chord]'),st.chord);
    const selNote=e&&e.notes?e.notes[st.sel.n||0]:null;
    bar.querySelectorAll('[data-acc]').forEach(b=>on(b,selNote?(+b.dataset.acc===(selNote.alter|0)&&selNote.alter!==0):st.acc!=null&&+b.dataset.acc===st.acc));
    on(bar.querySelector('[data-act=tie]'),e&&e.notes&&e.notes.every(n=>n.tie));
    bar.querySelector('[data-act=undo]').disabled=!st.hist.length;bar.querySelector('[data-act=redo]').disabled=!st.fut.length;
    for(const k of ['dyn','art','hp']){const s=bar.querySelector(`[data-act=${k}]`);s.disabled=!e;s.value=e?(k==='hp'?(e.hp||(e.hpEnd?'end':'')):e[k]||''):''}
    root.classList.toggle('selmode',!!e);
    modeEl.innerHTML=e?`<b>Selected</b> ${esc(M.eventLabel(e))} · bar ${st.sel.b+1} <span>· the buttons change this note · <button type="button" class="linkish" data-act="esc">back to entering (Esc)</button></span>`
      :`<b>Entering</b> ${esc(durName(d))}${st.acc!=null?' '+['𝄫','♭','♮','♯','𝄪'][st.acc+2]:''}${st.chord?' · adding to chords':''}`;
  }
  function paint(){paintScore();paintBar();paintOverlay();if(mode==='edit')paintSetup()}

  /* overlay: the shadow note (grey, the input duration), the input caret and the selection box — never moves the score */
  function sysOf(b){const L=st.L;if(!L)return null;for(const sy of L.systems){const bb=sy.bars.find(z=>z.b===b);if(bb)return{sy,bar:bb}}return null}
  function shadowSvg(g){
    const z=sysOf(g.b);if(!z||!z.sy.staves[g.s])return'';const top=z.sy.staves[g.s].top,x=g.x,HW=M.HEADW||1.18,f=v=>(+v).toFixed(2),o=[];
    o.push(`<g class="med-shadow" data-dur="${g.dur}" data-dots="${g.dots|0}" data-pos="${g.pos}"${g.rest?' data-rest="1"':''}${g.tup?' data-tup="3"':''}>`);
    if(g.rest){ // a rest-shaped shadow in the middle of the stave
      o.push(`<rect x="${f(x)}" y="${f(top+1)}" width="${f(HW)}" height="2" rx=".3"/>`);
    }else{
      const y=top+4-g.pos/2;
      for(let q=-2;q>=g.pos;q-=2)o.push(`<line x1="${f(x-.45)}" x2="${f(x+HW+.45)}" y1="${f(top+4-q/2)}" y2="${f(top+4-q/2)}" stroke-width=".16"/>`);
      for(let q=10;q<=g.pos;q+=2)o.push(`<line x1="${f(x-.45)}" x2="${f(x+HW+.45)}" y1="${f(top+4-q/2)}" y2="${f(top+4-q/2)}" stroke-width=".16"/>`);
      const open=g.dur==='w'||g.dur==='h',cx=x+HW/2;
      o.push(`<ellipse cx="${f(cx)}" cy="${f(y)}" rx="${f(HW/2)}" ry=".5" transform="rotate(-20 ${f(cx)} ${f(y)})"${open?' fill="none" stroke-width=".2"':''} class="hd"/>`);
      if(g.dur!=='w'){
        const up=g.pos<4,sx=up?x+HW-.05:x+.05,ey=up?y-3.4:y+3.4;
        o.push(`<line x1="${f(sx)}" x2="${f(sx)}" y1="${f(y)}" y2="${f(ey)}" stroke-width=".13"/>`);
        const nf={'8':1,'16':2,'32':3}[g.dur]||0;
        for(let k=0;k<nf;k++){const fy=up?ey+k*.8:ey-k*.8,dir=up?1:-1;
          o.push(`<path d="M${f(sx)} ${f(fy)}c.15 ${f(.9*dir)} 1.2 ${f(1.1*dir)} .95 ${f(2.3*dir)}c-.25 ${f(-.7*dir)}-.55 ${f(-1*dir)}-.95 ${f(-1.25*dir)}z"/>`)}
      }
      for(let k=0;k<(g.dots|0);k++){const dy=g.pos%2===0?y-.5:y;o.push(`<circle cx="${f(x+HW+.5+k*.6)}" cy="${f(dy)}" r=".2"/>`)}
      if(g.acc!=null){o.push(`<text transform="translate(${f(x-.35)} ${f(y+.45)}) scale(.1)" font-size="16" text-anchor="end">${['𝄫','♭','♮','♯','𝄪'][g.acc+2]}</text>`)}
      if(g.tup)o.push(`<text transform="translate(${f(cx)} ${f(Math.min(top-1.2,y-3.8))}) scale(.1)" font-size="12" text-anchor="middle" font-style="italic">3</text>`);
      // the pitch name above the stave, where a finger doesn't cover it
      if(g.name)o.push(`<text class="pn" transform="translate(${f(cx)} ${f(Math.max(1.2,top-(g.pos>9?g.pos/2-2.2:1.6)))}) scale(.1)" font-size="13" text-anchor="middle">${esc(g.name)}</text>`);
    }
    o.push('</g>');return o.join('');
  }
  function paintOverlay(){
    const ov=canvas.querySelector('.med-ov');if(!ov||!st.L)return;const out=[],f=v=>(+v).toFixed(2),HW=M.HEADW||1.18;
    // selection box (accent)
    if(st.sel){const le=st.L.events.find(e=>e.s===st.sel.s&&e.b===st.sel.b&&e.i===st.sel.i),z=le&&sysOf(st.sel.b);
      if(le&&z){const top=z.sy.staves[st.sel.s].top;out.push(`<rect class="med-selbox" x="${f(le.x-.7)}" y="${f(top-1.6)}" width="${f(HW+1.4+(selEvent().dots?1:0))}" height="7.2" rx=".5"/>`)}}
    // input caret (where the next note goes), when nothing is selected
    else{const c=caretTarget(fig,st.cur,false);if(c){const z=sysOf(c.b),sl=z&&slotX(c.s,c.b,c.i);if(z&&sl!=null){const top=z.sy.staves[c.s].top;out.push(`<rect class="med-caret" x="${f(sl-.45)}" y="${f(top-1.2)}" width="${f(HW+.9)}" height="6.4" rx=".45"/>`)}}}
    if(st.shadow)out.push(shadowSvg(st.shadow));
    ov.innerHTML=out.join('');
  }
  // x of the place index i of bar b (an event's x, or the open slot after the last event)
  function slotX(s,b,i){
    const z=sysOf(b);if(!z)return null;const e=st.L.events.find(q=>q.s===s&&q.b===b&&q.i===i);if(e)return e.x;
    const u=used(fig.staves[s].bars[b]),sl=z.bar.slots.find(q=>Math.abs(q.t-u)<EPS);return sl?sl.x:null;
  }

  /* ---------- hit testing: pointer -> stave, bar, staff position, column ---------- */
  function hit(ev){
    const L=st.L;if(!L)return null;const svg=canvas.querySelector('svg.mscore');if(!svg)return null;
    const r=svg.getBoundingClientRect();if(!r.width)return null;
    const u=L.W/r.width,x=(ev.clientX-r.left)*u,y=(ev.clientY-r.top)*u;
    // the system and stave: the nearest stave (by its middle line) in the system under the pointer
    let best=null;
    L.systems.forEach((sy,si)=>{if(y<sy.y-.5||y>sy.bottom+.5)return;sy.staves.forEach((sv,s)=>{const d=Math.abs(y-(sv.top+2));if(!best||d<best.d)best={d,sy,s,top:sv.top}})});
    if(!best)return null;
    const pos=Math.round((best.top+4-y)*2);if(pos<-12||pos>20)return null;
    const bars=best.sy.bars;let bb=bars.find(z=>x>=z.x0&&x<z.x1);
    if(!bb){if(x<bars[0].x0)bb=bars[0];else if(x>=bars[bars.length-1].x1&&x<bars[bars.length-1].x1+2)bb=bars[bars.length-1];else return null}
    const s=best.s,b=bb.b,HW=M.HEADW||1.18,cols=[];
    for(const e of L.events)if(e.s===s&&e.b===b)cols.push({x:e.x,i:e.i});
    const ai=appendIndex(fig,s,b),open=ai>=0&&ai===fig.staves[s].bars[b].length?slotX(s,b,ai):null;
    if(open!=null)cols.push({x:open,i:-1});
    let near=null;for(const c of cols){const d=Math.abs(x-(c.x+HW/2));if(!near||d<near.d)near={d,i:c.i,x:c.x}}
    return{s,b,pos,x,col:near&&near.i>=0?near:null,openX:open,ai};
  }
  // what a tap at h would do, and the shadow for it
  function intent(h){
    if(!h)return null;const bars=fig.staves[h.s].bars[h.b];
    if(h.col){
      const e=bars[h.col.i];
      if(e.rest)return{k:'over',i:h.col.i,x:h.col.x};
      if(st.chord)return{k:'chord',i:h.col.i,x:h.col.x,dur:e.dur,dots:e.dots};
      if(st.sel&&st.sel.s===h.s&&st.sel.b===h.b&&st.sel.i===h.col.i)return{k:'move',i:h.col.i,x:h.col.x,dur:e.dur,dots:e.dots};
      return{k:'select',i:h.col.i,x:h.col.x};
    }
    if(st.chord&&st.last&&evAt(st.last)&&evAt(st.last).notes){const z=st.L.events.find(q=>q.s===st.last.s&&q.b===st.last.b&&q.i===st.last.i);if(z&&st.last.s===h.s)return{k:'chord',i:st.last.i,b:st.last.b,x:z.x,dur:evAt(st.last).dur,dots:evAt(st.last).dots}}
    if(h.ai<0)return{k:'full'};
    return{k:'append',i:h.ai,x:h.openX!=null?h.openX:slotX(h.s,h.b,h.ai)};
  }
  function shadowFor(h){
    const it=intent(h);if(!it||it.k==='select'||it.k==='full'||it.x==null)return null;
    const d=it.dur?{dur:it.dur,dots:it.dots|0}:inputDur(),b=it.b!=null?it.b:h.b;
    const bars=fig.staves[h.s].bars[b],i=it.i!=null?it.i:bars.length;
    const clef=M.clefAt(fig,h.s,b,i>=bars.length?null:i),p=M.pitchAt(h.pos,clef,M.keyAt(fig,b),M.barStateBefore(bars,i));
    const alter=st.acc!=null?st.acc:p.alter;
    return{s:h.s,b,x:it.x,pos:h.pos,dur:d.dur,dots:d.dots,tup:d.tup,acc:st.acc,name:M.pitchName?M.pitchName({step:p.step,oct:p.oct,alter}):p.step+p.oct};
  }

  /* ---------- edits ---------- */
  function tapAt(h){
    const it=intent(h);if(!it)return;const s=h.s;
    if(it.k==='full'){say(`Bar ${h.b+1} is full. Tap a note to select it, or enter in the next bar.`);flash();return}
    if(it.k==='select'){const e=fig.staves[s].bars[h.b][it.i];const p=noteFor(s,h.b,it.i,h.pos);let n=e.notes.findIndex(m=>m.step===p.step&&m.oct===p.oct);
      st.sel={s,b:h.b,i:it.i,n:n<0?0:n,explicit:n>=0&&e.notes.length>1};st.acc=null;paint();say(e.nov?`${M.pitchName(e.notes[0])} is printed: choose its value`:e.notes.some(m=>m.ph)?'The rhythm is printed: tap a line or space to give this note its pitch':'Selected '+M.eventLabel(e));return}
    if(it.k==='move'){const e=fig.staves[s].bars[h.b][it.i],n=e.notes[st.sel.n||0],p=noteFor(s,h.b,it.i,h.pos);
      if(n.step===p.step&&n.oct===p.oct){st.sel=null;paint();say('Back to entering');return}
      snap();Object.assign(n,{step:p.step,oct:p.oct,alter:p.alter});delete n.ph;e.notes.sort((a,c)=>M.dn(a)-M.dn(c));st.sel.n=e.notes.indexOf(n);changed();say('Moved to '+M.eventLabel(e));return}
    if(it.k==='chord'){const b=it.b!=null?it.b:h.b,e=fig.staves[s].bars[b][it.i],p=noteFor(s,b,it.i,h.pos);
      if(e.notes.some(m=>m.step===p.step&&m.oct===p.oct)){say('That note is already in the chord');return}
      if(e.notes.length>=8){say('A chord holds up to 8 notes');return}
      snap();e.notes.push(p);e.notes.sort((a,c)=>M.dn(a)-M.dn(c));st.last={s,b,i:it.i};changed();say('Chord: '+M.eventLabel(e));return}
    // append / over a rest
    st.sel=null;
    snapThen(()=>enter({s,b:h.b,i:it.i},{notes:[noteFor(s,h.b,it.i,h.pos)]}));
  }
  function letter(L){
    const sel=st.sel;st.sel=null;void sel;
    const p=caretTarget(fig,st.cur,grow);if(!p){say('All the bars are full.');flash();return}
    const s=p.s,clef=M.clefAt(fig,s,Math.min(p.b,fig.bars-1),null);
    // the octave nearest the note before (or the middle of the stave), as MuseScore does
    let ref=(M.CLEFS[clef]||M.CLEFS.treble).bottom+4;const prev=prevEvent(s,p.b,p.i);if(prev&&prev.notes)ref=M.dn(prev.notes[0]);
    let best=null;for(let o=0;o<10;o++){const d=o*7+M.STEPS.indexOf(L);if(best==null||Math.abs(d-ref)<Math.abs(best-ref))best=d}
    const pos=best-(M.CLEFS[clef]||M.CLEFS.treble).bottom;
    snapThen(()=>{if(p.grow){if(!addBar(fig))return false;const ok=enter({s,b:p.b,i:0},{notes:[noteFor(s,p.b,0,pos)]});if(!ok){fig.bars--;fig.staves.forEach(x=>x.bars.pop())}return ok}
      return enter(p,{notes:[noteFor(s,p.b,p.i,pos)]})});
  }
  function prevEvent(s,b,i){for(let bb=Math.min(b,fig.bars-1);bb>=0;bb--){const z=fig.staves[s].bars[bb];for(let k=(bb===b?i:z.length)-1;k>=0;k--)if(z[k].notes)return z[k]}return null}
  function rest(){
    const e=selEvent();
    if(e){if(e.rest){say('Already a rest');return}if(e.lock){say('That’s printed on the sheet, so it stays.');flash();return}snap();delete e.notes;e.rest=true;changed();say('Now a rest');return}
    const p=caretTarget(fig,st.cur,grow);if(!p){say('All the bars are full.');flash();return}
    snapThen(()=>{if(p.grow){if(!addBar(fig))return false;const ok=enter({s:p.s,b:p.b,i:0},{rest:true});if(!ok){fig.bars--;fig.staves.forEach(x=>x.bars.pop())}return ok}return enter(p,{rest:true})});
  }
  function setDur(d,dots,tup){
    const e=selEvent();
    if(e){const nd={dur:d,dots:dots==null?0:dots,tup:tup===undefined?e.tup:tup};const f=clone(fig);const r=setDuration(f,st.sel.s,st.sel.b,st.sel.i,nd);
      if(!r.ok){say(r.msg);flash();return}{const z=f.staves[st.sel.s].bars[st.sel.b][st.sel.i];if(z)delete z.nov}snap();const dl=f.staves[st.sel.s].bars[st.sel.b].length-fig.staves[st.sel.s].bars[st.sel.b].length;
      if(st.last&&st.last.s===st.sel.s&&st.last.b===st.sel.b&&st.last.i>st.sel.i)st.last={...st.last,i:st.last.i+dl};fig=f;st.dur=nd.dur;st.dots=nd.dots;changed();say('Now '+M.eventLabel(selEvent()));return}
    st.dur=d;st.dots=dots==null?0:dots;if(tup!==undefined)st.tup=!!tup;paintBar();paintOverlayHover();say(durName(inputDur()));
  }
  function toggleDot(n){const e=selEvent(),c=e?{dur:e.dur,dots:e.dots|0,tup:e.tup}:inputDur();setDur(c.dur,c.dots===n?0:n,e?c.tup:undefined)}
  function toggleTup(){const e=selEvent();if(e){setDur(e.dur,e.dots|0,e.tup?null:[3,2]);return}st.tup=!st.tup;paintBar();paintOverlayHover();say(st.tup?'Triplets on: three notes in the time of two':'Triplets off')}
  function setAcc(a){
    const e=selEvent();
    if(e&&e.notes){const n=e.notes[st.sel.n||0];snap();n.alter=(n.alter|0)===a&&a!==0?(M.keyMap(fig.key)[n.step]||0)===a?0:(M.keyMap(fig.key)[n.step]||0):a;changed();say(M.eventLabel(e));return}
    st.acc=st.acc===a?null:a;paintBar();paintOverlayHover();say(st.acc==null?'':['Double flat','Flat','Natural','Sharp','Double sharp'][st.acc+2]+' for the next note');
  }
  // the note an arrow/accidental key acts on: the selected one, or (entering) the last note entered
  function target(){if(selEvent())return{p:st.sel,e:selEvent(),n:st.sel.n||0};const e=evAt(st.last);if(e&&e.notes)return{p:st.last,e,n:e.notes.length-1};return null}
  function pitch(kind,d){
    const t=target();if(!t||!t.e.notes){say('Select a note first');return}
    const n=t.e.notes[t.n];snap();
    let p;if(kind==='semi')p=respell(n,d,fig.key);else if(kind==='oct')p={step:n.step,oct:n.oct+d,alter:n.alter};else{const q=M.fromDn(M.dn(n)+d);p={step:q.step,oct:q.oct,alter:M.keyMap(fig.key)[q.step]||0}}
    if(p.oct<0||p.oct>9){st.hist.pop();return}
    Object.assign(n,p);delete n.ph;t.e.notes.sort((a,c)=>M.dn(a)-M.dn(c));if(st.sel)st.sel.n=t.e.notes.indexOf(n);changed();say(M.eventLabel(t.e));
  }
  function interval(k,below){
    const t=target();if(!t||!t.e.notes){say('Enter or select a note first');return}if(t.e.notes.length>=8)return;
    const ref=below?t.e.notes[0]:t.e.notes[t.e.notes.length-1],q=M.fromDn(M.dn(ref)+(below?-(k-1):k-1));
    if(t.e.notes.some(m=>m.step===q.step&&m.oct===q.oct))return;
    snap();t.e.notes.push({step:q.step,oct:q.oct,alter:M.keyMap(fig.key)[q.step]||0,tie:false});t.e.notes.sort((a,c)=>M.dn(a)-M.dn(c));changed();say('Chord: '+M.eventLabel(t.e));
  }
  function tie(){
    const e=selEvent();
    if(e){if(!e.notes)return;snap();const on=!e.notes.every(n=>n.tie);e.notes.forEach(n=>n.tie=on);changed();say(on?'Tied to the next note':'Tie removed');return}
    // entering: a tied note of the same pitch with the input duration (MuseScore's +)
    const last=evAt(st.last);if(!last||!last.notes){say('Enter a note first, then tie it');return}
    const p=caretTarget(fig,st.cur,grow);if(!p){say('All the bars are full.');flash();return}
    const notes=last.notes.map(n=>({step:n.step,oct:n.oct,alter:n.alter|0,tie:false})),lp=st.last;
    snapThen(()=>{const bak=clone(fig);evAt(lp).notes.forEach(n=>n.tie=true);let ok;
      if(p.grow){ok=addBar(fig)&&enter({s:p.s,b:p.b,i:0},{notes})}else ok=enter(p,{notes});
      if(!ok){fig=bak;paint()}return ok});
  }
  function move(d){
    const s=st.sel?st.sel.s:st.cur.s,flat=[];fig.staves[s].bars.forEach((z,b)=>z.forEach((_,i)=>flat.push({b,i})));
    if(!flat.length)return;
    let k=st.sel?flat.findIndex(z=>z.b===st.sel.b&&z.i===st.sel.i):st.last&&st.last.s===s?flat.findIndex(z=>z.b===st.last.b&&z.i===st.last.i)+(d<0?1:0):d>0?-1:flat.length;
    k=Math.max(0,Math.min(flat.length-1,k+d));st.sel={s,b:flat[k].b,i:flat[k].i,n:0};paint();say(`Bar ${flat[k].b+1}: `+M.eventLabel(selEvent()));
  }
  function del(){
    let p=st.sel;
    if(!p){ // entering: remove the note before the caret
      const c=caretTarget(fig,st.cur,false)||{s:st.cur.s,b:fig.bars-1,i:fig.staves[st.cur.s].bars[fig.bars-1].length};
      let b=c.b,i=c.i-1;while(i<0&&b>0){b--;i=fig.staves[c.s].bars[b].length-1}
      if(i<0){say('Nothing to delete');return}
      // the caret sits over trailing rests: delete the event before them
      p={s:c.s,b,i};
    }
    const f=clone(fig),r=remove(f,p.s,p.b,p.i,st.sel&&st.sel.explicit?st.sel.n:null);
    if(!r.ok){if(r.msg){say(r.msg);flash()}return}
    snap();fig=f;
    if(r.sel)st.sel=r.sel;
    else if(st.sel){const z=fig.staves[p.s].bars[p.b];st.sel=r.rested?{s:p.s,b:p.b,i:p.i,n:0}:z.length?{s:p.s,b:p.b,i:Math.min(p.i,z.length-1),n:0}:null}
    if(r.removed){st.cur={s:p.s,b:p.b};const z=fig.staves[p.s].bars[p.b];st.last=z.length?{s:p.s,b:p.b,i:z.length-1}:null}
    changed();say(r.rested?'Deleted: a rest keeps its place':'Deleted');
  }
  function expr(k,v){
    const e=selEvent();if(!e)return;snap();
    if(k==='hp'){delete e.hp;delete e.hpEnd;if(v==='end')e.hpEnd=true;else if(v)e.hp=v}else{if(v)e[k]=v;else delete e[k]}
    changed();
  }
  const deselect=()=>{if(st.sel){st.sel=null;paint();say('Back to entering')}};

  /* ---------- input ---------- */
  bar.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.dur)setDur(b.dataset.dur,0,selEvent()?undefined:undefined);
    else if(b.dataset.acc!=null)setAcc(+b.dataset.acc);
    else ({dot:()=>toggleDot(1),dot2:()=>toggleDot(2),rest,tie,tup:toggleTup,chord:()=>{st.chord=!st.chord;paintBar();say(st.chord?'Chord: tap above or below a note to add to it':'Chord off')},
      up:()=>pitch('semi',1),down:()=>pitch('semi',-1),prev:()=>move(-1),next:()=>move(1),del,undo,redo})[b.dataset.act]?.();
    if(!matchMedia('(pointer:coarse)').matches)score.focus({preventScroll:true});
  });
  modeEl.addEventListener('click',e=>{if(e.target.closest('[data-act=esc]'))deselect()});
  bar.addEventListener('change',e=>{const s=e.target.closest('select');if(s)expr(s.dataset.act,s.value)});
  let down=null,lastHover=null,raf=0;
  const penActive=()=>Date.now()-st.penAt<1500||st.penSeen;
  function setShadow(g){if(JSON.stringify(g)!==JSON.stringify(st.shadow)){st.shadow=g;paintOverlay()}}
  function paintOverlayHover(){if(lastHover&&st.shadow)setShadow(shadowFor(hit(lastHover)));else paintOverlay()}
  function hover(e){lastHover={clientX:e.clientX,clientY:e.clientY};cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>setShadow(shadowFor(hit(lastHover))))}
  score.addEventListener('pointerdown',e=>{
    if(e.button>0)return;
    if(e.pointerType==='pen'){st.penAt=Date.now();st.penSeen=true;score.classList.add('pen')}
    else if(e.pointerType==='touch'&&penActive())return; // palm rejection: once a pencil is in use, fingers don't place notes
    down={x:e.clientX,y:e.clientY,id:e.pointerId,type:e.pointerType};
    e.preventDefault();try{score.setPointerCapture(e.pointerId)}catch(_){}
    if(e.pointerType==='mouse')score.focus({preventScroll:true});
    hover(e);
  });
  score.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'&&(!down||penActive()))return;
    if(e.pointerType==='pen')st.penAt=Date.now();
    hover(e);
  });
  score.addEventListener('pointerleave',e=>{if(!down){lastHover=null;setShadow(null)}});
  score.addEventListener('pointercancel',()=>{down=null;lastHover=null;setShadow(null)});
  score.addEventListener('pointerup',e=>{
    if(!down||down.id!==e.pointerId)return;down=null;cancelAnimationFrame(raf);
    const h=hit(e);
    if(e.pointerType!=='mouse'&&e.pointerType!=='pen'){lastHover=null;st.shadow=null}
    if(!h){if(st.sel){st.sel=null;paint()}else paintOverlay();return}
    tapAt(h);
    if(e.pointerType==='mouse'||e.pointerType==='pen'){lastHover={clientX:e.clientX,clientY:e.clientY};st.shadow=shadowFor(hit(lastHover))}
    paintOverlay();
  });
  root.addEventListener('keydown',e=>{
    if(e.target.closest('input,select,textarea,summary'))return;
    if(e.target.closest('button')&&(e.key==='Enter'||e.key===' '))return;
    const k=e.key,c=e.code||'',ctl=e.ctrlKey||e.metaKey;let done=true;
    const dig=/^Digit(\d)$/.exec(c)||/^Numpad(\d)$/.exec(c),num=dig?dig[1]:/^\d$/.test(k)?k:null;
    if(ctl&&(k==='z'||k==='Z'))e.shiftKey?redo():undo();
    else if(ctl&&(k==='y'||k==='Y'))redo();
    else if(ctl&&num==='3')toggleTup();
    else if(ctl&&k==='ArrowUp')pitch('oct',1);
    else if(ctl&&k==='ArrowDown')pitch('oct',-1);
    else if(e.altKey&&num&&+num>=1)interval(+num,e.shiftKey);
    else if(e.altKey&&k==='ArrowUp')pitch('step',1);
    else if(e.altKey&&k==='ArrowDown')pitch('step',-1);
    else if(ctl||e.altKey)done=false;
    else if(/^[a-gA-G]$/.test(k)){if(e.shiftKey)chordLetter(k.toUpperCase());else letter(k.toUpperCase())}
    else if(num&&KEYDUR[num]&&!e.shiftKey)setDur(KEYDUR[num],0);
    else if(num==='0'&&!e.shiftKey)rest();
    else if(num&&!e.shiftKey)say(num==='1'?'Hemidemisemiquavers aren’t available':'Breves and longs aren’t available');
    else if(k==='.')toggleDot(1);
    else if(k==='+')tie();
    else if(k==='#')setAcc(1);
    else if(k==='-'||k==='_')setAcc(-1);
    else if(k==='=')setAcc(0);
    else if(k==='ArrowUp')pitch('semi',1);
    else if(k==='ArrowDown')pitch('semi',-1);
    else if(k==='ArrowLeft')move(-1);
    else if(k==='ArrowRight')move(1);
    else if(k==='Backspace'||k==='Delete')del();
    else if(k==='Escape'&&(st.sel||st.chord)){st.chord=false;deselect();paintBar()}
    else done=false;
    if(done){e.preventDefault();e.stopPropagation()}
  });
  // Shift+letter: add that note to the chord just entered (MuseScore)
  function chordLetter(L){
    const t=target();if(!t||!t.e.notes){letter(L);return}
    const top=t.e.notes[t.e.notes.length-1];let best=null;for(let o=0;o<10;o++){const d=o*7+M.STEPS.indexOf(L);if(d>M.dn(top)&&(best==null||d<best))best=d}
    if(best==null)return;const q=M.fromDn(best);snap();t.e.notes.push({step:q.step,oct:q.oct,alter:M.keyMap(fig.key)[q.step]||0,tie:false});t.e.notes.sort((a,c)=>M.dn(a)-M.dn(c));changed();say('Chord: '+M.eventLabel(t.e));
  }

  /* ---------- setup (edit mode) ---------- */
  function paintSetup(){
    const box=root.querySelector('.med-setup-b');if(!box||box.contains(document.activeElement))return;
    const CL=M.CLEFS,clefOpts=c=>Object.keys(CL).map(k=>`<option value="${k}"${k===c?' selected':''}>${CL[k].label}</option>`).join('');
    const html=`<div class="mset-row"><label>Preset <select data-set="preset"><option value="">Choose…</option>${Object.entries(M.PRESETS).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('')}</select></label>
<label>Key <select data-set="key">${Object.entries(M.KEY_NAMES).sort((a,b)=>a[0]-b[0]).map(([k,n])=>`<option value="${k}"${+k===fig.key?' selected':''}>${n}</option>`).join('')}</select></label>
<label>Time <select data-set="tnum">${Array.from({length:12},(_,i)=>`<option${i+1===fig.time[0]?' selected':''}>${i+1}</option>`).join('')}</select> / <select data-set="tden">${[2,4,8,16].map(d=>`<option${d===fig.time[1]?' selected':''}>${d}</option>`).join('')}</select></label>
<label>Bars <select data-set="bars">${Array.from({length:Math.max(12,fig.bars)},(_,i)=>`<option${i+1===fig.bars?' selected':''}>${i+1}</option>`).join('')}</select></label>
<label>Join <select data-set="group">${[['auto','Auto'],['bracket','Bracket'],['brace','Brace'],['none','None']].map(([v,n])=>`<option value="${v}"${v===fig.group?' selected':''}>${n}</option>`).join('')}</select></label></div>
<div class="mset-staves">${fig.staves.map((s,i)=>`<div class="mset-st" data-s="${i}"><span class="msn">${i+1}</span><input data-set="name" value="${esc(s.name)}" placeholder="Instrument (optional)" maxlength="30" aria-label="Stave ${i+1} instrument name"><select data-set="clef" aria-label="Stave ${i+1} clef">${clefOpts(s.clef)}</select>
<button type="button" class="mb t sm" data-set="upst" ${i?'':'disabled'} aria-label="Move stave ${i+1} up">↑</button><button type="button" class="mb t sm" data-set="rmst" ${fig.staves.length>1?'':'disabled'} aria-label="Remove stave ${i+1}">✕</button></div>`).join('')}
<button type="button" class="btn small" data-set="addst" ${fig.staves.length>=6?'disabled':''}>+ Add stave</button></div>`;
    if(box._html!==html){box.innerHTML=html;box._html=html}
  }
  if(mode==='edit'){
    const box=root.querySelector('.med-setup-b');
    box.addEventListener('change',e=>{
      const t=e.target,k=t.dataset.set,row=t.closest('[data-s]'),i=row?+row.dataset.s:-1;snap();
      if(k==='preset'&&M.PRESETS[t.value]){const p=M.PRESETS[t.value];const keep=fig.staves.map(s=>s.bars);fig.staves=p.staves.map((s,j)=>({name:s.name,clef:s.clef,bars:keep[j]||[]}));fig.group=p.group||'auto'}
      else if(k==='key')fig.key=+t.value;
      else if(k==='tnum')fig.time=[+t.value,fig.time[1]];
      else if(k==='tden')fig.time=[fig.time[0],+t.value];
      else if(k==='bars')fig.bars=+t.value;
      else if(k==='group')fig.group=t.value;
      else if(k==='name')fig.staves[i].name=t.value.slice(0,30);
      else if(k==='clef')fig.staves[i].clef=t.value;
      fig=M.normalise(fig);st.sel=null;st.last=null;st.cur={s:Math.min(st.cur.s,fig.staves.length-1),b:Math.min(st.cur.b,fig.bars-1)};
      t.blur();st.sp=0;changed();
    });
    box.addEventListener('click',e=>{
      const t=e.target.closest('button');if(!t)return;const k=t.dataset.set,row=t.closest('[data-s]'),i=row?+row.dataset.s:-1;
      if(k==='addst'){snap();fig.staves.push({name:'',clef:'treble',bars:[]});}
      else if(k==='rmst'){snap();fig.staves.splice(i,1)}
      else if(k==='upst'&&i>0){snap();const a=fig.staves;[a[i-1],a[i]]=[a[i],a[i-1]]}
      else return;
      fig=M.normalise(fig);st.sel=null;st.last=null;st.cur={s:0,b:0};st.sp=0;changed();
    });
  }

  addEventListener('resize',onResize);let rT=0;function onResize(){clearTimeout(rT);rT=setTimeout(()=>{st.sp=0;lastSvg='';paint()},150)}
  // the caret starts after the last note of the first stave
  (function initCaret(){const sv=fig.staves[0];for(let b=fig.bars-1;b>=0;b--)if(sv.bars[b].length){st.cur={s:0,b};const i=sv.bars[b].length-1;if(sv.bars[b][i].notes)st.last={s:0,b,i};if(appendIndex(fig,0,b)<0&&b+1<fig.bars)st.cur={s:0,b:b+1};return}})();
  paint();
  return{
    get fig(){return fig},
    set(f){fig=M.normalise(f);st.lockSig=lockSig(fig);st.safe=JSON.stringify(fig);st.sel=null;st.last=null;st.cur={s:0,b:0};st.hist=[];st.fut=[];st.sp=0;paint()},
    replace(f){snap();fig=M.normalise(f);st.sel=null;st.last=null;st.sp=0;st.lockSig=lockSig(fig);changed()},
    paint,undo,redo,focus(){score.focus({preventScroll:true})},
    destroy(){removeEventListener('resize',onResize);root.remove()},
    _hit:hit,_tap:tapAt,_st:st,el:root,
  };
}
Object.assign(M,{createEditor,noteInput:NI});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
