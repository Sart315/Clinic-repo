export type AppointmentStatus =
  | 'Waiting'
  | 'In Consultation'
  | 'Completed'
  | 'No-Show'
  | 'Done';

export interface ClinicSettings {
  dailyLimit: number;
  opdStartTime: string; // HH:mm 24h IST (e.g. "09:30")
  patientsPerHour: number;
  bookingStatus: 'OPEN' | 'PAUSED' | 'CLOSED';
  bookingOpenTime?: string; // HH:mm 24h IST (defaults to "07:00")
  bookingCloseTime?: string; // HH:mm 24h IST (defaults to "09:00")
}

export interface AppointmentRecord {
  id: string;
  date: string; // YYYY-MM-DD in IST
  tokenNo: number;
  patientName: string;
  mobile: string; // 10-digit Indian mobile number
  problem: string;
  expectedTime: string; // e.g. "09:30 AM IST"
  status: AppointmentStatus;
  createdAt: string;
}

export type SiteLanguage = 'en' | 'hi';

export interface CountdownParts {
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  isPastTarget: boolean;
  formattedEn: string;
  formattedHi: string;
}

export type BookingWindowPhase = 'BEFORE_OPEN' | 'OPEN_WINDOW' | 'AFTER_CLOSE';

export type DetailedBookingState =
  | 'open'
  | 'before_window'
  | 'after_window'
  | 'paused'
  | 'full';

export interface BookingWindowEvaluation {
  windowPhase: BookingWindowPhase;
  canBook: boolean;
  detailedState: DetailedBookingState;
  effectiveBookingState: 'open' | 'countdown' | 'full';
  bookingOpenTime: string;
  bookingCloseTime: string;
  openTime12h: string;
  closeTime12h: string;
  countdownToOpen: CountdownParts;
  countdownToClose: CountdownParts;
}

export interface ISTClockDisplay {
  hourDeg: number;
  minuteDeg: number;
  secondDeg: number;
  hours12: string;
  minutes: string;
  seconds: string;
  period: 'AM' | 'PM';
  dateString: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: {
    patientName?: string;
    mobile?: string;
    problem?: string;
  };
  sanitized?: {
    patientName: string;
    mobile: string;
    problem: string;
  };
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const HTML_TAG_RE = /<[^>]*>/g;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/g;

/**
 * Sanitizes text input against XSS and Google Sheets CSV/formula injection.
 */
export function sanitizeInput(raw: string, maxLength = 120): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(HTML_TAG_RE, '')
    .replace(CONTROL_CHAR_RE, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trim();
  }

  // Prevent Google Sheets formula injection (=, +, -, @) even if preceded by single quotes
  const unquoted = cleaned.replace(/^'+/, '').trimStart();
  if (FORMULA_PREFIX_RE.test(cleaned) || FORMULA_PREFIX_RE.test(unquoted)) {
    cleaned = `'${unquoted}`;
  }

  return cleaned;
}

/**
 * Strictly validates a 10-digit Indian mobile number starting with 6, 7, 8, or 9.
 */
export function normalizeIndianMobile(raw: string): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function validateIndianMobile(raw: string): boolean {
  const digits = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(digits);
}

/**
 * Validates and sanitizes appointment form inputs.
 */
export function validateBookingInput(input: {
  patientName: string;
  mobile: string;
  problem: string;
  customSymptom?: string;
}): ValidationResult {
  const errors: ValidationResult['errors'] = {};

  const cleanName = sanitizeInput(input.patientName, 80);
  if (!cleanName || cleanName.replace(/^'+/, '').length < 2) {
    errors.patientName = 'Please enter patient full name / कृपया मरीज़ का पूरा नाम लिखें';
  }

  const normalizedMobile = normalizeIndianMobile(input.mobile);
  if (!validateIndianMobile(normalizedMobile)) {
    errors.mobile =
      'Enter a valid 10-digit Indian mobile number (starts with 6–9) / सही 10 अंकों का मोबाइल नंबर लिखें';
  }

  let rawProblem = input.problem;
  if (rawProblem.toLowerCase().startsWith('other') && input.customSymptom?.trim()) {
    rawProblem = `Other: ${input.customSymptom}`;
  }
  const cleanProblem = sanitizeInput(rawProblem, 140);
  if (!cleanProblem) {
    errors.problem = 'Please tap a problem photo above / कृपया ऊपर से अपनी समस्या की फोटो चुनें';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    sanitized: {
      patientName: cleanName,
      mobile: normalizedMobile,
      problem: cleanProblem,
    },
  };
}

/**
 * Checks if a 10-digit mobile number already has a booking on the given IST date.
 */
export function hasDuplicateBookingForDate(
  appointments: Pick<AppointmentRecord, 'mobile' | 'date'>[],
  mobile: string,
  dateString: string
): boolean {
  const cleanMobile = normalizeIndianMobile(mobile);
  if (!cleanMobile) return false;
  return appointments.some(
    (item) => normalizeIndianMobile(item.mobile) === cleanMobile && item.date === dateString
  );
}

/**
 * Converts a bilingual problem label (e.g., "Fever, Cold & Cough / बुखार, सर्दी और खांसी")
 * into strictly English-only text ("Fever, Cold & Cough") for saving in Google Sheets,
 * while keeping the website UI bilingual (English + Hindi).
 */
export function toEnglishOnlySheetProblem(rawProblem: string): string {
  if (typeof rawProblem !== 'string') return 'General Consultation';
  const unquoted = rawProblem.replace(/^'+/, '').trim();
  if (!unquoted) return 'General Consultation';

  // Take the English segment before " / " if bilingual separator is present
  const primarySegment = unquoted.split(/\s*\/\s*/)[0] || unquoted;

  // Strip any remaining Devanagari characters (U+0900..U+097F) and tidy punctuation
  const englishOnly = primarySegment
    .replace(/[\u0900-\u097F]+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[:\-–—,\s]+|[:\-–—,\s]+$/g, '')
    .trim();

  return englishOnly || 'General Consultation';
}

/**
 * Smart Next-Token Logic (Anti-Collision with Manual Secretary Sheet Entries):
 * Starts at Token #1 on a fresh day (when today's Google Sheet tab has 0 rows).
 * Whenever rows exist in today's Google Sheet tab (whether booked online or manually typed
 * by the secretary directly in the sheet), scans all of today's rows, finds BOTH:
 * - highestTokenNo (highest valid numeric token number <= 10000 among today's rows, ignoring Date timestamps)
 * - totalTodayRows (total count of today's filled rows)
 * and assigns Math.max(highestTokenNo, totalTodayRows) + 1.
 */
export function getSmartNextTokenNumber(
  todayAppointments: Pick<AppointmentRecord, 'tokenNo'>[],
  totalTodayRowCount?: number
): number {
  const highestTokenNo = todayAppointments.reduce((max, item) => {
    const num = Number(item.tokenNo);
    if (!Number.isFinite(num) || num < 1) return max;
    const intNum = Math.floor(num);
    // Ignore corrupted Unix ms timestamps (e.g. 1796322600001 from a Date cell in Column A)
    if (intNum > 10000) return max;
    return intNum > max ? intNum : max;
  }, 0);

  const explicitRowCount =
    typeof totalTodayRowCount === 'number' && Number.isFinite(totalTodayRowCount)
      ? Math.max(0, Math.floor(totalTodayRowCount))
      : 0;
  const totalTodayRows = Math.max(todayAppointments.length, explicitRowCount);

  return Math.max(highestTokenNo, totalTodayRows) + 1;
}

/**
 * Backward-compatible alias for getSmartNextTokenNumber.
 */
export function getNextUniqueTokenNumber(
  appointments: Pick<AppointmentRecord, 'tokenNo'>[],
  totalTodayRowCount?: number
): number {
  return getSmartNextTokenNumber(appointments, totalTodayRowCount);
}

/**
 * Computes the currently active / serving token number for the public website display.
 */
export function getCurrentServingToken(
  appointments: Pick<AppointmentRecord, 'tokenNo' | 'status'>[]
): number {
  if (!appointments.length) return 1;

  const inConsultation = appointments.find((a) => a.status === 'In Consultation');
  if (inConsultation) return inConsultation.tokenNo;

  const waiting = appointments
    .filter((a) => a.status === 'Waiting')
    .sort((a, b) => a.tokenNo - b.tokenNo);
  if (waiting.length > 0) return waiting[0].tokenNo;

  const completed = appointments
    .filter((a) => a.status === 'Completed' || a.status === 'Done')
    .sort((a, b) => b.tokenNo - a.tokenNo);
  if (completed.length > 0) return completed[0].tokenNo;

  return appointments[0].tokenNo;
}

/**
 * Normalizes any time value from browser <input type="time"> or Google Sheets cells
 * (including "9:00", "09:00:00", "09:00 AM", or Google Sheets 1899-12-30 ISO Date strings)
 * into canonical 24-hour "HH:mm".
 */
export function normalizeTime24(raw: unknown, fallback = '07:00'): string {
  if (raw === null || raw === undefined) return fallback;
  const str = String(raw).replace(/^'+/, '').trim();
  if (!str) return fallback;

  // 1. Standard 24h HH:mm or H:mm or HH:mm:ss
  const match24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(str);
  if (match24) {
    return `${String(parseInt(match24[1], 10)).padStart(2, '0')}:${match24[2]}`;
  }

  // 2. 12-hour format with AM/PM (e.g. "09:30 AM", "2:15 PM IST")
  const match12 = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*(AM|PM)(?:\s*IST)?$/i.exec(str);
  if (match12) {
    let h = parseInt(match12[1], 10) % 12;
    if (match12[3].toUpperCase() === 'PM') h += 12;
    return `${String(h).padStart(2, '0')}:${match12[2]}`;
  }

  // 3. Google Sheets ISO Date string for time cells (e.g. "1899-12-30T03:30:00.000Z")
  if (str.includes('T') || str.includes('1899')) {
    const parsedDate = new Date(str);
    if (!Number.isNaN(parsedDate.getTime())) {
      const ist = getISTDateComponents(parsedDate);
      return `${String(ist.hours).padStart(2, '0')}:${String(ist.minutes).padStart(2, '0')}`;
    }
  }

  return fallback;
}

export function parseTimeToMinutes(time24: string, fallbackMinutes = 9 * 60 + 30): number {
  const normalized = normalizeTime24(time24, '');
  if (!normalized) return fallbackMinutes;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(normalized);
  if (!match) return fallbackMinutes;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function formatMinutesToIST12h(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const hh = String(hours12).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  return `${hh}:${mm} ${period} IST`;
}

/**
 * Expected Appointment Time Formula:
 * Expected Time = OPD Start Time + ((Token Number - 1) * (60 / Patients Per Hour))
 */
export function calculateExpectedTime(
  opdStartTime: string,
  tokenNumber: number,
  patientsPerHour: number
): string {
  const safeToken = Math.max(1, Math.floor(tokenNumber));
  const safePace = Math.max(1, Math.min(30, patientsPerHour || 8));
  const startMinutes = parseTimeToMinutes(opdStartTime, 9 * 60 + 30);
  const offsetMinutes = (safeToken - 1) * (60 / safePace);
  return formatMinutesToIST12h(startMinutes + offsetMinutes);
}

export function getISTDateComponents(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  dateString: string;
} {
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  const seconds = ist.getUTCSeconds();
  const dateString = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hours, minutes, seconds, dateString };
}

/**
 * Computes exact analog clock hand angles and 12-hour digital IST readout.
 */
export function getISTClockDisplay(now: Date = new Date()): ISTClockDisplay {
  const ist = getISTDateComponents(now);
  const period: 'AM' | 'PM' = ist.hours >= 12 ? 'PM' : 'AM';
  const h12 = ist.hours % 12 === 0 ? 12 : ist.hours % 12;

  const secondDeg = ist.seconds * 6;
  const minuteDeg = ist.minutes * 6 + ist.seconds * 0.1;
  const hourDeg = (ist.hours % 12) * 30 + ist.minutes * 0.5;

  return {
    hourDeg,
    minuteDeg,
    secondDeg,
    hours12: String(h12).padStart(2, '0'),
    minutes: String(ist.minutes).padStart(2, '0'),
    seconds: String(ist.seconds).padStart(2, '0'),
    period,
    dateString: ist.dateString,
  };
}

export function formatSecondsToCountdownParts(
  rawSeconds: number,
  isPastTarget = false
): CountdownParts {
  const safeSeconds = Math.max(0, Math.floor(rawSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return {
    hours,
    minutes,
    seconds,
    totalSeconds: safeSeconds,
    isPastTarget,
    formattedEn: `${hh}h ${mm}m ${ss}s`,
    formattedHi: `${hh} घंटा ${mm} मिनट ${ss} सेकंड`,
  };
}

export function getCountdownToBookingOpen(
  bookingOpenTimeIST: string,
  now: Date = new Date(),
  forceNextWindow = false
): CountdownParts {
  const ist = getISTDateComponents(now);
  const currentSecOfDay = ist.hours * 3600 + ist.minutes * 60 + ist.seconds;
  const openMinOfDay = parseTimeToMinutes(bookingOpenTimeIST, 7 * 60);
  const openSecOfDay = openMinOfDay * 60;

  let diffSeconds = openSecOfDay - currentSecOfDay;
  const isPastTarget = diffSeconds <= 0;

  if (isPastTarget) {
    if (forceNextWindow) {
      diffSeconds = 86400 + diffSeconds;
    } else {
      diffSeconds = 0;
    }
  }

  return formatSecondsToCountdownParts(diffSeconds, isPastTarget);
}

/**
 * Evaluates the daily IST Booking Window (default 07:00 AM to 09:00 AM IST, configurable in Edit panel).
 * Supports:
 * - Standard daytime windows (e.g., 07:00 to 09:00, or 08:00 to 23:00)
 * - Cross-midnight windows (e.g., 21:00 to 09:00) so changing the open time at night never locks unexpectedly!
 * - Full 24-hour window when openTime === closeTime
 */
export function evaluateBookingWindowIST(
  settings: ClinicSettings,
  bookedCount: number,
  now: Date = new Date()
): BookingWindowEvaluation {
  const openTime = normalizeTime24(settings.bookingOpenTime, '07:00');
  const closeTime = normalizeTime24(settings.bookingCloseTime, '09:00');

  const openMinutes = parseTimeToMinutes(openTime, 7 * 60);
  const closeMinutes = parseTimeToMinutes(closeTime, 9 * 60);

  const openSec = openMinutes * 60;
  const closeSec = closeMinutes * 60;

  const ist = getISTDateComponents(now);
  const currentSec = ist.hours * 3600 + ist.minutes * 60 + ist.seconds;

  let windowPhase: BookingWindowPhase;
  let secUntilOpen = 0;
  let secUntilClose = 0;

  if (openSec === closeSec) {
    // 24-hour open window
    windowPhase = 'OPEN_WINDOW';
    secUntilOpen = 0;
    secUntilClose = 86400;
  } else if (openSec < closeSec) {
    // Same-day window (e.g. 07:00 to 09:00 or 08:00 to 23:00)
    if (currentSec < openSec) {
      windowPhase = 'BEFORE_OPEN';
      secUntilOpen = openSec - currentSec;
      secUntilClose = Math.max(0, closeSec - currentSec);
    } else if (currentSec >= openSec && currentSec < closeSec) {
      windowPhase = 'OPEN_WINDOW';
      secUntilOpen = 0;
      secUntilClose = closeSec - currentSec;
    } else {
      windowPhase = 'AFTER_CLOSE';
      secUntilOpen = 86400 - currentSec + openSec;
      secUntilClose = 0;
    }
  } else {
    // Cross-midnight window (e.g. 20:00 to 09:00)
    if (currentSec >= openSec) {
      windowPhase = 'OPEN_WINDOW';
      secUntilOpen = 0;
      secUntilClose = 86400 - currentSec + closeSec;
    } else if (currentSec < closeSec) {
      windowPhase = 'OPEN_WINDOW';
      secUntilOpen = 0;
      secUntilClose = closeSec - currentSec;
    } else {
      windowPhase = 'BEFORE_OPEN';
      secUntilOpen = openSec - currentSec;
      secUntilClose = 0;
    }
  }

  const isFull = bookedCount >= settings.dailyLimit;
  const isManualStop = settings.bookingStatus !== 'OPEN';

  let detailedState: DetailedBookingState;
  if (isManualStop) {
    detailedState = 'paused';
  } else if (isFull) {
    detailedState = 'full';
  } else if (windowPhase === 'BEFORE_OPEN') {
    detailedState = 'before_window';
  } else if (windowPhase === 'AFTER_CLOSE') {
    detailedState = 'after_window';
  } else {
    detailedState = 'open';
  }

  const canBook = detailedState === 'open';
  const effectiveBookingState: 'open' | 'countdown' | 'full' =
    detailedState === 'open'
      ? 'open'
      : detailedState === 'full'
        ? 'full'
        : 'countdown';

  return {
    windowPhase,
    canBook,
    detailedState,
    effectiveBookingState,
    bookingOpenTime: openTime,
    bookingCloseTime: closeTime,
    openTime12h: formatMinutesToIST12h(openMinutes),
    closeTime12h: formatMinutesToIST12h(closeMinutes),
    countdownToOpen: formatSecondsToCountdownParts(secUntilOpen, windowPhase === 'OPEN_WINDOW'),
    countdownToClose: formatSecondsToCountdownParts(secUntilClose, windowPhase !== 'OPEN_WINDOW'),
  };
}
