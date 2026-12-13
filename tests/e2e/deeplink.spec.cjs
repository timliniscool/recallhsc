'use strict';
/* A link straight to a page (#guide, #maths, #maths/flagged�) opens on it, on a fresh load. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const BANK=[{course:'adv',questions:[{id:'dl0001',course:'adv',topic:'Calculus',subtopic:null,level:1,marks:null,source:'HSC',ref:'2019 Q1',oos:false,body:'<p>Find $1+1$.</p>'}]}];

test('#stats opens Stats',async({page})=>{
  await openApp(page,{url:'./#stats'});
  await expect(page.locator('body')).toHaveClass(/view-stats/);
  expect(await page.evaluate(()=>location.hash)).toBe('#stats');
});

test('#guide opens the Rubric guide',async({page})=>{
  await openApp(page,{url:'./#guide'});
  await expect(page.locator('body')).toHaveClass(/view-guide/);
  expect(await page.evaluate(()=>location.hash)).toBe('#guide');
});

test('#maths opens the Maths page with the add-on off, for this visit only; #maths/flagged opens Flagged',async({page})=>{
  await page.addInitScript(b=>{window.__mathsBanks=b},BANK);
  await openApp(page,{url:'./#maths/flagged'});
  await expect(page.locator('body')).toHaveClass(/view-maths/);
  await expect(page.locator('.mx-tab[data-tab="flag"]')).toHaveAttribute('aria-selected','true');
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2.maths'))).toBeNull(); // Settings unchanged
  await page.locator('.mx-tab[data-tab="pick"]').click();
  expect(await page.evaluate(()=>location.hash)).toBe('#maths');
  const n=await page.evaluate(()=>history.length);
  await page.locator('.mx-tab[data-tab="done"]').click();
  expect(await page.evaluate(()=>[location.hash,history.length])).toEqual(['#maths/ticked',n]); // no new history
});

test('an unknown hash goes home',async({page})=>{
  await openApp(page,{url:'./#nowhere',seed:{settings:{view:'guide'}}});
  await expect(page.locator('body')).toHaveClass(/view-mem/);
});
