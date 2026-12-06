/* noteheads-only learning steps: any blob of ink is a notehead, placed by its height (slanted, flat or scribbled) */
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const fig=()=>M.normalise({id:'h',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[{dur:'q',notes:[{step:'C',oct:5,alter:0}]}]]}]});
// a filled-in oval, tilted, made of a zigzag (how a coloured-in notehead is usually written)
function blob(cx,cy,w,h,tilt){const pts=[];for(let i=0;i<=24;i++){const t=i/24,x=(t-.5)*w,y=((i%2)?.5:-.5)*h*(1-Math.abs(t-.5)*1.2);pts.push([cx+x*Math.cos(tilt)-y*Math.sin(tilt),cy+x*Math.sin(tilt)+y*Math.cos(tilt)])}return[pts]}
for(const [name,w,h,tilt] of [['slanted oval',1.1,.8,-.6],['flat scribble',1.4,.35,-.15],['round blob',.9,.8,0]]){
  test('a '+name+' in the C5 space reads as C5',()=>{
    const f=fig(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top;
    const r=M.readInk(blob(sy.prefix+2.5,top+1.5,w,h,tilt),L,f,{hint:'a',headsOnly:true});
    const m=M.match(f,r.fig,{pitchOnly:true});
    assert.equal(m.counts.ok,1,JSON.stringify(r.fig.staves[0].bars)+' '+JSON.stringify(m.marks));
  });
}
test('a wrong height is still wrong',()=>{
  const f=fig(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top;
  const r=M.readInk(blob(sy.prefix+2.5,top+.5,1,.8,-.5),L,f,{hint:'a',headsOnly:true});
  assert.equal(M.match(f,r.fig,{pitchOnly:true}).counts.ok,0);
});
// E flat: a flat (an upright with a small bowl at its foot) just left of the head
const figEb=()=>M.normalise({id:'e',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[{dur:'q',notes:[{step:'C',oct:5,alter:0}]},{dur:'q',notes:[{step:'E',oct:5,alter:-1}]}]]}]});
function flat(x,y){const stem=[];for(let i=0;i<=10;i++)stem.push([x+.02*i%2,y-1.6+i*.2]);const bowl=[];for(let i=0;i<=12;i++){const a=-Math.PI/2+i/12*Math.PI*1.6;bowl.push([x+.32+.32*Math.cos(a),y+.05+.3*Math.sin(a)])}return[stem,bowl]}
test('a flat written before the head is the accidental, not an extra note',()=>{
  const f=figEb(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x2=sy.prefix+6;
  const s=[...blob(sy.prefix+2.5,top+1.5,1,.8,-.5),...flat(x2-1.5,top+.5),...blob(x2,top+.5,1,.8,-.5)];
  const r=M.readInk(s,L,f,{hint:'a',headsOnly:true}),m=M.match(f,r.fig,{pitchOnly:true});
  assert.equal(m.counts.ok,2,JSON.stringify(r.fig.staves[0].bars)+' '+JSON.stringify(m.marks)+' '+JSON.stringify(m.counts));
});
// words written above the stave (a tempo, "sul pont.") are text, not a run of high notes
test('a word above the stave is not read as notes',()=>{
  const f=fig(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5;
  const stem=[[x+.45,top+1.5],[x+.45,top+4.8]],word=[0,1,2,3].flatMap(i=>blob(x+1+i*.8,top-3,.6,.6,0));
  const r=M.readInk([...blob(x,top+1.5,1,.8,-.5),stem,...word],L,f,{hint:'a'}),m=M.match(f,r.fig,{pitchOnly:true});
  assert.equal(m.counts.ok,1,JSON.stringify(r.fig.staves[0].bars));assert.equal(m.counts.extra,0,JSON.stringify(r.fig.staves[0].bars));
});
// semiquavers: the second beam drawn a little short of the last stem still beams it
const fig16=()=>M.normalise({id:'s',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[0,1,2,3].map(()=>({dur:'16',notes:[{step:'C',oct:5,alter:0}]}))]}]});
test('a second beam a little short of the last stem still makes it a semiquaver',()=>{
  const f=fig16(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5,s=[];
  for(let i=0;i<4;i++){s.push(...blob(x+i*2,top+1.5,1,.8,-.5));s.push([[x+i*2+.45,top+1.4],[x+i*2+.45,top-2]])}
  s.push([[x+.45,top-2],[x+6.45,top-2]],[[x+.45,top-1.4],[x+5.6,top-1.4]]);
  const r=M.readInk(s,L,f,{hint:'a'}),m=M.match(f,r.fig);
  assert.equal(m.counts.ok,4,JSON.stringify(r.fig.staves[0].bars));
});
// a run of high beamed notes above the stave is notes, not a word
const figHi=()=>M.normalise({id:'u',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[['C',6],['D',6],['E',6],['F',6]].map(([step,oct])=>({dur:'8',notes:[{step,oct,alter:0}]}))]}]});
test('high beamed notes above the stave are read as notes',()=>{
  const f=figHi(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5,s=[];
  [top-2,top-2.5,top-3,top-3.5].forEach((y,i)=>{s.push(...blob(x+i*1.6,y,.9,.7,-.4));s.push([[x+i*1.6-.42,y+.1],[x+i*1.6-.42,top+2.5]])});
  s.push([[x-.42,top+2.5],[x+3*1.6-.42,top+2.5]]);
  const r=M.readInk(s,L,f,{hint:'a'}),m=M.match(f,r.fig);
  assert.equal(m.counts.ok,4,JSON.stringify(r.fig.staves[0].bars));
});
// a beam gone over twice is one beam; a second beam drawn in two pieces still beams every note it joins
const fig8=()=>M.normalise({id:'q',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[0,1].map(()=>({dur:'8',notes:[{step:'C',oct:5,alter:0}]}))]}]});
test('a retraced beam is still one beam (quavers, not semiquavers)',()=>{
  const f=fig8(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5,s=[];
  for(let i=0;i<2;i++){s.push(...blob(x+i*2,top+1.5,1,.8,-.5));s.push([[x+i*2+.45,top+1.4],[x+i*2+.45,top-2]])}
  s.push([[x+.45,top-2],[x+2.45,top-2]],[[x+.4,top-1.9],[x+2.5,top-2.05]]);
  const r=M.readInk(s,L,f,{hint:'a'});assert.equal(M.match(f,r.fig).counts.ok,2,JSON.stringify(r.fig.staves[0].bars));
});
test('a second beam drawn in two pieces makes all four semiquavers',()=>{
  const f=fig16(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5,s=[];
  for(let i=0;i<4;i++){s.push(...blob(x+i*2,top+1.5,1,.8,-.5));s.push([[x+i*2+.45,top+1.4],[x+i*2+.45,top-2]])}
  s.push([[x+.45,top-2],[x+6.45,top-2]],[[x+.45,top-1.4],[x+4.45,top-1.4]],[[x+4.6,top-1.4],[x+6.4,top-1.4]]);
  const r=M.readInk(s,L,f,{hint:'a'});assert.equal(M.match(f,r.fig).counts.ok,4,JSON.stringify(r.fig.staves[0].bars));
});
// a beamed pair drawn in one stroke (stem down, beam across, stem up): two quavers, read by the rules too
const figPair=()=>M.normalise({id:'p',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[['D',5],['F',5]].map(([step,oct])=>({dur:'8',notes:[{step,oct,alter:0}]}))]}]});
test('a beamed pair drawn as one U-shaped stroke is two quavers',()=>{
  const f=figPair(),L=M.padLayout(f,{hint:'a'}).L,sy=L.systems[0],top=sy.staves[0].top,x=sy.prefix+2.5;
  const U=[];const seg=(a,b)=>{for(let i=0;i<=8;i++)U.push([a[0]+(b[0]-a[0])*i/8,a[1]+(b[1]-a[1])*i/8])};
  seg([x-.4,top+1],[x-.45,top+4.4]);seg([x-.45,top+4.4],[x+1.6,top+4.5]);seg([x+1.6,top+4.5],[x+1.65,top]);
  const r=M.readInk([...blob(x,top+1,.9,.7,-.4),U,...blob(x+2.05,top,.9,.7,-.4)],L,f,{hint:'a'});
  assert.equal(M.match(f,r.fig).counts.ok,2,JSON.stringify(r.fig.staves[0].bars));
});
