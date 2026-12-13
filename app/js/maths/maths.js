/* RecallHSC · the Maths add-on's page (loaded by js/maths/addon.js when the Maths view first opens).
   Pick courses, topics, subtopics and levels (empty = all; every choice shows how many questions are left for it),
   then generate a set at random. Each question can be ticked off (never shown again) or flagged (kept under Flagged).
   Ticks and flags live in SET.mq as {question id: [state, time]} (1 ticked, 2 flagged, 3 both, 0 cleared) and sync
   with the other preferences (merged question by question, js/sync/conflict.js mergeMarks).
   Out-of-syllabus questions come up only when all topics are chosen, at half the usual chance.
   The banks (maths/banks.json and the files it lists) all share one schema: {id, course, topic, subtopic, level,
   marks, source, ref, oos, body}, the body being HTML with LaTeX maths in it, typeset here by KaTeX. Categories are
   data only: a question that moves topic keeps its id, so its tick or flag stays with it. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KX='js/vendor/katex-0.16.11/';
const COURSE={adv:'Advanced',mx1:'Extension 1',mx2:'Extension 2'};
const PICK='essayRecall2.mathsPick';
const MACROS={'\\ut':'\\underset{\\sim}{#1}','\\vect':'\\underset{\\sim}{#1}','\\undertilde':'\\underset{\\sim}{#1}','\\ihat':'\\underset{\\sim}{i}','\\jhat':'\\underset{\\sim}{j}','\\khat':'\\underset{\\sim}{k}',
  '\\cis':'\\operatorname{cis}','\\Arg':'\\operatorname{Arg}','\\Re':'\\operatorname{Re}','\\Im':'\\operatorname{Im}','\\nCr':'\\binom{#1}{#2}','\\abs':'\\left|#1\\right|',
  '\\vecc':'\\overrightarrow{#1}','\\vectwo':'\\begin{pmatrix}#1\\\\#2\\end{pmatrix}','\\vecthree':'\\begin{pmatrix}#1\\\\#2\\\\#3\\end{pmatrix}',
  '\\R':'\\mathbb{R}','\\Q':'\\mathbb{Q}','\\SI':'#1\\,\\mathrm{#2}','\\si':'\\mathrm{#1}','\\num':'#1','\\degree':'^\\circ','\\ang':'#1^\\circ'};

let Q=null,byId=new Map(),loading=null,root=null,tab='pick',set=[];
let pick=(()=>{try{const p=JSON.parse(localStorage.getItem(PICK));if(p&&typeof p==='object')return{c:p.c||[],t:p.t||[],s:p.s||[],l:p.l||[],n:p.n||5}}catch(_){}return{c:[],t:[],s:[],l:[],n:5}})();
const savePick=()=>{try{localStorage.setItem(PICK,JSON.stringify(pick))}catch(_){}};

function bank(){
  return loading||(loading=Promise.all([
    lazyStyle(KX+'katex.min.css'),
    lazyScript([KX+'katex.min.js',KX+'auto-render.min.js']),
    self.__mathsBanks?Promise.resolve(self.__mathsBanks): // tests: a small made-up bank
    fetch('maths/banks.json').then(r=>{if(!r.ok)throw new Error('The question bank isn’t available yet.');return r.json()})
      .then(m=>Promise.all(m.banks.map(b=>fetch('maths/'+b.file).then(r=>r.json()))))
  ]).then(([,,banks])=>{Q=[];for(const b of banks)for(const q of b.questions)if(!byId.has(q.id)){byId.set(q.id,q);Q.push(q)}return Q})
    .catch(e=>{loading=null;throw e}));
}

/* ---------- ticks and flags ---------- */
const mark=id=>{const v=SET.mq&&SET.mq[id];return v?v[0]:0};
const done=id=>!!(mark(id)&1),flagged=id=>!!(mark(id)&2);
function setMark(id,bit,v){
  if(!SET.mq)SET.mq={};
  const m=v?mark(id)|bit:mark(id)&~bit;
  SET.mq[id]=[m,Date.now()];saveSettings();
}

/* ---------- the selection ---------- */
const topicKey=q=>q.course+'|'+q.topic,subKey=q=>q.course+'|'+q.topic+'|'+(q.subtopic||'');
// does q pass every group's filter except the one named (so a group's counts show what choosing it would give)
function passes(q,skip){
  if(done(q.id))return false;
  if(skip!=='c'&&pick.c.length&&!pick.c.includes(q.course))return false;
  if(skip!=='t'&&pick.t.length&&!pick.t.includes(topicKey(q)))return false;
  if(skip!=='s'&&pick.s.length&&!pick.s.includes(subKey(q)))return false;
  if(skip!=='l'&&pick.l.length&&!pick.l.includes(q.level))return false;
  if(q.oos&&pick.t.length)return false; // out of syllabus: only with all topics
  return true;
}
const pool=()=>Q.filter(q=>passes(q));
// a random set of n, out-of-syllabus questions at half the chance (weighted sampling without replacement)
function draw(n){
  return pool().map(q=>({q,k:Math.pow(Math.random(),1/(q.oos?.5:1))})).sort((a,b)=>b.k-a.k).slice(0,n).map(x=>x.q);
}

/* ---------- drawing the page ---------- */
function chips(group,opts,label){
  if(!opts.length)return'';
  const all=!pick[group].length;
  return `<fieldset class="mx-group"><legend>${label}</legend><div class="mx-chips">`+
    `<button type="button" class="mx-chip${all?' on':''}" data-g="${group}" data-all="1" aria-pressed="${all}">All</button>`+
    opts.map(o=>{const sel=pick[group].includes(o.v);return `<button type="button" class="mx-chip${sel?' on':''}" data-g="${group}" data-v="${esc(o.v)}" aria-pressed="${sel}"${o.n||sel?'':' disabled'}>${esc(o.l)} <span class="mx-n">${o.n}</span></button>`}).join('')+
    '</div></fieldset>';
}
function optionsFor(group,keyOf,labelOf,order){
  const m=new Map();
  for(const q of Q){const k=keyOf(q);if(k==null)continue;if(!m.has(k))m.set(k,{v:k,l:labelOf(q),n:0,o:order?order(q):0});if(passes(q,group))m.get(k).n++}
  return [...m.values()];
}
function pickHtml(){
  const courses=optionsFor('c',q=>q.course,q=>COURSE[q.course]||q.course).sort((a,b)=>Object.keys(COURSE).indexOf(a.v)-Object.keys(COURSE).indexOf(b.v));
  const inCourse=q=>!pick.c.length||pick.c.includes(q.course);
  const multi=pick.c.length!==1;
  const topics=optionsFor('t',q=>inCourse(q)?topicKey(q):null,q=>(multi?(COURSE[q.course]||q.course)+': ':'')+q.topic);
  const inTopic=q=>inCourse(q)&&pick.t.includes(topicKey(q)); // subtopics only once a topic is chosen
  const subs=optionsFor('s',q=>inTopic(q)&&q.subtopic?subKey(q):null,q=>q.subtopic);
  const levels=optionsFor('l',q=>q.level==null?null:q.level,q=>'Level '+q.level).sort((a,b)=>a.v-b.v); // (a few have no level: only with All)
  const n=pool().length;
  return '<div class="mx-pick">'+chips('c',courses,'Course')+chips('t',topics,'Topic')+(subs.length?chips('s',subs,'Subtopic'):'')+chips('l',levels,'Level')+
    `<div class="mx-gen"><label for="mxN">Generate</label><input id="mxN" type="number" min="1" max="50" value="${pick.n}" inputmode="numeric"><span>questions</span>`+
    `<button type="button" class="btn primary" id="mxGo"${n?'':' disabled'}>Generate</button><span class="mx-left" role="status">${n} question${n===1?'':'s'} to choose from${pick.t.length?'':' (out-of-syllabus ones less often)'}</span></div></div>`;
}
function qHtml(q,i){
  const src=q.source?`<span class="mx-src">(${esc(q.source)}${q.ref?' '+esc(q.ref):''})</span>`:'';
  return `<article class="mx-q${done(q.id)?' done':''}${flagged(q.id)?' flag':''}" data-id="${q.id}"><header><h3>Question ${i+1}</h3>${q.oos?'<span class="mx-oos" title="Outside the current syllabus">Out of syllabus</span>':''}`+
    '</header>'+ // (marks aren't shown: most questions don't have them; the bank keeps them)
    `<div class="mx-body">${q.body}</div><footer>${src}<span class="mx-acts">`+
    `<button type="button" class="btn small mx-done" aria-pressed="${done(q.id)}">${done(q.id)?'Ticked off':'Tick off'}</button>`+
    `<button type="button" class="btn small mx-flag" aria-pressed="${flagged(q.id)}">${flagged(q.id)?'Flagged':'Flag'}</button></span></footer></article>`;
}
function listHtml(list,empty){return list.length?'<div class="mx-list">'+list.map(qHtml).join('')+'</div>':`<p class="mx-empty">${empty}</p>`}
function render(){
  if(!root||!Q)return;
  const fl=Q.filter(q=>flagged(q.id)),dn=Q.filter(q=>done(q.id));
  const tabs=[['pick','Practice'],['flag','Flagged ('+fl.length+')'],['done','Ticked off ('+dn.length+')']];
  root.innerHTML='<header class="mx-head"><h2>Maths questions</h2><div class="mx-tabs" role="tablist">'+tabs.map(([k,l])=>`<button type="button" role="tab" class="mx-tab${tab===k?' on':''}" data-tab="${k}" aria-selected="${tab===k}">${l}</button>`).join('')+'</div></header>'+
    (tab==='pick'?pickHtml()+listHtml(set,'Choose what you want above, then Generate.'):tab==='flag'?listHtml(fl,'Nothing flagged yet. Flag a question to keep it here.'):listHtml(dn,'Nothing ticked off yet.'));
  typeset(root);
}
function typeset(el){
  if(!self.renderMathInElement)return;
  try{renderMathInElement(el,{delimiters:[{left:'\\[',right:'\\]',display:true},{left:'$',right:'$',display:false}],macros:Object.assign({},MACROS),throwOnError:false,strict:'ignore',ignoredClasses:['mx-pick']})}catch(_){}
}

function onClick(e){
  const t=e.target.closest('button');if(!t||!root.contains(t))return;
  if(t.dataset.tab){tab=t.dataset.tab;render();return}
  if(t.dataset.g){const g=t.dataset.g;
    if(t.dataset.all)pick[g]=[];
    else{const v=g==='l'?+t.dataset.v:t.dataset.v,i=pick[g].indexOf(v);if(i<0)pick[g].push(v);else pick[g].splice(i,1)}
    // choices that no longer fit the courses/topics above are dropped
    if(g==='c'){pick.t=pick.t.filter(k=>!pick.c.length||pick.c.includes(k.split('|')[0]));pick.s=pick.s.filter(k=>pick.t.length?pick.t.includes(k.split('|').slice(0,2).join('|')):!pick.c.length||pick.c.includes(k.split('|')[0]))}
    if(g==='t')pick.s=pick.s.filter(k=>!pick.t.length||pick.t.includes(k.split('|').slice(0,2).join('|')));
    savePick();const y=scrollY;render();scrollTo(0,y);return}
  if(t.id==='mxGo'){const n=Math.max(1,Math.min(50,parseInt($('mxN').value,10)||5));pick.n=n;savePick();set=draw(n);render();
    const f=root.querySelector('.mx-q');if(f)f.scrollIntoView({block:'start',behavior:'smooth'});
    if(self.announce)announce(set.length+' questions generated.');return}
  const card=t.closest('.mx-q');if(!card)return;const id=card.dataset.id;
  if(t.classList.contains('mx-done')){setMark(id,1,!done(id));card.classList.toggle('done',done(id));t.setAttribute('aria-pressed',String(done(id)));t.textContent=done(id)?'Ticked off':'Tick off';refreshTabs()}
  if(t.classList.contains('mx-flag')){setMark(id,2,!flagged(id));card.classList.toggle('flag',flagged(id));t.setAttribute('aria-pressed',String(flagged(id)));t.textContent=flagged(id)?'Flagged':'Flag';refreshTabs()}
}
// counts in the tabs (the cards stay where they are until the page is drawn again)
function refreshTabs(){
  const n={flag:Q.filter(q=>flagged(q.id)).length,done:Q.filter(q=>done(q.id)).length};
  root.querySelectorAll('.mx-tab').forEach(b=>{if(b.dataset.tab==='flag')b.textContent='Flagged ('+n.flag+')';if(b.dataset.tab==='done')b.textContent='Ticked off ('+n.done+')'});
}

self.MathsApp={
  show(el){
    root=el;if(!root._mx){root._mx=1;root.addEventListener('click',onClick)}
    if(Q){render();return}
    bank().then(render).catch(e=>{root.innerHTML='<p class="mx-empty">'+esc(e.message||'Couldn’t load the questions.')+'</p>'});
  },
  // tests and future banks
  _draw:draw,_pool:()=>pool(),get questions(){return Q},MACROS
};
})();
