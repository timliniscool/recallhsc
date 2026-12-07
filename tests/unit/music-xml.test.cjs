/* MusicXML import. The scores here are written by hand for the test (scales and made-up phrases), never real music. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/musicxml.js');

const note=(step,oct,dur,type,o={})=>`<note>${o.chord?'<chord/>':''}${o.rest?'<rest/>':`<pitch><step>${step}</step>${o.alter?`<alter>${o.alter}</alter>`:''}<octave>${oct}</octave></pitch>`}<duration>${dur}</duration>${o.tie?'<tie type="start"/>':''}<voice>${o.voice||1}</voice><type>${type}</type>${o.dot?'<dot/>':''}${o.staff?`<staff>${o.staff}</staff>`:''}${o.acc?'<notations><articulations><accent/></articulations></notations>':''}</note>`;
const XML=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
 <work><work-title>Test &amp; scale</work-title></work>
 <part-list>
  <score-part id="P1"><part-name>Violin I</part-name></score-part>
  <score-part id="P2"><part-name>Viola</part-name></score-part>
  <score-part id="P3"><part-name>Piano</part-name></score-part>
 </part-list>
 <part id="P1">
  <measure number="1"><attributes><divisions>2</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
   <direction placement="below"><direction-type><dynamics><mf/></dynamics></direction-type><staff>1</staff></direction>
   ${note('F',4,2,'quarter',{acc:1})}${note('G',4,1,'eighth')}${note('A',4,1,'eighth')}${note('B',4,2,'quarter',{alter:-1,tie:1})}
  </measure>
  <measure number="2">${note('B',4,3,'quarter',{alter:-1,dot:1})}${note('',0,1,'eighth',{rest:1})}${note('C',5,2,'quarter')}<note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><voice>2</voice><type>quarter</type></note></measure>
  <measure number="3"><note><rest measure="yes"/><duration>6</duration><voice>1</voice></note></measure>
 </part>
 <part id="P2">
  <measure number="1"><attributes><divisions>4</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>C</sign><line>3</line></clef></attributes>
   ${note('C',4,8,'half')}${note('E',4,8,'half',{chord:1})}${note('D',4,4,'quarter')}</measure>
  <measure number="2"><forward><duration>4</duration></forward>${note('F',3,8,'half')}</measure>
  <measure number="3">${note('C',4,12,'half',{dot:1})}</measure>
 </part>
 <part id="P3">
  <measure number="1"><attributes><divisions>1</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
   ${note('A',4,3,'half',{dot:1,staff:1})}<backup><duration>3</duration></backup>${note('F',2,3,'half',{dot:1,staff:2,voice:5})}</measure>
  <measure number="2">${note('G',4,3,'half',{dot:1,staff:1})}<backup><duration>3</duration></backup>${note('C',3,3,'half',{dot:1,staff:2,voice:5})}</measure>
  <measure number="3">${note('F',4,3,'half',{dot:1,staff:1})}<backup><duration>3</duration></backup>${note('F',2,3,'half',{dot:1,staff:2,voice:5})}</measure>
 </part>
</score-partwise>`;

test('reads parts, names and bar count',()=>{
  const s=M.readScore(XML);
  assert.equal(s.title,'Test & scale');assert.equal(s.measures,3);
  assert.deepEqual(s.parts.map(p=>[p.id,p.name,p.staves]),[['P1','Violin I',1],['P2','Viola',1],['P3','Piano',2]]);
});
test('converts chosen parts and bars: key, time, clefs, rhythm, chords, ties, rests, dynamics',()=>{
  const f=M.toFigure(M.readScore(XML),{parts:['P1','P2'],from:1,to:2});
  assert.equal(f.key,-1);assert.deepEqual(f.time,[3,4]);assert.equal(f.bars,2);
  assert.deepEqual(f.staves.map(s=>[s.name,s.clef]),[['Violin I','treble'],['Viola','alto']]);
  const v=f.staves[0].bars;
  assert.deepEqual(v[0].map(e=>e.dur+(e.dots?'.':'')),['q','8','8','q']);
  assert.equal(v[0][0].dyn,'mf');assert.equal(v[0][0].art,'accent');
  assert.deepEqual(v[0][3].notes,[{step:'B',alter:-1,oct:4,tie:true}]);
  assert.deepEqual(v[1].map(e=>e.rest?'r':e.notes[0].step),['B','r','C'],'voice 2 dropped');
  assert.equal(v[1][0].dots,1);
  const a=f.staves[1].bars;
  assert.deepEqual(a[0][0].notes.map(n=>n.step+n.oct),['C4','E4'],'chord');
  assert.deepEqual(a[1].map(e=>e.rest?'r'+e.dur:e.notes[0].step+e.dur),['rq','Fh'],'forward becomes a rest');
});
test('a whole-bar rest and a two-stave piano part',()=>{
  const s=M.readScore(XML),f=M.toFigure(s,{parts:['P1','P3'],from:3,to:3});
  assert.equal(f.bars,1);
  assert.deepEqual(f.staves[0].bars[0],[{dur:'h',dots:1,rest:true}]);
  assert.deepEqual(f.staves.slice(1).map(s=>[s.name,s.clef]),[['Piano','treble'],['','bass']]);
  assert.equal(f.staves[2].bars[0][0].notes[0].oct,2,'lower stave keeps its own voice (5)');
  assert.equal(M.groupOf({...f,staves:f.staves.slice(1)}),'brace');
});
test('helpful errors',()=>{
  assert.throws(()=>M.readScore('PK\u0003\u0004…'),/compressed/);
  assert.throws(()=>M.readScore('<score-timewise/>'),/Timewise/);
  assert.throws(()=>M.readScore('<html></html>'),/MusicXML/);
});

test('a clef change inside the chosen bars is kept on the next event (a tenor clef mid-passage)',()=>{
  const x=`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list><part id="P1">
   <measure number="1"><attributes><divisions>1</divisions><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>${note('C',3,1,'quarter')}${note('D',3,1,'quarter')}</measure>
   <measure number="2"><attributes><clef><sign>C</sign><line>4</line></clef></attributes>${note('A',3,1,'quarter')}<attributes><clef><sign>F</sign><line>4</line></clef></attributes>${note('B',2,1,'quarter')}</measure>
   <measure number="3">${note('C',3,2,'half')}</measure></part></score-partwise>`;
  const f=M.toFigure(M.readScore(x));
  assert.equal(f.staves[0].clef,'bass');
  assert.deepEqual(f.staves[0].bars.map(b=>b.map(e=>e.clef||'')),[['',''],['tenor','bass'],['']]);
  assert.equal(M.clefAt(f,0,1,0),'tenor');assert.equal(M.clefAt(f,0,2,0),'bass');
  // starting at bar 2: the tenor clef is the stave's clef, not a change
  const g=M.toFigure(M.readScore(x),{from:2,to:3});assert.equal(g.staves[0].clef,'tenor');assert.equal(g.staves[0].bars[0][1].clef,'bass');
});
