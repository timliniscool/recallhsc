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
  if(/<(transpose|words|repeat)>|XML (has|files?)/.test(s)&&/^\s*-/.test(s))continue; // notes on the file encoding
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
const WORKS=[
  ['an-lon','Sculthorpe, Loneliness: score analysis','String Quartet No. 16, I. The quotations to learn, then the whole movement bar by bar.'],
  ['an-fre','Sculthorpe, Freedom: score analysis','String Quartet No. 16, V. The quotations to learn, then the whole movement bar by bar.'],
  ['an-man2','Kats-Chernin, Re-Invention No. 2: score analysis','Re-Inventions No. 2. The quotations to learn, then the whole piece bar by bar.'],
  ['an-fau','Fauré, Élégie: score analysis','Solo piano arrangement. The quotations to learn, then the whole piece bar by bar.'],
];
const newDocs=[{id:'an-guide',group:'Score analysis',title:'Writing about the scores',
  line:'How to use the score analyses, NESA marking language, the Sculthorpe synthesis and essay plans.',source:SRC_LINE,
  md:tidyMd([...lift(secs.s1||[],1),...lift(secs.s2||[],1),...lift(secs.s5||[],1),...lift(secs.s6||[],1)])}];
WORKS.forEach(([id,title,line],k)=>{
  const bank=(secs['w3'+(k+1)]||[]).slice(1),ana=(secs['w4'+(k+1)]||[]).slice(1);
  newDocs.push({id,group:'Score analysis',title,line,source:SRC_LINE,
    md:tidyMd(withScores(['# Quotations to learn','',...lift(bank,2),'',...lift(ana,3)]))});
});
// ---------- the guide's order: Top Tier guide, score analyses, notes, then the 2025 student essays ----------
const data=JSON.parse(fs.readFileSync(OUT,'utf8'));
const old=data.docs.filter(d=>!/^(analysis|an-)/.test(d.id));
const by=Object.fromEntries(old.map(d=>[d.id,d]));
const aural=by.aural;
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
