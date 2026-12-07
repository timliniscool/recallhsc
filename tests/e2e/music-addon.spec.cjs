'use strict';
/* The HSC Music add-on (js/music/addon.js): off by default and then invisible and unloaded; switched on in Settings
   (or with ?music=1, where the old music site sends its students) it shows its pages and copies the music site's
   saved work (essayRecall2m.*) into this site without deleting it. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

// any music file other than the tiny always-loaded hook
const MUSIC=/\/js\/(music\/(?!addon\.js)|aural\/|vendor\/(verovio|ort|smplr|tiny-inflate)\/)|\/css\/(music|aural)\.css|\/css\/fonts\/recall-notation|\/audio\/|\/img\/guide\//;
const watch=page=>{const urls=[];page.on('request',r=>{if(MUSIC.test(new URL(r.url()).pathname))urls.push(r.url())});return urls};

const n=(step,oct)=>({step,oct,alter:0,tie:false});
const FIG={id:'fa1',key:0,time:[3,4],bars:1,staves:[{name:'Viola',clef:'alto',bars:[[{dur:'q',dots:0,notes:[n('C',4)]},{dur:'q',dots:0,notes:[n('D',4)]},{dur:'q',dots:0,notes:[n('E',4)]}]]}]};
// the music site's saved work, as it was stored there
const OLD={
  lib:[{id:'m1',title:'Music essay',text:'The viola rises by step (Fig. 1) [[fig:fa1]] and the mood lifts.',kind:'essay',updated:1},
    {id:'x1',title:'Clashing id',text:'A different essay that happens to share an id.',kind:'essay',updated:1}],
  'state.m1':{startG:0,g:1,ti:0,learned:[true],started:true},
  'state.x1':{startG:0,g:0,ti:0,learned:[],started:true,marker:'music'},
  figs:{fa1:FIG},figHints:{fa1:'b'},figMode:'tap',figLearn:{on:false},
  'aural.hist':[{pct:80,at:1}],'aural.tab':'lib',
  settings:{figHint:'c',mode:'exact',gsec:'an-lon'},
};
const MAIN_LIB=[{id:'x1',title:'Main essay',text:'A main site essay.',kind:'essay',updated:1}];
const seedOld=page=>page.evaluate(o=>{for(const[k,v]of Object.entries(o))localStorage.setItem('essayRecall2m.'+k,JSON.stringify(v))},OLD);
const oldKeys=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('essayRecall2m.')).sort());

test('off (the default): no music file loads, and nothing of it shows in the sidebar, menus, Ctrl K or Settings',async({page})=>{
  const urls=watch(page);
  const errors=await openApp(page,{music:false});
  // the idle-time loads have run (handwriting, effects, Don)
  await page.waitForTimeout(3500);
  await expect(page.locator('.side .nav[data-view="mguide"], .side .nav[data-view="aural"]')).toHaveCount(0);
  await expect(page.locator('#mFigDrill, #mCalib, #frecFoot, #sFigHint, #sFigLearn, #viewMguide, #viewAural')).toHaveCount(0);
  await page.evaluate(()=>openPalette());
  for(const q of ['aural','music','figures']){
    await page.locator('#cmdkInput').fill(q);
    await expect(page.locator('#cmdkList')).not.toContainText(/Aural|Music HSC guide|Figures only|Train the reader/);
  }
  await page.keyboard.press('Escape');
  // the essay editors stay plain text boxes, and opening them loads nothing
  await page.evaluate(()=>openUpload());
  expect(await page.evaluate(()=>$('upText').tagName)).toBe('TEXTAREA');
  await page.evaluate(()=>{closeUpload();openSettings('app')});
  await expect(page.locator('#sMusic')).not.toBeChecked();
  await expect(page.locator('#sFigHint')).toHaveCount(0);
  // a music view in the address bar or saved settings falls back to Memorise
  await page.evaluate(()=>setView('aural'));
  expect(await page.evaluate(()=>SET.view)).toBe('mem');
  expect(urls).toEqual([]);
  expect(await page.evaluate(()=>!!document.querySelector('script[src*="js/music/"]:not([src$="addon.js"]),script[src*="js/aural/"],link[href*="music.css"],link[href*="aural.css"]'))).toBe(false);
  expect(errors).toEqual([]);
});

test('turning it on in Settings shows its pages and brings in the music site’s work, keeping both copies',async({page})=>{
  const errors=await openApp(page,{seed:{lib:MAIN_LIB,'state.x1':{startG:0,g:0,ti:0,learned:[],started:true,marker:'main'}},music:false});
  await seedOld(page);
  const before=await oldKeys(page);
  await page.evaluate(()=>openSettings('app'));
  await page.locator('#sMusic').check();
  await expect(page.locator('.side .nav[data-view="mguide"]')).toHaveCount(1);
  await expect(page.locator('.side .nav[data-view="aural"]')).toHaveCount(1);
  const got=await page.evaluate(()=>({
    ids:LIB.map(e=>e.id),texts:LIB.map(e=>e.text),
    main:JSON.parse(localStorage.getItem('essayRecall2.state.x1')).marker,
    moved:JSON.parse(localStorage.getItem('essayRecall2.state.x1-m')).marker,
    m1:JSON.parse(localStorage.getItem('essayRecall2.state.m1')).g,
    figs:Object.keys(JSON.parse(localStorage.getItem('essayRecall2.figs'))),
    hints:JSON.parse(localStorage.getItem('essayRecall2.figHints')),
    mode:JSON.parse(localStorage.getItem('essayRecall2.figMode')),
    hist:JSON.parse(localStorage.getItem('essayRecall2.aural.hist')),
    figHint:SET.figHint,setMode:SET.mode,
    done:!!localStorage.getItem('essayRecall2.musicMigrated'),on:localStorage.getItem('essayRecall2.music'),
  }));
  expect(got.ids).toEqual(['x1','m1','x1-m']);
  expect(got.texts[0]).toBe('A main site essay.');
  expect([got.main,got.moved,got.m1]).toEqual(['main','music',1]);
  expect(got.figs).toEqual(['fa1']);
  expect([got.hints,got.mode,got.hist]).toEqual([{fa1:'b'},'tap',[{pct:80,at:1}]]);
  expect([got.figHint,got.setMode]).toEqual(['c','standard']); // music-only settings come over, the rest stay this site's
  expect([got.done,got.on]).toEqual([true,'1']);
  expect(await oldKeys(page)).toEqual(before); // nothing deleted
  // the music essays are in the essay switcher and Ctrl K
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{closeSettings();renderSwitcher()});
  await expect(page.locator('#essPop')).toContainText('Music essay');
  await page.evaluate(()=>openPalette());
  await page.locator('#cmdkInput').fill('aural');
  await expect(page.locator('#cmdkList')).toContainText('Aural');
  await page.keyboard.press('Escape');
  // an essay with a figure loads the figure tools and shows its chip
  await page.evaluate(()=>switchEssay('m1'));
  await page.waitForFunction(()=>!!self.MusicApp);
  await expect(page.locator('#chip')).toHaveText('Fig. 1');
  // off again: its pages go
  await page.evaluate(()=>{MusicAddon.set(false)});
  await expect(page.locator('.side .nav[data-view="mguide"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('?music=1 (the old music site’s redirect) turns it on and brings the work over',async({page})=>{
  await openApp(page,{music:false});
  await seedOld(page);
  await page.goto('./?music=1#aural');
  await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  expect(await page.evaluate(()=>[localStorage.getItem('essayRecall2.music'),LIB.map(e=>e.id),location.search,SET.view])).toEqual(['1',['m1','x1'],'','aural']);
  await expect(page.locator('#auralTitle')).toHaveText('Aural');
  expect((await oldKeys(page)).length).toBe(Object.keys(OLD).length);
});

test('on, with no figures in the essay: nothing of it loads until one of its pages opens',async({page})=>{
  const urls=watch(page);
  await openApp(page,{music:true});
  await page.waitForTimeout(3500);
  expect(urls).toEqual([]);
  await expect(page.locator('.side .nav[data-view="mguide"]')).toHaveCount(1);
  await page.locator('.side .nav[data-view="mguide"]').evaluate(b=>b.click());
  await expect(page.locator('#hgTitle')).toHaveText('Music HSC guide');
  expect(urls.some(u=>u.includes('js/music/guide.js'))).toBe(true);
  expect(urls.some(u=>u.includes('js/aural/'))).toBe(false);
  // the English rubric guide is still its own page
  await page.evaluate(()=>setView('guide'));
  await expect(page.locator('#gnav')).toContainText('Common Module');
});
