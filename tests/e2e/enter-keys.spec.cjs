'use strict';
/* Enter in the typing box: Shift+Enter is always a new line; in an answer of more than one paragraph Enter starts a new
   paragraph and Enter twice checks; otherwise Enter checks. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const lib=[{id:'mp',title:'Two paragraphs',text:'Alpha one here. Beta two here.\n\nGamma three here. Delta four here.',kind:'essay',updated:1}];

test('a whole essay: Enter starts a paragraph, Enter twice checks; Shift+Enter is a new line',async({page})=>{
  const errors=await openApp(page,{seed:{lib,active:'mp'}});
  await page.evaluate(()=>{SET.study='essay';loadTask()});
  await expect.poll(()=>page.evaluate(()=>task&&task.drill)).toBe('essay');
  await page.locator('#ta').focus();
  await page.keyboard.type('Alpha one here. Beta two here.');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(()=>phase)).toBe('type');
  expect(await page.evaluate(()=>taAll())).toContain('\n');
  await expect(page.locator('#typed')).toContainText('Beta two here.\n');
  await page.keyboard.type('Gamma three here.');
  await page.keyboard.press('Shift+Enter');
  expect(await page.evaluate(()=>phase)).toBe('type');
  await page.keyboard.type('Delta four here.');
  await page.keyboard.press('Enter');await page.keyboard.press('Enter');
  await expect.poll(()=>page.evaluate(()=>phase)).not.toBe('type');
  // marked as one run of words (the line breaks are only for you); the opening word is given by the prompt
  expect(await page.evaluate(()=>typed)).toMatch(/one here. Beta two here. Gamma three here. Delta four here.$/);
  expect(errors).toEqual([]);
});

test('one sentence: Shift+Enter does not check; Enter checks',async({page})=>{
  const errors=await openApp(page);
  await page.locator('#ta').focus();
  await page.keyboard.type('some words');
  await page.keyboard.press('Shift+Enter');
  expect(await page.evaluate(()=>phase)).toBe('type');
  await page.keyboard.press('Enter');
  await expect.poll(()=>page.evaluate(()=>phase)).not.toBe('type');
  expect(errors).toEqual([]);
});
