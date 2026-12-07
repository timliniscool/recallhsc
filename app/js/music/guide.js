/* RecallHSC Music add-on · the Music HSC guide: its own view ('mguide', #viewMguide), next to the English Rubric guide.
   The documents are the student's notes and guides, converted from Markdown by tools/music-guide.cjs into
   js/music/guide-docs.json (verbatim text, conversion artefacts cleaned).
   Layout: a landing page (one search field, then one row per document: title and one line); a document is one reading
   column with a Contents button (a sheet), its text, and a small source line at the end. Search covers every document.
   Loaded on demand by js/music/addon.js when the view opens. MusicGuide.nav lists the documents for Ctrl K once loaded.
   The open document is kept under its own storage key (mgsec), apart from the Rubric guide's SET.gsec. */
(function(){
'use strict';
const LABEL='Music HSC guide';
const HOME='home'; // the landing page
let SEC=(()=>{const v=ls.get('mgsec');return typeof v==='string'&&/^[A-Za-z0-9_-]{1,60}$/.test(v)?v:HOME})();

/* ---------- Markdown -> HTML (the subset the converted documents use) ---------- */
const escH=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function inline(t){
  const keep=[];
  const hold=h=>{keep.push(h);return '\u0000'+(keep.length-1)+'\u0001'};
  let s=escH(t)
    .replace(/`([^`]+)`/g,(m,c)=>hold(`<code>${c}</code>`))           // code spans first: nothing inside them is Markdown
    .replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g,(m,c)=>hold(escH(c)))     // \* \_ \[ …
    .replace(/\*\*\*\s*([^*]+?)\s*\*\*\*/g,'<strong><em>$1</em></strong>')
    .replace(/\*\*\s*([^*]+?)\s*\*\*/g,'<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g,'$1<em>$2</em>')
    .replace(/(^|[\s(])_(?=\S)([^_]+?)_(?=[\s.,;:)!?]|$)/g,'$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/&lt;br&gt;/g,'<br>')
    .replace(/\*{2,}/g,'').replace(/(^|\s)\*(?=\s|$)/g,'$1'); // leftover markers the converter left unpaired
  return s.replace(/\u0000(\d+)\u0001/g,(m,i)=>keep[+i]);
}
const plain=html=>html.replace(/<br>/g,' ').replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
const RE={head:/^(#{1,6})\s+(.*?)\s*#*\s*$/,hr:/^\s*([-*_])(\s*\1){2,}\s*$/,item:/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/,sep:/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/,fence:/^\s*(```|~~~)/};
const cellsOf=s=>s.trim().replace(/^\|/,'').replace(/\|\s*$/,'').split('|').map(c=>c.trim());
// pfx: id prefix for headings and blocks. Returns {html, heads:[{id,level,text}], blocks:[{id,text}]}
function render(src,pfx){
  const L=String(src||'').replace(/\r\n?/g,'\n').split('\n');
  const out=[],heads=[],blocks=[];let i=0,n=0;
  const bid=()=>`${pfx}-b${n++}`;
  const isStart=s=>/^::(score|map) /.test(s)||RE.head.test(s)||RE.hr.test(s)||/^\s*\|/.test(s)||RE.item.test(s)||/^\s*>/.test(s)||RE.fence.test(s);
  while(i<L.length){
    const s=L[i];
    if(!s.trim()){i++;continue}
    let m;
    if((m=s.match(RE.fence))){
      // a fenced block (the exemplars' text-notation figures): a monospace panel that scrolls sideways
      const end=m[1],code=[];i++;
      while(i<L.length&&!L[i].trim().startsWith(end))code.push(L[i++]);
      i++;
      const id=bid();
      out.push(`<pre class="hgcode" id="${id}" tabindex="0"><code>${escH(code.join('\n'))}</code></pre>`);blocks.push({id,text:code.join(' ')});continue;
    }
    if((m=s.match(/^::map ([A-Z0-9]+)\s*$/))){
      // the piece map (js/music/piecemap.js): drawn once the page is shown
      const id=bid();out.push(`<figure class="hgmap" id="${id}" data-work="${m[1]}" aria-label="The whole piece"><p class="hgscore-wait">Loading the piece map…</p></figure>`);
      blocks.push({id,text:'piece map'});i++;continue;
    }
    if((m=s.match(/^::score ([A-Z0-9]+-\d+)\s*$/))){
      // an engraved example from the score (js/music/guide-scores.json), drawn when it scrolls into view
      const id=bid();
      out.push(`<figure class="hgscore" id="${id}" data-ex="${m[1]}"><div class="hgscore-art" aria-busy="true"><span class="hgscore-wait">Engraving ${m[1]}…</span></div><figcaption><button type="button" class="btn hgplay" data-play="${m[1]}" aria-pressed="false" disabled>${icon('play')}<i class="hgstop" aria-hidden="true"></i><span>Play</span></button><span class="hgscore-cap"></span></figcaption></figure>`);
      blocks.push({id,text:m[1]});i++;continue;
    }
    if((m=s.match(RE.head))){
      const level=Math.min(6,m[1].length+1),id=bid(),h=inline(m[2]);
      out.push(`<h${level} id="${id}">${h}</h${level}>`);heads.push({id,level,text:plain(h)});blocks.push({id,text:plain(h),head:true});i++;continue;
    }
    if(RE.hr.test(s)){out.push('<hr>');i++;continue}
    if(/^\s*\|/.test(s)){
      const rows=[];while(i<L.length&&/^\s*\|/.test(L[i]))rows.push(L[i++]);
      const hasHead=rows.length>1&&RE.sep.test(rows[1]);
      const head=hasHead?cellsOf(rows[0]):null,body=rows.slice(hasHead?2:0).filter(r=>!RE.sep.test(r)).map(cellsOf);
      const cols=Math.max(head?head.length:0,...body.map(r=>r.length));
      // wide reference tables (the workbook's four columns) become stacked cards on narrow screens
      const cards=head&&cols>=4;
      const id=bid();
      const cell=(c,k)=>{const lab=head&&head[k]?` data-label="${escH(plain(inline(head[k])))}"`:'';return `<td${lab}${c?'':' class="empty"'}>${inline(c)}</td>`};
      // a row with only its first cell filled is a sub-heading inside the table
      const row=r=>r.slice(1).every(c=>!c)&&r[0]&&cols>1?`<tr class="sub"><th colspan="${cols}" scope="rowgroup">${inline(r[0])}</th></tr>`:`<tr>${r.map(cell).join('')}</tr>`;
      out.push(`<div class="hgtable${cards?' cards':''}" id="${id}" tabindex="0" role="region" aria-label="Table"><table>${head?`<thead><tr>${head.map(c=>`<th scope="col">${inline(c)}</th>`).join('')}</tr></thead>`:''}<tbody>${body.map(row).join('')}</tbody></table></div>`);
      blocks.push({id,text:plain([...(head||[]),...body.flat()].map(inline).join(' · '))});continue;
    }
    if(/^\s*>/.test(s)){
      const q=[];while(i<L.length&&/^\s*>/.test(L[i]))q.push(L[i++].replace(/^\s*>\s?/,''));
      const id=bid(),h=inline(q.join(' '));out.push(`<blockquote id="${id}"><p>${h}</p></blockquote>`);blocks.push({id,text:plain(h)});continue;
    }
    if(RE.item.test(s)){
      // one list, items may be separated by blank lines; deeper indents nest
      const items=[];
      while(i<L.length){
        const t=L[i];
        if(!t.trim()){let j=i;while(j<L.length&&!L[j].trim())j++;if(j<L.length&&RE.item.test(L[j])){i=j;continue}break}
        const mm=t.match(RE.item);
        if(mm){items.push({ind:mm[1].replace(/\t/g,'    ').length,ord:/\d/.test(mm[2]),num:parseInt(mm[2],10)||1,text:mm[3]});i++;continue}
        if(isStart(t))break;
        items[items.length-1].text+=' '+t.trim();i++;
      }
      const id=bid();let html='',stack=[];
      for(const it of items){
        while(stack.length&&it.ind<stack[stack.length-1].ind){html+=`</li></${stack.pop().tag}>`}
        const top=stack[stack.length-1];
        if(!top||it.ind>top.ind+1){const tag=it.ord?'ol':'ul';html+=`<${tag}${it.ord&&it.num!==1?` start="${it.num}"`:''}${stack.length?'':` id="${id}"`}>`;stack.push({ind:it.ind,tag})}
        else html+='</li>';
        html+=`<li>${inline(it.text)}`;
      }
      while(stack.length)html+=`</li></${stack.pop().tag}>`;
      out.push(html);blocks.push({id,text:plain(items.map(x=>inline(x.text)).join(' · '))});continue;
    }
    const p=[];while(i<L.length&&L[i].trim()&&!(p.length&&isStart(L[i])))p.push(L[i++].trim());
    // short lines written one under the other ("Work 1: …" / "Work 2: …") keep their line breaks
    const lines=p.length>1&&p.every(x=>x.length<90);
    const id=bid(),h=lines?p.map(inline).join('<br>'):inline(p.join(' '));out.push(`<p id="${id}">${h}</p>`);blocks.push({id,text:plain(h)});
  }
  return{html:out.join('\n'),heads,blocks};
}

/* ---------- the documents ---------- */
let DATA=null,loading=null,query='';
const cache={}; // rendered documents by id
function load(){
  return loading||(loading=fetch('js/music/guide-docs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('guide');return r.json()}).then(d=>{DATA=d.docs;setNav();return DATA}).catch(e=>{loading=null;throw e}));
}
const doc=id=>DATA.find(d=>d.id===id)||null;
const rendered=d=>cache[d.id]||(cache[d.id]=render(d.md,d.id));
const NAV=[];
function setNav(){
  if(!DATA)return;
  NAV.length=0;for(const d of DATA)NAV.push([d.id,d.title,d.line||'']);
}

/* ---------- views ---------- */
const $=id=>document.getElementById(id);
const icon=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
function groups(){const g=[];for(const d of DATA){const k=d.group||'';if(!g.length||g[g.length-1][0]!==k)g.push([k,[]]);g[g.length-1][1].push(d)}return g}
function homeHtml(){
  return `<header class="hghome"><h1 id="hgTitle">${LABEL}</h1></header>
${groups().map(([g,ds])=>`<section class="hggroup${/NSBHS/.test(g)?' hgcare':''}">${g?`<h2 class="hggh">${escH(g)}</h2>`:''}<ul class="hgrows">${ds.map(d=>`<li style="--i:${DATA.indexOf(d)}"><button type="button" data-go="${d.id}"><b>${escH(d.title)}</b><span>${escH(d.line||'')}</span></button></li>`).join('')}</ul></section>`).join('')}`;
}
// contents: the sections only (the top two heading levels a document uses)
function tocHtml(heads){
  if(!heads.length)return '';
  const top=Math.min(...heads.map(h=>h.level)),hs=heads.filter(h=>h.level<=top+1);
  if(hs.length<2)return '';
  return `<ol class="hgtoc">${hs.map(h=>`<li class="${h.level===top?'t':'s'}"><a href="#${h.id}" data-jump="${h.id}">${escH(h.text)}</a></li>`).join('')}</ol>`;
}
function docHtml(d){
  const r=rendered(d),toc=tocHtml(r.heads);
  return `<article class="hgdoc" aria-labelledby="hgTitle">
<div class="hgbar"><button class="hgback" type="button" data-go="${HOME}">${icon('left')}All documents</button>${toc?`<button class="btn hgtocbtn" type="button" id="hgTocBtn">${icon('list')}Contents</button>`:''}</div>
<h1 id="hgTitle" class="hgh1">${escH(d.title)}</h1>
<div class="hgbody">${r.html}</div>
<footer class="hgfoot"><p class="hgsrc">Source: ${escH(d.source)}${d.note?` ${escH(d.note)}`:''}</p></footer>
</article>
${toc?`<dialog class="hgsheet" id="hgSheet" aria-label="Contents"><div class="hgsheet-h"><b>Contents</b><button class="ibtn" type="button" id="hgSheetX" aria-label="Close">${icon('x')}</button></div>${toc}</dialog>`:''}`;
}
/* search across every document: every word must appear in the same block (a paragraph, list, table or heading) */
function searchHtml(q){
  const terms=q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits=[];let total=0;
  for(const d of DATA){
    const r=rendered(d);let lastHead=d.title;
    for(const b of r.blocks){
      if(b.head)lastHead=b.text;
      const low=b.text.toLowerCase();
      if(terms.every(t=>low.includes(t))){total++;if(hits.length<80)hits.push({d,b,under:lastHead})}
    }
  }
  if(!total)return `<p class="hgnone">Nothing in the guide matches “${escH(q)}”.</p>`;
  const re=new RegExp('('+terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi');
  const snip=t=>{const k=t.toLowerCase().indexOf(terms[0]);const a=Math.max(0,k-70);return (a?'…':'')+t.slice(a,a+220)+(t.length>a+220?'…':'')};
  let html=`<p class="hgcount" role="status">${total} match${total===1?'':'es'}${total>hits.length?`, showing the first ${hits.length}`:''}</p><ol class="hghits">`;
  for(const h of hits)html+=`<li><button type="button" data-hit="${h.d.id}|${h.b.id}"><small>${escH(h.d.title)}${h.under&&h.under!==h.d.title?' · '+escH(h.under):''}</small><span>${escH(snip(h.b.text)).replace(re,'<mark>$1</mark>')}</span></button></li>`;
  return html+'</ol>';
}
function paint(){
  const body=$('hgBody');if(!body||!DATA)return;
  const d=doc(SEC);
  $('hgSearch').hidden=!!d&&!query.trim(); // one search field: on the landing page (and while searching)
  if(query.trim()){body.innerHTML=searchHtml(query.trim());return}
  stopPlay();if(self.MusicPieceMap)MusicPieceMap.stop();
  body.innerHTML=d?docHtml(d):homeHtml();
  body.classList.remove('hgenter');void body.offsetWidth;if(!reduced())body.classList.add('hgenter');
  if(d){reveal(body);scores(body);maps(body)}
}
// the piece map's pins: each example on the page once (its first appearance), named by the heading above it
async function maps(root){
  const figs=[...root.querySelectorAll('.hgmap')];if(!figs.length||!self.MusicPieceMap)return;
  try{await loadScores()}catch(_){}
  const seen=new Set(),ex=[];
  for(const f of root.querySelectorAll('.hgscore')){const id=f.dataset.ex;if(seen.has(id)||!SC||!SC[id])continue;seen.add(id);
    let h=f.previousElementSibling;while(h&&!/^H[2-4]$/.test(h.tagName))h=h.previousElementSibling;
    ex.push({id,bar:SC[id].bars[0],name:h?h.textContent:id})}
  ex.sort((a,b)=>a.bar-b.bar);
  for(const f of figs)MusicPieceMap.mount(f,f.dataset.work,ex).catch(()=>{f.innerHTML='<p class="hgscore-wait">The piece map couldn’t load.</p>'});
}
/* ---------- motion: blocks below the screen rise in as they scroll into view (none with reduced motion) ---------- */
const reduced=()=>!!self.RECALL_REDUCE||matchMedia('(prefers-reduced-motion: reduce)').matches;
let revealIO=null;
function reveal(root){
  if(revealIO)revealIO.disconnect();
  if(reduced()||!self.IntersectionObserver)return;
  const vh=innerHeight;
  revealIO=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){e.target.classList.add('hgin');revealIO.unobserve(e.target)}},{rootMargin:'0px 0px -6% 0px'});
  for(const el of root.querySelectorAll('.hgbody>*')){if(el.getBoundingClientRect().top<vh)continue;el.classList.add('hgrise');revealIO.observe(el)}
}

/* ---------- engraved examples: drawn with Verovio when they come near the screen; Play lights each note as it sounds ---------- */
let SC=null,scLoad=null,scoreIO=null;
const loadScores=()=>scLoad||(scLoad=fetch('js/music/guide-scores.json').then(r=>{if(!r.ok)throw new Error('scores');return r.json()}).then(d=>SC=d.ex).catch(e=>{scLoad=null;throw e}));
const barsText=b=>b[0]===b[1]?`Bar ${b[0]}`:`Bars ${b[0]}–${b[1]}`;
function scores(root){
  if(scoreIO)scoreIO.disconnect();
  const figs=[...root.querySelectorAll('.hgscore')];if(!figs.length)return;
  const go=f=>{if(f._drawn)return;f._drawn=true;draw(f)};
  if(!self.IntersectionObserver){figs.forEach(go);return}
  scoreIO=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){scoreIO.unobserve(e.target);go(e.target)}},{rootMargin:'600px 0px'});
  figs.forEach(f=>scoreIO.observe(f));
}
async function draw(f){
  const id=f.dataset.ex,art=f.querySelector('.hgscore-art'),cap=f.querySelector('.hgscore-cap'),btn=f.querySelector('.hgplay');
  try{
    await loadScores();const ex=SC[id];if(!ex)throw new Error('missing');
    cap.textContent=`${id} · ${barsText(ex.bars)} · ${ex.parts.join(', ')}`;
    if(!self.MusicVrv)throw new Error('engraver');
    const width=Math.max(280,art.clientWidth||600);
    const svg=await MusicVrv.svg(ex.mei,{width});
    if(!f.isConnected)return;
    art.innerHTML=svg.replace(/<svg\b/,`<svg role="img" aria-label="${escH(id+', '+barsText(ex.bars).toLowerCase()+', '+ex.parts.join(' and '))}"`);
    art.classList.add('vrv');art.removeAttribute('aria-busy');
    const root=art.querySelector('svg');if(root){root.removeAttribute('width');root.removeAttribute('height')}
    // the notes appear left to right
    if(!reduced()&&root){
      const box=root.getBoundingClientRect();
      for(const n of root.querySelectorAll('g.note,g.rest')){const r=n.getBoundingClientRect();n.style.setProperty('--d',Math.round(Math.max(0,(r.left-box.left)/Math.max(1,box.width))*700)+'ms')}
      art.classList.add('hgdraw');
    }
    if(ex.scan&&!f.querySelector('.hgscan')){
      const fig=document.createElement('div');fig.className='hgscan';
      fig.innerHTML=`<img src="${escH(ex.scan.src)}" alt="${escH(ex.scan.cap)}" loading="lazy" decoding="async"><p>${escH(ex.scan.cap)}</p>`;
      art.after(fig);
    }
    f.classList.add('hgready');
    btn.disabled=!ex.tm.length;
  }catch(e){
    art.removeAttribute('aria-busy');
    art.innerHTML=`<p class="hgscore-wait">${navigator.onLine===false?'This example is engraved once you are online.':'This example couldn’t be engraved.'}</p>`;
  }
}
let playing=null;
function stopPlay(){
  if(!playing)return;const p=playing;playing=null;
  try{p.h&&p.h.stop()}catch(_){}
  if(self.MusicEnsemble)try{MusicEnsemble.stop()}catch(_){}
  p.timers.forEach(clearTimeout);
  p.f.querySelectorAll('.hgon').forEach(n=>n.classList.remove('hgon'));
  p.f.classList.remove('hgplaying');
  const b=p.f.querySelector('.hgplay');if(b){b.setAttribute('aria-pressed','false');b.querySelector('span').textContent='Play'}
}
function play(f){
  const id=f.dataset.ex,ex=SC&&SC[id];if(!ex||!self.MusicEnsemble)return;
  if(playing&&playing.f===f){stopPlay();return}
  stopPlay();
  const lead=0.05,events=[];
  // each note on its own instrument, plucked where the score says pizz.
  for(const [t,ids] of ex.tm)for(const n of ids){const v=ex.p[n];if(!v)continue;const fam=(ex.inst&&ex.inst[v[2]])||'piano';
    events.push({t:lead+t/1000,d:v[1]/1000,midi:v[0],inst:v[3]&&fam!=='piano'&&fam!=='recorder'?fam+'-pizz':fam,vel:.72})}
  const p={f,h:null,timers:[]};playing=p;
  f.classList.add('hgplaying');
  const b=f.querySelector('.hgplay');b.setAttribute('aria-pressed','true');b.querySelector('span').textContent='Loading…';
  MusicEnsemble.unlock();
  MusicEnsemble.play(events,{onReady:()=>{if(playing===p){b.querySelector('span').textContent='Stop';light(f,ex,p,lead)}}})
    .then(h=>{if(playing===p)p.h=h;else h.stop()})
    .catch(()=>{if(playing===p){stopPlay();b.querySelector('span').textContent='Couldn’t load the sound'}});
}
function light(f,ex,p,lead){
  const svg=f.querySelector('svg');
  const el=n=>svg&&svg.querySelector(`[id="${n}"]`);
  const speed=(self.__AURAL_MOCK__&&self.__AURAL_MOCK__.speed)||1;
  for(const [t,ids] of ex.tm){
    p.timers.push(setTimeout(()=>{for(const n of ids){const e=el(n);if(!e)continue;e.classList.add('hgon');const v=ex.p[n];p.timers.push(setTimeout(()=>e.classList.remove('hgon'),Math.max(120,v[1])/speed))}},(lead*1000+t)/speed));
  }
  const last=ex.tm.length?ex.tm[ex.tm.length-1]:[0,[]];
  const tail=Math.max(0,...last[1].map(n=>(ex.p[n]||[0,0])[1]));
  p.timers.push(setTimeout(()=>{if(playing===p)stopPlay()},(lead*1000+last[0]+tail+200)/speed));
}

function jump(id){
  const el=document.getElementById(id);if(!el)return;
  el.scrollIntoView({block:'start',behavior:self.RECALL_REDUCE?'auto':'smooth'});
  el.classList.remove('hgflash');void el.offsetWidth;el.classList.add('hgflash');
}
function clearQuery(){query='';const q=$('hgQ');if(q)q.value='';const x=$('hgQx');if(x)x.hidden=true}
function renderGuide(){
  const main=$('mguideMain');if(!main)return;
  if(!DATA){
    main.innerHTML=`<p class="hgload" role="status">Loading the ${LABEL}…</p>`;
    load().then(()=>{if(SET.view==='mguide')renderGuide()}).catch(()=>{main.innerHTML=`<p class="hgload" role="alert">Couldn’t load the ${LABEL}. Check your connection and try again.</p>`});
    return;
  }
  if(!$('hgBody')){
    main.innerHTML=`<div class="hgsearch" id="hgSearch" role="search"><label class="sr" for="hgQ">Search the ${LABEL}</label>${icon('search')}<input id="hgQ" type="search" placeholder="Search the guide" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button class="ibtn" type="button" id="hgQx" aria-label="Clear search" hidden>${icon('x')}</button></div><div id="hgBody"></div>`;
    const q=$('hgQ'),x=$('hgQx');let t=0;
    q.value=query;x.hidden=!query;
    q.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>{query=q.value;x.hidden=!query;paint()},120)});
    q.addEventListener('keydown',e=>{if(e.key==='Escape'&&q.value){clearQuery();paint()}});
    x.onclick=()=>{clearQuery();paint();q.focus()};
    main.addEventListener('click',onClick);
  }
  paint();
}
const order=id=>DATA?DATA.findIndex(d=>d.id===id):-1;
function go(id,then){
  const back=id===HOME||order(id)<order(SEC);
  clearQuery();SEC=id;ls.set('mgsec',id);
  const swap=()=>{paint();if(!then)scrollTo({top:0,behavior:'auto'})};
  // to another document: the 3D flythrough on High graphics (js/fx4.js; it just swaps when effects are off)
  const body=$('hgBody');
  const p=self.FX4&&body?FX4.fly(body,swap,back):(swap(),null);
  // a search hit: scroll to it once the new document has landed (during the move it's still off to one side)
  if(then){if(p&&p.then)p.then(()=>requestAnimationFrame(then));else requestAnimationFrame(then)}
}
function onClick(e){
  const pb=e.target.closest('[data-play]');if(pb){const f=pb.closest('.hgscore');if(f)play(f);return}
  const t=e.target.closest('[data-jump],[data-go],[data-hit],#hgTocBtn,#hgSheetX');if(!t)return;
  const sheet=$('hgSheet');
  if(t.id==='hgTocBtn'){if(sheet&&sheet.showModal){sheet.showModal();const a=sheet.querySelector('a');if(a)a.focus()}return}
  if(t.id==='hgSheetX'){if(sheet)sheet.close();return}
  e.preventDefault();
  if(t.dataset.jump){if(sheet&&sheet.open)sheet.close();jump(t.dataset.jump);return}
  if(t.dataset.go){go(t.dataset.go);if(t.dataset.go===HOME){const q=$('hgQ');if(q&&matchMedia('(hover:hover)').matches)q.focus({preventScroll:true})}return}
  if(t.dataset.hit){const [id,b]=t.dataset.hit.split('|');go(id,()=>jump(b))}
}
// tapping outside the contents sheet closes it
document.addEventListener('click',e=>{const s=$('hgSheet');if(s&&s.open&&e.target===s)s.close()});

// open a document from outside (Ctrl K): shown when the view is (or becomes) visible
const open=id=>{SEC=id||HOME;ls.set('mgsec',SEC);clearQuery();if(SET.view==='mguide'&&$('hgBody'))paint()};
self.MusicGuide={render,load,LABEL,stopPlay,show:renderGuide,nav:NAV,open};
})();
