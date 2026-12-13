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
function passes(q,skip=''){
  if(done(q.id))return false;
  if(!skip.includes('c')&&pick.c.length&&!pick.c.includes(q.course))return false;
  if(!skip.includes('t')&&pick.t.length&&!pick.t.includes(topicKey(q)))return false;
  // subtopics narrow only their own topic (other chosen topics stay whole)
  if(!skip.includes('s')&&pick.s.length){const tk=topicKey(q)+'|',mine=pick.s.filter(k=>k.startsWith(tk));if(mine.length&&!mine.includes(subKey(q)))return false}
  if(!skip.includes('l')&&pick.l.length&&!pick.l.includes(q.level))return false;
  if(q.oos&&pick.t.length)return false; // out of syllabus: only with all topics
  return true;
}
const pool=()=>Q.filter(q=>passes(q));
// a random set of n, out-of-syllabus questions at half the chance (weighted sampling without replacement)
function draw(n){
  return pool().map(q=>({q,k:Math.pow(Math.random(),1/(q.oos?.5:1))})).sort((a,b)=>b.k-a.k).slice(0,n).map(x=>x.q);
}

/* ---------- drawing the page ---------- */
/* The picker: Course (a segmented control), Topics (one row that opens a list grouped by course, each topic with its
   subtopics behind a chevron), Level (a segmented strip, several at once), then the Generate bar. Every count is live:
   what that choice would give with the other choices as they are. */
let topicsOpen=false;const expanded=new Set();
// counts by key, each with every filter but its own group's
function counts(group,keyOf){const m=new Map();for(const q of Q){if(!passes(q,group))continue;const k=keyOf(q);if(k!=null)m.set(k,(m.get(k)||0)+1)}return m}
const order=k=>Object.keys(COURSE).indexOf(k);
function pickHtml(){
  const cN=counts('cts',q=>q.course) /* a course's count: whatever topics are chosen in another */,all=[...cN.values()].reduce((s,x)=>s+x,0);
  const seg=(attr,v,label,n,on,title)=>`<button type="button" class="mx-seg${on?' on':''}" ${attr}="${v}" aria-pressed="${on}"${title?` title="${title}"`:''}>${label}${n!=null?` <span class="mx-n">${n}</span>`:''}</button>`;
  const course='<div class="mx-row"><span class="mx-lbl" id="mxLc">Course</span><div class="mx-segs" role="group" aria-labelledby="mxLc">'+
    seg('data-c','','All',all,!pick.c.length)+Object.keys(COURSE).map(c=>seg('data-c',c,c==='adv'?'Advanced':c==='mx1'?'Ext 1':'Ext 2',cN.get(c)||0,pick.c.includes(c))).join('')+'</div></div>';
  // topics, grouped by course (only the chosen course's)
  const inCourse=q=>!pick.c.length||pick.c.includes(q.course);
  const tN=counts('t',topicKey),sN=counts('s',subKey);
  const groups=new Map(),subsOf=new Map();
  for(const q of Q){if(!inCourse(q))continue;const tk=topicKey(q);
    if(!groups.has(q.course))groups.set(q.course,new Map());groups.get(q.course).set(tk,q.topic);
    if(q.subtopic){if(!subsOf.has(tk))subsOf.set(tk,new Map());subsOf.get(tk).set(subKey(q),q.subtopic)}}
  const tsel=pick.t.length,tLabel=tsel?tsel+' selected':'All';
  let panel='';
  if(topicsOpen){
    panel='<div class="mx-panel" id="mxPanel" role="group" aria-label="Topics"><div class="mx-panel-head"><span>Topics</span><span class="mx-panel-acts">'+(tsel||pick.s.length?'<button type="button" class="mx-link" id="mxClear">Clear</button>':'')+'<button type="button" class="btn small primary" id="mxDone">Done</button></span></div><div class="mx-panel-list">';
    for(const c of [...groups.keys()].sort((a,b)=>order(a)-order(b))){
      if(groups.size>1||!pick.c.length)panel+=`<div class="mx-ch">${esc(COURSE[c]||c)}</div>`;
      for(const[tk,name]of groups.get(c)){
        const on=pick.t.includes(tk),subs=subsOf.get(tk),open=expanded.has(tk);
        panel+=`<div class="mx-trow"><label><input type="checkbox" data-t="${esc(tk)}"${on?' checked':''}> <span>${esc(name)}</span></label><span class="mx-n">${tN.get(tk)||0}</span>`+
          (subs?`<button type="button" class="mx-exp" data-x="${esc(tk)}" aria-expanded="${open}" aria-label="Subtopics of ${esc(name)}">${open?'▴':'▾'}</button>`:'<span class="mx-exp-pad"></span>')+'</div>';
        if(subs&&open)for(const[sk,sname]of subs)panel+=`<div class="mx-trow mx-sub"><label><input type="checkbox" data-s="${esc(sk)}"${pick.s.includes(sk)?' checked':''}> <span>${esc(sname)}</span></label><span class="mx-n">${sN.get(sk)||0}</span><span class="mx-exp-pad"></span></div>`;
      }
    }
    panel+='</div></div>';
  }
  const topics=`<div class="mx-row mx-trow-top"><span class="mx-lbl">Topics</span><button type="button" class="mx-drop" id="mxTopics" aria-expanded="${topicsOpen}">${tLabel}${pick.s.length?` · ${pick.s.length} subtopic${pick.s.length===1?'':'s'}`:''} <span aria-hidden="true">▾</span></button></div>`+panel;
  const lN=counts('l',q=>q.level);
  const levels='<div class="mx-row"><span class="mx-lbl" id="mxLl">Level</span><div class="mx-segs mx-lv" role="group" aria-labelledby="mxLl">'+
    seg('data-l','','All',null,!pick.l.length)+[1,2,3,4,5,6].map(l=>seg('data-l',l,String(l),null,pick.l.includes(l),`Level ${l}: ${lN.get(l)||0} question${lN.get(l)===1?'':'s'}`)).join('')+
    `</div><span class="mx-lvn">${pick.l.length?pick.l.map(l=>`L${l} ${lN.get(l)||0}`).join(' · '):'1 routine … 6 competition'}</span></div>`;
  const n=pool().length;
  const gen=`<div class="mx-gen"><div class="mx-step" role="group" aria-label="How many questions"><button type="button" class="mx-pm" id="mxMinus" aria-label="Fewer">−</button><output id="mxN" aria-live="polite">${pick.n}</output><button type="button" class="mx-pm" id="mxPlus" aria-label="More">+</button></div><span>questions</span>`+
    `<button type="button" class="btn primary" id="mxGo"${n?'':' disabled'}>Generate</button><span class="mx-left" role="status">${n} available`+
    (pick.t.length?'':' <button type="button" class="mx-info" aria-label="About out-of-syllabus questions" title="With all topics, questions from outside the current syllabus can come up too, at half the usual chance.">i</button>')+'</span></div>';
  return '<div class="mx-pick">'+course+topics+levels+'</div>'+gen;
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
  const redraw=()=>{savePick();const y=scrollY;render();scrollTo(0,y)};
  // course: one at a time (or all); topics and subtopics outside it are dropped
  if(t.dataset.c!=null){pick.c=t.dataset.c?[t.dataset.c]:[];pick.t=pick.t.filter(k=>!pick.c.length||pick.c.includes(k.split('|')[0]));pick.s=pick.s.filter(k=>pick.t.includes(k.split('|').slice(0,2).join('|')));redraw();return}
  // level: several at once, All clears
  if(t.dataset.l!=null){if(!t.dataset.l)pick.l=[];else{const v=+t.dataset.l,i=pick.l.indexOf(v);if(i<0)pick.l.push(v);else pick.l.splice(i,1)}redraw();return}
  if(t.id==='mxTopics'){topicsOpen=!topicsOpen;redraw();if(topicsOpen){const p=$('mxPanel');if(p){const f=p.querySelector('input');if(f)f.focus()}}return}
  if(t.id==='mxDone'){topicsOpen=false;redraw();const b=$('mxTopics');if(b)b.focus();return}
  if(t.id==='mxClear'){pick.t=[];pick.s=[];redraw();return}
  if(t.dataset.x){if(expanded.has(t.dataset.x))expanded.delete(t.dataset.x);else expanded.add(t.dataset.x);redraw();const b=root.querySelector(`[data-x="${CSS.escape(t.dataset.x)}"]`);if(b)b.focus();return}
  if(t.id==='mxMinus'||t.id==='mxPlus'){pick.n=Math.max(1,Math.min(50,pick.n+(t.id==='mxPlus'?1:-1)));savePick();$('mxN').textContent=pick.n;return}
  if(t.id==='mxGo'){const n=pick.n;set=draw(n);topicsOpen=false;render();
    const f=root.querySelector('.mx-q');if(f)f.scrollIntoView({block:'start',behavior:'smooth'});
    if(self.announce)announce(set.length+' questions generated.');return}
  const card=t.closest('.mx-q');if(!card)return;const id=card.dataset.id;
  if(t.classList.contains('mx-done')){setMark(id,1,!done(id));card.classList.toggle('done',done(id));t.setAttribute('aria-pressed',String(done(id)));t.textContent=done(id)?'Ticked off':'Tick off';refreshTabs()}
  if(t.classList.contains('mx-flag')){setMark(id,2,!flagged(id));card.classList.toggle('flag',flagged(id));t.setAttribute('aria-pressed',String(flagged(id)));t.textContent=flagged(id)?'Flagged':'Flag';refreshTabs()}
}
// the topic list's checkboxes: a subtopic chosen chooses its topic; a topic unticked drops its subtopics
function onChange(e){
  const i=e.target;if(i.type!=='checkbox')return;
  const tk=i.dataset.t||(i.dataset.s||'').split('|').slice(0,2).join('|'),key=i.dataset.t?'t':'s',v=i.dataset.t||i.dataset.s;
  const k=pick[key].indexOf(v);if(i.checked&&k<0)pick[key].push(v);else if(!i.checked&&k>=0)pick[key].splice(k,1);
  if(key==='s'&&i.checked&&!pick.t.includes(tk))pick.t.push(tk);
  if(key==='t'&&!i.checked)pick.s=pick.s.filter(s=>!s.startsWith(tk+'|'));
  savePick();
  // keep the list where it is: only the counts and the summary change
  const list=root.querySelector('.mx-panel-list'),st=list?list.scrollTop:0,y=scrollY,id=key==='t'?`[data-t="${CSS.escape(v)}"]`:`[data-s="${CSS.escape(v)}"]`;
  render();const l2=root.querySelector('.mx-panel-list');if(l2)l2.scrollTop=st;scrollTo(0,y);const f=root.querySelector(id);if(f)f.focus();
}
// counts in the tabs (the cards stay where they are until the page is drawn again)
function refreshTabs(){
  const n={flag:Q.filter(q=>flagged(q.id)).length,done:Q.filter(q=>done(q.id)).length};
  root.querySelectorAll('.mx-tab').forEach(b=>{if(b.dataset.tab==='flag')b.textContent='Flagged ('+n.flag+')';if(b.dataset.tab==='done')b.textContent='Ticked off ('+n.done+')'});
}

self.MathsApp={
  show(el){
    root=el;if(!root._mx){root._mx=1;root.addEventListener('click',onClick);root.addEventListener('change',onChange);
      root.addEventListener('keydown',e=>{if(e.key==='Escape'&&topicsOpen){topicsOpen=false;render();const b=$('mxTopics');if(b)b.focus()}})}
    if(Q){render();return}
    bank().then(render).catch(e=>{root.innerHTML='<p class="mx-empty">'+esc(e.message||'Couldn’t load the questions.')+'</p>'});
  },
  // tests and future banks
  _draw:draw,_pool:()=>pool(),get questions(){return Q},MACROS
};
})();
