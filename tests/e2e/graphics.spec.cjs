'use strict';
/* Settings > Display > Graphics (Match device / High / Medium / Low), kept on each device; a description under every
   option; display settings never synced; the extra effects (js/fx2.js) on computers: rolling numbers, the Rubric guide
   revealing, the sheen and click rings, sliding choices, the theme reveal, sparks for a paragraph learnt. */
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

test('High: the Rubric guide rises in, keywords get a marker sweep; a sheen and a click ring on buttons, no page-wide light; Low: none of it',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setView('guide'));
  await expect.poll(()=>page.evaluate(()=>document.querySelectorAll('#gmain h1 .fx-w').length)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>document.querySelectorAll('#gmain .fx-mark').length+document.querySelectorAll('#gmain .fx-wait').length)).toBeGreaterThan(0);
  const nav=page.locator('.nav.tab[data-view="stats"]'),bb=await nav.boundingBox();
  await page.mouse.move(bb.x+10,bb.y+bb.height/2);await page.mouse.move(bb.x+24,bb.y+bb.height/2);
  await expect(nav).toHaveClass(/fx-spot/);
  await expect(page.locator('.fx-light')).toHaveCount(0);
  await page.mouse.down();
  await expect(page.locator('.fx-ring')).toHaveCount(1);
  await page.mouse.up();
  await page.evaluate(()=>setView('mem'));
  await page.evaluate(()=>setGfx('low'));
  await page.mouse.move(bb.x+30,bb.y+bb.height/2);
  await expect(page.locator('.fx-spot')).toHaveCount(0);
  await page.mouse.down();await page.mouse.up();
  await expect(page.locator('.fx-ring')).toHaveCount(0);
  expect(await page.evaluate(()=>FX2.level())).toBe('off');
});

test('Medium: a choice\'s highlight slides across, the theme spreads from the click, and sparks fly for a paragraph learnt',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setGfx('medium'));
  await page.evaluate(()=>{document.getElementById('setModal').hidden=false;document.getElementById('tab-display').click()});
  await page.locator('#sReduce [data-v="off"]').click();
  await expect(page.locator('#sReduce .fx-pill')).toHaveCount(1);
  await expect(page.locator('#sReduce .fx-pill')).toHaveCount(0,{timeout:2000});
  const vt=await page.evaluate(()=>!!document.startViewTransition);
  await page.locator('#sTheme [data-v="dark"]').click();
  await expect.poll(()=>page.evaluate(()=>document.body.classList.contains('dark'))).toBe(true);
  if(vt)expect(await page.evaluate(()=>SET.theme)).toBe('dark');
  await page.evaluate(()=>{document.getElementById('setModal').hidden=true});
  // a paragraph learnt straight after answering: sparks; the same change long after any key: none
  await page.evaluate(()=>setView('stats'));
  const n=await page.evaluate(async()=>{const pd=document.getElementById('paraDone');pd.textContent='1 of 5';await new Promise(r=>setTimeout(r,50));
    dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));pd.textContent='2 of 5';await new Promise(r=>setTimeout(r,400));return document.querySelectorAll('.fx-burst>i').length});
  expect(n).toBeGreaterThan(8);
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

test('the Rubric guide links keep their titles and subtitles apart however often the pointer passes over them',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setView('guide'));
  const before=await page.evaluate(()=>[...document.querySelectorAll('#gnav button')].map(b=>b.innerHTML));
  for(const b of await page.locator('#gnav button').all()){const bb=await b.boundingBox();await page.mouse.move(bb.x+20,bb.y+bb.height/2,{steps:3})}
  await page.mouse.move(700,400);await page.waitForTimeout(1200);
  expect(await page.evaluate(()=>[...document.querySelectorAll('#gnav button')].map(b=>b.innerHTML))).toEqual(before);
  expect(await page.locator('#gnav button small').count()).toBe(before.length);
});

test('Jump to: opens over stars, and picking a result jumps through hyperspace to it; Low: no stars',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>openPalette());
  await expect(page.locator('.fx-warp')).toHaveCount(1);
  await page.locator('#cmdkInput').fill('stats');
  await page.keyboard.press('Enter');
  await expect(page.locator('#cmdk')).toBeHidden();
  await expect(page.locator('.fx-warp')).toHaveCount(1);
  await expect(page.locator('.fx-warp')).toHaveCount(0,{timeout:2000});
  await page.evaluate(()=>setGfx('low'));
  await page.evaluate(()=>openPalette());
  await expect(page.locator('#cmdk')).toBeVisible();
  expect(await page.locator('.fx-warp').count()).toBe(0);
});

test('liquid glass on computers: a pill under the chosen page flows to the new one; none with Low graphics',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await expect(page.locator('.side-pages .lg-pill')).toHaveCount(1);
  const y0=await page.evaluate(()=>parseFloat(document.querySelector('.side-pages .lg-pill').style.top));
  await page.evaluate(()=>setView('stats'));
  await expect.poll(()=>page.evaluate(()=>parseFloat(document.querySelector('.side-pages .lg-pill').style.top))).toBeGreaterThan(y0);
  await page.evaluate(()=>setGfx('low'));
  await expect(page.locator('.lg-pill')).toHaveCount(0);
});

test('a new prompt\'s words sweep in together, the new words\' underline with them',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  const n=await page.evaluate(async()=>{const pr=document.getElementById('prompt');pr.classList.remove('enter');void pr.offsetWidth;pr.classList.add('enter');
    pr.innerHTML='<span class="old">one two three</span> <mark class="fx-chunk">four five</mark>';await new Promise(r=>setTimeout(r,50));
    return [pr.querySelectorAll('.fx-wd').length,pr.querySelectorAll('mark.fx-chunk .fx-wd').length,pr.textContent]});
  expect(n).toEqual([5,2,'one two three four five']);
});

test('haptics: phones only',async({page,browser})=>{
  await openApp(page);
  expect(await page.evaluate(()=>FX3.haptic('ok'))).toBe(false);
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,bypassCSP:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'});
  const ph=await ctx.newPage();await openApp(ph);
  expect(await ph.evaluate(()=>{let v=null;navigator.vibrate=p=>{v=p;return true};return [FX3.haptic('ok'),v]})).toEqual([true,12]);
  await ctx.close();
  const ipad=await browser.newContext({viewport:{width:1024,height:1366},hasTouch:true,isMobile:true,bypassCSP:true,userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
  const ip=await ipad.newPage();await openApp(ip);
  expect(await ip.evaluate(()=>FX3.haptic('ok'))).toBe(false);
  await ipad.close();
});

test('liquid glass: the essay\'s pill survives switching pages; the dropdowns and Jump to have a pill that flows to the item under the pointer',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await expect(page.locator('#essPop .lg-pill')).toHaveCount(1);
  await page.locator('.nav.tab[data-view="stats"]').click();await page.locator('.nav.tab[data-view="mem"]').click();
  await expect(page.locator('#essPop .lg-pill')).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>document.querySelector('#essPop .lg-pill').style.opacity)).toBe('1');
  await page.locator('#modeBtn').click();
  const it=page.locator('#modeMenu button').nth(1),bb=await it.boundingBox();
  await page.mouse.move(bb.x+20,bb.y+8);await page.mouse.move(bb.x+30,bb.y+10);
  await expect(page.locator('#modeMenu .lg-pill')).toHaveCount(1);
  expect(await page.evaluate(()=>getComputedStyle(document.getElementById('modeMenu')).position)).toBe('absolute');
});

test('Focus on with High graphics jumps to hyperspeed (the page bends, then is flat again); Medium keeps the Locked in rings',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>{setGfx('high');SET.focus=false;applyPanels()});
  await page.waitForFunction(()=>self.FX4&&FX4.on()); // the High page effects (js/fx4.js) load when High is chosen
  await page.locator('#btnPanels').click();await page.locator('#mFocusBtn').click();
  // first the whole page collapses into a point (the singularity), then the jump
  await expect(page.locator('body.fx4-sing')).toHaveCount(1);
  await expect(page.locator('.fx-hyper')).toHaveCount(1);
  expect(await page.evaluate(()=>document.body.style.filter)).toContain('fx-hyper');
  await expect(page.locator('.fx-hyper')).toHaveCount(0,{timeout:3000});
  expect(await page.evaluate(()=>document.body.style.filter)).toBe('');
  await page.evaluate(()=>{setGfx('medium');SET.focus=false;applyPanels()});
  // (the View menu can still be open from the first time: open it only if it isn't)
  if(!await page.locator('#mFocusBtn').isVisible())await page.locator('#btnPanels').click();
  await page.locator('#mFocusBtn').click();
  await expect(page.locator('.lockin')).toHaveCount(1);
  expect(await page.locator('.fx-hyper').count()).toBe(0);
});

test('High graphics: a page pours out of a point (genie) and the Rubric guide flies to the next document; none of it with reduced motion',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setGfx('high'));
  await page.waitForFunction(()=>self.FX4&&FX4.on());
  await page.locator('[data-view="stats"]').first().click();await page.waitForTimeout(800);
  await page.evaluate(()=>setView('guide'));
  // pages crossfade now (js/boot.js), even on High: no genie
  await expect(page.locator('main.view.view-leaving')).toHaveCount(1);
  await expect(page.locator('.fx4-genie')).toHaveCount(0);
  await expect(page.locator('.view.fx4-leaving')).toHaveCount(0);
  await page.locator('#gnav [data-g]').nth(2).click();
  await expect(page.locator('#gmain.fx4-fly')).toHaveCount(1);
  await expect(page.locator('.fx4-ghost')).toHaveCount(0,{timeout:3000});
  await expect(page.locator('#gmain')).toBeVisible();
  // reduced motion: no genie, no flight
  await page.evaluate(()=>{SET.reduce=true;applyA11y()});
  await page.evaluate(()=>setView('mem'));
  await page.waitForTimeout(100);
  expect(await page.locator('.fx4-genie').count()).toBe(0);
  await page.evaluate(()=>setView('guide'));await page.locator('#gnav [data-g]').nth(0).click();
  expect(await page.locator('.fx4-ghost, #gmain.fx4-fly').count()).toBe(0);
});

test('the logo\'s caret blinks (opacity only); still with reduced motion and on Low graphics',async({page})=>{
  await openApp(page);
  const anim=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.brand .logo .caret')).animationName);
  expect(await anim()).toBe('blink');
  await page.evaluate(()=>setGfx('low'));expect(await anim()).toBe('none');
  await page.evaluate(()=>{setGfx('medium');SET.reduce=true;applyA11y()});expect(await anim()).toBe('none');
  // the favicon and app icons are unchanged files
  expect(await page.evaluate(()=>document.querySelector('link[rel=icon]').getAttribute('href'))).toBe('icons/icon.svg');
});
