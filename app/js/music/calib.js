/* RecallHSC Music · "Train the reader on my writing": collects labelled samples of one student's handwriting so the
   symbol classifier (js/music/symnet.js) can be fine-tuned to it offline (scripts/adapt.py in the training repo).

   The student writes each symbol their figures need a few times, one per box on an app-drawn stave (the label comes
   from the prompt), then writes their own figures on the usual writing pad. Ink is kept in staff-space units: for a
   symbol, x = 0 at the left edge of its box and y = 0 on the top stave line (y = 4 on the bottom line); a figure keeps
   the pad's own layout units (the same as recognition uses) together with the figure and the layout.
   Nothing is uploaded and nothing in the app's data changes: a draft is kept in this browser until it is saved, and
   "Save" hands one JSON file to the iPad share sheet (Save to Files / OneDrive …) or, where sharing files isn't
   supported, downloads it. About 10–15 minutes of writing.

   Pure parts (plan, assignToBoxes, buildExport, fileName) work in Node for the tests (module.exports). */
(function(){
'use strict';
const REPS=4;                       // boxes (samples) per symbol
const BOXW=6,X0=0.6;                // box width and left margin of the symbol stave (staff spaces)
const DRAFT_KEY='recallhsc.musicCalib.v1';

// [class, what to write]. Class names are the classifier's (labels.json).
const CORE=[
  ['quarter_note','a crotchet: filled notehead with a stem'],
  ['half_note','a minim: hollow notehead with a stem'],
  ['eighth_note','a quaver: filled notehead, stem and one flag'],
  ['sixteenth_note','a semiquaver: notehead, stem and two flags'],
  ['whole_note','a semibreve (no stem)'],
  ['notehead_filled','a filled notehead on its own (no stem)'],
  ['notehead_hollow','a hollow notehead on its own (no stem)'],
  ['stem','a stem on its own (a short upright line)'],
  ['dot','a dot'],
  ['sharp','a sharp ♯'],['flat','a flat ♭'],['natural','a natural ♮'],
  ['rest_quarter','a crotchet rest'],['rest_eighth','a quaver rest'],['rest_whole_half','a minim or semibreve rest (a small block)'],
  ['tie_slur','a slur or tie (a curve)'],
  ['beam_2','two parallel beams (as between semiquavers), on their own'],
  ['barline','a barline'],
  ['treble_clef','a treble clef'],
  ['digit_3','the number 3 (as in a triplet or 3/4)'],['digit_4','the number 4'],
  ['text','“Fig. 1” (any figure number)'],
];
// the student's quotations also use these (string tremolo, grace notes, harmonics, tuplets, 8va, fermata, trill)
const EXTRA=[
  ['tremolo_3','three tremolo slashes (on their own, no note)'],
  ['grace_slash','a small grace note with a slash through its stem'],
  ['notehead_diamond','a diamond (harmonic) notehead'],
  ['tuplet_bracket','a triplet bracket with the 3 in it'],
  ['ottava','8va'],
  ['fermata','a pause (fermata)'],
  ['trill','tr (trill)'],
  ['cresc_hairpin','a crescendo hairpin <'],['dim_hairpin','a diminuendo hairpin >'],
  ['accent','an accent >'],
];
const DYN_CLASS={ppp:'dyn_ppp',pp:'dyn_pp',p:'dyn_p',mp:'dyn_mp',mf:'dyn_mf',f:'dyn_f',ff:'dyn_ff',fff:'dyn_fff',sf:'dyn_sf',sfz:'dyn_sfz',fp:'dyn_fp'};
const ART_CLASS={accent:['accent','an accent >'],tenuto:['tenuto','a tenuto line'],marcato:['marcato','a marcato ^']};
const CLEF_CLASS={bass:['bass_clef','a bass clef'],alto:['alto_clef','an alto/tenor (C) clef'],tenor:['alto_clef','an alto/tenor (C) clef'],treble8vb:['treble_clef','a treble clef']};

/* the prompts for these figures: the core set, what the figures use (clefs, time-signature digits, dynamics,
   articulations, rests), then the extras. No duplicates. */
function plan(figs){
  const out=[],seen=new Set();
  const add=(c,t)=>{if(!seen.has(c)){seen.add(c);out.push({label:c,text:t})}};
  for(const[c,t]of CORE)add(c,t);
  const list=Array.isArray(figs)?figs:Object.values(figs||{});
  for(const f of list){
    if(!f||!Array.isArray(f.staves))continue;
    for(const s of f.staves){
      if(CLEF_CLASS[s.clef])add(...CLEF_CLASS[s.clef]);
      for(const bar of s.bars||[])for(const e of bar||[]){
        if(e.rest&&(e.dur==='16'||e.dur==='32'))add('rest_sixteenth','a semiquaver rest');
        if(e.dyn&&DYN_CLASS[e.dyn])add(DYN_CLASS[e.dyn],e.dyn+' (dynamic)');
        if(e.art&&ART_CLASS[e.art])add(...ART_CLASS[e.art]);
        if(e.notes)for(const n of e.notes)if(Math.abs(n.alter)===2)add(n.alter>0?'double_sharp':'double_flat',n.alter>0?'a double sharp':'a double flat');
      }
    }
    for(const d of String((f.time||[])[0]||'')+String((f.time||[])[1]||''))add('digit_'+d,'the number '+d);
  }
  for(const d of ['p','mp','mf','f'])add(DYN_CLASS[d],d+' (dynamic)');
  for(const[c,t]of EXTRA)add(c,t);
  return out;
}

// strokes ([[x,y],…] in staff spaces from the stave's left edge, y = 0 on the top line) -> one stroke list per box,
// by where each stroke's ink centre falls; each box's strokes are shifted so x = 0 is the box's left edge
function assignToBoxes(strokes,nBoxes,boxW,x0){
  x0=x0||0;const boxes=Array.from({length:nBoxes},()=>[]);
  for(const s of strokes){
    if(!s||!s.length)continue;
    let cx=0;for(const p of s)cx+=p[0];cx/=s.length;
    const k=Math.floor((cx-x0)/boxW);if(k<0||k>=nBoxes)continue;
    boxes[k].push(s.map(p=>[+(p[0]-x0-k*boxW).toFixed(3),+p[1].toFixed(3)]));
  }
  return boxes;
}

const pad2=n=>String(n).padStart(2,'0');
function fileName(d){d=d||new Date();return `recallhsc-music-samples-${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`}

// the exported file (no names, ids of people, or device details)
// state: {prompts:[{label,text}], rows:{promptIndex: strokes}, figures:[…]}
function samplesOf(state){
  const out=[];
  for(const[k,strokes]of Object.entries(state.rows||{})){
    const p=(state.prompts||[])[+k];if(!p||!strokes||!strokes.length)continue;
    const bw=(state.boxW||{})[k]||BOXW;   // the boxes widen to fill wide screens (at least BOXW)
    assignToBoxes(strokes,REPS,bw,X0).forEach((b,rep)=>{if(b.length)out.push({label:p.label,prompt:+k,rep,boxW:+bw.toFixed(3),strokes:b})});
  }
  return out;
}
function buildExport(state,d){
  d=d||new Date();
  return{format:'recallhsc-music-samples',version:1,created:d.toISOString(),reps:REPS,
    units:'staff spaces. samples: x = 0 at the left edge of the box (boxW wide), y = 0 on the top stave line, y = 4 on the bottom line. figures and dense bars: the writing pad layout units (layout.systems[].staves[].top is each stave\'s top line; layout.systems[].bars[] the bars\' x ranges; systems with extra:true are extra room the pad adds after the figure, with no bars); dense-bar elements give y from the top line and onset in crotchet beats from the bar line.',
    samples:samplesOf(state),
    figures:(state.figures||[]).filter(f=>f.strokes&&f.strokes.length).map(f=>({id:f.id,label:f.label||'',figure:f.figure,layout:f.layout,strokes:f.strokes})),
    // dense bars: the passage's MusicXML and element list (labels with bar, onset and stave height) with the writing
    dense:Object.values(state.dense||{}).filter(d=>d.strokes&&d.strokes.length).map(d=>{const P=DENSE.find(x=>x.id===d.passage),q=densePassage(P);
      return{passage:d.passage,title:P.title,take:d.take,musicxml:q.xml,elements:q.elements,layout:d.layout,strokes:d.strokes}})};
}

/* ---------- dense bars: original two-bar passages, written twice (neat, then fast) ----------
   Each passage is a small event list (composed for this app; no published music). From it come the MusicXML that is
   engraved above the pad (through Verovio) and the element list that labels what the student writes: every symbol's
   class, bar, onset (crotchet beats from the bar line), duration, stave height (staff spaces from the top line) and order. */
// event: p pitch(es) 'C5' | ['G4','D5'] | 'r'; d 'h','q','8','16' (+ dot); acc {C5:'sharp'}; tie 'start'|'stop';
// b beam '[' '-' ']'; tup '[' '-' ']' (triplet 3:2 of the event's type); art [...]; trem 3; grace 'slash'; head 'diamond';
// dyn 'mf'; wedge 'cresc'|'dim'|'stop'; words 'pizz.'; fermata; trill; slur '(' ')'; clef 'C4' (from here); time [2,4]
const TAKES=['neat','fast'];   // each passage twice: neat exam handwriting, then fast and messy
const DENSE=[
  {id:'d1',title:'Violin (treble, 4/4)',clef:'G2',time:[4,4],key:0,bars:[
    [{p:'C5',d:'q',art:['tenuto'],dyn:'pp',wedge:'cresc'},{p:'D5',d:'8',b:'[',art:['staccato']},{p:'E5',d:'8',b:']',art:['staccato']},
     {p:'F5',d:'8',tup:'[',b:'[',acc:{F5:'sharp'}},{p:'G5',d:'8',tup:'-',b:'-'},{p:'A5',d:'8',tup:']',b:']'},{p:'B5',d:'q',art:['accent'],trill:1,wedge:'stop'}],
    [{p:['G4','D5'],d:'h',trem:3,dyn:'mf'},{p:'E5',d:'8',grace:'slash'},{p:'D5',d:'q'},{p:'r',d:'8'},{p:'C5',d:'8',art:['staccato'],words:'pizz.'}]]},
  {id:'d2',title:'Cello (bass clef, 3/4, three flats)',clef:'F4',time:[3,4],key:-3,bars:[
    [{p:'E3',d:'q',dot:1,tie:'start',dyn:'fp',art:['strong-accent']},{p:'E3',d:'8',tie:'stop'},
     {p:'D3',d:'16',b:'[',slur:'('},{p:'C3',d:'16',b:'-'},{p:'B2',d:'16',b:'-',acc:{B2:'natural'}},{p:'A2',d:'16',b:']',slur:')',acc:{A2:'flat'}}],
    [{clef:'C4',p:'A4',d:'h',head:'diamond',words:'sul pont.',wedge:'dim'},{p:'B3',d:'q',acc:{B3:'flat-flat'},art:['accent'],dyn:'p',wedge:'stop'}]]},
  {id:'d3',title:'Recorder (treble, 6/8 then 2/4)',clef:'G2',time:[6,8],key:1,bars:[
    [{p:'G4',d:'8',b:'[',dyn:'mf'},{p:'A4',d:'8',b:'-'},{p:'B4',d:'8',b:']'},{p:'C5',d:'q',dot:1,tie:'start',wedge:'cresc'}],
    [{time:[2,4],p:'C5',d:'8',tie:'stop',wedge:'stop'},{p:'D5',d:'16',b:'[',dyn:'sfz',slur:'('},{p:'E5',d:'16',b:'-'},{p:'F5',d:'16',b:'-',acc:{F5:'double-sharp'}},
     {p:'G5',d:'16',b:']',slur:')',art:['staccato']},{p:'r',d:'8',fermata:1}]]},
  {id:'d4',title:'Violin (treble, 2/4, chords)',clef:'G2',time:[2,4],key:0,bars:[
    [{p:['E5','C6'],d:'q',art:['accent'],dyn:'ff',words:'arco'},{p:'A5',d:'16',b:'[',slur:'(',wedge:'dim'},{p:'G5',d:'16',b:'-',acc:{G5:'sharp'}},{p:'F5',d:'16',b:'-'},{p:'E5',d:'16',b:']',slur:')'}],
    [{p:'D5',d:'h',acc:{D5:'flat'},fermata:1,dyn:'p',wedge:'stop',words:'col legno'}]]},
];
const STEPS='CDEFGAB',DIV=12,DUR={h:24,q:12,'8':6,'16':3},TYPE={h:'half',q:'quarter','8':'eighth','16':'16th'};
const CLEF_BOTTOM={G2:30,F4:18,C3:24,C4:22},CLEF_CLS={G2:'treble_clef',F4:'bass_clef',C3:'alto_clef',C4:'alto_clef'};
const ALTER={sharp:1,flat:-1,natural:0,'flat-flat':-2,'double-sharp':2};
const ACC_CLS={sharp:'sharp',flat:'flat',natural:'natural','flat-flat':'double_flat','double-sharp':'double_sharp'};
const DYN_CLS={pp:'dyn_pp',p:'dyn_p',mp:'dyn_mp',mf:'dyn_mf',f:'dyn_f',ff:'dyn_ff',fp:'dyn_fp',sfz:'dyn_sfz'};
const KEY_ORDER={'-1':'B','-2':'E','-3':'A','1':'F','2':'C','3':'G'};
const pitchOf=s=>({step:s[0],oct:+s.slice(1)});
const dnOf=s=>{const p=pitchOf(s);return p.oct*7+STEPS.indexOf(p.step)};
const yOf=(s,clef)=>4-(dnOf(s)-CLEF_BOTTOM[clef])*.5;          // staff spaces from the top line
function keyAlter(step,key){const sh='FCGDAEB',fl='BEADGCF';if(key>0&&sh.slice(0,key).includes(step))return 1;if(key<0&&fl.slice(0,-key).includes(step))return-1;return 0}
const dur=e=>Math.round(DUR[e.d]*(e.dot?1.5:1)*(e.tup?2/3:1))||0;

// passage -> {xml (MusicXML 3.1 partwise), elements:[{cls,bar,onset,dur,y,order,…}]}
function densePassage(P){
  const els=[],add=o=>els.push(Object.assign({order:els.length},o));
  let clef=P.clef,x='';
  const head=`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>${P.title.split(' (')[0]}</part-name></score-part></part-list><part id="P1">`;
  let inTup=false,inSlur=false;
  P.bars.forEach((bar,bi)=>{
    let t=0,attrs='';
    if(bi===0){
      attrs=`<divisions>${DIV}</divisions><key><fifths>${P.key}</fifths></key><time><beats>${P.time[0]}</beats><beat-type>${P.time[1]}</beat-type></time><clef><sign>${clef[0]}</sign><line>${clef[1]}</line></clef>`;
      add({cls:CLEF_CLS[clef],bar:0,onset:0,y:2});
      for(let k=0;k<Math.abs(P.key);k++){const st=P.key<0?'BEADGCF'[k]:'FCGDAEB'[k];add({cls:P.key<0?'flat':'sharp',bar:0,onset:0,y:null,key:true,step:st})}
      add({cls:'digit_'+P.time[0],bar:0,onset:0,y:1,time:true});add({cls:'digit_'+P.time[1],bar:0,onset:0,y:3,time:true});
    }
    const first=bar[0];
    if(bi>0&&(first.clef||first.time)){
      if(first.time){attrs+=`<time><beats>${first.time[0]}</beats><beat-type>${first.time[1]}</beat-type></time>`;add({cls:'digit_'+first.time[0],bar:bi,onset:0,y:1,time:true});add({cls:'digit_'+first.time[1],bar:bi,onset:0,y:3,time:true})}
      if(first.clef){clef=first.clef;attrs+=`<clef><sign>${clef[0]}</sign><line>${clef[1]}</line></clef>`;add({cls:CLEF_CLS[clef],bar:bi,onset:0,y:clef==='C4'?1:2})}
    }
    x+=`<measure number="${bi+1}">`+(attrs?`<attributes>${attrs}</attributes>`:'');
    let beam=null;
    for(const e of bar){
      const dirs=[];
      if(e.dyn)dirs.push(`<direction placement="below"><direction-type><dynamics><${e.dyn}/></dynamics></direction-type></direction>`);
      if(e.wedge)dirs.push(`<direction placement="below"><direction-type><wedge type="${e.wedge==='cresc'?'crescendo':e.wedge==='dim'?'diminuendo':'stop'}"/></direction-type></direction>`);
      if(e.words)dirs.push(`<direction placement="above"><direction-type><words>${e.words}</words></direction-type></direction>`);
      x+=dirs.join('');
      if(e.dyn)add({cls:DYN_CLS[e.dyn],bar:bi,onset:t/DIV,y:6.5});
      if(e.wedge==='cresc'||e.wedge==='dim')add({cls:e.wedge==='cresc'?'cresc_hairpin':'dim_hairpin',bar:bi,onset:t/DIV,y:6.7,wedge:true});
      if(e.words)add({cls:'text',bar:bi,onset:t/DIV,y:-2.5,words:e.words});
      const ps=e.p==='r'?[]:(Array.isArray(e.p)?e.p:[e.p]),d=e.grace?0:dur(e);
      const ys=ps.map(p=>yOf(p,clef)),up=ys.length?(ys.reduce((a,b)=>a+b,0)/ys.length>=2):true;
      if(!ps.length){
        x+=`<note><rest/><duration>${d}</duration><type>${TYPE[e.d]}</type>${e.fermata?'<notations><fermata/></notations>':''}</note>`;
        add({cls:e.d==='q'?'rest_quarter':e.d==='8'?'rest_eighth':e.d==='16'?'rest_sixteenth':'rest_whole_half',bar:bi,onset:t/DIV,dur:d/DIV,y:2});
      }
      ps.forEach((p,k)=>{
        const pp=pitchOf(p),acc=e.acc&&e.acc[p],alter=acc!=null?ALTER[acc]:keyAlter(pp.step,P.key);
        const nots=[];
        if(k===0){
          if(e.tie)nots.push(`<tied type="${e.tie}"/>`);
          if(e.slur==='(')nots.push('<slur type="start" number="1"/>');if(e.slur===')')nots.push('<slur type="stop" number="1"/>');
          if(e.tup==='[')nots.push('<tuplet type="start" bracket="yes"/>');if(e.tup===']')nots.push('<tuplet type="stop"/>');
          const arts=(e.art||[]).map(a=>`<${a}/>`).join('');if(arts)nots.push(`<articulations>${arts}</articulations>`);
          const orn=(e.trill?'<trill-mark/>':'')+(e.trem?`<tremolo type="single">${e.trem}</tremolo>`:'');if(orn)nots.push(`<ornaments>${orn}</ornaments>`);
          if(e.fermata)nots.push('<fermata/>');
        }
        x+=`<note>${e.grace?`<grace${e.grace==='slash'?' slash="yes"':''}/>`:''}${k?'<chord/>':''}<pitch><step>${pp.step}</step>${alter?`<alter>${alter}</alter>`:''}<octave>${pp.oct}</octave></pitch>`+
          (e.grace?'':`<duration>${d}</duration>`)+(e.tie?`<tie type="${e.tie}"/>`:'')+`<type>${e.grace?'eighth':TYPE[e.d]}</type>`+(e.dot?'<dot/>':'')+
          (acc?`<accidental>${acc}</accidental>`:'')+(e.tup?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'')+
          `<stem>${up?'up':'down'}</stem>`+(e.head?`<notehead filled="no">${e.head}</notehead>`:'')+
          (e.b&&k===0?beamXml(e):'')+(nots.length?`<notations>${nots.join('')}</notations>`:'')+'</note>';
        if(acc)add({cls:ACC_CLS[acc],bar:bi,onset:t/DIV,y:yOf(p,clef)});
        if(e.dot&&k===0)add({cls:'dot',bar:bi,onset:t/DIV,y:yOf(p,clef),aug:true});
        const yy=yOf(p,clef);if(yy<=-1||yy>=5)add({cls:'ledger_line',bar:bi,onset:t/DIV,y:yy<0?-1:5});
      });
      if(ps.length){
        const nCls=e.grace?(e.grace==='slash'?'grace_slash':'grace_note'):e.head==='diamond'?'notehead_diamond':
          e.d==='h'?'half_note':e.b?'quarter_note':e.d==='8'?'eighth_note':e.d==='16'?'sixteenth_note':'quarter_note';
        add({cls:nCls,bar:bi,onset:t/DIV,dur:d/DIV,y:ys,pitches:ps,stemUp:up,head:e.head||null});
        for(const a of e.art||[])add({cls:a==='staccato'?'dot':a==='strong-accent'?'marcato':a,bar:bi,onset:t/DIV,y:up?Math.max(...ys)+1:Math.min(...ys)-1,art:a});
        if(e.trem)add({cls:'tremolo_'+Math.min(3,e.trem),bar:bi,onset:t/DIV,y:up?Math.min(...ys)-1.7:Math.max(...ys)+1.7});
        if(e.trill)add({cls:'trill',bar:bi,onset:t/DIV,y:-2});
        if(e.tie==='start')add({cls:'tie_slur',bar:bi,onset:t/DIV,y:ys[0]+(up?.8:-.8),tie:true});
        if(e.slur==='(')add({cls:'tie_slur',bar:bi,onset:t/DIV,y:null,slur:true});
        if(e.tup==='[')add({cls:'tuplet_bracket',bar:bi,onset:t/DIV,y:up?-2.5:6.5});
        if(e.b==='[')add({cls:'beam'+(bar.some(f=>f.b&&f.d==='16')&&e.d==='16'?'_2':''),bar:bi,onset:t/DIV,y:null,beam:true});
      }
      if(e.fermata)add({cls:'fermata',bar:bi,onset:t/DIV,y:-2});
      t+=d;
    }
    x+=`<barline location="right"><bar-style>${bi===P.bars.length-1?'light-heavy':'regular'}</bar-style></barline></measure>`;
    add({cls:bi===P.bars.length-1?'final_barline':'barline',bar:bi,onset:t/DIV,y:2});
  });
  return{xml:head+x+'</part></score-partwise>',elements:els};
}
function beamXml(e){
  const lv=e.d==='16'?2:1,v=e.b==='['?'begin':e.b===']'?'end':'continue';
  let s='';for(let i=1;i<=lv;i++)s+=`<beam number="${i}">${v}</beam>`;return s;
}
// the blank pad for a passage: its time, clef and two bars, stave lines only (hint 'b')
const denseFig=P=>({key:P.key,time:P.time,bars:P.bars.length,staves:[{name:'',clef:{G2:'treble',F4:'bass',C3:'alto',C4:'tenor'}[P.clef]||'treble',bars:[]}]});

const api={plan,assignToBoxes,samplesOf,buildExport,fileName,REPS,BOXW,X0,CORE,EXTRA,DENSE,densePassage,denseFig,TAKES};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}

/* ------------------------------------------------------------------ the page */
const $=id=>document.getElementById(id);
const h=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const say=t=>{if(typeof toast==='function')toast(t)};
let modal=null,st=null,stage=null;

function loadDraft(){try{const v=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');return v&&v.v===1?v:null}catch(_){return null}}
function saveDraft(){try{localStorage.setItem(DRAFT_KEY,JSON.stringify(st))}catch(_){}}
function clearDraft(){try{localStorage.removeItem(DRAFT_KEY)}catch(_){}}
function figList(){
  const figs=self.MusicApp?MusicApp.figs:{};const nums=self.MusicApp&&typeof essayText==='function'&&typeof ACTIVE!=='undefined'?MusicApp.numbers(essayText(ACTIVE)||''):{};
  return Object.values(figs||{}).filter(f=>self.RecallMusic&&!RecallMusic.isEmpty(f)).map(f=>({id:f.id,label:f.label||(nums[f.id]?'Fig. '+nums[f.id]:''),fig:f}))
    .sort((a,b)=>(nums[a.id]||99)-(nums[b.id]||99));
}

function ensureModal(){
  if(modal)return modal;
  modal=document.createElement('div');modal.className='modal calmodal';modal.id='calModal';modal.hidden=true;
  // header (Save and Close always there), a body that scrolls, and the action bar (#calNav) that never scrolls away
  modal.innerHTML=`<div class="sheet calsheet" role="dialog" aria-labelledby="calH">
<div class="sheet-head" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 id="calH" style="margin:0;flex:1 1 auto">Train the reader on my writing</h2>
<span id="calHeadNav" class="calheadnav"></span><span id="calProg" class="snote" aria-live="polite"></span><span class="snote" id="calBuild" title="Version">v9</span><button class="btn primary" id="calSave">Submit</button><button class="btn" id="calClose">Close</button></div>
<div id="calBody" class="calbody"></div></div>`;
  document.body.appendChild(modal);
  // the action bar lives directly in <body> (not inside the sheet or the dimmed backdrop), pinned to the bottom of the screen
  const nav=document.createElement('div');nav.id='calNav';nav.className='calnav calnav-fixed';nav.hidden=true;document.body.appendChild(nav);
  $('calClose').onclick=close;
  $('calSave').onclick=()=>save();
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close()}});
  return modal;
}
// the height really visible (iPad Safari: 100vh includes the toolbars; the keyboard shrinks the visual viewport)
function setVh(){const v=self.visualViewport,h=v?v.height:innerHeight;document.documentElement.style.setProperty('--appvh',Math.round(h)+'px')}
function open(){
  ensureModal();
  const d=loadDraft();
  st=d||fresh(-1);
  // drafts saved by older versions can miss newer parts (the dense bars came later): fill them in
  st.rows=st.rows||{};st.figures=st.figures||[];st.dense=st.dense||{};st.boxW=st.boxW||{};if(!Array.isArray(st.prompts)||!st.prompts.length)st.prompts=plan(figList().map(x=>x.fig));
  setVh();if(self.visualViewport)visualViewport.addEventListener('resize',setVh);addEventListener('resize',setVh);
  document.querySelectorAll('.modal:not([hidden])').forEach(m=>{if(m!==modal)m.hidden=true});
  document.body.classList.add('calopen');
  modal.hidden=false;render();
}
function fresh(step){return{v:1,step,rows:{},figures:[],dense:{},prompts:plan(figList().map(x=>x.fig))}}
const commit=()=>{if(stage&&stage.commit)stage.commit(true)};
function close(){commit();if(stage&&stage.destroy)stage.destroy();stage=null;if(st)saveDraft();if(modal)modal.hidden=true;document.body.classList.remove('calopen','calnav-on');const nb=document.getElementById('calNav');if(nb)nb.hidden=true;
  if(self.visualViewport)visualViewport.removeEventListener('resize',setVh);removeEventListener('resize',setVh)}
function total(){return st.prompts.length+figList().length+DENSE.length*TAKES.length}

function render(){
  if(stage&&stage.destroy)stage.destroy();stage=null;
  const body=$('calBody'),nf=figList().length;
  $('calNav').hidden=true;$('calNav').innerHTML='';$('calNav').onclick=null;if($('calHeadNav'))$('calHeadNav').innerHTML='';document.body.classList.remove('calnav-on');body.scrollTop=0;
  $('calProg').textContent=st.step<0?'':`${Math.min(st.step+1,total())} of ${total()}`;
  if(st.step<0){
    st.dense=st.dense||{};
    const resumed=Object.keys(st.rows).length||st.figures.length||Object.keys(st.dense).length;
    body.innerHTML=`<p>The handwriting reader learns your writing best from your own samples. You'll write each symbol your figures use <b>${REPS} times</b> across a stave, then write your ${nf?nf+' ':''}figures once. It takes about 10–15 minutes. Write the way you normally do in the exam.</p>
<p class="snote">Nothing is uploaded. When you're done (or whenever you stop), press <b>Submit</b> (top right, any time). It makes one file: send it to the training computer the same way as last time (for example Mail or Messages to yourself), and it gets picked up from Downloads.</p>
<p class="snote"><b>Dense bars</b> (at the end): ${DENSE.length} short passages full of notation, each copied twice — once neatly, once fast and messy. You can go straight there.</p>
<p><button class="btn primary" id="calGo">${resumed?'Carry on where I stopped':'Start'}</button>${resumed?' <button class="btn" id="calRestart">Start again</button>':''} <button class="btn" id="calDense">Go to the dense bars</button></p>`;
    $('calDense').onclick=()=>{st.step=st.prompts.length+figList().length;saveDraft();render()};
    $('calGo').onclick=()=>{st.step=resumed?Math.max(0,st.lastStep||0):0;saveDraft();render()};
    if($('calRestart'))$('calRestart').onclick=()=>{st=fresh(0);saveDraft();render()};
    return;
  }
  st.lastStep=st.step;
  try{return step(body)}catch(e){$('calBuild').textContent='v11 · error: '+(e&&e.message||e);throw e}
}
function step(body){
  st.rows=st.rows||{};st.figures=st.figures||[];st.dense=st.dense||{};st.boxW=st.boxW||{};
  if(st.step<st.prompts.length)return renderSymbol(body,st.prompts[st.step]);
  const fi=st.step-st.prompts.length,figs=figList();
  if(fi<figs.length)return renderFigure(body,figs[fi],fi,figs.length);
  const di=fi-figs.length;
  if(di<DENSE.length*TAKES.length)return renderDense(body,DENSE[di>>1],TAKES[di&1],di>>1);
  st.step=total();
  body.innerHTML=`<p><b>All done — thank you.</b> Press <b>Submit</b>, then send the file to the training computer the same way as last time (for example Mail or Messages to yourself).</p>
<p class="snote">${Object.keys(st.rows).length} symbol rows, ${st.figures.length} figures and ${Object.keys(st.dense||{}).length} dense bars written.</p>`;
  const bar=$('calNav');bar.hidden=false;document.body.classList.add('calnav-on');
  bar.innerHTML=`<button class="btn" data-a="back">Back</button><span class="calhint">Your samples stay in this browser until you save them.</span><button class="btn primary" id="calSave2">Submit</button>`;
  $('calSave2').onclick=()=>save();bar.querySelector('[data-a="back"]').onclick=()=>{st.step=total()-1;saveDraft();render()};
}
// the action bar for a writing step (always visible under the scrolling body): Back, Undo, Clear, Skip and the primary
// action — "Next", or on the last step "Finish and submit" (keeps the step, shows the end and opens the save at once)
function nav(body,onNext){
  stage.commit=onNext;   // keeps what is on screen (Next, Back, Save, Close, go)
  const bar=$('calNav'),last=st.step>=total()-1;bar.hidden=false;document.body.classList.add('calnav-on');
  bar.innerHTML=`<button class="btn" data-a="back">Back</button><button class="btn" data-a="undo">Undo</button><button class="btn" data-a="erase" aria-pressed="false">Eraser</button><button class="btn" data-a="clear">Clear</button><span style="flex:1"></span><button class="btn" data-a="skip">Skip</button><button class="btn primary" data-a="next">${last?'Finish and submit':'Next'}</button>`;
  const hn=$('calHeadNav');
  if(hn)hn.innerHTML=`<button class="btn small" data-a="back">Back</button><button class="btn small" data-a="undo">Undo</button><button class="btn small" data-a="erase" aria-pressed="false">Eraser</button><button class="btn small" data-a="clear">Clear</button><button class="btn small primary" data-a="next">${last?'Finish':'Next'}</button>`;
  const handler=e=>{const a=e.target.closest('[data-a]');if(!a)return;const k=a.dataset.a;
    if(k==='erase'){const on=!(stage&&stage._er);if(stage)stage._er=on;document.querySelectorAll('[data-a="erase"]').forEach(x=>{x.setAttribute('aria-pressed',String(on));x.classList.toggle('primary',on);x.textContent=on?'Eraser on':'Eraser'});stage.setEraser&&stage.setEraser(on);return}
    if(k==='undo')stage.undo();else if(k==='clear')stage.clear();
    else if(k==='back'){onNext(false);st.step=Math.max(-1,st.step-1);saveDraft();render()}
    else if(k==='skip'){st.step++;saveDraft();render()}
    else if(k==='next'){onNext(true);st.step++;saveDraft();render();if(last)save()}};
  bar.onclick=handler;if(hn)hn.onclick=handler;
  diag();
}
// a one-line status in the header, for screenshots: is the bottom bar shown, and where is it
function diag(){try{const b=$('calNav'),r=b.getBoundingClientRect(),cs=getComputedStyle(b);
  $('calBuild').textContent=`v11 · bar ${b.hidden?'hidden':cs.position+' '+Math.round(r.top)+'/'+innerHeight}`}catch(e){$('calBuild').textContent='v11 · '+e.message}}

/* one symbol: a stave with REPS boxes, one sample per box */
function renderSymbol(body,p){
  body.innerHTML=`<p style="font-size:1.15em">Write <b>${h(p.text)}</b> ${REPS} times, left to right across the stave.</p><div class="calpad"></div>`;
  st.boxW=st.boxW||{};
  stage=boxPad(body.querySelector('.calpad'),REPS,st.rows[st.step]||null,st.rows[st.step]&&st.boxW[st.step]);
  nav(body,()=>{const strokes=stage.strokes();if(strokes.length){st.rows[st.step]=strokes.map(s=>s.slice());st.boxW[st.step]=stage.boxW}else{delete st.rows[st.step];delete st.boxW[st.step]}});
}
// a canvas with one stave and n boxes; ink in staff spaces (x from the stave's left edge, y from the top line).
// The stave fills the width: the writing size follows the screen height, and the boxes widen (at least BOXW) to fill
// the rest. A box width once written in (bw0) is kept, so the stored ink stays in its boxes.
function boxPad(host,n,init,bw0){
  const wrap=document.createElement('div');wrap.className='mpad';wrap.style.width='100%';host.appendChild(wrap);
  const cv=document.createElement('canvas');wrap.appendChild(cv);cv.style.position='relative';cv.style.display='block';cv.style.width='100%';
  const cx=cv.getContext('2d');
  const TOPM=4.5,BOTM=8.5,HS=TOPM+4+BOTM;   // staff spaces: room above and below the stave (ledger lines, dynamics)
  let bw=bw0||BOXW,W=X0*2+bw*n;
  let strokes=init?init.map(s=>s.slice()):[],cur=null,pid=null,sp=16,dpr=1,erasing=false,er=false;
  const eraseAt=p=>{const n=strokes.length;strokes=strokes.filter(s=>!s.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<.45));if(strokes.length!==n)draw()};
  const penKey='essayRecall2m.penSeen';let penSeen=false;try{penSeen=localStorage.getItem(penKey)==='1'}catch(_){}
  const ta=()=>{wrap.style.touchAction=penSeen?'pan-x pan-y':'none'};ta(); // once a pencil is used, fingers scroll the body
  function size(){const w=Math.max(300,host.clientWidth||600);
    if(!bw0&&!strokes.length){const sp0=Math.max(14,Math.min(26,innerHeight*.45/HS));bw=Math.max(BOXW,(w/sp0-2*X0)/n);W=X0*2+bw*n}
    sp=w/W;dpr=Math.min(2,devicePixelRatio||1);
    cv.style.height=((TOPM+4+BOTM)*sp).toFixed(0)+'px';cv.width=Math.round(W*sp*dpr);cv.height=Math.round((TOPM+4+BOTM)*sp*dpr);cv.style.width=(W*sp).toFixed(0)+'px';draw()}
  function draw(){
    cx.setTransform(dpr*sp,0,0,dpr*sp,0,TOPM*sp*dpr);cx.clearRect(-1,-TOPM-1,W+2,TOPM+BOTM+6);
    cx.lineWidth=.07;cx.strokeStyle='#64748b';
    for(let i=0;i<5;i++){cx.beginPath();cx.moveTo(X0,i);cx.lineTo(W-X0,i);cx.stroke()}
    cx.lineCap='round';cx.lineJoin='round';cx.strokeStyle='#0b1324';cx.fillStyle='#0b1324';cx.lineWidth=.16;
    for(const s of strokes.concat(cur?[cur]:[])){if(s.length===1){cx.beginPath();cx.arc(s[0][0],s[0][1],.1,0,7);cx.fill();continue}
      cx.beginPath();cx.moveTo(s[0][0],s[0][1]);for(let i=1;i<s.length;i++)cx.lineTo(s[i][0],s[i][1]);cx.stroke()}
  }
  const at=e=>{const r=cv.getBoundingClientRect(),u=W/r.width;return[(e.clientX-r.left)*u,(e.clientY-r.top)*u-TOPM]};
  cv.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'){if(!penSeen){penSeen=true;ta();try{localStorage.setItem(penKey,'1')}catch(_){}}}
    else if(e.pointerType==='touch'&&(penSeen||Math.max(e.width||0,e.height||0)>30))return;
    if(pid!=null)return;e.preventDefault();pid=e.pointerId;try{cv.setPointerCapture(pid)}catch(_){}
    if(erasing||e.button===5||(e.buttons&32)){er=true;cur=null;eraseAt(at(e));return}
    er=false;cur=[at(e)];draw()});
  cv.addEventListener('pointermove',e=>{if(e.pointerId===pid&&er){eraseAt(at(e));return}if(e.pointerId!==pid||!cur)return;
    if(e.pointerType!=='mouse'&&!(e.buttons&1)&&!(e.pressure>0)){end(e);return} // pencil hover: never draw
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];for(const q of evs){const p=at(q),l=cur[cur.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>.03)cur.push(p)}draw()});
  function end(e){if(e.pointerId!==pid)return;pid=null;if(cur&&cur.length)strokes.push(cur.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]));cur=null;draw()}
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
  cv.addEventListener('touchstart',e=>{if(!penSeen||[...e.touches].some(t=>t.touchType==='stylus'))e.preventDefault()},{passive:false});
  const onR=()=>size();addEventListener('resize',onR);
  requestAnimationFrame(size);size();
  return{get boxW(){return bw},x0:X0,strokes:()=>strokes,setStrokes(s){strokes=s.map(x=>x.slice());draw()},undo(){strokes.pop();draw()},clear(){strokes=[];draw()},setEraser(v){erasing=!!v;wrap.classList.toggle('erasing',erasing)},destroy(){removeEventListener('resize',onR);wrap.remove()}};
}

/* one of the student's own figures, on the normal writing pad (staves, clefs, key and time drawn; no notes) */
function renderFigure(body,item,i,nfig){
  const M=self.RecallMusic;
  const svg=M&&M.render?M.render(item.fig,{sp:8,hint:'full'}).svg:'';
  body.innerHTML=`<p style="font-size:1.15em">Now write <b>${h(item.label||'figure '+(i+1))}</b> (${i+1} of ${nfig}) the way you would in the exam.</p>
<div class="calfig" style="max-width:640px;opacity:.85">${svg}</div><div class="calpad" style="margin-top:8px"></div>`;
  const pad=self.MusicPad.create(body.querySelector('.calpad'),item.fig,{hint:'a',reserve:420});
  const prev=st.figures.find(f=>f.id===item.id);
  if(prev)pad.setStrokes(prev.strokes);
  stage={pad,undo:()=>pad.undo(),clear:()=>pad.clear(),setEraser:v=>pad.setEraser(v),destroy:()=>pad.destroy()};
  nav(body,()=>{
    st.figures=st.figures.filter(f=>f.id!==item.id);
    if(!pad.hasInk())return;
    const L=pad.layout;
    st.figures.push({id:item.id,label:item.label,figure:item.fig,strokes:pad.strokes.map(s=>s.slice()),
      layout:{W:L.W,H:L.H,systems:(L.systems||[]).map(sy=>({y:sy.y,x0:sy.x0,x1:sy.x1,prefix:sy.prefix,extra:!!sy.extra,staves:sy.staves,bars:(sy.bars||[]).map(b=>({b:b.b,x0:b.x0,x1:b.x1}))}))}});
  });
}

/* dense bars: the passage engraved (Verovio) above a blank pad with its stave, clef and time */
function engrave(el,xml,P){
  const fb=()=>{el.innerHTML=`<p class="snote">${h(P.title)}: the engraving needs the music engraver, which loads once online. ${h(describe(P))}</p>`};
  if(!self.MusicVrv){fb();return}
  el.innerHTML='<p class="snote">Engraving…</p>';
  const width=Math.max(320,Math.min(760,el.clientWidth||700));
  MusicVrv.toMEI(xml).then(mei=>MusicVrv.svg(mei,{width})).then(s=>{el.innerHTML=s},fb);
}
const describe=P=>P.bars.map((b,i)=>'Bar '+(i+1)+': '+b.map(e=>(e.p==='r'?'rest':[].concat(e.p).join('+'))+' '+e.d+(e.dot?'.':'')).join(', ')).join('. ');
function renderDense(body,P,take,i){
  const q=densePassage(P),key=P.id+':'+take;
  body.innerHTML=`<p style="font-size:1.15em">Dense bars ${i+1} of ${DENSE.length} (${take==='neat'?'1st':'2nd'} time): copy this passage <b>${take==='neat'?'neatly, in your exam handwriting':'fast, in your messiest handwriting'}</b> — everything: clef, key and time, notes, rhythm, accidentals, articulations, dynamics and words.</p>
<div class="caldense" style="max-width:760px;background:#fff;border-radius:10px"></div><div class="calpad" style="margin-top:8px"></div>`;
  engrave(body.querySelector('.caldense'),q.xml,P);
  const pad=self.MusicPad.create(body.querySelector('.calpad'),self.RecallMusic.normalise(denseFig(P)),{hint:'b',reserve:420});
  const prev=st.dense[key];if(prev)pad.setStrokes(prev.strokes);
  stage={pad,undo:()=>pad.undo(),clear:()=>pad.clear(),setEraser:v=>pad.setEraser(v),destroy:()=>pad.destroy()};
  nav(body,()=>{
    delete st.dense[key];
    if(!pad.hasInk())return;
    const L=pad.layout;
    st.dense[key]={passage:P.id,take,strokes:pad.strokes.map(s=>s.slice()),
      layout:{W:L.W,H:L.H,systems:(L.systems||[]).map(sy=>({y:sy.y,x0:sy.x0,x1:sy.x1,prefix:sy.prefix,extra:!!sy.extra,staves:sy.staves,bars:(sy.bars||[]).map(b=>({b:b.b,x0:b.x0,x1:b.x1}))}))}};
  });
}

/* save: one JSON file to the share sheet (iPad: Save to Files -> OneDrive) or a download */
function save(){
  commit();
  saveDraft();
  const data=buildExport(st),name=fileName();
  if(!data.samples.length&&!data.figures.length&&!data.dense.length){say('Nothing written yet — write something first, then save');return Promise.resolve('empty')}
  const text=JSON.stringify(data),blob=new Blob([text],{type:'application/json'});
  let file=null;try{file=new File([blob],name,{type:'application/json'})}catch(_){}
  const download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.rel='noopener';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);say('Saved '+name);return'downloaded'};
  if(file&&navigator.canShare&&navigator.share){
    let ok=false;try{ok=navigator.canShare({files:[file]})}catch(_){}
    if(ok)return navigator.share({files:[file],title:name}).then(()=>{say('Saved');return'shared'},e=>e&&e.name==='AbortError'?'cancelled':download());
  }
  return Promise.resolve(download());
}

// the menu entry: "Train the reader on my writing" in the ⋯ menu (narrow screens), and the same entry added to the
// essay menu's actions (wide screens and iPad, where the ⋯ menu isn't shown); the essay menu is re-rendered by
// app.js, so the entry is put back whenever its contents change
function hook(){
  const b=document.getElementById('mCalib');
  if(b&&!b._cal){b._cal=1;b.addEventListener('click',e=>{e.stopPropagation();const m=document.getElementById('moreMenu');if(m)m.hidden=true;open()})}
  const pop=document.getElementById('essPop');
  if(pop&&!pop._cal){pop._cal=1;
    const put=()=>{const act=pop.querySelector('.act');if(!act||act.querySelector('#essCalib'))return;
      const x=document.createElement('button');x.className='btn small';x.id='essCalib';x.type='button';x.textContent='Train the reader on my writing';
      x.addEventListener('click',e=>{e.stopPropagation();pop.hidden=true;const eb=document.getElementById('essBtn');if(eb)eb.classList.remove('open');open()});
      act.appendChild(x)};
    new MutationObserver(put).observe(pop,{childList:true});put()}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hook);else hook();
self.MusicCalib=Object.assign({open,close,save,state:()=>st,boxW:()=>stage&&stage.boxW,pad:()=>stage&&stage.pad,go(n){if(!st)return;commit();st.step=n;saveDraft();render()},_build:()=>buildExport(st)},api);
})();
