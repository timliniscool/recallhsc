/* Aural melodies (js/aural/melody.js): every generated melody is valid for its level and settings. Keys, metres and
   ranges are the ones allowed, every bar adds up, the melody starts in the tonic triad and ends on the tonic, the
   intervals follow the rules (no tritones, sevenths or augmented seconds), and the playback timeline matches. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');
const A=require('../../app/js/aural/melody.js');

const SEEDS=120;
const all=[];
for(let lv=1;lv<=5;lv++)for(const mode of ['sing','dict'])for(const clef of ['treble','bass','alto'])
  for(let s=0;s<SEEDS;s++)all.push({lv,mode,clef,m:A.generate({level:lv,mode,clef,seed:s*104729+lv*31+clef.length})});
const notesOf=fig=>fig.staves[0].bars.flat().filter(e=>!e.rest).map(e=>e.notes[0]);
const key=m=>`L${m.level} ${m.mode} ${m.clef} seed ${m.seed}`;

test('every bar adds up to the time signature, with real note values',()=>{
  for(const {m} of all){
    const f=m.fig,bt=M.barTicks(f.time);
    assert.equal(f.bars,m.bars,key(m));
    assert.equal(f.staves.length,1);
    f.staves[0].bars.forEach((bar,b)=>{
      assert.ok(bar.length>0,key(m)+' empty bar '+b);
      assert.equal(M.usedTicks(bar),bt,`${key(m)} bar ${b+1}: ${M.usedTicks(bar)} of ${bt} ticks`);
      for(const e of bar){assert.ok(M.DURS.includes(e.dur),key(m));assert.ok((e.dots|0)<=1,key(m))}
    });
    // the last note is a long tonic, and never a rest
    const last=f.staves[0].bars[f.bars-1].slice(-1)[0];
    assert.ok(!last.rest&&M.ticks(last)>=16,key(m)+' short or missing final note');
  }
});

test('keys, modes and metres are the ones the level allows',()=>{
  for(const {m,lv} of all){
    const L=A.LEVELS[lv];
    assert.equal(m.level,lv,key(m)+' fell back to another level');
    assert.ok(Math.abs(m.key)<=L.keyMax,key(m)+' key '+m.key);
    assert.equal(m.fig.key,m.key);
    if(!L.minor)assert.equal(m.minor,false,key(m));
    assert.ok(L.metres.some(t=>t[0]===m.time[0]&&t[1]===m.time[1]),key(m)+' metre '+m.time);
    assert.deepEqual(m.fig.time,m.time);
    assert.equal(m.bars,m.mode==='dict'?L.dict:L.sing);
    assert.ok(m.tempo>=40&&m.tempo<=160);
    assert.match(m.name,/^[A-G][♯♭]? (major|minor)$/);
  }
  // every level produces major and (from level 2) minor keys, and more than one metre
  for(let lv=1;lv<=5;lv++){
    const ms=all.filter(x=>x.lv===lv).map(x=>x.m);
    assert.ok(new Set(ms.map(m=>m.time.join('/'))).size>=2,'level '+lv+' metres');
    assert.ok(ms.some(m=>!m.minor));if(lv>=2)assert.ok(ms.some(m=>m.minor),'level '+lv+' has minor keys');
  }
});

test('notes stay in the clef’s comfortable range and in the level’s span',()=>{
  for(const {m,lv,clef} of all){
    const w=A.WINDOW[clef],ns=notesOf(m.fig),d=ns.map(M.dn);
    assert.equal(m.fig.staves[0].clef,clef);
    for(const x of d)assert.ok(x>=w[0]&&x<=w[1],`${key(m)}: ${M.pitchName(M.fromDn(x))} outside ${clef}`);
    const amb=Math.max(...m.degrees)-Math.min(...m.degrees),L=A.LEVELS[lv];
    assert.ok(amb<=L.range[1]-L.range[0],key(m)+' span '+amb);
    assert.ok(amb>=Math.min(4,lv+2),key(m)+' too static');
    assert.equal(ns.length,m.degrees.length);
  }
});

test('the melody starts in the tonic triad and ends on the tonic, by step or from the dominant',()=>{
  for(const {m,lv} of all){
    const d=m.degrees,mod=x=>((x%7)+7)%7;
    assert.ok([0,2,4].includes(mod(d[0])),key(m)+' starts on degree '+d[0]);
    if(lv===1)assert.equal(d[0],0);
    assert.equal(mod(d[d.length-1]),0,key(m)+' ends off the tonic');
    const pen=d[d.length-1]-d[d.length-2];
    assert.ok([1,-1].includes(pen)||(lv>=3&&[3,-4].includes(pen)),key(m)+' approach '+pen);
    // the notes really are the key's scale (the leading note raised in minor)
    const km=M.keyMap(m.key);
    notesOf(m.fig).forEach((n,i)=>{
      const raised=m.minor&&mod(d[i])===6;
      assert.equal(n.alter,(km[n.step]||0)+(raised?1:0),`${key(m)} note ${i} ${M.pitchName(n)}`);
    });
  }
});

test('intervals: steps mostly, no tritones, sevenths, augmented seconds or leaps beyond the level',()=>{
  let steps=0,total=0;
  for(const {m,lv} of all){
    const ns=notesOf(m.fig),allowed=Object.keys(A.LEVELS[lv].iv).map(Number);
    for(let i=1;i<ns.length;i++){
      const s=Math.abs(M.midi(ns[i])-M.midi(ns[i-1])),dg=Math.abs(m.degrees[i]-m.degrees[i-1]);
      assert.ok(![6,10,11].includes(s)&&s<=12,`${key(m)}: ${M.pitchName(ns[i-1])}→${M.pitchName(ns[i])}`);
      assert.ok(!(dg===1&&s===3),key(m)+' augmented second');
      assert.ok(allowed.includes(dg),`${key(m)}: leap of ${dg} steps`);
      if(dg<=1)steps++;total++;
    }
  }
  assert.ok(steps/total>.55,'mostly stepwise: '+(steps/total).toFixed(2));
});

test('settings are honoured: key range, major or minor, metre, tempo, clef',()=>{
  for(let s=0;s<60;s++){
    const c=A.generate({level:3,keyMax:0,seed:s});assert.equal(c.key,0);
    const mi=A.generate({level:4,modes:'minor',seed:s});assert.equal(mi.minor,true);
    const ma=A.generate({level:4,modes:'major',seed:s});assert.equal(ma.minor,false);
    const k5=A.generate({level:1,keyMax:5,seed:s});assert.ok(Math.abs(k5.key)<=5);
    const t=A.generate({level:2,tempo:100,seed:s});assert.equal(t.tempo,100);
    const b=A.generate({level:5,clef:'bass',seed:s});assert.equal(b.fig.staves[0].clef,'bass');
  }
  assert.ok(new Set(Array.from({length:80},(_,s)=>A.generate({level:1,keyMax:5,seed:s}).key)).size>5,'wider key range used');
});

test('the same seed gives the same melody; different seeds differ; figures survive normalise()',()=>{
  const a=A.generate({level:3,seed:12345}),b=A.generate({level:3,seed:12345}),c=A.generate({level:3,seed:12346});
  assert.deepEqual(a.fig,b.fig);assert.notDeepEqual(a.fig.staves,c.fig.staves);
  const distinct=new Set(all.map(x=>JSON.stringify(x.m.fig.staves)));
  assert.ok(distinct.size>all.length*.8,'melodies repeat too often: '+distinct.size+' of '+all.length);
  for(const {m} of all.slice(0,200))assert.deepEqual(M.normalise(m.fig),m.fig);
});

test('the playback timeline matches the notation and the tempo',()=>{
  for(const {m} of all.slice(0,400)){
    const tl=A.timeline(m.fig,m.tempo),beats=A.beatsPerBar(m.time);
    assert.equal(tl.beats,beats);
    assert.ok(Math.abs(tl.beat-60/m.tempo)<1e-9,key(m)+' beat length');
    assert.ok(Math.abs(tl.total-m.bars*beats*60/m.tempo)<1e-6,key(m)+' total');
    assert.equal(tl.notes.length,notesOf(m.fig).length);
    tl.notes.forEach((n,i)=>{assert.equal(n.midi,M.midi(notesOf(m.fig)[i]));if(i)assert.ok(n.t>tl.notes[i-1].t)});
  }
  // a short (unfinished) bar still takes its full length; ties join notes
  const f=M.normalise({key:0,time:[4,4],bars:2,staves:[{clef:'treble',bars:[[{dur:'h',notes:[{step:'D',oct:4}]},{dur:'h',notes:[{step:'C',oct:4,tie:true}]}],[{dur:'h',notes:[{step:'C',oct:4}]},{dur:'h',notes:[{step:'D',oct:4}]}]]}]});
  assert.deepEqual(A.timeline(f,60).notes.map(n=>[n.t,n.d,n.midi]),[[0,2,62],[2,4,60],[6,2,62]]);
  const sh=M.normalise({key:0,time:[4,4],bars:2,staves:[{clef:'treble',bars:[[{dur:'h',notes:[{step:'C',oct:4}]}],[{dur:'h',notes:[{step:'D',oct:4}]}]]}]});
  assert.deepEqual(A.timeline(sh,60).notes.map(n=>n.t),[0,4]);
  // an anacrusis isn't padded to a full bar
  const p=M.normalise({key:0,time:[3,4],bars:2,staves:[{clef:'treble',bars:[[{dur:'q',notes:[{step:'G',oct:4}]}],[{dur:'h',dots:1,notes:[{step:'C',oct:5}]}]]}]});
  assert.deepEqual(A.timeline(p,60,{pickup:true}).notes.map(n=>n.t),[0,1]);
  assert.deepEqual(A.timeline(p,60).notes.map(n=>n.t),[0,3]);
});
