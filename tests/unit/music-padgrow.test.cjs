/* The writing pad's extra room (js/music/recog.js padExtra/withExtra, used by js/music/pad.js): systems appended after
   the figure's own, with the same staves and clefs, no bars. Empty extra systems change nothing; writing that runs on
   into them is read as part of the stave (hint b/c); with the bars drawn (hint a) writing after them isn't marked. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');
const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const ev=(dur,notes,dots=0)=>notes?{dur,dots,notes}:{dur,dots,rest:true};
const FIG=()=>M.normalise({key:0,time:[4,4],bars:2,staves:[
  {name:'Violin',clef:'treble',bars:[[ev('q',[n('A',4)]),ev('q',[n('B',4)]),ev('h',[n('C',5)])],[ev('h',[n('G',4)]),ev('q',[n('E',4)]),ev('q',[n('F',4)])]]},
  {name:'Cello',clef:'bass',bars:[[ev('w',[n('C',3)])],[ev('h',[n('G',2)]),ev('h',[n('C',3)])]]}]});
const pad=(f,hint,extra)=>{const L=M.padLayout(f,{hint,maxW:900,sp:10}).L;const ex=M.padExtra(f,L,extra,{hint,sp:10});return{L,LL:M.withExtra(L,ex),ex}};

test('extra systems: full width, below the figure, same staves and the clef in force at the end, no bars',()=>{
  const f=FIG();f.staves[1].bars[1][1].clef='tenor';const g=M.normalise(f);
  const {L,LL,ex}=pad(g,'a',3);
  assert.equal(LL.systems.length,L.systems.length+3);assert.equal(LL.base,L.systems.length);
  const x1=Math.max(...L.systems.map(s=>s.x1));
  for(const sy of LL.systems.slice(L.systems.length)){assert.equal(sy.extra,true);assert.deepEqual(sy.bars,[]);assert.equal(sy.staves.length,2);assert.ok(Math.abs(sy.x1-x1)<.01,sy.x1+' '+x1);assert.ok(sy.y>=L.H-.01)}
  assert.ok(Math.abs(ex.L.W-L.W)<.01);assert.ok(LL.H>L.H);
  // the stave spacing matches the figure's own systems
  const gap=s=>s.staves[1].top-s.staves[0].top;assert.ok(Math.abs(gap(LL.systems[LL.systems.length-1])-gap(L.systems[0]))<.01);
  assert.match(ex.svg,/aria-label="More room to write"/);
});

for(const hint of ['a','b','c'])test(`empty extra systems change nothing in the reading (hint ${hint})`,()=>{
  const f=FIG(),{L,LL}=pad(f,hint,2),s=ink(M,f,L,{seed:5,barlines:hint!=='a'});
  if(hint==='c')for(const sy of L.systems)for(const sv of sy.staves)for(let i=0;i<5;i++)s.push([[sy.prefix-2,sv.top+i],[sy.x1,sv.top+i+.03]]);
  const a=M.readInk(s,L,f,{hint}),b=M.readInk(s,LL,f,{hint});
  assert.deepEqual(b.fig,a.fig);assert.deepEqual(b.notes,a.notes);
  assert.equal(M.match(f,b.fig).counts.missing,M.match(f,a.fig).counts.missing);
});

// the student runs out of room: bar 1 on the figure's system, bar 2 written on the first extra system
function overflow(f,hint){
  const {L,LL}=pad(f,hint,2),fake=JSON.parse(JSON.stringify(LL));
  const b1=fake.systems[0].bars[1],w=b1.x1-b1.x0,ex=fake.systems[LL.base];
  fake.systems[0].bars=[fake.systems[0].bars[0]];ex.bars=[{b:1,x0:ex.prefix+.2,x1:ex.prefix+.2+w,pre:0,BT:64,slots:[]}];
  return{L,LL,s:ink(M,f,fake,{seed:3,barlines:true})};
}
test('hint b: writing that runs on into an extra system is read as the next bar',()=>{
  const f=FIG(),{LL,s}=overflow(f,'b');
  assert.ok(s.some(st=>st.some(p=>p[1]>LL.systems[LL.base].y)),'some ink is in the extra system');
  const r=M.readInk(s,LL,f,{hint:'b'}),m=M.match(f,r.fig);
  assert.equal(m.pct,100,JSON.stringify(m.marks)+' '+r.notes.join(' '));
});
test('hint b without barlines: bars are filled by note lengths across the systems',()=>{
  const f=FIG(),{LL}=overflow(f,'b');
  const fake=JSON.parse(JSON.stringify(LL)),b1=fake.systems[0].bars[1],ex=fake.systems[LL.base];
  fake.systems[0].bars=[fake.systems[0].bars[0]];ex.bars=[{b:1,x0:ex.prefix+.2,x1:ex.prefix+.2+(b1.x1-b1.x0),pre:0,BT:64,slots:[]}];
  const s=ink(M,f,fake,{seed:8});
  const m=M.match(f,M.readInk(s,LL,f,{hint:'b'}).fig);assert.ok(m.pct>=90,JSON.stringify(m.marks));
});
test('hint a: the bars are drawn, so writing in the extra room is not marked (and says so)',()=>{
  const f=FIG(),{L,LL}=pad(f,'a',2),s=ink(M,f,L,{seed:2});
  const ex=LL.systems[LL.base],extra=[[ex.prefix+3,ex.staves[0].top+1.6],[ex.prefix+3.6,ex.staves[0].top+1.6],[ex.prefix+3.6,ex.staves[0].top+2.3],[ex.prefix+3,ex.staves[0].top+2.2]];
  const a=M.readInk(s,L,f,{hint:'a'}),b=M.readInk(s.concat([extra]),LL,f,{hint:'a'});
  assert.deepEqual(b.fig,a.fig);assert.match(b.notes.join(' '),/extra room/);
});
test('hint c: drawn staves fill the pad’s staves a system at a time; the extra ones may stay undrawn',()=>{
  const f=FIG(),{L,LL}=pad(f,'c',2);
  const lines=[];for(const sy of L.systems)for(const sv of sy.staves)for(let i=0;i<5;i++)lines.push([[sy.prefix-2,sv.top+i],[sy.x1,sv.top+i+.03]]);
  const own=M._recog.ownStaves(lines.concat(ink(M,f,L,{seed:4})),LL,2);assert.ok(own,'matched');
  // a part of a system can't be matched
  assert.equal(M._recog.ownStaves(lines.slice(0,5).concat(ink(M,f,L,{seed:4})),LL,2),null);
});
