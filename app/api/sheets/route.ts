import { NextRequest, NextResponse } from 'next/server';
import { clinicConfig } from '@/src/config/clinicConfig';
import {
  AppointmentRecord,
  AppointmentStatus,
  ClinicSettings,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getISTDateComponents,
  getSmartNextTokenNumber,
  hasDuplicateBookingForDate,
  normalizeIndianMobile,
  normalizeTime24,
  sanitizeInput,
  validateIndianMobile,
} from '@/src/utils/clinicLogic';

const ALLOWED_SCRIPT_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);
const DEFAULT_SPREADSHEET_TITLE = 'Clinic OPD Appointments — Live Token System';
const DAILY_SHEET_HEADERS = [
  'Date',
  'Token_No',
  'Patient_Name',
  'Mobile',
  'Problem',
  'Expected_Time',
  'Status',
  'Timestamp',
  'ID',
];

interface ServerDailyStore {
  settings: ClinicSettings;
  hasCustomBookingWindow: boolean;
  dailySheets: Record<string, AppointmentRecord[]>;
  customAppsScriptUrl: string | null;
  googleOAuthAccessToken: string | null;
  googleAdminEmail: string | null;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  spreadsheetTitle: string | null;
  lastSyncError: string | null;
}

const globalForClinic = globalThis as unknown as {
  __clinicServerStore?: ServerDailyStore;
};

function getServerStore(): ServerDailyStore {
  if (!globalForClinic.__clinicServerStore) {
    globalForClinic.__clinicServerStore = {
      settings: {
        dailyLimit: clinicConfig.opd.dailyLimit,
        opdStartTime: normalizeTime24(clinicConfig.opd.opdStartTime, '09:30'),
        patientsPerHour: clinicConfig.opd.patientsPerHour,
        bookingStatus: 'OPEN',
        bookingOpenTime: normalizeTime24(clinicConfig.opd.bookingOpenTimeIST, '07:00'),
        bookingCloseTime: '09:00',
      },
      hasCustomBookingWindow: false,
      dailySheets: {},
      customAppsScriptUrl: null,
      googleOAuthAccessToken: null,
      googleAdminEmail: null,
      spreadsheetId: null,
      spreadsheetUrl: null,
      spreadsheetTitle: null,
      lastSyncError: null,
    };
  }
  return globalForClinic.__clinicServerStore;
}

function ensureServerDailySheet(dateIST: string): AppointmentRecord[] {
  const store = getServerStore();
  if (!store.dailySheets[dateIST]) {
    store.dailySheets[dateIST] = [];
  }
  return store.dailySheets[dateIST];
}

function validateAppsScriptUrl(rawUrl: string | undefined | null): string | null {
  const raw = rawUrl?.trim();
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

function extractSpreadsheetIdFromInput(rawInput: string | undefined | null): string | null {
  const raw = rawInput?.trim();
  if (!raw) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(raw);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{25,60}$/.test(raw)) {
    return raw;
  }
  return null;
}

function getActiveAppsScriptUrl(): string | null {
  const store = getServerStore();
  return (
    validateAppsScriptUrl(store.customAppsScriptUrl) ||
    validateAppsScriptUrl(process.env.VITE_APPS_SCRIPT_URL)
  );
}

function normalizeStatusValue(raw: unknown): AppointmentStatus {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (s === 'in consultation' || s === 'consulting') return 'In Consultation';
  if (s === 'completed' || s === 'done') return 'Completed';
  if (s === 'no-show' || s === 'noshow' || s === 'absent') return 'No-Show';
  return 'Waiting';
}

/**
 * Parses rows from a Google Sheet daily tab (tolerating any manual secretary entry format:
 * e.g., standard columns, or token number typed in Col A/B, or patient name typed without token number).
 */
function parseSheetRowsForToday(
  rows: unknown[][],
  dateIST: string,
  settings: ClinicSettings
): {
  appointments: AppointmentRecord[];
  totalTodayRows: number;
  highestTokenNo: number;
  nextTokenNo: number;
} {
  const appointments: AppointmentRecord[] = [];
  let highestTokenNo = 0;
  let totalTodayRows = 0;
  const takenTokens = new Set<number>();

  for (let i = 0; i < rows.length; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [];
    const col0 = String(row[0] ?? '').trim();
    const col1 = String(row[1] ?? '').trim();
    const col2 = String(row[2] ?? '').trim();
    const col3 = String(row[3] ?? '').trim();
    const col4 = String(row[4] ?? '').trim();
    const col5 = String(row[5] ?? '').trim();
    const col6 = String(row[6] ?? '').trim();
    const col7 = String(row[7] ?? '').trim();
    const col8 = String(row[8] ?? '').trim();

    // Skip header row if it matches column titles
    if (
      i === 0 &&
      (col0.toLowerCase() === 'date' ||
        col1.toLowerCase().includes('token') ||
        col2.toLowerCase().includes('patient') ||
        col0.toLowerCase().includes('token'))
    ) {
      continue;
    }

    // Ignore completely blank rows
    if (!col0 && !col1 && !col2 && !col3 && !col4) {
      continue;
    }

    totalTodayRows++;

    // Detect if secretary typed token number in Col A (e.g. "1", "2") instead of Date
    const col0IsPureSmallNumber = /^\d{1,3}$/.test(col0.replace(/^#/, ''));
    const col1Digits = col1.replace(/\D/g, '');
    const col1AsToken =
      col1Digits.length > 0 && col1Digits.length <= 4 ? parseInt(col1Digits, 10) : NaN;

    let parsedToken = NaN;
    let rawName = col2;
    let rawMobile = col3;
    let rawProblem = col4;
    let rawStatus = col6;

    if (!Number.isNaN(col1AsToken) && col1AsToken > 0) {
      parsedToken = col1AsToken;
    } else if (col0IsPureSmallNumber) {
      parsedToken = parseInt(col0.replace(/^#/, ''), 10);
      if (!rawName && col1 && !/^\d{10}$/.test(col1.replace(/\D/g, ''))) {
        rawName = col1;
      }
      if (!rawMobile && /^\d{10,12}$/.test(col2.replace(/\D/g, ''))) {
        rawMobile = col2;
      }
    }

    // If secretary typed a patient name in Col A or Col B without a date/token
    if (!rawName) {
      if (col1 && Number.isNaN(col1AsToken)) {
        rawName = col1;
      } else if (col0 && !col0IsPureSmallNumber && !/^\d{4}-\d{2}-\d{2}$/.test(col0)) {
        rawName = col0;
      }
    }

    let effectiveTokenNo =
      !Number.isNaN(parsedToken) && parsedToken > 0 ? parsedToken : totalTodayRows;
    while (takenTokens.has(effectiveTokenNo)) {
      effectiveTokenNo++;
    }
    takenTokens.add(effectiveTokenNo);

    if (effectiveTokenNo > highestTokenNo) {
      highestTokenNo = effectiveTokenNo;
    }

    const computedExpected = calculateExpectedTime(
      settings.opdStartTime,
      effectiveTokenNo,
      settings.patientsPerHour
    );

    appointments.push({
      id: col8 || `sheet-${dateIST}-token-${effectiveTokenNo}-row-${i + 1}`,
      date: dateIST,
      tokenNo: effectiveTokenNo,
      patientName: (rawName || `Sheet Entry #${effectiveTokenNo}`).replace(/^'+/, ''),
      mobile: normalizeIndianMobile(rawMobile),
      problem: (rawProblem || 'Manual Google Sheet Entry').replace(/^'+/, ''),
      expectedTime: computedExpected || col5,
      status: normalizeStatusValue(rawStatus),
      createdAt: col7 || dateIST,
    });
  }

  // Sort by tokenNo ascending so queue order is always clear
  appointments.sort((a, b) => a.tokenNo - b.tokenNo);
  const nextTokenNo = getSmartNextTokenNumber(appointments, totalTodayRows);

  return {
    appointments,
    totalTodayRows,
    highestTokenNo,
    nextTokenNo,
  };
}

/**
 * Ensures the Google Spreadsheet and Today's Separate Daily Sheet Tab (`YYYY-MM-DD`) exist
 * in the user's Google account using the Google Sheets v4 & Drive v3 REST APIs.
 */
async function ensureGoogleSpreadsheetAndDailyTab(params: {
  accessToken: string;
  dateIST: string;
  preferredSpreadsheetId?: string | null;
}): Promise<{
  ok: boolean;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  spreadsheetTitle?: string;
  error?: string;
}> {
  const { accessToken, dateIST, preferredSpreadsheetId } = params;
  const store = getServerStore();
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  let targetSpreadsheetId = preferredSpreadsheetId || store.spreadsheetId;
  let existingSheetTitles: string[] = [];
  let spreadsheetTitle = store.spreadsheetTitle || DEFAULT_SPREADSHEET_TITLE;

  // 1. Check if targetSpreadsheetId is accessible
  if (targetSpreadsheetId) {
    try {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}?includeGridData=false`,
        { method: 'GET', headers: authHeaders, cache: 'no-store' }
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as {
          spreadsheetId?: string;
          properties?: { title?: string };
          sheets?: { properties?: { title?: string } }[];
        };
        spreadsheetTitle = meta.properties?.title || spreadsheetTitle;
        existingSheetTitles = (meta.sheets || [])
          .map((s) => s.properties?.title || '')
          .filter(Boolean);
      } else if (metaRes.status === 401 || metaRes.status === 403) {
        return {
          ok: false,
          error: 'Google OAuth token expired or lacks permission for this Google Sheet. Please click Connect Google Sheets again.',
        };
      } else {
        targetSpreadsheetId = null;
      }
    } catch {
      targetSpreadsheetId = null;
    }
  }

  // 2. If no spreadsheetId yet, search Google Drive for an existing "Clinic OPD Appointments — Live Token System"
  if (!targetSpreadsheetId) {
    try {
      const q = `name = '${DEFAULT_SPREADSHEET_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
        { method: 'GET', headers: authHeaders, cache: 'no-store' }
      );
      if (driveRes.ok) {
        const driveData = (await driveRes.json()) as {
          files?: { id?: string; name?: string }[];
        };
        const found = driveData.files?.[0];
        if (found?.id) {
          targetSpreadsheetId = found.id;
          spreadsheetTitle = found.name || DEFAULT_SPREADSHEET_TITLE;
          const metaRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}?includeGridData=false`,
            { method: 'GET', headers: authHeaders, cache: 'no-store' }
          );
          if (metaRes.ok) {
            const meta = (await metaRes.json()) as {
              sheets?: { properties?: { title?: string } }[];
            };
            existingSheetTitles = (meta.sheets || [])
              .map((s) => s.properties?.title || '')
              .filter(Boolean);
          }
        }
      }
    } catch {
      // Proceed to create a brand-new spreadsheet
    }
  }

  // 3. If still not found, automatically create a brand-new Google Spreadsheet in the user's Google Sheets!
  if (!targetSpreadsheetId) {
    try {
      const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          properties: {
            title: DEFAULT_SPREADSHEET_TITLE,
            timeZone: 'Asia/Kolkata',
          },
          sheets: [
            {
              properties: {
                title: dateIST,
                index: 0,
                gridProperties: { frozenRowCount: 1 },
              },
            },
            {
              properties: {
                title: 'Settings',
                index: 1,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          ],
        }),
        cache: 'no-store',
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return {
          ok: false,
          error: `Could not create Google Sheet (${createRes.status}): ${errText.slice(0, 140)}`,
        };
      }

      const created = (await createRes.json()) as {
        spreadsheetId?: string;
        properties?: { title?: string };
      };
      targetSpreadsheetId = created.spreadsheetId || null;
      spreadsheetTitle = created.properties?.title || DEFAULT_SPREADSHEET_TITLE;
      existingSheetTitles = [dateIST, 'Settings'];

      if (targetSpreadsheetId) {
        // Initialize headers on today's tab and Settings tab
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}/values:batchUpdate`,
          {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              valueInputOption: 'USER_ENTERED',
              data: [
                {
                  range: `'${dateIST}'!A1:I1`,
                  values: [DAILY_SHEET_HEADERS],
                },
                {
                  range: 'Settings!A1:B7',
                  values: [
                    ['Key', 'Value'],
                    ['Daily_Limit', String(store.settings.dailyLimit)],
                    ['OPD_Start_Time', `'${store.settings.opdStartTime}`],
                    ['Patients_Per_Hour', String(store.settings.patientsPerHour)],
                    ['Booking_Status', store.settings.bookingStatus],
                    ['Booking_Open_Time', `'${store.settings.bookingOpenTime || '07:00'}`],
                    ['Booking_Close_Time', `'${store.settings.bookingCloseTime || '09:00'}`],
                  ],
                },
              ],
            }),
            cache: 'no-store',
          }
        );
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create Google Spreadsheet.',
      };
    }
  }

  if (!targetSpreadsheetId) {
    return { ok: false, error: 'Unable to determine Google Spreadsheet ID.' };
  }

  // 4. Ensure Today's Separate Daily Sheet Tab (e.g. "2026-12-04") and "Settings" tab exist
  const addSheetRequests: unknown[] = [];
  const needDailyTab = !existingSheetTitles.includes(dateIST);
  const needSettingsTab = !existingSheetTitles.includes('Settings');

  if (needDailyTab) {
    addSheetRequests.push({
      addSheet: {
        properties: {
          title: dateIST,
          index: 0,
          gridProperties: { frozenRowCount: 1 },
        },
      },
    });
  }
  if (needSettingsTab) {
    addSheetRequests.push({
      addSheet: {
        properties: {
          title: 'Settings',
          gridProperties: { frozenRowCount: 1 },
        },
      },
    });
  }

  if (addSheetRequests.length > 0) {
    try {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}:batchUpdate`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ requests: addSheetRequests }),
          cache: 'no-store',
        }
      );

      const initData: unknown[] = [];
      if (needDailyTab) {
        initData.push({
          range: `'${dateIST}'!A1:I1`,
          values: [DAILY_SHEET_HEADERS],
        });
      }
      if (needSettingsTab) {
        initData.push({
          range: 'Settings!A1:B7',
          values: [
            ['Key', 'Value'],
            ['Daily_Limit', String(store.settings.dailyLimit)],
            ['OPD_Start_Time', `'${store.settings.opdStartTime}`],
            ['Patients_Per_Hour', String(store.settings.patientsPerHour)],
            ['Booking_Status', store.settings.bookingStatus],
            ['Booking_Open_Time', `'${store.settings.bookingOpenTime || '07:00'}`],
            ['Booking_Close_Time', `'${store.settings.bookingCloseTime || '09:00'}`],
          ],
        });
      }

      if (initData.length > 0) {
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}/values:batchUpdate`,
          {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              valueInputOption: 'USER_ENTERED',
              data: initData,
            }),
            cache: 'no-store',
          }
        );
      }
    } catch {
      // Ignore if tab was concurrently created
    }
  }

  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/edit`;
  store.spreadsheetId = targetSpreadsheetId;
  store.spreadsheetUrl = spreadsheetUrl;
  store.spreadsheetTitle = spreadsheetTitle;
  store.lastSyncError = null;

  return {
    ok: true,
    spreadsheetId: targetSpreadsheetId,
    spreadsheetUrl,
    spreadsheetTitle,
  };
}

/**
 * Fetches live appointments and settings directly from the user's Google Sheet via Sheets v4 API.
 */
async function syncFromGoogleSheetsAPI(dateIST: string): Promise<{
  ok: boolean;
  settings: ClinicSettings;
  appointments: AppointmentRecord[];
  totalTodayRows: number;
  nextTokenNo: number;
  dailySheetName: string;
  spreadsheetUrl: string | null;
} | null> {
  const store = getServerStore();
  if (!store.googleOAuthAccessToken) return null;

  const ensured = await ensureGoogleSpreadsheetAndDailyTab({
    accessToken: store.googleOAuthAccessToken,
    dateIST,
    preferredSpreadsheetId: store.spreadsheetId,
  });

  if (!ensured.ok || !ensured.spreadsheetId) {
    store.lastSyncError = ensured.error || 'Google Sheets sync failed.';
    return null;
  }

  const spreadsheetId = ensured.spreadsheetId;
  const authHeaders = {
    Authorization: `Bearer ${store.googleOAuthAccessToken}`,
    'Content-Type': 'application/json',
  };

  try {
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?ranges=${encodeURIComponent(`'${dateIST}'!A1:I500`)}&ranges=${encodeURIComponent('Settings!A1:B20')}`,
      { method: 'GET', headers: authHeaders, cache: 'no-store' }
    );

    if (!batchRes.ok) {
      return null;
    }

    const batchData = (await batchRes.json()) as {
      valueRanges?: { range?: string; values?: unknown[][] }[];
    };

    const dailyValues = batchData.valueRanges?.[0]?.values || [];
    const settingsValues = batchData.valueRanges?.[1]?.values || [];

    // Ensure header row exists on today's tab if sheet was completely blank
    if (dailyValues.length === 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${dateIST}'!A1:I1`)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({ values: [DAILY_SHEET_HEADERS] }),
          cache: 'no-store',
        }
      );
    }

    // Parse settings from Settings tab if user hasn't overridden them in memory
    if (!store.hasCustomBookingWindow && settingsValues.length > 1) {
      const map: Record<string, string> = {};
      for (let r = 1; r < settingsValues.length; r++) {
        const k = String(settingsValues[r]?.[0] || '').trim();
        const v = String(settingsValues[r]?.[1] || '').trim();
        if (k) map[k] = v;
      }
      store.settings = {
        dailyLimit: Math.max(
          1,
          Math.min(500, parseInt(map.Daily_Limit || '', 10) || store.settings.dailyLimit)
        ),
        opdStartTime: normalizeTime24(map.OPD_Start_Time, store.settings.opdStartTime),
        patientsPerHour: Math.max(
          1,
          Math.min(
            30,
            parseInt(map.Patients_Per_Hour || '', 10) || store.settings.patientsPerHour
          )
        ),
        bookingStatus:
          (map.Booking_Status || '').toUpperCase() === 'PAUSED'
            ? 'PAUSED'
            : (map.Booking_Status || '').toUpperCase() === 'CLOSED'
              ? 'CLOSED'
              : 'OPEN',
        bookingOpenTime: normalizeTime24(
          map.Booking_Open_Time,
          store.settings.bookingOpenTime || '07:00'
        ),
        bookingCloseTime: normalizeTime24(
          map.Booking_Close_Time,
          store.settings.bookingCloseTime || '09:00'
        ),
      };
    }

    const parsed = parseSheetRowsForToday(dailyValues, dateIST, store.settings);
    store.dailySheets[dateIST] = parsed.appointments;
    store.lastSyncError = null;

    return {
      ok: true,
      settings: store.settings,
      appointments: parsed.appointments,
      totalTodayRows: parsed.totalTodayRows,
      nextTokenNo: parsed.nextTokenNo,
      dailySheetName: dateIST,
      spreadsheetUrl: store.spreadsheetUrl,
    };
  } catch {
    return null;
  }
}

async function appendRowToGoogleSheetsAPI(
  dateIST: string,
  record: AppointmentRecord
): Promise<boolean> {
  const store = getServerStore();
  if (!store.googleOAuthAccessToken) return false;

  const ensured = await ensureGoogleSpreadsheetAndDailyTab({
    accessToken: store.googleOAuthAccessToken,
    dateIST,
    preferredSpreadsheetId: store.spreadsheetId,
  });
  if (!ensured.ok || !ensured.spreadsheetId) return false;

  try {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(ensured.spreadsheetId)}/values/${encodeURIComponent(`'${dateIST}'!A:I`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${store.googleOAuthAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [
            [
              record.date,
              record.tokenNo,
              record.patientName,
              `'${record.mobile}`,
              record.problem,
              record.expectedTime,
              record.status,
              record.createdAt,
              record.id,
            ],
          ],
        }),
        cache: 'no-store',
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function writeSettingsToGoogleSheetsAPI(settings: ClinicSettings): Promise<boolean> {
  const store = getServerStore();
  if (!store.googleOAuthAccessToken || !store.spreadsheetId) return false;

  try {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(store.spreadsheetId)}/values/${encodeURIComponent('Settings!A1:B7')}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${store.googleOAuthAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [
            ['Key', 'Value'],
            ['Daily_Limit', String(settings.dailyLimit)],
            ['OPD_Start_Time', `'${settings.opdStartTime}`],
            ['Patients_Per_Hour', String(settings.patientsPerHour)],
            ['Booking_Status', settings.bookingStatus],
            ['Booking_Open_Time', `'${settings.bookingOpenTime || '07:00'}`],
            ['Booking_Close_Time', `'${settings.bookingCloseTime || '09:00'}`],
          ],
        }),
        cache: 'no-store',
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchLiveAppsScriptState(scriptUrl: string, dateIST: string) {
  const store = getServerStore();
  try {
    const response = await fetch(
      `${scriptUrl}?action=getState&date=${encodeURIComponent(dateIST)}&_t=${Date.now()}`,
      { method: 'GET', cache: 'no-store' }
    );
    if (!response.ok) return null;
    const raw = (await response.json()) as {
      ok?: boolean;
      dailySheetName?: string;
      settings?: Partial<ClinicSettings>;
      appointments?: AppointmentRecord[];
      totalTodayRows?: number;
    };

    if (!store.hasCustomBookingWindow && raw.settings) {
      store.settings = {
        dailyLimit:
          typeof raw.settings.dailyLimit === 'number'
            ? raw.settings.dailyLimit
            : store.settings.dailyLimit,
        opdStartTime: normalizeTime24(raw.settings.opdStartTime, store.settings.opdStartTime),
        patientsPerHour:
          typeof raw.settings.patientsPerHour === 'number'
            ? raw.settings.patientsPerHour
            : store.settings.patientsPerHour,
        bookingStatus:
          raw.settings.bookingStatus === 'PAUSED'
            ? 'PAUSED'
            : raw.settings.bookingStatus === 'CLOSED'
              ? 'CLOSED'
              : 'OPEN',
        bookingOpenTime: normalizeTime24(
          raw.settings.bookingOpenTime,
          store.settings.bookingOpenTime || '07:00'
        ),
        bookingCloseTime: normalizeTime24(
          raw.settings.bookingCloseTime,
          store.settings.bookingCloseTime || '09:00'
        ),
      };
    }

    const rawList = Array.isArray(raw.appointments) ? raw.appointments : [];
    const todayRows = rawList.map((item, idx) => {
      const tokenNo =
        typeof item.tokenNo === 'number' && item.tokenNo > 0 ? item.tokenNo : idx + 1;
      return {
        id: item.id || `sheet-${dateIST}-${tokenNo}`,
        date: dateIST,
        tokenNo,
        patientName: String(item.patientName || `Patient #${tokenNo}`).replace(/^'+/, ''),
        mobile: normalizeIndianMobile(String(item.mobile || '')),
        problem: String(item.problem || 'General Consultation').replace(/^'+/, ''),
        expectedTime: calculateExpectedTime(
          store.settings.opdStartTime,
          tokenNo,
          store.settings.patientsPerHour
        ),
        status: item.status || 'Waiting',
        createdAt: item.createdAt || dateIST,
      };
    });

    const totalTodayRows = Math.max(
      todayRows.length,
      typeof raw.totalTodayRows === 'number' ? raw.totalTodayRows : todayRows.length
    );
    store.dailySheets[dateIST] = todayRows;

    return {
      ok: true,
      settings: store.settings,
      appointments: todayRows,
      totalTodayRows,
      nextTokenNo: getSmartNextTokenNumber(todayRows, totalTodayRows),
      dailySheetName: raw.dailySheetName || dateIST,
      spreadsheetUrl: store.spreadsheetUrl,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const { dateString } = getISTDateComponents();
  const store = getServerStore();

  // 1. Priority 1: Direct Google Sheets v4 API Live Sync (Auto-creates spreadsheet & daily tab YYYY-MM-DD)
  if (store.googleOAuthAccessToken) {
    const directState = await syncFromGoogleSheetsAPI(dateString);
    if (directState) {
      return NextResponse.json({
        mode: 'sheets',
        connected: true,
        googleSheetConnected: true,
        spreadsheetId: store.spreadsheetId,
        spreadsheetUrl: store.spreadsheetUrl,
        spreadsheetTitle: store.spreadsheetTitle,
        dateIST: dateString,
        dailySheetName: directState.dailySheetName,
        data: directState,
      });
    }
  }

  // 2. Priority 2: Google Apps Script Web App URL
  const scriptUrl = getActiveAppsScriptUrl();
  if (scriptUrl) {
    const remoteState = await fetchLiveAppsScriptState(scriptUrl, dateString);
    if (remoteState) {
      return NextResponse.json({
        mode: 'sheets',
        connected: true,
        googleSheetConnected: true,
        spreadsheetUrl: store.spreadsheetUrl,
        dateIST: dateString,
        dailySheetName: remoteState.dailySheetName,
        data: remoteState,
      });
    }
  }

  // 3. Fallback: Server-Side Automatic Daily Sheet Store
  const todayAppointments = ensureServerDailySheet(dateString);
  const nextTokenNo = getSmartNextTokenNumber(todayAppointments, todayAppointments.length);

  return NextResponse.json({
    mode: 'prototype',
    connected: true,
    googleSheetConnected: false,
    spreadsheetId: store.spreadsheetId,
    spreadsheetUrl: store.spreadsheetUrl,
    lastSyncError: store.lastSyncError,
    dateIST: dateString,
    dailySheetName: dateString,
    data: {
      ok: true,
      dailySheetName: dateString,
      settings: store.settings,
      appointments: todayAppointments,
      totalTodayRows: todayAppointments.length,
      nextTokenNo,
    },
  });
}

export async function POST(req: NextRequest) {
  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = typeof payload.action === 'string' ? payload.action : '';
  const { dateString } = getISTDateComponents();
  const store = getServerStore();

  // 1. Connect Google Account / Auto-Create Google Sheet & Today's Date Tab (YYYY-MM-DD)
  if (action === 'connectGoogleSheets' || action === 'verifyAdminToken') {
    const accessToken =
      typeof payload.accessToken === 'string' && payload.accessToken.trim()
        ? payload.accessToken.trim()
        : store.googleOAuthAccessToken;
    const rawSheetInput =
      typeof payload.spreadsheetInput === 'string' ? payload.spreadsheetInput.trim() : '';

    if (rawSheetInput) {
      const maybeScriptUrl = validateAppsScriptUrl(rawSheetInput);
      const maybeSheetId = extractSpreadsheetIdFromInput(rawSheetInput);
      if (maybeScriptUrl) {
        store.customAppsScriptUrl = maybeScriptUrl;
      } else if (maybeSheetId) {
        store.spreadsheetId = maybeSheetId;
        store.spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${maybeSheetId}/edit`;
      }
    }

    if (accessToken) {
      store.googleOAuthAccessToken = accessToken;
      if (typeof payload.email === 'string' && payload.email) {
        store.googleAdminEmail = payload.email;
      }

      // Preserve any local bookings made today before connecting so we can backfill them if the new sheet is empty
      const existingLocalToday = [...ensureServerDailySheet(dateString)];

      const ensured = await ensureGoogleSpreadsheetAndDailyTab({
        accessToken,
        dateIST: dateString,
        preferredSpreadsheetId: store.spreadsheetId,
      });

      if (!ensured.ok) {
        return NextResponse.json(
          {
            ok: false,
            authorized: true,
            error: ensured.error || 'Could not auto-create Google Sheet.',
          },
          { status: 400 }
        );
      }

      // Sync from the real Google Sheet
      let synced = await syncFromGoogleSheetsAPI(dateString);

      // If the newly created Google Sheet tab has 0 rows and there were already local bookings today, write them to the Google Sheet!
      if (synced && synced.appointments.length === 0 && existingLocalToday.length > 0) {
        for (const item of existingLocalToday) {
          await appendRowToGoogleSheetsAPI(dateString, item);
        }
        synced = await syncFromGoogleSheetsAPI(dateString);
      }

      return NextResponse.json({
        ok: true,
        authorized: true,
        googleSheetConnected: true,
        spreadsheetId: store.spreadsheetId,
        spreadsheetUrl: store.spreadsheetUrl,
        spreadsheetTitle: store.spreadsheetTitle,
        dailySheetName: dateString,
        data: synced,
      });
    }

    // If user only pasted an Apps Script Web App URL without OAuth token
    const scriptUrl = getActiveAppsScriptUrl();
    if (scriptUrl) {
      const remoteState = await fetchLiveAppsScriptState(scriptUrl, dateString);
      if (remoteState) {
        return NextResponse.json({
          ok: true,
          authorized: true,
          googleSheetConnected: true,
          dailySheetName: remoteState.dailySheetName,
          data: remoteState,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      authorized: true,
      googleSheetConnected: Boolean(store.googleOAuthAccessToken || scriptUrl),
      spreadsheetUrl: store.spreadsheetUrl,
    });
  }

  // 2. Update Clinic Settings from the Admin Edit Panel
  if (action === 'updateSettings') {
    const incoming = (payload.settings || {}) as Partial<ClinicSettings>;
    const rawSheetInput =
      typeof payload.spreadsheetInput === 'string' ? payload.spreadsheetInput.trim() : '';

    if (rawSheetInput) {
      const maybeScriptUrl = validateAppsScriptUrl(rawSheetInput);
      const maybeSheetId = extractSpreadsheetIdFromInput(rawSheetInput);
      if (maybeScriptUrl) {
        store.customAppsScriptUrl = maybeScriptUrl;
      } else if (maybeSheetId) {
        store.spreadsheetId = maybeSheetId;
        store.spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${maybeSheetId}/edit`;
      }
    }

    const status =
      incoming.bookingStatus === 'CLOSED'
        ? 'CLOSED'
        : incoming.bookingStatus === 'PAUSED'
          ? 'PAUSED'
          : 'OPEN';

    const nextSettings: ClinicSettings = {
      dailyLimit: Math.max(
        1,
        Math.min(500, Math.floor(Number(incoming.dailyLimit) || store.settings.dailyLimit || 80))
      ),
      opdStartTime: normalizeTime24(
        incoming.opdStartTime,
        store.settings.opdStartTime || '09:30'
      ),
      patientsPerHour: Math.max(
        1,
        Math.min(
          30,
          Math.floor(Number(incoming.patientsPerHour) || store.settings.patientsPerHour || 8)
        )
      ),
      bookingStatus: status,
      bookingOpenTime: normalizeTime24(
        incoming.bookingOpenTime,
        store.settings.bookingOpenTime || '07:00'
      ),
      bookingCloseTime: normalizeTime24(
        incoming.bookingCloseTime,
        store.settings.bookingCloseTime || '09:00'
      ),
    };

    store.settings = nextSettings;
    store.hasCustomBookingWindow = true;

    // Sync settings to Google Sheets API if connected
    if (store.googleOAuthAccessToken) {
      await writeSettingsToGoogleSheetsAPI(nextSettings);
      await syncFromGoogleSheetsAPI(dateString);
    }

    // Also push settings to Google Apps Script if configured
    const scriptUrl = getActiveAppsScriptUrl();
    if (scriptUrl) {
      try {
        await fetch(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'updateSettings',
            settings: nextSettings,
          }),
          cache: 'no-store',
        });
      } catch {
        // Keep server settings authoritative
      }
    }

    const todayRows = ensureServerDailySheet(dateString).map((apt) => ({
      ...apt,
      expectedTime: calculateExpectedTime(
        nextSettings.opdStartTime,
        apt.tokenNo,
        nextSettings.patientsPerHour
      ),
    }));
    store.dailySheets[dateString] = todayRows;

    return NextResponse.json({
      mode: store.googleOAuthAccessToken || scriptUrl ? 'sheets' : 'prototype',
      synced: true,
      googleSheetConnected: Boolean(store.googleOAuthAccessToken || scriptUrl),
      spreadsheetUrl: store.spreadsheetUrl,
      data: {
        ok: true,
        dailySheetName: dateString,
        settings: nextSettings,
        appointments: todayRows,
        totalTodayRows: todayRows.length,
        nextTokenNo: getSmartNextTokenNumber(todayRows, todayRows.length),
      },
    });
  }

  // 3. Book Appointment with Live Recheck Before & After Writing to Today's Google Sheet Tab
  if (action === 'bookAppointment') {
    const patientName = sanitizeInput(String(payload.patientName ?? ''), 80);
    const mobile = normalizeIndianMobile(String(payload.mobile ?? ''));
    const problem = sanitizeInput(String(payload.problem ?? ''), 140);
    const timestamp = new Date().toISOString();

    if (
      patientName.replace(/^'+/, '').length < 2 ||
      !validateIndianMobile(mobile) ||
      !problem
    ) {
      return NextResponse.json({ error: 'Invalid appointment details.' }, { status: 400 });
    }

    // STEP A: LIVE RECHECK FROM REAL GOOGLE SHEET BEFORE ASSIGNING TOKEN
    const scriptUrl = getActiveAppsScriptUrl();
    if (store.googleOAuthAccessToken) {
      await syncFromGoogleSheetsAPI(dateString);
    } else if (scriptUrl) {
      await fetchLiveAppsScriptState(scriptUrl, dateString);
    }

    const activeSettings = store.settings;
    const todayRows = ensureServerDailySheet(dateString);

    if (activeSettings.bookingStatus !== 'OPEN') {
      return NextResponse.json(
        { error: 'OPD booking is currently paused by the clinic.' },
        { status: 403 }
      );
    }

    const windowEval = evaluateBookingWindowIST(activeSettings, todayRows.length, new Date());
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
          error: `Today's booking window (${windowEval.openTime12h} – ${windowEval.closeTime12h}) is closed. Next booking opens at ${windowEval.openTime12h}.`,
        },
        { status: 403 }
      );
    }
    if (todayRows.length >= activeSettings.dailyLimit) {
      return NextResponse.json(
        { error: `Daily patient limit (${activeSettings.dailyLimit}) reached for today.` },
        { status: 403 }
      );
    }

    if (hasDuplicateBookingForDate(todayRows, mobile, dateString)) {
      return NextResponse.json(
        {
          error: `Mobile +91 ${mobile} already has an active token for today (${dateString}). / इस मोबाइल नंबर पर आज का टोकन पहले से बुक है।`,
        },
        { status: 400 }
      );
    }

    // STEP B: Smart Next-Token Assignment based on live Google Sheet rows
    let assignedToken = getSmartNextTokenNumber(todayRows, todayRows.length);
    let expectedTime = calculateExpectedTime(
      activeSettings.opdStartTime,
      assignedToken,
      activeSettings.patientsPerHour
    );

    const createdRecord: AppointmentRecord = {
      id: `apt-${dateString}-${assignedToken}-${Date.now()}`,
      date: dateString,
      tokenNo: assignedToken,
      patientName: patientName.replace(/^'+/, ''),
      mobile,
      problem: problem.replace(/^'+/, ''),
      expectedTime,
      status: 'Waiting',
      createdAt: timestamp,
    };

    // STEP C: Write directly to Today's Tab in Google Sheets via Sheets v4 API
    if (store.googleOAuthAccessToken) {
      const wrote = await appendRowToGoogleSheetsAPI(dateString, createdRecord);
      if (wrote) {
        // Immediately re-fetch from Google Sheet after writing to verify & sync any concurrent rows
        const refreshed = await syncFromGoogleSheetsAPI(dateString);
        const finalRows = refreshed?.appointments || [...todayRows, createdRecord];
        return NextResponse.json({
          mode: 'sheets',
          synced: true,
          googleSheetConnected: true,
          spreadsheetUrl: store.spreadsheetUrl,
          data: {
            ok: true,
            dailySheetName: dateString,
            tokenNo: assignedToken,
            expectedTime,
            appointment: createdRecord,
            settings: activeSettings,
            appointments: finalRows,
            totalTodayRows: finalRows.length,
            nextTokenNo: getSmartNextTokenNumber(finalRows, finalRows.length),
          },
        });
      }
    }

    // STEP D: Or write via Google Apps Script Web App URL if configured
    if (scriptUrl) {
      try {
        const response = await fetch(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bookAppointment',
            timestamp,
            date: dateString,
            tokenNo: assignedToken,
            patientName,
            mobile,
            phoneNumber: `+91 ${mobile}`,
            selectedSymptom: problem,
            problem,
            expectedSlotTimeIST: expectedTime,
            expectedTime,
            status: 'Waiting',
            currentSettings: activeSettings,
          }),
          cache: 'no-store',
        });
        if (response.ok) {
          const remoteData = (await response.json()) as {
            ok?: boolean;
            tokenNo?: number;
            expectedTime?: string;
            dailySheetName?: string;
          };
          if (remoteData.ok && typeof remoteData.tokenNo === 'number') {
            assignedToken = remoteData.tokenNo;
            expectedTime =
              remoteData.expectedTime ||
              calculateExpectedTime(
                activeSettings.opdStartTime,
                assignedToken,
                activeSettings.patientsPerHour
              );
            createdRecord.tokenNo = assignedToken;
            createdRecord.expectedTime = expectedTime;
            const refreshed = await fetchLiveAppsScriptState(scriptUrl, dateString);
            const finalRows = refreshed?.appointments || [...todayRows, createdRecord];
            return NextResponse.json({
              mode: 'sheets',
              synced: true,
              googleSheetConnected: true,
              data: {
                ok: true,
                dailySheetName: remoteData.dailySheetName || dateString,
                tokenNo: assignedToken,
                expectedTime,
                appointment: createdRecord,
                settings: activeSettings,
                appointments: finalRows,
                totalTodayRows: finalRows.length,
                nextTokenNo: getSmartNextTokenNumber(finalRows, finalRows.length),
              },
            });
          }
        }
      } catch {
        // Fall through to local server daily sheet store
      }
    }

    const updatedRows = [...todayRows, createdRecord];
    store.dailySheets[dateString] = updatedRows;

    return NextResponse.json({
      mode: 'prototype',
      synced: true,
      googleSheetConnected: false,
      data: {
        ok: true,
        dailySheetName: dateString,
        tokenNo: assignedToken,
        expectedTime,
        appointment: createdRecord,
        settings: activeSettings,
        appointments: updatedRows,
        totalTodayRows: updatedRows.length,
        nextTokenNo: getSmartNextTokenNumber(updatedRows, updatedRows.length),
      },
    });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
