/* RecallHSC Music · scores: MusicXML / compressed .mxl / MEI files, excerpts, and the checkable subset.
   Pure functions shared by the page and the Node tests (global RecallMusic, or module.exports). Verovio (js/music/vrv.js)
   turns MusicXML into MEI; everything here works on MEI, so both file types take one path:

     readFile(bytes, name)        -> {fmt:'musicxml'|'mei', text}   (.mxl is unzipped; container.xml names the score)
     info(mei)                    -> {title, staves:[{n,label,part}], parts:[{label,staves:[n…]}], measures:[{n}]}
     excerpt(mei, {staves, from, to}) -> MEI text: bars from..to (counted 1, 2, 3… in order), the chosen staves only,
                                     with the clefs, keys and time signatures in force at the first bar
     extract(mei)                 -> figure fields {key,time,times,bars,group,staves,extras,loose}: the checkable subset
                                     (notes, rests, rhythms incl. tuplets, accidentals, dots, ties, clefs, time,
                                     basic dynamics, hairpins, accent/staccato/tenuto/marcato) in the figure model of
                                     js/music/figure.js, and everything else as self-marked extras
     toMEI(fig)                   -> MEI text for a figure entered by tapping (so it is engraved by Verovio too)
     evIds(fig, s, b, i)          -> the element ids of an event in the engraving (to colour marks)

   Extras are never dropped silently: every element outside the checkable subset becomes an item the student ticks off
   after Check (grouped per stave and kind, e.g. "3 slurs (b. 4–5)", "Glissando from D5 (b. 3)", "Text “sul pont.”"). */
(function(M){
'use strict';

/* ---------- XML: a small tree {n, a:{attrs}, c:[children]} with text nodes {t} ---------- */
const ENT={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
const unent=s=>s.indexOf('&')<0?s:s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi,(m,e)=>e[0]==='#'?String.fromCodePoint(e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):+e.slice(1)):ENT[e]||m);
function parseXML(src){
  const root={n:'#doc',a:{},c:[]},stack=[root],L=src.length;let i=src.charCodeAt(0)===0xFEFF?1:0;
  const addText=(top,raw)=>{const t=unent(raw);if(/^\s*$/.test(t)&&/\n/.test(t))return;const last=top.c[top.c.length-1];if(last&&last.t!=null)last.t+=t;else top.c.push({t})};
  while(i<L){
    const lt=src.indexOf('<',i),top=stack[stack.length-1];
    if(lt<0){addText(top,src.slice(i));break}
    if(lt>i)addText(top,src.slice(i,lt));
    if(src.startsWith('<!--',lt)){const e=src.indexOf('-->',lt+4);i=e<0?L:e+3;continue}
    if(src.startsWith('<![CDATA[',lt)){const e=src.indexOf(']]>',lt);top.c.push({t:src.slice(lt+9,e<0?L:e)});i=e<0?L:e+3;continue}
    if(src[lt+1]==='?'){const e=src.indexOf('?>',lt);i=e<0?L:e+2;continue}
    if(src[lt+1]==='!'){let d=0,k=lt;for(;k<L;k++){const ch=src[k];if(ch==='[')d++;else if(ch===']')d--;else if(ch==='>'&&d<=0)break}i=k+1;continue}
    if(src[lt+1]==='/'){const gt=src.indexOf('>',lt);const nm=src.slice(lt+2,gt<0?L:gt).trim();for(let k=stack.length-1;k>0;k--)if(stack[k].n===nm){stack.length=k;break}i=gt<0?L:gt+1;continue}
    let j=lt+1,q=null;for(;j<L;j++){const ch=src[j];if(q){if(ch===q)q=null}else if(ch==='"'||ch==="'")q=ch;else if(ch==='>')break}
    let tag=src.slice(lt+1,j);const selfClose=tag.endsWith('/');if(selfClose)tag=tag.slice(0,-1);
    const nm=(/^[^\s/>]+/.exec(tag)||[''])[0],node={n:nm,a:{},c:[]},re=/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g,rest=tag.slice(nm.length);let m;
    while((m=re.exec(rest)))node.a[m[1]]=unent(m[3]!=null?m[3]:m[4]);
    top.c.push(node);if(!selfClose)stack.push(node);i=j+1;
  }
  const r=root.c.find(x=>x.n);if(!r)throw new Error('This file isn’t valid XML.');return r;
}
const escT=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const escA=s=>String(s).replace(/[&<"\n]/g,c=>({'&':'&amp;','<':'&lt;','"':'&quot;','\n':'&#10;'}[c]));
function serXML(n){
  if(n.t!=null)return escT(n.t);
  let s='<'+n.n;for(const k in n.a)s+=' '+k+'="'+escA(n.a[k])+'"';
  if(!n.c.length)return s+'/>';
  return s+'>'+n.c.map(serXML).join('')+'</'+n.n+'>';
}
const ch=n=>n?n.c.filter(x=>x.n):[];
const kid=(n,name)=>n?n.c.find(x=>x.n===name)||null:null;
const kids=(n,name)=>n?n.c.filter(x=>x.n===name):[];
function findAll(n,name,out){out=out||[];if(!n||!n.c)return out;for(const c of n.c)if(c.n){if(c.n===name)out.push(c);findAll(c,name,out)}return out}
function textOf(n){if(!n)return'';if(n.t!=null)return n.t;if(n.n==='lb')return' ';return n.c.map(textOf).join('')}
const clean=s=>String(s).replace(/\s+/g,' ').trim();
const cloneN=n=>n.t!=null?{t:n.t}:{n:n.n,a:Object.assign({},n.a),c:n.c.map(cloneN)};
const el=(n,a,c)=>({n,a:a||{},c:c||[]});
const idOf=n=>n&&n.a&&n.a['xml:id']||'';

/* ---------- files: .musicxml / .xml / .mei text, or a zipped .mxl ---------- */
function decode(u8){
  if(u8[0]===0xFF&&u8[1]===0xFE)return new TextDecoder('utf-16le').decode(u8.subarray(2));
  if(u8[0]===0xFE&&u8[1]===0xFF)return new TextDecoder('utf-16be').decode(u8.subarray(2));
  if(u8[0]===0x3C&&u8[1]===0&&u8[2]===0x3F)return new TextDecoder('utf-16le').decode(u8);
  return new TextDecoder('utf-8').decode(u8[0]===0xEF&&u8[1]===0xBB&&u8[2]===0xBF?u8.subarray(3):u8);
}
const inflateRaw=()=>typeof tinyInflate!=='undefined'?tinyInflate:typeof require==='function'?require('../vendor/tiny-inflate/tiny-inflate.js'):null;
function unzip(u8){
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let e=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error('This .mxl file is damaged (it isn’t a zip archive).');
  const n=dv.getUint16(e+10,true),files={};let p=dv.getUint32(e+16,true);
  for(let k=0;k<n&&p+46<=u8.length;k++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),size=dv.getUint32(p+24,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    files[new TextDecoder('utf-8').decode(u8.subarray(p+46,p+46+nl))]={method,csize,size,off};p+=46+nl+xl+cl;
  }
  return{names:Object.keys(files),get(name){
    const f=files[name];if(!f)return null;const nl=dv.getUint16(f.off+26,true),xl=dv.getUint16(f.off+28,true),start=f.off+30+nl+xl,data=u8.subarray(start,start+f.csize);
    if(f.method===0)return data.slice();
    if(f.method!==8)throw new Error('This .mxl file uses a compression this app can’t open. Export it again from MuseScore.');
    if(f.size>80e6)throw new Error('That score is too big.');
    const inf=inflateRaw();if(!inf)throw new Error('Can’t open compressed files here.');
    const out=new Uint8Array(f.size);inf(data,out);return out}};
}
function rootName(text){const m=/<([A-Za-z][\w:.-]*)[\s>\/]/.exec(text.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi,''));return m?m[1].replace(/^.*:/,''):''}
function readFile(bytes,name){
  const u8=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);let text;
  if(u8[0]===0x50&&u8[1]===0x4B){
    const z=unzip(u8);let root=null;const c=z.get('META-INF/container.xml');
    if(c){try{const rf=findAll(parseXML(decode(c)),'rootfile')[0];if(rf)root=rf.a['full-path']}catch(_){}}
    if(!root||!z.names.includes(root))root=z.names.find(n=>!/^META-INF\//i.test(n)&&/\.(musicxml|xml|mei)$/i.test(n));
    if(!root)throw new Error('No score found inside that .mxl file.');
    text=decode(z.get(root));
  }else text=decode(u8);
  const r=rootName(text);
  if(r==='score-partwise')return{fmt:'musicxml',text};
  if(r==='score-timewise')throw new Error('Timewise MusicXML isn’t supported. Export it from MuseScore as ordinary MusicXML.');
  if(r==='mei')return{fmt:'mei',text};
  throw new Error(`${name?'“'+name+'” ':'That file '}doesn’t look like MusicXML, .mxl or MEI.`);
}

/* ---------- MEI structure ---------- */
const docOf=d=>typeof d==='string'?parseXML(d):d;
function scoreOf(doc){const s=findAll(doc,'score')[0];if(!s)throw new Error('No music found in that file.');return s}
// measures and score/staff definitions inside the score, in document order (endings and nested sections flattened)
function sequence(sc){const out=[];const walk=n=>{for(const c of ch(n)){if(c.n==='measure')out.push(c);else if(c.n==='scoreDef'||c.n==='staffDef')out.push(c);else if(c.n==='section'||c.n==='ending'||c.n==='lem')walk(c)}};
  for(const c of ch(sc))if(c.n==='section'||c.n==='ending')walk(c);return out}
const measuresOf=sc=>sequence(sc).filter(x=>x.n==='measure');
const labelOf=n=>{if(!n)return'';const l=kid(n,'label');return clean(l?textOf(l):n.a.label||'')};
function staffDefs(g,out,grp){out=out||[];for(const c of ch(g)){if(c.n==='staffDef')out.push({n:+c.a.n,el:c,grp});else if(c.n==='staffGrp')staffDefs(c,out,c)}return out}
function info(mei){
  const doc=docOf(mei),sc=scoreOf(doc),sd=kid(sc,'scoreDef'),top=kid(sd,'staffGrp');
  const defs=staffDefs(top||sd),staves=[],parts=[];
  for(const d of defs){
    const g=d.grp,gSym=g&&(kid(g,'grpSym')||{a:{}}).a.symbol||g&&g.a.symbol,gStaves=g?ch(g).filter(x=>x.n==='staffDef'):[];
    // a group of staves with a brace (or its own label) and nothing else in it is one instrument (piano, harp…)
    const isPart=g&&g!==top&&gStaves.length>1&&ch(g).every(x=>x.n==='staffDef'||x.n==='grpSym'||x.n==='label'||x.n==='labelAbbr'||x.n==='instrDef')&&(gSym==='brace'||labelOf(g));
    const part=isPart?(labelOf(g)||labelOf(gStaves[0])||'Staves '+gStaves.map(x=>x.a.n).join('+')):labelOf(d.el)||'Staff '+d.n;
    staves.push({n:d.n,label:labelOf(d.el),part,auto:!(isPart?(labelOf(g)||labelOf(gStaves[0])):labelOf(d.el))});
    const last=parts[parts.length-1];if(isPart&&last&&last._g===g)last.staves.push(d.n);else parts.push({label:part,staves:[d.n],_g:isPart?g:null});
  }
  parts.forEach(p=>delete p._g);
  const t=findAll(kid(doc,'meiHead'),'title')[0];
  return{title:clean(textOf(t)),staves,parts,measures:measuresOf(sc).map((m,i)=>({n:m.a.n||String(i+1)}))};
}

/* ---------- excerpt: bars from..to, chosen staves, definitions in force at the first bar ---------- */
const DEF_KIDS=['clef','keySig','meterSig','meterSigGrp','mensur','label','labelAbbr','instrDef'];
// apply a later scoreDef/staffDef (a change) to the definitions in force
function applyDef(cur,chg){
  const setOn=(target,src)=>{
    for(const k in src.a)if(k!=='xml:id'&&k!=='n')target.a[k]=src.a[k];
    for(const c of ch(src))if(['clef','keySig','meterSig','meterSigGrp'].includes(c.n)){target.c=target.c.filter(x=>x.n!==c.n);target.c.push(cloneN(c))}
  };
  const defs=staffDefs(kid(cur,'staffGrp')||cur);
  if(chg.n==='staffDef'){const d=defs.find(x=>x.n===+chg.a.n);if(d)setOn(d.el,chg);return}
  // scoreDef: score-wide key/meter go onto every staff; its own staffDefs onto theirs
  const glob={n:'x',a:{},c:ch(chg).filter(c=>['keySig','meterSig','meterSigGrp'].includes(c.n))};
  for(const k in chg.a)if(/^(key|meter)\./.test(k))glob.a[k]=chg.a[k];
  if(glob.c.length||Object.keys(glob.a).length)for(const d of defs)setOn(d.el,glob);
  for(const sd of staffDefs(kid(chg,'staffGrp')||chg)){const d=defs.find(x=>x.n===sd.n);if(d)setOn(d.el,sd.el)}
}
function excerpt(mei,o){
  const doc=docOf(mei),sc=scoreOf(doc),seq=sequence(sc),ms=seq.filter(x=>x.n==='measure');
  const from=Math.max(1,o.from|0||1),to=Math.min(ms.length,Math.max(from,o.to|0||ms.length));
  const all=staffDefs(kid(kid(sc,'scoreDef'),'staffGrp')||kid(sc,'scoreDef')).map(d=>d.n);
  const keep=(o.staves&&o.staves.length?o.staves.map(Number):all).filter(n=>all.includes(n)).sort((a,b)=>all.indexOf(a)-all.indexOf(b));
  if(!keep.length)throw new Error('Choose at least one stave.');
  const renum=new Map(keep.map((n,i)=>[n,i+1]));
  // definitions in force at bar `from`
  const sd=cloneN(kid(sc,'scoreDef'));sd.c=sd.c.filter(c=>c.n!=='pgHead'&&c.n!=='pgFoot'&&c.n!=='pgHead2'&&c.n!=='pgFoot2');
  const first=ms[from-1];
  for(const x of seq){
    if(x===first)break;
    if(x.n==='scoreDef'||x.n==='staffDef'){applyDef(sd,x);continue}
    // clef (and key/meter) changes written inside the layers of earlier bars
    for(const st of kids(x,'staff')){const last={};for(const c of findAll(st,'clef'))last.clef=c;for(const c of findAll(st,'keySig'))last.keySig=c;
      const d=staffDefs(kid(sd,'staffGrp')||sd).find(z=>z.n===+st.a.n);if(d)for(const k in last){d.el.c=d.el.c.filter(c=>c.n!==k);d.el.c.push(cloneN(last[k]))}}
  }
  // keep only the chosen staves (and drop groups left empty), renumbered 1…
  const prune=g=>{g.c=g.c.filter(c=>{if(c.n==='staffDef'){if(!renum.has(+c.a.n))return false;c.a.n=String(renum.get(+c.a.n));return true}
    if(c.n==='staffGrp'){prune(c);return ch(c).some(z=>z.n==='staffDef'||z.n==='staffGrp')}return true})};
  prune(sd);
  // flatten a lone outer group's single child group so a piano left alone keeps its brace
  const removed=new Set();
  const fixMeasure=m=>{
    const out=cloneN(m);const dropIds=new Set();
    out.c=out.c.filter(c=>{if(c.n!=='staff')return true;if(renum.has(+c.a.n)){c.a.n=String(renum.get(+c.a.n));return true}
      for(const z of findAll(c,'note').concat(findAll(c,'chord'),findAll(c,'rest'),findAll(c,'mRest'),findAll(c,'space')))dropIds.add(idOf(z));return false});
    out.c=out.c.filter(c=>{
      if(!c.n||c.n==='staff')return true;
      if(c.a.staff){const ns=c.a.staff.split(/\s+/).map(Number).filter(n=>renum.has(n));if(!ns.length)return false;c.a.staff=ns.map(n=>renum.get(n)).join(' ')}
      const sid=(c.a.startid||'').replace(/^#/,'');if(sid&&dropIds.has(sid))return false;
      return true});
    for(const id of dropIds)removed.add(id);
    return out;
  };
  const kept=[];let inRange=false;
  for(const x of seq){
    if(x===first)inRange=true;
    if(!inRange)continue;
    if(x.n==='measure'){kept.push(fixMeasure(x));if(x===ms[to-1])break}
    else{const c=cloneN(x);if(c.n==='scoreDef'){c.c=c.c.filter(z=>z.n!=='pgHead'&&z.n!=='pgFoot');const g=kid(c,'staffGrp');if(g)prune(g)}else if(c.n==='staffDef'){if(!renum.has(+c.a.n))continue;c.a.n=String(renum.get(+c.a.n))}kept.push(c)}
  }
  // spanners that end after the excerpt: end them on the last note of their stave (ties to nothing are dropped)
  const present=new Set();const collect=n=>{if(n.n){const id=idOf(n);if(id)present.add(id);n.c.forEach(collect)}};kept.forEach(collect);
  const lastOf={};const lm=kept.filter(x=>x.n==='measure').pop();
  if(lm)for(const st of kids(lm,'staff')){const evs=findAll(st,'note').concat(findAll(st,'chord'),findAll(st,'rest')).filter(z=>!z.a.grace);const l=findAll(st,'layer')[0];const seqEv=l?flatEvents(l):evs;if(seqEv.length)lastOf[st.a.n]=idOf(seqEv[seqEv.length-1])}
  for(const m of kept)if(m.n==='measure')m.c=m.c.filter(c=>{
    if(!c.n||!c.a.endid)return true;const eid=c.a.endid.replace(/^#/,'');if(present.has(eid))return true;
    if(c.n==='tie'||c.n==='lv')return false;
    const s=(c.a.staff||'').split(/\s+/)[0]||ownerStaff(m,(c.a.startid||'').replace(/^#/,''));
    if(s&&lastOf[s]){c.a.endid='#'+lastOf[s];return true}
    delete c.a.endid;return!!c.a.tstamp2});
  void removed;
  // scores exported without beams (quavers all on separate flags): beam them by the beat, as printed music would be
  {let meter=meterOf(staffDefs(kid(sd,'staffGrp')||sd)[0].el)||meterOf(sd)||[4,4];
    for(const m of kept){if(m.n==='scoreDef'){meter=meterOf(m)||meter;continue}if(m.n!=='measure')continue;
      if(ch(m).some(c=>c.n==='beamSpan'))continue;
      for(const l of findAll(m,'layer'))if(!findAll(l,'beam').length)autoBeam(l,meter)}}
  const head=kid(doc,'meiHead');const title=clean(textOf(findAll(head,'title')[0]));
  const meiv=doc.a.meiversion||'5.1';
  const out=el('mei',{xmlns:'http://www.music-encoding.org/ns/mei',meiversion:meiv},[
    el('meiHead',{},[el('fileDesc',{},[el('titleStmt',{},[el('title',{},title?[{t:title}]:[])]),el('pubStmt')])]),
    el('music',{},[el('body',{},[el('mdiv',{},[el('score',{},[sd,el('section',{},kept)])])])])]);
  return'<?xml version="1.0" encoding="UTF-8"?>'+serXML(out);
}
function autoBeam(layer,meter){
  const beat=M.beamBeat(meter);
  const durT=(z,f)=>{const d=DURMAP[z.a.dur];if(!d||z.a.grace)return 0;return M.ticks({dur:d,dots:+z.a.dots||0,tup:f})};
  const run=(node,t0,f)=>{let t=t0,cur=[],out=[];
    const flush=()=>{if(cur.length>1)out.push(el('beam',{},cur));else out.push(...cur);cur=[]};
    let curBeat=-1;
    for(const z of node.c){
      if(!z.n){continue}
      if(z.n==='tuplet'){flush();const num=+z.a.num||3,nb=+z.a.numbase||2;t=run(z,t,f?[f[0]*num,f[1]*nb]:[num,nb]);out.push(z);continue}
      const beamable=(z.n==='note'||z.n==='chord')&&!z.a.grace&&['8','16','32','64','128'].includes(z.a.dur);
      const bt=Math.floor(t/beat+1e-6);
      if(beamable){if(cur.length&&bt!==curBeat)flush();curBeat=bt;cur.push(z)}
      else if(z.n==='note'&&z.a.grace||z.n==='clef'){if(cur.length)cur.push(z);else out.push(z)} // a grace note or clef inside a beamed group stays in it
      else{flush();out.push(z)}
      if(z.n==='note'||z.n==='chord'||z.n==='rest'||z.n==='space')t=Math.round((t+durT(z,f))*1000)/1000;
      else if(z.n==='bTrem'||z.n==='fTrem')for(const q of ch(z))t=Math.round((t+durT(q,f))*1000)/1000;
    }
    flush();
    // a beam must start and end on a note: move trailing graces/clefs back out
    node.c=out.flatMap(b=>{if(b.n!=='beam')return[b];const tail=[];while(b.c.length&&!['note','chord'].includes(b.c[b.c.length-1].n)||b.c.length&&b.c[b.c.length-1].a.grace)tail.unshift(b.c.pop());return b.c.filter(q=>(q.n==='note'||q.n==='chord')&&!q.a.grace).length>1?[b,...tail]:[...b.c,...tail]});
    return t;
  };
  run(layer,0,null);
}
// the notes/chords/rests of a layer in order (through beams, tuplets, tremolos)
function flatEvents(layer){const out=[];const rec=n=>{for(const c of ch(n)){if(c.n==='note'||c.n==='chord'||c.n==='rest'||c.n==='mRest'){if(!c.a.grace)out.push(c)}else if(c.n!=='clef')rec(c)}};rec(layer);return out}
function ownerStaff(m,id){if(!id)return'';for(const st of kids(m,'staff'))if(findAll(st,'note').concat(findAll(st,'chord'),findAll(st,'rest')).some(z=>idOf(z)===id))return st.a.n;return''}

/* ---------- extraction: the checkable subset in the figure model + self-marked extras ---------- */
const DURMAP={'1':'w','2':'h','4':'q','8':'8','16':'16','32':'32',long:'w',breve:'w','64':'32','128':'32','256':'32'};
const ACC={s:1,f:-1,n:0,x:2,ss:2,ff:-2,xs:3,sx:3,ts:3,tf:-3,nf:-1,ns:1,su:1.5,sd:.5,fu:-.5,fd:-1.5,nu:.5,nd:-.5,'1qf':-.5,'3qf':-1.5,'1qs':.5,'3qs':1.5,bms:-.5,kms:.5,bs:.5,bf:-.5,ks:.5,kf:-.5};
const ACC_NAME={'1qs':'quarter-tone sharp','3qs':'three-quarter-tone sharp','1qf':'quarter-tone flat','3qf':'three-quarter-tone flat',su:'sharp with an up arrow',sd:'sharp with a down arrow',fu:'flat with an up arrow',fd:'flat with a down arrow',nu:'natural with an up arrow',nd:'natural with a down arrow',ts:'triple sharp',tf:'triple flat',xs:'triple sharp',sx:'triple sharp',ns:'natural-sharp',nf:'natural-flat'};
const ART_MODEL={acc:'accent',stacc:'staccato',ten:'tenuto',marc:'marcato'};
const ART_NAME={stacciss:'staccatissimo',spicc:'spiccato',harm:'harmonic (o)',upbow:'up-bow',dnbow:'down-bow',snap:'snap pizzicato',lhpizz:'left-hand pizzicato (+)',open:'open (o)',stop:'stopped (+)',dbltongue:'double tongue',trpltongue:'triple tongue',heel:'heel',toe:'toe',tap:'tap',fingernail:'fingernail',damp:'damp',dampall:'damp all',doit:'doit',scoop:'scoop',rip:'rip',plop:'plop',fall:'fall',longfall:'long fall',bend:'bend',flip:'flip',smear:'smear',shake:'shake','acc-inv':'inverted accent','acc-long':'long accent','acc-soft':'soft accent',stroke:'stroke',dot:'dot',ten:'tenuto',acc:'accent',stacc:'staccato',marc:'marcato'};
const CTRL_NAME={slur:'slur',phrase:'phrase mark',gliss:'glissando',fermata:'fermata',trill:'trill',mordent:'mordent',turn:'turn',ornam:'ornament',arpeg:'arpeggio',breath:'breath mark',caesura:'caesura',pedal:'pedal marking',fing:'fingering',fingGrp:'fingering',lv:'let-ring tie (l.v.)',bend:'bend',bracketSpan:'bracket',line:'line',curve:'curve',repeatMark:'repeat sign',octave:'octave line',harpPedal:'harp pedal diagram',attacca:'attacca'};
const IGNORE=new Set(['staff','mNum','annot','beamSpan','midi','sb','pb','tie','dynam','hairpin','dir','tempo','reh','harm','anchoredText','sp','stageDir','tupletSpan','metaMark','cpMark','ossia','gap','handShift','damage','add','del','supplied','unclear','corr','sic','orig','reg']);
const PLURAL={glissando:'glissandi',arpeggio:'arpeggios',fingering:'fingerings',ornament:'ornaments'};
const plural=(w,n)=>{if(n===1)return w;if(PLURAL[w])return PLURAL[w];const m=/^(.*?)(\s*\(.*\))$/.exec(w);if(m)return plural(m[1],n)+m[2];return w.endsWith('s')?w:w+'s'};
const pitchStr=n=>n.step+(n.alter===1?'♯':n.alter===-1?'♭':n.alter===2?'𝄪':n.alter===-2?'𝄫':'')+n.oct;
function clefName(shape,line,dis,place){
  shape=String(shape||'G').toUpperCase();line=+line||(shape==='F'?4:shape==='C'?3:2);
  if(shape==='F')return'bass';
  if(shape==='C')return line===4?'tenor':'alto';
  if(shape==='G'&&String(dis)==='8'&&place==='below')return'treble8vb';
  return'treble';
}
function clefOfDef(d){const c=kid(d,'clef');return c?{name:clefName(c.a.shape,c.a.line,c.a.dis,c.a['dis.place']),odd:oddClef(c.a)}:d.a['clef.shape']?{name:clefName(d.a['clef.shape'],d.a['clef.line'],d.a['clef.dis'],d.a['clef.dis.place']),odd:oddClef({shape:d.a['clef.shape'],line:d.a['clef.line'],dis:d.a['clef.dis']})}:null}
function oddClef(a){const s=String(a.shape||'G').toUpperCase(),l=+a.line;if(s==='G'&&(l&&l!==2))return'French violin clef';if(s==='F'&&l&&l!==4)return'baritone F clef';if(s==='C'&&l&&l!==3&&l!==4)return'C clef on line '+l;if(s==='PERC')return'percussion clef';if(s==='TAB')return'tablature';if(s==='G'&&a.dis&&!(String(a.dis)==='8'&&a['dis.place']!=='above'))return'treble clef with an octave sign above';if(s==='F'&&a.dis)return'bass clef with an octave sign';return''}
function keyOf(d){const k=kid(d,'keySig');const v=k?k.a.sig:d.a['key.sig'];if(v==null)return null;const m=/^(\d+)([sf])$/.exec(v);return m?(m[2]==='s'?1:-1)*Math.min(7,+m[1]):0}
function meterOf(d){
  const m=kid(d,'meterSig')||(kid(d,'meterSigGrp')?kid(kid(d,'meterSigGrp'),'meterSig'):null);
  let count=m?m.a.count:d.a['meter.count'],unit=m?m.a.unit:d.a['meter.unit'],sym=m?m.a.sym:d.a['meter.sym'];
  if(count==null&&sym)return sym==='cut'?[2,2]:[4,4];
  if(count==null)return null;
  const c=String(count).split('+').reduce((a,x)=>a+(parseInt(x)||0),0)||4;return[c,+unit||4];
}
const keyMapOf=k=>M.keyMap(k||0);

function extract(mei){
  const doc=docOf(mei),sc=scoreOf(doc),sd=kid(sc,'scoreDef'),top=kid(sd,'staffGrp')||sd,defs=staffDefs(top);
  if(!defs.length)throw new Error('No staves found.');
  const S=defs.map(d=>d.n),idx=new Map(S.map((n,i)=>[n,i]));
  const inf=info(doc);
  let key=keyOf(defs[0].el);if(key==null)key=keyOf(sd)||0;
  let meter=meterOf(defs[0].el)||meterOf(sd)||[4,4];
  const keys=defs.map(d=>{const k=keyOf(d.el);return k==null?key:k});
  const staves=defs.map((d,i)=>{const c=clefOfDef(d.el);const part=inf.staves[i];const name=d.el&&labelOf(d.el)||(part&&!part.auto&&inf.parts.find(p=>p.staves[0]===d.n)?part.part:'');return{name:name.slice(0,30),clef:c?c.name:'treble',bars:[],_odd:c&&c.odd}});
  // extras
  const X=[],G=new Map();
  const add=(k,s,detail,ids,b,o)=>{o=o||{};const lab=bl(b);
    if(o.group){const key=k+'|'+s+'|'+(o.label||'');let g=G.get(key);if(!g){g={k,s,label:o.label||k,details:[],ids:[],bars:new Set()};G.set(key,g);X.push(g)}
      if(detail)g.details.push(detail);g.ids.push(...(ids||[]).filter(Boolean));if(lab)g.bars.add(lab);return}
    X.push({k,s,text:detail+(lab&&!o.noBar?` (b. ${lab})`:''),ids:(ids||[]).filter(Boolean)})};
  const ms=measuresOf(sc),bl=b=>b==null||b<0?'':(ms[b]&&ms[b].a.n)||String(b+1);
  const times=[],seq=sequence(sc);let b=-1,pendClef={};
  const curClef=staves.map(s=>s.clef);
  staves.forEach((s,i)=>{if(s._odd)add('clef',i,`${s._odd} (read here as ${M.CLEFS[s.clef].label.toLowerCase()})`,[],0,{noBar:true});delete s._odd});
  for(const x of seq){
    if(x.n==='scoreDef'||x.n==='staffDef'){
      if(b<0)continue; // before the first bar (e.g. a duplicate of the main definitions)
      const at=b+1;
      const mt=x.n==='scoreDef'?meterOf(x):null;if(mt&&String(mt)!==String(meter)){meter=mt;add('time',-1,`Time signature changes to ${mt[0]}/${mt[1]}`,[idOf(x)],at)}
      const k=x.n==='scoreDef'?keyOf(x):null;if(k!=null&&k!==keys[0]){keys.fill(k);add('key',-1,`Key signature changes to ${M.KEY_NAMES[k]||k}`,[idOf(x)],at)}
      const sds=x.n==='staffDef'?[{n:+x.a.n,el:x}]:staffDefs(kid(x,'staffGrp')||x);
      for(const d of sds){const s=idx.get(d.n);if(s==null)continue;const c=clefOfDef(d.el);if(c&&c.name!==curClef[s]){pendClef[s]=c.name;add('clef',s,`Clef change to ${M.CLEFS[c.name].label.toLowerCase()}${c.odd?' ('+c.odd+')':''}`,[],at)}const kk=keyOf(d.el);if(kk!=null&&kk!==keys[s]){keys[s]=kk;add('key',s,`Key signature changes to ${M.KEY_NAMES[kk]||kk}`,[],at)}}
      continue;
    }
    b++;times.push(meter);
    const m=x,BT=M.barTicks(meter),unit=meter[1];
    if(/rpt/.test(m.a.right||'')||/rpt/.test(m.a.left||''))add('repeat',-1,'Repeat sign',[idOf(m)],b);
    const refs=new Map(),noteRefs=new Map(),owner=new Map(),evsBy=[];
    for(const stEl of kids(m,'staff')){
      const s=idx.get(+stEl.a.n);if(s==null)continue;
      const layers=kids(stEl,'layer');
      const weight=l=>flatEvents(l).length*2-findAll(l,'space').length*0;
      let main=null;for(const l of layers){if(!main||weight(l)>weight(main))main=l}
      for(const z of findAll(stEl,'note').concat(findAll(stEl,'chord'),findAll(stEl,'rest'),findAll(stEl,'mRest')))owner.set(idOf(z),s);
      const bar=[];staves[s].bars[b]=bar;evsBy[s]=bar;
      if(!main)continue;
      readLayer(main,s,b,bar,BT,keys[s],refs,noteRefs,add,pendClef,curClef,staves);
      for(const l of layers)if(l!==main){
        const evs=flatEvents(l).filter(z=>z.n!=='rest'&&z.n!=='mRest');if(!evs.length)continue;
        const ps=[];for(const z of evs){const ns=z.n==='note'?[z]:kids(z,'note');ps.push(ns.map(nn=>(nn.a.pname||'?').toUpperCase()+(nn.a.oct||'')).join('+'))}
        add('voice',s,`Another voice (layer ${l.a.n||'?'}): ${evs.length} ${evs.length===1?'note':'notes'} ${ps.slice(0,8).join(' ')}${ps.length>8?' …':''}`,evs.map(idOf),b);
      }
    }
    // control events (dynamics, hairpins, ties, slurs, text…)
    for(const c of ch(m)){
      if(c.n==='staff')continue;
      const sid=(c.a.startid||'').replace(/^#/,''),eid=(c.a.endid||'').replace(/^#/,'');
      let s=c.a.staff?idx.get(+c.a.staff.split(/\s+/)[0]):undefined;if(s==null&&sid)s=owner.get(sid);if(s==null)s=-1;
      const startEv=()=>{if(sid&&refs.has(sid))return refs.get(sid);if(c.a.tstamp!=null&&s>=0&&evsBy[s]){const t=(parseFloat(c.a.tstamp)-1)*64/unit;const bar=evsBy[s];let best=null;for(const e of bar){if(e._t>=t-.01){best=e;break}}return best||bar[bar.length-1]||null}return null};
      const pname=()=>{const e=sid&&refs.get(sid);return e&&e.notes?' from '+e.notes.map(pitchStr).join('+'):''};
      const txt=clean(textOf(c));
      if(c.n==='tie'){const n=noteRefs.get(sid);if(n)n.tie=true;else if(sid&&refs.has(sid)){const e=refs.get(sid);if(e.notes)e.notes.forEach(q=>q.tie=true)}continue}
      if(c.n==='dynam'){const e=startEv();const d=txt.replace(/^\((.*)\)$/,'$1');
        if(e&&M.DYNS.includes(d)&&!e.dyn){e.dyn=d;continue}
        add('dynamic',s,`Dynamic “${txt||'?'}”`,[idOf(c)],b);continue}
      if(c.n==='hairpin'){const e=startEv();const form=c.a.form==='dim'||c.a.form==='decres'?'>':'<';
        if(e&&!e.hp){e.hp=form;let end=null;if(eid&&refs.has(eid))end=refs.get(eid);else if(c.a.tstamp2){const mm=/^(\d+)m\+([\d.]+)$/.exec(c.a.tstamp2);if(mm&&+mm[1]===0&&s>=0&&evsBy[s]){const t=(parseFloat(mm[2])-1)*64/unit;const bar=evsBy[s];for(const z of bar)if(z._t<=t+.01)end=z}else if(mm)e._hpEndLater={bars:+mm[1],t:(parseFloat(mm[2])-1)*64/unit,s}}
          if(end&&end!==e)end.hpEnd=true;else if(eid)e._hpEndId=eid;continue}
        add('hairpin',s,`${form==='<'?'Crescendo':'Diminuendo'} hairpin`,[idOf(c)],b);continue}
      if(c.n==='dir'||c.n==='anchoredText'||c.n==='stageDir'||c.n==='sp'){if(txt)add('text',s,`Text “${txt.slice(0,120)}”`,[idOf(c)],b);else add('line',s,'Line or symbol (no text)',[idOf(c)],b);continue}
      if(c.n==='tempo'){add('tempo',s,`Tempo marking “${txt.slice(0,120)||'(metronome mark)'}”`,[idOf(c)],b);continue}
      if(c.n==='reh'){add('reh',-1,`Rehearsal mark “${txt}”`,[idOf(c)],b);continue}
      if(c.n==='harm'){add('harm',s,`Chord symbol “${txt}”`,[idOf(c)],b);continue}
      if(c.n==='tupletSpan'){add('tuplet',s,`Tuplet ${c.a.num||''}${c.a.numbase?':'+c.a.numbase:''}`,[idOf(c)],b,{group:true,label:'tuplet bracket'});continue}
      if(IGNORE.has(c.n))continue;
      if(c.n==='octave'){const dis=c.a.dis||'8',pl=c.a['dis.place']==='below';add('octave',s,`${dis==='8'?(pl?'8vb':'8va'):dis==='15'?(pl?'15mb':'15ma'):dis+(pl?' below':' above')} line${pname()}`,[idOf(c)],b);continue}
      if(c.n==='gliss'){add('gliss',s,`Glissando${pname()}`,[idOf(c)],b,{group:true,label:'glissando'});continue}
      if(c.n==='fing'||c.n==='fingGrp'){add('fing',s,txt,[idOf(c)],b,{group:true,label:'fingering'});continue}
      if(c.n==='slur'||c.n==='phrase'){add(c.n,s,'',[idOf(c)],b,{group:true,label:CTRL_NAME[c.n]});continue}
      const nm=CTRL_NAME[c.n]||c.n;
      add(c.n,s,txt?`${nm} “${txt}”`:'',[idOf(c)],b,{group:true,label:nm});
    }
    // hairpins left open in an earlier bar that end in this one
    for(const st of staves)for(const bb of st.bars)if(bb)for(const e of bb)if(e._hpEndLater&&e._hpEndLater.bars===b-e._b){const bar=evsBy[e._hpEndLater.s];let end=null;if(bar)for(const z of bar)if(z._t<=e._hpEndLater.t+.01)end=z;if(end)end.hpEnd=true;delete e._hpEndLater}
    for(const st of staves)for(const bb of st.bars)if(bb)for(const e of bb)if(e._hpEndId&&refs.has(e._hpEndId)){refs.get(e._hpEndId).hpEnd=true;delete e._hpEndId}
  }
  const bars=Math.max(1,b+1);
  staves.forEach(st=>{for(let k=0;k<bars;k++)if(!st.bars[k])st.bars[k]=[]});
  // finish extras: groups into one line each
  const extras=X.map(g=>{if(!g.details&&g.text!=null)return{k:g.k,s:g.s,text:g.text,ids:g.ids.slice(0,60)};
    const n=Math.max(1,g.details.length||g.ids.length),bs=[...g.bars],range=bs.length?(bs.length===1?` (b. ${bs[0]})`:` (b. ${bs[0]}–${bs[bs.length-1]})`):'';
    const cap=w=>w?w[0].toUpperCase()+w.slice(1):w,det=g.details.filter(d=>d&&d.toLowerCase()!==g.label.toLowerCase()),u=[...new Set(det)];
    const text=n>1?`${n} ${plural(g.label,n)}${u.length?': '+u.slice(0,6).join(', ')+(u.length>6?' …':''):''}`:cap(det[0]||g.label);
    return{k:g.k,s:g.s,text:text.replace(/\s+/g,' ')+range,ids:g.ids.slice(0,60),n}});
  let loose=false;
  staves.forEach(st=>st.bars.forEach((bar,k)=>{for(const e of bar){if(e.tup)loose=true;for(const p of ['_t','_b','_hpEndLater','_hpEndId'])delete e[p]}if(M.usedTicks(bar)>M.barTicks(times[k]||meter)+.01)loose=true}));
  const fig={key:keys[0],time:times[0]||meter,bars,group:groupOf(top),staves,extras};
  if(times.some(t=>String(t)!==String(times[0])))fig.times=times.map(t=>t);
  if(loose)fig.loose=true;
  return fig;
}
function groupOf(top){
  if(!top)return'auto';const sym=(kid(top,'grpSym')||{a:{}}).a.symbol||top.a.symbol;
  if(sym==='brace')return'brace';if(sym==='bracket'||sym==='bracketsq')return'bracket';
  const kidsG=ch(top).filter(c=>c.n==='staffGrp'||c.n==='staffDef');
  if(kidsG.length===1&&kidsG[0].n==='staffGrp'){const s2=(kid(kidsG[0],'grpSym')||{a:{}}).a.symbol||kidsG[0].a.symbol;if(s2==='brace')return'brace';if(s2==='bracket')return'bracket'}
  return'auto';
}
function readLayer(layer,s,b,bar,BT,key,refs,noteRefs,add,pendClef,curClef,staves){
  let t=0,graces=[],state={};const km=keyMapOf(key);
  const durOf=(n,f)=>{const d=n.a.dur;let dur=DURMAP[d]||'q';const dots=Math.min(2,+n.a.dots||0);if(d&&!DURMAP[d])dur='q';
    if(d==='64'||d==='128'||d==='256'||d==='breve'||d==='long')add('duration',s,`${d==='breve'?'Breve':d==='long'?'Long':d+'th note'} (checked as a ${M.DUR_NAME[dur]})`,[idOf(n)],b,{group:true,label:'unusual note value'});
    return{dur,dots,tup:f||null}};
  const alterOf=(nn,k)=>{
    const ac=nn.a.accid!=null?nn.a.accid:(kid(nn,'accid')||{a:{}}).a.accid,ag=nn.a['accid.ges']!=null?nn.a['accid.ges']:(kid(nn,'accid')||{a:{}}).a['accid.ges'];
    let v;if(ac!=null&&ac in ACC){v=ACC[ac];state[k]=v}else if(ag!=null&&ag in ACC)v=ACC[ag];else if(k in state)v=state[k];else v=km[nn.a.pname?nn.a.pname.toUpperCase():'C']||0;
    return{v,written:ac};
  };
  const mkNote=(nn,e)=>{
    const step=(nn.a.pname||'c').toUpperCase(),oct=+(nn.a.oct||4),k=step+oct,a=alterOf(nn,k);
    const n={step,oct,alter:Math.max(-2,Math.min(2,Number.isInteger(a.v)?a.v:Math.trunc(a.v))),tie:nn.a.tie==='i'||nn.a.tie==='m'};
    if(!Number.isInteger(a.v)){n.mt=true;if(a.written!=null)add('micro',s,`${ACC_NAME[a.written]||'microtonal accidental'} on ${step}${oct}`,[idOf(nn)],b,{group:true,label:'microtonal accidental'})}
    else if(nn.a['accid.ges']&&!a.written&&!Number.isInteger(ACC[nn.a['accid.ges']]))n.mt=true;
    else if(a.written&&ACC_NAME[a.written])add('accid',s,`${ACC_NAME[a.written]} on ${step}${oct}`,[idOf(nn)],b,{group:true,label:'unusual accidental'});
    const hs=nn.a['head.shape'];if(hs&&!/^(quarter|half|whole)$/.test(hs))add('head',s,`${hs} notehead on ${step}${oct}`,[idOf(nn)],b,{group:true,label:hs+' notehead'});
    else if(nn.a['head.fill']==='void'&&e&&['q','8','16','32'].includes(e.dur))add('head',s,`hollow notehead on ${step}${oct}`,[idOf(nn)],b,{group:true,label:'hollow notehead'});
    if(nn.a['head.mod'])add('head',s,`${nn.a['head.mod']} notehead on ${step}${oct}`,[idOf(nn)],b,{group:true,label:'notehead sign'});
    if(nn.a['head.visible']==='false')add('head',s,`hidden notehead on ${step}${oct}`,[idOf(nn)],b,{group:true,label:'hidden notehead'});
    noteRefs.set(idOf(nn),n);return n;
  };
  const artics=(z,e)=>{
    const list=[];if(z.a.artic)list.push(...z.a.artic.split(/\s+/));for(const a of kids(z,'artic'))if(a.a.artic)list.push(...a.a.artic.split(/\s+/));
    for(const a of list){if(ART_MODEL[a]&&!e.art){e.art=ART_MODEL[a];continue}add('artic',s,`${ART_NAME[a]||a}`,[idOf(z)],b,{group:true,label:ART_NAME[a]||a})}
  };
  const stemMod=(z,e,isGrace)=>{const sm=z.a['stem.mod'];if(!sm||isGrace||sm==='none')return;if(/slash/.test(sm))add('trem',s,`${parseInt(sm)||1}-stroke tremolo`,[idOf(z)],b,{group:true,label:'tremolo'});else if(sm==='z')add('trem',s,'buzz roll (z)',[idOf(z)],b,{group:true,label:'buzz roll'});else add('stem',s,sm,[idOf(z)],b,{group:true,label:'stem mark'})};
  const push=(e,z)=>{
    if(pendClef[s]){e.clef=pendClef[s];curClef[s]=pendClef[s];delete pendClef[s]}
    e._t=t;e._b=b;e.id=[idOf(z)].concat(z.n==='chord'?[]:[]).filter(Boolean).join(' ')||undefined;if(!e.id)delete e.id;
    if(graces.length){add('grace',s,`grace ${graces.length>1?'notes':'note'} ${graces.map(g=>g.p).join(' ')} before ${e.rest?'a rest':e.notes.map(pitchStr).join('+')}`,graces.map(g=>g.id),b,{group:true,label:'grace note group'});graces=[]}
    bar.push(e);refs.set(idOf(z),e);if(z.n==='chord')for(const nn of kids(z,'note'))refs.set(idOf(nn),e);
    t=Math.round((t+M.ticks(e))*1000)/1000;
  };
  const grace=z=>{const ns=z.n==='note'?[z]:kids(z,'note');graces.push({p:ns.map(nn=>(nn.a.pname||'?').toUpperCase()+(nn.a.oct||'')).join('+'),id:idOf(z)})};
  const rec=(node,f,inGrace,trem)=>{for(const z of ch(node)){
    switch(z.n){
      case'beam':rec(z,f,inGrace,trem);break;
      case'tuplet':{const num=+z.a.num||3,nb=+z.a.numbase||2,f2=f?[f[0]*num,f[1]*nb]:[num,nb],start=bar.length;rec(z,f2,inGrace,trem);
        const inv=z.a['num.visible']==='false'&&z.a['bracket.visible']==='false';
        if(!inv&&!inGrace){const evs=bar.slice(start),first=evs.find(e=>e.notes);add('tuplet',s,`tuplet ${num}${nb&&nb!==(num===3?2:num===5||num===6||num===7?4:nb)?':'+nb:''}${first?' from '+first.notes.map(pitchStr).join('+'):''}`,[idOf(z)],b,{group:true,label:'tuplet'})}
        break}
      case'graceGrp':rec(z,f,true,trem);break;
      case'bTrem':case'fTrem':{const start=bar.length;rec(z,f,inGrace,z.n);const evs=bar.slice(start);if(evs.length)add('trem',s,`${z.n==='bTrem'?'tremolo':'two-note tremolo'} on ${evs.map(e=>e.rest?'rest':e.notes.map(pitchStr).join('+')).join(' / ')}`,[idOf(z)],b,{group:true,label:z.n==='bTrem'?'tremolo':'two-note tremolo'});break}
      case'note':{if(z.a.grace||inGrace){grace(z);break}const e=durOf(z,f);const ev={dur:e.dur,dots:e.dots};if(e.tup)ev.tup=e.tup;ev.notes=[mkNote(z,ev)];artics(z,ev);stemMod(z,ev,!!trem);push(ev,z);break}
      case'chord':{if(z.a.grace||inGrace){grace(z);break}const e=durOf(z,f);const ev={dur:e.dur,dots:e.dots};if(e.tup)ev.tup=e.tup;ev.notes=kids(z,'note').map(nn=>mkNote(nn,ev));
        const seen=new Set();ev.notes=ev.notes.filter(n=>{const k=n.step+n.oct;if(seen.has(k))return false;seen.add(k);return true}).sort((a,c)=>M.dn(a)-M.dn(c));
        if(!ev.notes.length){ev.rest=true;delete ev.notes}
        artics(z,ev);for(const nn of kids(z,'note'))if(nn.a.artic||kids(nn,'artic').length){const tmp={};artics(nn,tmp);if(tmp.art&&!ev.art)ev.art=tmp.art}
        stemMod(z,ev,!!trem);push(ev,z);break}
      case'rest':{if(inGrace)break;const e=durOf(z,f);const ev={dur:e.dur,dots:e.dots,rest:true};if(e.tup)ev.tup=e.tup;push(ev,z);break}
      case'mRest':case'multiRest':{const d=M.durOfTicks(BT)||{dur:'w',dots:0};push({dur:d.dur,dots:d.dots,rest:true},z);if(z.n==='multiRest')add('mrest',s,`Multi-bar rest (${z.a.num||'?'} bars)`,[idOf(z)],b);break}
      case'space':{const e=durOf(z,f);t=Math.round((t+M.ticks(Object.assign({},e,{tup:e.tup})))*1000)/1000;break}
      case'mSpace':break;
      case'clef':{const c=clefName(z.a.shape,z.a.line,z.a.dis,z.a['dis.place']);if(c!==curClef[s]||pendClef[s]){pendClef[s]=c;add('clef',s,`Clef change to ${M.CLEFS[c].label.toLowerCase()}${oddClef(z.a)?' ('+oddClef(z.a)+')':''}`,[idOf(z)],b)}break}
      case'keySig':case'meterSig':add(z.n==='keySig'?'key':'time',s,z.n==='keySig'?'Key signature change':'Time signature change',[idOf(z)],b);break;
      case'barLine':case'accid':case'artic':case'verse':case'syl':break;
      case'mRpt':case'mRpt2':case'beatRpt':case'halfmRpt':case'multiRpt':add('rpt',s,'Repeat-the-bar sign',[idOf(z)],b);break;
      default:if(z.c&&z.c.some(q=>q.n))rec(z,f,inGrace,trem);else add('other',s,`${z.n}`,[idOf(z)],b,{group:true,label:z.n});
    }
  }};
  rec(layer,null,false,null);
  if(graces.length){add('grace',s,`grace ${graces.length>1?'notes':'note'} ${graces.map(g=>g.p).join(' ')} at the end of the bar`,graces.map(g=>g.id),b,{group:true,label:'grace note group'})}
  void staves;
}

/* ---------- MEI for a figure entered by tapping ---------- */
const CLEF_MEI={treble:{shape:'G',line:'2'},alto:{shape:'C',line:'3'},tenor:{shape:'C',line:'4'},bass:{shape:'F',line:'4'},treble8vb:{shape:'G',line:'2',dis:'8','dis.place':'below'}};
const DUR_MEI={w:'1',h:'2',q:'4','8':'8','16':'16','32':'32'};
const ACC_MEI={'1':'s','-1':'f','0':'n','2':'x','-2':'ff'};
const ART_MEI={accent:'acc',staccato:'stacc',tenuto:'ten',marcato:'marc'};
const evIds=(fig,s,b,i)=>{const e=fig.staves[s]&&fig.staves[s].bars[b]&&fig.staves[s].bars[b][i];return e&&e.id?e.id.split(' '):['e'+s+'_'+b+'_'+i]};
function toMEI(fig){
  fig=M.normalise(fig);
  const keySig=fig.key>0?fig.key+'s':fig.key<0?(-fig.key)+'f':'0',grp=M.groupOf(fig);
  const staffDefsX=fig.staves.map((st,s)=>el('staffDef',{n:String(s+1),lines:'5'},[].concat(st.name?[el('label',{},[{t:st.name}])]:[],[el('clef',Object.assign({},CLEF_MEI[st.clef]||CLEF_MEI.treble)),el('keySig',{sig:keySig}),el('meterSig',{count:String(fig.time[0]),unit:String(fig.time[1])})])));
  const sg=el('staffGrp',grp==='none'?{}:{'bar.thru':'true'},(grp==='brace'||grp==='bracket'?[el('grpSym',{symbol:grp})]:[]).concat(staffDefsX));
  const kids2=[];const tiedFrom=fig.staves.map(()=>new Set());
  for(let b=0;b<fig.bars;b++){
    if(b>0&&M.timeAt(fig,b)&&String(M.timeAt(fig,b))!==String(M.timeAt(fig,b-1))){const t=M.timeAt(fig,b);kids2.push(el('scoreDef',{},[el('meterSig',{count:String(t[0]),unit:String(t[1])})]))}
    const meas=el('measure',{n:String(b+1)}),ctrl=[];
    fig.staves.forEach((st,s)=>{
      const bar=st.bars[b]||[],BT=M.barTicksAt(fig,b),acc=M.accidentalPlan?M.accidentalPlan(fig,s,b):[],beat=M.beamBeat(M.timeAt(fig,b));
      const layer=el('layer',{n:'1'});
      if(bar.length===1&&bar[0].rest&&M.ticks(bar[0])>=BT){layer.c.push(el('mRest',{'xml:id':evIds(fig,s,b,0)[0]}))}
      else{
        let t=0,cur=null,curBeat=-1,curTup=null,tupNode=null;
        const flush=()=>{cur=null;curBeat=-1};
        bar.forEach((e,i)=>{
          const id=evIds(fig,s,b,i)[0],a={'xml:id':id,dur:DUR_MEI[e.dur]||'4'};if(e.dots)a.dots=String(e.dots);
          let node;
          if(e.rest)node=el('rest',a);
          else{
            const mk=(n,k)=>{const na={pname:n.step.toLowerCase(),oct:String(n.oct)};const pr=(acc[i]||[])[k];if(pr!=null)na.accid=ACC_MEI[String(pr)];else if(n.alter)na['accid.ges']=ACC_MEI[String(n.alter)];
              const key=n.step+n.oct,from=tiedFrom[s].has(key);if(n.tie)na.tie=from?'m':'i';else if(from)na.tie='t';return na};
            if(e.notes.length===1){node=el('note',Object.assign(a,mk(e.notes[0],0)))}
            else node=el('chord',a,e.notes.map((n,k)=>el('note',mk(n,k))));
            const now=new Set(e.notes.filter(n=>n.tie).map(n=>n.step+n.oct));tiedFrom[s]=now;
            if(e.art)node.a.artic=ART_MEI[e.art];
          }
          if(e.rest)tiedFrom[s]=new Set();
          if(e.clef){layer.c.push(el('clef',Object.assign({},CLEF_MEI[e.clef])));flush()}
          // tuplets wrap runs of events with the same ratio; beams group quavers and shorter within a beat
          const tk=e.tup?String(e.tup):null;
          if(tk!==curTup){curTup=tk;flush();tupNode=tk?el('tuplet',{num:String(e.tup[0]),numbase:String(e.tup[1])}):null;if(tupNode)layer.c.push(tupNode)}
          const host=tupNode||layer,beamable=!e.rest&&M.DUR_TICKS[e.dur]<=8,bt=Math.floor(t/beat+1e-6);
          if(beamable){if(!cur||curBeat!==bt||cur._host!==host){cur=el('beam');cur._host=host;curBeat=bt;host.c.push(cur)}cur.c.push(node)}else{flush();host.c.push(node)}
          if(e.dyn)ctrl.push(el('dynam',{staff:String(s+1),startid:'#'+id,place:'below'},[{t:e.dyn}]));
          if(e.hp){let end=null;outer:for(let bb=b;bb<fig.bars;bb++){const br=st.bars[bb]||[];for(let k=bb===b?i+1:0;k<br.length;k++){const z=br[k];if(z.hpEnd||z.dyn||z.hp){end=evIds(fig,s,bb,z.hpEnd&&!z.dyn&&!z.hp?k:k)[0];break outer}}}
            if(!end){for(let bb=fig.bars-1;bb>=b&&!end;bb--){const br=st.bars[bb]||[];if(br.length&&!(bb===b&&br.length-1<=i))end=evIds(fig,s,bb,br.length-1)[0]}}
            const ha={form:e.hp==='<'?'cres':'dim',staff:String(s+1),startid:'#'+id,place:'below'};if(end)ha.endid='#'+end;else ha.tstamp2='0m+'+(M.timeAt(fig,b)[0]+1);ctrl.push(el('hairpin',ha))}
          t+=M.ticks(e);
        });
        // unwrap single-note beams
        const unwrap=n=>{n.c=n.c.flatMap(c=>c.n==='beam'&&c.c.length<2?c.c:[c]);n.c.forEach(c=>{if(c.n){delete c._host;if(c.n==='tuplet')unwrap(c)}})};unwrap(layer);
        if(!bar.length)layer.c.push(el('mRest',{}));
      }
      meas.c.push(el('staff',{n:String(s+1)},[layer]));
    });
    meas.c.push(...ctrl);kids2.push(meas);
  }
  const out=el('mei',{xmlns:'http://www.music-encoding.org/ns/mei',meiversion:'5.1'},[el('meiHead',{},[el('fileDesc',{},[el('titleStmt',{},[el('title')]),el('pubStmt')])]),
    el('music',{},[el('body',{},[el('mdiv',{},[el('score',{},[el('scoreDef',{},[sg]),el('section',{},kids2)])])])])]);
  return'<?xml version="1.0" encoding="UTF-8"?>'+serXML(out);
}

/* a short summary of what is checked automatically and what is self-marked */
function summary(fig){
  const n=fig.staves.reduce((a,s)=>a+s.bars.reduce((b,bar)=>b+bar.length,0),0),x=(fig.extras||[]).length;
  return{auto:n,self:x};
}

Object.assign(M,{parseXML,serXML,unzipScore:unzip,readFile,info,excerpt,extract,toMEI,evIds,scoreSummary:summary,_xml:{findAll,kid,kids,textOf,ch}});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
