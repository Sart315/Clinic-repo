import { clinicConfig } from '@/src/config/clinicConfig';
import {
  AppointmentRecord,
  ClinicSettings,
  calculateExpectedTime,
  getISTDateComponents,
  normalizeTime24,
  validateBookingInput,
} from '@/src/utils/clinicLogic';

export const SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwoJABLcQI_Et28C-MDAGRAv6K62AmCgfBesRIFRUzTL_33tSVDMy7zSQssO6Bbmxco/exec';

export const ADMIN_EMAIL = 'shivathakur007551@gmail.com';

export interface BackendRawSettings {
  Booking_Start_Time: string;
  Booking_End_Time: string;
  OPD_Start_Time: string;
  Daily_Limit: number;
  Patients_Per_Hour: number;
  Booking_Status: 'OPEN' | 'CLOSED';
}

export interface SheetSyncState {
  nextToken: number;
  bookedCount: number;
  dailyLimit: number;
  remainingSlots: number;
  expectedTime: string;
  withinWindow: boolean;
  isBookingOpen: boolean;
  rawSettings: BackendRawSettings;
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  dailySheetName: string;
}

// In-memory session cache of confirmed bookings during current tab session so the
// Live Sheet Queue table displays booked rows even if the deployed Apps Script
// omits the `appointments` array in its GET response.
let sessionConfirmedAppointments: AppointmentRecord[] = [];

export function getDefaultSettings(): ClinicSettings {
  return {
    dailyLimit: Math.min(300, clinicConfig.opd.dailyLimit || 80),
    opdStartTime: normalizeTime24(clinicConfig.opd.opdStartTime, '09:30'),
    patientsPerHour: clinicConfig.opd.patientsPerHour || 8,
    bookingStatus: 'OPEN',
    bookingOpenTime: normalizeTime24(clinicConfig.opd.bookingOpenTimeIST, '07:00'),
    bookingCloseTime: '09:00',
  };
}

/**
 * Sanitizes a token number returned by Google Apps Script in case a Date cell
 * in Column A ("2026-12-04" = 1796322600000 ms) caused `Number(row[0])` in Apps Script
 * to add 1796322600000 to the token number.
 */
export function sanitizeBackendTokenNumber(
  rawToken: unknown,
  bookedCount: number,
  isNextToken: boolean
): number {
  const fallback = isNextToken ? Math.max(1, bookedCount + 1) : Math.max(1, bookedCount);
  if (typeof rawToken !== 'number' || !Number.isFinite(rawToken) || rawToken < 1) {
    return fallback;
  }
  const intTok = Math.floor(rawToken);
  // If rawToken is > 100000, it was corrupted by a Date timestamp in Column A
  if (intTok > 100000) {
    return fallback;
  }
  return intTok;
}

export function parseBackendSettings(
  rawSettingsObj: Record<string, unknown> | undefined,
  topLevelObj?: Record<string, unknown>
): { rawSettings: BackendRawSettings; settings: ClinicSettings } {
  const defaults = getDefaultSettings();
  const s = rawSettingsObj || {};
  const top = topLevelObj || {};

  const bookingStart = normalizeTime24(
    String(
      s.Booking_Start_Time ??
        s.bookingOpenTime ??
        top.Booking_Start_Time ??
        defaults.bookingOpenTime
    ),
    defaults.bookingOpenTime || '07:00'
  );

  const bookingEnd = normalizeTime24(
    String(
      s.Booking_End_Time ??
        s.bookingCloseTime ??
        top.Booking_End_Time ??
        defaults.bookingCloseTime
    ),
    defaults.bookingCloseTime || '09:00'
  );

  const opdStart = normalizeTime24(
    String(s.OPD_Start_Time ?? s.opdStartTime ?? top.OPD_Start_Time ?? defaults.opdStartTime),
    defaults.opdStartTime
  );

  const rawLimit = Number(
    s.Daily_Limit ?? s.dailyLimit ?? top.dailyLimit ?? top.Daily_Limit ?? defaults.dailyLimit
  );
  const dailyLimit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(300, Math.floor(rawLimit))
      : defaults.dailyLimit;

  const rawPph = Number(
    s.Patients_Per_Hour ??
      s.patientsPerHour ??
      top.Patients_Per_Hour ??
      defaults.patientsPerHour
  );
  const patientsPerHour =
    Number.isFinite(rawPph) && rawPph >= 1
      ? Math.min(60, Math.floor(rawPph))
      : defaults.patientsPerHour;

  const statusStr = String(
    s.Booking_Status ?? s.bookingStatus ?? top.Booking_Status ?? 'OPEN'
  )
    .trim()
    .toUpperCase();
  const bookingStatus: 'OPEN' | 'CLOSED' = statusStr === 'CLOSED' ? 'CLOSED' : 'OPEN';

  const rawSettings: BackendRawSettings = {
    Booking_Start_Time: bookingStart,
    Booking_End_Time: bookingEnd,
    OPD_Start_Time: opdStart,
    Daily_Limit: dailyLimit,
    Patients_Per_Hour: patientsPerHour,
    Booking_Status: bookingStatus,
  };

  const settings: ClinicSettings = {
    dailyLimit,
    opdStartTime: opdStart,
    patientsPerHour,
    bookingStatus,
    bookingOpenTime: bookingStart,
    bookingCloseTime: bookingEnd,
  };

  return { rawSettings, settings };
}

function buildDisplayAppointments(
  payload: Record<string, unknown>,
  bookedCount: number,
  dailySheetName: string,
  settings: ClinicSettings
): AppointmentRecord[] {
  const rawList = Array.isArray(payload.appointments)
    ? payload.appointments
    : Array.isArray(payload.bookings)
      ? payload.bookings
      : Array.isArray(payload.rows)
        ? payload.rows
        : null;

  if (rawList && rawList.length > 0) {
    return rawList.map((item, idx) => {
      const rec = (item || {}) as Record<string, unknown>;
      const tok = sanitizeBackendTokenNumber(
        rec.tokenNo ?? rec.token ?? rec.Token,
        idx + 1,
        false
      );
      return {
        id: String(rec.id || `apt-${dailySheetName}-${tok}`),
        date: dailySheetName,
        tokenNo: tok,
        patientName: String(rec.patientName ?? rec.name ?? rec.Name ?? `Patient #${tok}`),
        mobile: String(rec.mobile ?? rec.phone ?? rec.Phone ?? ''),
        problem: String(rec.problem ?? rec.Problem ?? 'OPD Consultation'),
        expectedTime:
          typeof rec.expectedTime === 'string' && rec.expectedTime.trim()
            ? rec.expectedTime.trim()
            : calculateExpectedTime(settings.opdStartTime, tok, settings.patientsPerHour),
        status:
          rec.status === 'Completed' || rec.status === 'In Consultation'
            ? rec.status
            : 'Waiting',
        createdAt: String(rec.createdAt || ''),
      };
    });
  }

  // If the deployed Apps Script GET response only returns `bookedCount` and `nextToken`
  // without an `appointments` array, synthesize the live table rows from `bookedCount`
  // merged with any bookings confirmed in this browser session so the table always updates!
  if (bookedCount <= 0) {
    sessionConfirmedAppointments = [];
    return [];
  }

  const byToken = new Map<number, AppointmentRecord>();
  for (const item of sessionConfirmedAppointments) {
    if (item.date === dailySheetName && item.tokenNo >= 1 && item.tokenNo <= bookedCount) {
      byToken.set(item.tokenNo, {
        ...item,
        expectedTime: calculateExpectedTime(
          settings.opdStartTime,
          item.tokenNo,
          settings.patientsPerHour
        ),
      });
    }
  }

  const merged: AppointmentRecord[] = [];
  for (let tok = 1; tok <= bookedCount; tok++) {
    const existing = byToken.get(tok);
    if (existing) {
      merged.push(existing);
    } else {
      merged.push({
        id: `sheet-row-${dailySheetName}-${tok}`,
        date: dailySheetName,
        tokenNo: tok,
        patientName: `Booked in Google Sheet (Row #${tok})`,
        mobile: '',
        problem: 'Synced from Google Sheet',
        expectedTime: calculateExpectedTime(
          settings.opdStartTime,
          tok,
          settings.patientsPerHour
        ),
        status: 'Waiting',
        createdAt: '',
      });
    }
  }
  return merged;
}

function parseBackendStatePayload(payload: Record<string, unknown>): SheetSyncState {
  const { dateString } = getISTDateComponents();
  const dailySheetName =
    typeof payload.date === 'string' && payload.date.trim()
      ? payload.date.trim()
      : dateString;

  const rawSettingsObj =
    payload.settings && typeof payload.settings === 'object'
      ? (payload.settings as Record<string, unknown>)
      : undefined;

  const { rawSettings, settings } = parseBackendSettings(rawSettingsObj, payload);

  const bookedCount =
    typeof payload.bookedCount === 'number' && Number.isFinite(payload.bookedCount)
      ? Math.max(0, Math.floor(payload.bookedCount))
      : typeof payload.totalTodayRows === 'number'
        ? Math.max(0, Math.floor(payload.totalTodayRows))
        : 0;

  const rawNextToken = payload.nextToken;
  const wasCorruptedTimestamp =
    typeof rawNextToken === 'number' && rawNextToken > 100000;
  const nextToken = sanitizeBackendTokenNumber(rawNextToken, bookedCount, true);

  const dailyLimit =
    typeof payload.dailyLimit === 'number' && Number.isFinite(payload.dailyLimit) && payload.dailyLimit >= 1
      ? Math.min(300, Math.floor(payload.dailyLimit))
      : settings.dailyLimit;

  const remainingSlots =
    typeof payload.remainingSlots === 'number' && Number.isFinite(payload.remainingSlots)
      ? Math.max(0, Math.floor(payload.remainingSlots))
      : Math.max(0, dailyLimit - bookedCount);

  const expectedTime =
    !wasCorruptedTimestamp &&
    typeof payload.expectedTime === 'string' &&
    payload.expectedTime.trim()
      ? payload.expectedTime.trim()
      : calculateExpectedTime(settings.opdStartTime, nextToken, settings.patientsPerHour);

  const withinWindow =
    typeof payload.withinWindow === 'boolean' ? payload.withinWindow : false;

  const isBookingOpen =
    typeof payload.isBookingOpen === 'boolean'
      ? payload.isBookingOpen
      : settings.bookingStatus === 'OPEN' && withinWindow && remainingSlots > 0;

  const appointments = buildDisplayAppointments(
    payload,
    bookedCount,
    dailySheetName,
    settings
  );

  return {
    nextToken,
    bookedCount,
    dailyLimit,
    remainingSlots,
    expectedTime,
    withinWindow,
    isBookingOpen,
    rawSettings: {
      ...rawSettings,
      Daily_Limit: dailyLimit,
    },
    settings: {
      ...settings,
      dailyLimit,
    },
    appointments,
    dailySheetName,
  };
}

export const sheetService = {
  /**
   * Calls GET on ${SCRIPT_URL}?t=${Date.now()} (cache-busting).
   * Never reads or writes bookedCount, nextToken, or booking lists from localStorage or sessionStorage.
   */
  async loadState(): Promise<SheetSyncState> {
    const cacheBuster = Date.now();
    try {
      const res = await fetch(`${SCRIPT_URL}?t=${cacheBuster}`, {
        method: 'GET',
      });
      const text = await res.text();
      if (res.ok && text.trim().startsWith('{')) {
        const payload = JSON.parse(text) as Record<string, unknown>;
        return parseBackendStatePayload(payload);
      }
    } catch {
      // Fallback to server-side proxy if direct browser fetch fails
    }

    const proxyRes = await fetch(`/api/sheets?t=${cacheBuster}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!proxyRes.ok) {
      throw new Error('Unable to fetch live queue state from Google Sheets.');
    }
    const proxyPayload = (await proxyRes.json()) as Record<string, unknown>;
    return parseBackendStatePayload(proxyPayload);
  },

  /**
   * Sends a POST request to SCRIPT_URL with headers: { "Content-Type": "text/plain;charset=utf-8" }
   * and JSON body: { name, phone, problem }.
   * Returns the confirmed token and expectedTime from the backend.
   */
  async bookPatientToken(input: {
    name: string;
    phone: string;
    problem: string;
    currentSettings?: ClinicSettings;
  }): Promise<{
    token: number;
    expectedTime: string;
    appointment: AppointmentRecord;
  }> {
    const validation = validateBookingInput({
      patientName: input.name,
      mobile: input.phone,
      problem: input.problem,
    });

    if (!validation.valid || !validation.sanitized) {
      throw new Error('Please enter a valid patient name, 10-digit phone number, and problem.');
    }

    const cleanName = validation.sanitized.patientName.replace(/^'+/, '');
    const cleanPhone = validation.sanitized.mobile;
    const cleanProblem = validation.sanitized.problem.replace(/^'+/, '');

    const postBody = JSON.stringify({
      name: cleanName,
      phone: cleanPhone,
      problem: cleanProblem,
    });

    let responseData: Record<string, unknown> | null = null;

    try {
      const res = await fetch(SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: postBody,
      });
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        responseData = JSON.parse(text) as Record<string, unknown>;
      }
    } catch {
      // Fallback to server-side proxy if direct POST fails
    }

    if (!responseData) {
      const proxyRes = await fetch('/api/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: postBody,
      });
      responseData = (await proxyRes.json()) as Record<string, unknown>;
      if (!proxyRes.ok && typeof responseData.error === 'string') {
        throw new Error(responseData.error);
      }
    }

    if (typeof responseData.error === 'string' && responseData.error.trim()) {
      throw new Error(responseData.error);
    }

    const returnedBookedCount =
      typeof responseData.bookedCount === 'number' && responseData.bookedCount >= 1
        ? Math.floor(responseData.bookedCount)
        : 1;

    const rawToken = responseData.token ?? responseData.tokenNo;
    const wasCorrupted = typeof rawToken === 'number' && rawToken > 100000;
    const confirmedToken = sanitizeBackendTokenNumber(
      rawToken,
      returnedBookedCount,
      false
    );

    const activeSettings = input.currentSettings || getDefaultSettings();
    const confirmedExpectedTime =
      !wasCorrupted &&
      typeof responseData.expectedTime === 'string' &&
      responseData.expectedTime.trim()
        ? responseData.expectedTime.trim()
        : calculateExpectedTime(
            activeSettings.opdStartTime,
            confirmedToken,
            activeSettings.patientsPerHour
          );

    const { dateString } = getISTDateComponents();
    const sheetDate =
      typeof responseData.date === 'string' && responseData.date.trim()
        ? responseData.date.trim()
        : dateString;

    const appointment: AppointmentRecord = {
      id: `apt-${sheetDate}-${confirmedToken}-${Date.now()}`,
      date: sheetDate,
      tokenNo: confirmedToken,
      patientName: cleanName,
      mobile: cleanPhone,
      problem: cleanProblem,
      expectedTime: confirmedExpectedTime,
      status: 'Waiting',
      createdAt: new Date().toISOString(),
    };

    sessionConfirmedAppointments = [
      ...sessionConfirmedAppointments.filter((a) => a.tokenNo !== confirmedToken),
      appointment,
    ];

    return {
      token: confirmedToken,
      expectedTime: confirmedExpectedTime,
      appointment,
    };
  },

  /**
   * Sends a POST request to SCRIPT_URL with headers: { "Content-Type": "text/plain;charset=utf-8" }
   * and JSON body:
   * {
   *   action: "updateSettings",
   *   email: "shivathakur007551@gmail.com",
   *   Booking_Start_Time,
   *   Booking_End_Time,
   *   OPD_Start_Time,
   *   Daily_Limit,
   *   Patients_Per_Hour,
   *   Booking_Status
   * }
   */
  async updateSettings(nextSettings: ClinicSettings): Promise<void> {
    const Booking_Start_Time = normalizeTime24(nextSettings.bookingOpenTime, '07:00');
    const Booking_End_Time = normalizeTime24(nextSettings.bookingCloseTime, '09:00');
    const OPD_Start_Time = normalizeTime24(nextSettings.opdStartTime, '09:30');
    const Daily_Limit = Math.max(
      1,
      Math.min(300, Math.floor(Number(nextSettings.dailyLimit) || 80))
    );
    const Patients_Per_Hour = Math.max(
      1,
      Math.min(60, Math.floor(Number(nextSettings.patientsPerHour) || 8))
    );
    const Booking_Status: 'OPEN' | 'CLOSED' =
      nextSettings.bookingStatus === 'CLOSED' || nextSettings.bookingStatus === 'PAUSED'
        ? 'CLOSED'
        : 'OPEN';

    const postBody = JSON.stringify({
      action: 'updateSettings',
      email: ADMIN_EMAIL,
      Booking_Start_Time,
      Booking_End_Time,
      OPD_Start_Time,
      Daily_Limit,
      Patients_Per_Hour,
      Booking_Status,
    });

    let succeededDirectly = false;
    try {
      const res = await fetch(SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: postBody,
      });
      const text = await res.text();
      if (res.ok && text.trim().startsWith('{')) {
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        succeededDirectly = true;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Unauthorized')) {
        throw err;
      }
    }

    if (!succeededDirectly) {
      const proxyRes = await fetch('/api/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: postBody,
      });
      if (!proxyRes.ok) {
        const errPayload = (await proxyRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || 'Unable to save settings.');
      }
    }
  },
};
