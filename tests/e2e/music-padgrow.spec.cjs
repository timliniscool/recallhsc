'use strict';
/* The writing pad never runs out of room (iPad sizes): writing in the last system adds another below it, the strokes
   written there are kept (practice and "Train the reader on my writing") and read as part of the figure. */
const {test,expect}=require('@playwright/test');
const {openMusic:openApp,NS}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');

const n=(step,oct)=>({step,oct,alter:0,tie:false});
const FIGS={g2:{id:'g2',key:0,time:[4,4],bars:2,staves:[{name:'Violin',clef:'treble',bars:[[{dur:'q',dots:0,notes:[n('A',4)]},{dur:'q',dots:0,notes:[n('B',4)]},{dur:'h',dots:0,notes:[n('C',5)]}],[{dur:'h',dots:0,notes:[n('G',4)]},{dur:'q',dots:0,notes:[n('E',4)]},{dur:'q',dots:0,notes:[n('F',4)]}]]}]}};
const seed={lib:[{id:'m1',title:'Music essay',text:'The violin climbs (Fig. 1) [[fig:g2]] then falls.',kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g:1,ti:0,learned:[],started:true}};
const IPAD_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

// a short pencil-like stroke on the top stave of the pad's last system (scrolled into view first)
async function writeInLast(page,padSel,getL){
  const L=await page.evaluate(getL),last=L.systems[L.systems.length-1],y=last.staves[0].top+2;
  let box=await page.locator(padSel).boundingBox();const u=box.width/L.W;
  await page.evaluate(([sel,yy])=>{const el=document.querySelector(sel);const r=el.getBoundingClientRect();const t=r.top+yy;
    if(t<80||t>innerHeight-140){let p=el.parentElement;while(p&&!(/(auto|scroll)/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight))p=p.parentElement;(p||document.scrollingElement).scrollBy(0,t-innerHeight/2)}},[padSel,y*u]);
  box=await page.locator(padSel).boundingBox();
  await page.mouse.move(box.x+box.width*.5,box.y+(y-1)*u);await page.mouse.down();await page.mouse.move(box.x+box.width*.53,box.y+(y+1)*u,{steps:5});await page.mouse.up();
}

for(const [w,h] of [[820,1180],[1180,820]]){
test.describe(`iPad ${w}×${h}`,()=>{
test.use({viewport:{width:w,height:h},userAgent:IPAD_UA,hasTouch:true});

test('figure recall: writing in the last system adds another; ink run on into it is read as the next bar',async({page})=>{
  const errors=await openApp(page,{seed,raw:{figMode:'"write"',figHints:JSON.stringify({g2:'b'})}});
  await expect(page.locator('.mpad > svg').first()).toBeVisible();
  const getL=()=>MusicApp._R().pad.layout;
  const L0=await page.evaluate(getL);
  expect(L0.systems.filter(s=>s.extra).length).toBe(1);                       // always one empty system to spare
  for(let k=1;k<=2;k++){await writeInLast(page,'.mpad',getL);await expect.poll(()=>page.evaluate(()=>MusicApp._R().pad.layout.systems.length)).toBe(L0.systems.length+k)}
  await expect(page.locator('#frecCheck')).toBeInViewport();
  // bar 1 on the figure's system, bar 2 run on into the first extra system: still 100%
  const fig=M.normalise(FIGS.g2),fake=JSON.parse(JSON.stringify(L0)),b1=fake.systems[0].bars[1],ex=fake.systems[L0.base];
  fake.systems[0].bars=[fake.systems[0].bars[0]];ex.bars=[{b:1,x0:ex.prefix+.2,x1:ex.prefix+.2+(b1.x1-b1.x0),pre:0,BT:64,slots:[]}];
  const strokes=ink(M,fig,fake,{seed:3,barlines:true});
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),strokes);
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum b')).toHaveText('100%');
  // the writing stays on the pad, the extra system included, and the marking covers it all
  const vb=await page.locator('.mpad .mpad-marks').getAttribute('viewBox');
  expect(+vb.split(' ')[3]).toBeGreaterThan(L0.systems[L0.base].y+4);   // down to the extra system written in
  expect(errors).toEqual([]);
});

test('dense bars: the pad grows and the strokes in the new system are saved with its layout',async({page})=>{
  const errors=await openApp(page,{seed});
  await page.evaluate(()=>MusicCalib.open());await page.locator('#calDense').click();
  await expect(page.locator('#calModal .calpad .mpad > svg').first()).toBeVisible();
  const getL=()=>MusicCalib.pad().layout,sel='#calModal .calpad .mpad';
  const L0=await page.evaluate(getL);expect(L0.systems.filter(s=>s.extra).length).toBe(1);
  for(let k=1;k<=3;k++){await writeInLast(page,sel,getL);await expect.poll(()=>page.evaluate(()=>MusicCalib.pad().layout.systems.length)).toBe(L0.systems.length+k)}
  for(const a of ['back','undo','clear','skip','next'])await expect(page.locator(`#calHeadNav [data-a="${a}"]`)).toBeInViewport();
  await page.locator('#calHeadNav [data-a="next"]').click();
  await expect(page.locator('#calBody')).toContainText('messiest');
  const x=await page.evaluate(()=>MusicCalib._build());
  const d=x.dense.find(d=>d.take==='neat');expect(d.strokes.length).toBe(3);
  const extra=d.layout.systems.filter(s=>s.extra);expect(extra.length).toBe(4);   // three written in, one to spare
  expect(extra.every(s=>s.bars.length===0)).toBe(true);
  // every stroke sits on its own (extra) system, below the passage's own staves
  const ys=d.strokes.map(s=>Math.max(...s.map(p=>p[1])));expect(Math.min(...ys)).toBeGreaterThan(L0.systems[L0.base].y);
  // going back shows the ink again, with the room it needs
  await page.locator('#calHeadNav [data-a="back"]').click();
  await expect.poll(()=>page.evaluate(()=>MusicCalib.pad().layout.systems.length)).toBe(L0.systems.length+3);
  expect(errors).toEqual([]);
});
});
}
