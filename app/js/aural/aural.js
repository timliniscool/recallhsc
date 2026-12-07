/* RecallHSC Music · Aural: sight-singing and melodic dictation (the "Aural" page, #aural).
   Four tabs:
     Sight-singing  a generated melody (js/aural/melody.js) engraved with Verovio; key, starting note and count-in on the
                    sampled piano (js/aural/sound.js); sing (optionally recorded, on the device only); "Hear it"; tick
                    the bars that were right.
     Excerpts       the dictation library (js/aural/library.json, 203 melodies from orchestral and vocal repertoire,
                    transcribed for this site): the recording streams from audio/dictation/ (never stored offline; the
                    service worker lets it straight through), the student writes or taps the melody, Check marks it
                    note by note against the transcription. One fixed order for everyone (shuffled once with a fixed
                    seed), progress per excerpt (done, best, attempts, last date) kept on the device.
     Practice       the same dictation workflow with generated melodies played on the sampled piano (works offline).
     Progress       the library by Year 11 / Year 12 topic, every excerpt with its status, and the score history.
   Playback for Excerpts and Practice: Exam (the HSC procedure: six playings with timed pauses, see EXAM below),
   6 playings (the student starts each one) or Unlimited.

   Aural.view(v)   called by setView (js/boot.js) whenever the view changes: builds the page on first show, silences it
                   when leaving */
(function(){
'use strict';
const M=self.RecallMusic,A=self.RecallAural,S=self.AuralSound;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const store={get(k){try{return JSON.parse(localStorage.getItem('essayRecall2m.'+k))}catch(_){return null}},set(k,v){try{localStorage.setItem('essayRecall2m.'+k,JSON.stringify(v))}catch(_){}}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MOCK=self.__AURAL_MOCK__||null;
const wait=ms=>sleep(MOCK?Math.max(5,ms/(MOCK.speed||50)):ms);

/* The HSC exam procedure for melodic dictation. Source: NESA, Music 2 Years 11–12 Syllabus (2025), annotated sample
   examination materials, Question 2 (c) "Notate the pitch and rhythm of the violin melody": the excerpt is played SIX
   times, with pauses after the playings of 10 seconds, 30 seconds, 1 minute, 1 minute, 2 minutes and 2 minutes (the
   pauses are part of the exam recording; the last one is the final writing time). The same paper plays analysis
   excerpts four times (10 s, 30 s, 1 min, 2 min). */
const EXAM={plays:6,pauses:[10,30,60,60,120,120]};
// excerpt length by bars: short (up to 8), medium (9–16), long (17 or more). Long excerpts get 8 playings, the rest 6.
const lenClass=m=>!m?'medium':m.bars<=8?'short':m.bars<=16?'medium':'long';
const LEN_NAME={short:'Short',medium:'Medium',long:'Long'};
const playsOf=m=>lenClass(m)==='long'?8:6;
const pausesOf=m=>playsOf(m)===8?[10,30,60,60,60,60,120,120]:EXAM.pauses;

/* ---------- settings ---------- */
const DEF={level:2,clef:'treble',keyMax:'auto',modes:'both',tempo:'auto',play:'six',tone:'piano',pulse:false,rec:false,input:null};
function loadSet(){
  const s=Object.assign({},DEF,store.get('aural.set')||{});
  s.level=Math.max(1,Math.min(5,s.level|0||2));
  if(!A.WINDOW[s.clef])s.clef='treble';
  if(s.keyMax!=='auto'){s.keyMax=Math.max(0,Math.min(5,s.keyMax|0))}
  if(!['both','major','minor'].includes(s.modes))s.modes='both';
  if(s.tempo!=='auto'){s.tempo=Math.max(40,Math.min(160,s.tempo|0||80))}
  if(!['exam','six','free'].includes(s.play))s.play='six';
  if(!['piano','voice'].includes(s.tone))s.tone='piano';
  s.pulse=!!s.pulse;s.rec=!!s.rec;s.keepTakes=s.keepTakes!==false; // written answers are kept for training unless turned off
  if(s.input!=='write'&&s.input!=='tap')s.input=(self.RecallPen||navigator.maxTouchPoints>1)?'write':'tap';
  return s;
}
let SET=loadSet();
const saveSet=()=>store.set('aural.set',SET);
const genOpts=mode=>({level:SET.level,mode,clef:SET.clef,keyMax:SET.keyMax,modes:SET.modes,tempo:SET.tempo});
const PLAY_NAMES={exam:'Exam (6 playings, 8 for long excerpts, timed pauses)',six:'6 playings (8 for long)',free:'Unlimited'};

/* ---------- history and library progress ---------- */
const hist=()=>{const h=store.get('aural.hist');return Array.isArray(h)?h.filter(x=>x&&typeof x.pct==='number'&&['sing','dict','lib'].includes(x.m)):[]};
function addHist(e){const h=hist();h.push(Object.assign({at:Date.now()},e));store.set('aural.hist',h.slice(-400))}
const libProg=()=>{const p=store.get('aural.lib');return p&&typeof p==='object'&&!Array.isArray(p)?p:{}};
function saveLibResult(id,pct){
  const p=libProg(),o=p[id]&&typeof p[id]==='object'?p[id]:{best:0,att:0};
  o.att=(o.att|0)+1;o.best=Math.max(o.best|0,pct|0);o.last=Date.now();o.done=true;p[id]=o;store.set('aural.lib',p);
}

/* ---------- sound helpers ---------- */
let cur=null;               // the sequence playing now
let busy=null;              // which button started it
const statusEl=()=>$(TAB==='sing'?'ssStatus':'dsStatus');
async function ready(){
  S.unlock();
  if(S.status()==='ready')return;
  const st=statusEl();
  if(S.status()!=='failed'&&st&&!MOCK)st.textContent='Loading the piano (about 0.6 MB, once)…';
  const ok=await Promise.race([S.load(),sleep(9000).then(()=>false)]);
  if(st&&!MOCK)st.textContent=ok?'':'The piano isn’t ready yet: a simple tone plays for now.';
}
function stopAll(){if(cur){cur.stop();cur=null}S.stop();stopAudio();paintBusy(null)}
async function playEv(events,o,btn){
  stopAll();await ready();
  const h=S.play(events,o);cur=h;paintBusy(btn);
  await h.done;
  const still=cur===h;if(still){cur=null;paintBusy(null)}
  return still;
}
// a library recording: streamed by an <audio> element (not decoded into memory, never cached)
let AUD=null;
function stopAudio(){if(AUD){try{AUD.pause()}catch(_){}}}
function playAudio(url){
  if(MOCK){(self.__AURAL_LOG__||[]).push({kind:'audio',src:url});let to;const done=new Promise(r=>{to=setTimeout(()=>r(true),Math.max(10,(MOCK.audioMs||1500)/(MOCK.speed||50)))});return{done,stop(){clearTimeout(to)}}}
  if(!AUD){AUD=new Audio();AUD.preload='none'}
  const a=AUD;let fin;const done=new Promise(r=>{fin=r});
  const end=ok=>{a.onended=a.onerror=null;fin(ok)};
  a.onended=()=>end(true);a.onerror=()=>end(false);
  a.src=url;try{a.currentTime=0}catch(_){}
  const p=a.play();if(p&&p.catch)p.catch(()=>end(false));
  return{done,stop(){try{a.pause()}catch(_){}end(true)}};
}
async function playRec(url,btn){
  stopAll();const h=playAudio(url);cur=h;paintBusy(btn);
  const ok=await h.done;const still=cur===h;if(still){cur=null;paintBusy(null)}
  if(!ok){offlineNote(true);return false}
  return still;
}
function paintBusy(btn){
  busy=btn||null;
  document.querySelectorAll('#viewAural [data-play]').forEach(b=>{const on=b.id===busy;b.classList.toggle('playing',on);b.setAttribute('aria-pressed',String(on))});
}
const tempoOf=mel=>mel.src==='lib'?mel.tempo:SET.tempo==='auto'?mel.tempo:SET.tempo;
const notesOf=(mel,o)=>{o=o||{};const tl=A.timeline(mel.fig,o.tempo||tempoOf(mel),{pickup:mel.pickup});return tl.notes.map(n=>({t:n.t+(o.at||0),d:Math.max(.12,n.d*.94),midi:n.midi,vel:.72}))};
function countIn(mel,bars){
  const tl=A.timeline(mel.fig,tempoOf(mel),{pickup:mel.pickup}),ev=[];
  for(let b=0;b<(bars||1);b++)for(let i=0;i<tl.beats;i++)ev.push({t:(b*tl.beats+i)*tl.beat,click:true,accent:i===0});
  return{ev,len:(bars||1)*tl.beats*tl.beat,tl};
}
// the key: tonic triad up and down then as a chord, then the starting note
function keyEvents(mel){
  const t=n=>M.midi(A.noteOf(n,{key:mel.key,minor:mel.minor,ti:M.STEPS.indexOf(mel.tonic.step),oct:mel.tonic.oct}));
  const tri=[0,2,4,7].map(t),ev=[];let x=0;
  for(const m of tri){ev.push({t:x,d:.5,midi:m,vel:.66});x+=.45}
  for(const m of tri.slice(0,3))ev.push({t:x+.1,d:1.3,midi:m,vel:.6});
  x+=1.9;
  const first=mel.fig.staves[0].bars.flat().find(e=>!e.rest);
  if(first)ev.push({t:x,d:1.5,midi:M.midi(first.notes[0]),vel:.75});
  return ev;
}

/* ---------- the page ---------- */
const TABS=['sing','lib','dict','prog'];
let built=false,TAB=store.get('aural.tab');if(!TABS.includes(TAB))TAB='lib';
const KEYS=[['auto','By level'],[0,'C major / A minor'],[1,'Up to 1 ♯ or ♭'],[2,'Up to 2'],[3,'Up to 3'],[4,'Up to 4'],[5,'Up to 5']];
const TEMPI=[['auto','By level'],[50,50],[60,60],[66,66],[72,72],[80,80],[88,88],[96,96],[104,104],[112,112],[120,120]];
const seg=(k,opts)=>`<div class="seg au-seg" role="radiogroup" data-set="${k}">${opts.map(([v,l])=>`<button type="button" role="radio" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
const sel=(k,opts,label)=>`<select data-set="${k}" aria-label="${esc(label)}">${opts.map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('')}</select>`;
function build(){
  const root=$('auralRoot');if(!root)return;built=true;
  root.innerHTML=`
<header class="page-h"><h1 id="auralTitle">Aural</h1><p class="page-sub">Melodic dictation from real recordings, generated practice melodies, and sight-singing.</p></header>
<div class="ptabs" role="tablist" id="auTabs" aria-label="Aural practice">
<button type="button" class="ptab" role="tab" id="autab-lib" data-tab="lib" aria-controls="au-dict">Excerpts</button><button type="button" class="ptab" role="tab" id="autab-dict" data-tab="dict" aria-controls="au-dict">Practice dictation</button><button type="button" class="ptab" role="tab" id="autab-sing" data-tab="sing" aria-controls="au-sing">Sight-singing</button><button type="button" class="ptab" role="tab" id="autab-prog" data-tab="prog" aria-controls="au-prog">Progress</button>
</div>
<details class="au-set" id="auSet"><summary><span class="au-set-t">Settings</span><span class="au-set-sum" id="auSetSum"></span></summary>
<div class="au-set-b">
<div class="au-row" data-for="lib dict"><span class="au-l">Playback</span>${seg('play',[['exam','Exam'],['six','6 / 8 playings'],['free','Unlimited']])}<p class="au-blurb" id="auPlayBlurb"></p></div>
<div class="au-row" data-for="sing dict"><span class="au-l">Level</span>${seg('level',[[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5']])}<p class="au-blurb" id="auBlurb"></p></div>
<div class="au-row" data-for="sing dict"><span class="au-l">Clef</span>${seg('clef',[['treble','Treble'],['bass','Bass'],['alto','Alto']])}</div>
<div class="au-row" data-for="sing dict"><span class="au-l">Keys</span>${sel('keyMax',KEYS,'Key range')}${seg('modes',[['both','Major & minor'],['major','Major'],['minor','Minor']])}</div>
<div class="au-row" data-for="sing dict"><span class="au-l">Tempo</span>${sel('tempo',TEMPI,'Tempo (beats a minute)')}</div>
<div class="au-row" data-for="sing dict"><span class="au-l">Starting note &amp; chord</span>${seg('tone',[['piano','Piano'],['voice','Voice-like']])}</div>
</div></details>

<section class="au-panel" role="tabpanel" id="au-sing" aria-labelledby="autab-sing" hidden>
<p class="au-info" id="ssInfo"></p>
<div class="au-card"><div class="au-score" id="ssScore"></div></div>
<div class="au-steps">
<button type="button" class="btn" id="ssRef" data-play><span class="au-n">1</span>Key &amp; starting note</button>
<button type="button" class="btn primary" id="ssGo" data-play><span class="au-n">2</span><span class="au-go-l">Count in &amp; sing</span></button>
<button type="button" class="btn" id="ssHear" data-play><span class="au-n">3</span>Hear it</button>
<span class="spacer"></span>
<button type="button" class="btn" id="ssNew">New melody</button>
</div>
<div class="au-opts">
<label class="au-sw"><input type="checkbox" class="sw" id="ssPulse"><span>Keep the pulse while I sing</span></label>
<label class="au-sw" id="ssRecL"><input type="checkbox" class="sw" id="ssRec"><span>Record me <small>(stays on this device)</small></span></label>
</div>
<p class="au-status" id="ssStatus" role="status" aria-live="polite"></p>
<div id="ssTake"></div>
<div id="ssMark"></div>
</section>

<section class="au-panel" role="tabpanel" id="au-dict" hidden>
<div class="au-libh" id="dsLibH" hidden></div>
<p class="au-offline" id="dsOffline" hidden>This excerpt needs the internet: its recording streams each time and isn’t stored on the device. Practice dictation works offline.</p>
<div class="au-given">
<div class="au-card au-given-s"><p class="au-given-h">Starting notes</p><div class="au-score" id="dsGiven"></div></div>
<dl class="au-facts" id="dsFacts"></dl>
</div>
<div class="au-steps">
<button type="button" class="btn" id="dsRef" data-play>Key chord &amp; first note</button>
<button type="button" class="btn primary" id="dsPlay" data-play><span id="dsPlayL">Play</span></button>
<span class="spacer"></span>
<button type="button" class="btn" id="dsNew">New melody</button>
</div>
<p class="au-status" id="dsStatus" role="status" aria-live="polite"></p>
<div class="au-ans" id="dsAns">
<div class="au-ans-h"><b>Your answer</b><span class="spacer"></span><div class="seg au-seg" role="radiogroup" aria-label="Answer by" id="dsMode"><button type="button" role="radio" data-in="write">✎ Write</button><button type="button" role="radio" data-in="tap">Tap notes</button></div></div>
<div class="au-area" id="dsArea"></div>
<div class="au-foot" id="dsFoot"></div>
</div>
<div id="dsRes"></div>
</section>

<section class="au-panel" role="tabpanel" id="au-prog" aria-labelledby="autab-prog" hidden></section>

<p class="au-credit">Excerpts: melodies transcribed for this site from the answer sheets of <i>Dictation Resources</i> by Dr Derek K. Remes (public-domain repertoire); recordings as credited with each excerpt, streamed and not stored. Piano for practice: <a href="https://archive.org/details/SalamanderGrandPianoV3" target="_blank" rel="noopener">Salamander Grand Piano</a> by Alexander Holm (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>; shortened, mono), played with smplr (MIT). Practice melodies are generated on this device; nothing you sing or write is uploaded.</p>`;
  $('auTabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)tab(b.dataset.tab)});
  $('auTabs').addEventListener('keydown',e=>{const i=TABS.indexOf(TAB),order=['lib','dict','sing','prog'],k=order.indexOf(TAB),j={ArrowRight:k+1,ArrowLeft:k-1,Home:0,End:3}[e.key];if(j==null||i<0)return;e.preventDefault();tab(order[(j+4)%4],true)});
  root.querySelectorAll('.au-set [data-set]').forEach(el=>{
    const k=el.dataset.set;
    if(el.tagName==='SELECT')el.addEventListener('change',()=>setOpt(k,el.value));
    else el.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(b)setOpt(k,b.dataset.v)});
  });
  // sight-singing
  $('ssRef').onclick=()=>toggle('ssRef',()=>playEv(keyEvents(SS.mel),{voice:SET.tone==='voice'},'ssRef'));
  $('ssGo').onclick=()=>busy==='ssGo'?finishSing(true):sing();
  $('ssHear').onclick=()=>toggle('ssHear',hear);
  $('ssNew').onclick=()=>{stopAll();newSing()};
  $('ssPulse').onchange=e=>{SET.pulse=e.target.checked;saveSet()};
  $('ssRec').onchange=e=>{SET.rec=e.target.checked;saveSet()};
  if(!S.rec.supported())$('ssRecL').hidden=true;
  // dictation (excerpts and practice share the panel)
  $('dsRef').onclick=()=>toggle('dsRef',()=>playEv(keyEvents(DS.mel),{voice:SET.tone==='voice'},'dsRef'));
  $('dsPlay').onclick=()=>{if(DS.exam){stopExam();return}if(busy==='dsPlay'){stopAll();return}dictPlay()};
  $('dsNew').onclick=()=>{stopAll();if(DS.src==='lib')libStep(1,true);else newDict()};
  $('dsMode').addEventListener('click',e=>{const b=e.target.closest('[data-in]');if(!b||b.dataset.in===SET.input)return;SET.input=b.dataset.in;saveSet();answerArea()});
  addEventListener('online',()=>offlineNote());addEventListener('offline',()=>offlineNote());
  paintSet();
  newSing();
  tab(TAB);
}
// a second tap on a playing button stops it
function toggle(id,fn){if(busy===id){stopAll();return}fn()}
function tab(t,focus){
  const was=TAB;
  if(was!==t&&(was==='lib'||was==='dict')&&built)parkDict();
  TAB=t;store.set('aural.tab',t);
  document.querySelectorAll('#auTabs [data-tab]').forEach(b=>{const on=b.dataset.tab===t;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;if(on&&focus)b.focus()});
  $('au-sing').hidden=t!=='sing';$('au-dict').hidden=!(t==='lib'||t==='dict');$('au-prog').hidden=t!=='prog';
  $('au-dict').setAttribute('aria-labelledby','autab-'+(t==='lib'?'lib':'dict'));
  $('auSet').hidden=t==='prog';
  document.querySelectorAll('.au-set [data-for]').forEach(r=>{r.hidden=!r.dataset.for.split(' ').includes(t)});
  paintSet();
  if(t==='prog')renderProg();
  if(t!=='prog'&&self.MusicVrv)MusicVrv.warm();
  if(t==='lib'||t==='dict')showDict(t==='lib'?'lib':'gen');
}
function setOpt(k,v){
  if(k==='level')v=+v;
  if((k==='keyMax'||k==='tempo')&&v!=='auto')v=+v;
  if(SET[k]===v)return;
  SET[k]=v;saveSet();paintSet();
  if(k==='tempo'){paintInfo();return}
  if(k==='tone')return;
  if(k==='play'){if(DS.exam)stopExam();paintPlays();return}
  // a new melody with the new settings (a practice answer in progress is kept until "New melody")
  stopAll();newSing();
  const g=STATES.gen;
  if(g.mel&&(g.plays||hasAnswer(g))){if(DS===g)$('dsStatus').textContent='New settings apply from the next melody.'}
  else{g.mel=null;if(DS===g)showDict('gen')}
}
function paintSet(){
  if(!built)return;
  document.querySelectorAll('.au-set [data-set]').forEach(el=>{
    const k=el.dataset.set;
    if(el.tagName==='SELECT')el.value=String(SET[k]);
    else el.querySelectorAll('[data-v]').forEach(b=>{const on=b.dataset.v===String(SET[k]);b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))});
  });
  $('auBlurb').textContent=A.LEVELS[SET.level].blurb;
  $('auPlayBlurb').textContent={exam:'As in the HSC exam: six playings (eight for a long excerpt), each followed by a timed pause (10 s, 30 s, then 1 min each, then 2 min, 2 min).',six:'Six playings for short and medium excerpts, eight for long ones; you start each one when you’re ready.',free:'Play it as often as you like.'}[SET.play];
  const tmp=SET.tempo==='auto'?'tempo by level':'♩ = '+SET.tempo;
  $('auSetSum').textContent=TAB==='lib'?PLAY_NAMES[SET.play]:TAB==='sing'?`Level ${SET.level} · ${SET.clef[0].toUpperCase()+SET.clef.slice(1)} clef · ${tmp}`:`${PLAY_NAMES[SET.play]} · Level ${SET.level} · ${SET.clef[0].toUpperCase()+SET.clef.slice(1)} clef · ${tmp}`;
  $('ssPulse').checked=SET.pulse;$('ssRec').checked=SET.rec;
}
const beatSym=mel=>A.compound(mel.time)?'♩.':mel.time[1]===2?'𝅗𝅥':mel.time[1]===8?'♪':'♩';
const timeStr=mel=>mel.time.join('/');

// engrave, then crop the drawing to the music (Verovio leaves a short last system unjustified), so a short melody fills
// the card with bigger notes to read from (at most about twice the engraved size)
async function engrave(el,fig,label,o){
  if(!self.MusicVrv||!el)return;
  const r=await MusicVrv.show(el,fig,Object.assign({label},o||{}));
  if(r==='ready')fit(el,o&&o.maxScale);
}
function fit(el,maxScale){
  const s=el.querySelector(':scope > svg'),sys=s&&s.querySelector('g.system');if(!s||!sys||!s.viewBox||!s.viewBox.baseVal)return;
  if(s.querySelectorAll('g.system').length>1)return; // several systems: already full width
  const vb=s.viewBox.baseVal,r=s.getBoundingClientRect(),rr=sys.getBoundingClientRect();if(!r.width||!rr.width)return;
  const right=Math.min(vb.width,(rr.right-r.left)/r.width*vb.width+14);
  // the inner drawing keeps its own size (it is sized in % of the outer view box otherwise)
  const inner=s.querySelector(':scope > svg');if(inner){inner.setAttribute('width',vb.width);inner.setAttribute('height',vb.height)}
  s.setAttribute('viewBox',`0 0 ${right.toFixed(1)} ${vb.height.toFixed(1)}`);
  s.style.maxWidth=Math.round(right*(maxScale||2))+'px';
}

/* ---------- sight-singing ---------- */
const SS={mel:null,take:null,sung:false};
function newSing(){
  SS.mel=A.generate(Object.assign(genOpts('sing'),self.__AURAL_SEED__!=null?{seed:self.__AURAL_SEED__}:{}));SS.take=null;SS.sung=false;
  paintInfo();$('ssMark').innerHTML='';$('ssTake').innerHTML='';$('ssStatus').textContent='';
  engrave($('ssScore'),SS.mel.fig,`Melody to sing: ${SS.mel.name}, ${timeStr(SS.mel)}`);
}
function paintInfo(){
  if(SS.mel){const m=SS.mel;$('ssInfo').innerHTML=`<b>${esc(m.name)}</b><span>${timeStr(m)}</span><span>${beatSym(m)} = ${tempoOf(m)}</span><span>${m.bars} bars</span><span>Level ${m.level}</span>`}
  if(DS&&DS.mel&&TAB==='dict')paintFacts();
}
async function sing(){
  stopAll();const mel=SS.mel,{ev,len,tl}=countIn(mel,1);
  const events=ev.slice();
  if(SET.pulse)for(let i=0;i<Math.round(tl.total/tl.beat);i++)events.push({t:len+i*tl.beat,click:true,accent:i%tl.beats===0});
  let recording=false;
  if(SET.rec&&S.rec.supported()){
    try{$('ssStatus').textContent='Starting the microphone…';await ready();await S.rec.start();recording=true}
    catch(e){$('ssStatus').textContent='The microphone isn’t available ('+(e&&e.name==='NotAllowedError'?'permission was refused':'not allowed here')+'). Singing without recording.'}
  }else await ready();
  const h=S.play(events,{});cur=h;paintBusy('ssGo');$('ssGo').querySelector('.au-go-l').textContent='Stop';
  SS.run={h,recording,start:h.t0,len,tl};
  $('ssStatus').textContent=`Count in: ${tl.beats} beats, then sing${SET.pulse?' with the pulse':''}.`;
  await wait(len*1000);if(cur!==h)return;
  $('ssStatus').textContent=recording?'Sing now (recording)…':'Sing now…';
  await wait(tl.total*1000+600);if(SS.run&&SS.run.h===h)finishSing(false);
}
async function finishSing(early){
  const run=SS.run;SS.run=null;if(!run)return;
  if(cur===run.h){cur.stop();cur=null}S.stop();paintBusy(null);$('ssGo').querySelector('.au-go-l').textContent='Count in & sing';
  SS.sung=true;let msg='';
  if(run.recording){
    $('ssStatus').textContent='Saving your take…';
    try{const t=await S.rec.stop();if(t&&t.buffer){SS.take={buffer:t.buffer,offset:Math.max(0,(run.start||0)+run.len-(t.at||0))};paintTake();msg='Take saved. '}else msg='Nothing was recorded. '}
    catch(e){msg='The take couldn’t be saved on this device. '}
  }
  $('ssStatus').textContent=msg+(early?'Stopped. ':'')+'Now press Hear it and check yourself.';
}
async function hear(){
  const mel=SS.mel,{ev,len}=countIn(mel,1);
  $('ssStatus').textContent='The melody (after a bar’s count-in).';
  const done=await playEv(ev.concat(notesOf(mel,{at:len})),{},'ssHear');
  if(done){$('ssStatus').textContent='How did it go? Tick the bars you sang in tune and in time.';paintMark()}
}
function paintTake(){
  if(!SS.take){$('ssTake').innerHTML='';return}
  $('ssTake').innerHTML=`<div class="au-take"><b>Your take</b><button type="button" class="btn small" id="tkMine" data-play>Play my take</button><button type="button" class="btn small" id="tkModel" data-play>Play the melody</button><button type="button" class="btn small" id="tkBoth" data-play>Both together</button></div>`;
  const play=async(id,mine,model)=>{
    if(busy===id){stopAll();return}stopAll();await ready();
    const tl=A.timeline(SS.mel.fig,tempoOf(SS.mel));
    const hs=[];if(mine)hs.push(S.playBuffer(SS.take.buffer,{offset:Math.max(0,SS.take.offset-.25),t:0}));
    if(model)hs.push(S.play(notesOf(SS.mel,{at:mine?.25:0}).map(n=>Object.assign(n,{vel:mine?.45:.72})),{}));
    const all={stop(){hs.forEach(h=>h.stop())},done:Promise.all(hs.map(h=>h.done))};cur=all;paintBusy(id);
    await Promise.race([all.done,wait((tl.total+1.5)*1000)]);if(cur===all){if(mine)all.stop();cur=null;paintBusy(null)}
  };
  $('tkMine').onclick=()=>play('tkMine',true,false);$('tkModel').onclick=()=>play('tkModel',false,true);$('tkBoth').onclick=()=>play('tkBoth',true,true);
}
function paintMark(){
  const mel=SS.mel;if($('ssMark').dataset.seed===String(mel.seed)&&$('ssMark').innerHTML)return;
  $('ssMark').dataset.seed=String(mel.seed);
  $('ssMark').innerHTML=`<div class="au-mark"><p class="au-mark-h">Tick each bar you sang right (pitch and rhythm):</p><div class="au-bars">${Array.from({length:mel.bars},(_,b)=>`<label class="au-bar"><input type="checkbox" data-bar="${b}"><span>Bar ${b+1}</span></label>`).join('')}</div>
<div class="au-mark-f"><b class="au-pct" id="ssPct">0%</b><span class="spacer"></span><button type="button" class="btn primary" id="ssSave">Save score</button></div></div>`;
  const boxes=[...$('ssMark').querySelectorAll('[data-bar]')],pct=()=>Math.round(100*boxes.filter(b=>b.checked).length/boxes.length);
  boxes.forEach(b=>b.addEventListener('change',()=>{const p=pct();$('ssPct').textContent=p+'%';$('ssPct').className='au-pct '+(p>=80?'ok':'')}));
  $('ssSave').onclick=()=>{const p=pct();addHist({m:'sing',pct:p,lv:mel.level,key:mel.name,time:timeStr(mel),bars:mel.bars,rec:!!SS.take});
    boxes.forEach(b=>b.disabled=true);$('ssSave').disabled=true;$('ssSave').textContent='Saved';
    $('ssStatus').textContent=`Saved: ${p}%. Try another with New melody.`;if(self.toast)toast('Saved to your aural history')};
}

/* ---------- the dictation library ---------- */
let LIB=null,libP=null;
function loadLib(){
  if(LIB)return Promise.resolve(LIB);
  if(!libP)libP=fetch('js/aural/library.json').then(r=>{if(!r.ok)throw new Error('library '+r.status);return r.json()}).then(j=>{LIB=j;return j}).catch(e=>{libP=null;throw e});
  return libP;
}
const libItem=id=>LIB&&LIB.items.find(x=>x.id===id);
function tonicOf(e){const t=(e.mode==='minor'?A.MINOR:A.MAJOR)[e.key]||A.MAJOR[0];return{step:t[0],alter:t[1]}}
function libMel(e){
  const r=A.libFigure(e),t=tonicOf(e),first=r.fig.staves[0].bars.flat().find(x=>!x.rest);
  return{src:'lib',entry:e,fig:r.fig,pickup:r.pickup,key:e.key,minor:e.mode==='minor',tonic:{step:t.step,alter:t.alter,oct:first?first.notes[0].oct:4},
    name:keyName(e),time:r.fig.time,bars:r.fig.bars,tempo:e.bpm||96,given:e.given|0,audio:'audio/dictation/'+e.id+'.mp3'};
}
function keyName(e){const t=tonicOf(e);const n=t.step+(t.alter===1?'♯':t.alter===-1?'♭':'');return e.mode==='minor'?n+' minor':e.mode==='modal'?`${M.KEY_NAMES[e.key].split(' /')[0].replace(' major','')} (modal)`:n+' major'}
const srcLine=e=>{const work=e.work||e.title,bits=[e.performer,e.instrument&&e.instrument.toLowerCase()].filter(Boolean);return`${e.composer&&!work.startsWith(e.composer)?e.composer+', ':''}${work}${bits.length?' · '+bits.join(', '):''}`};

/* ---------- dictation (excerpts and practice) ---------- */
const mkState=src=>({src,mel:null,plays:0,ed:null,pad:null,res:null,got:null,read:null,draft:null,exam:null,showSrc:false});
const STATES={lib:mkState('lib'),gen:mkState('gen')};
let DS=STATES.lib;
// keep an answer in progress when switching tabs
function parkDict(){
  const d=DS;stopAll();if(d.exam)stopExam();
  if(d.pad&&d.pad.hasInk())d.draft={k:'write',v:d.pad.strokes.map(s=>s.slice())};
  else if(d.ed)d.draft={k:'tap',v:M.clone(d.ed.fig)};
  clearAnswer(d);
}
async function showDict(src){
  DS=STATES[src];
  $('dsRef').hidden=src==='lib';
  $('dsNew').textContent=src==='lib'?'Next excerpt':'New melody';
  $('dsLibH').hidden=src!=='lib';
  if(src==='lib'){
    try{await loadLib()}catch(e){$('dsStatus').textContent='The excerpt list couldn’t load. Check your connection and try again.';return}
    if(!DS.mel){const at=store.get('aural.libAt');openLib(libItem(at)?at:nextUndone()||LIB.items[0].id,true);return}
  }else if(!DS.mel){newDict();return}
  renderDict();
}
function nextUndone(after){
  const p=libProg(),items=LIB.items;let i=after?items.findIndex(x=>x.id===after):-1;
  for(let k=1;k<=items.length;k++){const x=items[(i+k)%items.length];if(!(p[x.id]&&p[x.id].done))return x.id}
  return null;
}
function openLib(id,quiet){
  const e=libItem(id);if(!e)return;
  if(DS.src==='lib'){stopAll();if(DS.exam)stopExam();clearAnswer(DS)}
  const st=STATES.lib;Object.assign(st,mkState('lib'),{mel:libMel(e)});store.set('aural.libAt',id);
  if(TAB!=='lib'){tab('lib');return}
  DS=st;renderDict();if(!quiet)$('dsPlay').focus({preventScroll:true});
}
function libStep(d,undone){
  if(!LIB)return;const items=LIB.items,i=items.findIndex(x=>x.id===DS.mel.entry.id);
  const id=undone?(nextUndone(DS.mel.entry.id)||items[(i+1)%items.length].id):items[(i+d+items.length)%items.length].id;
  openLib(id);
}
function newDict(){
  const st=STATES.gen;clearAnswer(st);if(st.exam)stopExam();
  Object.assign(st,mkState('gen'),{mel:Object.assign(A.generate(Object.assign(genOpts('dict'),self.__AURAL_SEED__!=null?{seed:self.__AURAL_SEED__+1}:{})),{src:'gen'})});
  if(DS===st)renderDict();
}
function givenFig(mel){
  // the first notes the student is given (none: just the clef, key and time)
  const f=M.clone(mel.fig),n=mel.src==='lib'?mel.given:1;
  const staves=f.staves.map(st=>{let left=n;const bars=[];for(const bar of st.bars){if(left<=0)break;const keep=[];for(const e of bar){if(left<=0)break;keep.push(e);if(!e.rest&&!e.notes[0].tie)left--}bars.push(keep)}
    if(!bars.length)bars.push([]);return{name:st.name,clef:st.clef,bars}});
  const nb=Math.max(...staves.map(s=>s.bars.length));staves.forEach(s=>{while(s.bars.length<nb)s.bars.push([])});
  return M.normalise({id:'augiven',key:f.key,time:f.time,bars:nb,group:f.staves.length>1?'bracket':'none',staves});
}
function renderDict(){
  const d=DS,mel=d.mel;if(!mel)return;
  $('dsRes').innerHTML='';$('dsAns').hidden=!!d.res;$('dsStatus').textContent='';
  paintLibHead();offlineNote();paintFacts();paintPlays();
  const g=givenFig(mel),first=mel.fig.staves[0].bars.flat().find(e=>!e.rest);
  engrave($('dsGiven'),g,`Starting notes: ${mel.name}, ${timeStr(mel)}${g.staves[0].bars.flat().length&&first?', first note '+M.pitchName(first.notes[0]):''}`,{width:mel.given>3?520:300,maxScale:1.9});
  if(d.res)showResult(d.res,d.got,d.ink);else answerArea();
}
function paintLibHead(){
  const el=$('dsLibH');if(DS.src!=='lib'){el.hidden=true;return}
  const e=DS.mel.entry,p=libProg()[e.id],n=LIB.items.length;
  const show=DS.showSrc||DS.res;
  el.hidden=false;
  el.innerHTML=`<div class="au-libnav"><button type="button" class="btn small" id="dsPrev" aria-label="Previous excerpt">‹</button><b>Excerpt ${e.n} of ${n}</b><button type="button" class="btn small" id="dsNext" aria-label="Next excerpt">›</button><span class="au-note">Year ${e.year} · ${esc(e.topic)}</span><span class="spacer"></span>${p&&p.done?`<span class="au-done">Done · best ${p.best|0}% · ${p.att|0} attempt${p.att>1?'s':''}</span>`:''}</div>
<p class="au-src">${show?`<span>${esc(srcLine(e))}</span>`:`<button type="button" class="linkbtn" id="dsShowSrc">Show where it’s from</button> <span class="au-note">(hidden so you don’t recognise it)</span>`}</p>`;
  $('dsPrev').onclick=()=>libStep(-1);$('dsNext').onclick=()=>libStep(1);
  const s=$('dsShowSrc');if(s)s.onclick=()=>{DS.showSrc=true;paintLibHead()};
}
function offlineNote(failed){
  const el=$('dsOffline');if(!el)return;
  el.hidden=!(DS.src==='lib'&&(failed||navigator.onLine===false));
}
function paintFacts(){
  const m=DS.mel;if(!m)return;
  const first=m.fig.staves[0].bars.flat().find(e=>!e.rest),n=first&&first.notes[0],tName=n?n.step+(n.alter===1?'♯':n.alter===-1?'♭':''):'';
  const facts=[['Key',m.name],['Time',timeStr(m)]];
  if(m.src==='lib'){if(m.entry.tempo)facts.push(['Tempo',m.entry.tempo]);facts.push(['Starting notes',m.given?`the first ${m.given>1?m.given+' notes':'note'} (given)`:'none: just the clef, key and time'])}
  else{facts.push(['Tempo',`${beatSym(m)} = ${tempoOf(m)}`]);if(n)facts.push(['Starts on',`${tName} (${A.degName(m.degrees[0])})`])}
  facts.push(['Length',`${LEN_NAME[lenClass(m)]} · ${m.bars} bars${m.pickup?' + upbeat':''} · ${playsOf(m)} playings`]);
  if(m.fig.staves.length>1)facts.push(['Parts',m.fig.staves.length+' (outer voices)']);
  $('dsFacts').innerHTML=facts.map(([a,b])=>`<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('');
}
const maxPlays=()=>SET.play==='free'?Infinity:playsOf(DS&&DS.mel);
function paintPlays(){
  const d=DS,b=$('dsPlay');if(!b||!d.mel)return;
  const left=Math.max(0,maxPlays()-d.plays);
  let l;
  if(d.res)l=d.src==='lib'?'Play the recording':'Play again';
  else if(d.exam)l='Stop the exam';
  else if(SET.play==='exam')l=d.plays?'Exam finished':'Start the exam';
  else if(SET.play==='six')l=left?`Play · ${left} of ${maxPlays()} left`:'No playings left';
  else l=d.plays?'Play again':'Play';
  $('dsPlayL').textContent=l;
  b.disabled=!d.res&&!d.exam&&((SET.play==='exam'&&d.plays>0)||(SET.play==='six'&&left<=0));
  $('dsRef').disabled=!!d.exam;
}
// one playing: the recording (excerpts) or the melody on the piano after a bar's count-in (practice; no count-in in exam mode)
async function playOnce(btn){
  const mel=DS.mel;
  if(mel.src==='lib')return playRec(mel.audio,btn);
  if(SET.play==='exam'&&!DS.res)return playEv(notesOf(mel),{},btn);
  const {ev,len}=countIn(mel,1);return playEv(ev.concat(notesOf(mel,{at:len})),{},btn);
}
async function dictPlay(){
  const d=DS;
  if(d.res){$('dsStatus').textContent=d.src==='lib'?'The recording.':'The melody.';await playOnce('dsPlay');return}
  if(SET.play==='exam'){if(!d.plays)runExam();return}
  if(d.plays>=maxPlays())return;
  d.plays++;paintPlays();
  const n=d.plays;
  $('dsStatus').textContent=`Playing ${n}${SET.play==='six'?' of '+maxPlays():''}${d.src==='gen'?': a bar’s count-in, then the melody':''}.`;
  const ok=await playOnce('dsPlay');
  if(ok&&DS===d&&!d.res)$('dsStatus').textContent=d.plays<maxPlays()?'Write what you remember, then play it again.':'That was the last playing. Finish writing, then Check.';
}
const mmss=s=>Math.floor(s/60)+':'+String(Math.round(s%60)).padStart(2,'0');
async function runExam(){
  const d=DS,run={stop:false};d.exam=run;paintPlays();
  const NP=playsOf(d.mel),PZ=pausesOf(d.mel);
  for(let k=0;k<NP;k++){
    if(run.stop||DS!==d)return;
    d.plays=k+1;$('dsStatus').textContent=`Exam: playing ${k+1} of ${NP}.`;
    await playOnce('dsPlay');if(run.stop)return;paintBusy(null);
    for(let s=PZ[k];s>0;s--){
      if(run.stop)return;
      $('dsStatus').textContent=k<NP-1?`Exam: pause after playing ${k+1} of ${NP}. Playing ${k+2} in ${mmss(s)}.`:`Exam: final writing time, ${mmss(s)} left.`;
      await wait(1000);
    }
  }
  if(run.stop)return;
  d.exam=null;paintPlays();$('dsStatus').textContent='Pens down: that’s the end of the exam time. Check your answer.';
  const c=$('dsCheck');if(c)c.focus({preventScroll:true});
}
function stopExam(){const d=DS;if(d.exam){d.exam.stop=true;d.exam=null}stopAll();paintPlays();$('dsStatus').textContent='Exam stopped. Check your answer, or open the excerpt again for a new attempt.'}
const hasAnswer=d=>{d=d||DS;return!!(d.pad&&d.pad.hasInk())||!!(d.ed&&M.noteCount(d.ed.fig)>M.noteCount(givenOnly(d.mel)))||!!d.draft};
function givenOnly(mel){const b=M.blankOf(mel.fig),g=givenFig(mel);g.staves.forEach((st,s)=>st.bars.forEach((bar,i)=>{if(b.staves[s]&&b.staves[s].bars[i])b.staves[s].bars[i]=M.clone(bar)}));return b}
function clearAnswer(d){d=d||DS;if(d.ed){d.ed.destroy();d.ed=null}if(d.pad){d.pad.destroy();d.pad=null}if(d===DS){const a=$('dsArea');if(a)a.innerHTML='';const f=$('dsFoot');if(f)f.innerHTML=''}}
function answerArea(){
  const d=DS;clearAnswer(d);if(!d.mel||d.res)return;
  const area=$('dsArea'),fig=d.mel.fig;
  $('dsMode').querySelectorAll('[data-in]').forEach(b=>{const on=b.dataset.in===SET.input;b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))});
  const draft=d.draft;d.draft=null;
  if(SET.input==='tap'){
    // the given notes are already there
    d.ed=M.createEditor(area,{fig:draft&&draft.k==='tap'?draft.v:givenOnly(d.mel),mode:'answer'});
    $('dsFoot').innerHTML=`<span class="au-note">The given notes are filled in. Tap the rest in (pick a note value, then tap the stave), then check.</span><span class="spacer"></span><button type="button" class="btn primary" id="dsCheck">Check</button>`;
  }else{
    d.pad=self.MusicPad?MusicPad.create(area,fig,{hint:'a',reserve:420}):null;
    if(d.pad&&draft&&draft.k==='write')d.pad.setStrokes(draft.v);
    $('dsFoot').innerHTML=`<button type="button" class="btn small" id="dsUndo">↶ Undo</button><button type="button" class="btn small" id="dsErase" aria-pressed="false">Eraser</button><button type="button" class="btn small" id="dsClear">Clear</button><span class="au-note">${self.RecallPen?'':'Write with Apple Pencil, a stylus or your finger. '}Write every note, the given ones too.</span><span class="spacer"></span><button type="button" class="btn primary" id="dsCheck">Check</button>`;
    $('dsUndo').onclick=()=>d.pad&&d.pad.undo();$('dsClear').onclick=()=>d.pad&&d.pad.clear();
    $('dsErase').onclick=e=>{const x=e.currentTarget,on=x.getAttribute('aria-pressed')!=='true';x.setAttribute('aria-pressed',String(on));x.classList.toggle('primary',on);x.textContent=on?'Eraser on':'Eraser';d.pad&&d.pad.setEraser&&d.pad.setEraser(on)};
  }
  $('dsCheck').onclick=check;
}
let reading=false;
async function check(){
  const d=DS;if(reading||!d.mel)return;
  const exp=d.mel.fig;let got,ink=null;d.take=null;
  if(SET.input==='tap'){if(!d.ed)return;got=d.ed.fig}
  else{
    if(!d.pad||!d.pad.hasInk()){if(self.toast)toast('Write the melody first');return}
    const b=$('dsCheck');reading=true;b.disabled=true;b.textContent='Reading…';
    let rd;try{rd=await d.pad.readAsync()}catch(e){rd=d.pad.read()}finally{reading=false;if(b.isConnected){b.disabled=false;b.textContent='Check'}}
    if(DS!==d)return;
    got=rd.fig;d.read=rd;
    const am=M.attemptMarks(exp,got);ink=d.pad.snapshot((rd.overlay||[]).map(o=>Object.assign({},o,{status:am[o.s+':'+o.b+':'+o.i]||'extra'})));
    // the writing itself, kept until the result is left, so it can be saved for training the reader
    const L=d.pad.layout;
    d.take={figure:exp,read:got,strokes:d.pad.strokes.map(s=>s.slice()),pen:(d.pad.meta||[]).map(m=>m?m.slice():null),
      layout:{W:L.W,H:L.H,systems:(L.systems||[]).map(sy=>({y:sy.y,x0:sy.x0,x1:sy.x1,prefix:sy.prefix,extra:!!sy.extra,staves:sy.staves,bars:(sy.bars||[]).map(b=>({b:b.b,x0:b.x0,x1:b.x1}))}))}};
  }
  if(d.exam){d.exam.stop=true;d.exam=null}
  stopAll();
  const res=M.match(exp,got);d.res=res;d.got=got;d.ink=ink;
  if(d.take){if(ink)Object.assign(d.take,{pct:res.pct,src:d.src==='lib'?{lib:d.mel.entry.id,n:d.mel.entry.n}:{practice:d.mel.level,key:d.mel.name},created:new Date().toISOString()});else d.take=null}
  d.kept=0;if(d.take&&SET.keepTakes)d.kept=saveTake(d.take);
  if(d.src==='lib'){const e=d.mel.entry;saveLibResult(e.id,res.pct);addHist({m:'lib',pct:res.pct,id:e.id,n:e.n,key:d.mel.name,time:timeStr(d.mel),bars:d.mel.bars,plays:d.plays,play:SET.play,how:SET.input})}
  else addHist({m:'dict',pct:res.pct,lv:d.mel.level,key:d.mel.name,time:timeStr(d.mel),bars:d.mel.bars,plays:d.plays,play:SET.play,how:SET.input});
  clearAnswer(d);$('dsAns').hidden=true;
  showResult(res,got,ink);paintLibHead();
}
function showResult(res,got,ink){
  const d=DS,c=res.counts,w=Math.max(300,($('dsRes').clientWidth||$('auralRoot').clientWidth||700)-14);
  const bits=[c.pitch&&`<span class="fk pitch">${c.pitch} wrong pitch</span>`,c.rhythm&&`<span class="fk rhythm">${c.rhythm} wrong rhythm</span>`,c.wrong&&`<span class="fk pitch">${c.wrong} wrong pitch and rhythm</span>`,c.missing&&`<span class="fk missing">${c.missing} missing</span>`,c.extra&&`<span class="fk extra">${c.extra} extra</span>`].filter(Boolean).join('');
  const note=d.read&&d.read.notes&&d.read.notes.length?`<p class="au-note">${d.read.notes.map(esc).join(' ')}</p>`:'';
  const lib=d.src==='lib';
  $('dsRes').innerHTML=`<div class="au-res"><div class="frec-sum au-sum"><b class="${res.pass?'ok':'bad'}" id="dsPct">${res.pct}%</b> <span>${c.ok} of ${res.n} notes right</span>${bits}</div>
<div class="frec-cmp stack"><figure><figcaption>The melody (your mistakes coloured)</figcaption><div class="frec-vrv" id="dsRight"></div></figure><figure><figcaption>${ink?'Your writing':'Your answer'}</figcaption>${ink||'<div class="frec-vrv" id="dsMine"></div>'}</figure></div>${note}
<p class="au-legend"><span class="fk pitch">wrong pitch</span><span class="fk rhythm">wrong rhythm</span><span class="fk missing">missing</span></p>
${ink&&d.take?(d.kept?`<div class="au-savetake" id="dsTake"><span class="au-note">Your writing is kept on this device to help train the reader. Export it any time from Progress.</span><span class="spacer"></span><button type="button" class="btn small" id="dsDropTake">Don’t keep this one</button></div>`:`<div class="au-savetake" id="dsTake"><span class="au-note">${res.pct<100?'Read wrong? Save your writing so the reader can learn from it.':'Save your writing to help train the reader.'}</span><span class="spacer"></span><button type="button" class="btn${res.pct<100?' primary':''}" id="dsSaveTake">Save this take for training</button></div>`):''}
<div class="au-steps">${lib?'':'<button type="button" class="btn" id="dsHearRight" data-play>Play the melody</button>'}<button type="button" class="btn" id="dsHearMine" data-play>Play what I wrote</button><span class="spacer"></span><button type="button" class="btn" id="dsAgain">Try again</button><button type="button" class="btn primary" id="dsNext2">${lib?'Next excerpt':'Next melody'}</button></div></div>`;
  engrave($('dsRight'),d.mel.fig,'The melody with your mistakes marked',{width:w,marks:res.marks});
  const mine=M.normalise(Object.assign({},got,{id:'aumine'}));
  if(!ink)engrave($('dsMine'),mine,'Your answer',{width:w});
  if(!lib)$('dsHearRight').onclick=()=>toggle('dsHearRight',()=>playEv(notesOf(d.mel),{},'dsHearRight'));
  $('dsHearMine').onclick=()=>toggle('dsHearMine',()=>playEv(notesOf({fig:mine,tempo:tempoOf(d.mel),pickup:d.mel.pickup,src:'lib'}),{},'dsHearMine'));
  $('dsAgain').onclick=()=>{stopAll();if(lib)openLib(d.mel.entry.id);else{Object.assign(d,{plays:0,res:null,got:null,read:null,ink:null});renderDict()}};
  $('dsNext2').onclick=()=>{stopAll();if(lib)libStep(1,true);else newDict();$('dsPlay').focus({preventScroll:true})};
  if($('dsSaveTake'))$('dsSaveTake').onclick=()=>{const n=saveTake(d.take);const b=$('dsSaveTake');
    if(!n){b.textContent='Couldn’t save (storage full)';return}
    b.disabled=true;b.classList.remove('primary');b.textContent='Saved';d.take=null};
  if($('dsDropTake'))$('dsDropTake').onclick=()=>{dropTake(d.take);d.take=null;d.kept=0;const b=$('dsDropTake');b.disabled=true;b.textContent='Not kept'};
  $('dsStatus').textContent=(res.pass?'Well done. ':'')+'Saved to your progress.'+(lib?' Press Play the recording to hear it again.':' Play both versions to hear the difference.');
  paintPlays();
}

/* ---------- saved takes: written dictation answers kept on the device for training the reader ----------
   Each take: the melody (figure), the pad layout, the strokes and what the reader made of them. Exported as one JSON
   file (no names, ids of people, or device details) for the reader's training data. */
const TAKES_KEY='essayRecall2m.aural.takes',TAKES_MAX=40;
const takes=()=>{try{const v=JSON.parse(localStorage.getItem(TAKES_KEY)||'[]');return Array.isArray(v)?v:[]}catch(_){return[]}};
function saveTake(t){
  if(!t)return 0;let all=takes();all.push(JSON.parse(JSON.stringify(t)));all=all.slice(-TAKES_MAX);
  // too big for the browser's storage: drop the oldest until it fits
  while(all.length){try{localStorage.setItem(TAKES_KEY,JSON.stringify(all));return all.length}catch(_){all.shift()}}
  return 0;
}
function dropTake(t){if(!t)return;const all=takes().filter(x=>x.created!==t.created);try{localStorage.setItem(TAKES_KEY,JSON.stringify(all))}catch(_){}}
// Progress: the kept writing, always reachable (export, keep on/off)
function paintTakes(){
  const el=$('auTakes');if(!el)return;const n=takes().length;
  el.innerHTML=`<h2 class="sh">Writing for the reader</h2>
<p class="au-note">When you write an answer with the Pencil, the writing and the melody are kept on this device (the newest ${TAKES_MAX}) so you can send them to improve the reader. No name or device details are kept.</p>
<div class="au-takes"><span><b>${n}</b> ${n===1?'answer':'answers'} kept</span><span class="spacer"></span>
<div class="seg au-seg" role="radiogroup" aria-label="Keep my writing" id="auKeep">${[[true,'Keep my writing'],[false,'Don’t keep it']].map(([v,l])=>`<button type="button" role="radio" data-k="${v}" class="${SET.keepTakes===v?'on':''}" aria-checked="${SET.keepTakes===v}">${l}</button>`).join('')}</div>
<button type="button" class="btn primary" id="auExportTakes"${n?'':' disabled'}>Export${n?` ${n}`:''}</button></div>`;
  $('auKeep').onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;SET.keepTakes=b.dataset.k==='true';saveSet();paintTakes()};
  $('auExportTakes').onclick=()=>exportTakes().then(paintTakes);
}
const pad2=n=>String(n).padStart(2,'0');
function takesFileName(d){d=d||new Date();return `recallhsc-music-takes-${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`}
function exportTakes(){
  const all=takes();if(!all.length)return Promise.resolve('empty');
  const data={format:'recallhsc-music-takes',version:1,created:new Date().toISOString(),
    units:'the writing pad layout units (layout.systems[].staves[].top is each stave\'s top line, staff spaces down the page; layout.systems[].bars[] the bars\' x ranges; systems with extra:true are extra room after the figure, with no bars). figure: the melody that was played (the expected answer); read: what the reader made of the strokes; pct: the mark it gave.',
    takes:all};
  const name=takesFileName(),blob=new Blob([JSON.stringify(data)],{type:'application/json'});
  const done=how=>{if(how!=='cancelled'&&confirm(`Exported ${all.length} take${all.length===1?'':'s'}. Remove them from this device?`)){try{localStorage.removeItem(TAKES_KEY)}catch(_){}paintTakes()}if(self.toast&&how==='downloaded')toast('Saved '+name);return how};
  const download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.rel='noopener';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);return'downloaded'};
  let file=null;try{file=new File([blob],name,{type:'application/json'})}catch(_){}
  if(file&&navigator.canShare&&navigator.share){
    let ok=false;try{ok=navigator.canShare({files:[file]})}catch(_){}
    if(ok)return navigator.share({files:[file],title:name}).then(()=>done('shared'),e=>done(e&&e.name==='AbortError'?'cancelled':download()));
  }
  return Promise.resolve(done(download()));
}

/* ---------- progress ---------- */
let progFilter='all';
async function renderProg(){
  const el=$('au-prog');
  try{await loadLib()}catch(e){el.innerHTML='<p class="lede">The excerpt list couldn’t load. Check your connection and try again.</p>';return}
  const p=libProg(),items=LIB.items,done=x=>p[x.id]&&p[x.id].done,pass=x=>done(x)&&(p[x.id].best|0)>=80;
  const yr=y=>items.filter(x=>x.year===y);
  const frac=(a,b)=>b?Math.round(100*a/b):0;
  const yfact=y=>{const xs=yr(y),dn=xs.filter(done).length;return`<div><dt>Year ${y}</dt><dd>${dn}<small>/${xs.length}</small></dd><span>${xs.filter(pass).length} at 80% or more</span></div>`};
  const topics=LIB.topics.map(t=>{const xs=items.filter(x=>x.topic===t);if(!xs.length)return'';const dn=xs.filter(done).length;
    return`<div class="au-tp"><span class="au-tp-n">${esc(t)}</span><span class="au-tp-y">Year ${xs[0].year}</span><span class="au-tp-bar" aria-hidden="true"><i style="width:${frac(dn,xs.length)}%"></i></span><span class="au-tp-c">${dn}/${xs.length}</span></div>`}).join('');
  const shown=items.filter(x=>progFilter==='all'||(progFilter==='y11'&&x.year===11)||(progFilter==='y12'&&x.year===12)||(progFilter==='todo'&&!done(x)));
  const fmt=t=>t?new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'}):'';
  el.innerHTML=`<dl class="au-hfacts"><div><dt>Excerpts done</dt><dd>${items.filter(done).length}<small>/${items.length}</small></dd><span>${items.filter(pass).length} at 80% or more</span></div>${yfact(11)}${yfact(12)}</dl>
<p class="au-note">Year 11 covers the diatonic topics, Year 12 the chromatic, modulating, modal, bass and outer-voice ones. Progress is kept on this device.</p>
<div id="auTakes"></div>
<h2 class="sh">By topic</h2><div class="au-topics">${topics}</div>
<h2 class="sh">Every excerpt</h2>
<div class="seg au-seg" role="radiogroup" aria-label="Show" id="auProgF">${[['all','All'],['y11','Year 11'],['y12','Year 12'],['todo','Not done']].map(([v,l])=>`<button type="button" role="radio" data-f="${v}" class="${progFilter===v?'on':''}" aria-checked="${progFilter===v}">${l}</button>`).join('')}</div>
<ol class="au-list" id="auList">${shown.map(x=>{const r=p[x.id];return`<li class="${done(x)?'done':''}"><button type="button" class="au-li" data-open="${esc(x.id)}"><span class="au-li-n">${x.n}</span><span class="au-li-t">${done(x)?esc(srcLine(x)):`Excerpt ${x.n}`}<small>${esc(x.topic)} · ${esc(keyName(x))} · ${esc(x.time)}</small></span><span class="au-li-s">${r&&r.done?`<b class="${(r.best|0)>=80?'ok':''}">${r.best|0}%</b><small>${r.att|0}× · ${fmt(r.last)}</small>`:'<small>Not done</small>'}</span></button></li>`}).join('')}</ol>
<div id="auHist"></div>`;
  $('auProgF').onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;progFilter=b.dataset.f;renderProg()};
  $('auList').onclick=e=>{const b=e.target.closest('[data-open]');if(b)openLib(b.dataset.open)};
  paintTakes();renderHist($('auHist'));
}
function renderHist(el){
  const h=hist();
  if(!h.length){el.innerHTML=`<h2 class="sh">Scores</h2><p class="lede">No scores yet. Check a dictation or save a sight-singing score and it appears here.</p>`;return}
  const stat=m=>{const x=h.filter(e=>e.m===m);if(!x.length)return null;const last=x.slice(-10),avg10=Math.round(last.reduce((a,e)=>a+e.pct,0)/last.length);return{n:x.length,avg10,best:Math.max(...x.map(e=>e.pct))}};
  const fact=(n,s)=>s?`<div><dt>${n}</dt><dd>${s.avg10}%</dd><span>last ${Math.min(10,s.n)} · ${s.n} in all · best ${s.best}%</span></div>`:`<div><dt>${n}</dt><dd>–</dd><span>none yet</span></div>`;
  const fmt=t=>{const d=new Date(t);return d.toLocaleDateString(undefined,{day:'numeric',month:'short'})+' '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})};
  const NAME={lib:'Excerpt',dict:'Practice dictation',sing:'Sight-singing'};
  const recent=h.slice(-40);
  el.innerHTML=`<h2 class="sh">Scores</h2><dl class="au-hfacts">${fact('Excerpts',stat('lib'))}${fact('Practice dictation',stat('dict'))}${fact('Sight-singing',stat('sing'))}</dl>
<div class="au-spark" aria-hidden="true">${recent.map(e=>`<i class="${e.m} ${e.pct>=80?'pass':''}" style="height:${Math.max(4,e.pct)}%"></i>`).join('')}</div>
<p class="au-note">Your last ${recent.length} scores, oldest first.</p>
<table class="au-htable"><thead><tr><th scope="col">When</th><th scope="col">Practice</th><th scope="col">Playback</th><th scope="col">Melody</th><th scope="col">Score</th></tr></thead>
<tbody>${h.slice(-60).reverse().map(e=>`<tr><td>${esc(fmt(e.at))}</td><td>${NAME[e.m]}${e.m==='lib'?' '+(e.n|0):e.lv?` <small>(level ${e.lv|0})</small>`:''}</td><td>${e.m==='sing'?'–':esc(PLAY_NAMES[e.play]||'')+(e.plays?` <small>(${e.plays|0} heard)</small>`:'')}</td><td>${esc(String(e.key||''))} · ${esc(String(e.time||''))}</td><td class="${e.pct>=80?'ok':''}">${e.pct|0}%</td></tr>`).join('')}</tbody></table>
<p><button type="button" class="btn small danger" id="auHistClear">Clear scores</button></p>`;
  $('auHistClear').onclick=e=>{const b=e.currentTarget;if(b.dataset.sure){store.set('aural.hist',[]);renderHist(el);return}b.dataset.sure='1';b.textContent='Tap again to clear every score (excerpt progress is kept)';setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.textContent='Clear scores'}},4000)};
}

/* ---------- the view ---------- */
function view(v){
  if(v==='aural'){if(!built)build();else if(TAB==='prog')renderProg();return}
  if(built){stopAll();if(DS.exam)stopExam();if(SS.run)finishSing(true)}
}
self.Aural={exportTakes,takes,view,get state(){return{SS,DS,SET,TAB,STATES,LIB}},newSing,newDict,tab,check,openLib,EXAM};
})();
