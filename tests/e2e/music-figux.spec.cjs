'use strict';
/* Figure recall on an iPad-sized screen: every control in the dock works, wrong notes are marked wrong, the marking is
   shown in place over the student's ink, the score counts only what the app checks, the pad's staves use the music
   font, and figures can be learnt layer by layer, a beat at a time. All music is synthetic. */
const {test,expect}=require('@playwright/test');
const {openMusic:openApp}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const q=(...p)=>({dur:'q',dots:0,notes:[n(...p)]});
const FIGS={
  fx1:{id:'fx1',key:0,time:[4,4],bars:2,staves:[{name:'Violin II',clef:'treble',bars:[[q('C',5),q('D',5),q('E',5),q('F',5)],[q('G',5),q('F',5),q('E',5),q('D',5)]]}]},
  fx2:{id:'fx2',key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[{dur:'h',dots:0,notes:[n('G',4)]}]]}]}};
const ESSAY='The violins climb and fall (Fig. 1) [[fig:fx1]] before the hush.\n\nA long G follows (Fig. 2) [[fig:fx2]] in the violins.';
const seed=(g=1)=>({lib:[{id:'m1',title:'Music essay',text:ESSAY,kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g,ti:0,learned:[],started:true}});
const IPAD={width:1024,height:768};

test.describe('iPad',()=>{
test.use({viewport:IPAD,hasTouch:true});

test('every control in the dock works during a figure (write and tap)',async({page})=>{
  const errors=await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  // nothing covers the dock: each control is the element under its own centre
  for(const id of ['btnBack','btnSkip','frecUndo','frecErase','frecClear','frecCheck']){
    const loc=page.locator('#'+id);await expect(loc).toBeVisible();
    const hit=await loc.evaluate(el=>{const r=el.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return!!t&&el.contains(t)});
    expect(hit,id+' is not covered').toBe(true);
  }
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fx1);
  const strokes=ink(M,fig,L,{seed:3});
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),strokes);
  const nInk=()=>page.evaluate(()=>MusicApp._R().pad.strokes.length);
  await page.locator('#frecUndo').click();expect(await nInk()).toBe(strokes.length-1);
  await page.locator('#frecErase').click();await expect(page.locator('#frecErase')).toHaveAttribute('aria-pressed','true');
  await page.locator('#frecErase').click();await expect(page.locator('#frecErase')).toHaveAttribute('aria-pressed','false');
  await page.locator('#frecClear').click();expect(await nInk()).toBe(0);
  // Check with nothing written says so
  await page.locator('#frecCheck').click();await expect(page.locator('#toast')).toContainText('Write the figure first');
  // given: switch it; answer mode: tap, Check in the dock, then Retry from the result line
  await page.locator('[data-hint="b"]').click();await expect(page.locator('[data-hint="b"]')).toHaveAttribute('aria-checked','true');
  await page.locator('[data-hint="a"]').click();
  await page.locator('[data-mode="tap"]').click();await expect(page.locator('.med-score svg')).toBeVisible();
  await page.locator('#frecCheck').click();await expect(page.locator('.frec-sum')).toBeVisible();
  await expect(page.locator('#bRetry')).toBeVisible();await page.locator('#bRetry').click();
  await expect(page.locator('.med-score svg')).toBeVisible();
  await page.locator('[data-mode="write"]').click();await expect(page.locator('.mpad > svg')).toBeVisible();
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),strokes);
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toBeVisible();
  await expect(page.locator('#bCont')).toBeVisible();
  await page.locator('#bCont').click();await expect(page.locator('#chip')).not.toHaveText('Fig. 1');
  // Back and Skip
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});await expect(page.locator('#chip')).toHaveText('Fig. 1');
  await page.waitForTimeout(400);
  await page.locator('#btnSkip').click();await expect(page.locator('#chip')).not.toHaveText('Fig. 1');
  await page.waitForTimeout(400);
  await page.locator('#btnBack').click();await expect(page.locator('#chip')).toHaveText('Fig. 1');
  expect(errors).toEqual([]);
});

test('half the notes written wrong: each is marked wrong (not counted as missing and extra)',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fx1),w=JSON.parse(JSON.stringify(fig));
  const flat=w.staves[0].bars.flat();[0,2,4,6].forEach(i=>Object.assign(flat[i].notes[0],M.fromDn(M.dn(flat[i].notes[0])+(i%4?-3:2))));
  // and the second bar written too long (a minim for a crotchet): the reader may put notes in the wrong bar
  w.staves[0].bars[0][1].dur='h';
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,w,L,{seed:5}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toBeVisible();
  const r=await page.evaluate(()=>MusicApp._R().result.counts);
  expect(r.pitch+r.wrong).toBeGreaterThanOrEqual(4);
  expect(r.missing).toBeLessThanOrEqual(1);expect(r.extra).toBeLessThanOrEqual(1);
  await expect(page.locator('.frec-sum')).toContainText('wrong');
});
});

test.describe('marking',()=>{
test.use({viewport:IPAD,hasTouch:true});
test('handwriting is marked in place over the ink: right, wrong pitch, missing; the pad keeps the ink',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fx1),w=JSON.parse(JSON.stringify(fig));
  w.staves[0].bars[0][1].notes[0]=n('A',5);   // D written as A: wrong pitch
  w.staves[0].bars[1].splice(3,1);             // the last note left out
  const strokes=ink(M,w,L,{seed:2});
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),strokes);
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecSum')).toBeVisible();
  // the ink is still on the pad, with one mark per note read and a dashed box where the missing note belongs
  expect(await page.evaluate(()=>MusicApp._R().pad.strokes.length)).toBe(strokes.length);
  await expect(page.locator('.mpad .mpad-marks .mk-ok')).toHaveCount(6);
  await expect(page.locator('.mpad .mk-near[data-status="pitch"]')).toHaveCount(1);
  await expect(page.locator('.mpad .mk-miss')).toHaveCount(1);
  // the marked boxes sit on the notes they mark (inside the pad, over the stave)
  const box=await page.locator('.mpad .mk-near .mk-box').boundingBox(),pad=await page.locator('.mpad').boundingBox();
  expect(box.x).toBeGreaterThan(pad.x);expect(box.y).toBeGreaterThan(pad.y);expect(box.y+box.height).toBeLessThan(pad.y+pad.height);
  // the summary line, in the essay marking's words and colours
  await expect(page.locator('#frecSum')).toContainText('6/8 right');
  await expect(page.locator('#frecSum')).toContainText('pitch 6/8');
  await expect(page.locator('#frecSum')).toContainText('rhythm 7/8');
  await expect(page.locator('.frec-legend .fk.near')).toContainText('1 wrong pitch');
  await expect(page.locator('.frec-legend .fk.miss')).toContainText('1 missing');
  // the correct engraving under it, the wrong note coloured
  await expect(page.locator('#frecRight svg').first()).toBeVisible();
  // locked: writing and Clear no longer change the marked ink
  const pb=await page.locator('.mpad').boundingBox();
  await page.mouse.move(pb.x+pb.width/2,pb.y+40);await page.mouse.down();await page.mouse.move(pb.x+pb.width/2+40,pb.y+60);await page.mouse.up();
  expect(await page.evaluate(()=>MusicApp._R().pad.strokes.length)).toBe(strokes.length);
});

test('the score counts only what the app checks: no self-check ticks, extras only noted',async({page})=>{
  const f=JSON.parse(JSON.stringify(FIGS));f.fx1.extras=[{k:'gliss',s:0,text:'Glissando (b. 1)',ids:[]},{k:'slur',s:0,text:'Slur (b. 2)',ids:[]}];
  const sd=seed(1);sd.figs=f;
  await openApp(page,{seed:sd,raw:{figMode:'"tap"'}});
  await expect(page.locator('.med-score svg')).toBeVisible();
  await page.evaluate(()=>{const R=MusicApp._R();R.ed.replace(JSON.parse(JSON.stringify(R.fig)))});
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecPct')).toHaveText('100%');
  await expect(page.locator('.frec-res input[type=checkbox]')).toHaveCount(0);
  await expect(page.locator('#frecDone')).toHaveCount(0);
  await expect(page.locator('.frec-nc')).toHaveText('Not checked: Violin II: Glissando (b. 1); Violin II: Slur (b. 2)');
  await expect(page.locator('#bCont')).toBeVisible();
  expect(await page.evaluate(()=>S.learned[1])).toBe(true);
});
});

test.describe('engraving',()=>{
test.use({viewport:IPAD,hasTouch:true});
test('the pad draws its staves with the music font: label clear of the clef, real time-signature glyphs',async({page})=>{
  const errors=await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  expect(await page.evaluate(()=>document.fonts.check('40px "RecallHSC Notation"','\uE050'))).toBe(true);
  const sv=page.locator('.mpad > svg').first();
  // clef and time signature are SMuFL glyphs in the music font
  const clef=sv.locator('text.clef').first(),ts=sv.locator('text.timesig');
  await expect(clef).toHaveText('\uE050');
  await expect(ts).toHaveText(['\uE084','\uE084']);
  expect(await ts.first().evaluate(e=>getComputedStyle(e).fontFamily)).toContain('RecallHSC Notation');
  // the glyph is really drawn by the font (wider than a fallback box would be, and taller than a text digit)
  const cb=await clef.boundingBox(),tb=await ts.first().boundingBox(),lb=await sv.locator('text.sname').first().boundingBox();
  const sp=await page.evaluate(()=>{const r=document.querySelector('.mpad > svg').getBoundingClientRect();return r.width/MusicApp._R().pad.layout.W});
  expect(cb.height/sp).toBeGreaterThan(6);       // a treble clef spans about 7 staff spaces
  expect(tb.height/sp).toBeGreaterThan(1.6);     // a time-signature digit fills two staff spaces
  // the instrument label: one line, left of the clef, not overlapping it or itself
  expect(lb.x+lb.width).toBeLessThanOrEqual(cb.x);
  expect(lb.height/sp).toBeLessThan(2.5);
  expect(await sv.locator('text.sname').first().textContent()).toBe('Violin II');
  const w=await sv.locator('text.sname').first().evaluate(e=>e.getComputedTextLength()*0.1);
  expect(w).toBeGreaterThan(3.5); // letters laid out side by side (not smeared over each other)
  await page.screenshot({path:'docs/figux/pad-ipad.png'});
  expect(errors).toEqual([]);
});
});

test.describe('learning a figure step by step',()=>{
test.use({viewport:IPAD,hasTouch:true});
const learnOn=(o={})=>JSON.stringify(Object.assign({on:true,chunk:'1'},o));
// tap the expected notes of the current step (only what the step asks for) and check
const tapStep=async page=>{await page.evaluate(()=>{const R=MusicApp._R();R.ed.replace(JSON.parse(JSON.stringify(R.sub)))});await page.locator('#frecCheck').click()};

test('layer by layer, a beat at a time: see it, recall it (checked on that layer only), then the whole figure',async({page})=>{
  const errors=await openApp(page,{seed:seed(1),raw:{figMode:'"tap"',figLearn:learnOn()}});
  const steps=await page.evaluate(()=>MusicApp._R().learn.steps.map(s=>s.layer+':'+s.b0+'-'+s.b1+':'+(s.t1===null||s.t1>1e8?'end':s.t1)));
  // default order; noteheads and rhythm built up beat by beat (beat 1, 1–2, 1–3, the bar) per bar, then joined
  expect(steps).toEqual(['sig:0-0:end',
    'heads:0-0:16','heads:0-0:32','heads:0-0:48','heads:0-0:end','heads:1-1:16','heads:1-1:32','heads:1-1:48','heads:1-1:end','heads:0-1:end',
    'rhythm:0-0:16','rhythm:0-0:32','rhythm:0-0:48','rhythm:0-0:end','rhythm:1-1:16','rhythm:1-1:32','rhythm:1-1:48','rhythm:1-1:end','rhythm:0-1:end',
    'name:0-1:end']);
  await expect(page.locator('#flStep')).toContainText('Clef, key & time');
  // 1. clef, key and time: see, write, read and marked (a scribble is marked wrong; Next anyway moves on)
  await page.screenshot({path:'docs/figux/learn-1-sig-see.png'});
  await page.locator('#flGo').click();
  await page.evaluate(()=>MusicApp._R().pad.setStrokes([[[1,1],[1.6,3],[2.2,1]]]));
  await page.locator('#frecCheck').click();
  await expect(page.locator('#flNext')).toBeVisible({timeout:30000});
  await expect(page.locator('#frecArea')).toContainText('Clef');
  await page.locator('#flNext').click();
  // 2. noteheads, bar 1 beat 1: the target shows one notehead (no stems: rhythm comes later)
  await expect(page.locator('#flStep')).toContainText('Noteheads');await expect(page.locator('#flStep')).toContainText('bar 1, beat 1');
  await expect(page.locator('#flShow text.head')).toHaveCount(1);
  await expect(page.locator('#flShow line[stroke-width="0.12"]')).toHaveCount(0); // no stems
  await expect(page.locator('#flShow text.clef')).toHaveAttribute('fill','#a3adbb'); // learnt already: pale
  await page.screenshot({path:'docs/figux/learn-2-heads-see.png'});
  await page.locator('#flGo').click();
  await expect(page.locator('.flearn-guide')).toHaveCount(0); // nothing with notes learnt yet: the pad's staves are the guide
  // a wrong pitch on this step is wrong (only the pitch is checked)
  await page.evaluate(()=>{const R=MusicApp._R(),g=JSON.parse(JSON.stringify(R.sub));g.staves[0].bars[0][0].notes[0].step='A';g.staves[0].bars[0][0].dur='h';R.ed.replace(g)});
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecSum')).toContainText('0/1 pitches right');
  await expect(page.locator('#flRetry')).toBeVisible();await page.locator('#flRetry').click();
  // the right pitch with any note value passes: the rhythm isn't this layer
  await page.evaluate(()=>{const R=MusicApp._R(),g=JSON.parse(JSON.stringify(R.sub));g.staves[0].bars[0][0].dur='w';R.ed.replace(g)});
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecSum')).toContainText('1/1 pitches right');
  await page.screenshot({path:'docs/figux/learn-3-heads-checked.png'});
  await page.locator('#flNext').click();
  // beats 1–2 build on beat 1
  await expect(page.locator('#flStep')).toContainText('bar 1, beats 1–2');
  await expect(page.locator('#flShow text.head')).toHaveCount(2);
  await page.locator('#flGo').click();await tapStep(page);await page.locator('#flNext').click();
  // run through the rest of the noteheads; then rhythm shows the noteheads pale and asks for the rhythm
  for(let i=0;i<7;i++){await page.locator('#flGo').click();await tapStep(page);await expect(page.locator('#frecSum')).toContainText('100%');await page.locator('#flNext').click()}
  await expect(page.locator('#flStep')).toContainText('Rhythm');await expect(page.locator('#flStep')).toContainText('bar 1, beat 1');
  await expect(page.locator('#flShow text.head').first()).toHaveAttribute('fill','#a3adbb');
  await page.screenshot({path:'docs/figux/learn-4-rhythm-see.png'});
  await page.locator('#flGo').click();
  await expect(page.locator('.flearn-guide text.head')).toHaveCount(1); // the noteheads learnt, pale, above the answer
  await page.evaluate(()=>{const R=MusicApp._R(),g=JSON.parse(JSON.stringify(R.sub));g.staves[0].bars[0][0].dur='h';R.ed.replace(g)});
  await page.locator('#frecCheck').click();await expect(page.locator('#frecSum')).toContainText('0/1 rhythms right');
  // skip ahead: the whole figure is recalled as before, and that is what counts
  await page.locator('#flSkip').click();
  await page.locator('#flSkipAll').click();
  await expect(page.locator('.flearn-done')).toBeVisible();
  await expect(page.locator('.med-score svg')).toBeVisible();
  await page.evaluate(()=>{const R=MusicApp._R();R.ed.replace(JSON.parse(JSON.stringify(R.fig)))});
  await page.locator('#frecCheck').click();await expect(page.locator('#frecPct')).toHaveText('100%');
  expect(await page.evaluate(()=>S.learned[1])).toBe(true);
  expect(errors).toEqual([]);
});


const stepKeys=()=>MusicApp._R().learn.steps.map(s=>s.layer+':'+s.b0+'-'+s.b1+':'+(s.t1>1e8?'end':s.t1));

test('settings: chunk of 2 beats or a bar, and the layer order, change the steps; figures only drill learns too',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figMode:'"tap"',figLearn:learnOn({chunk:'2',order:['heads','rhythm','sig','expr','name']})}});
  let st=await page.evaluate(stepKeys);
  expect(st.slice(0,5)).toEqual(['heads:0-0:32','heads:0-0:end','heads:1-1:32','heads:1-1:end','heads:0-1:end']);
  expect(st[st.length-2]).toBe('sig:0-0:end');
  await page.evaluate(()=>{const p=MusicApp._learn.learnPrefs();p.chunk='bar';MusicApp._learn.setLearnPrefs(p)});
  st=await page.evaluate(()=>MusicApp._learn.buildSteps(MusicApp._R().fig,MusicApp._learn.learnPrefs()).map(s=>s.layer+':'+s.b0+'-'+s.b1));
  expect(st.slice(0,2)).toEqual(['heads:0-0','heads:0-1']);
  // in the write mode the step's pad has just that step's bars, with the pale guide above it
  await page.locator('[data-mode="write"]').click();
  await page.locator('#flGo').click();
  await expect(page.locator('#flIn .mpad > svg')).toBeVisible();
  await page.screenshot({path:'docs/figux/learn-5-write-step.png'});
  // figures only: a figure not yet learnt starts with its steps there too
  await page.evaluate(()=>{FIGDRILL={i:0};loadTask()});
  await expect(page.locator('#flStep')).toBeVisible();
});

test('the settings panel: on/off, chunk size and reordering the layers',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figLearn:learnOn()}});
  await page.evaluate(()=>{document.getElementById('setModal').hidden=false});
  const box=page.locator('#sFigLearn');
  await box.locator('[data-chunk="2"]').click();
  await box.locator('[data-down="0"]').click();  // clef/key/time after the noteheads
  const p=await page.evaluate(()=>MusicApp._learn.learnPrefs());
  expect(p.chunk).toBe('2');expect(p.order.slice(0,2)).toEqual(['heads','sig']);
  await expect(box.locator('#sFigOrder li').first()).toContainText('1. Noteheads');
  await box.locator('[data-on="0"]').click();
  expect(await page.evaluate(()=>MusicApp._learn.learnPrefs().on)).toBe(false);
  await box.locator('#sFigOrderReset').click();
  expect(await page.evaluate(()=>MusicApp._learn.learnPrefs().order[0])).toBe('sig');
});
});
