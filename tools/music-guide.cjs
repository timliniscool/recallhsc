#!/usr/bin/env node
/* Builds the Music HSC guide (js/music/guide-docs.json) from the student's Markdown files.

   node tools/music-guide.cjs "<folder with the .md files>" [--workbook "<updated workbook .md>"]

   The text stays verbatim. Only conversion artefacts are cleaned: navigation and video-embed lines, repeated page
   headers, page numbers, stray OCR letters, empty bold markers, bullets glued into one line, broken table rows,
   paragraphs split by a page break, blank answer lines and the score attachments (glyph soup).
   Left out on purpose: the two commercial web articles (MasterClass, School of Composition), Music Concepts Book (a
   Music 1 textbook that repeats the concept guides), ozgy.md (a scraped glossary, mostly production terms),
   motif-development.md (its fourteen techniques are all in the Reference Workbook), and the NESA teacher guide
   (a one-page infographic). Student names and numbers are stripped from the essays. */
'use strict';
const fs=require('fs'),path=require('path');
const SRC=process.argv[2];
const wi=process.argv.indexOf('--workbook'),WORKBOOK=wi>0?process.argv[wi+1]:null; // the student's updated copy of the workbook
if(!SRC||!fs.existsSync(SRC)){console.error('Usage: node tools/music-guide.cjs "<folder with the .md files>"');process.exit(1)}
const OUT=path.join(__dirname,'..','app','js','music','guide-docs.json');

const read=f=>fs.readFileSync(path.isAbsolute(f)?f:path.join(SRC,f),'utf8').replace(/\r\n?/g,'\n').replace(/[\u200b\ufeff\u00ad]/g,'').replace(/\u00a0/g,' ').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').split('\n');
// keep 1-based inclusive line ranges
const keep=(L,...r)=>r.flatMap(([a,b])=>L.slice(a-1,b===undefined?L.length:b));

/* ---------- line-level clean-ups shared by every document ---------- */
function tidy(L,{drop=[]}={}){
  const out=[];
  for(let s of L){
    if(/�{3,}/.test(s))continue;                                   // blank answer lines
    if(/^Music 2 Hub Studied Works Extension Melodic Dictation\s*$/.test(s))continue;
    if(drop.some(re=>re.test(s)))continue;
    s=s.replace(/\*\*\s+\*\*/g,' ').replace(/\*\*\*\*/g,'')            // empty bold
       .replace(/([^\s*])\* \*(?=[^\s*])/g,'$1 ').replace(/(^|\s)\* \*(?=[^\s*])/g,'$1') // italics split in two: "*and * *Strings*"
       .replace(/(?<![^\s(\[])\*\*(\S[^*\n]*?)\s+\*\*/g,'**$1**')                     // "**Beat **" -> "**Beat**"
       .replace(/(^|\s)\*([^*\s][^*\n]*?) +\*(?=[\s.,;:)]|$)/g,'$1*$2*')
       .replace(/(\S) {2,}/g,'$1 ')
       .replace(/^(\s*)- •\s*/,'$1- ').replace(/ - • /g,'\n- ')          // "- • item - • item"
       .replace(/\s+\* \*\s*$/,'').replace(/[ \t]+$/,'');
    // numbered questions run together: "1. What …? 2. Describe …"
    if(/^\s*\d{1,2}\. /.test(s)||/[?)]\s+\d{1,2}\. [A-Z*]/.test(s))s=s.replace(/(?<=[?.)*])\s+(\d{1,2})\. (?=[A-Z*])/g,'\n$1. ');
    out.push(...s.split('\n'));
  }
  return out;
}
// "●​ a ●​ b" and "∙ a ∙ b" bullets in one line -> one list item each
function bullets(L){
  const out=[];
  for(const s of L){
    // U+F0B7 is the Symbol-font bullet Word exports; it showed as a box
    if(/[●∙]/.test(s)&&(/^\s*[●∙]/.test(s)||//.test(s))){
      const parts=s.split(/\s*[●∙]\s*/);
      if(parts[0].trim())out.push(parts[0].trim(),'');
      for(const part of parts.slice(1).filter(x=>x.trim()))out.push('- '+part.trim()),out.push('');
    }else out.push(s);
  }
  return out;
}
// "- a - b - c" glued list items (only where each part starts with a capital letter)
function splitDashItems(L){
  const out=[];
  for(const s of L){
    if(/^- /.test(s)&&/ - (?=[A-Z])/.test(s.slice(2)))s.slice(2).split(/ - (?=[A-Z])/).forEach(p=>out.push('- '+p.trim()));
    else out.push(s);
  }
  return out;
}
// tables: cut cells beyond the header's count (the converter appends the flattened table as an extra cell)
function fixTables(L){
  let n=0;
  return L.map((s,i)=>{
    if(!/^\|/.test(s)){n=0;return s}
    const cells=s.replace(/^\||\|\s*$/g,'').split('|');
    if(!n){n=cells.length;return s}
    return cells.length>n?'|'+cells.slice(0,n).join('|')+'|':s;
  });
}
// join paragraphs that a page break split mid-sentence (the next one starts in lower case)
function joinBroken(L){
  const blocks=[];let cur=[];
  for(const s of L){if(s.trim()==='')(cur.length&&blocks.push(cur),cur=[]);else cur.push(s)}
  if(cur.length)blocks.push(cur);
  const isText=b=>!/^(#|\||>|---)/.test(b[0]);
  const out=[];
  for(const b of blocks){
    const prev=out[out.length-1];
    if(prev&&isText(prev)&&isText(b)&&!/^\s*([-*+]|\d+[.)])\s/.test(b[0])&&/^[a-z]/.test(b[0].trim())&&!/[.!?:;"”]\**$/.test(prev[prev.length-1].trim())){
      prev[prev.length-1]=prev[prev.length-1].trimEnd()+' '+b[0].trim();prev.push(...b.slice(1));
    }else out.push(b.slice());
  }
  return out.map(b=>b.join('\n')).join('\n\n');
}
// headings that are really wrapped sentences (start lower case or with "1.", or very long) -> paragraphs
function demoteHeadings(L){
  return L.map(s=>{const m=s.match(/^#{1,6}\s+(.*)$/);if(!m)return s;const t=m[1].trim();
    if(!t.replace(/[*_\s]/g,''))return '';
    if(/^VERB\b/.test(t))return '**'+t.replace(/\*/g,'')+'**';
    return(/^[a-z(]/.test(t)||/^\d+\.\s/.test(t)||/\?$/.test(t)||t.length>90)?t:s});
}
const finish=(L,o)=>joinBroken(fixTables(demoteHeadings(splitDashItems(bullets(tidy(L,o)))))).replace(/\n{3,}/g,'\n\n').trim()+'\n';

// tables that are really wrapped prose (a cell over 45 characters): read them back row by row
function proseTables(L){
  const out=[];
  for(let i=0;i<L.length;i++){
    if(!/^\|/.test(L[i])){out.push(L[i]);continue}
    const rows=[];while(i<L.length&&/^\|/.test(L[i]))rows.push(L[i++]);i--;
    const cells=rows.filter(r=>!/^\|[\s:|-]+\|?$/.test(r)).map(r=>r.replace(/^\||\|\s*$/g,'').split('|').map(x=>x.trim()));
    const n=cells[0].length;cells.forEach((r,k)=>cells[k]=r.slice(0,n));
    if(cells.some(r=>r.some(c=>c.length>45)))out.push(cells.map(r=>r.filter(Boolean).join(' ')).join(' ').replace(/\s+/g,' '),'');
    else out.push(...fixTables(rows));
  }
  return out;
}

/* ---------- NESA marking-guideline bands -> a Criteria | Marks table ---------- */
function bandTable(items){
  // items: list lines; a band ends at an item that finishes with its marks ("... 17-20") or at a lone "1-4" line
  const rows=[];let cur=[];
  for(let s of items){
    s=s.replace(/^- /,'').trim();if(!s)continue;
    const m=s.match(/^(.*?)\s*(\d{1,2}(?:[-–]\d{1,2})?)$/);
    if(m&&(m[1]===''||/[a-z)]$/i.test(m[1]))&&/\d/.test(m[2])&&(m[1]===''||/\s\d{1,2}([-–]\d{1,2})?$/.test(s))){
      if(m[1])cur.push(m[1]);rows.push([cur,m[2].replace('-','–')]);cur=[];
    }else cur.push(s);
  }
  if(cur.length)rows.push([cur,'']);
  return['| Criteria | Marks |','| --- | --- |',...rows.map(([c,m])=>`| ${c.map(x=>'• '+x.replace(/\s{2,}/g,' ').replace(/\|/g,'/')).join('<br>')} | ${m} |`)];
}
function marking(L){
  // replace each "## Marking guidelines **Criteria** **Marks**" list with a table
  const out=[];
  for(let i=0;i<L.length;i++){
    if(/^## Marking guidelines/.test(L[i])){
      out.push('## Marking guidelines','');
      const items=[];i++;
      while(i<L.length&&!/^#/.test(L[i])){if(L[i].trim())items.push(L[i]);i++}
      i--;out.push(...bandTable(items),'');
    }else out.push(L[i]);
  }
  return out;
}

/* ---------- the documents ---------- */
const HUB=[/^ABC Classic /,/^Stephen Kent - Topic/,/^## Stephen Kent - Topic/,/^String Quartet No\. 16: [IV]+\. \w+ String Quartet/];
const hub=f=>tidy(read(f),{drop:HUB}).map(s=>s.replace(/^(g )+/,'').replace(/\s?·\s?/g,m=>m.trim()?' ':' ').replace(/ {2,}/g,' '));
const docs=[];
const add=(id,group,title,source,md,note)=>docs.push({id,group,title,source,...(note?{note}:{}),md});

/* Marking & exam (NESA) */
const NEWSYL='From the new Music 2 11–12 Syllabus (2025), first examined in 2028. Word limits, marks, exam structure and focus-area wording may not match the current syllabus or your exam; use it to see how essays and answers are judged.';
// exam logistics (playings, pauses, timing, marks) are tied to one syllabus and exam year: left out
const LOGISTICS=[/^Times: /,/will be played (ONE|TWO|THREE|FOUR|FIVE|SIX) times/i,/^You have ONE minute/,/^All instructions, musical examples/,/^The recording will not be stopped/,/^Answer the questions in the spaces/,/^Extra writing space/,/^Manuscript paper is provided/,/^\*\*Total marks/,/^You will have \d+ minutes/,/^The Music 2 HSC examination specifications/,/^In the examination, students will record/,/^Comments in coloured boxes/];
{
  // only the musicology essay: the performance and composition parts don't help with the essay
  let L=tidy(keep(read('music-2-11-12-2025-practical-examination-marking-guidelines.md'),[287]),{drop:[/^Marking Guidelines - HSC practical examinations Page/,/^\*\*\s*NSW Education Standards Authority\s*\*\*$/,/^NSW Education Standards Authority\s*$/,/^\*\*Marking Guidelines - HSC practical examinations\*\*$/,/^## HSC Music 2$/]});
  L=splitDashItems(L);
  L=marking(L);
  add('marking','Marking & exam · NESA','Marking guidelines: submitted musicology essay','NSW Education Standards Authority (NESA), HSC Music 2 11–12 Syllabus (2025): Marking Guidelines – HSC practical examinations (Elective project: Submitted musicology essay). © NESA.',finish(L),NEWSYL);
}
{
  const R=read('music-2-11-12-2025-annotated-sample-examination-materials.md');
  // the paper (questions), then the marking guidelines; the score attachments, excerpt links and mapping grid are left out
  let paper=keep(R,[11,35],[37,187],[196,312]).map(s=>/^(�|# œ)/.test(s)&&/\*\*Question \d ?\*\* \(\d+ marks\)/.test(s)?s.replace(/^.*\*\*Question (\d) ?\*\* \((\d+ marks)\).*$/,'## Question $1 ($2)'):s
    .replace(/\*\*End of Question \d\*\* - \d+ - /,'').replace(/\*\*Question \d+ continues on page \d+\*\* - \d+ - Question \d+ \(continued\)/,'')
    .replace(/\s*- \d+ -\s*$/,'').replace(/^\*\*Question (\d) \*\* \((\d+ marks)\)/,'## Question $1 ($2)')
    .replace(/(\S)\s*\*\*Question (\d)\s*\*\*\s*\((\d+ marks)\)\s*$/,'$1\n\n## Question $2 ($3)'))
    .filter(s=>!/^# [&œ]/.test(s));
  // a converter table that repeats part (b) and the "Bar 33" leftover line
  paper=paper.filter(s=>!/^\| \(b\) \| How do chord/.test(s)&&!/^\*Bar 33\*\.{5,}/.test(s));
  let mg=keep(R,[566,662]).filter(s=>!/^NESA HSC Music 2 Aural Skills Sample Examination Marking Guidelines/.test(s)&&!/^## NSW Education Standards Authority Page/.test(s))
    .map(s=>s.replace(/^# HSC Music 2 Aural Skills Sample Examination \*\*Marking Guidelines - Written Examination \*\*/,'## Marking guidelines: written examination')
      .replace(/^## (Question \d \([a-c]\)|Question \d) \*\*Criteria \*\* \*\*Marks \*\*/,'### $1')
      .replace(/(.)\s*\*\*(Question \d \([a-c]\))\s*\*\*\s*\*\*Criteria\s*\*\*\s*\*\*Marks\s*\*\*\s*$/,'$1\n\n### $2')
      .replace(/\s*\*\*\*Sample answer:\s*\*\*\*\s*$/,'\n\n**Sample answer:**').replace(/\s*\*\*\*Answers could include:\s*\*\*\*\s*$/,'\n\n**Answers could include:**'));
  paper=paper.flatMap(s=>s.split('\n')).map(s=>s.replace(/^(## Question \d) \(\d+ marks\)$/,'$1')).filter(s=>!LOGISTICS.some(re=>re.test(s.trim()))&&!/^\|.*\.{10,}/.test(s)&&!/^\|:--- \|:--- \|:--- \|$/.test(s));
  const L=['## The paper','',...paper,'',...mg];
  add('sample','Marking & exam · NESA','Sample examination: Aural Skills, with sample answers','NSW Education Standards Authority (NESA), Music 2 11–12 (2025) annotated sample examination materials. © NESA. Score attachments, playing and timing instructions, mark allocations and the mapping grid are not reproduced.',finish(splitDashItems(L)),NEWSYL);
}

/* Sculthorpe: String Quartet No. 16 (Music 2 Hub) */
const HUBSRC=t=>`Music 2 Hub: ${t}`;
add('sqabout','Sculthorpe · String Quartet No. 16','About Sculthorpe',HUBSRC('About Sculthorpe'),finish(hub('Music 2 Hub - About Sculthorpe.md').slice(1)));
add('sqgenesis','Sculthorpe · String Quartet No. 16','Genesis of the work',HUBSRC('Genesis of the work'),finish(hub('Music 2 Hub - Genesis of the work.md').slice(1)));
add('sqloneliness','Sculthorpe · String Quartet No. 16','Movement 1: Loneliness',HUBSRC('Movement 1 - Loneliness'),finish(hub('Music 2 Hub - Movement 1 - Loneliness.md').slice(1)));
add('sqfreedom','Sculthorpe · String Quartet No. 16','Movement 5: Freedom',HUBSRC('Movement 5 - Freedom'),finish(hub('Music 2 Hub - Movement 5 - Freedom.md').slice(1)));
{
  const L=hub('Music 2 Hub - Characteristic techniques of Sculthorpe.md');
  L.splice(0,3,'');// "# Characteristic techniques of" / "# Sculthorpe" (title split over two lines)
  add('sqtechniques','Sculthorpe · String Quartet No. 16','Characteristic techniques of Sculthorpe',HUBSRC('Characteristic techniques of Sculthorpe'),finish(L));
}

/* Concepts & analysis */
add('concepts','Concepts & analysis','The Concepts of Music','The Concepts of Music analysis guide',finish(proseTables(read('The Concepts of Music analysis guide.md').slice(1).map(s=>s.replace(/\ufffd/g,'')))));
add('workbook','Concepts & analysis','Concepts and Techniques Reference Workbook','HSC Music 2 Concepts and Techniques Reference Workbook',finish(read(WORKBOOK||'HSC Music 2 Concepts and Techniques Reference Workbook.md').slice(1).map(s=>s.replace(/^# \*\*(.*?)\*\*\s*$/,'## $1'))));
{
  // the converter turned wrapped prose into two-column tables: read them back row by row
  const R=read('Unity & Contrast.md'),L=[];
  for(let i=0;i<R.length;i++){
    const s=R[i];
    if(/^# Senior Music Aural Concepts/.test(s))continue;
    if(i<10)continue; // the table of contents of the chapter
    // the chapter's own section names (from its contents list) as headings
    const H={14:'## Unity',18:'### Unity answer',40:'## Contrast',44:'## Other words',78:'### Contrast answer'};
    if(H[i])L.push(H[i],'');
    if(/^\|/.test(s)){
      const para=[];
      while(i<R.length&&/^\|/.test(R[i])){if(!/^\|[\s:|-]+\|?$/.test(R[i]))para.push(...R[i].replace(/^\||\|\s*$/g,'').split('|').map(x=>x.trim()).filter(Boolean));i++}
      i--;
      // short one-word rows are the sub-headings (Variety, Repetition, …)
      let buf=[];const flush=()=>{if(buf.length)L.push(buf.join(' '),''),buf=[]};
      for(const p of para){if(/^(Variety|Repetition|Variation|Tension|Climax|Interest|Development)$/.test(p)){flush();L.push('### '+p,'')}else buf.push(p)}
      flush();continue;
    }
    // the concept names that start each paragraph inside the long Unity and Contrast passages
    L.push(i===14||i===40?s.replace(/([.?!])\s+(Duration|Pitch: Melody|Pitch: Harmony|Structure|Texture|Tone Colour|Dynamics and Expressive Techniques)\s+(?=[A-Z])/g,'$1\n\n#### $2\n\n'):s);
  }
  add('unity','Concepts & analysis','Unity, contrast and others','Senior Music Aural Concepts (Literacy Works), Chapter 7: Unity, Contrast & Others',finish(L.map(s=>s.replace(/^# Chapter 7$/,'').replace(/^# (PITCH|TONE|DYNAMICS) (.*)$/,(m,a,b)=>'**'+(a+' '+b).replace(/\*/g,'').replace(/\s+/g,' ').trim()+'**'))));
}

/* Aural skills */
{
  const R=read('Top Tier guide to Music 2.md');
  let L=keep(R,[547]).filter(s=>!/^# HSC MUSIC - THE AURAL EXAM\s*$/.test(s));
  // headings split over two lines ("# DYNAMICS AND" / "# EXPRESSIVE TECHNIQUES")
  for(let i=0;i<L.length;i++)if(/^# [A-Z ]+AND$/.test(L[i])){const j=L.findIndex((s,k)=>k>i&&s.trim());if(/^# /.test(L[j])){L[i]=L[i]+' '+L[j].slice(2);L[j]=''}}
  L=L.map(s=>{
    if(/^#/.test(s))return s;
    // a short bold label glued to the end of a line is the next sub-heading ("… descends.** **Harmony**")
    s=s.replace(/\*\*\s+\*\*([A-Z][A-Za-z ]{2,30})\*\*\s*$/,'**\n\n$1:');
    return s.replace(/\*{2,3}/g,'').replace(/\\_/g,'_').replace(/\\\*/g,'*').replace(/^\s+/,'').replace(/\s{2,}/g,' ');
  });
  add('aural','Aural skills','Writing about each concept (aural exam)','Top Tier guide to Music 2: HSC Music, The Aural Exam',finish(L),'Written for the aural exam; the advice on linking every concept to the question, unity, contrast, tension and climax applies to essays too.');
}
add('dictation','Aural skills','Melodic dictation','Melodic Dictation (handout)',finish(read('Melodic Dictation.md').slice(1)));

/* Student essays: lines 99-474 of the file repeat "The Concepts of Music" guide, so only the essays and notes are kept */
{
  const R=read('2025 NSBHS Student Essays.md');
  // "Rêveries - Passions" is a movement title, not two glued bullets: non-breaking spaces keep it together
  const A=keep(R,[1,37]).map(s=>s.replace('Rêveries - Passions','Rêveries - Passions'));
  const B=keep(R,[39,97]).map(s=>s.replace(/^## (?!Wedding Day)/,'### ')),C=keep(R,[476,486]);
  const notes=L=>L.flatMap(s=>{
    if(!/^- /.test(s))return[s];
    // "- a - b" items, and a concept heading glued to the end of the last item ("… sabbath. Tone Colour")
    const parts=s.slice(2).split(/ +- +(?=[A-Z])/);let tail='';
    const m=parts[parts.length-1].match(/^(.*[.!?])\s+(Tone Colour|Texture|Structure|Duration|Pitch|Dynamics(?: and Expressive Techniques)?)$/);
    if(m){parts[parts.length-1]=m[1];tail=m[2]}
    return[...parts.map(p=>'- '+p.trim()),...(tail?['','### '+tail,'']:[])];
  });
  const figs=L=>L.flatMap(s=>{const m=s.match(/^(.*?)\s+((?:Figure \d+(?: \([^)]*\))?\s*)+)$/);return m&&/^\s*●/.test(s)?[m[1],'','*'+m[2].trim()+'*','']:[s]});
  const head=A[0].match(/^(Symphonie Fantastique - Berlioz)\s+(.*)$/);
  const L=['## '+head[1],'',head[2],'',...notes(A.slice(1)),'','---','',...figs(B),'','---','',...figs(C)];
  // privacy: no student names or numbers
  const md=finish(L).replace(/\b(Student|Centre|Candidate)\s+(Number|No\.?)\s*:?\s*\d*/gi,'').replace(/\bNESA number\s*_*/gi,'');
  add('essays','Student work','2025 student essays and notes','2025 NSBHS Student Essays (names and student numbers removed)',md);
}

/* Exemplar essays: clean Markdown already (fenced text-notation figures stay as they are) */
add('exemplars','Student work','Exemplar essays (10/10)','Exemplar essays (transcribed)',read('Exemplar essays (transcribed).md').slice(1).join('\n').trim()+'\n');

/* ---------- the guide as the student sees it: fewer top-level entries, each with one line ---------- */
const byId=Object.fromEntries(docs.map(d=>[d.id,d]));
const shift=md=>md.replace(/^(#{1,5}) /gm,'#$1 ');
// several documents as one, each a top-level section
const merged=(parts)=>parts.map(([id,title])=>'# '+(title||byId[id].title)+'\n\n'+shift(byId[id].md)).join('\n');
const FINAL=[
  {id:'sculthorpe',title:'Sculthorpe — String Quartet No. 16',line:'His background, how the work began, Movements 1 and 5, and his characteristic techniques.',
   source:'Music 2 Hub: About Sculthorpe; Genesis of the work; Movement 1 – Loneliness; Movement 5 – Freedom; Characteristic techniques of Sculthorpe.',
   md:merged([['sqabout'],['sqgenesis'],['sqloneliness'],['sqfreedom'],['sqtechniques']])},
  {...byId.exemplars,line:'Two full-mark essays on Kats-Chernin, Sculthorpe and Ross Edwards, with teacher feedback and the figures.'},
  {...byId.essays,line:'Concept-by-concept notes on Berlioz, Grieg, Kats-Chernin, Sculthorpe and Prokofiev, and an essay paragraph.'},
  {...byId.concepts,line:'Each concept defined, with questions to ask and words for describing effect.'},
  {...byId.workbook,line:'Tables of terms for every concept, analytical ideas and period styles, with space for your examples.'},
  {...byId.unity,line:'How to write about unity and contrast, and about variety, repetition, variation, tension and climax.'},
  {...byId.aural,line:'What an average answer says about each concept, and what a top answer adds.',note:'Written for the aural exam; the advice applies to essays too.'},
  {...byId.dictation,line:'Seven steps for taking melodic dictation, and how to practise.'},
  {id:'nesa',title:'NESA marking guidelines and sample exam',line:'Musicology essay marking criteria, and a sample aural paper with sample answers.',
   source:'NSW Education Standards Authority (NESA): Music 2 11–12 Syllabus (2025) marking guidelines (submitted musicology essay) and annotated sample examination materials. © NESA. Score attachments, timings, marks and the mapping grid are not reproduced.',
   note:'From the new 2025 syllabus (first examined 2028): marks and exam details may differ from yours.',
   md:merged([['marking','Marking guidelines: submitted musicology essay'],['sample','Sample examination: Aural Skills, with sample answers']])},
].map(({id,title,line,source,note,md})=>({id,title,line,source,...(note?{note}:{}),md}));
for(const d of FINAL)if(!/^[a-z]{1,20}$/.test(d.id))throw new Error('bad id '+d.id);
const docsOut=FINAL;
fs.writeFileSync(OUT,JSON.stringify({v:2,docs:docsOut},null,0)+'\n');
console.log(`Wrote ${path.relative(process.cwd(),OUT)}: ${docsOut.length} documents, ${(fs.statSync(OUT).size/1024).toFixed(0)} KB`);
