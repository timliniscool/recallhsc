/* RecallHSC · on-device handwriting checker (module Web Worker).
   Model: TrOCR-small handwritten (MIT) via transformers.js + ONNX Runtime Web, entirely on the device. The model is
   downloaded once from Hugging Face, kept in the browser cache, and works offline after that. Nothing is uploaded.

   How it stays fast and fair:
     1. Encoding a written line is the expensive step (~0.1–0.6 s). The page sends each finished line to be encoded
        in the background while the student is still writing, so by Check usually only the last line is left.
     2. Reading a line from its cached encoding takes a few milliseconds per word.
     3. Rescue: where what was read differs from the expected words, one quick pass checks whether the expected words
        fit that ink. Messy-but-right writing is accepted; a different word the student actually wrote fits very
        poorly (~0.0001), so real mistakes still reach the marking.

   Messages in:
     {type:'load'}
     {type:'encode', key, blob}                                   background pre-encoding of a finished line
     {type:'preread', expected, lines:[{key, blob}]}              background reading of the finished lines, in order
                                                                  (stops at once when a check arrives)
     {type:'check', id, expected, lines:[{key, blob, width}]}     read the page against the expected answer
   Messages out:
     {type:'progress', loaded, total, files} | {type:'ready', device}   (bytes over the whole one-off download)
     {type:'line', id, i, text, ok}   (ok: the line matched the expected words)
     {type:'result', id, texts, oks, ms} | {type:'error', id, message} */
import {env, AutoProcessor, AutoTokenizer, VisionEncoderDecoderModel, RawImage, Tensor, LogitsProcessor} from '../vendor/transformers/transformers.min.js';

// RecallHSC's own fine-tuned model (TrOCR-small trained further on handwriting lines styled like iPad ink), served
// with the site from models/. '?m=xenova' on the worker URL loads the original from Hugging Face (for comparisons).
const ORIGINAL=new URL(import.meta.url).searchParams.get('m')==='xenova';
const MODEL=ORIGINAL?'Xenova/trocr-small-handwritten':'recallhsc-trocr';
const START=2,EOS=2;      // TrOCR starts and ends every line with token 2
const RESCUE=0.03;        // expected words replace a misread when they fit the ink at least this well (a different word scores ~0.0001)
const RESCUE_LOOKALIKE=0.001; // ...or fit it somewhat AND look like what was read (half the letters or more in common)
const RESCUE_DROPPED=0.05;    // expected words the reader dropped or merged away come back when they fit the ink this well
const NEAR=2.5;               // ...or are within this much (log-probability per token, ~12x) of the reader's own guess
// letter-level likeness of two word groups: 1 = identical, 0 = nothing in common (edit distance, case and punctuation ignored)
// Letters that look alike in handwriting cost only a fraction of a mistake: l can look like i, 1, ) or |; a like o
// or u; n like m, r or h; and some pairs of letters like one (rn/m, cl/d, ii/u, vv/w, li/h).
const LOOK=[['l','i','1','j','t','f'],['a','o','u','e','c'],['n','m','r','h','u'],['e','c'],['s','5','z'],['g','q','y','9'],
  ['b','h','6','k'],['d','a','cl'],['v','u','y'],['w','vv','uu'],['m','rn','nn'],['u','ii','n','v'],['h','li','b','n'],['o','0','a','c'],['t','f','l','+'],['k','h','x'],['p','q','b'],['z','2','s']];
const lookCost=(x,y)=>{if(x===y)return 0;for(const g of LOOK)if(g.includes(x)&&g.includes(y))return .3;return 1};
function similar(a,b){
  const keep=s=>s.toLowerCase().replace(/[)|]/g,'l').replace(/[^a-z0-9+]/g,''); // ) and | read as l
  a=keep(a);b=keep(b);
  if(!a||!b)return 0;
  const n=a.length,m=b.length,D=[];
  for(let i=0;i<=n;i++){D.push(new Float32Array(m+1));D[i][0]=i}for(let j=0;j<=m;j++)D[0][j]=j;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
    let v=Math.min(D[i-1][j]+1,D[i][j-1]+1,D[i-1][j-1]+lookCost(a[i-1],b[j-1]));
    // one letter written like two (or two like one): rn↔m, cl↔d, vv↔w…
    if(i>=2)v=Math.min(v,D[i-2][j-1]+lookCost(a.slice(i-2,i),b[j-1]));
    if(j>=2)v=Math.min(v,D[i-1][j-2]+lookCost(a[i-1],b.slice(j-2,j)));
    D[i][j]=v;
  }
  return 1-D[n][m]/Math.max(n,m);
}
env.allowLocalModels=!ORIGINAL;env.allowRemoteModels=ORIGINAL;
// SHARED_ROOT: the beta (/beta/) and the classic design (/legacy/) don't carry their own copy of the model and runtime;
// they load the main site's (one copy on the server keeps the Pages deploy small; .github/workflows/pages.yml leaves
// them out of those two sites). The main site itself, and local test servers, use their own.
const SITE_ROOT=new URL('../../',import.meta.url),SHARED_ROOT=/\/(beta|legacy)\/$/.test(SITE_ROOT.pathname)?new URL('../',SITE_ROOT):SITE_ROOT;
env.localModelPath=new URL('models/',SHARED_ROOT).pathname; // a path, not a full URL: the library only checks local files given as a path
env.useBrowserCache=true;
env.backends.onnx.wasm.wasmPaths=new URL('js/vendor/transformers/',SHARED_ROOT).href; // our own copy, not a CDN
env.backends.onnx.wasm.numThreads=1; // GitHub Pages can't enable cross-origin isolation, so no threads

/* Download progress over the whole one-off download, in bytes, always with a total:
   - every download goes through one counting fetch (the library's model and tokenizer files via env.fetch, and ONNX
     Runtime's .wasm via the worker's own fetch), so the runtime counts too, not just the model files;
   - the total is known up front from the files in models/ and js/vendor/transformers/ (servers and the cache don't
     always send a length), so the percentage never jumps backwards as each new file starts. */
const SIZES={'encoder_model_quantized.onnx':23091403,'encoder_model_fp16.onnx':43959826,'decoder_model_merged_quantized.onnx':40332561,
  'tokenizer.json':4750907,'ort-wasm-simd-threaded.wasm':14264838,'ort-wasm-simd-threaded.jsep.wasm':28352885,'ort-wasm-simd-threaded.asyncify.wasm':26861777};
const got=new Map();let plan=[],lastReport=0;
const planFor=gpu=>['encoder_model_'+(gpu?'fp16':'quantized')+'.onnx','decoder_model_merged_quantized.onnx','tokenizer.json'];
function report(force){
  const now=Date.now();if(!force&&now-lastReport<120)return;lastReport=now;
  const names=new Set([...plan,...got.keys()]);
  if(![...got.keys()].some(n=>n.endsWith('.wasm')))names.add('ort-wasm-simd-threaded.wasm'); // until the runtime starts downloading
  let L=0,T=0;for(const n of names){const g=got.get(n)||[0,0],size=SIZES[n]||g[1]||g[0];T+=size;L+=Math.min(size,g[0])}
  postMessage({type:'progress',loaded:L,total:T,files:got.size});
}
const plainFetch=self.fetch.bind(self);
async function countingFetch(input,init){
  const r=await plainFetch(input,init);
  try{
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url,name=url.split('?')[0].split('/').pop();
    if(r.status!==200||!r.body||!/\.(onnx|wasm|json)$/.test(name))return r; // a 206 is the library's 1-byte probe
    const total=SIZES[name]||+r.headers.get('content-length')||0;let n=0;got.set(name,[0,total]);report(true);
    const counter=new TransformStream({transform(c,ctl){n+=c.byteLength;got.set(name,[n,total]);report();ctl.enqueue(c)},flush(){report(true)}});
    return new Response(r.body.pipeThrough(counter),{status:r.status,statusText:r.statusText,headers:r.headers});
  }catch(_){return r}
}
self.fetch=countingFetch;env.fetch=countingFetch;

let M=null,device='wasm',forceWasm=false;

const cache=new Map(); // line key -> encoder output (newest last; capped)
let queue=Promise.resolve(); // one model, one job at a time

async function hasWebGPU(){try{return !!(self.navigator&&navigator.gpu&&await navigator.gpu.requestAdapter())}catch(_){return false}}
function load(){
  if(M)return M;
  M=(async()=>{
    device=!forceWasm&&await hasWebGPU()?'webgpu':'wasm';plan=planFor(device==='webgpu');
    const progress_callback=()=>{}; // progress comes from the counting fetch above (all files, a known total)
    // image encoder on the GPU when there is one (one big pass per line); the word-by-word reader always on the CPU
    // (each word is a tiny step, and a GPU round trip per word is slower than just doing it)
    const make=gpu=>VisionEncoderDecoderModel.from_pretrained(MODEL,{device:gpu?{encoder_model:'webgpu',decoder_model_merged:'wasm'}:'wasm',dtype:{encoder_model:gpu?'fp16':'q8',decoder_model_merged:'q8'},progress_callback});
    const gpuOrTimeout=()=>Promise.race([make(true),new Promise((_,no)=>setTimeout(()=>no(new Error('gpu start timed out')),25000))]);
    let model;try{model=device==='webgpu'?await gpuOrTimeout():await make(false)}catch(e){if(device==='wasm')throw e;device='wasm';plan=planFor(false);model=await make(false)} // no usable (or a hanging) GPU: CPU
    if(!model.forward_params.includes('encoder_outputs'))model.forward_params.push('encoder_outputs'); // so generate() reuses a cached encoding
    const [proc,tok]=await Promise.all([AutoProcessor.from_pretrained(MODEL),AutoTokenizer.from_pretrained(MODEL)]);
    return {model,proc,tok};
  })();
  M.then(()=>postMessage({type:'ready',device}),e=>{M=null;postMessage({type:'error',message:String(e&&e.message||e)})});
  return M;
}
const job=fn=>{const p=queue.then(fn,fn);queue=p.catch(()=>{});return p};

async function encode(key,blob){
  if(key&&cache.has(key)){const v=cache.get(key);cache.delete(key);cache.set(key,v);return v} // keep it fresh
  const {model,proc}=await load();
  const img=await RawImage.fromBlob(blob);
  const {pixel_values}=await proc(img);
  // the library's own encoder step (pinned version, bundled with the app)
  const mi=await model._prepare_encoder_decoder_kwargs_for_generation({model_inputs:{pixel_values},generation_config:{guidance_scale:null}});
  const v={pv:pixel_values,enc:mi.encoder_outputs};
  if(key){cache.set(key,v);while(cache.size>40)cache.delete(cache.keys().next().value)}
  return v;
}
const ids64=a=>new Tensor('int64',BigInt64Array.from(a.map(BigInt)),[1,a.length]);
function logProb(logits,pos,token){
  const V=logits.dims[2],d=logits.data,o=pos*V;let mx=-Infinity;
  for(let v=0;v<V;v++)if(d[o+v]>mx)mx=d[o+v];
  let s=0;for(let v=0;v<V;v++)s+=Math.exp(d[o+v]-mx);
  return d[o+token]-mx-Math.log(s);
}
// read one line from its cached encoding (the decoder keeps its working memory between words: a few ms per word)
/* Guided reading: while reading a line, if the next expected word (or the rest of it) is already among the reader's
   top guesses and close to its favourite, give it a nudge. Messy-but-right writing then reads as the right word, and
   one misread letter no longer drags the rest of the line off course. A clearly different word isn't near the top,
   so it's read as written and the marking catches it. */
const GUIDE_TOPK=8,GUIDE_MARGIN=5,GUIDE_BOOST=4;
const nrmW=w=>w.toLowerCase().replace(/[^a-z0-9']/g,'');
class Guide extends LogitsProcessor{
  constructor(tok,words,ptr){super();this.tok=tok;this.words=words;this.ptr=ptr;this.cache=new Map();this.boosts=0}
  toks(j,first){const k=j+(first?'f':'n');if(!this.cache.has(k))this.cache.set(k,Array.from(this.tok.encode((first?'':' ')+this.words[j],{add_special_tokens:false})).map(Number));return this.cache.get(k)}
  _call(input_ids,logits){
    const gen=Array.from(input_ids[0]).map(Number).slice(1);
    const said=gen.length?this.tok.decode(gen,{skip_special_tokens:true}).trim().split(/\s+/).filter(w=>w&&!/^#+$/.test(w)):[]; // '#' = a crossed-out word
    // where are we in the expected words? every finished word moves us on (allowing for one skipped word)
    let j=this.ptr;
    for(let w=0;w<Math.max(0,said.length-1)&&j<this.words.length;w++){
      if(j+1<this.words.length&&nrmW(said[w])!==nrmW(this.words[j])&&nrmW(said[w])===nrmW(this.words[j+1]))j+=2;else j++;
    }
    if(j>=this.words.length)return logits;
    const want=[];
    for(const jj of [j,j+1]){
      if(jj>=this.words.length)break;
      const T=this.toks(jj,said.length<=1&&jj===this.ptr);
      // part-way through this word's pieces?
      let k=0;
      for(let m=Math.min(T.length-1,gen.length);m>=1;m--){let ok=true;for(let q=0;q<m;q++)if(gen[gen.length-m+q]!==T[q]){ok=false;break}if(ok){k=m;break}}
      if(k>0){want.push(T[k]);break}   // mid-word: the next piece of this word
      want.push(T[0]);                 // at a word boundary: this word (and, more weakly, the next one)
    }
    const V=logits.dims[logits.dims.length-1],d=logits.data,o=d.length-V;
    let mx=-Infinity;for(let v=0;v<V;v++)if(d[o+v]>mx)mx=d[o+v];
    want.forEach((t,i)=>{
      if(t==null||t<0||t>=V)return;const x=d[o+t];if(x<mx-GUIDE_MARGIN)return;
      let above=0;for(let v=0;v<V&&above<GUIDE_TOPK;v++)if(d[o+v]>x)above++;
      if(above<GUIDE_TOPK){d[o+t]=x+(i===0?GUIDE_BOOST:GUIDE_BOOST/2);this.boosts++}
    });
    return logits;
  }
}
/* Lines already read in the background while the student was still writing. Reading depends on where the line
   starts in the expected words (guided reading), so the line, its start and the answer are all part of the key:
   Check then gets exactly the same reading, without the wait. */
const reads=new Map(),fits=new Map();
const memo=(m,k,v)=>{m.set(k,v);while(m.size>300)m.delete(m.keys().next().value);return v};
let checksWaiting=0; // a check is queued: background reading gives way at the next line
async function readLineCached(L,v,E,ptr,expKey){
  const k=L.key+'|'+ptr+'|'+expKey;
  if(L.key&&reads.has(k))return reads.get(k);
  const text=await readLine(v,{words:E,ptr});
  return L.key?memo(reads,k,text):text;
}
async function preread(m){
  await load();
  const E=String(m.expected||'').trim().split(/\s+/).filter(Boolean),expKey=E.length+':'+String(m.expected||'').length+':'+E.slice(0,4).join(' ');
  let ptr=0;const vs=[],lines=[];
  for(const L of m.lines){
    if(checksWaiting)return;                         // the student pressed Check: that goes first
    const v=await encode(L.key,L.blob);
    if(checksWaiting)return;
    const text=await readLineCached(L,v,E,ptr,expKey);
    vs.push(v);lines.push(text.split(/\s+/).filter(Boolean));
    ptr=advance(E,ptr,lines[lines.length-1]);
  }
  // also run the rescue checks on the finished lines now (they're remembered), so Check only has the newest line to do.
  // Only the expected words these lines reach are used: words the student hasn't written yet aren't checked early.
  if(lines.length&&!checksWaiting)await rescue(m.lines,vs,lines,E.slice(0,Math.min(E.length,ptr+2)),{enc:0,read:0,fit:0,fits:0},()=>checksWaiting>0);
}
async function readLine(v,guide){
  const {model,tok}=await load();
  const opts={pixel_values:v.pv,encoder_outputs:v.enc,max_new_tokens:48};
  if(guide&&guide.words.length&&guide.ptr<guide.words.length)opts.logits_processor=[new Guide(tok,guide.words,guide.ptr)];
  const out=await model.generate(opts);
  return dropCrossed(tok.decode(Array.from(out.tolist()[0]).map(Number),{skip_special_tokens:true}));
}
// From round 7 the model writes '#' for a word that has been crossed out (a strike-through the scribble filter didn't
// remove). Crossed-out words aren't part of the answer, so they're dropped before marking.
const dropCrossed=t=>String(t).replace(/(^|\s)#+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
// after reading a line: how many expected words did it cover? (best in-order match of what was read)
function advance(E,ptr,readWords){
  const g=readWords.map(nrmW).filter(Boolean);if(!g.length)return ptr;
  let best=ptr+g.length,bv=-1e9;
  for(let k=1;k<=Math.min(E.length-ptr,g.length+6);k++){
    const e=E.slice(ptr,ptr+k).map(nrmW),dp=Array(g.length+1).fill(0);
    for(let x=1;x<=e.length;x++){let prev=0;for(let y=1;y<=g.length;y++){const t=dp[y];dp[y]=e[x-1]===g[y-1]?prev+1:Math.max(dp[y],dp[y-1]);prev=t}}
    const val=dp[g.length]-Math.abs(k-g.length)*.35;if(val>bv){bv=val;best=ptr+k}
  }
  return Math.min(E.length,best);
}
// how well do these exact words fit this line, after the given words? (geometric-mean token probability)
async function fit(v,before,words,key){
  const fk=key&&key+'|'+before+'|'+words;if(fk&&fits.has(fk))return fits.get(fk);
  const r=await fit_(v,before,words);return fk?memo(fits,fk,r):r;
}
async function fit_(v,before,words){
  const {model,tok}=await load();
  const enc=t=>Array.from(tok.encode(t,{add_special_tokens:false})).map(Number);
  const pre=before?enc(before):[],all=enc(before?before+' '+words:words);
  if(all.length<=pre.length)return 0;
  const ids=[START,...all];
  const {logits}=await model({encoder_outputs:v.enc,decoder_input_ids:ids64(ids)});
  let s=0,n=0;for(let k=1+pre.length;k<ids.length;k++){s+=logProb(logits,k-1,ids[k]);n++}
  return Math.exp(s/n);
}
const norm=w=>w.toLowerCase().replace(/[^a-z0-9']/g,'');
// word alignment (edit distance): returns pairs [gi|-1, ej|-1]
function alignWords(G,E){
  const g=G.map(norm),e=E.map(norm),n=g.length,m=e.length,D=[];
  for(let i=0;i<=n;i++){D.push(new Int32Array(m+1));D[i][0]=i}for(let j=0;j<=m;j++)D[0][j]=j;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)D[i][j]=Math.min(D[i-1][j]+1,D[i][j-1]+1,D[i-1][j-1]+(g[i-1]===e[j-1]?0:1));
  const out=[];let i=n,j=m;
  while(i>0||j>0){
    if(i>0&&j>0&&D[i][j]===D[i-1][j-1]+(g[i-1]===e[j-1]?0:1)){out.push([i-1,j-1]);i--;j--}
    else if(i>0&&D[i][j]===D[i-1][j]+1){out.push([i-1,-1]);i--}
    else{out.push([-1,j-1]);j--}
  }
  return out.reverse();
}

async function check(m){
  const t0=performance.now();
  await load();
  const E=String(m.expected||'').trim().split(/\s+/).filter(Boolean),expKey=E.length+':'+String(m.expected||'').length+':'+E.slice(0,4).join(' ');
  let ptr=0; // where the next line starts in the expected words (for guided reading)
  // 1. read every line (already encoded while writing, except usually the last)
  const vs=[],lines=[],perf={enc:0,read:0,fit:0,fits:0};
  for(let i=0;i<m.lines.length;i++){
    const L=m.lines[i];let t=performance.now();const v=await encode(L.key,L.blob);perf.enc+=performance.now()-t;vs.push(v);
    t=performance.now();const text=await readLineCached(L,v,E,ptr,expKey);perf.read+=performance.now()-t;lines.push(text.split(/\s+/).filter(Boolean));
    ptr=advance(E,ptr,lines[lines.length-1]);
    postMessage({type:'line',id:m.id,i,text,ok:null});
  }
  // 2. rescue misreads (mostly already done in the background while writing)
  const repl=await rescue(m.lines,vs,lines,E,perf);
  const out=lines.map(ws=>ws.slice());
  const texts=[],oks=[];
  for(let li=0;li<out.length;li++){
    let ws=out[li];for(const [s,n,with_] of repl[li].sort((a,b)=>b[0]-a[0]))ws.splice(s,n,...with_);
    texts.push(ws.join(' '));
  }
  // a line is "ok" when, after rescue, every word on it matches the answer
  const W=texts.join(' ').split(/\s+/).filter(Boolean),lineOf=[];texts.forEach((t,li)=>t.split(/\s+/).filter(Boolean).forEach(()=>lineOf.push(li)));
  const bad=new Set();
  for(const [a,b] of alignWords(W,E))if(a>=0&&(b<0||norm(W[a])!==norm(E[b])))bad.add(lineOf[a]);
  texts.forEach((t,i)=>{oks.push(!bad.has(i));postMessage({type:'line',id:m.id,i,text:t,ok:!bad.has(i)})});
  for(const k in perf)perf[k]=Math.round(perf[k]);
  return {texts,oks,ms:Math.round(performance.now()-t0),perf};
}
/* Rescue misreads: where what was read differs from the expected words, check whether the expected words fit the ink.
   Accept them only if they do (RESCUE); a different word the student actually wrote fits very poorly. Every fit is
   remembered per line, so running this in the background while writing makes Check's own pass nearly free.
   Returns, per line, the replacements [start, count, words]. stop() lets background work give way to Check. */
async function rescue(mlines,vs,lines,E,perf,stop){
  const G=[],at=[];lines.forEach((ws,li)=>ws.forEach((w,wi)=>{G.push(w);at.push([li,wi])}));
  const pairs=alignWords(G,E);
  const repl=lines.map(()=>[]);
  for(let p=0;p<pairs.length;){
    if(stop&&stop())break;
    if(pairs[p][0]>=0&&pairs[p][1]>=0&&norm(G[pairs[p][0]])===norm(E[pairs[p][1]])){p++;continue}
    // a run of mismatches; keep it within one line
    let q=p;const li=pairs.find((x,k)=>k>=p&&x[0]>=0)?at[pairs.find((x,k)=>k>=p&&x[0]>=0)[0]][0]:-1;
    const gs=[],es=[];
    while(q<pairs.length&&!(pairs[q][0]>=0&&pairs[q][1]>=0&&norm(G[pairs[q][0]])===norm(E[pairs[q][1]]))){
      const [gi,ej]=pairs[q];if(gi>=0&&at[gi][0]!==li)break;if(gi>=0)gs.push(gi);if(ej>=0)es.push(ej);q++}
    if(q===p)q++;
    if(es.length){
      // which line, and where in it: the misread words themselves, or (for words the reader dropped or merged away)
      // the word just before the gap
      let L=li,first;
      if(gs.length){first=at[gs[0]][1]}
      else{let k=p-1;while(k>=0&&pairs[k][0]<0)k--;if(k>=0){L=at[pairs[k][0]][0];first=at[pairs[k][0]][1]+1}else{L=0;first=0}}
      if(L>=0&&L<lines.length){
        const before=lines[L].slice(0,first).join(' '),want=es.map(j=>E[j]).join(' '),seen=gs.map(g=>G[g]).join(' ');
        const tf=performance.now();const f_=await fit(vs[L],before,want,mlines[L].key);perf.fit+=performance.now()-tf;perf.fits++;
        // messy handwriting: accept the expected words when they fit the ink well, or fit it somewhat and look like
        // what was read (e.g. "place" read as "slave"). A genuinely different word fits ~0.0001 and looks different.
        let ok=gs.length?(f_>=RESCUE||(f_>=RESCUE_LOOKALIKE&&similar(seen,want)>=0.58)):f_>=RESCUE_DROPPED;
        // cursive and very messy writing: compare the expected words with the reader's own guess on the same ink.
        // If the expected words are nearly as believable (within NEAR per token), the writing gets the benefit of the
        // doubt. A clearly different word is thousands of times less likely, so real mistakes still fail.
        if(!ok&&gs.length){const fs_=await fit(vs[L],before,seen,mlines[L].key);perf.fits++;if(fs_>0&&f_>0&&Math.log(f_)>=Math.log(fs_)-NEAR)ok=true}
        if(ok)repl[L].push([first,gs.length,es.map(j=>E[j])]);
      }
    }
    p=q;
  }
  return repl;
}

onmessage=e=>{
  const m=e.data||{};
  if(m.type==='load'){forceWasm=!!m.wasm;load();return}
  if(m.type==='encode'){job(()=>encode(m.key,m.blob)).catch(()=>{});return}
  if(m.type==='preread'){job(()=>preread(m)).then(()=>postMessage({type:'preread-done'}),err=>postMessage({type:'preread-done',message:String(err&&err.message||err)}));return}
  if(m.type==='check'){checksWaiting++;job(()=>{checksWaiting--;return check(m)}).then(r=>postMessage({type:'result',id:m.id,...r,device}),err=>postMessage({type:'error',id:m.id,message:String(err&&err.message||err)}))}
};
