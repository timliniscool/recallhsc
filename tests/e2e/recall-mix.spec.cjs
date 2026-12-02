'use strict';
/* The recall mix on screen: scattered recalls (carry on from a cue), "Retry for retention" after a passed recall
   (no cue), confetti for a full paragraph and the whole essay, and Don's tips with his monocle. */
const {test,expect}=require('@playwright/test');
const {openApp,answer}=require('../helpers/page.cjs');
const goTo=(page,pred)=>page.evaluate(pred=>{const f=new Function('t','return '+pred);
  for(let g=0;g<SENTS.length;g++){const q=buildQueue(g),i=q.findIndex(t=>f(t));if(i>=0){S.g=g;S.ti=i;loadTask();return true}}return false},pred);

test('"carry on" shows the sentence before as a cue and asks for what comes next',async({page})=>{
  await openApp(page);
  expect(await goTo(page,"t.type==='mix'&&t.kind==='cont'")).toBe(true);
  const r=await page.evaluate(()=>({h:prompt.querySelector('h3').textContent,cue:prompt.querySelector('.contcue').textContent,chip:document.getElementById('chip').textContent,cueSent:SENTS[task.a-1].text,q:document.querySelector('#queue .q.cur').textContent}));
  expect(r.h).toContain('Carry on');expect(r.chip).toBe('Carry on');expect(r.q).toBe('Carry on');
  expect(r.cue).toContain(r.cueSent);
  expect(await answer(page)).toBe('review');
});

test('after a passed recall: Retry for retention, with no cue; no "again" step in the queue',async({page})=>{
  await openApp(page);
  expect(await goTo(page,"t.type==='para'&&t.rep===1")).toBe(true);
  expect(await page.evaluate(()=>queue.some(t=>t.rep===2))).toBe(false);
  expect(await answer(page)).toBe('review');
  await expect(page.locator('#bAgain')).toHaveText(/Retry for retention/);
  await page.locator('#bAgain').click();
  await expect(page.locator('#prompt')).toContainText('no cue this time');
  await expect(page.locator('#prompt .cue')).toHaveCount(0);
  // the next task has its cue back
  expect(await answer(page)).toBe('review');await page.locator('#bCont').click();
  expect(await page.evaluate(()=>retain)).toBe(false);
});

test('a full paragraph right first go: a little confetti; the whole essay: the big one and Don cheers',async({page})=>{
  await openApp(page);
  await goTo(page,"t.type==='para'&&t.rep===1");
  await page.evaluate(()=>{window.__conf=0;const o=document.body.appendChild.bind(document.body);document.body.appendChild=n=>{if(n.classList&&n.classList.contains('confetti'))__conf++;return o(n)}});
  expect(await answer(page)).toBe('review');
  expect(await page.evaluate(()=>__conf)).toBe(1);
  // the very last task of the essay
  await page.evaluate(()=>{S.g=SENTS.length-1;S.ti=buildQueue(S.g).length-1;loadTask()});
  expect(['review','ok']).toContain(await answer(page));
  await page.evaluate(()=>advance());
  expect(await page.evaluate(()=>[phase,__conf>=2])).toEqual(['done',true]);
  await expect(page.locator('#prompt')).toContainText('whole essay');
});

test('Don gives tips with his monocle, a different one each time',async({page})=>{
  await openApp(page);
  const a=await page.evaluate(()=>Pet._tip()),b=await page.evaluate(()=>Pet._tip());
  expect(a).toMatch(/did you know/);expect(b).toMatch(/did you know/);expect(a).not.toBe(b);
  // next session carries on with the next tip, rather than starting over
  const at=await page.evaluate(()=>localStorage.getItem('essayRecall2m.donTip'));expect(at).toBe('2');
});
