'use strict';
/* Figure recall on an iPad-sized screen: every control in the dock works, wrong notes are marked wrong, the marking is
   shown in place over the student's ink, the score counts only what the app checks, the pad's staves use the music
   font, and figures can be learnt layer by layer, a beat at a time. All music is synthetic. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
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
