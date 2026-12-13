'use strict';
/* The Aural page: navigation, sight-singing, practice dictation (6 playings, exam timing, tapping and writing), the
   excerpt library (streamed recording, progress) and the progress view. Audio is mocked: js/aural/sound.js logs every
   sound in window.__AURAL_LOG__ and runs sped up; library recordings are logged instead of played. */
const {test,expect}=require('@playwright/test');
const {openMusic:openApp}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {sheetInk,A,S}=require('../helpers/sheet-ink.cjs');
const LIB=require('../../app/js/aural/library.json');
// the page's answer sheet and what the reader (the rule-based one: the model is blocked) makes of writing on it, worked
// out here the same way, so the page can be checked against it
const sheetOf=page=>page.evaluate(()=>{const s=Aural.state.DS.sheet;return{width:s.width,breaks:s.breaks,barW:s.barW,sp:s.sp}});
function planOf(mel){const e=mel.src==='lib'?LIB.items.find(x=>x.id===mel.id):null,r=e?A.libFigure(e):null;return S.plan(e,r?r.fig:mel.fig,{pickup:r?r.pickup:mel.pickup})}
function readOf(P,g,strokes){
  const D=S.draw(P,g),hv=S.headValues(strokes,P,D),rest=strokes.filter((_,i)=>!hv.used.has(i)),W=S.write(P);
  return S.merge(P,D,M.readInk(rest,D.L,W,{hint:'a',barTicks:(s,b)=>S.writtenTicks(P,W,s,b)}),hv);
}
const melOf=page=>page.evaluate(()=>{const m=Aural.state.DS.mel;return{src:m.src,id:m.entry&&m.entry.id,fig:m.fig,pickup:m.pickup}});

async function open(page,o){
  o=o||{};
  await page.addInitScript(()=>{window.__AURAL_MOCK__={speed:400,audioMs:1200};window.__AURAL_SEED__=7});
  const raw={'aural.set':JSON.stringify(Object.assign({input:'tap'},o.set||{}))};if(o.tab)raw['aural.tab']=JSON.stringify(o.tab);
  const errors=await openApp(page,{raw});
  await page.evaluate(()=>setView('aural'));
  await expect(page.locator('#auralTitle')).toBeVisible();
  return errors;
}
const log=page=>page.evaluate(()=>window.__AURAL_LOG__.slice());
const clearLog=page=>page.evaluate(()=>{window.__AURAL_LOG__.length=0});

test('Aural is in the navigation, has its own history entry and stops sound when left',async({page})=>{
  const errors=await openApp(page);
  const nav=page.locator('.side .nav[data-view=aural]');
  if(!(await nav.isVisible()))await page.locator('#btnSide').click();
  await nav.click();
  await expect(page).toHaveURL(/#aural$/);
  await expect(page.locator('#auralTitle')).toHaveText('Aural');
  await expect(page.locator('#auTabs [role=tab]')).toHaveText(['Excerpts','Practice dictation','Sight-singing','Progress']);
  await expect(nav).toHaveAttribute('aria-current','page');
  await page.goBack();
  await expect(page.locator('#viewMem')).toBeVisible();
  // the palette has it too
  await page.keyboard.press('Control+k');
  await page.locator('#cmdkInput').fill('aural');
  await expect(page.locator('#cmdkList .co').first()).toContainText('Aural');
  expect(errors).toEqual([]);
});

test('sight-singing: key and starting note, count-in, hear it, mark the bars, save',async({page})=>{
  const errors=await open(page,{tab:'sing'});
  await expect(page.locator('#ssScore > svg')).toBeVisible();
  const mel=await page.evaluate(()=>{const m=Aural.state.SS.mel;return{first:RecallMusic.midi(m.fig.staves[0].bars[0][0].notes[0]),n:m.degrees.length,bars:m.bars,beats:RecallAural.beatsPerBar(m.time),midis:m.fig.staves[0].bars.flat().filter(e=>!e.rest).map(e=>RecallMusic.midi(e.notes[0]))}});
  await page.locator('#ssRef').click();
  await expect(page.locator('#ssRef')).not.toHaveClass(/playing/);
  let l=await log(page);
  const piano=l.filter(e=>e.kind==='piano');
  expect(piano.length).toBe(8);                         // triad up (4), chord (3), starting note
  expect(piano[7].midi).toBe(mel.first);
  await clearLog(page);
  await page.locator('#ssGo').click();
  await expect(page.locator('#ssStatus')).toContainText('Hear it');
  l=await log(page);
  expect(l.filter(e=>e.kind==='click').length).toBe(mel.beats); // one bar's count-in, no pulse
  expect(l.some(e=>e.kind==='piano')).toBe(false);              // the student sings: no melody yet
  await clearLog(page);
  await page.locator('#ssHear').click();
  await expect(page.locator('.au-bar')).toHaveCount(mel.bars);
  l=await log(page);
  expect(l.filter(e=>e.kind==='piano').map(e=>e.midi)).toEqual(mel.midis);
  await page.locator('.au-bar input').first().check();
  await page.locator('#ssSave').click();
  await expect(page.locator('#ssSave')).toHaveText('Saved');
  const h=await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2.aural.hist')));
  expect(h.length).toBe(1);expect(h[0].m).toBe('sing');expect(h[0].pct).toBe(Math.round(100/mel.bars));
  expect(errors).toEqual([]);
});

test('sight-singing: the pulse while singing, and a recorded take played with the model',async({page})=>{
  await open(page,{tab:'sing',set:{pulse:true}});
  await page.locator('#ssRecL').click();
  await page.locator('#ssGo').click();
  await expect(page.locator('#tkBoth')).toBeVisible();
  const l=await log(page),beats=await page.evaluate(()=>{const m=Aural.state.SS.mel;return m.bars*RecallAural.beatsPerBar(m.time)+RecallAural.beatsPerBar(m.time)});
  expect(l.filter(e=>e.kind==='click').length).toBe(beats);
  expect(l.some(e=>e.kind==='rec-start')&&l.some(e=>e.kind==='rec-stop')).toBe(true);
  await clearLog(page);
  await page.locator('#tkBoth').click();
  await expect(page.locator('#tkBoth')).not.toHaveClass(/playing/);
  const l2=await log(page);
  expect(l2.some(e=>e.kind==='take')&&l2.some(e=>e.kind==='piano')).toBe(true);
});

test('practice dictation: exactly 6 playings, the given note filled in, a wrong note marked, saved',async({page})=>{
  const errors=await open(page,{tab:'dict',set:{play:'six'}});
  // the answer sheet: the tap editor, with the sheet's header
  await expect(page.locator('#dsArea .med-score svg')).toBeVisible();
  await expect(page.locator('#dsFacts')).toContainText('6 playings');
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 6 of 6 left');
  for(let i=5;i>=0;i--){
    await page.locator('#dsPlay').click();
    await expect(page.locator('#dsPlayL')).toHaveText(i?`Play · ${i} of 6 left`:'No playings left');
    await expect(page.locator('#dsPlay')).not.toHaveClass(/playing/);
  }
  await expect(page.locator('#dsPlay')).toBeDisabled();
  // each playing: a bar's count-in, then the melody
  const l=await log(page),n=await page.evaluate(()=>Aural.state.DS.mel.degrees.length);
  expect(l.filter(e=>e.kind==='piano').length).toBe(6*n);
  // the given first note is already in the tap editor
  expect(await page.evaluate(()=>RecallMusic.noteCount(Aural.state.DS.ed.fig))).toBe(1);
  // answer with the last note wrong
  await page.evaluate(()=>{const f=RecallMusic.clone(Aural.state.DS.mel.fig),bar=f.staves[0].bars[f.bars-1],e=bar[bar.length-1];e.notes[0].step=e.notes[0].step==='C'?'D':'C';Aural.state.DS.ed.replace(f)});
  await page.locator('#dsCheck').click();
  await expect(page.locator('.au-sum')).toContainText('1 wrong pitch');
  await expect(page.locator('#dsRight > svg')).toBeVisible();
  await expect(page.locator('#dsPlay')).toBeEnabled();      // after checking: listen again freely
  const h=await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2.aural.hist')));
  expect(h[0]).toMatchObject({m:'dict',plays:6,play:'six'});
  expect(h[0].pct).toBeLessThan(100);
  expect(errors).toEqual([]);
});

test('practice dictation: exam mode runs six playings with the HSC pauses, then pens down',async({page})=>{
  await open(page,{tab:'dict',set:{play:'exam'}});
  expect(await page.evaluate(()=>Aural.EXAM)).toEqual({plays:6,pauses:[10,30,60,60,120,120]});
  await expect(page.locator('#dsPlayL')).toHaveText('Start the exam');
  await page.locator('#dsPlay').click();
  await expect(page.locator('#dsStatus')).toContainText(/Exam: (playing|pause)/);
  await expect(page.locator('#dsRef')).toBeDisabled();
  await expect(page.locator('#dsStatus')).toContainText('Pens down',{timeout:20000});
  const l=await log(page);
  // no count-in in the exam; six playings of the melody
  expect(l.filter(e=>e.kind==='click').length).toBe(0);
  expect(l.filter(e=>e.kind==='piano'&&e.t===0).length).toBe(6);
  await expect(page.locator('#dsPlayL')).toHaveText('Exam finished');
  await expect(page.locator('#dsPlay')).toBeDisabled();
  // the exam can be stopped part-way, too
  await page.locator('#dsNew').click();
  await page.locator('#dsPlay').click();
  await expect(page.locator('#dsPlayL')).toHaveText('Stop the exam');
  await page.locator('#dsPlay').click();
  await expect(page.locator('#dsStatus')).toContainText('Exam stopped');
});

test.describe('writing',()=>{
  test.use({serviceWorkers:'block'});
  // write on the page's sheet; returns the strokes and what the reader should make of them
  async function write(page,o){
    await expect(page.locator('.mpad > svg')).toBeVisible();
    const g=await sheetOf(page),P=planOf(await melOf(page)),{strokes}=sheetInk(P,g,o||{});
    return{g,P,strokes,read:readOf(P,g,strokes)};
  }
  test('practice dictation by hand: read and marked straight away',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort()); // the rule-based reader (deterministic)
    const errors=await open(page,{tab:'dict',set:{play:'free',input:'write'}});
    const {P,strokes,read}=await write(page);
    const want=S.mark(P,read).pct;
    await page.evaluate(s=>Aural.state.DS.pad.setStrokes(s),strokes);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsPct')).toHaveText(want+'%');
    await expect(page.locator('#dsConfT')).toHaveCount(0);
    await expect(page.locator('#dsFix2')).toHaveCount(0);
    await expect(page.locator('.frec-cmp figure')).toHaveCount(2);
    await expect(page.locator('#dsMine svg')).toBeVisible();
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2.aural.hist')||'[]').length)).toBe(1);
    expect(await page.evaluate(()=>Aural.takes().length)).toBe(0); // nothing kept on the device
    expect(errors.filter(e=>!/ERR_FAILED/.test(e))).toEqual([]); // the blocked model's requests aside
  });
  test('Flag a misread sends the writing and what was read (no name), once',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort());
    await page.addInitScript(()=>{window.__FLAG_LOG__=[]});
    await open(page,{tab:'lib',set:{play:'free',input:'write'}});
    await page.evaluate(()=>Aural.openLib('humperdinckprelude',true));
    const {strokes}=await write(page);
    const pen=strokes.map(s=>s.map((_,i)=>[i*8,.5]));
    await page.evaluate(([s,m])=>Aural.state.DS.pad.setStrokes(s,m),[strokes,pen]);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsPct')).toBeVisible();
    await page.locator('#dsFlag').click();
    await expect(page.locator('#dsFlag')).toHaveText('Sent. Thank you');
    await expect(page.locator('#dsFlag')).toBeDisabled();
    const sent=await page.evaluate(()=>window.__FLAG_LOG__);
    expect(sent).toHaveLength(1);
    const f=sent[0];
    expect([f.kind,f.reason,f.mode,f.task_type]).toEqual(['marking','misread','aural','dictation']);
    expect(f.expected).toBe('aural humperdinckprelude');
    expect(f.answer).toBe(LIB.items.find(x=>x.id==='humperdinckprelude').blank.music);
    expect(f.images[0].strokes).toEqual(strokes);
    expect(f.images[0].pen).toEqual(pen);
    expect(Object.keys(f).sort()).toEqual(['answer','app_version','device','expected','images','kind','mode','ok','reason','task_type']); // no user id or name
    // Progress no longer has the "Writing for the reader" export
    await page.locator('#autab-prog').click();
    await expect(page.locator('#auExportTakes')).toHaveCount(0);
  });
  test('the bar decoder reads dictation writing (its tables load; the symbol model blocked)',async({page})=>{
    await page.route(/\/js\/music\/model\/(?!bardec\.json)/,r=>r.abort()); // the rule-based reader, with the decoder's tables
    const errors=await open(page,{tab:'lib',set:{play:'free',input:'write'}});
    await page.evaluate(()=>Aural.openLib('beethoven3mov4',true));
    const {P,g,strokes}=await write(page);
    // what the reader + decoder should make of it, worked out here
    const BD=require('../../app/js/music/bardec.js');BD.setModel(require('../../app/js/music/model/bardec.json'));
    const D=S.draw(P,g),hv=S.headValues(strokes,P,D),rest=strokes.filter((_,i)=>!hv.used.has(i)),W=S.write(P);
    const full=(s,b)=>(P.fig.staves[s].bars[b]||[]).reduce((a,e)=>a+M.ticks(e),0);
    const rd=M.readInk(rest,D.L,W,{hint:'a',barTicks:(s,b)=>S.writtenTicks(P,W,s,b),dictation:{full}});
    expect(rd.barDec).toBeTruthy();
    const want=S.mark(P,S.merge(P,D,rd,hv)).pct;
    await page.evaluate(()=>{window.__BD__=0;const d=MusicBarDec.decode;MusicBarDec.decode=function(){window.__BD__++;return d.apply(this,arguments)}});
    await page.evaluate(s=>Aural.state.DS.pad.setStrokes(s),strokes);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsPct')).toHaveText(want+'%');
    expect(await page.evaluate(()=>[MusicBarDec.ready(),window.__BD__])).toEqual([true,1]);
    expect(errors.filter(e=>!/ERR_FAILED/.test(e))).toEqual([]);
  });
  test('the sheet is fixed: exactly its bars, ink outside the bars goes to the nearest one, nothing grows',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort());
    await open(page,{tab:'lib',set:{play:'free',input:'write'}});
    await page.evaluate(()=>Aural.openLib('grieganitra',true));
    await expect(page.locator('.mpad > svg')).toBeVisible();
    const L=await page.evaluate(()=>Aural.state.DS.pad.layout);
    expect(L.systems.flatMap(sy=>sy.bars.map(b=>b.b))).toEqual([...Array(17).keys()]);
    expect(L.systems.some(sy=>sy.extra)).toBe(false);
    // a note written past the right edge of the last system, low under it: kept, and read into the last bar
    const sy=L.systems[L.systems.length-1],top=sy.staves[0].top,x=sy.x1+.6,y=top+2;
    const head=[];for(let a=0;a<9;a++)head.push([x+(a%2?.5:-.5),y-.35+a*.09]);
    await page.evaluate(s=>Aural.state.DS.pad.setStrokes(s),[head,[[x+.5,y],[x+.5,y-3.4]]]);
    expect(await page.evaluate(()=>[Aural.state.DS.pad.layout.systems.length,Aural.state.DS.pad.strokes.length])).toEqual([L.systems.length,2]);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsPct')).toBeVisible();
    const got=await page.evaluate(()=>Aural.state.DS.got);
    const last=got.staves[0].bars[16];
    expect(last.filter(e=>!e.lock).length).toBe(1); // the written note, with the printed ones of the last bar
  });
});

test('excerpts: the same order for everyone, the recording streamed, checked, progress kept',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six'}});
  await expect(page.locator('#dsLibH')).toContainText('Excerpt 1 of 183');
  const first=await page.evaluate(()=>Aural.state.LIB.items[0].id);
  expect(await page.evaluate(()=>Aural.state.DS.mel.entry.id)).toBe(first);
  // the source line is always shown
  await expect(page.locator('#dsLibH .au-src span')).not.toBeEmpty();

  await expect(page.locator('#dsRef')).toBeHidden();
  await page.locator('#dsPlay').click();
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 5 of 6 left');
  const l=await log(page);
  expect(l.filter(e=>e.kind==='audio').map(e=>e.src)).toEqual([`audio/dictation/${first}.mp3`]);
  expect(l.some(e=>e.kind==='piano')).toBe(false);
  // answer it exactly
  await page.evaluate(()=>Aural.state.DS.ed.replace(Aural.state.DS.mel.fig));
  await page.locator('#dsCheck').click();
  await expect(page.locator('#dsPct')).toHaveText('100%');
  await expect(page.locator('.au-src')).not.toContainText('Show where');
  const p=await page.evaluate(id=>JSON.parse(localStorage.getItem('essayRecall2.aural.lib'))[id],first);
  expect(p).toMatchObject({best:100,att:1,done:true});
  await expect(page.locator('.au-done')).toContainText('best 100%');
  // next: the next excerpt not done yet
  await page.locator('#dsNext2').click();
  await expect(page.locator('#dsLibH')).toContainText('Excerpt 2 of 183');
  // progress view
  await page.locator('#autab-prog').click();
  await expect(page.locator('.au-hfacts').first()).toContainText('1/183');
  await expect(page.locator('#auList li')).toHaveCount(183); // 203 less the 20 hidden by tools/aural-audit.cjs
  await expect(page.locator('#auList li.done')).toHaveCount(1);
  await page.locator('[data-f=todo]').click();
  await expect(page.locator('#auList li')).toHaveCount(182);
  await page.locator('[data-f=y11]').click();
  const y11=await page.evaluate(()=>Aural.state.LIB.items.filter(x=>x.year===11).length);
  await expect(page.locator('#auList li')).toHaveCount(y11);
  // open one from the list
  const id=await page.locator('#auList [data-open]').nth(3).getAttribute('data-open');
  await page.locator('#auList [data-open]').nth(3).click();
  await expect(page.locator('#autab-lib')).toHaveAttribute('aria-selected','true');
  expect(await page.evaluate(()=>Aural.state.DS.mel.entry.id)).toBe(id);
  expect(errors).toEqual([]);
});

test('excerpts say when they need the internet; practice keeps working offline',async({page,context})=>{
  await open(page,{tab:'lib'});
  await expect(page.locator('#dsLibH')).toBeVisible();
  await expect(page.locator('#dsOffline')).toBeHidden();
  await context.setOffline(true);
  await expect(page.locator('#dsOffline')).toBeVisible();
  await page.locator('#autab-dict').click();
  await expect(page.locator('#dsOffline')).toBeHidden();
  await page.locator('#dsPlay').click();
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 5 of 6 left');
  await context.setOffline(false);
});

test('a tap answer in progress survives switching tabs; settings are kept',async({page})=>{
  await open(page,{tab:'dict',set:{play:'free'}});
  await page.evaluate(()=>Aural.state.DS.ed.replace(Aural.state.DS.mel.fig));
  const n=await page.evaluate(()=>RecallMusic.noteCount(Aural.state.DS.ed.fig));
  await page.locator('#autab-sing').click();
  await page.locator('#autab-dict').click();
  expect(await page.evaluate(()=>RecallMusic.noteCount(Aural.state.DS.ed.fig))).toBe(n);
  await page.locator('#auSet summary').click();
  await page.locator('[data-set=level] [data-v="4"]').click();
  await expect(page.locator('#auSetSum')).toContainText('Level 4');
  await page.reload();
  await page.evaluate(()=>setView('aural'));
  await expect(page.locator('#auSetSum')).toContainText('Level 4');
});

test('excerpts: a long excerpt gets 8 playings, a short one 6; the answer sheet says so in its header',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six'}});
  await expect(page.locator('#dsSheetT')).toHaveText('Answer sheet');
  await expect(page.locator('.au-given-h')).toHaveCount(0); // no separate "Starting notes" card
  const ids=await page.evaluate(()=>{const it=Aural.state.LIB.items.filter(x=>x.music);const bars=x=>x.music.split('|').length-(x.blank&&x.blank.pickup?1:0);return{long:it.find(x=>bars(x)>=17).id,short:it.find(x=>bars(x)<=8).id}});
  await page.evaluate(id=>Aural.openLib(id),ids.long);
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 8 of 8 left');
  await expect(page.locator('#dsFacts')).toContainText('Long');
  await page.evaluate(id=>Aural.openLib(id),ids.short);
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 6 of 6 left');
  await expect(page.locator('#dsFacts')).toContainText('Short');
  expect(errors).toEqual([]);
});

/* ---------- the answer sheet ---------- */
// noteheads drawn on the sheet: [{x,y}] in staff spaces, and the layout
const heads=page=>page.evaluate(()=>{const L=Aural.state.DS.pad.layout;return{L,h:[...document.querySelectorAll('.mpad > svg text.head')].map(t=>{const m=/translate\(([-\d.]+) ([-\d.]+)\)/.exec(t.getAttribute('transform'));return{x:+m[1],y:+m[2]}})}});
const barOf=(L,x,y)=>{for(const sy of L.systems){if(y<sy.y||y>sy.bottom+1.5)continue;const b=sy.bars.find(z=>x>=z.x0&&x<z.x1);if(b)return{b:b.b,top:sy.staves[0].top}}return null};
test('answer sheet: an upbeat (Anitra’s Dance): bars numbered with the upbeat marked, the given notes printed in their bars',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six',input:'write'}});
  await page.evaluate(()=>Aural.openLib('grieganitra',true));
  await expect(page.locator('.mpad > svg')).toBeVisible();
  // the header: bars + upbeat and the playings; no "Starting notes" card
  await expect(page.locator('#dsFacts')).toContainText('16 bars + upbeat');
  await expect(page.locator('#dsFacts')).toContainText('Medium'); // the upbeat is not counted as a bar
  await expect(page.locator('#dsFacts')).toContainText('6 playings');
  await expect(page.locator('#dsQuiet')).toBeHidden();
  // exactly 17 bars, the upbeat marked, the rest numbered 1-16
  const nums=await page.locator('.mpad > svg text.barno').allTextContents();
  expect(nums).toEqual(['upbeat',...Array.from({length:16},(_,i)=>String(i+1))]);
  const {L,h}=await heads(page);
  expect(L.systems.reduce((a,sy)=>a+sy.bars.length,0)).toBe(17);
  // printed notes: E (upbeat), the A head of bar 1 (stemless), all of bars 9-16 (45 notes in all); bars 2-8 empty
  const per={};for(const p of h){const z=barOf(L,p.x,p.y);if(z)per[z.b]=(per[z.b]||0)+1}
  expect(per[0]).toBe(1);expect(per[1]).toBe(1);
  for(let b=2;b<=8;b++)expect(per[b]||0).toBe(0);
  expect(Object.values(per).reduce((a,n)=>a+n,0)).toBe(45);
  // ample room for the Pencil: at least 14 px a staff space, bars at least 22 staff spaces, no sideways scroll
  const sp=await page.evaluate(()=>Aural.state.DS.sheet.sp);
  expect(sp).toBeGreaterThanOrEqual(14);
  expect(Math.min(...L.systems.flatMap(sy=>sy.bars.map(b=>b.x1-b.x0)))).toBeGreaterThanOrEqual(21.9);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
test('answer sheet: given rhythm (Dvořák 8, bar 11) is printed above the stave, the first note as a head only',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six',input:'write'}});
  await page.evaluate(()=>Aural.openLib('dvorak8mov3',true));
  await expect(page.locator('.mpad > svg')).toBeVisible();
  await expect(page.locator('#dsFacts')).toContainText('21 bars + upbeat');
  await expect(page.locator('#dsFacts')).toContainText('8 playings'); // a long excerpt
  await expect(page.locator('#dsQuiet')).toHaveText('The teacher’s sheet also prints a bass line (not shown yet).');
  const {L,h}=await heads(page);
  const inBar=b=>h.map(p=>({p,z:barOf(L,p.x,p.y)})).filter(o=>o.z&&o.z.b===b);
  // the upbeat: one head, in the stave; bar 11 (index 11): two rhythm notes on a line above the stave; nothing else
  expect(inBar(0).length).toBe(1);
  const r=inBar(11);expect(r.length).toBe(2);
  for(const o of r)expect(o.p.y).toBeLessThan(o.z.top-2);
  expect(h.length).toBe(3);
  // the upbeat's head has no stem: no stem line next to it in the sheet
  const stems=await page.evaluate(()=>{const L=Aural.state.DS.pad.layout,sy=L.systems[0],b=sy.bars[0];return[...document.querySelectorAll('.mpad > svg line')].filter(l=>+l.getAttribute('x1')===+l.getAttribute('x2')&&+l.getAttribute('x1')>b.x0+.5&&+l.getAttribute('x1')<b.x1-.5&&+l.getAttribute('stroke-width')<.13).length});
  expect(stems).toBe(0);
  expect(errors).toEqual([]);
});
test('answer sheet: excerpts that used to give nothing (given 0) show nothing, or only the printed rhythm; no time signature when none is printed',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six',input:'write'}});
  const was0=LIB.items.filter(x=>x.given===0);
  expect(was0.map(x=>x.id)).toEqual(expect.arrayContaining(['beethoven3mov4','dvorakserenadewinds4']));
  await page.evaluate(()=>Aural.openLib('beethoven3mov4',true));
  await expect(page.locator('.mpad > svg')).toBeVisible();
  expect((await heads(page)).h.length).toBe(0);
  await expect(page.locator('.mpad > svg text.barno')).toHaveText(['1','2','3','4','5','6','7','8']);
  // rhythm only: one quaver above the upbeat, and the sheet says the time signature isn't given
  await page.evaluate(()=>Aural.openLib('dvorakserenadewinds4',true));
  await expect(page.locator('#dsFacts')).toContainText('8 bars + upbeat');
  await expect(page.locator('#dsQuiet')).toContainText('Time signature not given.');
  const {L,h}=await heads(page);
  expect(h.length).toBe(1);
  const z=barOf(L,h[0].x,h[0].y);expect(z.b).toBe(0);expect(h[0].y).toBeLessThan(z.top-2);
  expect(await page.locator('.mpad > svg text.timesig').count()).toBe(0);
  expect(errors).toEqual([]);
});
test('tap mode: the given notes are filled in and locked; a printed head gets its value, printed rhythm its pitch',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six',input:'tap'}});
  await page.evaluate(()=>Aural.openLib('grieganitra',true));
  await expect(page.locator('#dsArea .med-score svg')).toBeVisible();
  const fig=()=>page.evaluate(()=>Aural.state.DS.ed.fig);
  let f=await fig();
  // the upbeat's E crotchet: printed in full; bar 1's A: the pitch only (no value yet, not a crotchet placeholder)
  expect(f.staves[0].bars[0]).toEqual([expect.objectContaining({lock:'all',dur:'q',notes:[expect.objectContaining({step:'E',oct:4})]})]);
  expect(f.staves[0].bars[1][0]).toMatchObject({lock:'pitch',nov:true,notes:[{step:'A',oct:4}]});
  expect(f.staves[0].bars[9].every(e=>e.lock==='all')).toBe(true);
  expect(f.staves[0].bars.slice(2,9).every(b=>b.length===0)).toBe(true);
  // a given note can't be deleted or moved: select the upbeat's E, Backspace, arrow up
  const sc=page.locator('#dsArea .med-score');await sc.focus();
  const select=(b,i)=>page.evaluate(([b,i])=>{Aural.state.DS.ed._st.sel={s:0,b,i,n:0};Aural.state.DS.ed.paint()},[b,i]);
  await select(0,0);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp');
  f=await fig();
  expect(f.staves[0].bars[0][0]).toMatchObject({lock:'all',dur:'q',notes:[{step:'E',oct:4,alter:0}]});
  await expect(page.locator('#dsArea .med-status')).toContainText('printed on the sheet');
  // the A head: select it, give it a value (a quaver: key 4); its pitch stays
  await select(1,0);
  await page.keyboard.press('4');
  f=await fig();
  expect(f.staves[0].bars[1][0].nov).toBeUndefined();
  expect(f.staves[0].bars[1][0]).toMatchObject({lock:'pitch',dur:'8',notes:[{step:'A',oct:4}]});
  await page.keyboard.press('ArrowUp'); // the pitch is printed: stays A
  expect((await fig()).staves[0].bars[1][0].notes[0]).toMatchObject({step:'A',oct:4});
  // printed rhythm (Dvořák 8, bar 11): there with its value, waiting for a pitch; the value can't change, the pitch can
  await page.evaluate(()=>Aural.openLib('dvorak8mov3',true));
  await expect(page.locator('#dsArea .med-score svg')).toBeVisible();
  f=await fig();
  const rb=f.staves[0].bars[11];
  expect(rb.filter(e=>e.lock==='rhythm').map(e=>[e.dur,e.dots])).toEqual([['16',1],['32',0]]);
  expect(rb.filter(e=>e.lock==='rhythm').every(e=>e.notes[0].ph)).toBe(true);
  // marking a tapped answer: only what the student enters counts (printed notes never marked)
  await page.evaluate(()=>{const f=RecallMusic.clone(Aural.state.DS.mel.fig);Aural.state.DS.ed.replace(f)});
  await page.locator('#dsCheck').click();
  await expect(page.locator('#dsPct')).toHaveText('100%');
  const n=await page.evaluate(()=>Aural.state.DS.res.n),all=M.noteCount(planOf({src:'lib',id:'dvorak8mov3'}).fig);
  expect(n).toBe(all-0); // dvorak8mov3 prints only a head and rhythm: every note is the student's in pitch or value
  expect(errors).toEqual([]);
});
test('practice dictation (no teacher’s sheet): the first note is given, printed in bar 1',async({page})=>{
  await open(page,{tab:'dict',set:{play:'six',input:'tap'}});
  await expect(page.locator('#dsArea .med-score svg')).toBeVisible();
  const f=await page.evaluate(()=>Aural.state.DS.ed.fig);
  expect(f.staves[0].bars[0].length).toBe(1);expect(f.staves[0].bars[0][0].lock).toBe('all');
  await expect(page.locator('#dsFacts')).toContainText('6 playings');
});
