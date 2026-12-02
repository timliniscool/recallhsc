/* RecallHSC engine · recall: task queue for each sentence (build, units, paragraphs, essay, motifs)
   Pure functions shared by the page, the compute worker and the tests. Loaded as a classic script (window /
   worker global: RecallEngine) or required from Node (module.exports). Code moved verbatim from index.html. */
(function(E){
const {tokens,chunkSentence,splitSentence,origPhrase}=E;
// a small seeded random number generator (the same seed always gives the same rolls)
function seeded(str){let h=1779033703^str.length;for(let i=0;i<str.length;i++){h=Math.imul(h^str.charCodeAt(i),3432918353);h=h<<13|h>>>19}
  return()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);h^=h>>>16;let t=(h+=0x6D2B79F5);t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function rangeTextCtx(ctx,a,b){
const {SENTS}=ctx;
const out=[];let cur=-1;
for(let g=a;g<=b;g++){const x=SENTS[g];if(x.p!==cur){out.push([]);cur=x.p}out[out.length-1].push(x.text)}
return out.map(a=>a.join(' ')).join('\n\n');
}
function buildQueue(ctx,g){
const {SENTS,PARAS,PSTART,S,SET}=ctx,rangeText=(a,b)=>rangeTextCtx(ctx,a,b);
const x=SENTS[g];
/* a figure (music essays: a notated quotation) is its own recall unit: write it from memory; at the end of its
   paragraph the full paragraph follows (its text only: figures are never marked as words) */
if(x.role==='figure'){
  const fq=[{type:'figure',fig:x.fig,text:x.text,a:g,b:g}];
  if(x.s===PARAS[x.p].length-1&&PARAS[x.p].length>1){const fa=PSTART[x.p],ft=rangeText(fa,g);if(tokens(ft).length)fq.push({type:'para',rep:1,text:ft,a:fa,b:g})}
  fq.forEach(t=>t.T=tokens(t.text));return fq;
}
const q=[],halves=splitSentence(x.text);
if(halves){
// half 1 chunk by chunk, half 2 chunk by chunk, then the whole sentence from memory
let off=0;
halves.forEach((h,hi)=>{const ph=chunkSentence(h,SET.phrase);
ph.forEach((_,k)=>q.push({type:'build',k:k+1,n:ph.length,gk:off+k+1,half:hi+1,pre:hi?halves[0]:'',shown:ph.slice(0,k+1),next:ph[k+1]||'',text:ph.slice(0,k+1).join(' '),a:g,b:g}));
off+=ph.length});
q.push({type:'sent',text:x.text,a:g,b:g});
}else{
const ph=chunkSentence(x.text,SET.phrase);
ph.forEach((_,k)=>q.push({type:'build',k:k+1,n:ph.length,shown:ph.slice(0,k+1),next:ph[k+1]||'',text:ph.slice(0,k+1).join(' '),a:g,b:g}));
}
const floor=Math.min(S.startG,g);
const pa=Math.max(PSTART[x.p],floor),last=x.s===PARAS[x.p].length-1,pt=rangeText(pa,g),solo=PARAS[x.p].length===1;
// the IQTVE (unit) this sentence belongs to: from the sentence after the previous unit end, up to here
let us=g;while(us>pa&&!SENTS[us-1].unitEnd)us--;
const unitHasQuote=()=>{for(let k=us;k<=g;k++)if(SENTS[k].role==='quote')return true;let e=g;while(e<SENTS.length-1&&!SENTS[e].unitEnd&&SENTS[e+1].p===x.p)e++;for(let k=g+1;k<=e;k++)if(SENTS[k].role==='quote')return true;return false};
/* Recall mix. The fixed steps: the IQTVE so far, linking it into the paragraph, and the full paragraph at its end.
   Around them, a scatter of other recalls chosen by a seeded dice roll (the same sentence always gets the same
   queue, so saved positions stay valid): two sentences together, the last two IQTVEs, carrying on from a random
   earlier sentence, the hand-over between paragraphs, an earlier paragraph again. The whole essay so far is kept for
   where it pays off: often while the essay is short, then only at the end of a paragraph or the middle of a long one. */
const rnd=seeded(x.text+'|'+g+'|'+floor+'|'+SENTS.length);
const fresh=[]; // the scattered extras (at most two per sentence)
const words=(a,b)=>{let n=0;for(let k=a;k<=b;k++)n+=SENTS[k].wc;return n};
if(!solo){
if(us<g)q.push({type:'unit',text:rangeText(us,g),a:us,b:g,iq:unitHasQuote()&&x.role!=='ts',done:x.unitEnd});
if(last){const fa=PSTART[x.p],ft=rangeText(fa,g);q.push({type:'para',rep:1,text:ft,a:fa,b:g})} // "full paragraph" is always the whole paragraph, whatever the start point
else if(x.unitEnd||x.role==='ts')q.push({type:'para',text:pt,a:pa,b:g}); // link the finished IQTVE into the paragraph
else if(g-pa>=2&&rnd()<.2)fresh.push({type:'para',text:pt,a:pa,b:g}); // now and then: the paragraph so far, mid-IQTVE
}
// the last two IQTVEs together, at the end of one
if(x.unitEnd&&us>pa){let ps=us-1;while(ps>pa&&!SENTS[ps-1].unitEnd)ps--;if(rnd()<.5)fresh.push({type:'mix',kind:'units',text:rangeText(ps,g),a:ps,b:g})}
// this sentence with the one before it
if(g-1>=floor&&SENTS[g-1].p===x.p&&SENTS[g-1].role!=='figure'&&g-1>=us&&rnd()<.25)fresh.push({type:'mix',kind:'pair',text:rangeText(g-1,g),a:g-1,b:g});
// the hand-over between paragraphs: the end of the last one into the start of this one
if(x.s===0&&x.p>0&&PSTART[x.p]-1>=floor&&rnd()<.6)fresh.push({type:'mix',kind:'bridge',text:rangeText(PSTART[x.p]-1,g),a:PSTART[x.p]-1,b:g});
// carry on from a random earlier sentence (shown), recalling what comes next
if(g-floor>=3&&rnd()<.3){const k=floor+Math.floor(rnd()*(g-1-floor)),e=Math.min(g-1,k+(SENTS[k+1].wc<12?2:1));
  if(k+1<=e&&SENTS[k].role!=='figure')fresh.push({type:'mix',kind:'cont',cue:SENTS[k].text,text:rangeText(k+1,e),a:k+1,b:e})}
// an earlier paragraph in full, at a topic sentence or the end of a paragraph
if((x.role==='ts'||last)&&x.p>SENTS[floor].p&&rnd()<.3){const pp=SENTS[floor].p+Math.floor(rnd()*(x.p-SENTS[floor].p)),a0=Math.max(PSTART[pp],floor),b0=PSTART[pp]+PARAS[pp].length-1;
  if(b0>a0)fresh.push({type:'mix',kind:'oldpara',text:rangeText(a0,b0),a:a0,b:b0})}
for(const t of fresh.sort(()=>rnd()-.5).slice(0,2))q.push(t);
// spaced practice for figures: at the end of a paragraph, now and then write an earlier figure again
if(last){const figs=[];for(let k=0;k<g;k++)if(SENTS[k].role==='figure'&&(S.learned[k]||k>=floor))figs.push(k);
  if(figs.length&&rnd()<.6){const f=figs[Math.floor(rnd()*figs.length)];q.push({type:'figure',fig:SENTS[f].fig,text:SENTS[f].text,a:f,b:f,review:true})}}
// discursive motif drill: this sentence echoes a phrase from an earlier paragraph; recall where it first came up
if(x.echo&&SENTS[x.echo.first]&&(S.learned[x.echo.first]||x.echo.first>=floor)){const f=x.echo.first;q.push({type:'motif',text:SENTS[f].text,a:f,b:f,phrase:origPhrase(SENTS[f].text,x.echo.k)})}
if(SET.essay&&g>floor){
  const n=words(floor,g),plen=PARAS[x.p].length,mid=plen>=6&&x.s===Math.floor(plen/2);
  const roll=rnd(),want=n<=320?(last||(x.cp&&roll<.5)):last?(n<=650||roll<.7):mid?roll<.5:false;
  if(want)q.push({type:'essay',text:rangeText(floor,g),a:floor,b:g});
}
const out=[];
for(const t of q){
const prev=out[out.length-1];
if(prev&&!t.rep&&prev.text===t.text)continue;
if((t.type==='essay'||t.type==='mix')&&out.some(o=>(o.type==='para'||o.type==='unit'||o.type==='sent'||o.type==='mix')&&o.text===t.text))continue;
if((t.type==='unit'||(t.type==='para'&&!t.rep))&&out.some(o=>o.type==='sent'&&o.text===t.text))continue;
if(t.type==='para'&&!t.rep&&out.some(o=>o.type==='unit'&&o.text===t.text))continue;
if(t.type!=='figure'&&!tokens(t.text).length)continue; // a recall that would hold only figures: nothing to type
out.push(t);
}
out.forEach(t=>t.T=tokens(t.text));
return out;
}
Object.assign(E,{rangeText:rangeTextCtx,buildQueue});
})(typeof globalThis!=='undefined'?(globalThis.RecallEngine=globalThis.RecallEngine||{}):this.RecallEngine=this.RecallEngine||{});
if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.RecallEngine;
