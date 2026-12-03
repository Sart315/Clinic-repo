import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  ClinicSettings,
  evaluateBookingWindowIST,
  getISTDateComponents,
  sanitizeInput,
  validateIndianMobile,
} from '@/src/utils/clinicLogic';

const ALLOWED_SCRIPT_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);
const DEFAULT_OWNER_EMAIL = 'shivathakur007551@gmail.com';

function getValidatedAppsScriptUrl(): string | null {
  const raw = process.env.VITE_APPS_SCRIPT_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_SCRIPT_HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getWhitelistedAdminEmails(): string[] {
  const rawList = [
    process.env.VITE_ADMIN_EMAILS || '',
    process.env.NEXT_PUBLIC_ADMIN_EMAILS || '',
    DEFAULT_OWNER_EMAIL,
  ].join(',');

  const emails = rawList
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes('@'));

  return Array.from(new Set(emails));
}

async function verifyGoogleTokenWithGoogle(params: {
  idToken?: string;
  accessToken?: string;
  firebaseIdToken?: string;
  bearerToken?: string;
}): Promise<{ authorized: boolean; email?: string; error?: string }> {
  const allowedEmails = new Set(getWhitelistedAdminEmails());

  // 1. Try verifying Google OAuth ID Token via oauth2.googleapis.com/tokeninfo?id_token=
  const candidateIdToken = params.idToken || params.bearerToken;
  if (candidateIdToken) {
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(candidateIdToken)}`,
        { method: 'GET', cache: 'no-store' }
      );
      if (res.ok) {
        const info = (await res.json()) as {
          email?: string;
          email_verified?: string | boolean;
        };
        const email = (info.email || '').trim().toLowerCase();
        const verified = info.email_verified === true || info.email_verified === 'true';
        if (email && verified) {
          if (!allowedEmails.has(email)) {
            return { authorized: false, error: 'Unauthorized account.' };
          }
          return { authorized: true, email };
        }
      }
    } catch {
      // Proceed to access_token or Firebase ID token lookup
    }
  }

  // 2. Try verifying Google OAuth Access Token via oauth2.googleapis.com/tokeninfo?access_token=
  if (params.accessToken) {
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(params.accessToken)}`,
        { method: 'GET', cache: 'no-store' }
      );
      if (res.ok) {
        const info = (await res.json()) as {
          email?: string;
          email_verified?: string | boolean;
        };
        const email = (info.email || '').trim().toLowerCase();
        const verified = info.email_verified === true || info.email_verified === 'true';
        if (email && verified) {
          if (!allowedEmails.has(email)) {
            return { authorized: false, error: 'Unauthorized account.' };
          }
          return { authorized: true, email };
        }
      }
    } catch {
      // Proceed to Firebase ID token lookup
    }
  }

  // 3. Fallback: Verify Firebase Auth ID Token against Google Identity Toolkit accounts:lookup
  const fbToken = params.firebaseIdToken || params.bearerToken;
  if (fbToken && firebaseConfig.apiKey) {
    try {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: fbToken }),
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          users?: { email?: string; emailVerified?: boolean }[];
        };
        const user = data.users?.[0];
        const email = (user?.email || '').trim().toLowerCase();
        if (email && user?.emailVerified) {
          if (!allowedEmails.has(email)) {
            return { authorized: false, error: 'Unauthorized account.' };
          }
          return { authorized: true, email };
        }
      }
    } catch {
      // Token lookup failed
    }
  }

  return { authorized: false, error: 'Unauthorized account.' };
}

export async function GET() {
  const scriptUrl = getValidatedAppsScriptUrl();
  const { dateString } = getISTDateComponents();

  if (!scriptUrl) {
    return NextResponse.json({ mode: 'prototype', connected: false, dateIST: dateString });
  }

  try {
    const response = await fetch(
      `${scriptUrl}?action=getState&date=${encodeURIComponent(dateString)}&_t=${Date.now()}`,
      {
        method: 'GET',
        cache: 'no-store',
      }
    );
    if (!response.ok) {
      return NextResponse.json(
        { mode: 'prototype', connected: false, error: 'Google Apps Script unreachable' },
        { status: 502 }
      );
    }
    const data = await response.json();
    return NextResponse.json({ mode: 'sheets', connected: true, data });
  } catch {
    return NextResponse.json(
      { mode: 'prototype', connected: false, error: 'Network fallback to Prototype Mode' },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = typeof payload.action === 'string' ? payload.action : '';
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  // 1. Verify Google Admin Token on Sign-In
  if (action === 'verifyAdminToken') {
    const check = await verifyGoogleTokenWithGoogle({
      idToken: typeof payload.idToken === 'string' ? payload.idToken : undefined,
      accessToken: typeof payload.accessToken === 'string' ? payload.accessToken : undefined,
      firebaseIdToken:
        typeof payload.firebaseIdToken === 'string' ? payload.firebaseIdToken : undefined,
      bearerToken,
    });
    if (!check.authorized) {
      return NextResponse.json(
        { ok: false, authorized: false, error: check.error || 'Unauthorized account.' },
        { status: 401 }
      );
    }
    return NextResponse.json({
      ok: true,
      authorized: true,
      email: check.email,
    });
  }

  // 2. Verify Google Admin Token before any settings mutation
  if (action === 'updateSettings') {
    const check = await verifyGoogleTokenWithGoogle({
      idToken: typeof payload.idToken === 'string' ? payload.idToken : undefined,
      accessToken: typeof payload.accessToken === 'string' ? payload.accessToken : undefined,
      firebaseIdToken:
        typeof payload.firebaseIdToken === 'string' ? payload.firebaseIdToken : undefined,
      bearerToken,
    });
    if (!check.authorized) {
      return NextResponse.json(
        { error: check.error || 'Unauthorized account.' },
        { status: 401 }
      );
    }

    payload = {
      ...payload,
      verifiedAdminEmail: check.email,
      adminEmails: getWhitelistedAdminEmails(),
    };
  }

  // 3. Server-side validation, IST 7:00 AM - 9:00 AM window check, and formula-injection sanitization
  if (action === 'bookAppointment') {
    const patientName = sanitizeInput(String(payload.patientName ?? ''), 80);
    const mobile = String(payload.mobile ?? '').replace(/\D/g, '');
    const problem = sanitizeInput(String(payload.problem ?? ''), 140);
    const expectedTime = sanitizeInput(String(payload.expectedTime ?? ''), 40);
    const { dateString } = getISTDateComponents();
    const tokenNo = Number(payload.tokenNo ?? 1);
    const timestamp = new Date().toISOString();

    if (
      patientName.replace(/^'+/, '').length < 2 ||
      !validateIndianMobile(mobile) ||
      !problem
    ) {
      return NextResponse.json({ error: 'Invalid appointment details.' }, { status: 400 });
    }

    // Server-side anti-cheat check for 7:00 AM - 9:00 AM IST booking window
    const clientSettings = (payload.currentSettings || {}) as Partial<ClinicSettings>;
    const serverSettings: ClinicSettings = {
      dailyLimit:
        typeof clientSettings.dailyLimit === 'number' ? clientSettings.dailyLimit : 80,
      opdStartTime:
        typeof clientSettings.opdStartTime === 'string' ? clientSettings.opdStartTime : '09:30',
      patientsPerHour:
        typeof clientSettings.patientsPerHour === 'number'
          ? clientSettings.patientsPerHour
          : 8,
      bookingStatus:
        clientSettings.bookingStatus === 'PAUSED'
          ? 'PAUSED'
          : clientSettings.bookingStatus === 'CLOSED'
            ? 'CLOSED'
            : 'OPEN',
      bookingOpenTime:
        typeof clientSettings.bookingOpenTime === 'string'
          ? clientSettings.bookingOpenTime
          : '07:00',
      bookingCloseTime:
        typeof clientSettings.bookingCloseTime === 'string'
          ? clientSettings.bookingCloseTime
          : '09:00',
    };

    const windowEval = evaluateBookingWindowIST(serverSettings, 0, new Date());
    if (serverSettings.bookingStatus !== 'OPEN') {
      return NextResponse.json(
        { error: 'OPD booking is currently paused by the clinic.' },
        { status: 403 }
      );
    }
    if (windowEval.windowPhase === 'BEFORE_OPEN') {
      return NextResponse.json(
        {
          error: `Booking opens at ${windowEval.openTime12h} (opens in ${windowEval.countdownToOpen.formattedEn}).`,
        },
        { status: 403 }
      );
    }
    if (windowEval.windowPhase === 'AFTER_CLOSE') {
      return NextResponse.json(
        {
          error: `Today's booking window (${windowEval.openTime12h} – ${windowEval.closeTime12h}) is closed. Next booking opens tomorrow at ${windowEval.openTime12h}.`,
        },
        { status: 403 }
      );
    }

    payload = {
      ...payload,
      timestamp,
      date: dateString,
      tokenNo,
      patientName,
      mobile,
      phoneNumber: `+91 ${mobile}`,
      selectedSymptom: problem,
      problem,
      expectedSlotTimeIST: expectedTime,
      expectedTime,
      status: 'Waiting',
    };
  }

  const scriptUrl = getValidatedAppsScriptUrl();
  if (!scriptUrl) {
    return NextResponse.json({ mode: 'prototype', synced: false });
  }

  try {
    const response = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!response.ok) {
      return NextResponse.json(
        { mode: 'prototype', synced: false, error: 'Apps Script request failed' },
        { status: 502 }
      );
    }
    const data = (await response.json()) as {
      ok?: boolean;
      error?: string;
      tokenNo?: number;
      expectedTime?: string;
      settings?: ClinicSettings;
      appointments?: unknown[];
      totalTodayRows?: number;
    };
    if (data && data.ok === false && data.error) {
      return NextResponse.json({ error: data.error, data }, { status: 400 });
    }
    return NextResponse.json({ mode: 'sheets', synced: true, data });
  } catch {
    return NextResponse.json(
      { mode: 'prototype', synced: false, error: 'Apps Script unreachable' },
      { status: 502 }
    );
  }
}
