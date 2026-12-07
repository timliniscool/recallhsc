#!/usr/bin/env node
/* Adds (or replaces) the "Score analysis and essay evidence" document in js/music/guide-docs.json.

   node tools/music-guide-analysis.cjs "<HSC Music 2 Score Analysis and Essay Evidence.md>"

   The text stays as written. Left out: the compiling note, the contents list (the guide has its own), the note about
   correcting the study transcription, every "Verification and provenance" line, the source-reading lists and the
   verification appendix (file paths and working notes, not study material). In-page links become plain text. */
'use strict';
const fs=require('fs'),path=require('path');
const SRC=process.argv[2];
if(!SRC||!fs.existsSync(SRC)){console.error('Usage: node tools/music-guide-analysis.cjs "<analysis .md>"');process.exit(1)}
const OUT=path.join(__dirname,'..','app','js','music','guide-docs.json');
const L=fs.readFileSync(SRC,'utf8').replace(/\r\n?/g,'\n').split('\n');

// drop whole sections: from a heading to the next heading of the same or a higher level
const DROP=[/^## Contents/,/^### 1\.3 Transcription correction/,/^#### 4\.\d+\.1[01] (Sources consulted|Disputed details)/,/^## 7\. Source coverage/];
const out=[];let skip=0;
for(let i=0;i<L.length;i++){
  let s=L[i];
  const h=s.match(/^(#{1,6}) /);
  if(skip&&h&&h[1].length<=skip)skip=0;
  if(skip)continue;
  if(h&&DROP.some(re=>re.test(s))){skip=h[1].length;continue}
  if(i===0)continue;                                   // the title: the guide shows its own
  if(/^Compiled \d/.test(s))continue;
  if(/^<a id=/.test(s.trim()))continue;                // anchors (the renderer escapes HTML)
  if(/^\[↑ bank\]/.test(s.trim()))continue;
  // a "Verification and provenance" item, with any lines indented under it
  const v=s.match(/^(\s*)- \*\*Verification( and provenance)?:\*\*/);
  if(v){const ind=v[1].length;while(i+1<L.length&&/^\s+\S/.test(L[i+1])&&L[i+1].match(/^\s*/)[0].length>ind)i++;continue}
  // list items and lines that are only file paths or working notes
  if(/^\s*- .*(`[^`]*[\/][^`]*`|\.png|dump\.py|grid\.py)/.test(s)&&!/Musical quotation/.test(s))continue;
  s=s.replace(/ \(`Transcription[^`]*`[^)]*\)/g,'').replace(/;? ?viola corrections[^|]*verified \([^)]*\)/g,'');
  if(/<(transpose|words|repeat)>|\bXML (has|files?)\b/.test(s)&&/^\s*-/.test(s))continue; // notes on the file encoding
  s=s.replace(/\|: (.*?) :\|/g,'‖: $1 :‖');
  if(/^- \*\*(Recordings|Claim labels|NSBHS status)\.\*\*/.test(s))continue;
  // 1.1 table: drop the file-name column
  if(/^\|( Topic \(2009|---| \*\*Mandatory| \*\*Additional)/.test(s)){const c=s.split('|');if(c.length===7){c.splice(3,1);s=c.join('|')}}
  // the quotation bank: each entry's quotation and "Proves" line on its own line, not run into the heading
  if(/^ {2}(`|\*Proves:\*)/.test(s))s='  - '+s.trim();
  s=s.replace(/dossier/g,'guide')
     .replace(/\s*\*\*Verification:\*\*.*$/,'')
     .replace(/\s*\(recording not verified\)/g,'').replace(/ \(calibration §\d\)/g,'')
     .replace(/\[([^\]]+)\]\(#[^)]*\)/g,'$1')            // in-page links -> their text
     .replace(/\[`([^`]+)`\]\([^)]*\)/g,'$1');
  out.push(s);
}
// ---------- split: the guide-wide sections, then one document per work ----------
const SRC_LINE='HSC Music 2 Score Analysis and Essay Evidence (November 2026), from study transcriptions of the scores.';
const secs={};let cur='pre';
for(const s of out){
  let m;
  if((m=s.match(/^## (\d)\. /)))cur='s'+m[1];
  else if((m=s.match(/^### ([34])\.(\d) /)))cur='w'+m[1]+m[2];
  else if(/^## /.test(s))cur='x';
  (secs[cur]=secs[cur]||[]).push(s);
}
// one heading level up: ### -> #, #### -> ## …
const lift=(L,n)=>L.map(s=>s.replace(/^(#{2,6}) (?:\d+(?:\.\d+)*\.? )?/,(m,h)=>'#'.repeat(Math.max(1,h.length-n))+' '));
// an engraved example right under each evidence card's heading ("##### LON-01 · …")
const scores=fs.existsSync(path.join(path.dirname(OUT),'guide-scores.json'))?JSON.parse(fs.readFileSync(path.join(path.dirname(OUT),'guide-scores.json'),'utf8')).ex:{};
let engraved=0;
const withScores=L=>L.flatMap(s=>{const m=s.match(/^#+ ([A-Z0-9]+-\d\d) ·/);if(m&&scores[m[1]]){engraved++;return[s,'',`::score ${m[1]}`,'']}return[s]});
const tidyMd=L=>L.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n';

/* ---------- plain words: the analysis was written in a shorthand no one reads aloud ---------- */
const half=s=>s.replace(/(\d)\.5\b/g,'$1½').replace(/(\d)\.25\b/g,'$1¼').replace(/(\d)\.75\b/g,'$1¾').replace(/\b0½/g,'½');
function plain(s){
  if(/^::/.test(s))return s;
  return s
    .replace(/:? ?`[^`]*`/g,'')                                         // shorthand quotations: the engraving shows the notes
    .replace(/\bSQ16\b/g,'String Quartet No. 16')
    .replace(/\bbb\. ?(?=\d)/g,'bars ').replace(/\bb\. ?(?=\d)/g,'bar ').replace(/\bmm?\. (?=\d)/g,'bar ')
    .replace(/\bcr\. ?([\d.]+(?:\s?[–-]\s?[\d.]+)?)/g,(m,n)=>'crotchet '+half(n))
    .replace(/\bbeats? ([\d.]+(?:\s?[–-]\s?[\d.]+)?)/g,(m,n)=>m.replace(n,half(n)))
    .replace(/\bVln I\b/g,'violin 1').replace(/\bVln II\b/g,'violin 2').replace(/\bVla?\b(?!\.)/g,'viola').replace(/\bVc\b/g,'cello')
    .replace(/\bRec\b/g,'recorder').replace(/\bRH\b/g,'right hand').replace(/\bLH\b/g,'left hand')
    .replace(/\b([A-G])b(?=\d|[–\-\s,.;:)/+]|$)/g,'$1♭').replace(/\b([A-G])#/g,'$1♯')
    .replace(/(^|[^\w])Hub\b/g,'$1Music 2 Hub').replace(/Music 2 Music 2 Hub/g,'Music 2 Hub')
    .replace(/(\S) {2,}/g,'$1 ').replace(/(\S)\s+([.,;])/g,'$1$2')
    .replace(/(^|[.!?] |\*\* )(bars?|crotchet)\b/g,(m,p,w)=>p+w[0].toUpperCase()+w.slice(1));
}
const WORKNAME=/^(?:Sculthorpe )?(?:String Quartet No\. 16|SQ16),? (?:I\. Loneliness|V),? |^\*Élégie\* arr\. Athilat, /;
// "Quotations to learn": a heading, the engraving, where it is, what it shows
function bankMd(L){
  const out=[];
  for(const s of L){
    let m;
    if((m=s.match(/^- \*\*([A-Z0-9]+-\d\d) · (.+?)\*\* — (.*?)\s*$/))){
      out.push('',`## ${m[2]}`,'');
      if(scores[m[1]]){engraved++;out.push(`::score ${m[1]}`,'')}
      out.push(`**Where:** ${m[3].replace(WORKNAME,'')}`,'');continue;
    }
    if(/^\s+- `/.test(s))continue;
    if((m=s.match(/^\s+- \*Proves:\* (.*)$/))){out.push(`**What it shows:** ${m[1]}`,'');continue}
    out.push(s);
  }
  return out;
}
// the evidence cards: plain labels, no shorthand line; the engraving only where the bank above doesn't show it
const LABELS=[['Location','Where'],['What to spot','Look for'],['What to hear','Listen for'],['Comparison','Compare'],['What it proves','What it shows'],['Essay uses','Use it for'],['Uncertainty','Not certain']];
function cardsMd(L,inBank){
  const out=[];
  for(let s of L){
    let m;
    if((m=s.match(/^(#+) ([A-Z0-9]+-\d\d) · (.*)$/))){
      out.push(`${m[1]} ${m[3]}`);
      if(scores[m[2]]&&!inBank.has(m[2])){engraved++;out.push('',`::score ${m[2]}`)}
      continue;
    }
    if(/^- \*\*Musical quotation:\*\*/.test(s))continue;
    s=s.replace(/ \*\*Quotation:\*\*.*$/,'');
    for(const [a,b] of LABELS)s=s.replace(new RegExp(`^(\\s*- )\\*\\*${a}:\\*\\*`),`$1**${b}:**`);
    out.push(s);
  }
  return out;
}
const WORKS=[
  ['an-lon','Sculthorpe, Loneliness: score analysis','String Quartet No. 16, I. The quotations to learn, then the whole movement bar by bar.'],
  ['an-fre','Sculthorpe, Freedom: score analysis','String Quartet No. 16, V. The quotations to learn, then the whole movement bar by bar.'],
  ['an-man2','Kats-Chernin, Re-Invention No. 2: score analysis','Re-Inventions No. 2. The quotations to learn, then the whole piece bar by bar.'],
  ['an-fau','Fauré, Élégie: score analysis','Solo piano arrangement. The quotations to learn, then the whole piece bar by bar.'],
];
const newDocs=[{id:'an-guide',group:'Score analysis',title:'Writing about the scores',
  line:'How to use the score analyses, NESA marking language, the Sculthorpe synthesis and essay plans.',source:SRC_LINE,
  md:tidyMd([...lift(secs.s1||[],1),...lift(secs.s2||[],1),...lift(secs.s5||[],1),...lift(secs.s6||[],1)]
    .filter(s=>!/^- \*\*(Quotation lines|Quote IDs)\.\*\*/.test(s)&&!/^\s+- (Dots|Ties|Rests|Grace notes|Tuplets|Chords|A line labelled|`LON-`|Numbers 01|Every ID)/.test(s)).map(plain))}];
WORKS.forEach(([id,title,line],k)=>{
  const bank=(secs['w3'+(k+1)]||[]).slice(1),ana=(secs['w4'+(k+1)]||[]).slice(1);
  const inBank=new Set(bank.map(s=>(s.match(/^- \*\*([A-Z0-9]+-\d\d) ·/)||[])[1]).filter(Boolean));
  const body=lift(ana,3).map(s=>s.replace(/^# Complete bar ledger$/,'# Bar-by-bar reference').replace(/^# Priority quotations$/,'# The quotations in detail').replace(/^# Extended evidence bank$/,'# More evidence'));
  newDocs.push({id,group:'Score analysis',title,line,source:SRC_LINE,
    md:tidyMd([...['# Quotations to learn','',...bankMd(bank)],'',...cardsMd(body,inBank)].map(plain))});
});
// ---------- the plain-English rewrites (one .md per document, written from the text above; --rewrites <folder>) ----------
{const ri=process.argv.indexOf('--rewrites'),RW=ri>0?process.argv[ri+1]:null;
 const MAP={'an-lon':'LON','an-fre':'FRE','an-man2':'MAN2','an-fau':'FAU'};
 for(const d of newDocs){
   if(RW&&fs.existsSync(path.join(RW,d.id+'.md'))){
     const md=fs.readFileSync(path.join(RW,d.id+'.md'),'utf8').replace(/\r\n?/g,'\n').replace(/^# .*\n+/,'');
     const want=(d.md.match(/^::score .+$/gm)||[]).sort().join(),got=(md.match(/^::score .+$/gm)||[]).sort().join();
     if(want!==got)console.warn(`${d.id}: the rewrite's examples differ from the original (${got.split(',').length} vs ${want.split(',').length})`);
     d.md=md.trim()+'\n';
   }
   if(MAP[d.id])d.md=`::map ${MAP[d.id]}\n\n`+d.md;
 }}
// ---------- the guide's order: Top Tier guide, score analyses, notes, then the 2025 student essays ----------
const data=JSON.parse(fs.readFileSync(OUT,'utf8'));
const old=data.docs.filter(d=>!/^(analysis|an-)/.test(d.id));
const by=Object.fromEntries(old.map(d=>[d.id,d]));
const aural=by.aural;
// the Top Tier guide, formatted (introduction, past HSC questions, the concept pages; the author's words kept)
{const ri=process.argv.indexOf('--rewrites'),RW=ri>0?process.argv[ri+1]:null,f=RW&&path.join(RW,'aural.md');
 if(aural&&f&&fs.existsSync(f)){aural.md=fs.readFileSync(f,'utf8').replace(/\r\n?/g,'\n').trim()+'\n';
   aural.source='Top Tier guide to Music 2: HSC Music, The Aural Exam (introduction, past HSC questions and the concept pages)';delete aural.note}}
if(aural){aural.title='Top Tier guide to Music 2';aural.group='Top Tier guide';
  aural.line='The aural exam, concept by concept: what to listen for and how to write about it. The best place to start.'}
const essays=by.essays;
if(essays){essays.group='2025 NSBHS student essays';
  essays.line='Student essays and notes from 2025. They contain errors: check every claim against the score analyses.'}
const rest=old.filter(d=>d!==aural&&d!==essays).map(d=>({...d,group:'Notes and guides'}));
data.docs=[...(aural?[aural]:[]),...newDocs,...rest,...(essays?[essays]:[])];
// write beside it, then swap (the file can be briefly locked on Windows while the dev server reads it)
{const tmp=OUT+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data));
 for(let k=0;;k++){try{fs.renameSync(tmp,OUT);break}catch(e){if(k>=20)throw e;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250)}}}
console.log('engraved cards:',engraved,'; docs:',data.docs.map(d=>d.id+'('+Math.round(d.md.length/1024)+'K)').join(' '));
