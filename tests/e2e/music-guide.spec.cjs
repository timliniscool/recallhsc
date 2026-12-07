'use strict';
/* The music site's "Music HSC guide" (js/music/guide.js + js/music/guide-docs.json) replaces the English rubric guide.
   A landing page of documents (title + one line), one reading column per document with a Contents sheet, one search
   field. It opens without the toolkit password. The main and beta sites (served here from git) keep the English guide. */
const {test,expect}=require('@playwright/test');
const {execFileSync}=require('child_process');
const path=require('path');
const fs=require('fs');
const {openApp}=require('../helpers/page.cjs');
const ROOT=path.join(__dirname,'..','..');
const DOCS=JSON.parse(fs.readFileSync(path.join(ROOT,'app','js','music','guide-docs.json'),'utf8')).docs;
test.use({serviceWorkers:'block'}); // the git-served main/beta pages below go through page.route
const ENGLISH=['Common Module','Texts and Human Experiences','Module A','Textual Conversations','Exam tips','Mod C exemplars','Rubric guide'];
const IPAD={width:820,height:1180};

async function openGuide(page,doc){
  const errors=await openApp(page,{seed:{settings:{gsec:doc||'home'}}});
  // the sidebar is a sheet on narrower screens: open the view the way its tab does
  await page.evaluate(()=>setView('guide'));
  await expect(page.locator(doc?'#hgBody .hgdoc':'#hgBody .hgrows').first()).toBeVisible();
  return errors;
}
const open=async(page,id)=>{await page.locator(`.hgrows [data-go="${id}"]`).click();await expect(page.locator('#hgTitle')).toHaveText(DOCS.find(d=>d.id===id).title)};
const home=async page=>{await page.locator('.hgback').click();await expect(page.locator('.hgrows').first()).toBeVisible()};
// raw Markdown left in the visible text (code panels are monospace on purpose and are skipped)
const rawMarkdown=page=>page.evaluate(()=>{
  const c=document.querySelector('.hgbody').cloneNode(true);c.querySelectorAll('pre').forEach(e=>e.remove());
  document.body.appendChild(c);const t=c.innerText;c.remove();
  return t.split('\n').filter(l=>/\*\*|(^|\s)#{1,6}\s|^\s*\||\|\s*$|\\[*_#\[\]`]|<\/?[a-z][a-z0-9]*[\s>/]|```||�/.test(l));
});

test('the music site shows the Music HSC guide: a landing page of documents, not the English rubric guide',async({page})=>{
  await page.setViewportSize(IPAD);
  const errors=await openGuide(page);
  await expect(page.locator('.side .nav[data-view="guide"]')).toHaveText('Music HSC guide');
  await expect(page.locator('#hgTitle')).toHaveText('Music HSC guide');
  await expect(page.locator('#gnav')).toBeHidden(); // no strip of tabs: the rows are the navigation
  const rows=page.locator('.hgrows li');
  await expect(rows).toHaveCount(DOCS.length);
  expect(DOCS.length).toBeLessThanOrEqual(16);
  // grouped: the Top Tier guide first, the score analyses next, the 2025 NSBHS student essays last
  const heads=await page.locator('.hggh').allInnerTexts();
  expect(heads.map(h=>h.toLowerCase())).toEqual(['top tier guide','score analysis','notes and guides','2025 nsbhs student essays']);
  await expect(rows.first().locator('b')).toHaveText('Top Tier guide to Music 2');
  await expect(rows.last().locator('b')).toHaveText('2025 student essays and notes');
  for(const [i,d] of DOCS.entries()){
    await expect(rows.nth(i).locator('b')).toHaveText(d.title);
    await expect(rows.nth(i).locator('span')).toHaveText(d.line);
  }
  await expect(page.locator('.hgsearch')).toHaveCount(1);
  const text=await page.locator('#viewGuide').innerText();
  for(const t of ENGLISH)expect(text,`no "${t}" on the music guide`).not.toContain(t);
  expect(await page.evaluate(()=>GNAV.map(x=>x[1]))).toEqual(DOCS.map(d=>d.title)); // Ctrl K lists the same documents
  expect(errors).toEqual([]);
});

for(const scheme of ['light','dark']){
  test(`every document opens on an iPad (${scheme}) with no raw Markdown, no sideways page scroll and no console errors`,async({page})=>{
    await page.setViewportSize(IPAD);await page.emulateMedia({colorScheme:scheme});
    const errors=await openGuide(page);
    for(const d of DOCS){
      await open(page,d.id);
      await expect(page.locator('#tkForm')).toHaveCount(0); // no toolkit password
      expect(await rawMarkdown(page),`raw Markdown in ${d.id}`).toEqual([]);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${d.id} fits the width`).toBe(true);
      expect((await page.locator('.hgbody').innerText()).length).toBeGreaterThan(1000);
      // one small source line, at the end
      await expect(page.locator('.hgfoot .hgsrc')).toContainText(d.source);
      await expect(page.locator('.hgdoc .hgsrc')).toHaveCount(1);
      await home(page);
    }
    expect(errors).toEqual([]);
  });
}

test('structure: Sculthorpe and NESA are one entry each with sections; tables, cards and code panels render',async({page})=>{
  await page.setViewportSize(IPAD);
  await openGuide(page,'sculthorpe');
  const body=page.locator('.hgbody');
  await expect(body.locator('h2')).toHaveText(['About Sculthorpe','Genesis of the work','Movement 1: Loneliness','Movement 5: Freedom','Characteristic techniques of Sculthorpe']);
  await home(page);await open(page,'nesa');
  await expect(body.locator('h2')).toHaveText(['Marking guidelines: submitted musicology essay','Sample examination: Aural Skills, with sample answers']);
  await expect(body.locator('table th').nth(1)).toHaveText('Marks');
  await expect(body.locator('table td').nth(1)).toHaveText('17–20');
  await expect(page.locator('.hgsrc')).toContainText('2028');
  // the workbook keeps its "My example" column; on an iPad in portrait its tables are stacked cards
  await home(page);await open(page,'workbook');
  const t=body.locator('.hgtable.cards').first();
  await expect(t.locator('thead th').nth(3)).toHaveText('My example');
  await expect(t.locator('thead')).toBeHidden();
  await expect(t.locator('tbody td').nth(3)).toHaveAttribute('data-label','My example');
  await expect(t.locator('tbody tr').first().locator('td strong')).toHaveText('Duration');
  expect(await t.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  // the exemplar figures are monospace panels that scroll sideways inside themselves on a phone
  await page.setViewportSize({width:375,height:812});
  await home(page);await open(page,'exemplars');
  const pre=body.locator('pre.hgcode').first();
  await expect(pre).toContainText('Treble clef; 3/4; mf');
  expect(await pre.evaluate(e=>getComputedStyle(e).fontFamily)).toMatch(/mono|Menlo|Consolas/i);
  expect(await pre.evaluate(e=>getComputedStyle(e).overflowX)).toBe('auto');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // the renderer escapes HTML in the text
  const html=await page.evaluate(()=>MusicGuide.render('<img src=x onerror=alert(1)> **b** *i* `|x|` [a](javascript:alert(1))','t').html);
  expect(html).not.toContain('<img');expect(html).not.toContain('href="javascript');
  expect(html).toContain('<strong>b</strong>');expect(html).toContain('<em>i</em>');expect(html).toContain('<code>|x|</code>');
});

test('contents is a sheet (no permanent sidebar), and one search field covers the whole guide',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await openGuide(page,'sculthorpe');
  await expect(page.locator('.hgside')).toHaveCount(0);
  await expect(page.locator('#hgSearch')).toBeHidden(); // inside a document: just the text
  await page.locator('#hgTocBtn').click();
  const sheet=page.locator('#hgSheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('li.t')).toHaveCount(5);
  const last=sheet.locator('li.t a').last();
  const target=await last.getAttribute('data-jump');
  await last.click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#'+target)).toBeInViewport();
  // search from the landing page, then jump to a hit
  await home(page);
  await page.locator('#hgQ').fill('seagull');
  await expect(page.locator('.hgcount')).toContainText('match');
  const hits=page.locator('.hghits button');
  const from=new Set(await hits.locator('small').allInnerTexts().then(a=>a.map(s=>s.split(' · ')[0])));
  expect(from.size).toBeGreaterThan(1);
  await expect(hits.first().locator('mark').first()).toHaveText(/seagull/i);
  await hits.first().click();
  await expect(page.locator('.hgflash')).toBeInViewport();
  await home(page);
  await expect(page.locator('#hgQ')).toHaveValue('');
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
  expect(DOCS.find(d=>d.id==='essays').source).toContain('names and student numbers removed');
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

test('score analyses: each evidence card is engraved from the score, Play lights the notes, and the seagull shows the printed score',async({page})=>{
  await page.addInitScript(()=>{window.__AURAL_MOCK__={speed:20}});
  await page.setViewportSize(IPAD);
  const errors=await openGuide(page);
  await open(page,'an-lon');
  const cards=page.locator('.hgscore');
  await expect(cards).toHaveCount(15);
  const first=cards.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first).toHaveClass(/hgready/,{timeout:60000});
  await expect(first.locator('svg g.note').first()).toBeVisible();
  await expect(first.locator('figcaption')).toContainText('LON-01 · Bars 0–1 · Violin I');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // playback: the button turns into Stop, notes light up, the sounds go to the piano
  await first.locator('.hgplay').click();
  await expect(first.locator('.hgplay')).toHaveAttribute('aria-pressed','true');
  await expect(first.locator('.hgon').first()).toBeAttached();
  await expect(first.locator('.hgplay')).toHaveAttribute('aria-pressed','false',{timeout:15000});
  expect(await page.evaluate(()=>window.__AURAL_LOG__.filter(e=>e.midi).length)).toBeGreaterThan(5);
  // the cello's seagull glissando: the printed bars as well
  const sg=page.locator('.hgscore[data-ex="LON-04"]');
  await sg.scrollIntoViewIfNeeded();
  await expect(sg.locator('.hgscan img')).toBeVisible({timeout:60000});
  expect(await sg.locator('.hgscan img').evaluate(i=>i.complete&&i.naturalWidth>500)).toBe(true);
  // no editorial notes from the transcription inside the engraving
  expect(await sg.locator('.hgscore-art').innerHTML()).not.toMatch(/seagull effect|TRANSCRIBER|sign printed/);
  expect(errors).toEqual([]);
});

test('piece map: the whole work on one strip, Play plays it on the instruments, a pin goes to its example',async({page})=>{
  await page.addInitScript(()=>{window.__AURAL_MOCK__={speed:20}});
  await page.setViewportSize(IPAD);
  const errors=await openGuide(page);
  await open(page,'an-lon');
  const map=page.locator('.hgmap');
  await expect(map.locator('.pm-strip canvas')).toBeVisible();
  await expect(map.locator('.pm-pin')).toHaveCount(15);
  await expect(map.locator('.pm-legend')).toContainText('Cello');
  await map.locator('.pm-play').click();
  await expect(map.locator('.pm-play span')).toHaveText('Pause');
  await expect(map.locator('.pm-sec')).toHaveText(/Section (A|B|A′)/);
  await expect.poll(()=>page.evaluate(()=>(window.__AURAL_LOG__||[]).filter(e=>e.kind==='ensemble').length)).toBeGreaterThan(3);
  expect(await page.evaluate(()=>[...new Set(window.__AURAL_LOG__.filter(e=>e.kind==='ensemble').map(e=>e.inst))])).toContain('violin');
  await map.locator('.pm-play').click();
  await expect(map.locator('.pm-play span')).toHaveText(/Play/);
  // the 4th pin: its example comes into view
  await map.locator('.pm-pin').nth(3).click();
  await expect(page.locator('.hgscore.hgflash')).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
