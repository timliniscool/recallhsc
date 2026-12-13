'use strict';
/* The Maths add-on's selection rules (app/js/maths/select.js). */
const test=require('node:test'),assert=require('node:assert');
const M=require('../../app/js/maths/select.js');
const q=(id,course,topic,sub,level,oos)=>({id,course,topic,subtopic:sub||null,level,oos:!!oos});
const Q=[q('a','mx2','Complex','Roots',3),q('b','mx2','Complex','Arith',4),q('c','mx2','Former syllabus topics',null,4,true),q('d','mx2','Proof',null,2),q('e','mx2','Proof',null,5,true),q('f','adv','Calculus',null,1)];
const P=o=>Object.assign({c:[],t:null,s:[],l:[],n:5},o);
const ids=pick=>Q.filter(x=>M.passes(x,pick)).map(x=>x.id).join('');

test('a chosen topic counts all its own questions, out of syllabus ones too (the Former syllabus topics bug)',()=>{
  assert.strictEqual(ids(P({t:['mx2|Former syllabus topics']})),'c');
  assert.strictEqual(ids(P({t:['mx2|Proof']})),'de');
  // other topics chosen: out-of-syllabus questions elsewhere stay out
  assert.strictEqual(ids(P({t:['mx2|Complex']})),'ab');
});

test('all topics: everything can come up, out of syllabus at half the chance; chosen topics: full chance',()=>{
  assert.strictEqual(ids(P()),'abcdef');
  assert.strictEqual(M.weight(Q[2],P()),.5);assert.strictEqual(M.weight(Q[2],P({t:['mx2|Former syllabus topics']})),1);
  let n=0,oos=0,r=0;const rnd=()=>{r=(r*9301+49297)%233280;return r/233280};
  for(let i=0;i<3000;i++){const d=M.draw(Q.filter(x=>M.passes(x,P())),P(),1,rnd)[0];n++;if(d.oos)oos++}
  assert.ok(oos/n>.1&&oos/n<.28,oos/n); // 2 of 6 at half weight: 1/5 = 0.2
});

test('the topic tree: tri-state topics, subtopics narrow only their own topic, all-of-them is All again',()=>{
  const T=M.tree(Q,P({c:['mx2']}));
  let p=P({c:['mx2']});
  assert.strictEqual(M.topicState(p,'mx2|Complex',T.get('mx2|Complex')),'all');
  p=M.toggleSub(p,T,'mx2|Complex|Roots'); // untick one subtopic of an all-topics pick
  assert.deepStrictEqual([M.topicState(p,'mx2|Complex',T.get('mx2|Complex')),M.subOn(p,'mx2|Complex|Arith'),M.subOn(p,'mx2|Complex|Roots')],['some',true,false]);
  assert.strictEqual(ids(p),'bcde');
  assert.strictEqual(M.topicSummary(p,T),'3 topics, 1 partly');
  p=M.toggleTopic(p,T,'mx2|Complex');assert.strictEqual(p.t,null); // some -> all, and with every topic whole that's All
  p=M.toggleTopic(p,T,'mx2|Proof');p=M.toggleTopic(p,T,'mx2|Complex');
  assert.strictEqual(M.topicSummary(p,T),'Former syllabus topics');assert.strictEqual(ids(p),'c');
});

test('counts leave out their own group; a dropped course takes its topics; old saved picks load',()=>{
  const p=P({t:['mx2|Proof'],l:[2]});
  assert.strictEqual(Q.filter(x=>M.passes(x,p,'l')).length,2); // Level's counts: within the chosen topics
  assert.strictEqual(Q.filter(x=>M.passes(x,p,'t')).length,1); // Topics' counts: within the chosen levels
  assert.deepStrictEqual(M.setCourses(P({t:['adv|Calculus','mx2|Proof']}),['mx2']).t,['mx2|Proof']);
  assert.strictEqual(M.setCourses(P({t:['adv|Calculus']}),['mx2']).t,null);
  assert.deepStrictEqual(M.load({c:['mx1'],t:[],s:['x'],l:[3],n:7}),{c:['mx1'],t:null,s:[],l:[3],n:7});
  assert.strictEqual(M.passes(Q[0],P(),'',id=>id==='a'),false); // ticked off: never again
});

test('Generate: a balanced mix of shapes; a shape the pool lacks gives its slots to the others',()=>{
  const full={mc:99,short:99,multi:99,long:99};
  // the shares are expected counts: n=1 gives multiple choice about a quarter of the time, never always
  let r0=11;const rnd0=()=>{r0=(r0*16807)%2147483647;return r0/2147483647};
  const one={mc:0,short:0,multi:0,long:0};for(let i=0;i<4000;i++){const s=M.slots(1,full,rnd0);for(const k in s)one[k]+=s[k]}
  // a single question: multiple choice a little rarer than its share (x0.75: 16-21%), short and multi-part a bit more
  assert.ok(one.mc/4000>=.16&&one.mc/4000<=.21,'n=1 mc '+one.mc/4000);
  assert.ok(one.short/4000>M.SHARES.short&&one.multi/4000>M.SHARES.multi-.01&&Math.abs(one.long/4000-M.SHARES.long)<.03,'n=1 '+JSON.stringify(one));
  // n=3: mc's whole share is 0 slots, so it only ever comes by chance (expected 0.56)
  let mc3=0,max3=0;for(let i=0;i<4000;i++){const s=M.slots(3,full,rnd0);mc3+=s.mc;max3=Math.max(max3,s.mc)}
  assert.ok(Math.abs(mc3/4000-.5625)<.05&&max3<=1,'n=3 mc '+mc3/4000); // 3 x 25% x 0.75
  // always exactly n, and the whole parts are kept: n=4 always has 1 mc, 1 short, 1 multi
  for(let i=0;i<200;i++){const s=M.slots(4,full,rnd0);assert.strictEqual(s.mc+s.short+s.multi+s.long,4);assert.ok(s.mc>=1&&s.short>=1&&s.multi>=1)}
  let r=7;const rnd=()=>{r=(r*16807)%2147483647;return r/2147483647};
  const big=[];['mc','short','multi','long'].forEach(s=>{for(let i=0;i<400;i++)big.push({id:s+i,shape:s,oos:false})});
  const c={mc:0,short:0,multi:0,long:0};for(let k=0;k<200;k++)for(const q of M.mix(big,P(),20,rnd))c[q.shape]++;
  for(const s in M.SHARES)assert.ok(Math.abs(c[s]/4000-M.SHARES[s])<.02,s+' '+c[s]/4000);
  // no multiple choice and few long ones: still n, no repeats
  const few=big.filter(q=>q.shape!=='mc'&&!(q.shape==='long'&&+q.id.slice(4)>0));
  const d=M.mix(few,P(),10,rnd);
  assert.strictEqual(d.length,10);assert.strictEqual(new Set(d.map(q=>q.id)).size,10);
  assert.ok(!d.some(q=>q.shape==='mc'));assert.ok(d.filter(q=>q.shape==='long').length<=1);
  assert.strictEqual(M.mix(few.slice(0,3),P(),10,rnd).length,3); // fewer than asked: all of them
  // the order is shuffled, not in blocks of a shape
  const o=M.mix(big,P(),40,rnd).map(q=>q.shape).join(',');assert.ok(!/^(mc,){9}/.test(o));
});

test('H3 and Integration Bee are courses on their own: never mixed with the HSC ones, no topics, Bee keeps levels',()=>{
  const X=Q.concat([q('h1','h3','H3',null,null),q('b1','ib','Integration Bee',null,2),q('b2','ib','Integration Bee',null,5)]);
  const ids2=pick=>X.filter(x=>M.passes(x,pick)).map(x=>x.id).join('');
  assert.strictEqual(ids2(P()),'abcdef'); // all courses: the HSC ones only
  assert.strictEqual(ids2(P({c:['h3']})),'h1');
  assert.strictEqual(ids2(P({c:['ib'],l:[5]})),'b2');
  assert.strictEqual(ids2(P({c:['ib'],t:['mx2|Proof']})),'b1b2'); // topics don't apply
  let p=M.setCourses(P({t:['mx2|Proof'],l:[3]}),['ib']);assert.deepStrictEqual([p.t,p.l],[null,[]]);
  p.l=[2];p=M.setCourses(p,['mx2']);assert.deepStrictEqual(p.l,[]);
  assert.deepStrictEqual(M.load({c:['adv','h3']}).c,['h3']);
});
