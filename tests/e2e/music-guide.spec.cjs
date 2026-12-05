'use strict';
/* The music site's "Music HSC guide" (js/music/guide.js + js/music/guide-docs.json) replaces the English rubric guide.
   It opens without the toolkit password. The main and beta sites (served here straight from git) keep the English guide. */
const {test,expect}=require('@playwright/test');
const {execFileSync}=require('child_process');
const path=require('path');
const fs=require('fs');
const {openApp}=require('../helpers/page.cjs');
const ROOT=path.join(__dirname,'..','..');
const DOCS=JSON.parse(fs.readFileSync(path.join(ROOT,'app','js','music','guide-docs.json'),'utf8')).docs;
test.use({serviceWorkers:'block'}); // the git-served main/beta pages below go through page.route
const ENGLISH=['Common Module','Texts and Human Experiences','Module A','Textual Conversations','Exam tips','Mod C exemplars','Rubric guide'];

async function openGuide(page,doc){
  const errors=await openApp(page,doc?{seed:{settings:{gsec:doc}}}:{});
  // the sidebar is a sheet on narrower screens: open the view the way its tab does
  await page.evaluate(()=>setView('guide'));
  await expect(page.locator('#hgBody .hgdoc')).toBeVisible();
  return errors;
}
const pick=async(page,id)=>{await page.locator(`#gnav [data-g="${id}"]`).click();await expect(page.locator('#hgTitle')).toHaveText(DOCS.find(d=>d.id===id).title)};

test('the music site shows the Music HSC guide, not the English rubric guide',async({page})=>{
  const errors=await openGuide(page);
  await expect(page.locator('.side .nav[data-view="guide"]')).toHaveText('Music HSC guide');
  await expect(page.locator('#gnav')).toHaveAttribute('aria-label','Music HSC guide documents');
  // every document is listed, under its group
  for(const d of DOCS)await expect(page.locator(`#gnav [data-g="${d.id}"]`)).toHaveText(d.title);
  await expect(page.locator('#gnav .gnh').first()).toHaveText(DOCS[0].group);
  const text=await page.locator('#viewGuide').innerText();
  for(const t of ENGLISH)expect(text,`no "${t}" on the music guide`).not.toContain(t);
  // the Ctrl K list names the music guide and its documents, never the English modules
  const nav=await page.evaluate(()=>GNAV.map(x=>x[1]));
  expect(nav).toEqual(DOCS.map(d=>d.title));
  expect(errors).toEqual([]);
});

test('it opens without the toolkit password, and every document shows its source',async({page})=>{
  await openGuide(page);
  await expect(page.locator('#tkForm')).toHaveCount(0);
  for(const d of DOCS){
    await pick(page,d.id);
    await expect(page.locator('#tkForm')).toHaveCount(0);
    await expect(page.locator('.hgsrc')).toContainText(d.source);
    expect((await page.locator('.hgbody').innerText()).length).toBeGreaterThan(200);
  }
  // the student essays and the Sculthorpe notes read straight away
  await pick(page,'essays');
  await expect(page.locator('.hgbody')).toContainText('Kats-Chernin');
  await pick(page,'sqtechniques');
  await expect(page.locator('.hgbody')).toContainText('seagull');
});

test('the Markdown is rendered: headings, lists, tables and emphasis, with no stray markers',async({page})=>{
  await openGuide(page,'workbook');
  const body=page.locator('.hgbody');
  await expect(body.locator('h3').first()).toBeVisible();
  await expect(body.locator('table th').first()).toHaveText('Concept');
  // the student's workbook keeps its "My example" column (for writing in), and its terms in bold
  await expect(body.locator('table').first().locator('th').nth(3)).toHaveText('My example');
  await expect(body.locator('table').first().locator('tbody tr').first().locator('td strong')).toHaveText('Duration');
  await pick(page,'marking');
  await expect(body.locator('table th').nth(1)).toHaveText('Marks');
  await expect(body.locator('table td').nth(1)).toHaveText('17–20');
  await expect(page.locator('.hgnote')).toContainText('2028');
  await pick(page,'essays');
  await expect(body.locator('ul li').first()).toBeVisible();
  await expect(body.locator('strong').first()).toBeVisible();
  for(const d of DOCS){
    await pick(page,d.id);
    const t=await body.innerText();
    expect(t,`no raw table pipes or bold markers in ${d.id}`).not.toMatch(/\*\*|^\s*\|.*\|\s*$/m);
  }
  // the renderer escapes HTML in the text
  const html=await page.evaluate(()=>MusicGuide.render('<img src=x onerror=alert(1)> **b** *i* [a](javascript:alert(1))','t').html);
  expect(html).not.toContain('<img');expect(html).not.toContain('href="javascript');
  expect(html).toContain('<strong>b</strong>');expect(html).toContain('<em>i</em>');
});

test('each document has contents (a sheet on iPad), and search covers the whole guide',async({page})=>{
  await page.setViewportSize({width:1024,height:768}); // iPad landscape
  await openGuide(page,'workbook');
  await expect(page.locator('.hgside')).toBeHidden();
  await page.locator('#hgTocBtn').click();
  const sheet=page.locator('#hgSheet');
  await expect(sheet).toBeVisible();
  const first=sheet.locator('.hgtoc a').first();
  const target=await first.getAttribute('data-jump');
  await first.click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#'+target)).toBeInViewport();
  // wide screens: a contents column instead
  await page.setViewportSize({width:1440,height:900});
  await expect(page.locator('.hgside')).toBeVisible();
  await expect(page.locator('#hgTocBtn')).toBeHidden();
  // search across documents, then jump to a hit
  await page.locator('#hgQ').fill('seagull');
  await expect(page.locator('.hgcount')).toContainText('match');
  const hits=page.locator('.hghits button');
  const from=new Set(await hits.locator('small').allInnerTexts().then(a=>a.map(s=>s.split(' · ')[0])));
  expect(from.size).toBeGreaterThan(1);
  await expect(hits.first().locator('mark').first()).toHaveText(/seagull/i);
  await hits.first().click();
  await expect(page.locator('#hgQ')).toHaveValue('');
  await expect(page.locator('.hgflash')).toBeInViewport();
  await page.locator('#hgQ').fill('zzqxnothing');
  await expect(page.locator('.hgnone')).toBeVisible();
});

test('reads well in dark mode too',async({page})=>{
  await page.emulateMedia({colorScheme:'dark'});
  await openGuide(page,'concepts');
  const [fg,bg]=await page.evaluate(()=>{
    const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
    return [lum(getComputedStyle(document.querySelector('.hgbody p')).color),lum(getComputedStyle(document.body).backgroundColor)];
  });
  expect((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)).toBeGreaterThan(7);
});

test('privacy and copyright: no student numbers, no commercial articles',async({request})=>{
  const raw=await (await request.get('js/music/guide-docs.json')).text();
  const text=JSON.parse(raw).docs.map(d=>d.md).join(' ');
  expect(text).not.toMatch(/Student Number|Centre Number|Candidate Number|NESA number/i);
  // phrases from the two commercial articles (their names may appear in the workbook's own source list)
  for(const t of ['Is MasterClass right for me','Ways to Create Tension and Release','not the same as everyday tension','Matt E'])expect(text).not.toContain(t);
  const essays=DOCS.find(d=>d.id==='essays');
  expect(essays.source).toContain('names and student numbers removed');
});

/* ---------- the main and beta sites keep the English rubric guide (their files straight from git) ---------- */
const hasRef=ref=>{try{execFileSync('git',['rev-parse','--verify','--quiet',ref],{cwd:ROOT,stdio:'ignore'});return true}catch(_){return false}};
const TYPES={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json',woff2:'font/woff2',ico:'image/x-icon',txt:'text/plain'};
for(const branch of ['main','beta']){
  const ref='origin/'+branch;
  test(`the ${branch} site still has the English rubric guide`,async({page})=>{
    test.skip(!hasRef(ref),`${ref} is not fetched`);
    const files=new Map();
    await page.route(`**/recallhsc/__${branch}/**`,route=>{
      let p=new URL(route.request().url()).pathname.split(`/__${branch}/`)[1]||'index.html';
      if(p.endsWith('/'))p+='index.html';
      try{
        if(!files.has(p))files.set(p,execFileSync('git',['show',`${ref}:app/${p}`],{cwd:ROOT,maxBuffer:64<<20}));
        route.fulfill({body:files.get(p),contentType:TYPES[p.split('.').pop()]||'application/octet-stream'});
      }catch(_){route.fulfill({status:404,body:''})}
    });
    await page.addInitScript(()=>{try{localStorage.setItem('essayRecall2m.seen','1')}catch(_){}});
    await page.goto(`__${branch}/`);
    await page.waitForFunction(()=>typeof setView==='function'&&typeof renderGuide==='function');
    await expect(page.locator('[data-view="guide"]').first()).toHaveText('Rubric guide');
    await page.evaluate(()=>{SET.gsec='common';setView('guide')});
    await expect(page.locator('#gnav')).toContainText('Common Module');
    await expect(page.locator('#gnav')).toContainText('Module A');
    await expect(page.locator('#gmain')).toContainText('Texts and Human Experiences');
    expect(await page.locator('body').innerText()).not.toContain('Music HSC guide');
  });
}
