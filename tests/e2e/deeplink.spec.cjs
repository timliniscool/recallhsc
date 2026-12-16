'use strict';
/* A link straight to a page (#guide, #stats) opens on it, on a fresh load; an old #maths link goes to HSC Question Bank. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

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

test('an old #maths link goes to HSC Question Bank, keeping its part',async({page})=>{
  const went=[];await page.route('https://timliniscool.github.io/hsc/**',r=>{went.push(r.request().url());r.fulfill({body:'<p>HSC Question Bank</p>',contentType:'text/html'})});
  await page.goto('./#maths/flagged');
  await expect.poll(()=>page.url()).toBe('https://timliniscool.github.io/hsc/#maths/flagged'); // the request itself carries no hash
  expect(went.length).toBeGreaterThan(0);
});

test('an unknown hash goes home',async({page})=>{
  await openApp(page,{url:'./#nowhere',seed:{settings:{view:'guide'}}});
  await expect(page.locator('body')).toHaveClass(/view-mem/);
});

// a first visit by a link straight to a page: no opening, no onboarding (and not marked seen)
for(const [hash,cls] of [['#guide','view-guide'],['#stats','view-stats']])
  test('a first-time visitor opening '+hash+' lands straight on it',async({page})=>{
    await page.addInitScript(()=>{if(!sessionStorage.getItem('__fresh')){sessionStorage.setItem('__fresh','1');localStorage.clear()}});
    const t0=Date.now();
    await page.goto('./'+hash);
    await expect(page.locator('body')).toHaveClass(new RegExp(cls),{timeout:2000});
    expect(Date.now()-t0).toBeLessThan(2000);
    await expect(page.locator('#intro')).toHaveCount(0);
    await expect(page.locator('#howto')).toBeHidden();
    expect(await page.evaluate(()=>[RecallIntro.deepLink('',location.hash),localStorage.getItem('essayRecall2.seen')])).toEqual([true,null]);
    // the home page, next time: onboarding shows then
    await page.goto('./');await page.waitForFunction(()=>typeof task!=='undefined'&&task);
    await expect(page.locator('#howto')).toBeVisible();
  });
