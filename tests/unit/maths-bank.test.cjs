'use strict';
/* The Maths add-on's bank builder (tools/maths-bank.cjs) and the merge of its ticks and flags across devices. */
const test=require('node:test'),assert=require('node:assert');
const {parse,htmlOf}=require('../../tools/maths-bank.cjs');
const C=require('../../app/js/sync/conflict.js');

const TEX=String.raw`\documentclass{book}\begin{document}
\NewDocumentEnvironment{problem}{m m m}{x}{y}
\part{Mathematics Extension 2}
\chapter{The nature of proof}
\section{The language of proof}
\subsection*{Level 2}
\begin{problem}{HSC}{2017 Q13(a)}{}
Show that $\dfrac{r+s}{2}\geq\sqrt{rs}$ for $r\geq0$.
\begin{parts}
\item[2] Prove that $a=c$, where $a<b$.
\item[3] Hence show \[ b\geq 6. \]
\end{parts}
\end{problem}
\chapter{Complex numbers}
\section{Level 4}
\begin{problem}{NSW}{EXT2\#5}{oos}
Find all $z$ with $z^3=1$.

\begin{tikzpicture}\draw (0,0)--(1,1);\end{tikzpicture}
\end{problem}
\end{document}`;

test('the structure: course, topic, subtopic, level, source, reference, out of syllabus, marks from numbered parts',()=>{
  const q=parse(TEX,'t.tex');
  assert.strictEqual(q.length,2);
  assert.deepStrictEqual([q[0].course,q[0].topic,q[0].subtopic,q[0].level,q[0].source,q[0].ref,q[0].oos,q[0].marks],['mx2','The nature of proof','The language of proof',2,'HSC','2017 Q13(a)',false,5]);
  assert.deepStrictEqual([q[1].topic,q[1].subtopic,q[1].level,q[1].oos,q[1].marks],['Complex numbers',null,4,true,null]);
  assert.match(q[1].body,/Diagram not shown/); // drawings LaTeX makes can't be shown: a note instead
});

test('the body: wording kept, maths left for KaTeX (escaped for HTML), lists become lists',()=>{
  const h=htmlOf('Let \\textbf{all} ``these\'\' hold: $a<b$ and \\begin{align*} x&=1\\\\ y&=2 \\end{align*} \\begin{parts}\\item one \\item two\\end{parts}');
  assert.match(h,/Let <b>all<\/b> “these” hold: \$a&lt;b\$/);
  assert.match(h,/\\\[\\begin\{aligned\} x&amp;=1\\\\ y&amp;=2 \\end\{aligned\}\\\]/);
  assert.match(h,/<ol class="mq-parts"><li>one <\/li><li>two<\/li><\/ol>/);
});

test('ids come from the question itself: moving it to another topic or level keeps the same id',()=>{
  const a=parse(TEX,'t.tex')[0],moved=parse(TEX.replace('\\subsection*{Level 2}','\\subsection*{Level 5}').replace('The nature of proof','Proof'),'t.tex')[0];
  assert.strictEqual(a.id,moved.id);assert.match(a.id,/^[0-9a-f]{12}$/);
});

test('ticks and flags from two devices add up; the later change to a question wins; junk is dropped',()=>{
  const m=C.mergeMarks({a1:[1,100],b2:[2,100],c3:[1,300]},{a1:[0,200],d4:[3,50],c3:[2,250],'__proto__':[1,1],bad:[9,1],x:'no'});
  assert.deepStrictEqual(m,{a1:[0,200],b2:[2,100],c3:[1,300],d4:[3,50]});
  const p=C.mergePrefs({mode:'standard',mq:{a1:[1,5]}},{mode:'strict',mq:{b2:[2,6]}},false);
  assert.deepStrictEqual([p.mode,p.mq],['strict',{a1:[1,5],b2:[2,6]}]);
});

test('trial papers: \\href refs become ref + url, the CSV gives source, question and multiple choice',()=>{
  const B=require('../../tools/maths-bank.cjs');
  const tex='\\part{Mathematics Advanced}\\chapter{Working with functions}\\section{Level 1}\n\\begin{problem}{North Sydney Girls}{\\href{https://x.example/p.pdf}{2023 Trial Q3}}{}\nWhat is $1+1$?\n\\end{problem}\n\\begin{problem}{Riverview}{\\href{https://x.example/r.pdf}{2022 Trial Q16(c)}}{}\nFind $x$.\n\\end{problem}';
  const rows=new Map(B.csv('problem,format,school or competition,year,paper,original question\n1.1,Multiple choice,North Sydney Girls,2023,Trial,Q3\n"1.2","Written response","Riverview, Sydney",2022,Trial,Q16(c)\n').map(r=>[r.problem,r]));
  const [a,b]=B.parse(tex,'t.tex',null,null,{tag:'t',set:'trial',rows});
  assert.deepStrictEqual([a.source,a.ref,a.url,a.shape,a.set],['North Sydney Girls 2023 Trial','Q3','https://x.example/p.pdf','mc','trial']);
  assert.deepStrictEqual([b.source,b.ref,b.shape],['Riverview, Sydney 2022 Trial','Q16(c)','short']);
});

test('maths is left untouched by the text rules (\\text, \\quad, blank lines)', () => {
  const { htmlOf } = require('../../tools/maths-bank.cjs');
  const h = htmlOf('so \\[ a \\quad\\text{and}\\quad b \\] and $P(X=x)$ with \\textbf{bold}');
  assert.ok(h.includes('\\quad\\text{and}\\quad'), h);
  assert.ok(h.includes('$P(X=x)$') && h.includes('<b>bold</b>'), h);
});
