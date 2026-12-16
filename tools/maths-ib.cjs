#!/usr/bin/env node
/* Builds the Integration Bee bank (bank-ib.json) from the OCR of the competition PDFs.
   Usage: node tools/maths-ib.cjs [ocr.jsonl] [fixes.jsonl] [out-dir]
     ocr.jsonl    one line per integral found ({file, page, k, latex}), from training/math/intbee/ib_ocr.py
     fixes.jsonl  corrected LaTeX for misread ones ({crop, latex}, or latex null to drop it)
   Level 1-6 comes from the folder the PDF sits in (Beginner … Olympiad) and the round (qualifier … final); the
   source line from the file name ("MIT 2015.pdf" in QUALIFIERS → "MIT Integration Bee 2015, Qualifier"). */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');

const LEVELS={
  1:'Beginner: a standard integral done with one technique (a substitution, by parts, partial fractions).',
  2:'Beginner+: two techniques in a row, or a standard integral in disguise.',
  3:'Intermediate: needs one idea beyond the textbook (a symmetry, the King\'s rule, a trig identity, long partial fractions).',
  4:'Advanced: clever substitutions, series, or differentiating under the integral sign.',
  5:'Olympiad: several ideas combined; hard definite integrals, floors and nested radicals.',
  6:'Olympiad final: the hardest; special values and functions and long chains of ideas.'};
const TIER={BEGINNER:1,INTERMEDIATE:2,ADVANCED:3,OLYMPIAD:5};
const LATE=/FINALS|SEMIFINALS|QUARTERFINALS|BRACKET/; // the later rounds: one level up
const ROUND={QUALIFIERS:'Qualifier','REGULAR ROUND':'Regular round',QUARTERFINALS:'Quarterfinal',SEMIFINALS:'Semifinal',FINALS:'Final',BRACKET:'Bracket'};
const NAMES={MIT:'MIT Integration Bee',CMM:'Caltech Math Meet',BMT:'Berkeley Math Tournament',SMT:'Stanford Math Tournament',
  CMIMC:'CMIMC',BERKELEY:'Berkeley Integration Bee',COLUMBIA:'Columbia Integration Bee',AUSTRIA:'Austrian Integration Bee',
  BONN:'Bonn Integration Bee',SCRANTON:'University of Scranton Integration Bee',WVU:'West Virginia University Integration Bee',
  WISCONSIN:'University of Wisconsin Integration Bee',SWINBURN:'Swinburne Integration Bee',UNSW:'UNSW Integration Bee',
  BPRP:'blackpenredpen, 100 Integrals',UF:'University of Florida',CCA:'CCA',CMI:'CMI Integration Bee',AKII:'AKII handout',
  KAIZO:'Kaizo',KIAZO:'Kaizo',HMMT:'HMMT',FRESNO:'Fresno State'};

function where(file){
  const p=file.split('/'),name=p[p.length-1].replace(/\.pdf$/i,'');
  const i=p.indexOf('INTEGRALS'),tier=i>=0?p[i+1]:null,round=i>=0&&p.length>i+3?p[i+2]:null;
  let level=TIER[tier]||3;
  if(tier==='INTERMEDIATE'&&round)level=3;                  // university qualifiers
  else if(round&&LATE.test(round))level+=1;
  if(tier==='OLYMPIAD'&&round&&/UK INTEGRATION BEE/.test(round))level=5;
  const w=name.split(/\s+/),key=w[0].toUpperCase();
  let src=NAMES[key]?name.replace(new RegExp('^'+w[0]+(key==='UF'||key==='BPRP'?'\\s+\\d+\\s+(INTEGRALS|PRACTISE)?':''),'i'),NAMES[key]+' '):name;
  const KEEP=/^(CMIMC|HMMT|UNSW|MIT|CMI|BMT|SMT|AKII|CCA|UK|BPRP)$/;
  src=src.replace(/\s+/g,' ').trim().replace(/\b([A-Z]{2,})\b/g,s=>KEEP.test(s)?s:s[0]+s.slice(1).toLowerCase());
  if(round&&/UK INTEGRATION BEE/.test(round))src='UK Integration Bee resource pack, '+src;
  if(round&&ROUND[round])src+=', '+ROUND[round];
  if(!tier)src=name;
  src=src.replace(/_/g,' ').replace(/\s+/g,' ').trim();
  return {level:Math.min(6,level),source:src};
}

function build(ocr,fixes,out){
  // corrections: fixes.jsonl, or every fixes-*.jsonl beside it (the re-read of the flagged crops)
  const fix=new Map(),fdir=path.dirname(fixes);
  for(const f of fs.readdirSync(fdir).filter(f=>/^fixes(-\d+)?\.jsonl$/.test(f)))
    for(const l of fs.readFileSync(path.join(fdir,f),'utf8').split('\n'))if(l.trim()){try{const r=JSON.parse(l);fix.set(r.crop,r.latex)}catch(_){}}
  const katex=require(path.join(__dirname,'..','app','js','vendor','katex-0.16.11','katex.min.js'));
  // checked exactly as the page renders it: with the app's macros (\\Im, \\Re, … are redefined there)
  const MACROS=Function('return '+fs.readFileSync(path.join(__dirname,'..','app','js','maths','maths.js'),'utf8').match(/const MACROS=(\{[\s\S]*?\});/)[1])();
  const ok=t=>{try{katex.renderToString(t,{throwOnError:true,displayMode:true,strict:'ignore',macros:Object.assign({},MACROS)});return true}catch(_){return false}};
  const ANS=/Mark Scheme|Crossnumber|Crossword|ANSWER|SOLUTION/i; // answer sheets: not questions
  const lf=path.join(fdir,'levels.jsonl'),lev=new Map(fs.existsSync(lf)?fs.readFileSync(lf,'utf8').split('\n').filter(Boolean).map(l=>{const r=JSON.parse(l);return[r.crop,r.level]}):[]);
  let dropped=0;const sf=path.join(fdir,'suspect2.jsonl'); // the crops flagged by ib_check.cjs (answer sheets already removed)
  const sus=new Set(fs.existsSync(sf)?fs.readFileSync(sf,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l).crop):[]);
  const rows=fs.readFileSync(ocr,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l)).filter(r=>r.page>=0&&!ANS.test(r.file));
  const qs=[],seen=new Set(),num={};
  for(const r of rows){
    let t=fix.has(r.crop)?fix.get(r.crop):r.latex;if(!t)continue;
    if(sus.has(r.crop)&&!fix.has(r.crop)){dropped++;continue} // flagged and not re-read: left out
    t=t.replace(/\\mathrm\{(cos|sin|tan|ln|log|sec|csc|cot|arccos|arcsin|arctan|sinh|cosh|tanh)\}/gi,(m,c)=>'\\'+c.toLowerCase())
      .replace(/\\rfloor\s*(?:\\mathrm\{n\}|n)\s*(?=\(|\\left\()/g,'\\ln')            // ⌋n( : a misread ln(
      .replace(/(?<![\\a-zA-Z])(Sin|Cos|Tan|Sec|Csc|Cot|Ln)(?=\s*[\(\^{\\])/g,c=>'\\'+c.toLowerCase());
    if(/d\s*X\b/.test(t)||(/\bd\s*x\b/.test(t)&&/(?<![\\a-zA-Z])X(?![a-zA-Z])/.test(t)))t=t.replace(/d\s*X\b/g,"dx").replace(/(?<![\\a-zA-Z])X(?![a-zA-Z])/g,"x"); // a capital X misread for the variable x
    t=t.replace(/\\times(?!\s*\d)/g,' x ').replace(/\\chi\b/g,'x'); // OCR reads the variable x as × or χ
    t=t.replace(/\\mathrm\{d\}/g,'d').replace(/\\,d\s*x/g,'\\,dx').replace(/\s+/g,' ').trim();
    if(!ok(t)){dropped++;continue}
    const norm=r.file+'|'+t.replace(/\s|\\[,;!: ]|\\mathrm|\\left|\\right/g,'');
    if(seen.has(norm))continue;seen.add(norm); // an answer slide repeats its question
    const w=where(r.file);num[r.file]=(num[r.file]||0)+1;
    // a contest's level comes from its round, but its example and warm-up slides are easy: ∫x² dx is not level 6
    const core=t.replace(/\\[,;!: ]|\s|\\mathrm\{d\}|d\s*[a-z]$/g,'');
    if(/^\\int(x\^\{?2\}?|e\^\{x\^\{2\}\}|_\{0\}\^\{1\}S)$/.test(core))continue; // the demo slide, a non-elementary joke, a reference to an earlier answer
    if(/^\\int\\sqrt\{\\tan\(?x\)?\}$/.test(core))w.level=6; // the user's call: ∫√tan x is level 6
    else if(lev.has(r.crop))w.level=lev.get(r.crop); // graded by how hard the integral is, not by the round it came from
    else if(w.level>=5&&core.length<16)w.level=core.length<12?2:3;
    qs.push({id:crypto.createHash('sha1').update('ib '+norm).digest('hex').slice(0,12),course:'ib',topic:'Integration Bee',subtopic:null,
      level:w.level,marks:null,source:w.source,ref:'Q'+num[r.file],oos:false,shape:'short',body:'\\['+t+'\\]',crop:r.crop});
  }
  fs.writeFileSync(path.join(out,'bank-ib.json'),JSON.stringify({v:1,course:'ib',levels:LEVELS,questions:qs.map(({crop,...q})=>q)}));
  console.log('left out (unreadable or not re-read):',dropped);
  if(process.env.IB_MAP)fs.writeFileSync(process.env.IB_MAP,qs.map(q=>JSON.stringify({id:q.id,crop:q.crop,level:q.level,latex:q.body.slice(2,-2)})).join('\n')); // for re-checking against the crops
  return qs;
}
if(require.main===module){
  const root=path.join(__dirname,'..'),d=path.join(root,'..','training','math','intbee');
  const qs=build(process.argv[2]||path.join(d,'all.jsonl'),process.argv[3]||path.join(d,'fixes.jsonl'),process.argv[4]||path.join(root,'..','hsc','maths'));
  const by={};qs.forEach(q=>by[q.level]=(by[q.level]||0)+1);console.log('Integration Bee:',qs.length,'integrals; by level',by);
}
module.exports={build,where,LEVELS};
