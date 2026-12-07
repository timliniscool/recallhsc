/* RecallHSC Music · Aural: the answer sheet for melodic dictation (global RecallAural.sheet, or module.exports).
   One fixed sheet, as on an exam paper: exactly the excerpt's bars, numbered (an upbeat bar is marked "upbeat"), the
   clef, key and time the teacher's sheet prints, and the given material printed in its bar: given notes with their
   values, stemless heads (the pitch is given, the student writes the value), rhythm printed above the stave (the
   student writes the pitches), printed rests. Gaps are left empty for writing, sized by how many notes go in them.

   plan(entry, fig, {pickup}) -> P     the sheet for a library entry (entry.blank, see library.json) or, with no blank, a
                                       practice melody (its first note given)
   P = {fig (the melody, stave 1 in the sheet's clef), bars, pickup, time ([n,d] or null: not printed), extra,
        items[s][b] = [{k:'gap'|'note'|'rest'|'head'|'rhy', i (the melody event it stands for, or -1), t, ev}],
        given {'s:b:i': 'all'|'pitch'|'rhythm'}, label(b) ('upbeat' | '1'…), count[b] (melody events, most of any stave)}
   draw(P, {width (px), sp, read, marks, breaks, barW}) -> {svg, L, sp, D, src, breaks, barW}   the sheet engraved with
                                       the app's renderer (js/music/render.js); L is the writing pad's layout
   segments(P, S) -> [s][b] = [{k, item, x, x0, x1}]   where each item sits on the drawn sheet (for reading the ink)
   headValues(strokes, P, S) -> {used:Set, vals:Map('s:b:k' -> {dur,dots})}   stems drawn on printed stemless heads
   merge(P, S, rd, hv) -> figure    the reading of the ink with the given material put back (locked)
   prefill(P) -> figure             the tap editor's starting answer (given material locked)
   write(P) -> figure               what the student writes (the reader's expected figure: the given material taken out)
   mark(P, got) -> match result     marked note by note; the given notes are never marked
   explain(P, got, res) -> [{b, text}]   one line per wrong bar */
(function(A){
'use strict';
const M=typeof RecallMusic!=='undefined'?RecallMusic:(typeof require!=='undefined'?(require('../music/figure.js'),require('../music/render.js'),require('../music/match.js')):null);
if(typeof require!=='undefined'&&!A.parseMusic)require('./notation.js');
const clone=o=>JSON.parse(JSON.stringify(o));
const T=e=>M.ticks(e);
const DUR={w:'w',h:'h',q:'q',e:'8',s:'16',t:'32',x:'64'}; // x: a hemidemisemiquaver, printed rhythm only
const NOTE=/^([A-G])(bb|##|b|#|n|x)?(\d)([whqest])(\.{0,2})(~?)$/,HEAD=/^([A-G])(bb|##|b|#|n|x)?(\d)(o?)$/,RHY=/^X([whqestx]?)(\.{0,2})(~?)$/,REST=/^r([whqest])(\.{0,2})$/;
const PER=3.6,MINBAR=22; // staff spaces per handwritten note; the narrowest bar

/* ---------- the plan ---------- */
function tokens(bar){return bar.replace(/(\d)\(/g,' $1( ').replace(/\)/g,' ) ').split(/\s+/).filter(Boolean)}
function parseItems(bar,o){
  const out=[];let tup=null;
  for(const tok of tokens(bar)){
    let m;
    if(/^\[.*\]$/.test(tok))continue;                       // time, key and clef changes: the melody has them
    if((m=/^(\d)\($/.exec(tok))){tup=+m[1];continue}
    if(tok===')'){tup=null;continue}
    const tp=tup?[tup,tup===3?2:tup===5||tup===6||tup===7?4:tup===2?3:2]:null;
    if(tok==='_'){out.push({k:'gap'});continue}
    if((m=RHY.exec(tok))){out.push(m[1]?{k:'rhy',dur:DUR[m[1]],dots:m[2].length,tie:!!m[3],tup:tp}:{k:'rhy',nov:true,tup:tp});continue} // X alone: a head with no stem above the stave
    if(tok==='R'){out.push({k:'rest',whole:true});continue}
    if((m=REST.exec(tok))){out.push({k:'rest',dur:DUR[m[1]],dots:m[2].length,tup:tp});continue}
    // a chord printed with the given note: Eb5q+Eb4+G3 (the extra notes are shown, not marked)
    const parts=tok.split('+'),main=parts[0],ex=parts.slice(1).map(x=>/^([A-G])(bb|##|b|#|n|x)?(\d)$/.exec(x)).filter(Boolean).map(x=>({step:x[1],acc:x[2]||'',oct:+x[3]}));
    // a printed head with printed rhythm above it: C4=Xt.
    const hr=/^(.+)=X([whqestx]?)(\.{0,2})$/.exec(main);
    if(hr&&(m=HEAD.exec(hr[1]))){out.push({k:'head',step:m[1],oct:+m[3],open:!!m[4],tok:hr[1],above:hr[2]?{dur:DUR[hr[2]],dots:hr[3].length}:{nov:true}});continue}
    if((m=NOTE.exec(main))){out.push({k:'note',step:m[1],oct:+m[3],dur:DUR[m[4]],dots:m[5].length,tup:tp,tok:main,extra:ex.length?ex:null});continue}
    if((m=HEAD.exec(main))){out.push({k:'head',step:m[1],oct:+m[3],open:!!m[4],tok:main.replace(/o$/,'')});continue}
    out.push({k:'gap',bad:tok});
  }
  return out;
}
// loose: a note of the right pitch with another value, or a rest of another length (the sheet and the transcription
// disagree on a value: the melody, which the recording plays, wins)
function fits(it,e,loose){
  if(!e)return false;
  if(it.k==='rest')return!!e.rest&&(loose||it.whole||(e.dur===it.dur&&(e.dots|0)===it.dots));
  if(e.rest)return false;
  if(it.k==='rhy')return loose||it.nov||(e.dur===it.dur&&(e.dots|0)===it.dots);
  const n=e.notes[0];
  if(it.k==='head')return e.notes.some(x=>x.step===it.step&&x.oct===it.oct);
  return n.step===it.step&&n.oct===it.oct&&(loose||(e.dur===it.dur&&(e.dots|0)===it.dots));
}
// the given items of one bar -> the melody's events: the run before the first gap from the start, the run after the
// last gap from the end, runs between gaps wherever they first fit
function align(items,E){
  const runs=[];let cur=[];items.forEach((it,k)=>{if(it.k==='gap'){runs.push(cur);cur=[]}else cur.push(k)});runs.push(cur);
  const at=new Map();let lo=0,hi=E.length;
  const first=runs[0],last=runs.length>1?runs[runs.length-1]:[];
  first.forEach((k,j)=>{if(j<E.length&&(fits(items[k],E[j])||fits(items[k],E[j],true)))at.set(k,j)});lo=first.length;
  if(runs.length===1)return at;
  last.slice().reverse().forEach((k,j)=>{const i=E.length-1-j;if(i>=lo&&(fits(items[k],E[i])||fits(items[k],E[i],true)))at.set(k,i)});hi=E.length-last.length;
  for(const run of runs.slice(1,-1)){if(!run.length)continue;
    for(let i=lo;i+run.length<=hi;i++){if(run.every((k,j)=>fits(items[k],E[i+j]))){run.forEach((k,j)=>at.set(k,i+j));lo=i+run.length;break}}}
  return at;
}
function plan(entry,fig,o){
  o=o||{};const bl=entry&&entry.blank;
  const f=clone(fig),N=f.staves.length;
  if(bl&&M.CLEFS[bl.clef])f.staves[0].clef=bl.clef;
  const P={fig:f,bars:f.bars,pickup:bl?!!bl.pickup:!!o.pickup,extra:bl&&bl.extra||null,items:[],given:{},count:[],src:bl?'blank':'first'};
  P.time=bl?(bl.time?A.parseTime(bl.time):null):f.time;
  // what else the sheet prints on the melody stave: C or cut C, repeats and double bars, 1st/2nd-time brackets,
  // fermatas, a second part (not drawn yet)
  P.timeSym=bl&&P.time&&(bl.timeSym==='common'||bl.timeSym==='cut')?bl.timeSym:null;
  P.barlines={};for(const x of bl&&bl.barlines||[]){const z=P.barlines[x.b]=P.barlines[x.b]||{};if(x.start)z.start=x.start;if(x.end)z.end=x.end}
  P.voltas=(bl&&bl.voltas||[]).map(v=>({from:v.from,to:v.to,n:v.n,closed:!!v.closed}));
  P.voice2=!!(bl&&bl.voice2);
  const barTxt=bl?bl.music.split('|').map(s=>s.trim()):null;
  for(let s=0;s<N;s++){
    const rows=[];
    for(let b=0;b<f.bars;b++){
      const E=f.staves[s].bars[b]||[],on=[];let t=0;for(const e of E){on.push(t);t=Math.round((t+T(e))*1000)/1000}
      const end=t||M.barTicksAt(f,b);
      let items;
      if(s>0)items=[{k:'gap'}];
      else if(bl){items=parseItems(barTxt[b]||'_');const pr=items.filter(it=>it.k!=='gap');for(const fm of bl.fermatas||[])if(fm.b===b){if(fm.k!=null&&pr[fm.k])pr[fm.k].fermata=true;else (P.endFermata=P.endFermata||[]).push(b)}}
      else items=b===0&&E.length?[{k:E[0].rest?'rest':'note',dur:E[0].dur,dots:E[0].dots|0},{k:'gap'}]:[{k:'gap'}];
      let at=s>0?new Map():bl?align(items,E):new Map(b===0&&E.length?[[0,0]]:[]);
      // printed material the melody doesn't have: extra printed rests in a bar of rest are left out; any other mismatch
      // (the sheet is of another version of the excerpt) leaves the bar empty, so nothing contradicts the recording
      const lost=items.map((it,k)=>it.k!=='gap'&&!at.has(k)?k:-1).filter(k=>k>=0);
      if(lost.length&&lost.every(k=>items[k].k==='rest')&&E.every(e=>e.rest)){
        // a bar of rest printed with other rests than the transcription's: drawn as printed, given as the melody has it
        let t0=0;(P.show=P.show||{})[b]=items.filter(it=>it.k==='rest').map(it=>{const ev=standIn(it,f.key);const z={k:'rest',ev,t:t0,i:-1};t0+=T(ev);return z});
        items=E.map(()=>({k:'rest'}));at=new Map(E.map((_,j)=>[j,j]))}
      else if(lost.length&&items.every(it=>it.k==='rest'&&it.whole||it.k==='gap')){items=[{k:'gap'}];at=new Map();(P.barRests=P.barRests||[]).push(b)}
      else if(lost.length){items=[{k:'gap'}];at=new Map();(P.mismatch=P.mismatch||[]).push(b)}
      items.forEach((it,k)=>{it.i=at.has(k)?at.get(k):-1;if(it.i>=0){it.t=on[it.i];it.ev=E[it.i]}});
      // melody notes before the first printed item or after the last with no gap marked there: the student writes
      // them, so there is room for them (an upbeat printed as just its first head)
      if(s===0&&items.length){const f0=items[0],l0=items[items.length-1];
        if(l0.k!=='gap'&&l0.i>=0&&l0.i<E.length-1)items.push({k:'gap',i:-1});
        if(f0.k!=='gap'&&f0.i>0)items.unshift({k:'gap',i:-1})}
      // onsets of what couldn't be matched (none in the library): after the item before it
      let tt=0;items.forEach(it=>{if(it.k==='gap')return;if(it.i<0){it.t=tt;it.ev=standIn(it,f.key)}tt=it.t+T(it.ev)});
      // gaps: from the end of the item before to the start of the item after; how many melody notes they hold
      items.forEach((it,k)=>{if(it.k!=='gap')return;const prev=items.slice(0,k).reverse().find(x=>x.k!=='gap'),next=items.slice(k+1).find(x=>x.k!=='gap');
        it.t=prev?Math.round((prev.t+T(prev.ev))*1000)/1000:0;it.end=next?next.t:end;
        const i0=prev&&prev.i>=0?prev.i+1:prev?E.findIndex((_,j)=>on[j]>=it.t-.01):0,i1=next&&next.i>=0?next.i:next?E.findIndex((_,j)=>on[j]>=it.end-.01):E.length;
        it.n=Math.max(0,(i1<0?E.length:i1)-i0);it.dur=Math.max(0,Math.round((it.end-it.t)*1000)/1000)});
      for(const it of items)if(it.i>=0&&it.k!=='gap')P.given[s+':'+b+':'+it.i]=it.k==='head'?'pitch':it.k==='rhy'?'rhythm':'all';
      rows.push(items);
      P.count[b]=Math.max(P.count[b]||0,E.length);
    }
    P.items.push(rows);
  }
  // the teacher's numbering: an upbeat marked, or (firstUnnumbered) a first bar left unnumbered
  P.label=b=>P.pickup?(b===0?'upbeat':String(b)):bl&&bl.firstUnnumbered?(b===0?'':String(b)):String(b+1);
  P.barName=b=>P.pickup&&b===0?'Upbeat':P.label(b)?'Bar '+P.label(b):'The first bar';
  P.shown=P.pickup?P.bars-1:P.bars;
  return P;
}
// a given item the melody doesn't have (a mismatch between the sheet and the transcription): drawn as printed
function standIn(it,key){
  if(it.k==='rest')return{dur:it.dur||'w',dots:it.dots|0,rest:true};
  if(it.k==='rhy')return{dur:it.dur,dots:it.dots,notes:[{step:'B',oct:4,alter:0,tie:it.tie}]};
  const r=A.parseMusic(it.tok.replace(HEAD,'$&q'),{key});const e=r.fig.staves[0].bars[0][0];
  if(it.k==='head')e.nov=true;return e;
}

/* ---------- drawing ---------- */
// the room printed rhythm takes (the student writes a head under each note)
const rhyW=it=>it.k==='rest'?Math.max(3,1.2+M.ticks(it.ev)/16*2.2):Math.max(3.6,1.2+M.ticks(it.ev)/16*2.2);
// is the printed rest at k between printed rhythm (or in a tuplet with it)?
// (a rest in a tuplet with printed rhythm; any other printed rest stays on the stave)
function rhyRest(items,k){const near=d=>{for(let j=k+d;j>=0&&j<items.length;j+=d){const z=items[j];if(z.k==='gap')return false;if(z.k!=='rest')return z.k==='rhy'}return false};
  return!!(items[k].ev&&items[k].ev.tup)&&(near(-1)||near(1))}
// printed rhythm drawn with the value the sheet prints (it can differ from the transcription's, e.g. an ornament)
const showOf=(it,e)=>it.nov?{rhyNov:true}:(it.k==='rhy'||it.k==='note')&&it.dur&&(it.dur!==e.dur||(it.dots|0)!==(e.dots|0))?{showDur:it.dur,showDots:it.dots|0}:{};
// the display figure: given material as printed, gaps as hidden spacers that take the width to write in
function display(P,gw){
  const f=P.fig,src=[],ferm=[];
  // clef changes, less any to the clef already in force (the sheet may start in the clef the melody changes to)
  const cc=[];f.staves.forEach((st,s)=>{let c=st.clef;for(const x of M.clefChanges(f).filter(x=>x.s===s).sort((a,b)=>a.b-b.b||a.t-b.t)){if(x.clef!==c)cc.push(x);c=x.clef}});
  const D={key:f.key,keys:f.keys,time:f.time,times:f.times,bars:f.bars,group:f.staves.length>1?'bracket':'none',staves:f.staves.map((st,s)=>{
    const c=cc.filter(x=>x.s===s).map(x=>({b:x.b,t:x.t,clef:x.clef}));const r={name:'',clef:st.clef,bars:[]};if(c.length)r.cc=c;return r})};
  P.items.forEach((rows,s)=>{src.push([]);rows.forEach((items0,b)=>{const items=s===0&&P.show&&P.show[b]?P.show[b]:items0;
    const bar=[],map=[];
    items.forEach((it,k)=>{
      const push=e=>{delete e.clef;bar.push(e);map.push(k)};
      if(it.k==='gap'){
        const ps=it.dur>0?M.splitTicks(it.dur):[];
        const w=s===0?(gw&&gw[b]&&gw[b][k]!=null?gw[b][k]:Math.max(5,it.n*PER+1.6)):null;
        if(!ps.length){if(w!=null&&bar.length){const z=bar[bar.length-1];z.gw=(z.gw||0)+w}return}
        ps.forEach((d,j)=>{const e={dur:d.dur,dots:d.dots,rest:true,hide:true};if(j===0&&w!=null)e.gw=w;else if(w!=null)e.gw=0;push(e)});return}
      const e=clone(it.ev);
      if(it.fermata&&s===0)ferm.push({b,i:bar.length,above:it.k==='rhy'?10:1.6});
      if(it.k==='rhy'){push(Object.assign({dur:e.dur,dots:e.dots|0,tup:e.tup,rest:true,hide:true,rhy:true,rtie:!!(e.notes&&e.notes.some(n=>n.tie)),gw:rhyW(it)},showOf(it,e)));return}
      if(it.k==='head'){e.nov=true;if(it.open)e.openHead=true;if(e.notes)e.notes.forEach(n=>n.tie=false);
        if(it.above)Object.assign(e,{rhy:true,rtie:false,gw:rhyW(it)},it.above.nov?{rhyNov:true}:(it.above.dur!==it.ev.dur||it.above.dots!==(it.ev.dots|0))?{showDur:it.above.dur,showDots:it.above.dots}:{})}
      // a tie from a printed note into the space to write in isn't printed
      if(items[k+1]&&items[k+1].k==='gap'&&e.notes&&!(it.tok&&/~$/.test(it.tok)))e.notes.forEach(n=>n.tie=false); // unless the sheet prints it (~)
      if(it.k==='note'){Object.assign(e,showOf(it,it.ev));if(it.extra){const km=M.keyMap(M.keyAt(f,b));for(const x of it.extra){const ACCV={'':null,'#':1,'b':-1,'n':0,'x':2,'##':2,'bb':-2};e.notes.push({step:x.step,oct:x.oct,alter:ACCV[x.acc]!=null?ACCV[x.acc]:km[x.step]||0,tie:false})}e.notes.sort((a,c)=>M.dn(a)-M.dn(c))}}
      // a printed rest among printed rhythm is part of that rhythm: drawn on its line above the stave
      if(it.k==='rest'&&rhyRest(items,k)){push({dur:e.dur,dots:e.dots|0,tup:e.tup,rest:true,hide:true,rhyRest:true,gw:rhyW(it)});return}
      push(e);
    });
    D.staves[s].bars.push(bar);src[s].push(map);
  })});
  for(const b of P.endFermata||[])ferm.push({b,above:hasRhy(P,b)?10:1.6});
  return{D,src,ferm};
}
const ROOM={above:6,rhy:10.5,below:4.5,between:9,gap:1.2};
function hasRhy(P,b){return P.items[0][b].some(it=>it.k==='rhy'||it.above)}
function drawOpts(P,o,extra){
  return Object.assign({hint:'full',sp:o.sp||15,fixed:true,noTime:!P.time,final:true,shrink:true,tight:true,label:o.label||'Answer sheet',
    room:(si,sy)=>({above:sy.bars.some(x=>hasRhy(P,x.b))?ROOM.rhy:ROOM.above,below:ROOM.below,between:ROOM.between}),sysGap:ROOM.gap,
    barLabels:b=>P.label(b),rhythmAbove:7,timeSym:P.timeSym,barlines:P.barlines,voltas:P.voltas,barRests:P.barRests},extra);
}
// the narrowest each bar can be (its printed material, never under 22 staff spaces) and the share it would like (by
// how many notes the melody has in it)
function widths(P){
  const g0=P.items[0].map(items=>{const o={};items.forEach((it,k)=>{if(it.k==='gap')o[k]=3});return o}); // gaps at their narrowest
  const {D}=display(P,g0),L0=M.layout(D,drawOpts(P,{},{maxW:1e7}));
  const nat=[],min=[],want=[];for(const sy of L0.systems)for(const bar of sy.bars)nat[bar.b]=bar.x1-bar.x0;
  for(let b=0;b<P.bars;b++){min[b]=Math.max(MINBAR,nat[b]);want[b]=Math.max(min[b],P.count[b]*PER+4)}
  return{nat,min,want,pre1:L0.systems[0].prefix,preN:L0.prefixN};
}
// the room in each bar's gaps: what the printed material leaves, shared by how many notes go in each gap
function gapWidths(P,nat,barW){ // nat: the bars' widths with each gap 3 staff spaces wide
  const gw=[];
  for(let b=0;b<P.bars;b++){
    const items=P.items[0][b],gaps=items.map((it,k)=>it.k==='gap'?k:-1).filter(k=>k>=0),extra=barW[b]-nat[b];
    gw[b]={};const base=k=>Math.max(1,items[k].n),tot=gaps.reduce((a,k)=>a+base(k),0);
    for(const k of gaps)gw[b][k]=3+(extra>0?extra*base(k)/tot:0);
  }
  return gw;
}
// lines: as many bars as fit at their narrowest at spMin px per staff space (evened out over the lines); the staff space
// then grows a little where there is room, and each line's width is shared out by note count (no bar under its narrowest)
function systems(P,W,width,o){
  o=o||{};const spMin=spMinOf(width,o),spMax=o.spMax||17,{min,want,pre1,preN}=W;
  const fit=()=>{const lim=width/spMin-.35,br=[];let used=pre1,n=0;for(let b=0;b<P.bars;b++){if(n&&used+min[b]>lim){br.push(b);used=preN;n=0}used+=min[b];n++}return br};
  const breaks=fit();
  const lines=br=>{const st=[0,...br,P.bars],out=[];for(let k=0;k+1<st.length;k++){const bs=[];for(let b=st[k];b<st[k+1];b++)bs.push(b);out.push({pre:k?preN:pre1,bs})}return out};
  const lineMin=ln=>ln.pre+ln.bs.reduce((a,b)=>a+min[b],0);
  const nSys=breaks.length+1,per=Math.ceil(P.bars/nSys),even=[];for(let b=per;b<P.bars;b+=per)even.push(b);
  const br=even.length===breaks.length&&Math.max(...lines(even).map(lineMin))<=width/spMin-.35?even:breaks;
  const L=lines(br),tight=Math.max(...L.map(lineMin));
  // as much as fits; a little slack (12%) so bars with more notes can take more room
  const sp=Math.max(spMin,Math.min(spMax,width/(tight*1.12+.35),width/(tight+.35)));
  const avail=width/sp-.4,barW=[];
  for(const ln of L){
    let room=avail-ln.pre,todo=ln.bs.slice();
    for(let it=0;it<5&&todo.length;it++){const tw=todo.reduce((a,b)=>a+want[b],0),low=todo.filter(b=>room*want[b]/tw<min[b]);
      if(!low.length){for(const b of todo)barW[b]=room*want[b]/tw;todo=[];break}
      for(const b of low){barW[b]=min[b];room-=min[b]}todo=todo.filter(b=>!low.includes(b))}
    for(const b of todo)barW[b]=Math.max(min[b],room/todo.length);
  }
  return{breaks:br,sp,barW};
}
const spMinOf=(width,o)=>o&&o.spMin||(width>=600?14:10);
function draw(P,o){
  o=o||{};const width=o.width||800,W=widths(P);
  const sysP=o.breaks&&o.barW?{breaks:o.breaks,sp:o.sp,barW:o.barW}:systems(P,W,width,o);
  const gw=gapWidths(P,W.nat,sysP.barW);
  const {D,src,ferm}=display(P,gw);
  const rm=o.read?applyRead(D,P,o.read,gw,o.status):null;
  const opts=drawOpts(P,o,{sp:sysP.sp,barW:sysP.barW,breaks:sysP.breaks,stretch:width-.4*sysP.sp,maxW:width+1,marks:o.marks||rm,showOk:!!o.status,fermatas:o.read?null:ferm});
  const r=M.render(D,opts);
  return{svg:r.svg,L:r.L,sp:sysP.sp,D,src,breaks:sysP.breaks,barW:sysP.barW,gw,width};
}
// which item of the bar each answer event belongs to: locked events are the printed items, in order; the rest go to the
// gap they follow (or the first gap, before any printed item)
function assign(items,evs){
  const given=items.map((it,k)=>it.k!=='gap'?k:-1).filter(k=>k>=0),gaps=items.map((it,k)=>it.k==='gap'?k:-1).filter(k=>k>=0);
  let gi=0,last=-1;const out=[];
  for(const e of evs){
    if(e.lock&&gi<given.length){last=given[gi++];out.push(last);continue}
    const g=gaps.find(k=>k>last);out.push(g!=null?g:gaps.length?gaps[gaps.length-1]:Math.max(0,last));
  }
  return out;
}
// the reading drawn in the sheet's own bars and gaps: printed items where they were printed, what was read spread over
// the gap it was written in (blue)
// status: {'s:b:i' (the answer's own event): marking status} colours the answer as marked instead of reading blue
function applyRead(D,P,read,gw,status){
  const marks={};
  D.staves.forEach((st,s)=>st.bars.forEach((bar,b)=>{
    const items=P.items[s][b],evs=(read.staves[s]&&read.staves[s].bars[b])||[],who=assign(items,evs),out=[];
    items.forEach((it,k)=>{
      const mine=evs.map((e,i)=>{const c=clone(e);delete c.clef;return{e:c,i}}).filter(x=>who[x.i]===k);
      const w=s===0&&gw&&gw[b]?gw[b][k]:null,mk=(x,k2)=>{marks[k2]=status?status[s+':'+b+':'+x.i]||'extra':'read'};
      if(it.k==='gap'){
        if(!mine.length){const ps=it.dur>0?M.splitTicks(it.dur):[{dur:'q',dots:0}];ps.forEach((d,j)=>out.push(Object.assign({dur:d.dur,dots:d.dots,rest:true,hide:true},w!=null?{gw:j?0:w}:{})));return}
        mine.forEach(x=>{if(w!=null)x.e.gw=w/mine.length;mk(x,s+':'+b+':'+out.length);out.push(x.e)});return}
      mine.forEach(x=>{
        const e=x.e,k2=s+':'+b+':'+out.length;
        if(it.k==='rest'&&s===0&&rhyRest(items,k)){Object.assign(e,{hide:true,rhyRest:true,gw:rhyW(it)})}
        else if(it.k==='rhy'){e.rhy=true;e.rtie=!!(e.notes&&e.notes.some(n=>n.tie));e.gw=rhyW(it);Object.assign(e,showOf(it,it.ev));if(e.notes&&!e.notes.some(n=>n.ph))mk(x,k2)}
        else if(it.k==='head'){if(!e.nov||status)mk(x,k2)}
        else if(!e.lock)mk(x,k2);
        out.push(e)});
    });
    st.bars[b]=out;
  }));
  return marks;
}

/* ---------- where each item sits on the drawn sheet ---------- */
function segments(P,S){
  const HW=M.HEADW||1.18,out=[];
  P.items.forEach((rows,s)=>{out.push([]);rows.forEach((items,b)=>{
    const sy=S.L.systems.find(z=>z.bars.some(x=>x.b===b)),bar=sy&&sy.bars.find(x=>x.b===b);
    const evs=S.L.events.filter(e=>e.s===s&&e.b===b),map=S.src[s][b];
    const segs=items.map((it,k)=>{const i=map.indexOf(k),ev=i>=0?evs.find(e=>e.i===i):null;return{k:it.k,item:k,x:ev?ev.x:null}});
    // gap ranges: from just after the item before to just before the item after
    segs.forEach((g,j)=>{
      if(g.k!=='gap'){if(g.x==null)g.x=bar?bar.x0+1.4:0;g.x0=g.x-.6;g.x1=g.x+HW+.6;return}
      const prev=segs.slice(0,j).reverse().find(z=>z.k!=='gap'&&z.x!=null),next=segs.slice(j+1).find(z=>z.k!=='gap'&&z.x!=null);
      g.x0=prev?prev.x+HW+.6:bar?bar.x0:0;g.x1=next?next.x-.6:bar?bar.x1:0;g.x=g.x0});
    out[s].push({segs,top:sy?sy.staves[s].top:0,x0:bar?bar.x0:0,x1:bar?bar.x1:0});
  })});
  return out;
}

/* ---------- stems written on printed stemless heads ----------
   The head is printed, so the student draws only a stem (and flags, a dot). A tall thin stroke beside the head that
   reaches it is the stem; short strokes at its far end are flags; a small mark just right of the head is a dot. */
function bb(p){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const q of p){if(q[0]<x0)x0=q[0];if(q[0]>x1)x1=q[0];if(q[1]<y0)y0=q[1];if(q[1]>y1)y1=q[1]}return{x0,y0,x1,y1,w:x1-x0,h:y1-y0,cx:(x0+x1)/2,cy:(y0+y1)/2}}
function headValues(strokes,P,S){
  const HW=M.HEADW||1.18,segs=segments(P,S),used=new Set(),vals=new Map(),B=strokes.map(bb);
  P.items.forEach((rows,s)=>rows.forEach((items,b)=>items.forEach((it,k)=>{
    if(it.k!=='head'||!it.ev||!it.ev.notes)return;
    const g=segs[s][b].segs[k],top=segs[s][b].top,clef=M.clefAt(P.fig,s,b,it.i>=0?it.i:null);
    const ys=it.ev.notes.map(n=>top+4-M.posOf(n,clef)/2),hy0=Math.min(...ys),hy1=Math.max(...ys),hx=g.x;
    let stem=-1;
    B.forEach((q,i)=>{if(used.has(i)||stem>=0)return;if(q.h>=2&&q.w<=Math.max(.9,q.h*.3)&&q.cx>=hx-.7&&q.cx<=hx+HW+.8&&q.y0<=hy1+.9&&q.y1>=hy0-.9&&(q.y0<hy0-1.4||q.y1>hy1+1.4))stem=i});
    if(stem<0)return;
    used.add(stem);const st=B[stem],up=st.y0<hy0-1.4&&!(st.y1>hy1+1.4&&st.y1-hy1>hy0-st.y0),end=up?st.y0:st.y1;
    let flags=0,dots=0;
    B.forEach((q,i)=>{if(used.has(i))return;
      const nearEnd=q.x0>=st.cx-.4&&q.x0<=st.cx+1.4&&q.w<=2.6&&(up?q.y0<=end+1.2&&q.y1>=end-.6&&q.cy<=end+2.4:q.y1>=end-1.2&&q.y0<=end+.6&&q.cy>=end-2.4);
      if(nearEnd&&q.h<=3.2&&Math.max(q.w,q.h)>=.6){used.add(i);flags+=q.h>2.2&&q.w<1.2?2:1;return}
      if(Math.max(q.w,q.h)<=.55&&q.cx>hx+HW+.15&&q.cx<hx+HW+2&&q.cy>hy0-1&&q.cy<hy1+1){used.add(i);dots++}});
    vals.set(s+':'+b+':'+k,{dur:flags>=3?'32':flags===2?'16':flags===1?'8':'q',dots:Math.min(2,dots)});
  })));
  return{used,vals};
}

/* ---------- figures ---------- */
// what the student writes: the melody without the given material (stemless heads and printed rhythm stay: the student
// writes on them). Clef changes are kept with the staves (cc), as on a blank copy.
function write(P){
  const f=P.fig,W=M.blankOf(f);
  P.items.forEach((rows,s)=>rows.forEach((items,b)=>{const E=f.staves[s].bars[b]||[],gone=new Set(items.filter(it=>it.k!=='gap'&&it.k!=='head'&&it.k!=='rhy'&&it.i>=0).map(it=>it.i));
    W.staves[s].bars[b]=E.filter((_,i)=>!gone.has(i)).map(e=>{const c=clone(e);delete c.clef;return c})}));
  return W;
}
// how long the writing in bar b is (for the reader's barline check): the bar less its printed notes and printed heads
function writtenTicks(P,W,s,b){const heads=P.items[s][b].filter(it=>it.k==='head'&&it.ev).reduce((a,it)=>a+T(it.ev),0);
  return Math.max(1,(W.staves[s].bars[b]||[]).reduce((a,e)=>a+T(e),0)-heads)}
const lockOf=k=>k==='head'?'pitch':k==='rhy'?'rhythm':'all';
// a given item as an answer event: locked; a printed head has no value yet, printed rhythm no pitch yet
function givenEvent(it,clef){
  const e=clone(it.ev);delete e.clef;e.lock=lockOf(it.k);
  if(it.k==='head'){e.nov=true;e.notes.forEach(n=>n.tie=false)}
  if(it.k==='rhy'){const mid=M.fromDn((M.CLEFS[clef]||M.CLEFS.treble).bottom+4);e.notes=[{step:mid.step,oct:mid.oct,alter:0,tie:!!(it.ev.notes&&it.ev.notes.some(n=>n.tie)),ph:true}];delete e.rest}
  return e;
}
const restsOf=t=>t>0?M.splitTicks(Math.round(t*1000)/1000).map(d=>({dur:d.dur,dots:d.dots,rest:true})):[];
// the tap editor's starting answer: the given material in place, rests holding the gaps before it
function prefill(P){
  const f=P.fig,R=M.blankOf(f);
  P.items.forEach((rows,s)=>rows.forEach((items,b)=>{
    const out=[],clef=M.clefAt(f,s,b,-1);const lastGiven=items.map(it=>it.k!=='gap').lastIndexOf(true);
    items.forEach((it,k)=>{
      if(it.k==='gap'){if(k<lastGiven)out.push(...restsOf(it.dur));return}
      const e=givenEvent(it,clef);
      // a printed head takes the room up to the next printed item (the value is the student's to set)
      if(it.k==='head'){const room=nextOnset(items,k)-it.t,d=M.durOfTicks(Math.min(16,room))||M.splitTicks(Math.min(16,room))[0]||{dur:'q',dots:0};e.dur=d.dur;e.dots=d.dots;delete e.tup;
        out.push(e);const left=Math.min(room,nextOnset(items,k,true)-it.t)-T(e);if(k<lastGiven&&left>0)out.push(...restsOf(left));return}
      out.push(e);
    });
    R.staves[s].bars[b]=out;
  }));
  return R;
}
function nextOnset(items,k,given){for(let j=k+1;j<items.length;j++){const it=items[j];if(it.k!=='gap'||!given)return it.t}return items.length?(items[items.length-1].end!=null?items[items.length-1].end:items[items.length-1].t+T(items[items.length-1].ev)):0}

/* the reading of the ink with the given material put back. rd: the reader's result for write(P) (fig + detected, each
   detected event with its x); hv: headValues. Each written event goes to the printed item it was written on (a pitch
   for printed rhythm, a value for a printed head) or to the gap it is in. */
function merge(P,S,rd,hv){
  const f=P.fig,R=M.blankOf(f),segs=segments(P,S),HW=M.HEADW||1.18;
  P.items.forEach((rows,s)=>rows.forEach((items,b)=>{
    const sg=segs[s][b].segs,clef=M.clefAt(f,s,b,-1);
    const D=(rd.detected||[]).filter(e=>e.s===s&&e.b===b).sort((p,q)=>p.x-q.x),got=(rd.fig.staves[s].bars[b]||[]);
    const reads=D.map((d,i)=>({x:d.x,ev:got[i]})).filter(r=>r.ev);
    const onItem=new Map(),inGap=items.map(()=>[]);
    for(const r of reads){
      // on a printed head or printed rhythm (within its column)?
      let best=null;sg.forEach((g,k)=>{if(items[k].k!=='head'&&items[k].k!=='rhy')return;const d=Math.abs(r.x-g.x);if(d<=1.5&&!onItem.has(k)&&(!best||d<best.d))best={k,d}});
      if(best&&!(items[best.k].k==='rhy'&&r.ev.rest)){onItem.set(best.k,r);continue}
      // otherwise the nearest gap (writing outside the gaps goes to the nearest one)
      let gk=-1,gd=1e9;sg.forEach((g,k)=>{if(items[k].k!=='gap')return;const d=r.x<g.x0?g.x0-r.x:r.x>g.x1?r.x-g.x1:0;if(d<gd){gd=d;gk=k}});
      if(gk<0){let nk=0,nd=1e9;sg.forEach((g,k)=>{const d=Math.abs(r.x-g.x);if(d<nd){nd=d;nk=k}});inGap[nk].push(r);continue}
      inGap[gk].push(r);
    }
    const out=[];
    items.forEach((it,k)=>{
      if(it.k!=='gap'){
        const e=givenEvent(it,clef),r=onItem.get(k);
        if(it.k==='head'){const v=hv&&hv.vals.get(s+':'+b+':'+k)||(r&&!r.ev.rest?{dur:r.ev.dur,dots:r.ev.dots|0}:null);if(v){e.dur=v.dur;e.dots=v.dots;delete e.nov;delete e.tup;if(it.ev.tup&&M.ticks({dur:v.dur,dots:v.dots})===M.ticks({dur:it.ev.dur,dots:it.ev.dots|0}))e.tup=it.ev.tup}}
        if(it.k==='rhy'&&r&&r.ev.notes){e.notes=r.ev.notes.map(n=>({step:n.step,oct:n.oct,alter:n.alter|0,tie:e.notes[0].tie}))}
        out.push(e);
      }
      // events left in a gap go there (a printed item's column takes one; more written there are extra notes)
      for(const r of inGap[k]){const e=clone(r.ev);delete e.clef;out.push(e)}
    });
    // a written event on a printed item that had already been given its value: kept as an extra
    R.staves[s].bars[b]=out;
  }));
  return R;
}

/* ---------- marking ---------- */
// handwritten notes only: the given notes are never marked; a printed head with no value written, or printed rhythm
// with no pitch, is wrong in that respect
function forMatch(got){const g=clone(got);g.staves.forEach(st=>st.bars.forEach(bar=>bar.forEach(e=>{if(e.nov)e.dur='none';if(e.notes)e.notes.forEach(n=>{if(n.ph)n.step='?'})})));return g}
function mark(P,got){
  const res=M.match(P.fig,forMatch(got));
  for(const k of Object.keys(P.given)){if(P.given[k]!=='all'||!(k in res.marks))continue;const st=res.marks[k];res.counts[st]--;res.n--;delete res.marks[k]}
  // an extra event paired with nothing that sits on a given note's place can't happen: given notes are in got as printed
  const c=res.counts,score=c.ok+.5*(c.pitch+c.rhythm);
  res.ok=c.ok;res.pct=res.n?Math.max(0,Math.round(100*score/(res.n+.5*c.extra))):0;res.pass=res.pct>=80;
  return res;
}
const ORD=['first','2nd','3rd','4th','5th','6th','7th','8th','9th','10th','11th','12th','13th','14th','15th','16th'];
const accTxt=a=>a===1?'♯':a===-1?'♭':a===2?'𝄪':a===-2?'𝄫':'';
const pn=(n,oct)=>n.step+accTxt(n.alter|0)+(oct?n.oct:'');
function pitchTxt(e,o){if(e.rest)return'a rest';return e.notes.map(n=>pn(n,o)).join('+')}
function valTxt(e){if(e.nov)return null;return(e.dots===2?'double-dotted ':e.dots?'dotted ':'')+(M.DUR_NAME[e.dur]||'note')+(e.tup?' (triplet)':'')}
const art=t=>/^[aeiou]/i.test(t)?'an '+t:'a '+t;
function explain(P,got,res){
  const out=[],f=P.fig;
  for(let b=0;b<f.bars;b++){
    const bits=[];
    f.staves.forEach((st,s)=>{
      const E=st.bars[b]||[],notes=E.map((e,i)=>i).filter(i=>!E[i].rest),rests=E.map((e,i)=>i).filter(i=>E[i].rest);
      const who=i=>{const e=E[i],list=e.rest?rests:notes,j=list.indexOf(i),w=e.rest?'rest':'note';
        return list.length===1?`the ${w}`:j===list.length-1&&j>2?`the last ${w}`:`the ${ORD[j]||(j+1)+'th'} ${w}`};
      const sv=f.staves.length>1?(s?' (lower part)':' (upper part)'):'';
      E.forEach((e,i)=>{const k=s+':'+b+':'+i,m=res.marks[k];if(!m||m==='ok')return;
        const pk=res.pairs&&res.pairs[k],[gs,gb,gi]=pk?pk.split(':').map(Number):[],a=pk?(got.staves[gs].bars[gb]||[])[gi]:null;
        if(m==='missing'){bits.push(`${who(i)}${sv} is missing (${e.rest?art(valTxt(e)+' rest'):art(valTxt(e))+' '+pitchTxt(e)})`);return}
        if(!a)return;
        const samePN=!e.rest&&!a.rest&&a.notes&&pitchTxt(e)===pitchTxt(a),ph=a.notes&&a.notes.some(n=>n.ph);
        const P1=ph?'':pitchTxt(a,samePN),E1=pitchTxt(e,samePN);
        const vE=valTxt(e),vA=valTxt(a);
        if(m==='pitch')bits.push(ph?`${who(i)}${sv} is ${E1}: you didn’t write its pitch`:e.rest||a.rest?`${who(i)}${sv} is ${e.rest?art(vE+' rest'):E1}, you wrote ${a.rest?art(vA+' rest'):P1}`:`${who(i)}${sv} is ${E1}, you wrote ${P1}`);
        else if(m==='rhythm')bits.push(vA?`${who(i)}${sv} is ${art(vE)}, you wrote ${art(vA)}`:`${who(i)}${sv} is ${art(vE)}: you didn’t give it a value`);
        else bits.push(`${who(i)}${sv} is ${art(vE)} ${E1}, you wrote ${a.rest?art(vA+' rest'):ph?'no pitch':(vA?art(vA)+' ':'')+P1}`);
      });
    });
    const ex=res.extra.filter(x=>x.b===b).length;
    if(ex)bits.push(ex===1?'1 extra note':ex+' extra notes');
    if(bits.length)out.push({b,text:`${P.barName(b)}: ${bits.join(' · ')}`});
  }
  return out;
}
A.sheet={writtenTicks,forMatch,assign,plan,draw,segments,headValues,merge,prefill,write,mark,explain,display,widths,ROOM,parseItems};
})(typeof globalThis!=='undefined'?(globalThis.RecallAural=globalThis.RecallAural||{}):this.RecallAural=this.RecallAural||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallAural;
