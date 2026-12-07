'use strict';
/* The four signature effects (js/fx.js), by their hooks (classes and states, never timings): the clip-path reveals,
   the passed answer's dust, press momentum and Don's flick, the sentence cylinder; how lighter visuals and reduced
   motion change them; and that none of them holds up typing or Check. */
const {test,expect}=require('@playwright/test');
const {openApp,NS}=require('../helpers/page.cjs');
const IPAD_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

// every fx-/cyl- class an element picks up, and every fx- element added, from here on
const watch=page=>page.evaluate(()=>{window.__fx=new Set();new MutationObserver(m=>m.forEach(r=>{
  if(r.type==='attributes'&&r.target.classList)for(const c of r.target.classList){if(/^(fx-|cyl-)/.test(c))__fx.add((r.target.id||r.target.classList[0])+'.'+c)}
  r.addedNodes&&r.addedNodes.forEach(n=>{if(n.classList)for(const c of n.classList)if(/^fx-/.test(c))__fx.add('+'+c)})})).observe(document.body,{attributes:true,attributeFilter:['class'],childList:true,subtree:true})});
const seen=page=>page.evaluate(()=>[...__fx]);
async function pass(page){
  const t=await page.evaluate(()=>task.text);await page.locator('#ta').fill(t);await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase==='ok'||phase==='review');await page.evaluate(()=>clearTimeout(passT));
}
async function ipad(browser,seed){
  const ctx=await browser.newContext({viewport:{width:1180,height:820},userAgent:IPAD_UA,hasTouch:true});
  const page=await ctx.newPage();await openApp(page,{seed});return{ctx,page};
}

test('one switch: full on the tablet default, a fade with Low graphics chosen or auto, none with reduced motion',async({browser})=>{
  const {ctx,page}=await ipad(browser);
  // the iPad's default lighter visuals (cheap background) doesn't turn the effects down
  // (lighter visuals left on Auto, and on even when the background-cheapening 'lite' class is on, as a tablet gets it)
  expect(await page.evaluate(()=>[localStorage.getItem('essayRecall2.gfx'),FX.mode(),self.FX2?FX2.level():'not loaded'])).toEqual([null,'full','not loaded']); // the extras never run (or even load) on an iPad
  expect(await page.evaluate(()=>{document.body.classList.add('lite');self.RECALL_LITE=true;return FX.mode()})).toBe('full');
  expect(await page.evaluate(()=>{setGfx('low');return FX.mode()})).toBe('fade');
  expect(await page.evaluate(()=>{setGfx('auto');localStorage.setItem('essayRecall2.autoLite','1');applyA11y();return FX.mode()})).toBe('fade');
  expect(await page.evaluate(()=>{localStorage.removeItem('essayRecall2.autoLite');SET.reduce=true;applyA11y();return FX.mode()})).toBe('off');
  expect(await page.evaluate(()=>{SET.reduce=null;applyA11y();return FX.mode()})).toBe('full');
  await ctx.close();
});

test('reveal: a page grows from the control tapped, a key or Back sweeps; Settings and the outline wipe in; a new chunk wipes in',async({page})=>{
  await page.addInitScript(()=>{window.__FX2_OFF=1}); // the core effects alone (the Medium/High extras replace some of them; tests/e2e/graphics.spec.cjs)
  await page.setViewportSize({width:1180,height:820});await openApp(page);await watch(page);
  // tapped: a circle from the tap point
  await page.locator('#btnSide').click();await page.locator('.side .nav[data-view=stats]').click();
  await expect.poll(()=>seen(page)).toContain('page.fx-wipe');
  expect(await page.evaluate(()=>{const p=document.querySelector('#viewStats .page');return[p.style.getPropertyValue('--fx-r')!=='',getComputedStyle(p).animationName]})).toEqual([true,'fxCircle']);
  // no tap (the browser's Back): a sweep
  await page.waitForTimeout(950);await page.goBack();await expect(page.locator('body')).toHaveClass(/view-mem/);
  await expect.poll(()=>seen(page)).toContain('center.fx-sweep');
  // and it settles: the clip comes off when it's done (no lingering clip-path on the page)
  await expect(page.locator('#viewMem .center.fx-done')).toHaveCount(1);
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#viewMem .center')).clipPath)).toBe('none');
  // Settings (a sheet) and the outline (from the strip tap)
  await page.locator('#btnSide').click();await page.locator('#btnSettings').click();await expect(page.locator('#setModal')).toBeVisible();
  await expect.poll(()=>seen(page)).toContain('sheet.fx-wipe');
  await page.keyboard.press('Escape');await expect(page.locator('#setModal')).toBeHidden();
  await page.locator('#stripOpen').click();await expect(page.locator('body')).toHaveClass(/rail-open/);
  await expect.poll(()=>seen(page)).toContain('colR.fx-wipe');
  await page.keyboard.press('Escape');
  // the outline with no control to grow from (opened from the palette, say): it sweeps in from its own edge
  await page.waitForTimeout(950);await page.evaluate(()=>{document.activeElement.blur();Shell.openRail()});
  await expect.poll(()=>seen(page)).toContain('colR.fx-side');
  await page.keyboard.press('Escape');
  // a new chunk: its words wipe in
  await page.locator('#ta').focus();await pass(page);await page.keyboard.press('Enter');
  await expect(page.locator('#prompt mark.fx-chunk')).toHaveCount(1);
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#prompt mark')).animationName)).toBe('fxChunk');
});

test('dust: a passed answer dissolves on a canvas over the box, and the next answer can be typed straight away',async({page})=>{
  await page.setViewportSize({width:1180,height:820});await openApp(page);await watch(page);
  await pass(page);
  await page.keyboard.press('Enter');
  // the canvas is there, over the box, never taking taps; the next step is already live and focused
  expect(await seen(page)).toContain('+fx-dust');
  const st=await page.evaluate(()=>{const c=document.querySelector('.fx-dust');return{c:!!c,pe:c&&getComputedStyle(c).pointerEvents,phase,focus:document.activeElement.id,body:document.body.classList.contains('fx-dissolving')}});
  expect(st).toEqual({c:true,pe:'none',phase:'type',focus:'ta',body:true});
  // typing straight after: every key lands (nothing waits for the dust), and the dust clears off the new answer
  await page.keyboard.type('Bart');
  expect(await page.evaluate(()=>typed)).toBe('Bart');
  await expect(page.locator('.fx-dust')).toHaveCount(0);
  await expect(page.locator('body.fx-dissolving')).toHaveCount(0);
  // a failed answer doesn't dissolve (it stays to be read)
  await page.evaluate(()=>{retry()});await page.locator('#ta').fill('not it at all');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase==='fail');await page.evaluate(()=>{window.__fx.clear()});await page.keyboard.press('Enter');
  expect(await seen(page)).not.toContain('+fx-dust');
});

test('no effect delays Check or the next answer: a burst of keys straight after Check, with every effect running',async({page})=>{
  await page.setViewportSize({width:1180,height:820});await openApp(page);
  for(let i=0;i<3;i++){
    const t=await page.evaluate(()=>task.text);
    await page.locator('#ta').pressSequentially(t,{delay:0});
    // Check by tapping it (the press spring runs on it) and marking comes back as usual
    await page.locator('#btnCheck').click();
    await page.waitForFunction(()=>phase==='ok'||phase==='review');await page.evaluate(()=>clearTimeout(passT));
    await page.keyboard.press('Enter'); // dust + chunk wipe start
    await page.keyboard.type('x',{delay:0});
    expect(await page.evaluate(()=>[phase,typed])).toEqual(['type','x']);
    await page.evaluate(()=>{typed='';taSet('');renderTyped()});
  }
});

test('lighter visuals: each effect becomes a fade; reduced motion: none of them',async({page})=>{
  await page.setViewportSize({width:1180,height:820});await openApp(page,{seed:{settings:{lite:true}}});await watch(page);
  expect(await page.evaluate(()=>FX.mode())).toBe('fade');
  await page.locator('#btnSide').click();await page.locator('.side .nav[data-view=stats]').click();
  await expect.poll(()=>seen(page)).toContain('page.fx-fadein');
  await page.locator('#btnToMem').click();
  await pass(page);await page.keyboard.press('Enter');
  expect(await page.evaluate(()=>{const c=document.querySelector('.fx-dust');return c&&c.classList.contains('fade')})).toBe(true);
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#prompt mark')).animationName)).toBe('fxFadeIn');
  await page.evaluate(()=>openModal());await page.locator('#bPickSent').click();
  await expect(page.locator('#sentList.cyl.flat')).toHaveCount(1);
  await page.keyboard.press('Escape');
  // reduced motion: no reveal, no dust, no spring
  await page.evaluate(()=>{SET.reduce=true;applyA11y();window.__fx.clear()});
  await page.locator('#btnSide').click();await page.locator('.side .nav[data-view=stats]').click();
  await page.locator('#btnToMem').click();
  await pass(page);await page.keyboard.press('Enter');
  const hb=await page.locator('#btnHint').boundingBox();await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();await page.mouse.up();
  expect((await seen(page)).filter(c=>/fx-(wipe|sweep|side|fadein|dust|press|spring|flick)/.test(c))).toEqual([]);
});

test('momentum: a press squashes and springs back; Don is flicked and comes home, without a cookie',async({page})=>{
  await page.setViewportSize({width:1180,height:820});await openApp(page);await watch(page);
  const hb=await page.locator('#btnHint').boundingBox();
  await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();
  await expect(page.locator('#btnHint.fx-press')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('#btnHint.fx-press')).toHaveCount(0);
  expect(await seen(page)).toContain('btnHint.fx-spring');
  // Don: dragged he follows (on a rubber band), let go he flies back and settles where he was
  const d=await page.locator('#petCv').boundingBox();const x=d.x+d.width/2,y=d.y+d.height/2;
  await page.evaluate(()=>{window.__pats=0;document.getElementById('petCv').addEventListener('click',()=>__pats++)});
  await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=8;i++)await page.mouse.move(x+i*15,y-i*10);
  await expect(page.locator('#pet.fx-flick')).toHaveCount(1);
  expect(await page.evaluate(()=>document.getElementById('petCv').style.translate)).not.toBe('');
  await page.mouse.up();
  await expect(page.locator('#pet.fx-flick')).toHaveCount(0,{timeout:4000});
  expect(await page.evaluate(()=>document.getElementById('petCv').style.translate)).toBe('');
  // a flick isn't a click: Don didn't take it as a pat (no cookie)
  expect(await page.evaluate(()=>__pats)).toBe(0);
  // a plain click still is
  await page.locator('#petCv').click();expect(await page.evaluate(()=>__pats)).toBe(1);
});

test('Don and palm rejection: a resting palm, or a finger once the Pencil is in use while writing, never moves him',async({browser})=>{
  const {ctx,page}=await ipad(browser);
  const ptr=(type,o)=>page.evaluate(([type,o])=>{const cv=document.getElementById('petCv'),r=cv.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    const ev=(n,dx)=>cv.dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:7,pointerType:type,isPrimary:true,clientX:x+dx,clientY:y-dx,width:o.w||1,height:o.w||1,button:0,buttons:n==='pointerup'?0:1}));
    ev('pointerdown',0);for(let i=1;i<6;i++)ev('pointermove',i*15);const moved=document.getElementById('pet').classList.contains('fx-flick');ev('pointerup',75);return moved},[type,o]);
  // a palm (a large contact) never drags him
  expect(await ptr('touch',{w:80})).toBe(false);
  // handwriting on, the Pencil has been seen: a finger is a resting hand
  await page.evaluate(()=>{if(!HW.on())HW.setOn(true)});
  await page.evaluate(()=>document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'pen',pointerId:9})));
  expect(await page.evaluate(()=>HW._penMode())).toBe(true);
  expect(await ptr('touch',{w:10})).toBe(false);
  // the Pencil itself can still flick him
  expect(await ptr('pen',{})).toBe(true);
  await ctx.close();
});

test('cylinder: choose where to start on a 3D drum, by keys, swipe with momentum, tap; a listbox for screen readers',async({page})=>{
  await page.setViewportSize({width:1180,height:820});await openApp(page);await watch(page);
  await page.evaluate(()=>openModal());await page.locator('#bPickSent').click();
  const cyl=page.locator('#sentList');
  await expect(cyl).toHaveAttribute('role','listbox');await expect(cyl).toBeFocused();
  await expect(cyl).toHaveAttribute('data-pos','0');
  // only a window of rows is in the page, whatever the essay's length; they sit on a 3D drum
  expect(await page.evaluate(()=>document.querySelectorAll('#sentList .cyl-row').length)).toBeLessThanOrEqual(13);
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#sentList .cyl-drum')).transformStyle)).toBe('preserve-3d');
  // keys
  for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');
  await expect(cyl).toHaveAttribute('data-pos','3');await expect(cyl).toHaveAttribute('aria-activedescendant','cyl-3');
  await expect(page.locator('#cyl-3')).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('End');const n=await page.evaluate(()=>SENTS.length);await expect(cyl).toHaveAttribute('data-pos',String(n-1));
  await page.keyboard.press('Home');await expect(cyl).toHaveAttribute('data-pos','0');
  await page.keyboard.press('PageDown');await expect(cyl).toHaveAttribute('data-pos','5');
  await expect(page.locator('#bCylGo')).toContainText('sentence');
  // swipe up with speed: it coasts past where the finger stopped, then snaps to a row
  const b=await cyl.boundingBox();const cx=b.x+b.width/2,cy=b.y+b.height*.8;
  await page.mouse.move(cx,cy);await page.mouse.down();for(let i=1;i<=6;i++)await page.mouse.move(cx,cy-i*25);await page.mouse.up();
  expect(await seen(page)).toContain('sentList.cyl-moving');
  await expect(page.locator('#sentList.cyl-moving')).toHaveCount(0,{timeout:5000});
  const pos=+await cyl.getAttribute('data-pos');expect(pos).toBeGreaterThan(5+3); // further than the 150 px dragged (3 rows)
  expect(await page.evaluate(()=>{const p=FX&&document.getElementById('sentList');return Number.isInteger(+p.dataset.pos)})).toBe(true);
  // Enter picks the row at the front: the usual question about what comes before it
  await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
  await expect(cyl).toHaveAttribute('data-pos','2');
  await page.keyboard.press('Enter');
  await expect(page.locator('#startPick')).toBeVisible();await expect(page.locator('#startPickQ')).toContainText('sentence 3');
  await page.locator('#bLater').click();
  expect(await page.evaluate(()=>S.g)).toBe(2);
});

test('cylinder by touch on an iPad: tap a row to bring it round, tap the front row to start there',async({browser})=>{
  const {ctx,page}=await ipad(browser);
  await page.evaluate(()=>openModal());await page.locator('#bPickSent').tap();
  const cyl=page.locator('#sentList');await expect(cyl).toHaveAttribute('data-pos','0');
  await page.locator('#cyl-2').tap();
  await expect(cyl).toHaveAttribute('data-pos','2');
  await expect(page.locator('#sentList.cyl-moving')).toHaveCount(0);
  await page.locator('#cyl-2').tap();
  await expect(page.locator('#startPick')).toBeVisible();
  await ctx.close();
});
