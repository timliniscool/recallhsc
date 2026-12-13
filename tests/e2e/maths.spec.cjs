'use strict';
/* The Maths add-on, on a small made-up bank (the real banks are built from the question compendiums, tools/maths-bank.cjs). */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const Q=(id,course,topic,level,extra)=>Object.assign({id,course,topic,subtopic:null,level,marks:null,source:'HSC',ref:'2019 Q'+id.slice(-1),oos:false,body:'<p>Find $\\int_0^1 x^2\\,dx$ for '+id+'.</p>'},extra);
const BANKS={
  'banks.json':{v:1,banks:[{file:'bank-adv.json',course:'adv',count:3},{file:'bank-mx2.json',course:'mx2',count:3}]},
  'bank-adv.json':{v:1,course:'adv',questions:[Q('aaaa01','adv','Calculus',1),Q('aaaa02','adv','Calculus',2,{marks:3}),Q('aaaa03','adv','Statistics',2)]},
  'bank-mx2.json':{v:1,course:'mx2',questions:[Q('bbbb01','mx2','Proof',3,{subtopic:'Inequalities'}),Q('bbbb02','mx2','Proof',4,{subtopic:'Induction'}),Q('bbbb03','mx2','Proof',4,{oos:true})]}
};
async function open(page){
  await page.addInitScript(b=>{window.__mathsBanks=b},[BANKS['bank-adv.json'],BANKS['bank-mx2.json']]);
  const scripts=[];page.on('request',r=>{if(/\/(maths|katex)/.test(r.url()))scripts.push(r.url())});
  await openApp(page,{raw:{maths:'1',addonsBanner:'no'}});
  return scripts;
}

test('nothing of the add-on loads until its page is opened; then courses, topics, levels with counts, and a generated set',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  const loaded=await open(page);
  expect(loaded.filter(u=>!/js\/maths\/addon\.js/.test(u))).toEqual([]); // only the switch
  await page.locator('.maths-nav').click();
  await expect(page.locator('#viewMaths .mx-pick')).toBeVisible();
  // Course: a dropdown of checkboxes with counts
  await expect(page.locator('#mxBc')).toHaveText('All courses');
  await page.locator('#mxBc').click();
  await expect(page.locator('.mx-opt:has(input[data-cc="adv"]) .mx-n')).toHaveText('3');
  await page.locator('input[data-cc="adv"]').uncheck(); // all but Advanced
  await expect(page.locator('#mxBc')).toHaveText('Extension 2');
  await page.locator('#mxDone').click();
  await expect(page.locator('#mxPop')).toHaveCount(0);
  // Topics: a tree; a topic's checkbox is all/some/none of its subtopics
  await page.locator('#mxBt').click();
  await page.locator('[data-x="mx2|Proof"]').click();
  await expect(page.locator('input[data-ss]')).toHaveCount(2);
  await page.locator('input[data-ss="mx2|Proof|Induction"]').uncheck();
  expect(await page.locator('input[data-tt="mx2|Proof"]').evaluate(i=>i.indeterminate)).toBe(true);
  await expect(page.locator('#mxBt')).toHaveText('Proof (part)');
  // search filters the tree; Clear and Select all
  await page.locator('#mxSearch').fill('induc');
  await expect(page.locator('.mx-opt input[data-ss]')).toHaveCount(1);
  await page.locator('#mxSearch').fill('');
  await page.locator('input[data-tt="mx2|Proof"]').check(); // some -> the whole topic (here the course's only one: all topics)
  await expect(page.locator('#mxBt')).toHaveText('All topics');
  await expect(page.locator('.mx-left')).toContainText('3 available');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mxPop')).toHaveCount(0);
  await expect(page.locator('#mxBt')).toBeFocused();
  // Level: checkboxes 1-6
  await page.locator('#mxBl').click();await page.locator('input[data-ll="4"]').uncheck();await page.locator('#mxDone').click();
  await expect(page.locator('#mxBl')).toHaveText('Levels 1, 2, 3, 5, 6');
  await page.locator('#mxBl').click();await page.locator('input[data-ll="4"]').check();await page.locator('#mxDone').click();
  await page.locator('#mxPlus').click();await expect(page.locator('#mxN')).toHaveText('6');
  // the choice is remembered
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2.mathsPick')))).toMatchObject({c:['mx2'],t:null,l:[],n:6});
  await page.locator('#mxGo').click();
  await expect(page.locator('.mx-q')).toHaveCount(3);
  await expect(page.locator('.mx-q .mx-oos')).toHaveCount(1); // the out-of-syllabus one: a red pill by its header
  await expect(page.locator('.mx-q h3').first()).toHaveText('Question 1');
  await expect(page.locator('.mx-q .katex').first()).toBeVisible(); // typeset
  await expect(page.locator('.mx-q .mx-src').first()).toHaveText(/^HSC 2019 Q\d$/);
  // tick one off: it's never drawn again; flag one: it's under Flagged; both are saved for sync
  const first=page.locator('.mx-q').first(),id=await first.getAttribute('data-id');
  await first.locator('.mx-done').click();
  await page.locator('.mx-q').nth(1).locator('.mx-flag').click();
  const mq=await page.evaluate(()=>SET.mq);
  expect(mq[id][0]).toBe(1);expect(Object.values(mq).some(v=>v[0]===2)).toBe(true);
  expect(await page.evaluate(i=>MathsApp._pool().some(q=>q.id===i),id)).toBe(false);
  await page.locator('.mx-tab[data-tab="flag"]').click();
  await expect(page.locator('.mx-q')).toHaveCount(1);
  await expect(page.locator('.mx-q.flag')).toHaveCount(1);
  await page.locator('.mx-tab[data-tab="done"]').click();
  await expect(page.locator('.mx-q')).toHaveCount(1);
});

test('H3: its own tab, loaded only when opened, never in the dropdowns or Generate; ticks leave the list',async({page})=>{
  await page.addInitScript(()=>{self.__mathsH3={v:1,course:'h3',questions:Array.from({length:7},(_,i)=>({id:'h3q'+i,course:'h3',topic:'H3',subtopic:null,level:null,marks:null,source:'H3',ref:'Q'+(i+1),oos:false,body:'<p>Prove $x^'+i+'\\ge 0$.</p>'}))}});
  await open(page);await page.evaluate(()=>setView('maths'));
  await page.waitForFunction(()=>self.MathsApp&&MathsApp.questions);
  expect(await page.evaluate(()=>MathsApp.h3)).toBeNull();
  await page.locator('.mx-tab[data-tab="h3"]').click();
  await expect(page.locator('.mx-q')).toHaveCount(7);
  await expect(page.locator('.mx-q .mx-cat').first()).toHaveText('H3');
  expect(await page.evaluate(()=>MathsApp._pool().some(q=>q.course==='h3'))).toBe(false);
  await page.locator('#mxH5').click();
  await expect(page.locator('.mx-q')).toHaveCount(5);
  await page.locator('.mx-q').first().locator('.mx-done').click();
  await expect(page.locator('.mx-q')).toHaveCount(4);
  await page.locator('.mx-tab[data-tab="done"]').click();
  await expect(page.locator('.mx-q')).toHaveCount(1);
});

test('all topics: out-of-syllabus questions can come up, at half the chance',async({page})=>{
  await open(page);await page.evaluate(()=>setView('maths'));
  await page.waitForFunction(()=>self.MathsApp&&MathsApp.questions);
  const r=await page.evaluate(()=>{let oos=0,n=0;for(let i=0;i<4000;i++){const d=MathsApp._draw(1)[0];n++;if(d.oos)oos++}return oos/n});
  expect(r).toBeGreaterThan(.05);expect(r).toBeLessThan(.13); // 1 of 6 at half weight: 0.5/5.5 ≈ 0.09
});

test('the add-ons banner: points to Settings, goes away for good when dismissed; off once both add-ons are on',async({page})=>{
  await page.addInitScript(()=>{window.__addonsBanner=1});
  await openApp(page);
  await expect(page.locator('#addonsBanner')).toBeVisible();
  await page.locator('#addonsGo').click();
  await expect(page.locator('#setModal')).toBeVisible();
  await expect(page.locator('#sMaths')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2.addonsBanner'))).toBe('no');
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  await expect(page.locator('#addonsBanner')).toHaveCount(0);
});
