'use strict';
/* Don is left out on phones (the typing box needs the room) but stays on tablets and computers. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

test('no Don on a phone, and the app still works',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'});
  const page=await ctx.newPage();const errors=await openApp(page);
  await expect(page.locator('#pet')).toBeHidden();
  expect(await page.evaluate(()=>Pet.phone)).toBe(true);
  await page.locator('#chRow .ch[data-ok="1"]').first().click(); // phones answer by tapping; events still reach Don's stub
  expect(errors).toEqual([]);
  await ctx.close();
});

test('Don stays on an iPad',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,
    userAgent:'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'});
  const page=await ctx.newPage();await openApp(page);
  await expect(page.locator('#petCv')).toBeVisible();
  expect(await page.evaluate(()=>!!Pet.phone)).toBe(false);
  await ctx.close();
});
