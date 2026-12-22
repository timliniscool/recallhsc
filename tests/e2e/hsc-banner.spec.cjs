'use strict';
/* The HSC Question Bank banner, and what's left behind by the old Music add-on (essays with notated figures, its links). */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const banner=page=>page.addInitScript(()=>{self.__hscBanner=true}); // it's off in automated browsers otherwise

test('the banner links to HSC Question Bank and stays away once dismissed',async({page})=>{
  await banner(page);const errors=await openApp(page);
  await expect(page.locator('#hscGo')).toHaveAttribute('href','https://timliniscool.github.io/hsc/');
  await expect(page.locator('#hscGo')).toHaveAttribute('target','_blank');
  await page.locator('#hscNo').click();await expect(page.locator('#hscBanner')).toHaveCount(0);
  await page.reload();await page.waitForFunction(()=>self.__idleLoaded);await page.waitForTimeout(600);
  await expect(page.locator('#hscBanner')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('opening it from the banner also puts the banner away',async({page,context})=>{
  await context.route('https://timliniscool.github.io/hsc/**',r=>r.fulfill({body:'<p>HSC Question Bank</p>',contentType:'text/html'}));
  await banner(page);await openApp(page);
  const [p]=await Promise.all([context.waitForEvent('page'),page.locator('#hscGo').click()]);
  await expect(p.locator('p')).toHaveText('HSC Question Bank');
  await expect(page.locator('#hscBanner')).toHaveCount(0);
});

test('a first visit sees the banner only after onboarding; it fits a phone',async({page})=>{
  await page.setViewportSize({width:390,height:844});await banner(page);
  await page.addInitScript(()=>{if(!sessionStorage.getItem('__f')){sessionStorage.setItem('__f','1');localStorage.clear()}});
  await page.goto('./');await expect(page.locator('#howto')).toBeVisible({timeout:15000});
  await page.waitForTimeout(600);await expect(page.locator('#hscBanner')).toHaveCount(0);
  await page.evaluate(()=>{for(const id of ['howto','upModal','modal'])document.getElementById(id).hidden=true;localStorage.setItem('essayRecall2.seen','1')});
  await expect(page.locator('#hscBanner')).toBeVisible();
  const b=await page.locator('#hscBanner').boundingBox();expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(390);
  await expect.poll(()=>page.evaluate(()=>hscBanner.getBoundingClientRect().bottom<=document.querySelector('.dock').getBoundingClientRect().top)).toBe(true); // clear of the toolbar
});

test('an essay with old music figures still works: figure steps are skipped both ways, and backups keep the figures',async({page})=>{
  const text='The texture thins at the start of the second bar. [[fig:a1]] The oboe then answers the strings quietly.\n\nA last short line closes the whole essay here. [[fig:a2]]';
  const errors=await openApp(page,{seed:{lib:[{id:'m1',title:'Old music essay',text,kind:'essay',updated:1}],active:'m1','state.m1':{startG:0,g:0,ti:0,learned:[],started:true},figs:{a1:{x:1}}}});
  const roles=await page.evaluate(()=>SENTS.map(x=>x.role));expect(roles.filter(r=>r==='figure')).toHaveLength(2);
  const seen=await page.evaluate(()=>{const s=[];for(let i=0;i<200&&phase!=='done';i++){s.push(task.type);stepAt=0;skip()}return{s,done:phase,learned:SENTS.map((x,g)=>x.role!=='figure'||!!S.learned[g])}});
  expect(seen.done).toBe('done');expect(seen.s).not.toContain('figure');expect(seen.learned.every(Boolean)).toBe(true);
  const back=await page.evaluate(()=>{S.g=SENTS.findIndex(x=>x.role==='figure')+1;S.ti=0;loadTask();const g=S.g;for(let i=0;i<60;i++){stepAt=0;back()}return{g,now:S.g,ti:S.ti,type:task.type}});
  expect(back.g).toBeGreaterThan(0);expect(back.now).toBe(0);expect(back.ti).toBe(0);expect(back.type).not.toBe('figure');
  expect(await page.evaluate(()=>[fx('a [[fig:a1]] b'),!!JSON.parse(localStorage.getItem('essayRecall2.figs')).a1])).toEqual(['a [music figure] b',true]);
  expect(errors).toEqual([]);
});

test('old Music links and settings open the app, with no Music left in it',async({page})=>{
  const errors=await openApp(page,{url:'./?music=1#mguide',raw:{music:'1'},seed:{settings:{view:'aural'}}});
  await expect(page.locator('body')).toHaveClass(/view-mem/);
  await page.evaluate(()=>openSettings());
  await expect(page.locator('#sMusic')).toHaveCount(0);await expect(page.locator('.music-nav')).toHaveCount(0);
  expect(errors).toEqual([]);
});
