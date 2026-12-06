'use strict';
/* Settings > Display > Graphics (Match device / High / Medium / Low), kept on each device; a description under every
   option; display settings never synced; the extra effects (js/fx2.js) on computers: rolling numbers, the Rubric guide
   revealing, the cursor light. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const SP=require('../../app/js/sync/sync.js').SYNC_PREFS;

test('display settings stay on each device: none of them is synced',()=>{
  for(const k of ['theme','motion','reduce','lite','hc','plainInput','fs','gfx'])expect(SP).not.toContain(k);
  expect(SP).toContain('mode');
});

test('Graphics: four choices with a description of the chosen one; kept in its own key; Match device is High on a computer',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  expect(await page.evaluate(()=>[FX2.level(),document.body.classList.contains('gfx-high')])).toEqual(['high',true]);
  await page.evaluate(()=>{document.getElementById('setModal').hidden=false;document.getElementById('tab-display').click()});
  await expect(page.locator('#sGfx button')).toHaveCount(4);
  await expect(page.locator('#sGfxD')).toContainText('High on computers');
  await expect(page.locator('#sThemeD')).toContainText('Follows your device');
  await page.locator('#sGfx [data-v="medium"]').click();
  await expect(page.locator('#sGfxD')).toContainText('numbers that roll');
  expect(await page.evaluate(()=>[localStorage.getItem('essayRecall2.gfx'),FX2.level(),'gfx' in JSON.parse(localStorage.getItem('essayRecall2.settings'))])).toEqual(['medium','medium',false]);
  await page.locator('#sTheme [data-v="dark"]').click();
  await expect(page.locator('#sThemeD')).toContainText('Easier on the eyes at night');
  // every two- or three-way setting in Settings says what each option does
  const missing=await page.evaluate(()=>[...document.querySelectorAll('#setModal .seg button')].filter(b=>!b.dataset.d).map(b=>b.closest('.seg').id+':'+b.dataset.v));
  expect(missing).toEqual([]);
});

test('High: the Rubric guide rises in, keywords get a marker sweep, the cursor light follows; Low: none of it',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setView('guide'));
  await expect.poll(()=>page.evaluate(()=>document.querySelectorAll('#gmain h1 .fx-w').length)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>document.querySelectorAll('#gmain .fx-mark').length+document.querySelectorAll('#gmain .fx-wait').length)).toBeGreaterThan(0);
  await page.mouse.move(600,400);await page.mouse.move(640,420);
  await expect(page.locator('.fx-light')).toHaveCount(1);
  await page.evaluate(()=>setGfx('low'));
  await page.mouse.move(700,420);
  await expect(page.locator('.fx-light')).toHaveCount(0);
  expect(await page.evaluate(()=>FX2.level())).toBe('off');
});

test('numbers roll to their new value',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setView('stats'));
  const seen=await page.evaluate(async()=>{const el=document.getElementById('wordsLeft');el.textContent='0';await new Promise(r=>setTimeout(r,30));
    const out=[];el.textContent='500';for(let i=0;i<8;i++){await new Promise(r=>setTimeout(r,60));out.push(el.textContent)}return out});
  expect(seen.some(v=>v!=='500'&&v!=='0')).toBe(true);
  expect(seen[seen.length-1]).toMatch(/^\d[\d,]*$/); // it lands on a whole number (the page may have put in the real count meanwhile)
});

test('picking an essay from the sidebar takes you to Memorise, even from Stats or the Rubric guide',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  for(const v of ['stats','guide']){
    await page.evaluate(v=>setView(v),v);
    await page.locator('.eitem[data-sw]').first().click();
    await expect.poll(()=>page.evaluate(()=>SET.view)).toBe('mem');
  }
});
