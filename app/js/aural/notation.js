/* RecallHSC Music · Aural: a compact text notation for the dictation library (js/aural/library.json), turned into
   RecallMusic figures. Shared by the page, the tests and the transcription checker (global RecallAural, or
   module.exports).

   RecallAural.parseMusic(text, {key, time:'3/4', clef}) -> {fig, pickup, errors:[…]}
   RecallAural.libFigure(entry) -> {fig, pickup, errors} for a library entry ({key, time, clef, music} or parts:[{clef,music}])

   Notation (one line per part; bars separated by |):
     note   letter, accidental AS PRINTED (# b n x ## bb, or nothing), octave (C4 = middle C), value (w h q e s t =
            semibreve … demisemiquaver), dots, ~ for a tie to the next note:  F#4q.  Bb3e  C5h~  En5s
            The key signature applies and a printed accidental lasts to the end of the bar (and through a tie).
     rest   r + value + dots: rq  re.  rh ;  R = a whole-bar rest
     tuplet 3( … ) around the notes of a triplet:  3(C5e D5e E5e)
     marks  [3/4] time change at the start of a bar · [K:-2] key change from here · [clef:bass] clef change
   A first bar shorter than the time signature is an anacrusis (pickup). */
(function(A){
'use strict';
const M=typeof RecallMusic!=='undefined'?RecallMusic:(typeof require!=='undefined'?require('../music/figure.js'):null);
const DUR={w:'w',h:'h',q:'q',e:'8',s:'16',t:'32'};
const ACC={'':null,'#':1,'b':-1,'n':0,'x':2,'##':2,'bb':-2};
const NOTE=/^([A-G])(bb|##|b|#|n|x)?(\d)([whqest])(\.{0,2})(~?)$/,REST=/^r([whqest])(\.{0,2})$/;
function parseTime(t){const m=/^(\d+)\/(\d+)$/.exec(String(t||'4/4').trim());return m?[+m[1],+m[2]]:null}
function parseMusic(text,o){
  o=o||{};const errors=[];
  let key=o.key|0;const time=parseTime(o.time)||[4,4],clef=M.CLEFS[o.clef]?o.clef:'treble';
  const src=String(text||'').replace(/\|\||:\||\|:/g,'|').replace(/(\d)\(/g,' $1( ').replace(/\)/g,' ) ');
  const barsTxt=src.split('|').map(s=>s.trim());if(barsTxt.length&&!barsTxt[barsTxt.length-1])barsTxt.pop();
  const bars=[],times=[],keys=[];let tied=null,curTime=time,anyTimeChange=false;
  barsTxt.forEach((bt,b)=>{
    const out=[],state={};let tup=null;
    const km=M.keyMap(key);
    for(const tok of bt.split(/\s+/).filter(Boolean)){
      let m;
      if(/^\[\d+\/\d+\]$/.test(tok)){curTime=parseTime(tok.slice(1,-1));anyTimeChange=true;continue}
      if((m=/^\[K:(-?\d)\]$/.exec(tok))){key=+m[1];Object.assign(km,{});for(const k of Object.keys(km))delete km[k];Object.assign(km,M.keyMap(key));continue}
      if((m=/^\[clef:([a-z0-9]+)\]$/.exec(tok))){if(M.CLEFS[m[1]])out.pendingClef=m[1];else errors.push(`bar ${b+1}: unknown clef ${m[1]}`);continue}
      if((m=/^(\d)\($/.exec(tok))){tup=+m[1];continue}
      if(tok===')'){tup=null;continue}
      let e=null;
      if(tok==='R'){e={dur:'w',dots:0,rest:true,whole:true}}
      else if((m=REST.exec(tok))){e={dur:DUR[m[1]],dots:m[2].length,rest:true}}
      else if((m=NOTE.exec(tok))){
        const step=m[1],oct=+m[3],k=step+oct,acc=ACC[m[2]||''];
        let alter;
        if(acc!=null){alter=acc;state[k]=acc}
        else if(k in state)alter=state[k];
        else if(tied&&tied.step===step&&tied.oct===oct)alter=tied.alter;
        else alter=km[step]||0;
        const n={step,alter,oct,tie:m[6]==='~'};
        e={dur:DUR[m[4]],dots:m[5].length,notes:[n]};
        tied=n.tie?n:null;
      }
      else{errors.push(`bar ${b+1}: can't read "${tok}"`);continue}
      if(!e.rest)void 0;else tied=null;
      if(tup)e.tup=[tup,tup===3?2:tup===5||tup===6||tup===7?4:tup===2?3:2];
      if(out.pendingClef){e.clef=out.pendingClef;delete out.pendingClef}
      out.push(e);
    }
    delete out.pendingClef;
    times.push(curTime);keys.push(key);
    bars.push(out);
  });
  // whole-bar rests take the bar's length
  bars.forEach((bar,b)=>bar.forEach((e,i)=>{if(e.whole){const t=M.barTicks(times[b]),d=M.durOfTicks(t);if(d){e.dur=d.dur;e.dots=d.dots}delete e.whole}}));
  // bars add up: an anacrusis first bar (and the matching short last bar) may be shorter, never longer
  bars.forEach((bar,b)=>{const used=M.usedTicks(bar),full=M.barTicks(times[b]);
    if(used>full+.01)errors.push(`bar ${b+1}: ${used/16} beats in a ${times[b].join('/')} bar`);
    else if(used<full-.01&&b!==0&&b!==bars.length-1)errors.push(`bar ${b+1}: only ${used/16} crotchet beats in a ${times[b].join('/')} bar`);
    if(!bar.length)errors.push(`bar ${b+1}: empty`)});
  const pickup=bars.length>1&&M.usedTicks(bars[0])<M.barTicks(times[0])-.01;
  const f={id:o.id||'lib',key:o.key|0,time,bars:bars.length,group:'none',staves:[{name:o.name||'',clef,bars}]};
  if(anyTimeChange)f.times=times;
  if(keys.some(k=>k!==(o.key|0)))f.keys=keys;
  if(bars.some(b=>b.some(e=>e.tup)))f.loose=true;
  const fig=M.normalise(f);
  if(!fig||!fig.bars)errors.push('no bars');
  return{fig,pickup,errors};
}
// a library entry -> one figure (several parts become several staves)
function libFigure(x){
  const parts=x.parts&&x.parts.length?x.parts:[{clef:x.clef,music:x.music,name:''}];
  const res=parts.map((p,i)=>parseMusic(p.music,{key:x.key,time:x.time,clef:p.clef||x.clef,id:x.id,name:p.name||''}));
  const errors=[].concat(...res.map((r,i)=>r.errors.map(e=>(parts.length>1?`part ${i+1} `:'')+e)));
  const fig=res[0].fig;
  if(res.length>1){
    const nb=Math.max(...res.map(r=>r.fig.bars));
    if(res.some(r=>r.fig.bars!==nb))errors.push('parts have different numbers of bars');
    fig.staves=res.map(r=>r.fig.staves[0]);fig.bars=nb;fig.group='bracket';
    for(const s of fig.staves)while(s.bars.length<nb)s.bars.push([]);
  }
  fig.id=String(x.id||'lib').replace(/[^A-Za-z0-9_]/g,'').slice(0,24)||'lib';
  return{fig:M.normalise(fig),pickup:res[0].pickup,errors};
}
Object.assign(A,{parseMusic,libFigure,parseTime});
})(typeof globalThis!=='undefined'?(globalThis.RecallAural=globalThis.RecallAural||{}):this.RecallAural=this.RecallAural||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallAural;
