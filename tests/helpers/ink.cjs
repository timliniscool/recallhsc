/* Synthetic handwritten notation for the recognition tests: turns a figure into pencil strokes the way a student
   writes it (noteheads coloured in with a scribble or drawn as loops, stems, flags, beams, dots, accidentals, rests),
   with a little seeded wobble. Strokes come out in "writing order" (all heads first, then stems etc.) to check that
   recognition never depends on stroke order. Units: staff spaces in the pad layout. */
'use strict';
function rng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296}}
function ink(M,fig,L,o){
  o=o||{};const R=rng(o.seed||7),j=a=>(R()-.5)*2*(o.wobble??.1)*(a||1);
  const heads=[],rest=[],stemS=[],tails=[],dots=[],accs=[],bars=[];
  const line=(x0,y0,x1,y1,n)=>{n=n||8;const p=[];for(let i=0;i<=n;i++){const t=i/n;p.push([x0+(x1-x0)*t+j(.3),y0+(y1-y0)*t+j(.3)])}return p};
  const BT=M.barTicks(fig.time),beat=M.beamBeat(fig.time);
  for(const sy of L.systems)for(const bar of sy.bars)fig.staves.forEach((st,s)=>{
    const top=sy.staves[s].top,evs=st.bars[bar.b]||[],x0=bar.x0+2.2,x1=bar.x1-1.4;let t=0;
    // o.at(s,b,i,e,t): where an event is written (an answer sheet's gaps), or null to leave it out
    const info=evs.map((e,i)=>{const ax=o.at?o.at(s,bar.b,i,e,t):undefined,x=(ax!=null?ax:x0+(x1-x0)*(t/BT))+j();const r={e,i,t,x,skip:o.at&&ax==null};t+=M.ticks(e);return r}).filter(r=>!r.skip);
    if(o.barlines&&bar!==sy.bars[sy.bars.length-1])bars.push(line(bar.x1+j(),top-.1,bar.x1+j(),top+4.1,10));
    // beam groups
    const groups=[];let g=[];
    info.forEach(r=>{const bm=!r.e.rest&&M.DUR_TICKS[r.e.dur]<=8;if(bm&&g.length&&Math.floor(g[0].t/beat)===Math.floor(r.t/beat))g.push(r);else{if(g.length>1)groups.push(g);g=bm?[r]:[]}});
    if(g.length>1)groups.push(g);
    const inBeam=new Set(groups.flat().map(r=>r.i));
    for(const r of info){
      const e=r.e,x=r.x;
      if(e.rest){
        if(e.dur==='w'||e.dur==='h'){const y=e.dur==='w'?top+1.25:top+1.75;const p=[];for(let k=0;k<6;k++)p.push([x-.5+(k%2)*1.1+j(.2),y-.2+k*.08]);rest.push(p)}
        else if(e.dur==='q'){rest.push([[x+j(),top+.6],[x+.6,top+1.3],[x,top+1.9],[x+.6,top+2.5],[x,top+2.7],[x+.3,top+3.3]].map(p=>[p[0]+j(.3),p[1]+j(.3)]))}
        else{const n=e.dur==='16'?2:1;const p=[];for(let k=0;k<n;k++){p.push([x-.3+j(.2),top+1.5+k*.8],[x+.1,top+1.6+k*.8])}p.push([x+.5,top+1.3],[x-.2,top+3.1]);rest.push(p)}
        if(e.dots)dots.push([[x+1.4,top+1.5],[x+1.45,top+1.55]]);
        continue;
      }
      const ys=e.notes.map(n=>top+4-M.posOf(n,st.clef)/2+j(.6));
      const ps=e.notes.map(n=>M.posOf(n,st.clef)),far=ps.reduce((a,p)=>Math.abs(p-4)>Math.abs(a-4)?p:a,ps[0]);
      let up=far<=4;const grp=groups.find(gg=>gg.some(q=>q.i===r.i));
      if(grp){let sum=0;grp.forEach(q=>q.e.notes.forEach(n=>sum+=M.posOf(n,st.clef)-4));up=sum<=0}
      const hollow=e.dur==='w'||e.dur==='h';
      e.notes.forEach((n,k)=>{const y=ys[k];
        if(o.stemOnly&&o.stemOnly(s,bar.b,r.i)){} // a printed head: only its stem is written
        else if(hollow){const p=[];for(let a=0;a<=20;a++){const th=a/20*Math.PI*2+.3;p.push([x+.62*Math.cos(th)+j(.2),y+.44*Math.sin(th)+j(.2)])}heads.push(p)}
        else{const p=[];for(let a=0;a<9;a++){const yy=y-.36+a*.09;p.push([x+(a%2?.55:-.55)+j(.2),yy])}heads.push(p)}
        const acc=(M.accidentalPlan(fig,s,bar.b)[r.i]||[])[k];
        if(acc!=null&&!o.noAcc){const ax=x-1.6;
          if(acc===1){accs.push(line(ax-.25,y-1.2,ax-.25,y+1.1,6),line(ax+.25,y-1.3,ax+.25,y+1.0,6),line(ax-.6,y-.25,ax+.6,y-.45,5),line(ax-.6,y+.45,ax+.6,y+.25,5))}
          else if(acc===-1){accs.push([[ax-.2,y-1.9],[ax-.2,y-1.0],[ax-.2,y-.2],[ax-.2,y+.4],[ax+.3,y],[ax+.45,y-.3],[ax+.1,y-.35],[ax-.2,y-.1]].map(p=>[p[0]+j(.2),p[1]+j(.2)]))}
          else if(acc===0){accs.push(line(ax-.3,y-1.4,ax-.3,y+.5,6),line(ax+.3,y-.5,ax+.3,y+1.4,6),line(ax-.3,y-.3,ax+.3,y-.5,4),line(ax-.3,y+.5,ax+.3,y+.3,4))}
        }
        if(e.dots)dots.push([[x+1.2,y-((M.posOf(n,st.clef)%2===0)?.5:0)],[x+1.26,y-((M.posOf(n,st.clef)%2===0)?.5:0)+.05]]);
      });
      if(e.dur!=='w'){const sx=up?x+.55:x-.55,yA=up?Math.max(...ys):Math.min(...ys),yB=up?Math.min(...ys)-3.3:Math.max(...ys)+3.3;
        r.stem={sx,end:yB,up};stemS.push(line(sx+j(.2),yA+j(.2),sx+j(.2),yB,10));
        const nf={'8':1,'16':2,'32':3}[e.dur]||0;
        if(nf&&!inBeam.has(r.i))for(let k=0;k<nf;k++){const y0=yB+(up?k*.8:-k*.8),d=up?1:-1;tails.push([[sx,y0],[sx+.4,y0+.5*d],[sx+.9,y0+1.0*d],[sx+.8,y0+1.7*d]].map(p=>[p[0]+j(.2),p[1]+j(.2)]))}
      }
    }
    for(const gr of groups){const a=gr[0].stem,b=gr[gr.length-1].stem;if(!a||!b)continue;
      const lv=gr.map(q=>({'8':1,'16':2,'32':3}[q.e.dur]||1)),max=Math.max(...lv);
      for(let k=0;k<max;k++){const d=(a.up?1:-1)*k*.75;const xs=gr.filter((q,i)=>lv[i]>k);if(xs.length<2&&k>0){const q=xs[0];if(q)tails.push(line(q.stem.sx,q.stem.end+d,q.stem.sx+1,q.stem.end+d,5));continue}
        tails.push(line(a.sx,a.end+d,b.sx,b.end+d,12))}}
  });
  const order=o.order||'heads-first';
  const all=[...heads,...rest,...accs,...stemS,...tails,...dots,...bars];
  if(order==='reverse')all.reverse();
  return all;
}
module.exports={ink};
