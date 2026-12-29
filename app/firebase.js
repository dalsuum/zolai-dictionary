import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';

// Public Firebase web app identifiers. Authorization is enforced by Firestore rules.
const firebaseConfig = {
  apiKey:            'AIzaSyCbDaQbsRETHjUVzUiJnr7IBNI_lbISfv0',
  authDomain:        'zolai-dictionary.firebaseapp.com',
  projectId:         'zolai-dictionary',
  storageBucket:     'zolai-dictionary.firebasestorage.app',
  messagingSenderId: '677623846772',
  appId:             '1:677623846772:web:4d4b2b5e354dd532263e21',
};

export const app = initializeApp(firebaseConfig);
