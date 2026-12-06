/* Handwritten notation, checked against the known figure. Strokes are synthetic (tests/helpers/ink.cjs). */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');
const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const ev=(dur,notes,dots=0)=>notes?{dur,dots,notes}:{dur,dots,rest:true};
const FIG=()=>M.normalise({key:-1,time:[4,4],bars:2,staves:[
  {name:'Violin',clef:'treble',bars:[[ev('q',[n('A',4)]),ev('8',[n('B',4,-1)]),ev('8',[n('C',5)]),ev('h',[n('D',5)])],[ev('q',[n('F',4,1)],1),ev('8',[n('G',4)]),ev('q',null),ev('q',[n('E',4)])]]},
  {name:'Viola',clef:'alto',bars:[[ev('h',[n('C',4),n('E',4)]),ev('h',[n('D',4)])],[ev('w',[n('C',4)])]]}]});
function check(fig,strokes,hint){const L=M.padLayout(fig,{hint:hint||'a'}).L;const r=M.readInk(strokes,L,fig,{hint:hint||'a'});return{r,m:M.match(fig,r.fig)}}
const strokesFor=(fig,o)=>{const L=M.padLayout(fig,{hint:(o&&o.hint)||'a'}).L;return ink(M,fig,L,o)};

test('correct handwriting reads back as the figure (heads first, stems later)',()=>{
  const f=FIG(),{r,m}=check(f,strokesFor(f));
  assert.equal(m.pct,100,JSON.stringify(m.marks)+' '+JSON.stringify(r.fig.staves.map(s=>s.bars)));
});
test('stroke order does not matter',()=>{
  const f=FIG(),{m}=check(f,strokesFor(f,{order:'reverse',seed:3}));assert.equal(m.pct,100);
});
test('different wobble seeds still read correctly',()=>{
  for(const seed of [11,12,13,14,15]){const f=FIG(),{m}=check(f,strokesFor(f,{seed}));assert.ok(m.pct>=90,'seed '+seed+': '+m.pct+' '+JSON.stringify(m.marks))}
});
test('a wrong pitch is marked on that note only',()=>{
  const f=FIG(),w=JSON.parse(JSON.stringify(f));w.staves[0].bars[0][3].notes[0]=n('F',5);  // D5 written as F5
  const {m}=check(f,strokesFor(w));assert.equal(m.marks['0:0:3'],'pitch');assert.equal(m.counts.ok,m.n-1);
});
test('a wrong rhythm is marked (crotchet written as a minim)',()=>{
  const f=FIG(),w=JSON.parse(JSON.stringify(f));w.staves[0].bars[1][3].dur='h';
  const {m}=check(f,strokesFor(w));assert.equal(m.marks['0:1:3'],'rhythm');assert.equal(m.counts.ok,m.n-1);
});
test('a missing note is marked missing',()=>{
  const f=FIG(),w=JSON.parse(JSON.stringify(f));w.staves[0].bars[0].splice(0,1);
  const {m}=check(f,strokesFor(w));assert.equal(m.marks['0:0:0'],'missing');assert.equal(m.counts.ok,m.n-1);
});
test('a head slightly off its line (0.2 staff spaces) still counts; nearer the next line it is a wrong note',()=>{
  const f=FIG(),L=M.padLayout(f).L,s=ink(M,f,L,{wobble:.02});
  const low=d=>{const t=s.slice();t[0]=s[0].map(p=>[p[0],p[1]+d]);return M.match(f,M.readInk(t,L,f,{hint:'a'}).fig)};
  assert.equal(low(.2).pct,100);          // first head written a little low
  const m=low(.38);                        // nearer the space below: read as that pitch, never pulled back onto the right one
  assert.equal(m.marks['0:0:0'],'pitch');
});
test('stave lines only: the student’s own barlines split the bars',()=>{
  const f=FIG(),{m}=check(f,strokesFor(f,{hint:'b',barlines:true}),'b');assert.equal(m.pct,100);
});
test('a classifier can replace the built-in heuristics',()=>{
  let called=0;M.setClassifier({classify(g){called++;return null}});
  try{const f=FIG();check(f,strokesFor(f));assert.ok(called>0)}finally{M.setClassifier(null)}
});
test('blank paper: the student’s own stave lines are found and used',()=>{
  const f=FIG(),L=M.padLayout(f,{hint:'c'}).L,base=ink(M,f,L,{barlines:true});
  // the student's staves sit a little lower and are drawn 1.3x bigger than the pad's
  const k=1.3,dy=1.2,sys=L.systems[0],px=sys.prefix;

  const own=base.map(s=>{const b=s.reduce((a,p)=>a+p[1],0)/s.length;let best=null;for(const sv of sys.staves){const d=Math.abs(b-(sv.top+2));if(!best||d<best.d)best={d,sv}}const t=best.sv.top;return s.map(p=>[px+(p[0]-px)*k,t+dy+(p[1]-t)*k])});
  for(const sv of sys.staves)for(let i=0;i<5;i++)own.push([[px-2,sv.top+dy+i*k],[sys.x1*k,sv.top+dy+i*k+.05]]);

  const r=M.readInk(own,L,f,{hint:'c'});assert.equal(r.notes.length,0,r.notes.join());assert.ok(M.match(f,r.fig).pct>=90,JSON.stringify(M.match(f,r.fig).marks));
});

test('a second beam drawn short of both outer stems still beams the group (semiquavers)',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('16',[n('G',4)]),ev('16',[n('A',4)]),ev('16',[n('B',4)]),ev('16',[n('C',5)]),ev('q',[n('D',5)])]]}]});
  const L=M.padLayout(f).L,s=ink(M,f,L,{wobble:.03});
  // the two long flat strokes are the beams; the inner one (nearer the heads) is cut back 0.9 staff spaces at each end
  const flat=s.map((p,i)=>({p,i,w:Math.max(...p.map(q=>q[0]))-Math.min(...p.map(q=>q[0])),h:Math.max(...p.map(q=>q[1]))-Math.min(...p.map(q=>q[1]))})).filter(o=>o.w>3&&o.h<2);
  assert.equal(flat.length,2);
  const inner=flat.reduce((a,o)=>o.p[0][1]>a.p[0][1]?o:a),x0=Math.min(...inner.p.map(q=>q[0]))+.9,x1=Math.max(...inner.p.map(q=>q[0]))-.9;
  s[inner.i]=inner.p.filter(q=>q[0]>=x0&&q[0]<=x1);
  const r=M.readInk(s,L,f,{hint:'a'}),m=M.match(f,r.fig);
  assert.equal(m.pct,100,JSON.stringify(r.fig.staves[0].bars));
});
test('writing that runs past a drawn barline goes back into its bar when the bar lengths say so',()=>{
  const f=M.normalise({key:0,time:[3,4],bars:2,staves:[{name:'',clef:'treble',bars:[[ev('q',[n('C',5)]),ev('q',[n('D',5)]),ev('q',[n('E',5)])],[ev('h',[n('F',5)]),ev('q',[n('G',5)])]]}]});
  const L=M.padLayout(f).L,bar0=L.systems[0].bars[0],s=ink(M,f,L,{wobble:.03});
  // the first bar written wide: its last crotchet's head (two thirds of the way through the bar) ends up 1 staff space
  // past the barline
  const xh=bar0.x0+2.2+(bar0.x1-1.4-bar0.x0-2.2)*2/3,k=(bar0.x1+1-bar0.x0)/(xh-bar0.x0);
  const t=s.map(p=>{const cx=p.reduce((a,q)=>a+q[0],0)/p.length;return cx<bar0.x1?p.map(q=>[q[0]+(cx-bar0.x0)*(k-1),q[1]]):p}); // each stroke moved, not stretched
  const r=M.readInk(t,L,f,{hint:'a'});
  assert.equal(r.fig.staves[0].bars[0].length,3,JSON.stringify(r.fig.staves[0].bars));
  assert.equal(M.match(f,r.fig).pct,100);
});
test('a grace note (a slashed quaver just before a note) is not read as a note of the figure',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('q',[n('C',5)]),ev('q',[n('D',5)])]]}]});
  const L=M.padLayout(f).L,s=ink(M,f,L,{wobble:.03}),top=L.systems[0].staves[0].top;
  // the second crotchet's head: the grace note goes 2 staff spaces left of it (head, stem up with a flag, slash)
  const heads=s.filter(p=>Math.max(...p.map(q=>q[1]))-Math.min(...p.map(q=>q[1]))<1&&Math.max(...p.map(q=>q[0]))-Math.min(...p.map(q=>q[0]))<1.5);
  const hx=Math.max(...heads.map(p=>p[0][0])),gx=hx-2.2,gy=top+1.5;
  const head=[];for(let a=0;a<7;a++)head.push([gx+(a%2?.35:-.35),gy-.2+a*.07]);
  const stem=[[gx+.35,gy],[gx+.36,gy-1.2],[gx+.37,gy-2.4],[gx+.7,gy-1.9],[gx+.95,gy-1.4]],slash=[[gx-.15,gy-.6],[gx+.35,gy-1.1],[gx+.85,gy-1.6]];
  const r=M.readInk(s.concat([head,stem,slash]),L,f,{hint:'a'}),m=M.match(f,r.fig);
  assert.equal(m.pct,100,JSON.stringify(r.fig.staves[0].bars));
});

// hand-drawn pieces for the tests below (staff spaces; y grows downwards)
const headAt=(x,y)=>{const q=[];for(let a=0;a<9;a++)q.push([x+(a%2?.45:-.45),y-.3+a*.075]);return q};
const lineP=(x0,y0,x1,y1,k=10)=>Array.from({length:k+1},(_,i)=>[x0+(x1-x0)*i/k,y0+(y1-y0)*i/k]);
const yOf=(f,L,step,oct)=>L.systems[0].staves[0].top+4-M.posOf(n(step,oct),'treble')/2;
test('two close notes, each on its own stem, are two notes, not a chord',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('q',[n('F',5)]),ev('q',[n('E',5)])]]}]});
  const L=M.padLayout(f).L,x=L.systems[0].bars[0].x0+4,yF=yOf(f,L,'F',5),yE=yOf(f,L,'E',5);
  // stems down on the left of the heads; the second note only 1 staff space right of the first
  const s=[headAt(x,yF),lineP(x-.5,yF+.1,x-.5,yF+3.2),headAt(x+1,yE),lineP(x+.55,yE+.1,x+.55,yE+3.2)];
  const r=M.readInk(s,L,f,{hint:'a'});assert.equal(M.match(f,r.fig).pct,100,JSON.stringify(r.fig.staves[0].bars));
});
test('a beam drawn a little short of the second stem still beams both quavers',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('8',[n('B',4)]),ev('8',[n('C',5)]),ev('q',[n('D',5)])]]}]});
  const L=M.padLayout(f).L,x=L.systems[0].bars[0].x0+3,yB=yOf(f,L,'B',4),yC=yOf(f,L,'C',5),yD=yOf(f,L,'D',5);
  const s=[headAt(x,yB),lineP(x+.45,yB-.1,x+.45,yB-3.2),headAt(x+2,yC),lineP(x+2.45,yC-.1,x+2.45,yB-3.2),lineP(x+.45,yB-3.2,x+1.95,yB-3.2),
    headAt(x+5,yD),lineP(x+5.45,yD-.1,x+5.45,yD-3.2)];
  const r=M.readInk(s,L,f,{hint:'a'});assert.equal(M.match(f,r.fig).pct,100,JSON.stringify(r.fig.staves[0].bars));
});
test('two beams drawn in one go (across, back and across a step lower) make semiquavers',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('16',[n('B',4)]),ev('16',[n('C',5)]),ev('8',null),ev('q',[n('D',5)])]]}]});
  const L=M.padLayout(f).L,x=L.systems[0].bars[0].x0+3,yB=yOf(f,L,'B',4),yC=yOf(f,L,'C',5),yD=yOf(f,L,'D',5),top=L.systems[0].staves[0].top,te=yB-3.2;
  const z=lineP(x+.45,te,x+2.45,te).concat(lineP(x+2.45,te,x+.5,te+.6).slice(1),lineP(x+.5,te+.6,x+2.45,te+.6).slice(1));
  const rest=[[x+3.8,top+1.5],[x+4.2,top+1.6],[x+4.5,top+1.3],[x+3.9,top+3.1]];
  const s=[headAt(x,yB),lineP(x+.45,yB-.1,x+.45,te),headAt(x+2,yC),lineP(x+2.45,yC-.1,x+2.45,te),z,rest,headAt(x+6,yD),lineP(x+6.45,yD-.1,x+6.45,yD-3.2)];
  const r=M.readInk(s,L,f,{hint:'a'});const bar=r.fig.staves[0].bars[0];
  assert.deepEqual(bar.filter(e=>!e.rest).slice(0,2).map(e=>e.dur),['16','16'],JSON.stringify(bar));
});
test('a classifier-read accidental goes to the head it stands just before, even overlapping it, not the next one',()=>{
  const f=M.normalise({key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[ev('q',[n('F',5,1)]),ev('q',[n('G',5)])]]}]});
  const L=M.padLayout(f).L,x=L.systems[0].bars[0].x0+4,yF=yOf(f,L,'F',5),yG=yOf(f,L,'G',5);
  // the sharp drawn high, reaching past its head's left edge (just above it); the next note 1.7 staff spaces on
  const sharp=[lineP(x-.6,yF-1.82,x-.6,yF-.42,6),lineP(x-.2,yF-1.85,x-.2,yF-.45,6),lineP(x-.85,yF-1.6,x+.05,yF-1.7,4),lineP(x-.85,yF-.9,x+.05,yF-1,4)];
  const s=[headAt(x,yF),lineP(x+.45,yF-.1,x+.45,yF-3.2),...sharp,headAt(x+1.7,yG),lineP(x+2.15,yG-.1,x+2.15,yG-3.2)];
  const prev=M._recog.getClassifier();
  M.setClassifier({classify:g=>g.bb.x1<=x+.1&&g.bb.h>1?{label:'acc',prob:.9,model:{acc:1}}:null});
  let r;try{r=M.readInk(s,L,f,{hint:'a'})}finally{M.setClassifier(prev)}
  assert.equal(M.match(f,r.fig).pct,100,JSON.stringify(r.fig.staves[0].bars));
});
