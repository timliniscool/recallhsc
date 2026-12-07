'use strict';
/* The bar decoder (js/music/bardec.js): used only for Aural dictation (recog.js with opts.dictation on the answer
   sheet's one melody line), never for any other reading; its reading stays aligned with the events the sheet merges
   back; a clearly wrong note stays wrong. */
const test=require('node:test'),assert=require('node:assert');
const {sheetInk,M,A,S}=require('../helpers/sheet-ink.cjs');
const BD=require('../../app/js/music/bardec.js');
const LIB=require('../../app/js/aural/library.json');
const TABLES=require('../../app/js/music/model/bardec.json');
const planOf=x=>{const r=A.libFigure(x);return S.plan(x,r.fig,{pickup:r.pickup})};
const IDS=['humperdinckprelude','beethoven3mov4','grieganitra','dvorak8mov3'];
function setup(id,o){
  const P=planOf(LIB.items.find(x=>x.id===id)),sh=S.draw(P,{width:806}),g={width:806,breaks:sh.breaks,barW:sh.barW,sp:sh.sp};
  const {strokes,W,D}=sheetInk(P,g,o),hv=S.headValues(strokes,P,D),rest=strokes.filter((_,i)=>!hv.used.has(i));
  const ro={hint:'a',barTicks:(s,b)=>S.writtenTicks(P,W,s,b)};
  const full=(s,b)=>(P.fig.staves[s].bars[b]||[]).reduce((a,e)=>a+M.ticks(e),0);
  return{P,D,hv,rest,W,ro,dict:Object.assign({},ro,{dictation:{full}})};
}
let calls=0;{const d=BD.decode;BD.decode=function(){calls++;return d.apply(this,arguments)}}

test('without its tables, or without opts.dictation, the reading is exactly what it was',()=>{
  BD.setModel(null);
  for(const id of IDS){const t=setup(id);
    const a=M.readInk(t.rest,t.D.L,t.W,t.ro),b=M.readInk(t.rest,t.D.L,t.W,t.dict);
    assert.deepEqual(b.fig,a.fig,id);assert.equal(b.barDec,undefined)}
  BD.setModel(TABLES);calls=0;
  for(const id of IDS){const t=setup(id);
    const r=M.readInk(t.rest,t.D.L,t.W,t.ro);assert.equal(r.barDec,undefined,id);
    // other readings (hint b and c, or a figure with two staves) never use it
    M.readInk(t.rest,t.D.L,t.W,Object.assign({},t.dict,{hint:'b'}));}
  const two=M.blankOf({bars:2,time:[4,4],key:0,staves:[{clef:'treble',bars:[[],[]]},{clef:'bass',bars:[[],[]]}]});
  const L2=M.padLayout(two).L;M.readInk([[[5,L2.systems[0].staves[0].top+2],[5.2,L2.systems[0].staves[0].top+2.2]]],L2,two,{hint:'a',dictation:{}});
  assert.equal(calls,0);
});

test('Aural dictation: the decoder reads the sheet, its reading is aligned with the events merged back',()=>{
  BD.setModel(TABLES);
  for(const id of IDS){const t=setup(id);calls=0;
    const r=M.readInk(t.rest,t.D.L,t.W,t.dict);
    assert.equal(calls,1,id);assert.ok(r.barDec&&r.barDec.kept>0,id);
    for(let b=0;b<t.W.bars;b++)assert.equal(r.detected.filter(e=>e.s===0&&e.b===b).length,r.fig.staves[0].bars[b].length,id+' bar '+b);
    const got=S.merge(t.P,t.D,r,t.hv);
    if(id!=='dvorak8mov3')assert.ok(S.mark(t.P,got).pct>=90,id+' '+S.mark(t.P,got).pct); // (printed rhythm and heads: alignment only)
    for(const k of Object.keys(t.P.given))if(t.P.given[k]==='all'){const [s,b]=k.split(':').map(Number);assert.ok(got.staves[s].bars[b].some(e=>e.lock==='all'),id+' '+k)}
  }
});

test('a note written clearly on the wrong line stays wrong',()=>{
  BD.setModel(TABLES);
  let n=0;const change=(s,b,i,e)=>{if(b!==1||i!==0||e.rest||n++)return;const c=M.clone(e);c.notes=c.notes.map(q=>{const p=M.fromDn(M.dn(q)+3);return{step:p.step,oct:p.oct,alter:0,tie:false}});return c};
  const t=setup('humperdinckprelude',{change});
  const got=S.merge(t.P,t.D,M.readInk(t.rest,t.D.L,t.W,t.dict),t.hv),m=S.mark(t.P,got);
  assert.ok(m.pct<100);
  assert.ok(Object.entries(m.marks).some(([k,v])=>/^0:1:/.test(k)&&(v==='pitch'||v==='wrong')),JSON.stringify(m.marks));
});
