import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive');
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
googleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
googleProvider.addScope('https://www.googleapis.com/auth/spreadsheets.readonly');
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Tokens cached strictly in memory (never in localStorage or sessionStorage)
let cachedGoogleIdToken: string | null = null;
let cachedGoogleAccessToken: string | null = null;
let cachedFirebaseIdToken: string | null = null;
let cachedAdminEmail: string | null = null;

export interface GoogleAdminSession {
  email: string;
  displayName: string;
  idToken: string;
  accessToken: string | null;
}

export function getInMemoryAdminTokens(): {
  idToken: string | null;
  accessToken: string | null;
  firebaseIdToken: string | null;
  email: string | null;
} {
  return {
    idToken: cachedGoogleIdToken || cachedFirebaseIdToken,
    accessToken: cachedGoogleAccessToken,
    firebaseIdToken: cachedFirebaseIdToken,
    email: cachedAdminEmail,
  };
}

export function clearInMemoryAdminTokens(): void {
  cachedGoogleIdToken = null;
  cachedGoogleAccessToken = null;
  cachedFirebaseIdToken = null;
  cachedAdminEmail = null;
}

export async function signInAndVerifyGoogleAdmin(): Promise<{
  ok: boolean;
  session?: GoogleAdminSession;
  error?: string;
}> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const googleIdToken = credential?.idToken ?? null;
    const googleAccessToken = credential?.accessToken ?? null;
    const firebaseIdToken = await result.user.getIdToken();
    const userEmail = (result.user.email || '').trim().toLowerCase();

    if (!userEmail) {
      await signOut(auth);
      clearInMemoryAdminTokens();
      return { ok: false, error: 'Unauthorized account.' };
    }

    // Verify token & admin email whitelist server-side
    const verifyRes = await fetch('/api/sheets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${googleIdToken || firebaseIdToken}`,
      },
      body: JSON.stringify({
        action: 'verifyAdminToken',
        idToken: googleIdToken,
        accessToken: googleAccessToken,
        firebaseIdToken,
      }),
    });

    const verifyData = (await verifyRes.json()) as {
      ok?: boolean;
      authorized?: boolean;
      email?: string;
      error?: string;
    };

    if (!verifyRes.ok || !verifyData.authorized) {
      await signOut(auth);
      clearInMemoryAdminTokens();
      return {
        ok: false,
        error: verifyData.error || 'Unauthorized account.',
      };
    }

    cachedGoogleIdToken = googleIdToken;
    cachedGoogleAccessToken = googleAccessToken;
    cachedFirebaseIdToken = firebaseIdToken;
    cachedAdminEmail = verifyData.email || userEmail;

    return {
      ok: true,
      session: {
        email: cachedAdminEmail,
        displayName: result.user.displayName || cachedAdminEmail,
        idToken: googleIdToken || firebaseIdToken,
        accessToken: googleAccessToken,
      },
    };
  } catch (err: unknown) {
    clearInMemoryAdminTokens();
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Google sign-in popup was closed.' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Google authentication failed.',
    };
  }
}

export async function signOutGoogleAdmin(): Promise<void> {
  clearInMemoryAdminTokens();
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors
  }
}
