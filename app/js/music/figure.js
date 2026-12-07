/* RecallHSC Music · figure model: data format, music theory helpers, validation.
   Pure functions shared by the page and the Node tests (global RecallMusic, or module.exports).

   A figure (a notated quotation in a music essay) is compact JSON:
     {v:1, id, key:-7..7 (fifths; -3 = three flats), time:[num,den], bars:N, group:'auto'|'brace'|'bracket'|'none',
      staves:[{name, clef:'treble'|'alto'|'tenor'|'bass'|'treble8vb', bars:[[event,…], …]}]}
   event = {dur:'w'|'h'|'q'|'8'|'16'|'32', dots:0|1|2, notes:[{step:'C'…'B', alter:-2..2, oct:0..9, tie:bool}]}
        or {dur, dots, rest:true}
   optional on an event: dyn:'p'|'mf'|… (a dynamic under the stave) · art:'accent'|'staccato'|'tenuto'|'marcato'
                         hp:'<'|'>' (a hairpin starts here) · hpEnd:true (the hairpin ends here)
   optional on the figure: label (e.g. 'Fig. 1'; empty = numbered automatically from its place in the essay)
   alter is the sounding pitch (F sharp = alter 1 even inside G major); the engraver decides which accidentals print.

   Figures imported from MusicXML/MEI (js/music/score.js) also carry
     src:{fmt:'mei', data}   the excerpt's own notation: what is engraved (by Verovio, js/music/vrv.js) wherever it is shown
     extras:[{k, s, text, ids}]  notation outside the checkable subset (glissandi, harmonics, text, microtones, …): the
                             student ticks these off after Check (self-marked)
     times:[[num,den]|null per bar]  time signature changes · loose:true  bars may hold more than the time allows
                             (tuplets: the student writes the plain values) · from: where the excerpt came from
   and on events/notes: tup:[num,numbase] (a tuplet: num notes in the time of numbase) · clef (a clef change: the clef
   from this event on) · id (the notation's element ids, to colour the engraving) · note mt:true (a microtonal
   accidental: only the letter name and octave are checked; the accidental itself is an extra). */
(function(M){
'use strict';
const STEPS=['C','D','E','F','G','A','B'];
const DURS=['w','h','q','8','16','32'];
const DUR_TICKS={w:64,h:32,q:16,'8':8,'16':4,'32':2};      // a crotchet is 16 ticks
const DUR_NAME={w:'semibreve',h:'minim',q:'crotchet','8':'quaver','16':'semiquaver','32':'demisemiquaver'};
const CLEFS={treble:{bottom:30,label:'Treble'},alto:{bottom:24,label:'Alto'},tenor:{bottom:22,label:'Tenor'},bass:{bottom:18,label:'Bass'},treble8vb:{bottom:23,label:'Treble 8vb'}};
// key signature placement: steps above the bottom line, in the order the accidentals are written
const KEYPOS={
  treble:{s:[8,5,9,6,3,7,4],f:[4,7,3,6,2,5,1]},treble8vb:{s:[8,5,9,6,3,7,4],f:[4,7,3,6,2,5,1]},
  bass:{s:[6,3,7,4,1,5,2],f:[2,5,1,4,0,3,-1]},alto:{s:[7,4,8,5,2,6,3],f:[3,6,2,5,1,4,0]},tenor:{s:[2,6,3,7,4,8,5],f:[5,8,4,7,3,6,2]}};
const SHARP_ORDER='FCGDAEB',FLAT_ORDER='BEADGCF';

const dn=n=>n.oct*7+STEPS.indexOf(n.step);              // diatonic number (C4 = 28)
const fromDn=d=>({step:STEPS[((d%7)+7)%7],oct:Math.floor(d/7)});
const midi=n=>12*(n.oct+1)+[0,2,4,5,7,9,11][STEPS.indexOf(n.step)]+(n.alter|0);
const posOf=(n,clef)=>dn(n)-(CLEFS[clef]||CLEFS.treble).bottom; // half-spaces above the bottom line (0 = bottom line, 8 = top line)
const ticks=e=>{const b=DUR_TICKS[e.dur]||16,d=e.dots|0;let t=d===1?b*1.5:d===2?b*1.75:b;if(e.tup)t=Math.round(t*e.tup[1]/e.tup[0]*1000)/1000;return t};
const barTicks=time=>Math.round(time[0]*64/time[1]);
// the time signature (and its length in ticks) in force in bar b, and the clef in force at event i of a stave's bar b
const timeAt=(f,b)=>f.times&&f.times[b]||f.time;
// the key signature in force in bar b (a key change: f.keys[b])
const keyAt=(f,b)=>f.keys&&f.keys[b]!=null?f.keys[b]:f.key;
const barTicksAt=(f,b)=>barTicks(timeAt(f,b));
// clef changes come from events (e.clef) or, in a blank copy to write into, from the stave's list cc:[{b,t,clef}].
// i: event index in bar b (null: the end of the bar, -1: its start)
function clefAt(f,s,b,i){
  const st=f.staves[s];let c=st.clef;
  // the start of a bar (i = -1) includes a change at its very beginning
  for(let k=0;k<=b;k++){const bar=st.bars[k]||[];const n=k===b&&i!=null?(i<0?(bar[0]&&bar[0].clef?1:0):Math.min(i+1,bar.length)):bar.length;for(let j=0;j<n;j++)if(bar[j].clef)c=bar[j].clef}
  if(st.cc&&st.cc.length){const bar=st.bars[b]||[];let t=0;const n=i==null?bar.length:Math.max(0,Math.min(i,bar.length));for(let j=0;j<n;j++)t+=ticks(bar[j]);
    for(const x of st.cc)if(x.b<b||(x.b===b&&(i==null||x.t<=t+.001)))c=x.clef}
  return c;
}
// which steps the key signature alters: {F:1,C:1} for D major
function keyMap(key){const m={};key=key|0;if(key>0)for(let i=0;i<Math.min(7,key);i++)m[SHARP_ORDER[i]]=1;else for(let i=0;i<Math.min(7,-key);i++)m[FLAT_ORDER[i]]=-1;return m}
const KEY_NAMES={'-7':'C♭ major','-6':'G♭ major','-5':'D♭ major','-4':'A♭ major','-3':'E♭ major','-2':'B♭ major','-1':'F major','0':'C major / A minor','1':'G major','2':'D major','3':'A major','4':'E major','5':'B major','6':'F♯ major','7':'C♯ major'};
// beaming beat: dotted crotchet in compound /8 times, otherwise a crotchet
const beamBeat=time=>time[1]===8&&time[0]%3===0?24:16;

/* split a duration in ticks into note values that fit (for importing and filling rests): largest first, dotted allowed */
function splitTicks(t){
  const out=[];
  const opts=[];for(const d of DURS)for(const dots of [0,1,2])opts.push({dur:d,dots,t:ticks({dur:d,dots})});
  opts.sort((a,b)=>b.t-a.t);
  while(t>0){const o=opts.find(x=>x.t<=t);if(!o)break;out.push({dur:o.dur,dots:o.dots});t-=o.t}
  return out;
}
const durOfTicks=t=>{for(const d of DURS)for(const dots of [0,1,2])if(ticks({dur:d,dots})===t)return{dur:d,dots};return null};

let idN=0;
const newId=()=>'f'+Date.now().toString(36).slice(-5)+(idN++).toString(36)+Math.random().toString(36).slice(2,5);
function newFigure(o){
  o=o||{};
  const staves=(o.staves||[{name:'',clef:'treble'}]).map(s=>({name:s.name||'',clef:CLEFS[s.clef]?s.clef:'treble',bars:[]}));
  const f={v:1,id:o.id||newId(),key:o.key|0,time:o.time||[4,4],bars:o.bars||2,group:o.group||'auto',staves};
  return normalise(f);
}
/* PRESETS for the stave picker */
const PRESETS={
  single:{label:'One stave',staves:[{name:'',clef:'treble'}]},
  piano:{label:'Piano',staves:[{name:'Piano',clef:'treble'},{name:'',clef:'bass'}],group:'brace'},
  quartet:{label:'String quartet',staves:[{name:'Violin I',clef:'treble'},{name:'Violin II',clef:'treble'},{name:'Viola',clef:'alto'},{name:'Cello',clef:'bass'}],group:'bracket'},
  voicepiano:{label:'Voice + piano',staves:[{name:'Voice',clef:'treble'},{name:'Piano',clef:'treble'},{name:'',clef:'bass'}],group:'auto'},
};

/* validation: figure data from storage, backups or imports is untrusted. Returns a clean copy (or null). */
const DYNS=['ppp','pp','p','mp','mf','f','ff','fff','sf','sfz','fp','cresc.','dim.'],ARTS=['accent','staccato','tenuto','marcato'];
const clampI=(v,a,b,d)=>{v=Number(v);return Number.isFinite(v)?Math.max(a,Math.min(b,Math.round(v))):d};
function cleanEvent(e){
  if(!e||typeof e!=='object')return null;
  const dur=DURS.includes(String(e.dur))?String(e.dur):'q',dots=clampI(e.dots,0,2,0);
  const out={dur,dots};
  if(e.rest||!Array.isArray(e.notes)||!e.notes.length){out.rest=true}
  else{
    const seen=new Set();
    out.notes=e.notes.slice(0,8).map(n=>n&&STEPS.includes(n.step)?{step:n.step,alter:clampI(n.alter,-2,2,0),oct:clampI(n.oct,0,9,4),tie:!!n.tie}:null)
      .filter(n=>{if(!n)return false;const k=n.step+n.oct;if(seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>dn(a)-dn(b));
    if(!out.notes.length){delete out.notes;out.rest=true}
  }
  if(typeof e.dyn==='string'&&DYNS.includes(e.dyn))out.dyn=e.dyn;
  if(ARTS.includes(e.art))out.art=e.art;
  if(e.hp==='<'||e.hp==='>')out.hp=e.hp;
  if(e.hpEnd)out.hpEnd=true;
  if(Array.isArray(e.tup)&&e.tup.length===2){const a=clampI(e.tup[0],1,64,0),b=clampI(e.tup[1],1,64,0);if(a&&b&&a!==b)out.tup=[a,b]}
  if(CLEFS[e.clef])out.clef=e.clef;
  if(typeof e.id==='string'&&/^[A-Za-z0-9_. -]{1,240}$/.test(e.id))out.id=e.id;
  if(out.notes)e.notes.forEach(n=>{if(n&&n.mt){const m=out.notes.find(x=>x.step===n.step&&x.oct===clampI(n.oct,0,9,4));if(m)m.mt=true}});
  // an answer sheet's given material (js/aural/sheet.js): lock 'all' (printed in full), 'pitch' (a printed head: the
  // value is written) or 'rhythm' (printed rhythm: the pitch is written); nov: no value set yet; ph: no pitch set yet
  if(['all','pitch','rhythm'].includes(e.lock))out.lock=e.lock;
  if(e.nov)out.nov=true;
  if(out.notes&&e.notes.some(n=>n&&n.ph))out.notes.forEach(n=>n.ph=true);
  return out;
}
const SRC_MAX=900000;
function cleanExtra(x){
  if(!x||typeof x!=='object'||typeof x.text!=='string')return null;
  const o={k:String(x.k||'other').replace(/[^a-z0-9-]/gi,'').slice(0,30)||'other',s:clampI(x.s,-1,31,-1),text:x.text.slice(0,300)};
  if(Array.isArray(x.ids))o.ids=x.ids.filter(i=>typeof i==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(i)).slice(0,60);
  if(x.n!=null)o.n=clampI(x.n,1,999,1);
  return o;
}
function normalise(f){
  if(!f||typeof f!=='object')return null;
  const time=Array.isArray(f.time)?[clampI(f.time[0],1,32,4),[1,2,4,8,16].includes(+f.time[1])?+f.time[1]:4]:[4,4];
  const bars=clampI(f.bars,1,64,2); // up to 64 bars (the longest dictation-library melodies run to 48)
  const staves=(Array.isArray(f.staves)?f.staves:[]).slice(0,8).map(s=>({
    name:String(s&&s.name||'').slice(0,30),clef:s&&CLEFS[s.clef]?s.clef:'treble',
    bars:Array.from({length:bars},(_,b)=>(s&&Array.isArray(s.bars)&&Array.isArray(s.bars[b])?s.bars[b]:[]).slice(0,64).map(cleanEvent).filter(Boolean))}));
  (Array.isArray(f.staves)?f.staves:[]).slice(0,8).forEach((s,i)=>{if(s&&Array.isArray(s.cc)){const cc=s.cc.filter(x=>x&&CLEFS[x.clef]).slice(0,32).map(x=>({b:clampI(x.b,0,bars-1,0),t:Math.max(0,Math.min(1024,+x.t||0)),clef:x.clef}));if(cc.length)staves[i].cc=cc}});
  if(!staves.length)staves.push({name:'',clef:'treble',bars:Array.from({length:bars},()=>[])});
  const label=typeof f.label==='string'?f.label.slice(0,40):'';
  const out={v:1,label,id:typeof f.id==='string'&&/^[A-Za-z0-9_]{1,24}$/.test(f.id)?f.id:newId(),key:clampI(f.key,-7,7,0),time,bars,
    group:['auto','brace','bracket','none'].includes(f.group)?f.group:'auto',staves};
  if(Array.isArray(f.times)&&f.times.some(Boolean))out.times=Array.from({length:bars},(_,b)=>{const t=f.times[b];return Array.isArray(t)?[clampI(t[0],1,64,4),[1,2,4,8,16,32].includes(+t[1])?+t[1]:4]:null});
  if(Array.isArray(f.keys)&&f.keys.some(k=>k!=null&&(k|0)!==out.key))out.keys=Array.from({length:bars},(_,b)=>clampI(f.keys[b]!=null?f.keys[b]:out.key,-7,7,out.key));
  if(f.loose)out.loose=true;
  if(f.src&&typeof f.src==='object'&&['mei'].includes(f.src.fmt)&&typeof f.src.data==='string'&&f.src.data.length<=SRC_MAX&&/<mei[\s>]/.test(f.src.data))out.src={fmt:f.src.fmt,data:f.src.data};
  if(Array.isArray(f.extras))out.extras=f.extras.slice(0,200).map(cleanExtra).filter(Boolean);
  if(typeof f.from==='string')out.from=f.from.slice(0,160);
  return out;
}
const clone=f=>JSON.parse(JSON.stringify(f));
// how the staves are joined at the left: a brace for one instrument on two staves (piano), a bracket for an ensemble
function groupOf(f){
  if(f.group&&f.group!=='auto')return f.group;
  if(f.staves.length<2)return'none';
  const piano=/piano|pno|keyboard|organ|harp|^rh$|^lh$/i;
  if(f.staves.length===2&&(f.staves.some(s=>piano.test(s.name))||!f.staves[1].name))return'brace';
  return'bracket';
}
// a figure with every note removed: what the student writes into (staves, clefs, key, time and bars kept)
// (clef changes are kept as placeholders in the pad's bars by the pad itself; src/extras aren't needed to write into)
const blankOf=f=>{const cc=clefChanges(f);const o=Object.assign(clone(f),{staves:f.staves.map((s,i)=>{const r={name:s.name,clef:s.clef,bars:s.bars.map(()=>[])};const c=cc.filter(x=>x.s===i).map(x=>({b:x.b,t:x.t,clef:x.clef}));if(c.length)r.cc=c;return r})});delete o.src;delete o.extras;return o};
// clef changes in a figure, per stave and bar: [{s,b,t (ticks into the bar),clef}]
function clefChanges(f){const out=[];f.staves.forEach((st,s)=>{if(st.cc)for(const x of st.cc)out.push({s,b:x.b,t:x.t,clef:x.clef});st.bars.forEach((bar,b)=>{let t=0;for(const e of bar){if(e.clef)out.push({s,b,t,clef:e.clef});t+=ticks(e)}})});return out}
const noteCount=f=>f.staves.reduce((a,s)=>a+s.bars.reduce((b,bar)=>b+bar.reduce((c,e)=>c+(e.rest?1:e.notes.length),0),0),0);
const isEmpty=f=>f.staves.every(s=>s.bars.every(b=>!b.length));
/* the pitch a note on staff position pos would have, given the key and any accidental earlier in the bar */
function pitchAt(pos,clef,key,barState){
  const p=fromDn(pos+(CLEFS[clef]||CLEFS.treble).bottom);
  const k=p.step+p.oct;
  const alter=barState&&k in barState?barState[k]:(keyMap(key)[p.step]||0);
  return{step:p.step,oct:p.oct,alter};
}
/* accidental state in a bar up to (not including) event index i: {'F4':1,…} */
function barStateBefore(bar,i){const st={};for(let k=0;k<i&&k<bar.length;k++){const e=bar[k];if(e.notes)for(const n of e.notes)st[n.step+n.oct]=n.alter|0}return st}
const usedTicks=bar=>Math.round(bar.reduce((a,e)=>a+ticks(e),0)*100)/100;
const pitchName=n=>n.step+(n.alter===1?'♯':n.alter===-1?'♭':n.alter===2?'𝄪':n.alter===-2?'𝄫':'')+n.oct;
function eventLabel(e){const d=DUR_NAME[e.dur]+(e.dots?(e.dots===2?' double-dotted':' dotted'):'');return e.rest?d+' rest':d+' '+e.notes.map(pitchName).join('+')}

Object.assign(M,{DYNS,ARTS,STEPS,DURS,DUR_TICKS,DUR_NAME,CLEFS,KEYPOS,KEY_NAMES,SHARP_ORDER,FLAT_ORDER,dn,fromDn,midi,posOf,ticks,barTicks,timeAt,keyAt,barTicksAt,clefAt,clefChanges,keyMap,beamBeat,
  splitTicks,durOfTicks,newId,newFigure,PRESETS,cleanEvent,normalise,clone,groupOf,blankOf,noteCount,isEmpty,pitchAt,barStateBefore,usedTicks,pitchName,eventLabel});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
