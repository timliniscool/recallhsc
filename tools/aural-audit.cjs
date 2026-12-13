'use strict';
/* RecallHSC Music · audit of the Aural dictation library (app/js/aural/library.json).
     node tools/aural-audit.cjs            lists the excerpts with a problem
     node tools/aural-audit.cjs --mark     also sets "hidden": "<reason>" on them in the library (kept, not deleted;
                                           js/aural/aural.js leaves hidden excerpts out of rotation), and clears it
                                           on any that no longer have a problem
   Problems: an answer with fewer than 2 notes; a given sheet (what the student starts from) with no bars or no
   pitched note (blank, or rhythm only);
   audio missing, empty or under 3 s. The audio length is read from the MP3's first frame (bitrate) and file size. */
const fs=require('fs'),path=require('path');
const APP=path.join(__dirname,'..','app'),LIB=path.join(APP,'js','aural','library.json');

// notes in the compact notation (js/aural/notation.js): a pitch like C5q, F#4e., Bb3h; not rests (R, r…), not "_"
const notes=s=>(String(s||'').match(/(^|[\s|(\[{])[A-G](#{1,2}|b{1,2}|n)?\d[a-z]*\.*/g)||[]).length;
const answerNotes=it=>notes(it.music)+(it.parts||[]).reduce((n,p)=>n+notes(p.music||p),0);

// an MP3's length: its frame header's bitrate and the file size (constant bitrate is close enough here)
const RATES={1:[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],2:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
function mp3Seconds(f){
  const b=fs.readFileSync(f);let i=0;
  if(b.slice(0,3).toString()==='ID3')i=10+((b[6]&127)<<21|(b[7]&127)<<14|(b[8]&127)<<7|(b[9]&127));
  for(;i<b.length-4;i++)if(b[i]===0xff&&(b[i+1]&0xe0)===0xe0){
    const v=(b[i+1]>>3)&3,br=(b[i+2]>>4)&15,kb=(v===3?RATES[1]:RATES[2])[br];
    if(kb)return (b.length-i)*8/(kb*1000);
  }
  return 0;
}

function audit(lib){
  const out=[];
  for(const it of lib.items){
    const why=[];
    const a=answerNotes(it),g=notes(it.blank&&it.blank.music),bars=it.blank&&it.blank.bars;
    if(a<2)why.push(a?'answer has 1 note':'answer score is empty');
    if(!it.blank||!bars)why.push('no given sheet');
    // no starting pitch: the student has nothing to work from (an HSC sheet gives at least the first note)
    else if(!g){const rh=/(^|[\s|(\[{~])X/.test(it.blank.music);
      why.push((rh?'given sheet has rhythm only, no starting pitch':'given sheet is empty (blank bars only)')+((it.given|0)>0?` (the data says it gives ${it.given})`:''))}
    const f=path.join(APP,'audio','dictation',it.id+'.mp3');
    if(!fs.existsSync(f))why.push('audio missing');
    else{const s=mp3Seconds(f);if(!s)why.push('audio unreadable');else if(s<3)why.push('audio only '+s.toFixed(1)+' s')}
    out.push({id:it.id,source:it.title,answer:a,given:g,why});
  }
  return out;
}
module.exports={notes,audit,mp3Seconds};

if(require.main===module){
  const lib=JSON.parse(fs.readFileSync(LIB,'utf8')),r=audit(lib),bad=r.filter(x=>x.why.length);
  console.log(`${lib.items.length} excerpts, ${bad.length} with a problem`);
  for(const x of bad)console.log(`${x.id}\t${x.source}\t${x.why.join('; ')}`);
  if(process.argv.includes('--mark')){
    const byId=new Map(bad.map(x=>[x.id,x.why.join('; ')]));let n=0;
    for(const it of lib.items){const w=byId.get(it.id);if(w){if(it.hidden!==w){it.hidden=w;n++}}else if(it.hidden){delete it.hidden;n++}}
    const raw=fs.readFileSync(LIB,'utf8'),crlf=raw.includes('\r\n'),ind=/^\{\n(\s+)/.exec(raw.replace(/\r\n/g,'\n'));
    let s=JSON.stringify(lib,null,ind?ind[1]:undefined)+(raw.endsWith('\n')?'\n':'');if(crlf)s=s.replace(/\n/g,'\r\n');
    fs.writeFileSync(LIB,s);console.log(n+' changed in the library');
  }
}
