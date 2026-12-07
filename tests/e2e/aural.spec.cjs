'use strict';
/* The Aural page: navigation, sight-singing, practice dictation (6 playings, exam timing, tapping and writing), the
   excerpt library (streamed recording, progress) and the progress view. Audio is mocked: js/aural/sound.js logs every
   sound in window.__AURAL_LOG__ and runs sped up; library recordings are logged instead of played. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');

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
  const h=await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2m.aural.hist')));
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
  await expect(page.locator('#dsGiven > svg')).toBeVisible();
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
  const h=await page.evaluate(()=>JSON.parse(localStorage.getItem('essayRecall2m.aural.hist')));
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
  test('practice dictation by hand: the writing is read against the melody and marked',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort()); // the rule-based reader (deterministic)
    await open(page,{tab:'dict',set:{play:'free',input:'write'}});
    await expect(page.locator('.mpad > svg')).toBeVisible();
    const [L,fig]=await page.evaluate(()=>[Aural.state.DS.pad.layout,Aural.state.DS.mel.fig]);
    const strokes=ink(M,fig,L,{seed:5}),want=M.match(fig,M.readInk(strokes,L,fig,{hint:'a'}).fig).pct;
    await page.evaluate(s=>Aural.state.DS.pad.setStrokes(s),strokes);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsPct')).toHaveText(want+'%');
    await expect(page.locator('.frec-cmp figure')).toHaveCount(2);
    expect(await page.locator('.frec-cmp figure').nth(1).locator('circle[stroke]').count()).toBeGreaterThan(0);
  });
  test('a written answer is kept for training by default, with pen timing, and exported from Progress',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort());
    await open(page,{tab:'dict',set:{play:'free',input:'write'}});
    await expect(page.locator('.mpad > svg')).toBeVisible();
    const [L,fig]=await page.evaluate(()=>[Aural.state.DS.pad.layout,Aural.state.DS.mel.fig]);
    const strokes=ink(M,fig,L,{seed:5}),pen=strokes.map(s=>s.map((_,i)=>[i*8,.5]));
    await page.evaluate(([s,m])=>Aural.state.DS.pad.setStrokes(s,m),[strokes,pen]);
    await page.locator('#dsCheck').click();
    // kept straight away; "Don't keep this one" takes it back
    await expect(page.locator('#dsTake')).toContainText('kept on this device');
    expect(await page.evaluate(()=>Aural.takes().length)).toBe(1);
    await page.locator('#dsDropTake').click();
    await expect(page.locator('#dsDropTake')).toHaveText('Not kept');
    expect(await page.evaluate(()=>Aural.takes().length)).toBe(0);
    // again, and this time keep it
    await page.locator('#dsAgain').click();
    await expect(page.locator('.mpad > svg')).toBeVisible();
    await page.evaluate(([s,m])=>Aural.state.DS.pad.setStrokes(s,m),[strokes,pen]);
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsTake')).toContainText('kept on this device');
    // export from Progress: the share sheet isn't there in the test browser, so it downloads
    await page.locator('#autab-prog').click();
    await expect(page.locator('#auExportTakes')).toHaveText('Export 1');
    await page.evaluate(()=>{delete navigator.share;window.confirm=()=>false});
    const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#auExportTakes').click()]);
    expect(dl.suggestedFilename()).toMatch(/^recallhsc-music-takes-\d{8}-\d{4}\.json$/);
    const data=JSON.parse(require('fs').readFileSync(await dl.path(),'utf8'));
    expect(data.format).toBe('recallhsc-music-takes');
    expect(data.takes).toHaveLength(1);
    const t=data.takes[0];
    expect(t.strokes).toEqual(strokes);
    expect(t.pen).toEqual(pen);
    expect(t.figure).toEqual(fig);
    expect(Object.keys(t).sort()).toEqual(['created','figure','layout','pct','pen','read','src','strokes']); // nothing about the device
    expect(t.layout.systems[0].staves.length).toBeGreaterThan(0);
    expect(t.src.practice).toBeDefined();
    expect(await page.evaluate(()=>Aural.takes().length)).toBe(1); // confirm said no: still on the device
  });
  test('keeping writing can be turned off in Progress',async({page})=>{
    await page.route('**/js/music/model/**',r=>r.abort());
    await open(page,{tab:'prog',set:{play:'free',input:'write'}});
    await page.locator('#auKeep [data-k="false"]').click();
    await expect(page.locator('#auKeep [data-k="false"]')).toHaveAttribute('aria-checked','true');
    await page.locator('#autab-dict').click();
    await expect(page.locator('.mpad > svg')).toBeVisible();
    const [L,fig]=await page.evaluate(()=>[Aural.state.DS.pad.layout,Aural.state.DS.mel.fig]);
    await page.evaluate(s=>Aural.state.DS.pad.setStrokes(s),ink(M,fig,L,{seed:5}));
    await page.locator('#dsCheck').click();
    await expect(page.locator('#dsSaveTake')).toBeVisible();
    expect(await page.evaluate(()=>Aural.takes().length)).toBe(0);
  });
});

test('excerpts: the same order for everyone, the recording streamed, checked, progress kept',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six'}});
  await expect(page.locator('#dsLibH')).toContainText('Excerpt 1 of 203');
  const first=await page.evaluate(()=>Aural.state.LIB.items[0].id);
  expect(await page.evaluate(()=>Aural.state.DS.mel.entry.id)).toBe(first);
  // the source is hidden until asked for (or checked)
  await expect(page.locator('#dsShowSrc')).toBeVisible();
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
  const p=await page.evaluate(id=>JSON.parse(localStorage.getItem('essayRecall2m.aural.lib'))[id],first);
  expect(p).toMatchObject({best:100,att:1,done:true});
  await expect(page.locator('.au-done')).toContainText('best 100%');
  // next: the next excerpt not done yet
  await page.locator('#dsNext2').click();
  await expect(page.locator('#dsLibH')).toContainText('Excerpt 2 of 203');
  // progress view
  await page.locator('#autab-prog').click();
  await expect(page.locator('.au-hfacts').first()).toContainText('1/203');
  await expect(page.locator('#auList li')).toHaveCount(203);
  await expect(page.locator('#auList li.done')).toHaveCount(1);
  await page.locator('[data-f=todo]').click();
  await expect(page.locator('#auList li')).toHaveCount(202);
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

test('excerpts: a long excerpt gets 8 playings, a short one 6; the given notes are labelled as the starting notes',async({page})=>{
  const errors=await open(page,{tab:'lib',set:{play:'six'}});
  await expect(page.locator('.au-given-h')).toHaveText('Starting notes');
  const ids=await page.evaluate(()=>{const it=Aural.state.LIB.items.filter(x=>x.music);const bars=x=>x.music.split('|').length;return{long:it.find(x=>bars(x)>=17).id,short:it.find(x=>bars(x)<=8).id}});
  await page.evaluate(id=>Aural.openLib(id),ids.long);
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 8 of 8 left');
  await expect(page.locator('#dsFacts')).toContainText('Long');
  await page.evaluate(id=>Aural.openLib(id),ids.short);
  await expect(page.locator('#dsPlayL')).toHaveText('Play · 6 of 6 left');
  await expect(page.locator('#dsFacts')).toContainText('Short');
  expect(errors).toEqual([]);
});
