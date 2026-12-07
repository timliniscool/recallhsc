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
  s=s.replace(/dossier/g,'guide')
     .replace(/\s*\*\*Verification:\*\*.*$/,'')
     .replace(/\s*\(recording not verified\)/g,'')
     .replace(/\[([^\]]+)\]\(#[^)]*\)/g,'$1')            // in-page links -> their text
     .replace(/\[`([^`]+)`\]\([^)]*\)/g,'$1');
  out.push(s);
}
const md=out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n';
const doc={id:'analysis',title:'Score analysis and essay evidence',
  line:'Sculthorpe I and V, Kats-Chernin Re-Invention No. 2 and Fauré Élégie, bar by bar, with quotations and essay plans.',
  source:'HSC Music 2 Score Analysis and Essay Evidence (November 2026), from study transcriptions of the four scores.',md};
const data=JSON.parse(fs.readFileSync(OUT,'utf8'));
data.docs=data.docs.filter(d=>d.id!=='analysis');
data.docs.unshift(doc);
fs.writeFileSync(OUT,JSON.stringify(data));
console.log('analysis:',out.length,'lines,',Math.round(md.length/1024),'KB; docs:',data.docs.map(d=>d.id).join(' '));
