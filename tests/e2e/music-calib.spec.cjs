'use strict';
/* "Train the reader on my writing": from the ⋯ menu, write symbols in the boxes and a figure on the pad, then save
   one JSON file (share sheet with a File where supported, otherwise a download). All music is synthetic. */
const {test,expect}=require('@playwright/test');
const fs=require('fs');
const {openMusic:openApp}=require('../helpers/page.cjs');

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const FIGS={fa1:{id:'fa1',key:0,time:[3,4],bars:1,staves:[{name:'Viola',clef:'alto',bars:[[{dur:'q',dots:0,notes:[n('C',4)]},{dur:'q',dots:0,notes:[n('D',4)]},{dur:'q',dots:0,notes:[n('E',4)]}]]}]}};
const ESSAY='The viola rises by step (Fig. 1) [[fig:fa1]] and the mood lifts.';
const seed=()=>({lib:[{id:'m1',title:'Music essay',text:ESSAY,kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g:1,ti:0,learned:[],started:true}});

// draw a small crotchet-like mark in box k of the symbol stave (staff-space geometry from calib.js)
async function writeInBox(page,k){
  const cv=page.locator('#calModal .calpad canvas');
  await cv.scrollIntoViewIfNeeded();const box=await cv.boundingBox();
  const {BOXW,X0}=await page.evaluate(()=>({BOXW:MusicCalib.boxW(),X0:MusicCalib.X0}));
  const W=X0*2+BOXW*4,u=box.width/W,top=4.5;
  const X=s=>box.x+(X0+k*BOXW+s)*u,Y=s=>box.y+(top+s)*u;
  await page.mouse.move(X(2.5),Y(2.5));await page.mouse.down();
  for(const[a,b]of [[3.2,2.2],[3.4,2.6],[2.8,3],[2.4,2.7],[3.3,2.5]])await page.mouse.move(X(a),Y(b),{steps:3});
  await page.mouse.up();
  await page.mouse.move(X(3.4),Y(2.5));await page.mouse.down();await page.mouse.move(X(3.4),Y(-0.6),{steps:6});await page.mouse.up();
}

test('collect samples from the menu and save them as one JSON file',async({page})=>{
  const errors=await openApp(page,{seed:seed()});
  // revision 2: in the ⋯ menu (shown on every screen size)
  await page.locator('#btnMore').click();
  await expect(page.locator('#mCalib')).toHaveText('Train the reader on my writing');
  await page.locator('#mCalib').click();
  await expect(page.locator('#calModal')).toBeVisible();
  await expect(page.locator('#moreMenu')).toBeHidden();
  await page.locator('#calGo').click();
  await expect(page.locator('#calBody')).toContainText('crotchet');
  await writeInBox(page,0);await writeInBox(page,1);
  await page.locator('#calHeadNav [data-a="next"]').click();
  await expect(page.locator('#calBody')).toContainText('minim');
  await writeInBox(page,2);
  // jump to the figure (the last step): the normal writing pad with the figure's staves
  const nPrompts=await page.evaluate(()=>MusicCalib.state().prompts.length);
  await page.evaluate(n=>MusicCalib.go(n),nPrompts);
  await expect(page.locator('#calBody')).toContainText('Fig. 1');
  await expect(page.locator('#calModal .mpad > svg')).toBeVisible();
  await page.locator('#calModal .calpad .mpad').evaluate(e=>e.scrollIntoView({block:'start'}));const pad=await page.locator('#calModal .calpad .mpad').boundingBox();
  await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.5);await page.mouse.down();await page.mouse.move(pad.x+pad.width*.42,pad.y+pad.height*.2,{steps:5});await page.mouse.up();
  await page.locator('#calHeadNav [data-a="next"]').click();
  await expect(page.locator('#calBody')).toContainText('Dense bars 1 of');   // the dense bars come after the figures
  await page.evaluate(()=>{const s=MusicCalib.state();MusicCalib.go(s.prompts.length+1+MusicCalib.DENSE.length*2)});
  await expect(page.locator('#calBody')).toContainText('All done');
  // no file sharing in this browser: a download named recallhsc-music-samples-<date>-<time>.json
  await page.evaluate(()=>{navigator.canShare=undefined});
  const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#calSave2').click()]);
  expect(dl.suggestedFilename()).toMatch(/^recallhsc-music-samples-\d{8}-\d{4}\.json$/);
  const data=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
  expect(data.format).toBe('recallhsc-music-samples');
  expect(data.samples.map(s=>s.label+':'+s.rep)).toEqual(['quarter_note:0','quarter_note:1','half_note:2']);
  const s0=data.samples[0].strokes.flat();
  expect(Math.min(...s0.map(p=>p[0]))).toBeGreaterThan(1.5);expect(Math.max(...s0.map(p=>p[0]))).toBeLessThan(4.5); // box units
  expect(Math.min(...s0.map(p=>p[1]))).toBeLessThan(0);expect(Math.max(...s0.map(p=>p[1]))).toBeGreaterThan(2);
  expect(data.figures.length).toBe(1);expect(data.figures[0].figure.staves[0].clef).toBe('alto');expect(data.figures[0].layout.systems.length).toBeGreaterThan(0);
  // with file sharing (iPad): the share sheet gets one File of the same name
  const shared=await page.evaluate(async()=>{let got=null;navigator.canShare=o=>!!(o&&o.files);navigator.share=async o=>{got={name:o.files[0].name,type:o.files[0].type,len:(await o.files[0].text()).length}};const r=await MusicCalib.save();return{r,got}});
  expect(shared.r).toBe('shared');expect(shared.got.name).toMatch(/^recallhsc-music-samples-\d{8}-\d{4}\.json$/);expect(shared.got.type).toBe('application/json');
  // the draft survives closing; nothing in the app's own data changed
  await page.locator('#calClose').click();await expect(page.locator('#calModal')).toBeHidden();
  const keys=await page.evaluate(()=>Object.keys(localStorage).filter(k=>/calib/i.test(k)));
  expect(keys).toEqual(['recallhsc.musicCalib.v1']);
  expect(errors).toEqual([]);
});

test('on a phone the entry is in the ⋯ menu',async({page})=>{
  await page.setViewportSize({width:390,height:800});
  const errors=await openApp(page,{seed:seed()});
  await page.locator('#btnMore').click();
  await expect(page.locator('#mCalib')).toHaveText('Train the reader on my writing');
  await page.locator('#mCalib').click();
  await expect(page.locator('#calModal')).toBeVisible();
  await expect(page.locator('#moreMenu')).toBeHidden();
  await expect(page.locator('#calBody')).toContainText('4 times');
  expect(errors).toEqual([]);
});

test('dense bars: each original passage is engraved above a blank stave and written twice, neat then fast',async({page})=>{
  test.setTimeout(150000);
  const errors=await openApp(page,{seed:seed()});
  await page.locator('#btnMore').click();await page.locator('#mCalib').click();
  await page.locator('#calDense').click();
  await expect(page.locator('#calBody')).toContainText('Dense bars 1 of');
  await expect(page.locator('#calBody')).toContainText('neatly');
  await expect(page.locator('#calModal .caldense svg').first()).toBeVisible({timeout:120000});   // engraved by Verovio
  await expect(page.locator('#calModal .calpad .mpad > svg')).toBeVisible();
  await page.locator('#calModal .calpad .mpad').evaluate(e=>e.scrollIntoView({block:'start'}));const pad=await page.locator('#calModal .calpad .mpad').boundingBox();
  for(const fx of [.3,.5]){await page.mouse.move(pad.x+pad.width*fx,pad.y+pad.height*.5);await page.mouse.down();await page.mouse.move(pad.x+pad.width*(fx+.02),pad.y+pad.height*.25,{steps:5});await page.mouse.up()}
  await page.locator('#calHeadNav [data-a="next"]').click();
  await expect(page.locator('#calBody')).toContainText('messiest');
  await expect(page.locator('#calBody')).toContainText('Dense bars 1 of');
  await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.5);await page.mouse.down();await page.mouse.move(pad.x+pad.width*.45,pad.y+pad.height*.3,{steps:4});await page.mouse.up();
  const x=await page.evaluate(()=>{MusicCalib.go(MusicCalib.state().step);return MusicCalib._build()});
  expect(x.dense.map(d=>d.passage+':'+d.take)).toEqual(['d1:neat','d1:fast']);
  expect(x.dense[0].strokes.length).toBe(2);expect(x.dense[0].elements.some(e=>e.cls==='tremolo_3')).toBe(true);
  expect(x.dense[0].layout.systems[0].bars.length).toBe(2);
  expect(errors).toEqual([]);
});

/* iPad (portrait 820×1180, landscape 1180×820, and both with Safari's toolbars taking height): on every writing screen
   the action bar (Back, Undo, Clear, Skip, Next / Finish and submit) and Save are on screen without scrolling; the last
   dense-bars take offers "Finish and submit", which opens the save at once; dense bars alone can be saved. */
const IPAD_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
for(const [w,hgt] of [[820,1180],[1180,820],[1180,740]]){
test.describe(`iPad ${w}×${hgt}`,()=>{
test.use({viewport:{width:w,height:hgt},userAgent:IPAD_UA,hasTouch:true});
test('the action bar is always visible on every writing screen, and the last take finishes and saves',async({page})=>{
  test.setTimeout(150000);
  const errors=await openApp(page,{seed:seed()});
  await page.evaluate(()=>MusicCalib.open());
  await page.locator('#calGo').click();
  const inView=async sel=>{const r=await page.locator(sel).boundingBox();expect(r,sel).not.toBeNull();expect(r.y,sel).toBeGreaterThanOrEqual(0);expect(r.y+r.height,sel).toBeLessThanOrEqual(hgt)};
  const np=await page.evaluate(()=>MusicCalib.state().prompts.length),total=np+1+8;
  for(const step of [0,np-1,np,np+1,np+2,np+5,total-1]){
    await page.evaluate(n=>MusicCalib.go(n),step);
    await expect(page.locator('#calModal .calpad canvas, #calModal .calpad .mpad').first()).toBeVisible();
    for(const a of ['back','undo','clear','skip','next'])await inView(`#calHeadNav [data-a="${a}"]`);
    await inView('#calSave');
    await expect(page.locator('#calHeadNav [data-a="next"]')).toHaveText(step===total-1?'Finish and submit':'Next');
  }
  // the last take: write, then Finish and submit -> the end screen and the share sheet with the file
  await page.evaluate(()=>{window.__shared=null;navigator.canShare=o=>!!(o&&o.files);navigator.share=async o=>{window.__shared=o.files[0].name}});
  await page.locator('#calModal .calpad .mpad').evaluate(e=>e.scrollIntoView({block:'start'}));const pad=await page.locator('#calModal .calpad .mpad').boundingBox();
  await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.4);await page.mouse.down();await page.mouse.move(pad.x+pad.width*.45,pad.y+pad.height*.2,{steps:4});await page.mouse.up();
  await page.locator('#calHeadNav [data-a="next"]').click();
  await expect(page.locator('#calBody')).toContainText('All done');
  await expect.poll(()=>page.evaluate(()=>window.__shared)).toMatch(/^recallhsc-music-samples-\d{8}-\d{4}\.json$/);
  await inView('#calSave2');await expect(page.locator('#calSave2')).toHaveText('Submit');
  await expect(page.locator('#calBody')).toContainText('training computer');
  expect(errors).toEqual([]);
});
});
}

test('dense bars alone can be saved (no symbols or figures written)',async({page})=>{
  const errors=await openApp(page,{seed:seed()});
  await page.evaluate(()=>MusicCalib.open());
  await page.locator('#calDense').click();
  await expect(page.locator('#calModal .calpad .mpad > svg')).toBeVisible();
  await page.locator('#calModal .calpad .mpad').evaluate(e=>e.scrollIntoView({block:'start'}));const pad=await page.locator('#calModal .calpad .mpad').boundingBox();
  await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.4);await page.mouse.down();await page.mouse.move(pad.x+pad.width*.45,pad.y+pad.height*.2,{steps:4});await page.mouse.up();
  const r=await page.evaluate(async()=>{let got=null;navigator.canShare=o=>!!(o&&o.files);navigator.share=async o=>{got=JSON.parse(await o.files[0].text())};const r=await MusicCalib.save();return{r,dense:got&&got.dense.length}});
  expect(r).toEqual({r:'shared',dense:1});
  expect(errors).toEqual([]);
});

test('the Eraser removes a stroke, and Submit is in the header on every step',async({page})=>{
  await openApp(page,{seed:seed()});
  await page.locator('#btnMore').click();await page.locator('#mCalib').click();
  await expect(page.locator('#calSave')).toHaveText('Submit');
  await page.locator('#calGo').click();
  await writeInBox(page,0);await writeInBox(page,1);
  expect(await page.evaluate(()=>document.querySelectorAll('#calModal canvas').length)).toBe(1);
  await page.locator('#calHeadNav [data-a="erase"]').click();
  await expect(page.locator('#calHeadNav [data-a="erase"]')).toHaveText('Eraser on');
  await writeInBox(page,0);   // drawn with the eraser on: rubs out the strokes it touches in box 1
  await page.locator('#calHeadNav [data-a="erase"]').click();
  await page.locator('#calHeadNav [data-a="next"]').click();
  const rows=await page.evaluate(()=>JSON.parse(localStorage.getItem('recallhsc.musicCalib.v1')).rows[0].length);
  expect(rows).toBe(2);   // box 2's two strokes stay; box 1's are gone
  await expect(page.locator('#calSave')).toBeVisible();
});

test('a draft saved by an older version (no dense bars yet) opens the dense bars with the bar and Next',async({page})=>{
  await openApp(page,{seed:seed()});
  await page.evaluate(()=>localStorage.setItem('recallhsc.musicCalib.v1',JSON.stringify({v:1,step:-1,rows:{0:[[[1,1],[2,2]]]},figures:[],lastStep:0})));
  await page.locator('#btnMore').click();await page.locator('#mCalib').click();
  await page.locator('#calDense').click();
  await expect(page.locator('#calBody')).toContainText('Dense bars 1 of');
  await expect(page.locator('#calHeadNav [data-a="next"]')).toBeVisible();
  await expect(page.locator('#calHeadNav [data-a="next"]')).toBeVisible();
  await expect(page.locator('#calBuild')).not.toContainText('error');
});
