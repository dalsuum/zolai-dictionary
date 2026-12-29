import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  getDoc, getDocs, setDoc, doc, collection, writeBatch, serverTimestamp, deleteDoc,
  setLogLevel,
} from 'firebase/firestore';
import { revisionPair } from '../app/edits.js';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Use npm run test:rules');
setLogLevel('silent');
const env = await initializeTestEnvironment({
  projectId: 'demo-zolai', firestore: { rules: await readFile('firestore.rules', 'utf8') },
});
after(() => env.cleanup());
const guest = env.unauthenticatedContext().firestore();
const reader = env.authenticatedContext('reader').firestore();
const admin = env.authenticatedContext('editor', { admin: true }).firestore();
const other = env.authenticatedContext('other', { admin: true }).firestore();

function pair(db, input = { word: 'Tui', senseEn: 'Water', senseMy: 'ရေ' }) {
  const auditRef = doc(collection(db, 'editAudit'));
  const data = revisionPair(input, 'editor', auditRef.id, serverTimestamp());
  const editRef = doc(db, 'dictionaryEdits', data.key);
  const commit = () => writeBatch(db).set(editRef, data.published).set(auditRef, data.audit).commit();
  return { ...data, auditRef, editRef, commit };
}

test('legacy configuration, corrections and backend state stay private', async () => {
  for (const db of [guest, reader, admin]) {
    for (const path of ['config/site','edits/tui','aiQuota/2026','users/editor']) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), { admin: true }));
    }
    await assertFails(getDocs(collection(db, 'edits')));
  }
});

test('only a boolean admin claim can publish', async () => {
  for (const db of [guest, reader, env.authenticatedContext('editor',{ admin:'true' }).firestore()]) {
    await assertFails(pair(db).commit());
  }
});

test('admin can publish and readers see only dictionary content', async () => {
  const change = pair(admin);
  await assertSucceeds(change.commit());
  const result = await assertSucceeds(getDocs(collection(guest,'dictionaryEdits')));
  assert.equal(result.size,1);
  const data = result.docs[0].data();
  assert.equal(data.senseMy,'ရေ');
  assert.ok(!('editedBy' in data) && !('actor' in data));
  await assertSucceeds(getDoc(change.auditRef));
  for (const db of [reader, guest, other]) {
    await assertFails(getDoc(doc(db,'editAudit',change.auditRef.id)));
    await assertFails(getDocs(collection(db, 'editAudit')));
  }
  await assertFails(change.commit());
  await assertFails(deleteDoc(change.auditRef));
  await assertFails(deleteDoc(change.editRef));
  await assertSucceeds(pair(admin,{ word:'Tui', senseEn:'Water (noun)' }).commit());
  await assertSucceeds(pair(admin,{ word:'Tui', deleted:true }).commit());
  const hidden = (await getDoc(doc(guest,'dictionaryEdits/tui'))).data();
  assert.equal(hidden.deleted,true);
  assert.equal(hidden.senseEn,'');
});

test('a private audit and a matching revision are required together', async () => {
  const change = pair(admin);
  await assertFails(setDoc(change.editRef, change.published));
  await assertFails(setDoc(change.auditRef, change.audit));
  for (const invalid of [{ actor: 'someone' }, { key:'other' }, { deleted:true }, { at: new Date(0) }]) {
    const c = pair(admin);
    Object.assign(c.audit, invalid);
    await assertFails(c.commit());
  }
});

test('reject extra identity fields, missing values and malformed data', async () => {
  for (const invalid of [{editedBy:'editor'}, {actor:'editor'}, {notes:3}, {senseEn:''},
    {notes:'x'.repeat(2001)}, {wrte:42}, {word:'Inn'}, {editedAt:new Date(0)}]) {
    const c = pair(admin);
    Object.assign(c.published, invalid);
    await assertFails(c.commit());
  }
  const c = pair(admin);
  delete c.published.senseMy;
  await assertFails(c.commit());
});
