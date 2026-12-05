/* RecallHSC Music (beta) · the Music HSC guide. Replaces the English rubric guide on the music site only.
   The documents are the student's notes and guides, converted from Markdown by tools/music-guide.cjs into
   js/music/guide-docs.json (verbatim text, conversion artefacts cleaned). This file renders that Markdown (headings,
   lists, tables, emphasis), gives each document a contents list (a column on wide screens, a sheet on iPad and phones)
   and searches across every document. Loaded after app.js: it takes over renderGuide() and the guide's nav list. */
(function(){
'use strict';
const LABEL='Music HSC guide';

/* ---------- Markdown -> HTML (the subset the converted documents use) ---------- */
const escH=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function inline(t){
  const keep=[];
  let s=escH(t)
    .replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g,(m,c)=>{keep.push(c);return '\u0000'+(keep.length-1)+'\u0001'}) // \* \_ \[ …
    .replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/\*\*\*\s*([^*]+?)\s*\*\*\*/g,'<strong><em>$1</em></strong>')
    .replace(/\*\*\s*([^*]+?)\s*\*\*/g,'<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g,'$1<em>$2</em>')
    .replace(/(^|[\s(])_(?=\S)([^_]+?)_(?=[\s.,;:)!?]|$)/g,'$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/&lt;br&gt;/g,'<br>')
    .replace(/\*{2,}/g,'').replace(/(^|\s)\*(?=\s|$)/g,'$1'); // leftover markers the converter left unpaired
  return s.replace(/\u0000(\d+)\u0001/g,(m,i)=>escH(keep[+i]));
}
const plain=html=>html.replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
const RE={head:/^(#{1,6})\s+(.*?)\s*#*\s*$/,hr:/^\s*([-*_])(\s*\1){2,}\s*$/,item:/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/,sep:/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/};
const cellsOf=s=>s.trim().replace(/^\|/,'').replace(/\|\s*$/,'').split('|').map(c=>c.trim());
// pfx: id prefix for headings and blocks. Returns {html, heads:[{id,level,text}], blocks:[{id,text}]}
function render(src,pfx){
  const L=String(src||'').replace(/\r\n?/g,'\n').split('\n');
  const out=[],heads=[],blocks=[];let i=0,n=0;
  const bid=()=>`${pfx}-b${n++}`;
  const isStart=s=>RE.head.test(s)||RE.hr.test(s)||/^\s*\|/.test(s)||RE.item.test(s)||/^\s*>/.test(s);
  while(i<L.length){
    const s=L[i];
    if(!s.trim()){i++;continue}
    let m;
    if((m=s.match(RE.head))){
      const level=Math.min(6,m[1].length+1),id=bid(),h=inline(m[2]);
      out.push(`<h${level} id="${id}">${h}</h${level}>`);heads.push({id,level,text:plain(h)});blocks.push({id,text:plain(h),head:true});i++;continue;
    }
    if(RE.hr.test(s)){out.push('<hr>');i++;continue}
    if(/^\s*\|/.test(s)){
      const rows=[];while(i<L.length&&/^\s*\|/.test(L[i]))rows.push(L[i++]);
      const hasHead=rows.length>1&&RE.sep.test(rows[1]);
      const head=hasHead?cellsOf(rows[0]):null,body=rows.slice(hasHead?2:0).filter(r=>!RE.sep.test(r)).map(cellsOf);
      const id=bid();
      out.push(`<div class="hgtable" id="${id}" tabindex="0" role="region" aria-label="Table"><table>${head?`<thead><tr>${head.map(c=>`<th scope="col">${inline(c)}</th>`).join('')}</tr></thead>`:''}<tbody>${body.map(r=>`<tr>${r.map(c=>`<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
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
        if(!top||it.ind>top.ind+1){const tag=it.ord?'ol':'ul';html+=(top?'':'')+`<${tag}${it.ord&&it.num!==1?` start="${it.num}"`:''}${stack.length?'':` id="${id}"`}>`;stack.push({ind:it.ind,tag})}
        else html+='</li>';
        html+=`<li>${inline(it.text)}`;
      }
      while(stack.length)html+=`</li></${stack.pop().tag}>`;
      out.push(html);blocks.push({id,text:plain(items.map(x=>inline(x.text)).join(' · '))});continue;
    }
    const p=[];while(i<L.length&&L[i].trim()&&!(p.length&&isStart(L[i])))p.push(L[i++].trim());
    const id=bid(),h=inline(p.join(' '));out.push(`<p id="${id}">${h}</p>`);blocks.push({id,text:plain(h)});
  }
  return{html:out.join('\n'),heads,blocks};
}

/* ---------- the documents ---------- */
let DATA=null,loading=null,query='';
const cache={}; // rendered documents by id
function load(){
  return loading||(loading=fetch('js/music/guide-docs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('guide');return r.json()}).then(d=>{DATA=d.docs;setNav();return DATA}).catch(e=>{loading=null;throw e}));
}
const doc=id=>DATA.find(d=>d.id===id)||DATA[0];
const rendered=d=>cache[d.id]||(cache[d.id]=render(d.md,d.id));
// the guide's nav list (also used by the Ctrl K command list in shell.js): [id, title, group]
function setNav(){
  if(typeof GNAV==='undefined'||!DATA)return;
  GNAV.length=0;for(const d of DATA)GNAV.push([d.id,d.title,d.group]);
}

/* ---------- views ---------- */
const $=id=>document.getElementById(id);
const icon=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
function navHtml(cur){
  let html='',g='';
  for(const d of DATA){
    if(d.group!==g){g=d.group;html+=`<div class="gnh">${escH(g)}</div>`}
    const on=d.id===cur;
    html+=`<button data-g="${d.id}" class="${on?'on':''}"${on?' aria-current="true"':''}>${escH(d.title)}</button>`;
  }
  return html;
}
function tocHtml(heads){
  const hs=heads.filter(h=>h.level<=4);
  if(hs.length<2)return '';
  return `<ol class="hgtoc">${hs.map(h=>`<li class="l${h.level}"><a href="#${h.id}" data-jump="${h.id}">${escH(h.text)}</a></li>`).join('')}</ol>`;
}
function docHtml(d){
  const r=rendered(d),toc=tocHtml(r.heads),i=DATA.indexOf(d),prev=DATA[i-1],next=DATA[i+1];
  return `<div class="hggrid${toc?'':' notoc'}">
<article class="hgdoc" aria-labelledby="hgTitle">
<header class="gsec ghero hghead"><div class="kick">${escH(d.group)}</div><h1 id="hgTitle">${escH(d.title)}</h1>
<p class="hgsrc"><span>Source</span> ${escH(d.source)}</p>${d.note?`<p class="hgnote">${escH(d.note)}</p>`:''}
${toc?`<button class="btn hgtocbtn" type="button" id="hgTocBtn">${icon('list')}Contents</button>`:''}</header>
<div class="doc hgbody">${r.html}</div>
<nav class="hgpager" aria-label="More documents">${prev?`<button class="btn" data-go="${prev.id}"><small>Previous</small>${escH(prev.title)}</button>`:'<span></span>'}${next?`<button class="btn" data-go="${next.id}"><small>Next</small>${escH(next.title)}</button>`:''}</nav>
</article>
${toc?`<aside class="hgside" aria-label="Contents"><div class="hgside-h">Contents</div>${toc}</aside>`:''}
</div>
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
  const snip=t=>{const k=t.toLowerCase().indexOf(terms[0]);const a=Math.max(0,k-70);return (a?'…':'')+t.slice(a,a+240)+(t.length>a+240?'…':'')};
  let html=`<p class="hgcount" role="status">${total} match${total===1?'':'es'}${total>hits.length?`, showing the first ${hits.length}`:''}</p><ol class="hghits">`;
  for(const h of hits)html+=`<li><button type="button" data-hit="${h.d.id}|${h.b.id}"><small>${escH(h.d.title)}${h.under&&h.under!==h.d.title?' · '+escH(h.under):''}</small><span>${escH(snip(h.b.text)).replace(re,'<mark>$1</mark>')}</span></button></li>`;
  return html+'</ol>';
}
function paint(){
  const body=$('hgBody');if(!body||!DATA)return;
  if(query.trim()){body.innerHTML=searchHtml(query.trim());return}
  const d=doc(SET.gsec);
  if(SET.gsec!==d.id){SET.gsec=d.id}
  body.innerHTML=docHtml(d);
}
function jump(id){
  const el=document.getElementById(id);if(!el)return;
  el.scrollIntoView({block:'start',behavior:self.RECALL_REDUCE?'auto':'smooth'});
  el.classList.remove('hgflash');void el.offsetWidth;el.classList.add('hgflash');
}
function renderGuide(){
  const nav=$('gnav'),main=$('gmain');if(!nav||!main)return;
  nav.setAttribute('aria-label',LABEL+' documents');
  if(!DATA){
    nav.innerHTML='';
    main.innerHTML=`<p class="hgload" role="status">Loading the ${LABEL}…</p>`;
    load().then(()=>{if(SET.view==='guide')renderGuide()}).catch(()=>{main.innerHTML=`<p class="hgload" role="alert">Couldn’t load the ${LABEL}. Check your connection and try again.</p>`});
    return;
  }
  const d=doc(SET.gsec);
  nav.innerHTML=navHtml(d.id);
  if(!$('hgBody')){
    main.innerHTML=`<div class="hgsearch" role="search"><label class="sr" for="hgQ">Search the ${LABEL}</label>${icon('search')}<input id="hgQ" type="search" placeholder="Search the guide" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button class="ibtn" type="button" id="hgQx" aria-label="Clear search" hidden>${icon('x')}</button></div><div id="hgBody"></div>`;
    const q=$('hgQ'),x=$('hgQx');let t=0;
    q.value=query;x.hidden=!query;
    q.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>{query=q.value;x.hidden=!query;paint()},120)});
    q.addEventListener('keydown',e=>{if(e.key==='Escape'&&q.value){q.value='';query='';x.hidden=true;paint()}});
    x.onclick=()=>{q.value='';query='';x.hidden=true;paint();q.focus()};
    main.addEventListener('click',onClick);
  }
  paint();
}
function onClick(e){
  const t=e.target.closest('[data-jump],[data-go],[data-hit],#hgTocBtn,#hgSheetX');if(!t)return;
  const sheet=$('hgSheet');
  if(t.id==='hgTocBtn'){if(sheet&&sheet.showModal){sheet.showModal();const a=sheet.querySelector('a');if(a)a.focus()}return}
  if(t.id==='hgSheetX'){if(sheet)sheet.close();return}
  e.preventDefault();
  if(t.dataset.jump){if(sheet&&sheet.open)sheet.close();jump(t.dataset.jump);return}
  if(t.dataset.go){SET.gsec=t.dataset.go;saveSettings();renderGuide();scrollTo({top:0,behavior:self.RECALL_REDUCE?'auto':'smooth'});return}
  if(t.dataset.hit){
    const [id,bid]=t.dataset.hit.split('|');
    query='';const q=$('hgQ');if(q)q.value='';const x=$('hgQx');if(x)x.hidden=true;
    SET.gsec=id;saveSettings();renderGuide();requestAnimationFrame(()=>jump(bid));
  }
}
// picking a document in the nav leaves the search (app.js's own nav handler then calls renderGuide)
document.addEventListener('click',e=>{
  if(!e.target.closest||!e.target.closest('#gnav [data-g]'))return;
  query='';const q=$('hgQ');if(q)q.value='';const x=$('hgQx');if(x)x.hidden=true;
},true);
// tapping outside the contents sheet closes it
document.addEventListener('click',e=>{const s=$('hgSheet');if(s&&s.open&&e.target===s)s.close()});

self.GUIDE_LABEL=LABEL;
if(typeof GNAV!=='undefined')GNAV.length=0; // the English modules never show here, not even in Ctrl K before the docs load
self.renderGuide=renderGuide;
self.MusicGuide={render,load,LABEL};
// the docs come from the service worker's cache: load them when the page is idle, so Ctrl K lists them too
(self.requestIdleCallback||(f=>setTimeout(f,1500)))(()=>load().catch(()=>{}));
})();
