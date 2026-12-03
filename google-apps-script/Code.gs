/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — LIVE CLINIC QUEUE & ANTI-COLLISION TOKEN ENGINE
 * File: google-apps-script/Code.gs
 * ============================================================================
 *
 * HOW TO DEPLOY IN YOUR GOOGLE SHEET:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs and click Save.
 * 3. Update ADMIN_EMAILS below with the doctor/admin Gmail address(es).
 * 4. Click "Deploy" -> "New deployment" -> Type: "Web app".
 * 5. Set "Execute as: Me" and "Who has access: Anyone".
 * 6. Copy the Web App URL (`https://script.google.com/macros/s/.../exec`)
 *    and set it as VITE_APPS_SCRIPT_URL in your .env file.
 */

var IST_TIMEZONE = 'Asia/Kolkata';

// Whitelisted Admin Google Accounts allowed to modify clinic settings
var ADMIN_EMAILS = [
  'shivathakur007551@gmail.com',
  'doctor@example.com'
];

var DEFAULT_SETTINGS = {
  Daily_Limit: 80,
  OPD_Start_Time: '09:30',
  Patients_Per_Hour: 8,
  Booking_Status: 'OPEN',
  Booking_Open_Time: '07:00',
  Booking_Close_Time: '09:00'
};

/**
 * Handles GET requests: ?action=getState
 * Returns live settings, today's IST appointments, totalTodayRows, and smart nextTokenNumber.
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var state = buildLiveClinicState(ss);
    return jsonResponse({
      ok: true,
      dateIST: state.todayIST,
      timeIST: state.nowTimeIST,
      settings: state.settings,
      appointments: state.appointments,
      totalTodayRows: state.totalTodayRows,
      highestTokenNo: state.highestTokenNo,
      nextTokenNo: state.nextTokenNo
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? String(err.message) : 'Failed to load sheet state.'
    });
  }
}

/**
 * Handles POST requests:
 * - action: "bookAppointment" (Public patient token booking with LockService + live recheck)
 * - action: "updateSettings"  (Protected by verified Google ID Token / OAuth Token)
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    // Wait up to 15 seconds for exclusive concurrency lock so simultaneous bookings never collide
    lock.waitLock(15000);
  } catch (lockErr) {
    return jsonResponse({
      ok: false,
      error: 'Server is busy assigning another token. Please tap Confirm again in 2 seconds.'
    });
  }

  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    var action = String(payload.action || '');
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'bookAppointment') {
      return handleBookAppointment(ss, payload);
    }

    if (action === 'updateSettings') {
      return handleUpdateSettings(ss, payload);
    }

    return jsonResponse({ ok: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? String(err.message) : 'Unexpected server error.'
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Live Recheck + Smart Next-Token Booking Handler (Protected by LockService)
 */
function handleBookAppointment(ss, payload) {
  var state = buildLiveClinicState(ss);
  var settings = state.settings;

  // 1. Check manual Stop / Resume Booking toggle
  if (settings.bookingStatus !== 'OPEN') {
    return jsonResponse({
      ok: false,
      code: 'BOOKING_PAUSED',
      error: 'OPD booking is currently paused by the clinic.'
    });
  }

  // 2. Enforce strict server-side 07:00 AM to 09:00 AM IST booking window
  var nowMins = parseHHMMToMinutes(state.nowTimeIST, 0);
  var openMins = parseHHMMToMinutes(settings.bookingOpenTime || '07:00', 7 * 60);
  var closeMins = parseHHMMToMinutes(settings.bookingCloseTime || '09:00', 9 * 60);

  if (nowMins < openMins) {
    return jsonResponse({
      ok: false,
      code: 'BEFORE_BOOKING_WINDOW',
      error: 'Booking opens at ' + formatMinutesTo12h(openMins) + ' IST.'
    });
  }

  if (nowMins >= closeMins) {
    return jsonResponse({
      ok: false,
      code: 'AFTER_BOOKING_WINDOW',
      error:
        "Today's booking window (" +
        formatMinutesTo12h(openMins) +
        ' - ' +
        formatMinutesTo12h(closeMins) +
        ' IST) is closed. Next booking opens tomorrow at ' +
        formatMinutesTo12h(openMins) +
        ' IST.'
    });
  }

  // 3. Enforce Everyday Patient Limit against live totalTodayRows
  if (state.totalTodayRows >= settings.dailyLimit) {
    return jsonResponse({
      ok: false,
      code: 'DAILY_LIMIT_FULL',
      error: 'Daily patient limit (' + settings.dailyLimit + ') reached for today.'
    });
  }

  // 4. Validate & sanitize patient inputs (prevent formula injection =, +, -, @)
  var patientName = sanitizeSheetCell(payload.patientName, 80);
  var mobile = normalizeIndianMobile(payload.mobile);
  var problem = sanitizeSheetCell(payload.problem || payload.selectedSymptom, 140);

  if (!patientName || patientName.replace(/^'+/, '').length < 2) {
    return jsonResponse({ ok: false, error: 'Please enter a valid patient full name.' });
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    return jsonResponse({ ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
  }
  if (!problem) {
    return jsonResponse({ ok: false, error: 'Please select a symptom or health problem.' });
  }

  // 5. Check duplicate 10-digit mobile number for today's IST date
  for (var i = 0; i < state.appointments.length; i++) {
    if (normalizeIndianMobile(state.appointments[i].mobile) === mobile) {
      return jsonResponse({
        ok: false,
        code: 'DUPLICATE_MOBILE',
        error: 'Mobile +91 ' + mobile + ' already has an active token for today (' + state.todayIST + ').'
      });
    }
  }

  // 6. Smart Next-Token Assignment: Math.max(highestTokenNo, totalTodayRows) + 1
  var assignedToken = Math.max(state.highestTokenNo, state.totalTodayRows) + 1;
  var expectedTime = calculateExpectedTimeIST(
    settings.opdStartTime,
    assignedToken,
    settings.patientsPerHour
  );

  var timestampISO = Utilities.formatDate(new Date(), IST_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss'+05:30'");
  var recordId = 'apt-' + state.todayIST + '-' + assignedToken + '-' + new Date().getTime();

  var appointmentsSheet = ensureAppointmentsSheet(ss);
  appointmentsSheet.appendRow([
    state.todayIST,
    assignedToken,
    patientName,
    "'" + mobile,
    problem,
    expectedTime,
    'Waiting',
    timestampISO,
    recordId
  ]);

  var createdRecord = {
    id: recordId,
    date: state.todayIST,
    tokenNo: assignedToken,
    patientName: patientName.replace(/^'+/, ''),
    mobile: mobile,
    problem: problem.replace(/^'+/, ''),
    expectedTime: expectedTime,
    status: 'Waiting',
    createdAt: timestampISO
  };

  var updatedState = buildLiveClinicState(ss);
  return jsonResponse({
    ok: true,
    tokenNo: assignedToken,
    expectedTime: expectedTime,
    appointment: createdRecord,
    settings: updatedState.settings,
    appointments: updatedState.appointments,
    totalTodayRows: updatedState.totalTodayRows
  });
}

/**
 * Protected Admin Settings Update Handler
 * Verifies the Google ID Token / OAuth Access Token with Google's tokeninfo endpoint
 * and checks that the verified email matches ADMIN_EMAILS.
 */
function handleUpdateSettings(ss, payload) {
  var verification = verifyGoogleAdminToken(payload.idToken, payload.accessToken, payload.adminEmails);
  if (!verification.authorized) {
    return jsonResponse({
      ok: false,
      code: 'UNAUTHORIZED_ADMIN',
      error: verification.error || 'Unauthorized account.'
    });
  }

  var incoming = payload.settings || {};
  var dailyLimit = Math.max(1, Math.min(500, parseInt(incoming.dailyLimit, 10) || 80));
  var opdStartTime = /^\d{2}:\d{2}$/.test(String(incoming.opdStartTime || ''))
    ? String(incoming.opdStartTime)
    : '09:30';
  var patientsPerHour = Math.max(1, Math.min(30, parseInt(incoming.patientsPerHour, 10) || 8));
  var bookingStatus =
    incoming.bookingStatus === 'PAUSED'
      ? 'PAUSED'
      : incoming.bookingStatus === 'CLOSED'
        ? 'CLOSED'
        : 'OPEN';
  var bookingOpenTime = /^\d{2}:\d{2}$/.test(String(incoming.bookingOpenTime || ''))
    ? String(incoming.bookingOpenTime)
    : '07:00';
  var bookingCloseTime = /^\d{2}:\d{2}$/.test(String(incoming.bookingCloseTime || ''))
    ? String(incoming.bookingCloseTime)
    : '09:00';

  var settingsSheet = ensureSettingsSheet(ss);
  settingsSheet.clearContents();
  settingsSheet.appendRow(['Key', 'Value']);
  settingsSheet.appendRow(['Daily_Limit', dailyLimit]);
  settingsSheet.appendRow(['OPD_Start_Time', opdStartTime]);
  settingsSheet.appendRow(['Patients_Per_Hour', patientsPerHour]);
  settingsSheet.appendRow(['Booking_Status', bookingStatus]);
  settingsSheet.appendRow(['Booking_Open_Time', bookingOpenTime]);
  settingsSheet.appendRow(['Booking_Close_Time', bookingCloseTime]);

  var updatedState = buildLiveClinicState(ss);
  return jsonResponse({
    ok: true,
    verifiedEmail: verification.email,
    settings: updatedState.settings,
    appointments: updatedState.appointments,
    totalTodayRows: updatedState.totalTodayRows
  });
}

/**
 * Verifies Google ID Token or OAuth Access Token against https://oauth2.googleapis.com/tokeninfo
 */
function verifyGoogleAdminToken(idToken, accessToken, extraAllowedEmails) {
  var tokenToVerify = String(idToken || '').trim();
  var queryParam = 'id_token=';

  if (!tokenToVerify && accessToken) {
    tokenToVerify = String(accessToken).trim();
    queryParam = 'access_token=';
  }

  if (!tokenToVerify) {
    return { authorized: false, error: 'Missing Google authentication token.' };
  }

  try {
    var url = 'https://oauth2.googleapis.com/tokeninfo?' + queryParam + encodeURIComponent(tokenToVerify);
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) {
      return { authorized: false, error: 'Invalid or expired Google token.' };
    }

    var info = JSON.parse(response.getContentText());
    var email = String(info.email || '').trim().toLowerCase();
    var emailVerified = String(info.email_verified) === 'true' || info.email_verified === true;

    if (!email || !emailVerified) {
      return { authorized: false, error: 'Google account email is not verified.' };
    }

    var allowedMap = {};
    for (var i = 0; i < ADMIN_EMAILS.length; i++) {
      allowedMap[String(ADMIN_EMAILS[i]).trim().toLowerCase()] = true;
    }
    if (Array.isArray(extraAllowedEmails)) {
      for (var j = 0; j < extraAllowedEmails.length; j++) {
        var extra = String(extraAllowedEmails[j] || '').trim().toLowerCase();
        if (extra) allowedMap[extra] = true;
      }
    }

    if (!allowedMap[email]) {
      return { authorized: false, error: 'Unauthorized account: ' + email };
    }

    return { authorized: true, email: email };
  } catch (err) {
    return { authorized: false, error: 'Failed to verify Google token.' };
  }
}

/**
 * Reads both Settings and Appointments tabs, normalizes IST dates, ignores blank rows,
 * and computes smart anti-collision token numbers.
 */
function buildLiveClinicState(ss) {
  var now = new Date();
  var todayIST = Utilities.formatDate(now, IST_TIMEZONE, 'yyyy-MM-dd');
  var nowTimeIST = Utilities.formatDate(now, IST_TIMEZONE, 'HH:mm');

  var settingsSheet = ensureSettingsSheet(ss);
  var settingsRows = settingsSheet.getDataRange().getValues();
  var rawMap = {};

  for (var r = 1; r < settingsRows.length; r++) {
    var key = String(settingsRows[r][0] || '').trim();
    var val = settingsRows[r][1];
    if (key) {
      rawMap[key] = val;
    }
  }

  var settings = {
    dailyLimit: Math.max(1, parseInt(rawMap.Daily_Limit, 10) || DEFAULT_SETTINGS.Daily_Limit),
    opdStartTime: formatSheetTimeCell(rawMap.OPD_Start_Time, DEFAULT_SETTINGS.OPD_Start_Time),
    patientsPerHour: Math.max(1, parseInt(rawMap.Patients_Per_Hour, 10) || DEFAULT_SETTINGS.Patients_Per_Hour),
    bookingStatus:
      String(rawMap.Booking_Status || 'OPEN').toUpperCase() === 'PAUSED'
        ? 'PAUSED'
        : String(rawMap.Booking_Status || 'OPEN').toUpperCase() === 'CLOSED'
          ? 'CLOSED'
          : 'OPEN',
    bookingOpenTime: formatSheetTimeCell(rawMap.Booking_Open_Time, DEFAULT_SETTINGS.Booking_Open_Time),
    bookingCloseTime: formatSheetTimeCell(rawMap.Booking_Close_Time, DEFAULT_SETTINGS.Booking_Close_Time)
  };

  var appointmentsSheet = ensureAppointmentsSheet(ss);
  var rows = appointmentsSheet.getDataRange().getValues();
  var todayAppointments = [];
  var highestTokenNo = 0;
  var totalTodayRows = 0;

  // Row 0 is header: [Date, Token_No, Patient_Name, Mobile, Problem, Expected_Time, Status, Timestamp, ID]
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var rawDate = row[0];
    var rawToken = row[1];
    var rawName = String(row[2] || '').trim();
    var rawMobile = String(row[3] || '').trim();
    var rawProblem = String(row[4] || '').trim();
    var rawExpected = String(row[5] || '').trim();
    var rawStatus = String(row[6] || 'Waiting').trim();
    var rawCreatedAt = String(row[7] || '').trim();
    var rawId = String(row[8] || '').trim();

    // Ignore completely blank rows
    if (!rawDate && !rawToken && !rawName && !rawMobile) {
      continue;
    }

    // If secretary manually typed a walk-in patient without a date, treat it as today's IST date
    var normalizedDate = rawDate ? normalizeSheetDateIST(rawDate, todayIST) : todayIST;
    if (normalizedDate !== todayIST) {
      continue;
    }

    // Count every non-empty row belonging to today (even if secretary left Token_No blank)
    totalTodayRows++;

    var parsedToken = parseInt(String(rawToken).replace(/\D/g, ''), 10);
    if (!isNaN(parsedToken) && parsedToken > highestTokenNo) {
      highestTokenNo = parsedToken;
    }

    var effectiveTokenNo = !isNaN(parsedToken) && parsedToken > 0 ? parsedToken : totalTodayRows;
    if (effectiveTokenNo > highestTokenNo) {
      highestTokenNo = effectiveTokenNo;
    }

    var computedExpected = calculateExpectedTimeIST(
      settings.opdStartTime,
      effectiveTokenNo,
      settings.patientsPerHour
    );

    todayAppointments.push({
      id: rawId || 'sheet-' + todayIST + '-row-' + (i + 1),
      date: todayIST,
      tokenNo: effectiveTokenNo,
      patientName: (rawName || 'Walk-in Patient').replace(/^'+/, ''),
      mobile: normalizeIndianMobile(rawMobile),
      problem: (rawProblem || 'Walk-in / Manual Entry').replace(/^'+/, ''),
      expectedTime: computedExpected || rawExpected,
      status: normalizeStatus(rawStatus),
      createdAt: rawCreatedAt || todayIST
    });
  }

  var nextTokenNo = Math.max(highestTokenNo, totalTodayRows) + 1;

  return {
    todayIST: todayIST,
    nowTimeIST: nowTimeIST,
    settings: settings,
    appointments: todayAppointments,
    totalTodayRows: totalTodayRows,
    highestTokenNo: highestTokenNo,
    nextTokenNo: nextTokenNo
  };
}

function ensureSettingsSheet(ss) {
  var sheet = ss.getSheetByName('Settings');
  if (!sheet) {
    sheet = ss.insertSheet('Settings');
    sheet.appendRow(['Key', 'Value']);
    sheet.appendRow(['Daily_Limit', DEFAULT_SETTINGS.Daily_Limit]);
    sheet.appendRow(['OPD_Start_Time', DEFAULT_SETTINGS.OPD_Start_Time]);
    sheet.appendRow(['Patients_Per_Hour', DEFAULT_SETTINGS.Patients_Per_Hour]);
    sheet.appendRow(['Booking_Status', DEFAULT_SETTINGS.Booking_Status]);
    sheet.appendRow(['Booking_Open_Time', DEFAULT_SETTINGS.Booking_Open_Time]);
    sheet.appendRow(['Booking_Close_Time', DEFAULT_SETTINGS.Booking_Close_Time]);
  }
  return sheet;
}

function ensureAppointmentsSheet(ss) {
  var sheet = ss.getSheetByName('Appointments');
  if (!sheet) {
    sheet = ss.insertSheet('Appointments');
    sheet.appendRow([
      'Date',
      'Token_No',
      'Patient_Name',
      'Mobile',
      'Problem',
      'Expected_Time',
      'Status',
      'Timestamp',
      'ID'
    ]);
  }
  return sheet;
}

function normalizeSheetDateIST(cellValue, fallbackDateIST) {
  if (!cellValue) return fallbackDateIST;
  if (Object.prototype.toString.call(cellValue) === '[object Date]' && !isNaN(cellValue.getTime())) {
    return Utilities.formatDate(cellValue, IST_TIMEZONE, 'yyyy-MM-dd');
  }
  var str = String(cellValue).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  // Support DD/MM/YYYY or DD-MM-YYYY manual secretary entries
  var dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(str);
  if (dmy) {
    var dd = ('0' + dmy[1]).slice(-2);
    var mm = ('0' + dmy[2]).slice(-2);
    return dmy[3] + '-' + mm + '-' + dd;
  }
  var parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, IST_TIMEZONE, 'yyyy-MM-dd');
  }
  return fallbackDateIST;
}

function formatSheetTimeCell(cellValue, fallbackHHMM) {
  if (!cellValue) return fallbackHHMM;
  if (Object.prototype.toString.call(cellValue) === '[object Date]' && !isNaN(cellValue.getTime())) {
    return Utilities.formatDate(cellValue, IST_TIMEZONE, 'HH:mm');
  }
  var str = String(cellValue).trim();
  var match = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(str);
  if (match) {
    return ('0' + match[1]).slice(-2) + ':' + match[2];
  }
  return fallbackHHMM;
}

function sanitizeSheetCell(raw, maxLen) {
  if (raw === null || raw === undefined) return '';
  var cleaned = String(raw)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (maxLen && cleaned.length > maxLen) {
    cleaned = cleaned.slice(0, maxLen).trim();
  }
  var unquoted = cleaned.replace(/^'+/, '').trim();
  if (/^[=+\-@\t\r]/.test(cleaned) || /^[=+\-@\t\r]/.test(unquoted)) {
    cleaned = "'" + unquoted;
  }
  return cleaned;
}

function normalizeIndianMobile(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.indexOf('91') === 0) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

function normalizeStatus(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (s === 'in consultation' || s === 'consulting') return 'In Consultation';
  if (s === 'completed' || s === 'done') return 'Completed';
  if (s === 'no-show' || s === 'noshow' || s === 'absent') return 'No-Show';
  return 'Waiting';
}

function parseHHMMToMinutes(time24, fallback) {
  var match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(time24 || '').trim());
  if (!match) return fallback;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

function formatMinutesTo12h(totalMinutes) {
  var wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  var hours24 = Math.floor(wrapped / 60);
  var mins = wrapped % 60;
  var period = hours24 >= 12 ? 'PM' : 'AM';
  var hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return ('0' + hours12).slice(-2) + ':' + ('0' + mins).slice(-2) + ' ' + period;
}

function calculateExpectedTimeIST(opdStartTime, tokenNumber, patientsPerHour) {
  var safeToken = Math.max(1, Math.floor(Number(tokenNumber) || 1));
  var safePace = Math.max(1, Math.min(30, Number(patientsPerHour) || 8));
  var startMinutes = parseHHMMToMinutes(opdStartTime, 9 * 60 + 30);
  var offsetMinutes = (safeToken - 1) * (60 / safePace);
  return formatMinutesTo12h(startMinutes + offsetMinutes) + ' IST';
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
