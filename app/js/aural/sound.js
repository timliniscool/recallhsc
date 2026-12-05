/* RecallHSC Music · Aural: the sound. A sampled grand piano (Salamander Grand Piano by Alexander Holm, CC BY 3.0;
   audio/piano/, 17 notes C2–C6 sampled every minor third, ~490 KB) played through the smplr sampler (MIT,
   js/vendor/smplr/), which pitch-shifts each sample by up to 1.5 semitones for the notes in between. A soft room
   reverb (a generated impulse, no file) sits behind it. Nothing loads with the page: the first Play loads the sampler and
   the samples, and the service worker keeps them for offline use (cache AURAL in sw.js). Until the piano is ready, or
   if it can't load, a simple built-in tone plays instead so practice never waits.

   AuralSound.unlock()                 create/resume the audio context (call from a tap: iPad needs a user gesture)
   AuralSound.load()                   start loading the piano (Promise; resolves true when ready, false on failure)
   AuralSound.play(events, {voice})    events [{t (s from now), d (s), midi, vel?} | {t, click:true, accent}]
                                       -> {done: Promise (resolves when the last sound ends), stop()}
   AuralSound.stop()                   silence everything
   AuralSound.rec.start() / .stop()    record the microphone (all on the device) -> Promise of {buffer, at}
   AuralSound.playBuffer(buf, {offset, t, gain})  play a recorded take
   AuralSound.status()                 'idle' | 'loading' | 'ready' | 'failed'

   Browser tests set window.__AURAL_MOCK__ = {speed} before the page loads: no audio at all, every sound is logged in
   window.__AURAL_LOG__ and the timing is sped up by speed (e.g. 50). */
(function(){
'use strict';
const MOCK=self.__AURAL_MOCK__||null;
const LOG=self.__AURAL_LOG__=self.__AURAL_LOG__||[];
const SAMPLES=[['C2',36],['Ds2',39],['Fs2',42],['A2',45],['C3',48],['Ds3',51],['Fs3',54],['A3',57],['C4',60],['Ds4',63],['Fs4',66],['A4',69],['C5',72],['Ds5',75],['Fs5',78],['A5',81],['C6',84]];
const LIB='js/vendor/smplr/smplr-1.2.0.mjs',BASE='audio/piano';
let ctx=null,master=null,dry=null,wet=null,piano=null,state='idle',loadP=null;
const live=new Set(); // oscillators and buffer sources still sounding
let gen=0;            // bumps on stop(): pending sequences end

function unlock(){
  if(MOCK)return null;
  if(!ctx){
    const AC=self.AudioContext||self.webkitAudioContext;if(!AC)return null;
    try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(_){} // iPad: play even with the ring switch on silent
    ctx=new AC({latencyHint:'interactive'});
    // the samples peak around -10 dB: lift them, with a gentle limiter so chords never clip
    master=ctx.createGain();master.gain.value=2;
    try{const comp=ctx.createDynamicsCompressor();comp.threshold.value=-8;comp.knee.value=6;comp.ratio.value=6;comp.attack.value=.003;comp.release.value=.2;master.connect(comp);comp.connect(ctx.destination)}catch(_){master.connect(ctx.destination)}
    dry=ctx.createGain();dry.gain.value=1;dry.connect(master);
    // a small warm room: exponentially decaying stereo noise, low-passed
    try{const conv=ctx.createConvolver();conv.buffer=impulse(1.7,2.6);const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=5200;
      wet=ctx.createGain();wet.gain.value=.22;wet.connect(lp);lp.connect(conv);conv.connect(master)}catch(_){wet=null}
  }
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  return ctx;
}
function impulse(sec,decay){
  const n=Math.round(ctx.sampleRate*sec),b=ctx.createBuffer(2,n,ctx.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,decay)*(i<ctx.sampleRate*.012?i/(ctx.sampleRate*.012):1)}
  return b;
}
// the instrument's output goes to the dry bus and (quieter) to the reverb
function bus(){const g=ctx.createGain();g.connect(dry);if(wet)g.connect(wet);return g}

function preset(){
  const base=new URL(BASE,document.baseURI).href;
  const regions=SAMPLES.map(([name,pitch],i)=>{
    const lo=i?Math.floor((SAMPLES[i-1][1]+pitch)/2)+1:pitch-12,hi=i<SAMPLES.length-1?Math.floor((pitch+SAMPLES[i+1][1])/2):pitch+12;
    return{sample:name,pitch,keyRange:[lo,hi]};
  });
  return{meta:{name:'Salamander Grand Piano (subset)',license:'CC BY 3.0',source:'Alexander Holm'},samples:{baseUrl:base,formats:['mp3']},
    defaults:{ampRelease:.45},groups:[{regions}]};
}
function load(){
  if(MOCK){state='ready';return Promise.resolve(true)}
  if(loadP)return loadP;
  if(!unlock()){state='failed';return Promise.resolve(false)}
  state='loading';
  loadP=(async()=>{
    try{
      const lib=await import(new URL(LIB,document.baseURI).href);
      const s=lib.Sampler(ctx,{preset:preset(),destination:bus(),volume:105});
      await Promise.race([s.ready||s.load,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),45000))]);
      piano=s;state='ready';return true;
    }catch(e){state='failed';loadP=null;return false}
  })();
  return loadP;
}

/* ---------- a fallback tone and the voice-like tone (Web Audio only) ---------- */
const hz=m=>440*Math.pow(2,(m-69)/12);
function tone(at,d,midi,vel,voice){
  const g=ctx.createGain(),out=bus(),f=hz(midi);g.connect(out);
  const peak=(vel==null?.8:vel)*(voice?.32:.28);
  const oscs=[];
  if(voice){
    // a soft "oo": triangle + a quiet octave, through two vowel formants, with a gentle delayed vibrato
    const o1=ctx.createOscillator(),o2=ctx.createOscillator(),lfo=ctx.createOscillator(),lg=ctx.createGain();
    o1.type='triangle';o2.type='sine';o1.frequency.value=f;o2.frequency.value=f*2;
    lfo.frequency.value=5.2;lg.gain.setValueAtTime(0,at);lg.gain.linearRampToValueAtTime(f*.006,at+Math.min(.5,d*.6));lfo.connect(lg);lg.connect(o1.frequency);lg.connect(o2.frequency);
    const f1=ctx.createBiquadFilter(),f2=ctx.createBiquadFilter(),mix=ctx.createGain(),o2g=ctx.createGain();
    f1.type='bandpass';f1.frequency.value=420;f1.Q.value=1.4;f2.type='bandpass';f2.frequency.value=900;f2.Q.value=2;o2g.gain.value=.25;
    o1.connect(f1);o1.connect(f2);o2.connect(o2g);o2g.connect(f1);f1.connect(mix);f2.connect(mix);const lowmix=ctx.createGain();lowmix.gain.value=.5;o1.connect(lowmix);lowmix.connect(mix);mix.connect(g);
    g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(peak,at+.08);g.gain.setValueAtTime(peak,at+Math.max(.09,d-.12));g.gain.linearRampToValueAtTime(0,at+d+.05);
    oscs.push(o1,o2,lfo);
  }else{
    // a plain struck tone (only until the piano has loaded)
    const o=ctx.createOscillator(),o2=ctx.createOscillator(),g2=ctx.createGain();o.type='triangle';o2.type='sine';o.frequency.value=f;o2.frequency.value=f*2;g2.gain.value=.3;
    o.connect(g);o2.connect(g2);g2.connect(g);
    g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(peak,at+.008);g.gain.exponentialRampToValueAtTime(peak*.25,at+Math.min(1.2,d+.2));g.gain.linearRampToValueAtTime(0,at+d+.25);
    oscs.push(o,o2);
  }
  for(const o of oscs){o.start(at);o.stop(at+d+.4);live.add(o);o.onended=()=>live.delete(o)}
  return at+d+.4;
}
// a wood-block click for the pulse; the first beat of a bar higher
function click(at,accent){
  const o=ctx.createOscillator(),g=ctx.createGain(),bp=ctx.createBiquadFilter();
  o.type='square';o.frequency.value=accent?1750:1250;bp.type='bandpass';bp.frequency.value=accent?1750:1250;bp.Q.value=6;
  o.connect(bp);bp.connect(g);g.connect(dry);
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(accent?.3:.2,at+.002);g.gain.exponentialRampToValueAtTime(.0008,at+.07);
  o.start(at);o.stop(at+.09);live.add(o);o.onended=()=>live.delete(o);
  return at+.09;
}

/* ---------- playing a sequence ---------- */
function play(events,o){
  o=o||{};const my=++gen;
  const end=events.reduce((m,e)=>Math.max(m,e.t+(e.click?.09:(e.d||0)+.35)),0);
  if(MOCK){
    const sp=MOCK.speed||50;for(const e of events)LOG.push(Object.assign({kind:e.click?'click':o.voice?'voice':'piano'},e));
    let to;const done=new Promise(res=>{to=setTimeout(res,Math.max(10,end*1000/sp))});
    return{done,t0:0,stop(){clearTimeout(to)}};
  }
  if(!unlock())return{done:Promise.resolve(),stop(){}};
  const t0=ctx.currentTime+.12;let usePiano=!o.voice&&state==='ready'&&piano;
  for(const e of events){
    const at=t0+e.t;
    if(e.click){click(at,e.accent);continue}
    if(usePiano){try{piano.start({note:e.midi,time:at,duration:e.d,velocity:Math.round((e.vel==null?.75:e.vel)*127)})}catch(_){usePiano=false;tone(at,e.d,e.midi,e.vel,false)}}
    else tone(at,e.d,e.midi,e.vel,!!o.voice);
  }
  let to;const done=new Promise(res=>{to=setTimeout(res,(t0-ctx.currentTime+end)*1000)});
  return{done,t0,stop(){clearTimeout(to);if(gen===my)stop()}};
}
function stop(){
  gen++;
  if(MOCK){LOG.push({kind:'stop'});return}
  if(!ctx)return;
  try{if(piano)piano.stop()}catch(_){}
  for(const o of live){try{o.stop()}catch(_){}}live.clear();
}

/* ---------- recording the student (never leaves the device) ---------- */
const rec={stream:null,mr:null,chunks:[],at:0,
  supported:()=>!!(MOCK||(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&self.MediaRecorder)),
  async start(){
    if(MOCK){LOG.push({kind:'rec-start'});rec.at=0;return true}
    unlock();
    try{if(navigator.audioSession)navigator.audioSession.type='play-and-record'}catch(_){}
    rec.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:false,autoGainControl:true}});
    rec.chunks=[];rec.mr=new MediaRecorder(rec.stream);
    rec.mr.ondataavailable=e=>{if(e.data&&e.data.size)rec.chunks.push(e.data)};
    await new Promise(res=>{rec.mr.onstart=res;rec.mr.start()});
    rec.at=ctx.currentTime;return true;
  },
  // -> {buffer (AudioBuffer), at (audio-context time when recording started)}
  async stop(){
    if(MOCK){LOG.push({kind:'rec-stop'});return{buffer:{duration:3,mock:true},at:0}}
    const mr=rec.mr;if(!mr)return null;
    const blob=await new Promise(res=>{mr.onstop=()=>res(new Blob(rec.chunks,{type:mr.mimeType||'audio/webm'}));try{mr.stop()}catch(_){res(null)}});
    for(const t of rec.stream.getTracks())t.stop();rec.stream=null;rec.mr=null;
    try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(_){}
    if(!blob||!blob.size)return null;
    const ab=await blob.arrayBuffer();
    const buffer=await new Promise((res,rej)=>{const p=ctx.decodeAudioData(ab,res,rej);if(p&&p.then)p.then(res,rej)});
    return{buffer,at:rec.at};
  },
  cancel(){try{if(rec.mr&&rec.mr.state!=='inactive')rec.mr.stop()}catch(_){}if(rec.stream)for(const t of rec.stream.getTracks())t.stop();rec.stream=null;rec.mr=null},
};
// play a recorded take (straight, no reverb) from offset seconds into it, starting t seconds from now
function playBuffer(buf,o){
  o=o||{};
  if(MOCK){LOG.push({kind:'take',offset:o.offset||0,t:o.t||0});const sp=MOCK.speed||50;let to;const done=new Promise(r=>{to=setTimeout(r,Math.max(10,(buf.duration||1)*1000/sp))});return{done,stop(){clearTimeout(to)}}}
  unlock();const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buf;g.gain.value=o.gain||.55;s.connect(g);g.connect(master);
  const at=ctx.currentTime+.12+(o.t||0),off=Math.max(0,o.offset||0);s.start(at,off);live.add(s);
  let res;const done=new Promise(r=>{res=r});s.onended=()=>{live.delete(s);res()};
  return{done,stop(){try{s.stop()}catch(_){}}};
}

self.AuralSound={unlock,load,play,stop,rec,playBuffer,status:()=>state,get ctx(){return ctx},_preset:preset};
})();
