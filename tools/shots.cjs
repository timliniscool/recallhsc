#!/usr/bin/env node
/* Screenshots of the design for docs/redesign-workspace-2/. Needs the dev server running:
     node tools/serve.cjs 8770      then      node tools/shots.cjs [filter] [outDir]
   iPad landscape 1180x820 and portrait 820x1180 (touch, iPad user agent), desktop 1440x900, phone 390x844, each in
   light and dark. A filter (substring of the file name) limits what is taken. */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE||'http://localhost:8770/recallhsc/';
const filter=process.argv[2]||'';
const OUT=process.argv[3]||path.join(__dirname,'..','docs','redesign-workspace-2');
const NS='essayRecall2m.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const PHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const DEVICES={
  'ipad-landscape':{viewport:{width:1180,height:820},userAgent:IPAD,hasTouch:true,deviceScaleFactor:2},
  'ipad-portrait':{viewport:{width:820,height:1180},userAgent:IPAD,hasTouch:true,deviceScaleFactor:2},
  'desktop':{viewport:{width:1440,height:900},deviceScaleFactor:1},
  'phone':{viewport:{width:390,height:844},userAgent:PHONE,hasTouch:true,isMobile:true,deviceScaleFactor:3},
};
// some progress, so the strip, the outline and the stats have something to show
const learned=[true,true,true,true,true,true,true,true,true];
const STATE={startG:0,g:9,ti:1,learned,started:true,stats:{att:46,pass:39,words:820,chars:4400,time:1630,accSum:40.1,keys:5200,bs:310,wpmSum:1480,wpmN:38,bestWpm:61,bestBurst:84,flawless:41,rhythmSum:2900,rhythmN:40,hes:52,longestPause:6100,
  missed:{appraisal:4,juxtaposition:3,outsourced:2},typos:{'apprisal→appraisal':3},fails:{'9':3,'4':1},slipSum:20,slipN:30,recAtt:12,recPass:9,bldAtt:30,bldPass:27,hours:{'19':[9.1,10],'20':[4.2,5]},cps:1,
  hist:Array.from({length:46},(_,i)=>[60+((i*37)%40),(i%7)?1:0]),retries:7,tasks:39,firstLetter:40,firstLetterN:44,taskMs:{build:[60,140],para:[30,60],essay:[0,0]}}};
async function open(browser,dev,theme,extra={}){
  const ctx=await browser.newContext({...DEVICES[dev],colorScheme:theme,reducedMotion:'reduce'});
  const page=await ctx.newPage();
  const settings={theme,...(extra.settings||{})};
  await page.addInitScript(([NS,STATE,settings,extra])=>{
    if(sessionStorage.getItem('__s'))return;sessionStorage.setItem('__s','1');
    localStorage.clear();localStorage.setItem(NS+'seen','1');
    localStorage.setItem(NS+'state.sample',JSON.stringify(extra.state||STATE));
    localStorage.setItem(NS+'settings',JSON.stringify(settings));
    localStorage.setItem(NS+'hwOffer','no');
    if(extra.hw)localStorage.setItem(NS+'hw','1');
  },[NS,STATE,settings,extra]);
  await page.goto(BASE+(extra.hash||''));
  await page.waitForFunction(()=>typeof task!=='undefined'&&task!==undefined);
  await page.addStyleTag({content:'.pet .bub{display:none!important}'});
  await page.waitForTimeout(500);
  return{ctx,page};
}
const shots=[];
const shot=(name,fn,devs=['ipad-landscape','ipad-portrait'])=>{for(const d of devs)for(const t of ['light','dark'])shots.push({file:`${d}-${name}${t==='dark'?'-dark':''}.png`,d,t,fn})};
// the states
shot('start',async(b,d,t)=>{const{ctx,page}=await open(b,d,t,{state:{startG:0,g:0,ti:0,learned:[],started:false}});await page.waitForSelector('#modal:not([hidden])');await page.waitForTimeout(300);return{ctx,page}});
shot('memorise',async(b,d,t)=>open(b,d,t));
shot('typing',async(b,d,t)=>{const{ctx,page}=await open(b,d,t,{settings:{hide:false}});await page.locator('#ta').pressSequentially('The juxtaposition between',{delay:15});return{ctx,page}},['ipad-landscape']);
shot('paragraph',async(b,d,t)=>open(b,d,t,{settings:{study:'para'}}));
shot('handwriting',async(b,d,t)=>{const{ctx,page}=await open(b,d,t,{hw:true});await page.evaluate(()=>self.HW&&HW.setOn(true));await page.waitForTimeout(400);return{ctx,page}});
shot('marked',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>{const w=task.text.split(' ');w[1]='glowing';typed=w.join(' ');document.getElementById('ta').value=typed;renderTyped();check()});await page.waitForFunction(()=>phase!=='marking');await page.waitForTimeout(300);return{ctx,page}});
shot('stats',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>setView('stats'));await page.waitForTimeout(300);return{ctx,page}});
shot('settings',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>openSettings('display'));await page.waitForTimeout(300);return{ctx,page}});
shot('outline',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>Shell.openRail());await page.waitForTimeout(400);return{ctx,page}});
shot('menu',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>Shell.toggleSide(true));await page.waitForTimeout(400);return{ctx,page}},['ipad-portrait']);
shot('modes',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.locator('#modeBtn').click();await page.waitForTimeout(250);return{ctx,page}},['ipad-landscape']);
shot('memorise',async(b,d,t)=>open(b,d,t),['desktop','phone']);
shot('stats',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>setView('stats'));await page.waitForTimeout(300);return{ctx,page}},['desktop','phone']);
shot('marked',async(b,d,t)=>{const{ctx,page}=await open(b,d,t,{settings:{choice:false}});await page.evaluate(()=>{const w=task.text.split(' ');w[1]='glowing';typed=w.join(' ');document.getElementById('ta').value=typed;renderTyped();check()});await page.waitForFunction(()=>phase!=='marking');await page.waitForTimeout(300);return{ctx,page}},['desktop','phone']);
shot('focus-off',async(b,d,t)=>{const{ctx,page}=await open(b,d,t);await page.evaluate(()=>{SET.focus=false;applyPanels()});await page.waitForTimeout(300);return{ctx,page}},['desktop']);
shot('empty-stats',async(b,d,t)=>{const{ctx,page}=await open(b,d,t,{state:{startG:0,g:0,ti:0,learned:[],started:true}});await page.evaluate(()=>setView('stats'));await page.waitForTimeout(300);return{ctx,page}},['ipad-portrait']);
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  for(const s of shots){
    if(filter&&!s.file.includes(filter))continue;
    const{ctx,page}=await s.fn(browser,s.d,s.t);
    await page.screenshot({path:path.join(OUT,s.file)});
    console.log('saved',s.file);
    await ctx.close();
  }
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
