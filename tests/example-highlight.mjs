import test from 'node:test';
import assert from 'node:assert/strict';
import {highlightEnglish as hl} from '../app/example-highlight.js';
test('partial Tedim query highlights a phrase specific to its verse',()=>{
  const sample = 'after that ye were come forth out of Egypt.';
  assert.match(hl(sample,'LAI','lai-un','Remember what Amalek did','paikhiat lai-un lampi'),/>ye were<\/mark>/);
  assert.equal(hl('ye were','lai','lai-un','','lai-un'),'ye were');
});
test('glosses match whole words and literal English queries still work',()=>{
  assert.match(hl('I have a book.','kei','Kei','I / me','Kei-in'),/>I<\/mark>/);
  assert.equal(hl('Look inside','ah','ah','in','ah'),'Look inside');
  assert.equal(hl('Ye were there','"ye were"','lai-un','','lai-un'),'<mark>Ye were</mark> there');
});
test('association fallback and escaped output',()=>{
  const html = hl('<b>God</b>','pas','Pasian','A long unrelated passage from a verse','Pasian in');
  assert.match(html,/&lt;b&gt;<mark[^>]*>God<\/mark>/);
  assert.ok(!html.includes('<b>'));
  assert.equal(hl('God','xyz','Pasian','','Pasian'),'God');
});
