import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const STORE_NAME = 'clinic-data';
const TIMEZONE_OFFSET_MINUTES = 330; // Asia/Kolkata (UTC+05:30)
const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const DEFAULT_SETTINGS = {
  Daily_Limit: 300,
  OPD_Start_Time: '10:00',
  Patients_Per_Hour: 8,
  Booking_Status: 'OPEN',
  Booking_Start_Time: '07:00',
  Booking_End_Time: '09:00',
};

export const DEFAULT_CMS = {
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

/**
 * Local file-backed Netlify Blobs store adapter used automatically when running
 * in local dev/test outside the Netlify Functions Lambda runtime.
 * On Netlify hosting, `getStore('clinic-data')` from `@netlify/blobs` is used directly.
 */
const LOCAL_BLOB_FILE = path.join(process.cwd(), '.netlify', 'blobs-local', 'clinic-data.json');

async function readLocalBlobMap() {
  try {
    const raw = await fs.readFile(LOCAL_BLOB_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeLocalBlobMap(map) {
  await fs.mkdir(path.dirname(LOCAL_BLOB_FILE), { recursive: true });
  await fs.writeFile(LOCAL_BLOB_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function createLocalFallbackStore() {
  return {
    async get(key, options) {
      const map = await readLocalBlobMap();
      if (!(key in map)) return null;
      const val = map[key];
      if (options && options.type === 'json') {
        return typeof val === 'string' ? JSON.parse(val) : val;
      }
      return typeof val === 'string' ? val : JSON.stringify(val);
    },
    async setJSON(key, value) {
      const map = await readLocalBlobMap();
      map[key] = value;
      await writeLocalBlobMap(map);
    },
    async delete(key) {
      const map = await readLocalBlobMap();
      if (key in map) {
        delete map[key];
        await writeLocalBlobMap(map);
      }
    },
    async list(options = {}) {
      const map = await readLocalBlobMap();
      const prefix = options.prefix || '';
      const keys = Object.keys(map).filter((k) => k.startsWith(prefix));
      return {
        blobs: keys.map((key) => ({ key, etag: key })),
      };
    },
  };
}

export async function getClinicBlobsStore() {
  try {
    const store = getStore(STORE_NAME);
    // Probe whether Netlify Blobs runtime context is available
    await store.get('__probe__');
    return store;
  } catch {
    return createLocalFallbackStore();
  }
}

/**
 * IST (`Asia/Kolkata`) date & time helpers
 */
export function getISTNow(now = new Date()) {
  const istMs = now.getTime() + TIMEZONE_OFFSET_MINUTES * 60 * 1000;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  const dateString = `${year}-${month}-${day}`;
  const timeHHmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return { dateString, timeHHmm, hours, minutes, istDate: ist };
}

export function getLast7DaysIST(now = new Date()) {
  const days = [];
  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const { dateString } = getISTNow(d);
    days.push(dateString);
  }
  return days;
}

export function normalizeHHmm(raw, fallback = '07:00') {
  if (raw === null || raw === undefined) return fallback;
  const str = String(raw).trim();
  const match24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(str);
  if (match24) {
    return `${String(parseInt(match24[1], 10)).padStart(2, '0')}:${match24[2]}`;
  }
  const match12 = /^(\d{1,2}):([0-5]\d)\s*(AM|PM)$/i.exec(str);
  if (match12) {
    let h = parseInt(match12[1], 10) % 12;
    if (match12[3].toUpperCase() === 'PM') h += 12;
    return `${String(h).padStart(2, '0')}:${match12[2]}`;
  }
  return fallback;
}

export function timeToMinutes(hhmm, fallback = 600) {
  const norm = normalizeHHmm(hhmm, '');
  if (!norm) return fallback;
  const [h, m] = norm.split(':').map((n) => parseInt(n, 10));
  return h * 60 + m;
}

export function isTimeWithinWindow(nowHHmm, startHHmm, endHHmm) {
  const nowMin = timeToMinutes(nowHHmm, 0);
  const startMin = timeToMinutes(startHHmm, 420);
  const endMin = timeToMinutes(endHHmm, 540);
  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  // Cross-midnight window (e.g., 21:00 to 09:00)
  return nowMin >= startMin || nowMin < endMin;
}

export function calculateExpectedTimeIST(opdStartHHmm, tokenNumber, patientsPerHour) {
  const startMin = timeToMinutes(normalizeHHmm(opdStartHHmm, '10:00'), 600);
  const safePace = Math.max(1, Math.min(60, parseInt(patientsPerHour, 10) || 8));
  const safeToken = Math.max(1, parseInt(tokenNumber, 10) || 1);
  const offsetMin = Math.round(((safeToken - 1) * 60) / safePace);
  const totalMin = (((startMin + offsetMin) % 1440) + 1440) % 1440;
  const h24 = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period} IST`;
}

export function sanitizeText(raw, maxLen = 160) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeIndianPhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(phone) {
  return /^[6-9]\d{9}$/.test(phone);
}

/**
 * Reads settings from Netlify Blobs (`clinic-data` -> `settings`)
 */
async function loadSettings(store) {
  const saved = await store.get('settings', { type: 'json' }).catch(() => null);
  if (!saved || typeof saved !== 'object') {
    await store.setJSON('settings', DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS };
  }
  return {
    Daily_Limit: Math.max(1, Math.min(300, parseInt(saved.Daily_Limit, 10) || DEFAULT_SETTINGS.Daily_Limit)),
    OPD_Start_Time: normalizeHHmm(saved.OPD_Start_Time, DEFAULT_SETTINGS.OPD_Start_Time),
    Patients_Per_Hour: Math.max(1, Math.min(60, parseInt(saved.Patients_Per_Hour, 10) || DEFAULT_SETTINGS.Patients_Per_Hour)),
    Booking_Status: String(saved.Booking_Status || 'OPEN').toUpperCase() === 'CLOSED' ? 'CLOSED' : 'OPEN',
    Booking_Start_Time: normalizeHHmm(saved.Booking_Start_Time, DEFAULT_SETTINGS.Booking_Start_Time),
    Booking_End_Time: normalizeHHmm(saved.Booking_End_Time, DEFAULT_SETTINGS.Booking_End_Time),
  };
}

/**
 * Reads CMS config from Netlify Blobs (`clinic-data` -> `cms`)
 */
async function loadCMS(store) {
  const saved = await store.get('cms', { type: 'json' }).catch(() => null);
  if (!saved || typeof saved !== 'object') {
    await store.setJSON('cms', DEFAULT_CMS);
    return { ...DEFAULT_CMS };
  }
  return {
    Clinic_Name: sanitizeText(saved.Clinic_Name ?? DEFAULT_CMS.Clinic_Name, 100) || DEFAULT_CMS.Clinic_Name,
    Doctor_Name: sanitizeText(saved.Doctor_Name ?? DEFAULT_CMS.Doctor_Name, 100) || DEFAULT_CMS.Doctor_Name,
    Qualification: sanitizeText(saved.Qualification ?? DEFAULT_CMS.Qualification, 140) || DEFAULT_CMS.Qualification,
    Location_Address: sanitizeText(saved.Location_Address ?? DEFAULT_CMS.Location_Address, 200) || DEFAULT_CMS.Location_Address,
    Map_Link: sanitizeText(saved.Map_Link ?? DEFAULT_CMS.Map_Link, 300) || DEFAULT_CMS.Map_Link,
    Phone_Number: sanitizeText(saved.Phone_Number ?? DEFAULT_CMS.Phone_Number, 40) || DEFAULT_CMS.Phone_Number,
    WhatsApp_Number: sanitizeText(saved.WhatsApp_Number ?? DEFAULT_CMS.WhatsApp_Number, 40) || DEFAULT_CMS.WhatsApp_Number,
    Clinic_Timings_Text: sanitizeText(saved.Clinic_Timings_Text ?? DEFAULT_CMS.Clinic_Timings_Text, 140) || DEFAULT_CMS.Clinic_Timings_Text,
    Announcement_Banner: sanitizeText(saved.Announcement_Banner ?? DEFAULT_CMS.Announcement_Banner, 280),
  };
}

/**
 * Reads a day's patient list from Netlify Blobs (`clinic-data` -> `day_yyyy-MM-dd`)
 */
async function loadDayData(store, dateString) {
  const key = `day_${dateString}`;
  const saved = await store.get(key, { type: 'json' }).catch(() => null);
  if (!saved || !Array.isArray(saved.patients)) {
    return { patients: [] };
  }
  const patients = saved.patients
    .map((p, idx) => ({
      token: Math.max(1, parseInt(p.token, 10) || idx + 1),
      name: sanitizeText(String(p.name || 'Patient'), 80),
      phone: normalizeIndianPhone(p.phone || ''),
      visited: Boolean(p.visited),
    }))
    .sort((a, b) => a.token - b.token);
  return { patients };
}

/**
 * Automatically deletes any `day_yyyy-MM-dd` blob older than 7 days.
 */
async function cleanupOldDayBlobs(store, now = new Date()) {
  try {
    const allowedSet = new Set(getLast7DaysIST(now));
    const listed = await store.list({ prefix: 'day_' });
    const blobs = (listed && Array.isArray(listed.blobs)) ? listed.blobs : [];
    for (const item of blobs) {
      const key = item.key || '';
      if (key.startsWith('day_')) {
        const datePart = key.slice(4);
        if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && !allowedSet.has(datePart)) {
          await store.delete(key);
        }
      }
    }
  } catch {
    // Non-fatal cleanup error
  }
}

/**
 * Computes the public status payload (NEVER includes patient names or phone numbers)
 */
async function buildPublicStatus(store, now = new Date()) {
  const { dateString: date, timeHHmm } = getISTNow(now);
  const [settings, cms, dayData] = await Promise.all([
    loadSettings(store),
    loadCMS(store),
    loadDayData(store, date),
  ]);

  const bookedCount = dayData.patients.length;
  const highestToken = dayData.patients.reduce(
    (max, p) => (p.token > max && p.token <= 10000 ? p.token : max),
    0
  );
  const nextToken = Math.max(highestToken, bookedCount) + 1;
  const dailyLimit = settings.Daily_Limit;
  const remainingSlots = Math.max(0, dailyLimit - bookedCount);
  const expectedTime = calculateExpectedTimeIST(
    settings.OPD_Start_Time,
    nextToken,
    settings.Patients_Per_Hour
  );
  const withinWindow = isTimeWithinWindow(
    timeHHmm,
    settings.Booking_Start_Time,
    settings.Booking_End_Time
  );
  const isBookingOpen =
    settings.Booking_Status === 'OPEN' && withinWindow && remainingSlots > 0;

  return {
    date,
    bookedCount,
    nextToken,
    dailyLimit,
    remainingSlots,
    expectedTime,
    withinWindow,
    isBookingOpen,
    settings,
    cms,
  };
}

/**
 * Server-side Admin Password check & Session Token verification in Netlify Blobs
 */
function getServerAdminPassword() {
  const envPwd = process.env.ADMIN_PASSWORD;
  if (typeof envPwd === 'string' && envPwd.trim().length > 0) {
    return envPwd.trim();
  }
  // Server-only fallback for local preview/dev
  return 'admin123';
}

function safeComparePassword(submitted, expected) {
  if (typeof submitted !== 'string' || typeof expected !== 'string') return false;
  const subBuf = Buffer.from(submitted, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (subBuf.length !== expBuf.length) {
    // Constant-time dummy comparison
    crypto.timingSafeEqual(expBuf, expBuf);
    return false;
  }
  return crypto.timingSafeEqual(subBuf, expBuf);
}

function extractSessionToken(headers, body, urlObj) {
  const authHeader =
    (headers && (headers.authorization || headers.Authorization)) || '';
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const customHeader =
    (headers && (headers['x-admin-token'] || headers['X-Admin-Token'])) || '';
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  if (body && typeof body.token === 'string' && body.token.trim()) {
    return body.token.trim();
  }
  if (urlObj && urlObj.searchParams && urlObj.searchParams.get('token')) {
    return urlObj.searchParams.get('token').trim();
  }
  return '';
}

async function verifyAdminSession(store, headers, body, urlObj) {
  const token = extractSessionToken(headers, body, urlObj);
  if (!token || !/^[0-9a-fA-F-]{36}$/.test(token)) {
    return { valid: false, token: '' };
  }
  const sessionKey = `session_${token}`;
  const session = await store.get(sessionKey, { type: 'json' }).catch(() => null);
  if (!session || typeof session.expiresAt !== 'number') {
    return { valid: false, token };
  }
  if (Date.now() > session.expiresAt) {
    await store.delete(sessionKey).catch(() => {});
    return { valid: false, token };
  }
  return { valid: true, token };
}

async function buildAdminDataPayload(store, requestedDate, now = new Date()) {
  await cleanupOldDayBlobs(store, now);
  const { dateString: todayIST } = getISTNow(now);
  const last7DaysDates = getLast7DaysIST(now);
  const selectedDate =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && last7DaysDates.includes(requestedDate)
      ? requestedDate
      : todayIST;

  const [settings, cms] = await Promise.all([loadSettings(store), loadCMS(store)]);

  const last7Days = [];
  let selectedDayPatients = [];

  for (const d of last7DaysDates) {
    const dayObj = await loadDayData(store, d);
    const visitedCount = dayObj.patients.filter((p) => p.visited).length;
    last7Days.push({
      date: d,
      bookedCount: dayObj.patients.length,
      visitedCount,
    });
    if (d === selectedDate) {
      selectedDayPatients = dayObj.patients;
    }
  }

  const visitedCount = selectedDayPatients.filter((p) => p.visited).length;

  return {
    success: true,
    date: selectedDate,
    todayIST,
    bookedCount: selectedDayPatients.length,
    visitedCount,
    dailyLimit: settings.Daily_Limit,
    patients: selectedDayPatients,
    last7Days,
    settings,
    cms,
  };
}

/**
 * Core HTTP request router supporting both Netlify Functions v2 (`Request` -> `Response`)
 * and Netlify Functions v1 (`event` -> `{ statusCode, headers, body }`).
 */
export async function handleApiRequest({ method, url, headers, bodyText }) {
  const store = await getClinicBlobsStore();
  const parsedUrl = new URL(url, 'http://localhost:3000');
  const pathname = parsedUrl.pathname
    .replace(/^\/\.netlify\/functions\/api/, '')
    .replace(/^\/api/, '')
    .replace(/\/+$/, '') || '/';

  let body = {};
  if (bodyText && typeof bodyText === 'string' && bodyText.trim()) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      return {
        status: 400,
        json: { error: 'Invalid JSON request body.' },
      };
    }
  }

  const action = body.action || parsedUrl.searchParams.get('action') || '';

  // 1. PUBLIC STATUS: GET /api/status (or GET /api)
  if (method === 'GET' && (pathname === '/status' || pathname === '/' || action === 'status')) {
    const statusPayload = await buildPublicStatus(store);
    return {
      status: 200,
      json: statusPayload,
    };
  }

  // 2. ADMIN LOGIN: POST /api/login
  if (method === 'POST' && (pathname === '/login' || action === 'login')) {
    const submittedPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const expectedPassword = getServerAdminPassword();

    if (!submittedPassword || !safeComparePassword(submittedPassword, expectedPassword)) {
      return {
        status: 401,
        json: { error: 'Invalid admin password.' },
      };
    }

    const token = crypto.randomUUID();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    await store.setJSON(`session_${token}`, {
      token,
      createdAt: Date.now(),
      expiresAt,
    });

    return {
      status: 200,
      json: {
        success: true,
        token,
        expiresAt,
      },
    };
  }

  // 3. PUBLIC PATIENT BOOKING: POST /api/book
  if (method === 'POST' && (pathname === '/book' || action === 'book')) {
    // Bot Protection 1: Hidden honeypot field (`website`)
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return {
        status: 400,
        json: { error: 'Automated submission blocked.' },
      };
    }

    // Bot Protection 2: Reject submissions faster than 2 seconds after page/form load
    const formFillMs = Number(body.formFillMs);
    if (!Number.isFinite(formFillMs) || formFillMs < 2000) {
      return {
        status: 400,
        json: { error: 'Please take at least 2 seconds to fill the form before submitting.' },
      };
    }

    // Bot Protection 3: 1-digit human math check verification
    const mathA = Number(body.mathA);
    const mathB = Number(body.mathB);
    const mathAnswer = Number(body.mathAnswer);
    if (
      !Number.isInteger(mathA) ||
      !Number.isInteger(mathB) ||
      mathA < 1 ||
      mathA > 9 ||
      mathB < 1 ||
      mathB > 9 ||
      mathA + mathB !== mathAnswer
    ) {
      return {
        status: 400,
        json: { error: 'Please solve the human math check correctly.' },
      };
    }

    const cleanName = sanitizeText(body.name || body.patientName || '', 80);
    const cleanPhone = normalizeIndianPhone(body.phone || body.mobile || '');

    if (!cleanName || cleanName.length < 2) {
      return {
        status: 400,
        json: { error: 'Please enter a valid patient name (at least 2 characters).' },
      };
    }

    if (!isValidIndianPhone(cleanPhone)) {
      return {
        status: 400,
        json: { error: 'Please enter a valid 10-digit Indian mobile number starting with 6–9.' },
      };
    }

    // Check live booking window & daily limit
    const publicStatus = await buildPublicStatus(store);
    if (!publicStatus.isBookingOpen) {
      const reason =
        publicStatus.settings.Booking_Status !== 'OPEN'
          ? 'Online booking is currently closed by the clinic.'
          : publicStatus.remainingSlots <= 0
            ? 'Daily token limit reached for today.'
            : `Booking window (${publicStatus.settings.Booking_Start_Time} – ${publicStatus.settings.Booking_End_Time} IST) is currently closed.`;
      return {
        status: 400,
        json: { error: reason },
      };
    }

    const todayDate = publicStatus.date;
    const dayData = await loadDayData(store, todayDate);

    // Bot & Spam Protection 4: Block duplicate bookings from the same phone number on the same day
    const isDuplicate = dayData.patients.some((p) => p.phone === cleanPhone);
    if (isDuplicate) {
      return {
        status: 409,
        json: {
          error:
            'This mobile number already has a token booked for today. Only one token is allowed per phone number per day.',
        },
      };
    }

    const highestToken = dayData.patients.reduce(
      (max, p) => (p.token > max && p.token <= 10000 ? p.token : max),
      0
    );
    const assignedToken = Math.max(highestToken, dayData.patients.length) + 1;
    const expectedTime = calculateExpectedTimeIST(
      publicStatus.settings.OPD_Start_Time,
      assignedToken,
      publicStatus.settings.Patients_Per_Hour
    );

    const newPatient = {
      token: assignedToken,
      name: cleanName,
      phone: cleanPhone,
      visited: false,
    };

    const updatedPatients = [...dayData.patients, newPatient];
    await store.setJSON(`day_${todayDate}`, { patients: updatedPatients });

    // Automatically delete any day_yyyy-MM-dd blob older than 7 days
    await cleanupOldDayBlobs(store);

    const updatedStatus = await buildPublicStatus(store);
    return {
      status: 200,
      json: {
        success: true,
        token: assignedToken,
        expectedTime,
        date: todayDate,
        patient: {
          token: assignedToken,
          name: cleanName,
          phone: cleanPhone,
          expectedTime,
          date: todayDate,
        },
        ...updatedStatus,
      },
    };
  }

  // =========================================================================
  // PROTECTED ADMIN ENDPOINTS (Every endpoint below verifies session token!)
  // =========================================================================
  const isGetAdminData =
    (method === 'GET' && pathname === '/admin') ||
    (method === 'POST' && (pathname === '/admin' || action === 'getAdminData') && (!action || action === 'getAdminData'));
  const isToggleVisited =
    method === 'POST' && (pathname === '/toggle-visited' || action === 'toggleVisited');
  const isUpdateSettings =
    method === 'POST' && (pathname === '/settings' || action === 'updateSettings');
  const isUpdateCMS =
    method === 'POST' && (pathname === '/cms' || action === 'updateCMS');
  const isLogout =
    method === 'POST' && (pathname === '/logout' || action === 'logout');

  if (isGetAdminData || isToggleVisited || isUpdateSettings || isUpdateCMS || isLogout) {
    const auth = await verifyAdminSession(store, headers, body, parsedUrl);
    if (!auth.valid) {
      return {
        status: 401,
        json: { error: 'Unauthorized. Invalid or expired admin session.' },
      };
    }

    if (isLogout) {
      await store.delete(`session_${auth.token}`).catch(() => {});
      return {
        status: 200,
        json: { success: true },
      };
    }

    if (isGetAdminData) {
      const requestedDate =
        parsedUrl.searchParams.get('date') ||
        (typeof body.date === 'string' ? body.date : '');
      const adminPayload = await buildAdminDataPayload(store, requestedDate);
      return {
        status: 200,
        json: adminPayload,
      };
    }

    if (isToggleVisited) {
      const { dateString: todayIST } = getISTNow();
      const targetDate =
        typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
          ? body.date
          : todayIST;
      const targetToken = parseInt(body.tokenNumber ?? body.patientToken ?? body.token, 10);
      const dayData = await loadDayData(store, targetDate);

      let found = false;
      const updatedPatients = dayData.patients.map((p) => {
        if (p.token === targetToken) {
          found = true;
          const nextVisited =
            typeof body.visited === 'boolean' ? body.visited : !p.visited;
          return { ...p, visited: nextVisited };
        }
        return p;
      });

      if (!found) {
        return {
          status: 404,
          json: { error: `Token #${targetToken} not found on ${targetDate}.` },
        };
      }

      await store.setJSON(`day_${targetDate}`, { patients: updatedPatients });
      const adminPayload = await buildAdminDataPayload(store, targetDate);
      return {
        status: 200,
        json: adminPayload,
      };
    }

    if (isUpdateSettings) {
      const current = await loadSettings(store);
      const incoming = body.settings && typeof body.settings === 'object' ? body.settings : body;

      const rawLimit = parseInt(incoming.Daily_Limit ?? incoming.dailyLimit, 10);
      const Daily_Limit =
        Number.isFinite(rawLimit) && rawLimit >= 1
          ? Math.min(300, rawLimit)
          : current.Daily_Limit;

      const rawPph = parseInt(incoming.Patients_Per_Hour ?? incoming.patientsPerHour, 10);
      const Patients_Per_Hour =
        Number.isFinite(rawPph) && rawPph >= 1
          ? Math.min(60, rawPph)
          : current.Patients_Per_Hour;

      const OPD_Start_Time = normalizeHHmm(
        incoming.OPD_Start_Time ?? incoming.opdStartTime,
        current.OPD_Start_Time
      );
      const Booking_Start_Time = normalizeHHmm(
        incoming.Booking_Start_Time ?? incoming.bookingOpenTime,
        current.Booking_Start_Time
      );
      const Booking_End_Time = normalizeHHmm(
        incoming.Booking_End_Time ?? incoming.bookingCloseTime,
        current.Booking_End_Time
      );
      const statusRaw = String(
        incoming.Booking_Status ?? incoming.bookingStatus ?? current.Booking_Status
      )
        .trim()
        .toUpperCase();
      const Booking_Status = statusRaw === 'CLOSED' ? 'CLOSED' : 'OPEN';

      const nextSettings = {
        Daily_Limit,
        OPD_Start_Time,
        Patients_Per_Hour,
        Booking_Status,
        Booking_Start_Time,
        Booking_End_Time,
      };

      // Save updated timing/settings WITHOUT resetting today's token queue
      await store.setJSON('settings', nextSettings);

      const requestedDate = typeof body.date === 'string' ? body.date : '';
      const [adminPayload, publicStatus] = await Promise.all([
        buildAdminDataPayload(store, requestedDate),
        buildPublicStatus(store),
      ]);

      return {
        status: 200,
        json: {
          ...adminPayload,
          publicStatus,
        },
      };
    }

    if (isUpdateCMS) {
      const currentCMS = await loadCMS(store);
      const incoming = body.cms && typeof body.cms === 'object' ? body.cms : body;

      const nextCMS = {
        Clinic_Name:
          sanitizeText(incoming.Clinic_Name ?? currentCMS.Clinic_Name, 100) ||
          currentCMS.Clinic_Name,
        Doctor_Name:
          sanitizeText(incoming.Doctor_Name ?? currentCMS.Doctor_Name, 100) ||
          currentCMS.Doctor_Name,
        Qualification:
          sanitizeText(incoming.Qualification ?? currentCMS.Qualification, 140) ||
          currentCMS.Qualification,
        Location_Address:
          sanitizeText(incoming.Location_Address ?? currentCMS.Location_Address, 200) ||
          currentCMS.Location_Address,
        Map_Link:
          sanitizeText(incoming.Map_Link ?? currentCMS.Map_Link, 300) ||
          currentCMS.Map_Link,
        Phone_Number:
          sanitizeText(incoming.Phone_Number ?? currentCMS.Phone_Number, 40) ||
          currentCMS.Phone_Number,
        WhatsApp_Number:
          sanitizeText(incoming.WhatsApp_Number ?? currentCMS.WhatsApp_Number, 40) ||
          currentCMS.WhatsApp_Number,
        Clinic_Timings_Text:
          sanitizeText(incoming.Clinic_Timings_Text ?? currentCMS.Clinic_Timings_Text, 140) ||
          currentCMS.Clinic_Timings_Text,
        Announcement_Banner: sanitizeText(
          incoming.Announcement_Banner !== undefined
            ? incoming.Announcement_Banner
            : currentCMS.Announcement_Banner,
          280
        ),
      };

      await store.setJSON('cms', nextCMS);

      const requestedDate = typeof body.date === 'string' ? body.date : '';
      const adminPayload = await buildAdminDataPayload(store, requestedDate);
      return {
        status: 200,
        json: adminPayload,
      };
    }
  }

  return {
    status: 404,
    json: { error: `Unknown API route: ${method} ${pathname}` },
  };
}

/**
 * Netlify Functions v2 default export (`Request` -> `Response`)
 */
const netlifyApiHandler = async (req) => {
  try {
    const method = req.method || 'GET';
    const bodyText = method === 'GET' || method === 'HEAD' ? '' : await req.text();
    const headersObj = {};
    if (req.headers && typeof req.headers.forEach === 'function') {
      req.headers.forEach((v, k) => {
        headersObj[k] = v;
      });
    }
    const result = await handleApiRequest({
      method,
      url: req.url,
      headers: headersObj,
      bodyText,
    });
    return new Response(JSON.stringify(result.json), {
      status: result.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal server error' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
};

export default netlifyApiHandler;

export const config = {
  path: ['/api/*', '/api'],
};
