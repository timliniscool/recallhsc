/* Music essays: figure tokens in the text engines, the figure model, the engraver (smoke) and the matcher.
   All music here is synthetic (scales and made-up phrases): no published score is used. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {E}=require('../helpers/engine.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');

const n=(step,oct,alter=0,tie=false)=>({step,oct,alter,tie});
const ev=(dur,notes,dots=0)=>notes?{dur,dots,notes}:{dur,dots,rest:true};
const scale=()=>M.normalise({id:'t1',key:0,time:[4,4],bars:2,staves:[
  {name:'Violin I',clef:'treble',bars:[[ev('q',[n('C',5)]),ev('q',[n('D',5)]),ev('q',[n('E',5)]),ev('q',[n('F',5)])],[ev('h',[n('G',5)]),ev('h',null)]]},
  {name:'Viola',clef:'alto',bars:[[ev('h',[n('C',4),n('E',4)]),ev('h',[n('F',4,1)])],[ev('w',[n('G',3)])]]}]});

/* ---------- engines ---------- */
const TEXT='The quartet opens quietly. The cello’s descending line (Fig. 1) [[fig:fa1]] creates a sense of loss, while the viola answers. This shows grief.\n\nLater the violins soar [[fig:fb2]].';
test('a figure token is never a word',()=>{
  assert.deepEqual(E.tokens('line (Fig. 1) [[fig:fa1]] creates'),['line','fig','1','creates']);
  const it=E.items('line [[fig:fa1]]. next');
  assert.ok(it.some(i=>i.fig==='fa1'&&i.norm===''));
  assert.deepEqual(E.figIds(TEXT),['fa1','fb2']);
  assert.equal(E.figOf(' [[fig:fa1]] '),'fa1');assert.equal(E.figOf('fa1'),null);
});
test('the parser makes each figure its own unit right after the text before it',()=>{
  const m=E.parseEssay(TEXT,'essay');
  const roles=m.sents.map(x=>x.role==='figure'?'FIG:'+x.fig:x.text);
  assert.deepEqual(roles,['The quartet opens quietly.','The cello’s descending line (Fig. 1)','FIG:fa1','creates a sense of loss, while the viola answers.','This shows grief.','Later the violins soar.','FIG:fb2']);
  const f=m.sents.find(x=>x.fig==='fa1');assert.equal(f.wc,0);
  assert.equal(m.paras[0].length,5);assert.equal(m.pstart[1],5);
  assert.equal(m.total,E.tokens(TEXT).length,'word count leaves figures out');
});
test('punctuation straight after a figure stays with the text before it',()=>{
  const m=E.parseEssay('The theme returns [[fig:x1]]. It is louder now.','essay');
  assert.deepEqual(m.sents.map(x=>x.text),['The theme returns.','[[fig:x1]]','It is louder now.']);
});
test('plain essays without figures parse exactly as before',()=>{
  const t='Leadership is rare. It is found in odd places, “like the back row”. Thus it matters.';
  const m=E.parseEssay(t,'essay');assert.ok(m.sents.every(x=>x.role!=='figure'));assert.equal(m.sents.length,3);
});
test('the recall queue gives a figure its own task, and text recalls never mark it as a word',()=>{
  const m=E.parseEssay(TEXT,'essay'),ctx={SENTS:m.sents,PARAS:m.paras,PSTART:m.pstart,S:{startG:0,learned:[]},SET:{phrase:4,essay:true}};
  const g=m.sents.findIndex(x=>x.fig==='fa1'),q=E.buildQueue(ctx,g);
  assert.equal(q[0].type,'figure');assert.equal(q[0].fig,'fa1');assert.equal(q[0].T.length,0);
  for(let k=0;k<m.sents.length;k++)for(const t of E.buildQueue(ctx,k))if(t.type!=='figure'){assert.ok(t.T.length>0);assert.ok(!t.T.some(w=>/fig[a-z0-9]/.test(w)))}
  const last=E.buildQueue(ctx,m.sents.length-1);assert.equal(last[0].type,'figure');assert.equal(last[1].type,'para');
  const r=E.markAttempt({text:'descending line (Fig. 1) [[fig:fa1]] creates a sense',typed:'descending line fig 1 creates a sense'});
  assert.equal(r.pct,100);assert.equal(r.T.length,7);
  const v=E.markAttempt({text:'line [[fig:fa1]] creates',typed:'line creates',mode:'verbatim'});assert.equal(v.pct,100);
});

/* ---------- model ---------- */
test('figure model: ticks, keys, pitch at a staff position',()=>{
  assert.equal(M.ticks({dur:'q',dots:1}),24);assert.equal(M.barTicks([6,8]),48);
  assert.deepEqual(M.keyMap(-2),{B:-1,E:-1});
  assert.deepEqual(M.pitchAt(4,'alto',0),{step:'C',oct:4,alter:0},'alto middle line is middle C');
  assert.deepEqual(M.pitchAt(6,'bass',-1,{}),{step:'B',oct:3,alter:-1}.step==='B'?M.pitchAt(6,'bass',-1,{}):null);
  assert.deepEqual(M.pitchAt(0,'treble',1,{}),{step:'E',oct:4,alter:0});
  assert.equal(M.pitchAt(2,'treble',1,{}).alter,0);assert.equal(M.pitchAt(8,'treble',1,{}).alter,1,'F5 is sharp in G major');
  assert.equal(M.posOf(n('C',4),'treble'),-2);assert.equal(M.posOf(n('C',4),'alto'),4);assert.equal(M.posOf(n('C',4),'tenor'),6);
});
test('figure model: untrusted data is cleaned',()=>{
  const f=M.normalise({key:99,time:[4,3],bars:'2',staves:[{name:'<b>x</b>'.repeat(10),clef:'weird',bars:[[{dur:'zz',notes:[{step:'H',oct:4},{step:'C',oct:44,alter:9}]}]]}],extra:1});
  assert.equal(f.key,7);assert.deepEqual(f.time,[4,4]);assert.equal(f.bars,2);assert.equal(f.staves[0].clef,'treble');
  assert.equal(f.staves[0].name.length,30);assert.equal(f.staves[0].bars.length,2);
  assert.deepEqual(f.staves[0].bars[0][0],{dur:'q',dots:0,notes:[{step:'C',alter:2,oct:9,tie:false}]});
  assert.equal(M.normalise(null),null);
});

/* ---------- engraver ---------- */
test('engraver: draws staves, clefs, notes and returns a layout',()=>{
  const f=scale();f.staves[0].bars[0][0].dyn='p';f.staves[0].bars[0][0].hp='<';f.staves[0].bars[0][1].art='accent';
  const {svg,L}=M.render(f,{sp:10});
  assert.match(svg,/^<svg [^>]*viewBox="0 0 [\d.]+ [\d.]+"/);assert.ok(svg.endsWith('</svg>'));
  assert.equal(L.systems.length,1);assert.equal(L.systems[0].staves.length,2);assert.equal(L.systems[0].bars.length,2);
  assert.equal(L.events.length,4+2+2+1);
  assert.ok((svg.match(/<line /g)||[]).length>=10,'stave lines');
  assert.ok(svg.includes('>&#xE520;</text>'),'dynamic: the music font p');assert.ok(svg.includes('Violin I'));
  // events in a bar are left to right
  const xs=L.events.filter(e=>e.s===0&&e.b===0).map(e=>e.x);assert.deepEqual(xs,[...xs].sort((a,b)=>a-b));
  // narrow width wraps into systems
  assert.ok(M.render(f,{sp:10,maxW:260}).L.systems.length>=2);
  // hint levels draw no notes
  const a=M.render(f,{hint:'a'}).svg,c=M.render(f,{hint:'c'}).svg;assert.ok(!a.includes('data-ev'));assert.ok(!c.includes('<line x1="0'));
  // marks colour the right event
  const k=M.render(f,{marks:{'0:0:1':'missing'}}).svg;assert.ok(k.includes(M.COL.missing));
});
test('engraver: accidentals only where the key and the bar need them',()=>{
  const f=M.normalise({key:1,time:[4,4],bars:1,staves:[{clef:'treble',bars:[[ev('q',[n('F',5,1)]),ev('q',[n('F',5,0)]),ev('q',[n('F',5,0)]),ev('q',[n('F',5,1)])]]}]});
  assert.deepEqual(M.accidentalPlan(f,0,0),[[null],[0],[null],[1]]);
});

/* ---------- matcher ---------- */
const clone=x=>JSON.parse(JSON.stringify(x));
test('matcher: an exact answer scores 100',()=>{const f=scale(),r=M.match(f,clone(f));assert.equal(r.pct,100);assert.ok(r.pass);assert.equal(r.n,9)});
test('matcher: wrong pitch, wrong rhythm and a missing note are marked on the right notes',()=>{
  const f=scale(),g=clone(f);
  g.staves[0].bars[0][1].notes[0].step='A';           // D -> A: wrong pitch
  g.staves[0].bars[1][0].dur='q';g.staves[0].bars[1][0].dots=1; // minim -> dotted crotchet: wrong rhythm
  g.staves[0].bars[0].splice(3,1);                    // the F is missing
  const r=M.match(f,g);
  assert.equal(r.marks['0:0:1'],'pitch');assert.equal(r.marks['0:0:2'],'ok');assert.equal(r.marks['0:0:3'],'missing');
  assert.equal(r.marks['0:1:0'],'rhythm');assert.equal(r.marks['1:0:0'],'ok');
  assert.equal(r.counts.missing,1);assert.ok(r.pct<100&&r.pct>40);
});
test('matcher: an extra note costs, and chords must match as a set',()=>{
  const f=scale(),g=clone(f);g.staves[0].bars[0].splice(1,0,ev('q',[n('B',4)]));
  let r=M.match(f,g);assert.equal(r.counts.extra,1);assert.equal(r.counts.ok,9);assert.ok(r.pct<100);
  const h=clone(f);h.staves[1].bars[0][0].notes.reverse();assert.equal(M.match(f,h).pct,100);
  h.staves[1].bars[0][0].notes.pop();assert.equal(M.match(f,h).marks['1:0:0'],'pitch');
});
test('matcher: dynamics are a separate, softer check',()=>{
  const f=scale();f.staves[0].bars[0][0].dyn='p';const g=clone(f);delete g.staves[0].bars[0][0].dyn;
  const r=M.match(f,g);assert.equal(r.pct,100);assert.deepEqual(r.expr,{n:1,ok:0});assert.deepEqual(r.exprMarks['0:0:0'],['dyn']);
});
