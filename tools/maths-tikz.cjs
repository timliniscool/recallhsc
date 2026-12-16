'use strict';
/* RecallHSC · the Maths banks' drawings, compiled from their own TikZ to SVG with TinyTeX (latex, then dvisvgm).
   Each drawing becomes a standalone document with the source's preamble (its macros and libraries), so it looks as it
   does in the book; glyphs become paths (--no-fonts), so the SVG needs no fonts.
     node tools/maths-tikz.cjs [source folder] [out] [--jobs 3] [--only adv-3.12,mx2-6.53]
   writes ../hsc/maths/fig/{course}-{label}[-k].svg (k counts the problem's drawings from 2, as tools/maths-bank.cjs
   names them), then lists what failed and why. Run node tools/maths-bank.cjs afterwards: it uses an SVG where there
   is one, else the old cut-out.
   For another bank: require('./maths-tikz.cjs').toSvg(drawingTex, outFile, {preamble}) -> Promise<{ok, error}>,
   and drawings(raw) splits a problem's source into its drawings, in the order maths-bank.cjs numbers them. */
const fs=require('fs'),path=require('path'),os=require('os'),{execFile}=require('child_process');

// TinyTeX's bin folder: the user's own install, else whatever is on PATH
function bin(){
  const home=os.homedir(),c=[process.env.TINYTEX_BIN,path.join(home,'TinyTeX','bin','windows'),path.join(process.env.APPDATA||'','TinyTeX','bin','windows'),path.join(home,'.TinyTeX','bin','x86_64-linux'),path.join(home,'Library','TinyTeX','bin','universal-darwin')];
  for(const d of c)if(d&&fs.existsSync(path.join(d,process.platform==='win32'?'latex.exe':'latex')))return d;
  return '';
}
const exe=n=>{const b=bin();return b?path.join(b,n+(process.platform==='win32'?'.exe':'')):n};
const run=(cmd,args,cwd)=>new Promise(res=>execFile(cmd,args,{cwd,timeout:120000,windowsHide:true,maxBuffer:1<<24},(err,stdout,stderr)=>res({err,out:String(stdout)+String(stderr)})));

// a problem's drawings, in the order htmlOf numbers them (every tikzpicture, then any other picture outside one)
function drawings(raw){
  const out=[];
  const rest=raw.replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g,m=>{out.push(m);return ''});
  rest.replace(/\\begin\{(axis|pgfpicture|picture)\}[\s\S]*?\\end\{\1\}/g,(m,env)=>{out.push(env==='axis'?'\\begin{tikzpicture}'+m+'\\end{tikzpicture}':m);return ''});
  return out;
}
// the source's preamble, as a standalone document's
function standalonePreamble(tex){
  const i=tex.indexOf('\\begin{document}');let pre=i>0?tex.slice(0,i):'';
  pre=pre.replace(/^\s*\\documentclass(\[[^\]]*\])?\{[^}]*\}/m,'')
    // page layout and headers mean nothing in a standalone picture (and some packages fight standalone)
    .replace(/^\s*\\usepackage(\[[^\]]*\])?\{(geometry|fancyhdr|hyperref|titlesec|tocloft|bookmark|imakeidx|makeidx|titletoc|microtype)\}.*$/mg,'')
    .replace(/^\s*\\(pagestyle|fancyhf|fancyhead|fancyfoot|fancypagestyle|geometry|hypersetup|makeindex|titleformat|titlespacing)\b.*$/mg,'')
    .replace(/^.*\\(headrulewidth|footrulewidth|chaptermark|sectionmark|cft[a-z]+|thispagestyle)\b.*$/mg,'')
    // page-layout lengths (\headheight breaks standalone's page box: "Dimension too large")
    .replace(/^.*\\(setlength|addtolength)\{?\\(headheight|headsep|footskip|textheight|textwidth|topmargin|oddsidemargin|evensidemargin|marginparwidth)\b.*$/mg,'');
  // the book's own measuring hook on every picture (it logs sizes) isn't needed here
  pre=pre.replace(/\\makeatletter\s*\\newdimen\\dg@w[\s\S]*?\\makeatother/,'').replace(/^\s*\\(raggedbottom|emergencystretch)\b.*$/mg,'');
  return '\\documentclass[border=1pt,tikz]{standalone}\n'+book(pre);
}
// a book's numbering in a document with no chapters: counters "within chapter" become plain, \renewcommand of a
// counter's \the… only provides it
const book=pre=>'\\providecommand\\thechapter{0}\n'+pre.replace(/(\\new(?:counter|theorem)\{[^}]*\}(?:\[[^\]]*\])?(?:\{[^}]*\})?)\[(chapter|section)\]/g,'$1')
  .replace(/\\renewcommand(\{?\\the[a-z]+\}?)/g,'\\providecommand$1').replace(/\\(counterwithin|numberwithin)\*?\{[^}]*\}\{[^}]*\}/g,'');
const MIN='\\documentclass[border=1pt,tikz]{standalone}\n\\usepackage{amsmath,amssymb}\n\\usepackage{pgfplots}\\pgfplotsset{compat=1.18}\n\\usetikzlibrary{arrows.meta,calc,angles,quotes,positioning,decorations.markings,patterns,intersections,through,shapes}\n';
// macros the problem text uses, without the rest of the preamble (the fallback when the whole preamble won't compile)
const defs=tex=>(tex.slice(0,Math.max(0,tex.indexOf('\\begin{document}'))).match(/^\s*\\(newcommand|renewcommand|DeclareMathOperator|def)\b.*$/mg)||[]).filter(l=>!/headrule|footrule|mark\}|\\the[a-z]|lvsize|hyperref/.test(l)).join('\n');

let tmpN=0;
async function toSvg(drawing,outFile,{preamble=MIN,fallback=null}={}){
  const tries=[preamble].concat(fallback?[fallback]:[]);let last='';
  for(const pre of tries){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mxtikz-'+(tmpN++)+'-'));
    try{
      fs.writeFileSync(path.join(dir,'d.tex'),pre+'\n\\begin{document}\n'+drawing+'\n\\end{document}\n');
      const l=await run(exe('latex'),['-interaction=nonstopmode','-halt-on-error','d.tex'],dir);
      if(!fs.existsSync(path.join(dir,'d.dvi'))){last+=(last?' | then ':'')+(reason(l.out)||'latex failed');continue}
      const s=await run(exe('dvisvgm'),['--no-fonts','--exact-bbox','--optimize','-o','d.svg','d.dvi'],dir);
      if(!fs.existsSync(path.join(dir,'d.svg'))){last+=(last?' | then ':'')+'dvisvgm: '+(s.out.split('\n').find(x=>/error|ERROR/.test(x))||'failed').trim();continue}
      fs.copyFileSync(path.join(dir,'d.svg'),outFile);return{ok:true};
    }finally{fs.rmSync(dir,{recursive:true,force:true})}
  }
  return{ok:false,error:last};
}
// the first LaTeX error and its line, e.g. "! Undefined control sequence. l.7 \foo"
function reason(log){const i=log.indexOf('\n! ');if(i<0)return /not found|Can't find/.exec(log)?log.match(/.*(not found|Can't find).*/)[0].trim():'';return log.slice(i+1).split('\n').slice(0,3).join(' ').replace(/\s+/g,' ').slice(0,200)}

async function pool(items,n,fn){let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<items.length){const k=i++;await fn(items[k],k)}}))}

module.exports={toSvg,drawings,standalonePreamble,bin};

if(require.main===module)(async()=>{
  const a=process.argv.slice(2),opt=k=>{const i=a.indexOf(k);if(i<0)return null;const v=a[i+1];a.splice(i,2);return v};
  const jobs=+(opt('--jobs')||3),only=(opt('--only')||'').split(',').filter(Boolean),trialDir=opt('--trials'); // --trials <folder>: the trial-paper files, named as the bank names them
  const dir=a[0]||path.join(__dirname,'..','..','training','math','Problems in HSC Mathematics'),out=a[1]||path.join(__dirname,'..','..','hsc','maths');
  if(!bin())console.warn('TinyTeX not found (looked in ~/TinyTeX, %APPDATA%/TinyTeX and TINYTEX_BIN); trying latex on PATH');
  const {parse}=require('./maths-bank.cjs'),figDir=path.join(out,'fig');fs.mkdirSync(figDir,{recursive:true});
  const work=[];
  for(const[d0,o]of[[dir,undefined],...(trialDir?[[trialDir,{tag:'t',set:'trial',rows:new Map()}]]:[])])
  for(const f of fs.readdirSync(d0).filter(f=>/\.tex$/.test(f)).sort()){
    const tex=fs.readFileSync(path.join(d0,f),"utf8");if(!o&&(tex.match(/\\part\{/g)||[]).length>1)continue;
    const pre=standalonePreamble(tex),fb=MIN+book(defs(tex))+'\n';
    parse(tex,f,null,(name,raw)=>drawings(raw).forEach((d,k)=>{const n=name+(k?'-'+(k+1):'');if(!only.length||only.includes(n)||only.includes(name))work.push({n,d,pre,fb})}),o);
  }
  const seen=new Set(),todo=work.filter(w=>!seen.has(w.n)&&seen.add(w.n));
  console.log(todo.length+' drawings, '+jobs+' at a time');
  const fails=[];let ok=0,t0=Date.now();
  await pool(todo,jobs,async w=>{const r=await toSvg(w.d,path.join(figDir,w.n+'.svg'),{preamble:w.pre,fallback:w.fb});if(r.ok)ok++;else fails.push(w.n+': '+r.error);
    if((ok+fails.length)%25===0)console.log(`  ${ok+fails.length}/${todo.length}`)});
  let bytes=0;for(const w of todo){try{bytes+=fs.statSync(path.join(figDir,w.n+'.svg')).size}catch(_){}}
  console.log(`${ok} SVGs (${(bytes/1024).toFixed(0)} KB), ${fails.length} failed, ${((Date.now()-t0)/1000).toFixed(0)} s`);
  for(const f of fails.sort())console.log('  FAIL '+f);
})();
