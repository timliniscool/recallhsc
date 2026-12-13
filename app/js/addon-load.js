/* RecallHSC · loading an add-on the moment it's switched on (its scripts, styles and data), with a bar that shows
   how far it's got. Always loaded and small; it fetches nothing until an add-on asks. The files land in the browser's
   caches (the service worker keeps them), so the add-on's own lazy loading finds them there when its page opens.
     AddonLoad.start(key, {label, files}) -> job     files: a list of URLs, or async (signal) => list (for a list read
                                                     from the server first, like the Maths banks)
     AddonLoad.attach(key, el, where)                draw the job's bar into el (where: 'row' in Settings, 'page' on
                                                     the add-on's page); nothing if there's no job running
     AddonLoad.cancel(key)                           stop it (switching the add-on off); removes the bars
     AddonLoad.wait(key) -> Promise                  resolves when it's done (or at once with none), never rejects
   Progress is per file: a file counts by bytes received out of its Content-Length when there is one, otherwise as
   done or not. The bar only appears if loading takes longer than a moment, so a cached add-on never flashes it. When
   finished it says Ready, then fades. On an error: "Couldn't load", with Retry. Transform and opacity only. */
(function(){
'use strict';
const jobs={},SHOW_AFTER=220,READY_FOR=1300,PAR=4;

function start(key,spec){
  cancel(key);
  const job={key,spec,ac:new AbortController(),state:'loading',parts:[],els:new Set(),shown:false};
  jobs[key]=job;
  job.showT=setTimeout(()=>{if(job.state==='loading'){job.shown=true;paint(job)}},SHOW_AFTER);
  job.promise=run(job).then(()=>{finish(job,'ready')},e=>{if(job.ac.signal.aborted)return;job.err=e;finish(job,'error')});
  return job;
}
async function run(job){
  const signal=job.ac.signal;
  let list=typeof job.spec.files==='function'?await job.spec.files(signal):job.spec.files;
  list=[...new Set(list)];job.parts=list.map(()=>0);
  let i=0;
  await Promise.all(Array.from({length:Math.min(PAR,list.length)},async()=>{
    while(i<list.length){const k=i++;await one(job,list[k],k,signal)}
  }));
}
async function one(job,url,k,signal){
  const r=await fetch(url,{signal,credentials:'same-origin'});
  if(!r.ok)throw new Error(url+': '+r.status);
  const len=+r.headers.get('content-length')||0;
  if(r.body&&r.body.getReader&&len){
    const rd=r.body.getReader();let got=0;
    for(;;){const {done,value}=await rd.read();if(done)break;got+=value.length;job.parts[k]=Math.min(1,got/len);tick(job)}
  }else await r.arrayBuffer();
  job.parts[k]=1;tick(job);
}
const progress=job=>job.parts.length?job.parts.reduce((s,x)=>s+x,0)/job.parts.length:0;
let raf=0;const dirty=new Set();
function tick(job){dirty.add(job);if(!raf)raf=requestAnimationFrame(()=>{raf=0;for(const j of dirty)paint(j);dirty.clear()})}
function finish(job,state){
  if(jobs[job.key]!==job)return;
  clearTimeout(job.showT);job.state=state;
  if(state==='ready'&&!job.shown){drop(job);return} // quick (cached): no bar at all
  paint(job);
  if(state==='ready')setTimeout(()=>{for(const el of job.els)el.classList.add('gone');setTimeout(()=>{if(jobs[job.key]===job)drop(job)},320)},READY_FOR);
}
function drop(job){for(const el of job.els)el.remove();job.els.clear();if(jobs[job.key]===job)delete jobs[job.key]}
function cancel(key){const job=jobs[key];if(!job)return;job.ac.abort();clearTimeout(job.showT);job.state='cancelled';drop(job)}

/* ---------- the bar ---------- */
function bar(job,where){
  const d=document.createElement('div');d.className='addon-load addon-load-'+where;d.dataset.addon=job.key;
  d.innerHTML='<div class="al-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="al-fill"></span></div><span class="al-l" role="status" aria-live="polite"></span>';
  d.addEventListener('click',e=>{if(e.target.closest('.al-retry')){e.preventDefault();e.stopPropagation();const s=job.spec;start(job.key,s);for(const[el,w]of job.where||[])attach(job.key,el,w)}});
  return d;
}
function attach(key,el,where){
  const job=jobs[key];if(!job||!el)return;
  (job.where=job.where||[]).push([el,where]);
  if([...job.els].some(b=>b.parentNode===el))return;
  const b=bar(job,where||'row');
  if(where==='page')el.prepend(b);else el.appendChild(b);
  job.els.add(b);paint(job);
}
function paint(job){
  const p=progress(job),name=job.spec.label;
  for(const el of job.els){
    el.classList.toggle('on',job.shown||job.state==='error');
    el.classList.toggle('ready',job.state==='ready');el.classList.toggle('err',job.state==='error');
    const tr=el.querySelector('.al-track'),fill=el.querySelector('.al-fill'),l=el.querySelector('.al-l');
    const pct=job.state==='ready'?100:Math.round(p*100);
    fill.style.transform='scaleX('+(pct/100)+')';tr.setAttribute('aria-valuenow',String(pct));tr.setAttribute('aria-label','Loading '+name);
    l.innerHTML=job.state==='error'?'Couldn’t load '+name+'. <button type="button" class="al-retry">Retry</button>':job.state==='ready'?'<span class="al-tick" aria-hidden="true">✓</span> '+name+' ready':'Loading '+name+'… '+pct+'%';
  }
}
function wait(key){const job=jobs[key];return job&&job.state==='loading'?job.promise.catch(()=>{}):Promise.resolve()}
const state=key=>jobs[key]?jobs[key].state:null;

self.AddonLoad={start,attach,cancel,wait,state};
})();
