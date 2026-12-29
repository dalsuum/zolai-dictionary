import { requireAbsent } from './corpus.js';
import { app } from './firebase.js';
import { revisionPair } from './edits.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  collection, doc, getDocsFromServer, runTransaction, getFirestore, onSnapshot, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const db = getFirestore(app);
const edits = collection(db, 'dictionaryEdits');

export class FirestoreSync {
  startListening(onUpdate) {
    this.stopListening();
    this._unsub = onSnapshot(edits, snapshot => {
      onUpdate(new Map(snapshot.docs.map(d => [d.id, d.data()])));
    }, () => console.warn('Live corrections are temporarily unavailable.'));
  }

  stopListening() {
    this._unsub?.();
    this._unsub = null;
  }

  async serverKeys() {
    return (await getDocsFromServer(edits)).docs.map(d => d.id);
  }

  async saveEdit(word, payload, createOnly = false) {
    const user = getAuth(app).currentUser;
    if (!user || (await user.getIdTokenResult()).claims.admin !== true) {
      throw new Error('Admin access required.');
    }
    const auditRef = doc(collection(db, 'editAudit'));
    const { key, published, audit } = revisionPair(
      { ...payload, word }, user.uid, auditRef.id, serverTimestamp(),
    );
    if (createOnly) {
      return runTransaction(db, async transaction => {
        await requireAbsent(transaction, id => doc(edits, id), key);
        transaction.set(doc(edits, key), published);
        transaction.set(auditRef, audit);
      });
    }
    const batch = writeBatch(db);
    batch.set(doc(edits, key), published);
    batch.set(auditRef, audit);
    await batch.commit();
  }

  markDeleted(word) { return this.saveEdit(word, { deleted: true }); }
}
