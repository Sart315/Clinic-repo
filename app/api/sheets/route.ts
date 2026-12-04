import { NextRequest, NextResponse } from 'next/server';
import { clinicConfig } from '@/src/config/clinicConfig';
import {
  AppointmentRecord,
  ClinicSettings,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getISTDateComponents,
  getSmartNextTokenNumber,
  normalizeTime24,
  validateBookingInput,
} from '@/src/utils/clinicLogic';

const SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwoJABLcQI_Et28C-MDAGRAv6K62AmCgfBesRIFRUzTL_33tSVDMy7zSQssO6Bbmxco/exec';

interface BackendRawSettings {
  Booking_Start_Time: string;
  Booking_End_Time: string;
  OPD_Start_Time: string;
  Daily_Limit: number;
  Patients_Per_Hour: number;
  Booking_Status: 'OPEN' | 'CLOSED';
}

interface BackendStateResponse {
  nextToken: number;
  bookedCount: number;
  dailyLimit: number;
  remainingSlots: number;
  expectedTime: string;
  withinWindow: boolean;
  isBookingOpen: boolean;
  settings: BackendRawSettings;
  appointments?: AppointmentRecord[];
  token?: number;
  error?: string;
}

interface ServerLiveStore {
  settings: BackendRawSettings;
  dailySheets: Record<string, AppointmentRecord[]>;
  weeklyRecap: Record<string, number>;
}

const globalForClinic = globalThis as unknown as {
  __clinicAppsScriptMirrorStore?: ServerLiveStore;
};

function getServerStore(): ServerLiveStore {
  if (!globalForClinic.__clinicAppsScriptMirrorStore) {
    globalForClinic.__clinicAppsScriptMirrorStore = {
      settings: {
        Booking_Start_Time: normalizeTime24(clinicConfig.opd.bookingOpenTimeIST, '07:00'),
        Booking_End_Time: '09:00',
        OPD_Start_Time: normalizeTime24(clinicConfig.opd.opdStartTime, '09:30'),
        Daily_Limit: Math.min(300, clinicConfig.opd.dailyLimit || 80),
        Patients_Per_Hour: clinicConfig.opd.patientsPerHour || 8,
        Booking_Status: 'OPEN',
      },
      dailySheets: {},
      weeklyRecap: {},
    };
  }
  return globalForClinic.__clinicAppsScriptMirrorStore;
}

function toInternalSettings(raw: BackendRawSettings): ClinicSettings {
  return {
    dailyLimit: Math.max(1, Math.min(300, Number(raw.Daily_Limit) || 80)),
    opdStartTime: normalizeTime24(raw.OPD_Start_Time, '09:30'),
    patientsPerHour: Math.max(1, Math.min(60, Number(raw.Patients_Per_Hour) || 8)),
    bookingStatus: raw.Booking_Status === 'CLOSED' ? 'CLOSED' : 'OPEN',
    bookingOpenTime: normalizeTime24(raw.Booking_Start_Time, '07:00'),
    bookingCloseTime: normalizeTime24(raw.Booking_End_Time, '09:00'),
  };
}

function runServerDailyMaintenance(store: ServerLiveStore, todayIST: string): void {
  const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const dateKey of Object.keys(store.dailySheets)) {
    const parsedMs = Date.parse(`${dateKey}T00:00:00Z`);
    if (!Number.isNaN(parsedMs) && parsedMs < cutoffMs && dateKey !== todayIST) {
      delete store.dailySheets[dateKey];
      delete store.weeklyRecap[dateKey];
    } else {
      store.weeklyRecap[dateKey] = store.dailySheets[dateKey]?.length || 0;
    }
  }
}

function buildBackendStateResponse(): BackendStateResponse {
  const store = getServerStore();
  const { dateString: todayIST } = getISTDateComponents();
  const internalSettings = toInternalSettings(store.settings);
  const rawTodayRows = store.dailySheets[todayIST] || [];

  const recalculatedRows = rawTodayRows.map((apt) => ({
    ...apt,
    expectedTime: calculateExpectedTime(
      internalSettings.opdStartTime,
      apt.tokenNo,
      internalSettings.patientsPerHour
    ),
  }));

  const bookedCount = recalculatedRows.length;
  const nextToken = getSmartNextTokenNumber(recalculatedRows, bookedCount);
  const dailyLimit = internalSettings.dailyLimit;
  const remainingSlots = Math.max(0, dailyLimit - bookedCount);
  const expectedTime = calculateExpectedTime(
    internalSettings.opdStartTime,
    nextToken,
    internalSettings.patientsPerHour
  );

  const windowEval = evaluateBookingWindowIST(internalSettings, bookedCount, new Date());
  const withinWindow = windowEval.windowPhase === 'OPEN_WINDOW';
  const isBookingOpen =
    store.settings.Booking_Status === 'OPEN' && withinWindow && remainingSlots > 0;

  return {
    nextToken,
    bookedCount,
    dailyLimit,
    remainingSlots,
    expectedTime,
    withinWindow,
    isBookingOpen,
    settings: { ...store.settings },
    appointments: recalculatedRows,
  };
}

async function tryForwardGetToScriptUrl(): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${SCRIPT_URL}?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
    });
    const text = await res.text();
    if (!res.ok || !text.trim().startsWith('{')) {
      return null;
    }
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (typeof parsed.nextToken === 'number' || typeof parsed.bookedCount === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function tryForwardPostToScriptUrl(
  bodyPayload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyPayload),
      redirect: 'follow',
    });
    const text = await res.text();
    if (!res.ok || !text.trim().startsWith('{')) {
      return null;
    }
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function GET() {
  const remote = await tryForwardGetToScriptUrl();
  if (remote) {
    return NextResponse.json(remote, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }

  return NextResponse.json(buildBackendStateResponse(), {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    const body = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;

    // Try forwarding directly to SCRIPT_URL first
    const remoteResult = await tryForwardPostToScriptUrl(body);
    if (remoteResult && (typeof remoteResult.token === 'number' || typeof remoteResult.nextToken === 'number')) {
      return NextResponse.json(remoteResult, {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      });
    }

    const store = getServerStore();
    const { dateString: todayIST } = getISTDateComponents();

    // 1. Admin Settings Update:
    // { action: "updateSettings", email: "shivathakur007551@gmail.com", Booking_Start_Time, Booking_End_Time, OPD_Start_Time, Daily_Limit, Patients_Per_Hour, Booking_Status }
    if (body.action === 'updateSettings') {
      const startHHmm = normalizeTime24(
        typeof body.Booking_Start_Time === 'string' ? body.Booking_Start_Time : undefined,
        store.settings.Booking_Start_Time
      );
      const endHHmm = normalizeTime24(
        typeof body.Booking_End_Time === 'string' ? body.Booking_End_Time : undefined,
        store.settings.Booking_End_Time
      );
      const opdHHmm = normalizeTime24(
        typeof body.OPD_Start_Time === 'string' ? body.OPD_Start_Time : undefined,
        store.settings.OPD_Start_Time
      );
      const limitVal = Number(body.Daily_Limit);
      const dailyLimit =
        Number.isFinite(limitVal) && limitVal >= 1
          ? Math.min(300, Math.floor(limitVal))
          : store.settings.Daily_Limit;

      const pphVal = Number(body.Patients_Per_Hour);
      const patientsPerHour =
        Number.isFinite(pphVal) && pphVal >= 1
          ? Math.min(60, Math.floor(pphVal))
          : store.settings.Patients_Per_Hour;

      const statusRaw = String(body.Booking_Status || store.settings.Booking_Status)
        .trim()
        .toUpperCase();
      const bookingStatus: 'OPEN' | 'CLOSED' = statusRaw === 'CLOSED' ? 'CLOSED' : 'OPEN';

      // Update settings WITHOUT ever resetting today's bookedCount or nextToken
      store.settings = {
        Booking_Start_Time: startHHmm,
        Booking_End_Time: endHHmm,
        OPD_Start_Time: opdHHmm,
        Daily_Limit: dailyLimit,
        Patients_Per_Hour: patientsPerHour,
        Booking_Status: bookingStatus,
      };

      return NextResponse.json(buildBackendStateResponse(), {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      });
    }

    // 2. Patient Booking: { name, phone, problem }
    const currentState = buildBackendStateResponse();
    if (!currentState.isBookingOpen) {
      return NextResponse.json(
        {
          error:
            store.settings.Booking_Status !== 'OPEN'
              ? 'Booking is currently closed by the clinic.'
              : currentState.remainingSlots <= 0
                ? 'Daily token limit reached for today.'
                : 'Booking window is currently closed.',
        },
        { status: 400 }
      );
    }

    const name = typeof body.name === 'string' ? body.name : '';
    const phone = typeof body.phone === 'string' ? body.phone : '';
    const problem = typeof body.problem === 'string' ? body.problem : '';

    const validation = validateBookingInput({
      patientName: name,
      mobile: phone,
      problem,
    });

    if (!validation.valid || !validation.sanitized) {
      return NextResponse.json(
        { error: 'Please enter a valid patient name, 10-digit phone number, and problem.' },
        { status: 400 }
      );
    }

    // Automatic sheet creation, 7-day history cleanup, and Weekly Recap on first booking of the day
    if (!store.dailySheets[todayIST]) {
      store.dailySheets[todayIST] = [];
      runServerDailyMaintenance(store, todayIST);
    }

    const todayList = store.dailySheets[todayIST];
    const assignedToken = getSmartNextTokenNumber(todayList, todayList.length);
    const internalSettings = toInternalSettings(store.settings);
    const expectedTime = calculateExpectedTime(
      internalSettings.opdStartTime,
      assignedToken,
      internalSettings.patientsPerHour
    );

    const newRecord: AppointmentRecord = {
      id: `apt-${todayIST}-${assignedToken}-${Date.now()}`,
      date: todayIST,
      tokenNo: assignedToken,
      patientName: validation.sanitized.patientName.replace(/^'+/, ''),
      mobile: validation.sanitized.mobile,
      problem: validation.sanitized.problem.replace(/^'+/, ''),
      expectedTime,
      status: 'Waiting',
      createdAt: new Date().toISOString(),
    };

    todayList.push(newRecord);
    runServerDailyMaintenance(store, todayIST);

    const updatedState = buildBackendStateResponse();
    return NextResponse.json(
      {
        ...updatedState,
        token: assignedToken,
        expectedTime,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to process request.' },
      { status: 500 }
    );
  }
}
