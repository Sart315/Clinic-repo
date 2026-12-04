import { clinicConfig } from '@/src/config/clinicConfig';
import {
  AppointmentRecord,
  ClinicSettings,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getISTDateComponents,
  getSmartNextTokenNumber,
  hasDuplicateBookingForDate,
  normalizeTime24,
  validateBookingInput,
} from '@/src/utils/clinicLogic';

const STORAGE_KEY_SETTINGS = 'clinic_live_settings_v4';
const STORAGE_KEY_APPOINTMENTS = 'clinic_live_appointments_v4';

export interface SheetSyncState {
  mode: 'sheets' | 'prototype';
  googleSheetConnected: boolean;
  spreadsheetUrl: string | null;
  dailySheetName: string;
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  totalTodayRows: number;
}

export function getDefaultSettings(): ClinicSettings {
  return {
    dailyLimit: clinicConfig.opd.dailyLimit,
    opdStartTime: normalizeTime24(clinicConfig.opd.opdStartTime, '09:30'),
    patientsPerHour: clinicConfig.opd.patientsPerHour,
    bookingStatus: 'OPEN',
    bookingOpenTime: normalizeTime24(clinicConfig.opd.bookingOpenTimeIST, '07:00'),
    bookingCloseTime: '09:00',
  };
}

export function normalizeSettings(parsed: Partial<ClinicSettings> | undefined): ClinicSettings {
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
    opdStartTime: normalizeTime24(parsed.opdStartTime, defaults.opdStartTime),
    patientsPerHour:
      typeof parsed.patientsPerHour === 'number' &&
      parsed.patientsPerHour >= 1 &&
      parsed.patientsPerHour <= 30
        ? Math.floor(parsed.patientsPerHour)
        : defaults.patientsPerHour,
    bookingStatus: status,
    bookingOpenTime: normalizeTime24(parsed.bookingOpenTime, defaults.bookingOpenTime || '07:00'),
    bookingCloseTime: normalizeTime24(parsed.bookingCloseTime, defaults.bookingCloseTime || '09:00'),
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
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_APPOINTMENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AppointmentRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && item.date === dateString)
      .map((apt) => ({
        ...apt,
        expectedTime: calculateExpectedTime(
          settings.opdStartTime,
          apt.tokenNo,
          settings.patientsPerHour
        ),
      }));
  } catch {
    return [];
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
          googleSheetConnected?: boolean;
          spreadsheetUrl?: string | null;
          dailySheetName?: string;
          data?: {
            dailySheetName?: string;
            spreadsheetUrl?: string | null;
            settings?: Partial<ClinicSettings>;
            appointments?: AppointmentRecord[];
            totalTodayRows?: number;
          };
        };
        if (payload.connected && payload.data) {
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
            mode: payload.mode || 'sheets',
            googleSheetConnected: Boolean(payload.googleSheetConnected),
            spreadsheetUrl:
              payload.spreadsheetUrl || payload.data.spreadsheetUrl || null,
            dailySheetName: payload.data.dailySheetName || payload.dailySheetName || dateString,
            settings,
            appointments: todayAppointments,
            totalTodayRows,
          };
        }
      }
    } catch {
      // Fall back silently to local state
    }

    const settings = readLocalSettings();
    const appointments = readLocalAppointments(settings);
    return {
      mode: 'prototype',
      googleSheetConnected: false,
      spreadsheetUrl: null,
      dailySheetName: dateString,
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
    dailySheetName: string;
    googleSheetConnected: boolean;
    spreadsheetUrl: string | null;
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

    // 2. Evaluate IST booking window & daily limit against live state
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
        `Today's booking window (${windowEval.openTime12h} – ${windowEval.closeTime12h}) is closed. Next booking opens at ${windowEval.openTime12h}.`
      );
    }

    if (liveTotalRows >= liveSettings.dailyLimit) {
      throw new Error(
        `Daily appointment limit (${liveSettings.dailyLimit}) reached for today.`
      );
    }

    const { dateString } = getISTDateComponents();

    // 3. Prevent duplicate bookings from the same 10-digit mobile number on today's IST date
    if (hasDuplicateBookingForDate(liveAppointments, validation.sanitized.mobile, dateString)) {
      throw new Error(
        `Mobile +91 ${validation.sanitized.mobile} already has an active token for today (${dateString}). / इस मोबाइल नंबर पर आज का टोकन पहले से बुक है।`
      );
    }

    // 4. Smart Next-Token Logic: Starts at #1 on empty sheet, or next after any manual sheet entry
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
      googleSheetConnected?: boolean;
      spreadsheetUrl?: string | null;
      error?: string;
      data?: {
        ok?: boolean;
        error?: string;
        dailySheetName?: string;
        tokenNo?: number;
        expectedTime?: string;
        appointment?: AppointmentRecord;
        settings?: Partial<ClinicSettings>;
        appointments?: AppointmentRecord[];
        totalTodayRows?: number;
      };
    };

    if (!res.ok && result.error) {
      throw new Error(result.error);
    }

    // 5. LIVE RECHECK AFTER BOOKING: Update token number, expected time, and queue from authoritative response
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

    const finalAppointments = Array.isArray(result.data?.appointments)
      ? result.data.appointments.map((apt) => ({
          ...apt,
          expectedTime: calculateExpectedTime(
            liveSettings.opdStartTime,
            apt.tokenNo,
            liveSettings.patientsPerHour
          ),
        }))
      : [...liveAppointments, newRecord];

    const finalTotalRows = Math.max(
      finalAppointments.length,
      typeof result.data?.totalTodayRows === 'number'
        ? result.data.totalTodayRows
        : finalAppointments.length
    );

    writeLocalAppointments(finalAppointments);

    return {
      appointment: newRecord,
      appointments: finalAppointments,
      settings: liveSettings,
      totalTodayRows: finalTotalRows,
      dailySheetName: result.data?.dailySheetName || liveState.dailySheetName || dateString,
      googleSheetConnected: Boolean(
        result.googleSheetConnected ?? liveState.googleSheetConnected
      ),
      spreadsheetUrl: result.spreadsheetUrl || liveState.spreadsheetUrl || null,
      mode: result.mode || liveState.mode,
    };
  },

  async updateSettings(params: {
    nextSettings: ClinicSettings;
    currentAppointments: AppointmentRecord[];
    spreadsheetInput?: string;
  }): Promise<{
    settings: ClinicSettings;
    appointments: AppointmentRecord[];
    googleSheetConnected?: boolean;
    spreadsheetUrl?: string | null;
  }> {
    const cleanSettings = normalizeSettings(params.nextSettings);

    writeLocalSettings(cleanSettings);

    const res = await fetch('/api/sheets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'updateSettings',
        settings: cleanSettings,
        spreadsheetInput: params.spreadsheetInput,
      }),
    });

    if (!res.ok) {
      const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || 'Unable to save settings.');
    }

    const payload = (await res.json().catch(() => ({}))) as {
      googleSheetConnected?: boolean;
      spreadsheetUrl?: string | null;
      data?: {
        settings?: Partial<ClinicSettings>;
        appointments?: AppointmentRecord[];
      };
    };

    const authoritativeSettings = payload.data?.settings
      ? normalizeSettings(payload.data.settings)
      : cleanSettings;

    const sourceAppointments = Array.isArray(payload.data?.appointments)
      ? payload.data.appointments
      : params.currentAppointments;

    const recalculated = sourceAppointments.map((apt) => ({
      ...apt,
      expectedTime: calculateExpectedTime(
        authoritativeSettings.opdStartTime,
        apt.tokenNo,
        authoritativeSettings.patientsPerHour
      ),
    }));

    writeLocalSettings(authoritativeSettings);
    writeLocalAppointments(recalculated);
    return {
      settings: authoritativeSettings,
      appointments: recalculated,
      googleSheetConnected: payload.googleSheetConnected,
      spreadsheetUrl: payload.spreadsheetUrl,
    };
  },
};
