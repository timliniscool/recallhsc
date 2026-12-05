/* Verovio in Node for the unit tests: the same vendored toolkit the site loads (js/vendor/verovio/). */
'use strict';
const path=require('path');
let P=null;
function toolkit(){
  if(P)return P;
  P=new Promise((res,rej)=>{
    const verovio=require(path.join(__dirname,'../../app/js/vendor/verovio/verovio-toolkit-wasm.js'));
    const done=()=>{try{res(new verovio.toolkit())}catch(e){rej(e)}};
    if(verovio.module.calledRun)done();else verovio.module.onRuntimeInitialized=done;
  });
  return P;
}
// MusicXML or MEI text -> Verovio's MEI (what the site stores and extracts from)
async function toMEI(text){const tk=await toolkit();tk.setOptions({});if(!tk.loadData(text))throw new Error('Verovio could not read it');return tk.getMEI()}
async function toSVG(text,opts){const tk=await toolkit();tk.setOptions(Object.assign({svgViewBox:true,adjustPageHeight:true,pageHeight:60000,header:'none',footer:'none',condense:'none'},opts||{}));if(!tk.loadData(text))throw new Error('Verovio could not read it');return tk.renderToSVG(1)}
module.exports={toolkit,toMEI,toSVG};
