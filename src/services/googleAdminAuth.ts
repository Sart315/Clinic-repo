import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';
import { AppointmentRecord, ClinicSettings } from '@/src/utils/clinicLogic';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive');
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
googleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
googleProvider.addScope('https://www.googleapis.com/auth/spreadsheets.readonly');
googleProvider.setCustomParameters({
  prompt: 'consent select_account',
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

export async function signInAndConnectGoogleSheets(spreadsheetInput?: string): Promise<{
  ok: boolean;
  session?: GoogleAdminSession;
  googleSheetConnected?: boolean;
  spreadsheetUrl?: string | null;
  dailySheetName?: string;
  data?: {
    settings?: Partial<ClinicSettings>;
    appointments?: AppointmentRecord[];
    totalTodayRows?: number;
  };
  error?: string;
}> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const googleIdToken = credential?.idToken ?? null;
    const googleAccessToken = credential?.accessToken ?? null;
    const firebaseIdToken = await result.user.getIdToken();
    const userEmail = (result.user.email || '').trim().toLowerCase();

    if (!googleAccessToken) {
      return {
        ok: false,
        error: 'Google OAuth did not return a Sheets access token. Please allow Google Sheets permissions in the popup.',
      };
    }

    // Send the Google OAuth accessToken to /api/sheets so the server auto-creates
    // the Google Spreadsheet and today's separate date tab (YYYY-MM-DD) in the user's Google Sheets!
    const connectRes = await fetch('/api/sheets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${googleIdToken || firebaseIdToken}`,
      },
      body: JSON.stringify({
        action: 'connectGoogleSheets',
        email: userEmail,
        idToken: googleIdToken,
        accessToken: googleAccessToken,
        firebaseIdToken,
        spreadsheetInput: spreadsheetInput?.trim() || undefined,
      }),
    });

    const connectData = (await connectRes.json()) as {
      ok?: boolean;
      googleSheetConnected?: boolean;
      spreadsheetUrl?: string | null;
      dailySheetName?: string;
      data?: {
        settings?: Partial<ClinicSettings>;
        appointments?: AppointmentRecord[];
        totalTodayRows?: number;
      };
      error?: string;
    };

    if (!connectRes.ok || connectData.ok === false) {
      return {
        ok: false,
        error: connectData.error || 'Could not auto-create or connect Google Sheet.',
      };
    }

    cachedGoogleIdToken = googleIdToken;
    cachedGoogleAccessToken = googleAccessToken;
    cachedFirebaseIdToken = firebaseIdToken;
    cachedAdminEmail = userEmail || 'admin@clinic';

    return {
      ok: true,
      googleSheetConnected: Boolean(connectData.googleSheetConnected),
      spreadsheetUrl: connectData.spreadsheetUrl || null,
      dailySheetName: connectData.dailySheetName,
      data: connectData.data,
      session: {
        email: cachedAdminEmail,
        displayName: result.user.displayName || cachedAdminEmail,
        idToken: googleIdToken || firebaseIdToken,
        accessToken: googleAccessToken,
      },
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Google sign-in popup was closed before completing.' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Google Sheets connection failed.',
    };
  }
}

export async function signInAndVerifyGoogleAdmin(): Promise<{
  ok: boolean;
  session?: GoogleAdminSession;
  error?: string;
}> {
  return signInAndConnectGoogleSheets();
}

export async function signOutGoogleAdmin(): Promise<void> {
  clearInMemoryAdminTokens();
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors
  }
}
