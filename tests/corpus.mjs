import test from 'node:test';
import assert from 'node:assert/strict';
import { scan, missing, requireAbsent } from '../app/corpus.js';

test('counts Tedim only, preserving examples and joining spelling variants', () => {
  const row = {id:'1', ctd:"Ke’n ke'n CI‑IN ci-in. Á á", eng:'English', verified:true};
  const {forms} = scan('\uFEFF' + JSON.stringify(row) + '\r\n');
  assert.equal(forms.length, 3);
  assert.ok(forms.every(x => x.count === 2 && x.ref === '1' && x.sentence === row.ctd));
  const base = Object.freeze([{word:'Ke’n'}]);
  assert.deepEqual(missing(forms, base, ['ci-in']).map(x => x.word), ['á']);
  assert.throws(() => missing(forms, [], []));
});

test('rejects invalid or empty input with no partial results', () => {
  for (const text of ['', '{}', '{"ctd":"a"}\n!', '{"ctd":42}']) assert.throws(() => scan(text));
});

test('transaction rejects existing or hidden entries including apostrophe variants', async () => {
  const tx = { get: async key => ({exists: () => ['a','ke’n'].includes(key)}) };
  for (const word of ['a', "ke'n"]) await assert.rejects(requireAbsent(tx, x => x, word));
  await requireAbsent(tx, x => x, 'hoih');
});
