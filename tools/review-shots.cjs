#!/usr/bin/env node
/* The end-to-end review walk (docs/redesign-workspace-2/review/): every flow an HSC student uses on an iPad, in
   landscape (light and dark) and portrait.
     node tools/serve.cjs 8772      then      BASE=http://localhost:8772/recallhsc/ node tools/review-shots.cjs <prefix> [filter] */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE||'http://localhost:8772/recallhsc/';
const prefix=process.argv[2]||'after',filter=process.argv[3]||'';
const OUT=path.join(__dirname,'..','docs','redesign-workspace-2','review');
const NS='essayRecall2m.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const DEV={land:{width:1180,height:820},port:{width:820,height:1180}};
const ESSAY=`In Shakespeare's Hamlet, delay becomes a way of thinking rather than a failure of will. The prince tests every certainty before he acts. "The play's the thing wherein I'll catch the conscience of the king," he says, turning theatre into evidence.

Yet the tragedy suggests that thought without action corrodes the self. Hamlet admits that "conscience does make cowards of us all". The aphorism universalises his paralysis.`;
const fakeReader=()=>{const Real=window.Worker;window.Worker=function(u,o){if(!String(u).includes('hw.worker'))return new Real(u,o);
  const w={onmessage:null,terminate(){},postMessage(m){const send=(d,t)=>setTimeout(()=>w.onmessage&&w.onmessage({data:d}),t);
    if(m.type==='load')send({type:'ready',device:'wasm'},5);
    if(m.type==='check'){const words=m.expected.split(/\s+/),n=m.lines.length,per=Math.ceil(words.length/n),t=[];for(let i=0;i<n;i++)t.push(words.slice(i*per,(i+1)*per).join(' '));
      t.forEach((x,i)=>send({type:'line',id:m.id,i,text:x,ok:null},200+i*250));send({type:'result',id:m.id,texts:t,oks:t.map(()=>true),ms:420,device:'wasm'},250+n*250)}}};return w}};
async function open(browser,dev,theme,o={}){
  const ctx=await browser.newContext({viewport:DEV[dev],userAgent:IPAD,hasTouch:true,deviceScaleFactor:1.5,colorScheme:theme,reducedMotion:'reduce'});
  if(o.offline)await ctx.setOffline(false);
  const page=await ctx.newPage();
  await page.addInitScript(fakeReader);
  await page.addInitScript(([NS,theme,o])=>{
    if(sessionStorage.getItem('__r'))return;sessionStorage.setItem('__r','1');
    localStorage.clear();
    if(!o.fresh){localStorage.setItem(NS+'seen','1');localStorage.setItem(NS+'state.sample',JSON.stringify(o.state||{startG:0,g:9,ti:1,learned:Array(9).fill(true),started:true}))}
    localStorage.setItem(NS+'settings',JSON.stringify({theme,...(o.settings||{})}));
    localStorage.setItem(NS+'hwOffer','no');localStorage.setItem(NS+'hw',o.hw?'1':'0');
  },[NS,theme,o]);
  await page.goto(BASE);await page.waitForFunction(()=>typeof task!=='undefined');await page.waitForTimeout(o.fresh?900:500);
  await page.addStyleTag({content:'.pet .bub{display:none!important}'});
  return{ctx,page};
}
const pen=(page,line)=>page.evaluate(line=>{const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),[R,R0]=HW._rule(),y=R0+line*R+R*.55;
  const ev=(n,x,yy)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:5,clientX:r.left+x,clientY:r.top+yy,pressure:.6,bubbles:true,cancelable:true}));
  ev('pointerdown',90,y);for(let i=1;i<40;i++)ev('pointermove',90+i*14,y+Math.sin(i/1.5)*9);ev('pointerup',650,y)},line);
const F=[];
const flow=(name,fn,devs=['land'],themes=['light','dark'])=>{for(const d of devs)for(const t of themes)F.push({name,d,t,fn})};
flow('01-first-visit',async(b,d,t)=>{const r=await open(b,d,t,{fresh:true});return r},['land','port']);
flow('02-add-your-essay',async(b,d,t)=>{const r=await open(b,d,t,{fresh:true});await r.page.locator('#bHowto').click();await r.page.waitForTimeout(400);return r});
flow('03-upload-preview',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openUpload());await r.page.locator('#upTitle').fill('Mod B · Hamlet');await r.page.locator('#upText').fill(ESSAY);await r.page.locator('#upPrevWrap summary').click();await r.page.waitForTimeout(400);return r},['land']);
flow('04-build-typing',async(b,d,t)=>{const r=await open(b,d,t,{settings:{hide:false}});await r.page.locator('#ta').pressSequentially('The juxtaposition',{delay:20});await r.page.waitForTimeout(300);return r},['land','port']);
flow('05-check-wrong',async(b,d,t)=>{const r=await open(b,d,t);await r.page.locator('#ta').fill('The contrast between her shining review');await r.page.keyboard.press('Enter');await r.page.waitForFunction(()=>phase==='fail');await r.page.waitForTimeout(500);return r},['land','port']);
flow('06-check-right',async(b,d,t)=>{const r=await open(b,d,t);await r.page.locator('#ta').fill(await r.page.evaluate(()=>task.text));await r.page.keyboard.press('Enter');await r.page.waitForFunction(()=>phase==='ok');await r.page.evaluate(()=>clearTimeout(passT));await r.page.waitForTimeout(500);return r},['land']);
flow('07-paragraph-recall',async(b,d,t)=>{const r=await open(b,d,t,{settings:{study:'para'}});await r.page.waitForTimeout(300);return r},['land']);
flow('08-full-essay',async(b,d,t)=>{const r=await open(b,d,t,{settings:{study:'essay'}});await r.page.waitForTimeout(300);return r},['land']);
flow('09-handwriting-written',async(b,d,t)=>{const r=await open(b,d,t,{hw:true});await pen(r.page,0);await pen(r.page,1);await r.page.waitForTimeout(300);return r},['land','port']);
flow('10-handwriting-marked',async(b,d,t)=>{const r=await open(b,d,t,{hw:true});await pen(r.page,0);await pen(r.page,1);await r.page.locator('#hwDone').click();await r.page.waitForFunction(()=>phase==='ok'||phase==='review'||phase==='fail',null,{timeout:15000});await r.page.evaluate(()=>clearTimeout(passT));await r.page.waitForTimeout(700);return r},['land']);
flow('11-outline',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>Shell.openRail());await r.page.waitForTimeout(400);return r},['land']);
flow('12-stats',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>setView('stats'));await r.page.waitForTimeout(500);return r},['land','port']);
flow('13-stats-session',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{setView('stats');Shell.statTab('live')});await r.page.waitForTimeout(400);return r},['land']);
flow('14-stats-memory',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{setView('stats');Shell.statTab('memory')});await r.page.waitForTimeout(400);return r},['land']);
flow('15-settings-study',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openSettings('study'));await r.page.waitForTimeout(400);return r},['land','port']);
flow('16-settings-marking',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openSettings('marking'));await r.page.waitForTimeout(400);return r},['land']);
flow('17-settings-app',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openSettings('app'));await r.page.waitForTimeout(400);return r},['land']);
flow('18-guide',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>setView('guide'));await r.page.waitForTimeout(400);return r},['land']);
flow('19-palette',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>openPalette());await r.page.waitForTimeout(400);return r},['land']);
flow('20-update-arrives',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>{const u=document.querySelector('.updbar');if(u)u.hidden=false;else if(self.RecallPWA&&RecallPWA._showUpdate)RecallPWA._showUpdate()});await r.page.waitForTimeout(400);return r},['land']);
flow('21-menu',async(b,d,t)=>{const r=await open(b,d,t);await r.page.evaluate(()=>Shell.toggleSide(true));await r.page.waitForTimeout(400);return r},['port']);
flow('22-start-modal',async(b,d,t)=>{const r=await open(b,d,t,{state:{startG:0,g:0,ti:0,learned:[],started:false}});await r.page.waitForTimeout(400);return r},['land']);
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  for(const s of F){
    const file=`${prefix}-${s.name}-${s.d}${s.t==='dark'?'-dark':''}.png`;
    if(filter&&!file.includes(filter))continue;
    try{const{ctx,page}=await s.fn(browser,s.d,s.t);await page.screenshot({path:path.join(OUT,file)});console.log('saved',file);await ctx.close()}
    catch(e){console.log('FAILED',file,String(e).split('\n')[0].slice(0,160))}
  }
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
