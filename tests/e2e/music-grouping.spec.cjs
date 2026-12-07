'use strict';
/* The learned stroke grouping (js/music/model/grouping.json): loaded with the symbol model on the first Check and timed
   in the browser; if grouping.json can't be fetched the rules group the strokes and reading still works. Synthetic music. */
const {test,expect}=require('@playwright/test');
const {openMusic:openApp}=require('../helpers/page.cjs');
const M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/match.js');require('../../app/js/music/recog.js');
const {ink}=require('../helpers/ink.cjs');

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const FIGS={fa1:{id:'fa1',key:0,time:[3,4],bars:1,staves:[{name:'Viola',clef:'alto',bars:[[{dur:'q',dots:0,notes:[n('C',4)]},{dur:'q',dots:0,notes:[n('D',4)]},{dur:'q',dots:0,notes:[n('E',4)]}]]}]}};
const ESSAY='The viola rises by step (Fig. 1) [[fig:fa1]] and the mood lifts.';
const seed=()=>({lib:[{id:'m1',title:'Music essay',text:ESSAY,kind:'essay',updated:1}],figs:FIGS,active:'m1','state.m1':{startG:0,g:1,ti:0,learned:[],started:true}});

test('the learned grouping loads with the model and is timed in the browser',async({page})=>{
  const errors=await openApp(page,{seed:seed(),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fa1);
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,fig,L,{seed:2}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('3/3 right');
  const last=await page.evaluate(()=>[MusicSymNet.status(),MusicSymNet.grouping(),MusicSymNet.last]);
  expect(last[0]).toBe('ready');expect(last[1]).toBe(true);expect(last[2].grouping).toBe(true);
  // time the grouping alone on a denser figure: two staves, two bars, 16ths, a chord, accidentals, dynamics
  const ev=(dur,notes,x={})=>Object.assign(notes?{dur,dots:0,notes}:{dur,dots:0,rest:true},x);
  const big=M.normalise({key:-3,time:[4,4],bars:2,staves:[
    {name:'Violin',clef:'treble',bars:[[ev('q',[n('E',5,-1)],{dyn:'mf'}),ev('8',[n('D',5)]),ev('8',[n('C',5)]),ev('16',[n('B',4,0)]),ev('16',[n('C',5)]),ev('16',[n('D',5)]),ev('16',[n('E',5,-1)]),ev('q',[n('F',5)])],[ev('h',[n('G',5)]),ev('8',[n('F',5)]),ev('8',[n('E',5,-1)]),ev('q',[n('D',5)])]]},
    {name:'Cello',clef:'bass',bars:[[ev('h',[n('C',3),n('G',3)]),ev('q',null),ev('q',[n('B',2,0)])],[ev('16',[n('D',3)]),ev('16',[n('E',3,-1)]),ev('16',[n('F',3)]),ev('16',[n('G',3)]),ev('q',[n('A',3,-1)],{dyn:'p'}),ev('h',[n('C',3)])]]}]});
  const BL=M.padLayout(big).L,bs=ink(M,big,BL,{seed:4}),tops=BL.systems.flatMap(sy=>sy.staves.map(st=>st.top));
  const ms=await page.evaluate(({s,tops})=>{const out=[];for(let i=0;i<8;i++){const t=performance.now();MusicSymNet._.groupStrokes(s,undefined,tops);out.push(+(performance.now()-t).toFixed(2))}return out},{s:bs,tops});
  console.log('learned grouping in the browser: '+ms.join(', ')+' ms for '+bs.length+' strokes (two staves, two bars)');
  expect(Math.min(...ms)).toBeLessThan(200);
  expect(errors).toEqual([]);
});

test.describe('without grouping.json',()=>{
test.use({serviceWorkers:'block'}); // so the route below sees the request
test('the rules group the strokes and the writing is still read',async({page})=>{
  await page.route('**/js/music/model/grouping.json',r=>r.abort());
  const errors=await openApp(page,{seed:seed(),raw:{figMode:'"write"'}});
  await expect(page.locator('.mpad > svg')).toBeVisible();
  const L=await page.evaluate(()=>MusicApp._R().pad.layout),fig=M.normalise(FIGS.fa1);
  await page.evaluate(s=>MusicApp._R().pad.setStrokes(s),ink(M,fig,L,{seed:2}));
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-sum')).toContainText('3/3 right');
  const st=await page.evaluate(()=>[MusicSymNet.status(),MusicSymNet.grouping(),MusicSymNet.last.model,MusicSymNet.last.grouping]);
  expect(st).toEqual(['ready',false,true,false]);
  expect(errors.filter(e=>!/grouping\.json|Failed to load resource/.test(e))).toEqual([]);
});
});
