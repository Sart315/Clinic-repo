import { clinicConfig } from '@/src/config/clinicConfig';
import { getInMemoryAdminTokens } from '@/src/services/googleAdminAuth';
import {
  AppointmentRecord,
  ClinicSettings,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getISTDateComponents,
  getSmartNextTokenNumber,
  hasDuplicateBookingForDate,
  sanitizeInput,
  validateBookingInput,
} from '@/src/utils/clinicLogic';

const STORAGE_KEY_SETTINGS = 'clinic_prototype_settings_v3';
const STORAGE_KEY_APPOINTMENTS = 'clinic_prototype_appointments_v3';

export interface SheetSyncState {
  mode: 'sheets' | 'prototype';
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  totalTodayRows: number;
}

export function getDefaultSettings(): ClinicSettings {
  return {
    dailyLimit: clinicConfig.opd.dailyLimit,
    opdStartTime: clinicConfig.opd.opdStartTime,
    patientsPerHour: clinicConfig.opd.patientsPerHour,
    bookingStatus: 'OPEN',
    bookingOpenTime: clinicConfig.opd.bookingOpenTimeIST || '07:00',
    bookingCloseTime: '09:00',
  };
}

function getSeedAppointments(settings: ClinicSettings): AppointmentRecord[] {
  const { dateString } = getISTDateComponents();
  return clinicConfig.initialPrototypeQueue.map((item) => ({
    id: `seed-${dateString}-${item.tokenNo}`,
    date: dateString,
    tokenNo: item.tokenNo,
    patientName: sanitizeInput(item.patientName, 80).replace(/^'+/, ''),
    mobile: item.mobile,
    problem: sanitizeInput(item.problem, 140).replace(/^'+/, ''),
    expectedTime: calculateExpectedTime(
      settings.opdStartTime,
      item.tokenNo,
      settings.patientsPerHour
    ),
    status:
      item.tokenNo === 3
        ? 'In Consultation'
        : item.status === 'Done'
          ? 'Completed'
          : item.status,
    createdAt: new Date().toISOString(),
  }));
}

function normalizeSettings(parsed: Partial<ClinicSettings> | undefined): ClinicSettings {
  const defaults = getDefaultSettings();
  if (!parsed) return defaults;
  const status =
    parsed.bookingStatus === 'CLOSED'
      ? 'CLOSED'
      : parsed.bookingStatus === 'PAUSED'
        ? 'PAUSED'
        : 'OPEN';

  return {
    dailyLimit:
      typeof parsed.dailyLimit === 'number' && parsed.dailyLimit >= 1 && parsed.dailyLimit <= 500
        ? Math.floor(parsed.dailyLimit)
        : defaults.dailyLimit,
    opdStartTime:
      typeof parsed.opdStartTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.opdStartTime)
        ? parsed.opdStartTime
        : defaults.opdStartTime,
    patientsPerHour:
      typeof parsed.patientsPerHour === 'number' &&
      parsed.patientsPerHour >= 1 &&
      parsed.patientsPerHour <= 30
        ? parsed.patientsPerHour
        : defaults.patientsPerHour,
    bookingStatus: status,
    bookingOpenTime:
      typeof parsed.bookingOpenTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.bookingOpenTime)
        ? parsed.bookingOpenTime
        : defaults.bookingOpenTime,
    bookingCloseTime:
      typeof parsed.bookingCloseTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.bookingCloseTime)
        ? parsed.bookingCloseTime
        : defaults.bookingCloseTime,
  };
}

function readLocalSettings(): ClinicSettings {
  if (typeof window === 'undefined') return getDefaultSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return getDefaultSettings();
    const parsed = JSON.parse(raw) as Partial<ClinicSettings>;
    return normalizeSettings(parsed);
  } catch {
    return getDefaultSettings();
  }
}

function writeLocalSettings(settings: ClinicSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function readLocalAppointments(settings: ClinicSettings): AppointmentRecord[] {
  const { dateString } = getISTDateComponents();
  if (typeof window === 'undefined') return getSeedAppointments(settings);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_APPOINTMENTS);
    if (!raw) {
      const seeded = getSeedAppointments(settings);
      writeLocalAppointments(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as AppointmentRecord[];
    if (!Array.isArray(parsed)) return getSeedAppointments(settings);
    const todayOnly = parsed.filter((item) => item && item.date === dateString);
    if (todayOnly.length === 0 && parsed.length > 0) {
      const seeded = getSeedAppointments(settings);
      writeLocalAppointments(seeded);
      return seeded;
    }
    return todayOnly.map((apt) => ({
      ...apt,
      expectedTime: calculateExpectedTime(
        settings.opdStartTime,
        apt.tokenNo,
        settings.patientsPerHour
      ),
    }));
  } catch {
    return getSeedAppointments(settings);
  }
}

function writeLocalAppointments(appointments: AppointmentRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_APPOINTMENTS, JSON.stringify(appointments));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Real-Time Google Sheets Apps Script Service Layer (`src/services/sheetService.ts`)
 * - Fetches live state for today's IST date (`Asia/Kolkata`) on load, every 30s, and before every booking.
 * - Uses Smart Next-Token Logic (`Math.max(highestTokenNo, totalTodayRows) + 1`) to prevent collisions
 *   with manual secretary entries inside the Google Sheet.
 */
export const sheetService = {
  async loadState(): Promise<SheetSyncState> {
    const { dateString } = getISTDateComponents();
    try {
      const res = await fetch(`/api/sheets?_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          mode: 'sheets' | 'prototype';
          connected?: boolean;
          data?: {
            settings?: Partial<ClinicSettings>;
            appointments?: AppointmentRecord[];
            totalTodayRows?: number;
          };
        };
        if (payload.mode === 'sheets' && payload.connected && payload.data) {
          const settings = normalizeSettings(payload.data.settings);
          const rawAppointments = Array.isArray(payload.data.appointments)
            ? payload.data.appointments
            : [];
          const todayAppointments = rawAppointments
            .filter((item) => !item.date || item.date === dateString)
            .map((item) => ({
              ...item,
              date: dateString,
              expectedTime: calculateExpectedTime(
                settings.opdStartTime,
                item.tokenNo,
                settings.patientsPerHour
              ),
            }));
          const totalTodayRows = Math.max(
            todayAppointments.length,
            typeof payload.data.totalTodayRows === 'number'
              ? payload.data.totalTodayRows
              : todayAppointments.length
          );
          writeLocalSettings(settings);
          writeLocalAppointments(todayAppointments);
          return {
            mode: 'sheets',
            settings,
            appointments: todayAppointments,
            totalTodayRows,
          };
        }
      }
    } catch {
      // Fall back silently to local Prototype Mode
    }

    const settings = readLocalSettings();
    const appointments = readLocalAppointments(settings);
    return {
      mode: 'prototype',
      settings,
      appointments,
      totalTodayRows: appointments.length,
    };
  },

  async createAppointment(input: {
    patientName: string;
    mobile: string;
    problem: string;
    customSymptom?: string;
    currentSettings: ClinicSettings;
    currentAppointments: AppointmentRecord[];
  }): Promise<{
    appointment: AppointmentRecord;
    appointments: AppointmentRecord[];
    settings: ClinicSettings;
    totalTodayRows: number;
    mode: 'sheets' | 'prototype';
  }> {
    const validation = validateBookingInput({
      patientName: input.patientName,
      mobile: input.mobile,
      problem: input.problem,
      customSymptom: input.customSymptom,
    });

    if (!validation.valid || !validation.sanitized) {
      throw new Error('Please check all form fields and try again.');
    }

    // 1. LIVE RECHECK BEFORE ASSIGNING TOKEN: Fetch live Google Sheet state for today's IST date
    const liveState = await sheetService.loadState();
    const liveSettings = liveState.settings;
    const liveAppointments = liveState.appointments;
    const liveTotalRows = Math.max(liveAppointments.length, liveState.totalTodayRows);

    // 2. Evaluate strict 7:00 AM - 9:00 AM IST booking window & daily limit against live state
    const windowEval = evaluateBookingWindowIST(liveSettings, liveTotalRows, new Date());

    if (liveSettings.bookingStatus !== 'OPEN') {
      throw new Error(
        'OPD booking is currently paused or closed by the clinic. / बुकिंग अभी बंद है।'
      );
    }

    if (windowEval.windowPhase === 'BEFORE_OPEN') {
      throw new Error(
        `Booking opens at ${windowEval.openTime12h} (opens in ${windowEval.countdownToOpen.formattedEn}).`
      );
    }

    if (windowEval.windowPhase === 'AFTER_CLOSE') {
      throw new Error(
        `Today's booking window (${windowEval.openTime12h} – ${windowEval.closeTime12h}) is closed. Next booking opens tomorrow at ${windowEval.openTime12h}.`
      );
    }

    if (liveTotalRows >= liveSettings.dailyLimit) {
      throw new Error('Daily appointment limit reached. Please book tomorrow at 7:00 AM IST.');
    }

    const { dateString } = getISTDateComponents();

    // 3. Prevent duplicate bookings from the same 10-digit mobile number on today's IST date
    if (hasDuplicateBookingForDate(liveAppointments, validation.sanitized.mobile, dateString)) {
      throw new Error(
        `Mobile +91 ${validation.sanitized.mobile} already has an active token for today (${dateString}). / इस मोबाइल नंबर पर आज का टोकन पहले से बुक है।`
      );
    }

    // 4. Smart Next-Token Logic: Math.max(highestTokenNo, totalTodayRows) + 1
    const nextTokenNo = getSmartNextTokenNumber(liveAppointments, liveTotalRows);
    const expectedTime = calculateExpectedTime(
      liveSettings.opdStartTime,
      nextTokenNo,
      liveSettings.patientsPerHour
    );

    const timestamp = new Date().toISOString();
    const newRecord: AppointmentRecord = {
      id: `apt-${dateString}-${nextTokenNo}-${Date.now()}`,
      date: dateString,
      tokenNo: nextTokenNo,
      patientName: validation.sanitized.patientName.replace(/^'+/, ''),
      mobile: validation.sanitized.mobile,
      problem: validation.sanitized.problem.replace(/^'+/, ''),
      expectedTime,
      status: 'Waiting',
      createdAt: timestamp,
    };

    let mode: 'sheets' | 'prototype' = liveState.mode;
    let finalAppointments = [...liveAppointments, newRecord];
    let finalTotalRows = Math.max(finalAppointments.length, liveTotalRows + 1);

    const res = await fetch('/api/sheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'bookAppointment',
        timestamp,
        currentSettings: liveSettings,
        ...newRecord,
      }),
    });

    const result = (await res.json()) as {
      mode?: 'sheets' | 'prototype';
      synced?: boolean;
      error?: string;
      data?: {
        ok?: boolean;
        error?: string;
        tokenNo?: number;
        expectedTime?: string;
        settings?: Partial<ClinicSettings>;
        appointments?: AppointmentRecord[];
        totalTodayRows?: number;
      };
    };

    if (!res.ok && result.error) {
      throw new Error(result.error);
    }

    if (result.mode === 'sheets' && result.synced) {
      mode = 'sheets';
      if (typeof result.data?.tokenNo === 'number') {
        newRecord.tokenNo = result.data.tokenNo;
        newRecord.expectedTime =
          result.data.expectedTime ||
          calculateExpectedTime(
            liveSettings.opdStartTime,
            result.data.tokenNo,
            liveSettings.patientsPerHour
          );
      }
      if (Array.isArray(result.data?.appointments)) {
        finalAppointments = result.data.appointments.map((apt) => ({
          ...apt,
          expectedTime: calculateExpectedTime(
            liveSettings.opdStartTime,
            apt.tokenNo,
            liveSettings.patientsPerHour
          ),
        }));
      }
      if (typeof result.data?.totalTodayRows === 'number') {
        finalTotalRows = Math.max(finalAppointments.length, result.data.totalTodayRows);
      }
    }

    writeLocalAppointments(finalAppointments);
    return {
      appointment: newRecord,
      appointments: finalAppointments,
      settings: liveSettings,
      totalTodayRows: finalTotalRows,
      mode,
    };
  },

  async updateSettings(params: {
    nextSettings: ClinicSettings;
    currentAppointments: AppointmentRecord[];
  }): Promise<{ settings: ClinicSettings; appointments: AppointmentRecord[] }> {
    const tokens = getInMemoryAdminTokens();
    if (!tokens.idToken && !tokens.accessToken && !tokens.firebaseIdToken) {
      throw new Error('Unauthorized account. Please sign in with an authorized Google Admin account.');
    }

    const cleanSettings = normalizeSettings(params.nextSettings);

    const res = await fetch('/api/sheets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokens.idToken || tokens.firebaseIdToken || ''}`,
      },
      body: JSON.stringify({
        action: 'updateSettings',
        idToken: tokens.idToken,
        accessToken: tokens.accessToken,
        firebaseIdToken: tokens.firebaseIdToken,
        settings: cleanSettings,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || 'Unauthorized account.');
    }

    const recalculated = params.currentAppointments.map((apt) => ({
      ...apt,
      expectedTime: calculateExpectedTime(
        cleanSettings.opdStartTime,
        apt.tokenNo,
        cleanSettings.patientsPerHour
      ),
    }));

    writeLocalSettings(cleanSettings);
    writeLocalAppointments(recalculated);
    return { settings: cleanSettings, appointments: recalculated };
  },
};
