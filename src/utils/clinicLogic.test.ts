import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ClinicSettings,
  calculateExpectedTime,
  evaluateBookingWindowIST,
  getCountdownToBookingOpen,
  getCurrentServingToken,
  getISTClockDisplay,
  getNextUniqueTokenNumber,
  getSmartNextTokenNumber,
  hasDuplicateBookingForDate,
  normalizeIndianMobile,
  normalizeTime24,
  sanitizeInput,
  toEnglishOnlySheetProblem,
  validateBookingInput,
  validateIndianMobile,
} from './clinicLogic';

test('calculateExpectedTime follows OPD Start + ((Token - 1) * (60 / PatientsPerHour))', () => {
  assert.equal(calculateExpectedTime('09:30', 1, 8), '09:30 AM IST');
  assert.equal(calculateExpectedTime('09:30', 2, 8), '09:38 AM IST');
  assert.equal(calculateExpectedTime('09:30', 3, 8), '09:45 AM IST');
  assert.equal(calculateExpectedTime('09:30', 8, 8), '10:23 AM IST');
  assert.equal(calculateExpectedTime('09:30', 9, 8), '10:30 AM IST');
  assert.equal(calculateExpectedTime('09:30', 41, 8), '02:30 PM IST');
  assert.equal(calculateExpectedTime('10:00', 7, 6), '11:00 AM IST');
});

test('toEnglishOnlySheetProblem strips Hindi text and bilingual slash while keeping English problem', () => {
  assert.equal(
    toEnglishOnlySheetProblem('Fever, Cold & Cough / बुखार, सर्दी और खांसी'),
    'Fever, Cold & Cough'
  );
  assert.equal(
    toEnglishOnlySheetProblem('General Consultation / सामान्य जांच व रिपोर्ट दिखाएं'),
    'General Consultation'
  );
  assert.equal(
    toEnglishOnlySheetProblem('BP, Sugar (Diabetes) & Thyroid / बीपी, शुगर और थायराइड'),
    'BP, Sugar (Diabetes) & Thyroid'
  );
  assert.equal(toEnglishOnlySheetProblem('बुखार और सिरदर्द'), 'General Consultation');
});

test('normalizeTime24 handles HH:mm:ss, single-digit hours, 12h AM/PM, and Google Sheets ISO dates', () => {
  assert.equal(normalizeTime24('07:00', '09:00'), '07:00');
  assert.equal(normalizeTime24('7:05', '09:00'), '07:05');
  assert.equal(normalizeTime24('14:30:00', '09:00'), '14:30');
  assert.equal(normalizeTime24('02:30 PM', '09:00'), '14:30');
  assert.equal(normalizeTime24('1899-12-30T03:30:00.000Z', '07:00'), '09:00');
});

test('validateIndianMobile strictly validates 10-digit Indian mobile numbers', () => {
  assert.equal(validateIndianMobile('9876543210'), true);
  assert.equal(validateIndianMobile('6000000000'), true);
  assert.equal(validateIndianMobile('+91 98765 43210'), true);
  assert.equal(normalizeIndianMobile('+91 98765 43210'), '9876543210');

  assert.equal(validateIndianMobile('5876543210'), false);
  assert.equal(validateIndianMobile('1234567890'), false);
  assert.equal(validateIndianMobile('987654321'), false);
  assert.equal(validateIndianMobile(''), false);
});

test('sanitizeInput prevents XSS tags and Google Sheets formula injection', () => {
  assert.equal(sanitizeInput('<script>alert(1)</script>Aarav Sharma'), 'alert(1)Aarav Sharma');
  assert.equal(sanitizeInput('<b>Priya</b>   Verma'), 'Priya Verma');
  assert.equal(sanitizeInput('=HYPERLINK("http://evil.com")'), '\'=HYPERLINK("http://evil.com")');
  assert.equal(sanitizeInput('+CMD|\' /C calc\'!A0'), '\'+CMD|\' /C calc\'!A0');
  assert.equal(sanitizeInput('-2+3+cmd'), '\'-2+3+cmd');
  assert.equal(sanitizeInput('@SUM(1+1)'), '\'@SUM(1+1)');
});

test('validateBookingInput rejects invalid payloads and sanitizes valid payloads', () => {
  const invalid = validateBookingInput({
    patientName: 'A',
    mobile: '12345',
    problem: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.patientName);
  assert.ok(invalid.errors.mobile);
  assert.ok(invalid.errors.problem);

  const valid = validateBookingInput({
    patientName: '  Rohan <b>Mehta</b> ',
    mobile: '9876543210',
    problem: 'Fever, Cold & Cough / बुखार, सर्दी और खांसी',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized?.patientName, 'Rohan Mehta');
  assert.equal(valid.sanitized?.mobile, '9876543210');
});

test('getSmartNextTokenNumber starts from Token #1 on empty sheet and ignores corrupted Date timestamps', () => {
  // Fresh daily sheet with 0 rows starts at Token #1
  assert.equal(getSmartNextTokenNumber([], 0), 1);

  // Website booked #1, secretary manually typed walk-in as Token #2
  const rowsWithManualToken2 = [{ tokenNo: 1 }, { tokenNo: 2 }];
  assert.equal(getSmartNextTokenNumber(rowsWithManualToken2, 2), 3);

  // Corrupted Unix Date timestamp (e.g. 1796322600001) in Column A is ignored
  const rowsWithCorruptedTimestamp = [{ tokenNo: 1 }, { tokenNo: 2 }, { tokenNo: 1796322600001 }];
  assert.equal(getSmartNextTokenNumber(rowsWithCorruptedTimestamp, 3), 4);

  // Secretary typed a walk-in row without filling tokenNo (so highestTokenNo=1, but totalTodayRows=2)
  const rowsWithBlankManualToken = [{ tokenNo: 1 }, { tokenNo: 0 }];
  assert.equal(getSmartNextTokenNumber(rowsWithBlankManualToken, 2), 3);

  // Secretary skipped to Token #6 manually
  const queueWithGap = [
    { tokenNo: 1, mobile: '9810112233', date: '2026-12-02' },
    { tokenNo: 2, mobile: '9822334455', date: '2026-12-02' },
    { tokenNo: 6, mobile: '9911223344', date: '2026-12-02' },
  ];
  assert.equal(hasDuplicateBookingForDate(queueWithGap, '+91 98223 34455', '2026-12-02'), true);
  assert.equal(hasDuplicateBookingForDate(queueWithGap, '9822334455', '2026-12-03'), false);
  assert.equal(getNextUniqueTokenNumber(queueWithGap), 7);
});

test('evaluateBookingWindowIST handles daytime windows, cross-midnight windows, and HH:mm:ss values', () => {
  const baseSettings: ClinicSettings = {
    dailyLimit: 80,
    opdStartTime: '09:30',
    patientsPerHour: 8,
    bookingStatus: 'OPEN',
    bookingOpenTime: '07:00',
    bookingCloseTime: '09:00',
  };

  // 1. Before 07:00 AM IST -> 05:45:37 AM IST (00:15:37 UTC)
  const before7AM = new Date('2026-11-30T00:15:37.000Z');
  const evalBefore = evaluateBookingWindowIST(baseSettings, 0, before7AM);
  assert.equal(evalBefore.windowPhase, 'BEFORE_OPEN');
  assert.equal(evalBefore.canBook, false);
  assert.equal(evalBefore.detailedState, 'before_window');
  assert.equal(evalBefore.effectiveBookingState, 'countdown');
  assert.equal(evalBefore.countdownToOpen.formattedEn, '01h 14m 23s');

  // 2. Inside 07:00 AM - 09:00 AM IST -> 07:30:00 AM IST (02:00:00 UTC)
  const insideWindow = new Date('2026-11-30T02:00:00.000Z');
  const evalInside = evaluateBookingWindowIST(baseSettings, 0, insideWindow);
  assert.equal(evalInside.windowPhase, 'OPEN_WINDOW');
  assert.equal(evalInside.canBook, true);
  assert.equal(evalInside.detailedState, 'open');
  assert.equal(evalInside.effectiveBookingState, 'open');
  assert.equal(evalInside.countdownToClose.formattedEn, '01h 30m 00s');

  // 3. After 09:00 AM IST -> 10:00:00 AM IST (04:30:00 UTC)
  const after9AM = new Date('2026-11-30T04:30:00.000Z');
  const evalAfter = evaluateBookingWindowIST(baseSettings, 0, after9AM);
  assert.equal(evalAfter.windowPhase, 'AFTER_CLOSE');
  assert.equal(evalAfter.canBook, false);
  assert.equal(evalAfter.detailedState, 'after_window');
  assert.equal(evalAfter.effectiveBookingState, 'countdown');
  assert.equal(evalAfter.countdownToOpen.formattedEn, '21h 00m 00s');

  // 4. Admin changes booking time at 10:00 PM IST (16:30 UTC) to 21:00:00 - 09:00:00 (cross-midnight + seconds)
  const nightTimeIST = new Date('2026-11-30T16:30:00.000Z'); // 22:00 IST
  const evalCrossMidnight = evaluateBookingWindowIST(
    {
      ...baseSettings,
      bookingOpenTime: '21:00:00',
      bookingCloseTime: '09:00:00',
    },
    0,
    nightTimeIST
  );
  assert.equal(evalCrossMidnight.windowPhase, 'OPEN_WINDOW');
  assert.equal(evalCrossMidnight.canBook, true);
  assert.equal(evalCrossMidnight.detailedState, 'open');

  // 5. Inside window but Daily Limit reached
  const evalFull = evaluateBookingWindowIST(baseSettings, 80, insideWindow);
  assert.equal(evalFull.canBook, false);
  assert.equal(evalFull.detailedState, 'full');
  assert.equal(evalFull.effectiveBookingState, 'full');

  // 6. Inside window but Admin stopped booking
  const evalPaused = evaluateBookingWindowIST(
    { ...baseSettings, bookingStatus: 'PAUSED' },
    0,
    insideWindow
  );
  assert.equal(evalPaused.canBook, false);
  assert.equal(evalPaused.detailedState, 'paused');
  assert.equal(evalPaused.effectiveBookingState, 'countdown');
});

test('getCurrentServingToken identifies active In Consultation or next Waiting token', () => {
  assert.equal(getCurrentServingToken([]), 1);
  assert.equal(
    getCurrentServingToken([
      { tokenNo: 1, status: 'Completed' },
      { tokenNo: 2, status: 'Completed' },
      { tokenNo: 3, status: 'In Consultation' },
      { tokenNo: 4, status: 'Waiting' },
    ]),
    3
  );
  assert.equal(
    getCurrentServingToken([
      { tokenNo: 1, status: 'Completed' },
      { tokenNo: 2, status: 'No-Show' },
      { tokenNo: 3, status: 'Waiting' },
    ]),
    3
  );
});

test('getCountdownToBookingOpen calculates exact IST difference', () => {
  const beforeOpen = new Date('2026-11-30T00:15:37.000Z');
  const result = getCountdownToBookingOpen('07:00', beforeOpen, false);
  assert.equal(result.isPastTarget, false);
  assert.equal(result.hours, 1);
  assert.equal(result.minutes, 14);
  assert.equal(result.seconds, 23);
  assert.equal(result.formattedEn, '01h 14m 23s');

  const afterOpen = new Date('2026-11-30T04:30:00.000Z');
  const forcedRes = getCountdownToBookingOpen('07:00', afterOpen, true);
  assert.equal(forcedRes.hours, 21);
  assert.equal(forcedRes.minutes, 0);
  assert.equal(forcedRes.seconds, 0);
});

test('getISTClockDisplay returns exact 12h time and analog hand angles in IST', () => {
  const sample = new Date('2026-12-01T04:00:00.000Z');
  const clock = getISTClockDisplay(sample);
  assert.equal(clock.hours12, '09');
  assert.equal(clock.minutes, '30');
  assert.equal(clock.seconds, '00');
  assert.equal(clock.period, 'AM');
  assert.equal(clock.hourDeg, 285);
  assert.equal(clock.minuteDeg, 180);
  assert.equal(clock.secondDeg, 0);
});

test('Netlify Function API enforces 401 admin auth, bot protection, public PII exclusion, and 7-day blob cleanup', async () => {
  const { handleApiRequest, getClinicBlobsStore, DEFAULT_SETTINGS, DEFAULT_CMS } = await import(
    '../../netlify/functions/api.mjs'
  );
  const store = await getClinicBlobsStore();

  // Seed settings with a 24h window so booking can be tested at any hour
  await store.setJSON('settings', {
    ...DEFAULT_SETTINGS,
    Booking_Status: 'OPEN',
    Booking_Start_Time: '00:00',
    Booking_End_Time: '00:00',
  });
  await store.setJSON('cms', DEFAULT_CMS);

  // Seed an old day blob (>7 days ago) to verify automatic 7-day cleanup
  await store.setJSON('day_2020-01-01', {
    patients: [{ token: 1, name: 'Old Patient', phone: '9876543210', visited: true }],
  });

  // 1. Unauthenticated admin endpoints MUST return 401 Unauthorized
  const unauthAdmin = await handleApiRequest({
    method: 'GET',
    url: 'http://localhost:3000/api/admin',
    headers: {},
    bodyText: '',
  });
  assert.equal(unauthAdmin.status, 401);

  const unauthToggle = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/toggle-visited',
    headers: {},
    bodyText: JSON.stringify({ action: 'toggleVisited', tokenNumber: 1, visited: true }),
  });
  assert.equal(unauthToggle.status, 401);

  // 2. Wrong password returns 401; valid password returns session UUID token
  const badLogin = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/login',
    headers: {},
    bodyText: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.equal(badLogin.status, 401);

  const expectedPwd = process.env.ADMIN_PASSWORD || 'admin123';
  const goodLogin = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/login',
    headers: {},
    bodyText: JSON.stringify({ password: expectedPwd }),
  });
  assert.equal(goodLogin.status, 200);
  assert.equal(goodLogin.json.success, true);
  const sessionToken = goodLogin.json.token;
  assert.ok(/^[0-9a-fA-F-]{36}$/.test(sessionToken));

  // Clear today's queue before testing bookings
  const statusBefore = await handleApiRequest({
    method: 'GET',
    url: 'http://localhost:3000/api/status',
    headers: {},
    bodyText: '',
  });
  const todayDate = statusBefore.json.date;
  await store.setJSON(`day_${todayDate}`, { patients: [] });

  // 3. Bot protection checks on POST /api/book
  // 3a. Honeypot filled -> 400
  const honeypotRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/book',
    headers: {},
    bodyText: JSON.stringify({
      name: 'Bot User',
      phone: '9876543210',
      website: 'https://spam.example.com',
      formFillMs: 4500,
      mathA: 4,
      mathB: 3,
      mathAnswer: 7,
    }),
  });
  assert.equal(honeypotRes.status, 400);

  // 3b. Submission faster than 2000ms -> 400
  const fastRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/book',
    headers: {},
    bodyText: JSON.stringify({
      name: 'Fast Bot',
      phone: '9876543210',
      website: '',
      formFillMs: 900,
      mathA: 4,
      mathB: 3,
      mathAnswer: 7,
    }),
  });
  assert.equal(fastRes.status, 400);

  // 3c. Wrong math answer -> 400
  const badMathRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/book',
    headers: {},
    bodyText: JSON.stringify({
      name: 'Wrong Math',
      phone: '9876543210',
      website: '',
      formFillMs: 3200,
      mathA: 4,
      mathB: 3,
      mathAnswer: 9,
    }),
  });
  assert.equal(badMathRes.status, 400);

  // 3d. Valid human booking -> 200 Token #1
  const validBook = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/book',
    headers: {},
    bodyText: JSON.stringify({
      name: 'Aarav Verma',
      phone: '9123456789',
      website: '',
      formFillMs: 3500,
      mathA: 4,
      mathB: 3,
      mathAnswer: 7,
    }),
  });
  assert.equal(validBook.status, 200);
  assert.equal(validBook.json.token, 1);

  // 3e. Duplicate phone number on the same day -> 409 Conflict
  const dupBook = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/book',
    headers: {},
    bodyText: JSON.stringify({
      name: 'Aarav Again',
      phone: '9123456789',
      website: '',
      formFillMs: 3600,
      mathA: 2,
      mathB: 5,
      mathAnswer: 7,
    }),
  });
  assert.equal(dupBook.status, 409);

  // 4. Public GET /api/status must NEVER leak patient names or phone numbers
  const publicRes = await handleApiRequest({
    method: 'GET',
    url: 'http://localhost:3000/api/status',
    headers: {},
    bodyText: '',
  });
  assert.equal(publicRes.status, 200);
  assert.equal(publicRes.json.bookedCount, 1);
  assert.equal(publicRes.json.nextToken, 2);
  assert.equal('patients' in publicRes.json, false);
  assert.equal(JSON.stringify(publicRes.json).includes('Aarav Verma'), false);
  assert.equal(JSON.stringify(publicRes.json).includes('9123456789'), false);

  // 5. Old blob (>7 days ago) was automatically deleted
  const oldBlob = await store.get('day_2020-01-01', { type: 'json' });
  assert.equal(oldBlob, null);

  // 6. Authenticated admin endpoints: toggleVisited, updateSettings (preserves queue), updateCMS
  const toggleRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/toggle-visited',
    headers: { Authorization: `Bearer ${sessionToken}` },
    bodyText: JSON.stringify({
      action: 'toggleVisited',
      date: todayDate,
      tokenNumber: 1,
      visited: true,
    }),
  });
  assert.equal(toggleRes.status, 200);
  assert.equal(toggleRes.json.visitedCount, 1);
  assert.equal(toggleRes.json.patients[0].visited, true);

  const settingsRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/settings',
    headers: { Authorization: `Bearer ${sessionToken}` },
    bodyText: JSON.stringify({
      action: 'updateSettings',
      settings: {
        Daily_Limit: 250,
        OPD_Start_Time: '10:30',
        Patients_Per_Hour: 10,
        Booking_Status: 'OPEN',
        Booking_Start_Time: '00:00',
        Booking_End_Time: '23:59',
      },
    }),
  });
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.json.settings.Daily_Limit, 250);
  // Queue was NOT reset when saving timing settings
  assert.equal(settingsRes.json.bookedCount, 1);
  assert.equal(settingsRes.json.patients.length, 1);

  const cmsRes = await handleApiRequest({
    method: 'POST',
    url: 'http://localhost:3000/api/cms',
    headers: { Authorization: `Bearer ${sessionToken}` },
    bodyText: JSON.stringify({
      action: 'updateCMS',
      cms: {
        ...DEFAULT_CMS,
        Clinic_Name: 'Arogya Heritage Medical Centre',
      },
    }),
  });
  assert.equal(cmsRes.status, 200);
  assert.equal(cmsRes.json.cms.Clinic_Name, 'Arogya Heritage Medical Centre');

  // Restore default seed settings & CMS after test
  await store.setJSON('settings', {
    ...DEFAULT_SETTINGS,
    Booking_Start_Time: '00:00',
    Booking_End_Time: '23:59',
  });
  await store.setJSON('cms', DEFAULT_CMS);
});
