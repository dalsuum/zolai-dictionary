import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DictionaryService} from '../app/dictionary.js';
import {parseExam} from '../app/utils.js';
import {highlightEnglish, pairedQueries} from '../app/example-highlight.js';

const base = JSON.parse(readFileSync(new URL('../db/words.json',import.meta.url)));
const svc = new DictionaryService();
svc._buildIndex(base.words,base.senses,base.synset);
for (const [word,label,my] of [['vok','Pig','ဝက်'],['vokte','Pigs','ဝက်များ']]) {
  test(word+' has searchable bilingual meanings and a matching English example',()=>{
    const [en,mm] = svc.sensesFor(word);
    assert.equal(en.sense,label+' / swine');
    assert.equal(mm.sense,my);
    assert.equal(svc.search(label.toLowerCase())[0].word.word,word);
    const {zolai,translation} = parseExam(en.exam);
    for (const q of [word,label.toLowerCase(),'swine']) {
      assert.match(highlightEnglish(translation,q,word,en.sense,zolai),/>swine<\/mark>/);
    }
    assert.equal(pairedQueries(word,en.sense,word).english,'"'+label+'"');
    assert.equal(pairedQueries(word,en.sense,label).tedim,'"'+word+'"');
  });
}
test('unrelated English and partial queries keep literal highlighting',()=>{
  for (const q of ['vo','good']) assert.deepEqual(pairedQueries('vok','Pig / swine',q),{tedim:q,english:q});
});
