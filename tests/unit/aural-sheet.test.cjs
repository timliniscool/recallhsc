'use strict';
/* The Aural answer sheet (js/aural/sheet.js): every library item's blank sheet, drawn at iPad widths; the reading of
   writing on it; marking that never marks the given notes; the bar-by-bar explanations; locked given notes in the
   tap editor's note logic. */
const test=require('node:test'),assert=require('node:assert');
const {sheetInk,M,A,S}=require('../helpers/sheet-ink.cjs');
require('../../app/js/music/editor.js');
const LIB=require('../../app/js/aural/library.json');
const planOf=x=>{const r=A.libFigure(x);return S.plan(x,r.fig,{pickup:r.pickup})};

test('every item: exactly blank.bars bars, given items matched to the melody, a perfect answer scores 100',()=>{
  const mism=[];
  for(const x of LIB.items){
    const P=planOf(x);
    assert.equal(P.bars,x.blank.bars,x.id);
    assert.equal(P.pickup,!!x.blank.pickup,x.id);
    assert.equal(!P.time,x.blank.time==null,x.id);
    assert.equal(P.fig.staves[0].clef,x.blank.clef,x.id);
    if(P.mismatch)mism.push(x.id);
    for(const it of P.items[0].flat())if(it.k!=='gap')assert.ok(it.i>=0,`${x.id}: printed ${it.k} not in the melody`);
    assert.equal(S.mark(P,M.clone(P.fig)).pct,100,x.id);
    // nothing given is ever marked
    for(const k of Object.keys(P.given))if(P.given[k]==='all')assert.ok(!(k in S.mark(P,M.clone(P.fig)).marks),x.id+' '+k);
  }
  // the one sheet of a different version of its excerpt: its printed bars are left empty rather than contradict the recording
  assert.deepEqual(mism,['tchaikovskydanishtheme','brahms49erlaubemir']);
});

test('the drawn sheet at iPad widths: 14 px a staff space or more, bars of 22 staff spaces or more, never wider than the page',()=>{
  for(const w of [754,806,1166])for(const x of LIB.items){
    const d=S.draw(planOf(x),{width:w});
    assert.ok(d.sp>=14,`${x.id} ${w}: sp ${d.sp}`);
    assert.ok(d.L.W*d.sp<=w+.5,`${x.id} ${w}: ${d.L.W*d.sp}`);
    for(const sy of d.L.systems)for(const b of sy.bars)assert.ok(b.x1-b.x0>=21.9,`${x.id} ${w}: bar ${b.b} ${b.x1-b.x0}`);
    assert.equal(d.L.systems.reduce((a,sy)=>a+sy.bars.length,0),x.blank.bars);
  }
  // portrait iPad (820 wide): two bars a line; landscape (1180): three
  const two=LIB.items.filter(x=>{const d=S.draw(planOf(x),{width:806});return d.L.systems.slice(1,-1).every(sy=>sy.bars.length>=2)}).length;
  assert.ok(two>=200,`two bars a line on ${two}`);
  const three=LIB.items.filter(x=>{const d=S.draw(planOf(x),{width:1166});return d.L.systems.slice(1,-1).every(sy=>sy.bars.length>=3)}).length;
  assert.ok(three>=180,`three bars a line on ${three}`);
});

test('given rhythm, upbeat heads and gaps: the plan of Dvořák 8 and Anitra’s Dance',()=>{
  const d8=planOf(LIB.items.find(x=>x.id==='dvorak8mov3'));
  assert.deepEqual(d8.items[0][0].map(it=>it.k),['head','gap']); // "D5" then the rest of the upbeat to write
  assert.deepEqual(d8.items[0][11].map(it=>it.k),['gap','rhy','rhy']);
  assert.equal(d8.label(0),'upbeat');assert.equal(d8.label(1),'1');
  const g=planOf(LIB.items.find(x=>x.id==='grieganitra'));
  assert.deepEqual(g.items[0][1].map(it=>it.k),['head','gap']);
  assert.equal(Object.values(g.given).filter(v=>v==='all').length,45); // E, bars 9-16 (with their rest)
  const pf=S.prefill(g);
  assert.equal(pf.staves[0].bars[1][0].lock,'pitch');assert.ok(pf.staves[0].bars[1][0].nov);
});

test('writing on the sheet is read back with the printed notes put in place (rule reader)',()=>{
  for(const id of ['humperdinckprelude','beethoven3mov4','grieganitra']){
    const P=planOf(LIB.items.find(x=>x.id===id)),sh=S.draw(P,{width:806}),g={width:806,breaks:sh.breaks,barW:sh.barW,sp:sh.sp};
    const {strokes,W,D}=sheetInk(P,g),hv=S.headValues(strokes,P,D),rest=strokes.filter((_,i)=>!hv.used.has(i));
    const got=S.merge(P,D,M.readInk(rest,D.L,W,{hint:'a',barTicks:(s,b)=>S.writtenTicks(P,W,s,b)}),hv);
    assert.ok(S.mark(P,got).pct>=90,id);
    // the printed notes are in the reading as printed, locked
    for(const k of Object.keys(P.given))if(P.given[k]==='all'){const [s,b]=k.split(':').map(Number);assert.ok(got.staves[s].bars[b].some(e=>e.lock==='all'),id+' '+k)}
  }
});

test('the bar-by-bar explanation names the note, what it is and what was written',()=>{
  const P=planOf(LIB.items.find(x=>x.id==='humperdinckprelude')),got=M.clone(P.fig);
  got.staves[0].bars[2][1].notes[0].step='A';got.staves[0].bars[3][0].dur='h';
  const res=S.mark(P,got),why=S.explain(P,got,res).map(x=>x.text);
  assert.deepEqual(why.slice(0,1),['Bar 3: the 2nd note is G, you wrote A']);
  assert.match(why[1],/^Bar 4: the first note is a crotchet, you wrote a minim/);
  // the printed C in bar 1 is never marked, even when the answer leaves it out
  const g2=M.clone(P.fig);g2.staves[0].bars[0].shift();
  assert.ok(!('0:0:0' in S.mark(P,g2).marks));
});

test('locked (printed) rests and notes: not written over, not removed',()=>{
  const NI=M.noteInput,f=M.normalise({key:0,time:[4,4],bars:1,staves:[{clef:'treble',bars:[[{dur:'h',rest:true},{dur:'q',rest:true,lock:'all'}]]}]});
  assert.equal(NI.roomAt(f,0,0,0).room,32); // the printed rest isn't room to write in
  assert.equal(NI.remove(f,0,0,1).ok,false);
  const g=M.normalise({key:0,time:[4,4],bars:1,staves:[{clef:'treble',bars:[[{dur:'q',notes:[{step:'C',oct:5}],lock:'all'}]]}]});
  assert.equal(NI.remove(g,0,0,0).ok,false);
});

test('what else the teacher prints: C / cut C, repeats and endings, key and clef changes from the melody, printed values',()=>{
  const svg=id=>S.draw(planOf(LIB.items.find(x=>x.id===id)),{width:806}).svg;
  assert.ok(LIB.items.filter(x=>x.blank.time==='4/4'||x.blank.time==='2/2').every(x=>'timeSym' in x.blank),'every 4/4 and 2/2 sheet says how its time is printed');
  assert.match(svg('bizetromahorns'),/&#xE08A;/);assert.doesNotMatch(svg('bizetromahorns'),/&#xE084;/); // C, not 4/4
  // Carmen: 1 sharp from bar 21, after a double bar
  const dr=planOf(LIB.items.find(x=>x.id==='bizetcarmen1dragons'));
  assert.equal(M.keyAt(dr.fig,19),-2);assert.equal(M.keyAt(dr.fig,20),1);assert.equal(dr.barlines[19].end,'double');
  // La ci darem: treble from bar 8 on, and each line's clef follows it
  const la=S.draw(planOf(LIB.items.find(x=>x.id==='mozartlacidarem')),{width:806});
  for(const sy of la.L.systems)assert.equal(M.clefAt(la.D,0,sy.bars[0].b,-1),sy.bars[0].b>=8?'treble':'bass');
  // op. 17: the sheet starts in bass clef, so the melody's change to bass isn't drawn again
  assert.equal(S.display(planOf(LIB.items.find(x=>x.id==='beethovenop17'))).D.staves[0].cc,undefined);
  // printed rhythm keeps its printed value; repeats and 1st/2nd-time brackets
  const d8=S.display(planOf(LIB.items.find(x=>x.id==='dvorak8mov3'))).D.staves[0].bars[11].filter(e=>e.rhy);
  assert.deepEqual(d8.map(e=>[e.showDur,e.showDots]),[['32',1],['64',0]]);
  const tw=planOf(LIB.items.find(x=>x.id==='tchaikovskyswandansenap'));
  assert.equal(tw.barlines[1].start,'repeat');assert.equal(tw.voltas.length,2);
});
