/* Shared browser-test helpers. */
'use strict';
const NS='essayRecall2.';
// open the app as a returning visitor (no first-visit popups), optionally with seeded storage
// music: the HSC Music add-on switched on (js/music/addon.js); figures start as whole-figure recalls (music-figux tests
// learning them step by step)
// MUSIC_ADDON=1 runs every test with the add-on switched on (it should change nothing outside music)
// bare: tablet mode (js/app.js bareOn). Tests run with it off unless they pass bare:'auto' (the device default) or true,
// so the tests of effects, Don and live statistics on tablet-sized screens keep testing those
async function openApp(page,{seed,raw,music,bare=false,url='./'}={}){
  if(music===undefined&&process.env.MUSIC_ADDON==='1')music=true;
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error'&&!/favicon|net::ERR_INTERNET_DISCONNECTED/.test(m.text()))errors.push(m.text())});
  await page.addInitScript(({seed,raw,NS,music,bare})=>{
    if(sessionStorage.getItem('__seeded'))return;sessionStorage.setItem('__seeded','1');
    localStorage.clear();
    localStorage.setItem(NS+'seen','1');
    const st={startG:0,g:0,ti:0,learned:[],started:true};
    localStorage.setItem(NS+'state.sample',JSON.stringify(st));
    for(const[k,v]of Object.entries(seed||{}))localStorage.setItem(NS+k,JSON.stringify(v));
    if(music){localStorage.setItem(NS+'music','1');localStorage.setItem(NS+'figLearn','{"on":false}')}
    for(const[k,v]of Object.entries(raw||{}))localStorage.setItem(NS+k,v);
    if(bare!=='auto'){let s={};try{s=JSON.parse(localStorage.getItem(NS+'settings')||'{}')||{}}catch(_){}if(!('bare' in s)){s.bare=bare;localStorage.setItem(NS+'settings',JSON.stringify(s))}}
  },{seed,raw,NS,music,bare});
  await page.goto(url);
  await page.waitForFunction(()=>typeof task!=='undefined'&&task&&typeof COMPUTE!=='undefined');
  // the features that load once the page is idle (handwriting, Don, the effects: js/features.js) are here too
  await page.waitForFunction(()=>self.__idleLoaded,null,{timeout:15000});
  return errors;
}
// type the current task's answer (optionally transformed) into the real input and wait for the marking
async function answer(page,fn){
  const text=await page.evaluate(()=>task.text);
  const val=fn?fn(text):text;
  await page.locator('#ta').fill(val);
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>phase!=='type'&&phase!=='marking');
  return page.evaluate(()=>phase);
}
// the add-on on, and its figure tools loaded (as an essay with figures, or opening the essay editor, would)
async function openMusic(page,o={}){
  const errors=await openApp(page,{...o,music:true});
  await page.evaluate(()=>MusicAddon.figures());
  return errors;
}
module.exports={openApp,openMusic,answer,NS};

