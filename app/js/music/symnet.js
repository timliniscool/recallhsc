/* RecallHSC Music · trained symbol classifier for handwritten notation, as an assistant to the guided reader (recog.js).
   Model: a small CNN (54 symbol classes + a notehead-centre heat map, js/music/model/music-symbols.onnx, ~1 MB), run on
   the device with ONNX Runtime Web (js/vendor/ort/, using the wasm files the handwriting reader already ships in
   js/vendor/transformers/). Nothing is uploaded. Weights are derived from CC BY-NC-SA data: non-commercial use only
   (see docs/MUSIC_MODE.md, Credits).

   MusicSymNet.readInk(strokes, layout, expected, opts) -> Promise of the same result as RecallMusic.readInk.
     The first call starts loading the model (never at page load) and waits for it up to WAIT_MS; if it can't load
     (offline before the first download, no wasm, an error) the rule-based reader is used and the result is exactly
     what it would have been without the model.

   How it is combined with the rules (the model assists, it never overrides blindly)
     1 group the strokes spatially (the model's own grouping: a stem touching its head is one "quarter_note"; beams never
       join stems), then classify every group of a stave in one batch (classifyBatch) and re-rank stem/barline and
       beam/ledger with the stave (applyStaffContext)
     2 pick a label per group against the expected figure: below MIN_PROB top-1 -> rules; top-1 >= SURE -> that label;
       otherwise the most likely label in the top 3 (>= ALT_PROB) that the expected stave could contain; none -> rules
     3 turn the label into recog.js's vocabulary. Notes are split back into parts by geometry (recog's own stroke
       segmentation): head(s) at the heat-map centres (count capped by the biggest expected chord), the stem as a
       vline carrying the model's flag count, flag ink consumed. Accidentals, rests, dots and flags become one group
       each (acc/rest/dot/curve); clefs, time signatures, dynamics and other marks become 'mark' (never notes or
       rests). Beams, ledger lines, barlines, ties, hairpins, text and "other" stay with the rules (they're decided by
       position, which recog already does well)
     4 recog.js then assembles, pitches and settles exactly as before. */
(function(M){
'use strict';
const R=M._recog;
const MODEL_REV='s1';       // bump with MUSICSYM in sw.js when the model changes
const MIN_PROB=.3,SURE=.8,ALT_PROB=.1,WAIT_MS=8000;

/* ---------- port of the reference client (musicsym.js); strokes are [[x,y],…] in staff spaces, so ss = 1 ---------- */
const IMG=64,INNER=56,MIN_SIDE=2,RADIUS_K=.08,RADIUS_MIN=.9,RADIUS_MAX=2.2,HEAT=32;
function render(strokes){
  const segs=[];
  for(const p of strokes){if(!p.length)continue;if(p.length===1){segs.push([p[0][0],p[0][1],p[0][0],p[0][1]]);continue}for(let i=0;i+1<p.length;i++)segs.push([p[i][0],p[i][1],p[i+1][0],p[i+1][1]])}
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const s of segs){x0=Math.min(x0,s[0],s[2]);x1=Math.max(x1,s[0],s[2]);y0=Math.min(y0,s[1],s[3]);y1=Math.max(y1,s[1],s[3])}
  const w=x1-x0,h=y1-y0,sc=INNER/Math.max(w,h,MIN_SIDE),cx=(x0+x1)/2,cy=(y0+y1)/2;
  const r=Math.min(Math.max(RADIUS_K*sc,RADIUS_MIN),RADIUS_MAX),reach=r+.5,img=new Float32Array(IMG*IMG);
  for(const s of segs){
    const ax=(s[0]-cx)*sc+IMG/2,ay=(s[1]-cy)*sc+IMG/2,bx=(s[2]-cx)*sc+IMG/2,by=(s[3]-cy)*sc+IMG/2;
    const dx=bx-ax,dy=by-ay,ll=Math.max(dx*dx+dy*dy,1e-9);
    const i0=Math.max(0,Math.floor(Math.min(ay,by)-reach-1)),i1=Math.min(IMG-1,Math.ceil(Math.max(ay,by)+reach+1));
    const j0=Math.max(0,Math.floor(Math.min(ax,bx)-reach-1)),j1=Math.min(IMG-1,Math.ceil(Math.max(ax,bx)+reach+1));
    for(let i=i0;i<=i1;i++){const gy=i+.5;for(let j=j0;j<=j1;j++){const gx=j+.5;
      let t=((gx-ax)*dx+(gy-ay)*dy)/ll;t=t<0?0:t>1?1:t;
      const ex=gx-(ax+t*dx),ey=gy-(ay+t*dy),v=r+.5-Math.sqrt(ex*ex+ey*ey);
      if(v>img[i*IMG+j])img[i*IMG+j]=v>1?1:v}}
  }
  return{img,feat:new Float32Array([Math.log(w+.1),Math.log(h+.1)]),tf:{cx,cy,sc}};
}
function strokeInfo(p){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,len=0;
  for(let i=0;i<p.length;i++){x0=Math.min(x0,p[i][0]);x1=Math.max(x1,p[i][0]);y0=Math.min(y0,p[i][1]);y1=Math.max(y1,p[i][1]);if(i)len+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1])}
  const a=p[0],b=p[p.length-1],chord=Math.hypot(b[0]-a[0],b[1]-a[1]),straight=len>0?chord/len:0;
  const ang=Math.abs(Math.atan2(b[1]-a[1],b[0]-a[0]))*180/Math.PI,fromH=Math.min(ang,180-ang); // 0 horizontal, 90 vertical
  const w=x1-x0,h=y1-y0;
  let kind='blob';
  if(straight>.85&&fromH>65&&h>=1.8)kind='vline';                         // stem, barline, accidental upright
  else if(straight>.85&&fromH<14&&chord>=1.2&&chord<2.8)kind='hline';     // ledger line (or accidental bar)
  else if(fromH<35&&w>=1.5&&h<.45*w+.8&&(straight>.85||w>=2.5))kind='beamlike'; // beam, hairpin arm, tie
  return{x0,y0,x1,y1,w,h,len,straight,fromH,kind,upright:straight>.7&&fromH>55&&h>=1,pts:p};
}
function minDist(A,B){
  const step=P=>Math.max(1,Math.floor(P.length/40)),sa=step(A.pts),sb=step(B.pts);let best=Infinity;
  for(let i=0;i<A.pts.length;i+=sa){const p=A.pts[i];for(let j=0;j<B.pts.length;j+=sb){const q=B.pts[j],d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d<best)best=d}}
  const pa=A.pts[A.pts.length-1],pb=B.pts[B.pts.length-1];
  for(const q of B.pts)best=Math.min(best,Math.hypot(pa[0]-q[0],pa[1]-q[1]));
  for(const p of A.pts)best=Math.min(best,Math.hypot(p[0]-pb[0],p[1]-pb[1]));
  return best;
}
function overlap(A,B){const ix=Math.min(A.x1,B.x1)-Math.max(A.x0,B.x0),iy=Math.min(A.y1,B.y1)-Math.max(A.y0,B.y0);if(ix<=0||iy<=0)return 0;return ix*iy/Math.min(Math.max((A.x1-A.x0)*(A.y1-A.y0),1e-6),Math.max((B.x1-B.x0)*(B.y1-B.y0),1e-6))}
function crosses(H,V){const mx=(V.x0+V.x1)/2;if(mx<H.x0-.1||mx>H.x1+.1)return false;const hy=(H.y0+H.y1)/2;return hy>V.y0+.3&&hy<V.y1-.3}
// spatial grouping, never temporal (students write heads first and stems, beams and accidentals later)
function groupStrokes(strokes){
  const info=strokes.map(strokeInfo),n=info.length,par=info.map((_,i)=>i);
  const find=i=>par[i]===i?i:(par[i]=find(par[i])),join=(a,b)=>{a=find(a);b=find(b);if(a!==b)par[b]=a};
  const isBar=A=>!A.upright&&A.w<3.6&&A.h<1.6,sloped=A=>A.fromH>=8&&A.fromH<=45;
  const hCross=info.map(A=>{if(!isBar(A))return 0;const c=info.filter(B=>B!==A&&B.upright&&crosses(A,B)).length;return c>=1&&sloped(A)?Math.max(c,2):c});
  const tiny=X=>X.w<.35&&X.h<.35,big=X=>Math.max(X.w,X.h)>=4;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const A=info[i],B=info[j];
    if(A.x0>B.x1+1||B.x0>A.x1+1||A.y0>B.y1+1||B.y0>A.y1+1)continue;
    const ka=A.kind,kb=B.kind;
    if((hCross[i]>=2&&B.upright&&crosses(A,B))||(hCross[j]>=2&&A.upright&&crosses(B,A))){join(i,j);continue}
    if(hCross[i]>=2&&hCross[j]>=2){join(i,j);continue} // the two bars of one sharp
    const ov=overlap(A,B);
    if(ka==='beamlike'||kb==='beamlike'){ // beams never join stems or heads
      if(ka===kb){if(ov>.5||minDist(A,B)<.2)join(i,j)}
      else{const Bm=ka==='beamlike'?A:B;if(Bm.w<2.6&&ov>.6)join(i,j)}
      continue;
    }
    if(ka==='hline'||kb==='hline'){
      const H=ka==='hline'?A:B,hi=ka==='hline'?i:j,O=ka==='hline'?B:A;
      if(hCross[hi]>=2&&O.upright&&crosses(H,O))join(i,j);
      else if(O.kind==='hline'&&ov>.3)join(i,j);
      else if(O.kind==='blob'&&H.x0>=O.x0-.15&&H.x1<=O.x1+.15&&H.y0>=O.y0-.15&&H.y1<=O.y1+.15)join(i,j); // fill stroke inside a head
      continue; // ledger lines stay separate
    }
    if(ov>.5){join(i,j);continue}
    const d=minDist(A,B);
    if(tiny(A)||tiny(B)){if(d<.12||((big(A)||big(B))&&d<.5))join(i,j);continue} // dots join only when really touching
    if(d<.3)join(i,j);
  }
  const m=new Map();for(let i=0;i<n;i++){const r=find(i);if(!m.has(r))m.set(r,[]);m.get(r).push(i)}
  return[...m.values()].map(idx=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const i of idx){x0=Math.min(x0,info[i].x0);y0=Math.min(y0,info[i].y0);x1=Math.max(x1,info[i].x1);y1=Math.max(y1,info[i].y1)}
    return{strokeIdx:idx,strokes:idx.map(i=>strokes[i]),bbox:{x0,y0,x1,y1}}}).sort((a,b)=>a.bbox.x0-b.bbox.x0);
}
function softmax(a,T){let m=-Infinity;for(const v of a)m=Math.max(m,v/T);const e=a.map(v=>Math.exp(v/T-m)),z=e.reduce((x,y)=>x+y,0);return e.map(v=>v/z)}
function findHeads(heat,tf,thr){
  const out=[];
  for(let i=0;i<HEAT;i++)for(let j=0;j<HEAT;j++){const v=heat[i*HEAT+j];if(v<thr)continue;let isMax=true,sw=0,sx=0,sy=0;
    for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=HEAT||jj>=HEAT)continue;const u=heat[ii*HEAT+jj];
      if((di||dj)&&(u>v||(u===v&&(di<0||(di===0&&dj<0)))))isMax=false;sw+=u;sx+=u*jj;sy+=u*ii}
    if(!isMax)continue;
    const ix=(sx/sw+.5)*(IMG/HEAT),iy=(sy/sw+.5)*(IMG/HEAT);
    out.push({x:(ix-IMG/2)/tf.sc+tf.cx,y:(iy-IMG/2)/tf.sc+tf.cy,score:v})}
  return out.sort((a,b)=>a.y-b.y);
}
// all groups of one stave in ONE session.run
async function classifyBatch(net,groups){
  const n=groups.length;if(!n)return[];
  const {ort,session,labels}=net,img=new Float32Array(n*IMG*IMG),feat=new Float32Array(n*2),tfs=[];
  groups.forEach((g,k)=>{const r=render(g.strokes);img.set(r.img,k*IMG*IMG);feat.set(r.feat,k*2);tfs.push(r.tf)});
  const res=await session.run({img:new ort.Tensor('float32',img,[n,1,IMG,IMG]),feat:new ort.Tensor('float32',feat,[n,2])});
  const C=labels.classes.length;
  return groups.map((g,k)=>{
    const probs=softmax(Array.from(res.logits.data.subarray(k*C,(k+1)*C)),labels.temperature||1);
    const top3=probs.map((p,i)=>[p,i]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([p,i])=>({label:labels.classes[i],prob:p}));
    return{label:top3[0].label,prob:top3[0].prob,top3,probs,heads:findHeads(res.heat.data.subarray(k*HEAT*HEAT,(k+1)*HEAT*HEAT),tfs[k],labels.head_threshold||.3),bbox:g.bbox};
  });
}
// re-rank what the image can't see from the stave: barline vs stem, ledger line vs beam
function applyStaffContext(results,groups,staff,labels){
  const C=labels.classes,idx=n=>C.indexOf(n);
  const headLike=new Set(['notehead_filled','notehead_hollow','whole_note','quarter_note','half_note','eighth_note','sixteenth_note']);
  const stemLike=new Set(['stem','quarter_note','half_note','eighth_note','sixteenth_note','stem_flag_single','stem_flag_multi']);
  const heads=[],ends=[];
  results.forEach((r,k)=>{if(headLike.has(r.label))heads.push(...r.heads);if(stemLike.has(r.label)){const b=groups[k].bbox;ends.push({x0:b.x0,x1:b.x1,y:b.y0},{x0:b.x0,x1:b.x1,y:b.y1})}});
  results.forEach((r,k)=>{
    const b=groups[k].bbox,p=r.probs.slice(),w=b.x1-b.x0,h=b.y1-b.y0,cy=(b.y0+b.y1)/2;
    if(h>1.8&&w<.6*h&&p[idx('stem')]+p[idx('barline')]>.3){
      const spans=b.y0<=staff.top+.6&&b.y1>=staff.bottom-.6,s=p[idx('stem')]+p[idx('barline')];
      const headNear=heads.some(hd=>Math.abs(hd.x-(b.x0+b.x1)/2)<1.2&&(Math.abs(hd.y-b.y0)<1||Math.abs(hd.y-b.y1)<1));
      if(spans&&!headNear){p[idx('barline')]=s*.9;p[idx('stem')]=s*.1}else{p[idx('stem')]=s*.9;p[idx('barline')]=s*.1}
    }
    if(cy>staff.top+.3&&cy<staff.bottom-.3)p[idx('ledger_line')]*=.05;
    const ex=x=>ends.some(e=>Math.min(Math.abs(e.x0-x),Math.abs(e.x1-x))<.8&&(Math.abs(e.y-b.y0)<1||Math.abs(e.y-b.y1)<1));
    const both=w>1.2&&ex(b.x0)&&ex(b.x1),headOn=heads.some(hd=>hd.x>b.x0-.2&&hd.x<b.x1+.2&&Math.abs(hd.y-cy)<.7);
    if(headOn&&w<3){const t=p[idx('beam')]+p[idx('ledger_line')];if(t>.3){p[idx('ledger_line')]=t*.9;p[idx('beam')]=t*.1}}
    const sbl=p[idx('beam')]+p[idx('ledger_line')];
    if(!headOn&&both&&sbl>.3){p[idx('beam')]=sbl*.9;p[idx('ledger_line')]=sbl*.1}
    else if(!both&&!ex(b.x0)&&!ex(b.x1))p[idx('beam')]*=.3;
    const z=p.reduce((a,c)=>a+c,0);r.probs=p.map(v=>v/z);
    r.top3=r.probs.map((v,i)=>[v,i]).sort((a,c)=>c[0]-a[0]).slice(0,3).map(([v,i])=>({label:C[i],prob:v}));
    r.label=r.top3[0].label;r.prob=r.top3[0].prob;
  });
  return results;
}

/* ---------- the model's classes in recog.js's terms ---------- */
const KIND={notehead_filled:{k:'note',filled:1},notehead_hollow:{k:'note'},whole_note:{k:'note'},
  quarter_note:{k:'note',filled:1,stem:1},half_note:{k:'note',stem:1},eighth_note:{k:'note',filled:1,stem:1,flags:1},sixteenth_note:{k:'note',filled:1,stem:1,flags:2},
  stem:{k:'stem'},stem_flag_single:{k:'stem',flags:1},stem_flag_multi:{k:'stem',flags:2},flag_single:{k:'flag',flags:1},flag_multi:{k:'flag',flags:2},
  dot:{k:'dot'},sharp:{k:'acc',acc:1},flat:{k:'acc',acc:-1},natural:{k:'acc',acc:0},double_sharp:{k:'acc',acc:'?'},
  rest_whole_half:{k:'rest',rest:'wh'},rest_quarter:{k:'rest',rest:'q'},rest_eighth:{k:'rest',rest:'8'},rest_sixteenth:{k:'rest',rest:'16'}};
for(const c of ['treble_clef','bass_clef','alto_clef','timesig_common','timesig_cut','timesig_stack','accent','fermata','dyn_p','dyn_pp','dyn_mp','dyn_mf','dyn_f','dyn_ff','dyn_sfz'])KIND[c]={k:'mark'};
for(let d=0;d<10;d++)KIND['digit_'+d]={k:'mark'};
// left to the rules: beam, ledger_line, barline, tie_slur, cresc_hairpin, dim_hairpin, text, other
const RECOG_LABEL={note:'head',stem:'vline',flag:'curve',dot:'dot',acc:'acc',rest:'rest',mark:'mark'};

// what the expected stave could contain, in the model's classes (for choosing among the top 3). Clefs, time signatures
// and digits are never expected: groups in the clef/key/time area aren't classified, so out in the bars they're a
// misread (a quaver rest read as a 7)
const ALWAYS=['barline','ledger_line','tie_slur'];
const NOTE_CLASSES={w:['whole_note','notehead_hollow'],h:['half_note','notehead_hollow','stem'],q:['quarter_note','notehead_filled','stem'],
  '8':['eighth_note','stem_flag_single','flag_single','beam','quarter_note','notehead_filled','stem'],
  '16':['sixteenth_note','stem_flag_multi','flag_multi','beam','quarter_note','notehead_filled','stem']};
NOTE_CLASSES['32']=NOTE_CLASSES['16'];
const REST_CLASS={w:'rest_whole_half',h:'rest_whole_half',q:'rest_quarter','8':'rest_eighth','16':'rest_sixteenth','32':'rest_sixteenth'};
const ACC_CLASS={'1':'sharp','-1':'flat','0':'natural','2':'double_sharp','-2':'flat'};
function expectedOf(exp,s){
  const E=new Set(ALWAYS),st=exp.staves[s];let chord=1;
  if(!st)return{E,chord};
  for(let b=0;b<exp.bars;b++){const evs=st.bars[b]||[],plan=M.accidentalPlan?M.accidentalPlan(exp,s,b):[];
    evs.forEach((e,i)=>{
      if(e.dots||e.art==='staccato')E.add('dot');
      if(e.art==='accent')E.add('accent');
      if(e.dyn)for(const d of ['dyn_p','dyn_pp','dyn_mp','dyn_mf','dyn_f','dyn_ff','dyn_sfz'])E.add(d); // only presence is checked
      if(e.hp){E.add('cresc_hairpin');E.add('dim_hairpin')}
      if(e.rest){E.add(REST_CLASS[e.dur]||'rest_quarter');return}
      for(const c of NOTE_CLASSES[e.dur]||NOTE_CLASSES.q)E.add(c);
      chord=Math.max(chord,(e.notes||[]).length);
      for(const a of plan[i]||[])if(a!=null&&ACC_CLASS[a])E.add(ACC_CLASS[a]);
    })}
  return{E,chord};
}
// the label to use for one group, or null (the rules decide)
function choose(r,E){
  const t=r.top3[0];if(!t||t.prob<MIN_PROB)return null;
  if(t.prob>=SURE)return t;
  for(const c of r.top3)if(c.prob>=ALT_PROB&&E.has(c.label))return c;
  return null;
}

/* ---------- one classified group -> recog.js groups ---------- */
const plen=pts=>{let l=0;for(let i=1;i<pts.length;i++)l+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);return l};
// pieces keep the index of their stroke (si): groups go to the reader in stroke order, like the rules' own grouping
const piecesOf=mg=>{const out=[];mg.strokes.forEach((s,k)=>{if(s&&s.length)for(const p of R.segment(s))out.push({pts:p,bb:R.bbox(p),len:plen(p),si:mg.strokeIdx[k]})});return out};
function mk(pieces,cls){const pts=pieces.flatMap(p=>p.pts);return{pieces,pts,bb:R.bbox(pts),len:pieces.reduce((a,p)=>a+p.len,0),_cls:cls,ord:Math.min(...pieces.map(p=>p.si))}}
// the rules' grouping of some strokes (or pieces), with stroke order kept
const ruled=(strokes,idx)=>R.defaultGroup(strokes).map(g=>Object.assign(g,{ord:Math.min(...g.pieces.map(p=>idx[p.si]))}));
const beamish=p=>p.bb.w>=1.5&&p.bb.h<.45*p.bb.w+.8&&R.straightness(p.pts)>.85;
const isStem=p=>p.bb.h>=1.5&&p.bb.w<=.8&&R.straightness(p.pts)>.85;
// heat-map peaks -> notehead centres: only on the head ink, near-duplicates merged, at most the biggest expected chord
function pickHeads(peaks,ink,most){
  const b=R.bbox(ink.flatMap(p=>p.pts)),hs=[];
  for(const p of (peaks||[]).slice().sort((a,c)=>c.score-a.score)){
    if(p.x<b.x0-.5||p.x>b.x1+.5||p.y<b.y0-.5||p.y>b.y1+.5)continue;
    if(hs.some(h=>Math.abs(h.y-p.y)<.6&&Math.abs(h.x-p.x)<.9))continue;
    hs.push(p);if(hs.length>=most)break}
  return hs.map(h=>({x:h.x,y:h.y}));
}
function toRecog(mg,pick,r,ctx){
  const K=KIND[pick.label];if(!K)return null;
  const prob=pick.prob,ps=piecesOf(mg);if(!ps.length)return null;
  // one symbol; a long upright swept in with it (a barline the bars of a sharp cross) goes back to the rules
  const one=label=>{const long=ps.filter(p=>isStem(p)&&p.bb.h>=3.4),rest=ps.filter(p=>!long.includes(p));if(!rest.length)return null;
    return[mk(rest,{label,prob,model:{acc:K.acc,rest:K.rest}}),...(long.length?ruled(long.map(p=>p.pts),long.map(p=>p.si)):[])]};
  if(K.k==='dot'||K.k==='acc'||K.k==='rest'||K.k==='mark'||K.k==='flag')return one(RECOG_LABEL[K.k]);
  const stems=ps.filter(isStem),stem=stems[0]||null,others=ps.filter(p=>p!==stem),flags=K.flags||0;
  // the model sees a stem the geometry doesn't, or the grouping joined two notes (a short beam touching both stems):
  // let the rules read it
  if((K.stem||K.k==='stem')&&!stem||stems.length>1)return null;
  // ink that is neither head, stem nor flag (a neighbour the grouping swept in: a rest touching a flag) goes back
  // to the rules
  const out=[],leftover=ps=>{if(ps.length)out.push(...ruled(ps.map(p=>p.pts),ps.map(p=>p.si)))};
  const near=(x,y,b)=>Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.y0-y,0,y-b.y1));
  const flagPiece=(p,free)=>flags&&near(stem.bb.cx,free,p.bb)<=1&&p.bb.cx>=stem.bb.cx-.3;
  if(K.k==='stem'){
    // no head here, so either end may carry the flag
    const fp=others.filter(p=>[stem.bb.y0,stem.bb.y1].some(y=>flagPiece(p,y)));
    out.push(mk([stem],{label:'vline',prob,model:{stemFlags:fp.length?0:flags}}));if(fp.length)out.push(mk(fp,{label:'curve',prob,model:{}}));
    leftover(others.filter(p=>!fp.includes(p)));
    return out;
  }
  // a note: head(s), maybe a stem, maybe flags
  let heads=pickHeads(r.heads,others.length?others:ps,ctx.chord);const headP=[],flagP=[],rest=[];
  const hy=heads.length?heads.reduce((a,h)=>a+h.y,0)/heads.length:(R.bbox(others.flatMap(p=>p.pts)).cy||0);
  const free=stem?(Math.abs(stem.bb.y0-hy)>Math.abs(stem.bb.y1-hy)?stem.bb.y0:stem.bb.y1):0;
  for(const p of others){
    const dh=heads.length?Math.min(...heads.map(h=>near(h.x,h.y,p.bb))):0,df=stem&&flags?near(stem.bb.cx,free,p.bb):1e9;
    if(stem&&flagPiece(p,free)&&df<dh)flagP.push(p);else if(dh<=.5)headP.push(p);else rest.push(p);
  }
  if(!headP.length)return null;
  // a beam the grouping swept into this note (a short beam over two close stems) is not a flag: the rules read it
  let sf=flags;if(flagP.some(beamish)){rest.push(...flagP);flagP.length=0;sf=0}
  // one head: across from the middle of its ink, as the rules place it (stems and chords are joined by x), at the
  // heat map's height (pitch); no peak: the middle of the ink
  const hb=R.bbox(headP.flatMap(p=>p.pts));
  if(!heads.length)heads=[{x:hb.cx,y:hb.cy}];else if(heads.length===1)heads[0].x=hb.cx;
  out.push(mk(headP,{label:K.filled?'head-filled':'head-hollow',prob,heads,model:{}}));
  if(stem)out.push(mk([stem],{label:'vline',prob,model:{stemFlags:flagP.length?0:sf}}));
  if(flagP.length)out.push(mk(flagP,{label:'curve',prob,model:{}}));
  leftover(rest);
  return out;
}

/* ---------- reading with the model ---------- */
// classify every group, one batch per stave. Returns the plan read() turns into recog groups.
async function analyse(net,S,L,exp){
  const mgs=groupStrokes(S),byStave=new Map(),timing=[];
  for(const g of mgs){const cx=(g.bbox.x0+g.bbox.x1)/2,cy=(g.bbox.y0+g.bbox.y1)/2,f=R.staffOf(L,cx,cy);
    if(!f||f.d>6||cx<f.sy.prefix-.2)continue; // ignored by the reader anyway (clef/key/time area, far away)
    g.st=f;const k=f.si+':'+f.s;if(!byStave.has(k))byStave.set(k,[]);byStave.get(k).push(g)}
  for(const[k,gs]of byStave){const t0=now(),top=gs[0].st.top;
    const res=applyStaffContext(await classifyBatch(net,gs),gs,{top,bottom:top+4},net.labels);
    gs.forEach((g,i)=>{g.r=res[i]});timing.push({stave:k,groups:gs.length,ms:+(now()-t0).toFixed(1)})}
  return{mgs,timing,n:S.length};
}
function build(plan,exp){
  const out=[],stats={model:0,rules:0,parts:[]},cache={};
  for(const g of plan.mgs){
    let gs=null;
    if(g.r){const s=g.st.s,ex=cache[s]||(cache[s]=expectedOf(exp,s)),pick=choose(g.r,ex.E);
      if(pick)gs=toRecog(g,pick,g.r,ex);
      stats.parts.push({label:g.r.label,prob:+g.r.prob.toFixed(3),used:gs?pick.label:null})}
    if(gs){stats.model++;out.push(...gs)}else{stats.rules++;out.push(...ruled(g.strokes,g.strokeIdx))}
  }
  out.forEach((g,i)=>{g.i=i});out.sort((a,b)=>a.ord-b.ord||a.i-b.i);
  return{groups:out,stats};
}
const now=()=>typeof performance!=='undefined'?performance.now():Date.now();

let NET=null,LOADING=null,FAILED=null,last=null;
// the model and runtime: {ort, session, labels}. In the browser load() fetches them; tests call init() directly.
async function init(o){
  const ort=o.ort;
  const session=await ort.InferenceSession.create(o.model,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  NET={ort,session,labels:o.labels};FAILED=null;return NET;
}
const BASE=typeof document!=='undefined'&&document.currentScript?document.currentScript.src:null;
function load(){
  if(NET)return Promise.resolve(NET);if(FAILED)return Promise.reject(FAILED);if(LOADING)return LOADING;
  if(!BASE)return Promise.reject(new Error('no model here'));
  const t0=now();
  LOADING=(async()=>{
    const ort=await import(new URL('../vendor/ort/ort.webgpu.min.mjs',BASE).href);
    ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false; // GitHub Pages can't be cross-origin isolated: no threads
    ort.env.wasm.wasmPaths=new URL('../vendor/transformers/',BASE).href; // the handwriting reader's runtime files: one download for both
    const get=async(f,how)=>{const r=await fetch(new URL('model/'+f,BASE).href);if(!r.ok)throw new Error(f+': '+r.status);return r[how]()};
    const[model,labels]=await Promise.all([get('music-symbols.onnx','arrayBuffer'),get('labels.json','json')]);
    const net=await init({ort,model:new Uint8Array(model),labels});net.loadMs=Math.round(now()-t0);return net;
  })().then(n=>{LOADING=null;return n},e=>{LOADING=null;FAILED=e;throw e});
  return LOADING;
}
function sameStrokes(a,b){if(a===b)return true;if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++){const p=a[i],q=b[i];if(p.length!==q.length||p[0][0]!==q[0][0]||p[0][1]!==q[0][1])return false}return true}
// read with the model's help; exactly the rule-based read if the model isn't (or can't be) loaded
async function readInk(strokes,L,exp,opts){
  opts=opts||{};strokes=strokes.map(s=>s.slice());
  let net=NET;
  if(!net&&!opts.noLoad){try{net=await Promise.race([load(),new Promise(r=>setTimeout(()=>r(null),opts.wait??WAIT_MS))])}catch(e){net=null}}
  if(!net){last={model:false,reason:FAILED?String(FAILED.message||FAILED):'not loaded'};return M.readInk(strokes,L,exp,opts)}
  let S=strokes;
  if(opts.hint==='c'){const own=R.ownStaves(strokes,L,exp.staves.length);if(own)S=own.strokes}
  const t0=now();let plan;
  try{plan=await analyse(net,S,L,exp)}catch(e){last={model:false,reason:String(e&&e.message||e)};return M.readInk(strokes,L,exp,opts)}
  const prev=R.getClassifier();let built=null;
  M.setClassifier({groupStrokes(s2){if(!sameStrokes(s2,S))return R.defaultGroup(s2);built=build(plan,exp);return built.groups},classify:g=>g._cls||null});
  let res;try{res=M.readInk(strokes,L,exp,opts)}finally{M.setClassifier(prev)}
  last={model:true,ms:+(now()-t0).toFixed(1),timing:plan.timing,loadMs:net.loadMs,stats:built&&built.stats};
  res.model=last;
  return res;
}
const api={readInk,load,init,_reset(){NET=LOADING=FAILED=last=null},status:()=>NET?'ready':FAILED?'failed':LOADING?'loading':'idle',get last(){return last},rev:MODEL_REV,
  _:{render,groupStrokes,classifyBatch,applyStaffContext,expectedOf,choose,toRecog,KIND,build,analyse}};
M.symnet=api;
if(typeof self!=='undefined')self.MusicSymNet=api;
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic.symnet;
