#!/usr/bin/env node
/* Screenshots for the polish pass (docs/redesign-workspace-2/polish/): the palette, the Check button, Don, the light
   theme, the first visit, dialogs, the toast, the live readout and the handwriting sheet.
     node tools/serve.cjs 8772      then      BASE=http://localhost:8772/recallhsc/ node tools/polish-shots.cjs <prefix> [filter]
   <prefix> is "before" or "after" (put in front of every file name). */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE||'http://localhost:8772/recallhsc/';
const prefix=process.argv[2]||'after',filter=process.argv[3]||'';
const OUT=path.join(__dirname,'..','docs','redesign-workspace-2','polish');
const NS='essayRecall2m.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const PHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const DEV={
  ipad:{viewport:{width:1180,height:820},userAgent:IPAD,hasTouch:true,deviceScaleFactor:2},
  ipadp:{viewport:{width:820,height:1180},userAgent:IPAD,hasTouch:true,deviceScaleFactor:2},
  desktop:{viewport:{width:1440,height:900},deviceScaleFactor:1},
  laptop:{viewport:{width:1180,height:820},deviceScaleFactor:2},
  phone:{viewport:{width:390,height:844},userAgent:PHONE,hasTouch:true,isMobile:true,deviceScaleFactor:3},
};
const learned=Array(9).fill(true);
const STATE={startG:0,g:9,ti:1,learned,started:true};
async function open(browser,dev,theme,o={}){
  const ctx=await browser.newContext({...DEV[dev],colorScheme:theme,reducedMotion:'reduce'});
  const page=await ctx.newPage();
  await page.addInitScript(([NS,STATE,theme,o])=>{
    if(sessionStorage.getItem('__s'))return;sessionStorage.setItem('__s','1');
    localStorage.clear();
    if(!o.fresh){localStorage.setItem(NS+'seen','1');localStorage.setItem(NS+'state.sample',JSON.stringify(o.state||STATE))}
    localStorage.setItem(NS+'settings',JSON.stringify({theme,...(o.settings||{})}));
    localStorage.setItem(NS+'hwOffer','no');localStorage.setItem(NS+'hw',o.hw?'1':'0');
    for(const[k,v]of Object.entries(o.raw||{}))localStorage.setItem(NS+k,v);
  },[NS,STATE,theme,o]);
  await page.goto(BASE);
  await page.waitForFunction(()=>typeof task!=='undefined');
  await page.waitForTimeout(o.fresh?1800:500);
  return{ctx,page};
}
const shots=[];
const shot=(name,devs,themes,fn)=>{for(const d of devs)for(const t of themes)shots.push({file:`${prefix}-${name}-${d}${t==='dark'?'-dark':''}.png`,d,t,fn})};
const both=['light','dark'];
shot('palette',['ipad','desktop','phone'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openPalette());await r.page.waitForTimeout(300);return r});
shot('palette-search',['desktop'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openPalette());await r.page.locator('#cmdkInput').fill('set');await r.page.waitForTimeout(200);return r});
shot('check',['laptop'],both,async(b,d,t)=>{const r=await open(b,d,t,{settings:{hide:false}});await r.page.locator('#ta').pressSequentially('Leadership is',{delay:10});await r.page.waitForTimeout(200);return r});
shot('pet',['desktop','ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{const p=document.getElementById('petBub');p.textContent='quiet on the creek. study time';p.classList.add('show')});await r.page.waitForTimeout(200);return r});
shot('memorise',['ipad','ipadp','desktop','phone'],both,async(b,d,t)=>open(b,d,t));
shot('first-visit',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t,{fresh:true});await r.page.locator('#bHowto').click();await r.page.waitForTimeout(500);return r});
shot('toast',['ipad'],['light'],async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{toast('Here’s a sample essay to try');document.getElementById('toast')._t&&clearTimeout(document.getElementById('toast')._t)});await r.page.waitForTimeout(250);return r});
shot('marked',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{const w=task.text.split(' ');w[1]='glowing';typed=w.join(' ');document.getElementById('ta').value=typed;renderTyped();check()});await r.page.waitForFunction(()=>phase!=='marking');await r.page.waitForTimeout(300);return r});
shot('settings',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openSettings('study'));await r.page.waitForTimeout(300);return r});
shot('modes',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.locator('#modeBtn').click();await r.page.waitForTimeout(250);return r});
shot('outline',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>Shell.openRail());await r.page.waitForTimeout(400);return r});
shot('stats',['ipad'],both,async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>setView('stats'));await r.page.waitForTimeout(300);return r});
shot('handwriting',['ipad','ipadp'],both,async(b,d,t)=>{const r=await open(b,d,t,{hw:true});await r.page.waitForTimeout(400);return r});
shot('typing-live',['desktop','ipad'],both,async(b,d,t)=>{const r=await open(b,d,t,{settings:{hide:false}});await r.page.locator('#ta').pressSequentially('Leadership is rarely',{delay:60});await r.page.waitForTimeout(300);return r});
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  for(const s of shots){
    if(filter&&!s.file.includes(filter))continue;
    try{const{ctx,page}=await s.fn(browser,s.d,s.t);await page.screenshot({path:path.join(OUT,s.file)});console.log('saved',s.file);await ctx.close()}
    catch(e){console.log('FAILED',s.file,String(e).slice(0,200))}
  }
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
