/* Scores: reading MusicXML/.mxl/MEI, cutting excerpts, extracting the checkable subset and the self-marked extras,
   and MEI for tapped figures. Uses the vendored Verovio in Node and a synthetic score written for the tests
   (tests/fixtures/modern-synthetic.musicxml), never real music. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/score.js');
const V=require('../helpers/vrv.cjs');
const XML=fs.readFileSync(path.join(__dirname,'..','fixtures','modern-synthetic.musicxml'));
let MEI;const mei=async()=>MEI||(MEI=await V.toMEI(M.readFile(XML,'t.musicxml').text));
const ev=e=>(e.rest?'r':e.notes.map(n=>n.step+(n.alter||'')+n.oct+(n.mt?'~':'')).join('+'))+':'+e.dur+(e.dots?'.':'')+(e.tup?'/'+e.tup.join(':'):'');

test('XML round trip keeps elements, attributes and text',()=>{
  const t=M.parseXML('<?xml version="1.0"?><!DOCTYPE x><a b="1 &amp; 2"><!-- c --><c>x &lt; y</c><d/><e><![CDATA[<raw>]]></e></a>');
  assert.equal(M.serXML(t),'<a b="1 &amp; 2"><c>x &lt; y</c><d/><e>&lt;raw&gt;</e></a>');
});

test('readFile: MusicXML, MEI, compressed .mxl, and refusals',()=>{
  assert.equal(M.readFile(XML,'a.musicxml').fmt,'musicxml');
  assert.equal(M.readFile(Buffer.from('<?xml version="1.0"?><mei xmlns="http://www.music-encoding.org/ns/mei"><music/></mei>')).fmt,'mei');
  // a zip with container.xml pointing at the score
  const container=Buffer.from('<container><rootfiles><rootfile full-path="s/score.xml"/></rootfiles></container>');
  const z=zip([['META-INF/container.xml',container],['s/score.xml',XML]]);
  const r=M.readFile(z,'a.mxl');assert.equal(r.fmt,'musicxml');assert.equal(r.text,XML.toString('utf8'));
  // stored (uncompressed) entries and no container.xml: the first score file is used
  assert.equal(M.readFile(zip([['x.musicxml',XML]],0),'b.mxl').fmt,'musicxml');
  assert.throws(()=>M.readFile(Buffer.from('<score-timewise/>')),/Timewise/);
  assert.throws(()=>M.readFile(Buffer.from('hello'),'x.txt'),/doesn’t look like/);
  assert.throws(()=>M.readFile(Buffer.from('PK not a zip')),/damaged/);
});

test('info: parts, staves and bars of the score',async()=>{
  const inf=M.info(await mei());
  assert.equal(inf.title,'Synthetic test piece');
  assert.deepEqual(inf.parts.map(p=>p.label),['Violin','Cello']);
  assert.equal(inf.measures.length,3);
});

test('extract: tuplets, time changes and microtones in the checkable model; everything else an extra',async()=>{
  const f=M.extract(await mei());
  assert.deepEqual(f.times,[[4,4],[5,8],[4,4]]);assert.equal(f.loose,true);assert.equal(f.bars,3);
  assert.deepEqual(f.staves.map(s=>s.clef),['treble','bass']);
  assert.deepEqual(f.staves[0].bars[0].map(ev),['E5:8/3:2','F5:8/3:2','G5:8/3:2','C5~:q','D5:h']); // grace note left out of the check
  assert.deepEqual(f.staves[0].bars[2].map(ev).slice(0,2),['D5:16/6:4','E5:16/6:4']);
  assert.deepEqual(f.staves[1].bars.map(b=>b.map(ev)),[['C3:h','G3:h'],['r:8','D3:h'],['A2:w']]);
  // the tuplets fill their bars exactly
  assert.equal(M.usedTicks(f.staves[0].bars[0]),64);assert.equal(M.usedTicks(f.staves[0].bars[1]),40);
  // dynamics, hairpin and accent are in the model (soft check)
  assert.equal(f.staves[0].bars[0][0].dyn,'p');assert.equal(f.staves[0].bars[0][4].hp,'<');assert.equal(f.staves[0].bars[1][1].art,'accent');assert.equal(f.staves[1].bars[0][0].dyn,'mf');
  // every event knows its element id (to colour the engraving)
  assert.ok(f.staves.every(s=>s.bars.every(b=>b.every(e=>/^[\w.-]+$/.test(e.id)))));
  const k=f.extras.map(x=>x.k+':'+x.s);
  for(const want of ['tuplet:0','micro:0','grace:0','text:0','slur:0','gliss:1','head:0','artic:0','time:-1'])assert.ok(k.includes(want),want+' in '+k);
  assert.match(f.extras.find(x=>x.k==='gliss').text,/Glissando from C3/);
  assert.match(f.extras.find(x=>x.k==='micro').text,/Quarter-tone sharp on C5/);
  assert.match(f.extras.find(x=>x.k==='grace').text,/B4 before D5/);
  assert.match(f.extras.find(x=>x.k==='text').text,/sul pont/);
  // survives storage
  const n=M.normalise(Object.assign({},f,{src:{fmt:'mei',data:await mei()}}));
  assert.deepEqual(n.times,f.times);assert.equal(n.extras.length,f.extras.length);assert.ok(n.src);assert.equal(n.staves[0].bars[0][3].notes[0].mt,true);
});

test('excerpt: bars and staves cut out, definitions in force at the first bar carried over',async()=>{
  const ex=M.excerpt(await mei(),{from:2,to:3,staves:[2]});
  const f=M.extract(ex);
  assert.equal(f.staves.length,1);assert.equal(f.bars,2);assert.equal(f.staves[0].clef,'bass');
  assert.deepEqual(f.time,[5,8]); // the time change before bar 2 is in force from the start
  assert.deepEqual(f.staves[0].bars.map(b=>b.map(ev)),[['r:8','D3:h'],['A2:w']]);
  assert.ok(!f.extras.some(x=>x.k==='gliss'),'the glissando was in bar 1');
  // the violin alone, bar 1: no cello extras, the bar numbers as printed
  const v=M.extract(M.excerpt(await mei(),{from:1,to:1,staves:[1]}));
  assert.equal(v.staves.length,1);assert.ok(!v.extras.some(x=>x.s>0));assert.match(v.extras.find(x=>x.k==='micro').text,/\(b\. 1\)/);
  // Verovio engraves the excerpt
  const svg=await V.toSVG(ex);assert.match(svg,/class="definition-scale"/);
  assert.throws(()=>M.excerpt(MEI,{from:1,to:1,staves:[9]}),/at least one stave/);
});

test('match: microtonal notes are checked by letter name and octave only',()=>{
  const exp=M.normalise({time:[1,4],bars:1,staves:[{bars:[[{dur:'q',notes:[{step:'C',oct:5,alter:0,mt:true}]}]]}]});
  const got=M.normalise({time:[1,4],bars:1,staves:[{bars:[[{dur:'q',notes:[{step:'C',oct:5,alter:1}]}]]}]});
  assert.equal(M.match(exp,got).pct,100);
  got.staves[0].bars[0][0].notes[0].step='D';assert.equal(M.match(exp,got).counts.pitch,1);
});

test('toMEI: a tapped figure (chords, ties, dynamics, hairpin, time change, clef change) engraves in Verovio',async()=>{
  const n=(step,oct,alter=0,tie=false)=>({step,oct,alter,tie});
  const fig=M.normalise({key:-1,time:[3,4],times:[[3,4],[2,4]],bars:2,group:'brace',staves:[
    {name:'Piano',clef:'treble',bars:[[{dur:'q',notes:[n('F',4),n('A',4)],dyn:'p',hp:'<'},{dur:'8',notes:[n('B',4,-1)]},{dur:'8',notes:[n('C',5,0,true)]},{dur:'q',notes:[n('C',5)],hpEnd:true}],[{dur:'h',rest:true}]]},
    {name:'',clef:'bass',bars:[[{dur:'h',dots:1,notes:[n('F',2)]}],[{dur:'q',notes:[n('C',4)],clef:'treble'},{dur:'q',notes:[n('D',4)]}]]}]});
  const mei=M.toMEI(fig);
  assert.match(mei,/<grpSym symbol="brace"\/>/);assert.match(mei,/<beam>/);assert.match(mei,/tie="i"/);assert.match(mei,/<hairpin form="cres"/);assert.match(mei,/<meterSig count="2" unit="4"\/>/);
  assert.match(mei,/<clef shape="G" line="2"\/>/);
  // round trip: extracting our own MEI gives the same notes back
  const back=M.extract(mei);
  assert.deepEqual(back.staves.map(s=>s.bars.map(b=>b.map(ev))),fig.staves.map(s=>s.bars.map(b=>b.map(ev))));
  assert.equal(back.staves[1].bars[1][0].clef,'treble');assert.equal(back.staves[0].bars[0][0].dyn,'p');
  const svg=await V.toSVG(mei);assert.match(svg,/class="definition-scale"/);
  assert.deepEqual(M.evIds(fig,0,0,1),['e0_0_1']);
});

test('clef changes: carried into the blank copy and used for pitch',()=>{
  const fig=M.normalise({time:[2,4],bars:2,staves:[{clef:'bass',bars:[[{dur:'h',notes:[{step:'C',oct:3}]}],[{dur:'h',notes:[{step:'C',oct:5}],clef:'treble'}]]}]});
  const blank=M.blankOf(fig);
  assert.deepEqual(blank.staves[0].cc,[{b:1,t:0,clef:'treble'}]);
  assert.equal(M.clefAt(blank,0,1,-1),'treble');assert.equal(M.clefAt(blank,0,0,null),'bass');
  const r=M.render(blank,{hint:'a'});assert.equal(r.L.clefMarks.length,1);
});

function zip(entries,method=8){
  const crcT=new Int32Array(256).map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c});
  const crc=b=>{let c=-1;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return(c^-1)>>>0};
  const parts=[],cd=[];let off=0;
  for(const [name,data] of entries){
    const nm=Buffer.from(name),comp=method?zlib.deflateRawSync(data):data,h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(method,8);h.writeUInt32LE(crc(data),14);h.writeUInt32LE(comp.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(nm.length,26);
    parts.push(h,nm,comp);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(crc(data),16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(nm.length,28);c.writeUInt32LE(off,42);
    cd.push(c,nm);off+=30+nm.length+comp.length;
  }
  const cdb=Buffer.concat(cd),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cdb.length,12);e.writeUInt32LE(off,16);
  return Buffer.concat([...parts,cdb,e]);
}
