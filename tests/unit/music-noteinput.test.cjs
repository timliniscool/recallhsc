'use strict';
/* Note input (js/music/editor.js, RecallMusic.noteInput): durations, bar filling, splitting and tying over barlines,
   rests filling gaps, and that earlier notes never change. */
const test=require('node:test');const assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/editor.js');
const NI=M.noteInput;
const fig=(time=[4,4],bars=2)=>M.newFigure({time,bars});
const N=(step,oct=4,alter=0)=>({notes:[{step,oct,alter,tie:false}]});
const ev=(dur,dots,body)=>Object.assign({dur,dots:dots||0},body||N('C'));
// enter at the caret of stave 0 the way the editor does
function enter(f,e,cur={s:0,b:0}){const p=NI.caretTarget(f,cur,false);assert.ok(p,'room for the note');return NI.write(f,p.s,p.b,p.i,e,{})}
const shape=bar=>bar.map(e=>(e.rest?'r':'n')+e.dur+(e.dots?'.'.repeat(e.dots):'')+(e.notes&&e.notes[0].tie?'~':''));

test('dotted crotchet then crotchet stays exactly that',()=>{
  const f=fig();
  assert.ok(enter(f,ev('q',1)).ok);
  assert.ok(enter(f,ev('q',0,N('D'))).ok);
  assert.deepEqual(shape(f.staves[0].bars[0]),['nq.','nq']);
  assert.equal(M.usedTicks(f.staves[0].bars[0]),40);
});

test('quavers are entered as quavers and fill the bar exactly',()=>{
  const f=fig([2,4],2);
  for(let k=0;k<4;k++)assert.ok(enter(f,ev('8')).ok);
  assert.deepEqual(shape(f.staves[0].bars[0]),['n8','n8','n8','n8']);
  assert.equal(NI.appendIndex(f,0,0),-1,'bar 1 is full');
  // the next note goes to bar 2
  const p=NI.caretTarget(f,{s:0,b:0},false);assert.deepEqual([p.b,p.i],[1,0]);
});

test('a note too long for the bar is split and tied over the barline',()=>{
  const f=fig([2,4],2);
  enter(f,ev('q',1));                                   // dotted crotchet: a quaver is left
  const r=enter(f,ev('q',0,N('E')));
  assert.ok(r.ok&&r.split);
  assert.deepEqual(shape(f.staves[0].bars[0]),['nq.','n8~']);
  assert.deepEqual(shape(f.staves[0].bars[1]),['n8']);
  assert.deepEqual([r.last.b,r.last.i],[1,0]);
  assert.equal(f.staves[0].bars[1][0].notes[0].step,'E');
});

test('a rest too long for the bar is split without a tie',()=>{
  const f=fig([3,4],2);enter(f,ev('h'));
  const r=enter(f,ev('h',0,{rest:true}));assert.ok(r.ok);
  assert.deepEqual(shape(f.staves[0].bars[0]),['nh','rq']);assert.deepEqual(shape(f.staves[0].bars[1]),['rq']);
});

test('overflow is refused, with a message, when the next bar already starts with a note or there is none',()=>{
  const f=fig([2,4],2);f.staves[0].bars[1].push(ev('h'));enter(f,ev('q',1));
  const before=JSON.stringify(f);
  const r=NI.write(f,0,0,1,ev('q'),{});
  assert.equal(r.ok,false);assert.match(r.msg,/quaver/);assert.equal(JSON.stringify(f),before,'nothing changed');
  const g=fig([2,4],1);enter(g,ev('q',1));const r2=enter(g,ev('q'));assert.equal(r2.ok,false);assert.match(r2.msg,/last bar/);
  // in edit mode the editor may add a bar instead
  const h=fig([2,4],1);enter(h,ev('q',1));const r3=NI.write(h,0,0,1,ev('q'),{grow:true});assert.ok(r3.ok);assert.equal(h.bars,2);
});

test('earlier notes never change: entering only ever writes at the caret',()=>{
  const f=fig([4,4],1);enter(f,ev('q',1,N('G')));enter(f,ev('8',0,N('A')));
  const first=JSON.stringify(f.staves[0].bars[0].slice(0,2));
  enter(f,ev('h',0,N('B')));
  assert.equal(JSON.stringify(f.staves[0].bars[0].slice(0,2)),first);
  assert.equal(M.usedTicks(f.staves[0].bars[0]),64);
});

test('a note entered on a rest replaces it, and the leftover stays a rest',()=>{
  const f=fig([4,4],1);f.staves[0].bars[0]=[ev('q'),ev('h',0,{rest:true}),ev('q',0,N('E'))];
  const r=NI.write(f,0,0,1,ev('8',0,N('D')),{});assert.ok(r.ok);
  assert.deepEqual(shape(f.staves[0].bars[0]),['nq','n8','rq.','nq']);
  assert.equal(M.usedTicks(f.staves[0].bars[0]),64);
});

test('a full bar ending in rests takes the next note over those rests',()=>{
  const f=fig([3,4],1);f.staves[0].bars[0]=[ev('q'),ev('q',0,{rest:true}),ev('q',0,{rest:true})];
  assert.equal(NI.appendIndex(f,0,0),1);
  assert.ok(enter(f,ev('h',0,N('F'))).ok);assert.deepEqual(shape(f.staves[0].bars[0]),['nq','nh']);
});

test('deleting: the last note goes, a note in the middle becomes a rest (nothing moves)',()=>{
  const f=fig([4,4],1);for(const s of 'CDE')enter(f,ev('q',0,N(s)));
  assert.ok(NI.remove(f,0,0,1).rested);assert.deepEqual(shape(f.staves[0].bars[0]),['nq','rq','nq']);
  assert.ok(NI.remove(f,0,0,2).removed);assert.deepEqual(shape(f.staves[0].bars[0]),['nq','rq']);
  // removing the second half of a tied pair clears the tie
  const g=fig([2,4],2);enter(g,ev('q',1));enter(g,ev('q'));assert.ok(g.staves[0].bars[0][1].notes[0].tie);
  NI.remove(g,0,1,0);assert.equal(g.staves[0].bars[0][1].notes[0].tie,false);
});

test('changing a duration: shorter leaves a rest, longer takes rests or free space, never pushes notes',()=>{
  const f=fig([4,4],1);for(const s of 'CDE')enter(f,ev('q',0,N(s)));
  assert.ok(NI.setDuration(f,0,0,0,{dur:'8',dots:0}).ok);assert.deepEqual(shape(f.staves[0].bars[0]),['n8','r8','nq','nq']);
  assert.ok(NI.setDuration(f,0,0,0,{dur:'q',dots:0}).ok);assert.deepEqual(shape(f.staves[0].bars[0]),['nq','nq','nq']);
  const r=NI.setDuration(f,0,0,0,{dur:'h',dots:0});assert.equal(r.ok,false,'D is in the way');
  assert.ok(NI.setDuration(f,0,0,2,{dur:'h',dots:0}).ok,'the last note can grow into the free end');
  assert.equal(M.usedTicks(f.staves[0].bars[0]),64);
  assert.equal(NI.setDuration(f,0,0,2,{dur:'h',dots:1}).ok,false);
});

test('triplet quavers fill a beat exactly',()=>{
  const f=fig([2,4],1);for(let k=0;k<3;k++)assert.ok(enter(f,ev('8',0,Object.assign(N('C'),{tup:[3,2]}))).ok);
  assert.equal(M.usedTicks(f.staves[0].bars[0]),16);
  enter(f,ev('8'));
  const r=NI.write(f,0,0,4,Object.assign(ev('q'),{tup:[3,2]}),{});
  assert.equal(r.ok,false);assert.match(r.msg,/triplet/);
});

test('semitone spelling follows MuseScore: key notes first, sharps up, flats down',()=>{
  const n=(step,oct,alter=0)=>({step,oct,alter});
  assert.deepEqual(NI.respell(n('C',4),1,0),{step:'C',oct:4,alter:1});
  assert.deepEqual(NI.respell(n('E',4),1,0),{step:'F',oct:4,alter:0});
  assert.deepEqual(NI.respell(n('D',4),-1,0),{step:'D',oct:4,alter:-1});
  assert.deepEqual(NI.respell(n('B',3),1,0),{step:'C',oct:4,alter:0});
  assert.deepEqual(NI.respell(n('F',4),1,1),{step:'F',oct:4,alter:1},'F sharp in G major');
  assert.deepEqual(NI.respell(n('A',4),1,-1),{step:'B',oct:4,alter:-1},'B flat in F major');
});

test('a semibreve in 2/4 runs over two bars tied',()=>{
  const f=fig([2,4],3);enter(f,ev('q'));const r=enter(f,ev('w'));assert.ok(r.ok);
  assert.deepEqual(shape(f.staves[0].bars[0]),['nq','nq~']);assert.deepEqual(shape(f.staves[0].bars[1]),['nh~']);assert.deepEqual(shape(f.staves[0].bars[2]),['nq']);
});
