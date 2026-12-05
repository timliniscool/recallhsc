'use strict';
/* Handwriting: on by default on tablets, off (with a switch) on computers and phones. Most tests run as an iPad:
   iPadOS Safari reports a Mac, here with a touch screen and no hover (a tablet by the device rule).
   The on-device reader (a 60–85 MB model) can't run in CI, so a stand-in worker answers like the real one:
   it "reads" the expected answer back (or a given wrong answer), line by line.
   This is the beta: writing samples are shared by default (opt-in on the main site), and Focus is on by default. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

test.use({
  userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  hasTouch:true,viewport:{width:1024,height:768},
});

async function fakeReader(page){
  await page.addInitScript(()=>{
    const Real=window.Worker;window.__hwMsgs=[];
    window.Worker=function(url,opts){
      if(!String(url).includes('hw.worker'))return new Real(url,opts);
      const w={onmessage:null,onerror:null,terminate(){},postMessage(m){
        window.__hwMsgs.push(m.type);
        const send=d=>setTimeout(()=>w.onmessage&&w.onmessage({data:d}),5);
        if(m.type==='load')send({type:'ready',device:'wasm'});
        if(m.type==='check'){
          const words=(window.__hwAnswer||m.expected).split(/\s+/),n=m.lines.length,per=Math.ceil(words.length/n),texts=[];
          for(let i=0;i<n;i++)texts.push(words.slice(i*per,(i+1)*per).join(' '));
          texts.forEach((t,i)=>send({type:'line',id:m.id,i,text:t,ok:null}));
          texts.forEach((t,i)=>send({type:'line',id:m.id,i,text:t,ok:!window.__hwAnswer}));
          setTimeout(()=>w.onmessage&&w.onmessage({data:{type:'result',id:m.id,texts,oks:texts.map(()=>!window.__hwAnswer),ms:42,device:'wasm'}}),20);
        }
      }};
      return w;
    };
  });
}
// write with a pen, a finger or a mouse on the sheet: a short wavy stroke on ruled line `line`
// (`size`: the contact width/height a touch reports; a resting palm is large)
async function stroke(page,pointerType,line=0,x0=40,size=1){
  await page.evaluate(([type,line,x0,size])=>{
    const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),[R_,R0]=HW._rule(),y=R0+line*R_+Math.round(R_*.55);
    const ev=(n,x,yy)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:type,pointerId:7,clientX:r.left+x,clientY:r.top+yy,pressure:.6,width:size,height:size,button:n==='pointermove'?-1:0,bubbles:true,cancelable:true}));
    ev('pointerdown',x0,y);for(let i=1;i<=10;i++)ev('pointermove',x0+i*12,y+Math.sin(i)*6);ev('pointerup',x0+120,y);
  },[pointerType,line,x0,size]);
}
const nStrokes=page=>page.evaluate(()=>HW._strokes().length);

test('tablet: on by default, a big sheet in the card with the tools on top; nothing downloads until writing starts',async({page})=>{
  await fakeReader(page);await openApp(page);
  await expect(page.locator('#hwPad')).toBeVisible();
  await expect(page.locator('#hwOffer')).toBeHidden();                 // no popup: it's already on
  const sheet=await page.locator('#hwSheet').boundingBox(),bar=await page.locator('.hwbar').boundingBox(),card=await page.locator('#card').boundingBox();
  expect(sheet.height).toBeGreaterThan(420);expect(sheet.width).toBeGreaterThan(card.width-80); // big, and inside the card
  expect(bar.y).toBeLessThan(sheet.y);                                 // Check and the tools sit above the paper
  await expect(page.locator('#prompt')).toBeVisible();                  // the normal page around it
  await page.waitForTimeout(300);
  expect(await page.evaluate(()=>[HW._started(),__hwMsgs.length])).toEqual([false,0]); // the reader isn't started on load
  await expect(page.locator('#hwLoad')).toBeHidden();
  await stroke(page,'pen');
  expect(await page.evaluate(()=>[HW._strokes().length,HW._strokes()[0].pts.length])).toEqual([1,11]); // pen-down + 10 moves
  expect(await page.evaluate(()=>[HW._started(),__hwMsgs[0]])).toEqual([true,'load']); // writing started it
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2m.settings')||'{}').focus)).not.toBe(true); // the saved Focus setting is untouched
});

test('normal mode only, focus-style: game mode and the stats panels are off while handwriting',async({page})=>{
  await fakeReader(page);await openApp(page,{raw:{betaFocus:'0'}}); // the beta's Focus default switched off, to see the layout change
  await page.evaluate(()=>setGame(true));
  await page.evaluate(()=>HW.setOn(true));
  // focus layout while handwriting, without changing the saved Focus setting
  expect(await page.evaluate(()=>[SET.gamify,document.body.classList.contains('gamify'),document.body.classList.contains('focus'),SET.focus])).toEqual([false,false,true,false]);
  await page.evaluate(()=>setGame(true)); // refused while handwriting
  expect(await page.evaluate(()=>SET.gamify)).toBe(false);
  await page.locator('#hwType').click(); // back to typing
  await expect(page.locator('#hwPad')).toBeHidden();
  await expect(page.locator('#typebox')).toBeVisible();
  expect(await page.evaluate(()=>[document.body.classList.contains('focus'),localStorage.getItem('essayRecall2m.betaFocus')])).toEqual([false,'0']); // the panels come back; the setting never changed
});

test('eraser removes whole strokes; the paper button says which paper it is and switches; Clear asks first',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await stroke(page,'pen',0,40);await stroke(page,'pen',2,40);
  expect(await nStrokes(page)).toBe(2);
  await page.locator('#hwErase').click();
  await expect(page.locator('#hwErase')).toHaveAttribute('aria-pressed','true');
  await stroke(page,'pen',0,40); // drag the eraser over the first stroke: it goes, whole
  expect(await nStrokes(page)).toBe(1);
  await page.locator('#hwErase').click();
  await expect(page.locator('#hwPaper')).toHaveText(/Lined/);
  await page.locator('#hwPaper').click();
  await expect(page.locator('#hwPaper')).toHaveText(/Blank/);
  expect(await page.evaluate(()=>document.getElementById('hwSheet').classList.contains('lined'))).toBe(false);
  await page.locator('#hwPaper').click();
  await page.locator('#hwClear').click();
  await expect(page.locator('#cfModal')).toBeVisible();
  await page.locator('#cfNo').click();
  expect(await nStrokes(page)).toBe(1);
  await page.locator('#hwClear').click();await page.locator('#cfYes').click();
  expect(await nStrokes(page)).toBe(0);
});

test('Check: finished lines are prepared while writing; the reading shows line by line, then the usual marking with writing speed',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await stroke(page,'pen',0);await stroke(page,'pen',1);
  await expect.poll(()=>page.evaluate(()=>__hwMsgs.some(t=>t==='encode'||t==='preread')),{timeout:8000}).toBe(true); // line 1 read (or, saving power, prepared) in the background
  await page.locator('#hwDone').click();
  await page.waitForFunction(()=>phase==='ok'||phase==='review');
  await expect(page.locator('#foot .hwstats')).toContainText('words a minute');
  await expect(page.locator('#foot .hwstats')).toContainText('passed by hand');
  expect(await page.evaluate(()=>document.querySelector('#foot').textContent.includes('s/word'))).toBe(false); // typing figures don't belong here
  await expect(page.locator('#hwPad')).toBeVisible();   // the ink stays…
  await expect(page.locator('#typebox')).toBeVisible(); // …with the marked answer under it
  expect(await nStrokes(page)).toBe(2);
});

test('a wrong answer is marked wrong (nothing is auto-corrected towards the essay)',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{window.__hwAnswer='completely different words written here';HW.setOn(true)});
  await stroke(page,'pen',0);
  await page.locator('#hwDone').click();
  await page.waitForFunction(()=>phase==='fail');
});

test('Chrome on iPad is detected too (its user agent says iPad): on by default',async({browser})=>{
  const ctx=await browser.newContext({userAgent:'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',hasTouch:true,viewport:{width:1024,height:768}});
  const page=await ctx.newPage();await openApp(page);
  expect(await page.evaluate(()=>[HW.deviceClass(),HW.on()])).toEqual(['tablet',true]);
  await expect(page.locator('#hwPad')).toBeVisible();
  await ctx.close();
});

test('line spacing follows the iPad size (wider on big screens)',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const [r]=await page.evaluate(()=>HW._rule());expect(r).toBeGreaterThanOrEqual(48);
  await expect(page.locator('#hwSheet')).toHaveCSS('--rule',r+'px');
});

test('endless paper: writing near the bottom adds more lines, and the page (not a box inside it) scrolls',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const h0=await page.evaluate(()=>document.getElementById('hwPage').offsetHeight);
  const [R_,R0]=await page.evaluate(()=>HW._rule());const lines=Math.floor((h0-R0)/R_)-2;
  await stroke(page,'pen',lines);
  const h1=await page.evaluate(()=>document.getElementById('hwPage').offsetHeight);
  expect(h1).toBeGreaterThan(h0);
  // the paper is part of the page: the sheet grows with it, so a finger on the paper scrolls the page
  expect(await page.evaluate(()=>{const s=document.getElementById('hwSheet');return[s.scrollHeight<=s.clientHeight+2,s.offsetHeight>=document.getElementById('hwPage').offsetHeight,document.documentElement.scrollHeight>innerHeight]})).toEqual([true,true,true]);
});

test('the reader\'s progress card: stage, an always-visible %, MB, one-off; never backwards; above everything, clear of the header',async({page})=>{
  await page.addInitScript(()=>{const Real=window.Worker;window.__send=null;window.Worker=function(url,o){if(!String(url).includes('hw.worker'))return new Real(url,o);
    const w={onmessage:null,terminate(){},postMessage(m){if(m.type==='load')window.__send=d=>w.onmessage&&w.onmessage({data:d})}};return w}});
  await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await page.waitForFunction(()=>window.__send);
  await page.evaluate(()=>__send({type:'progress',loaded:47185920,total:112197632,files:2})); // 45 of 107 MB
  const card=page.locator('#hwLoad');
  await expect(card).toBeVisible();
  await expect(card.locator('.hwl-stage')).toHaveText('Downloading the handwriting reader');
  await expect(card.locator('.hwl-pct')).toHaveText('42%');
  await expect(card.locator('.hwl-sub')).toContainText('45 of 107 MB');
  await expect(card.locator('.hwl-sub')).toContainText('works offline');
  await page.evaluate(()=>__send({type:'progress',loaded:30000000,total:112197632})); // a smaller number (a new file starting) never sends it back
  await expect(card.locator('.hwl-pct')).toHaveText('42%');
  await page.evaluate(()=>__send({type:'progress',loaded:112197632,total:112197632}));
  await expect(card.locator('.hwl-stage')).toHaveText('Getting it ready…');
  await expect(card.locator('.hwl-pct')).toHaveText('100%');
  const b=await card.boundingBox(),vh=page.viewportSize().height,top=await page.locator('.top').boundingBox();
  expect(b.y).toBeGreaterThan(top.y+top.height);expect(b.y+b.height).toBeLessThanOrEqual(vh);
  expect(await page.evaluate(()=>+getComputedStyle(document.getElementById('hwLoad')).zIndex)).toBeGreaterThan(100); // never behind the sheet
  await page.evaluate(()=>__send({type:'ready',device:'wasm'}));
  await expect(card).toBeHidden();
});
// regression: the card used to depend on a 'downloaded before' flag shared with the main site (one origin), while each
// site keeps its own copy of the model, so the beta downloaded with no % at all after the main site had
test('the card shows the download even when the main site already downloaded its own copy',async({page})=>{
  await page.addInitScript(()=>{const Real=window.Worker;window.Worker=function(url,o){if(!String(url).includes('hw.worker'))return new Real(url,o);
    const w={onmessage:null,terminate(){},postMessage(m){if(m.type==='load')setTimeout(()=>w.onmessage&&w.onmessage({data:{type:'progress',loaded:10e6,total:100e6}}),20)}};return w}});
  await openApp(page,{raw:{'hwModelCached.r8':'1'}});
  await page.evaluate(()=>HW.setOn(true));
  await expect(page.locator('#hwLoad .hwl-pct')).toHaveText('10%');
});
// while Check reads the page, the same card says which line it's on
test('reading your writing: the card follows the lines, then goes',async({page})=>{
  await page.addInitScript(()=>{const Real=window.Worker;window.Worker=function(url,o){if(!String(url).includes('hw.worker'))return new Real(url,o);
    const w={onmessage:null,terminate(){},postMessage(m){const send=(d,t)=>setTimeout(()=>w.onmessage&&w.onmessage({data:d}),t);
      if(m.type==='load')send({type:'ready',device:'wasm'},5);
      if(m.type==='check'){m.lines.forEach((_,i)=>send({type:'line',id:m.id,i,text:m.expected,ok:null},300+i*300));send({type:'result',id:m.id,texts:m.lines.map(()=>m.expected),oks:m.lines.map(()=>true),ms:9,device:'wasm'},300+m.lines.length*300)}}};return w}});
  await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(100);
  await stroke(page,'pen',0);await stroke(page,'pen',2);
  await page.locator('#hwDone').click();
  await expect(page.locator('#hwLoad.read')).toBeVisible();
  await expect(page.locator('#hwLoad .hwl-stage')).toContainText(/Reading your writing… line \d of \d|Checking against your essay/);
  await expect(page.locator('#hwLoad .hwl-sub')).toContainText('Nothing is uploaded');
  await page.waitForFunction(()=>phase==='ok'||phase==='review'||phase==='fail');
  await expect(page.locator('#hwLoad')).toBeHidden();
});

test('handwriting counts towards progress, but only its own statistics change (typing stats untouched)',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const before=await page.evaluate(()=>JSON.stringify(S.stats));
  const g0=await page.evaluate(()=>[S.g,S.ti]);
  await stroke(page,'pen',0);
  await page.locator('#hwDone').click();
  await page.waitForFunction(()=>phase==='ok'||phase==='review');
  await page.waitForFunction(()=>S.hw&&S.hw.att===1);
  expect(await page.evaluate(()=>JSON.stringify(S.stats))).toBe(before); // typing statistics unchanged
  expect(await page.evaluate(()=>[S.hw.att,S.hw.pass])).toEqual([1,1]);
  await page.evaluate(()=>advance());
  expect(await page.evaluate(()=>[S.g,S.ti])).not.toEqual(g0);        // progress moved on
  // and it is saved
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2m.state.sample')).hw.att)).toBe(1);
});

test('a letter with a tail (p, g, y) stays on its own line; a scribble is ignored with the word under it',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const [R_,R0]=await page.evaluate(()=>HW._rule());
  // a word on line 0, then a "p" whose tail hangs well below line 0's rule
  await stroke(page,'pen',0,40);
  await page.evaluate(([R_,R0])=>{const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),x=200,top=R0+R_*.55,bottom=R0+R_*1.5;
    const ev=(n,y)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:9,clientX:r.left+x,clientY:r.top+y,pressure:.6,bubbles:true,cancelable:true}));
    ev('pointerdown',top);for(let i=1;i<=10;i++)ev('pointermove',top+(bottom-top)*i/10);ev('pointerup',bottom)},[R_,R0]);
  expect(await page.evaluate(()=>HW._lines().length)).toBe(1);
  // a word on line 2, then scribbled out: the line disappears from the reading
  await stroke(page,'pen',2,40);
  await page.evaluate(([R_,R0])=>{const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),y=R0+2*R_+R_*.55;
    const ev=(n,x,yy)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:10,clientX:r.left+x,clientY:r.top+yy,pressure:.6,bubbles:true,cancelable:true}));
    ev('pointerdown',30,y);for(let i=1;i<=24;i++)ev('pointermove',i%2?175:30,y+(i%3-1)*8);ev('pointerup',40,y)},[R_,R0]);
  expect(await page.evaluate(()=>HW._lines().length)).toBe(1);
});

test('joined-up (cursive) words are never mistaken for scribbles',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const [R_,R0]=await page.evaluate(()=>HW._rule());
  // a long looping cursive word in ONE stroke (lots of loops, but it moves along the line)
  await page.evaluate(([R_,R0])=>{const cv=document.getElementById('hwCanvas'),r=cv.getBoundingClientRect(),base=R0+R_*.8;
    const ev=(n,x,y)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:11,clientX:r.left+x,clientY:r.top+y,pressure:.6,bubbles:true,cancelable:true}));
    ev('pointerdown',60,base);for(let t=0;t<=120;t++){const a=t/120*Math.PI*14;ev('pointermove',60+t*2.2+Math.cos(a)*9,base-R_*.25-Math.sin(a)*R_*.22)}ev('pointerup',330,base)},[R_,R0]);
  expect(await page.evaluate(()=>HW._scribbled().size)).toBe(0);
  expect(await page.evaluate(()=>HW._lines().length)).toBe(1);
});

test('after marking, the pen turns into a red marking pen whose ink is never read',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await stroke(page,'pen',0);
  await page.locator('#hwDone').click();
  await page.waitForFunction(()=>phase==='ok'||phase==='review');
  await expect(page.locator('#hwNote')).toContainText('Red pen');
  await stroke(page,'pen',2);
  expect(await page.evaluate(()=>HW._strokes().map(s=>!!s.red))).toEqual([false,true]);
  expect(await page.evaluate(()=>HW._lines().length)).toBe(1); // only the black writing counts
});

test('reports from handwriting include pictures of the lines; samples (on by default on the beta) go signed in or out, and stop when switched off',async({page})=>{
  const posts=[];
  await page.route('**/rest/v1/feedback',async route=>{posts.push({...JSON.parse(route.request().postData()),_auth:route.request().headers().authorization});await route.fulfill({status:201,body:''})});
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{RECALL_CLOUD.feedback=true;self.RecallCloudAuth=async()=>null;HW.setOn(true)}); // signed out
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2m.hwSamples'))).toBe(null); // nothing chosen: the beta's default (on)
  await stroke(page,'pen',0);await page.locator('#hwDone').click();
  await page.waitForFunction(()=>HW._lastReport()&&HW._lastReport().images.length===1);
  // signed out: the sample is still sent, anonymously (with the public key, so no account is attached)
  await expect.poll(()=>posts.filter(p=>p.kind==='hw_sample').length).toBe(1);
  expect(posts.find(p=>p.kind==='hw_sample')._auth).toBe('Bearer '+await page.evaluate(()=>RECALL_CLOUD.anonKey));
  await page.locator('#foot .fblink').click();await page.locator('#fbSend').click();
  await expect.poll(()=>posts.filter(p=>p.kind==='marking').length).toBe(1);
  const rep=posts.find(p=>p.kind==='marking');
  expect(rep.reason).toBe('misread');expect(rep.images[0]).toMatch(/^data:image\/png;base64,/);
  expect(rep.app_version).toMatch(/^(beta|main) · reader r\d+$/); // which model read it
  // signed in, samples on: a sample is sent with each check
  await page.evaluate(()=>{self.RecallCloudAuth=async()=>'token';retry()});
  await stroke(page,'pen',0);await page.locator('#hwDone').click();
  await expect.poll(()=>posts.filter(p=>p.kind==='hw_sample').length).toBe(2);
  expect(posts.filter(p=>p.kind==='hw_sample')[1]._auth).toBe('Bearer token');
  expect(posts.find(p=>p.kind==='hw_sample').app_version).toMatch(/^(beta|main) · reader r\d+$/);
  // switched off in Settings (App > Privacy): none
  await page.evaluate(()=>openSettings('app'));await expect(page.locator('#sHwSamples')).toBeChecked();
  await page.locator('#hwSampleRow').click();await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>localStorage.getItem('essayRecall2m.hwSamples'))).toBe('off');
  await page.evaluate(()=>retry());
  await stroke(page,'pen',0);await page.locator('#hwDone').click();
  await page.waitForTimeout(800);
  expect(posts.filter(p=>p.kind==='hw_sample').length).toBe(2);
});

test('beta: samples are on by default (Settings shows it), no invitation line, and an explicit "on" from the main site is kept',async({page})=>{
  const posts=[];
  await page.route('**/rest/v1/feedback',async route=>{posts.push(JSON.parse(route.request().postData()));await route.fulfill({status:201,body:''})});
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{RECALL_CLOUD.feedback=true;self.RecallCloudAuth=async()=>'token';HW.setOn(true)});
  await page.evaluate(()=>openSettings('app'));
  await expect(page.locator('#sHwSamples')).toBeChecked();
  await page.keyboard.press('Escape');
  for(let i=0;i<3;i++){
    await page.evaluate(()=>retry());await stroke(page,'pen',0);await page.locator('#hwDone').click();
    await page.waitForFunction(n=>S.hw&&S.hw.att===n,i+1);
    await expect.poll(()=>posts.filter(p=>p.kind==='hw_sample').length).toBe(i+1); // one sample per check, by default
  }
  await expect(page.locator('#hwAsk')).toHaveCount(0); // the main site's invitation never shows on the beta
  // a student who switched sharing on (e.g. on the main site; one origin) stays on here
  await page.evaluate(()=>{localStorage.setItem('essayRecall2m.hwSamples','on');retry()});
  await stroke(page,'pen',0);await page.locator('#hwDone').click();
  await expect.poll(()=>posts.filter(p=>p.kind==='hw_sample').length).toBe(4);
});

test('Pencil markup on the sentence being memorised fades away after a few seconds',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(300);
  await page.evaluate(()=>{const mk=document.querySelector('.hwmarkup'),r=mk.getBoundingClientRect();
    const ev=(n,x)=>mk.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:21,clientX:r.left+x,clientY:r.top+r.height/2,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',20);for(let i=1;i<10;i++)ev('pointermove',20+i*10);ev('pointerup',120)});
  expect(await page.evaluate(()=>HW._marks().length)).toBe(1);
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(0); // not part of the answer
  await page.waitForTimeout(3000);
  expect(await page.evaluate(()=>HW._marks().length)).toBe(1); // lasts a little longer now
  await page.waitForFunction(()=>HW._marks().length===0,null,{timeout:8000});
});

test('hint while handwriting reads what is written so far, then shows the word after it',async({page})=>{
  await page.addInitScript(()=>{window.__hwAnswer=null});
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await stroke(page,'pen',0);
  // the stand-in reader "reads" the whole expected chunk; the hint then points past it
  await page.evaluate(()=>hint());
  await expect.poll(()=>page.evaluate(()=>__hwMsgs.filter(t=>t==='check').length)).toBe(1);
  await expect(page.locator('#toast')).toContainText('Next word');
});

test("the hint's reading keeps every letter (whitespace is tidied, not the letter s)",async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await stroke(page,'pen',0);
  // the stand-in reader reads back the expected words exactly, so the hint's text must match them letter for letter
  const [read,want]=await page.evaluate(async()=>[await HW._quickRead(),task.text.replace(/\s+/g,' ').trim()]);
  expect(want).toMatch(/s/);expect(read).toBe(want);
});

test('already downloaded: a quick start shows nothing; a slow start says it is getting ready, with a %',async({page})=>{
  await page.addInitScript(()=>{const Real=window.Worker;window.__ready=null;window.Worker=function(url,o){if(!String(url).includes('hw.worker'))return new Real(url,o);
    const w={onmessage:null,terminate(){},postMessage(m){if(m.type==='load')window.__ready=()=>w.onmessage&&w.onmessage({data:{type:'ready',device:'wasm'}})}};return w}});
  await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await page.waitForTimeout(500);
  await expect(page.locator('#hwLoad')).toBeHidden();                       // no bytes arriving and not slow yet: nothing
  await expect(page.locator('#hwLoad.prepare')).toBeVisible({timeout:4000});  // slow: say so
  await expect(page.locator('#hwLoad .hwl-stage')).toHaveText('Getting the handwriting reader ready…');
  await expect(page.locator('#hwLoad .hwl-pct')).toHaveText(/^[0-9]+%$/);
  await page.evaluate(()=>__ready());
  await expect(page.locator('#hwLoad')).toBeHidden();
});

test('starting to write the answer clears the markup on the sentence',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(300);
  await page.evaluate(()=>{const mk=document.querySelector('.hwmarkup'),r=mk.getBoundingClientRect();
    const ev=(n,x)=>mk.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:22,clientX:r.left+x,clientY:r.top+r.height/2,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',20);ev('pointermove',80);ev('pointerup',80)});
  expect(await page.evaluate(()=>HW._marks().length)).toBe(1);
  await stroke(page,'pen',0);
  expect(await page.evaluate(()=>HW._marks().length)).toBe(0);
});

test('a cloud sync or another tab never wipes what is written on the sheet',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(300);
  await stroke(page,'pen',0);await stroke(page,'pen',1);
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(2);
  // a sync merge arrives (same position, as happens a few seconds after any save)
  await page.evaluate(()=>{const st=__syncApp.getState(ACTIVE);__syncApp.setState(ACTIVE,{...st,rev:(st.rev|0)+1})});
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(2);
  // another tab moved on: the answer being written stays
  await page.evaluate(()=>{const k='essayRecall2m.state.'+ACTIVE,v=JSON.parse(localStorage.getItem(k)||'{}');
    dispatchEvent(new StorageEvent('storage',{key:k,newValue:JSON.stringify({...S,...v,ti:S.ti+1,posAt:Date.now()+5000})}))});
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(2);
  // with an empty sheet a merge may still refresh the step
  await page.evaluate(()=>HW.task());
  expect(await page.evaluate(()=>answering())).toBe(false);
});

test('Don stays mostly quiet while handwriting; clicking him still gets an answer',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  await page.waitForFunction(()=>!$('petBub').classList.contains('show'),null,{timeout:8000}).catch(()=>{});
  await page.waitForTimeout(5500); // past his hello
  await stroke(page,'pen',0);
  // Don's chance to speak while writing is small (1 in 50); with a mid-range roll he stays quiet
  await page.evaluate(()=>{Math.random=()=>0.5});
  const chatted=await page.evaluate(async()=>{let n=0;for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,100));if($('petBub').classList.contains('show'))n++}return n});
  expect(chatted).toBe(0);
  await page.locator('#petCv').click();
  await expect(page.locator('#petBub')).toHaveClass(/show/);
});

test('the red marking pen draws red while you write, not black',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(300);
  await stroke(page,'pen',0);
  await page.evaluate(()=>document.body.classList.add('hwmarked')); // as after Check
  await stroke(page,'pen',3,60);
  // sample the live pixels of the new stroke before anything redraws
  const px=await page.evaluate(()=>{const cv=$('hwCanvas'),c=cv.getContext('2d'),d=cv.width/cv.getBoundingClientRect().width,[R_,R0]=HW._rule();
    const s=HW._strokes().at(-1);let red=0,dark=0;for(const[x,y] of s.pts){const p=c.getImageData(Math.round(x*d),Math.round(y*d),1,1).data;if(p[3]>80){if(p[0]>150&&p[1]<90)red++;else if(p[0]<60)dark++}}return{red,dark}});
  expect(px.red).toBeGreaterThan(3);expect(px.dark).toBe(0);
});

test('ink lands under the pencil even after the sheet changes width without a window resize',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));await page.waitForTimeout(300);
  await page.evaluate(()=>{$('hwSheet').style.width='70%'}); // layout change only; no resize event
  await stroke(page,'pen',2,400);
  const hit=await page.evaluate(()=>{const cv=$('hwCanvas'),c=cv.getContext('2d'),r=cv.getBoundingClientRect(),d=cv.width/r.width;
    const s=HW._strokes().at(-1);let on=0;for(const[x,y] of s.pts){const p=c.getImageData(Math.round(x*d),Math.round(y*d),1,1).data;if(p[3]>80)on++}return{on,n:s.pts.length,ratio:+(cv.width/r.width).toFixed(3)}});
  expect(hit.on).toBeGreaterThanOrEqual(hit.n-1);
});

test('Retry while writing clears the sheet and shows the sentence again',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{SET.hide=true;HW.setOn(true)});await page.waitForTimeout(300);
  await stroke(page,'pen',0);
  const veiled=await page.evaluate(()=>task.type==='build'?$('prompt').classList.contains('veil'):true);
  expect(veiled).toBe(true);
  await page.locator('#hwRetry').click();
  expect(await page.evaluate(()=>HW._strokes().length)).toBe(0);
  await expect(page.locator('#prompt')).not.toHaveClass(/veil/);
});

test('handwriting says write, not type: recall titles switch with the mode',async({page})=>{
  await fakeReader(page);await openApp(page);
  // jump to the first recall task (not a chunk build) in the queue
  await page.evaluate(()=>{for(let g=0;g<SENTS.length;g++){const q=buildQueue(g),i=q.findIndex(t=>t.type!=='build');if(i>=0){S.g=g;S.ti=i;loadTask();return}}});
  await page.evaluate(()=>HW.setOn(true));
  await expect(page.locator('#prompt')).toContainText(/Write the /);
  await expect(page.locator('#prompt')).not.toContainText(/Type the /);
  await page.evaluate(()=>HW.setOn(false));
  await expect(page.locator('#prompt')).toContainText(/Type the /);
});

test('the blue markup pen never covers the writing sheet, and a markup stroke always fades',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{const q=buildQueue(S.g),i=q.findIndex(t=>t.type!=='build');if(i>=0){S.ti=i;loadTask()}HW.setOn(true)});
  await page.waitForTimeout(400);
  // the markup layer stops above the paper, so ink started at the very top of the sheet is ink, not markup
  const geo=await page.evaluate(()=>{const m=document.querySelector('.hwmarkup').getBoundingClientRect(),sh=document.getElementById('hwSheet').getBoundingClientRect();return{mb:m.bottom,st:sh.top}});
  expect(geo.mb).toBeLessThanOrEqual(geo.st);
  // a stroke whose pen-up never reaches the canvas (as can happen in Safari) still ends and fades away
  await page.evaluate(()=>{const mk=document.querySelector('.hwmarkup'),r=mk.getBoundingClientRect();
    const ev=(n,x)=>mk.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:31,clientX:r.left+x,clientY:r.top+r.height/2,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',20);ev('pointermove',60);ev('pointermove',120)}); // no pointerup
  expect(await page.evaluate(()=>HW._marks().length)).toBe(1);
  await page.waitForFunction(()=>HW._marks().length===0,null,{timeout:12000});
  // a pen-up delivered to another element ends the stroke too
  await page.evaluate(()=>{const mk=document.querySelector('.hwmarkup'),r=mk.getBoundingClientRect();
    const ev=(el,n,x)=>el.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:32,clientX:r.left+x,clientY:r.top+r.height/2,pressure:.5,bubbles:true,cancelable:true}));
    ev(mk,'pointerdown',20);ev(mk,'pointermove',90);ev(document.body,'pointerup',90)});
  await page.waitForFunction(()=>HW._marks().length===0,null,{timeout:12000});
  // the paper is only for the answer: a pen-down at its very top is ink, even if it lands inside the markup layer's box
  const n=await page.evaluate(()=>{const sh=document.getElementById('hwSheet').getBoundingClientRect(),cv=document.getElementById('hwCanvas');
    const ev=(n,x)=>cv.dispatchEvent(new PointerEvent(n,{pointerType:'pen',pointerId:33,clientX:sh.left+x,clientY:sh.top+3,pressure:.5,bubbles:true,cancelable:true}));
    ev('pointerdown',80);ev('pointermove',140);ev('pointerup',140);return[HW._marks().length,HW._strokes().length]});
  expect(n).toEqual([0,1]);
});


test('the paper fills the screen under the pinned toolbar in portrait and landscape, with the same line spacing in both',async({page})=>{
  await fakeReader(page);
  const fits=async()=>page.evaluate(async()=>{await new Promise(r=>setTimeout(r,400));HW._fitHeight();
    const r=hwSheet.getBoundingClientRect(),top=document.querySelector('.top').getBoundingClientRect().height,head=document.querySelector('#card .card-head').getBoundingClientRect().height;
    return{room:Math.round(innerHeight-top-head),h:Math.round(r.height),rule:HW._rule()[0],pinned:getComputedStyle(document.querySelector('#card .card-head')).position}});
  await page.setViewportSize({width:820,height:1100}); // iPad Air / 10th gen, portrait
  await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  const p=await fits();
  await page.setViewportSize({width:1180,height:820}); // turned to landscape (iPad Air)
  const l=await fits();
  for(const x of [p,l]){expect(x.h).toBeGreaterThanOrEqual(x.room-30); /* at least the screen below the toolbar (16 lines minimum, so taller in landscape: the page scrolls) */expect(x.pinned).toBe('sticky')}
  expect(p.rule).toBe(54);expect(l.rule).toBe(54); // about 10 mm on the glass either way
});

test('while handwriting there is no text box or keyboard: the answer box is read-only and the word count is hidden',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>HW.setOn(true));
  expect(await page.evaluate(()=>[ta.readOnly,getComputedStyle(document.getElementById('typebox')).display,getComputedStyle(document.getElementById('foot')).display])).toEqual([true,'none','none']);
  await page.evaluate(()=>HW.setOn(false));
  expect(await page.evaluate(()=>ta.readOnly)).toBe(false);
});

test('finished lines are read in the background while writing (unless the iPad is saving power)',async({page})=>{
  await fakeReader(page);await openApp(page);
  await page.evaluate(()=>{HW.setOn(true);HW._saving(false)});
  await stroke(page,'pen',0);await stroke(page,'pen',1);await stroke(page,'pen',2);
  await page.evaluate(()=>HW._pre());
  await expect.poll(()=>page.evaluate(()=>__hwMsgs.filter(t=>t==='preread').length)).toBe(1);
  // nothing new finished: not sent again
  await page.evaluate(()=>HW._pre());await page.waitForTimeout(100);
  expect(await page.evaluate(()=>__hwMsgs.filter(t=>t==='preread').length)).toBe(1);
  // saving power: only the cheap preparation, no background reading
  await page.evaluate(()=>HW._saving(true));await stroke(page,'pen',3);
  await page.evaluate(()=>HW._pre());
  await expect.poll(()=>page.evaluate(()=>__hwMsgs.filter(t=>t==='encode').length)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>__hwMsgs.filter(t=>t==='preread').length)).toBe(1);
});
