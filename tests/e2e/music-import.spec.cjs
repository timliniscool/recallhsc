'use strict';
/* Complex figures: import a MusicXML score (synthetic, written for the tests: tuplets, a glissando, a harmonic, a
   quarter-tone sharp, a grace note, a time-signature change, two parts), choose an excerpt, engrave it with Verovio,
   recall it by tapping and in self-check mode, and tick off the self-marked extras. */
const {test,expect}=require('@playwright/test');
test.describe.configure({timeout:180000}); // Verovio engraving is slow on a loaded machine
const path=require('path'),fs=require('fs'),zlib=require('zlib');
const {openApp}=require('../helpers/page.cjs');
const FIX=path.join(__dirname,'..','fixtures','modern-synthetic.musicxml');

const ESSAY='The cello slides up while the violin flickers (Fig. 1) [[fig:fx1]] and the texture thins.';
const seed=g=>({lib:[{id:'m2',title:'Modern essay',text:ESSAY,kind:'essay',updated:1}],figs:{},active:'m2','state.m2':{startG:0,g,ti:0,learned:[],started:true}});

async function importFixture(page,file){
  await page.evaluate(()=>MusicApp.openFigure('fx1',{num:1,isNew:true}));
  await expect(page.locator('#figModal')).toBeVisible();
  await expect(page.locator('#figHelp')).toContainText('MuseScore');
  await page.locator('#figXml').setInputFiles(file||FIX);
  await expect(page.locator('#mxModal')).toBeVisible();
  await expect(page.locator('#mxStatus')).toContainText('3 bars',{timeout:120000});
  await page.locator('#mxTo').fill('3');
  await expect(page.locator('#mxOk')).toBeEnabled({timeout:90000});
  await expect(page.locator('#mxPrev svg .definition-scale')).toHaveCount(1);
  await expect(page.locator('#mxSum')).toContainText('Glissando');
  await page.locator('#mxOk').click();
  await expect(page.locator('#figModal .fimp')).toBeVisible();
  await expect(page.locator('#fimpScore svg .definition-scale')).toHaveCount(1,{timeout:90000});
  await page.locator('#figDone').click();
}

test('import → excerpt → engraved with Verovio → stored with its source and extras',async({page})=>{
  const errors=await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  await importFixture(page);
  const f=await page.evaluate(()=>MusicApp.getFig('fx1'));
  expect(f.src.fmt).toBe('mei');
  expect(f.staves.map(s=>s.name)).toEqual(['Violin','Cello']);
  expect(f.times).toEqual([[4,4],[5,8],[4,4]]);
  expect(f.loose).toBe(true);
  const kinds=f.extras.map(x=>x.k);
  for(const k of ['tuplet','micro','grace','gliss','head','artic','time','text'])expect(kinds).toContain(k);
  // stored figures render again from storage after a reload (from the SVG cache: no engraver needed)
  await page.reload();await page.waitForFunction(()=>typeof task!=='undefined'&&task);
  await page.evaluate(()=>MusicApp.viewFigure('fx1'));
  await expect(page.locator('#figViewS svg .definition-scale')).toHaveCount(1,{timeout:90000});
  expect(errors).toEqual([]);
});

test('a compressed .mxl file imports the same way',async({page})=>{
  // build a minimal .mxl (zip: container.xml + the score, deflated) from the fixture
  const xml=fs.readFileSync(FIX),container=Buffer.from('<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>');
  const out=path.join(require('os').tmpdir(),'recallhsc-test-'+process.pid+'.mxl');fs.writeFileSync(out,zip([['META-INF/container.xml',container],['score.musicxml',xml]]));
  await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  await importFixture(page,out);
  expect(await page.evaluate(()=>MusicApp.getFig('fx1').extras.length)).toBeGreaterThan(5);
});

test('recall by tapping: notes auto-marked, extras self-marked and counted',async({page})=>{
  const errors=await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  await importFixture(page);
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});
  await expect(page.locator('#chip')).toHaveText('Fig. 1');
  await expect(page.locator('.med-score svg')).toBeVisible();
  // the given staves: two staves, three bars, the 5/8 bar shown
  expect(await page.evaluate(()=>[MusicApp._R().ed.fig.staves.length,MusicApp._R().ed.fig.bars])).toEqual([2,3]);
  // tap in the right notes (plain values for the tuplets), then check
  await page.evaluate(()=>{const R=MusicApp._R(),g=JSON.parse(JSON.stringify(R.fig));g.staves.forEach(s=>s.bars.forEach(b=>b.forEach(e=>{delete e.tup;delete e.id;if(e.notes)e.notes.forEach(n=>delete n.mt)})));R.ed.replace(g)});
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-x li')).toHaveCount(await page.evaluate(()=>MusicApp.getFig('fx1').extras.length));
  await expect(page.locator('#frecRight svg .definition-scale')).toHaveCount(1,{timeout:90000});
  const n=await page.evaluate(()=>MusicApp._R().result.n),x=await page.locator('.frec-x li').count();
  // nothing ticked yet: the extras count as not written
  await expect(page.locator('#frecPct')).toHaveText(Math.round(100*n/(n+x))+'%');
  const boxes=page.locator('.frec-x input');
  for(let i=0;i<x;i++)await boxes.nth(i).check();
  await expect(page.locator('#frecPct')).toHaveText('100%');
  await expect(page.locator('#frecSelfSum')).toHaveText(`Self-marked: ${x} of ${x}`);
  await page.locator('#frecDone').click();
  await expect(page.locator('#bCont')).toBeVisible();
  expect(await page.evaluate(()=>S.stats.figPass)).toBe(1);
  expect(errors).toEqual([]);
});

test('a wrong note is coloured in the Verovio engraving',async({page})=>{
  await openApp(page,{seed:seed(0),raw:{figMode:'"tap"'}});
  await importFixture(page);
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});
  await page.evaluate(()=>{const R=MusicApp._R(),g=JSON.parse(JSON.stringify(R.fig));g.staves.forEach(s=>s.bars.forEach(b=>b.forEach(e=>{delete e.tup;delete e.id})));g.staves[1].bars[2][0].notes[0].step='B';R.ed.replace(g)});
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecRight svg .definition-scale')).toHaveCount(1,{timeout:90000});
  const id=await page.evaluate(()=>MusicApp._R().fig.staves[1].bars[2][0].id);
  const col=await page.evaluate(i=>getComputedStyle(document.querySelector(`#frecRight [id="${i}"]`)).color,id);
  expect(col).toBe('rgb(217, 119, 6)'); // wrong pitch
  await expect(page.locator('.frec-sum')).toContainText('1 wrong pitch');
});

test('self-check mode: reveal, tick bars and extras',async({page})=>{
  await openApp(page,{seed:seed(0),raw:{figMode:'"self"'}});
  await importFixture(page);
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});
  await page.locator('#frecCheck').click();
  await expect(page.locator('#frecRight svg .definition-scale')).toHaveCount(1,{timeout:90000});
  const total=await page.locator('.frec-x li').count();
  expect(total).toBe(3+await page.evaluate(()=>MusicApp.getFig('fx1').extras.length));
  await page.locator('.frec-x input').first().check();
  await expect(page.locator('#frecPct')).toHaveText(Math.round(100/total)+'%');
  await page.locator('#frecDone').click();
  await expect(page.locator('#bRetry')).toBeVisible();
});

test('the writing pad matches the figure: two staves, three bars, the time change given',async({page})=>{
  await openApp(page,{seed:seed(0),raw:{figMode:'"write"'}});
  await importFixture(page);
  await page.evaluate(()=>{S.g=1;S.ti=0;loadTask()});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>{const L=MusicApp._R().pad.layout;return{staves:L.systems[0].staves.length,bars:L.systems.reduce((a,s)=>a+s.bars.length,0)}});
  expect(L).toEqual({staves:2,bars:3});
  // the 5/8 is drawn after the first barline
  expect(await page.locator('.mpad svg text').allTextContents()).toEqual(expect.arrayContaining(['5','8']));
});

// a tiny zip writer (deflate), only for building the test .mxl
function zip(entries){
  const crcT=new Int32Array(256).map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c});
  const crc=b=>{let c=-1;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return(c^-1)>>>0};
  const parts=[],cd=[];let off=0;
  for(const [name,data] of entries){
    const nm=Buffer.from(name),comp=zlib.deflateRawSync(data),h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(crc(data),14);h.writeUInt32LE(comp.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(nm.length,26);
    parts.push(h,nm,comp);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(crc(data),16);c.writeUInt32LE(comp.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(nm.length,28);c.writeUInt32LE(off,42);
    cd.push(c,nm);off+=30+nm.length+comp.length;
  }
  const cdb=Buffer.concat(cd),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cdb.length,12);e.writeUInt32LE(off,16);
  return Buffer.concat([...parts,cdb,e]);
}

test('the engraver works offline after its first use (service worker cache)',async({page,context})=>{
  await openApp(page,{seed:seed(0)});
  await page.waitForFunction(()=>navigator.serviceWorker&&navigator.serviceWorker.controller,null,{timeout:20000}).catch(()=>{});
  if(!await page.evaluate(()=>!!navigator.serviceWorker.controller)){await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller)}
  expect(await page.evaluate(()=>MusicVrv.ready())).toMatch(/^6\.4\.1/);
  expect(await page.evaluate(async()=>(await (await caches.open('recallhsc-verovio-6.4.1')).keys()).length)).toBeGreaterThan(0);
  await context.setOffline(true);
  await page.reload();await page.waitForFunction(()=>typeof MusicVrv!=='undefined');
  // a tapped figure, never engraved before, engraves offline
  const svg=await page.evaluate(()=>MusicVrv.svg(RecallMusic.toMEI(RecallMusic.normalise({time:[2,4],bars:1,staves:[{bars:[[{dur:'q',notes:[{step:'A',oct:4}]},{dur:'q',notes:[{step:'B',oct:4}]}]]}]})),{width:600}));
  expect(svg).toContain('definition-scale');
  await context.setOffline(false);
});
