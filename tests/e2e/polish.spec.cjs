'use strict';
/* The polish pass on revision 2: one key-hint style, the command palette, Don in the bottom-left corner, the live
   readout in the memorise view, % memorised that never jumps back, the light theme's glow and the menu sheet that
   never animates on its own. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const IPAD_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const box=(page,sel)=>page.locator(sel).first().boundingBox();

test('key hints: one style everywhere, separated from the label, never squashed; hidden on touch',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.locator('#ta').pressSequentially('Leader',{delay:10});
  await expect(page.locator('#btnCheck')).toBeEnabled();
  const k=await page.evaluate(()=>{
    const b=document.getElementById('btnCheck'),label=b.querySelector('span'),kb=b.querySelector('kbd');
    const L=label.getBoundingClientRect(),K=kb.getBoundingClientRect(),cs=getComputedStyle(kb);
    return{gap:K.left-L.right,inside:K.right<=b.getBoundingClientRect().right,fits:kb.scrollWidth<=kb.clientWidth+1,border:parseFloat(cs.borderTopWidth),pad:parseFloat(cs.paddingLeft),h:K.height};
  });
  expect(k.gap).toBeGreaterThanOrEqual(6);expect(k.inside).toBe(true);expect(k.fits).toBe(true);
  expect(k.border).toBeGreaterThanOrEqual(1);expect(k.pad).toBeGreaterThanOrEqual(4);expect(k.h).toBeGreaterThanOrEqual(18);
  // the same cap in the sidebar search, the palette's footer and the shortcuts list
  await page.keyboard.press('Control+k');await expect(page.locator('#cmdk')).toBeVisible();
  const caps=await page.evaluate(()=>[...document.querySelectorAll('#btnCheck kbd,.cmdk-foot kbd,.side-search kbd')].filter(k=>k.offsetWidth).map(k=>{const c=getComputedStyle(k);return[c.fontSize,c.borderRadius,c.height]}));
  expect(caps.length).toBeGreaterThanOrEqual(3);
  for(const c of caps)expect(c).toEqual(caps[0]);
});

test('key hints are hidden on an iPad without a keyboard',async({browser})=>{
  const ctx=await browser.newContext({userAgent:IPAD_UA,hasTouch:true,viewport:{width:1180,height:820}});const page=await ctx.newPage();
  await openApp(page,{raw:{hw:'0'}});
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#btnCheck kbd')).display)).toBe('none');
  await ctx.close();
});

test('palette: centred over a clear backdrop, a short list first, then highlighted matches; keyboard and recents work',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.keyboard.press('Control+k');
  const sheet=page.locator('.sheet.cmdk');await expect(sheet).toBeVisible();await page.waitForTimeout(800); // after it springs in
  const b=await sheet.boundingBox();
  const [cw,ch]=await page.evaluate(()=>[document.documentElement.clientWidth,innerHeight]);
  expect(Math.abs(b.x+b.width/2-cw/2)).toBeLessThan(4);expect(Math.abs(b.y+b.height/2-ch/2)).toBeLessThan(4); // centred
  const alpha=await page.evaluate(()=>{const m=getComputedStyle(document.getElementById('cmdk')).backgroundColor.match(/[\d.]+/g);return m.length>3?+m[3]:1});
  expect(alpha).toBeGreaterThanOrEqual(.12);                                       // the page steps back (lightly: the glass needs something to show)
  const rows=page.locator('#cmdkList .co');
  expect(await rows.count()).toBeLessThanOrEqual(12);                              // short, not every command
  await expect(page.locator('#cmdkList .cg').first()).toHaveText('Suggested');
  expect(await page.evaluate(()=>[...document.querySelectorAll('#cmdkList .co')].every(r=>r.querySelectorAll('.cm').length<=1))).toBe(true);
  await page.locator('#cmdkInput').fill('stat');
  await expect(rows.first().locator('mark')).toHaveText(/stat/i);                  // the typed letters are marked
  expect(Math.abs((await sheet.boundingBox()).height-b.height)).toBeLessThan(1);   // the box doesn't jump while typing
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');         // runs the best match: Stats
  await expect(page.locator('#cmdk')).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/view-stats/);
  // reopened: what was just used comes first
  await page.keyboard.press('Control+k');
  await expect(page.locator('#cmdkList .cg').first()).toHaveText('Recent');
  await expect(rows.first()).toContainText('Stats');
  await page.locator('#cmdkInput').fill('zzqqxx');
  await expect(page.locator('.cmdk-empty')).toContainText('No results');
  await page.keyboard.press('Escape');await expect(page.locator('#cmdk')).toBeHidden();
});

test('palette on an iPad: a tappable sheet with big rows and a Cancel button',async({browser})=>{
  const ctx=await browser.newContext({userAgent:IPAD_UA,hasTouch:true,viewport:{width:820,height:1180}});const page=await ctx.newPage();
  await openApp(page,{raw:{hw:'0'}});
  await page.evaluate(()=>openPalette());
  expect(await page.locator('#cmdkX').innerText()).toBe('Cancel');
  const r=await box(page,'#cmdkList .co');expect(r.height).toBeGreaterThanOrEqual(48);
  await page.locator('#cmdkList .co',{hasText:'Outline'}).tap();
  await expect(page.locator('#cmdk')).toBeHidden();await expect(page.locator('#colR')).toBeVisible();
  await ctx.close();
});

test('toasts sit under the header, clear of the dock, the palette and Don',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openApp(page);
  await page.evaluate(()=>{openPalette();toast('Hello there')});
  const t=await box(page,'#toast'),dock=await box(page,'#dock'),sheet=await box(page,'.sheet.cmdk'),pet=await box(page,'#petCv');
  expect(t.y+t.height).toBeLessThan(dock.y);
  expect(t.y+t.height).toBeLessThanOrEqual(sheet.y);
  expect(t.y+t.height).toBeLessThan(pet.y);
});

test('Don sits bottom left, above the dock and beside the essay, never over it; his bubble too',async({page})=>{
  for(const vp of [{width:1440,height:900},{width:1180,height:820}]){
    await page.setViewportSize(vp);await openApp(page);
    await page.evaluate(()=>{const b=document.getElementById('petBub');b.textContent='quiet on the creek. study time, let’s lock in';b.classList.add('show')});
    await page.waitForTimeout(900);
    const pet=await box(page,'#petCv'),dock=await box(page,'#dock'),tb=await box(page,'#typebox'),shell=await box(page,'#shell'),bub=await box(page,'#petBub');
    expect(pet.x-shell.x,JSON.stringify(vp)).toBeLessThan(40);                    // the left edge of the page
    expect(pet.y+pet.height,JSON.stringify(vp)).toBeLessThanOrEqual(dock.y);       // above the dock
    expect(pet.x+pet.width,JSON.stringify(vp)).toBeLessThan(tb.x);                 // beside the essay column
    expect(bub.x+bub.width,JSON.stringify(vp)).toBeLessThanOrEqual(tb.x);
    expect(bub.y+bub.height,JSON.stringify(vp)).toBeLessThanOrEqual(pet.y+1);
  }
});

test('live readout: updates while typing, counts the run of passes, can be switched off in View and stays off',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  const line=page.locator('#liveLine');
  await expect(line).toBeHidden();                                                // nothing yet this visit: no row of dashes
  const text=await page.evaluate(()=>task.text);
  await page.locator('#ta').pressSequentially(text.slice(0,12),{delay:220});      // more than two seconds of typing
  await expect(line).toBeVisible();await expect(line).toContainText('0 in a row');
  await expect(line.locator('.ll-dot')).toHaveClass(/on/);
  await expect(line).toContainText(/\b\d+\s*wpm/);                                // a speed, not a dash
  await expect(line).toContainText(/0:0[1-9] this session/);
  await page.locator('#ta').fill(text);await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase!=='type'&&phase!=='marking');
  await expect(line).toContainText('1 in a row');
  await expect(line).toContainText('100% match');
  // View > Live stats off: gone, and still gone after a reload
  await page.locator('#btnPanels').click();
  await page.locator('label:has(#mLive)').click();
  await expect(line).toBeHidden();
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  await expect(line).toBeHidden();
  // Stats > This session summarises the visit
  await page.evaluate(()=>{setView('stats');Shell.statTab('live')});
  await expect(page.locator('#stab-live')).toHaveText('This session');
  await expect(page.locator('#sessNote')).toContainText('Nothing checked yet');
});

test('live readout is off by default on a phone',async({browser})=>{
  const ctx=await browser.newContext({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  const page=await ctx.newPage();await openApp(page);
  await expect(page.locator('#liveLine')).toBeHidden();
  await ctx.close();
});

test('% memorised never goes down without a reason: chunks, Back into a learnt sentence, a wrong answer, Skip, modes',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>{window.__pct=[];const el=document.getElementById('topPct');new MutationObserver(()=>__pct.push(parseInt(el.textContent))).observe(el,{childList:true,characterData:true,subtree:true})});
  const step=async(wrong)=>{
    const t=await page.evaluate(()=>task.text);
    await page.locator('#ta').fill(wrong?'qq zz':t);await page.keyboard.press('Enter');
    await page.waitForFunction(()=>phase!=='type'&&phase!=='marking');
    await page.evaluate(()=>{if(phase==='ok'||phase==='review'){clearTimeout(passT);advance()}else retry()});
  };
  for(let i=0;i<9;i++)await step();                                                // into the second sentence
  expect(await page.evaluate(()=>S.learned[0]&&!S.learned[1])).toBe(true);
  const before=await page.evaluate(()=>+document.getElementById('topPct').dataset.pct);
  // back into the learnt first sentence and pass a chunk there: the second sentence keeps its partial credit
  await page.evaluate(()=>{while(S.g>0)back()});await step();await step(true);
  expect(await page.evaluate(()=>+document.getElementById('topPct').dataset.pct)).toBeGreaterThanOrEqual(before);
  await page.evaluate(()=>skip());await step();
  await page.evaluate(()=>setStudy('para'));await page.evaluate(()=>setStudy('chunks'));
  for(let i=0;i<4;i++)await step();
  const seq=await page.evaluate(()=>__pct);
  for(let i=1;i<seq.length;i++)expect(seq[i],JSON.stringify(seq)).toBeGreaterThanOrEqual(seq[i-1]);
  // the sidebar's % for this essay always says the same as the top
  expect(await page.evaluate(()=>document.querySelector('.eitem.on .p').textContent)).toBe(await page.evaluate(()=>document.getElementById('topPct').dataset.pct+'%'));
});

test('light theme: a faint static sky glow behind the page; none in dark or with Low graphics',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page,{seed:{settings:{theme:'light'}}});
  const glow=()=>page.evaluate(()=>{const c=getComputedStyle(document.body,'::before');return c.content!=='none'&&/radial-gradient/.test(c.backgroundImage)&&c.animationName==='none'});
  expect(await glow()).toBe(true);
  expect(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe('rgb(244, 249, 255)');
  await page.evaluate(()=>{setGfx('low')});expect(await glow()).toBe(false);
  await page.evaluate(()=>{setGfx('auto');SET.theme='dark';applyA11y()});expect(await glow()).toBe(false);
});

test('the menu sheet never animates by itself (first frame, resize), only when tapped',async({browser})=>{
  const ctx=await browser.newContext({userAgent:IPAD_UA,hasTouch:true,viewport:{width:1180,height:820}});const page=await ctx.newPage();
  await openApp(page,{raw:{hw:'0'}});
  expect(await page.evaluate(()=>getComputedStyle(document.getElementById('side')).transitionDuration.split(',').every(d=>parseFloat(d)===0))).toBe(true);
  await page.setViewportSize({width:1366,height:1024});
  expect(await page.evaluate(()=>{const r=document.getElementById('side').getBoundingClientRect();return r.right<=0})).toBe(true);
  await page.locator('#btnSide').click();
  expect(await page.evaluate(()=>document.body.classList.contains('side-anim'))).toBe(true);
  await expect(page.locator('#side')).toBeVisible();
  await ctx.close();
});

test('Focus: turning it on from View sends out the lock-in rings (and not with reduced motion)',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page,{raw:{betaFocus:'0',gfx:'medium'}}); // (High jumps to hyperspeed instead: graphics.spec)
  await page.locator('#btnPanels').click();await page.locator('#mFocusBtn').click();
  await expect(page.locator('.lockin')).toHaveCount(1);
  await expect(page.locator('.lockin b')).toHaveText('Locked in');
  await expect(page.locator('#mFocusBtn')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.lockin')).toHaveCount(0,{timeout:6000});           // and it goes
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#mFocusBtn').click();await page.locator('#mFocusBtn').click();
  await expect(page.locator('.lockin')).toHaveCount(0);
});

test('Don speaks everywhere (memorise, Stats, the guide, handwriting), a little bigger, and his bubble never covers the page',async({page})=>{
  await page.addInitScript(()=>{window.__FX2_OFF=1}); // the core effects alone (the Medium/High extras replace some of them; tests/e2e/graphics.spec.cjs)
  await page.setViewportSize({width:1512,height:945});await openApp(page);
  const pet=await box(page,'#petCv');expect(pet.width).toBeGreaterThanOrEqual(90);           // about 18% bigger than before
  for(const [view,content] of [['mem','#card'],['stats','#viewStats .page'],['guide','#viewGuide .gmain']]){
    await page.evaluate(v=>{setView(v);Pet._tip()},view);await page.waitForTimeout(400);
    await expect(page.locator('#petBub.show')).toBeVisible();
    const b=await box(page,'#petBub'),c=await box(page,content);
    expect(b.x+b.width,view).toBeLessThanOrEqual(c.x+1);                                       // beside the content, not over it
  }
  await page.evaluate(()=>{setView('mem');HW.setOn(true);Pet._tip()});await page.waitForTimeout(400);
  await expect(page.locator('#petBub.show')).toBeVisible();                                    // handwriting: he still talks
  expect(await page.evaluate(()=>getComputedStyle(document.getElementById('petBub')).pointerEvents)).toBe('none'); // and the pen goes through
});
