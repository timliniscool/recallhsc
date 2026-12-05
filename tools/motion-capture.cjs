#!/usr/bin/env node
/* Motion captures for docs/redesign-workspace-2/motion/: frame sequences and short videos of the opening and of a
   Check (right and wrong), and frame timings with the CPU slowed 4x (an old iPad stand-in).
     node tools/serve.cjs 8772      then      BASE=http://localhost:8772/recallhsc/ node tools/motion-capture.cjs [what]
   what: intro | check | timing | all (default). */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs'),os=require('os'),{execFileSync}=require('child_process');
const BASE=process.env.BASE||'http://localhost:8772/recallhsc/';
const what=process.argv[2]||'all';
const OUT=path.join(__dirname,'..','docs','redesign-workspace-2','motion');
const NS='essayRecall2m.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const VP={width:1180,height:820};
const seed=(o={})=>([NS,o])=>{
  if(sessionStorage.getItem('__m'))return;sessionStorage.setItem('__m','1');
  localStorage.clear();localStorage.setItem(NS+'seen','1');localStorage.setItem(NS+'hwOffer','no');localStorage.setItem(NS+'hw',o.hw?'1':'0');
  localStorage.setItem(NS+'state.sample',JSON.stringify({startG:0,g:o.g||0,ti:o.ti||0,learned:o.learned||[],started:true}));
  localStorage.setItem(NS+'settings',JSON.stringify({theme:o.theme||'light',hide:false}));
};
async function ctxFor(browser,{theme='light'}={}){
  return browser.newContext({viewport:VP,userAgent:IPAD,hasTouch:true,deviceScaleFactor:1,colorScheme:theme});
}
/* video: the page's own screencast (CDP) encoded with ffmpeg from PATH (Playwright's video recorder needs a separate
   download); frames are timestamped, so the clip plays at real speed */
async function record(page){
  const cdp=await page.context().newCDPSession(page),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rhsc-cast-')),frames=[];
  cdp.on('Page.screencastFrame',async f=>{const n=path.join(dir,String(frames.length).padStart(5,'0')+'.jpg');fs.writeFileSync(n,Buffer.from(f.data,'base64'));frames.push({n,t:f.metadata.timestamp});try{await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId})}catch(_){}});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:VP.width,maxHeight:VP.height,everyNthFrame:1});
  return async name=>{await cdp.send('Page.stopScreencast');await new Promise(r=>setTimeout(r,200));
    const fwd=p=>p.split(path.sep).join('/');
    const list=frames.map((f,i)=>`file '${fwd(f.n)}'\nduration ${Math.max(.016,((frames[i+1]||f).t-f.t)||.033).toFixed(3)}`).join('\n')+(frames.length?`\nfile '${fwd(frames[frames.length-1].n)}'`:'');
    fs.writeFileSync(path.join(dir,'list.txt'),list);
    execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(dir,'list.txt'),'-vf','fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2','-pix_fmt','yuv420p','-c:v','libx264','-crf','22',path.join(OUT,name)]);
    fs.rmSync(dir,{recursive:true,force:true});console.log('saved',name,frames.length+' frames')};
}
async function intro(browser){
  // a video, then a frame sequence taken from it (screenshots are too slow to catch a 2 s animation)
  for(const theme of ['light','dark']){
    const ctx=await ctxFor(browser,{theme});const page=await ctx.newPage();
    await page.addInitScript(seed({theme}),[NS,{theme}]);
    await page.goto('about:blank');const stop=await record(page);
    await page.goto(BASE+'?intro',{waitUntil:'commit'});await page.waitForTimeout(3000);
    const name=theme==='dark'?'intro-dark.mp4':'intro.mp4';await stop(name);await ctx.close();
    if(theme==='light')for(const t of [100,300,500,700,900,1100,1300,1500,1700,1900,2200]){
      execFileSync('ffmpeg',['-y','-loglevel','error','-ss',(t/1000).toFixed(2),'-i',path.join(OUT,name),'-frames:v','1',path.join(OUT,'intro-'+String(t).padStart(4,'0')+'ms.png')]);
    }
  }
  console.log('saved intro frames');
}
async function check(browser){
  const ctx=await ctxFor(browser);const page=await ctx.newPage();
  await page.addInitScript(seed({g:0,ti:5}),[NS,{g:0,ti:5}]);
  await page.goto(BASE);await page.waitForFunction(()=>typeof task!=='undefined'&&task);await page.waitForTimeout(800);
  const stop=await record(page);
  const shots=async(prefix)=>{for(const t of [60,240,520,900]){await page.waitForTimeout(t===60?60:t-[60,240,520,900][[60,240,520,900].indexOf(t)-1]);await page.screenshot({path:path.join(OUT,`${prefix}-${String(t).padStart(4,'0')}ms.png`)})}};
  // wrong first
  await page.locator('#ta').pressSequentially('Leadership is never found where',{delay:35});await page.keyboard.press('Enter');
  await shots('check-wrong');await page.waitForTimeout(900);
  await page.evaluate(()=>retry());await page.waitForTimeout(500);
  const t=await page.evaluate(()=>task.text);
  await page.locator('#ta').pressSequentially(t,{delay:35});await page.keyboard.press('Enter');
  await shots('check-right');await page.waitForTimeout(2600); // and on to the next step (the sentence is learnt)
  await page.screenshot({path:path.join(OUT,'check-right-next.png')});
  await stop('check.mp4');await ctx.close();
}
// frame timings with the CPU slowed 4x: the gaps between animation frames while each thing animates
async function timing(browser){
  const res={};
  const measure=async(page,fn,ms)=>{
    await page.evaluate(()=>{window.__f=[];let l=performance.now();const f=t=>{window.__f.push(t-l);l=t;if(window.__f.length<2000)window.__fr=requestAnimationFrame(f)};window.__fr=requestAnimationFrame(f)});
    await fn();await page.waitForTimeout(ms);
    const d=await page.evaluate(()=>{cancelAnimationFrame(window.__fr);return window.__f.slice(2)});
    if(!d.length)return{frames:0};d.sort((a,b)=>a-b);const q=p=>+d[Math.min(d.length-1,Math.floor(d.length*p))].toFixed(1);
    return{frames:d.length,p50:q(.5),p95:q(.95),max:+d[d.length-1].toFixed(1),over20ms:+(d.filter(x=>x>20).length/d.length*100).toFixed(1)+'%',fps:+(1000/(d.reduce((a,b)=>a+b,0)/d.length)).toFixed(0)};
  };
  const ctx=await ctxFor(browser);const page=await ctx.newPage();
  const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await page.addInitScript(seed({g:0,ti:5}),[NS,{g:0,ti:5}]);
  // the opening: frames recorded from the very first one (before the app's scripts), and the long tasks while it plays.
  // Its animations are transform/opacity on the compositor, so they keep moving even while the app boots underneath.
  await page.addInitScript(()=>{window.__f=[];window.__lt=[];let l=performance.now();const f=t=>{window.__f.push(t-l);l=t;if(t<2200)requestAnimationFrame(f)};requestAnimationFrame(f);
    try{new PerformanceObserver(o=>o.getEntries().forEach(e=>window.__lt.push(Math.round(e.duration)))).observe({type:'longtask',buffered:true})}catch(_){}});
  await page.goto(BASE+'?intro',{waitUntil:'commit'});await page.waitForTimeout(2600);
  {const [d,lt]=await page.evaluate(()=>[window.__f.slice(1),window.__lt]);d.sort((a,b)=>a-b);const q=p=>+d[Math.min(d.length-1,Math.floor(d.length*p))].toFixed(1);
   res.intro={frames:d.length,p50:q(.5),p95:q(.95),max:+d[d.length-1].toFixed(1),longTasksMs:lt,note:'main-thread frames while the app boots under the curtain; the curtain animations run on the compositor'}}
  await page.waitForFunction(()=>typeof task!=='undefined'&&task);await page.waitForTimeout(600);
  const t=await page.evaluate(()=>task.text);await page.locator('#ta').fill(t);
  res.checkRight=await measure(page,()=>page.keyboard.press('Enter'),1200);
  await page.waitForTimeout(2600);
  await page.locator('#ta').fill('Totally different words here now');
  res.checkWrong=await measure(page,()=>page.keyboard.press('Enter'),1000);
  res.palette=await measure(page,()=>page.keyboard.press('Control+k'),700);
  await page.keyboard.press('Escape');
  res.statsFirstOpen=await measure(page,()=>page.evaluate(()=>setView('stats')),900);
  await page.evaluate(()=>setView('mem'));await page.waitForTimeout(500);
  res.statsAgain=await measure(page,()=>page.evaluate(()=>setView('stats')),900);
  await page.evaluate(()=>setView('mem'));await page.waitForTimeout(400);
  res.nextStep=await measure(page,()=>page.evaluate(()=>{retry();skip()}),700);
  await ctx.close();
  fs.writeFileSync(path.join(OUT,'frame-timings-cpu4x.json'),JSON.stringify(res,null,1));
  console.log(JSON.stringify(res,null,1));
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  if(what==='all'||what==='intro')await intro(browser);
  if(what==='all'||what==='check')await check(browser);
  if(what==='all'||what==='timing')await timing(browser);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
