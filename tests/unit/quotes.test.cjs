/* Mixed quote marks: an essay pasted from several places opens a quotation with a curly “ and closes it with a
   straight " (or the reverse). The sentences after it must still split (a student report: four sentences merged). */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {E}=require('../helpers/engine.cjs');

const REPORTED='Indeed, the oxymoronic portrayal of life as “a continual series of beginnings" underscores the necessity for perpetual growth toward “the mystery of what we have not yet become,” suggesting that the authentic self lies beneath every form society has imposed. Further, in contrasting “emptiness” that “feeds the spirit,” Malouf reveals that peace is what remains. Moreover, the imagery of “useless pebbles” that “flare up as butterflies,” literalises Ovid’s poetics. Indeed, Malouf’s concluding anaphora “It is summer. It is spring… I am there," collapses season, age and time into a single self.';

test('curly open + straight close: every sentence still splits',()=>{
  assert.deepEqual(E.splitSentences(REPORTED).map(s=>s.slice(0,12)),['Indeed, the ','Further, in ','Moreover, th','Indeed, Malo']);
});
test('straight open + curly close splits too',()=>{
  assert.deepEqual(E.splitSentences('He wrote "the end of it all” and smiled. It was over.'),['He wrote "the end of it all” and smiled.','It was over.']);
});
test('a straight quotation nested inside a curly one is unchanged',()=>{
  assert.deepEqual(E.splitSentences('He wrote “she said "stop" and left.” Then he went home. Done.'),['He wrote “she said "stop" and left.”','Then he went home.','Done.']);
});
test('a quoted sentence inside a quotation does not split the quotation',()=>{
  assert.equal(E.splitSentences('She cries “Out. Out, I say!" and the audience recoils.').length,1);
});
