'use strict';
/* An essay with mixed quote marks (“curly open … straight close") now splits into its real sentences. Progress saved
   under the old split (where those sentences were merged into one) is carried across by word position. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');

const TEXT='Malouf opens with exile and loss as the frame of the whole novel. Indeed, life is “a continual series of beginnings" that keeps growing. Further, “emptiness” feeds the spirit and frees it. Moreover, “useless pebbles” flare up as butterflies in the end. Finally, Ovid returns to a primordial unity with the world.';

test('mixed quotes split into real sentences, and progress saved under the old split is carried across',async({page})=>{
  // old split: 2 sentences (the opening, then everything from "Indeed" merged, as the straight quote never closed).
  // Learnt: the opening; now working on the merged block.
  const lib=[{id:'mq',title:'Mixed quotes',text:TEXT,kind:'essay',updated:1}];
  const state={startG:0,g:1,ti:3,learned:[true],started:true,nS:2};
  await openApp(page,{seed:{lib,'state.mq':state,active:'mq'}});
  const r=await page.evaluate(()=>({n:SENTS.length,starts:SENTS.map(s=>s.text.split(' ')[0]),learned:SENTS.map((_,g)=>!!S.learned[g]),g:S.g,ti:S.ti}));
  expect(r.n).toBe(5);
  expect(r.starts).toEqual(['Malouf','Indeed,','Further,','Moreover,','Finally,']);
  expect(r.learned).toEqual([true,false,false,false,false]); // still just the opening learnt
  expect([r.g,r.ti]).toEqual([1,0]);                         // and now on "Indeed…", from its first step
});

test('a finished mixed-quote essay stays finished after the new split',async({page})=>{
  const lib=[{id:'mq',title:'Mixed quotes',text:TEXT,kind:'essay',updated:1}];
  await openApp(page,{seed:{lib,active:'mq'}});
  // progress saved under the old 2-sentence split, everything learnt (the helper above waits for a task, which a
  // finished essay doesn't have, so the saved state is applied here)
  const r=await page.evaluate(t=>{S={...S,startG:0,g:2,ti:0,learned:[true,true],nS:2};remapSentences(t,'essay');
    return{learned:SENTS.map((_,g)=>!!S.learned[g]),g:S.g,n:SENTS.length}},TEXT);
  expect(r.learned).toEqual([true,true,true,true,true]);
  expect(r.g).toBe(r.n);
});
