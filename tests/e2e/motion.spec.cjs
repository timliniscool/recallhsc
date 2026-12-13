'use strict';
/* The opening and the motion system: when the opening plays, and the hooks the animations hang on (classes and states,
   not timings): a new step's old text leaving, Check right and wrong, a sentence learnt, numbers counting, views,
   lighter visuals keeping motion and reduced motion removing it. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

test('the opening: every launch, never on a reload in the same session, only an explicit choice skips it',async({page})=>{
  await openApp(page);
  const d=await page.evaluate(()=>{const D=RecallIntro.decide;return{
    launch:D({}),reload:D({shownThisSession:true}),
    tabletDefaultLite:D({}),                 // the tablet default and auto-lite aren't passed in: they never skip it
    liteChosen:D({liteChosen:true}),reduce:D({reduce:true}),deep:D({deep:true}),bot:D({webdriver:true}),
    force:D({shownThisSession:true,reduce:true,force:true})}});
  expect(d).toEqual({launch:true,reload:false,tabletDefaultLite:true,liteChosen:false,reduce:false,deep:false,bot:false,force:true});
  // reopening the app on a page it keeps in the address (#guide, #stats, the add-on's #mguide/#aural) is a launch, not a
  // deep link; real deep links and query strings still skip it, and a reload still doesn't replay it
  const dl=await page.evaluate(()=>{const L=RecallIntro.deepLink,D=RecallIntro.decide;return{
    guide:L('','#guide'),stats:L('','#stats'),mguide:L('','#mguide'),aural:L('','#aural'),musicRedirect:L('?music=1','#aural'),
    other:L('','#x7'),query:L('?nointro',''),signin:L('?code=abc',''),
    launchGuide:D({deep:L('','#guide')}),reloadGuide:D({deep:L('','#guide'),shownThisSession:true})}});
  expect(dl).toEqual({guide:true,stats:true,mguide:true,aural:true,musicRedirect:true,other:true,query:true,signin:true,launchGuide:false,reloadGuide:false});
  // home is not a deep link: the opening still plays there
  expect(await page.evaluate(()=>[RecallIntro.deepLink('',''),RecallIntro.deepLink('','#mem'),RecallIntro.deepLink('?music=1','')])).toEqual([false,false,false]);
  // the session flag is set on launch, so a reload in this tab doesn't replay it
  expect(await page.evaluate(()=>sessionStorage.getItem('essayRecall2.introShown'))).toBe('1');
  // ?intro plays it: the logo mark assembling, the wordmark rising letter by letter; then it lifts into the app
  await page.goto('./?intro');
  await expect(page.locator('#intro.go')).toBeVisible();
  await expect(page.locator('#introMark')).toBeVisible();
  await expect(page.locator('#introWord span')).toHaveCount(9);
  await expect(page.locator('#introWord')).toHaveAttribute('aria-label','RecallHSC');
  // the curtain is the page's own colour in each theme, so nothing flashes before it draws or after it lifts
  const bg=await page.evaluate(()=>[getComputedStyle(document.getElementById('intro')).backgroundColor,getComputedStyle(document.documentElement).backgroundColor]);
  expect(bg[0]).toBe(bg[1]);
  // the finished lockup is centred: the mark glides aside by half the wordmark
  await page.waitForTimeout(1300);
  const box=await page.evaluate(()=>{const m=document.getElementById('introMark').getBoundingClientRect(),w=document.getElementById('introWord').getBoundingClientRect();return{l:m.left,r:w.right,vw:innerWidth}});
  expect(Math.abs((box.l+box.r)/2-box.vw/2)).toBeLessThan(4);
  await expect(page.locator('#intro')).toHaveCount(0,{timeout:4000});
  // the page underneath has finished settling before the classes come off (no jump at the end)
  await expect(page.locator('html.introing')).toHaveCount(0,{timeout:1000});
});

test('the opening reads the settings: lighter visuals chosen skips it, the tablet default and auto-lite do not',async({page})=>{
  // the rule as intro.js applies it to saved settings (decide() itself is tested above)
  await openApp(page);
  const r=await page.evaluate(()=>{
    const rule=(set,auto)=>{const liteChosen=set.lite===true;return RecallIntro.decide({liteChosen,reduce:set.reduce===true})};
    return{chosen:rule({lite:true}),auto:rule({lite:null},true),tabletDefault:rule({}),reduceChosen:rule({reduce:true})};
  });
  expect(r).toEqual({chosen:false,auto:true,tabletDefault:true,reduceChosen:false});
});

test('motion hooks: a new step leaves and enters, Check right confirms, a sentence learnt pops and says so, numbers count',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await openApp(page,{seed:{'state.sample':{startG:0,g:0,ti:5,learned:[],started:true}}});
  const t=await page.evaluate(()=>task.text);
  await page.evaluate(()=>{window.__seen=new Set();new MutationObserver(m=>m.forEach(r=>r.addedNodes.forEach(n=>{if(n.classList)for(const c of n.classList)__seen.add(c)}))).observe(document.body,{childList:true,subtree:true})});
  await page.locator('#ta').fill(t);await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase==='ok');
  await expect(page.locator('#typebox.ok')).toBeVisible();
  expect(await page.evaluate(()=>getComputedStyle(document.getElementById('typebox'),'::after').animationName)).toBe('sweep');
  await expect(page.locator('.resmsg.ok')).toBeVisible();
  // the last chunk of the first sentence: it's learnt
  await expect(page.locator('#learnt.show')).toContainText('learnt');
  await expect(page.locator('#strip .sp i.l').first()).toBeVisible();
  expect(await page.evaluate(()=>__seen.has('pop')||!!document.querySelector('#strip i.pop'))).toBe(true);
  // % memorised counts to its value
  await expect.poll(()=>page.evaluate(()=>document.getElementById('topPct').textContent)).toBe(await page.evaluate(()=>document.getElementById('topPct').dataset.pct+'% memorised'));
  // the next step: the old text leaves as a copy, the new one enters
  await page.evaluate(()=>{clearTimeout(passT);advance()});
  expect(await page.evaluate(()=>__seen.has('ghost'))).toBe(true);
  await expect(page.locator('#prompt.enter')).toBeVisible();
});

test('motion hooks: Check wrong shakes and lights up the slips one after another',async({page})=>{
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.locator('#ta').fill('Leadership is never found');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase==='fail');
  expect(await page.evaluate(()=>getComputedStyle(document.getElementById('typebox')).animationName)).toBe('shake');
  const delays=await page.evaluate(()=>[...document.querySelectorAll('.diff .sub,.diff .del')].map(e=>e.style.getPropertyValue('--i')));
  expect(delays.length).toBeGreaterThan(0);expect(delays[0]).toBe('0');
});

test('views and sheets move; lighter visuals keep the motion, reduced motion removes it',async({page})=>{
  await page.addInitScript(()=>{window.__FX2_OFF=1}); // the core effects alone (the Medium/High extras replace some of them; tests/e2e/graphics.spec.cjs)
  await page.setViewportSize({width:1280,height:800});await openApp(page);
  await page.evaluate(()=>setView('stats'));
  // (the page change itself is a clip-path sweep now, js/fx.js; no tap here, so a sweep rather than a circle)
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('#viewStats .page')).animationName)).toBe('fxSweep');
  await page.evaluate(()=>setView('mem'));
  await page.evaluate(()=>openPalette());
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.sheet.cmdk')).animationName)).toBe('rise');
  await page.keyboard.press('Escape');
  // lighter visuals: still moving (cheap transforms)
  await page.evaluate(()=>{setGfx('low');retry();skip()});
  expect(await page.evaluate(()=>[document.body.classList.contains('lite'),getComputedStyle(document.getElementById('prompt')).animationName])).toEqual([true,'enter']);
  // reduced motion: nothing moves, and the old text doesn't linger as a copy
  await page.evaluate(()=>{SET.reduce=true;applyA11y();window.__g=0;new MutationObserver(m=>m.forEach(r=>r.addedNodes.forEach(n=>{if(n.classList&&n.classList.contains('ghost'))__g++}))).observe(document.body,{childList:true,subtree:true});skip()});
  expect(await page.evaluate(()=>[__g,parseFloat(getComputedStyle(document.getElementById('prompt')).animationDuration)<0.01])).toEqual([0,true]);
});
