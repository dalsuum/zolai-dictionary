import { app } from './firebase.js';
import {
  getAuth, GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

// The UI follows token refreshes. Firestore independently checks the admin claim.
export class AuthService {
  onAuthChange(callback) {
    let generation = 0;
    let denial = '';
    return onIdTokenChanged(auth, async user => {
      const current = ++generation;
      if (!user) {
        callback(null, denial);
        denial = '';
        return;
      }
      let allowed = false;
      try {
        allowed = (await user.getIdTokenResult()).claims.admin === true;
      } catch { /* Unverified sessions cannot enter the admin UI. */ }
      if (current !== generation || user !== auth.currentUser) return;
      if (allowed) {
        callback(user);
        return;
      }
      denial = 'Admin access required. Sign in again after a role change.';
      callback(null, denial);
      await signOut(auth).catch(() => {});
    });
  }

  async signIn() {
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      throw new Error(err.code === 'auth/popup-closed-by-user'
        ? 'Sign-in cancelled.' : 'Google sign-in failed. Please try again.');
    }
  }

  signOut() { return signOut(auth); }
}
