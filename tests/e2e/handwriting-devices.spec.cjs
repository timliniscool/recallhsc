'use strict';
/* Handwriting (beta, as on the main site): who gets it by default (tablets yes; phones and computers no, with a switch), that the
   student's own choice wins and is remembered, palm rejection, and that typing-only students never download the
   handwriting model or its runtime. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

const UA={
  ipadMac:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  ipad:'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  androidTab:'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  androidPhone:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windows:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
};
// a stand-in for the reader's worker (no model download in tests)
const fakeReader=page=>page.addInitScript(()=>{
  const Real=window.Worker;window.__hwMsgs=[];
  window.Worker=function(url,opts){if(!String(url).includes('hw.worker'))return new Real(url,opts);
    const w={onmessage:null,onerror:null,terminate(){},postMessage(m){window.__hwMsgs.push(m.type);if(m.type==='load')setTimeout(()=>w.onmessage&&w.onmessage({data:{type:'ready',device:'wasm'}}),5)}};return w};
});
// a device that reports this many touch points (Playwright's touch emulation reports 1)
const touchPoints=(page,n)=>page.addInitScript(n=>{Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:()=>n,configurable:true})},n);
async function open(browser,opts,{points,fake=true}={}){
  const ctx=await browser.newContext(opts);const page=await ctx.newPage();
  if(points!=null)await touchPoints(page,points);
  if(fake)await fakeReader(page);
  await openApp(page);return{ctx,page};
}
const state=page=>page.evaluate(()=>[HW.deviceClass(),HW.on()]);

test.describe('the device rule',()=>{
  const cases=[
    ['iPad (iPadOS Safari, presenting as a Mac with touch)',{userAgent:UA.ipadMac,hasTouch:true,viewport:{width:1024,height:768}},null,'tablet',true],
    ['iPad reporting as a Mac, no touch emulation but 5 touch points',{userAgent:UA.ipadMac,viewport:{width:1180,height:820}},5,'tablet',true],
    ['Chrome on iPad',{userAgent:UA.ipad,hasTouch:true,viewport:{width:820,height:1180}},null,'tablet',true],
    ['Android tablet',{userAgent:UA.androidTab,hasTouch:true,viewport:{width:1280,height:800}},null,'tablet',true],
    ['Windows tablet in tablet use (touch, no mouse or trackpad)',{userAgent:UA.windows,hasTouch:true,viewport:{width:1280,height:800}},null,'tablet',true],
    ['iPhone',{userAgent:UA.iphone,hasTouch:true,isMobile:true,viewport:{width:390,height:844}},null,'phone',false],
    ['Android phone',{userAgent:UA.androidPhone,hasTouch:true,isMobile:true,viewport:{width:412,height:915}},null,'phone',false],
    ['Mac (no touch)',{userAgent:UA.ipadMac,viewport:{width:1440,height:900}},0,'desktop',false],
    ['Windows laptop',{userAgent:UA.windows,viewport:{width:1366,height:768}},null,'desktop',false],
    ['touch-screen laptop (touch points, but a fine pointer that hovers)',{userAgent:UA.windows,viewport:{width:1366,height:768}},10,'desktop',false],
  ];
  for(const[name,opts,points,cls,on] of cases)test(`${name}: ${cls}, handwriting ${on?'on':'off'} by default`,async({browser})=>{
    const {ctx,page}=await open(browser,opts,{points});
    expect(await state(page)).toEqual([cls,on]);
    await expect(page.locator('#hwPad')).toBeVisible({visible:on});
    if(cls==='desktop')await expect(page.locator('#typebox')).toBeVisible(); // phones start in Tap words
    await ctx.close();
  });
});

test('desktop: off by default, with a working switch in the mode switcher, the ⋯ menu, Settings and the palette, and back off',async({browser})=>{
  const {ctx,page}=await open(browser,{userAgent:UA.windows,viewport:{width:1366,height:768}});
  await expect(page.locator('#hwOffer')).toBeHidden(); // no popup on computers
  await page.locator('#modeBtn').click();
  await expect(page.locator('#mHwT')).not.toBeChecked();
  await page.locator('label:has(#mHwT)').click();
  await expect(page.locator('#hwPad')).toBeVisible();
  await expect(page.locator('#mHwT')).toBeChecked();
  await expect(page.locator('#modeMenu')).toBeVisible(); // a switch: the menu stays open
  await page.locator('label:has(#mHwT)').click();
  await expect(page.locator('#hwPad')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modeMenu')).toBeHidden();
  // the palette (Ctrl K) has it too
  await page.keyboard.press('Control+k');await page.locator('#cmdkInput').fill('write by hand');
  await page.keyboard.press('Enter');
  await expect(page.locator('#hwPad')).toBeVisible();
  await page.evaluate(()=>HW.setOn(false));
  // the ⋯ menu (narrow windows) has the same switch
  await page.setViewportSize({width:600,height:900});
  await page.locator('#btnMore').click();
  await expect(page.locator('#mHw')).toHaveText('Write by hand');
  await page.locator('#mHw').click();
  await expect(page.locator('#moreMenu')).toBeHidden();
  await expect(page.locator('#hwPad')).toBeVisible();
  // a mouse writes on a computer
  await page.evaluate(()=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect(),ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'mouse',pointerId:1,button:n==='pointermove'?-1:0,clientX:r.left+x,clientY:r.top+40,bubbles:true,cancelable:true}));ev('pointerdown',40);ev('pointermove',90);ev('pointerup',90)});
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(1);
  await page.locator('#btnMore').click();
  await expect(page.locator('#mHw')).toHaveText('Switch to typing');
  await page.locator('#mHw').click();
  await expect(page.locator('#typebox')).toBeVisible();
  // Settings > Study: the same switch, next to "Answer by"
  await page.evaluate(()=>openSettings('study'));
  await expect(page.locator('#hwRow')).toBeVisible();
  await expect(page.locator('#sHw')).toBeEnabled();
  await expect(page.locator('#sHw')).not.toBeChecked();
  await page.locator('#hwRow').click();
  await expect(page.locator('#sHw')).toBeChecked();
  expect(await page.evaluate(()=>HW.on())).toBe(true);
  await ctx.close();
});

test("the student's own choice wins over the default and is remembered (both ways)",async({browser})=>{
  // computer: switched on, stays on after a reload
  let {ctx,page}=await open(browser,{userAgent:UA.windows,viewport:{width:1366,height:768}});
  await page.evaluate(()=>HW.setOn(true));
  await page.reload();await page.waitForFunction(()=>self.HW);
  expect(await state(page)).toEqual(['desktop',true]);
  await ctx.close();
  // tablet: switched off, stays off after a reload
  ({ctx,page}=await open(browser,{userAgent:UA.ipadMac,hasTouch:true,viewport:{width:1024,height:768}}));
  expect(await page.evaluate(()=>HW.on())).toBe(true);
  await page.locator('#hwType').click();
  await page.reload();await page.waitForFunction(()=>self.HW);
  expect(await state(page)).toEqual(['tablet',false]);
  await expect(page.locator('#hwOffer')).toBeHidden(); // they chose typing: no nagging
  await ctx.close();
});

test('phone: typing, and no handwriting entry in the ⋯ menu or the mode switcher',async({browser})=>{
  const {ctx,page}=await open(browser,{userAgent:UA.iphone,hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  expect(await state(page)).toEqual(['phone',false]);
  await expect(page.locator('#hwOffer')).toBeHidden();
  expect(await page.evaluate(()=>[$('mHw').hidden,document.querySelector('.mhw').hidden])).toEqual([true,true]);
  await ctx.close();
});

test('a remembered pen counts as a tablet (unless the screen is phone-sized)',async({browser})=>{
  const {ctx,page}=await open(browser,{userAgent:UA.windows,viewport:{width:1366,height:768}});
  expect(await state(page)).toEqual(['desktop',false]);
  await page.evaluate(()=>document.body.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'pen',pointerId:3,bubbles:true})));
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2m.penSeen'))).toBe('1');
  await expect(page.locator('#hwToggle')).toBeVisible(); // a quick switch for pen users
  await page.reload();await page.waitForFunction(()=>self.HW);
  expect(await state(page)).toEqual(['tablet',true]);
  await ctx.close();
});

test.describe('palm rejection',()=>{
  // draw on the sheet with any pointer: `size` is the contact width/height (a resting palm is large)
  const draw=(page,type,{id=7,size=1,y=40}={})=>page.evaluate(([type,id,size,y])=>{
    const cv=$('hwCanvas'),r=cv.getBoundingClientRect();
    const ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:type,pointerId:id,width:size,height:size,button:n==='pointermove'?-1:0,clientX:r.left+x,clientY:r.top+y,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',40);for(let i=1;i<=6;i++)ev('pointermove',40+i*15);ev('pointerup',130);
  },[type,id,size,y]);
  const n=page=>page.evaluate(()=>HW._strokes().length);
  const tablet={userAgent:UA.androidTab,hasTouch:true,viewport:{width:1280,height:800}};

  test('no pen seen yet: a finger writes, but a palm-sized touch never does',async({browser})=>{
    const {ctx,page}=await open(browser,tablet);
    expect(await page.evaluate(()=>[HW._penMode(),$('hwSheet').classList.contains('fingers')])).toEqual([false,true]);
    await draw(page,'touch');expect(await n(page)).toBe(1);
    await draw(page,'touch',{size:45,y:120});expect(await n(page)).toBe(1); // a palm
    await ctx.close();
  });

  test('once a pen is seen in this visit, touches are ignored for drawing (and a finger scrolls again); the pen and a mouse still draw',async({browser})=>{
    const {ctx,page}=await open(browser,tablet);
    await draw(page,'pen');expect(await n(page)).toBe(1);
    expect(await page.evaluate(()=>[HW._penMode(),$('hwSheet').classList.contains('fingers'),getComputedStyle($('hwCanvas')).touchAction])).toEqual([true,false,'pan-y']);
    await draw(page,'touch',{y:120});expect(await n(page)).toBe(1); // the hand resting on the screen
    await draw(page,'mouse',{y:200});expect(await n(page)).toBe(2);
    await draw(page,'pen',{y:260});expect(await n(page)).toBe(3);
    // a new visit: the remembered pen keeps the tablet default, but a finger can write again until a pen shows up
    // (the pen may have gone flat)
    await page.reload();await page.waitForFunction(()=>self.HW);
    expect(await page.evaluate(()=>[localStorage.getItem('essayRecall2m.penSeen'),HW._penMode(),$('hwSheet').classList.contains('fingers')])).toEqual(['1',false,true]);
    await draw(page,'touch');expect(await n(page)).toBe(1);
    await draw(page,'pen',{y:200});await draw(page,'touch',{y:300});expect(await n(page)).toBe(2);
    await ctx.close();
  });

  test('a touch that spreads into a palm mid-stroke, a second finger, or a pen arriving takes back the touch stroke',async({browser})=>{
    const {ctx,page}=await open(browser,tablet);
    // spreads out: small at first, then large
    await page.evaluate(()=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect(),ev=(n,x,s)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'touch',pointerId:4,width:s,height:s,clientX:r.left+x,clientY:r.top+40,bubbles:true,cancelable:true}));
      ev('pointerdown',40,8);ev('pointermove',60,10);ev('pointermove',80,60);ev('pointerup',80,60)});
    expect(await n(page)).toBe(0);
    // a second finger lands while the first is drawing: a gesture, not writing
    await page.evaluate(()=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect(),ev=(n,id,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'touch',pointerId:id,width:8,height:8,clientX:r.left+x,clientY:r.top+40,bubbles:true,cancelable:true}));
      ev('pointerdown',5,40);ev('pointermove',5,60);ev('pointerdown',6,200);ev('pointermove',6,220);ev('pointerup',5,60);ev('pointerup',6,220)});
    expect(await n(page)).toBe(0);
    // the pen comes down while a touch stroke is open: the touch stroke was the hand
    await page.evaluate(()=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect(),ev=(n,type,id,x,y)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:type,pointerId:id,width:type==='touch'?8:1,height:type==='touch'?8:1,button:0,clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true}));
      ev('pointerdown','touch',8,300,200);ev('pointermove','touch',8,320,210);
      ev('pointerdown','pen',9,40,40);ev('pointermove','pen',9,90,40);ev('pointerup','pen',9,90,40);ev('pointerup','touch',8,320,210)});
    expect(await page.evaluate(()=>HW._strokes().map(s=>s.kind))).toEqual(['pen']);
    await ctx.close();
  });
});

test.describe('typing-only students download nothing extra',()=>{
  const heavy=/\/models\/|\.wasm(\?|$)|\/vendor\/transformers\//;
  const watch=ctx=>{const urls=[];ctx.on('request',r=>urls.push(r.url()));return urls};

  test('computer: no model, runtime or wasm request on load or while typing',async({browser})=>{
    const ctx=await browser.newContext({userAgent:UA.windows,viewport:{width:1366,height:768}});
    const urls=watch(ctx);const page=await ctx.newPage();
    await openApp(page); // the real worker: nothing is faked here
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.locator('#ta').fill(await page.evaluate(()=>task.text));await page.keyboard.press('Enter');
    await page.waitForTimeout(2500);
    expect(urls.filter(u=>heavy.test(u))).toEqual([]);
    expect(await page.evaluate(()=>HW._started())).toBe(false);
    await ctx.close();
  });

  test('tablet with handwriting on by default: still nothing until the student writes',async({browser})=>{
    const ctx=await browser.newContext({userAgent:UA.ipadMac,hasTouch:true,viewport:{width:1024,height:768},serviceWorkers:'block'});
    const urls=watch(ctx);
    // the model itself is never fetched in tests: the request is seen and stopped
    await ctx.route(/\/models\//,r=>r.abort());
    const page=await ctx.newPage();
    await openApp(page);
    expect(await page.evaluate(()=>HW.on())).toBe(true);
    await page.waitForTimeout(2500);
    expect(urls.filter(u=>heavy.test(u))).toEqual([]);
    // the first stroke starts the reader: now (and only now) the runtime and model are asked for
    await page.evaluate(()=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect(),ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:2,clientX:r.left+x,clientY:r.top+40,bubbles:true,cancelable:true}));ev('pointerdown',40);ev('pointermove',90);ev('pointerup',90)});
    await expect.poll(()=>urls.filter(u=>heavy.test(u)).length,{timeout:20000}).toBeGreaterThan(0);
    await ctx.close();
  });
});

/* Regression: live beta (revision 2 with the old iPad-only code) looked as if it had no handwriting on an iPad. It
   was off unless switched on, its only invitation (the popup) is suppressed by the 'essayRecall2m.hwOffer' key that
   the main site shares on the same origin, and its switch was buried in Settings > App. Now: on by default on a
   tablet whatever the main site left behind, with the switch in Settings > Study and the mode switcher. */
test('iPad with keys left by the main site (popup dismissed, pen seen, no choice): the sheet is there, draws, and Check reads it',async({browser})=>{
  const ctx=await browser.newContext({userAgent:UA.ipadMac,hasTouch:true,viewport:{width:1180,height:820}});const page=await ctx.newPage();
  await page.addInitScript(()=>{const Real=window.Worker;window.Worker=function(url,opts){if(!String(url).includes('hw.worker'))return new Real(url,opts);
    const w={onmessage:null,onerror:null,terminate(){},postMessage(m){const send=d=>setTimeout(()=>w.onmessage&&w.onmessage({data:d}),5);
      if(m.type==='load')send({type:'ready',device:'wasm'});
      if(m.type==='check'){const t=[m.expected];send({type:'line',id:m.id,i:0,text:m.expected,ok:true});setTimeout(()=>w.onmessage&&w.onmessage({data:{type:'result',id:m.id,texts:t,oks:[true],ms:5,device:'wasm'}}),15)}}};return w}});
  await openApp(page,{raw:{hwOffer:'no',penSeen:'1',betaInvite:'no'}});
  await expect(page.locator('#hwPad')).toBeVisible();
  const sheet=await page.locator('#hwSheet').boundingBox();expect(sheet.height).toBeGreaterThan(300);
  await expect(page.locator('#hwDone')).toBeVisible();
  // the switch is where people look: Settings > Study, and the mode switcher
  await page.locator('#modeBtn').click();await expect(page.locator('#mHwT')).toBeChecked();await page.keyboard.press('Escape');
  await page.evaluate(()=>openSettings('study'));await expect(page.locator('#hwRow')).toBeVisible();await expect(page.locator('#sHw')).toBeChecked();
  await page.keyboard.press('Escape');
  // a pen stroke draws; a finger after the pen doesn't; Check reads and marks it
  const draw=(type,id,y)=>page.evaluate(([type,id,y])=>{const cv=$('hwCanvas'),r=cv.getBoundingClientRect();
    const ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:type,pointerId:id,width:type==='touch'?8:1,height:type==='touch'?8:1,button:n==='pointermove'?-1:0,clientX:r.left+x,clientY:r.top+y,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',60);for(let i=1;i<8;i++)ev('pointermove',60+i*20);ev('pointerup',220)},[type,id,y]);
  await draw('pen',2,60);await draw('touch',3,140);
  expect(await page.evaluate(()=>HW._strokes().map(s=>s.kind))).toEqual(['pen']);
  await page.locator('#hwDone').click();
  await page.waitForFunction(()=>phase==='ok'||phase==='review');
  await ctx.close();
});
