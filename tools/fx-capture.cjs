#!/usr/bin/env node
/* Captures for docs/fx/: a short video of the four signature effects (js/fx.js) on an iPad-sized page, frames taken
   from it, and frame timings with the CPU slowed 4x (an old iPad stand-in), plus how soon the box takes keys after
   Check (the dust must never hold up the next answer).
     node tools/serve.cjs 8795      then      BASE=http://localhost:8795/recallhsc/ node tools/fx-capture.cjs [video|timing|all] */
'use strict';
const {chromium}=require('@playwright/test');
const path=require('path'),fs=require('fs'),os=require('os'),{execFileSync}=require('child_process');
const BASE=process.env.BASE||'http://localhost:8795/recallhsc/';
const what=process.argv[2]||'all';
const OUT=path.join(__dirname,'..','docs','fx');
const NS='essayRecall2.';
const IPAD='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const VP={width:1180,height:820};
const seed=([NS,o])=>{
  if(sessionStorage.getItem('__m'))return;sessionStorage.setItem('__m','1');
  localStorage.clear();localStorage.setItem(NS+'seen','1');localStorage.setItem(NS+'hwOffer','no');localStorage.setItem(NS+'hw','0');
  localStorage.setItem(NS+'state.sample',JSON.stringify({startG:0,g:o.g||0,ti:o.ti||0,learned:[],started:true}));
  localStorage.setItem(NS+'settings',JSON.stringify({theme:'light',lite:o.lite==null?null:o.lite}));
};
const open=async(browser,o={})=>{
  const ctx=await browser.newContext({viewport:VP,userAgent:IPAD,hasTouch:true,deviceScaleFactor:1,colorScheme:'light'});
  const page=await ctx.newPage();await page.addInitScript(seed,[NS,o]);
  await page.goto(BASE+'?nointro');await page.waitForFunction(()=>typeof task!=='undefined'&&task);await page.waitForTimeout(900);
  return{ctx,page};
};
async function record(page){
  const cdp=await page.context().newCDPSession(page),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rhsc-fx-')),frames=[];
  cdp.on('Page.screencastFrame',async f=>{const n=path.join(dir,String(frames.length).padStart(5,'0')+'.jpg');fs.writeFileSync(n,Buffer.from(f.data,'base64'));frames.push({n,t:f.metadata.timestamp,r:Date.now()});try{await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId})}catch(_){}});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:VP.width,maxHeight:VP.height,everyNthFrame:1});
  const t0=Date.now();
  const stop=async name=>{await cdp.send('Page.stopScreencast');await new Promise(r=>setTimeout(r,200));
    const fwd=p=>p.split(path.sep).join('/');
    const list=frames.map((f,i)=>`file '${fwd(f.n)}'\nduration ${Math.max(.001,((frames[i+1]||f).t-f.t)||.033).toFixed(4)}`).join('\n')+(frames.length?`\nfile '${fwd(frames[frames.length-1].n)}'`:'');
    fs.writeFileSync(path.join(dir,'list.txt'),list);
    execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(dir,'list.txt'),'-vf','fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2','-pix_fmt','yuv420p','-c:v','libx264','-crf','24',path.join(OUT,name)]);
    fs.rmSync(dir,{recursive:true,force:true});console.log('saved',name,frames.length+' frames');
    // a moment (wall clock, ms) to the video's own time (frame timestamps are wall-clock seconds; real-speed durations)
    return ms=>Math.max(0,ms/1000-frames[0].t)};
  return{stop,t0};
}
async function video(browser){
  const {ctx,page}=await open(browser,{g:0,ti:5});
  const marks=[],rec=await record(page),mark=async n=>marks.push([n,Date.now()]);
  // 2 + 1: pass a chunk; Enter dissolves the answer while the next chunk wipes in
  const t=await page.evaluate(()=>task.text);
  await page.locator('#ta').pressSequentially(t,{delay:30});await page.keyboard.press('Enter');await page.waitForFunction(()=>phase==='ok');
  await page.waitForTimeout(500);await page.evaluate(()=>clearTimeout(passT));await mark('dust');await page.keyboard.press('Enter');await page.waitForTimeout(900);
  // 3: presses spring back; Don is flicked and settles
  const hb=await page.locator('#btnHint').boundingBox();await mark('press');await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();await page.waitForTimeout(160);await page.mouse.up();await page.waitForTimeout(600);
  const don=await page.locator('#petCv').boundingBox();if(don){await mark('flick');const x=don.x+don.width/2,y=don.y+don.height/2;await page.mouse.move(x,y);await page.mouse.down();
    for(let i=1;i<=8;i++){await page.mouse.move(x+i*14,y-i*11);await page.waitForTimeout(16)}await page.mouse.up();await page.waitForTimeout(1300)}
  // 1: Stats from the menu (circle from the tap), back, Settings, the outline sheet
  await page.locator('#btnSide').click();await page.waitForTimeout(400);await mark('stats');await page.locator('.side .nav[data-view=stats]').click();await page.waitForTimeout(900);
  await mark('back');await page.locator('#btnToMem').click();await page.waitForTimeout(900);
  await page.locator('#btnSide').click();await page.waitForTimeout(400);await mark('settings');await page.locator('#btnSettings').click();await page.waitForTimeout(900);await page.keyboard.press('Escape');await page.waitForTimeout(400);
  await mark('outline');await page.locator('#btnOutline').click();await page.waitForTimeout(900);await page.keyboard.press('Escape');await page.waitForTimeout(400);
  // 4: the cylinder: keys, then a fling
  await page.evaluate(()=>openModal());await page.waitForTimeout(400);await page.locator('#bPickSent').click();await page.waitForTimeout(400);
  await mark('cylinder');for(let i=0;i<3;i++){await page.keyboard.press('ArrowDown');await page.waitForTimeout(260)}
  const b=await page.locator('#sentList').boundingBox();const cx=b.x+b.width/2,cy=b.y+b.height*.78;await mark('fling');
  await page.mouse.move(cx,cy);await page.mouse.down();for(let i=1;i<=7;i++){await page.mouse.move(cx,cy-i*26);await page.waitForTimeout(14)}await page.mouse.up();await page.waitForTimeout(1800);
  const vt=await rec.stop('fx.mp4');await ctx.close();
  // frames out of the video, a few per effect 
  const at=(n,ms)=>{const m=marks.find(x=>x[0]===n);return m?vt(m[1]+ms):null};
  const want=[['dust',60],['dust',200],['dust',380],['dust',560],['press',60],['press',300],['flick',150],['flick',420],['flick',800],['stats',120],['stats',300],['settings',140],['settings',320],['outline',140],['outline',320],['cylinder',100],['fling',250],['fling',700],['fling',1500]];
  for(const[n,ms] of want){const s=at(n,ms);if(s==null)continue;execFileSync('ffmpeg',['-y','-loglevel','error','-ss',s.toFixed(2),'-i',path.join(OUT,'fx.mp4'),'-frames:v','1',path.join(OUT,`${n}-${String(ms).padStart(4,'0')}ms.png`)])}
  console.log('saved frames');
}
// frame timings with the CPU slowed 4x: the gaps between animation frames while each effect runs
async function timing(browser){
  const res={};
  const measure=async(page,fn,ms)=>{
    await page.evaluate(()=>{window.__f=[];let l=performance.now();const f=t=>{window.__f.push(t-l);l=t;if(window.__f.length<3000)window.__fr=requestAnimationFrame(f)};window.__fr=requestAnimationFrame(f)});
    await page.waitForTimeout(50);await fn();await page.waitForTimeout(ms);
    const d=await page.evaluate(()=>{cancelAnimationFrame(window.__fr);return window.__f.slice(2)});
    if(!d.length)return{frames:0};d.sort((a,b)=>a-b);const q=p=>+d[Math.min(d.length-1,Math.floor(d.length*p))].toFixed(1);
    return{frames:d.length,p50:q(.5),p95:q(.95),max:+d[d.length-1].toFixed(1),over17ms:+(d.filter(x=>x>17.5).length/d.length*100).toFixed(1)+'%',fps:+(1000/(d.reduce((a,b)=>a+b,0)/d.length)).toFixed(0)};
  };
  for(const variant of ['full','lite']){
    const r=res[variant]={};
    const {ctx,page}=await open(browser,{g:0,ti:5,lite:variant==='lite'?true:null});
    const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    r.mode=await page.evaluate(()=>FX.mode());
    // Check right, then Enter: the dust and the chunk wipe
    const t=await page.evaluate(()=>task.text);await page.locator('#ta').fill(t);await page.keyboard.press('Enter');await page.waitForFunction(()=>phase==='ok');await page.evaluate(()=>clearTimeout(passT));
    r.dustAndChunk=await measure(page,()=>page.keyboard.press('Enter'),800);
    // how soon a key typed straight after the step lands: Enter moves on (dust starts), then a key, in the same task
    const t2=await page.evaluate(()=>task.text);await page.locator('#ta').fill(t2);await page.keyboard.press('Enter');await page.waitForFunction(()=>phase==='ok');await page.evaluate(()=>clearTimeout(passT));
    r.keyAfterCheck=await page.evaluate(()=>new Promise(res=>{const ta=document.getElementById('ta');
      const t0=performance.now();ta.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
      const ready=performance.now();const ok=phase==='type'&&document.activeElement===ta,dust=!!document.querySelector('.fx-dust');
      ta.value='B';ta.dispatchEvent(new Event('input',{bubbles:true}));
      requestAnimationFrame(()=>res({enterToReadyMs:+(ready-t0).toFixed(1),readyForKeys:ok,dustRunning:dust,typedAfter:typed,keyToFrameMs:+(performance.now()-ready).toFixed(1)}))}));
    await page.evaluate(()=>{retry()});await page.waitForTimeout(300);
    const hb=await page.locator('#btnHint').boundingBox();
    r.buttonSpring=await measure(page,async()=>{await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();await page.waitForTimeout(120);await page.mouse.up()},650);
    const don=await page.locator('#petCv').boundingBox();
    if(don)r.donFlick=await measure(page,async()=>{const x=don.x+don.width/2,y=don.y+don.height/2;await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=8;i++){await page.mouse.move(x+i*14,y-i*11)}await page.mouse.up()},1300);
    await page.locator('#btnSide').click();await page.waitForTimeout(500);
    r.viewWipeStats=await measure(page,()=>page.locator('.side .nav[data-view=stats]').click(),800);
    r.viewWipeBack=await measure(page,()=>page.locator('#btnToMem').click(),800);
    await page.locator('#btnSide').click();await page.waitForTimeout(400);r.settingsWipe=await measure(page,()=>page.locator('#btnSettings').click(),800);await page.keyboard.press('Escape');await page.waitForTimeout(300);
    r.outlineWipe=await measure(page,()=>page.locator('#btnOutline').click(),800);await page.keyboard.press('Escape');await page.waitForTimeout(300);
    await page.evaluate(()=>openModal());await page.waitForTimeout(300);await page.locator('#bPickSent').click();await page.waitForTimeout(300);
    r.cylinderKeys=await measure(page,async()=>{for(let i=0;i<4;i++){await page.keyboard.press('ArrowDown');await page.waitForTimeout(120)}},700);
    const b=await page.locator('#sentList').boundingBox();const cx=b.x+b.width/2,cy=b.y+b.height*.78;
    r.cylinderFling=await measure(page,async()=>{await page.mouse.move(cx,cy);await page.mouse.down();for(let i=1;i<=7;i++){await page.mouse.move(cx,cy-i*26)}await page.mouse.up()},1800);
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT,'frame-timings-cpu4x.json'),JSON.stringify(res,null,1));
  console.log(JSON.stringify(res,null,1));
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});
  if(what==='all'||what==='video')await video(browser);
  if(what==='all'||what==='timing')await timing(browser);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
