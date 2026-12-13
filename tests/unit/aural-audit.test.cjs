'use strict';
/* tools/aural-audit.cjs: the library's hidden flags match what the audit finds (run it with --mark after editing the
   library), and the note counter reads the compact notation. */
const test=require('node:test'),assert=require('node:assert');
const A=require('../../tools/aural-audit.cjs'),LIB=require('../../app/js/aural/library.json');

test('the note counter: pitches count; rests, blanks and rhythm-only heads do not',()=>{
  assert.strictEqual(A.notes('R | R | A4h _ | _'),1);
  assert.strictEqual(A.notes('Xq. Xe Xh Xq | _ | re rs'),0);
  assert.strictEqual(A.notes('C#5q Bb4e. F##3s | 3(G4e A4e B4e)'),6);
});
test('every excerpt the audit flags is hidden in the library, and no other',()=>{
  const bad=new Set(A.audit(LIB).filter(x=>x.why.length).map(x=>x.id));
  const hidden=new Set(LIB.items.filter(x=>x.hidden).map(x=>x.id));
  assert.deepStrictEqual([...hidden].sort(),[...bad].sort());
});
