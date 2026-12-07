/* Handwriting on the Aural answer sheet (js/aural/sheet.js) for the tests: the notes the student writes, each in its
   own place on the sheet the page drew (gaps spread out, a pitch under printed rhythm, a stem on a printed head).
   sheetInk(P, sheet, {seed, change}) -> {strokes, W}
     P      the sheet's plan (RecallAural.sheet.plan), sheet: {width, breaks, barW, sp} as the page drew it
     change (s,b,i,e) -> an event to write instead (a deliberate mistake), or undefined */
'use strict';
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const A=require('../../app/js/aural/notation.js');require('../../app/js/aural/sheet.js');
const {ink}=require('./ink.cjs');
const S=A.sheet;
function sheetInk(P,sheet,o){
  o=o||{};
  const D=S.draw(P,{width:sheet.width,breaks:sheet.breaks,barW:sheet.barW,sp:sheet.sp}),segs=S.segments(P,D),W=S.write(P),HW=M.HEADW;
  // W's events -> the melody's, and which printed item or gap each belongs to
  const where=(s,b,i)=>{
    const items=P.items[s][b],E=P.fig.staves[s].bars[b]||[],gone=new Set(items.filter(it=>it.k!=='gap'&&it.k!=='head'&&it.k!=='rhy'&&it.i>=0).map(it=>it.i));
    const keep=E.map((_,k)=>k).filter(k=>!gone.has(k)),mi=keep[i],sg=segs[s][b].segs;
    const on=items.findIndex(it=>(it.k==='head'||it.k==='rhy')&&it.i===mi);
    if(on>=0)return{k:items[on].k,x:sg[on].x+HW/2};
    let lo=0,gk=-1;
    for(let k=0;k<items.length;k++){const it=items[k];if(it.k!=='gap'){if(it.i>=0){if(it.i>=mi)break;lo=it.i+1}continue}
      const nx=items.slice(k+1).find(z=>z.k!=='gap'&&z.i>=0),hi=nx?nx.i:E.length;if(mi>=lo&&mi<hi){gk=k;const g=sg[k],f=(mi-lo+.5)/(hi-lo);return{k:'gap',x:g.x0+1.6+(g.x1-g.x0-3.4)*f}}}
    return{k:'gap',x:null};
  };
  const fig=M.clone(W);
  if(o.change)fig.staves.forEach((st,s)=>st.bars.forEach((bar,b)=>bar.forEach((e,i)=>{const c=o.change(s,b,i,e);if(c)bar[i]=c})));
  const strokes=ink(M,fig,D.L,{seed:o.seed||5,at:(s,b,i)=>where(s,b,i).x,stemOnly:(s,b,i)=>where(s,b,i).k==='head'});
  return{strokes,W,D};
}
module.exports={sheetInk,M,A,S};
