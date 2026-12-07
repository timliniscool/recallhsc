'use strict';
/* Music essays: figures in the text, entering them, recalling them by tapping and by writing, the figures-only drill,
   and isolation from the main site's storage. All music is synthetic. */
const {test,expect}=require('@playwright/test');
const {openApp,NS}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const FIGS={fa1:{id:'fa1',key:0,time:[3,4],bars:1,staves:[{name:'Viola',clef:'alto',bars:[[{dur:'q',dots:0,notes:[n('C',4)]},{dur:'q',dots:0,notes:[n('D',4)]},{dur:'q',dots:0,notes:[n('E',4)]}]]}]},
  fb2:{id:'fb2',key:0,time:[2,4],bars:1,staves:[{name:'',clef:'treble',bars:[[{dur:'h',dots:0,notes:[n('G',4)]}]]}]}};
const ESSAY='The viola rises by step (Fig. 1) [[fig:fa1]] and the mood lifts.\n\nThe violins hold a long G (Fig. 2) [[fig:fb2]] while the cello falls.';
const seed=(g=1)=>({lib:[{id:'m1',title:'Music essay',text:ESSAY,kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g,ti:0,learned:[],started:true}});

test('the figure is its own step, right after the words that cite it',async({page})=>{
  await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  const t=await page.evaluate(()=>[SENTS.map(x=>x.role==='figure'?'FIG':x.text),SENTS.filter(x=>x.role==='figure').length]);
  expect(t[0].slice(0,3)).toEqual(['The viola rises by step (Fig. 1)','FIG','and the mood lifts.']);
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});
  await expect(page.locator('#chip')).toHaveText('Fig. 1');
  await expect(page.locator('.frec-cue')).toContainText('rises by step (Fig. 1)');
  await expect(page.locator('#typebox')).toBeHidden();
});

test('tap the figure in and check: right notes pass, a wrong one is marked',async({page})=>{
  const errors=await openApp(page,{seed:seed(1),raw:{figMode:'"tap"'}});
  await expect(page.locator('.med-score svg')).toBeVisible();
  // enter C F G (D and E wrong) with the keyboard: 67%, not a pass
  await page.locator('.med-score').focus();
  for(const k of ['c','f','g'])await page.keyboard.press(k);
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('2 wrong pitch');
  await expect(page.locator('#bRetry')).toBeVisible();
  await page.locator('#bRetry').click();
  await page.locator('.med-score').focus();
  for(const k of ['c','d','e'])await page.keyboard.press(k);
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum b')).toHaveText('100%');
  expect(await page.evaluate(()=>[S.learned[1],S.stats.figPass])).toEqual([true,1]);
  await page.locator('#bCont').click();
  await expect(page.locator('#chip')).not.toHaveText('Fig. 1');
  expect(errors).toEqual([]);
});

test('write the figure by hand: read, marked and shown over the writing',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout);
  const fig=M.normalise(FIGS.fa1),w=JSON.parse(JSON.stringify(fig));w.staves[0].bars[0][2].notes[0]=n('G',4); // last note wrong
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,w,L,{seed:4}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('2/3 right');
  // the ink stays on the pad, every note read is marked in place; the correct engraving is shown under it
  await expect(page.locator('.mpad .mpad-marks .mk')).toHaveCount(3);
  await expect(page.locator('.mpad .mk-near')).toHaveCount(1);
  await expect(page.locator('.frec-right')).toHaveCount(1);
});

test('the bar decoder is for Aural dictation only: never loaded or used for a figure written here',async({page})=>{
  const asked=[];page.on('request',r=>{if(/bardec\.json/.test(r.url()))asked.push(r.url())});
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  await page.evaluate(()=>{window.__BD__=0;const d=MusicBarDec.decode,l=MusicBarDec.load;MusicBarDec.decode=function(){window.__BD__++;return d.apply(this,arguments)};MusicBarDec.load=function(){window.__BD__++;return l.apply(this,arguments)}});
  const L=await page.evaluate(()=>MusicApp._R().pad.layout);
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,M.normalise(FIGS.fa1),L,{seed:4}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('right');
  expect(await page.evaluate(()=>window.__BD__)).toBe(0);
  expect(asked).toEqual([]);
});

test('the symbol classifier loads on the first Check (not with the page) and helps read the writing',async({page})=>{
  const errors=await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  expect(await page.evaluate(()=>MusicSymNet.status())).toBe('idle');
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fa1);
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,fig,L,{seed:2}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('3/3 right');
  const last=await page.evaluate(()=>[MusicSymNet.status(),MusicSymNet.last]);
  expect(last[0]).toBe('ready');expect(last[1].model).toBe(true);expect(last[1].timing.length).toBe(1);
  console.log(`symnet in the browser: model load ${last[1].loadMs} ms, per-stave batch ${last[1].timing.map(t=>t.ms+' ms ('+t.groups+' groups)').join(', ')}`);
  // a second check reuses the loaded session: time a few more stave batches
  const more=await page.evaluate(async s=>{const R=MusicApp._R(),out=[];for(let i=0;i<5;i++){const r=await MusicSymNet.readInk(s,R.pad.layout,R.fig,{hint:'a'});out.push(...r.model.timing.map(t=>t.ms))}return out},ink(M,fig,L,{seed:3}));
  console.log('symnet per-stave batch, warm: '+more.join(', ')+' ms');
  expect(errors).toEqual([]);
});

test.describe('without the symbol model',()=>{
test.use({serviceWorkers:'block'}); // so the route below sees the model requests
test('(blocked or offline) the writing is read exactly as by the rules alone',async({page})=>{
  await page.route('**/js/music/model/**',r=>r.abort());
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout);
  const fig=M.normalise(FIGS.fa1),w=JSON.parse(JSON.stringify(fig));w.staves[0].bars[0][1].notes[0]=n('F',4);
  const strokes=ink(M,w,L,{seed:4}),rules=M.match(fig,M.readInk(strokes,L,fig,{hint:'a'}).fig);
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),strokes);
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum b')).toHaveText(rules.pct+'%');
  expect(await page.evaluate(()=>[MusicSymNet.status(),MusicSymNet.last.model,JSON.stringify(MusicApp._R().read.fig)])).toEqual(['failed',false,JSON.stringify(M.readInk(strokes,L,fig,{hint:'a'}).fig)]);
});
});

test('pencil strokes on the pad: a real pointer stroke is recorded; fingers are ignored once a pencil is used',async({page})=>{
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"',penSeen:'1'}});
  const box=await page.locator('.mpad').boundingBox();
  await page.evaluate(({x,y})=>{const el=document.querySelector('.mpad');const ev=(t,type,dx)=>el.dispatchEvent(new PointerEvent(t,{pointerId:type==='pen'?2:3,pointerType:type,clientX:x+dx,clientY:y,bubbles:true}));
    ev('pointerdown','touch',0);ev('pointermove','touch',30);ev('pointerup','touch',30);
    ev('pointerdown','pen',0);ev('pointermove','pen',20);ev('pointermove','pen',40);ev('pointerup','pen',40)},{x:box.x+box.width/2,y:box.y+box.height/2});
  expect(await page.evaluate(()=>MusicApp._R().pad.strokes.length)).toBe(1);
});

test('figures only: the drill cycles through every figure',async({page})=>{
  await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  await page.locator('#btnMore').click();await page.locator('#mFigDrill').click(); // revision 2: in the ⋯ menu (and the palette)
  await expect(page.locator('#chip')).toHaveText('Fig. 1 · drill 1/2');
  await page.locator('#btnSkip').click();
  await expect(page.locator('#chip')).toHaveText('Fig. 2 · drill 2/2');
  await page.locator('#bDrillX').click();
  await expect(page.locator('#chip')).not.toContainText('drill');
});

test('editing an essay: Insert figure puts a chip at the cursor and the token in the text',async({page})=>{
  await openApp(page,{seed:seed(0)});
  await page.evaluate(()=>openEssay('m1'));
  await expect(page.locator('#mgText .figchip')).toHaveCount(2);
  await expect(page.locator('#mgText .figchip').first()).toContainText('Fig. 1');
  // put the caret after "lifts." and insert a new figure
  await page.evaluate(()=>{const el=$('mgText'),w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let t;while((t=w.nextNode()))if(t.nodeValue.includes('lifts.'))break;
    const r=document.createRange();r.setStart(t,t.nodeValue.indexOf('lifts.')+6);r.collapse(true);el.focus();getSelection().removeAllRanges();getSelection().addRange(r)});
  await page.locator('.figins').nth(1).click();
  await expect(page.locator('#figModal')).toBeVisible();
  await page.locator('#figModal .med-score').focus();
  for(const k of ['a','b'])await page.keyboard.press(k);
  await page.locator('#figDone').click();
  await expect(page.locator('#mgText .figchip')).toHaveCount(3);
  const text=await page.evaluate(()=>$('mgText').value);
  expect(text).toMatch(/lifts\. \[\[fig:\w+\]\] /);
  await expect(page.locator('#mgText .figchip').nth(1)).toContainText('Fig. 2');
  await page.locator('#mgSave').click();
  const saved=await page.evaluate(()=>{const e=LIB.find(x=>x.id==='m1');const ids=RecallEngine.figIds(e.text);return[ids.length,MusicApp.getFig(ids[1]).staves[0].bars[0].length]});
  expect(saved).toEqual([3,2]);
});

test('storage is separate from the main site (same origin)',async({page})=>{
  await openApp(page,{seed:seed(0)});
  // the main site's data on the same origin
  await page.evaluate(()=>{localStorage.setItem('essayRecall2.lib',JSON.stringify([{id:'x1',title:'Main essay',text:'A main site essay.',kind:'essay'}]));localStorage.setItem('essayRecall2.settings','{"mode":"exact"}')});
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  expect(await page.evaluate(()=>[LIB.map(e=>e.id),SET.mode])).toEqual([['m1'],'standard']);
  await page.evaluate(()=>save());
  expect(await page.evaluate(()=>[localStorage.getItem('essayRecall2.lib'),localStorage.getItem('essayRecall2.settings'),Object.keys(localStorage).filter(k=>k.startsWith('essayRecall2.')).length])).toEqual([JSON.stringify([{id:'x1',title:'Main essay',text:'A main site essay.',kind:'essay'}]),'{"mode":"exact"}',2]);
  expect(NS).toBe('essayRecall2m.');
});

test('cloud sync is off on the music beta',async({page})=>{
  await openApp(page);
  await page.locator('#btnSettings').click();await page.locator('#tab-sync').click();
  await expect(page.locator('#syncBox')).toContainText('Cloud sync is off on the music beta');
  await expect(page.locator('#syLoad')).toHaveCount(0);
});

test('iPad landscape: Undo, Clear and Check stay on screen under the writing pad (sticky action bar)',async({page})=>{
  await page.setViewportSize({width:1180,height:740});
  await openApp(page,{seed:seed(1),raw:{figMode:'"write"'}});
  for(const hint of ['a','b','c']){
    await page.evaluate(([NS,h])=>localStorage.setItem(NS+'figHints',JSON.stringify({fa1:h})),[NS,hint]);
    await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
    await expect(page.locator('.mpad > svg')).toBeVisible();
    await expect(page.locator(`.frec-hint [data-hint="${hint}"]`)).toHaveAttribute('aria-checked','true');
    for(const id of ['#frecUndo','#frecClear','#frecCheck']){const r=await page.locator(id).boundingBox();expect(r.y+r.height,id+' '+hint).toBeLessThanOrEqual(740);expect(r.y).toBeGreaterThanOrEqual(0)}
  }
});
