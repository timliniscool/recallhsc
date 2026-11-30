/* The recall mix: more varied recalls scattered through the essay (seeded, so the same sentence always gets the same
   queue), and far fewer whole-essay recalls once the essay is long. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {E,inputs}=require('../helpers/engine.cjs');
const I=inputs(),SET={delay:2,strict:88,phrase:4,essay:true};
const ctxOf=(text,startG=0)=>{const m=E.parseEssay(text,'essay');return{m,ctx:{SENTS:m.sents,PARAS:m.paras,PSTART:m.pstart,S:{startG,learned:[]},SET}}};
const long=I.essays.find(x=>x.name==='sample');

test('the same sentence always gets the same queue (saved positions stay valid)',()=>{
  const {m,ctx}=ctxOf(long.text);
  for(let g=0;g<m.sents.length;g++)assert.deepEqual(E.buildQueue(ctx,g),E.buildQueue(ctx,g));
});
test('no "again" repeat of the full paragraph; at most two scattered extras per sentence',()=>{
  const {m,ctx}=ctxOf(long.text);
  for(let g=0;g<m.sents.length;g++){const q=E.buildQueue(ctx,g);
    assert.equal(q.filter(t=>t.type==='para'&&t.rep===2).length,0);
    assert.ok(q.filter(t=>t.type==='mix').length<=2)}
});
test('every recall is a real, contiguous stretch of the essay, and "carry on" never shows what it asks for',()=>{
  const {m,ctx}=ctxOf(long.text);const kinds=new Set();
  for(let g=0;g<m.sents.length;g++)for(const t of E.buildQueue(ctx,g)){
    assert.ok(t.a<=t.b&&t.b<=g,'within what has been learnt so far');
    if(t.type!=='build')assert.equal(t.text,E.rangeText(ctx,t.a,t.b));
    if(t.type==='mix'){kinds.add(t.kind);if(t.kind==='cont')assert.ok(!t.text.includes(t.cue)&&t.a>0&&t.cue===m.sents[t.a-1].text)}
  }
  for(const k of ['units','pair','bridge','cont','oldpara'])assert.ok(kinds.has(k),'uses '+k);
});
test('long essays: the whole essay so far only at the end of a paragraph or the middle of a long one',()=>{
  const {m,ctx}=ctxOf(long.text);let n=0;
  for(let g=0;g<m.sents.length;g++){const x=m.sents[g],q=E.buildQueue(ctx,g),ess=q.find(t=>t.type==='essay');if(!ess)continue;n++;
    const words=m.sents.slice(0,g+1).reduce((a,s)=>a+s.wc,0),last=x.s===m.paras[x.p].length-1,plen=m.paras[x.p].length;
    if(words>320)assert.ok(last||(plen>=6&&x.s===Math.floor(plen/2)),'sentence '+g)}
  assert.ok(n>0&&n<=10,'some, but not many: '+n);
});
test('a start point: nothing before it is recalled',()=>{
  const {m,ctx}=ctxOf(long.text,20);
  for(let g=20;g<m.sents.length;g++)for(const t of E.buildQueue(ctx,g))if(t.type!=='para'||t.rep!==1)assert.ok(t.a>=20||t.type==='motif','g'+g+' '+t.type);
});
