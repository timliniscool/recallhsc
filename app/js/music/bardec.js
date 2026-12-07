/* RecallHSC Music · bar decoder for Aural dictation answers (global MusicBarDec, or module.exports).
   Used only on the Aural answer sheet (recog.js, opts.hint 'a' with opts.dictation): the sheet prints exactly the
   excerpt's bars, one melody line, and how long the writing in each bar is. The reader (recog.js / symnet.js) groups and
   classifies the ink as usual; this then re-reads the reader's own events as a whole line: an exact beam-Viterbi search
   over each event's alternatives (its value, a step up or down for each head, deleted as noise, the bar it sits in),
   scored by
     - what the reader reports for each true symbol (channel tables, fitted on synthetic dictation takes),
     - a rhythm prior (value by position in the beat, value after value) and a pitch prior (interval after interval,
       scale degree), fitted on the practice library's melodies,
     - spacing (x distance grows with the value) and the bar the ink is in,
     - a soft bar fill: each bar's writing should be as long as the sheet says. Over-full bars and chords can stay as
       written (a penalty, never forced to fit).
   It never sees the answer melody. recog.js then settles pitches as before (a head the reader put on the expected
   line or space stays there), so a wrong note stays wrong.

   MusicBarDec.load() -> Promise   fetch the tables (model/bardec.json, ~18 KB) once; ready() -> true when loaded
   MusicBarDec.setModel(json)      use these tables (tests, Node)
   MusicBarDec.decode(alternatives, opts) -> [{i, b, rest, dur, dots, heads:[{j, pos}]}] | null
     alternatives  the reader's events on the sheet's one stave, from evidence(detected)
     opts          {L (the pad layout), exp (the figure being written), len(b) (ticks to write in bar b),
                    full(b) (ticks bar b holds as printed, for the beat position), w (weights, see DEF)}
     returns the kept events (i: index into alternatives, b: its bar, pos: staff position above the bottom line);
     events not listed were read as noise. null when there's nothing to decode or no tables.
   MusicBarDec.evidence(detected) -> alternatives   the reader's events (recog.js read().detected) as plain evidence */
(function(G){
'use strict';
const REV='b1'; // bump when model/bardec.json changes (the model cache is cache-first)
const M=G.RecallMusic&&G.RecallMusic.ticks?G.RecallMusic:(typeof require!=='undefined'?require('./figure.js'):null);
const U=3; // units per tick: a crotchet is 48 units, so triplets stay integers
const DK=['w','h','q','8','16','32'];
// weights (tuned by 2-fold cross-validation on the dev dictation takes only): rhythm prior wR, interval prior wP, scale
// degree wD, x outside the bar wX, spacing wS, channel wC, bar fill lE (empty) lO (over) lU (under) lL (last bar under)
// mu (per crotchet off), noise deletion bias delB, beam width
const DEF={chords:1,chordB:0,pmin:.01,pfmin:.02,tri:1,wR:.75,wP:1.2,wD:.5,wX:4,xm:.3,wS:1,wC:1,lE:2,lO:4,lU:4,lL:1,mu:2,delB:-4,beam:40,pitchK:1,dotOpt:1};
const durKey=(d,dots)=>d+(dots?'.':'');
const lg=x=>Math.log(Math.max(x,1e-9));
const unitsOf=(d,dots)=>Math.round(M.ticks({dur:d,dots})*U);
let MODEL=null,P=null,LOADING=null,FAILED=null;

/* ---------- evidence ---------- */
function evidence(detected){
  const out=[];
  for(const e of detected){
    const o={x:e.x,si:e.si,s:e.s};
    if(e.ev.rest){o.rest=1;o.dur=e.ev.dur;o.dots=e.ev.dots|0;o.p=e.rest&&e.rest.g&&e.rest.g.prob!=null?e.rest.g.prob:0}
    else{
      const hs=e.heads||[];
      o.dur=e.ev.dur;o.dots=e.ev.dots|0;
      o.n=e.ev.notes.map(n=>{const h=n.h||{},g=h.g||{},bb=g.bb||{y0:h.y,y1:h.y,h:.9,w:1},Pt=g.pts||[];let my=0;for(const q of Pt)my+=q[1];my=Pt.length?my/Pt.length:h.y;
        const st=h.stem&&!h.stem.synthetic?h.stem:null,top=e.top,f=y=>(top+4-y)*2;
        return{pf:n.pf,acc:n.acc==null?null:n.acc,by:h.y!=null?f((bb.y0+bb.y1)/2):null,my:f(my),bh:bb.h,bw:bb.w,sr:st?f(st.up?st.bb.y1:st.bb.y0):null,up:st?(st.up?1:0):null}});
      o.joined=hs.some(h=>h.stem&&h.stem.joined)?1:0;o.syn=hs.some(h=>h.stem&&h.stem.synthetic)?1:0;
      o.beams=hs.length?Math.max(...hs.map(h=>h.beams|0)):0;o.flags=hs.length?Math.max(...hs.map(h=>h.flags|0)):0;
    }
    out.push(o);
  }
  return out;
}

/* ---------- the tables ---------- */
const pb=p=>p>=.9?3:p>=.7?2:p>=.4?1:0;
function evKeys(e){
  if(e.rest)return['r|'+durKey(e.dur,e.dots),'r|'+durKey(e.dur,e.dots)+'|'+pb(e.p)];
  const base='n|'+durKey(e.dur,e.dots);return[base,base+'|j'+e.joined+'s'+e.syn+'b'+e.beams+'f'+e.flags+'|'+(e.n.length>1?'c':'1')];
}
function headFeat(h){const sr=h.sr==null?h.pf:h.sr;return[1,h.by-h.pf,h.my-h.pf,(sr-h.pf)*(h.sr==null?0:1),h.bh-.9,h.bw-1]}
function headGroup(h){return(h.up==null?'n':h.up)+(h.pf<-1||h.pf>9?'o':'i')}
// the head's position corrected by its other evidence (bbox middle, ink centroid, stem root), at most a step
function corrPf(h){const w=MODEL.reg&&MODEL.reg[headGroup(h)];if(!w||h.by==null)return h.pf;const x=headFeat(h);let d=0;for(let i=0;i<x.length;i++)d+=w[i]*x[i];return h.pf+Math.max(-1,Math.min(1,d))}
function beatU(exp,b){const tm=M.timeAt(exp,b);if(tm[1]===8&&tm[0]%3===0&&tm[0]>3)return 72;return Math.round(64/tm[1]*U)}
function phaseKey(t,bu,pick){return(bu===72?'c':'s')+(t===0&&!pick?'B':'')+(t%bu)}
function keyTonic(k){const ton=['C','G','D','A','E','B','F#','C#'],tf=['C','F','Bb','Eb','Ab','Db','Gb','Cb'];const n=k>=0?ton[Math.min(7,k)]:tf[Math.min(7,-k)];return'CDEFGAB'.indexOf(n[0])}
function prep(){
  if(P)return P;const m=MODEL;P={};
  const marg={},mn={n:0,r:0};
  for(const k in m.chan)if(k.split('|').length===2)for(const t in m.chan[k]){const r=k[0]==='r'?'r':'n';marg[r+t]=(marg[r+t]||0)+m.chan[k][t];mn[r]+=m.chan[k][t]}
  P.marg=k=>((marg[k]||0)+1)/(mn[k[0]]+20);
  const pfN=m.pfHist.reduce((a,b)=>a+b,0);P.pf=d=>{const b=Math.round(d*10)+30;return b<0||b>60?1e-5/.1:Math.max(m.pfHist[b]/pfN,1e-5)/.1};
  P.puni=dk=>((m.rUni[dk]||0)+.5)/((m.rUni['*']||0)+20);
  P.rPh=(ph,dk)=>{const n=m.rPhase[ph+'|*']||0;return((m.rPhase[ph+'|'+dk]||0)+5*P.puni(dk))/(n+5)};
  P.rBi=(pd,dk)=>{const n=m.rBi[pd+'|*']||0;return((m.rBi[pd+'|'+dk]||0)+5*P.puni(dk))/(n+5)};
  const iN=m.iBi['*']||1;P.iv=di=>((m.iBi[String(Math.max(-12,Math.min(12,di)))]||0)+.5)/(iN+12);
  P.tri=(pdl,di)=>{const k=Math.max(-4,Math.min(4,pdl)),n=m.iTri[k+'|*']||0;return((m.iTri[k+'|'+Math.max(-12,Math.min(12,di))]||0)+5*P.iv(di))/(n+5)};
  const dN=m.deg['*']||1;P.deg=g=>((m.deg[String(g)]||0)+1)/(dN+7);
  const gTot={},gAll={n:0};for(const lt in m.gapT)for(const gb in m.gapT[lt]){gTot[gb]=(gTot[gb]||0)+m.gapT[lt][gb];gAll.n+=m.gapT[lt][gb]}
  P.gap=(lt,gb)=>{const T=m.gapT[lt]||{};let n=0;for(const k in T)n+=T[k];const pg=((gTot[gb]||0)+1)/(gAll.n+13);return(((T[gb]||0)+3*pg)/(n+3))/pg};
  return P;
}
// P(true value | evidence), backing off from the fine key to the coarse one
function chanDist(e){
  const ks=evKeys(e),A=20,coarse=MODEL.chan[ks[0]],nC=MODEL.chanN[ks[0]]||0;
  if(!coarse||!nC)return{[durKey(e.dur,e.dots)]:1};
  let out={};for(const t in coarse)out[t]=coarse[t]/nC;
  for(let l=1;l<ks.length;l++){const T=MODEL.chan[ks[l]],n=MODEL.chanN[ks[l]]||0;if(!T||!n)break;const o2={};for(const t in out)o2[t]=((T[t]||0)+A*out[t])/(n+A);out=o2}
  return out;
}
function delProb(e){const ks=evKeys(e);for(const k of [ks[1],ks[0]]){const n=MODEL.del[k+'|n']||0;if(n>=20)return((MODEL.del[k+'|x']||0)+1)/(n+2)}return .1}

/* ---------- the search ---------- */
function decode(ev,o){
  if(!MODEL||!ev||!ev.length)return null;
  const W=Object.assign({},DEF,o.w||{}),Pr=prep(),exp=o.exp,L=o.L,N=exp.bars,st0=exp.staves[0];
  const len=[],off=[];for(let b=0;b<N;b++){const l=Math.round((o.len?o.len(b):M.barTicksAt(exp,b))*U),f=Math.round((o.full?o.full(b):M.barTicksAt(exp,b))*U);
    len.push(l<=U?0:l);off.push(Math.max(0,f-len[b]))}
  const pick=(o.full?o.full(0):M.barTicksAt(exp,0))<M.barTicksAt(exp,0)-.01;
  const bottom=[],tonic=[];for(let b=0;b<N;b++){bottom.push(M.CLEFS[M.clefAt(exp,0,b,-1)].bottom);tonic.push(keyTonic(M.keyAt?M.keyAt(exp,b):exp.key))}
  let chordMax=1;for(const bar of st0.bars)for(const e of bar)if(e.notes)chordMax=Math.max(chordMax,e.notes.length);if(W.chords)chordMax=Math.max(chordMax,3);else chordMax=1;
  const sysOf=new Array(N).fill(-1),bx0=new Array(N).fill(0),bx1=new Array(N).fill(0);
  L.systems.forEach((sy,si)=>{if(sy.extra)return;for(const bb of sy.bars||[])if(bb.b<N){sysOf[bb.b]=si;bx0[bb.b]=bb.x0;bx1[bb.b]=bb.x1}});
  const idx=ev.map((e,i)=>i).filter(i=>{const e=ev[i];return e.s===0&&L.systems[e.si]&&!L.systems[e.si].extra}).sort((a,b)=>ev[a].si-ev[b].si||ev[a].x-ev[b].x);
  if(!idx.length)return null;
  const E=idx.map(i=>ev[i]);
  // spacing: the gap to the next event in the same system, against the system's median gap
  const gapB=E.map(()=>null);{const bySi=new Map();E.forEach((e,i)=>{if(!bySi.has(e.si))bySi.set(e.si,[]);bySi.get(e.si).push(i)});
    for(const l of bySi.values()){const gs=[];for(let i=0;i+1<l.length;i++)gs.push(E[l[i+1]].x-E[l[i]].x);const med=gs.slice().sort((a,b)=>a-b)[gs.length>>1]||1;
      for(let i=0;i+1<l.length;i++)gapB[l[i]]=Math.max(-6,Math.min(6,Math.round(Math.log2(Math.max(gs[i],.05)/med)*3)))}}
  const lastBar=N-1;
  const close=(b,t)=>{const tg=len[b];if(t===tg)return 0;if(t===0)return tg>0?W.lE:0;const d=t-tg;
    if(d>0)return W.lO+W.mu*d/48;return(b===lastBar?W.lL:W.lU)+W.mu*(-d)/48};
  // each event's alternatives
  const cands=E.map((e,i)=>{
    const out=[],cd=chanDist(e),durs=[];
    for(const tk in cd){const p=cd[tk];if(p<W.pmin)continue;const dots=tk.endsWith('.')?1:0,d=tk.replace('.','');
      if(!W.dotOpt&&dots!==e.dots)continue;durs.push({d,dots,s:W.wC*(lg(p)-lg(Pr.marg((e.rest?'r':'n')+tk)))})}
    const gb=gapB[i];
    const spac=(d,dots)=>{if(gb==null||!W.wS)return 0;const lt=Math.round(Math.log2(M.ticks({dur:d,dots})/16)*2);return W.wS*lg(Pr.gap(lt,gb))};
    if(e.rest){for(const x of durs)out.push({rest:1,d:x.d,dots:x.dots,u:unitsOf(x.d,x.dots),s:x.s+spac(x.d,x.dots),dk:'r'+durKey(x.d,x.dots),wbar:x.d==='w'})}
    else e.n.forEach((h,j)=>{const pf=corrPf(h),base=Math.round(pf),pm=Pr.pf(pf-base);
      for(let p=base-W.pitchK;p<=base+W.pitchK;p++){const pr=Pr.pf(pf-p);if(pr<W.pfmin*pm)continue;const ps=lg(pr);
        for(const x of durs)out.push({heads:[{j,pos:p}],pos:p,d:x.d,dots:x.dots,u:unitsOf(x.d,x.dots),s:x.s+ps+spac(x.d,x.dots),dk:durKey(x.d,x.dots)})}});
    if(!e.rest&&e.n.length>1&&e.n.length<=chordMax){
      const hs=e.n.map((h,j)=>{const pf=corrPf(h),pos=Math.round(pf);return{j,pos,ps:lg(Pr.pf(pf-pos))}});
      const top=hs.reduce((a,c)=>c.pos>a.pos?c:a),ps=hs.reduce((a,c)=>a+c.ps,0)+W.chordB;
      for(const x of durs)out.push({heads:hs.map(h=>({j:h.j,pos:h.pos})),pos:top.pos,d:x.d,dots:x.dots,u:unitsOf(x.d,x.dots),s:x.s+ps+spac(x.d,x.dots),dk:durKey(x.d,x.dots)})}
    const px=delProb(e);
    return{out,del:lg(px)-lg(1-px)+W.delB};
  });
  // Viterbi over (bar, units written in it, previous pitch, previous value, previous interval), beam-pruned
  const memo=new Map(),PDI=new Map(),pdi=d=>{let v=PDI.get(d);if(v===undefined){v=PDI.size;PDI.set(d,v)}return v};
  const key=(k,t,pp,pd,pl)=>((((k*1024+t)*160+(pp+1))*64+pdi(pd))*10+(pl===99?9:pl+4));
  let S=new Map();S.set(key(0,0,-1,'^',99),{k:0,t:0,pp:-1,pd:'^',pl:99,sc:0,back:null,ch:null});
  for(let i=0;i<E.length;i++){const e=E[i],c=cands[i],NS=new Map();
    const put=(st,sc,back,ch)=>{const kk=key(st.k,st.t,st.pp,st.pd,st.pl),q=NS.get(kk);if(!q||q.sc<sc)NS.set(kk,{k:st.k,t:st.t,pp:st.pp,pd:st.pd,pl:st.pl,sc,back,ch})};
    for(const s of S.values()){
      put(s,s.sc+c.del,s,{del:1,i});
      for(let k2=s.k;k2<N;k2++){
        if(sysOf[k2]!==e.si)continue;
        const xd=Math.max(0,bx0[k2]-e.x,e.x-bx1[k2]);if(xd>8)continue;
        let base=s.sc-W.wX*Math.max(0,xd-W.xm),t=s.t;
        if(k2>s.k){base-=close(s.k,s.t);for(let j=s.k+1;j<k2;j++)base-=close(j,0);t=0}
        const bu=beatU(exp,k2),ph=phaseKey(t+off[k2],bu,k2===0&&pick);
        for(const r of c.out){
          let u=r.u;if(r.wbar){if(t!==0)continue;u=len[k2]>0?len[k2]:r.u}
          const nt=t+u;if(nt>len[k2]+96)continue;
          let sc=base+r.s;
          if(W.wR){const mk=ph+'|'+s.pd+'|'+r.dk;let v=memo.get(mk);if(v===undefined){v=W.wR*(lg(Pr.rPh(ph,r.dk))+lg(Pr.rBi(s.pd,r.dk))-lg(Pr.puni(r.dk)));memo.set(mk,v)}sc+=v}
          let pp=s.pp,pl=s.pl;
          if(!r.rest){const dn=r.pos+bottom[k2];if(s.pp>=0&&W.wP){const di=dn-s.pp;sc+=W.wP*(W.tri&&s.pl!==99?lg(Pr.tri(s.pl,di)):lg(Pr.iv(di)));pl=W.tri?Math.max(-4,Math.min(4,di)):99}
            if(W.wD)sc+=W.wD*(lg(Pr.deg((((dn-tonic[k2])%7)+7)%7))-lg(1/7));pp=Math.max(0,Math.min(150,dn))}
          put({k:k2,t:Math.min(nt,1023),pp,pd:r.dk,pl},sc,s,{r,i,k:k2})}
      }
    }
    if(!NS.size)return null;
    if(NS.size>W.beam){const arr=[...NS.values()].sort((a,b)=>b.sc-a.sc).slice(0,W.beam);S=new Map(arr.map(q=>[key(q.k,q.t,q.pp,q.pd,q.pl),q]))}else S=NS;
  }
  let best=null,bsc=-Infinity;for(const s of S.values()){let sc=s.sc-close(s.k,s.t);for(let j=s.k+1;j<N;j++)sc-=close(j,0);if(sc>bsc){bsc=sc;best=s}}
  const out=[];for(let s=best;s&&s.ch;s=s.back)if(!s.ch.del){const r=s.ch.r;out.push({i:idx[s.ch.i],b:s.ch.k,rest:!!r.rest,dur:r.d,dots:r.dots,heads:r.heads||[]})}
  return out.reverse();
}

function setModel(m){MODEL=m||null;P=null}
const BASE=typeof document!=='undefined'&&document.currentScript?document.currentScript.src:null;
function load(){
  if(MODEL)return Promise.resolve(true);if(FAILED)return Promise.reject(FAILED);if(LOADING)return LOADING;
  if(!BASE||typeof fetch==='undefined')return Promise.reject(new Error('no tables here'));
  LOADING=fetch(new URL('model/bardec.json?v='+REV,BASE).href).then(r=>{if(!r.ok)throw new Error('bardec.json: '+r.status);return r.json()})
    .then(m=>{setModel(m);LOADING=null;return true},e=>{LOADING=null;FAILED=e;throw e});
  return LOADING;
}
const api={decode,evidence,setModel,load,ready:()=>!!MODEL,DEF,rev:REV};
G.MusicBarDec=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
