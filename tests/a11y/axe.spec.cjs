/* Automated accessibility checks (axe-core, WCAG 2.0/2.1/2.2 A + AA rules) on representative screens.
   Fails on serious or critical violations. Passing does not mean full WCAG conformance. */
'use strict';
const {test,expect}=require('@playwright/test');
const path=require('path');
const {openApp,answer}=require('../helpers/page.cjs');
const AXE=path.join(require.resolve('axe-core'),'..','axe.min.js');
async function scan(page,label,include){
  // measure final colours: finish fade-ins / theme cross-fades before scanning
  await page.addStyleTag({content:'*,*::before,*::after{transition:none!important;animation:none!important}'});
  await page.evaluate(()=>{for(const a of document.getAnimations()){try{a.finish()}catch(_){}}}); // script-run (Web Animations) fade-ins too
  await page.waitForTimeout(150);
  await page.addScriptTag({path:AXE});
  const res=await page.evaluate(async inc=>{
    // .nextc is the deliberately faint "coming next" preview (a design choice; hidden from screen readers, stronger in high contrast)
    const r=await axe.run(inc?{include:[inc],exclude:['.nextc']}:{exclude:['.nextc']},{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
    return r.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,nodes:v.nodes.slice(0,4).map(n=>n.target.join(' '))}));
  },include||null);
  const bad=res.filter(v=>v.impact==='serious'||v.impact==='critical');
  if(res.length)console.log(`[a11y] ${label}:`,res.map(v=>`${v.impact} ${v.id} (${v.nodes.length})`).join('; '));
  expect(bad,`${label}: ${JSON.stringify(bad,null,1)}`).toEqual([]);
}
test('main study screen',async({page})=>{await openApp(page);await scan(page,'main')});
test('marking feedback after a miss',async({page})=>{await openApp(page);await answer(page,()=>'wrong words entirely');await scan(page,'feedback')});
test('settings window',async({page})=>{await openApp(page);await page.evaluate(()=>openSettings());await scan(page,'settings','#setModal')});
test('upload window',async({page})=>{await openApp(page);await page.evaluate(()=>openUpload());await scan(page,'upload','#upModal')});
test('essay library',async({page})=>{await openApp(page);await page.evaluate(()=>openEssay());await scan(page,'library','#essayModal')});
test('start menu',async({page})=>{await openApp(page);await page.evaluate(()=>openModal());await scan(page,'start','#modal')});
test('start menu: the sentence cylinder',async({page})=>{await openApp(page);await page.evaluate(()=>openModal());await page.locator('#bPickSent').click();await scan(page,'cylinder','#modal')});
test('rubric guide',async({page})=>{await openApp(page);await page.evaluate(()=>setView('guide'));await scan(page,'guide')});
test('game mode',async({page})=>{await openApp(page,{seed:{settings:{gamify:true}}});await scan(page,'game mode')});
test('high contrast',async({page})=>{await openApp(page,{seed:{settings:{hc:true}}});await scan(page,'high contrast')});
test('phone: tap-to-pick',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,bypassCSP:true});const page=await ctx.newPage();
  await openApp(page,{seed:{settings:{choice:true}}});await scan(page,'phone tap-to-pick');await ctx.close();
});
test('phone: game mode console',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,bypassCSP:true});const page=await ctx.newPage();
  await openApp(page,{seed:{settings:{choice:true,gamify:true}}});await scan(page,'phone game mode');await ctx.close();
});
test('music: imported figure, the result after Check (marking, not-checked note)',async({page})=>{
  // a figure imported from the synthetic test score (built here in Node with the vendored Verovio)
  const fs=require('fs'),M=require('../../app/js/music/figure.js');require('../../app/js/music/render.js');require('../../app/js/music/score.js');
  const V=require('../helpers/vrv.cjs');const mei=await V.toMEI(M.readFile(fs.readFileSync(path.join(__dirname,'..','fixtures','modern-synthetic.musicxml'))).text);
  const fig=M.normalise(Object.assign(M.extract(mei),{id:'fx1',src:{fmt:'mei',data:mei}}));
  await openApp(page,{music:true,seed:{lib:[{id:'m2',title:'Modern',text:'The texture thins (Fig. 1) [[fig:fx1]] at the end.',kind:'essay',updated:1}],figs:{fx1:fig},active:'m2','state.m2':{startG:0,g:1,ti:0,learned:[],started:true}},raw:{figMode:'"tap"'}});
  await page.locator('#frecCheck').click();
  await expect(page.locator('.frec-nc')).toBeVisible();
  await expect(page.locator('#frecRight .definition-scale')).toBeVisible({timeout:30000});
  await scan(page,'music result','#card');
});
test('aural: the answer sheet, then the marked answer',async({page})=>{
  await page.route('**/js/music/model/**',r=>r.abort());
  await page.addInitScript(()=>{window.__AURAL_MOCK__={speed:400,audioMs:600}});
  await openApp(page,{music:true,raw:{'aural.set':JSON.stringify({input:'write',play:'six'}),'aural.tab':JSON.stringify('lib')}});
  await page.evaluate(()=>setView('aural'));
  await page.waitForFunction(()=>window.Aural&&Aural.state.LIB);
  await page.evaluate(()=>Aural.openLib('dvorak8mov3',true));
  await expect(page.locator('.mpad > svg')).toBeVisible();
  await scan(page,'aural sheet','#au-dict');
  await page.evaluate(()=>Aural.state.DS.pad.setStrokes([[[30,8],[30.5,8.5],[30,9]],[[31,8],[31,5]]]));
  await page.locator('#dsCheck').click();
  await expect(page.locator('#dsPct')).toBeVisible();
  await scan(page,'aural marked','#au-dict');
});
