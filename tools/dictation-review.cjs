#!/usr/bin/env node
/* Builds tools/dictation-review.html: every dictation-library excerpt (app/js/aural/library.json) with the answer image
   from the original collection next to this site's Verovio rendering of the transcription, its source line, the notes
   the transcriber left, and (if given) the automatic audio check. For checking transcriptions by eye; never published
   (tools/ is not part of the site, and the HTML is git-ignored because it points at the collection's images).

   Usage: node tools/dictation-review.cjs <folder with <id>-answer.png images> [audio-check.json]
     the images are the collection's answer sheets (PNG, or PDFs rendered to PNG, named <id>-answer.png, <id>-answer-p2.png …)
     audio-check.json: {id: {own, null, ratio}} from the chroma alignment check (lower ratio = closer match) */
'use strict';
const fs=require('fs'),path=require('path'),url=require('url');
const M=require('../app/js/music/figure.js');require('../app/js/music/render.js');require('../app/js/music/match.js');require('../app/js/music/score.js');
const A=require('../app/js/aural/notation.js');
const V=require('../tests/helpers/vrv.cjs');
(async()=>{
  const imgDir=process.argv[2];if(!imgDir){console.error('usage: node tools/dictation-review.cjs <image folder> [audio-check.json]');process.exit(1)}
  const check=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],'utf8')):{};
  const lib=JSON.parse(fs.readFileSync(path.join(__dirname,'..','app','js','aural','library.json'),'utf8'));
  const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const imgs=fs.readdirSync(imgDir);
  let rows='';
  for(const e of lib.items){
    const r=A.libFigure(e);
    let svg;try{svg=(await V.toSVG(M.toMEI(r.fig),{scale:40,pageWidth:2200,breaks:'auto'})).replace(/^<\?xml[^>]*>/,'')}catch(err){svg='<p class="err">render failed: '+esc(err.message)+'</p>'}
    const pics=imgs.filter(f=>f.startsWith(e.id+'-answer')).sort().map(f=>`<img src="${url.pathToFileURL(path.resolve(imgDir,f)).href}" alt="answer ${esc(f)}">`).join('')||'<p class="err">no answer image</p>';
    const c=check[e.id],flag=c&&c.ratio>.85;
    rows+=`<section id="${esc(e.id)}" class="${flag?'flag':''}"><h2>${e.n}. ${esc(e.title)} <small>${esc(e.id)}</small></h2>
<p class="src">${esc([e.composer,e.work,e.performer,e.instrument].filter(Boolean).join(' · '))} · Year ${e.year} · ${esc(e.topic)} · ${esc(e.time)} · key ${e.key} ${esc(e.mode)} · ${esc(e.clef)} · given ${e.given}${c?` · audio check ${c.ratio} ${flag?'<b>CHECK</b>':''}`:''}</p>
${e.note?`<p class="note">${esc(e.note)}</p>`:''}
<div class="pair"><div><h3>Provided answer</h3>${pics}</div><div class="vrv"><h3>This site (Verovio)</h3>${svg}</div></div>
<details><summary>Text notation</summary><pre>${esc(e.music||(e.parts||[]).map(p=>p.name+': '+p.music).join('\n'))}</pre></details></section>`;
  }
  const flagged=lib.items.filter(e=>check[e.id]&&check[e.id].ratio>.85).map(e=>`<a href="#${esc(e.id)}">${e.n}</a>`).join(' ');
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dictation review</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:15px/1.45 system-ui,sans-serif;margin:0 auto;max-width:1400px;padding:16px;color:#111;background:#fafafa}section{background:#fff;border:1px solid #ddd;border-radius:10px;padding:12px 16px;margin:16px 0}section.flag{border-color:#d97706;box-shadow:0 0 0 2px #fde68a}h2{margin:0;font-size:17px}h2 small{color:#888;font-weight:400}h3{margin:0 0 4px;font-size:13px;color:#555}.src{color:#444;margin:4px 0}.note{color:#7a5a00;background:#fffbea;padding:6px 8px;border-radius:6px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}.pair img{max-width:100%;display:block;margin-bottom:6px;border:1px solid #eee}.vrv svg{width:100%;height:auto}.err{color:#b91c1c}pre{white-space:pre-wrap;font-size:12px}@media(max-width:900px){.pair{grid-template-columns:1fr}}</style></head>
<body><h1>Dictation library review (${lib.items.length} excerpts)</h1><p>Left: the collection's answer sheet. Right: this site's transcription engraved by Verovio. ${Object.keys(check).length?`Flagged by the audio check (ratio above 0.85, orange): ${flagged||'none'}`:''}</p>${rows}</body></html>`;
  const out=path.join(__dirname,'dictation-review.html');fs.writeFileSync(out,html);console.log('wrote',out,(html.length/1e6).toFixed(1)+' MB');
})();
