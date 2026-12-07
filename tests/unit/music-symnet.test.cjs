/* The trained symbol classifier (js/music/symnet.js) as an assistant to the guided reader: how its classes map onto
   recog.js's labels, the fallbacks (model missing, failing or unsure: exactly the rule-based read), and reading real
   synthetic ink with the real model (ONNX Runtime Web's wasm backend in Node; skipped if it isn't installed). */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const sym=require('../../app/js/music/symnet.js');
const {ink}=require('../helpers/ink.cjs');
const MODEL_DIR=path.join(__dirname,'..','..','app','js','music','model');
const LABELS=JSON.parse(fs.readFileSync(path.join(MODEL_DIR,'labels.json'),'utf8'));
let ort=null;try{ort=require('onnxruntime-web')}catch(e){}

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const ev=(dur,notes,dots=0)=>notes?{dur,dots,notes}:{dur,dots,rest:true};
// a simple bar and a half: four crotchets (one sharp), a beamed quaver pair, a crotchet and a minim
const BAR=()=>M.normalise({key:0,time:[4,4],bars:2,staves:[{name:'',clef:'treble',bars:[
  [ev('q',[n('C',5)]),ev('q',[n('F',4,1)]),ev('q',[n('G',4)]),ev('q',[n('B',4)])],
  [ev('8',[n('A',4)]),ev('8',[n('G',4)]),ev('q',[n('E',4)]),ev('h',[n('D',4)])]]}]});
const FIG=()=>M.normalise({key:-1,time:[4,4],bars:2,staves:[
  {name:'Violin',clef:'treble',bars:[[ev('q',[n('A',4)]),ev('8',[n('B',4,-1)]),ev('8',[n('C',5)]),ev('h',[n('D',5)])],[ev('q',[n('F',4,1)],1),ev('8',[n('G',4)]),ev('q',null),ev('q',[n('E',4)])]]},
  {name:'Viola',clef:'alto',bars:[[ev('h',[n('C',4),n('E',4)]),ev('h',[n('D',4)])],[ev('w',[n('C',4)])]]}]});

// the bar written the way students do: every head first (coloured in with a zigzag, or a loop for the minim), then
// the stems as separate strokes that stop short of their heads, then the sharp, the beam and the barline
function writeBar(f,L,o){
  o=o||{};let s=o.seed||1;const R=()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296},j=a=>(R()-.5)*2*(o.wobble??.08)*(a||1);
  const line=(x0,y0,x1,y1,k=8)=>{const p=[];for(let i=0;i<=k;i++){const t=i/k;p.push([x0+(x1-x0)*t+j(.3),y0+(y1-y0)*t+j(.3)])}return p};
  const heads=[],stems=[],accs=[],beams=[],sy=L.systems[0],top=sy.staves[0].top,gap=o.gap??.45;
  for(const bar of sy.bars){const evs=f.staves[0].bars[bar.b],x0=bar.x0+2.2,x1=bar.x1-1.4;let t=0;const ends=[];
    for(const e of evs){const x=x0+(x1-x0)*t/64+j(),nt=e.notes[0],p=M.posOf(nt,'treble'),y=top+4-p/2+j(.5),up=p<4;t+=M.ticks(e);
      if(e.dur==='h'){const q=[];for(let a=0;a<=20;a++){const th=a/20*Math.PI*2+.3;q.push([x+.62*Math.cos(th)+j(.2),y+.44*Math.sin(th)+j(.2)])}heads.push(q)}
      else{const q=[];for(let a=0;a<9;a++)q.push([x+(a%2?.55:-.55)+j(.2),y-.36+a*.09]);heads.push(q)}
      const sx=up?x+.55:x-.55,end=up?y-3.3:y+3.3;stems.push(line(sx,up?y-gap:y+gap,sx,end,10));ends.push({sx,end,e});
      if(nt.alter===1){const ax=x-1.6;accs.push(line(ax-.25,y-1.2,ax-.25,y+1.1,6),line(ax+.25,y-1.3,ax+.25,y+1,6),line(ax-.6,y-.25,ax+.6,y-.45,5),line(ax-.6,y+.45,ax+.6,y+.25,5))}}
    const q8=ends.filter(k=>k.e.dur==='8');if(q8.length===2)beams.push(line(q8[0].sx,q8[0].end,q8[1].sx,q8[1].end,12));
  }
  return[...heads,...stems,...accs,...beams];
}
const read=(f,strokes,hint='a')=>{const L=M.padLayout(f,{hint}).L;return M.readInk(strokes,L,f,{hint})};

/* ---------- class mapping ---------- */
test('every model class is mapped to a reader label or left to the rules',()=>{
  const rules=new Set(['beam','ledger_line','barline','tie_slur','cresc_hairpin','dim_hairpin','text','other']);
  for(const c of LABELS.classes)assert.ok(sym._.KIND[c]||rules.has(c),'unmapped class '+c);
  for(const c of Object.keys(sym._.KIND))assert.ok(LABELS.classes.includes(c),'unknown class '+c);
  assert.equal(LABELS.classes.length,54);
});
test('composite notes are split into head, stem and flag by geometry; other symbols become one group',()=>{
  const f=BAR(),L=M.padLayout(f).L,ex=sym._.expectedOf(f,0);
  const head=[];for(let a=0;a<9;a++)head.push([20+(a%2?.55:-.55),10-.36+a*.09]);
  const stem=[[20.55,10],[20.55,6.7]],flag=[[20.55,6.7],[21,7.2],[21.4,7.8],[21.3,8.4]];
  const mg=strokes=>({strokes,strokeIdx:strokes.map((_,i)=>i),bbox:M._recog.bbox(strokes.flat())});
  const res=(label,heads)=>({label,prob:.9,top3:[{label,prob:.9}],heads:heads||[{x:20,y:10,score:.9}]});
  const as=(label,strokes)=>sym._.toRecog(mg(strokes),{label,prob:.9},res(label),ex);
  const q=as('quarter_note',[head,stem]);
  assert.deepEqual(q.map(g=>g._cls.label),['head-filled','vline']);assert.ok(Math.abs(q[0]._cls.heads[0].y-10)<.01);
  const e=as('eighth_note',[head,stem,flag]);
  assert.deepEqual(e.map(g=>g._cls.label).sort(),['curve','head-filled','vline']); // the rules count the flag (curve)
  assert.equal(as('half_note',[head,stem])[0]._cls.label,'head-hollow');
  assert.equal(as('quarter_note',[head]),null,'a stem the geometry cannot find: rules');
  assert.equal(as('stem_flag_single',[stem])[0]._cls.model.stemFlags,1,'flag drawn into the stem: counted on the stem');
  const sharp=[[[16,8],[16,11]],[[16.5,7.8],[16.5,10.8]],[[15.6,9],[16.9,8.8]],[[15.6,9.8],[16.9,9.6]]];
  const a=as('sharp',sharp);assert.equal(a.length,1);assert.equal(a[0]._cls.label,'acc');assert.equal(a[0]._cls.model.acc,1);
  assert.equal(as('flat',sharp)[0]._cls.model.acc,-1);assert.equal(as('natural',sharp)[0]._cls.model.acc,0);
  assert.deepEqual([as('rest_quarter',[head])[0]._cls.model.rest,as('rest_eighth',[head])[0]._cls.model.rest,as('rest_whole_half',[head])[0]._cls.model.rest],['q','8','wh']);
  for(const c of ['dyn_p','treble_clef','digit_3','timesig_stack','other'])assert.equal(as(c,[head])[0]._cls.label,'mark',c);
  assert.equal(as('dot',[[[20,10],[20.05,10.05]]])[0]._cls.label,'dot');
  for(const c of ['beam','barline','ledger_line','text'])assert.equal(as(c,[head]),null,c);
  assert.ok(L);
});
test('choosing a label: unsure -> rules, sure -> top-1, otherwise the expected class in the top 3',()=>{
  const {E}=sym._.expectedOf(BAR(),0),r=(...t)=>({top3:t.map(([label,prob])=>({label,prob}))});
  assert.equal(sym._.choose(r(['quarter_note',.25],['half_note',.2]),E),null,'below 0.3');
  assert.equal(sym._.choose(r(['half_note',.85],['quarter_note',.1]),E).label,'half_note','sure: kept even if not expected');
  assert.equal(sym._.choose(r(['sixteenth_note',.5],['eighth_note',.3]),E).label,'eighth_note','the expected class from the top 3');
  assert.equal(sym._.choose(r(['digit_7',.6],['rest_eighth',.2]),E),null,'nothing expected (no rests here): rules');
  assert.equal(sym._.choose(r(['sharp',.6],['natural',.3]),E).label,'sharp');
  assert.equal(sym._.choose(r(['quarter_note',.6],['other',.3]),E).label,'quarter_note');
  assert.equal(sym._.choose(r(['eighth_note',.5],['quarter_note',.4]),E).label,'eighth_note','both expected: the likelier');
});
test('expected classes come from the figure (durations, rests, printed accidentals, chord size)',()=>{
  const a=sym._.expectedOf(BAR(),0);
  for(const c of ['quarter_note','half_note','eighth_note','beam','sharp','stem'])assert.ok(a.E.has(c),c);
  for(const c of ['flat','natural','rest_quarter','sixteenth_note','digit_3','treble_clef'])assert.ok(!a.E.has(c),c);
  const b=sym._.expectedOf(FIG(),1);assert.equal(b.chord,2);assert.ok(b.E.has('whole_note'));
  const c=sym._.expectedOf(FIG(),0);assert.ok(c.E.has('rest_quarter')&&c.E.has('dot')&&c.E.has('sharp'));
});

/* ---------- fallbacks: exactly the rule-based read ---------- */
test('without a model the result is exactly the rule-based read (no load attempted outside a page)',async()=>{
  assert.equal(sym.status(),'idle');
  const f=FIG(),L=M.padLayout(f).L,s=ink(M,f,L,{seed:5});
  const a=M.readInk(s,L,f,{hint:'a'}),b=await sym.readInk(s,L,f,{hint:'a',wait:50});
  assert.deepEqual(b.fig,a.fig);assert.deepEqual(b.overlay,a.overlay);assert.deepEqual(b.notes,a.notes);
  assert.equal(sym.last.model,false);
});
test('a model that fails while reading falls back to the rule-based read',async()=>{
  const broken={InferenceSession:{create:async()=>({run:async()=>{throw new Error('wasm trap')}})},Tensor:function(){}};
  await sym.init({ort:broken,model:new Uint8Array(1),labels:LABELS});
  try{
    const f=FIG(),L=M.padLayout(f).L,s=ink(M,f,L,{seed:6});
    const a=M.readInk(s,L,f,{hint:'a'}),b=await sym.readInk(s,L,f,{hint:'a'});
    assert.deepEqual(b.fig,a.fig);assert.deepEqual(b.overlay,a.overlay);
    assert.equal(sym.last.model,false);assert.match(sym.last.reason,/wasm trap/);
    assert.equal(M._recog.getClassifier(),null,'the plug-in hook is left as it was');
  }finally{sym._reset()}
});

/* ---------- the real model ---------- */
const withModel=ort?test:test.skip;
let ready=null;
const loadModel=()=>ready||(ready=(async()=>{ort.env.wasm.numThreads=1;await sym.init({ort,model:fs.readFileSync(path.join(MODEL_DIR,'music-symbols.onnx')),labels:LABELS})})());
withModel('the model reads a simple bar written heads-first with separate stems, a sharp and a beamed pair',async()=>{
  await loadModel();
  for(const seed of [1,2,3]){
    const f=BAR(),L=M.padLayout(f).L,s=writeBar(f,L,{seed});
    const rules=M.match(f,read(f,s).fig),r=await sym.readInk(s,L,f,{hint:'a'}),m=M.match(f,r.fig);
    assert.equal(r.model.model,true);
    assert.equal(m.pct,100,'seed '+seed+' '+JSON.stringify(m.marks)+' '+JSON.stringify(r.model.stats.parts));
    assert.ok(m.pct>=rules.pct);
    const used=r.model.stats.parts.map(p=>p.used);
    assert.ok(used.includes('sharp'),'the sharp is read by the model: '+used);
    assert.ok(used.filter(u=>u==='notehead_filled'||u==='quarter_note').length>=4,'crotchet heads: '+used);
    assert.equal(r.model.timing.length,1,'one batch for the one stave');
  }
});
withModel('with the model, every test figure reads at least as well as without it',async()=>{
  await loadModel();
  let a=0,b=0,k=0;const ms=[];
  for(const make of [FIG,BAR])for(let seed=1;seed<=8;seed++){
    const f=make(),L=M.padLayout(f).L,s=make===BAR?writeBar(f,L,{seed,wobble:.12}):ink(M,f,L,{seed,order:seed%2?'reverse':undefined});
    const p0=M.match(f,read(f,s).fig).pct,r=await sym.readInk(s,L,f,{hint:'a'}),p1=M.match(f,r.fig).pct;
    a+=p0;b+=p1;k++;ms.push(...r.model.timing.map(t=>t.ms));
    assert.ok(p1>=p0-10,`seed ${seed}: ${p1}% with the model, ${p0}% without`);
  }
  assert.ok(b>=a,`mean ${b/k}% with the model, ${a/k}% without`);
  ms.sort((x,y)=>x-y);console.log(`# symnet: mean ${(b/k).toFixed(1)}% with the model vs ${(a/k).toFixed(1)}% rules only; per-stave batch median ${ms[ms.length>>1]} ms (Node wasm, 1 thread)`);
});
withModel('wrong notes are still marked wrong with the model (it never reads the expected answer into the ink)',async()=>{
  await loadModel();
  const f=BAR(),w=JSON.parse(JSON.stringify(f));
  w.staves[0].bars[0][2].notes[0]=n('D',5);  // G4 written as D5
  w.staves[0].bars[1][2].dur='h';w.staves[0].bars[1].pop(); // crotchet E4 written as a minim (bar shortened)
  const L=M.padLayout(f).L,r=await sym.readInk(writeBar(w,L,{seed:4}),L,f,{hint:'a'}),m=M.match(f,r.fig);
  assert.equal(m.marks['0:0:2'],'pitch');assert.notEqual(m.marks['0:1:2'],'ok');assert.ok(m.pct<100);
});
withModel('stave lines only and blank paper still work with the model',async()=>{
  await loadModel();
  const f=FIG();
  const Lb=M.padLayout(f,{hint:'b'}).L,rb=await sym.readInk(ink(M,f,Lb,{hint:'b',barlines:true}),Lb,f,{hint:'b'});
  assert.equal(M.match(f,rb.fig).pct,100);
  const L=M.padLayout(f,{hint:'c'}).L,base=ink(M,f,L,{barlines:true}),k=1.3,dy=1.2,sys=L.systems[0],px=sys.prefix;
  const own=base.map(s=>{const b=s.reduce((a,p)=>a+p[1],0)/s.length;let best=null;for(const sv of sys.staves){const d=Math.abs(b-(sv.top+2));if(!best||d<best.d)best={d,sv}}const t=best.sv.top;return s.map(p=>[px+(p[0]-px)*k,t+dy+(p[1]-t)*k])});
  for(const sv of sys.staves)for(let i=0;i<5;i++)own.push([[px-2,sv.top+dy+i*k],[sys.x1*k,sv.top+dy+i*k+.05]]);
  const rc=await sym.readInk(own,L,f,{hint:'c'});assert.equal(rc.model.model,true);assert.ok(M.match(f,rc.fig).pct>=90);
});

test('group repair: a group that reads poorly as one symbol is split when its parts read clearly; a clear group is kept',async()=>{
  // a stand-in classifier: wide ink (two notes swept together) is a poor read, narrow ink a sure crotchet
  const C=LABELS.classes,q=C.indexOf('quarter_note'),e8=C.indexOf('eighth_note');
  const ort={Tensor:class{constructor(t,d,sh){this.data=d;this.dims=sh}}};
  const session={run:async({feat})=>{const n=feat.dims[0],lg=new Float32Array(n*C.length),heat=new Float32Array(n*32*32);
    for(let k=0;k<n;k++){const w=Math.exp(feat.data[2*k])-.1;if(w>2){lg[k*C.length+e8]=1;lg[k*C.length+q]=.6}else lg[k*C.length+q]=8}
    return{logits:{data:lg},heat:{data:heat}}}};
  const net={ort,session,labels:LABELS},note=x=>[[x,2],[x+.6,2.2],[x+.6,0],[x+.62,-1]];
  const mk=(idx,strokes)=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of strokes)for(const [a,b] of p){x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b)}return{strokeIdx:idx,strokes,bbox:{x0,y0,x1,y1},kind:'group',st:{s:0,si:0,top:0}}};
  const pair=mk([0,1],[note(10),note(11.8)]),one=mk([2],[note(20)]),gs=[pair,one],staff={top:0,bottom:4};
  const raw=await sym._.classifyBatch(net,gs),ctx=sym._.applyStaffContext(raw.map(r=>Object.assign({},r,{probs:r.probs.slice(),top3:r.top3.slice()})),gs,staff,LABELS);
  gs.forEach((g,i)=>{g.r=ctx[i];g.raw=raw[i]});
  const out=await sym._.repair(net,gs,staff);
  assert.equal(out.length,3);assert.ok(out.includes(one));
  assert.deepEqual(out.filter(g=>g!==one).map(g=>g.strokeIdx).sort(),[[0],[1]]);
});

test('a stem and its beam drawn in one stroke are cut at the corner before grouping; a head and stem in one stroke are not',()=>{
  const line=(x0,y0,x1,y1,k=12)=>Array.from({length:k+1},(_,i)=>[x0+(x1-x0)*i/k,y0+(y1-y0)*i/k]);
  const stemBeam=line(10,3,10,0).concat(line(10,0,12,-.3).slice(1));
  const loop=[];for(let a=0;a<=16;a++){const th=a/16*Math.PI*2;loop.push([10+.5*Math.cos(th),3+.35*Math.sin(th)])}
  const headStem=loop.concat(line(10.5,3,10.5,0).slice(1));
  const r=sym._.cutCorners([stemBeam,headStem]);
  assert.equal(r.S.length,3);assert.deepEqual(r.from,[0,0,1]);
  const b=r.S.slice(0,2).map(st=>{const xs=st.map(p=>p[0]),ys=st.map(p=>p[1]);return[Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]});
  assert.ok(b[0][0]<.3&&b[0][1]>2.5,JSON.stringify(b));assert.ok(b[1][0]>1.8&&b[1][1]<.6,JSON.stringify(b));
});
test('tremolo slashes across a stem are found in a group (even when the stem is gone over twice)',()=>{
  const stem=[[10,4],[10.02,2],[10.01,0],[10.05,1],[10.03,3.9]],slash=y=>[[9.6,y+.3],[10.1,y],[10.5,y-.25]],head=[[9.4,3.8],[10,3.6],[9.5,4.1],[9.9,4]];
  const g={strokes:[head,stem,slash(1),slash(1.6)],strokeIdx:[0,1,2,3]};
  assert.deepEqual(sym._.tremOf(g),[2,3]);
});
test('unlikely labels: a dynamic inside the stave and a rest whose upright meets a beam are scored by their best likely label',()=>{
  const C=LABELS.classes,probs=k=>{const p=C.map(()=>.001);p[C.indexOf(k)]=.9;p[C.indexOf('quarter_note')]=.05;return p};
  const staff={top:0,bottom:4},g=(lab,strokes)=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of strokes)for(const [a,b] of p){x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b)}return{strokes,strokeIdx:strokes.map((_,i)=>i),bbox:{x0,y0,x1,y1},r:{label:lab,probs:probs(lab)}}};
  const inStave=g('dyn_mf',[[[1,1.5],[2,2.5]],[[1.5,1.6],[2.2,2]]]),below=g('dyn_mf',[[[1,5.5],[2,6.5]],[[1.5,5.6],[2.2,6]]]);
  assert.ok(sym._.unlikely(inStave,[inStave],staff,C));assert.equal(sym._.unlikely(below,[below],staff,C),null);
  const rest=g('rest_eighth',[[[5,1],[5.6,1.4]],[[5.5,.5],[5.52,3]]]),beam=g('beam',[Array.from({length:41},(_,i)=>[3+i*.1,3.1-i*.005])]);
  assert.ok(sym._.unlikely(rest,[rest,beam],staff,C));
  const lone=g('rest_eighth',[[[5,1],[5.6,1.4]],[[5.5,.5],[5.52,3]]]);assert.equal(sym._.unlikely(lone,[lone],staff,C),null);
});
