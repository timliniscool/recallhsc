const fs=require('fs'),path=require('path');const katex=require(path.resolve(process.argv[3]));
const M=eval('('+fs.readFileSync(path.resolve(process.argv[2],'..','js','maths','maths.js'),'utf8').match(/const MACROS=(\{[\s\S]*?\});/)[1]+')');const dir=process.argv[2];let n=0,bad=[];
for(const f of fs.readdirSync(dir).filter(f=>/^bank-.*\.json$/.test(f))){
  const b=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  for(const q of b.questions){const un=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
    for(const m of q.body.replace(/<span class="mq-usd">\$<\/span>/g,"USD").match(/\\\[[\s\S]*?\\\]|(?<!\\)\$(?:\\.|[^$\\])+\$/g)||[]){n++;const d=m[0]==='\\';const t=un(d?m.slice(2,-2):m.slice(1,-1));
      try{katex.renderToString(t,{throwOnError:true,displayMode:d,strict:'ignore',macros:Object.assign({},M)})}catch(e){bad.push([f,q.id,q.source+' '+(q.ref||''),e.message.slice(0,90),t.slice(0,70)])}}
    const txt=q.body.replace(/<span class="mq-usd">\$<\/span>/g,"").replace(/\\\[[\s\S]*?\\\]|(?<!\\)\$(?:\\.|[^$\\])+\$/g,'');const left=txt.match(/\\[a-zA-Z]+/g);if(left)bad.push([f,q.id,q.source,'LaTeX left in text: '+[...new Set(left)].slice(0,4).join(' '),'']);
  }}
console.log('formulas',n,'problems',bad.length);const c={};bad.forEach(b=>{const k=b[3].replace(/position \d+.*|at position.*/,'').slice(0,50);c[k]=(c[k]||0)+1});console.log(Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,15));
fs.writeFileSync(process.argv[4],bad.map(b=>b.join(' | ')).join('\n'));
