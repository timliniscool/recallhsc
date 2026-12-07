/* RecallHSC Music · MusicXML import (uncompressed .musicxml / .xml, score-partwise).
   readScore(xmlText) -> {parts:[{id,name,staves,measures}], measures, title, _doc}
   toFigure(score, {parts:[partId,…], from, to})  (bars counted 1, 2, 3… in order, inclusive) -> figure
   Handled: divisions (changes too), backup/forward, chords, multi-stave parts (piano: one figure stave per staff),
   clefs incl. alto/tenor/treble-8vb, key and time (the latest before the first chosen bar), ties, dots, rests,
   whole-bar rests, dynamics, hairpins (wedges) and accents/staccato/tenuto/marcato.
   Voices: per stave, the lowest-numbered voice used in the chosen bars (voice 1 for the top stave, usually voice 5
   for a piano's lower stave); other voices are dropped. Grace and cue notes are skipped; tuplets are rounded to the
   nearest note value. Pitches stay as written (transposing instruments are not converted).
   Parsing: the browser's DOMParser when there is one, otherwise a small built-in XML reader (Node tests). */
(function(M){
'use strict';
/* ---------- a minimal XML tree: {name, attrs, kids:[nodes], text} ---------- */
function fromDom(el){const o={name:el.localName||el.nodeName,attrs:{},kids:[],text:''};for(const a of el.attributes||[])o.attrs[a.name]=a.value;
  for(const c of el.childNodes){if(c.nodeType===1)o.kids.push(fromDom(c));else if(c.nodeType===3||c.nodeType===4)o.text+=c.nodeValue}return o}
const ENT={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
const unent=s=>s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi,(m,e)=>e[0]==='#'?String.fromCodePoint(e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):+e.slice(1)):ENT[e]||m);
function miniParse(src){
  const root={name:'#root',attrs:{},kids:[],text:''},stack=[root];let i=0;
  while(i<src.length){
    const lt=src.indexOf('<',i);
    if(lt<0){stack[stack.length-1].text+=unent(src.slice(i));break}
    if(lt>i)stack[stack.length-1].text+=unent(src.slice(i,lt));
    if(src.startsWith('<!--',lt)){const e=src.indexOf('-->',lt);i=e<0?src.length:e+3;continue}
    if(src.startsWith('<![CDATA[',lt)){const e=src.indexOf(']]>',lt);stack[stack.length-1].text+=src.slice(lt+9,e<0?src.length:e);i=e<0?src.length:e+3;continue}
    if(src[lt+1]==='?'){const e=src.indexOf('?>',lt);i=e<0?src.length:e+2;continue}
    if(src[lt+1]==='!'){let d=0,k=lt;for(;k<src.length;k++){if(src[k]==='[')d++;else if(src[k]===']')d--;else if(src[k]==='>'&&d<=0)break}i=k+1;continue}
    const gt=src.indexOf('>',lt);if(gt<0)break;
    let tag=src.slice(lt+1,gt);
    if(tag[0]==='/'){if(stack.length>1)stack.pop();i=gt+1;continue}
    const self=tag.endsWith('/');if(self)tag=tag.slice(0,-1);
    const nm=(tag.match(/^[^\s]+/)||[''])[0],node={name:nm.replace(/^.*:/,''),attrs:{},kids:[],text:''};
    tag.replace(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g,(_,k,__,a,b)=>{node.attrs[k]=unent(a!=null?a:b)});
    stack[stack.length-1].kids.push(node);if(!self)stack.push(node);i=gt+1;
  }
  return root.kids.find(k=>k.name)||null;
}
function parseXml(text){
  if(typeof DOMParser!=='undefined'){const d=new DOMParser().parseFromString(text,'application/xml');if(d.getElementsByTagName('parsererror').length)throw new Error('This file isn’t valid XML.');return fromDom(d.documentElement)}
  const r=miniParse(text);if(!r)throw new Error('This file isn’t valid XML.');return r;
}
const kid=(n,name)=>n&&n.kids.find(k=>k.name===name)||null;
const kids=(n,name)=>n?n.kids.filter(k=>k.name===name):[];
const txt=(n,name)=>{const k=name?kid(n,name):n;return k?k.text.trim():''};
const num=(n,name,d)=>{const v=parseFloat(txt(n,name));return Number.isFinite(v)?v:d};

function readScore(text){
  if(/^PK/.test(text))throw new Error('This is a compressed .mxl file. Export as uncompressed MusicXML (.musicxml) and try again.');
  const doc=parseXml(text);
  if(!doc||doc.name==='score-timewise')throw new Error(doc?'Timewise MusicXML isn’t supported. Export as standard (partwise) MusicXML.':'Empty file.');
  if(doc.name!=='score-partwise')throw new Error('That doesn’t look like a MusicXML score.');
  const names={};for(const sp of kids(kid(doc,'part-list'),'score-part'))names[sp.attrs.id]=txt(sp,'part-name')||txt(sp,'part-abbreviation')||sp.attrs.id;
  const parts=kids(doc,'part').map(p=>{let st=1;for(const m of kids(p,'measure'))for(const a of kids(m,'attributes'))st=Math.max(st,num(a,'staves',1));
    return{id:p.attrs.id,name:(names[p.attrs.id]||p.attrs.id||'').replace(/\s+/g,' ').trim(),staves:st,measures:kids(p,'measure').length,_node:p}});
  const title=txt(kid(doc,'work'),'work-title')||txt(doc,'movement-title');
  return{parts,measures:Math.max(0,...parts.map(p=>p.measures)),title,_doc:doc};
}
const TYPE={breve:'w',whole:'w',half:'h',quarter:'q',eighth:'8','16th':'16','32nd':'32','64th':'32'};
function clefOf(c){
  const sign=txt(c,'sign'),line=num(c,'line',0),oc=num(c,'clef-octave-change',0);
  if(sign==='F')return'bass';
  if(sign==='C')return line===4?'tenor':'alto';
  if(sign==='G'&&oc===-1)return'treble8vb';
  return'treble';
}
/* collect every chosen stave's events in bars from..to */
function toFigure(score,opt){
  opt=opt||{};const want=opt.parts&&opt.parts.length?opt.parts:score.parts.map(p=>p.id);
  const from=Math.max(1,opt.from|0||1),to=Math.max(from,Math.min(score.measures,opt.to|0||score.measures));
  let key=0,time=[4,4],gotKey=false,gotTime=false;
  const staves=[];
  for(const part of score.parts){
    if(!want.includes(part.id))continue;
    const ms=kids(part._node,'measure');
    let div=1;const clefs={},cur={},chg={};let k0=0,t0=[4,4];
    // per staff: raw notes [{bar, onset, ticks, rest, pitch, type, dots, tie, voice, chord, dyn…}]
    const raw={};const dirs={};
    for(let mi=0;mi<Math.min(ms.length,to);mi++){
      const m=ms[mi],inRange=mi+1>=from;let pos=0,lastOnset=0;
      for(const el of m.kids){
        if(el.name==='attributes'){
          div=num(el,'divisions',div);
          const k=kid(el,'key');if(k&&kid(k,'fifths')&&(!inRange||mi+1===from||!gotKey))k0=num(k,'fifths',0);
          const t=kid(el,'time');if(t&&kid(t,'beats'))t0=[parseInt(txt(t,'beats'))||4,num(t,'beat-type',4)];
          for(const c of kids(el,'clef')){const n=+(c.attrs.number||1),cl=clefOf(c);
            // a clef change inside the chosen bars (not the clef the first chosen bar starts with): kept as a change,
            // so notes after it are read in the new clef
            if(inRange&&(mi+1>from||pos>0)&&clefs[n]){if(cl!==(cur[n]||clefs[n]))(chg[n]=chg[n]||[]).push({bar:mi,t:Math.round(pos*16/div),clef:cl});cur[n]=cl}
            else{clefs[n]=cl;cur[n]=cl}}
        }else if(el.name==='backup')pos-=num(el,'duration',0);
        else if(el.name==='forward')pos+=num(el,'duration',0);
        else if(el.name==='direction'&&inRange){
          const staff=num(el,'staff',1),off=num(el,'offset',0),at=pos+off,dt=kid(el,'direction-type');
          for(const d of kids(el,'direction-type')){
            const dy=kid(d,'dynamics');if(dy&&dy.kids[0])(dirs[staff]=dirs[staff]||[]).push({bar:mi,at,dyn:dy.kids[0].name});
            const w=kid(d,'wedge');if(w)(dirs[staff]=dirs[staff]||[]).push({bar:mi,at,wedge:w.attrs.type});
          }
          void dt;
        }else if(el.name==='note'){
          if(kid(el,'grace')||kid(el,'cue'))continue;
          const chord=!!kid(el,'chord'),dur=num(el,'duration',0),onset=chord?lastOnset:pos;
          if(!chord){lastOnset=pos;pos+=dur}
          if(!inRange)continue;
          const staff=num(el,'staff',1),voice=txt(el,'voice')||'1',p=kid(el,'pitch'),rest=kid(el,'rest');
          const ties=kids(el,'tie').map(t=>t.attrs.type).concat(kids(kid(el,'notations'),'tied').map(t=>t.attrs.type));
          const arts=kid(kid(el,'notations'),'articulations'),art=arts?(kid(arts,'accent')?'accent':kid(arts,'strong-accent')?'marcato':kid(arts,'staccato')?'staccato':kid(arts,'tenuto')?'tenuto':null):null;
          const ndyn=kid(kid(el,'notations'),'dynamics');
          (raw[staff]=raw[staff]||[]).push({bar:mi,onset,ticks:Math.round(dur*16/div),voice,chord,
            rest:!!rest||!p,measureRest:!!(rest&&rest.attrs.measure==='yes'),type:TYPE[txt(el,'type')]||null,dots:kids(el,'dot').length,
            pitch:p?{step:txt(p,'step'),alter:Math.round(num(p,'alter',0)),oct:num(p,'octave',4),tie:ties.includes('start')}:null,art,
            dyn:ndyn&&ndyn.kids[0]?ndyn.kids[0].name:null,onT:Math.round(onset*16/div)});
        }
        if(el.name==='note'||el.name==='backup'||el.name==='forward'){} // positions tracked above
      }
      // convert direction positions to ticks for this bar
      for(const s in dirs)for(const d of dirs[s])if(d.bar===mi&&d.t==null)d.t=Math.round(d.at*16/div);
    }
    if(!gotKey){key=k0;gotKey=true}
    if(!gotTime){time=[Math.min(32,t0[0]),[1,2,4,8,16].includes(t0[1])?t0[1]:4];gotTime=true}
    const BT=M.barTicks(time);
    for(let s=1;s<=part.staves;s++){
      const list=(raw[s]||[]);
      const voices=[...new Set(list.map(n=>n.voice))].sort((a,b)=>(parseInt(a)||0)-(parseInt(b)||0));
      const v=voices[0];
      const bars=[];let pend=null;
      for(let b=from-1;b<to;b++){
        const notes=list.filter(n=>n.bar===b&&n.voice===v);
        // group chords by onset
        const byOn=new Map();for(const n of notes){if(!byOn.has(n.onT))byOn.set(n.onT,[]);byOn.get(n.onT).push(n)}
        const evs=[];let t=0;
        for(const on of [...byOn.keys()].sort((a,c)=>a-c)){
          if(on<t)continue; // overlapping (shouldn't happen in one voice)
          if(on>t)for(const r of M.splitTicks(on-t))evs.push({dur:r.dur,dots:r.dots,rest:true});
          const g=byOn.get(on),first=g[0];
          let d=first.measureRest?M.durOfTicks(BT)||{dur:'w',dots:0}:first.type?{dur:first.type,dots:Math.min(2,first.dots)}:M.durOfTicks(first.ticks)||{dur:'q',dots:0};
          if(first.measureRest&&!M.durOfTicks(BT)){for(const r of M.splitTicks(BT))evs.push({dur:r.dur,dots:r.dots,rest:true});t=BT;continue}
          const e={dur:d.dur,dots:d.dots};
          if(g.every(n=>n.rest))e.rest=true;else e.notes=g.filter(n=>!n.rest).map(n=>n.pitch);
          const art=g.map(n=>n.art).find(Boolean);if(art)e.art=art;
          const nd=g.map(n=>n.dyn).find(Boolean);if(nd&&M.DYNS.includes(nd))e.dyn=nd;
          e._t=on;
          evs.push(e);t=on+(first.ticks||M.ticks(e));
        }
        // directions (dynamics, hairpins) onto the event at or after their position
        for(const d of (dirs[s]||[]).filter(d=>d.bar===b)){
          const target=evs.find(e=>e._t!=null&&e._t>=d.t)||evs.filter(e=>e._t!=null).pop();if(!target)continue;
          if(d.dyn&&M.DYNS.includes(d.dyn))target.dyn=d.dyn;
          else if(d.wedge==='crescendo')target.hp='<';else if(d.wedge==='diminuendo')target.hp='>';
          else if(d.wedge==='stop'){const before=evs.filter(e=>e._t!=null&&e._t<=d.t).pop()||target;before.hpEnd=true}
        }
        // clef changes onto the event at or after them (one at the end of a bar: the next bar's first event)
        if(pend&&evs.length){evs[0].clef=pend;pend=null}
        for(const c of (chg[s]||[]).filter(c=>c.bar===b)){const target=evs.find(e=>e._t!=null?e._t>=c.t:false)||(c.t<=0?evs[0]:null);if(target)target.clef=c.clef;else pend=c.clef}
        evs.forEach(e=>delete e._t);
        bars.push(evs);
      }
      staves.push({name:s===1?part.name:'',clef:clefs[s]||(s===2?'bass':'treble'),bars});
    }
  }
  if(!staves.length)throw new Error('Choose at least one part.');
  if(staves.length>6)throw new Error('A figure can have up to 6 staves. Choose fewer parts.');
  const f=M.normalise({key,time,bars:to-from+1,staves,group:'auto'});
  return f;
}
Object.assign(M,{readScore,toFigure,_miniParse:miniParse});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
