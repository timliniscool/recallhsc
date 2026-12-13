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
async function open(page,more){
  await page.addInitScript(b=>{window.__mathsBanks=b},[BANKS['bank-adv.json'],BANKS['bank-mx2.json']].concat(more||[]));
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
  await expect(page.locator('#mxBc')).toHaveText('All HSC courses');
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
  await expect(page.locator('#mxN')).toHaveText('1'); // 1 the first time
  for(let i=0;i<5;i++)await page.locator('#mxPlus').click();await expect(page.locator('#mxN')).toHaveText('6');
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

test('H3 and Integration Bee: courses on their own in the Course dropdown, with their own levels text',async({page})=>{
  const mk=(c,t,lv,i)=>({id:c+i,course:c,topic:t,subtopic:null,level:lv,marks:null,source:c==='ib'?'MIT Integration Bee 2015':'H3',ref:c==='ib'?'Qualifier Q'+(i+1):null,oos:false,body:'\\[\\int_0^1 x^'+i+'\\,dx\\]'});
  await open(page,[{course:'h3',questions:Array.from({length:4},(_,i)=>mk('h3','H3',null,i))},{course:'ib',levels:{1:'Beginner',6:'Olympiad'},questions:Array.from({length:6},(_,i)=>mk('ib','Integration Bee',i+1,i))}]);await page.locator('.maths-nav').click();
  await page.locator('#mxBc').click();
  await page.locator('input[data-cx="h3"]').check();
  await expect(page.locator('#mxBc')).toHaveText('H3');
  await expect(page.locator('#mxBt')).toBeDisabled();await expect(page.locator('#mxBl')).toBeDisabled();
  await expect(page.locator('.mx-left')).toContainText('4 available');
  await page.locator('input[data-cx="ib"]').check();
  await expect(page.locator('#mxBc')).toHaveText('Integration Bee');
  await expect(page.locator('#mxBl')).toBeEnabled();
  await page.locator('#mxDone').click();
  await page.locator('#mxBl').click();
  await expect(page.locator('.mx-opt:has(input[data-ll="6"]) .mx-desc')).toHaveText('Olympiad');
  await page.locator('input[data-ll="1"]').uncheck();await page.locator('#mxDone').click();
  await expect(page.locator('.mx-left')).toContainText('5 available');
  for(let i=0;i<4;i++)await page.locator('#mxPlus').click(); // from 1 to 5
  await page.locator('#mxGo').click();
  await expect(page.locator('.mx-q')).toHaveCount(5);
  await expect(page.locator('.mx-q .mx-src').first()).toHaveText(/^MIT Integration Bee 2015, Qualifier Q\d$/);
  await expect(page.locator('.mx-q .mx-cat').first()).toHaveText(/^Integration Bee · Level \d$/);
  // back to an HSC course: the Bee's questions are gone, topics come back
  await page.locator('#mxBc').click();await page.locator('input[data-cc="mx2"]').check();
  await expect(page.locator('#mxBt')).toBeEnabled();
  expect(await page.evaluate(()=>MathsApp._pool().some(q=>q.course==='ib'||q.course==='h3'))).toBe(false);
});
test('all topics: out-of-syllabus questions can come up, at half the chance',async({page})=>{
  await open(page);await page.evaluate(()=>setView('maths'));
  await page.waitForFunction(()=>self.MathsApp&&MathsApp.questions);
  const r=await page.evaluate(()=>{let oos=0,n=0;for(let i=0;i<4000;i++){const d=MathsApp._draw(1)[0];n++;if(d.oos)oos++}return oos/n});
  expect(r).toBeGreaterThan(.05);expect(r).toBeLessThan(.13); // 1 of 6 at half weight: 0.5/5.5 ≈ 0.09
});

test('the add-ons banner never shows with onboarding: a first-time visitor gets it on a later visit, once nothing of onboarding is open',async({page})=>{
  await page.addInitScript(()=>{window.__addonsBanner=1;if(!sessionStorage.getItem('__fresh')){sessionStorage.setItem('__fresh','1');localStorage.clear()}});
  await page.goto('./');await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  await expect(page.locator('#howto')).toBeVisible();
  await expect(page.locator('#addonsBanner')).toHaveCount(0);
  await page.locator('#bHowto').click(); // onward to adding an essay or picking where to start
  await page.waitForTimeout(1800);
  await expect(page.locator('#addonsBanner')).toHaveCount(0); // not on the first visit at all
  // a later visit: once any onboarding step left open is closed, the banner comes
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  for(const sel of ['#upCancel','#bCloseStart'])if(await page.locator(sel).isVisible())await page.locator(sel).click();
  await expect(page.locator('#addonsBanner')).toBeVisible({timeout:4000});
  expect(await page.evaluate(()=>['howto','upModal','modal'].every(id=>document.getElementById(id).hidden))).toBe(true);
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

test('the page: the (i) opens and closes, course chips filter, Show source hides the source, G/J/T/F keys, All levels',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await open(page);await page.locator('.maths-nav').click();
  // the (i): a real button with a popover; Esc and an outside click close it
  await page.locator('#mxInfo').click();await expect(page.locator('#mxTip')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('#mxTip')).toBeHidden();await expect(page.locator('#mxInfo')).toBeFocused();
  await page.locator('#mxInfo').click();await page.mouse.click(5,600);await expect(page.locator('#mxTip')).toBeHidden();
  // chips: Ext 2 only
  await page.locator('.mx-chip[data-chip="adv"]').click();
  await expect(page.locator('#mxBc')).toHaveText('Extension 2');
  await expect(page.locator('.mx-prog-l')).toHaveText('0 of 3 ticked off');
  // keys: G generates, J moves, T ticks the current one off, F flags
  await page.locator('#mxPlus').click();await page.locator('#mxPlus').click();
  await page.locator('body').click({position:{x:5,y:600}});
  await page.keyboard.press('g');await expect(page.locator('.mx-q')).toHaveCount(3);
  await page.keyboard.press('j');await expect(page.locator('.mx-q.mx-cur')).toHaveCount(1);
  await page.keyboard.press('f');await expect(page.locator('.mx-q.mx-cur')).toHaveClass(/flag/);
  await page.keyboard.press('t');await expect(page.locator('.mx-q')).toHaveCount(2);
  await expect(page.locator('.mx-prog-l')).toHaveText('1 of 3 ticked off');
  // Show source
  await expect(page.locator('.mx-src').first()).toBeVisible();
  await page.locator('#mxSrc').click();await expect(page.locator('.mx-src').first()).toBeHidden();
  // All levels
  await page.locator('#mxBl').click();await page.locator('input[data-ll="3"]').uncheck();
  await page.locator('#mxLAll').click();await expect(page.locator('#mxBl')).toHaveText('All levels');
});

// switching the add-on on fetches it straight away, with a bar in its Settings row; switching it off stops that
test.describe('loading when switched on',()=>{
test.use({serviceWorkers:'block'}); // so the slowed-down answers below reach the page
async function settingsOff(page){
  await page.addInitScript(b=>{window.__mathsBanks=b},[BANKS['bank-adv.json'],BANKS['bank-mx2.json']]);
  await openApp(page,{raw:{addonsBanner:'no'}});
  await page.evaluate(()=>openSettings('app'));await expect(page.locator('#sMaths')).toBeVisible();
}
const flip=(page,v)=>page.evaluate(v=>{const s=document.getElementById('sMaths');s.checked=v;s.dispatchEvent(new Event('change'))},v);
test('switching Maths on loads it at once with a bar that reaches Ready; nothing loads while it is off',async({page})=>{
  const got=[];page.on('request',r=>{if(/\/maths\/|katex|stix|maths\.(css|js)/.test(r.url()))got.push(r.url())});
  // the banks arrive slowly, so the bar shows
  await page.route(/\/maths\/bank-[\w-]+\.json$/,async r=>{await new Promise(f=>setTimeout(f,500));r.fulfill({json:{v:1,course:'adv',questions:[]}})});
  await settingsOff(page);
  expect(got.filter(u=>!/js\/maths\/addon\.js/.test(u)),"nothing but the switch while it is off").toEqual([]);
  await flip(page,true);
  await expect.poll(()=>got.some(u=>/maths\/banks\.json/.test(u)),{timeout:1000}).toBe(true);
  const bar=page.locator('#setModal .addon-load[data-addon="maths"]');
  await expect(bar).toHaveClass(/\bon\b/);
  await expect(bar.locator('.al-l')).toContainText(/Loading Maths… \d+%/);
  await expect(bar.locator('.al-l')).toHaveText(/Maths ready/,{timeout:10000});
  expect(got.some(u=>/maths\/bank-adv\.json/.test(u))&&got.some(u=>/katex\.min\.js/.test(u))&&got.some(u=>/stix-two-text-regular/.test(u))).toBe(true);
  await expect(bar).toHaveCount(0,{timeout:3000}); // fades and goes
});
test('switching Maths off while it loads stops the loading; an error offers Retry',async({page})=>{
  // every bank fetch's signal, to see that switching off aborts them
  await page.addInitScript(()=>{const f=window.fetch;window.__sig=[];window.fetch=(u,o)=>{if(/maths\/bank-/.test(String(u))&&o&&o.signal)window.__sig.push(o.signal);return f(u,o)}});
  await page.route(/\/maths\/bank-[\w-]+\.json$/,()=>{}); // never answers
  await settingsOff(page);
  await flip(page,true);
  const bar=page.locator('#setModal .addon-load[data-addon="maths"]');
  await expect(bar.locator('.al-l')).toContainText('Loading Maths…');
  await expect.poll(()=>page.evaluate(()=>window.__sig.length)).toBeGreaterThan(0); // the banks are on their way
  await flip(page,false);
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(()=>AddonLoad.state('maths'))).toBe(null);
  expect(await page.evaluate(()=>[window.__sig.length>0,window.__sig.every(s=>s.aborted)])).toEqual([true,true]); // aborted
  // an error: Couldn't load, Retry
  await page.unroute(/\/maths\/bank-[\w-]+\.json$/);
  await page.route(/\/maths\/bank-adv\.json$/,r=>r.fulfill({status:500,body:'x'}));
  await flip(page,true);
  await expect(bar.locator('.al-l')).toContainText('Couldn’t load Maths');
  await page.unroute(/\/maths\/bank-adv\.json$/);
  await bar.locator('.al-retry').click();
  await expect(page.locator('#sMaths')).toBeChecked(); // Retry doesn't flip the switch
  await expect(page.locator('#setModal .addon-load[data-addon="maths"]').locator('.al-l')).toHaveText(/Maths ready/,{timeout:10000}).catch(async()=>{
    // quick from cache: no bar at all
    expect(await page.evaluate(()=>AddonLoad.state('maths'))).toBe(null)});
});
});

test('Try: a pad to work the question out by hand; ink kept per question; undo, clear, Esc',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await open(page);await page.locator('.maths-nav').click();await page.locator('#mxGo').click();
  const q=page.locator('.mx-q').first(),id=await q.getAttribute('data-id');
  await q.locator('.mx-try').click();
  const pad=page.locator('.mx-pad');await expect(pad).toBeVisible();
  await expect(pad.locator('.mx-pad-qb .katex').first()).toBeVisible(); // the question, typeset, pinned on top
  const draw=async(sel,y)=>{const b=await pad.locator(sel).boundingBox();await page.mouse.move(b.x+40,b.y+y);await page.mouse.down();await page.mouse.move(b.x+120,b.y+y+20,{steps:6});await page.mouse.up()};
  await draw('.mx-pad-page canvas',60);       // on the page
  await draw('.mx-pad-q canvas',20);          // on the question itself
  const saved=()=>page.evaluate(id=>JSON.parse(localStorage.getItem('essayRecall2.mathsInk.'+id)||'null'),id);
  await expect.poll(async()=>{const s=await saved();return s&&[s.q.length,s.w.length]}).toEqual([1,1]);
  await pad.locator('[data-pad="undo"]').click();
  await expect.poll(async()=>((await saved())||{q:[1]}).q.length).toBe(0);
  await pad.locator('[data-pad="erase"]').click();await draw('.mx-pad-page canvas',70); // the eraser takes the stroke
  await expect.poll(saved).toBe(null);
  await pad.locator('[data-pad="undo"]').click();                                     // and undo brings it back
  await expect.poll(async()=>((await saved())||{w:[]}).w.length).toBe(1);
  await page.keyboard.press('Escape');await expect(pad).toHaveCount(0);
  await expect(q.locator('.mx-try')).toHaveClass(/inked/);
  // opens again with the ink; Clear empties it
  await q.locator('.mx-try').click();await page.locator('[data-pad="clear"]').click();await page.locator('[data-pad="close"]').click();
  await expect.poll(saved).toBe(null);
  await expect(q.locator('.mx-try')).not.toHaveClass(/inked/);
});
