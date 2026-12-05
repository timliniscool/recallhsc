/* noteheads-only learning steps: any blob of ink is a notehead, placed by its height (slanted, flat or scribbled) */
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const fig=()=>M.normalise({id:'h',title:'t',time:'6/8',key:0,staves:[{name:'Violin I',clef:'treble',bars:[[{dur:'q',notes:[{step:'C',oct:5,alt:0}]}]]}]});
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
