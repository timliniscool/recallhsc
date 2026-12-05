#!/usr/bin/env node
/* The opening, captured for docs/intro/: Playwright videos at iPad landscape (light and dark), stills of every phase at
   iPad portrait and landscape, a laptop and a phone (animations paused and seeked, so each still is exact), and frame
   timings with the CPU slowed 4x (an old iPad stand-in).
     node tools/serve.cjs 8790      then      BASE=http://localhost:8790/recallhsc/ node tools/intro-capture.cjs [video|stills|timing|all]
   STILLS=<dir> puts the stills somewhere else (they're for checking, not committed). */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs'),os=require('os'),{execFileSync}=require('child_process');
const BASE=process.env.BASE||'http://localhost:8790/recallhsc/';
const what=process.argv[2]||'all';
const OUT=path.join(__dirname,'..','docs','intro');
const STILLS=process.env.STILLS||path.join(OUT,'stills');
const channel=process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome');
const NS='essayRecall2m.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const SIZES={'ipad-landscape':{width:1180,height:820,dpr:2},'ipad-portrait':{width:820,height:1180,dpr:2},laptop:{width:1440,height:900,dpr:1},phone:{width:390,height:844,dpr:3}};
const seed=([NS,theme])=>{
  if(sessionStorage.getItem('__m'))return;sessionStorage.setItem('__m','1');
  localStorage.clear();localStorage.setItem(NS+'seen','1');localStorage.setItem(NS+'hwOffer','no');localStorage.setItem(NS+'hw','0');
  localStorage.setItem(NS+'state.sample',JSON.stringify({startG:0,g:0,ti:0,learned:[],started:true}));
  localStorage.setItem(NS+'settings',JSON.stringify({theme,hide:false}));
};
/* video: Playwright drives the page and takes its screencast (CDP), encoded with ffmpeg from PATH; frames are
   timestamped, so the clip plays at real speed (Playwright's own recordVideo needs a separate ffmpeg download) */
async function record(page,vp){
  const cdp=await page.context().newCDPSession(page),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rhsc-intro-')),frames=[];
  cdp.on('Page.screencastFrame',async f=>{const n=path.join(dir,String(frames.length).padStart(5,'0')+'.png');fs.writeFileSync(n,Buffer.from(f.data,'base64'));frames.push({n,t:f.metadata.timestamp});try{await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId})}catch(_){}});
  await cdp.send('Page.startScreencast',{format:'png',maxWidth:vp.width*vp.dpr,maxHeight:vp.height*vp.dpr,everyNthFrame:1});
  return async out=>{await cdp.send('Page.stopScreencast');await new Promise(r=>setTimeout(r,200));
    const fwd=p=>p.split(path.sep).join('/');
    const list=frames.map((f,i)=>`file '${fwd(f.n)}'\nduration ${Math.max(.008,((frames[i+1]||f).t-f.t)||.033).toFixed(4)}`).join('\n')+(frames.length?`\nfile '${fwd(frames[frames.length-1].n)}'`:'');
    fs.writeFileSync(path.join(dir,'list.txt'),list);
    execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(dir,'list.txt'),'-vf','fps=60,scale=trunc(iw/2)*2:trunc(ih/2)*2','-pix_fmt','yuv420p','-c:v','libx264','-preset','slow','-crf','20','-movflags','+faststart',out]);
    fs.rmSync(dir,{recursive:true,force:true});console.log('saved',path.relative(process.cwd(),out),frames.length+' frames')};
}
async function video(browser){
  fs.mkdirSync(OUT,{recursive:true});
  const vp={width:1180,height:820,dpr:1};
  for(const theme of ['light','dark']){
    const ctx=await browser.newContext({viewport:{width:vp.width,height:vp.height},deviceScaleFactor:vp.dpr,userAgent:IPAD,hasTouch:true,colorScheme:theme});
    const page=await ctx.newPage();await page.addInitScript(seed,[NS,theme]);
    // a first visit, so the fonts are cached as they are for a returning student; then the launch that's recorded
    await page.goto(BASE);await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>{try{sessionStorage.removeItem('essayRecall2m.introShown')}catch(_){}});
    const stop=await record(page,vp);
    await page.goto(BASE+'?intro',{waitUntil:'commit'});await page.waitForTimeout(2600);
    await stop(path.join(OUT,`intro-ipad-landscape-${theme}.mp4`));await ctx.close();
  }
}
async function stills(browser){
  fs.mkdirSync(STILLS,{recursive:true});
  for(const [label,vp] of Object.entries(SIZES))for(const theme of ['light','dark']){
    const ctx=await browser.newContext({viewport:{width:vp.width,height:vp.height},deviceScaleFactor:vp.dpr,userAgent:IPAD,hasTouch:true,colorScheme:theme});
    const page=await ctx.newPage();await page.addInitScript(seed,[NS,theme]);
    await page.clock.install(); // holds the lift timer, so the phases can be seeked
    await page.goto(BASE+'?intro');await page.waitForSelector('#intro.go');
    await page.evaluate(()=>document.fonts.ready);
    for(const t of (process.env.TIMES||"0,240,480,700,900,1100,1340").split(",").map(Number)){
      await page.evaluate(t=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=t}),t);
      await page.screenshot({path:path.join(STILLS,`${label}-${theme}-${String(t).padStart(4,'0')}.png`)});
    }
    await ctx.close();
  }
  console.log('saved stills to',STILLS);
}
async function timing(browser){
  const res={};
  for(const theme of ['light','dark']){
    const ctx=await browser.newContext({viewport:{width:1180,height:820},userAgent:IPAD,hasTouch:true,colorScheme:theme});
    const page=await ctx.newPage();await page.addInitScript(seed,[NS,theme]);
    const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:+(process.env.CPU||4)});
    await page.addInitScript(()=>{const d=[];let last=0;const f=t=>{if(last)d.push(t-last);last=t;if(d.length<400)requestAnimationFrame(f)};requestAnimationFrame(f);self.__frames=d;
      self.__lt=0;try{new PerformanceObserver(l=>l.getEntries().forEach(e=>self.__lt+=e.duration)).observe({type:'longtask',buffered:true});self.__ltl=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>self.__ltl.push([Math.round(e.startTime),Math.round(e.duration)]))).observe({type:'longtask',buffered:true})}catch(_){}
      new MutationObserver((m,o)=>{const el=document.getElementById('intro');if(el&&!self.__go&&el.classList.contains('go'))self.__go=performance.now();if(!el&&self.__go){self.__introMs=performance.now()-self.__go;o.disconnect()}}).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class']})});
    await page.goto(BASE+'?intro',{waitUntil:'commit'});await page.waitForTimeout(3500);
    const r=await page.evaluate(()=>{const d=self.__frames.slice().sort((a,b)=>a-b);const q=p=>+d[Math.floor(p*(d.length-1))].toFixed(1);
      return{frames:d.length,p50:q(.5),p95:q(.95),max:q(1),longTasksMs:Math.round(self.__lt),goAtMs:Math.round(self.__go||-1),introMs:Math.round(self.__introMs||-1),longTasks:self.__ltl}});
    res[theme]=r;await ctx.close();
  }
  console.log('4x CPU slowdown:',JSON.stringify(res));
  fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'timing-4x-cpu.json'),JSON.stringify({note:'main-thread frame gaps (ms) with the CPU slowed 4x at iPad landscape; the opening itself runs on the compositor (transform/opacity) while the app boots underneath',...res},null,2)+'\n');
}
(async()=>{
  const browser=await chromium.launch({channel});
  try{
    if(what==='all'||what==='stills')await stills(browser);
    if(what==='all'||what==='video')await video(browser);
    if(what==='all'||what==='timing')await timing(browser);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
