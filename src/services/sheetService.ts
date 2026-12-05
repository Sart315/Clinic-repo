import {
  AppointmentRecord,
  ClinicSettings,
  calculateExpectedTime,
  getISTDateComponents,
  normalizeTime24,
} from '@/src/utils/clinicLogic';

export interface BackendRawSettings {
  Daily_Limit: number;
  OPD_Start_Time: string;
  Patients_Per_Hour: number;
  Booking_Status: 'OPEN' | 'CLOSED';
  Booking_Start_Time: string;
  Booking_End_Time: string;
}

export interface ClinicCMS {
  Clinic_Name: string;
  Doctor_Name: string;
  Qualification: string;
  Location_Address: string;
  Map_Link: string;
  Phone_Number: string;
  WhatsApp_Number: string;
  Clinic_Timings_Text: string;
  Announcement_Banner: string;
}

export interface AdminPatientRow {
  token: number;
  name: string;
  phone: string;
  visited: boolean;
}

export interface DaySummaryItem {
  date: string;
  bookedCount: number;
  visitedCount: number;
}

export interface AdminDashboardPayload {
  date: string;
  todayIST: string;
  bookedCount: number;
  visitedCount: number;
  dailyLimit: number;
  patients: AdminPatientRow[];
  last7Days: DaySummaryItem[];
  settings: BackendRawSettings;
  cms: ClinicCMS;
}

export interface PublicStatusState {
  date: string;
  bookedCount: number;
  nextToken: number;
  dailyLimit: number;
  remainingSlots: number;
  expectedTime: string;
  withinWindow: boolean;
  isBookingOpen: boolean;
  rawSettings: BackendRawSettings;
  settings: ClinicSettings;
  cms: ClinicCMS;
}

export const ADMIN_TOKEN_SESSION_KEY = 'clinic_admin_session_token';

export const DEFAULT_CMS_VALUES: ClinicCMS = {
  Clinic_Name: 'Arogya Heritage Clinic',
  Doctor_Name: 'Dr. Raghavendra Sharma',
  Qualification: 'MBBS, MD — General & Family Medicine (14+ Yrs Exp.)',
  Location_Address: 'Main Road, Civil Lines, Near City Hospital — 226001',
  Map_Link: 'https://maps.google.com/?q=Civil+Lines+Hospital',
  Phone_Number: '+91 98765 43210',
  WhatsApp_Number: '919876543210',
  Clinic_Timings_Text: 'Mon – Sat · 10:00 AM – 06:30 PM IST',
  Announcement_Banner:
    'Online OPD Token Booking is open daily from 07:00 AM to 09:00 AM IST. Please arrive 15 minutes before your expected token time.',
};

export function getDefaultSettings(): ClinicSettings {
  return {
    dailyLimit: 300,
    opdStartTime: '10:00',
    patientsPerHour: 8,
    bookingStatus: 'OPEN',
    bookingOpenTime: '07:00',
    bookingCloseTime: '09:00',
  };
}

export function getStoredAdminToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token && token.trim()) {
      window.sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, token.trim());
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function parseBackendSettings(
  rawSettingsObj: Record<string, unknown> | undefined
): { rawSettings: BackendRawSettings; settings: ClinicSettings } {
  const defaults = getDefaultSettings();
  const s = rawSettingsObj || {};

  const bookingStart = normalizeTime24(
    String(s.Booking_Start_Time ?? s.bookingOpenTime ?? defaults.bookingOpenTime),
    '07:00'
  );
  const bookingEnd = normalizeTime24(
    String(s.Booking_End_Time ?? s.bookingCloseTime ?? defaults.bookingCloseTime),
    '09:00'
  );
  const opdStart = normalizeTime24(
    String(s.OPD_Start_Time ?? s.opdStartTime ?? defaults.opdStartTime),
    '10:00'
  );

  const rawLimit = Number(s.Daily_Limit ?? s.dailyLimit ?? defaults.dailyLimit);
  const dailyLimit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(300, Math.floor(rawLimit))
      : defaults.dailyLimit;

  const rawPph = Number(s.Patients_Per_Hour ?? s.patientsPerHour ?? defaults.patientsPerHour);
  const patientsPerHour =
    Number.isFinite(rawPph) && rawPph >= 1
      ? Math.min(60, Math.floor(rawPph))
      : defaults.patientsPerHour;

  const statusStr = String(s.Booking_Status ?? s.bookingStatus ?? 'OPEN')
    .trim()
    .toUpperCase();
  const bookingStatus: 'OPEN' | 'CLOSED' = statusStr === 'CLOSED' ? 'CLOSED' : 'OPEN';

  return {
    rawSettings: {
      Daily_Limit: dailyLimit,
      OPD_Start_Time: opdStart,
      Patients_Per_Hour: patientsPerHour,
      Booking_Status: bookingStatus,
      Booking_Start_Time: bookingStart,
      Booking_End_Time: bookingEnd,
    },
    settings: {
      dailyLimit,
      opdStartTime: opdStart,
      patientsPerHour,
      bookingStatus,
      bookingOpenTime: bookingStart,
      bookingCloseTime: bookingEnd,
    },
  };
}

export function parseCMS(rawCmsObj: Record<string, unknown> | undefined): ClinicCMS {
  const c = rawCmsObj || {};
  return {
    Clinic_Name: String(c.Clinic_Name ?? DEFAULT_CMS_VALUES.Clinic_Name),
    Doctor_Name: String(c.Doctor_Name ?? DEFAULT_CMS_VALUES.Doctor_Name),
    Qualification: String(c.Qualification ?? DEFAULT_CMS_VALUES.Qualification),
    Location_Address: String(c.Location_Address ?? DEFAULT_CMS_VALUES.Location_Address),
    Map_Link: String(c.Map_Link ?? DEFAULT_CMS_VALUES.Map_Link),
    Phone_Number: String(c.Phone_Number ?? DEFAULT_CMS_VALUES.Phone_Number),
    WhatsApp_Number: String(c.WhatsApp_Number ?? DEFAULT_CMS_VALUES.WhatsApp_Number),
    Clinic_Timings_Text: String(c.Clinic_Timings_Text ?? DEFAULT_CMS_VALUES.Clinic_Timings_Text),
    Announcement_Banner:
      c.Announcement_Banner !== undefined
        ? String(c.Announcement_Banner)
        : DEFAULT_CMS_VALUES.Announcement_Banner,
  };
}

export const sheetService = {
  /**
   * Public status polling (`GET /api/status`).
   * Never returns patient names or phone numbers.
   */
  async loadState(): Promise<PublicStatusState> {
    const res = await fetch(`/api/status?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error('Failed to load clinic status.');
    }
    const payload = (await res.json()) as Record<string, unknown>;
    const { dateString } = getISTDateComponents();
    const date = typeof payload.date === 'string' ? payload.date : dateString;

    const rawSettingsObj =
      payload.settings && typeof payload.settings === 'object'
        ? (payload.settings as Record<string, unknown>)
        : undefined;
    const { rawSettings, settings } = parseBackendSettings(rawSettingsObj);

    const rawCmsObj =
      payload.cms && typeof payload.cms === 'object'
        ? (payload.cms as Record<string, unknown>)
        : undefined;
    const cms = parseCMS(rawCmsObj);

    const bookedCount =
      typeof payload.bookedCount === 'number' && Number.isFinite(payload.bookedCount)
        ? Math.max(0, Math.floor(payload.bookedCount))
        : 0;
    const nextToken =
      typeof payload.nextToken === 'number' && Number.isFinite(payload.nextToken)
        ? Math.max(1, Math.floor(payload.nextToken))
        : bookedCount + 1;
    const dailyLimit =
      typeof payload.dailyLimit === 'number' && Number.isFinite(payload.dailyLimit)
        ? Math.min(300, Math.max(1, Math.floor(payload.dailyLimit)))
        : settings.dailyLimit;
    const remainingSlots =
      typeof payload.remainingSlots === 'number' && Number.isFinite(payload.remainingSlots)
        ? Math.max(0, Math.floor(payload.remainingSlots))
        : Math.max(0, dailyLimit - bookedCount);

    const expectedTime =
      typeof payload.expectedTime === 'string' && payload.expectedTime.trim()
        ? payload.expectedTime.trim()
        : calculateExpectedTime(settings.opdStartTime, nextToken, settings.patientsPerHour);

    const withinWindow = Boolean(payload.withinWindow);
    const isBookingOpen = Boolean(payload.isBookingOpen);

    return {
      date,
      bookedCount,
      nextToken,
      dailyLimit,
      remainingSlots,
      expectedTime,
      withinWindow,
      isBookingOpen,
      rawSettings,
      settings,
      cms,
    };
  },

  /**
   * Public patient booking (`POST /api/book`) with bot & spam protection.
   */
  async bookPatientToken(input: {
    name: string;
    phone: string;
    website: string;
    formFillMs: number;
    mathA: number;
    mathB: number;
    mathAnswer: number;
  }): Promise<{
    token: number;
    expectedTime: string;
    appointment: AppointmentRecord;
  }> {
    const res = await fetch('/api/book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: input.name,
        phone: input.phone,
        website: input.website,
        formFillMs: input.formFillMs,
        mathA: input.mathA,
        mathB: input.mathB,
        mathAnswer: input.mathAnswer,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data.error) {
      throw new Error(
        typeof data.error === 'string' ? data.error : 'Unable to complete booking.'
      );
    }

    const token = Number(data.token) || 1;
    const expectedTime =
      typeof data.expectedTime === 'string' ? data.expectedTime : '10:00 AM IST';
    const date =
      typeof data.date === 'string' ? data.date : getISTDateComponents().dateString;

    const appointment: AppointmentRecord = {
      id: `apt-${date}-${token}`,
      date,
      tokenNo: token,
      patientName: input.name.trim(),
      mobile: input.phone.trim(),
      problem: 'OPD Consultation',
      expectedTime,
      status: 'Waiting',
      createdAt: new Date().toISOString(),
    };

    return {
      token,
      expectedTime,
      appointment,
    };
  },

  /**
   * Server-verified Admin Login (`POST /api/login`)
   */
  async adminLogin(password: string): Promise<{ token: string; expiresAt: number }> {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      token?: string;
      expiresAt?: number;
      error?: string;
    };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Invalid admin password.');
    }
    setStoredAdminToken(data.token);
    return {
      token: data.token,
      expiresAt: data.expiresAt || Date.now() + 6 * 60 * 60 * 1000,
    };
  },

  /**
   * Server-verified Admin Data Fetch (`GET /api/admin?date=yyyy-MM-dd`)
   */
  async getAdminData(token: string, date?: string): Promise<AdminDashboardPayload> {
    const query = new URLSearchParams({ t: String(Date.now()) });
    if (date) query.set('date', date);

    const res = await fetch(`/api/admin?${query.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    if (res.status === 401) {
      setStoredAdminToken(null);
      throw new Error('UNAUTHORIZED');
    }

    const data = (await res.json().catch(() => ({}))) as AdminDashboardPayload & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to load admin queue data.');
    }
    return data;
  },

  /**
   * Server-verified Toggle Visited Checkbox (`POST /api/toggle-visited`)
   */
  async toggleVisited(params: {
    token: string;
    date: string;
    patientToken: number;
    visited: boolean;
  }): Promise<AdminDashboardPayload> {
    const res = await fetch('/api/toggle-visited', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        action: 'toggleVisited',
        date: params.date,
        tokenNumber: params.patientToken,
        visited: params.visited,
      }),
    });

    if (res.status === 401) {
      setStoredAdminToken(null);
      throw new Error('UNAUTHORIZED');
    }

    const data = (await res.json().catch(() => ({}))) as AdminDashboardPayload & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update visited status.');
    }
    return data;
  },

  /**
   * Server-verified Update Settings (`POST /api/settings`)
   */
  async updateSettings(
    token: string,
    nextSettings: ClinicSettings,
    selectedDate?: string
  ): Promise<AdminDashboardPayload> {
    const payload = {
      action: 'updateSettings',
      date: selectedDate,
      Daily_Limit: Math.max(1, Math.min(300, Math.floor(Number(nextSettings.dailyLimit) || 300))),
      OPD_Start_Time: normalizeTime24(nextSettings.opdStartTime, '10:00'),
      Patients_Per_Hour: Math.max(
        1,
        Math.min(60, Math.floor(Number(nextSettings.patientsPerHour) || 8))
      ),
      Booking_Status:
        nextSettings.bookingStatus === 'CLOSED' || nextSettings.bookingStatus === 'PAUSED'
          ? 'CLOSED'
          : 'OPEN',
      Booking_Start_Time: normalizeTime24(nextSettings.bookingOpenTime, '07:00'),
      Booking_End_Time: normalizeTime24(nextSettings.bookingCloseTime, '09:00'),
    };

    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 401) {
      setStoredAdminToken(null);
      throw new Error('UNAUTHORIZED');
    }

    const data = (await res.json().catch(() => ({}))) as AdminDashboardPayload & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save timing settings.');
    }
    return data;
  },

  /**
   * Server-verified Update Clinic CMS (`POST /api/cms`)
   */
  async updateCMS(
    token: string,
    cms: ClinicCMS,
    selectedDate?: string
  ): Promise<AdminDashboardPayload> {
    const res = await fetch('/api/cms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'updateCMS',
        date: selectedDate,
        cms,
      }),
    });

    if (res.status === 401) {
      setStoredAdminToken(null);
      throw new Error('UNAUTHORIZED');
    }

    const data = (await res.json().catch(() => ({}))) as AdminDashboardPayload & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save Clinic CMS details.');
    }
    return data;
  },

  /**
   * Server-verified Admin Logout (`POST /api/logout`)
   */
  async adminLogout(token: string | null): Promise<void> {
    setStoredAdminToken(null);
    if (!token) return;
    await fetch('/api/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => {});
  },
};
