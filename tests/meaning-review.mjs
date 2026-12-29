import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DictionaryService} from '../app/dictionary.js';
import {parseExam} from '../app/utils.js';
import {highlightEnglish,pairedQueries} from '../app/example-highlight.js';
import {reviewable} from '../app/corpus.js';
const db=JSON.parse(readFileSync(new URL('../db/words.json',import.meta.url)));
const svc=new DictionaryService();
svc._buildIndex(db.words,db.senses,db.synset);

test('pending excerpts never occupy the meaning field',()=>{
  for(const {word} of db.words){
    const senses=svc.sensesFor(word);
    if(!senses.some(s=>s.needsReview)) continue;
    for(const s of senses){
      assert.equal(s.sense,'',word);
      assert.ok(typeof s.excerpt === 'string',word);
    }
  }
});
test('English and Burmese reverse searches and example highlighting',()=>{
  for(const [term,word] of [['demon','dawi'],['နတ်ဆိုး','dawi'],['horse','sakol'],['lion','humpinelkai'],['pig','vok'],['water','Tui']])
    assert.equal(svc.search(term)[0].word.word,word);
  const en=svc.sensesFor('dawi')[0];
  assert.equal(pairedQueries('dawi',en.suggestion,'dawi').english,'"Demon"');
  const {zolai,translation}=parseExam(en.exam);
  assert.match(highlightEnglish(translation,'dawi','dawi',en.suggestion,zolai),/>devils<\/mark>/);
});
test('only unreviewed base entries accept repair drafts, overlays always win',()=>{
  const forms=['vok','aana','tui','dawi','topa','sakol','unknownnewword'].map(word=>({word,draft:{}}));
  const found=reviewable(forms,db,new Set(['sakol']));
  assert.deepEqual(found.map(x=>x.word),['dawi','topa','unknownnewword']);
  assert.equal(found[1].repair,'Topa');
  assert.ok(found[1].originalExample);
  assert.deepEqual(reviewable([{word:'dawi'}],db,[]),[]);
  svc.applyOverlay(new Map([['dawi',{word:'dawi',senseEn:'Editor definition',senseMy:'နတ်ဆိုး',wrte:0}]]));
  assert.equal(svc.sensesFor('dawi')[0].sense,'Editor definition');
  assert.equal(svc.sensesFor('dawi')[0].needsReview,undefined);
});
