import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { onCall } from 'firebase-functions/v2/https';
import { contextFor } from './context.js';

initializeApp();
const db = getFirestore();
const openRouterKey = defineSecret('OPENROUTER_API_KEY');
let entries;

async function lookup(word) {
  const published = await db.collection('dictionaryEdits').doc(word).get();
  if (published.exists) return published.get('deleted') ? null : published.get('senseEn');
  entries ??= new Map(JSON.parse(readFileSync(new URL('./lexicon.json', import.meta.url))));
  return entries.get(word);
}

function reserve() {
  const day = new Date().toISOString().slice(0,10);
  const ref = db.collection('aiQuota').doc(day);
  return db.runTransaction(async tx => {
    const used = (await tx.get(ref)).data()?.used ?? 0;
    if (used >= 50) return false;
    tx.set(ref, { used: used + 1 });
    return true;
  });
}

export const dictionaryContext = onCall({
  region: 'us-central1', maxInstances: 2, timeoutSeconds: 30,
  enforceAppCheck: true, secrets: [openRouterKey],
  cors: ['https://zolai-dictionary.web.app', 'https://zolai-dictionary.firebaseapp.com'],
}, request => contextFor(request.data, { lookup, reserve, secret: () => openRouterKey.value() }));
