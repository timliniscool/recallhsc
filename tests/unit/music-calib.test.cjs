/* "Train the reader on my writing" (js/music/calib.js): the prompts follow the student's figures, ink is split into
   one sample per box in staff-space units, and the exported file has the documented shape and name. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../../app/js/music/calib.js');

const n=(step,oct,alter=0)=>({step,oct,alter,tie:false});
const FIG={id:'f1',time:[6,8],key:0,bars:1,staves:[{name:'Cello',clef:'bass',bars:[[{dur:'q',dots:0,dyn:'pp',art:'tenuto',notes:[n('B',2,-2)]},{dur:'16',dots:0,rest:true}]]}]};

test('the prompts cover the core symbols, then what the figures use, with no repeats',()=>{
  const p=C.plan([FIG]),labels=p.map(x=>x.label);
  assert.equal(new Set(labels).size,labels.length);
  for(const c of ['quarter_note','half_note','eighth_note','sharp','flat','natural','treble_clef','tremolo_3','grace_slash','notehead_diamond'])assert.ok(labels.includes(c),c);
  for(const c of ['bass_clef','dyn_pp','tenuto','double_flat','rest_sixteenth','digit_6','digit_8'])assert.ok(labels.includes(c),'from the figure: '+c);
  assert.ok(p.every(x=>x.text&&typeof x.text==='string'));
  // without figures: the core and the extras only
  const q=C.plan({});assert.ok(q.length>=30&&q.length<=45);assert.ok(!q.some(x=>x.label==='bass_clef'));
  // keeps the writing under 15 minutes: at most ~45 prompts of REPS symbols
  assert.ok(p.length*C.REPS<=200);
});

test('ink is split into one sample per box, in staff spaces from the box edge',()=>{
  const W=C.BOXW,x0=C.X0;
  const s=(x,y)=>[[x,y],[x+.5,y+.2],[x+.9,y+1]];
  const boxes=C.assignToBoxes([s(x0+1,1),s(x0+W+2,2),s(x0+W+2.5,0.5),s(x0+3*W+1,3),s(-5,0)],C.REPS,W,x0);
  assert.deepEqual(boxes.map(b=>b.length),[1,2,0,1]);
  assert.deepEqual(boxes[0][0][0],[1,1]);                      // shifted to the box's left edge, y unchanged
  assert.ok(Math.abs(boxes[1][0][0][0]-2)<1e-9);
});

test('the export has samples labelled by their prompt, figures with their layout, and a dated file name',()=>{
  const prompts=C.plan([FIG]);
  const k=prompts.findIndex(p=>p.label==='flat');
  const ink=[[[C.X0+1,1],[C.X0+1.2,3]],[[C.X0+C.BOXW+1,1],[C.X0+C.BOXW+1.1,3]]];
  const st={prompts,rows:{[k]:ink,99:[]},figures:[{id:'f1',label:'Fig. 1',figure:FIG,layout:{W:20,H:8,systems:[]},strokes:[[[1,1],[2,2]]]},{id:'f2',strokes:[]}]};
  const d=new Date(2026,11,5,16,4);
  const x=C.buildExport(st,d);
  assert.equal(x.format,'recallhsc-music-samples');assert.equal(x.version,1);
  assert.deepEqual(x.samples.map(s=>[s.label,s.rep]),[['flat',0],['flat',1]]);
  assert.equal(x.figures.length,1);assert.equal(x.figures[0].label,'Fig. 1');
  assert.match(x.units,/staff spaces/);
  assert.equal(C.fileName(d),'recallhsc-music-samples-20261205-1604.json');
  JSON.parse(JSON.stringify(x));
});
