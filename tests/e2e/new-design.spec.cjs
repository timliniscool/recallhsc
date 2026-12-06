'use strict';
/* The classic design (/recallhsc/legacy/): Settings > App > Use the new design forgets the choice and goes back. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
test('the classic design can switch back to the new design',async({page})=>{
  await openApp(page,{raw:{design:'legacy'}});
  await page.route(/\/recallhsc\/\?|\/recallhsc\/$/,r=>r.request().isNavigationRequest()&&!/legacy/.test(r.request().url())?r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>new</title>'}):r.continue());
  await page.evaluate(()=>openSettings('app'));
  await page.locator('#btnNewDesign').click();
  await expect.poll(()=>page.evaluate(()=>{try{return localStorage.getItem('essayRecall2.design')}catch(e){return 'x'}})).toBe(null);
});
