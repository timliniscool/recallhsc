'use strict';
/* Every formula in the Maths banks (app/maths/bank-*.json) typesets with the app's KaTeX and macros. A few still fail
   from typos in the sources (see tools/maths-katex-check.cjs for the list); this keeps that number from growing. */
const test=require('node:test'),assert=require('node:assert');
const fs=require('fs'),path=require('path');
const APP=path.join(__dirname,'..','..','app');
const LIMIT=0; // every formula in every bank renders, and no LaTeX is left in the text: any new problem fails this test

test('Maths banks: formulas KaTeX can\'t typeset and LaTeX left in the text stay at or below '+LIMIT,()=>{
  const katex=require(path.join(APP,'js','vendor','katex-0.16.11','katex.min.js'));
  const src=fs.readFileSync(path.join(APP,'js','maths','maths.js'),'utf8');
  const MACROS=Function('return '+src.match(/const MACROS=(\{[\s\S]*?\});/)[1])();
  const un=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  let n=0;const bad=[];
  for(const f of fs.readdirSync(path.join(APP,'maths')).filter(f=>/^bank-.*\.json$/.test(f))){
    for(const q0 of JSON.parse(fs.readFileSync(path.join(APP,'maths',f),'utf8')).questions){
      // as the page's renderer sees it: a money $ sits in its own element; \$ inside a formula is escaped
      const q={...q0,body:q0.body.replace(/<span class="mq-usd">\$<\/span>/g,'USD')};
      // LaTeX left in the text (outside any formula) shows as raw commands
      const left=q.body.replace(/\\\[[\s\S]*?\\\]|(?<!\\)\$(?:\\.|[^$\\])+\$/g,'').match(/\\[a-zA-Z]+/g);if(left)bad.push(f+' '+q.id+': LaTeX left in text '+[...new Set(left)].slice(0,4).join(' '));
      for(const m of q.body.match(/\\\[[\s\S]*?\\\]|(?<!\\)\$(?:\\.|[^$\\])+\$/g)||[]){
        n++;const d=m[0]==='\\';
        try{katex.renderToString(un(d?m.slice(2,-2):m.slice(1,-1)),{throwOnError:true,displayMode:d,strict:'ignore',macros:Object.assign({},MACROS)})}
        catch(e){bad.push(f+' '+q.id+': '+e.message.slice(0,80))}
      }}
  }
  assert.ok(n>1000,'formulas found: '+n);
  assert.ok(bad.length<=LIMIT,bad.length+' formulas fail (limit '+LIMIT+'):\n'+bad.slice(0,60).join('\n'));
});

test('Maths banks: part labels and other attributes hold no LaTeX (they are shown as plain text)',()=>{
  const bad=[];
  for(const f of fs.readdirSync(path.join(APP,'maths')).filter(f=>/^bank-.*\.json$/.test(f)))
    for(const q of JSON.parse(fs.readFileSync(path.join(APP,'maths',f),'utf8')).questions)
      for(const m of q.body.matchAll(/\s(data-[a-z]+|alt|title)="([^"]*)"/g))if(/[\\$]/.test(m[2]))bad.push(f+' '+q.id+' '+m[1]+'="'+m[2]+'"');
  assert.deepStrictEqual(bad,[]);
});
