#!/usr/bin/env node
/* Desktop performance: idle main-thread use and typing latency (MacBook-class window, no throttling, and 4x slower).
     node tools/serve.cjs 8772      then      BASE=http://localhost:8772/recallhsc/ node tools/perf-profile.cjs <label>
   Writes docs/redesign-workspace-2/perf/<label>.json. Idle: share of a 5 s window the main thread spent on tasks,
   and how many animation frames ran (0 means nothing is animating while nothing happens). Typing: Event Timing
   durations for each key (input to next paint: in headless Chromium this includes software rendering, so it reads high;
   the handler time, the main-thread part, is the figure that carries over to a real Mac), and long tasks while typing. */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE||'http://localhost:8772/recallhsc/';
const label=process.argv[2]||'now';
(async()=>{
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  const out={};
  for(const rate of [1,4]){
    const ctx=await browser.newContext({viewport:{width:1512,height:945},deviceScaleFactor:2});
    const page=await ctx.newPage();const cdp=await ctx.newCDPSession(page);
    await page.addInitScript(()=>{if(sessionStorage.x)return;sessionStorage.x=1;localStorage.clear();const NS=(document.currentScript&&0)||'essayRecall2.';
      for(const ns of ['essayRecall2.','essayRecall2m.']){localStorage.setItem(ns+'seen','1');localStorage.setItem(ns+'state.sample',JSON.stringify({startG:0,g:9,ti:1,learned:Array(9).fill(true),started:true}));localStorage.setItem(ns+'settings',JSON.stringify({hide:false}))}
      window.__ev=[];window.__lt=[];window.__raf=0;const R=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>R(t=>{window.__raf++;f(t)});
      try{new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(/key|input/.test(e.name))window.__ev.push([e.name,Math.round(e.duration),Math.round(e.processingEnd-e.processingStart)])})).observe({type:'event',durationThreshold:16,buffered:true})}catch(_){}
      try{new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__lt.push(Math.round(e.duration)))).observe({type:'longtask'})}catch(_){}});
    await page.goto(BASE);await page.waitForFunction(()=>typeof task!=='undefined'&&task);
    if(process.env.CSS)await page.addStyleTag({content:process.env.CSS});if(process.env.JS)await page.evaluate(process.env.JS);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate});await cdp.send('Performance.enable');
    await page.waitForTimeout(3000);
    const m=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    let a=await m();const raf0=await page.evaluate(()=>window.__raf);await page.waitForTimeout(5000);let b=await m();const raf1=await page.evaluate(()=>window.__raf);
    const idle={mainThreadBusy:+((b.TaskDuration-a.TaskDuration)/5*100).toFixed(1)+'%',script:+((b.ScriptDuration-a.ScriptDuration)*1000).toFixed(0)+'ms',layout:+((b.LayoutDuration-a.LayoutDuration)*1000).toFixed(0)+'ms',style:+((b.RecalcStyleDuration-a.RecalcStyleDuration)*1000).toFixed(0)+'ms',rafCallbacks:raf1-raf0};
    await page.evaluate(()=>{window.__ev.length=0;window.__lt.length=0});
    const text='Leadership is rarely found where we expect it, and democracy has long underestimated';
    a=await m();const t0=Date.now();
    await page.locator('#ta').pressSequentially(text,{delay:70});
    b=await m();const secs=(Date.now()-t0)/1000;
    await page.waitForTimeout(400);
    const [ev,lt]=await page.evaluate(()=>[window.__ev,window.__lt]);
    // the Event Timing API only reports events over 16 ms: everything else was under a frame
    const keys=text.length*2;
    const typing={keystrokes:text.length,eventsOver16ms:ev.length,worstEventMs:ev.reduce((x,e)=>Math.max(x,e[1]),0),
      p95EventMs:ev.length?ev.map(e=>e[1]).sort((x,y)=>x-y)[Math.floor(ev.length*.95)]:'<16',p95HandlerMs:ev.length?ev.map(e=>e[2]).sort((x,y)=>x-y)[Math.floor(ev.length*.95)]:'<16',worstHandlerMs:ev.reduce((x,e)=>Math.max(x,e[2]),0),mainThreadBusy:+((b.TaskDuration-a.TaskDuration)/secs*100).toFixed(1)+'%',
      longTasks:lt.length,longestTaskMs:Math.max(0,...lt),layoutMs:+((b.LayoutDuration-a.LayoutDuration)*1000).toFixed(0),styleMs:+((b.RecalcStyleDuration-a.RecalcStyleDuration)*1000).toFixed(0),scriptMs:+((b.ScriptDuration-a.ScriptDuration)*1000).toFixed(0)};
    out['cpu'+rate+'x']={idle,typing};
    await ctx.close();
  }
  await browser.close();
  const dir=path.join(__dirname,'..','docs','redesign-workspace-2','perf');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,label+'.json'),JSON.stringify(out,null,1));console.log(JSON.stringify(out));
})().catch(e=>{console.error(e);process.exit(1)});
