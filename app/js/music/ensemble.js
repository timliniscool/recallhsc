/* RecallHSC Music · the ensemble for the guide's examples: real recorded instruments, one note every minor third,
   pitch-shifted for the notes between (smplr's Sampler, js/vendor/smplr/).
   Strings and the recorder stand-in (a non-vibrato flute) are from the University of Iowa Musical Instrument Samples
   (theremin.music.uiowa.edu; free for any use, without restrictions), cut by tools/music-guide-samples.py into
   audio/ensemble/<instrument>/<midi>.mp3; the piano is the Aural piano (audio/piano/, Salamander Grand, CC BY 3.0).
   Nothing loads with the page: the first Play loads only the instruments that example uses (about 50–300 KB each),
   and the service worker keeps them. Nothing sounds until they have loaded: no electronic stand-in.

   MusicEnsemble.play(events, {onReady})  events [{t (s), d (s), midi, inst: 'cello'|'cello-pizz'|…|'piano', vel?}]
                                          -> Promise of {t0, stop()}  (resolves once the instruments are ready)
   MusicEnsemble.stop()                   silence everything
   Tests: window.__AURAL_MOCK__ (as Aural): no audio, every note logged in window.__AURAL_LOG__ {kind:'ensemble'}. */
(function(){
'use strict';
const LIB='js/vendor/smplr/smplr-1.2.0.mjs',BASE='audio/ensemble/';
const PIANO=[['C2',36],['Ds2',39],['Fs2',42],['A2',45],['C3',48],['Ds3',51],['Fs3',54],['A3',57],['C4',60],['Ds4',63],['Fs4',66],['A4',69],['C5',72],['Ds5',75],['Fs5',78],['A5',81],['C6',84]];
const RELEASE={cello:.35,viola:.3,violin:.3,recorder:.15,piano:.45};
let ctx=null,out=null,lib=null,index=null;const inst={},loading={};let gen=0;const live=new Set();
const MOCK=()=>self.__AURAL_MOCK__||null;

function unlock(){
  if(MOCK())return null;
  if(!ctx){const AC=self.AudioContext||self.webkitAudioContext;if(!AC)return null;ctx=new AC();
    out=ctx.createGain();out.gain.value=.9;
    // a small room: a generated impulse, mixed in quietly
    const len=Math.round(ctx.sampleRate*1.6),ir=ctx.createBuffer(2,len,ctx.sampleRate);
    for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3)}
    const rev=ctx.createConvolver();rev.buffer=ir;const wet=ctx.createGain();wet.gain.value=.16;
    out.connect(ctx.destination);out.connect(rev);rev.connect(wet);wet.connect(ctx.destination)}
  if(ctx.state==='suspended')ctx.resume();
  return ctx;
}
const regionsOf=list=>list.map(([name,pitch],i)=>({sample:name,pitch,
  keyRange:[i?Math.floor((list[i-1][1]+pitch)/2)+1:pitch-14,i<list.length-1?Math.floor((pitch+list[i+1][1])/2):pitch+14]}));
async function preset(name){
  if(name==='piano')return{meta:{name:'Salamander Grand Piano (subset)'},samples:{baseUrl:new URL('audio/piano',document.baseURI).href,formats:['mp3']},
    defaults:{ampRelease:RELEASE.piano},groups:[{regions:regionsOf(PIANO)}]};
  if(!index)index=await fetch(BASE+'index.json').then(r=>r.json());
  const notes=index[name]||index[name.replace(/-pizz$/,'')];if(!notes)throw new Error('no instrument '+name);
  const fam=name.replace(/-pizz$/,''),pizz=/-pizz$/.test(name);
  return{meta:{name:'Iowa MIS '+name},samples:{baseUrl:new URL(BASE+(index[name]?name:fam),document.baseURI).href,formats:['mp3']},
    defaults:{ampRelease:pizz?.2:RELEASE[fam]||.3},groups:[{regions:regionsOf(notes.map(m=>[String(m),m]))}]};
}
function load(name){
  if(inst[name])return Promise.resolve(inst[name]);
  if(loading[name])return loading[name];
  return loading[name]=(async()=>{
    lib=lib||await import(new URL(LIB,document.baseURI).href);
    const s=lib.Sampler(ctx,{preset:await preset(name),destination:out,volume:100});
    await Promise.race([s.ready||s.load,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),45000))]);
    return inst[name]=s;
  })().catch(e=>{delete loading[name];throw e});
}
async function play(events,o){
  o=o||{};const my=++gen;stop();gen=my;
  const m=MOCK();
  if(m){const LOG=self.__AURAL_LOG__=self.__AURAL_LOG__||[];for(const e of events)LOG.push(Object.assign({kind:'ensemble'},e));
    if(o.onReady)o.onReady();return{t0:0,stop(){}}}
  if(!unlock())throw new Error('No audio on this device.');
  const names=[...new Set(events.map(e=>e.inst||'piano'))];
  await Promise.all(names.map(load));
  if(my!==gen)return{t0:0,stop(){}};
  if(o.onReady)o.onReady();
  const t0=ctx.currentTime+.08;
  for(const e of events){
    const s=inst[e.inst||'piano'];if(!s)continue;
    try{const h=s.start({note:e.midi,time:t0+e.t,duration:Math.max(.08,e.d),velocity:Math.round((e.vel==null?.75:e.vel)*127)});if(typeof h==='function')live.add(h)}catch(_){}
  }
  return{t0,ctx,stop(){if(gen===my)stop()}};
}
function stop(){gen++;for(const s of Object.values(inst))try{s.stop()}catch(_){}live.clear()}
const now=()=>ctx?ctx.currentTime:0;
// one note at an absolute audio time (the piece map schedules a long piece a little at a time)
function note(name,midi,time,dur,vel){
  const m=MOCK();if(m){(self.__AURAL_LOG__=self.__AURAL_LOG__||[]).push({kind:'ensemble',inst:name,midi,d:dur});return}
  const s=inst[name];if(!s)return;try{s.start({note:midi,time,duration:Math.max(.08,dur),velocity:Math.round((vel==null?.75:vel)*127)})}catch(_){}
}
self.MusicEnsemble={play,stop,load:n=>{if(MOCK())return Promise.resolve(true);unlock();return load(n)},now,unlock,note,mock:()=>!!MOCK()};
})();
