import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { publicEdit, revisionPair } from '../app/edits.js';
import { aiEnabled, requestContext } from '../app/context.js';
import { contextFor } from '../functions/context.js';

const read = path => readFileSync(path, 'utf8');
test('allowlist legacy fields and clear deleted content', () => {
  const legacy = { word:'Tui', senseEn:' Water ', editedBy:'private', updatedBy:'private',
    aiApiKey:'private', editor:'private' };
  const { published, audit } = revisionPair(legacy, 'editor', 'test', 1);
  assert.equal(published.senseEn,'Water');
  assert.equal(JSON.stringify(published).includes('private'),false);
  assert.equal(audit.actor,'editor');
  assert.equal(publicEdit({ ...legacy, deleted:true }).senseEn,'');
  assert.throws(() => publicEdit({ ...legacy, word:'a/b' }));
});

test('Spark mode never initiates an AI request', async () => {
  assert.equal(aiEnabled, false);
  await assert.rejects(requestContext('Tui'), /disabled/);
});

test('only known headwords can reach the fixed upstream model, subject to quota', async () => {
  const calls = [];
  const deps = {
    lookup: async key => key === 'tui' ? 'Water' : null,
    reserve: async () => true, secret: () => 'test-credential',
    send: async (url, opts) => {
      calls.push({ url, ...opts });
      return { ok:true, json:async () => ({ choices:[{ message:{content:'Context'} }] }) };
    },
  };
  for (const data of [null, {word:'tui', prompt:'abc'}, {word:'tui', model:'other'}, {word:'unknown'}, {word:'a/b'}]) {
    await assert.rejects(contextFor(data, deps));
  }
  await assert.rejects(contextFor({word:'Tui'}, {...deps, reserve:async()=>false}));
  assert.equal(calls.length,0);
  assert.deepEqual(await contextFor({word:'Tui'}, deps),{text:'Context'});
  assert.equal(calls[0].headers.Authorization,'Bearer test-credential');
  assert.equal(JSON.parse(calls[0].body).model,'openrouter/free');
  assert.match(calls[0].body,/Water/);
  assert.doesNotMatch(calls[0].body,/test-credential/);
  await assert.rejects(contextFor({word:'Tui'}, { ...deps, send:async()=>{throw new Error('test-credential');} }),
    e => e.code === 'unavailable' && !e.message.includes('test-credential'));
});

test('legacy keys are removed without reading their values', () => {
  const removed = [];
  runInNewContext(read('app/cleanup.js'), { localStorage: { removeItem(k) { removed.push(k); } } });
  assert.ok(removed.includes('ai_api_key'));
  assert.ok(removed.includes('ai_model'));
  runInNewContext(read('app/cleanup.js'), {});
});

test('analytics accepts only aggregate integers from the parent page', () => {
  let receive;
  const parent = {};
  const window = { parent, addEventListener: (type, cb) => { receive = cb; } };
  const document = { createElement: () => ({}), head: { appendChild() {} } };
  const location = { origin:'https://zolai-dictionary.web.app' };
  runInNewContext(read('app/counts.js'), { window, document, location });
  const msg = { source: parent, origin: location.origin, data: { searches:2,views:1, term:'private' } };
  receive({ ...msg, origin:'https://invalid.example' });
  receive({ ...msg, data:{ searches:'private',views:0 } });
  receive(msg);
  assert.equal(window.dataLayer.filter(args => args[0] === 'event').length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(window.dataLayer.at(-1)[2])), {search_count:2,view_count:1});
  assert.doesNotMatch(JSON.stringify(window.dataLayer), /private/);
  assert.doesNotMatch(read('admin.html')+read('app/admin.js'), /gtag|analytics|ai_api_key/i);
});

test('client has no direct provider or legacy configuration access', () => {
  const client = readdirSync('app').map(f=>read('app/'+f)).join('\n');
  assert.doesNotMatch(client, /openrouter\.ai|aiApiKey|editedBy|updatedBy|@gmail\.com|search_term|search_query/i);
  assert.doesNotMatch(read('app/index.js'), /countSearch\([^)]+\)|countView\([^)]+\)/);
  assert.equal(JSON.parse(read('firebase.json')).hosting.public, 'public');
});
