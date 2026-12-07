/* RecallHSC Music · Verovio worker. Loads the Verovio toolkit (LGPL-3.0, js/vendor/verovio/, WebAssembly) off the page's
   thread and answers {id, op, data, opts}:
     op 'mei'  MusicXML or MEI text -> Verovio's MEI (with an xml:id on every element)
     op 'svg'  MEI (or MusicXML) -> {svg} engraved with opts (one long page)
   The service worker caches the toolkit file the first time it is fetched, so this works offline after first use. */
'use strict';
importScripts('../vendor/verovio/verovio-toolkit-wasm.js');
let tk=null;
const ready=new Promise((res,rej)=>{
  const go=()=>{try{tk=new self.verovio.toolkit();res()}catch(e){rej(e)}};
  if(self.verovio.module.calledRun)go();else self.verovio.module.onRuntimeInitialized=go;
});
self.onmessage=async e=>{
  const {id,op,data,opts}=e.data||{};
  try{
    await ready;let out;
    if(op==='mei'){tk.resetOptions();if(!tk.loadData(data))throw new Error('The engraver couldn’t read this file.');out=tk.getMEI()}
    else if(op==='svg'){tk.resetOptions();tk.setOptions(opts||{});if(!tk.loadData(data))throw new Error('The engraver couldn’t read this figure.');out=tk.renderToSVG(1)}
    else if(op==='version')out=tk.getVersion();
    else throw new Error('unknown op');
    self.postMessage({id,ok:true,out});
  }catch(err){self.postMessage({id,ok:false,err:String(err&&err.message||err)})}
};
