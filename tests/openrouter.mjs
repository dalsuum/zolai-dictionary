import test from 'node:test';
import assert from 'node:assert/strict';
import { readDrafts } from '../app/drafts.js';
const row = {format:'zolai-draft-v1',word:'hi',count:10,
  examples:[{id:'1',ctd:'Hi.',eng:'Example',mya:'ဥပမာ'}],
  draft:{pos:-1,status:'uncertain',en:'test',my:'ဥပမာ',reason:'check'}};
test('reads an unverified suggestion',()=>{
  assert.equal(readDrafts(JSON.stringify(row)).forms[0].draft.pos,-1);
});
test('rejects unsafe, mismatched and duplicate drafts',()=>{
  for (const change of [{word:'other'},{draft:{...row.draft,en:'<img>'}},{draft:{...row.draft,status:'verified'}}])
    assert.throws(()=>readDrafts(JSON.stringify({...row,...change})));
  assert.throws(()=>readDrafts([row,row].map(x=>JSON.stringify(x)).join('\n')));
});
