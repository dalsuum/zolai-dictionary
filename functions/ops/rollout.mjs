import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { publicEdit, revisionPair } from '../../app/edits.js';
import { isDeepStrictEqual } from 'node:util';

const mode = process.argv[2];
const projectId = 'zolai-dictionary';
const email = process.env.ADMIN_EMAIL?.trim();
if (!email || !['check','apply','verify'].includes(mode) ||
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Set ADMIN_EMAIL privately and choose check, apply or verify for the live project.');
}

const app = initializeApp({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);
async function run() {
  const user = await auth.getUserByEmail(email);
  if (user.disabled || !user.emailVerified ||
      !user.providerData.some(p => p.providerId === 'google.com' &&
        p.email?.toLowerCase() === email.toLowerCase())) {
    throw new Error('Expected an enabled and verified Google account.');
  }
  // Do not request secret settings, editor emails or any other legacy metadata.
  const source = await db.collection('edits').select(
    'word', 'wrte', 'senseEn', 'senseMy', 'exam', 'notes', 'deleted',
  ).get();
  const target = db.collection('dictionaryEdits');
  const existing = await target.get();
  const previous = new Map(existing.docs.map(d => [d.id, d.data()]));
  const keys = new Set();
  const pending = [];
  for (const snapshot of source.docs) {
    const edit = publicEdit(snapshot.data());
    const key = edit.word.toLowerCase();
    if (keys.has(key)) throw new Error('Duplicate legacy edit. Review the source before retrying.');
    keys.add(key);
    if (previous.has(key)) {
      if (!isDeepStrictEqual(publicEdit(previous.get(key)), edit)) {
        throw new Error('A published edit differs. Stop and reconcile it manually.');
      }
    } else {
      pending.push(edit);
    }
  }
  for (const [key, row] of previous) {
    const { editedAt, revision, ...fields } = row;
    if (!editedAt || !/^[a-zA-Z0-9]{20}$/.test(revision) ||
        key !== fields.word.toLowerCase() || !isDeepStrictEqual(fields,publicEdit(fields))) {
      throw new Error('Unexpected published fields. Review the target before deployment.');
    }
  }
  const enabled = user.customClaims?.admin === true;
  console.log('Verified Google admin account. Claim active:', enabled,
    'legacy edits:', source.size, 'published:', existing.size, 'pending:', pending.length);
  if (mode === 'check') return;
  if (mode === 'verify') {
    if (!enabled || pending.length) throw new Error('Incomplete rollout.');
    return;
  }
  if (!enabled) {
    await auth.setCustomUserClaims(user.uid, { ...user.customClaims, admin: true });
    if ((await auth.getUser(user.uid)).customClaims?.admin !== true) throw new Error('Role verification failed.');
  }
  for (const edit of pending) {
    const auditRef = db.collection('editAudit').doc();
    const pair = revisionPair(edit, user.uid, auditRef.id, FieldValue.serverTimestamp());
    // Record who imported this revision. The original history stays private.
    await db.batch().create(target.doc(pair.key), pair.published)
      .create(auditRef, { ...pair.audit, imported: true }).commit();
  }
  console.log('Admin claim confirmed. Imported corrections:', pending.length);
}

try {
  await run();
} catch (err) {
  console.error('Rollout stopped.', err.code ?? err.message);
  process.exitCode = 1;
} finally {
  await deleteApp(app);
}
