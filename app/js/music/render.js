/* RecallHSC Music · engraver: a small SVG music renderer for figures (no libraries).
   render(fig, opts) -> {svg, L}
     svg  an <svg> string (scales to its container: width 100%)
     L    layout for hit-testing: {W,H,sp,systems:[{y,x0,x1,prefix,staves:[{top}],bars:[{b,x0,x1,slots:[{t,x}]}]}],
          events:[{s,b,i,x,t,dur}]}
   opts: sp (px per staff space, default 10) · maxW (wrap into systems) · minBarW (staff spaces) · stretch (target width)
         hint 'full'|'a'|'b'|'c' (a: no notes; b: stave lines only; c: nothing but the bounding box)
         marks {'s:b:i': 'ok'|'pitch'|'rhythm'|'missing'} colours events · sel 's:b:i' · cursor {s,b,t} · ghost {s,b,t,pos,dur,dots,rest}
         layers ['sig','heads','rhythm','expr','name'] draws only those layers (learning a figure layer by layer; default all);
         faint [...] draws those layers pale (the layers already learnt, as a guide)
   Music symbols (clefs, time and key signatures, noteheads, rests, flags, accidentals, articulations, dynamics, tuplet
   numbers) are SMuFL glyphs from "RecallHSC Notation" (css/fonts/recall-notation.woff2, a subset of Leland, SIL OFL),
   the engraved look of MuseScore/Finale. Text and glyphs are drawn at ten times their size inside a 0.1 scale: browsers
   lay out very small font sizes badly (letters smeared over each other), and the staff space here is one SVG unit.
   The layout (and so the writing pad and the handwriting reader) doesn't depend on the glyphs. */
(function(M){
'use strict';
const {CLEFS,KEYPOS,ticks,barTicks,keyMap,beamBeat,dn,posOf,groupOf,DUR_TICKS,barTicksAt,timeAt}=M;
const keyAt=(f,b)=>M.keyAt?M.keyAt(f,b):f.key;

/* ---------- geometry helpers ---------- */
function catmull(pts,n){ // sample a Catmull-Rom spline through pts
  const out=[];
  for(let i=0;i<pts.length-1;i++){
    const p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;
    for(let k=0;k<n;k++){const t=k/n,t2=t*t,t3=t2*t;
      out.push([0,1].map(j=>.5*((2*p1[j])+(-p0[j]+p2[j])*t+(2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2+(-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3)))}
  }
  out.push(pts[pts.length-1]);return out;
}
/* sweep a broad pen along a spline: width wmin..wmax depending on direction (nib angle), tapering at the ends */
function brush(pts,o){
  o=o||{};const wmin=o.wmin??.09,wmax=o.wmax??.34,nib=o.nib??-0.6,taper=o.taper??.15,taperEnd=o.taperEnd??taper;
  const P=catmull(pts,o.n||10),L=[],R=[],N=P.length;
  for(let i=0;i<N;i++){
    const a=P[Math.max(0,i-1)],b=P[Math.min(N-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
    const ang=Math.atan2(dy,dx);let w=wmin+(wmax-wmin)*Math.abs(Math.sin(ang-nib));
    const f=i/(N-1);if(f<taper)w*=.35+.65*f/taper;if(1-f<taperEnd)w*=.35+.65*(1-f)/taperEnd;
    if(o.wfn)w=o.wfn(f,w);
    const nx=-dy/len*w/2,ny=dx/len*w/2;L.push([P[i][0]+nx,P[i][1]+ny]);R.push([P[i][0]-nx,P[i][1]-ny]);
  }
  return'M'+L.concat(R.reverse()).map(p=>p[0].toFixed(3)+' '+p[1].toFixed(3)).join('L')+'Z';
}
const circ=(x,y,r)=>`M${(x-r).toFixed(3)} ${y.toFixed(3)}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
// glyph paths in staff spaces; origin as noted, y down
const G={};
// treble clef: origin x = left edge, y = top staff line; the spiral sits on the G line (y=3)
G.treble=brush([[1.62,3.05],[1.05,2.75],[1.25,2.05],[2.15,2.25],[2.5,3.2],[2.05,4.05],[1.1,4.2],[.42,3.55],[.45,2.45],[1.15,1.45],[1.95,.55],[2.25,-.55],[2.05,-1.55],[1.62,-1.75],[1.32,-1.0],[1.36,.4],[1.6,2.6],[1.85,4.6],[1.82,5.35],[1.4,5.75],[.95,5.55]],{wmin:.1,wmax:.36,nib:-.35,taper:.06,taperEnd:.02})+circ(1.05,5.38,.34);
G.bass=brush([[.52,1.0],[.7,.3],[1.4,.02],[2.15,.35],[2.45,1.2],[2.15,2.25],[1.45,3.05],[.35,3.75]],{wmin:.1,wmax:.42,nib:-1.3,taper:.02,taperEnd:.2})+circ(.62,1.02,.38)+circ(2.95,.52,.19)+circ(2.95,1.48,.19);
// C clef: origin left edge, y = the clef's centre line
G.cclef=(()=>{
  const up=[[.98,-.05],[1.4,-.6],[1.95,-.72],[2.4,-1.35],[2.15,-1.95],[1.55,-1.85]],dn2=up.map(p=>[p[0],-p[1]]);
  return`M0 -2h.48v4H0Z M.68 -2h.16v4H.68Z `+brush(up,{wmin:.1,wmax:.38,nib:.3,taper:.02,taperEnd:.02})+brush(dn2,{wmin:.1,wmax:.38,nib:-.3,taper:.02,taperEnd:.02})+circ(1.58,-1.72,.3)+circ(1.58,1.72,.3);
})();
G.sharp=`M-.55 -.25L.55 -.6v.4L-.55 .15Z M-.55 .65L.55 .3v.4L-.55 1.05Z M-.3 -1.4h.12v2.9h-.12Z M.2 -1.6h.12v2.9H.2Z`.replace(/ /g,' ');
G.natural=`M-.4 -1.5h.12v1.15L.4 -.55v.42L-.28 .05v.12L-.4 .2Z M.28 -.55h.12V1.5h-.12Z M-.4 .2v-.42L.4 -.42v.42Z`;
G.flat=`M-.42 -1.9h.13v1.62C.1 -.8 .62 -.6 .48 -.1C.38 .3 0 .55 -.42 .75Z M-.29 .52C.05 .3 .3 .05 .26 -.15C.2 -.45 -.05 -.42 -.29 -.25Z`;
G.dsharp=`M-.45 -.45L.45 .45M.45 -.45L-.45 .45`;
G.qrest=brush([[-.35,-1.6],[.35,-.75],[-.2,-.15],[.38,.62],[-.25,.4],[-.05,1.3]],{wmin:.12,wmax:.58,nib:.9,taper:.05,taperEnd:.3});
const restFlag=(n)=>{let p='';for(let i=0;i<n;i++){const y=-.5+i*1.0;p+=circ(-.3,y,.22)+brush([[-.45,y+.05],[.05,y+.25],[.45,y-.25]],{wmin:.12,wmax:.2,taper:.02,taperEnd:.02});}
  return p+`M.43 -.55L${(.43-0.35*n-.15).toFixed(2)} ${(.55+n*1.0).toFixed(2)}l.14 0L.55 -.55Z`};
G.r8=restFlag(1);G.r16=restFlag(2);G.r32=restFlag(3);
// flags (from a stem end at 0,0; up stems: flag hangs down-right)
G.flagUp=`M0 0C.05 .9 1.3 1.25 1.05 2.85C1.0 2.1 .6 1.55 0 1.35Z`;
G.flagDn=`M0 0C.05 -.9 1.3 -1.25 1.05 -2.85C1.0 -2.1 .6 -1.55 0 -1.35Z`;
function ellipsePath(cx,cy,rx,ry,deg){const t=deg*Math.PI/180,dx=rx*Math.cos(t),dy=rx*Math.sin(t);
  return`M${(cx-dx).toFixed(3)} ${(cy-dy).toFixed(3)}A${rx} ${ry} ${deg} 1 0 ${(cx+dx).toFixed(3)} ${(cy+dy).toFixed(3)}A${rx} ${ry} ${deg} 1 0 ${(cx-dx).toFixed(3)} ${(cy-dy).toFixed(3)}Z`}
const HEADW=1.18; // notehead width in staff spaces
function headPath(dur,x,y){ // x = left edge of the head
  const cx=x+HEADW/2;
  if(dur==='w')return ellipsePath(cx+.08,y,.72,.48,0)+ellipsePath(cx+.08,y,.36,.26,-60);
  if(dur==='h')return ellipsePath(cx,y,.6,.42,-22)+ellipsePath(cx,y,.5,.2,-32);
  return ellipsePath(cx,y,.6,.42,-22);
}
// brace: one curly bracket of height h (staff spaces), origin at its right edge top
function bracePath(h){
  const m=h/2,F=v=>v.toFixed(3);
  return`M0 0C-1.05 ${F(h*.1)} .05 ${F(h*.36)} -1.0 ${F(m)}C.05 ${F(h*.64)} -1.05 ${F(h*.9)} 0 ${F(h)}C-1.5 ${F(h*.9)} -.4 ${F(h*.6)} -1.0 ${F(m)}C-.4 ${F(h*.4)} -1.5 ${F(h*.1)} 0 0Z`;
}

/* ---------- SMuFL glyphs (code points) and their advance widths in staff spaces (at the standard size, 4 sp/em) ---------- */
const FONT='RecallHSC Notation';
const SMUFL={gClef:0xE050,gClef8vb:0xE052,cClef:0xE05C,fClef:0xE062,timeSig0:0xE080,headWhole:0xE0A2,headHalf:0xE0A3,headBlack:0xE0A4,
  flat:0xE260,natural:0xE261,sharp:0xE262,dsharp:0xE263,dflat:0xE264,restWhole:0xE4E3,restHalf:0xE4E4,restQuarter:0xE4E5,rest8:0xE4E6,rest16:0xE4E7,rest32:0xE4E8,
  flag8Up:0xE240,flag8Down:0xE241,flag16Up:0xE242,flag16Down:0xE243,flag32Up:0xE244,flag32Down:0xE245,tuplet0:0xE880,
  accentAbove:0xE4A0,accentBelow:0xE4A1,staccatoAbove:0xE4A2,staccatoBelow:0xE4A3,tenutoAbove:0xE4A4,tenutoBelow:0xE4A5,marcatoAbove:0xE4AC,marcatoBelow:0xE4AD};
const DYN_GLYPH={p:0xE520,m:0xE521,f:0xE522,r:0xE523,s:0xE524,z:0xE525,n:0xE526};
const ACC_W={flat:.85,natural:.68,sharp:.98,dsharp:1.1,dflat:1.48};
const HEAD_K=1.18/1.3; // noteheads scaled to the layout's head width (HEADW)
const ART={accent:[1.44,.94],staccato:[.31,.31],tenuto:[1.26,.18],marcato:[1.18,1.01]}; // width, height
const chr=cp=>'&#x'+cp.toString(16).toUpperCase()+';';
const dynGlyphs=d=>/^[pmfrszn]+$/.test(d)?[...d].map(c=>chr(DYN_GLYPH[c])).join(''):null;
const timeGlyphs=v=>String(v).replace(/\d/g,d=>chr(SMUFL.timeSig0+ +d));

/* ---------- layout ---------- */
const MIDLINE=4,stemW=.12; // staff position of the middle line; stem thickness
const spacing=d=>1.35+1.05*Math.log2(1+d/4);
function eventsOf(fig,s,b){return(fig.staves[s].bars[b])||[]}
function accidentalPlan(fig,s,b){
  // which notes in this bar print an accidental: [eventIndex][noteIndex] -> alter to print, or null
  const km=keyMap(keyAt(fig,b)),st={},bar=eventsOf(fig,s,b),out=[];
  let prevTie=b>0?lastTies(fig,s,b-1):{};
  bar.forEach((e,i)=>{
    const row=[];
    if(e.notes)e.notes.forEach(n=>{
      const k=n.step+n.oct,cur=k in st?st[k]:(km[n.step]||0),alt=n.alter|0;
      const tied=i===0?prevTie[k]===alt:false;
      row.push(alt!==cur&&!tied?alt:null);st[k]=alt;
    });
    out.push(row);
  });
  return out;
}
function lastTies(fig,s,b){const bar=eventsOf(fig,s,b),e=bar[bar.length-1],o={};if(e&&e.notes)for(const n of e.notes)if(n.tie)o[n.step+n.oct]=n.alter|0;return o}

/* the clef in force at every event (clef changes: e.clef) and at the start of every bar: {ev:[s][b][i], start:[s][b]} */
function clefMap(fig){
  const ev=[],start=[];
  fig.staves.forEach((st,s)=>{ev.push([]);start.push([]);for(let b=0;b<fig.bars;b++){const bar=st.bars[b]||[];start[s].push(M.clefAt(fig,s,b,-1));ev[s].push(bar.map((e,i)=>M.clefAt(fig,s,b,i)))}});
  return{ev,start};
}
// does bar b begin with a new time signature (drawn after the barline)?
const timeChange=(fig,b,o)=>!(o&&o.noTime)&&b>0&&!!fig.times&&String(timeAt(fig,b))!==String(timeAt(fig,b-1));
function layout(fig,o){
  o=o||{};const sp=o.sp||10,N=fig.staves.length,hint=o.hint||'full',noNotes=hint!=='full',CM=clefMap(fig);
  // vertical: each stave keeps room for its highest and lowest notes (ledger lines)
  const ext=fig.staves.map((st,s)=>{let lo=-3,hi=11;if(!noNotes)st.bars.forEach((bar,b)=>bar.forEach((e,i)=>{if(e.notes)for(const n of e.notes){const p=posOf(n,(CM.ev[s][b]||[])[i]||st.clef);lo=Math.min(lo,p-4);hi=Math.max(hi,p+4)}}));
    if(o.ghost&&o.ghost.s===s&&o.ghost.pos!=null){lo=Math.min(lo,o.ghost.pos-4);hi=Math.max(hi,o.ghost.pos+4)}return{lo,hi}});
  const gapMin=o.gap||(noNotes?8:6.5);
  const dynAt=fig.staves.map(st=>!noNotes&&st.bars.some(b=>b.some(e=>e.dyn||e.hp)));
  const KS=o.tight?.98:1.05,kW=k=>{k=Math.abs(k|0);return k?k*KS+(o.tight?.45:.6):0};
  // a key change after a barline: naturals for what is cancelled, then the new key
  const kChange=b=>{if(b<1)return null;const a=keyAt(fig,b-1)|0,n=keyAt(fig,b)|0;if(a===n)return null;const cancel=Math.sign(a)!==Math.sign(n)?Math.abs(a):Math.max(0,Math.abs(a)-Math.abs(n));return{a,n,cancel,w:(cancel+Math.abs(n))*KS+1}};
  const BL=o.barlines||{};
  // horizontal: per bar, the union of onsets across staves
  const bars=[];
  const clefMarks=[];
  for(let b=0;b<fig.bars;b++){
    const on=new Map(),BT=barTicksAt(fig,b);
    // a new time signature and/or clef at the start of the bar takes room after the barline
    let pre=(timeChange(fig,b,o)?2.8:0)+(kChange(b)?kChange(b).w:0)+(BL[b]&&BL[b].start?1.7:0);
    for(let s=0;s<N;s++){const c0=b>0?M.clefAt(fig,s,b-1,null):fig.staves[s].clef,first=eventsOf(fig,s,b)[0];
      if(b>0&&first&&first.clef&&first.clef!==c0){clefMarks.push({s,b,t:0,clef:first.clef});pre=Math.max(pre,(timeChange(fig,b,o)?2.8:0)+2.4)}
      // a blank copy (writing pad, tap answer): the original's clef changes
      for(const x of fig.staves[s].cc||[])if(x.b===b){clefMarks.push({s,b,t:x.t,clef:x.clef});if(x.t===0&&b>0)pre=Math.max(pre,(timeChange(fig,b,o)?2.8:0)+2.4)}}
    for(let s=0;s<N;s++){let t=0;const acc=noNotes?[]:accidentalPlan(fig,s,b);eventsOf(fig,s,b).forEach((e,i)=>{
      const r=on.get(t)||{acc:0,dot:0,minD:1e9,heads2:0};
      if(e.gw!=null)r.gw=Math.max(r.gw||0,e.gw); // an answer sheet's space to write in (js/aural/sheet.js)
      if(e.clef&&i>0&&e.clef!==CM.ev[s][b][i-1]){clefMarks.push({s,b,t,clef:e.clef});r.clef=1}
      if(!noNotes){r.acc=Math.max(r.acc,(acc[i]||[]).filter(x=>x!=null).length);if(e.dots)r.dot=1;r.minD=Math.min(r.minD,ticks(e))}
      on.set(t,r);t=Math.round((t+ticks(e))*1000)/1000})}
    if(o.cursor&&o.cursor.b===b&&!on.has(o.cursor.t))on.set(o.cursor.t,{acc:0,dot:0,minD:BT-o.cursor.t,cursor:1});
    // editor: every bar that isn't full keeps a slot where the next note goes
    if(o.openSlots)for(let s=0;s<N;s++){const u=M.usedTicks(eventsOf(fig,s,b));if((u<BT||o.loose)&&!on.has(u))on.set(u,{acc:1,dot:0,minD:Math.max(16,BT-u),cursor:1})}
    if(!on.has(0))on.set(0,{acc:0,dot:0,minD:BT,empty:1});
    const ts=[...on.keys()].sort((a,b)=>a-b);
    let x=1.4+pre,slots=[];
    ts.forEach((t,i)=>{const r=on.get(t);x+=(r.acc?1.25*Math.min(2,r.acc):0)+(r.clef&&!noNotes?2.3:0);slots.push({t,x});
      const d=(i<ts.length-1?ts[i+1]:BT)-t;x+=r.gw!=null?r.gw:Math.max(spacing(Math.max(1,d)),r.dot?2.4:0)});
    let w=Math.max(x+.6,o.minBarW||0,(o.minBarWOf&&o.minBarWOf[b])||0);
    if(o.barW&&o.barW[b])w=o.barW[b];
    if(noNotes)w=Math.max(w,(o.minBarW||14)+pre);
    bars.push({b,w,slots,pre,BT});
  }
  // prefix: names, brace/bracket, clef, key, time
  const nameW=Math.max(0,...fig.staves.map(s=>s.name?Math.min(s.name.length,9)*.72+1.4:0));
  const grp=groupOf(fig),grpW=grp==='brace'?1.6:grp==='bracket'?1.3:(N>1?.4:0);
  const keyW=kW(fig.key),timeW=o.noTime?0:o.tight?2.55:2.8;
  const C0=o.tight?.3:.8,CW=o.tight?2.95:3.4; // the clef's place (tight: an answer sheet, where every staff space counts)
  const prefix1=nameW+grpW+C0+CW+keyW+timeW+(o.tight?.3:.4),prefixN=nameW+grpW+C0+CW+keyW+(o.tight?.3:.4);
  // a system's prefix carries the key in force at its first bar
  const prefixAt=b=>nameW+grpW+C0+CW+kW(keyAt(fig,b))+(o.tight?.3:.4);
  // systems: wrap bars to fit maxW
  const maxW=o.maxW?o.maxW/sp:1e9,systems=[];
  // o.cont: a continuation (the writing pad's extra systems): no time signature, the shorter prefix
  let cur={bars:[],prefix:o.cont?prefixN:prefix1,first:!o.cont};
  for(const bar of bars){
    const used=cur.prefix+cur.bars.reduce((a,x)=>a+x.w,0);
    if(cur.bars.length&&(o.breaks?o.breaks.includes(bar.b):used+bar.w>maxW)){systems.push(cur);cur={bars:[],prefix:prefixAt(bar.b),first:false}}
    cur.bars.push(bar);
  }
  systems.push(cur);
  // stretch each system to the widest one (and to o.stretch) so systems line up
  const natural=s=>s.prefix+s.bars.reduce((a,x)=>a+x.w,0);
  const target=Math.min(maxW,Math.max(o.stretch?o.stretch/sp:0,systems.length>1?Math.min(maxW,Math.max(...systems.map(natural))):0));
  let y=0;const L={sp,systems:[],events:[],N};
  for(const sy of systems){
    const nat=natural(sy),k=target>nat||(o.shrink&&o.stretch)?(target-sy.prefix)/(nat-sy.prefix):1;
    const staves=[];let yy=y;
    const room=o.room?o.room(L.systems.length,sy):null; // fixed room above, between and below the staves (an answer sheet)
    for(let s=0;s<N;s++){const e=ext[s];if(room){yy+=s===0?room.above:4+room.between;staves.push({top:yy});continue}if(s===0)yy+=Math.max(3,(8-e.lo)/2+.5)+ (o.top||0);else{const prev=ext[s-1];yy+=4+Math.max(gapMin-4,(prev.lo<0?-prev.lo/2:0)+(e.hi>8?(e.hi-8)/2:0)+2.2+(dynAt[s-1]?2.6:0))}staves.push({top:yy})}
    const bottom=room?yy+4+room.below:yy+4+Math.max(2.5,(ext[N-1].lo<0?-ext[N-1].lo/2:0)+1.2)+(dynAt[N-1]?2.6:0);
    let x=sy.prefix;const bl=[];
    for(const bar of sy.bars){const w=bar.w*k,sc=k;bl.push({b:bar.b,x0:x,x1:x+w,pre:bar.pre,BT:bar.BT,slots:bar.slots.map(z=>({t:z.t,x:x+z.x*sc}))});x+=w}
    L.systems.push({y,first:sy.first,prefix:sy.prefix,x0:0,x1:x,staves,bars:bl,bottom,keyW:kW(keyAt(fig,sy.bars[0].b))});
    y=bottom+(o.sysGap||1.5);
  }
  L.W=Math.max(...L.systems.map(s=>s.x1))+.3;L.H=y;L.kChange=kChange;L.C0=C0;L.CW=CW;L.KS=KS;L.nameW=nameW;L.prefixN=prefixN;L.grp=grp;L.grpW=grpW;L.keyW=keyW;L.CM=CM;
  // event positions
  for(const sy of L.systems)for(const bar of sy.bars)for(let s=0;s<N;s++){let t=0;eventsOf(fig,s,bar.b).forEach((e,i)=>{const sl=bar.slots.find(z=>z.t===t);L.events.push({s,b:bar.b,i,t,x:sl?sl.x:bar.x0+1.4+(bar.pre||0),dur:ticks(e),sys:L.systems.indexOf(sy)});t=Math.round((t+ticks(e))*1000)/1000})}
  // clef changes: at the bar start, just before their note, or (no notes drawn: the writing pad) in proportion to the beat
  L.clefMarks=clefMarks.map(c=>{for(const sy of L.systems){const bar=sy.bars.find(z=>z.b===c.b);if(!bar)continue;if(c.t===0&&bar===sy.bars[0])return null;
    const prop=bar.x0+(bar.pre||0)+(bar.x1-bar.x0-(bar.pre||0))*c.t/(bar.BT||64)-1,sl=noNotes?null:bar.slots.find(z=>z.t===c.t);
    const x=c.t===0?bar.x0+.4+(timeChange(fig,c.b,o)?2.8:0)+(BL[c.b]&&BL[c.b].start?1.7:0):sl?sl.x-2.4:prop;
    return Object.assign({x,sys:L.systems.indexOf(sy)},c)}return null}).filter(Boolean);
  return L;
}

/* ---------- drawing ---------- */
// marking colours: the essay marking's (light theme; notation is always on white paper): right, nearly right (pitch or
// rhythm), wrong, missing, extra
const COL={extra:'#64748b',wrong:'#b3302a',ink:'#0b1324',line:'#1e293b',ok:'#1d7442',pitch:'#86560a',rhythm:'#86560a',missing:'#b3302a',faint:'#a3adbb',sel:'#0284c7',ghost:'#0ea5e9',cursor:'rgba(14,165,233,.16)',read:'#1d4ed8'};
function render(fig,o){
  o=o||{};const L=layout(fig,o),sp=L.sp,hint=o.hint||'full',out=[],f=v=>(+v).toFixed(2);
  const lw=.13,stemW=.12;
  const P=(d,fill,extra)=>out.push(`<path d="${d}" fill="${fill||COL.ink}"${extra||''}/>`);
  const use=(d,x,y,fill,sc)=>out.push(`<path d="${d}" transform="translate(${f(x)} ${f(y)})${sc?` scale(${sc})`:''}" fill="${fill||COL.ink}"/>`);
  const line=(x1,y1,x2,y2,w,col)=>out.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${col||COL.line}" stroke-width="${w||lw}"/>`);
  // text and glyphs at 10x inside a 0.1 scale (tiny font sizes are laid out badly by browsers)
  const text=(x,y,t,sz,extra)=>out.push(`<text transform="translate(${f(x)} ${f(y)}) scale(.1)" font-size="${f(sz*10)}"${extra||''}>${String(t).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</text>`);
  const glyph=(g,x,y,col,o2)=>{o2=o2||{};out.push(`<text class="smufl${o2.cls?' '+o2.cls:''}" transform="translate(${f(x)} ${f(y)}) scale(.1)" font-family="${FONT}" font-size="${f((o2.size||4)*10)}"${o2.anchor?` text-anchor="${o2.anchor}"`:''} fill="${col||COL.ink}">${typeof g==='number'?chr(g):g}</text>`)};
  out.glyph=glyph;
  const N=fig.staves.length,BL=o.barlines||{};
  const LY=o.layers?new Set(o.layers):null,FT=o.faint?new Set(o.faint):null,show=k=>!LY||LY.has(k),lc=(k,c)=>FT&&FT.has(k)?COL.faint:c;
  o._show=show;o._lc=lc;
  for(const sy of L.systems){
    const top0=sy.staves[0].top,botN=sy.staves[N-1].top+4,left=L.nameW+L.grpW;
    if(hint!=='c'){
      // stave lines
      for(const st of sy.staves)for(let i=0;i<5;i++)line(left,st.top+i,sy.x1,st.top+i,.1);
    }
    if(hint==='full'||hint==='a'){
      // names
      fig.staves.forEach((s,i)=>{if(s.name&&show('name'))text(L.nameW-.6,sy.staves[i].top+2.45,sy.first?s.name:abbrev(s.name),1.35,` class="sname" text-anchor="end" font-family="Literata,Newsreader,Georgia,serif" fill="${lc('name',COL.ink)}"`)});
      // group symbol + system barline
      if(N>1){
        line(left,top0,left,botN,.16);
        if(L.grp==='brace')use(bracePath(botN-top0),left-.25,top0);
        else if(L.grp==='bracket'){out.push(`<rect x="${f(left-.85)}" y="${f(top0-.3)}" width=".5" height="${f(botN-top0+.6)}" fill="${COL.ink}"/>`);
          P(`M${f(left-.85)} ${f(top0-.3)}C${f(left-.2)} ${f(top0-.4)} ${f(left+.3)} ${f(top0-.8)} ${f(left+.6)} ${f(top0-1.4)}C${f(left+.4)} ${f(top0-.7)} ${f(left-.1)} ${f(top0-.1)} ${f(left-.35)} ${f(top0)}Z`);
          P(`M${f(left-.85)} ${f(botN+.3)}C${f(left-.2)} ${f(botN+.4)} ${f(left+.3)} ${f(botN+.8)} ${f(left+.6)} ${f(botN+1.4)}C${f(left+.4)} ${f(botN+.7)} ${f(left-.1)} ${f(botN+.1)} ${f(left-.35)} ${f(botN)}Z`)}
      }
      // clefs, key and time signatures
      const sc=lc('sig',COL.ink);
      if(show('sig'))fig.staves.forEach((s,i)=>{
        const top=sy.staves[i].top,x=left+L.C0;
        const b0=sy.bars[0].b,ck=M.clefAt?M.clefAt(fig,i,b0,-1):s.clef,key=keyAt(fig,b0)|0;
        clefGlyph(glyph,ck,x+.2,top,1,'clef',sc);
        let kx=left+L.C0+L.CW+.35;const kp=KEYPOS[ck]||KEYPOS.treble,n=Math.abs(key);
        for(let k=0;k<n;k++){const pos=(key>0?kp.s:kp.f)[k],yy=top+4-pos/2;glyph(key>0?SMUFL.sharp:SMUFL.flat,kx+.45-(key>0?.49:.4),yy,sc,{cls:'keysig'});kx+=L.KS}
        if(sy.first&&!o.noTime){const tx=left+L.C0+L.CW+L.keyW+1.25;
          if(o.timeSym){glyph(0xE08A,tx,top+2,sc,{anchor:'middle',cls:'timesig'});if(o.timeSym==='cut')line(tx+.05,top-.75,tx+.05,top+4.75,.16,sc)} // C or a cut C
          else{glyph(timeGlyphs(fig.time[0]),tx,top+1,sc,{anchor:'middle',cls:'timesig'});glyph(timeGlyphs(fig.time[1]),tx,top+3,sc,{anchor:'middle',cls:'timesig'})}}
        // key changes after a barline in this system
        for(const bar of sy.bars){const kc=bar===sy.bars[0]?null:L.kChange(bar.b);if(!kc)continue;let x2=bar.x0+.45+(timeChange(fig,bar.b,o)?2.8:0)+(BL[bar.b]&&BL[bar.b].start?1.7:0);
          for(let k=0;k<kc.cancel;k++){const pos=(kc.a>0?kp.s:kp.f)[k],yy=top+4-pos/2;glyph(SMUFL.natural,x2+.45-.34,yy,sc,{cls:'keysig'});x2+=L.KS}
          for(let k=0;k<Math.abs(kc.n);k++){const pos=(kc.n>0?kp.s:kp.f)[k],yy=top+4-pos/2;glyph(kc.n>0?SMUFL.sharp:SMUFL.flat,x2+.45-(kc.n>0?.49:.4),yy,sc,{cls:'keysig'});x2+=L.KS}}
      });
      // time signature changes after a barline
      if(show('sig'))for(const bar of sy.bars)if(timeChange(fig,bar.b,o)){const tm=timeAt(fig,bar.b);fig.staves.forEach((s,i)=>{const top=sy.staves[i].top;
        glyph(timeGlyphs(tm[0]),bar.x0+1.4,top+1,sc,{anchor:'middle',cls:'timesig'});glyph(timeGlyphs(tm[1]),bar.x0+1.4,top+3,sc,{anchor:'middle',cls:'timesig'})})}
      // bar numbers (an answer sheet): above the start of each bar
      if(o.barLabels)for(const bar of sy.bars){const t=o.barLabels(bar.b);if(t)text(bar.x0+(bar===sy.bars[0]?.2:.4),sy.y+1.4,t,1.3,` class="barno" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-style="italic" fill="#5b6474"`)}
      // clef changes (smaller clefs)
      if(show('sig'))for(const c of L.clefMarks)if(L.systems[c.sys]===sy)clefGlyph(glyph,c.clef,c.x,sy.staves[c.s].top,.72,'clefchange',sc);
      // barlines (joined through bracketed/braced staves)
      for(const bar of sy.bars){const last=bar===sy.bars[sy.bars.length-1]&&sy===L.systems[L.systems.length-1];
        if(N>1&&L.grp!=='none')line(bar.x1,top0,bar.x1,botN,.16);else for(const st of sy.staves)line(bar.x1,st.top,bar.x1,st.top+4,.16);
        const bl=BL[bar.b]||{},thick=x=>out.push(`<rect x="${f(x)}" y="${f(top0)}" width=".5" height="${f(botN-top0)}" fill="${COL.ink}"/>`),dots=x=>{for(const st of sy.staves)for(const dy of [1.5,2.5])out.push(`<path d="${circ(x,st.top+dy,.22)}" fill="${COL.ink}"/>`)};
        if(bl.end==='repeat'){line(bar.x1-.75,top0,bar.x1-.75,botN,.16);thick(bar.x1-.25);dots(bar.x1-1.3)}
        else if(bl.end==='double')line(bar.x1-.5,top0,bar.x1-.5,botN,.16);
        else if(last&&o.final){line(bar.x1-.55,top0,bar.x1-.55,botN,.16);thick(bar.x1-.25)}
        if(bl.start==='repeat'){const x0=bar.x0+(bar===sy.bars[0]?.1:.15);thick(x0);line(x0+.85,top0,x0+.85,botN,.16);dots(x0+1.4)}}
      // whole-bar rests printed in a bar left for writing (o.barRests: bar indices)
      for(const bar of sy.bars)if(o.barRests&&o.barRests.includes(bar.b))glyph(SMUFL.restWhole,(bar.x0+bar.x1)/2-.65,top0+1,COL.ink);
      // first- and second-time brackets
      for(const v of o.voltas||[]){const bs=sy.bars.filter(z=>z.b>=v.from&&z.b<=v.to);if(!bs.length)continue;
        const x1=bs[0].x0+.35,x2=bs[bs.length-1].x1-.45,y=top0-3.6,open=!v.closed||bs[bs.length-1].b!==v.to;
        out.push(`<path d="M${f(x1)} ${f(bs[0].b===v.from?y+1.4:y)}V${f(y)}H${f(x2)}${open?'':`V${f(y+1.4)}`}" fill="none" stroke="${COL.ink}" stroke-width=".12"/>`);
        if(bs[0].b===v.from)text(x1+.35,y+1.25,v.n,1.25,` font-family="system-ui,-apple-system,Segoe UI,sans-serif" fill="${COL.ink}"`)}
      // fermatas: over an event (o.fermatas [{b, i (stave 1's event), above (staff spaces above the stave top)}]) or at the bar's end
      for(const fm of o.fermatas||[]){const bar=sy.bars.find(z=>z.b===fm.b);if(!bar)continue;const ev=fm.i!=null?L.events.find(e=>e.s===0&&e.b===fm.b&&e.i===fm.i):null;
        const cx=ev?ev.x+HEADW/2:bar.x1-1.3,cy=top0-(fm.above||1.4);
        out.push(`<path d="M${f(cx-1)} ${f(cy)}A1 .95 0 0 1 ${f(cx+1)} ${f(cy)}L${f(cx+.88)} ${f(cy)}A.88 .8 0 0 0 ${f(cx-.88)} ${f(cy)}Z" fill="${COL.ink}"/><path d="${circ(cx,cy-.25,.16)}" fill="${COL.ink}"/>`)}
    }
    if(hint==='b'||hint==='c'){
      // a faint guide where the clef/key/time area ends (write those before it)
      const gx=left+.8+3.4+L.keyW+(sy.first?2.8:0)+.2;
    }
    // cursor column
    if(o.cursor){const bar=sy.bars.find(z=>z.b===o.cursor.b);if(bar){const sl=bar.slots.find(z=>z.t===o.cursor.t);const x=sl?sl.x:bar.x0+1.4,st=sy.staves[o.cursor.s];
      if(st)out.push(`<rect x="${f(x-.55)}" y="${f(st.top-2.2)}" width="${f(HEADW+1.1)}" height="8.4" rx=".5" fill="${COL.cursor}"/>`)}}
  }
  if(hint==='full'){
    for(const sy of L.systems)for(const bar of sy.bars)for(let s=0;s<N;s++)drawBar(fig,L,sy,bar,s,o,out,P,use,line,text,f);
    if(show('rhythm'))drawTies(fig,L,o,out,f);
    if(o.rhythmAbove)drawRhythmAbove(fig,L,o,out,P,use,line,text,f);if(show('expr'))drawHairpins(fig,L,o,out,f);
  }
  if(o.ghost)drawGhost(fig,L,o,out,P,use,line,f);
  const W=L.W,H=L.H,px=W*sp,ph=H*sp;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" class="mscore" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(o.fixed?px:W*sp)}" height="${f(ph)}" style="${o.fixed?'':'width:100%;height:auto;max-width:'+f(px*(o.maxScale||1.6))+'px'}" role="img" aria-label="${o.label||'Score'}">${out.join('')}</svg>`;
  return{svg,L};
}
function abbrev(n){const m={'violin':'Vln.','viola':'Vla.','cello':'Vc.','violoncello':'Vc.','double bass':'Db.','piano':'Pno.','flute':'Fl.','oboe':'Ob.','clarinet':'Cl.','bassoon':'Bsn.','horn':'Hn.','trumpet':'Tpt.','voice':'V.','soprano':'S.','alto':'A.','tenor':'T.','bass':'B.'};
  const k=n.toLowerCase().replace(/\s+(i+|\d+)$/,'');const suf=(n.match(/\s+(i+|\d+)$/i)||['',''])[0];return m[k]?m[k]+suf:n.length>6?n.slice(0,4)+'.':n}

// stem direction and geometry for one event
function stemInfo(e,clef){
  const ps=e.notes.map(n=>posOf(n,clef)),lo=Math.min(...ps),hi=Math.max(...ps);
  const far=Math.abs(hi-MIDLINE)>Math.abs(lo-MIDLINE)?hi:lo;
  return{ps,lo,hi,up:far<MIDLINE||(far===MIDLINE&&false)?true:far>MIDLINE?false:true};
}
function drawBar(fig,L,sy,bar,s,o,out,P,use,line,text,f){
  const st=fig.staves[s],top=sy.staves[s].top,events=st.bars[bar.b]||[],acc=accidentalPlan(fig,s,bar.b),clefs=(L.CM.ev[s][bar.b]||[]);
  const yOf=pos=>top+4-pos/2,BT=barTicksAt(fig,bar.b),beat=beamBeat(timeAt(fig,bar.b));
  // groups for beams
  let t=0;const info=events.map((e,i)=>{const r={e,i,t,clef:clefs[i]||st.clef,x:(bar.slots.find(z=>z.t===t)||{x:bar.x0+1.4}).x};t=Math.round((t+ticks(e))*1000)/1000;
    if(e.showDur)r.e=Object.assign({},e,{dur:e.showDur,dots:e.showDots|0}); // drawn with its printed value
    return r});
  const groups=[];let g=[];
  info.forEach(r=>{const beamable=!r.e.rest&&!r.e.nov&&(DUR_TICKS[r.e.dur]||1)<=8;
    if(beamable&&g.length&&Math.floor(g[0].t/beat)===Math.floor(r.t/beat))g.push(r);
    else{if(g.length>1)groups.push(g);g=beamable?[r]:[]}});
  if(g.length>1)groups.push(g);
  const inGroup=new Map();groups.forEach(gr=>gr.forEach(r=>inGroup.set(r.i,gr)));
  const colourOf=i=>{const m=o.marks&&o.marks[s+':'+bar.b+':'+i];if(o.sel===s+':'+bar.b+':'+i)return COL.sel;if(!m&&events[i]&&events[i].notes&&events[i].notes.some(n=>n.ph))return COL.faint;return m&&m!=='ok'?COL[m]:m==='ok'&&o.showOk?COL.ok:COL.ink};
  const show=o._show||(()=>true),lc=o._lc||((k,c)=>c),RH=show('rhythm'),HD=show('heads'),EX=show('expr');
  // whole-bar rest
  if(events.length===1&&events[0].rest&&!events[0].hide&&ticks(events[0])===BT){const c=lc('rhythm',colourOf(0));if(RH)out.glyph(SMUFL.restWhole,(bar.x0+bar.x1)/2-.65,top+1,c);addHit(out,(bar.x0+bar.x1)/2-.8,top+.5,1.6,1.4,s,bar.b,0);return}
  const stems={};
  for(const gr of groups){ // beamed group: one direction, beam line through stem ends
    let sum=0;gr.forEach(r=>r.e.notes.forEach(n=>sum+=posOf(n,r.clef)-MIDLINE));const up=sum<=0;
    const ends=gr.map(r=>{const ps=r.e.notes.map(n=>posOf(n,r.clef));const ext=up?Math.max(...ps):Math.min(...ps);return{x:r.x+(up?HEADW-.06:.06),y:yOf(ext)+(up?-3.5:3.5),r}});
    const a=ends[0],b=ends[ends.length-1];let slope=b.x>a.x?(b.y-a.y)/(b.x-a.x):0;slope=Math.max(-.25,Math.min(.25,slope));
    let off=0;for(const e2 of ends){const yl=a.y+slope*(e2.x-a.x),need=e2.y;if(up?yl>need:yl<need)off=Math.max(off,Math.abs(yl-need))}
    const beamY=x=>a.y+slope*(x-a.x)+(up?-off:off);
    gr.forEach(r=>stems[r.i]={up,end:beamY(r.x+(up?HEADW-.06:.06)),beamed:true});
    const col=lc('rhythm',colourOf(gr[0].i)),th=.48,gap=.75*(up?1:-1);if(!RH)continue;
    const levels=r=>({'8':1,'16':2,'32':3,'64':4}[r.e.dur]||1);
    for(let lv=1;lv<=3;lv++){
      let k=0;
      while(k<gr.length){
        if(levels(gr[k])<lv){k++;continue}
        let j=k;while(j+1<gr.length&&levels(gr[j+1])>=lv)j++;
        let x1=gr[k].x+(up?HEADW-.06:.06),x2=gr[j].x+(up?HEADW-.06:.06);
        if(j===k){if(lv===1){k++;continue} // a lone sixteenth in a group: a short hook
          const right=k===0||(k<gr.length-1&&gr[k].t%8===0);if(right)x2=x1+1.1;else{x2=x1;x1=x1-1.1}}
        const y1=beamY(x1)+(lv-1)*gap,y2=beamY(x2)+(lv-1)*gap,d=up?th:-th;
        out.push(`<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}L${f(x2)} ${f(y2+d)}L${f(x1)} ${f(y1+d)}Z" fill="${col}"/>`);
        k=j+1;
      }
    }
  }
  info.forEach(r=>{
    const e=r.e,col0=colourOf(r.i),x=r.x;let col=lc('rhythm',col0);
    if(e.hide)return; // an answer sheet's space to write in, or a note shown elsewhere (rhythm above the stave)
    if(e.rest){if(!RH){if(e.dyn&&EX)dynamic(out,text,x,dynY(top,fig,s),e.dyn,lc('expr',col0));return}
      const d=e.dur;let y=top+2;
      const g=out.glyph;
      if(d==='w')g(SMUFL.restWhole,x,top+1,col);
      else if(d==='h')g(SMUFL.restHalf,x,top+2,col);
      else if(d==='q')g(SMUFL.restQuarter,x+.1,top+2,col);
      else g(SMUFL['rest'+d]||SMUFL.rest8,x,top+2,col);
      if(e.dots)out.push(`<path d="${circ(x+1.65,top+1.5,.2)}" fill="${col}"/>`);
      if(e.dyn&&EX)dynamic(out,text,x,dynY(top,fig,s),e.dyn,lc('expr',col0));
      addHit(out,x-.4,top,2,4,s,bar.b,r.i);
      return;
    }
    const clef=r.clef,si=stemInfo(e,clef),stem=stems[r.i]||{up:si.up},up=stem.up;
    // heads: seconds go to the other side of the stem
    const ps=si.ps.slice().sort((a,b)=>a-b),shift={};
    if(up){for(let k=1;k<ps.length;k++)if(ps[k]-ps[k-1]===1&&!shift[ps[k-1]])shift[ps[k]]=HEADW-.06}
    else{for(let k=ps.length-2;k>=0;k--)if(ps[k+1]-ps[k]===1&&!shift[ps[k+1]])shift[ps[k]]=-(HEADW-.06)}
    // ledger lines
    const ledg=new Set();for(const p of ps){if(p<=-2)for(let q=-2;q>=p;q-=2)ledg.add(q);if(p>=10)for(let q=10;q<=p;q+=2)ledg.add(q)}
    col=lc('heads',col0);
    if(HD)for(const q of ledg)line(x-.4+(Object.values(shift).some(v=>v<0)?-HEADW:0),yOf(q),x+HEADW+.4+(Object.values(shift).some(v=>v>0)?HEADW:0),yOf(q),.16,COL.line);
    // accidentals (stacked leftwards when crowded)
    const accRow=acc[r.i]||[];let col2=0,lastP=null;
    const withAcc=e.notes.map((n,k)=>({p:posOf(n,clef),a:accRow[k]})).filter(z=>z.a!=null).sort((a,b)=>b.p-a.p);
    if(HD)for(const z of withAcc){if(lastP!=null&&lastP-z.p<6)col2++;else col2=0;lastP=z.p;
      const ax=x-.75-col2*1.15+(Object.values(shift).some(v=>v<0)?-HEADW:0),ay=yOf(z.p),g2=z.a===1?G.sharp:z.a===-1?G.flat:z.a===0?G.natural:null;
      const an=z.a===1?'sharp':z.a===-1?'flat':z.a===0?'natural':z.a===2?'dsharp':'dflat';out.glyph(SMUFL[an],ax-ACC_W[an]/2-(an==='dflat'?.4:0),ay,col,{cls:'acc'});void g2}
    if(HD)for(const p of ps)out.glyph(e.nov?(e.openHead?SMUFL.headHalf:SMUFL.headBlack):e.dur==='w'?SMUFL.headWhole:e.dur==='h'?SMUFL.headHalf:SMUFL.headBlack,x+(shift[p]||0)-(e.dur==='w'&&!e.nov?.08:0),yOf(p),col,{size:4*HEAD_K,cls:'head'});
    // dots
    col=lc('rhythm',col0);
    if(e.dots&&RH&&!e.nov)for(const p of ps){const yy=yOf(p%2===0?p+1:p);for(let k=0;k<e.dots;k++)out.push(`<path d="${circ(x+HEADW+.55+k*.55+(Object.values(shift).some(v=>v>0)?HEADW:0),yy,.2)}" fill="${col}"/>`)}
    // stem and flags
    if(e.dur!=='w'&&RH&&!e.nov){
      const sx=up?x+HEADW-.06:x+.06,y0=up?yOf(si.lo):yOf(si.hi);
      let y1=stem.end!=null?stem.end:(up?yOf(si.hi)-3.5:yOf(si.lo)+3.5);
      if(stem.end==null){if(up&&y1>top+2)y1=top+2;if(!up&&y1<top+2)y1=top+2} // stems reach the middle line
      const fl={'8':1,'16':2,'32':3,'64':4}[e.dur]||0;
      if(fl&&!stem.beamed&&fl>1){y1+=up?-(fl-1)*.6:(fl-1)*.6}
      line(sx,y0+(up?-.15:.15),sx,y1,stemW,col);
      if(fl&&!stem.beamed)out.glyph(SMUFL['flag'+(fl>3?'32':e.dur)+(up?'Up':'Down')],sx-.06,y1,col,{cls:'flag'});
    }
    col=lc('expr',col0);
    if(e.dyn&&EX)dynamic(out,text,x,dynY(top,fig,s),e.dyn,col);
    if(e.art&&EX){ // on the notehead side, away from the stem
      const ay=up?Math.max(yOf(si.lo)+1.2,top+4.6):Math.min(yOf(si.hi)-1.2,top-.6),cx=x+HEADW/2;
      const A=ART[e.art]||ART.accent,below=up; // below the notes when the stem is up
      out.glyph(SMUFL[(ART[e.art]?e.art:'accent')+(below?'Below':'Above')],cx-A[0]/2,below?ay-A[1]/2:ay+A[1]/2,col,{cls:'art'});
    }
    addHit(out,x-.5,Math.min(yOf(si.hi),top)-.5,HEADW+1,Math.max(yOf(si.lo),top+4)-Math.min(yOf(si.hi),top)+1,s,bar.b,r.i);
  });
  // tuplet numbers over runs of tuplet notes (e.g. 3 over a triplet)
  if(RH)for(let k=0;k<info.length;){const tp=info[k].e.tup;if(!tp||info[k].e.hide){k++;continue}let j=k;while(j+1<info.length&&info[j+1].e.tup&&String(info[j+1].e.tup)===String(tp)&&j-k+1<tp[0])j++;
    out.glyph(String(tp[0]).replace(/\d/g,d=>chr(SMUFL.tuplet0+ +d)),(info[k].x+info[j].x+HEADW)/2,top-1,colourOf(info[k].i),{anchor:'middle',size:3.2,cls:'tuplet'});k=j+1}
}
// a clef glyph: treble on the G line, bass on the F line, C clefs on their middle line; k < 1 for clef changes
function clefGlyph(glyph,clef,x,top,k,cls,col){
  col=col||COL.ink;
  if(clef==='bass')glyph(SMUFL.fClef,x,top+1,col,{size:4*k,cls});
  else if(clef==='alto'||clef==='tenor')glyph(SMUFL.cClef,x,top+(clef==='alto'?2:1),col,{size:4*k,cls});
  else glyph(clef==='treble8vb'?SMUFL.gClef8vb:SMUFL.gClef,x,top+3,col,{size:4*k,cls});
}
// dynamics: the music font's letters (p, mf, sfz…); words such as cresc. in italic text
function dynamic(out,text,x,y,d,col){const g=dynGlyphs(d);if(g)out.glyph(g,x,y+.3,col,{size:3.6,cls:'dyn'});else text(x,y,d,1.5,` font-family="Literata,Newsreader,Georgia,serif" font-style="italic" fill="${col}"`)}
function dynY(top,fig,s){const st=fig.staves[s];let lo=0,c=st.clef;st.bars.forEach(b=>b.forEach(e=>{if(e.clef)c=e.clef;if(e.notes)for(const n of e.notes)lo=Math.min(lo,posOf(n,c))}));return top+4+3.0+Math.max(0,(-lo-2)/2)}
function drawHairpins(fig,L,o,out,f){
  fig.staves.forEach((st,s)=>{
    const flat=[];for(let b=0;b<fig.bars;b++)(st.bars[b]||[]).forEach((e,i)=>flat.push({e,b,i}));
    flat.forEach((a,k)=>{
      if(!a.e.hp)return;let z=k+1;while(z<flat.length&&!flat[z].e.hpEnd&&!flat[z].e.dyn&&!flat[z].e.hp)z++;
      const ea=L.events.find(q=>q.s===s&&q.b===a.b&&q.i===a.i);if(!ea)return;
      const sy=L.systems[ea.sys],end=z<flat.length?L.events.find(q=>q.s===s&&q.b===flat[z].b&&q.i===flat[z].i):null;
      const x1=ea.x+(a.e.dyn?2.2:0),x2=end&&end.sys===ea.sys?end.x+(flat[z].e.hpEnd&&!flat[z].e.dyn?HEADW:-.6):sy.x1-.6,y=dynY(sy.staves[s].top,fig,s)-.55,h=.6;
      const m=o.marks&&o.marks[s+':'+a.b+':'+a.i],col=o.exprMarks&&o.exprMarks[s+':'+a.b+':'+a.i]?COL.pitch:COL.ink;
      const [xa,xb]=a.e.hp==='<'?[x1,x2]:[x2,x1];
      out.push(`<path d="M${f(xb)} ${f(y-h)}L${f(xa)} ${f(y)}L${f(xb)} ${f(y+h)}" fill="none" stroke="${col}" stroke-width=".13"/>`);
    });
  });
}
function addHit(out,x,y,w,h,s,b,i){out.push(`<rect class="hit" data-ev="${s}:${b}:${i}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="transparent"/>`)}
function drawTies(fig,L,o,out,f){
  fig.staves.forEach((st,s)=>{
    const flat=[];for(let b=0;b<fig.bars;b++)(st.bars[b]||[]).forEach((e,i)=>flat.push({e,b,i}));
    flat.forEach((a,k)=>{
      if(!a.e.notes||a.e.hide)return;const nx=flat[k+1];
      for(const n of a.e.notes){if(!n.tie)continue;
        const ea=L.events.find(z=>z.s===s&&z.b===a.b&&z.i===a.i);if(!ea)continue;
        const ck=(L.CM.ev[s][a.b]||[])[a.i]||st.clef,sy=L.systems[ea.sys],top=sy.staves[s].top,y=top+4-posOf(n,ck)/2;
        const si=stemInfo(a.e,ck),below=si.up;
        let x1=ea.x+HEADW+.1,x2;
        const eb=nx&&nx.e.notes&&nx.e.notes.some(m=>m.step===n.step&&m.oct===n.oct)?L.events.find(z=>z.s===s&&z.b===nx.b&&z.i===nx.i):null;
        if(eb&&eb.sys===ea.sys)x2=eb.x-.1;else x2=Math.min(x1+3,sy.x1-.2);
        const d=below?1:-1,yy=y+d*.55,h=Math.min(1.1,.35+(x2-x1)*.12)*d;
        const m=o.marks&&o.marks[s+':'+a.b+':'+a.i],col=m&&m!=='ok'?COL[m]:COL.ink;
        out.push(`<path d="M${f(x1)} ${f(yy)}C${f(x1+(x2-x1)*.25)} ${f(yy+h)} ${f(x2-(x2-x1)*.25)} ${f(yy+h)} ${f(x2)} ${f(yy)}C${f(x2-(x2-x1)*.25)} ${f(yy+h*.72)} ${f(x1+(x2-x1)*.25)} ${f(yy+h*.72)} ${f(x1)} ${f(yy)}Z" fill="${col}"/>`);
      }
    });
  });
}
/* an answer sheet's printed rhythm (js/aural/sheet.js): events marked rhy on stave 0 are drawn as rhythm only, on one
   line above the stave (heads, stems up, beams, flags, dots, ties, tuplet numbers), at their own place in the bar */
function drawRhythmAbove(fig,L,o,out,P,use,line,text,f){
  const st=fig.staves[0],RY=o.rhythmAbove===true?6:o.rhythmAbove;
  const vb=st.bars.map(bar=>(bar||[]).map(e=>e.rhy?{dur:e.dur,dots:e.dots|0,tup:e.tup,showDur:e.showDur,showDots:e.showDots,nov:!!e.rhyNov,notes:[{step:'B',oct:4,alter:0,tie:!!e.rtie}]}:e.rhyRest?{dur:e.dur,dots:e.dots|0,tup:e.tup,rest:true}:{dur:e.dur,dots:e.dots|0,tup:e.tup,rest:true,hide:true}));
  if(!vb.some(b=>b.some(e=>!e.hide)))return;
  const vf={key:0,time:fig.time,times:fig.times,bars:fig.bars,staves:[{name:'',clef:'treble',bars:vb}]};
  const VL={CM:clefMap(vf),systems:L.systems.map(sy=>Object.assign({},sy,{staves:[{top:sy.staves[0].top-RY}]})),events:L.events.filter(e=>e.s===0)};
  const o2={marks:o.rhyMarks||null};
  for(const sy of VL.systems)for(const bar of sy.bars)drawBar(vf,VL,sy,bar,0,o2,out,P,use,line,text,f);
  drawTies(vf,VL,o2,out,f);
}
function drawGhost(fig,L,o,out,P,use,line,f){
  const g=o.ghost;let sy=null,bar=null;for(const s of L.systems){const b=s.bars.find(z=>z.b===g.b);if(b){sy=s;bar=b}}
  if(!sy||!sy.staves[g.s])return;
  const sl=bar.slots.find(z=>z.t===g.t),x=g.x!=null?g.x:sl?sl.x:bar.x0+1.4,top=sy.staves[g.s].top;
  out.push(`<g opacity=".45">`);
  if(g.rest){use(G.qrest,x+.5,top+2,COL.ghost)}
  else{const y=top+4-g.pos/2;
    if(g.pos<=-2)for(let q=-2;q>=g.pos;q-=2)line(x-.4,top+4-q/2,x+HEADW+.4,top+4-q/2,.16,COL.ghost);
    if(g.pos>=10)for(let q=10;q<=g.pos;q+=2)line(x-.4,top+4-q/2,x+HEADW+.4,top+4-q/2,.16,COL.ghost);
    P(headPath(g.dur||'q',x,y),COL.ghost,' fill-rule="evenodd"');
    if(g.dur!=='w'){const up=g.pos<MIDLINE;line(up?x+HEADW-.06:x+.06,y,up?x+HEADW-.06:x+.06,y+(up?-3.5:3.5),.12,COL.ghost)}
    if(g.acc!=null){const gl=g.acc===1?G.sharp:g.acc===-1?G.flat:G.natural;use(gl,x-.75,y,COL.ghost)}
  }
  out.push('</g>');
}
Object.assign(M,{layout,render,glyphs:G,HEADW,MIDLINE,accidentalPlan,COL});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
