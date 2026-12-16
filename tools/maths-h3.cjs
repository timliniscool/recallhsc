#!/usr/bin/env node
/* Builds the H3 bank (bank-h3.json) from the H3 question bank (LaTeX, the exam document class).
   Usage: node tools/maths-h3.cjs [h3.tex] [out-dir]   (defaults: ../training/math/h3_question_bank.tex, ../hsc/maths)
   Same schema as the course banks; course "h3", topic "H3", no subtopic or level. Only the Questions section is read
   (the source's worked solutions are left out), and marks are not kept. Drawings (tikzpicture) are linked to
   maths/fig/h3-<id>[-k].svg when that file exists (made by the figure step). Never part of Generate. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {htmlOf}=require('./maths-bank.cjs');

// \cmd{…} (balanced braces) → open…close, so content holding maths or nested braces keeps its structure
// (only where the content holds maths or a block, i.e. text mode; \textbf{v} inside maths is left alone)
function wrap(s,cmd,open,close){
  const key='\\'+cmd+'{';let i,from=0;
  while((i=s.indexOf(key,from))>=0){let d=0,j=i+key.length-1;
    for(;j<s.length;j++){const c=s[j];if(c==='\\'){j++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)break}
    const inner=s.slice(i+key.length,j);
    if(cmd==='textbf'&&!/[$\\]/.test(inner)){from=j;continue} // plain text: textHtml's own rule handles it
    s=s.slice(0,i)+open+inner+close+s.slice(j+1);from=i+open.length}
  return s;
}
function parse(tex,figDir){
  const a=tex.indexOf('\\begin{questions}'),b=tex.indexOf('\\end{questions}',a);
  let src=tex.slice(a+'\\begin{questions}'.length,b);
  // the paper each question comes from, when the source names it ("% ASRJC 2021 Paper 1"), and its original number
  const has=f=>figDir&&fs.existsSync(path.join(figDir,f));
  const qs=[],seen=new Set();let paper=null;
  const chunks=src.split(/^\\question\b(?:\[\d+\])?/m);
  // the comments just before a question (at the end of the previous chunk) say where it is from
  let meta=chunks[0];
  for(let k=1;k<chunks.length;k++){
    if(/===== BEGIN part_/.test(meta))paper=null; // a new fragment: most don't say which paper they're from
    const pm=meta.match(/^% ([A-Z][A-Za-z]+ 20\d\d [^\n|]*?)\s*$/m);if(pm)paper=pm[1].trim();
    const qm=[...meta.matchAll(/original Q(\d+)/g)].pop();const num=qm?qm[1]:null;
    let raw=chunks[k];
    // what follows the question's own text: the next question's comments
    const tail=raw.match(/(\n%[^\n]*\s*)+$/);meta=tail?tail[0]:'';if(tail)raw=raw.slice(0,tail.index);
    raw=wrap(wrap(raw,'fbox','\\begin{center}','\\end{center}'),'textbf','\u0002','\u0003')
      .replace(/^%.*$/gm,'')
      .replace(/\\renewcommand\{\\(label[a-z]+|arraystretch)\}\{(?:[^{}]|\{[^{}]*\})*\}/g,'').replace(/\\setcounter\{[^}]*\}\{[^}]*\}/g,'')
      .replace(/\\(begin|end)\{subsubparts\}/g,'\\$1{subparts}')
      .replace(/\\hfill\s*\$?\[\d+\]\$?/g,'').replace(/\\droppoints|\\(add)?points/g,'')
      .replace(/\\(sub){0,2}part\b(\[\d+\])?/g,'\\item ')
      .trim();
    if(!raw)continue;
    const norm=raw.replace(/\s+/g,' '),id=crypto.createHash('sha1').update('h3 '+norm).digest('hex').slice(0,12);
    if(seen.has(id))continue;seen.add(id); // a question printed twice in the source
    const cut=j=>`h3-${id}${j?'-'+(j+1):''}.svg`;
    const body=htmlOf(raw.replace(/\\(sub){0,2}part\b(\[\d+\])?/g,'\\item '),{drawing:j=>has(cut(j))?'maths/fig/'+cut(j):null,included:()=>null}).replace(/\u0002/g,'<b>').replace(/\u0003/g,'</b>');
    qs.push({id,course:'h3',topic:'H3',subtopic:null,level:null,marks:null,source:paper||'H3 Mathematics',ref:paper&&num?'Q'+num:null,oos:false,body,
      tikz:(raw.match(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g)||[]).length||undefined});
    drawings.push(...(raw.match(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g)||[]).map((t,j)=>({name:cut(j).replace(/\.svg$/,''),tikz:t})));
  }
  return qs;
}

const drawings=[]; // every tikzpicture, named as the bank links it
/* TikZ → SVG with TinyTeX (latex, then dvisvgm --no-fonts: the glyphs become paths, so no fonts are needed). */
function figures(tex,figDir){
  const {execFileSync}=require('child_process'),os=require('os');
  const bin=process.env.TEXBIN||path.join(os.homedir(),'TinyTeX','bin','windows');
  const pre=(tex.match(/\\use(package|tikzlibrary)(\[[^\]]*\])?\{[^}]*\}/g)||[])
    .filter(l=>!/\{(geometry|hyperref|microtype|fontenc|lmodern|longtable)\}/.test(l)).join('\n');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h3fig-'));let ok=0;const bad=[];
  for(const d of drawings){
    const f=path.join(tmp,d.name);
    fs.writeFileSync(f+'.tex',`\\documentclass[border=2pt]{standalone}\n${pre}\n\\begin{document}\n${d.tikz}\n\\end{document}\n`);
    try{execFileSync(path.join(bin,'latex.exe'),['-interaction=nonstopmode','-halt-on-error',d.name+'.tex'],{cwd:tmp,stdio:'ignore'});
      execFileSync(path.join(bin,'dvisvgm.exe'),['--no-fonts','--exact-bbox','-o',path.join(figDir,d.name+'.svg'),d.name+'.dvi'],{cwd:tmp,stdio:'ignore'});ok++}
    catch(e){const log=fs.existsSync(f+'.log')?fs.readFileSync(f+'.log','utf8'):'';bad.push(d.name+': '+((log.match(/^! .*$/m)||['?'])[0]))}
  }
  console.log(`figures: ${ok} of ${drawings.length} compiled`+(bad.length?'\n  '+bad.join('\n  '):''));
}

if(require.main===module){
  const root=path.join(__dirname,'..'),args=process.argv.slice(2).filter(a=>a!=='--figs');
  const file=args[0]||path.join(root,'..','training','math','h3_question_bank.tex');
  const out=args[1]||path.join(root,'..','hsc','maths');
  const tex=fs.readFileSync(file,'utf8');
  if(process.argv.includes('--figs')){parse(tex,null);fs.mkdirSync(path.join(out,'fig'),{recursive:true});figures(tex,path.join(out,'fig'));drawings.length=0}
  const qs=parse(tex,path.join(out,'fig'));
  fs.writeFileSync(path.join(out,'bank-h3.json'),JSON.stringify({v:1,course:'h3',questions:qs}));
  const figs=qs.reduce((s,q)=>s+(q.tikz||0),0),miss=qs.filter(q=>q.body.includes('Diagram not shown')).length;
  console.log(`H3: ${qs.length} questions, ${figs} drawings (${miss} questions still without their picture)`);
}
module.exports={parse};
