/* The dictation library (js/aural/library.json) and its text notation (js/aural/notation.js): every excerpt parses into
   a valid figure whose bars add up, has its recording and a source, the order is the one fixed shuffle for everyone,
   and the notation reads accidentals the way printed music does. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const M=require('../../app/js/music/figure.js');
const A=require('../../app/js/aural/notation.js');require('../../app/js/aural/melody.js');
const LIB=JSON.parse(fs.readFileSync(path.join(__dirname,'..','..','app','js','aural','library.json'),'utf8'));
const AUDIO=path.join(__dirname,'..','..','app','audio','dictation');

test('the notation: key signature, accidentals through the bar and ties, rests, triplets, changes',()=>{
  const r=A.parseMusic('F4q F#4q F4q Fn4q | F4h~ F4q B4q | 3(C5e D5e E5e) rq rh | R | [3/4] Bb4q. re rq',{key:1,time:'4/4'});
  assert.deepEqual(r.errors,[]);
  const ev=r.fig.staves[0].bars.map(b=>b.map(e=>e.rest?'r'+e.dur:e.notes[0].step+e.notes[0].alter+e.notes[0].oct+e.dur+(e.tup?'/3':'')));
  assert.deepEqual(ev[0],['F14q','F14q','F14q','F04q']);    // G major: F is F#; a natural lasts to the end of the bar
  assert.deepEqual(ev[1],['F14h','F14q','B04q']);
  assert.equal(r.fig.times[4].join('/'),'3/4');
  assert.deepEqual(ev[2],['C05q/3','D05q/3','E05q/3','rq','rh'].map(x=>x.replace('q/3','8/3')));
  assert.equal(r.fig.staves[0].bars[3][0].dur,'w');
  assert.equal(A.parseMusic('C4q D4q E4q F4q | G4w',{}).errors.length,0);
  assert.match(A.parseMusic('C4q D4q E4q F4q G4q | C4w',{}).errors[0],/5 beats/);
  assert.match(A.parseMusic('C4q Z9q',{}).errors[0],/can't read/);
  // an anacrusis and a tie into the next bar keep the accidental
  const p=A.parseMusic('G4q | C#5h.~ | C5q D5q E5q',{time:'3/4'});
  assert.equal(p.pickup,true);
  assert.deepEqual(p.fig.staves[0].bars[2].map(e=>e.notes[0].alter),[1,0,0]);
});

test('every excerpt parses into a valid figure: bars add up, real note values, at least one note',()=>{
  assert.ok(LIB.items.length>=200,'library size '+LIB.items.length);
  for(const e of LIB.items){
    const r=A.libFigure(e);
    assert.deepEqual(r.errors,[],e.id);
    const f=r.fig;
    assert.ok(f.bars>=1&&f.bars<=64,e.id);
    assert.deepEqual(M.normalise(f),f,e.id+' survives normalise');
    f.staves.forEach((st,s)=>st.bars.forEach((bar,b)=>{
      const full=M.barTicksAt(f,b),used=M.usedTicks(bar);
      assert.ok(used<=full+.01,`${e.id} bar ${b+1}: too long`);
      if(b>0&&b<f.bars-1&&!(f.staves.length>1&&!bar.length))assert.ok(Math.abs(used-full)<.01,`${e.id} stave ${s+1} bar ${b+1}: ${used}/${full}`);
    }));
    assert.ok(f.staves.some(st=>st.bars.some(b=>b.some(x=>!x.rest))),e.id+' has notes');
    assert.equal(f.key,e.key);assert.deepEqual(f.time,A.parseTime(e.time));
  }
});

test('every excerpt has its recording, a source line, a topic and a year',()=>{
  const topics=new Set(LIB.topics);
  for(const e of LIB.items){
    assert.ok(fs.existsSync(path.join(AUDIO,e.id+'.mp3')),e.id+' audio');
    assert.ok(e.title&&e.composer,e.id+' source');
    assert.ok(topics.has(e.topic),e.id+' topic');
    assert.ok(e.year===11||e.year===12,e.id+' year');
    assert.ok(e.bpm>=40&&e.bpm<=200,e.id+' bpm');
    assert.ok(e.given>=0,e.id);
  }
  // no recording without an excerpt
  const ids=new Set(LIB.items.map(e=>e.id));
  for(const f of fs.readdirSync(AUDIO))assert.ok(ids.has(f.replace(/\.mp3$/,'')),'stray audio '+f);
  assert.equal(ids.size,LIB.items.length,'duplicate ids');
  // both years are well represented
  assert.ok(LIB.items.filter(e=>e.year===11).length>50&&LIB.items.filter(e=>e.year===12).length>50);
});

test('one fixed order for everyone: numbered 1…N, shuffled once with the recorded seed',()=>{
  LIB.items.forEach((e,i)=>assert.equal(e.n,i+1));
  // re-run the shuffle from the seed on the alphabetical list: it gives exactly the stored order
  const sorted=LIB.items.map(e=>e.id).sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:1);
  let s=LIB.seed>>>0;const rnd=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
  for(let i=sorted.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[sorted[i],sorted[j]]=[sorted[j],sorted[i]]}
  assert.deepEqual(LIB.items.map(e=>e.id),sorted);
  // and it is not just the alphabetical order
  assert.notDeepEqual(sorted,LIB.items.map(e=>e.id).sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:1));
  // a fingerprint of the order, so a change to it is a deliberate decision (progress lines up between students)
  assert.equal(crypto.createHash('sha256').update(LIB.items.map(e=>e.id).join(',')).digest('hex').slice(0,12),FINGERPRINT);
});
const FINGERPRINT='dfee74c45595';

test('the service worker lets the excerpt recordings straight through, caches the piano, and precaches nothing of the add-on but its hook',()=>{
  const vm=require('vm'),SRC=fs.readFileSync(path.join(__dirname,'..','..','app','sw.js'),'utf8');
  const handlers={};
  const self={registration:{scope:'https://example.org/recallhsc/'},addEventListener:(t,f)=>{handlers[t]=f},clients:{claim:async()=>{}},skipWaiting(){}};
  vm.runInNewContext(SRC,{self,caches:{open:async()=>({match:async()=>null,put:async()=>{}}),keys:async()=>[]},URL,Request:function(u){this.url=u},fetch:async()=>{throw new Error('offline')},Response:function(){},console});
  const handled=u=>{let r=false;handlers.fetch({request:{method:'GET',url:u,mode:'no-cors'},respondWith(){r=true}});return r};
  assert.equal(handled('https://example.org/recallhsc/audio/dictation/bizetcarmen2garde.mp3'),false);
  assert.equal(handled('https://example.org/recallhsc/audio/piano/C4.mp3'),true);
  assert.equal(handled('https://example.org/recallhsc/js/vendor/smplr/smplr-1.2.0.mjs'),true);
  assert.equal(handled('https://example.org/recallhsc/music/'),false,'the old music site has its own worker');
  const pre=SRC.match(/const PRECACHE=\[[\s\S]*?\];/)[0];
  assert.ok(!/js\/aural\/|css\/(music|aural)\.css|js\/music\/(?!addon\.js)/.test(pre),'the add-on loads on demand: only its hook is precached');

  assert.ok(!/audio\/dictation\/[a-z]/i.test(SRC.match(/const PRECACHE=\[[\s\S]*?\];/)[0]),'no recording is precached');
});
