import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

// NOTE: Firebase の Web 設定は秘匿情報ではなく、実質的な防御は firestore.rules 側で行う。
// （他のミニアプリと同様に、この値はコミットして良い）
const firebaseConfig = {
  apiKey: 'AIzaSyAa-D8AgP02IP-tTvbTkDp5v8JpfBvx3z0',
  authDomain: 'hajimete-chokin.firebaseapp.com',
  projectId: 'hajimete-chokin',
  storageBucket: 'hajimete-chokin.firebasestorage.app',
  messagingSenderId: '970781736555',
  appId: '1:970781736555:web:8576a8557cfe3667063b2e',
};

export const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
