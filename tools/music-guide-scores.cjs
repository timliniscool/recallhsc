#!/usr/bin/env node
/* Builds js/music/guide-scores.json: the engraved examples of the Music HSC guide's score analyses.

   node tools/music-guide-scores.cjs "<folder with the four .musicxml study scores>"

   tools/music-guide-excerpts.py cuts each evidence card's bars and parts out of the scores (only those bars are kept).
   Verovio (the site's own copy, js/vendor/verovio/) turns each excerpt into MEI, which the page engraves at its own
   width, and works out when every note sounds: {id: {mei, bars, tm: [[ms, [ids starting]], ...], end, p: {id: midi}}}.
   The ids are the MEI's own, so the page can light up each note as it plays. */
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const SRC=process.argv[2];
if(!SRC||!fs.existsSync(SRC)){console.error('Usage: node tools/music-guide-scores.cjs "<folder with the .musicxml files>"');process.exit(1)}
const ROOT=path.join(__dirname,'..'),OUT=path.join(ROOT,'app','js','music','guide-scores.json');
const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'guide-ex-'));
execFileSync('py',['-3.11','-I',path.join(__dirname,'music-guide-excerpts.py'),SRC,TMP],{stdio:'inherit'});
const index=JSON.parse(fs.readFileSync(path.join(TMP,'index.json'),'utf8'));

const SCANS={'LON-04':'As printed: bb. 0–1. The engraving above cannot draw the seagull glissando or its free repeat.',
  'FRE-06':'As printed: bb. 62–64, with the cello seagull and its liberamente wavy line.',
  'FRE-09':'As printed: bb. 110–112, the final seagull under the held open G–C.'};
const INST={'Violin I':'violin','Violin II':'violin','Viola':'viola','Violoncello':'cello','Cello':'cello','Tenor Recorder':'recorder','Piano':'piano'};
global.self=global;
const V=require(path.join(ROOT,'app','js','vendor','verovio','verovio-toolkit-wasm.js'));
const run=()=>{
  const tk=new V.toolkit(),out={};
  for(const id of Object.keys(index).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))){
    tk.resetOptions();
    if(!tk.loadData(fs.readFileSync(path.join(TMP,id+'.musicxml'),'utf8')))throw new Error('Verovio could not read '+id);
    // drop the comment and application header Verovio writes: they only add size
    let mei=tk.getMEI({removeIds:false}).replace(/<!--[\s\S]*?-->/g,'').replace(/<appInfo>[\s\S]*?<\/appInfo>/g,'').replace(/>\s+</g,'><');
    // reload the MEI so the timings use exactly the ids the page will engrave
    tk.resetOptions();tk.setOptions({breaks:'none'});
    if(!tk.loadData(mei))throw new Error('Verovio could not reload '+id);
    tk.renderToSVG(1);
    // which staff (so which instrument) each note is on, and whether it is plucked: a "pizz." direction on that staff
    // turns plucking on from its bar, "arco" off
    const who={};{let staff=0;const pz={};
      for(const t of mei.matchAll(/<(staff|note|dir)\b([^>]*)>(?:([^<]*))?/g)){
        if(t[1]==='staff')staff=+((t[2].match(/\bn="(\d+)"/)||[])[1]||0);
        else if(t[1]==='note'){const nid=(t[2].match(/xml:id="([^"]+)"/)||[])[1];if(nid)who[nid]=[staff,pz[staff]?1:0]}
      }
      // dirs sit after the staff contents in each measure: a second pass per measure
      for(const m of mei.matchAll(/<measure\b[\s\S]*?<\/measure>/g)){
        for(const d of m[0].matchAll(/<dir\b[^>]*staff="(\d+)"[^>]*>([\s\S]*?)<\/dir>/g)){const tx=d[2].replace(/<[^>]+>/g,'').toLowerCase();
          if(/pizz/.test(tx))pz[d[1]]=1;else if(/arco/.test(tx))pz[d[1]]=0}
        for(const nt of m[0].matchAll(/<staff\b[^>]*\bn="(\d+)"[\s\S]*?<\/staff>/g))for(const q of nt[0].matchAll(/<note\b[^>]*xml:id="([^"]+)"/g))if(who[q[1]])who[q[1]][1]=pz[nt[1]]?1:0;
      }}
    const tm=tk.renderToTimemap({includeRests:false,includeMeasures:false});
    const p={},on=[];let end=0;
    for(const e of tm){
      const t=Math.round(e.tstamp);
      if(e.on&&e.on.length){
        const ids=[];
        for(const n of e.on){const v=tk.getMIDIValuesForElement(n);if(v&&v.pitch>0){const w=who[n]||[1,0];p[n]=[v.pitch,Math.max(60,Math.round(v.duration)),index[id].work==='FAU'?0:w[0]-1,w[1]];ids.push(n)}}
        if(ids.length)on.push([t,ids]);
      }
      end=Math.max(end,t);
    }
    out[id]={work:index[id].work,bars:index[id].bars,parts:index[id].parts,inst:index[id].parts.map(n=>INST[n]||'piano'),mei,tm:on,end,p};
    // a crop of the printed score where the engraving can't show the notation (tools/music-guide-scans.py)
    if(SCANS[id]&&fs.existsSync(path.join(ROOT,'app','img','guide',id+'.webp')))out[id].scan={src:'img/guide/'+id+'.webp',cap:SCANS[id]};
  }
  fs.writeFileSync(OUT,JSON.stringify({v:1,ex:out}));
  fs.rmSync(TMP,{recursive:true,force:true});
  const kb=Math.round(fs.statSync(OUT).size/1024);
  console.log(Object.keys(out).length,'examples,',kb,'KB ->',path.relative(ROOT,OUT));
};
if(V.module.calledRun)run();else V.module.onRuntimeInitialized=run;
