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

// a first visit by a link straight to a page: no opening, no onboarding (and not marked seen), no add-ons banner
for(const [hash,cls] of [['#maths','view-maths'],['#guide','view-guide']])
  test('a first-time visitor opening '+hash+' lands straight on it',async({page})=>{
    await page.addInitScript(b=>{window.__addonsBanner=1;window.__mathsBanks=b;if(!sessionStorage.getItem('__fresh')){sessionStorage.setItem('__fresh','1');localStorage.clear()}},BANK);
    const t0=Date.now();
    await page.goto('./'+hash);
    await expect(page.locator('body')).toHaveClass(new RegExp(cls),{timeout:2000});
    expect(Date.now()-t0).toBeLessThan(2000);
    if(hash==='#maths')await expect(page.locator('#mxGo')).toBeVisible({timeout:2000});
    await page.waitForTimeout(1800); // past the banner's retry
    await expect(page.locator('#intro')).toHaveCount(0);
    await expect(page.locator('#howto')).toBeHidden();
    await expect(page.locator('#addonsBanner')).toHaveCount(0);
    expect(await page.evaluate(()=>[RecallIntro.deepLink('',location.hash),localStorage.getItem('essayRecall2.seen')])).toEqual([true,null]);
    // the home page, next time: onboarding shows then
    await page.goto('./');await page.waitForFunction(()=>typeof task!=='undefined'&&task);
    await expect(page.locator('#howto')).toBeVisible();
  });
