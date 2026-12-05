/* RecallHSC Music · Aural: melodies for sight-singing and melodic dictation, made up on the device.
   Pure functions shared by the page and the Node tests (global RecallAural, or module.exports). Needs RecallMusic
   (js/music/figure.js) for the note helpers. Every melody is original: generated from a seed by the rules below, never
   taken from a score or a recording.

   RecallAural.generate({level, mode:'sing'|'dict', clef, keyMax, modes:'major'|'minor'|'both', tempo, seed})
     -> {fig (a one-stave RecallMusic figure), level, seed, key (fifths), minor, tonic {step,alter,oct}, time, bars, tempo,
         degrees (scale degree of each note, tonic = 0), name ('D major')}
   RecallAural.timeline(fig, tempo, {pickup}) -> {notes:[{t,d,midi}], beat (s), bar (s), total (s), beats per bar}
   RecallAural.LEVELS  what each level allows (keys, metres, rhythms, leaps, range, length)

   How a melody is built (HSC Music 2 style: short, tonal, singable)
     1 key and metre from the level (or the settings); minor keys use the raised leading note (harmonic minor), never
       an augmented second
     2 rhythm bar by bar from cells of whole beats (so every bar adds up exactly); a longer note at the half-way
       cadence; the last bar ends with a long tonic
     3 pitches as scale degrees by a guided random walk: mostly steps, leaps by level (larger leaps only between notes
       of one chord, then a step back the other way), no tritones or sevenths, start on a note of the tonic triad, a
       dominant-chord note at the half-way cadence, and end on the tonic by step (or from the dominant at level 3+)
     4 the tonic's octave is chosen so the whole melody sits in a comfortable range for the clef */
(function(A){
'use strict';
const M=typeof RecallMusic!=='undefined'?RecallMusic:(typeof require!=='undefined'?require('../music/figure.js'):null);
const STEPS=['C','D','E','F','G','A','B'];
const mod=(a,n)=>((a%n)+n)%n;

/* ---------- random numbers from a seed (mulberry32) ---------- */
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function pickW(r,items){let s=0;for(const[,w]of items)s+=w;if(s<=0)return null;let x=r()*s;for(const[v,w]of items){x-=w;if(x<=0)return v}return items[items.length-1][0]}

/* ---------- keys ---------- */
// tonic of the major and the minor key for each key signature (fifths)
const MAJOR={'-6':['G',-1],'-5':['D',-1],'-4':['A',-1],'-3':['E',-1],'-2':['B',-1],'-1':['F',0],'0':['C',0],'1':['G',0],'2':['D',0],'3':['A',0],'4':['E',0],'5':['B',0],'6':['F',1]};
const MINOR={'-6':['E',-1],'-5':['B',-1],'-4':['F',0],'-3':['C',0],'-2':['G',0],'-1':['D',0],'0':['A',0],'1':['E',0],'2':['B',0],'3':['F',1],'4':['C',1],'5':['G',1],'6':['D',1]};
const accName=a=>a===1?'♯':a===-1?'♭':'';
function keyName(key,minor){const t=(minor?MINOR:MAJOR)[key];return t[0]+accName(t[1])+(minor?' minor':' major')}

/* ---------- levels ----------
   rhythm cells are lists of ticks (crotchet = 16); 'b' cells fill one beat, 'bb' two beats. Negative = a rest. */
const SIMPLE_CELLS={
  1:{b:[[[16],5]],bb:[[[32],2]]},
  2:{b:[[[16],5],[[8,8],2.5]],bb:[[[32],1.5]]},
  3:{b:[[[16],4],[[8,8],3]],bb:[[[32],1],[[24,8],2]]},
  4:{b:[[[16],3],[[8,8],3],[[4,4,4,4],1],[[8,4,4],1],[[4,4,8],1],[[12,4],1.2]],bb:[[[32],.8],[[24,8],1.5]]},
  5:{b:[[[16],3],[[8,8],3],[[4,4,4,4],1],[[8,4,4],1],[[4,4,8],1],[[12,4],1.2],[[4,8,4],.6]],bb:[[[32],.7],[[24,8],1.4],[[8,16,8],.8]]},
};
const COMPOUND_CELLS={
  3:{b:[[[24],3],[[16,8],4],[[8,8,8],3]],bb:[[[48],1]]},
  4:{b:[[[24],2],[[16,8],4],[[8,8,8],3],[[12,4,8],1.2],[[8,4,4,8],.8]],bb:[[[48],.8]]},
  5:{b:[[[24],2],[[16,8],4],[[8,8,8],3],[[12,4,8],1.2],[[8,4,4,8],.8],[[4,4,4,4,8],.6]],bb:[[[48],.6]]},
};
// interval weights in scale steps (0 = repeat, 1 = step, 2 = third, 3 = fourth, 4 = fifth, 5 = sixth, 7 = octave)
const LEVELS={
  1:{name:'Level 1',blurb:'C, G or F major · steps and small leaps in the tonic triad · crotchets and minims',keyMax:1,minor:false,metres:[[4,4],[3,4],[2,4]],
     iv:{0:1,1:7,2:2},chordLeaps:true,range:[-1,5],sing:4,dict:2,tempo:72},
  2:{name:'Level 2',blurb:'Up to 2 sharps or flats, major and minor · leaps of a third to a fifth in I and V · quavers',keyMax:2,minor:true,metres:[[4,4],[3,4],[2,4]],
     iv:{0:1,1:6,2:3,3:1,4:.8},chordLeaps:true,range:[-3,7],sing:4,dict:2,tempo:76},
  3:{name:'Level 3',blurb:'Up to 3 sharps or flats · 6/8 · dotted rhythms · leaps up to a fifth',keyMax:3,minor:true,metres:[[4,4],[3,4],[6,8]],
     iv:{0:1,1:5,2:3,3:1.5,4:1},chordLeaps:true,range:[-3,8],sing:4,dict:4,tempo:80},
  4:{name:'Level 4',blurb:'Up to 4 sharps or flats · semiquavers and rests · leaps up to a sixth and the octave',keyMax:4,minor:true,metres:[[4,4],[3,4],[2,4],[6,8]],
     iv:{0:.8,1:5,2:3,3:1.5,4:1.2,5:.6,7:.3},chordLeaps:false,range:[-5,9],sing:8,dict:4,tempo:84,rests:true},
  5:{name:'Level 5',blurb:'Up to 5 sharps or flats · syncopation · 9/8 · wider leaps',keyMax:5,minor:true,metres:[[4,4],[3,4],[6,8],[9,8],[2,4]],
     iv:{0:.6,1:4.5,2:3,3:1.6,4:1.2,5:.8,7:.4},chordLeaps:false,range:[-5,10],sing:8,dict:4,tempo:88,rests:true},
};
// comfortable written range per clef, as diatonic numbers (C4 = 28)
const WINDOW={treble:[26,39],bass:[16,29],alto:[21,34],tenor:[19,32]};
const CHORDS=[[0,2,4],[4,6,1],[3,5,0]],CHORDS_MORE=[[0,2,4],[4,6,1],[3,5,0],[1,3,5],[5,0,2]];

const compound=time=>time[1]===8&&time[0]%3===0;
const beatTicks=time=>compound(time)?24:Math.round(64/time[1]);
const beatsPerBar=time=>compound(time)?time[0]/3:time[0];

/* ---------- rhythm ---------- */
// one bar as a list of tick lengths (negative = rest). kind: 'mid' (the half-way cadence: ends on a long note), 'end'
function barRhythm(r,lv,time,kind,L){
  const bt=beatTicks(time),nb=beatsPerBar(time),comp=compound(time);
  const cells=comp?COMPOUND_CELLS[Math.max(3,lv)]:SIMPLE_CELLS[lv];
  const out=[];let b=0;
  // the last bar: some short notes, then the final tonic held to the end of the bar
  if(kind==='end'){
    // 2/4 and 6/8: the whole bar or the last beat; 3/4 and 9/8: the whole bar or two beats; 4/4: two, three or four beats
    const W=nb===4?{2:2,3:.8,4:1}:nb===3?{2:1,3:2}:{1:1,2:2};
    const holdOpts=Object.entries(W).map(([k,w])=>[+k,lv===1&&+k===nb?w*2:w]).filter(([k])=>k<=nb&&M.durOfTicks(k*bt));
    const hold=pickW(r,holdOpts);
    for(;b<nb-hold;b++)out.push(...pickW(r,cells.b));
    out.push(hold*bt);return out;
  }
  const end=kind==='mid'?nb-1:nb;
  while(b<end){
    const room=end-b,two=room>=2&&(nb!==4||b%2===0)&&(comp||nb!==2||b===0);
    const pool=two?cells.b.map(([c,w])=>[c,w]).concat(cells.bb.map(([c,w])=>[c,w])):cells.b;
    const c=pickW(r,pool);out.push(...c);b+=c.reduce((a,t)=>a+t,0)/bt;
  }
  if(kind==='mid'){
    // the cadence note: a whole beat (or with a breath after it at levels 4-5)
    if(L.rests&&r()<.45&&!comp){out.push(bt/2,-bt/2)}else out.push(bt);
    // lengthen the cadence note over the beat before when that beat was a single note
    if(!comp&&out.length>=2&&out[out.length-2]===bt&&out[out.length-1]===bt&&M.durOfTicks(2*bt)&&r()<.6){out.pop();out[out.length-1]=2*bt}
  }
  return out;
}

/* ---------- pitch ---------- */
function noteOf(deg,ctx){
  const idx=ctx.ti+deg,step=STEPS[mod(idx,7)],oct=ctx.oct+Math.floor(idx/7);
  let alter=M.keyMap(ctx.key)[step]||0;
  if(ctx.minor&&mod(deg,7)===6)alter+=1; // the raised leading note
  return{step,alter,oct,tie:false};
}
const semis=(a,b,ctx)=>Math.abs(M.midi(noteOf(b,ctx))-M.midi(noteOf(a,ctx)));
const inChord=(a,b,chords)=>chords.some(c=>c.includes(mod(a,7))&&c.includes(mod(b,7)));
// can the melody move from degree a to b (rules that never bend)
function allowed(a,b,ctx,L){
  const iv=Math.abs(b-a),s=semis(a,b,ctx);
  if(!(iv in L.iv))return false;
  if(s===6||s===10||s===11||s>12)return false;          // no tritones, sevenths or compound leaps
  if(iv===1&&s===3)return false;                       // no augmented second (harmonic minor 6-7)
  if(iv>=2&&L.chordLeaps&&!inChord(a,b,CHORDS))return false;
  if(iv>=3&&!L.chordLeaps&&!inChord(a,b,CHORDS_MORE))return false;
  return true;
}
function pitches(r,n,anchors,lo,hi,ctx,L){
  // anchors: {index: [allowed degrees]}; fixed positions are chosen first so the walk can aim at them
  const deg=new Array(n).fill(null);
  for(const [i,opts] of Object.entries(anchors)){const o=opts.filter(d=>d>=lo&&d<=hi);if(!o.length)return null;deg[i]=o[Math.floor(r()*o.length)]}
  for(let i=1;i<n;i++){
    if(deg[i]!=null){if(!allowed(deg[i-1],deg[i],ctx,L))return null;continue}
    let j=i+1;while(j<n&&deg[j]==null)j++;
    const prev=deg[i-1],prev2=i>=2?deg[i-2]:null,left=j-i;
    const opts=[];
    for(let d=lo;d<=hi;d++){
      if(!allowed(prev,d,ctx,L))continue;
      const iv=d-prev;let w=L.iv[Math.abs(iv)];
      if(iv===0&&prev2===prev)continue;                                            // at most two repeated notes
      if(prev2!=null&&Math.abs(prev-prev2)>=3&&(Math.sign(iv)===Math.sign(prev-prev2)||Math.abs(iv)>2))continue; // after a leap: back by step (or a third)
      if(prev2!=null&&Math.abs(prev-prev2)>=2&&Math.abs(iv)>=2&&Math.sign(iv)===Math.sign(prev-prev2))w*=.25; // no chains of leaps one way
      if(ctx.minor&&mod(prev,7)===6&&iv!==1)w*=.15;                                 // the leading note rises to the tonic
      if(!ctx.minor&&mod(prev,7)===6&&iv===1)w*=2;
      if(j<n){const gap=Math.abs(deg[j]-d);if(gap>left*2+2)continue;if(gap>left*2)w*=.3}
      if(j<n&&left===1&&!allowed(d,deg[j],ctx,L))continue;
      opts.push([d,w]);
    }
    const d=pickW(r,opts);if(d==null)return null;deg[i]=d;
  }
  return deg;
}

/* ---------- a whole melody ---------- */
function generate(o){
  o=o||{};
  const level=Math.max(1,Math.min(5,o.level|0||1)),L=LEVELS[level],mode=o.mode==='dict'?'dict':'sing';
  const seed=(o.seed==null?Math.floor(Math.random()*2**31):o.seed)>>>0,r=rng(seed);
  const clef=WINDOW[o.clef]?o.clef:'treble';
  for(let attempt=0;attempt<200;attempt++){
    // key: up to keyMax sharps or flats; minor when the level and the settings allow it
    const kmax=Math.max(0,Math.min(6,o.keyMax==null||o.keyMax==='auto'?L.keyMax:+o.keyMax));
    const wantMinor=o.modes==='minor'?true:o.modes==='major'?false:L.minor&&r()<.4;
    const key=Math.round(r()*2*kmax)-kmax,minor=wantMinor;
    const t=(minor?MINOR:MAJOR)[key];
    const metres=o.time?[o.time]:L.metres;
    const time=metres[Math.floor(r()*metres.length)].slice();
    const bars=o.bars||(mode==='dict'?L.dict:L.sing);
    const tempo=o.tempo&&o.tempo!=='auto'?Math.max(40,Math.min(160,+o.tempo)):L.tempo+(compound(time)?-20:0);
    // rhythm: every bar adds up by construction
    const mid=bars>=4?Math.floor(bars/2)-1:-1,rh=[];
    for(let b=0;b<bars;b++)rh.push(barRhythm(r,level,time,b===bars-1?'end':b===mid?'mid':'',L));
    const n=rh.flat().filter(x=>x>0).length;
    // range: the level's box, moved so the tonic's octave fits the clef
    let [lo,hi]=L.range;const ti=STEPS.indexOf(t[0]),w=WINDOW[clef];
    let oct=null;
    for(let shrink=0;shrink<6&&oct==null;shrink++){
      const cands=[];for(let k=1;k<=6;k++){const base=k*7+ti;if(base+lo>=w[0]&&base+hi<=w[1])cands.push(k)}
      if(cands.length){const c=(w[0]+w[1])/2;cands.sort((a,b)=>Math.abs(a*7+ti+(lo+hi)/2-c)-Math.abs(b*7+ti+(lo+hi)/2-c));oct=cands[0]}
      else if(shrink%2)lo++;else hi--;
    }
    if(oct==null)continue;
    const ctx={key,minor,ti,oct};
    // anchors: start in the tonic triad, a dominant note at the half-way cadence, end on the tonic
    const anchors={0:level===1?[0]:[0,2,4,-3].filter(d=>d>=lo)},last=n-1;
    const fin=[0,7].filter(d=>d>=lo&&d<=hi);
    anchors[last]=fin.length>1&&r()<.3?[7]:[0];
    const F=anchors[last][0];
    anchors[last-1]=level>=3&&r()<.35?[F-3,F+4,F+1,F-1]:[F+1,F-1];
    if(mid>=0){let k=0;for(let b=0;b<=mid;b++)k+=rh[b].filter(x=>x>0).length;anchors[k-1]=[4,1,-1,-3,6].filter(d=>d!==F)}
    const deg=pitches(r,n,anchors,lo,hi,ctx,L);
    if(!deg)continue;
    // no more than an octave plus the level's allowance, and not too static
    const amb=Math.max(...deg)-Math.min(...deg);if(amb<Math.min(4,level+2)||amb>L.range[1]-L.range[0])continue;
    // the figure
    let k=0;const evs=rh.map(bar=>bar.map(tk=>{const d=M.durOfTicks(Math.abs(tk));if(tk<0)return{dur:d.dur,dots:d.dots,rest:true};return{dur:d.dur,dots:d.dots,notes:[noteOf(deg[k++],ctx)]}}));
    const fig=M.normalise({id:'aural'+(seed%1e6).toString(36),key,time,bars,group:'none',staves:[{name:'',clef,bars:evs}]});
    return{fig,level,mode,seed,key,minor,tonic:{step:t[0],alter:t[1],oct},time,bars,tempo,degrees:deg,name:keyName(key,minor),clef};
  }
  // should never happen: a plain fallback (C major scale fragment)
  return generate(Object.assign({},o,{seed:seed+1,level:1,keyMax:0,modes:'major'}));
}

/* ---------- playback timing ---------- */
function timeline(fig,tempo,o){
  const time=fig.time,bt=beatTicks(time),spt=60/(tempo*bt); // seconds per tick (tempo counts the beat: dotted crotchet in 6/8)
  const notes=[];let t=0;
  const st=fig.staves[0];
  for(let b=0;b<fig.bars;b++){
    const bar=st.bars[b]||[];let used=0;
    for(const e of bar){const d=M.ticks(e)*spt;
      if(!e.rest&&e.notes){for(const n of e.notes){const prev=notes.find(x=>x.tie&&x.midi===M.midi(n)&&Math.abs(x.t+x.d-t)<1e-6);
        if(prev){prev.d+=d;prev.tie=n.tie}else notes.push({t,d,midi:M.midi(n),tie:n.tie})}}
      t+=d;used+=M.ticks(e)}
    // a bar left short (an answer still being written) still takes its full length
    const full=M.barTicksAt(fig,b);if(used<full&&!(b===0&&o&&o.pickup))t+=(full-used)*spt; // (an anacrusis is not padded)
  }
  return{notes:notes.map(({t,d,midi})=>({t,d,midi})),beat:bt*spt,bar:M.barTicks(time)*spt,total:t,beats:beatsPerBar(time)};
}
// the starting note's scale-degree name, for the given information
const DEG_NAMES=['tonic','supertonic','mediant','subdominant','dominant','submediant','leading note'];
const degName=d=>DEG_NAMES[mod(d,7)];

Object.assign(A,{LEVELS,WINDOW,MAJOR,MINOR,generate,timeline,keyName,degName,rng,compound,beatTicks,beatsPerBar,noteOf,_:{barRhythm,pitches,allowed,semis}});
})(typeof globalThis!=='undefined'?(globalThis.RecallAural=globalThis.RecallAural||{}):this.RecallAural=this.RecallAural||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallAural;
