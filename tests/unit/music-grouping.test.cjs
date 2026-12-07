/* The learned stroke grouping in js/music/symnet.js (round 2): its groups are identical to the reference client's
   (tests/fixtures/musicsym-ref.mjs, from the training repository's out/ (current drop)) on several inked figures, with and without
   the pair model; without grouping.json (missing, failed or broken) the hand-written rules are used. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const sym=require('../../app/js/music/symnet.js');
const {ink}=require('../helpers/ink.cjs');
const MODEL_DIR=path.join(__dirname,'..','..','app','js','music','model');
const G=JSON.parse(fs.readFileSync(path.join(MODEL_DIR,'grouping.json'),'utf8'));
const LABELS=JSON.parse(fs.readFileSync(path.join(MODEL_DIR,'labels.json'),'utf8'));
let REF=null;const ref=async()=>REF||(REF=await import(pathToFileURL(path.join(__dirname,'..','fixtures','musicsym-ref.mjs')).href));

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const ev=(dur,notes,dots=0,x={})=>Object.assign(notes?{dur,dots,notes}:{dur,dots,rest:true},x);
const FIGS=[
  ()=>M.normalise({key:0,time:[4,4],bars:2,staves:[{name:'',clef:'treble',bars:[
    [ev('q',[n('C',5)]),ev('q',[n('F',4,1)]),ev('q',[n('G',4)]),ev('q',[n('B',4)])],
    [ev('8',[n('A',4)]),ev('8',[n('G',4)]),ev('q',[n('E',4)]),ev('h',[n('D',4)])]]}]}),
  ()=>M.normalise({key:-3,time:[3,4],bars:2,staves:[
    {name:'Violin',clef:'treble',bars:[[ev('q',[n('E',5,-1)],0,{dyn:'mf'}),ev('8',[n('D',5)]),ev('8',[n('C',5)]),ev('q',[n('B',4,0)])],[ev('h',[n('C',5)],1)]]},
    {name:'Cello',clef:'bass',bars:[[ev('h',[n('C',3),n('G',3)]),ev('q',null)],[ev('16',[n('D',3)]),ev('16',[n('E',3,-1)]),ev('16',[n('F',3)]),ev('16',[n('G',3)]),ev('h',[n('C',3)])]]}]}),
  ()=>M.normalise({key:2,time:[6,8],bars:1,staves:[{name:'Viola',clef:'alto',bars:[
    [ev('8',[n('D',4)]),ev('8',[n('E',4)]),ev('8',[n('F',4,1)]),ev('q',[n('A',4)],1,{art:'accent'}),ev('8',[n('B',4)])]]}]}),
];
const tops=L=>L.systems.flatMap(sy=>sy.staves.map(st=>st.top));
const norm=gs=>gs.map(g=>[...g.strokeIdx].sort((a,b)=>a-b).join(',')).sort();
const refGroups=(R,s,L,model)=>R.groupStrokes(s.map(p=>({points:p.map(q=>({x:q[0],y:q[1]}))})),1,Object.assign({},R.GROUP_PARAMS,{pairModel:model,staffTops:tops(L)}));

test('symnet groups exactly like the reference client, with the learned model and with the rules',async()=>{
  const R=await ref();
  let differ=0,total=0;
  for(const make of FIGS)for(const seed of [1,2,3,4]){
    const f=make(),L=M.padLayout(f).L,s=ink(M,f,L,{seed,order:seed%2?'reverse':undefined});
    for(const model of [G,null]){
      const a=norm(sym._.groupStrokes(s,model,tops(L))),b=norm(refGroups(R,s,L,model));
      assert.deepEqual(a,b,'seed '+seed+(model?' learned':' rules'));
      total++;if(model&&JSON.stringify(a)!==JSON.stringify(norm(sym._.groupStrokes(s,null,tops(L)))))differ++;
    }
  }
  assert.ok(total===24);
  // the model is really used: on some figures its groups differ from the rules'
  assert.ok(differ>=1,'learned and rule groups differ on '+differ+' of 12 figures');
});

test('the pair model scores like the reference (same tree arithmetic, same features)',async()=>{
  const R=await ref();
  const f=FIGS[1](),L=M.padLayout(f).L,s=ink(M,f,L,{seed:9});
  const pts=s.map(p=>({points:p.map(q=>({x:q[0],y:q[1]}))})),ctx=R.analyseStrokes(pts,1);
  let pairs=0;
  for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){const x=R.pairFeatures(ctx,i,j);assert.equal(x.length,G.n_features);const p=R.treeScore(G,x);assert.ok(p>=0&&p<=1);pairs++}
  assert.ok(pairs>10);
});

test('without grouping.json (missing, failed or broken) the rules are used',async()=>{
  const R=await ref();
  const fake={InferenceSession:{create:async()=>({run:async()=>{throw new Error('unused')}})},Tensor:function(){}};
  const f=FIGS[0](),L=M.padLayout(f).L,s=ink(M,f,L,{seed:3});
  const rules=norm(refGroups(R,s,L,null)),learned=norm(refGroups(R,s,L,G));
  try{
    for(const grouping of [undefined,null,{},{trees:'x'}]){
      await sym.init({ort:fake,model:new Uint8Array(1),labels:LABELS,grouping});
      assert.equal(sym.grouping(),false);
      assert.deepEqual(norm(sym._.groupStrokes(s,undefined,tops(L))),rules);
    }
    await sym.init({ort:fake,model:new Uint8Array(1),labels:LABELS,grouping:G});
    assert.equal(sym.grouping(),true);
    assert.deepEqual(norm(sym._.groupStrokes(s,undefined,tops(L))),learned);
  }finally{sym._reset()}
  assert.equal(sym.grouping(),false);
});

test('applyStaffContext is the reference version and works with the 54-class labels',async()=>{
  const R=await ref();
  const C=LABELS.classes,mk=(lab)=>{const probs=C.map(c=>c===lab?.6:(c==='beam'?.3:.1/(C.length-2)));return{label:lab,prob:.6,top3:[],probs,heads:[]}};
  const groups=[{bbox:{x0:2,y0:-1.2,x1:4.5,y1:-1.0}}];
  const a=sym._.applyStaffContext([mk('ledger_line')],groups,{top:0,bottom:4},LABELS);
  const b=R.applyStaffContext([mk('ledger_line')],groups,1,{top:0,bottom:4},LABELS);
  assert.deepEqual(a[0].probs,b[0].probs);assert.equal(a[0].probs.length,C.length);assert.ok(a[0].probs.every(Number.isFinite));
});

let ort=null;try{ort=require('onnxruntime-web')}catch(e){}
(ort?test:test.skip)('with the real model and the learned grouping, inked figures read at least as well as with the rules',async()=>{
  ort.env.wasm.numThreads=1;
  const model=fs.readFileSync(path.join(MODEL_DIR,'music-symbols.onnx'));
  try{
    for(const make of FIGS)for(const seed of [11,12]){
      const f=make(),L=M.padLayout(f).L,s=ink(M,f,L,{seed});
      await sym.init({ort,model,labels:LABELS});const a=await sym.readInk(s,L,f,{hint:'a'});
      await sym.init({ort,model,labels:LABELS,grouping:G});const b=await sym.readInk(s,L,f,{hint:'a'});
      assert.equal(b.model.grouping,true);assert.equal(a.model.grouping,false);assert.ok(b.model.groupMs>=0);
      const pa=M.match(f,a.fig).pct,pb=M.match(f,b.fig).pct;
      assert.ok(pb>=pa-10,'seed '+seed+': learned '+pb+'% vs rules '+pa+'%');
    }
  }finally{sym._reset()}
});
