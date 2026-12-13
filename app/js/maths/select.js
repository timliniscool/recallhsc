/* RecallHSC · the Maths add-on's selection rules (pure: used by js/maths/maths.js, and by the unit tests).
   A pick is {c, t, s, l, n}:
     c  courses: [] = all, otherwise the chosen ones ('adv', 'mx1', 'mx2')
     t  topics: null = all topics; otherwise the chosen topic keys ('mx2|Complex numbers'); [] = none
     s  subtopic keys ('mx2|Complex numbers|Roots of complex numbers'): a chosen topic with some of its subtopics here
        is narrowed to those; a topic with none here is whole
     l  levels: [] = all, otherwise the chosen ones (1–6)
   Out-of-syllabus questions: with all topics they come up at half the usual chance; a topic or subtopic that's
   chosen always counts all its own questions, out of syllabus or not (so a count never promises what Generate
   can't give). */
(function(root){
'use strict';
const topicKey=q=>q.course+'|'+q.topic,subKey=q=>q.course+'|'+q.topic+'|'+(q.subtopic||'');
const parentOf=sk=>sk.split('|').slice(0,2).join('|');

// does q fit the pick? skip: groups to leave out ('c', 't' (topics and subtopics), 'l'), for a group's own counts
/* courses on their own: H3 and Integration Bee are never mixed with the HSC courses; with one chosen, only its
   questions count, and topics don't apply (levels do, where it has them) */
const ALONE=['h3','ib'];
const alone=pick=>pick.c.length===1&&ALONE.includes(pick.c[0])?pick.c[0]:null;
function passes(q,pick,skip,done){
  skip=skip||'';
  if(done&&done(q.id))return false;
  const a=alone(pick);
  if(a)return q.course===a&&(skip.includes('l')||!pick.l.length||pick.l.includes(q.level));
  if(ALONE.includes(q.course))return false;
  if(!skip.includes('c')&&pick.c.length&&!pick.c.includes(q.course))return false;
  if(!skip.includes('t')&&pick.t){
    const tk=topicKey(q);if(!pick.t.includes(tk))return false;
    const mine=pick.s.filter(k=>parentOf(k)===tk);if(mine.length&&!mine.includes(subKey(q)))return false;
  }
  if(!skip.includes('l')&&pick.l.length&&!pick.l.includes(q.level))return false;
  return true;
}
const weight=(q,pick)=>q.oos&&!pick.t?.5:1;
// n at random from the pool (weighted sampling without replacement); rnd for tests
function draw(pool,pick,n,rnd){
  rnd=rnd||Math.random;
  return pool.map(q=>({q,k:Math.pow(rnd(),1/weight(q,pick))})).sort((a,b)=>b.k-a.k).slice(0,n).map(x=>x.q);
}

/* ---------- a balanced set: shares of each shape (tools/maths-bank.cjs shapeOf) ---------- */
const SHARES={mc:.25,short:.35,multi:.25,long:.15};
/* how many of each shape for n: each shape gets the whole part of its share; the slots left over go at random, a
   shape's chance being its fraction (so the shares are expected counts, not promises: with n=1 a multiple-choice
   question comes up about a quarter of the time, never every time). Each is capped at what the pool has, the rest
   passed on. */
/* a set of 1-3 has multiple choice a little less often: its weight x0.75 (about 19% for one question, not 25%),
   the difference shared by short and multi-part in proportion. Sets of 4 or more use the shares as they are. */
const SMALL_MC=.75;
function weights(n){
  if(n>3)return SHARES;
  const w=Object.assign({},SHARES),cut=w.mc*(1-SMALL_MC),to=w.short+w.multi;
  w.mc-=cut;w.short+=cut*SHARES.short/to;w.multi+=cut*SHARES.multi/to;return w;
}
function slots(n,have,rnd){
  rnd=rnd||Math.random;
  const W=weights(n),keys=Object.keys(SHARES),out={};keys.forEach(k=>out[k]=0);
  let left=Math.min(n,keys.reduce((s,k)=>s+(have[k]||0),0));
  while(left>0){
    const open=keys.filter(k=>out[k]<(have[k]||0));if(!open.length)break;
    const tot=open.reduce((s,k)=>s+W[k],0),want=open.map(k=>({k,x:left*W[k]/tot}));
    let given=0;
    for(const w of want){const g=Math.min(Math.floor(w.x),(have[w.k]||0)-out[w.k]);out[w.k]+=g;given+=g;w.r=w.x-Math.floor(w.x)}
    // the slots left: drawn one at a time, each shape's chance its fraction (and at most one more each)
    let pool=want.filter(w=>w.r>1e-9&&out[w.k]<(have[w.k]||0));
    while(given<left&&pool.length){
      const tot=pool.reduce((s,w)=>s+w.r,0);let x=rnd()*tot,i=0;while(i<pool.length-1&&(x-=pool[i].r)>0)i++;
      out[pool[i].k]++;given++;pool.splice(i,1);
    }
    if(!given)break;left-=given;
  }
  return out;
}
const shapeOf=q=>SHARES[q.shape]!=null?q.shape:'multi';
// n from the pool in the shares above (random within each shape, out of syllabus at half weight), in a shuffled order
function mix(pool,pick,n,rnd){
  rnd=rnd||Math.random;
  const by={};for(const q of pool)(by[shapeOf(q)]=by[shapeOf(q)]||[]).push(q);
  const have={};for(const k in by)have[k]=by[k].length;
  const s=slots(n,have,rnd),out=[];
  for(const k in s)if(s[k])out.push(...draw(by[k],pick,s[k],rnd));
  for(let i=out.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
  return out;
}

/* ---------- the topic tree ---------- */
// every topic key (in the chosen courses) -> its subtopic keys
function tree(Q,pick){
  const m=new Map();
  for(const q of Q){if(pick.c.length&&!pick.c.includes(q.course))continue;if(!alone(pick)&&ALONE.includes(q.course))continue;const tk=topicKey(q);if(!m.has(tk))m.set(tk,new Set());if(q.subtopic)m.get(tk).add(subKey(q))}
  return m;
}
// 'all' | 'some' | 'none' for a topic; true/false for a subtopic
function topicState(pick,tk,subs){
  if(!pick.t)return'all';
  if(!pick.t.includes(tk))return'none';
  const mine=pick.s.filter(k=>parentOf(k)===tk);
  return mine.length&&subs&&mine.length<subs.size?'some':'all';
}
function subOn(pick,sk){const tk=parentOf(sk);if(!pick.t)return true;if(!pick.t.includes(tk))return false;const mine=pick.s.filter(k=>parentOf(k)===tk);return !mine.length||mine.includes(sk)}
// all topics chosen one by one is "all topics" again
function tidy(pick,T){
  if(pick.t&&T.size&&[...T.keys()].every(k=>pick.t.includes(k)&&!pick.s.some(s=>parentOf(s)===k)))pick.t=null;
  if(!pick.t)pick.s=[];
  return pick;
}
const explicit=(pick,T)=>pick.t?pick.t.slice():[...T.keys()];
// a topic's checkbox: from all (or some) to none; from none to all
function toggleTopic(pick,T,tk){
  const st=topicState(pick,tk,T.get(tk));
  pick.t=explicit(pick,T);pick.s=pick.s.filter(k=>parentOf(k)!==tk);
  if(st==='all')pick.t=pick.t.filter(k=>k!==tk);else if(!pick.t.includes(tk))pick.t.push(tk);
  return tidy(pick,T);
}
function toggleSub(pick,T,sk){
  const tk=parentOf(sk),subs=[...(T.get(tk)||[])];
  let on=subs.filter(k=>subOn(pick,k));
  on=on.includes(sk)?on.filter(k=>k!==sk):on.concat(sk);
  pick.t=explicit(pick,T);pick.s=pick.s.filter(k=>parentOf(k)!==tk);
  if(!on.length)pick.t=pick.t.filter(k=>k!==tk);
  else{if(!pick.t.includes(tk))pick.t.push(tk);if(on.length<subs.length)pick.s.push(...on)}
  return tidy(pick,T);
}
// a course chosen or dropped: topics outside the chosen courses go
function setCourses(pick,c){
  const was=alone(pick);
  pick.c=c;
  // into or out of a course on its own: the other filters start again
  if(alone(pick)||was){if(alone(pick)!==was){pick.t=null;pick.s=[];pick.l=[]}return pick}
  if(pick.t&&c.length){pick.t=pick.t.filter(k=>c.includes(k.split('|')[0]));pick.s=pick.s.filter(k=>pick.t.includes(parentOf(k)));if(!pick.t.length)pick.t=null}
  return pick;
}
// the Topics button: "All topics", one topic's name, or "4 topics, 2 partly"
function topicSummary(pick,T){
  if(!pick.t)return'All topics';
  if(!pick.t.length)return'No topics';
  const some=pick.t.filter(k=>topicState(pick,k,T.get(k))==='some').length;
  if(pick.t.length===1)return pick.t[0].split('|')[1]+(some?' (part)':'');
  return pick.t.length+' topics'+(some?`, ${some} partly`:'');
}
// a saved pick from an older version: topics [] meant all
function load(p){
  const ok=p&&typeof p==='object';
  const arr=(v,f)=>Array.isArray(v)?v.filter(f):[];
  const t=ok&&Array.isArray(p.t)&&p.t.length?p.t.filter(x=>typeof x==='string'):null;
  let c=arr(ok&&p.c,x=>typeof x==='string');const a=c.find(x=>ALONE.includes(x));if(a)c=[a];
  return{c,t,s:t?arr(p.s,x=>typeof x==='string'):[],l:arr(ok&&p.l,x=>Number.isInteger(x)),n:ok&&Number.isInteger(p.n)&&p.n>0&&p.n<=50?p.n:1} // the last count chosen; 1 the first time;
}
const api={ALONE,alone,topicKey,subKey,parentOf,passes,weight,draw,mix,slots,SHARES,tree,topicState,subOn,toggleTopic,toggleSub,setCourses,topicSummary,load};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MathsSelect=api;
})(typeof self!=='undefined'?self:this);
