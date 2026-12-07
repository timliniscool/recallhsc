'use strict';
/* Typing speed on slower computers and iPads: the hidden answer box never re-wraps the whole answer, and
   "Lighter visuals" (Settings, or switched on automatically when keystrokes are slow) drops the costly effects. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

test('the hidden answer box does not wrap (a 1px box re-wrapped the whole answer on every key); the standard box still wraps',async({page})=>{
  await openApp(page);
  expect(await page.evaluate(()=>getComputedStyle(ta).whiteSpace)).toBe('pre');
  await page.evaluate(()=>{SET.plainInput=true;applyA11y()});
  expect(await page.evaluate(()=>getComputedStyle(ta).whiteSpace)).toBe('pre-wrap');
});

test('a long recall stays quick to type into',async({page})=>{
  await openApp(page);
  const ms=await page.evaluate(async()=>{
    const afterPaint=()=>new Promise(res=>requestAnimationFrame(()=>{const ch=new MessageChannel();ch.port1.onmessage=()=>res();ch.port2.postMessage(0)}));
    const words=Array.from({length:1000},(_,i)=>['memory','shapes','the','self','through','time'][i%6]).join(' ')+' ';
    ta.value=words;ta.dispatchEvent(new Event('input'));clearTimeout(autoT);await afterPaint();
    // the browser's own layout cost after adding one character, with ~6,000 characters in the box
    const r=[];for(let i=0;i<10;i++){ta.setRangeText('x',ta.value.length,ta.value.length,'end');const t=performance.now();void document.body.offsetHeight;r.push(performance.now()-t);await afterPaint()}
    return r.sort((a,b)=>a-b)[5];
  });
  expect(ms).toBeLessThan(4); // was ~6.5 ms on a fast PC when the box wrapped (and grew with the answer)
});

test('Low graphics in Settings: no glass blur, still background, kept on this device only; Match device clears it',async({page})=>{
  await openApp(page);
  await page.evaluate(()=>document.querySelector('#sGfx [data-v="low"]').click());
  const st=await page.evaluate(()=>({lite:document.body.classList.contains('lite'),motion:motionOn(),saved:localStorage.getItem('essayRecall2.gfx'),
    blurred:[...document.querySelectorAll('*')].filter(e=>{const c=getComputedStyle(e);return (c.backdropFilter&&c.backdropFilter!=='none')||(c.webkitBackdropFilter&&c.webkitBackdropFilter!=='none')}).length}));
  expect(st).toEqual({lite:true,motion:false,saved:'low',blurred:0});
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  expect(await page.evaluate(()=>document.body.classList.contains('lite'))).toBe(true);
  await page.evaluate(()=>document.querySelector('#sGfx [data-v="auto"]').click());
  expect(await page.evaluate(()=>[document.body.classList.contains('lite'),localStorage.getItem('essayRecall2.gfx'),FX2.level()])).toEqual([false,null,'high']);
});

test('Match device: slow keystrokes switch graphics to Low for this device',async({page})=>{
  await openApp(page);
  // make every keystroke slow, like a weak device: 70 ms of work per key
  await page.evaluate(()=>ta.addEventListener('input',()=>{const t=performance.now();while(performance.now()-t<70);}));
  await page.locator('#ta').focus();
  for(const ch of 'abcdefgh')await page.keyboard.type(ch,{delay:30});
  await expect.poll(()=>page.evaluate(()=>document.body.classList.contains('lite'))).toBe(true);
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2.autoLite'))).toBe('1');
  await expect(page.locator('#toast')).toContainText('graphics are on Low');
});

test('the hidden box keeps only the last few words (iPad Safari re-reads the whole box on every key), and deleting back still works',async({page})=>{
  await openApp(page);
  await page.locator('#ta').focus();
  const text=Array.from({length:60},(_,i)=>['memory','shapes','the','self','through','time'][i%6]).join(' ');
  await page.keyboard.type(text,{delay:0});
  const r=await page.evaluate(()=>({box:ta.value.length,typed:typed.length}));
  expect(r.typed).toBe(text.length);           // the whole answer is kept
  expect(r.box).toBeLessThan(170);              // but the box itself stays short
  // delete back through the words that left the box
  for(let i=0;i<180;i++)await page.keyboard.press('Backspace');
  expect(await page.evaluate(()=>typed)).toBe(text.slice(0,text.length-180).replace(/\s+$/,m=>m));
  await page.keyboard.type(' again');
  expect(await page.evaluate(()=>typed)).toBe(text.slice(0,text.length-180)+' again');
});

test('on an iPad, Match device means no live statistics while typing and none of the extras',async({browser})=>{
  const ctx=await browser.newContext({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',hasTouch:true,viewport:{width:1180,height:820}});
  const page=await ctx.newPage();
  await page.addInitScript(()=>{Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5})});
  await openApp(page);
  expect(await page.evaluate(()=>[document.body.classList.contains('lite'),document.body.classList.contains('gfx-medium'),self.FX2?FX2.level():'not loaded'])).toEqual([true,true,'not loaded']); // the computer extras (js/fx2.js) don't even load
  await ctx.close();
});
