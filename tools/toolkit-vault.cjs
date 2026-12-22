#!/usr/bin/env node
/* The NSBHS toolkit (Exam tips, Adaptation guide, Mod C exemplars, writing booklet) is stored ENCRYPTED in the repo
   (app/js/toolkit.vault.json), so it can't be read on GitHub or in the page source without the access password.
   The plain content lives only in private/toolkit/ on the maintainer's computer (git-ignored).

   node tools/toolkit-vault.cjs lock           encrypt private/toolkit/* into app/js/toolkit.vault.json
                                               (asks for the password; or set TOOLKIT_PASSWORD)
   node tools/toolkit-vault.cjs lock --out f   write the vault somewhere else (used by the tests)

   node tools/toolkit-vault.cjs add            put private/english/notes.json (the English notes and extra exemplars)
                                               into the vault that is already there, with its current password.
                                               Everything else in the vault stays; devices stay unlocked
   node tools/toolkit-vault.cjs add --vault f --from n   the same for another vault and notes file (used for testing)

   To change the toolkit: edit the files in private/toolkit/, then run lock again and commit app/js/toolkit.vault.json.
   To change the password: run lock with the new password. Students then enter the new one.
   Crypto: PBKDF2-SHA256 (600,000 rounds, random salt) -> AES-256-GCM (random IV), the same as js/toolkit.js uses. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.join(__dirname,'..'),PRIV=path.join(ROOT,'private','toolkit');
const ITER=600000;

function ask(q){
  return new Promise(res=>{
    if(process.env.TOOLKIT_PASSWORD)return res(process.env.TOOLKIT_PASSWORD);
    const rl=require('readline').createInterface({input:process.stdin,output:process.stdout,terminal:true});
    rl._writeToOutput=s=>{if(s.includes(q))process.stdout.write(s)}; // don't echo the password
    rl.question(q,a=>{rl.close();process.stdout.write('\n');res(a)});
  });
}

/* add the notes, and the exemplars that aren't there yet (same opening words = the same piece) */
const NOTES=path.join(ROOT,'private','english','notes.json');
const head=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,60);
function merge(content,add){
  content.notes=add.notes;
  const ex=content.docs.ex=content.docs.ex||[],have=new Set(ex.map(e=>head(e.text)));
  const fresh=(add.ex||[]).filter(e=>!have.has(head(e.text)));
  ex.push(...fresh);return fresh.length;
}
async function add(file,from){
  const v=JSON.parse(fs.readFileSync(file,'utf8')),notes=JSON.parse(fs.readFileSync(from,'utf8'));
  const pw=await ask('Toolkit access password: ');
  const key=crypto.pbkdf2Sync(pw.normalize('NFKC'),Buffer.from(v.salt,'base64'),v.iter,32,'sha256'),all=Buffer.from(v.data,'base64');
  let content;
  try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(v.iv,'base64'));d.setAuthTag(all.subarray(-16));content=JSON.parse(Buffer.concat([d.update(all.subarray(0,-16)),d.final()]).toString('utf8'))}
  catch(e){throw new Error('That password doesn’t open the toolkit. Nothing was changed.')}
  const n=merge(content,notes);
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
  v.data=Buffer.concat([c.update(JSON.stringify(content),'utf8'),c.final(),c.getAuthTag()]).toString('base64');v.iv=iv.toString('base64');
  fs.writeFileSync(file,JSON.stringify(v));
  console.log(`Added the English notes and ${n} new exemplar${n===1?'':'s'} to ${path.relative(ROOT,file)}.`);
}

async function lock(out){
  const read=f=>fs.readFileSync(path.join(PRIV,f),'utf8');
  const content={tips:read('tips.html'),adapt:read('adapt.html'),docs:JSON.parse(read('docs.json')),booklet:read('booklet.b64').trim()};
  if(fs.existsSync(NOTES))merge(content,JSON.parse(fs.readFileSync(NOTES,'utf8')));
  const pw=await ask('Toolkit access password: ');
  if(!pw||pw.length<6)throw new Error('Use a password of at least 6 characters.');
  const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);
  const key=crypto.pbkdf2Sync(pw.normalize('NFKC'),salt,ITER,32,'sha256');
  const c=crypto.createCipheriv('aes-256-gcm',key,iv);
  const data=Buffer.concat([c.update(JSON.stringify(content),'utf8'),c.final(),c.getAuthTag()]);
  const vault={v:1,kdf:'PBKDF2-SHA256',iter:ITER,salt:salt.toString('base64'),iv:iv.toString('base64'),data:data.toString('base64')};
  fs.writeFileSync(out,JSON.stringify(vault));
  console.log(`Locked the toolkit into ${path.relative(ROOT,out)} (${(data.length/1024).toFixed(0)} KB encrypted).`);
}

const [cmd,...rest]=process.argv.slice(2);
if(cmd==='lock'){const i=rest.indexOf('--out');lock(i>=0?path.resolve(rest[i+1]):path.join(ROOT,'app','js','toolkit.vault.json')).catch(e=>{console.error(e.message);process.exit(1)})}
else if(cmd==='add'){const o=(f,d)=>{const i=rest.indexOf(f);return i>=0?path.resolve(rest[i+1]):d};add(o('--vault',path.join(ROOT,'app','js','toolkit.vault.json')),o('--from',NOTES)).catch(e=>{console.error(e.message);process.exit(1)})}
else{console.log('Usage: node tools/toolkit-vault.cjs lock [--out file] | add');process.exit(1)}
