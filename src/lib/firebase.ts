import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOutFirebase = () => signOut(auth);

/**
 * Helper to call authenticated API routes using either an in-memory staff session
 * token (email/password login) or a short-lived Firebase ID token.
 */
export async function apiFetch(
  input: string,
  init: RequestInit = {},
  staffToken?: string | null
): Promise<Response> {
  const headers = new Headers(init.headers);

  if (staffToken) {
    headers.set('Authorization', `Bearer ${staffToken}`);
  } else {
    await auth.authStateReady();
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${idToken}`);
    }
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(input, { ...init, cache: init.cache ?? 'no-store', headers });
}
