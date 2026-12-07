'use strict';
/* Note input on an iPad (touch): MuseScore-style toolbar, the shadow note, the hit map over every line and space with
   ledger lines in treble and bass, toolbar state, keyboard shortcuts, and layout (toolbar and dock clear of the stave).
   All music is synthetic. */
const {test,expect,devices}=require('@playwright/test');
const {openMusic:openApp}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');
const {defaultBrowserType,...ipad}=devices['iPad Pro 11'];void defaultBrowserType;
test.use({...ipad,channel:process.env.PW_CHANNEL||(process.platform==='win32'?'msedge':'chrome')});

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
// an editor on its own sheet over the page (real CSS), handle in window.__ed
async function mount(page,fig,mode='answer'){
  await page.evaluate(({fig,mode})=>{
    let host=document.getElementById('__edhost');if(host){window.__ed&&window.__ed.destroy();host.remove()}
    host=document.createElement('div');host.id='__edhost';host.style.cssText='position:fixed;inset:0;z-index:999;background:var(--bg,#fff);overflow:auto;padding:16px';
    document.body.appendChild(host);window.__ed=RecallMusic.createEditor(host,{fig,mode});
  },{fig,mode});
  await expect(page.locator('#__edhost .med-score svg.mscore')).toBeVisible();
}
// screen point of staff position pos in the caret's column of bar b (stave s)
async function pointFor(page,pos,{s=0,b=null,col='caret'}={}){
  return page.evaluate(({pos,s,b,col})=>{
    const ed=window.__ed,L=ed._st.L,svg=document.querySelector('#__edhost svg.mscore'),r=svg.getBoundingClientRect(),k=r.width/L.W;
    const fig=ed.fig,cur=ed._st.cur,bb=b==null?cur.b:b;
    const sy=L.systems.find(z=>z.bars.some(x=>x.b===bb)),bar=sy.bars.find(x=>x.b===bb),top=sy.staves[s].top;
    let x;if(col==='caret'){const u=RecallMusic.usedTicks(fig.staves[s].bars[bb]),sl=bar.slots.find(z=>Math.abs(z.t-u)<.01);x=sl.x}else{x=L.events.find(e=>e.s===s&&e.b===bb&&e.i===col).x}
    return{x:r.left+(x+RecallMusic.HEADW/2)*k,y:r.top+(top+4-pos/2)*k};
  },{pos,s,b,col});
}
const lastNote=page=>page.evaluate(()=>{const f=window.__ed.fig,bar=f.staves[0].bars[0],e=bar[bar.length-1];return e&&e.notes?e.notes.map(x=>x.step+(x.alter?(x.alter>0?'#':'b'):'')+x.oct).join('+'):null});
const shapes=(page,s=0,b=0)=>page.evaluate(({s,b})=>window.__ed.fig.staves[s].bars[b].map(e=>(e.rest?'r':'n')+e.dur+'.'.repeat(e.dots|0)+(e.notes&&e.notes.some(x=>x.tie)?'~':'')),{s,b});

for(const clef of ['treble','bass']){
  test(`tap every line and space from below the bottom ledger to above the top: ${clef} clef`,async({page})=>{
    await openApp(page);
    await mount(page,{key:0,time:[4,4],bars:1,staves:[{name:'',clef,bars:[[]]}]});
    const sizes=await page.evaluate(()=>{const L=window.__ed._st.L,r=document.querySelector('#__edhost svg.mscore').getBoundingClientRect();return r.width/L.W});
    expect(sizes,'a staff space is big enough to tap on an iPad').toBeGreaterThanOrEqual(16);
    const H0=await page.evaluate(()=>document.querySelector('#__edhost svg.mscore').getBoundingClientRect().height);
    for(let pos=-7;pos<=15;pos++){
      const p=await pointFor(page,pos);
      await page.touchscreen.tap(p.x,p.y);
      const want=M.pitchAt(pos,clef,0,{});
      expect(await lastNote(page),`pos ${pos}`).toBe(want.step+want.oct);
      // the stave never moves under the finger
      expect(await page.evaluate(()=>document.querySelector('#__edhost svg.mscore').getBoundingClientRect().height)).toBeCloseTo(H0,0);
      await page.evaluate(()=>window.__ed.undo());
    }
  });
}

test('alto and tenor clefs map lines and spaces to the right pitches',async({page})=>{
  await openApp(page);
  for(const clef of ['alto','tenor']){
    await mount(page,{key:0,time:[4,4],bars:1,staves:[{name:'',clef,bars:[[]]}]});
    for(const pos of [-3,0,4,8,11]){
      const p=await pointFor(page,pos);await page.touchscreen.tap(p.x,p.y);
      const want=M.pitchAt(pos,clef,0,{});expect(await lastNote(page),`${clef} ${pos}`).toBe(want.step+want.oct);
      await page.evaluate(()=>window.__ed.undo());
    }
  }
});

test('the shadow note has the selected duration; toolbar state persists; dotted crotchet + crotchet stays',async({page})=>{
  await openApp(page);
  await mount(page,{key:0,time:[4,4],bars:2,staves:[{name:'',clef:'treble',bars:[[],[]]}]});
  const bar=page.locator('#__edhost .med-bar');
  // quaver selected: the shadow (finger down) is a quaver, never a crotchet
  await bar.getByRole('button',{name:'Quaver',exact:true}).tap();
  const p=await pointFor(page,4);
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
  await expect(page.locator('#__edhost .med-shadow')).toHaveAttribute('data-dur','8');
  await expect(page.locator('#__edhost .med-shadow path')).toHaveCount(1); // one flag
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(page.locator('#__edhost .med-shadow')).toHaveCount(0);
  expect(await shapes(page)).toEqual(['n8']);
  // the new note is not "selected": nothing in the accent box, the quaver button still on
  await expect(page.locator('#__edhost .med-selbox')).toHaveCount(0);
  await expect(bar.getByRole('button',{name:'Quaver',exact:true})).toHaveAttribute('aria-pressed','true');
  // crotchet + dot, then two notes: both dotted (the dot stays on)
  await page.evaluate(()=>window.__ed.undo());
  await bar.getByRole('button',{name:'Crotchet',exact:true}).tap();
  await bar.getByRole('button',{name:'Dot',exact:true}).tap();
  let q=await pointFor(page,2);await page.touchscreen.tap(q.x,q.y);
  await expect(bar.getByRole('button',{name:'Dot',exact:true})).toHaveAttribute('aria-pressed','true');
  // then a plain crotchet: choosing a duration clears the dot (MuseScore); the dotted crotchet does not change
  await bar.getByRole('button',{name:'Crotchet',exact:true}).tap();
  await expect(bar.getByRole('button',{name:'Dot',exact:true})).toHaveAttribute('aria-pressed','false');
  q=await pointFor(page,3);await page.touchscreen.tap(q.x,q.y);
  expect(await shapes(page)).toEqual(['nq.','nq']);
  // shadow while hovering with the pencil shows the dotted state too
  await bar.getByRole('button',{name:'Minim',exact:true}).tap();await bar.getByRole('button',{name:'Dot',exact:true}).tap();
  q=await pointFor(page,5);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:q.x,y:q.y}]});
  await expect(page.locator('#__edhost .med-shadow')).toHaveAttribute('data-dur','h');
  await expect(page.locator('#__edhost .med-shadow')).toHaveAttribute('data-dots','1');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  // 24+16+48 = 88 > 64: the dotted minim is split (dotted crotchet + crotchet) and tied over the barline
  expect(await shapes(page,0,0)).toEqual(['nq.','nq','nq.~']);
  expect(await shapes(page,0,1)).toEqual(['nq.']);
  // tap the first note: it is selected (accent), and the toolbar shows its duration
  const first=await pointFor(page,2,{b:0,col:0});await page.touchscreen.tap(first.x,first.y);
  await expect(page.locator('#__edhost .med-selbox')).toHaveCount(1);
  await expect(bar.getByRole('button',{name:'Dot',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#__edhost .med-mode')).toContainText('Selected');
  // the toolbar remembers the input duration after going back to entering
  await page.locator('#__edhost .med-mode [data-act=esc]').tap();
  await expect(bar.getByRole('button',{name:'Minim',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('keyboard: letters, MuseScore number keys, dot, rest, tie, arrows, octave, triplet, delete, undo',async({page})=>{
  await openApp(page);
  await mount(page,{key:0,time:[4,4],bars:2,staves:[{name:'',clef:'treble',bars:[[],[]]}]});
  await page.locator('#__edhost .med-score').focus();
  const K=async(...ks)=>{for(const k of ks)await page.keyboard.press(k)};
  await K('5','c');                            // crotchet C (nearest the middle of the stave: C5)
  expect(await lastNote(page)).toBe('C5');
  await K('ArrowDown');expect(await lastNote(page)).toBe('B4');
  await K('ArrowUp','ArrowUp');expect(await lastNote(page)).toBe('C#5');
  await K('Control+ArrowDown');expect(await lastNote(page)).toBe('C#4');
  await K('4','d');                            // quaver D: nearest C#4 -> D4
  expect(await lastNote(page)).toBe('D4');
  await K('.','e');                            // dotted quaver E
  await K('3','f');                            // semiquaver F
  expect(await shapes(page)).toEqual(['nq','n8','n8.','n16']);
  await K('0');                                // semiquaver... the input is semiquaver: a semiquaver rest
  expect(await shapes(page)).toEqual(['nq','n8','n8.','n16','r16']);
  await K('6','g','+');                        // minim G, then + ties a new minim G (overflows: split into bar 2)
  const b0=await shapes(page,0,0),b1=await shapes(page,0,1);
  expect(b0.slice(0,5)).toEqual(['nq','n8','n8.','n16','r16']);
  expect(b0.join()+'|'+b1.join()).toMatch(/~/);
  await K('Backspace');                        // removes the last note entered
  await K('Control+z');await K('Control+y');
  // Ctrl+3 toggles triplets on the input duration
  await K('Control+3');
  await expect(page.locator('#__edhost [data-act=tup]')).toHaveAttribute('aria-pressed','true');
  await K('Control+3');
  await expect(page.locator('#__edhost [data-act=tup]')).toHaveAttribute('aria-pressed','false');
  // ← selects the previous note; 4 then changes ITS duration (explicit selection), Esc goes back to entering
  await mount(page,{key:0,time:[4,4],bars:1,staves:[{name:'',clef:'treble',bars:[[]]}]});
  await page.locator('#__edhost .med-score').focus();
  await K('5','c','d','e');
  await K('ArrowLeft','ArrowLeft');
  await expect(page.locator('#__edhost .med-selbox')).toHaveCount(1);
  await K('4');
  expect(await shapes(page)).toEqual(['nq','n8','r8','nq']);
  await K('Escape');
  await expect(page.locator('#__edhost .med-selbox')).toHaveCount(0);
  await expect(page.locator('#__edhost .dur[data-dur="8"]')).toHaveAttribute('aria-pressed','true');
  // Alt+3: a third above the last note
  await K('Alt+3');
  expect(await page.evaluate(()=>window.__ed.fig.staves[0].bars[0][3].notes.map(x=>x.step+x.oct).join('+'))).toBe('E5+G5');
});

test('chord button: tap above a note adds to its chord; delete in the middle leaves a rest',async({page})=>{
  await openApp(page);
  await mount(page,{key:0,time:[4,4],bars:1,staves:[{name:'',clef:'treble',bars:[[]]}]});
  for(const pos of [2,4,6]){const p=await pointFor(page,pos);await page.touchscreen.tap(p.x,p.y)}
  await page.locator('#__edhost [data-act=chord]').tap();
  const p=await pointFor(page,6,{col:0});await page.touchscreen.tap(p.x,p.y);
  expect(await page.evaluate(()=>window.__ed.fig.staves[0].bars[0][0].notes.map(x=>x.step+x.oct).join('+'))).toBe('G4+D5');
  await page.locator('#__edhost [data-act=chord]').tap();
  const m=await pointFor(page,4,{col:1});await page.touchscreen.tap(m.x,m.y);   // select the middle note
  await page.locator('#__edhost [data-act=del]').tap();
  expect(await shapes(page)).toEqual(['nq','rq','nq']);
  // a sharp armed from the toolbar goes on the next tapped note only; the tapped rest is replaced by the note
  await page.locator('#__edhost [data-act=esc]').tap();
  await page.locator('#__edhost [data-acc="1"]').tap();
  const r=await pointFor(page,3,{col:1});await page.touchscreen.tap(r.x,r.y);
  expect(await page.evaluate(()=>window.__ed.fig.staves[0].bars[0][1].notes.map(x=>x.step+x.alter+x.oct).join())).toBe('A14');
  await expect(page.locator('#__edhost [data-acc="1"]')).toHaveAttribute('aria-pressed','false');
});

test('in the figure task the toolbar, the stave and the dock do not overlap',async({page})=>{
  const FIGS={fa1:{id:'fa1',key:0,time:[3,4],bars:2,staves:[{name:'',clef:'treble',bars:[[{dur:'q',dots:0,notes:[n('C',4)]}],[]]}]}};
  const seed={lib:[{id:'m1',title:'Music essay',text:'A rising line (Fig. 1) [[fig:fa1]] lifts the mood.',kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g:1,ti:0,learned:[],started:true}};
  const errors=await openApp(page,{seed,raw:{figMode:'"tap"'}});
  await expect(page.locator('.med-score svg.mscore')).toBeVisible();
  const box=async sel=>page.locator(sel).first().boundingBox();
  const tb=await box('.med-bar'),sc=await box('.med-score'),dock=await box('.dock');
  expect(tb.y+tb.height).toBeLessThanOrEqual(sc.y+1);
  if(dock&&dock.height)expect(sc.y+sc.height).toBeLessThanOrEqual(dock.y+1);
  await page.screenshot({path:'test-results/noteinput-ipad.png'});
  expect(errors).toEqual([]);
});
