/* RecallHSC Music · matcher: marks a recalled figure against the expected one.
   Both are figures in the same format (from tap entry, or from reading the student's handwriting). For each stave and
   bar, the two event lists are aligned left to right by dynamic programming (substitute / insert / delete), so one
   missing or extra note doesn't shift every later note into "wrong". Each expected event ends up:
     ok       right pitch(es) and right rhythm
     pitch    right rhythm, wrong pitch (or wrong chord)
     rhythm   right pitch, wrong duration or dots
     wrong    both wrong
     missing  nothing written for it
   Written events with no partner are 'extra'. Ties are not marked. Expression (dynamics, hairpins, accents) is a
   separate, softer check on the aligned events: reported in expr and exprMarks, never part of pct.
   match(expected, given, {pitchOnly, rhythmOnly, ignoreOctave}) ->
     {marks:{'s:b:i':status}, extra:[{s,b,i}], n, ok, pct, pass, counts} */
(function(M){
'use strict';
const pkey=(n,o,mt)=>n.step+(o&&o.ignoreOctave?'':n.oct)+(mt&&mt.has(n.step+n.oct)?'':':'+(n.alter|0));
// a: the expected event. Its microtonal notes (mt) are checked by letter name and octave only: the quarter-tone
// accidental is self-marked (an extra), and nothing a student can tap or write in plain notation could equal it.
function samePitch(a,b,o){
  if(a.rest||b.rest)return!!a.rest===!!b.rest;
  if(a.notes.length!==b.notes.length)return false;
  const mt=a.notes.some(n=>n.mt)?new Set(a.notes.filter(n=>n.mt).map(n=>n.step+n.oct)):null;
  const A=a.notes.map(n=>pkey(n,o,mt)).sort().join(','),B=b.notes.map(n=>pkey(n,o,mt)).sort().join(',');
  return A===B;
}
const sameRhythm=(a,b)=>a.dur===b.dur&&(a.dots|0)===(b.dots|0);
function status(a,b,o){
  const p=o&&o.rhythmOnly?true:samePitch(a,b,o),r=o&&o.pitchOnly?true:sameRhythm(a,b);
  return p&&r?'ok':p?'rhythm':r?'pitch':'wrong';
}
const COST={ok:0,rhythm:.6,pitch:.6,wrong:1.4};
function alignEvents(E,A,o){
  const n=E.length,m=A.length,D=[],B=[];
  for(let i=0;i<=n;i++){D.push(new Array(m+1).fill(0));B.push(new Array(m+1).fill(''))}
  for(let i=1;i<=n;i++){D[i][0]=i;B[i][0]='del'}for(let j=1;j<=m;j++){D[0][j]=j;B[0][j]='ins'}
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
    const st=status(E[i-1],A[j-1],o),a=D[i-1][j-1]+COST[st],b=D[i-1][j]+1,c=D[i][j-1]+1;
    if(a<=b&&a<=c){D[i][j]=a;B[i][j]='sub'}else if(b<=c){D[i][j]=b;B[i][j]='del'}else{D[i][j]=c;B[i][j]='ins'}
  }
  const ops=[];let i=n,j=m;
  while(i>0||j>0){const op=B[i][j];if(op==='sub'){ops.push({op,e:i-1,a:j-1,st:status(E[i-1],A[j-1],o)});i--;j--}else if(op==='del'){ops.push({op,e:i-1});i--}else{ops.push({op:'ins',a:j-1});j--}}
  return ops.reverse();
}
function match(exp,got,o){
  o=o||{};const marks={},extra=[],exprMarks={},expr={n:0,ok:0};
  const exprCheck=(e,a,k)=>{for(const f of ['dyn','hp','art']){if(!e[f])continue;expr.n++;if(a&&a[f]===e[f])expr.ok++;else exprMarks[k]=(exprMarks[k]||[]).concat(f)}};const counts={ok:0,pitch:0,rhythm:0,wrong:0,missing:0,extra:0};let n=0;
  exp.staves.forEach((st,s)=>{
    for(let b=0;b<exp.bars;b++){
      const E=st.bars[b]||[],A=(got&&got.staves[s]&&got.staves[s].bars[b])||[];
      // a bar that is all rest in the expected figure: a written whole-bar rest of any length counts
      for(const op of alignEvents(E,A,o)){
        if(op.op==='sub'){exprCheck(E[op.e],A[op.a],s+':'+b+':'+op.e);let stt=op.st;if(E[op.e].rest&&A[op.a].rest&&E.length===1&&A.length===1)stt='ok';marks[s+':'+b+':'+op.e]=stt;counts[stt]++;n++}
        else if(op.op==='del'){exprCheck(E[op.e],null,s+':'+b+':'+op.e);marks[s+':'+b+':'+op.e]='missing';counts.missing++;n++}
        else{extra.push({s,b,i:op.a});counts.extra++}
      }
    }
  });
  // half credit for a right pitch with the wrong rhythm (and the reverse); extras cost half an event each
  const score=counts.ok+.5*(counts.pitch+counts.rhythm);
  const pct=n?Math.max(0,Math.round(100*score/(n+.5*counts.extra))):0;
  return{marks,extra,n,ok:counts.ok,counts,pct,pass:pct>=(o.pass||80),expr,exprMarks};
}
/* the same alignment seen from the attempt's side: {'s:b:i' (written event): status | 'extra'} */
function attemptMarks(exp,got,o){
  const out={};exp.staves.forEach((st,s)=>{for(let b=0;b<exp.bars;b++){const E=st.bars[b]||[],A=(got.staves[s]&&got.staves[s].bars[b])||[];
    for(const op of alignEvents(E,A,o)){if(op.op==='sub')out[s+':'+b+':'+op.a]=op.st;else if(op.op==='ins')out[s+':'+b+':'+op.a]='extra'}}});
  return out;
}
Object.assign(M,{attemptMarks,match,alignEvents,samePitch,sameRhythm});
})(typeof globalThis!=='undefined'?(globalThis.RecallMusic=globalThis.RecallMusic||{}):this.RecallMusic=this.RecallMusic||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallMusic;
