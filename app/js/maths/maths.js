/* RecallHSC · the Maths add-on's page (loaded by js/maths/addon.js when the Maths view first opens).
   Three dropdowns (Course, Topics, Level), then "− 5 + Generate": a set drawn at random from what's chosen. The rules
   of the selection (what counts, the topic tree, out-of-syllabus questions) are in js/maths/select.js. Each question
   can be ticked off (never drawn again) or flagged (kept under Flagged). Ticks and flags live in SET.mq as
   {question id: [state, time]} (1 ticked, 2 flagged, 3 both, 0 cleared) and sync with the other preferences (merged
   question by question, js/sync/conflict.js mergeMarks). The choice of courses, topics and levels is remembered.
   The banks (maths/banks.json and the files it lists) share one schema: {id, course, topic, subtopic, level, marks,
   source, ref, oos, body}, the body being HTML with LaTeX maths in it, typeset here by KaTeX. Categories are data
   only: a question that moves topic keeps its id, so its tick or flag stays with it.
   The questions are set like an exam paper: the text in KaTeX's own serif (so words and maths match), hanging
   labels for parts, the source in a quiet line underneath. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const M=self.MathsSelect;
const KX='js/vendor/katex-0.16.11/';
const COURSE={adv:'Advanced',mx1:'Extension 1',mx2:'Extension 2',h3:'H3',ib:'Integration Bee'},SHORT={adv:'Adv',mx1:'Ext 1',mx2:'Ext 2'};
const HSC=['adv','mx1','mx2'];
// what each level means, per course, from the banks' own lists (maths/banks.json)
const LEVELS={};
const PICK='essayRecall2.mathsPick';
const MACROS={'\\ut':'\\underset{\\sim}{#1}','\\vect':'\\underset{\\sim}{#1}','\\undertilde':'\\underset{\\sim}{#1}','\\ihat':'\\underset{\\sim}{i}','\\jhat':'\\underset{\\sim}{j}','\\khat':'\\underset{\\sim}{k}',
  '\\cis':'\\operatorname{cis}','\\Arg':'\\operatorname{Arg}','\\Re':'\\operatorname{Re}','\\Im':'\\operatorname{Im}','\\nCr':'\\binom{#1}{#2}','\\abs':'\\left|#1\\right|',
  '\\vecc':'\\overrightarrow{#1}','\\vectwo':'\\begin{pmatrix}#1\\\\#2\\end{pmatrix}','\\vecthree':'\\begin{pmatrix}#1\\\\#2\\\\#3\\end{pmatrix}',
  '\\R':'\\mathbb{R}','\\Q':'\\mathbb{Q}','\\SI':'#1\\,\\mathrm{#2}','\\si':'\\mathrm{#1}','\\num':'#1','\\degree':'^\\circ','\\ang':'#1^\\circ'};
const ICON={pen:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13.5 3.5l3 3L7 16l-4 1 1-4z"/></svg>',tick:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>',flag:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17.5V3.5M5 4h9l-2 3.5 2 3.5H5"/></svg>'};

let Q=null,byId=new Map(),loading=null,root=null,tab='pick',set=[];
let pick=M.load((()=>{try{return JSON.parse(localStorage.getItem(PICK))}catch(_){return null}})());
const savePick=()=>{try{localStorage.setItem(PICK,JSON.stringify(pick))}catch(_){}};
let open=null,query='';const expanded=new Set(); // the dropdown open ('c', 't', 'l'), the topic search, topics opened

function bank(){
  return loading||(loading=Promise.all([
    lazyStyle(KX+'katex.min.css'),
    lazyScript([KX+'katex.min.js',KX+'auto-render.min.js']),
    self.__mathsBanks?Promise.resolve(self.__mathsBanks): // tests: a small made-up bank
    fetch('maths/banks.json').then(r=>{if(!r.ok)throw new Error('The question bank isn’t available yet.');return r.json()})
      .then(m=>Promise.all(m.banks.map(b=>fetch('maths/'+b.file).then(r=>r.json()).then(x=>Object.assign({levels:b.levels},x)))))
  ]).then(([,,banks])=>{Q=[];for(const b of banks){if(b.levels&&b.course)LEVELS[b.course]=b.levels;for(const q of b.questions)if(!byId.has(q.id)){byId.set(q.id,q);Q.push(q)}}return Q})
    .catch(e=>{loading=null;throw e}));
}

/* ---------- ticks and flags ---------- */
const mark=id=>{const v=SET.mq&&SET.mq[id];return v?v[0]:0};
const done=id=>!!(mark(id)&1),flagged=id=>!!(mark(id)&2);
function setMark(id,bit,v){
  if(!SET.mq)SET.mq={};
  SET.mq[id]=[v?mark(id)|bit:mark(id)&~bit,Date.now()];saveSettings();
}

/* ---------- the selection ---------- */
const passes=(q,skip)=>M.passes(q,pick,skip,done);
const pool=()=>Q.filter(q=>passes(q));
const draw=n=>M.mix(pool(),pick,n); // a balanced mix of shapes (select.js)
function counts(skip,keyOf){const m=new Map();for(const q of Q){if(!passes(q,skip))continue;const k=keyOf(q);if(k!=null)m.set(k,(m.get(k)||0)+1)}return m}
const allCourses=()=>HSC.filter(c=>Q.some(q=>q.course===c));
const aloneCourses=()=>M.ALONE.filter(c=>Q.some(q=>q.course===c));
// the level text for what's chosen: that course's, else the first HSC course's
function levelText(){const a=M.alone(pick);return(a?LEVELS[a]:LEVELS[pick.c[0]]||LEVELS.adv||LEVELS.mx1||LEVELS.mx2)||{}}

/* ---------- the dropdowns ---------- */
function courseLabel(){if(!pick.c.length)return'All HSC courses';if(pick.c.length===1)return COURSE[pick.c[0]]||pick.c[0];return pick.c.map(c=>SHORT[c]||c).join(' + ')}
function levelLabel(){if(!pick.l.length)return'All levels';const l=pick.l.slice().sort();return(l.length===1?'Level ':'Levels ')+l.join(', ')}
const row=(attr,v,label,n,on,sub)=>`<label class="mx-opt${sub?' mx-sub':''}"><input type="checkbox" ${attr}="${esc(v)}"${on?' checked':''}><span class="mx-opt-l">${label}</span><span class="mx-n">${n}</span></label>`;
function popover(kind,title,body,foot){
  return `<div class="mx-pop${kind==='t'?' mx-pop-t':''}" id="mxPop" role="dialog" aria-label="${title}">`+
    `<div class="mx-pop-head"><span>${title}</span></div><div class="mx-pop-body">${body}</div>`+
    `<div class="mx-pop-foot">${foot||''}<button type="button" class="btn small primary" id="mxDone">Done</button></div></div>`;
}
function coursePop(){
  const n=counts('ct',q=>q.course);
  const a=M.alone(pick),own=c=>Q.filter(q=>q.course===c&&!done(q.id)).length;
  const al=aloneCourses();
  return popover('c','Course',allCourses().map(c=>row('data-cc',c,esc(COURSE[c]),a?'':n.get(c)||0,!a&&(!pick.c.length||pick.c.includes(c)))).join('')+
    (al.length?'<div class="mx-ch">On their own</div>'+al.map(c=>row('data-cx',c,esc(COURSE[c]),own(c),a===c)).join('')+'<p class="mx-note">Not mixed with the HSC courses.</p>':''));
}
function levelPop(){
  const n=counts('l',q=>q.level);
  const L=levelText();
  return popover('l','Level',[1,2,3,4,5,6].map(l=>row('data-ll',l,`Level ${l}${L[l]?`<span class="mx-desc">${esc(L[l])}</span>`:''}`,n.get(l)||0,!pick.l.length||pick.l.includes(l))).join(''),
    '<button type="button" class="mx-link" id="mxLAll"'+(pick.l.length?'':' disabled')+'>All levels</button>');
}
function topicPop(){
  const T=M.tree(Q,pick),n=counts('t',M.topicKey),ns=counts('t',M.subKey),names=new Map();
  for(const q of Q)if(T.has(M.topicKey(q))){names.set(M.topicKey(q),q.topic);if(q.subtopic)names.set(M.subKey(q),q.subtopic)}
  const byCourse=new Map();for(const tk of T.keys()){const c=tk.split('|')[0];if(!byCourse.has(c))byCourse.set(c,[]);byCourse.get(c).push(tk)}
  const ql=query.trim().toLowerCase(),hit=s=>!ql||s.toLowerCase().includes(ql);
  let body=`<div class="mx-search"><input type="search" id="mxSearch" placeholder="Search topics" aria-label="Search topics" value="${esc(query)}" autocomplete="off"></div><div class="mx-tree" role="group" aria-label="Topics">`,any=false;
  for(const c of Object.keys(COURSE)){
    const tks=byCourse.get(c);if(!tks)continue;let part='';
    for(const tk of tks){
      const subs=[...T.get(tk)],tHit=hit(names.get(tk)),sHits=subs.filter(s=>hit(names.get(s)));
      if(!tHit&&!sHits.length)continue;
      const st=M.topicState(pick,tk,T.get(tk)),show=ql?(tHit?subs:sHits):expanded.has(tk)?subs:[];
      part+=`<div class="mx-trow"><label class="mx-opt"><input type="checkbox" data-tt="${esc(tk)}"${st==='all'?' checked':''}${st==='some'?' data-mixed="1"':''}><span class="mx-opt-l">${esc(names.get(tk))}</span><span class="mx-n">${n.get(tk)||0}</span></label>`+
        (subs.length?`<button type="button" class="mx-exp" data-x="${esc(tk)}" aria-expanded="${!!show.length}" aria-label="Subtopics of ${esc(names.get(tk))}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></button>`:'<span class="mx-exp"></span>')+'</div>';
      for(const s of show)part+=row('data-ss',s,esc(names.get(s)),ns.get(s)||0,M.subOn(pick,s),true);
      any=true;
    }
    if(part)body+=(byCourse.size>1?`<div class="mx-ch">${esc(COURSE[c])}</div>`:'')+part;
  }
  body+=(any?'':'<p class="mx-none">No topics match.</p>')+'</div>';
  return popover('t','Topics',body,'<button type="button" class="mx-link" id="mxAll">Select all</button><button type="button" class="mx-link" id="mxClr">Clear</button>');
}
function pickHtml(){
  const T=M.tree(Q,pick),n=pool().length;
  const a=M.alone(pick),off={t:!!a,l:a&&!Q.some(q=>q.course===a&&q.level)};
  const dd=(k,label)=>`<div class="mx-dd"><button type="button" class="mx-ddb${!off[k]&&pick[k==='t'?'t':k]&&(k==='t'?pick.t:pick[k].length)?' set':''}" id="mxB${k}" aria-haspopup="dialog" aria-expanded="${open===k}"${off[k]?' disabled':''}><span>${esc(label)}</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></button>`+
    (open===k?(k==='c'?coursePop():k==='t'?topicPop():levelPop()):'')+'</div>';
  return '<div class="mx-pick">'+dd('c',courseLabel())+dd('t',off.t?'No topics':M.topicSummary(pick,T))+dd('l',off.l?'No levels':levelLabel())+'</div>'+
    `<div class="mx-gen"><div class="mx-step" role="group" aria-label="How many questions"><button type="button" class="mx-pm" id="mxMinus" aria-label="Fewer"${pick.n<=1?' disabled':''}>−</button><output id="mxN" aria-live="polite">${pick.n}</output><button type="button" class="mx-pm" id="mxPlus" aria-label="More"${pick.n>=50?' disabled':''}>+</button></div>`+
    `<button type="button" class="btn primary" id="mxGo"${n?'':' disabled'}>Generate</button><span class="mx-left" role="status">${n} available`+
    (pick.t||a?'':' <span class="mx-infow"><button type="button" class="mx-info" id="mxInfo" aria-expanded="'+tip+'" aria-controls="mxTip" aria-label="About out-of-syllabus questions">i</button>'+
      '<span class="mx-tip" id="mxTip" role="note"'+(tip?'':' hidden')+'>With all topics, out-of-syllabus questions can come up too, at half the usual chance. Choose their topic to get them every time.</span></span>')+'</span>'+
    '<span class="mx-keys" aria-hidden="true"><kbd>G</kbd> generate · <kbd>J</kbd><kbd>K</kbd> move · <kbd>T</kbd> tick · <kbd>F</kbd> flag</span></div>';
}

/* ---------- the questions ---------- */
function sourceLine(q){
  const s=q.source?(q.source==='HSC'?'HSC '+q.ref:q.source+(q.ref?', '+q.ref:'')):'';
  return (s?esc(s.replace(/\\(?=[#&%_$])/g,'')):'')+(/^https:\/\//.test(q.url||'')?(s?' · ':'')+`<a class="mx-paper" href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">the paper</a>`:'');
}
// where the question sits, from the bank's own labels (so moving a question updates it)
const catLine=q=>[...new Set([COURSE[q.course]||q.course.toUpperCase(),q.topic,q.subtopic,q.level?'Level '+q.level:''].filter(Boolean))].map(esc).join(' · ');
function qHtml(q,i){
  return `<article class="mx-q${done(q.id)?' done':''}${flagged(q.id)?' flag':''}" data-id="${q.id}"><header><h3>Question ${i+1}</h3>${q.oos?'<span class="mx-oos">Out of syllabus</span>':''}<span class="mx-acts">`+
    `<button type="button" class="mx-try${hasInk(q.id)?' inked':''}" aria-label="Try it by hand" title="Try it: work it out by hand">${ICON.pen}Try</button>`+
    `<button type="button" class="mx-ic mx-done" aria-pressed="${done(q.id)}" aria-label="Tick off" title="Tick off: never shown again">${ICON.tick}</button>`+
    `<button type="button" class="mx-ic mx-flag" aria-pressed="${flagged(q.id)}" aria-label="Flag" title="Flag: keep under Flagged">${ICON.flag}</button></span></header>`+
    `<div class="mx-body">${q.body}</div>${sourceLine(q)?`<p class="mx-src">${sourceLine(q)}</p>`:''}${catLine(q)?`<p class="mx-cat">${catLine(q)}</p>`:''}</article>`;
}
/* a long, mixed list can be grouped by topic or by difficulty (kept between visits); numbering follows the order shown */
const GRP='essayRecall2.mathsGroup';
let group=(()=>{try{return localStorage.getItem(GRP)||'none'}catch(_){return'none'}})();
const topicKey=(q,many)=>(many?(COURSE[q.course]||q.course)+' · ':'')+(q.topic||'Other');
function groupBar(list){
  const many=new Set(list.map(q=>q.course)).size>1,nt=new Set(list.map(q=>topicKey(q,many))).size,nl=new Set(list.map(q=>q.level)).size;
  if(list.length<3||(nt<2&&nl<2))return'';
  const b=(k,l,off)=>off?'':`<button type="button" class="mx-tab${group===k?' on':''}" data-group="${k}" aria-pressed="${group===k}">${l}</button>`;
  return `<div class="mx-groupbar" role="group" aria-label="Group questions"><span class="mx-groupl">Group</span><div class="mx-tabs">${b('none','As drawn')}${b('topic','By topic',nt<2)}${b('level','By difficulty',nl<2)}</div></div>`;
}
function listHtml(list,empty){
  if(!list.length)return `<p class="mx-empty">${empty}</p>`;
  const many=new Set(list.map(q=>q.course)).size>1;
  const key=group==='topic'?q=>topicKey(q,many):group==='level'?q=>q.level==null?'Unrated':'Level '+q.level:null;
  if(!key||!groupBar(list).includes('data-group="'+group+'"'))return groupBar(list)+'<div class="mx-list">'+list.map(qHtml).join('')+'</div>';
  const order=[],by=new Map();for(const q of list){const k=key(q);if(!by.has(k)){by.set(k,[]);order.push(k)}by.get(k).push(q)}
  if(group==='level')order.sort((a,b)=>(parseInt(a.slice(6))||9)-(parseInt(b.slice(6))||9));else order.sort((a,b)=>a.localeCompare(b));
  let i=0;
  return groupBar(list)+'<div class="mx-list">'+order.map(k=>`<section class="mx-grp"><h3 class="mx-grph">${esc(k)} <span>${by.get(k).length}</span></h3>`+by.get(k).map(q=>qHtml(q,i++)).join('')+'</section>').join('')+'</div>';
}
// figures at their printed size (relative to the text): cut-outs are 200 dpi, SVGs are in points
const PRINT=18/14.7; // the page's text (18px) against the book's (11pt)
function sizeFigures(el){
  el.querySelectorAll('.mq-img img').forEach(img=>{
    const fit=()=>{if(!img.naturalWidth)return;const w=/\.webp$/.test(img.src)?img.naturalWidth*96/200:img.naturalWidth;img.style.width=Math.round(w*PRINT)+'px'};
    if(img.complete)fit();else img.addEventListener('load',fit,{once:true});
  });
}
/* ---------- motion (transform and opacity only; none with reduced motion) ---------- */
let enter=false;
const still=()=>document.body.classList.contains('reduce')||matchMedia('(prefers-reduced-motion: reduce)').matches;
// a button's brief pressed moment before what it does
function press(b,fn){if(still()){fn();return}b.classList.add('mx-press');setTimeout(()=>{b.classList.remove('mx-press');fn()},150)}
// new questions rise into place one after another, once typeset (so nothing moves after)
function fadeIn(){if(still())return;root.querySelectorAll('.mx-list .mx-q').forEach((q,i)=>{if(i>11)return;q.style.animationDelay=i*60+'ms';q.classList.add('mx-in');q.addEventListener('animationend',()=>{q.classList.remove('mx-in');q.style.animationDelay=''},{once:true})})}
function pop(ic){if(still())return;ic.classList.remove('mx-pop1');void ic.offsetWidth;ic.classList.add('mx-pop1')}
// a question leaving: it fades, then those below slide up into its place
function leave(card){
  const go=()=>{const below=[];let n=card.nextElementSibling;while(n){below.push([n,n.getBoundingClientRect().top]);n=n.nextElementSibling}
    const list=card.parentNode;card.remove();if(!list.children.length){list.outerHTML='<p class="mx-empty">All done. Generate another set.</p>';return}
    if(still())return;for(const[el,top]of below){const d=top-el.getBoundingClientRect().top;if(!d)continue;el.style.transform=`translateY(${d}px)`;el.style.transition='none';
      requestAnimationFrame(()=>{el.style.transition='transform 280ms cubic-bezier(.2,.7,.2,1)';el.style.transform='';el.addEventListener('transitionend',()=>{el.style.transition=''},{once:true})})}};
  if(still()){go();return}
  card.classList.add('mx-out');setTimeout(go,240);
}
/* the address names the page's own part: #maths/flagged, #maths/ticked, #maths/h3, #maths/ib (a link can open
   straight on one); kept up to date without adding history */
const SUB={flagged:'flag',ticked:'done',practice:'pick'};
function fromHash(){
  const m=/^#maths\/([\w-]+)/.exec(location.hash);if(!m||!Q)return;const s=m[1];
  if(SUB[s]){tab=SUB[s];return}
  if(M.ALONE.includes(s)&&Q.some(q=>q.course===s)){tab='pick';M.setCourses(pick,[s]);savePick()}
}
function syncHash(){
  if(typeof SET==='undefined'||SET.view!=='maths')return;
  const a=M.alone(pick),sub=tab==='flag'?'flagged':tab==='done'?'ticked':a||'',want='#maths'+(sub?'/'+sub:'');
  if(location.hash!==want)try{history.replaceState(history.state,'',want)}catch(_){}
}
/* ---------- the header: course chips, Show source, how much of the selection is ticked off ---------- */
let tip=false,fade=false,cur=-1;
const SRC='essayRecall2.mathsSrc';
let showSrc=(()=>{try{return localStorage.getItem(SRC)!=='0'}catch(_){return true}})();
function chipsHtml(){
  const a=M.alone(pick),hsc=allCourses(),al=aloneCourses();
  const on=c=>a?a===c:!M.ALONE.includes(c)&&(!pick.c.length||pick.c.includes(c));
  return '<div class="mx-chips" role="group" aria-label="Course">'+hsc.concat(al).map(c=>`<button type="button" class="mx-chip${M.ALONE.includes(c)?' alone':''}" data-chip="${c}" aria-pressed="${on(c)}">${esc(SHORT[c]||COURSE[c])}</button>`).join('')+
    `<span class="mx-chips-sep"></span><button type="button" class="mx-chip mx-srcchip" id="mxSrc" aria-pressed="${showSrc}">Show source</button></div>`;
}
function progressHtml(){
  let all=0,ticked=0;for(const q of Q)if(M.passes(q,pick,'',null)){all++;if(done(q.id))ticked++}
  const r=all?ticked/all:0;
  return `<div class="mx-prog"><div class="mx-bar" role="progressbar" aria-label="Ticked off in this selection" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${ticked}"><span style="transform:scaleX(${r.toFixed(4)})"></span></div>`+
    `<span class="mx-prog-l">${ticked} of ${all} ticked off</span></div>`;
}
const EMPTY='<div class="mx-empty mx-hello"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/><path d="M31 15H17l8 9-8 9h14"/></svg>'+
  '<p class="mx-hello-h">Ready when you are</p><p>Choose a course, topics and levels, then <b>Generate</b>.<span class="mx-keys-i"> Or press <kbd>G</kbd>.</span></p></div>';
function render(){
  if(!root||!Q)return;
  const fl=Q.filter(q=>flagged(q.id)),dn=Q.filter(q=>done(q.id));
  const tabs=[['pick','Practice'],['flag','Flagged ('+fl.length+')'],['done','Ticked off ('+dn.length+')']];
  cur=-1;
  root.classList.toggle('mx-nosrc',!showSrc);
  root.innerHTML='<header class="mx-head"><h2>Maths questions</h2><div class="mx-tabs" role="tablist">'+tabs.map(([k,l])=>`<button type="button" role="tab" class="mx-tab${tab===k?' on':''}" data-tab="${k}" aria-selected="${tab===k}">${l}</button>`).join('')+'</div></header>'+
    '<div class="mx-pane'+(fade?' mx-fade':'')+'">'+
    (tab==='pick'?chipsHtml()+progressHtml()+pickHtml()+(set.length?listHtml(set,''):EMPTY):tab==='flag'?listHtml(fl,'Nothing flagged yet. Flag a question to keep it here.'):listHtml(dn,'Nothing ticked off yet.'))+'</div>';
  fade=false;
  root.querySelectorAll('input[data-mixed]').forEach(i=>{i.indeterminate=true});
  document.body.classList.toggle('mx-sheet',!!open);
  typeset(root);sizeFigures(root);wideMaths(root);syncHash();
  if(enter){enter=false;fadeIn()}
}
// draw again, keeping focus and the list's scroll where they were
function redraw(){
  savePick();
  const a=document.activeElement,sel=a&&a.closest&&root.contains(a)?(a.id?'#'+CSS.escape(a.id):['data-cc','data-cx','data-ll','data-tt','data-ss','data-x'].filter(k=>a.hasAttribute(k)).map(k=>`[${k}="${CSS.escape(a.getAttribute(k))}"]`)[0]):null;
  const body=root.querySelector('.mx-pop-body'),st=body?body.scrollTop:0,y=scrollY;
  render();
  const b2=root.querySelector('.mx-pop-body');if(b2)b2.scrollTop=st;scrollTo(0,y);
  const f=sel&&root.querySelector(sel);if(f)f.focus();
}
/* maths never scrolls sideways. A formula wider than its column is scaled down to fit (to 0.7 at least); one that would
   need more is re-set so it can break at its top-level relations and operators (KaTeX breaks inline maths there), then
   scaled if a piece is still too wide. Measured after typesetting, and again when the width changes. */
const FIT_MIN=.7;
function texOf(k){const a=k.querySelector('annotation[encoding="application/x-tex"]');return a?a.textContent:null}
// the width that content can use inside a box (clientWidth less its padding)
function cw(el){const s=getComputedStyle(el);return el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)}
function scaleTo(k,c){
  const kh=k.querySelector&&k.querySelector('.katex-html'),w=Math.max(k.scrollWidth,k.getBoundingClientRect().width,kh?kh.scrollWidth:0,kh?kh.getBoundingClientRect().width:0);if(w<=c+1)return true;
  const h=k.getBoundingClientRect().height,wr=document.createElement('span');
  // a box of the scaled size holds it (on a line of its own), so the column's layout never sees the full width
  wr.className='mx-fitw';k.before(wr);wr.appendChild(k);
  const body=wr.closest('.mx-body')||wr.parentElement,br=body.getBoundingClientRect(),bs=getComputedStyle(body);
  const avail=Math.min(c,br.right-parseFloat(bs.paddingRight)-wr.getBoundingClientRect().left),s=Math.max(.3,avail/w);
  wr.style.width=(w*s)+'px';wr.style.height=(h*s)+'px';
  k.classList.add('mx-fit');k.style.width=w+'px';k.style.transform='scale('+s+')';
  return s>=FIT_MIN;
}
function unfit(k){const wr=k.parentElement;k.classList.remove('mx-fit');k.style.width=k.style.transform=k.style.maxWidth='';if(wr&&wr.classList.contains('mx-fitw'))wr.replaceWith(k)}
function wideMaths(el){
  el.querySelectorAll('.mx-body .mx-fit').forEach(unfit);
  el.querySelectorAll('.mx-body .mx-wrap,.mx-body .mx-own').forEach(k=>k.classList.remove('mx-wrap','mx-own'));
  el.querySelectorAll('.mx-body .mx-brk').forEach(b=>{if(b._orig){b.replaceWith(b._orig)}});
  // tables can't break: a wide one is scaled to the column
  el.querySelectorAll('.mx-body table').forEach(tb=>{const box=tb.parentElement;if(!box)return;tb.style.maxWidth='none';if(tb.getBoundingClientRect().width>cw(box)+1)scaleTo(tb,cw(box));else tb.style.maxWidth=''});
  el.querySelectorAll('.mx-body .katex').forEach(k=>{
    if(k.closest('.mx-brk,table'))return;
    const disp=k.closest('.katex-display'),box=disp||k.closest('li,p,td,.mx-body');if(!box)return;
    const c=cw(box);if(!c)return;
    if(!disp){ // inline: one that runs past the column's edge may break (at its relations), or is scaled
      const br=box.getBoundingClientRect(),kr=k.getBoundingClientRect();if(kr.right<=br.right+1)return;
      k.classList.add('mx-wrap');if(k.getBoundingClientRect().right<=br.right+1)return;
      // still past the edge: one unbreakable piece. Kept whole on a line of its own, scaled if wider than the column
      k.classList.remove('mx-wrap');k.classList.add('mx-own');scaleTo(k,c);return}
    const w=k.scrollWidth;if(w<=c+1)return;
    if(w*FIT_MIN<=c){scaleTo(k,c);return}
    // too wide to scale: set again so it can break, then scale any piece still too wide
    const tex=texOf(k);if(!tex||!self.katex){scaleTo(k,c);return}
    const b=document.createElement('div');b.className='mx-brk mx-brk-d';b._orig=disp;
    try{katex.render(tex,b,{displayMode:false,macros:Object.assign({},MACROS),throwOnError:false,strict:'ignore'})}catch(_){scaleTo(k,c);return}
    disp.replaceWith(b);pieces(b,cw(b));
  });
}
// the unbreakable pieces of a broken formula (KaTeX's .base boxes) that are still wider than the column are scaled
function pieces(k,c){k.querySelectorAll('.katex-html>.base').forEach(p=>{if(p.getBoundingClientRect().width>c+1)scaleTo(p,c)})}
if(!self.__mxFitR){self.__mxFitR=1;
  // a font that arrives later (KaTeX loads its fonts as glyphs need them) changes widths: fit again
  if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',()=>{const r=document.getElementById('mathsRoot');if(r)requestAnimationFrame(()=>wideMaths(r))});
  let rt=0,lw=innerWidth;addEventListener('resize',()=>{if(innerWidth===lw)return;lw=innerWidth;clearTimeout(rt);rt=setTimeout(()=>{const r=document.getElementById('mathsRoot');if(r)wideMaths(r)},150)},{passive:true})}
function typeset(el){
  if(!self.renderMathInElement)return;
  try{renderMathInElement(el,{delimiters:[{left:'\\[',right:'\\]',display:true},{left:'$',right:'$',display:false}],macros:Object.assign({},MACROS),throwOnError:false,strict:'ignore',ignoredClasses:['mx-pick','mx-gen']})}catch(_){}
}
function close(back){if(!open)return;const k=open;open=null;query='';redraw();if(back!==false){const b=$('mxB'+k);if(b)b.focus()}}

function onClick(e){
  const t=e.target.closest('button');if(!t||!root.contains(t))return;
  if(t.dataset.tab){if(t.dataset.tab!==tab)fade=!still();tab=t.dataset.tab;open=null;tip=false;render();return}
  if(t.dataset.chip){const c=t.dataset.chip;
    if(M.ALONE.includes(c))M.setCourses(pick,M.alone(pick)===c?[]:[c]);
    else{const nc=M.alone(pick)?[c]:toggleIn(pick.c,allCourses(),c);M.setCourses(pick,nc)}
    redraw();return}
  if(t.id==='mxSrc'){showSrc=!showSrc;try{localStorage.setItem(SRC,showSrc?'1':'0')}catch(_){}root.classList.toggle('mx-nosrc',!showSrc);t.setAttribute('aria-pressed',String(showSrc));return}
  if(t.dataset.group){group=t.dataset.group;try{localStorage.setItem(GRP,group)}catch(_){}redraw();return}
  if(t.id==='mxInfo'){setTip(!tip);return}
  if(t.id==='mxLAll'){pick.l=[];redraw();return}
  if(/^mxB[ctl]$/.test(t.id)){const k=t.id.slice(3);if(open===k){close();return}open=k;query='';redraw();
    const f=root.querySelector('#mxSearch')||root.querySelector('.mx-pop input');if(f)f.focus();return}
  if(t.id==='mxDone'){close();return}
  if(t.id==='mxAll'){pick.t=null;pick.s=[];redraw();return}
  if(t.id==='mxClr'){pick.t=[];pick.s=[];redraw();return}
  if(t.dataset.x){const k=t.dataset.x;if(expanded.has(k))expanded.delete(k);else expanded.add(k);redraw();return}
  if(t.id==='mxMinus'||t.id==='mxPlus'){pick.n=Math.max(1,Math.min(50,pick.n+(t.id==='mxPlus'?1:-1)));savePick();$('mxN').textContent=pick.n;$('mxMinus').disabled=pick.n<=1;$('mxPlus').disabled=pick.n>=50;return}
  if(t.id==='mxGo'){press(t,()=>{open=null;set=draw(pick.n);enter=true;render();
    const f=root.querySelector('.mx-q');if(f)f.scrollIntoView({block:'start',behavior:still()?'auto':'smooth'});
    if(self.announce)announce(set.length+' questions generated.')});return}
  const card=t.closest('.mx-q');if(!card)return;const id=card.dataset.id;
  if(t.classList.contains('mx-try')){tryIt(id);return}
  if(t.classList.contains('mx-done')||t.classList.contains('mx-flag'))pop(t);
  if(t.classList.contains('mx-done')){setMark(id,1,!done(id));card.classList.toggle('done',done(id));t.setAttribute('aria-pressed',String(done(id)));refreshTabs();
    // ticked off while practising: it leaves the list
    if(done(id)&&tab==='pick'){set=set.filter(q=>q.id!==id);leave(card)}}
  if(t.classList.contains('mx-flag')){setMark(id,2,!flagged(id));card.classList.toggle('flag',flagged(id));t.setAttribute('aria-pressed',String(flagged(id)));refreshTabs()}
}
// checkboxes in the dropdowns ([] = all for courses and levels; never none)
function toggleIn(list,all,v){const cur=list.length?list.slice():all.slice(),i=cur.indexOf(v);if(i>=0)cur.splice(i,1);else cur.push(v);return !cur.length?list:cur.length===all.length?[]:cur}
function onChange(e){
  const i=e.target;if(i.type!=='checkbox')return;
  if(i.dataset.cc){const c=M.alone(pick)?[i.dataset.cc]:toggleIn(pick.c,allCourses(),i.dataset.cc);M.setCourses(pick,c)}
  else if(i.dataset.cx){M.setCourses(pick,i.checked?[i.dataset.cx]:[])}
  else if(i.dataset.ll){pick.l=toggleIn(pick.l,[1,2,3,4,5,6],+i.dataset.ll)}
  else if(i.dataset.tt)M.toggleTopic(pick,M.tree(Q,pick),i.dataset.tt);
  else if(i.dataset.ss)M.toggleSub(pick,M.tree(Q,pick),i.dataset.ss);
  else return;
  redraw();
}
// the topic search: filters the tree as you type
function onInput(e){
  if(e.target.id!=='mxSearch')return;
  query=e.target.value;const pos=e.target.selectionStart;
  const body=root.querySelector('.mx-pop-body'),tree=root.querySelector('.mx-tree');if(!tree)return;
  const tmp=document.createElement('div');tmp.innerHTML=topicPop();tree.replaceWith(tmp.querySelector('.mx-tree'));
  root.querySelectorAll('input[data-mixed]').forEach(x=>{x.indeterminate=true});
  if(body)body.scrollTop=0;const s=$('mxSearch');if(s&&document.activeElement!==s){s.focus();s.setSelectionRange(pos,pos)}
}
function refreshTabs(){
  const n={flag:Q.filter(q=>flagged(q.id)).length,done:Q.filter(q=>done(q.id)).length};
  root.querySelectorAll('.mx-tab').forEach(b=>{if(b.dataset.tab==='flag')b.textContent='Flagged ('+n.flag+')';if(b.dataset.tab==='done')b.textContent='Ticked off ('+n.done+')'});
  const pr=root.querySelector('.mx-prog');if(pr){const d=document.createElement('div');d.innerHTML=progressHtml();const nw=d.firstChild,bar=pr.querySelector('.mx-bar span');
    // the bar slides to its new length (only its transform changes)
    pr.querySelector('.mx-prog-l').textContent=nw.querySelector('.mx-prog-l').textContent;if(bar)bar.style.transform=nw.querySelector('.mx-bar span').style.transform;pr.querySelector('.mx-bar').setAttribute('aria-valuenow',nw.querySelector('.mx-bar').getAttribute('aria-valuenow'))}
}

function setTip(v){tip=v;const b=$('mxInfo'),s=$('mxTip');if(b)b.setAttribute('aria-expanded',String(v));if(s)s.hidden=!v}
/* keys on the Maths page: G generates; J and K move between questions; T ticks off and F flags the current one
   (none while typing in a field, with a modifier, or with a dropdown open) */
function onKey(e){
  if(typeof SET==='undefined'||SET.view!=='maths'||!root||!Q||open||e.ctrlKey||e.metaKey||e.altKey)return;
  const el=e.target;if(el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))return;
  if(document.querySelector('.modal:not([hidden])')||(self.MathsPad&&MathsPad.isOpen()))return; // a dialog is open
  const k=e.key.toLowerCase(),qs=[...root.querySelectorAll('.mx-list .mx-q')];
  if(k==='g'&&tab==='pick'){const b=$('mxGo');if(b&&!b.disabled){e.preventDefault();b.click()}return}
  if(!qs.length)return;
  if(cur<0||cur>=qs.length||!qs[cur].isConnected){const top=qs.findIndex(q=>q.getBoundingClientRect().bottom>80);cur=top<0?0:top;if(k==='j'||k==='k'){focusQ(qs,cur);e.preventDefault();return}}
  if(k==='j'||k==='k'){e.preventDefault();cur=Math.max(0,Math.min(qs.length-1,cur+(k==='j'?1:-1)));focusQ(qs,cur);return}
  if(k==='t'||k==='f'){e.preventDefault();const b=qs[cur].querySelector(k==='t'?'.mx-done':'.mx-flag');if(b)b.click()}
}
function focusQ(qs,i){const q=qs[i];if(!q)return;qs.forEach(x=>x.classList.toggle('mx-cur',x===q));q.tabIndex=-1;q.focus({preventScroll:true});q.scrollIntoView({block:'start',behavior:still()?'auto':'smooth'})}

// the try-it pad (js/maths/pad.js, loaded on first use): the question on top, a page to work on below
const hasInk=id=>{try{return !!localStorage.getItem('essayRecall2.mathsInk.'+id)}catch(_){return false}};
function tryIt(id){const q=byId.get(id);if(!q)return;
  const b=root&&root.querySelector('.mx-q[data-id="'+id+'"] .mx-body');
  lazyScript('js/maths/pad.js').then(()=>MathsPad.open(q,b?b.innerHTML:q.body)).catch(e=>{if(self.toast)toast('Couldn’t open the pad (offline?)')})}
self.MathsApp={_inked:id=>{const b=root&&root.querySelector('.mx-q[data-id="'+id+'"] .mx-try');if(b)b.classList.toggle('inked',hasInk(id))},
  show(el){
    root=el;
    if(!root._mx){root._mx=1;root.addEventListener('click',onClick);root.addEventListener('change',onChange);root.addEventListener('input',onInput);
      root.addEventListener('keydown',e=>{if(e.key==='Escape'&&tip){e.stopPropagation();setTip(false);const b=$('mxInfo');if(b)b.focus();return}if(e.key==='Escape'&&open){e.stopPropagation();close()}});
      document.addEventListener('keydown',onKey);
      document.addEventListener('pointerdown',e=>{if(tip&&!e.target.closest('.mx-infow'))setTip(false)},true);
      addEventListener('hashchange',()=>{if(SET.view==='maths'&&Q){open=null;fromHash();render()}});
      // a click outside the open dropdown closes it
      // (only the popover goes, nothing is redrawn, so the tap still lands where it was aimed)
      document.addEventListener('pointerdown',e=>{if(!open||!root||e.target.closest('.mx-dd'))return;const b=$('mxB'+open);open=null;query='';
        const p=$('mxPop');if(p)p.remove();if(b)b.setAttribute('aria-expanded','false');document.body.classList.remove('mx-sheet')},true)}
    if(Q){fromHash();render();return}
    bank().then(()=>{fromHash();render()}).catch(e=>{root.innerHTML='<p class="mx-empty">'+esc(e.message||'Couldn’t load the questions.')+'</p>'});
  },
  // tests
  _draw:draw,_pool:()=>pool(),get questions(){return Q},LEVELS,MACROS,
  _set(ids){set=ids.map(i=>byId.get(i)).filter(Boolean);tab='pick';open=null;render()}
};
})();
