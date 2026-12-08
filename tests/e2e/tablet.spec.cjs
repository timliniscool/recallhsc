'use strict';
/* Tablet mode (Settings > Display): on by default on tablets and phones, the barest page so typing keeps up. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const IPAD_UA='Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test('an iPad gets tablet mode: no motion, Low, no Don, no extra effects, no live statistics; the switch turns it all back on',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:820,height:1180},userAgent:IPAD_UA,hasTouch:true});
  const page=await ctx.newPage();
  const scripts=[];page.on('request',r=>{if(r.resourceType()==='script')scripts.push(r.url())});
  await openApp(page,{bare:'auto',raw:{hw:'0'}}); // typing, not handwriting
  const s=await page.evaluate(()=>{const b=document.body.classList;return{bare:b.contains('bare'),reduce:b.contains('reduce'),low:b.contains('gfx-low'),fx:FX.mode(),live:LiveLine.on(),fx3:!!self.FX3,petStub:!!Pet._stub,saved:SET.reduce}});
  expect(s).toEqual({bare:true,reduce:true,low:true,fx:'off',live:false,fx3:false,petStub:true,saved:null}); // the student's own motion choice is untouched
  expect(scripts.some(u=>/\/js\/(pet|fx3|fx4)\.js/.test(u))).toBe(false);
  // typing still works as usual
  const t=await page.evaluate(()=>task.text);await page.locator('#ta').fill(t);await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase==='ok'||phase==='review');
  // switched off in Settings: the effects and Don come back
  await page.evaluate(()=>openSettings());
  await page.evaluate(()=>document.querySelector('#sBare button[data-v="off"]').click()); // (on another Settings tab)
  await page.waitForFunction(()=>self.FX3&&!Pet._stub);
  expect(await page.evaluate(()=>[document.body.classList.contains('bare'),document.body.classList.contains('reduce'),FX.mode(),JSON.parse(localStorage.getItem('essayRecall2.settings')).bare])).toEqual([false,false,'full',false]);
  await ctx.close();
});

test('a computer keeps everything unless tablet mode is switched on',async({page})=>{
  await openApp(page,{bare:'auto'});
  expect(await page.evaluate(()=>[document.body.classList.contains('bare'),!!self.FX3])).toEqual([false,true]);
  await page.evaluate(()=>{SET.bare=true;applyA11y()});
  expect(await page.evaluate(()=>[document.body.classList.contains('bare'),FX.mode(),LiveLine.on()])).toEqual([true,'off',false]);
});
