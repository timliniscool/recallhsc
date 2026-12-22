#!/usr/bin/env node
/* Builds the Maths add-on's question bank from LaTeX question compendiums.
   Usage: node tools/maths-bank.cjs [dir-with-.tex] [out-dir]   (defaults: ../training/math, ../hsc/maths)
   Writes one bank per course (bank-adv.json, bank-mx1.json, bank-mx2.json) plus banks.json (the list of banks), each
   question as {id, course, topic, subtopic, level, marks, source, ref, oos, body}:
     id        a hash of the question's own text, so ticks and flags survive a question being re-filed under another
               topic or level (the category is data, never part of the id)
     body      HTML with the maths left as LaTeX between $…$ / \[…\] (KaTeX typesets it in the browser)
   The structure read: \part{course} › \chapter{topic} › [\section{subtopic}] › \section or \subsection*{Level N} ›
   \begin{problem}{source}{reference}{oos?} … \end{problem}. More banks (other compendiums, generated past-paper-style
   questions) just add files with the same schema and a line in banks.json. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');

const COURSES={'Mathematics Advanced':'adv','Mathematics Extension 1':'mx1','Mathematics Extension 2':'mx2'};
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

// the argument of a command starting at s[i]==='{' (balanced braces); returns [content, index after the closing brace]
function arg(s,i){let d=0;for(let j=i;j<s.length;j++){const c=s[j];if(c==='\\'){j++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return[s.slice(i+1,j),j+1]}return[s.slice(i+1),s.length]}

/* split LaTeX into math and text pieces: [{m:true,t:'$x$'}, {m:false,t:'text'}] */
const MATH_ENV=/^\\begin\{(align\*?|equation\*?|gather\*?|multline\*?|eqnarray\*?)\}/;
function pieces(s){
  const out=[];let t='',i=0;
  const push=m=>{if(t)out.push({m:false,t});t='';out.push({m:true,t:m})};
  while(i<s.length){
    const c=s[i];
    if(c==='\\'&&(s[i+1]==='$'||s[i+1]==='%'||s[i+1]==='&'||s[i+1]==='#'||s[i+1]==='_'||s[i+1]==='{'||s[i+1]==='}')){t+=s.slice(i,i+2);i+=2;continue}
    if(c==='\\'&&s[i+1]==='\\'){t+='\\\\';i+=2;continue} // a line break (\\ or \\[1mm]), never the start of \[ maths
    if(c==='%'){const e=s.indexOf('\n',i);i=e<0?s.length:e+1;continue} // a comment
    if(c==='$'){const dd=s[i+1]==='$',open=dd?'$$':'$';let j=i+open.length;
      for(;j<s.length;j++){if(s[j]==='\\'){j++;continue}if(s.startsWith(open,j))break}
      const body=s.slice(i+open.length,j);
      // a money amount written with a bare $ ("a payment of $500 000, having …"): what follows is prose, not maths
      if(!dd&&/^\d/.test(body)&&(/[a-z]{3,}\s+[a-z]{2,}/i.test(body.replace(/\\[a-zA-Z]+/g,''))||/\\\[|\n\s*\n/.test(body))){t+='\\$';i++;continue}
      push(dd?'\\['+body+'\\]':'$'+body+'$');i=j+open.length;continue}
    if(s.startsWith('\\[',i)||s.startsWith('\\(',i)){const close=s[i+1]==='['?'\\]':'\\)',j=s.indexOf(close,i+2);const body=s.slice(i+2,j<0?s.length:j);
      push(close==='\\]'?'\\['+body+'\\]':'$'+body+'$');i=j<0?s.length:j+2;continue}
    const me=MATH_ENV.exec(s.slice(i,i+40));
    if(me){const end='\\end{'+me[1]+'}',j=s.indexOf(end,i);const body=s.slice(i+me[0].length,j<0?s.length:j);
      push('\\[\\begin{aligned}'+body.replace(/\\(label|tag)\{[^}]*\}/g,'').replace(/\\nonumber|\\notag/g,'')+'\\end{aligned}\\]');i=j<0?s.length:j+end.length;continue}
    t+=c;i++;
  }
  if(t)out.push({m:false,t});
  return out;
}

const FIG='<p class="mq-fig">[Diagram not shown]</p>';
const LISTS={parts:'mq-parts',subparts:'mq-sub',choices:'mq-choices',enumerate:'mq-parts',itemize:'mq-bullets'};
/* text-mode LaTeX → HTML (math pieces pass through untouched) */
function textHtml(t){
  let h=esc(t);
  h=h.replace(/``/g,'“').replace(/`/g,'‘').replace(/''/g,'”').replace(/---/g,'—').replace(/--/g,'–').replace(/~/g,' ');
  // line breaks first (a "\\ " row end isn't a "\ " space)
  h=h.replace(/\\\\(\[[^\]]*\])?/g,'<br>');
  h=h.replace(/\\(re)?newcommand\{?\\[a-zA-Z]+\}?\{[^}]*\}|\\setlength\{?\\[a-zA-Z]+\}?\{[^}]*\}/g,'');
  h=h.replace(/\\\$/g,'<span class="mq-usd">$</span>').replace(/\\(%|&amp;|#|_|\{|\})/g,(_,c)=>c); // a lone $ in its own element: the maths renderer pairs $…$ only within one text node
  h=h.replace(/\\(ldots|dots)\b/g,'…').replace(/\\(quad|qquad|,|;| )/g,' ');
  // text-mode symbols written outside maths
  h=h.replace(/\\textless(\{\})?/g,'&lt;').replace(/\\textgreater(\{\})?/g,'&gt;').replace(/\\(Big|big|Bigg|bigg)[lr]?\b/g,'').replace(/\\multicolumn\{\d+\}\{[^{}]*\}\{((?:[^{}]|\{[^{}]*\})*)\}/g,'$1').replace(/\\si\{((?:[^{}]|\{[^{}]*\})*)\}/g,'$\\mathrm{$1}$').replace(/\\setcounter\{[^{}]*\}\{[^{}]*\}/g,'').replace(/\\needspace\{[^{}]*\}/g,'').replace(/\{\[\}/g,'[').replace(/\{\]\}/g,']').replace(/\s*\(\s*\d+\s*marks?\s*\)/gi,'').replace(/\s+\d+\s+marks?(?=\s+[A-Z]|\s*$)/g,'').replace(/\b(the|a|of|and|to|is)\s+\1\b/gi,'$1')
    .replace(/\s*\b[A-Z][a-z]+(?: [A-Z][a-z]+)* (?:High |Boys |Girls )?School \d{4} Y1[12]\b[^<.?]{0,60}?\b(?:Task|Trial|Assessment|Examination)\b\s*\d*/g,'')
    .replace(/(stationary points|points of inflection|the curve|the graph)\s+[1-4]\s*$/g,'$1').replace(/\(?\s*(?:Start|Commence) (?:on )?a new (?:writing )?(?:page|booklet)\.?\s*\)?(?:\s*Marks\b)?/gi,'').replace(/\s*(?:[A-Z][^.?!|]{0,70}?(?:Trial|Examination|Y12|HSC)[^.?!|]{0,50}?)?\d{1,3}\s*\|\s*P\s?a\s?g\s?e\s*/g,' ').replace(/\\texttt\{((?:[^{}]|\{[^{}]*\})*)\}/g,'<code>$1</code>').replace(/\\textasciitilde\b(\{\})?/g,'~').replace(/\\textasciicircum\b(\{\})?/g,'^')
    .replace(/\\blacksquare\b/g,'■').replace(/\\square\b/g,'□').replace(/\\times\b/g,'×').replace(/\\geq?\b/g,'≥').replace(/\\leq?\b/g,'≤')
    .replace(/\\(left|right)\b\s*/g,'').replace(/\\SI\{([^{}]*)\}\{([^{}]*)\}/g,'$1 $2');
  h=h.replace(/\\(noindent|medskip|smallskip|bigskip|par|hfill|centering|small|footnotesize|normalsize|large|newline|nopagebreak|phantomsection|indent|vfill)\b\s*/g,'');
  return h;
}
/* fig: where the pictures are. drawing() gives the image cut out of the compiled PDF for this problem's drawings (or
   null), included(name) the converted figure file (or null); without one, a note says a diagram isn't shown */
function htmlOf(src,fig){
  fig=fig||{drawing:()=>null,included:()=>null};
  let drew=0;
  const img=u=>`<p class="mq-img"><img src="${u}" alt="Diagram" loading="lazy"></p>`;
  // the problem's drawings, in order (one picture each); a drawing with no picture of its own is in the one before
  const drawing=()=>{const k=drew++,u=fig.drawing(k);return u?img(u):k?'':FIG};
  src=src.replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g,()=>'\u0000F'+drawing()+'\u0000')
    .replace(/\\begin\{(axis|pgfpicture|picture)\}[\s\S]*?\\end\{\1\}/g,()=>'\u0000F'+drawing()+'\u0000')
    .replace(/\\includegraphics(\[[^\]]*\])?\{([^}]*)\}/g,(_,o,p)=>{const u=fig.included(path.basename(p).replace(/\.[a-z]+$/i,''));return '\u0000F'+(u?img(u):FIG)+'\u0000'})
    .replace(/\\diagram\{/g,'\u0000DIA\u0000{');
  // the pictures' markup is kept aside while the text is escaped
  const keep=[];src=src.replace(/\u0000F([^\u0000]*)\u0000/g,(_,h)=>{keep.push(h);return '\u0000K'+(keep.length-1)+'\u0000'});
  let out='';
  // the maths is set aside too (a placeholder in its place) so none of the text rules below can touch it: \text{…},
  // \quad, \\ and blank lines inside maths stay as LaTeX for KaTeX; it goes back in at the very end
  const maths=[];
  for(const p of pieces(src)){
    if(p.m){maths.push(esc(mathFix(p.t)));out+='\u0000M'+(maths.length-1)+'\u0000';continue}
    out+=textHtml(p.t);
  }
  // structure, on the escaped text (the math is escaped too, but holds no markup)
  out=out.replace(/\u0000K(\d+)\u0000/g,(_,k)=>keep[+k]);
  out=out.replace(/\u0000DIA\u0000\{([^}]*)\}/g,'<p class="mq-fig">[Figure: $1]</p>');
  out=out.replace(/\\begin\{(parts|subparts|choices|enumerate|itemize)\}(\[[^\]]*\])?/g,(_,k)=>`<ol class="${LISTS[k]}">`)
    .replace(/\\end\{(parts|subparts|choices|enumerate|itemize)\}/g,'</li></ol>')
    .replace(/\\item\s*\[(\d+)\]\s*/g,'</li><li data-m="$1">') // a bare number is that part's marks (as the H3 papers print them)
    .replace(/\\item\s*\[([^\]]*)\]\s*/g,'</li><li class="mq-l" data-l="$1">').replace(/\\item\b\s*/g,'</li><li>')
    .replace(/(<ol class="[^"]*">)\s*<\/li>/g,'$1');
  out=out.replace(/\\begin\{quote\}/g,'<blockquote class="mq-q">').replace(/\\end\{quote\}/g,'</blockquote>');
  out=out.replace(/\\begin\{(center|flushleft|flushright|minipage|adjustbox)\}(\{[^}]*\})*(\[[^\]]*\])?/g,'<div class="mq-c">').replace(/\\end\{(center|flushleft|flushright|minipage|adjustbox)\}/g,'</div>');
  out=out.replace(/\\begin\{tabular\}(?:\[[^\]]*\])?\{(?:[^{}]|\{[^{}]*\})*\}([\s\S]*?)\\end\{tabular\}/g,(_,b)=>'<table class="mq-tab">'+b.replace(/\\(toprule|midrule|bottomrule|hline)/g,'').split('<br>').filter(r=>r.trim()).map(r=>'<tr>'+r.split(/(?<!\\)&amp;/).map(c=>'<td>'+c.trim()+'</td>').join('')+'</tr>').join('')+'</table>');
  // inline styles: \textbf{…} etc. (repeated, for nesting)
  for(let k=0;k<4;k++)out=out.replace(/\\(textbf|textit|emph|textsc|underline|text|textrm|mbox)\{([^{}]*)\}/g,(_,c,b)=>c==='textbf'?`<b>${b}</b>`:c==='textit'||c==='emph'?`<i>${b}</i>`:c==='underline'?`<u>${b}</u>`:b);
  out=out.replace(/\\(vspace|hspace)\*?\{[^}]*\}/g,'').replace(/\\(label|ref)\{[^}]*\}/g,'');
  // paragraph breaks (a blank line), but none right next to a list or block, where the layout already spaces things
  out=out.replace(/\n\s*\n/g,'\u0001').replace(/\s+/g,' ');
  out=out.replace(/\s*\u0001[\s\u0001]*/g,'\u0001').replace(/\u0001(?=\s*<\/?(ol|li|div|table|p)\b)|(<\/?(ol|li|div|table|p)[^>]*>)\s*\u0001/g,(m,_,tag)=>tag||'');
  out=out.replace(/^\u0001+|\u0001+$/g,'').replace(/\u0001/g,'<br class="mq-pb">').replace(/(<br>\s*)+(?=<\/?(ol|li|div|table)\b)/g,'');
  // tidy: one break at most between paragraphs; none at the start of a part, the end of one, or the whole
  return out.replace(/(<br[^>]*>\s*){2,}/g,'<br class="mq-pb">').replace(/(<li[^>]*>)\s*(<br[^>]*>\s*)+/g,'$1').replace(/(\s*<br[^>]*>)+\s*(?=<\/li>)/g,'').replace(/^(\s*<br[^>]*>)+|(<br[^>]*>\s*)+$/g,'').trim()
    .replace(/\u0000M(\d+)\u0000/g,(_,k)=>maths[+k])
    .replace(/data-l="([^"]*)"/g,(_,l)=>'data-l="'+plainLabel(l)+'"'); // a label is drawn from the attribute: no LaTeX in it
}
// a part label written with maths ("($\alpha$)") as plain characters ("(α)")
const GREEK={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',theta:'θ',lambda:'λ',mu:'μ',pi:'π',sigma:'σ',phi:'φ',omega:'ω',Gamma:'Γ',Delta:'Δ'};
const plainLabel=l=>l.replace(/\$/g,'').replace(/\\([A-Za-z]+)\s*/g,(m,c)=>GREEK[c]||c==='prime'&&"′"||'').replace(/[{}]/g,'').replace(/\s+/g,'');

// LaTeX KaTeX can't read, inside formulas: blank lines; \!^ ; \multicolumn{n}{spec}{x} (→ x and n-1 empty cells);
// a TikZ node drawn round a number (→ \boxed{number})
function mathFix(t){
  return t.replace(/\n\s*\n/g,'\n').replace(/\\!\^/g,'^')
    .replace(/\\multicolumn\{(\d+)\}\{[^{}]*\}\{((?:[^{}]|\{[^{}]*\})*)\}/g,(_,n,x)=>x+'&'.repeat(Math.max(0,+n-1)))
    .replace(/\\tikz(\[[^\]]*\])?\{\\node[^;]*?\{((?:[^{}]|\{[^{}]*\})*)\}\s*;([^{}]*)\}/g,(_,o,x,rest)=>(/\\draw/.test(rest)?'\\cancel{':'\\boxed{')+x.replace(/\$/g,'')+'}');
}
// a source or reference as plain text: "NSW ADV\#263" → "NSW ADV #263", ~ → space, braces and font commands dropped
const plainRef=s=>s==null?s:s.replace(/\\([#&%$_])/g,'$1').replace(/~/g,' ').replace(/\\(textbf|textit|emph|text)\{([^{}]*)\}/g,'$2')
  .replace(/[{}]/g,'').replace(/\s+/g,' ').replace(/(\S)#/g,'$1 #').trim()||null;
// figDir: the converted pictures (tools/maths-figs.py), served at maths/fig/
/* a question's shape, for a balanced mix (js/maths/select.js): 'mc' multiple choice, 'short' no parts and at most
   200 characters of text (about the bank's 75th percentile), 'multi' 2-3 parts (or one long part), 'long' 4+ parts
   or parts within parts */
function shapeOf(body){
  const text=body.replace(/<[^>]+>/g,'');
  if(/mq-choices/.test(body)||/\(A\)[\s\S]*\(B\)[\s\S]*\(C\)[\s\S]*\(D\)/.test(text))return'mc';
  if(/class="mq-sub"/.test(body)||/<ol[^>]*>(?:(?!<\/ol>)[\s\S])*<ol/.test(body))return'long';
  const m=/<ol class="mq-parts">([\s\S]*)<\/ol>/.exec(body);
  if(!m)return text.length<=200?'short':'multi';
  const top=(m[1].match(/<li\b/g)||[]).length;
  return top>=4?'long':'multi';
}
// onDrawings(name, raw): each problem with drawings, by the name its pictures are saved under (tools/maths-tikz.cjs)
// opt: {tag, set, rows}: a second collection (the trial papers): tag keeps its picture names apart ("adv-t3.12"),
// set marks its questions, rows (problem label -> its source-index CSV row) give the source, question and format
function parse(tex,file,figDir,onDrawings,opt){
  opt=opt||{};
  const qs=[];let course=null,topic=null,sub=null,level=null,chap=0,pno=0;
  const has=f=>figDir&&fs.existsSync(path.join(figDir,f));
  const start=tex.search(/\\part\{/);if(start>0)tex=tex.slice(start); // after the preamble (which mentions problem itself)
  const re=/\\part\{([^}]*)\}|\\chapter\{([^}]*)\}|\\(?:sub)?section\*?\{([^}]*)\}|\\begin\{problem\}/g;let m;
  while((m=re.exec(tex))){
    if(m[1]!=null){course=COURSES[m[1].trim()]||m[1].trim();topic=sub=level=null;continue}
    if(m[2]!=null){topic=m[2].trim();sub=level=null;chap++;pno=0;continue}
    if(m[3]!=null){const t=m[3].trim(),lv=/^Level\s+(\d)/.exec(t);if(lv)level=+lv[1];else if(topic){sub=t;level=null}continue}
    // a problem: {source}{reference}{oos}
    let i=re.lastIndex,a=[],ok=true;for(let k=0;k<3;k++){while(/\s/.test(tex[i]))i++;if(tex[i]!=='{'){ok=false;break}const r=arg(tex,i);a.push(r[0]);i=r[1]}
    if(!ok)continue; // not a problem (e.g. the environment's definition)
    const end=tex.indexOf('\\end{problem}',i);if(end<0)break;const raw=tex.slice(i,end).trim();re.lastIndex=end;
    pno++;const label=chap+'.'+pno; // as the PDF numbers it ("Problem 3.12")
    if(!course||!topic){console.warn(`${file}: problem ${label} is outside a course/topic, skipped`);continue} // (a level can be missing: level null)
    // a drawing's picture: the SVG compiled from its TikZ (tools/maths-tikz.cjs), else the cut-out from the PDF
    const fig=`${course}-${opt.tag||''}${label}`,cut=k=>{const n=`${fig}${k?'-'+(k+1):''}`;return has(n+'.svg')?n+'.svg':n+'.webp'};
    if(/\\begin\{(tikzpicture|axis|pgfpicture|picture)\}/.test(raw)){needs.push(fig);if(onDrawings)onDrawings(fig,raw)}
    // trial-paper scrapes: a mark at the end of a line ("Find a, b and c. 2", "= \\frac{3\\pi}{4} 2\\)") is dropped
    const norm=raw.replace(/\s+/g,' '); // the id comes from the text as written, before any clean-up
    const src=!(opt&&opt.set==='trial')?raw:raw.replace(/^\s*(?:\d{1,2}\s+)+(?=[A-Z]|\\begin)/,'').replace(/^(\s*(?:\\item(?:\[[^\]]*\])?)?\s*)(?:\d{1,2}\s+)+(?=[A-Z])/gm,'$1').replace(/(?<![A-Za-z])Z(\s*(?:\\item(?:\[[^\]]*\])?)?\s*)Hence find (?:\$([^$]*)\$|\\\(([\s\S]*?)\\\))\s*dx/g,(m,a,b,c)=>a+'Hence find $\\int '+(b||c)+'\\,dx$').replace(/([.?)\]}]|\\\))[ \t]+\d{1,2}[ \t]*(\\\)|\$)?[ \t]*$/gm,'$1$2');
    let body=htmlOf(src,{drawing:k=>has(cut(k))?'maths/fig/'+cut(k):null,included:n=>has(n+'.svg')?'maths/fig/'+n+'.svg':null});
    // one lone part kept from a longer question ("(ii)" with no "(i)"): shown without the list and its label
    if(opt&&opt.set==='trial'){const one=body.match(/^([\s\S]*?)<ol class="mq-parts"><li[^>]*>([\s\S]*?)<\/li><\/ol>([\s\S]*)$/);if(one&&!/<li/.test(one[2])&&!/mq-parts/.test(one[3]))body=one[1]+(one[1].trim()?'<br class="mq-pb">':'')+one[2]+one[3]}
    const pm=[...body.matchAll(/data-m="(\d+)"/g)].map(x=>+x[1]),marks=pm.length?pm.reduce((s,x)=>s+x,0):null;
    // the reference may link to the paper: \href{url}{2023 Trial Q3}
    let ref=a[1].trim()||null,url=null;const h=ref&&/^\\href\{([^}]*)\}\{([\s\S]*)\}$/.exec(ref);if(h){url=h[1];ref=h[2].trim()}
    let source=a[0].trim()||null,shape=shapeOf(body);
    const row=opt.rows&&opt.rows.get(label);
    if(row){const s=[row['school or competition']||row.source,row.year,row.paper||row.paper_kind].filter(Boolean).join(' ');if(s){source=s;ref=row['original question']||(row.q?(/^\d/.test(row.q)?'Q':'')+row.q:null)||ref}
      if(/multiple choice/i.test(row.format||''))shape='mc';url=url||row['source URL']||row.url||null}
    const q={id:crypto.createHash('sha1').update(norm).digest('hex').slice(0,12),course,topic,subtopic:sub,level,marks,
      source:plainRef(source),ref:plainRef(ref),oos:!!a[2].trim(),body,shape};
    if(url)q.url=url;if(opt.set)q.set=opt.set;
    qs.push(q);
  }
  return qs;
}

const needs=[]; // problems with drawings to cut out of the PDFs ("adv-3.12")
// the per-course files (a combined file with the same questions adds nothing: questions are kept once, by id)
// what each level means, from the book's preface ("\section*{Difficulty levels}", a table of "n & text\\")
function levelsOf(tex){
  const m=/\\section\*\{Difficulty levels\}[\s\S]*?\\begin\{tabular\}\{(?:[^{}]|\{[^{}]*\})*\}([\s\S]*?)\\end\{tabular\}/.exec(tex);if(!m)return null;
  const o={};for(const r of m[1].split('\\\\')){const c=/^\s*(\d)\s*&\s*([\s\S]+?)\s*$/.exec(r);if(c)o[c[1]]=c[2].replace(/~/g,' ').replace(/\s+/g,' ').trim()}
  return Object.keys(o).length?o:null;
}
// a CSV (quoted fields allowed) -> rows as objects by header
function csv(s){
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<s.length;i++){const c=s[i];
    if(q){if(c==='"'){if(s[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===',')(row.push(f),f='');else if(c==='\n'){row.push(f.replace(/\r$/,''));rows.push(row);row=[];f=''}else f+=c}
  if(f||row.length){row.push(f);rows.push(row)}
  const head=rows.shift()||[];return rows.filter(r=>r.length>1).map(r=>Object.fromEntries(head.map((h,i)=>[h.trim(),(r[i]||'').trim()])));
}
// the trial-paper collection: <name>.tex beside <name>-source-index.csv
function trials(dir,figDir,onDrawings){
  const out=[];if(!dir||!fs.existsSync(dir))return out;
  for(const f of fs.readdirSync(dir).filter(f=>/\.tex$/.test(f)).sort()){
    const c=path.join(dir,f.replace(/\.tex$/,'-source-index.csv')),rows=new Map();
    if(fs.existsSync(c))for(const r of csv(fs.readFileSync(c,'utf8')))rows.set(r.problem,r);
    out.push(...parse(fs.readFileSync(path.join(dir,f),'utf8'),f,figDir,onDrawings,{tag:'t',set:'trial',rows}));
  }
  return out;
}
/* splitting a question whose parts are unrelated. tools/maths-split.json: {id: {g: [[0],[1,2]], s: [false,true]}} — the
   groups of top-level parts (by index) that become questions of their own, and whether each needs the text before the
   parts. A group of one part is shown without its label; a larger one is relabelled (a), (b)… The new ids come from the
   old one and the parts, so they are stable; the question's other fields are kept. */
function splitter(){
  const f=path.join(__dirname,'maths-split.json'),map=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{};let n=0,m=0;
  const ROM=['i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii'];
  function parts(body){
    const mm=/^([\s\S]*?)<ol class="mq-parts">([\s\S]*)<\/ol>\s*$/.exec(body);if(!mm)return null;
    const s=mm[2],out=[];let depth=0,start=-1;const re=/<(\/?)(ol|li)\b[^>]*>/g;let t;
    while((t=re.exec(s))){if(t[2]==='ol')depth+=t[1]?-1:1;else if(depth===0){if(!t[1])start=t.index;else if(start>=0){out.push(s.slice(start,re.lastIndex));start=-1}}}
    return {stem:mm[1],parts:out};
  }
  function apply(list){
    let changed=false;
    for(let i=list.length-1;i>=0;i--){const q=list[i],sp=map[q.id];if(!sp)continue;const p=parts(q.body);if(!p)continue;
      if(sp.g.flat().some(k=>k>=p.parts.length))continue;
      const labels=p.parts.map(li=>(/data-l="([^"]*)"/.exec(li)||[])[1]||''),style=labels.every(l=>/^\([a-z]\)$/.test(l))?'a':labels.every(l=>/^\((?:[ivx]+)\)$/.test(l))?'i':null;
      const made=sp.g.map((g,gi)=>{
        const stem=sp.s&&sp.s[gi]?p.stem:'';let body;
        if(g.length===1)body=(stem.trim()?stem+'<br class="mq-pb">':'')+p.parts[g[0]].replace(/^<li\b[^>]*>/,'').replace(/<\/li>$/,'');
        else body=stem+'<ol class="mq-parts">'+g.map((k,j)=>style?p.parts[k].replace(/data-l="[^"]*"/,'data-l="('+(style==='a'?String.fromCharCode(97+j):ROM[j])+')"'):p.parts[k]).join('')+'</ol>';
        const id=crypto.createHash('sha1').update(q.id+':'+g.join(',')).digest('hex').slice(0,12);
        const ref=q.ref?q.ref+' '+g.map(k=>labels[k]).join(''):q.ref;
        return Object.assign({},q,{id,body,ref,shape:shapeOf(body)});
      });
      list.splice(i,1,...made);n++;m+=made.length;changed=true}
    return changed;
  }
  return {apply,count:()=>n,made:()=>m};
}
function build(dir,out,trialDir){
  const banks=[],seen=new Set(),byCourse={},figDir=path.join(out,'fig');let levels=null;
  for(const f of fs.readdirSync(dir).filter(f=>/\.tex$/.test(f)).sort()){
    const tex=fs.readFileSync(path.join(dir,f),'utf8');
    if((tex.match(/\\part\{/g)||[]).length>1)continue; // the combined book: its problems are numbered differently
    for(const q of parse(tex,f,figDir))if(!seen.has(q.id)){seen.add(q.id);(byCourse[q.course]=byCourse[q.course]||[]).push(q)}
    if(!levels)levels=levelsOf(tex);
  }
  // the trial papers join the same banks; their chapters must be the books' topics
  const topics=new Set(Object.values(byCourse).flat().map(q=>q.course+'|'+q.topic)),odd=new Set();let added=0;
  for(const q of trials(trialDir,figDir)){if(!topics.has(q.course+'|'+q.topic))odd.add(q.course+': '+q.topic);if(!seen.has(q.id)){seen.add(q.id);added++;(byCourse[q.course]=byCourse[q.course]||[]).push(q)}}
  if(trialDir)console.log('trial papers: '+added+' added'+(odd.size?'; chapters not in the books: '+[...odd].join('; '):''));
  // extra sets already in bank form (tools/maths-extra/*.json: {source, questions:[{course, topic, subtopic, level, oos, ref, body}]});
  // the id comes from the body, like every other question
  const xDir=path.join(__dirname,'maths-extra');
  if(fs.existsSync(xDir))for(const f of fs.readdirSync(xDir).filter(f=>f.endsWith('.json')).sort()){
    const x=JSON.parse(fs.readFileSync(path.join(xDir,f),'utf8'));let n=0;
    for(const r of x.questions){const id=crypto.createHash('sha1').update('x '+r.body.replace(/\s+/g,' ')).digest('hex').slice(0,12);if(seen.has(id))continue;seen.add(id);n++;
      (byCourse[r.course]=byCourse[r.course]||[]).push({id,course:r.course,topic:r.topic,subtopic:r.subtopic||null,level:r.level,marks:null,
        source:r.source||x.source,ref:r.ref||null,oos:!!r.oos,body:r.body,shape:shapeOf(r.body),set:x.set||'extra'})}
    console.log(f+': '+n+' added')}
  // hand corrections (tools/maths-overrides.json): {id: {level, topic, subtopic, oos, course?}} — re-filing a question
  // never changes its id, so ticks and flags stay with it
  const ovFile=path.join(__dirname,'maths-overrides.json'),ov=fs.existsSync(ovFile)?JSON.parse(fs.readFileSync(ovFile,'utf8')):{};
  // difficulty grades (tools/maths-levels.json, {id: level}): the questions outside the NSW set, graded from their full text against
  // the NSW questions' levels as already corrected (the Advanced and Ext 2 books rate their own questions too high),
  // because the books' own levels are uneven. Hand overrides below still win.
  const lvFile=path.join(__dirname,'maths-levels.json'),lv=fs.existsSync(lvFile)?JSON.parse(fs.readFileSync(lvFile,'utf8')):{};
  for(const list of Object.values(byCourse))for(const q of list)if(lv[q.id])q.level=lv[q.id];
  let applied=0;
  for(const[c,list]of Object.entries(byCourse))for(let i=list.length-1;i>=0;i--){const o=ov[list[i].id];if(!o)continue;
    const{note,drop,...set}=o;applied++;if(drop){list.splice(i,1);continue}Object.assign(list[i],set);
    if(set.course&&set.course!==c){(byCourse[set.course]=byCourse[set.course]||[]).push(list[i]);list.splice(i,1)}}
  if(Object.keys(ov).length)console.log('overrides: '+applied+' of '+Object.keys(ov).filter(k=>k[0]!=='_').length+' applied');
  // questions whose parts are unrelated are split (tools/maths-split.json); the H3 bank, made by its own tool, too
  const sp=splitter();
  for(const list of Object.values(byCourse))sp.apply(list);
  // a question made by a split has its own id: its own grade and corrections
  for(const list of Object.values(byCourse))for(let i=list.length-1;i>=0;i--){const q=list[i],o=ov[q.id];if(lv[q.id])q.level=lv[q.id];if(!o)continue;if(o.drop){list.splice(i,1);continue}const{note,drop,course,...set}=o;Object.assign(q,set)}
  const h3f=path.join(out,'bank-h3.json');if(fs.existsSync(h3f)){const h=JSON.parse(fs.readFileSync(h3f,'utf8'));if(sp.apply(h.questions))fs.writeFileSync(h3f,JSON.stringify(h))}
  console.log('split: '+sp.count()+' questions into '+sp.made()+' (from tools/maths-split.json)');
  for(const[c,list]of Object.entries(byCourse)){
    const name='bank-'+c+'.json';fs.writeFileSync(path.join(out,name),JSON.stringify({v:1,course:c,levels,questions:list}));
    banks.push({file:name,course:c,count:list.length,levels});
  }
  // other banks in the folder (H3, Integration Bee, made by their own tools) are listed too, with their level text:
  // from the bank file, else from the list as it was
  let was=[];try{was=JSON.parse(fs.readFileSync(path.join(out,'banks.json'),'utf8')).banks||[]}catch(_){}
  for(const f of fs.readdirSync(out).filter(f=>/^bank-.+\.json$/.test(f)&&!banks.some(b=>b.file===f)).sort()){
    try{const b=JSON.parse(fs.readFileSync(path.join(out,f),'utf8')),old=was.find(x=>x.file===f)||{};
      banks.push(Object.assign({},old,{file:f,course:b.course||old.course,count:(b.questions||[]).length},b.levels||old.levels?{levels:b.levels||old.levels}:{},b.name||old.name?{name:b.name||old.name}:{}))}catch(e){console.warn(f+': '+e.message)}
  }
  fs.writeFileSync(path.join(out,'banks.json'),JSON.stringify({v:1,banks},null,1));
  return banks;
}
module.exports={parse,htmlOf,pieces,COURSES,trials,csv};
/* node tools/maths-bank.cjs [source folder] [out]          builds the banks
   node tools/maths-bank.cjs --needs [source folder] [out]  lists the problems with drawings
   Default source: ../training/math/Problems in HSC Mathematics. Order: tools/maths-figs.py (included figures),
   tools/maths-tikz.cjs (drawings to SVG), then the build. */
if(require.main===module){
  const a=process.argv.slice(2),listOnly=a[0]==='--needs';if(listOnly)a.shift();
  const dir=a[0]||path.join(__dirname,'..','..','training','math','Problems in HSC Mathematics'),out=a[1]||path.join(__dirname,'..','..','hsc','maths');
  fs.mkdirSync(out,{recursive:true});
  // the B-tier questions: the complete book (training/math/btier-c). The earlier trial sets (btier2, btier3) stay out
  const r=build(dir,out,a[2]||path.join(__dirname,'..','..','training','math','btier-c'));
  if(listOnly)process.stdout.write([...new Set(needs)].join(','));else for(const b of r)console.log(b.file,b.count);
}
