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

test('dense bars: original passages whose bars add up, as well-formed MusicXML, with labelled elements',()=>{
  assert.ok(C.DENSE.length>=3&&C.DENSE.length<=4);
  const DIV=12,DUR={h:24,q:12,'8':6,'16':3};
  const seen=new Set();
  for(const P of C.DENSE){
    let time=P.time;
    P.bars.forEach((bar,bi)=>{
      if(bar[0].time)time=bar[0].time;
      const tot=bar.reduce((a,e)=>a+(e.grace?0:Math.round(DUR[e.d]*(e.dot?1.5:1)*(e.tup?2/3:1))),0);
      assert.equal(tot,time[0]*DIV*4/time[1],P.id+' bar '+(bi+1));
    });
    const q=C.densePassage(P);
    // tags balance (a small well-formedness check)
    const stack=[];for(const m of q.xml.matchAll(/<(\/?)([a-z-]+)[^>]*?(\/?)>/g)){if(m[3])continue;if(m[1]){assert.equal(stack.pop(),m[2],P.id)}else stack.push(m[2])}
    assert.equal(stack.length,0);
    assert.match(q.xml,/<score-partwise/);
    for(const e of q.elements){assert.ok(typeof e.cls==='string'&&e.cls,P.id);assert.ok(e.bar===0||e.bar===1);seen.add(e.cls)}
    assert.deepEqual(q.elements.map(e=>e.order),q.elements.map((_,i)=>i));
    const f=C.denseFig(P);assert.equal(f.bars,2);
  }
  // together the passages cover what the student's quotations use
  for(const c of ['half_note','quarter_note','eighth_note','beam','beam_2','tuplet_bracket','sharp','flat','natural','double_flat','double_sharp',
    'tie_slur','dyn_pp','dyn_mf','dyn_ff','dyn_sfz','dyn_fp','cresc_hairpin','dim_hairpin','dot','accent','tenuto','marcato','tremolo_3','grace_slash',
    'notehead_diamond','alto_clef','bass_clef','treble_clef','text','fermata','trill','rest_eighth','ledger_line'])assert.ok(seen.has(c),c);
});

test('the export carries each dense-bars take with its MusicXML, elements and layout',()=>{
  const st={prompts:[],rows:{},figures:[],dense:{'d1:neat':{passage:'d1',take:'neat',strokes:[[[1,1],[2,2]]],layout:{W:30,H:9,systems:[]}},'d2:fast':{passage:'d2',take:'fast',strokes:[]}}};
  const x=C.buildExport(st,new Date(2026,11,5,18,0));
  assert.equal(x.dense.length,1);
  assert.equal(x.dense[0].take,'neat');assert.match(x.dense[0].musicxml,/<score-partwise/);assert.ok(x.dense[0].elements.length>20);
});
