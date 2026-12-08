'use strict';
/* Revision 2 of the workspace: robustness on iPad (the main device), laptops and phones.
   Routes and mode switches, rotation / resizing / split view, the on-screen keyboard, the handwriting sheet,
   rapid taps, history, a long essay, an empty library, the intro, the update banner, theme and layout stability. */
const {test,expect}=require('@playwright/test');
const {openApp,answer,NS}=require('../helpers/page.cjs');

const IPAD_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const LAND={width:1180,height:820},PORT={width:820,height:1180};
async function ipad(browser,viewport=LAND,extra={}){
  const ctx=await browser.newContext({viewport,userAgent:IPAD_UA,hasTouch:true,...extra});
  return{ctx,page:await ctx.newPage()};
}
// nothing on the page is wider than the window (no sideways scrolling, nothing cut off)
const overflow=page=>page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));
const box=(page,sel)=>page.locator(sel).first().boundingBox();
// handwriting is on by default on an iPad: tests of the typing box switch it off first (the student's choice)
const TYPING={raw:{hw:'0'}};

test.describe('iPad',()=>{
  test('the essay is the hero: one column, navigation in a sheet, outline on demand, Check big enough to tap',async({browser})=>{
    const{ctx,page}=await ipad(browser);const errors=await openApp(page,TYPING);
    await expect(page.locator('#side')).toBeHidden();                    // a sheet, not a permanent column
    await expect(page.locator('#colR')).toBeHidden();                    // the outline only on demand
    const card=await box(page,'#card'),prompt=await box(page,'#prompt'),tb=await box(page,'#typebox');
    expect(Math.abs(card.x+card.width/2-LAND.width/2)).toBeLessThan(4);  // centred
    expect(prompt.width).toBeGreaterThan(640);expect(tb.height).toBeGreaterThan(200);
    expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.getElementById('prompt')).fontSize))).toBeGreaterThanOrEqual(28);
    // every control in the dock and the header is at least 44px tall on a touch screen
    for(const sel of ['#btnBack','#btnPeekP','#btnPeekE','#btnHint','#btnSkip','#btnCheck','#btnSide','#modeBtn','#btnOutline','#btnPanels','#btnMore','#stripOpen']){
      const b=await box(page,sel);expect(b,sel).not.toBeNull();expect(b.height,sel).toBeGreaterThanOrEqual(44);
    }
    // the dock tools carry words, not just icons
    await expect(page.locator('#btnHint .tl')).toHaveText('Hint');
    expect(await overflow(page)).toBe(0);
    expect(errors).toEqual([]);await ctx.close();
  });

  test('menu sheet, mode switcher and outline sheet open and close cleanly; one at a time',async({browser})=>{
    const{ctx,page}=await ipad(browser,PORT);await openApp(page);
    await page.locator('#btnSide').click();
    await expect(page.locator('#side')).toBeVisible();await expect(page.locator('#scrim')).toBeVisible();
    await page.locator('#scrim').click({position:{x:PORT.width-20,y:400}});
    await expect(page.locator('#side')).toBeHidden();await expect(page.locator('#scrim')).toBeHidden();
    // modes: three, and one quiet line about more to come (no greyed-out placeholders)
    await page.locator('#modeBtn').click();
    await expect(page.locator('#modeMenu .mopt')).toHaveCount(3);
    await expect(page.locator('#modeMenu .modemore')).toBeVisible();
    await expect(page.locator('.soon, [data-soon]')).toHaveCount(0);
    await page.locator('#modeMenu .mopt[data-study="para"]').click();
    await expect(page.locator('#modeMenu')).toBeHidden();
    await expect(page.locator('#crumbMode')).toHaveText('Paragraph');
    expect(await page.evaluate(()=>[SET.study,task.drill])).toEqual(['para','para']);
    // the strip opens the outline; Escape closes it and focus goes back
    await page.locator('#stripOpen').click();
    await expect(page.locator('#colR')).toBeVisible();
    await expect(page.locator('#map .dot').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#colR')).toBeHidden();
    // opening the menu closes the outline
    await page.locator('#btnOutline').click();await expect(page.locator('#colR')).toBeVisible();
    await page.evaluate(()=>Shell.toggleSide(true));
    await expect(page.locator('#colR')).toBeHidden();await expect(page.locator('#side')).toBeVisible();
    await ctx.close();
  });

  test('picking a sentence in the outline goes there and closes the sheet',async({browser})=>{
    const{ctx,page}=await ipad(browser);await openApp(page);
    await page.locator('#btnOutline').click();
    await page.locator('#map .dot[data-g="5"]').click();
    await expect(page.locator('#colR')).toBeHidden();
    expect(await page.evaluate(()=>[S.g,S.ti])).toEqual([5,0]);
    await expect(page.locator('#strip .sp i.cur')).toHaveCount(1);
    await ctx.close();
  });

  test('rotation, resizing and split view: no sideways scrolling, nothing hidden, sheets close',async({browser})=>{
    const{ctx,page}=await ipad(browser);await openApp(page,TYPING);
    await page.evaluate(()=>Shell.toggleSide(true));
    // iPad Air landscape, portrait, 13-inch, Split View halves and thirds, Slide Over
    for(const vp of [PORT,{width:1366,height:1024},{width:1024,height:1366},{width:678,height:820},{width:590,height:820},{width:507,height:1180},{width:375,height:820},{width:320,height:1180},LAND]){
      await page.setViewportSize(vp);await page.waitForTimeout(120);
      expect(await overflow(page),JSON.stringify(vp)).toBe(0);
      const c=await box(page,'#btnCheck');expect(c.x+c.width,JSON.stringify(vp)).toBeLessThanOrEqual(vp.width);
      expect(c.y+c.height,JSON.stringify(vp)).toBeLessThanOrEqual(vp.height+1);
      await expect(page.locator('#prompt')).toBeVisible();
      await expect(page.locator('#side')).toBeHidden(); // never stuck open across a size change
      const caret=await page.evaluate(()=>{const c=document.getElementById('caret').getBoundingClientRect(),t=document.getElementById('typebox').getBoundingClientRect();return c.left>=t.left-1&&c.right<=t.right+1});
      expect(caret,JSON.stringify(vp)).toBe(true);
    }
    expect(await answer(page)).toBe('ok');
    await ctx.close();
  });

  test('on-screen keyboard: the dock rides on the keyboard and the line being typed stays in view',async({browser})=>{
    const{ctx,page}=await ipad(browser,PORT);await openApp(page,TYPING);
    await page.locator('#ta').focus();
    // a 380px keyboard (iPad portrait), as iPadOS reports it: the visual viewport shrinks, the layout doesn't
    await page.evaluate(()=>RecallViewport._source(()=>({h:innerHeight-380,top:0,ih:innerHeight})));
    await expect(page.locator('body')).toHaveClass(/\bkb\b/);
    const kbTop=PORT.height-380;
    const dock=await box(page,'#dock');
    expect(Math.round(dock.y+dock.height)).toBeLessThanOrEqual(kbTop+1);expect(dock.y).toBeGreaterThan(kbTop-140);
    // a long answer: the caret must stay above the dock, below the header
    const text=await page.evaluate(()=>task.text);
    await page.locator('#ta').fill((text+' ').repeat(12));
    await page.evaluate(()=>{placeCaret();RecallViewport.keepCaret()});await page.waitForTimeout(80);
    const r=await page.evaluate(()=>{const c=document.getElementById('caret').getBoundingClientRect(),d=document.getElementById('dock').getBoundingClientRect(),t=document.querySelector('.top').getBoundingClientRect();return{c:c.bottom,top:c.top,d:d.top,h:t.bottom}});
    expect(r.c).toBeLessThanOrEqual(r.d);expect(r.top).toBeGreaterThanOrEqual(0);
    // the hidden input moves only when the caret goes to another line, not on every key (each move made iPadOS
    // re-sync its keyboard, and typing lagged far behind)
    expect(await page.evaluate(()=>TOUCH_ONLY())).toBe(true);
    await page.evaluate(()=>{taSet('');ta.dispatchEvent(new Event('input'))});await page.keyboard.type('Leadership',{delay:20});await page.waitForTimeout(150);
    const tf=()=>page.evaluate(()=>document.getElementById('ta').style.transform);
    const t0=await tf();await page.keyboard.type(' is',{delay:20});await page.waitForTimeout(60);
    expect(await tf()).toBe(t0);
    await page.locator('#ta').fill((text+' ').repeat(3));await page.waitForTimeout(60);
    expect(await tf()).not.toBe(t0);
    // the real input never makes iPadOS zoom in (16px or more)
    expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.getElementById('ta')).fontSize))).toBeGreaterThanOrEqual(16);
    // keyboard away: back to normal
    await page.evaluate(()=>RecallViewport._source(()=>({h:innerHeight,top:0,ih:innerHeight})));
    await expect(page.locator('body')).not.toHaveClass(/\bkb\b/);
    expect(await page.evaluate(()=>document.getElementById('dock').style.transform)).toBe('');
    await ctx.close();
  });

  test('a keyboard open over a dialog keeps the dialog inside the visible part of the screen',async({browser})=>{
    const{ctx,page}=await ipad(browser,PORT);await openApp(page);
    await page.evaluate(()=>openUpload());
    await page.locator('#upTitle').focus();
    await page.evaluate(()=>RecallViewport._source(()=>({h:innerHeight-400,top:0,ih:innerHeight})));
    const s=await box(page,'#upModal .sheet');
    expect(s.y+s.height).toBeLessThanOrEqual(PORT.height-400+1);
    await ctx.close();
  });
});

test.describe('handwriting on iPad',()=>{
  test.use({userAgent:IPAD_UA,hasTouch:true,viewport:PORT});
  async function fakeReader(page){await page.addInitScript(()=>{const Real=window.Worker;window.Worker=function(u,o){if(!String(u).includes('hw.worker'))return new Real(u,o);const w={onmessage:null,terminate(){},postMessage(m){if(m.type==='load')setTimeout(()=>w.onmessage&&w.onmessage({data:{type:'ready',device:'wasm'}}),5)}};return w}})}
  const pen=(page,type,id=9)=>page.evaluate(([type,id])=>{const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),y=HW._rule()[1]+HW._rule()[0]*.55;
    const ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:type,pointerId:id,clientX:r.left+x,clientY:r.top+y,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',80);for(let i=1;i<6;i++)ev('pointermove',80+i*15);ev('pointerup',160);return HW._strokes().length},[type,id]);
  test('palm rejection and Pencil still work after turning the iPad and opening sheets',async({page})=>{
    await fakeReader(page);await openApp(page);
    await expect(page.locator('#hwPad')).toBeVisible();                // on by default on an iPad
    await expect(page.locator('#side')).toBeHidden();
    expect(await page.evaluate(()=>document.getElementById('hwSheet').classList.contains('fingers'))).toBe(true);
    expect(await pen(page,'touch')).toBe(1);           // no Pencil yet in this visit: a finger writes
    await page.evaluate(()=>HW._strokes().length=0);
    expect(await pen(page,'pen')).toBe(1);             // the Pencil arrives: palm rejection from now on
    expect(await pen(page,'touch',10)).toBe(1);        // a palm or finger no longer writes
    await page.setViewportSize(LAND);await page.waitForTimeout(450);
    await page.evaluate(()=>{Shell.openRail();Shell.closeRail()});
    expect(await page.evaluate(()=>[HW._penMode(),document.getElementById('hwSheet').classList.contains('fingers'),getComputedStyle(document.getElementById('hwCanvas')).touchAction])).toEqual([true,false,'pan-y']);
    expect(await pen(page,'touch',11)).toBe(1);        // still palm rejection after turning
    expect(await pen(page,'pen',12)).toBe(2);
    await page.setViewportSize(PORT);await page.waitForTimeout(450);  // and back again
    expect(await pen(page,'touch',13)).toBe(2);
    expect(await pen(page,'pen',14)).toBe(3);
    await page.setViewportSize(LAND);await page.waitForTimeout(450);
    // the canvas matches its box after the rotation, so ink lands under the pencil
    expect(await page.evaluate(()=>{const c=document.getElementById('hwCanvas'),r=c.getBoundingClientRect();return Math.abs(c.width-Math.round(r.width*Math.min(1.5,devicePixelRatio)))<=1})).toBe(true);
    const don=await box(page,"#petCv");expect(don.width).toBeLessThanOrEqual(60);expect(don.x+don.width).toBeLessThanOrEqual(LAND.width); // Don shrinks into the corner
    expect(await overflow(page)).toBe(0);
  });
});

test('every route and mode switch; Back and Forward move between views without leaving the app',async({page})=>{
  const errors=await openApp(page);
  await page.locator('.side .nav[data-view="stats"]').click();
  await expect(page.locator('#viewStats')).toBeVisible();expect(new URL(page.url()).hash).toBe('#stats');
  await page.locator('.side .nav[data-view="guide"]').click();
  await expect(page.locator('#viewGuide')).toBeVisible();
  await page.goBack();await expect(page.locator('#viewStats')).toBeVisible();
  await page.goBack();await expect(page.locator('#viewMem')).toBeVisible();
  expect(await page.evaluate(()=>!!task)).toBe(true);
  await page.goForward();await expect(page.locator('#viewStats')).toBeVisible();
  await page.locator('.side .nav[data-view="mem"]').click();await expect(page.locator('#viewMem')).toBeVisible();
  for(const m of ['para','essay','chunks','para','chunks']){
    await page.locator('#modeBtn').click();await page.locator(`#modeMenu .mopt[data-study="${m}"]`).click();
    await expect.poll(()=>page.evaluate(()=>SET.study)).toBe(m);
    expect(await page.evaluate(()=>!!task&&phase==='type')).toBe(true);
  }
  // a link straight to a view opens it
  await page.goto('./#guide');await page.waitForFunction(()=>typeof task!=='undefined');
  await expect(page.locator('#viewGuide')).toBeVisible();
  expect(errors).toEqual([]);
});

test('rapid taps: a double tap on Skip or Back moves one step; re-picking the mode keeps the answer',async({page})=>{
  await openApp(page);
  const ti=await page.evaluate(()=>S.ti);
  await page.locator('#btnSkip').dblclick();
  await expect.poll(()=>page.evaluate(()=>S.ti)).toBe(ti+1);
  await page.waitForTimeout(400);
  await page.locator('#btnBack').dblclick();
  await expect.poll(()=>page.evaluate(()=>S.ti)).toBe(ti);
  await page.locator('#ta').fill('Leadership is');
  await page.locator('#modeBtn').click();await page.locator('#modeMenu .mopt[data-study="chunks"]').click();
  expect(await page.evaluate(()=>typed)).toBe('Leadership is');
  // Check tapped twice quickly marks once
  const att=await page.evaluate(()=>S.stats.att);
  await page.locator('#ta').fill(await page.evaluate(()=>task.text.split(' ').slice(0,-1).join(' ')));
  await page.locator('#btnCheck').dblclick();
  await page.waitForFunction(()=>phase!=='type'&&phase!=='marking');
  expect(await page.evaluate(()=>S.stats.att)).toBe(att+1);
});

test('a long essay: the strip fits, the outline lists every sentence, typing stays quick',async({page})=>{
  const para=n=>Array.from({length:22},(_,i)=>`Sentence ${i+1} of paragraph ${n} develops the argument about leadership with care and evidence.`).join(' ');
  const text=Array.from({length:14},(_,i)=>para(i+1)).join('\n\n');
  const errors=await openApp(page,{seed:{lib:[{id:'long1',title:'Long essay',text,kind:'essay',updated:1}],active:'long1','state.long1':{startG:0,g:150,ti:0,learned:Array(150).fill(true),started:true}}});
  expect(await page.evaluate(()=>SENTS.length)).toBe(308);
  const strip=await box(page,'#strip'),card=await box(page,'#card');
  expect(strip.width).toBeLessThanOrEqual(card.width+1);
  expect(await overflow(page)).toBe(0);
  await page.locator('#btnOutline').click();
  await expect(page.locator('#map .dot')).toHaveCount(308);
  await expect(page.locator('#map .dot.cur')).toBeInViewport();
  await page.keyboard.press('Escape');
  const ms=await page.evaluate(()=>{const t=performance.now();for(let i=0;i<20;i++)renderSide();return(performance.now()-t)/20});
  expect(ms).toBeLessThan(60);
  expect(await answer(page)).toBe('ok');
  expect(errors).toEqual([]);
});

test('an empty library (sample removed, no essays) brings the sample back instead of breaking',async({page})=>{
  const errors=await openApp(page,{seed:{sampleGone:1,lib:[]}});
  expect(await page.evaluate(()=>[ACTIVE,allEssays().length,!!task])).toEqual(['sample',1,true]);
  await expect(page.locator('#essPop .eitem[data-sw]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('stats: calm and useful when empty, figures when there is history; no dashes',async({page})=>{
  await openApp(page);
  await page.evaluate(()=>setView('stats'));
  await expect(page.locator('#ringPct')).toHaveText('0%');
  await expect(page.locator('#progKv')).toContainText('No attempts yet');
  await expect(page.locator('#leftPct')).toContainText('Nothing memorised yet');
  await page.locator('#stab-deep').click();
  await expect(page.locator('#deepKv')).toContainText('Nothing to measure yet');
  expect(await page.locator('#viewStats').innerText()).not.toContain('—');
  await page.evaluate(()=>setView('mem'));
  await answer(page);
  await page.evaluate(()=>setView('stats'));await page.locator('#stab-progress').click();
  await expect(page.locator('#progKv .k')).not.toHaveCount(0);
  await expect(page.locator('#paraBars .pbar')).toHaveCount(await page.evaluate(()=>PARAS.length));
});

test('intro: plays on every launch, never on a reload in the same session, never with reduced motion; ?intro shows it',async({page})=>{
  await openApp(page);
  const d=await page.evaluate(()=>{const D=RecallIntro.decide;return{
    launch:D({}),reload:D({shownThisSession:true}),reduce:D({reduce:true}),liteChosen:D({liteChosen:true}),deep:D({deep:true}),bot:D({webdriver:true}),force:D({shownThisSession:true,reduce:true,force:true})}});
  expect(d).toEqual({launch:true,reload:false,reduce:false,liteChosen:false,deep:false,bot:false,force:true});
  // automated browsers skip it, so the app is usable at once
  await expect(page.locator('#intro')).toHaveCount(0);
  await page.goto('./?intro');
  await expect(page.locator('#intro')).toBeVisible();
  await expect(page.locator('#intro')).toHaveCount(0,{timeout:4000}); // gone after about 2 s
  await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  // a tap skips it straight away
  await page.goto('./?intro');await expect(page.locator('#intro.go')).toBeVisible();
  const t=Date.now();await page.mouse.click(40,300);
  await expect(page.locator('#intro')).toHaveCount(0,{timeout:2000});expect(Date.now()-t).toBeLessThan(900);
});

test('first visit: the intro can be tapped away even though the welcome dialog is already open underneath',async({page})=>{
  await page.goto('./?intro');
  await expect(page.locator('#howto')).toBeAttached();
  await expect(page.locator('#intro.go')).toBeVisible();
  await page.mouse.click(40,300);                              // used to fall through to the dialog (the intro was made inert)
  await expect(page.locator('#intro')).toHaveCount(0,{timeout:2000});
  await expect(page.locator('#howto')).toBeVisible();
});

test('update banner sits above the dock and never covers Check; Later hides it',async({page})=>{
  await openApp(page);
  await page.evaluate(()=>RecallPWA._showUpdate({postMessage(){}}));
  await expect(page.locator('#updBar')).toBeVisible();
  const bar=await box(page,'#updBar'),dock=await box(page,'#dock');
  expect(bar.y+bar.height).toBeLessThanOrEqual(dock.y);
  await page.locator('#updLater').click();await expect(page.locator('#updBar')).toBeHidden();
});

test('no flash of the wrong theme: dark is on before the app script runs',async({browser})=>{
  const ctx=await browser.newContext({colorScheme:'dark'});const page=await ctx.newPage();
  let release;const gate=new Promise(r=>release=r);
  await page.route('**/js/app.js*',async r=>{await gate;await r.continue()});
  await page.addInitScript(NS=>{localStorage.setItem(NS+'seen','1')},NS);
  const nav=page.goto('./');
  await page.waitForSelector('#prompt',{state:'attached'});
  const bg=await page.evaluate(()=>[document.documentElement.classList.contains('dark'),getComputedStyle(document.body).backgroundColor]);
  expect(bg[0]).toBe(true);expect(bg[1]).toBe('rgb(19, 19, 18)');
  release();await nav;await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  // and a light choice in Settings wins over a dark device
  await page.evaluate(()=>{SET.theme='light';saveSettings()});await page.reload();
  expect(await page.evaluate(()=>document.documentElement.classList.contains('dark'))).toBe(false);
  await ctx.close();
});

test('no layout shift while the app starts (iPad)',async({browser})=>{
  const{ctx,page}=await ipad(browser);
  await page.addInitScript(()=>{window.__cls=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__cls+=e.value}).observe({type:'layout-shift',buffered:true})});
  await openApp(page);await page.waitForTimeout(1200);
  expect(await page.evaluate(()=>window.__cls)).toBeLessThan(0.05);
  await ctx.close();
});

test('phone: tap-to-pick fills the width, the dock fits, nothing scrolls sideways',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const page=await ctx.newPage();
  await openApp(page,{seed:{settings:{choice:true}}});
  expect(await overflow(page)).toBe(0);
  const ch=await box(page,'#chRow .ch');expect(ch.height).toBeGreaterThanOrEqual(44);
  await page.locator('#chRow .ch[data-ok="1"]').click();
  await ctx.close();
});

test('desktop: the sidebar is a quiet column; hiding it gives the essay the room, and it stays hidden after a reload',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openApp(page);
  await expect(page.locator('#side')).toBeVisible();
  await expect(page.locator('#btnSide')).toBeHidden();
  await expect(page.locator('#side .nav .ic, #side .eitem .pring')).toHaveCount(0); // no icon on every row
  await page.locator('#sideClose').click();
  await expect(page.locator('#side')).toBeHidden();
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  await expect(page.locator('#side')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.classList.contains('side-off'))).toBe(true);
  await page.locator('#btnSide').click();await expect(page.locator('#side')).toBeVisible();
});

test('iPad: the small floating shortcut bar (not a keyboard) leaves the dock at the bottom',async({page})=>{
  await page.setViewportSize({width:1180,height:820});
  await page.goto('./?nointro');await page.waitForFunction(()=>!!self.RecallViewport);
  await page.evaluate(()=>{const t=document.getElementById('ta');t&&t.focus()});
  await page.evaluate(()=>RecallViewport._source(()=>({h:innerHeight-180,top:0,ih:innerHeight})));
  expect(await page.evaluate(()=>RecallViewport.state().open)).toBe(false);
  expect(await page.evaluate(()=>document.getElementById('dock').style.transform||'')).toBe('');
});
