'use strict';
/* Settings > Appearance > Classic design: remembers the choice and opens /recallhsc/legacy/; the main site then goes
   straight there (?new stays on the new design). */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
test('choosing the classic design opens it and is remembered',async({page})=>{
  await page.route('**/legacy/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>classic</title><p>classic'}));
  await openApp(page);
  await page.evaluate(()=>openSettings('display'));
  await expect(page.locator('#btnLegacy')).toBeVisible();
  await page.locator('#btnLegacy').click();
  await page.waitForURL(/\/legacy\/$/);
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2.design'))).toBe('legacy');
  await page.goto('../'); // the main site again: straight to the classic design
  await page.waitForURL(/\/legacy\/$/);
  await page.goto('../?new');
  await expect(page.locator('#ta')).toBeAttached();
});
