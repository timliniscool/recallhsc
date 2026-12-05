/* RecallHSC Music · Aural: sight-singing and melodic dictation practice (the "Aural" page, #aural).
   Melodies come from js/aural/melody.js (original, generated on the device), sound from js/aural/sound.js (sampled grand
   piano), engraving from js/music/vrv.js (Verovio), answers from the tap editor (js/music/editor.js) or the writing pad
   (js/music/pad.js + recog.js/symnet.js, reading the handwriting guided by the known answer), marking from
   js/music/match.js. Settings and the score history are kept in localStorage (aural.set, aural.hist); a recorded take
   lives in memory only and is never uploaded.

   Sight-singing: see the melody → hear the tonic triad and the starting note → a bar's count-in (and, if wanted, the
   pulse) while singing, optionally recorded → "Hear it" plays the melody → tick the bars that were right; a take can be
   played back alone or together with the model.
   Dictation: given key, time, tempo, length and the first note on a stave → play the melody a set number of times
   (count-in each time) → write it with Apple Pencil or tap it in → Check marks it note by note against the melody and
   shows the differences; both versions can be played; the score goes into the history.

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

/* ---------- settings ---------- */
const DEF={level:2,clef:'treble',keyMax:'auto',modes:'both',tempo:'auto',hearings:4,tone:'piano',pulse:false,rec:false,input:null};
function loadSet(){
  const s=Object.assign({},DEF,store.get('aural.set')||{});
  s.level=Math.max(1,Math.min(5,s.level|0||2));
  if(!A.WINDOW[s.clef])s.clef='treble';
  if(s.keyMax!=='auto'){s.keyMax=Math.max(0,Math.min(5,s.keyMax|0))}
  if(!['both','major','minor'].includes(s.modes))s.modes='both';
  if(s.tempo!=='auto'){s.tempo=Math.max(40,Math.min(160,s.tempo|0||80))}
  s.hearings=Math.max(0,Math.min(9,s.hearings|0));
  if(!['piano','voice'].includes(s.tone))s.tone='piano';
  s.pulse=!!s.pulse;s.rec=!!s.rec;
  if(s.input!=='write'&&s.input!=='tap')s.input=(self.RecallPen||navigator.maxTouchPoints>1)?'write':'tap';
  return s;
}
let SET=loadSet();
const saveSet=()=>store.set('aural.set',SET);
const genOpts=mode=>({level:SET.level,mode,clef:SET.clef,keyMax:SET.keyMax,modes:SET.modes,tempo:SET.tempo});

/* ---------- history ---------- */
const hist=()=>{const h=store.get('aural.hist');return Array.isArray(h)?h.filter(x=>x&&typeof x.pct==='number'&&(x.m==='sing'||x.m==='dict')):[]};
function addHist(e){const h=hist();h.push(Object.assign({at:Date.now()},e));store.set('aural.hist',h.slice(-300))}

/* ---------- sound helpers ---------- */
let cur=null;               // the sequence playing now
let busy=null;              // which button started it
async function ready(){
  S.unlock();
  if(S.status()==='ready')return;
  const st=$(TAB==='dict'?'dsStatus':'ssStatus');
  if(S.status()!=='failed'&&st&&!MOCK)st.textContent='Loading the piano (about 0.6 MB, once)…';
  const ok=await Promise.race([S.load(),sleep(9000).then(()=>false)]);
  if(st&&!MOCK)st.textContent=ok?'':'The piano isn’t ready yet: a simple tone plays for now.';
}
function stopAll(){if(cur){cur.stop();cur=null}S.stop();paintBusy(null)}
async function playEv(events,o,btn){
  stopAll();await ready();
  const h=S.play(events,o);cur=h;paintBusy(btn);
  await h.done;
  const still=cur===h;if(still){cur=null;paintBusy(null)}
  return still;
}
function paintBusy(btn){
  busy=btn||null;
  document.querySelectorAll('#viewAural [data-play]').forEach(b=>{const on=b.id===busy;b.classList.toggle('playing',on);b.setAttribute('aria-pressed',String(on))});
}
const notesOf=(mel,o)=>{o=o||{};const tl=A.timeline(mel.fig,o.tempo||tempoOf(mel));return tl.notes.map(n=>({t:n.t+(o.at||0),d:Math.max(.12,n.d*.94),midi:n.midi,vel:.72}))};
const tempoOf=mel=>SET.tempo==='auto'?mel.tempo:SET.tempo;
function countIn(mel,bars){
  const tl=A.timeline(mel.fig,tempoOf(mel)),ev=[];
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
  const first=mel.fig.staves[0].bars[0].find(e=>!e.rest);
  if(first)ev.push({t:x,d:1.5,midi:M.midi(first.notes[0]),vel:.75});
  return ev;
}

/* ---------- the page ---------- */
let built=false,TAB=store.get('aural.tab');if(!['sing','dict','hist'].includes(TAB))TAB='sing';
const KEYS=[['auto','By level'],[0,'C major / A minor'],[1,'Up to 1 ♯ or ♭'],[2,'Up to 2'],[3,'Up to 3'],[4,'Up to 4'],[5,'Up to 5']];
const TEMPI=[['auto','By level'],[50,50],[60,60],[66,66],[72,72],[80,80],[88,88],[96,96],[104,104],[112,112],[120,120]];
const HEAR=[[2,'2'],[3,'3'],[4,'4'],[5,'5'],[6,'6'],[0,'Unlimited']];
const seg=(k,opts)=>`<div class="seg au-seg" role="radiogroup" data-set="${k}">${opts.map(([v,l])=>`<button type="button" role="radio" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
const sel=(k,opts,label)=>`<select data-set="${k}" aria-label="${esc(label)}">${opts.map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('')}</select>`;
function build(){
  const root=$('auralRoot');if(!root)return;built=true;
  root.innerHTML=`
<header class="page-h"><h1 id="auralTitle">Aural</h1><p class="page-sub">Sight-singing and melodic dictation. Every melody is new, made up on this device.</p></header>
<div class="ptabs" role="tablist" id="auTabs" aria-label="Aural practice">
<button type="button" class="ptab" role="tab" id="autab-sing" data-tab="sing" aria-controls="au-sing">Sight-singing</button><button type="button" class="ptab" role="tab" id="autab-dict" data-tab="dict" aria-controls="au-dict">Dictation</button><button type="button" class="ptab" role="tab" id="autab-hist" data-tab="hist" aria-controls="au-hist">History</button>
</div>
<details class="au-set" id="auSet"><summary><span class="au-set-t">Settings</span><span class="au-set-sum" id="auSetSum"></span></summary>
<div class="au-set-b">
<div class="au-row"><span class="au-l">Level</span>${seg('level',[[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5']])}<p class="au-blurb" id="auBlurb"></p></div>
<div class="au-row"><span class="au-l">Clef</span>${seg('clef',[['treble','Treble'],['bass','Bass'],['alto','Alto']])}</div>
<div class="au-row"><span class="au-l">Keys</span>${sel('keyMax',KEYS,'Key range')}${seg('modes',[['both','Major & minor'],['major','Major'],['minor','Minor']])}</div>
<div class="au-row"><span class="au-l">Tempo</span>${sel('tempo',TEMPI,'Tempo (beats a minute)')}<span class="au-l">Dictation hearings</span>${sel('hearings',HEAR,'Number of hearings in dictation')}</div>
<div class="au-row"><span class="au-l">Starting note &amp; chord</span>${seg('tone',[['piano','Piano'],['voice','Voice-like']])}</div>
</div></details>

<section class="au-panel" role="tabpanel" id="au-sing" aria-labelledby="autab-sing">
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

<section class="au-panel" role="tabpanel" id="au-dict" aria-labelledby="autab-dict" hidden>
<div class="au-given">
<div class="au-card au-given-s"><div class="au-score" id="dsGiven"></div></div>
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

<section class="au-panel" role="tabpanel" id="au-hist" aria-labelledby="autab-hist" hidden></section>

<p class="au-credit">Piano: <a href="https://archive.org/details/SalamanderGrandPianoV3" target="_blank" rel="noopener">Salamander Grand Piano</a> by Alexander Holm (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>; shortened, mono), played with smplr (MIT). Melodies are generated on this device; nothing you sing or write is uploaded.</p>`;
  // tabs
  $('auTabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)tab(b.dataset.tab)});
  $('auTabs').addEventListener('keydown',e=>{const t=['sing','dict','hist'],i=t.indexOf(TAB),j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:2}[e.key];if(j==null)return;e.preventDefault();tab(t[(j+3)%3],true)});
  // settings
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
  // dictation
  $('dsRef').onclick=()=>toggle('dsRef',()=>playEv(keyEvents(DS.mel),{voice:SET.tone==='voice'},'dsRef'));
  $('dsPlay').onclick=()=>toggle('dsPlay',dictPlay);
  $('dsNew').onclick=()=>{stopAll();newDict()};
  $('dsMode').addEventListener('click',e=>{const b=e.target.closest('[data-in]');if(!b||b.dataset.in===SET.input)return;SET.input=b.dataset.in;saveSet();answerArea()});
  paintSet();
  newSing();newDict();
  tab(TAB);
}
// a second tap on a playing button stops it
function toggle(id,fn){if(busy===id){stopAll();return}fn()}
function tab(t,focus){
  TAB=t;store.set('aural.tab',t);
  document.querySelectorAll('#auTabs [data-tab]').forEach(b=>{const on=b.dataset.tab===t;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;if(on&&focus)b.focus()});
  for(const k of ['sing','dict','hist'])$('au-'+k).hidden=k!==t;
  $('auSet').hidden=t==='hist';
  if(t==='hist')renderHist();
  if(t!=='hist'&&self.MusicVrv)MusicVrv.warm();
  // the writing pad measures its width when made: make it once the dictation tab is visible
  if(t==='dict'&&DS.mel&&!DS.ed&&!DS.pad&&!DS.res)answerArea();
}
function setOpt(k,v){
  if(['level','hearings'].includes(k))v=+v;
  if((k==='keyMax'||k==='tempo')&&v!=='auto')v=+v;
  if(SET[k]===v)return;
  SET[k]=v;saveSet();paintSet();
  if(k==='tempo'){paintInfo();return}
  if(k==='tone')return;
  if(k==='hearings'){paintPlays();return}
  // a new melody with the new settings (a dictation answer in progress is kept until "New melody")
  stopAll();newSing();
  if(!DS.plays&&!hasAnswer())newDict();else $('dsStatus').textContent='New settings apply from the next melody.';
}
function paintSet(){
  document.querySelectorAll('.au-set [data-set]').forEach(el=>{
    const k=el.dataset.set;
    if(el.tagName==='SELECT')el.value=String(SET[k]);
    else el.querySelectorAll('[data-v]').forEach(b=>{const on=b.dataset.v===String(SET[k]);b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))});
  });
  $('auBlurb').textContent=A.LEVELS[SET.level].blurb;
  const tmp=SET.tempo==='auto'?'tempo by level':'♩ = '+SET.tempo;
  $('auSetSum').textContent=`Level ${SET.level} · ${SET.clef[0].toUpperCase()+SET.clef.slice(1)} clef · ${tmp} · ${SET.hearings?SET.hearings+' hearings':'unlimited hearings'}`;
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
  if(DS.mel)paintFacts();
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
  // after the count-in: "sing now", then wait for the end of the melody (plus a moment)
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

/* ---------- dictation ---------- */
const DS={mel:null,plays:0,ed:null,pad:null,res:null,got:null,read:null};
function newDict(){
  clearAnswer();DS.mel=A.generate(Object.assign(genOpts('dict'),self.__AURAL_SEED__!=null?{seed:self.__AURAL_SEED__+1}:{}));DS.plays=0;DS.res=null;
  $('dsRes').innerHTML='';$('dsAns').hidden=false;$('dsStatus').textContent='';
  paintFacts();paintPlays();
  // the given information on a stave: clef, key, time and the first note
  const f=M.clone(DS.mel.fig);const first=f.staves[0].bars[0][0];
  const given=M.normalise({id:'augiven',key:f.key,time:f.time,bars:1,group:'none',staves:[{name:'',clef:f.staves[0].clef,bars:[[first]]}]});
  engrave($('dsGiven'),given,`Given: ${DS.mel.name}, ${timeStr(DS.mel)}, first note ${M.pitchName(first.notes[0])}`,{width:300,maxScale:1.9});
  if(TAB==='dict')answerArea();
}
function paintFacts(){
  const m=DS.mel,first=m.fig.staves[0].bars[0][0].notes[0],tName=first.step+(first.alter===1?'♯':first.alter===-1?'♭':'');
  $('dsFacts').innerHTML=[['Key',m.name],['Time',timeStr(m)],['Tempo',`${beatSym(m)} = ${tempoOf(m)}`],['Starts on',`${tName} (${A.degName(m.degrees[0])})`],['Length',m.bars+' bars']]
    .map(([a,b])=>`<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('');
}
const leftPlays=()=>SET.hearings?Math.max(0,SET.hearings-DS.plays):Infinity;
function paintPlays(){
  const l=leftPlays(),b=$('dsPlay');
  $('dsPlayL').textContent=DS.res?'Play again':SET.hearings?(l?`Play · ${l} of ${SET.hearings} left`:'No hearings left'):`Play${DS.plays?' again':''}`;
  b.disabled=!DS.res&&l<=0;
}
async function dictPlay(){
  if(!DS.res&&leftPlays()<=0)return;
  const mel=DS.mel,{ev,len}=countIn(mel,1);
  if(!DS.res){DS.plays++;paintPlays()}
  const n=DS.plays;
  $('dsStatus').textContent=DS.res?'The melody.':`Hearing ${n}${SET.hearings?' of '+SET.hearings:''}: a bar’s count-in, then the melody.`;
  const done=await playEv(ev.concat(notesOf(mel,{at:len})),{},'dsPlay');
  if(done&&!DS.res)$('dsStatus').textContent=leftPlays()>0?`Write what you remember, then play it again.`:'That was the last hearing. Finish writing, then Check.';
}
const hasAnswer=()=>!!(DS.pad&&DS.pad.hasInk())||!!(DS.ed&&!M.isEmpty(DS.ed.fig)&&M.noteCount(DS.ed.fig)>1);
function clearAnswer(){if(DS.ed){DS.ed.destroy();DS.ed=null}if(DS.pad){DS.pad.destroy();DS.pad=null}const a=$('dsArea');if(a)a.innerHTML='';const f=$('dsFoot');if(f)f.innerHTML=''}
function answerArea(){
  clearAnswer();if(!DS.mel||DS.res)return;
  const area=$('dsArea'),fig=DS.mel.fig;
  $('dsMode').querySelectorAll('[data-in]').forEach(b=>{const on=b.dataset.in===SET.input;b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))});
  if(SET.input==='tap'){
    // the first note is given: it's already there
    const blank=M.blankOf(fig);blank.staves[0].bars[0]=[M.clone(fig.staves[0].bars[0][0])];
    DS.ed=M.createEditor(area,{fig:blank,mode:'answer'});
    $('dsFoot').innerHTML=`<span class="au-note">The first note is given. Tap the rest in (pick a note value, then tap the stave), then check.</span><span class="spacer"></span><button type="button" class="btn primary" id="dsCheck">Check</button>`;
  }else{
    DS.pad=self.MusicPad?MusicPad.create(area,fig,{hint:'a',reserve:420}):null;
    $('dsFoot').innerHTML=`<button type="button" class="btn small" id="dsUndo">↶ Undo</button><button type="button" class="btn small" id="dsErase" aria-pressed="false">Eraser</button><button type="button" class="btn small" id="dsClear">Clear</button><span class="au-note">${self.RecallPen?'':'Write with Apple Pencil, a stylus or your finger. '}Write every note, the first one too.</span><span class="spacer"></span><button type="button" class="btn primary" id="dsCheck">Check</button>`;
    $('dsUndo').onclick=()=>DS.pad&&DS.pad.undo();$('dsClear').onclick=()=>DS.pad&&DS.pad.clear();
    $('dsErase').onclick=e=>{const x=e.currentTarget,on=x.getAttribute('aria-pressed')!=='true';x.setAttribute('aria-pressed',String(on));x.classList.toggle('primary',on);x.textContent=on?'Eraser on':'Eraser';DS.pad&&DS.pad.setEraser&&DS.pad.setEraser(on)};
  }
  $('dsCheck').onclick=check;
}
let reading=false;
async function check(){
  if(reading||!DS.mel)return;
  const exp=DS.mel.fig;let got,ink=null;
  if(SET.input==='tap'){if(!DS.ed)return;got=DS.ed.fig}
  else{
    if(!DS.pad||!DS.pad.hasInk()){if(self.toast)toast('Write the melody first');return}
    const b=$('dsCheck');reading=true;b.disabled=true;b.textContent='Reading…';
    let rd;try{rd=await DS.pad.readAsync()}catch(e){rd=DS.pad.read()}finally{reading=false;if(b.isConnected){b.disabled=false;b.textContent='Check'}}
    got=rd.fig;DS.read=rd;
    const am=M.attemptMarks(exp,got);ink=DS.pad.snapshot((rd.overlay||[]).map(o=>Object.assign({},o,{status:am[o.s+':'+o.b+':'+o.i]||'extra'})));
  }
  stopAll();
  const res=M.match(exp,got);DS.res=res;DS.got=got;
  addHist({m:'dict',pct:res.pct,lv:DS.mel.level,key:DS.mel.name,time:timeStr(DS.mel),bars:DS.mel.bars,plays:DS.plays,how:SET.input});
  showResult(res,got,ink);
}
function showResult(res,got,ink){
  const c=res.counts,w=Math.max(300,($('dsRes').clientWidth||$('auralRoot').clientWidth||700)-14);
  const bits=[c.pitch&&`<span class="fk pitch">${c.pitch} wrong pitch</span>`,c.rhythm&&`<span class="fk rhythm">${c.rhythm} wrong rhythm</span>`,c.wrong&&`<span class="fk pitch">${c.wrong} wrong pitch and rhythm</span>`,c.missing&&`<span class="fk missing">${c.missing} missing</span>`,c.extra&&`<span class="fk extra">${c.extra} extra</span>`].filter(Boolean).join('');
  const note=DS.read&&DS.read.notes&&DS.read.notes.length?`<p class="au-note">${DS.read.notes.map(esc).join(' ')}</p>`:'';
  clearAnswer();$('dsAns').hidden=true;
  $('dsRes').innerHTML=`<div class="au-res"><div class="frec-sum au-sum"><b class="${res.pass?'ok':'bad'}" id="dsPct">${res.pct}%</b> <span>${c.ok} of ${res.n} notes right</span>${bits}</div>
<div class="frec-cmp stack"><figure><figcaption>The melody (your mistakes coloured)</figcaption><div class="frec-vrv" id="dsRight"></div></figure><figure><figcaption>${ink?'Your writing':'Your answer'}</figcaption>${ink||'<div class="frec-vrv" id="dsMine"></div>'}</figure></div>${note}
<p class="au-legend"><span class="fk pitch">wrong pitch</span><span class="fk rhythm">wrong rhythm</span><span class="fk missing">missing</span></p>
<div class="au-steps"><button type="button" class="btn" id="dsHearRight" data-play>Play the melody</button><button type="button" class="btn" id="dsHearMine" data-play>Play what I wrote</button><span class="spacer"></span><button type="button" class="btn primary" id="dsNext">Next melody</button></div></div>`;
  engrave($('dsRight'),DS.mel.fig,'The melody with your mistakes marked',{width:w,marks:res.marks});
  if(!ink)engrave($('dsMine'),M.normalise(Object.assign({},got,{id:'aumine'})),'Your answer',{width:w});
  $('dsHearRight').onclick=()=>toggle('dsHearRight',()=>playEv(notesOf(DS.mel),{},'dsHearRight'));
  $('dsHearMine').onclick=()=>toggle('dsHearMine',()=>playEv(notesOf({fig:M.normalise(Object.assign({},got,{id:'aumine'})),tempo:tempoOf(DS.mel)},{tempo:tempoOf(DS.mel)}),{},'dsHearMine'));
  $('dsNext').onclick=()=>{stopAll();newDict();$('dsPlay').focus({preventScroll:true})};
  $('dsStatus').textContent=res.pass?'Well done. Saved to your history.':'Saved to your history. Play both versions to hear the difference.';
  paintPlays();
}

/* ---------- history ---------- */
function renderHist(){
  const h=hist(),el=$('au-hist');
  if(!h.length){el.innerHTML=`<p class="lede">No scores yet. Check a dictation or save a sight-singing score and it appears here.</p>`;return}
  const stat=m=>{const x=h.filter(e=>e.m===m);if(!x.length)return null;const avg=Math.round(x.reduce((a,e)=>a+e.pct,0)/x.length),last=x.slice(-10),avg10=Math.round(last.reduce((a,e)=>a+e.pct,0)/last.length);return{n:x.length,avg,avg10,best:Math.max(...x.map(e=>e.pct))}};
  const s1=stat('sing'),s2=stat('dict');
  const fact=(n,s)=>s?`<div><dt>${n}</dt><dd>${s.avg10}%</dd><span>last ${Math.min(10,s.n)} · ${s.n} in all · best ${s.best}%</span></div>`:`<div><dt>${n}</dt><dd>–</dd><span>none yet</span></div>`;
  const fmt=t=>{const d=new Date(t);return d.toLocaleDateString(undefined,{day:'numeric',month:'short'})+' '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})};
  const recent=h.slice(-40);
  el.innerHTML=`<dl class="au-hfacts">${fact('Sight-singing',s1)}${fact('Dictation',s2)}</dl>
<div class="au-spark" aria-hidden="true">${recent.map(e=>`<i class="${e.m} ${e.pct>=80?'pass':''}" style="height:${Math.max(4,e.pct)}%"></i>`).join('')}</div>
<p class="au-note">Your last ${recent.length} scores, oldest first: sight-singing in blue, dictation in violet.</p>
<table class="au-htable"><thead><tr><th scope="col">When</th><th scope="col">Practice</th><th scope="col">Level</th><th scope="col">Melody</th><th scope="col">Score</th></tr></thead>
<tbody>${h.slice(-60).reverse().map(e=>`<tr><td>${esc(fmt(e.at))}</td><td>${e.m==='sing'?'Sight-singing':'Dictation'}${e.m==='dict'&&e.plays?` <small>(${e.plays} hearing${e.plays>1?'s':''})</small>`:''}</td><td>${e.lv|0}</td><td>${esc(String(e.key||''))} · ${esc(String(e.time||''))}</td><td class="${e.pct>=80?'ok':''}">${e.pct|0}%</td></tr>`).join('')}</tbody></table>
<p><button type="button" class="btn small danger" id="auHistClear">Clear history</button></p>`;
  $('auHistClear').onclick=e=>{const b=e.currentTarget;if(b.dataset.sure){store.set('aural.hist',[]);renderHist();return}b.dataset.sure='1';b.textContent='Tap again to clear every score';setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.textContent='Clear history'}},4000)};
}

/* ---------- the view ---------- */
function view(v){
  if(v==='aural'){if(!built)build();else if(TAB==='hist')renderHist();return}
  if(built){stopAll();if(SS.run)finishSing(true)}
}
self.Aural={view,get state(){return{SS,DS,SET,TAB}},newSing,newDict,tab,check};
})();
