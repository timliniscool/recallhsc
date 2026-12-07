/* RecallHSC Music · guided recognition of handwritten notation.
   The expected figure is known, so this verifies rather than reads freely. Everything is spatial and order-independent
   (students write all the noteheads first, then go back for stems, beams, dots and accidentals, then dynamics), and
   nothing is judged until Check.

   read(strokes, layout, expected, opts) -> {fig, detected:[…], notes:[…messages], overlay:[{x,y,status}]}
     strokes  [[x,y],[x,y],…][]  in staff-space units of the pad's layout (render(...).L)
     layout   the pad's layout: staves and bars where the student writes
     expected the figure being recalled (used for the bar count, time, key, clefs, and to settle near-misses)
     opts     {hint:'a'|'b'|'c'}

   Pipeline
     1 groupStrokes: split strokes at long straight runs (a stem drawn on from its head, a beam drawn on from a stem),
       then join small touching pieces (a notehead coloured in with several strokes, the bars of a sharp)
     2 classify: each group gets a label: head-filled, head-hollow, vline, hline, curve, dot, blob, zigzag, scribble…
     3 assemble: stems attach to heads; beams and flags count on stem ends; dots, accidentals, ledger lines, rests,
       barlines and dynamics are found by where they sit relative to heads and staves
     4 pitch = notehead centre snapped to the stave's lines and spaces (clef aware); rhythm = head + stem + flags/beams + dots
     5 guided settle: detected events are aligned with the expected ones per stave and bar (left to right); a head within
       0.2 staff spaces of the expected line/space takes the expected pitch, and an accidental that is clearly there but
       hard to read takes the expected one
   A trained symbol classifier can replace steps 1–2: setClassifier({groupStrokes(strokes,ctx), classify(group,ctx)})
   where classify returns {label, prob, heads:[{x,y}]} with the labels above (null: the heuristics decide). It may also
   return the labels acc, rest and mark with model:{acc, rest, stemFlags} (see js/music/symnet.js); groups
   without model are read exactly as before. */
(function(M){
'use strict';
const {ticks,barTicks,posOf,fromDn,CLEFS,keyMap,durOfTicks,splitTicks}=M;

/* ---------- geometry ---------- */
function bbox(pts){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of pts){if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1]}return{x0,y0,x1,y1,w:x1-x0,h:y1-y0,cx:(x0+x1)/2,cy:(y0+y1)/2}}
const plen=pts=>{let l=0;for(let i=1;i<pts.length;i++)l+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);return l};
function resample(pts,step){
  if(pts.length<2)return pts.map(p=>[p[0],p[1]]);
  const out=[[pts[0][0],pts[0][1]]];let acc=0;
  for(let i=1;i<pts.length;i++){let a=out[out.length-1],b=pts[i];let d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    while(acc+d>=step){const t=(step-acc)/d;const q=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];out.push(q);a=q;d=Math.hypot(b[0]-a[0],b[1]-a[1]);acc=0}
    acc+=d}
  const l=pts[pts.length-1];if(Math.hypot(l[0]-out[out.length-1][0],l[1]-out[out.length-1][1])>step*.3)out.push([l[0],l[1]]);
  return out;
}
const reversals=(pts,axis)=>{let n=0,dir=0;for(let i=1;i<pts.length;i++){const d=pts[i][axis]-pts[i-1][axis];if(Math.abs(d)<.03)continue;const s=Math.sign(d);if(dir&&s!==dir)n++;dir=s}return n};
const inter=(a,b,m)=>a.x0-m<=b.x1&&b.x0-m<=a.x1&&a.y0-m<=b.y1&&b.y0-m<=a.y1;

/* ---------- 1 grouping ---------- */
// split a stroke into pieces at long straight vertical or horizontal-ish runs
function segment(stroke){
  const P=resample(stroke,.1);if(P.length<4)return[P];
  const dirOf=i=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)];return Math.atan2(b[1]-a[1],b[0]-a[0])};
  const kind=P.map((_,i)=>{const a=dirOf(i),v=Math.abs(Math.abs(a)-Math.PI/2)<.33,h=Math.abs(Math.sin(a))<.5;return v?'v':h?'h':''});
  const runs=[];let s=0;
  for(let i=1;i<=P.length;i++){if(i===P.length||kind[i]!==kind[s]){runs.push({k:kind[s],a:s,b:i-1});s=i}}
  const cuts=[];
  for(const r of runs){if(!r.k)continue;const len=plen(P.slice(r.a,r.b+1));const chord=Math.hypot(P[r.b][0]-P[r.a][0],P[r.b][1]-P[r.a][1]);
    if(len>=(r.k==='v'?1.7:1.6)&&chord/len>.85)cuts.push([r.a,r.b])}
  if(!cuts.length)return[P];
  const out=[];let at=0;
  for(const[a,b]of cuts){if(a-at>=3)out.push(P.slice(at,a+1));out.push(P.slice(a,b+1));at=b}
  if(P.length-at>=3)out.push(P.slice(at));
  return out.filter(p=>p.length>=2||plen(p)>0||p.length===1);
}
function defaultGroup(strokes){
  const pieces=[];strokes.forEach((s,si)=>{if(!s||!s.length)return;for(const p of segment(s))pieces.push({pts:p,si,bb:bbox(p),len:plen(p)})});
  // small pieces that touch join up (a coloured-in head; the bars of a sharp); long straight lines stay alone
  const big=p=>Math.max(p.bb.w,p.bb.h)>2.6||(p.len>1.5&&straightness(p.pts)>.9&&Math.max(p.bb.w,p.bb.h)>1.5);
  const par=pieces.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i]));
  for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++){
    const a=pieces[i],b=pieces[j];if(big(a)||big(b))continue;
    if(!inter(a.bb,b.bb,.05))continue;
    const u=bbox(a.pts.concat(b.pts));if(u.w>2.6||u.h>2.4)continue;
    par[find(i)]=find(j);
  }
  const g=new Map();pieces.forEach((p,i)=>{const r=find(i);if(!g.has(r))g.set(r,[]);g.get(r).push(p)});
  return[...g.values()].map(ps=>{const pts=ps.flatMap(p=>p.pts);return{pieces:ps,pts,bb:bbox(pts),len:ps.reduce((a,p)=>a+p.len,0)}});
}
function straightness(pts){const l=plen(pts);if(l<1e-6)return 1;return Math.hypot(pts[pts.length-1][0]-pts[0][0],pts[pts.length-1][1]-pts[0][1])/l}

/* ---------- 2 classification (heuristic default) ---------- */
// ink coverage of the middle of a shape on a fine grid: coloured-in heads are full, open heads are empty in the middle
// strokes whose boxes touch (or nearly), joined into blobs, for the noteheads-only steps
function headBlobs(strokes){
  const items=strokes.filter(x=>x&&x.length).map(x=>({pts:x,bb:bbox(x)}));
  const par=items.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i]));
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const a=items[i].bb,b=items[j].bb;
    if(!inter(a,b,.2))continue;const u=bbox(items[i].pts.concat(items[j].pts));if(u.w>3||u.h>2.2)continue;par[find(i)]=find(j)}
  const g=new Map();items.forEach((it,i)=>{const r=find(i);if(!g.has(r))g.set(r,[]);g.get(r).push(it)});
  return[...g.values()].map(ps=>{const pts=ps.flatMap(p=>p.pts),pieces=ps.flatMap(p=>segment(p.pts).map(q=>({pts:q,bb:bbox(q),len:plen(q)})));return{pieces,pts,bb:bbox(pts),len:pieces.reduce((a,p)=>a+p.len,0)}});
}
function innerInk(g){
  const b=g.bb,cell=.12,W=Math.max(1,Math.ceil(b.w/cell)),H=Math.max(1,Math.ceil(b.h/cell)),grid=new Uint8Array(W*H);
  for(const p of g.pieces)for(const q of resample(p.pts,.05)){const x=Math.min(W-1,Math.floor((q[0]-b.x0)/cell)),y=Math.min(H-1,Math.floor((q[1]-b.y0)/cell));grid[y*W+x]=1}
  let all=0,inn=0,innN=0;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const v=grid[y*W+x];all+=v;const ix=(x+.5)/W,iy=(y+.5)/H;if(ix>.3&&ix<.7&&iy>.3&&iy<.7){innN++;inn+=v}}
  return{inner:innN?inn/innN:1,fill:all/(W*H)};
}
function closedLoop(g){if(g.pieces.length!==1)return false;const p=g.pieces[0].pts,b=g.bb,d=Math.hypot(p[0][0]-p[p.length-1][0],p[0][1]-p[p.length-1][1]);return d<=Math.max(.35,.45*Math.max(b.w,b.h))}
function defaultClassify(g){
  const b=g.bb,mx=Math.max(b.w,b.h),mn=Math.min(b.w,b.h),one=g.pieces.length===1,st=one?straightness(g.pieces[0].pts):0;
  if(mx<=.55)return{label:'dot',prob:.8};
  if(one&&st>.88&&mx>=1){
    const ang=Math.atan2(b.h,b.w);
    if(b.h>=1.2&&b.w<=.75&&ang>1.1)return{label:'vline',prob:.85};
    const p=g.pieces[0].pts,slope=Math.abs((p[p.length-1][1]-p[0][1])/((p[p.length-1][0]-p[0][0])||1e-6));
    if(slope<=.8)return{label:'hline',prob:.8,slope};
  }
  if(mx<=2.4&&mn>=.32&&b.w>=.55&&b.h<=1.45&&b.w>=b.h*.8){
    if(b.h<.62&&b.w/b.h>1.8&&innerInk(g).fill>.45)return{label:'block',prob:.6};
    const ink=innerInk(g),loop=closedLoop(g);
    if(g.len/Math.max(.1,mx)>3.6&&ink.inner>.38)return{label:'head-filled',prob:.75,heads:[{x:b.cx,y:b.cy}]};
    if(ink.inner>.55)return{label:'head-filled',prob:.65,heads:[{x:b.cx,y:b.cy}]};
    if(loop||ink.inner<.25)return{label:'head-hollow',prob:loop?.75:.55,heads:[{x:b.cx,y:b.cy}]};
    return{label:'head-filled',prob:.4,heads:[{x:b.cx,y:b.cy}]};
  }
  if(b.h>=1.6&&b.w<=1.8&&reversals(g.pts,0)>=3)return{label:'zigzag',prob:.6};
  if(mx>3&&b.h<1.6)return{label:'longcurve',prob:.5};
  return{label:'curve',prob:.4};
}
let CLASSIFIER=null;
function setClassifier(c){CLASSIFIER=c&&typeof c.classify==='function'?c:null}

/* ---------- 3–5 assembly ---------- */
function staffOf(L,x,y){
  let best=null;
  L.systems.forEach((sy,si)=>{if(x<-1||x>sy.x1+2)return;sy.staves.forEach((sv,s)=>{const d=y<sv.top?sv.top-y:y>sv.top+4?y-sv.top-4:0;if(!best||d<best.d)best={d,si,s,top:sv.top,sy}})});
  return best;
}
/* blank paper (hint c): the student draws their own stave lines. Find them (long flat strokes in groups of 3–5), then
   map every other stroke onto the pad's staves so the rest of the reading works unchanged. Returns null if the drawn
   staves can't be matched to the figure's staves. */
function ownStaves(strokes,L,N){
  const lines=[],rest=[];
  for(const st of strokes){if(!st.length){continue}const b=bbox(st);if(b.w>=4&&b.h<=Math.max(.7,b.w*.06))lines.push({st,b,y:b.cy});else rest.push(st)}
  if(lines.length<3)return null;
  lines.sort((a,c)=>a.y-c.y);
  const groups=[];let g=[lines[0]];
  for(const l of lines.slice(1)){const gap=l.y-g[g.length-1].y;if(gap>.35&&gap<2.6&&g.length<5)g.push(l);else{groups.push(g);g=[l]}}
  groups.push(g);
  const staves=groups.filter(x=>x.length>=3).map(x=>({top:x[0].y,gap:(x[x.length-1].y-x[0].y)/(x.length-1),x0:Math.min(...x.map(l=>l.b.x0)),x1:Math.max(...x.map(l=>l.b.x1))}));
  const slots=[];L.systems.forEach((sy,si)=>sy.staves.forEach((sv,s)=>slots.push({si,s,top:sv.top,sy})));
  // the drawn staves fill the pad's staves in order, a whole system at a time (the pad's empty extra systems stay
  // unused); more drawn staves than the pad has, or a part of a system, can't be matched
  if(staves.length!==slots.length){if(!N||staves.length>slots.length||staves.length%N)return null;slots.length=staves.length}
  const map=(pt)=>{let k=0,best=1e9;staves.forEach((st,i)=>{const d=pt[1]<st.top?st.top-pt[1]:pt[1]>st.top+4*st.gap?pt[1]-st.top-4*st.gap:0;if(d<best){best=d;k=i}});
    const st=staves[k],sl=slots[k],px=sl.sy.prefix;return[px+(pt[0]-px)/st.gap,sl.top+(pt[1]-st.top)/st.gap,k]};
  const unmap=(pt,k)=>{const st=staves[k],sl=slots[k],px=sl.sy.prefix;return[px+(pt[0]-px)*st.gap,st.top+(pt[1]-sl.top)*st.gap]};
  // each stroke is mapped with the stave its middle is nearest to
  const out=rest.map(st=>{const b=bbox(st),k=map([b.cx,b.cy])[2],sl=slots[k],stv=staves[k],px=sl.sy.prefix;return st.map(p=>[px+(p[0]-px)/stv.gap,sl.top+(p[1]-stv.top)/stv.gap])});
  return{strokes:out,unmap,map};
}
function read(strokes,L,exp,opts){
  opts=opts||{};const hint=opts.hint||'a',notes=[];
  let own=null;
  if(hint==='c'){own=ownStaves(strokes,L,exp.staves.length);if(own)strokes=own.strokes;else notes.push('Couldn’t find your stave lines (draw five long lines for each stave), so the notes were read against where the staves would be.')}
  const ctx={L,exp,hint};
  const groups=(CLASSIFIER&&CLASSIFIER.groupStrokes?CLASSIFIER.groupStrokes(strokes,ctx):defaultGroup(strokes)).map(g=>g.bb?g:Object.assign(g,{bb:bbox(g.pts)}));
  for(const g of groups){const c=(CLASSIFIER?CLASSIFIER.classify(g,ctx):null)||defaultClassify(g);Object.assign(g,{label:c.label,prob:c.prob,heads:c.heads||null,slope:c.slope,model:c.model||null});g.used=false}
  // noteheads-only steps (opts.headsOnly): everything written is a notehead, so each blob of ink (strokes that touch)
  // is one head, placed by the middle of its box. Whatever shape it is (slanted, flat, a scribble), only its height counts.
  if(opts.headsOnly){
    const blobs=headBlobs(strokes);groups.length=0;
    for(const g of blobs){const mx=Math.max(g.bb.w,g.bb.h);if(mx<=.3)continue;
      // tall and narrow: an accidental (a flat, sharp or natural), read the usual way; anything else is a head
      if(g.bb.h>=1.2&&g.bb.h>=1.25*g.bb.w){const c=(CLASSIFIER?CLASSIFIER.classify(g,ctx):null)||defaultClassify(g);
        const lab=c.label==='acc'&&c.model?'acc':'curve';
        groups.push(Object.assign(g,{label:lab,prob:c.prob,heads:null,slope:c.slope,model:c.model||null,used:false}));continue}
      const ii=innerInk(g),hollow=ii.inner<.2&&ii.fill<.55&&mx>=.6;
      groups.push(Object.assign(g,{label:hollow?'head-hollow':'head-filled',prob:1,heads:null,used:false}))}
  }
  // the stave each group belongs to, and drop anything in the clef/key/time area
  const prefixX=sy=>sy.prefix-.2;
  for(const g of groups){const f=staffOf(L,g.bb.cx,g.bb.cy);g.st=f;if(!f||g.bb.cx<prefixX(f.sy)||f.d>6)g.ignore=true}
  const live=groups.filter(g=>!g.ignore);
  // words written above a stave (a tempo, "cresc.", a performance direction): a run of three or more blobs side by side,
  // wholly above the stave with nothing reaching down into it, is text, not notes
  if(!opts.headsOnly){const up=live.filter(g=>g.st&&g.bb.y1<g.st.top-.3&&g.bb.cy<g.st.top-1.2).sort((a,b)=>a.bb.x0-b.bb.x0),seen=new Set();
    for(const g of up){if(seen.has(g))continue;const run=[g];seen.add(g);let x1=g.bb.x1,y0=g.bb.y0,y1=g.bb.y1;
      for(const h of up){if(seen.has(h)||h.st.si!==g.st.si||h.st.s!==g.st.s)continue;if(h.bb.x0>x1+1.6)continue;if(h.bb.y1<y0-.5||h.bb.y0>y1+.5)continue;run.push(h);seen.add(h);x1=Math.max(x1,h.bb.x1);y0=Math.min(y0,h.bb.y0);y1=Math.max(y1,h.bb.y1)}
      // a blob with a stem reaching into the stave is a note (a run of high notes, or a note under a word): never text
      const stemmed=h=>live.some(v=>v.label==='vline'&&v.bb.h>=1.5&&v.bb.cx>=h.bb.x0-.6&&v.bb.cx<=h.bb.x1+.6&&Math.min(Math.abs(v.bb.y0-h.bb.cy),Math.abs(v.bb.y1-h.bb.cy))<=1&&v.bb.y1>h.st.top+.5);
      const words=run.filter(h=>!stemmed(h));
      if(words.length>=3&&Math.max(...words.map(h=>h.bb.x1))-Math.min(...words.map(h=>h.bb.x0))>=1.8)for(const h of words){h.label='mark';h.used=true;h.text=true}}}
  // a beam drawn in one stroke with a stem at either end: split the upright run off, so the stem is a stem and the
  // rest can be the beam
  if(!opts.headsOnly)for(const g of live.slice()){
    if(!(g.label==='curve'||g.label==='longcurve'||g.label==='zigzag')||g.bb.w<1.4||g.pieces.length>3)continue;
    const P=g.pts;if(P.length<6||thinAlong(g)<=.9)continue;
    const run=(from,dir)=>{let x0=P[from][0],x1=x0,y0=P[from][1],y1=y0,k=from;for(let i=from+dir;i>=0&&i<P.length;i+=dir){x0=Math.min(x0,P[i][0]);x1=Math.max(x1,P[i][0]);y0=Math.min(y0,P[i][1]);y1=Math.max(y1,P[i][1]);if(x1-x0>.5)break;k=i}return{k,h:Math.abs(P[k][1]-P[from][1])}};
    const e=run(P.length-1,-1),st=run(0,1);
    const mkG=(pts,label)=>{const pc={pts,bb:bbox(pts),len:plen(pts)};const ng={pieces:[pc],pts,bb:pc.bb,len:pc.len,label,prob:.6,heads:null,used:false};ng.st=g.st;return ng};
    // a stem at both ends (a beamed pair in one stroke: down, across, up, or the other way): two stems and the beam
    if(e.h>=1.2&&st.h>=1.2&&e.k-st.k>=3){const mid=mkG(P.slice(st.k,e.k+1),'curve');
      if(thinAlong(mid)<=.9&&mid.bb.w>=1){live.splice(live.indexOf(g),1,mkG(P.slice(0,st.k+1),'vline'),mid,mkG(P.slice(e.k),'vline'));continue}}
    const pick=e.h>=st.h?{a:e.k,b:P.length-1,h:e.h}:{a:0,b:st.k,h:st.h};
    if(pick.h<1.2)continue;
    const stemPts=P.slice(pick.a,pick.b+1),restPts=pick.a===0?P.slice(pick.b):P.slice(0,pick.a+1);if(restPts.length<2)continue;
    const sG=mkG(stemPts,'vline'),rG=mkG(restPts,'curve');
    if(thinAlong(rG)>.9)continue;
    live.splice(live.indexOf(g),1,sG,rG);
  }

  // heads (a long head-like blob can be two heads of a second stacked: keep it simple: one head per blob)
  const heads=[];
  // a long thin "head" across another head is the ledger line through it
  if(!opts.headsOnly)for(const g of live)if((g.label==='head-filled'||g.label==='head-hollow')&&!(g.heads&&g.heads.length>1)&&g.bb.w>=1.2&&g.bb.h<.45&&live.some(o=>o!==g&&(o.label==='head-filled'||o.label==='head-hollow')&&o.bb.x1>g.bb.x0&&o.bb.x0<g.bb.x1&&Math.abs(o.bb.cy-g.bb.cy)<.6&&o.bb.h>=g.bb.h))g.label='hline';
  // a speck just right of a head, with no stem of its own, is that note's dot (fast heads can be small too, so it must be tiny)
  if(!opts.headsOnly)for(const g of live)if((g.label==='head-filled'||g.label==='head-hollow')&&!(g.heads&&g.heads.length>1)&&Math.max(g.bb.w,g.bb.h)<.25&&!live.some(v=>v.label==='vline'&&Math.abs(v.bb.cx-g.bb.cx)<.7&&g.bb.cy>=v.bb.y0-1&&g.bb.cy<=v.bb.y1+1)&&live.some(o=>o!==g&&(o.label==='head-filled'||o.label==='head-hollow')&&g.bb.cx-o.bb.cx>.45&&g.bb.cx-o.bb.cx<2.6&&Math.abs(g.bb.cy-o.bb.cy)<=.9))g.label='dot';
  for(const g of live)if(g.label==='head-filled'||g.label==='head-hollow'){for(const h of g.heads||[{x:g.bb.cx,y:g.bb.cy}])heads.push({x:h.x,y:h.y,w:g.bb.w,h:g.bb.h,filled:g.label==='head-filled',g,st:g.st,stem:null,flags:0,beams:0,dots:0,acc:null,art:null});g.used=true}

  // a stem written with a wobble or a hook in the same stroke reads as a zigzag: one that rises from a head is a stem
  if(!opts.headsOnly)for(const g of live)if((g.label==='zigzag'||(g.label==='curve'&&g.bb.w<=.6))&&!g.used&&g.bb.h>=1.5&&g.bb.w<=1.2&&heads.some(h=>h.st.si===g.st.si&&Math.abs(h.x-g.bb.cx)<=h.w/2+.6&&Math.min(Math.abs(h.y-g.bb.y0),Math.abs(h.y-g.bb.y1))<=.8))g.label='vline';
  // stems: vertical lines with a head at one end
  const vlines=live.filter(g=>g.label==='vline');
  for(const v of vlines){
    const sx=v.bb.cx;let best=null;
    for(const h of heads){if(h.st.si!==v.st.si)continue;
      const dx=Math.abs(sx-h.x);if(dx>h.w/2+.85)continue; // handwritten stems often sit a little off the head
      const dBot=Math.abs(v.bb.y1-h.y),dTop=Math.abs(v.bb.y0-h.y);const d=Math.min(dBot,dTop);
      // a gap bridged by a piece of the same stroke (a stem drawn down from the head, split in two) still joins them
      let bridge=null;if(d>1.0&&d<=2.4){const ey=dBot<=dTop?v.bb.y1:v.bb.y0,touch=(b,x0,x1,y0,y1)=>b.x1>=x0-.25&&b.x0<=x1+.25&&b.y1>=y0-.25&&b.y0<=y1+.25;
        bridge=live.find(g=>!g.used&&g!==v&&g!==h.g&&(g.label==='curve'||g.label==='vline'||g.label==='hline')&&g.bb.h<=2.4&&touch(g.bb,h.x-h.w/2,h.x+h.w/2,h.y-h.h/2,h.y+h.h/2)&&touch(g.bb,v.bb.x0,v.bb.x1,ey-.3,ey+.3))||null}
      if(d>1.0&&!bridge)continue;const sc=(bridge?1:d)+dx*.3+(1-(h.g.prob??1))*.8;if(!best||sc<best.sc)best={h,sc,up:dBot<=dTop,bridge}}
    if(best){v.used=true;v.stem=true;if(best.bridge){best.bridge.used=true;if(!best.h.stem)best.h.stem=v;if(best.up)v.bb=Object.assign({},v.bb,{y1:Math.max(v.bb.y1,best.h.y)});else v.bb=Object.assign({},v.bb,{y0:Math.min(v.bb.y0,best.h.y)})}v.up=best.up;v.end=best.up?v.bb.y0:v.bb.y1;
      // a stem shared by a chord: every head along it
      // (not a head by the root that another stem about as near starts from: two close notes, each on its own stem)
      for(const h of heads)if(h.st.si===v.st.si&&Math.abs(sx-h.x)<=h.w/2+.55&&h.y>=v.bb.y0-1&&h.y<=v.bb.y1+1&&!h.stem&&(h===best.h||!vlines.some(o=>o!==v&&o.st&&o.st.si===v.st.si&&(Math.abs(o.bb.cx-h.x)<Math.abs(sx-h.x)-.1||(Math.abs(o.bb.cx-h.x)<=Math.abs(sx-h.x)+.15&&Math.abs(o.bb.cx-sx)>=.5&&Math.abs(h.y-v.end)>Math.abs(h.y-(best.up?v.bb.y1:v.bb.y0))&&Math.min(Math.abs(o.bb.y0-h.y),Math.abs(o.bb.y1-h.y))<=.6))&&Math.min(Math.abs(o.bb.y0-h.y),Math.abs(o.bb.y1-h.y))<=1)))h.stem=v;}
  }
  // a chord's heads all sit at one end of its stem: a "head" at the other (free) end, at its tip, is part of a beam, a flag, a
  // tremolo slash or a tuplet bracket, so it stops being a head and can be read as what it is
  for(let i=heads.length-1;i>=0;i--){const h=heads[i],v=h.stem;if(!v||v.synthetic)continue;const free=v.up?v.bb.y0:v.bb.y1,root=v.up?v.bb.y1:v.bb.y0;
    if(Math.abs(h.y-free)<Math.abs(h.y-root)&&Math.abs(h.y-free)<1.2&&Math.abs(v.bb.y1-v.bb.y0)>=1.6&&heads.some(o=>o!==h&&o.stem===v&&Math.abs(o.y-root)<Math.abs(o.y-free))&&(h.g.heads||[1]).length<=1){
      heads.splice(i,1);h.g.used=false;h.g.label='curve'}}
  // far above or below the stave, with no stem and a doubtful read: a letter ("tr"), not a note
  for(let i=heads.length-1;i>=0;i--){const h=heads[i],t=h.st.top;if(!h.stem&&(((h.g.prob??1)<.6&&(h.y<t-2.6||h.y>t+6.6))||h.y<t-4||h.y>t+8)&&(h.g.heads||[1]).length<=1){heads.splice(i,1);h.g.used=true;h.g.label='mark'}}
  // a doubtful stemless "head" at the end of a long curve is the hooked end of that slur
  for(let i=heads.length-1;i>=0;i--){const h=heads[i];if(h.stem||(h.g.prob??1)>=.5||(h.g.heads||[1]).length>1)continue;
    if(live.some(v=>v!==h.g&&v.bb.h>=1.5&&v.bb.w<=.8&&Math.abs(v.bb.cx-h.x)<=h.w/2+.8&&Math.min(Math.abs(v.bb.y0-h.y),Math.abs(v.bb.y1-h.y))<=1))continue; // a stem-like stroke reaches it: a note
    if(live.some(c=>(c.label==='curve'||c.label==='longcurve')&&c!==h.g&&c.bb.w>=3&&c.st&&c.st.si===h.st.si&&Math.min(Math.abs(c.bb.x1-h.x),Math.abs(c.bb.x0-h.x))<=1&&h.g.bb.x1>=c.bb.x0-.3&&h.g.bb.x0<=c.bb.x1+.3&&h.g.bb.y1>=c.bb.y0-.3&&h.g.bb.y0<=c.bb.y1+.3)){heads.splice(i,1);h.g.used=true;h.g.label='mark'}}
  const stems=vlines.filter(v=>v.stem);
  for(const s of stems)if(s.model&&s.model.stemFlags)s.flags=s.model.stemFlags; // a stem the classifier read with its flag(s)
  // beams: lines (or flat scribbles) that reach the free ends of stems; flags: curves from a free end
  for(const g of live){
    if(g.used)continue;
    const flatBlob=(g.label==='block'||g.label==='curve'||g.label==='longcurve'||g.label==='head-filled')&&g.bb.w>=1.4&&(g.bb.h<=Math.max(1.1,g.bb.w*.45)||(g.bb.h<=g.bb.w*.75&&thinAlong(g)<=.9));
    if(g.label==='hline'||flatBlob){
      // down among the dynamics (a hairpin, a long slur) a line must meet the stem ends closely to be a beam
      const near=g.st&&g.bb.cy>g.st.top+4.4?.9:1.9;
      const hit=stems.filter(s=>s.bb.cx>=g.bb.x0-.45&&s.bb.cx<=g.bb.x1+.45&&Math.abs(yAt(g,s.bb.cx)-s.end)<=near&&(s.up?yAt(g,s.bb.cx)<=Math.max(s.end+1.2,s.bb.y1-1.5):yAt(g,s.bb.cx)>=Math.min(s.end-1.2,s.bb.y0+1.5))); // a stem may poke past its beam
      // a beam gone over twice (retraced): the second line lies on the first, so it is the same beam
      const T=.25,retrace=hit.length>=1&&live.some(o=>o!==g&&o.hits&&(()=>{const sh=hit.filter(s=>o.hits.includes(s));return sh.length>=Math.min(2,hit.length)&&sh.reduce((a,s)=>a+Math.abs(yAt(g,s.bb.cx)-yAt(o,s.bb.cx)),0)/sh.length<T})());
      if(retrace){g.used=true;g.beam=true;continue}
      // a beam drawn in pieces that overlap at one stem: that stem has this beam once
      const once=s=>live.some(o=>o!==g&&o.hits&&o.hits.includes(s)&&hit.filter(t=>o.hits.includes(t)).length===1&&Math.abs(yAt(g,s.bb.cx)-yAt(o,s.bb.cx))<.3);
      // one stem reached and a short straight line that stops just short of the next stem's end: a beam drawn a little short
      if(hit.length===1&&g.bb.w<=1.8&&thinAlong(g)<=.2){const s0=hit[0],far=Math.abs(s0.bb.cx-g.bb.x0)<Math.abs(s0.bb.cx-g.bb.x1)?g.bb.x1:g.bb.x0,dir=Math.sign(far-s0.bb.cx);
        const s2=stems.find(t=>t!==s0&&t.st.si===s0.st.si&&t.up===s0.up&&(t.bb.cx-far)*dir>-.2&&(t.bb.cx-far)*dir<=.6&&Math.abs(yAt(g,far)-t.end)<=.6);if(s2)hit.push(s2)}
      if(hit.length>=2||(hit.length===1&&g.bb.w<=1.8)){g.used=true;g.beam=true;g.hits=hit;const k=beamLevels(g);
        // a piece of the same stroke at a height this stem already has a beam at (within .3: the way back of a zigzag) adds none
        for(const s of hit){const y=yAt(g,s.bb.cx),lv=s.levels||(s.levels=[]);const si=g.pieces.length===1?g.pieces[0].si:null;if(once(s)||(si!=null&&lv.some(v=>v.si===si&&Math.abs(v.y-y)<.3)))continue;lv.push({y,si});s.beams=(s.beams||0)+k;if(hit.length>=2)s.joined=true}
        for(const s of hit)if(hit.length>=2)s.joined=true;continue}
      if(hit.length===1&&g.label!=='head-filled')g.frag=hit; // a piece of a beam drawn in parts: decided once the groups are known
    }
    if(g.label==='curve'||g.label==='longcurve'||g.label==='zigzag'||g.label==='hline'){
      const s=stems.find(s=>Math.abs(g.bb.x0-s.bb.cx)<=.6&&(s.up?g.bb.y0>=s.end-.7&&g.bb.y0<=s.end+1.4:g.bb.y1<=s.end+.7&&g.bb.y1>=s.end-1.4)&&g.bb.cx>s.bb.cx-.2&&g.bb.w<=2.4);
      // a short straight line from this stem's end that stops just short of the next stem's end (within .6 across and
      // up or down) is a beam drawn a little short, not a flag: both notes are beamed
      const s2=s&&!(g.model&&g.model.flags)&&g.bb.w>=.6&&thinAlong(g)<=.2?stems.find(t=>t!==s&&t.st.si===s.st.si&&t.up===s.up&&t.bb.cx>g.bb.x1-.2&&t.bb.cx-g.bb.x1<=.6&&Math.abs(yAt(g,g.bb.x1)-t.end)<=.6):null;
      if(s2){g.used=true;g.beam=true;g.hits=[s,s2];for(const t of g.hits){t.beams=(t.beams||0)+1;t.joined=true}continue}
      if(s){g.used=true;s.flags=(s.flags||0)+(g.model&&g.model.flags?g.model.flags:(g.bb.h>2.5?2:1));continue}
    }
  }
  // a beam drawn in pieces: a piece from one stem of a beamed group that ends at (or near) the next stem beams both
  for(const g of live){if(!g.frag||g.used)continue;const s0=g.frag[0];if(!s0.joined)continue;
    const more=stems.filter(s=>s!==s0&&s.joined&&s.st.si===s0.st.si&&Math.min(Math.abs(s.bb.cx-g.bb.x0),Math.abs(s.bb.cx-g.bb.x1))<=1.1&&Math.abs(yAt(g,s.bb.cx)-s.end)<=1.9&&live.some(o=>o.hits&&o.hits.includes(s)&&o.hits.includes(s0)));
    // only up to the number of beams the group already has elsewhere (a tuplet bracket under plain quavers adds none)
    const grp=stems.filter(s=>s.joined&&live.some(o=>o.hits&&o.hits.length>=2&&o.hits.includes(s)&&o.hits.includes(s0))),top=Math.max(...grp.map(s=>s.beams||0)),add=[s0,...more].filter(s=>(s.beams||0)<top);
    if(more.length&&add.length){g.used=true;g.beam=true;g.hits=[s0,...more];for(const s of add)s.beams=(s.beams||0)+1}}
  // a second beam drawn a little short of the group's first or last stem: it still reaches that stem, when another beam
  // joins that stem to the ones this beam reaches
  for(const g of live){if(!g.hits||g.hits.length<2)continue; // a one-stem beamlet (dotted rhythms) stays as drawn
    for(let pass=0;pass<2;pass++)for(const s of stems){if(g.hits.includes(s)||!s.joined)continue;const gap=Math.min(Math.abs(s.bb.cx-g.bb.x0),Math.abs(s.bb.cx-g.bb.x1));if(gap>(g.hits.length>=3?1.5:1.1)||(s.bb.cx>g.bb.x0&&s.bb.cx<g.bb.x1))continue;
      if(Math.abs(yAt(g,s.bb.cx)-s.end)>1.9)continue;
      if(live.some(o=>o!==g&&o.hits&&o.hits.includes(s)&&o.hits.some(t=>g.hits.includes(t)))){s.beams=(s.beams||0)+1;g.hits=g.hits.concat(s)}}}
  // a beam over a head the stems missed (its stem drawn in the same stroke as the beam): that head is beamed too
  for(const g of live){if(!g.beam)continue;const by=x=>yAt(g,x);
    for(const h of heads)if(!h.stem&&h.st.si===g.st.si&&h.x>=g.bb.x0-.6&&h.x<=g.bb.x1+.6&&Math.abs(by(h.x)-h.y)>=1.5&&Math.abs(by(h.x)-h.y)<=5){
      const up=by(h.x)<h.y;h.stem={beams:1,flags:0,up,end:by(h.x),bb:{cx:h.x,y0:Math.min(h.y,by(h.x)),y1:Math.max(h.y,by(h.x))},synthetic:true}}}
  for(const h of heads)if(h.stem){h.beams=h.stem.beams||0;h.flags=h.stem.flags||0}
  // grace notes (acciaccature): a flagged, unbeamed note whose stem a short thin slash crosses (reaching both sides of
  // the stem, clear of its free end, where a flag starts), with a note just after it. An ornament, not part of the figure's rhythm: dropped
  for(const v of stems){if(!(v.flags>=1)||v.beams||v.joined)continue;const cx=v.bb.cx;
    const own=heads.filter(h=>h.stem===v);if(!own.length||own.length>1)continue;
    if(!heads.some(h=>h.st.si===v.st.si&&h.x>cx+.5&&h.x<cx+4.5&&h.stem!==v))continue;
    const slash=live.find(g=>g!==v&&g!==own[0].g&&g.label!=='mark'&&g.pieces.some(p=>{const L=Math.hypot(p.bb.w,p.bb.h);
      return L>=.45&&L<=1.7&&p.bb.x0<cx-.1&&p.bb.x1>cx+.1&&p.bb.cy>v.bb.y0+.2&&p.bb.cy<v.bb.y1-.2&&(v.up?p.bb.y0>v.end+.25:p.bb.y1<v.end-.25)&&thinOf(p.pts)<.25&&p.bb.h<=1.3}));
    if(!slash)continue;slash.used=true;slash.label='mark';for(const h of own){heads.splice(heads.indexOf(h),1);h.g.used=true;h.g.label='mark'}}
  // dots: just right of a head (rhythm), or above/below it (staccato)
  for(const g of live){if(g.used||g.label!=='dot')continue;
    let best=null;for(const h of heads){if(h.st.si!==g.st.si||h.st.s!==g.st.s)continue;const dx=g.bb.cx-h.x,dy=g.bb.cy-h.y;
      if(dx>.45&&dx<2.6&&Math.abs(dy)<=.9){const sc=dx+Math.abs(dy);if(!best||sc<best.sc)best={h,sc,k:'dot'}}
      else if(Math.abs(dx)<.9&&Math.abs(dy)>.5&&Math.abs(dy)<2.4){const sc=Math.abs(dy)+3;if(!best||sc<best.sc)best={h,sc,k:'stacc'}}}
    if(best){g.used=true;if(best.k==='dot')best.h.dots++;else best.h.art='staccato'}}
  // accidentals the classifier read: each to the head it best stands before (just under a staff space left of the head's
  // middle, at its height). A hurried sign often overlaps its own head, so it may reach past the head's left edge
  for(const g of live){if(g.used||g.label!=='acc'||!g.model||!g.st)continue;let best=null;
    for(const h of heads){if(h.st.si!==g.st.si)continue;const dx=h.x-g.bb.cx,dy=g.bb.cy-h.y;
      if(dx<.15||g.bb.x1>h.x+.3||g.bb.x1<h.x-h.w/2-1.7||Math.abs(dy)>2.2||g.bb.h>3.8)continue;const sc=1.5*Math.abs(dx-.9)+Math.abs(dy);if(!best||sc<best.sc)best={h,sc}}
    if(best&&best.h.acc==null){best.h.acc=g.model.acc;best.h.accBox=g.bb;g.used=true}}
  // accidentals: what's left just left of a head
  for(const h of heads){if(h.acc!=null)continue;
    // (a mark the classifier flags as maybe an accidental counts only right beside the head, at its height)
    const accLike=g=>g.label==='mark'&&g.model&&g.model.accLike&&g.bb.x1>=h.x-h.w/2-1.2&&Math.abs(g.bb.cy-h.y)<=1.3;
    const zone=live.filter(g=>!g.used&&g.st&&g.st.si===h.st.si&&g.label!=='zigzag'&&g.label!=='block'&&g.label!=='rest'&&(g.label!=='mark'||accLike(g))&&g.bb.x1<=h.x-h.w/2+.35&&g.bb.x1>=h.x-h.w/2-1.7&&g.bb.cy>=h.y-2.2&&g.bb.cy<=h.y+2.2&&g.bb.h<=3.8);
    if(!zone.length)continue;
    // only the nearest cluster (the bars of one accidental)
    zone.sort((a,b)=>b.bb.x1-a.bb.x1);const cl=[zone[0]];let grew=true;while(grew){grew=false;for(const z of zone)if(!cl.includes(z)&&cl.some(c=>inter(c.bb,z.bb,.35))){cl.push(z);grew=true}}
    const bb=bbox(cl.flatMap(c=>c.pts)),ma=cl.find(c=>c.label==='acc');
    if(ma){h.acc=ma.model.acc;h.accBox=bb;cl.forEach(c=>c.used=true);continue} // the classifier read the accidental
    if(bb.h<1.1)continue;
    const v=cl.reduce((a,c)=>a+c.pieces.filter(p=>p.bb.h>=1&&p.bb.w<=.7&&straightness(p.pts)>.8).length,0);
    const hz=cl.reduce((a,c)=>a+c.pieces.filter(p=>p.bb.w>=.45&&p.bb.h<=Math.max(.7,p.bb.w*.8)&&straightness(p.pts)>.8).length,0);
    const curvy=cl.reduce((a,c)=>a+c.pieces.filter(p=>straightness(p.pts)<.75&&p.bb.h<1.6).length,0);
    let acc='?';
    if(v>=2&&hz>=2)acc=1;else if(v>=2&&hz>=1)acc=0;else if(v>=1&&curvy>=1&&bb.w<1.6)acc=-1;else if(v===1&&hz===0&&curvy===0&&bb.w<.7)acc='?';
    h.acc=acc;h.accBox=bb;cl.forEach(c=>c.used=true);
  }
  // ledger lines, ties and barlines: recognised so they don't count as anything else
  for(const g of live){if(g.used)continue;
    if(g.label==='hline'&&g.bb.w<=3.6&&heads.some(h=>Math.abs(h.x-g.bb.cx)<1.6&&Math.abs(h.y-g.bb.cy)<1.2)){g.used=true;g.ledger=true;continue}
    if((g.label==='longcurve'||g.label==='curve'||g.label==='hline')&&g.bb.w>=1.6&&g.bb.h<=1.3&&heads.filter(h=>Math.abs(h.y-g.bb.cy)<1.6&&h.x>=g.bb.x0-1.2&&h.x<=g.bb.x1+1.2).length>=2){g.used=true;g.tie=true}
  }
  // outside the stave the ledger lines decide the pitch, not the exact height: a head with a ledger line through it is
  // on that ledger (the first, second... counted out from the stave), one just past the last ledger is in the space
  // beyond it. Hand-drawn ledgers are rarely a staff space apart, so the height alone often lands a step out.
  for(const h of heads){const t=h.st.top,bot=t+4,below=h.y>bot+.6,above=h.y<t-.6;if(!below&&!above)continue;
    const cand=live.filter(g=>(g.ledger||(g.label==='hline'&&!g.beam&&g.bb.w<=3.6&&g.bb.h<.6))&&g.st&&g.st.si===h.st.si&&g.bb.x0<=h.x+.3&&g.bb.x1>=h.x-.3&&
      (below?g.bb.cy>bot+.3&&g.bb.cy<h.y+.5:g.bb.cy<t-.3&&g.bb.cy>h.y-.5)).sort((a,b)=>below?a.bb.cy-b.bb.cy:b.bb.cy-a.bb.cy);
    const lines=[];for(const g of cand)if(!lines.length||Math.abs(g.bb.cy-lines[lines.length-1])>.35)lines.push(g.bb.cy);
    if(!lines.length)continue;const k=lines.length,d=below?h.y-lines[k-1]:lines[k-1]-h.y;
    if(Math.abs(d)<=.45)h.y=below?bot+k:t-k;else if(d>.45&&d<1.1)h.y=below?bot+k+.5:t-k-.5}
  const barlines=[];
  for(const v of vlines){if(v.used)continue;const t=v.st.top;if(v.bb.y0<=t+.9&&v.bb.y1>=t+3.1){v.used=true;barlines.push({si:v.st.si,s:v.st.s,x:v.bb.cx,y0:v.bb.y0,y1:v.bb.y1})}}
  // rests: unattached shapes inside a stave
  const rests=[];
  // with the classifier, rests are what it reads as rests: a leftover curve is a slur or bracket piece, not a rest
  const byModel=live.some(g=>g.model);
  for(const g of live){if(g.used||!g.st)continue;const t=g.st.top,inStave=g.bb.cy>t-.6&&g.bb.cy<t+4.6;if(!inStave)continue;
    // half of a time signature written mid-passage (a digit stacked over or under it): not a rest
    if(live.some(o=>o!==g&&o.label==='mark'&&o.st&&o.st.si===g.st.si&&o.st.s===g.st.s&&Math.min(o.bb.x1,g.bb.x1)-Math.max(o.bb.x0,g.bb.x0)>=.5*Math.min(o.bb.w,g.bb.w)&&(o.bb.y0>=g.bb.y1-.3||o.bb.y1<=g.bb.y0+.3)&&Math.max(o.bb.y0-g.bb.y1,g.bb.y0-o.bb.y1)<1.2&&o.bb.cy>t-.6&&o.bb.cy<t+4.6))continue;
    let r=null;
    if(g.model){if(g.label==='rest'){const d=g.model.rest;r={dur:d==='wh'?(g.bb.cy<t+1.55?'w':'h'):d}}} // classifier-read groups: only its rests
    else if(g.label==='block')r={dur:g.bb.cy<t+1.55?'w':'h'};
    else if((g.label==='zigzag'&&g.bb.h<=3.8)||(g.bb.h>=1.9&&g.bb.h<=3.8&&g.bb.w<=1.8&&reversals(g.pts,0)>=2))r={dur:'q'};
    else if(!byModel&&(g.label==='curve'||g.label==='vline'||g.label==='hline')&&g.bb.h>=.9&&g.bb.h<=3&&g.bb.w<=1.8){const hooks=g.pieces.filter(p=>Math.max(p.bb.w,p.bb.h)<.8).length;r={dur:hooks>=2||g.bb.h>2.2?'16':'8'}}
    if(r){g.used=true;rests.push({x:g.bb.cx,y:g.bb.cy,dur:r.dur,dots:0,st:g.st,rest:true,g})}}
  for(const r of rests)for(const g of live)if(!g.used&&g.label==='dot'&&g.st&&g.st.si===r.st.si&&g.bb.cx-r.x>.4&&g.bb.cx-r.x<2.2&&Math.abs(g.bb.cy-r.y)<1.5){g.used=true;r.dots++}
  // dynamics and hairpins below a stave: only that something is there (and a hairpin's direction)
  const exprs=[];
  for(const g of live){if(g.used||!g.st)continue;const t=g.st.top;if(g.bb.cy>t+4.4&&g.bb.cy<t+9){
    if(g.label==='hline'||g.label==='longcurve'){exprs.push({x0:g.bb.x0,x1:g.bb.x1,y:g.bb.cy,k:'line',g,st:g.st})}
    else exprs.push({x0:g.bb.x0,x1:g.bb.x1,y:g.bb.cy,k:'mark',g,st:g.st});g.used=true}}

  /* events per stave: chords = heads sharing a stem (or stacked at the same x) */
  const fig=M.blankOf(exp),detected=[];
  const N=exp.staves.length,BT=barTicks(exp.time);
  // staves with writing in the pad's extra systems (hint b/c): all their systems are read as one stream (below)
  const stream=Array.from({length:N},()=>[]),inExtra=s=>heads.concat(rests).some(h=>h.st.s===s&&L.systems[h.st.si].extra);
  const streamed=Array.from({length:N},(_,s)=>hint!=='a'&&inExtra(s));
  for(let si=0;si<L.systems.length;si++)for(let s=0;s<N;s++){
    const sy=L.systems[si],top=sy.staves[s].top;
    const hs=heads.filter(h=>h.st.si===si&&h.st.s===s).sort((a,b)=>a.x-b.x),evs=[];
    // stacked at the same x is a chord, except: two different stems are two notes; a stemless "head" past a stem's free
    // end (a bracket, a beam end) or more than a step beyond the head end (an accent over the note) is not in the chord
    const off=(st,y)=>{if(!st||st.synthetic)return false;const root=st.up?st.bb.y1:st.bb.y0,free=st.up?st.bb.y0:st.bb.y1;return Math.abs(y-free)<Math.abs(y-root)||(st.up?y>root+.7:y<root-.7)};
    const stackOk=(e,h)=>{const se=(e.heads.find(k=>k.stem)||{}).stem;if(h.stem&&se&&h.stem!==se)return false;if(!h.stem&&off(se,h.y))return false;if(h.stem&&!se&&e.heads.some(k=>off(h.stem,k.y)))return false;return true};
    // such a stemless "head" is not a note of its own either: drop it
    for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(!h.stem&&hs.some(k=>k.stem&&Math.abs(k.x-h.x)<.8&&off(k.stem,h.y)))hs.splice(i,1)}
    for(const h of hs){const e=evs.find(e=>(h.stem&&e.heads.some(k=>k.stem===h.stem))||(Math.abs(e.x-h.x)<.8&&!e.rest&&stackOk(e,h)));if(e){e.heads.push(h);e.x=Math.min(e.x,h.x)}else evs.push({x:h.x,heads:[h]})}
    for(const r of rests.filter(r=>r.st.si===si&&r.st.s===s))evs.push({x:r.x,rest:r});
    evs.sort((a,b)=>a.x-b.x);
    for(const e of evs){
      if(e.rest){e.ev={dur:e.rest.dur,dots:Math.min(2,e.rest.dots),rest:true};continue}
      const hasStem=e.heads.some(h=>h.stem),tails=Math.max(...e.heads.map(h=>Math.max(h.beams,h.flags))),filled=e.heads.some(h=>h.filled||(h.stem&&h.stem.joined)),dots=Math.min(2,Math.max(...e.heads.map(h=>h.dots)));
      const dur=!filled?(hasStem?'h':'w'):(tails>=3?'32':tails===2?'16':tails===1?'8':'q');
      e.ev={dur,dots,notes:e.heads.map(h=>({pf:(top+4-h.y)*2,acc:h.acc,h}))};
      e.top=top;
    }
    // bars: the student's own barlines when there are the right number, otherwise the given ones (hint a),
    // otherwise filled by duration
    const sysBars=sy.bars.map(b=>b.b);
    let bl=barlines.filter(b=>b.si===si&&(b.s===s||(b.y0<=top+.9&&b.y1>=top+3.1))).map(b=>b.x).sort((a,b)=>a-b);
    bl=bl.filter((x,i)=>i===0||x-bl[i-1]>1.2).filter(x=>x>sy.prefix+.8);
    // the pad's extra room (systems after the figure's own, with no bars): read in the second pass below
    if(sy.extra||streamed[s]){for(const e of evs){e.s=s;e.si=si}stream[s].push({si,sy,evs,bl});continue}
    const inner=bl.filter(x=>x<sy.x1-1.5&&(evs.length?x<evs[evs.length-1].x+.01||true:true));
    let assign;
    if(hint==='a'){const pad=e=>{const b=sy.bars.find(b=>e.x>=b.x0-.3&&e.x<b.x1);if(b)return b.b;const d=z=>Math.min(Math.abs(e.x-z.x0),Math.abs(e.x-z.x1));return sy.bars.reduce((a,z)=>d(z)<d(a)?z:a).b},m=rebar(evs,evs.map(pad),sy,exp,opts.barTicks?b=>opts.barTicks(s,b):null);assign=e=>m.get(e)}
    else if(inner.filter(x=>evs.length&&x<evs[evs.length-1].x).length===sysBars.length-1){const cuts=inner.filter(x=>x<evs[evs.length-1].x);assign=e=>sysBars[cuts.filter(x=>x<e.x).length]}
    else{let b=0,t=0;const m=new Map();for(const e of evs){if(t>=M.barTicksAt(exp,sysBars[b])-.5&&b<sysBars.length-1){b++;t=0}m.set(e,sysBars[b]);t+=ticks(e.ev)}assign=e=>m.get(e);if(evs.length&&inner.length)notes.push('Barlines didn’t match the number of bars, so bars were filled by note lengths.')}
    for(const e of evs){const b=assign(e);e.b=b;e.s=s;e.si=si;detected.push(e)}
  }
  /* the extra room. Hint a: the figure's bars are drawn, so writing after them isn't marked. Hint b/c: the stave's
     systems in order form one line of music; the student's barlines split it when there are the right number (a
     barline ending a system counts when more follows), otherwise bars are filled by note lengths. */
  for(let s=0;s<N;s++){const parts=stream[s];if(!parts.length)continue;
    if(hint==='a'){if(parts.some(p=>p.evs.length))notes.push('Writing after the last bar (in the extra room) isn’t marked.');continue}
    const evs=parts.flatMap(p=>p.evs);if(!evs.length)continue;
    const pos=(si,x)=>si*1e4+x,lastP=pos(evs[evs.length-1].si,evs[evs.length-1].x);
    const cuts=parts.flatMap(p=>p.bl.map(x=>pos(p.si,x))).filter(c=>c<lastP).sort((a,b)=>a-b);
    if(cuts.length===exp.bars-1)for(const e of evs)e.b=cuts.filter(c=>c<pos(e.si,e.x)).length;
    else{let b=0,t=0;for(const e of evs){if(t>=M.barTicksAt(exp,b)-.5&&b<exp.bars-1){b++;t=0}e.b=b;t+=ticks(e.ev)}
      if(cuts.length)notes.push('Barlines didn’t match the number of bars, so bars were filled by note lengths.')}
    for(const e of evs)detected.push(e)}
  /* Aural dictation (opts.dictation, the answer sheet's one melody line): the bar decoder (js/music/bardec.js) reads
     the events again as a whole line against the bars; without its tables, exactly as before */
  const dict=hint==='a'&&opts.dictation&&N===1?dictation(detected,L,exp,opts):null;
  /* guided settle against the expected figure, then pitches */
  const overlay=[];
  for(let s=0;s<N;s++){for(let b=0;b<exp.bars;b++){const barState={};
    const D=detected.filter(e=>e.s===s&&e.b===b).sort((x,y)=>x.x-y.x),E=exp.staves[s].bars[b]||[];
    // the clef in force at each expected event (clef changes inside the figure); unpaired writing: the bar's first clef
    const clefs=E.map((_,i)=>M.clefAt(exp,s,b,i)),clef0=E.length?clefs[0]:M.clefAt(exp,s,b,-1);
    const pair=guidedAlign(E,D,clefs.length?clefs:clef0);const out=[];
    D.forEach((e,i)=>{const x=pair.get(i);let ev=e.ev;
      if(!ev.rest){const exE=x!=null?E[x]:null,state=dict&&dict.carry?barState:{},clef=x!=null?clefs[x]:clef0;
        ev={dur:ev.dur,dots:ev.dots,notes:ev.notes.map(n=>settle(n,exE,clef,M.keyAt(exp,b),state))};
        const seen=new Set();ev.notes=ev.notes.filter(n=>{const k=n.step+n.oct;if(seen.has(k))return false;seen.add(k);return true}).sort((a,c)=>M.dn(a)-M.dn(c));
        for(const n of e.ev.notes)overlay.push({x:n.h.x,y:n.h.y,s,b,i:out.length})}
      else overlay.push({x:e.x,y:e.rest.y,s,b,i:out.length,rest:true});
      // ties written as curves: carry the expected tie (not marked anyway)
      out.push(ev)});
    fig.staves[s].bars[b]=out;
  }}
  // expression (soft): a mark or hairpin under an event
  for(const x of exprs){const evsS=detected.filter(e=>e.si===x.st.si&&e.s===x.st.s);if(!evsS.length)continue;
    const near=evsS.reduce((a,e)=>Math.abs(e.x-x.x0)<Math.abs(a.x-x.x0)?e:a);const bar=fig.staves[near.s].bars[near.b],i=detected.filter(e=>e.s===near.s&&e.b===near.b).sort((p,q)=>p.x-q.x).indexOf(near);
    const ev=bar&&bar[i];if(!ev)continue;
    if(x.k==='line'){const pair=exprs.find(y=>y!==x&&y.k==='line'&&Math.abs(y.x0-x.x0)<1.5&&Math.abs(y.x1-x.x1)<1.5);
      if(pair){const left=Math.abs(pairY(x,'l')-pairY(pair,'l')),right=Math.abs(pairY(x,'r')-pairY(pair,'r'));ev.hp=left<right?'<':'>'}}
    else{const exE=(exp.staves[near.s].bars[near.b]||[])[i];ev.dyn=exE&&exE.dyn?exE.dyn:'p';ev._dynGuess=true}}
  if(own)for(const o of overlay){const k=own.map([o.x,o.y])[2];const q=own.unmap([o.x,o.y],k);o.x=q[0];o.y=q[1]}
  const res={fig,detected,notes,overlay,groups};if(dict)res.barDec=dict;
  return res;
}
// the bar decoder on the dictation sheet: each kept event gets its bar, value and head positions (n.pos; settle() still
// puts a head the reader had on the expected line or space there); events read as noise are dropped. Returns
// {ms, kept, dropped, carry} or null when the decoder isn't loaded or has nothing to do
function dictation(detected,L,exp,opts){
  const BD=typeof globalThis!=='undefined'?globalThis.MusicBarDec:null;if(!BD||!BD.ready())return null;
  const d=typeof opts.dictation==='object'?opts.dictation:{},t0=Date.now();
  let res=null;try{res=BD.decode(BD.evidence(detected),{L,exp,len:opts.barTicks?b=>opts.barTicks(0,b):null,full:d.full?b=>d.full(0,b):null,w:d.w})}catch(e){res=null}
  if(!res)return null;
  const keep=new Set();
  for(const r of res){const e=detected[r.i];keep.add(e);e.b=r.b;
    e.ev=r.rest?{dur:r.dur,dots:r.dots,rest:true}:{dur:r.dur,dots:r.dots,notes:r.heads.map(h=>Object.assign({},e.ev.notes[h.j],{pos:h.pos}))}}
  const n0=detected.length;
  for(let i=detected.length-1;i>=0;i--)if(!keep.has(detected[i]))detected.splice(i,1);
  return{ms:Date.now()-t0,kept:keep.size,dropped:n0-keep.size,carry:d.carry===true}; // carry: a written accidental holds for the bar (off: it did slightly worse)
}
// how thin a piece of ink is across its main direction (0 = a line, 1 = round); a line gone over twice is still thin
function thinOf(P){let mx=0,my=0;for(const q of P){mx+=q[0];my+=q[1]}mx/=P.length;my/=P.length;let a=0,b=0,c=0;
  for(const q of P){const dx=q[0]-mx,dy=q[1]-my;a+=dx*dx;b+=dy*dy;c+=dx*dy}const t=(a+b)/2,d=Math.sqrt(Math.max(0,t*t-(a*b-c*c)));
  return t+d>0?Math.sqrt(Math.max(0,t-d)/(t+d)):1}
/* bars by the pad, kept consistent with the time signature: handwriting runs on past a drawn barline (big writing in a
   small bar), so when a bar holds more than its time and the next one less (or the other way), up to two events next to
   the barline (written within 6 staff spaces of it) move across, if that brings both bars nearer their length by at
   least a semiquaver. evs: one stave's events in x order; base: the pad's bar for each. Returns Map(event -> bar) */
function rebar(evs,base,sy,exp,len){ // len(b): how long bar b's writing should be (default: its time signature)
  const bar=base.slice(),out=new Map(),T=e=>ticks(e.ev);
  const bars=[...new Set(bar)].sort((a,b)=>a-b);
  for(let k=0;k+1<bars.length;k++){const b0=bars[k],b1=bars[k+1],xb=(sy.bars.find(z=>z.b===b1)||{}).x0;if(xb==null)continue;
    const i0=evs.map((e,i)=>i).filter(i=>bar[i]===b0),i1=evs.map((e,i)=>i).filter(i=>bar[i]===b1);
    const c0=len?len(b0):M.barTicksAt(exp,b0),c1=len?len(b1):M.barTicksAt(exp,b1),sum=ix=>ix.reduce((a,i)=>a+T(evs[i]),0);
    const cost=(a,b)=>Math.abs(sum(a)-c0)+Math.abs(sum(b)-c1);let best={c:cost(i0,i1)-4,a:i0,b:i1};
    for(let n=1;n<=2;n++){
      if(n<i0.length){const mv=i0.slice(-n);if(mv.every(i=>Math.abs(evs[i].x-xb)<=6)){const a=i0.slice(0,-n),b=mv.concat(i1),c=cost(a,b);if(c<best.c)best={c,a,b}}}
      if(n<i1.length){const mv=i1.slice(0,n);if(mv.every(i=>Math.abs(evs[i].x-xb)<=6)){const a=i0.concat(mv),b=i1.slice(n),c=cost(a,b);if(c<best.c)best={c,a,b}}}}
    for(const i of best.a)bar[i]=b0;for(const i of best.b)bar[i]=b1}
  evs.forEach((e,i)=>out.set(e,bar[i]));return out;
}
// two beams drawn in one go (across, back and across again, or across and back, a step apart): the passes of one
// piece of ink that each run most of its width, at two heights at least .35 apart. Gone over twice at one height: one beam
function beamLevels(g){if(g.pieces.length!==1)return 1;const P=g.pieces[0].pts,passes=[];let cur=[P[0]],dir=0;
  for(let i=1;i<P.length;i++){const d=P[i][0]-P[i-1][0];if(Math.abs(d)<.03){cur.push(P[i]);continue}const sg=Math.sign(d);if(dir&&sg!==dir){passes.push(cur);cur=[P[i-1]]}dir=sg;cur.push(P[i])}
  passes.push(cur);const long=passes.filter(q=>{const b=bbox(q);return b.w>=.55*g.bb.w});if(long.length<2)return 1;
  const my=q=>q.reduce((a,v)=>a+v[1],0)/q.length,ys=long.map(my);return Math.max(...ys)-Math.min(...ys)>=.35?2:1}
function pairY(e,side){const p=e.g.pts,l=p.reduce((a,q)=>q[0]<a[0]?q:a),r=p.reduce((a,q)=>q[0]>a[0]?q:a);return side==='l'?l[1]:r[1]}
// how far the ink strays from the straight line between its two ends (a slanted beam is thin along its line)
function thinAlong(g){const p=g.pieces.length===1?g.pieces[0].pts:g.pts;const a=p.reduce((q,v)=>v[0]<q[0]?v:q),b=p.reduce((q,v)=>v[0]>q[0]?v:q),dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;
  let m=0;for(const v of p){const d=Math.abs((v[0]-a[0])*dy-(v[1]-a[1])*dx)/L;if(d>m)m=d}return m}
function yAt(g,x){const p=g.pieces.length===1?g.pieces[0].pts:g.pts;const a=p[0],b=p[p.length-1];if(Math.abs(b[0]-a[0])<.2)return g.bb.cy;const t=(x-a[0])/(b[0]-a[0]);return a[1]+(b[1]-a[1])*Math.max(-.2,Math.min(1.2,t))}
// align detected events with expected ones by order and closeness of pitch: returns Map(detectedIndex -> expectedIndex)
function guidedAlign(E,D,clefs){
  const clefOf=i=>Array.isArray(clefs)?clefs[i]:clefs;
  const n=E.length,m=D.length,C=[];for(let i=0;i<=n;i++)C.push(new Array(m+1).fill(0));const B=[];for(let i=0;i<=n;i++)B.push(new Array(m+1).fill(''));
  for(let i=1;i<=n;i++){C[i][0]=i;B[i][0]='d'}for(let j=1;j<=m;j++){C[0][j]=j;B[0][j]='i'}
  const cost=(e,d,i)=>{if(!!e.rest!==!!d.ev.rest)return .9;if(e.rest)return e.dur===d.ev.dur?0:.4;
    const ep=e.notes.map(x=>posOf(x,clefOf(i))),dp=d.ev.notes.map(x=>x.pf);let c=0;for(const p of dp)c+=Math.min(...ep.map(q=>Math.min(1,Math.abs(q-p)/4)));return Math.min(.95,c/dp.length+(e.notes.length!==dp.length?.15:0))};
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){const a=C[i-1][j-1]+cost(E[i-1],D[j-1],i-1),b=C[i-1][j]+1,c=C[i][j-1]+1;if(a<=b&&a<=c){C[i][j]=a;B[i][j]='s'}else if(b<=c){C[i][j]=b;B[i][j]='d'}else{C[i][j]=c;B[i][j]='i'}}
  const map=new Map();let i=n,j=m;while(i>0||j>0){const o=B[i][j];if(o==='s'){map.set(j-1,i-1);i--;j--}else if(o==='d')i--;else j--}
  return map;
}
// one detected head -> a pitch: the nearest line or space. Only a head within 0.2 staff spaces (0.4 positions) of the
// expected line/space is treated as aiming at it (its tie, a hard-to-read accidental); a head nearer another line or
// space is never pulled onto the expected pitch, so a wrong note stays wrong.
function settle(n,exE,clef,key,state){
  const bottom=(CLEFS[clef]||CLEFS.treble).bottom;
  let pos=n.pos!=null?n.pos:Math.round(n.pf),target=null; // n.pos: the bar decoder's choice (dictation)
  if(exE&&exE.notes){let best=null;for(const x of exE.notes){const p=posOf(x,clef),d=Math.abs(p-n.pf);if(!best||d<best.d)best={d,x,p}}if(best&&best.d<=.4){pos=best.p;target=best.x}}
  const p=fromDn(pos+bottom),k=p.step+p.oct;
  let alter=k in state?state[k]:(keyMap(key)[p.step]||0);
  if(n.acc===1||n.acc===-1||n.acc===0)alter=n.acc;
  else if(n.acc==='?'&&target)alter=target.alter|0; // an accidental is clearly written but hard to read: take the expected one
  // a double sharp or double flat is expected and a sharp or flat is read: the same sign, doubled (the classifier has no
  // double-flat class, and a hurried double sharp reads as a sharp)
  if(target&&(n.acc===1||n.acc===-1)&&(target.alter|0)===2*n.acc)alter=target.alter;
  if(n.acc!=null&&n.acc!=='?')state[k]=alter;
  return{step:p.step,oct:p.oct,alter,tie:!!(target&&target.tie)};
}
/* the writing area for a figure: its staves with roomy bars (handwriting is bigger than print) */
function padLayout(fig,o){
  o=o||{};let most=1;for(let b=0;b<fig.bars;b++)for(const st of fig.staves)most=Math.max(most,(st.bars[b]||[]).length);
  return M.render(M.blankOf(fig),{hint:o.hint||'a',minBarW:Math.max(12,most*3.4+4),gap:9.5,maxW:o.maxW,stretch:o.maxW,sp:o.sp||10,fixed:o.fixed,top:1,label:'Writing area'});
}
/* the pad's extra room: n more systems after the figure's own (L, from padLayout), each a full-width system with the
   same staves and the clefs, key and time in force at the end of the figure (no time signature drawn), no bars.
   Returns {svg, L, systems} where systems are placed below L (y from L.H) and marked extra:true, bars:[]. */
function padExtra(fig,L,n,o){
  o=o||{};const last=fig.bars-1,x1=Math.max(...L.systems.map(s=>s.x1));
  const c=M.blankOf(fig);c.bars=n;c.time=(fig.times&&fig.times[last])||fig.time;delete c.times;
  c.staves=c.staves.map((st,s)=>({name:st.name,clef:M.clefAt(fig,s,last,null),bars:Array.from({length:n},()=>[])}));
  const sp=o.sp||10,r=M.render(c,{hint:o.hint||'a',cont:true,minBarW:Math.max(4,x1-L.prefixN),gap:9.5,maxW:x1*sp+.5,stretch:x1*sp,sp,fixed:o.fixed,top:1,label:'More room to write'});
  const dy=L.H,systems=r.L.systems.map(sy=>({y:sy.y+dy,first:false,prefix:sy.prefix,x0:0,x1:sy.x1,staves:sy.staves.map(st=>({top:st.top+dy})),bars:[],bottom:sy.bottom+dy,extra:true}));
  return{svg:r.svg,L:r.L,systems,H:r.L.H};
}
// the writing pad's layout with its extra systems appended (what pad.js stores and recognition reads)
function withExtra(L,ex){const out=Object.assign({},L,{systems:L.systems.concat(ex.systems),H:L.H+ex.H});out.base=L.systems.length;return out}
Object.assign(M,{padLayout,padExtra,withExtra,readInk:read,setClassifier,_recog:{defaultGroup,defaultClassify,segment,bbox,innerInk,straightness,staffOf,ownStaves,getClassifier:()=>CLASSIFIER}});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
