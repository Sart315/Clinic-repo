/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — AUTOMATIC DAILY SHEET TAB & LIVE ANTI-COLLISION ENGINE
 * File: google-apps-script/Code.gs
 * ============================================================================
 *
 * KEY FEATURES:
 * 1. AUTOMATIC DAILY SHEET TAB: Every new day in IST (Asia/Kolkata), automatically
 *    creates a separate Google Sheet tab named after today's date (e.g. "2026-12-04")
 *    starting cleanly from Token #1.
 * 2. LIVE MANUAL ENTRY RECHECK: If the secretary manually types a walk-in patient
 *    or token number directly into today's sheet tab, the script scans all of today's
 *    rows and assigns the next available token (`Math.max(highestTokenNo, totalTodayRows) + 1`)
 *    and recalculates the live Expected Appointment Time.
 * 3. EDITABLE BOOKING WINDOW: Supports any booking window set from the website's
 *    Admin Edit panel (including daytime, evening, or cross-midnight windows).
 */

var IST_TIMEZONE = 'Asia/Kolkata';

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
 * Automatically ensures today's separate sheet tab (YYYY-MM-DD) exists and returns
 * live settings, today's appointments, highestTokenNo, totalTodayRows, and nextTokenNo.
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var state = buildLiveClinicState(ss);
    return jsonResponse({
      ok: true,
      dateIST: state.todayIST,
      dailySheetName: state.dailySheetName,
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
 * - action: "bookAppointment" (Live recheck + LockService concurrency lock + writes to today's sheet tab)
 * - action: "updateSettings"  (Updates Settings tab immediately from the Admin Edit panel)
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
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
 * Live Recheck + Smart Next-Token Booking Handler (Writes to Today's Automatic Sheet Tab)
 */
function handleBookAppointment(ss, payload) {
  var state = buildLiveClinicState(ss);
  var settings = state.settings;

  // Respect any updated booking window passed from the website's Admin Edit panel
  if (payload.currentSettings) {
    if (payload.currentSettings.bookingOpenTime) {
      settings.bookingOpenTime = formatSheetTimeCell(
        payload.currentSettings.bookingOpenTime,
        settings.bookingOpenTime
      );
    }
    if (payload.currentSettings.bookingCloseTime) {
      settings.bookingCloseTime = formatSheetTimeCell(
        payload.currentSettings.bookingCloseTime,
        settings.bookingCloseTime
      );
    }
    if (payload.currentSettings.opdStartTime) {
      settings.opdStartTime = formatSheetTimeCell(
        payload.currentSettings.opdStartTime,
        settings.opdStartTime
      );
    }
    if (payload.currentSettings.patientsPerHour) {
      settings.patientsPerHour = Math.max(
        1,
        parseInt(payload.currentSettings.patientsPerHour, 10) || settings.patientsPerHour
      );
    }
    if (payload.currentSettings.dailyLimit) {
      settings.dailyLimit = Math.max(
        1,
        parseInt(payload.currentSettings.dailyLimit, 10) || settings.dailyLimit
      );
    }
  }

  // 1. Check manual Stop / Resume Booking toggle
  if (settings.bookingStatus !== 'OPEN') {
    return jsonResponse({
      ok: false,
      code: 'BOOKING_PAUSED',
      error: 'OPD booking is currently paused by the clinic.'
    });
  }

  // 2. Check IST booking window (supports daytime, evening, and cross-midnight windows)
  var nowMins = parseHHMMToMinutes(state.nowTimeIST, 0);
  var openMins = parseHHMMToMinutes(settings.bookingOpenTime || '07:00', 7 * 60);
  var closeMins = parseHHMMToMinutes(settings.bookingCloseTime || '09:00', 9 * 60);

  var isWindowOpen = false;
  if (openMins === closeMins) {
    isWindowOpen = true;
  } else if (openMins < closeMins) {
    isWindowOpen = nowMins >= openMins && nowMins < closeMins;
  } else {
    // Cross-midnight window (e.g. 21:00 to 09:00)
    isWindowOpen = nowMins >= openMins || nowMins < closeMins;
  }

  if (!isWindowOpen) {
    return jsonResponse({
      ok: false,
      code: 'OUTSIDE_BOOKING_WINDOW',
      error:
        'Booking window is ' +
        formatMinutesTo12h(openMins) +
        ' – ' +
        formatMinutesTo12h(closeMins) +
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

  // 4. Validate & sanitize patient inputs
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

  // 5. Check duplicate 10-digit mobile number in today's sheet tab
  for (var i = 0; i < state.appointments.length; i++) {
    if (normalizeIndianMobile(state.appointments[i].mobile) === mobile) {
      return jsonResponse({
        ok: false,
        code: 'DUPLICATE_MOBILE',
        error: 'Mobile +91 ' + mobile + ' already has an active token for today (' + state.todayIST + ').'
      });
    }
  }

  // 6. Smart Next-Token Assignment: starts at Token #1 on empty sheet, or next after any manual sheet entry
  var assignedToken = Math.max(state.highestTokenNo, state.totalTodayRows) + 1;
  var expectedTime = calculateExpectedTimeIST(
    settings.opdStartTime,
    assignedToken,
    settings.patientsPerHour
  );

  var timestampISO = Utilities.formatDate(new Date(), IST_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss'+05:30'");
  var recordId = 'apt-' + state.todayIST + '-' + assignedToken + '-' + new Date().getTime();

  var rowValues = [
    state.todayIST,
    assignedToken,
    patientName,
    "'" + mobile,
    problem,
    expectedTime,
    'Waiting',
    timestampISO,
    recordId
  ];

  // Write to Today's Automatic Separate Daily Sheet Tab (e.g. "2026-12-04")
  var dailySheet = ensureDailyAppointmentsSheet(ss, state.todayIST);
  dailySheet.appendRow(rowValues);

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
    dailySheetName: updatedState.dailySheetName,
    tokenNo: assignedToken,
    expectedTime: expectedTime,
    appointment: createdRecord,
    settings: updatedState.settings,
    appointments: updatedState.appointments,
    totalTodayRows: updatedState.totalTodayRows,
    highestTokenNo: updatedState.highestTokenNo,
    nextTokenNo: updatedState.nextTokenNo
  });
}

/**
 * Admin Settings Update Handler
 * Saves updated booking window times, patient limit, OPD start time, and booking status
 * to the Settings tab using text-prefixed time strings so Google Sheets never mangles times.
 */
function handleUpdateSettings(ss, payload) {
  var incoming = payload.settings || {};
  var dailyLimit = Math.max(1, Math.min(500, parseInt(incoming.dailyLimit, 10) || 80));
  var opdStartTime = formatSheetTimeCell(incoming.opdStartTime, '09:30');
  var patientsPerHour = Math.max(1, Math.min(30, parseInt(incoming.patientsPerHour, 10) || 8));
  var bookingStatus =
    incoming.bookingStatus === 'PAUSED'
      ? 'PAUSED'
      : incoming.bookingStatus === 'CLOSED'
        ? 'CLOSED'
        : 'OPEN';
  var bookingOpenTime = formatSheetTimeCell(incoming.bookingOpenTime, '07:00');
  var bookingCloseTime = formatSheetTimeCell(incoming.bookingCloseTime, '09:00');

  var settingsSheet = ensureSettingsSheet(ss);
  settingsSheet.clearContents();
  settingsSheet.getRange('A:B').setNumberFormat('@');
  settingsSheet.appendRow(['Key', 'Value']);
  settingsSheet.appendRow(['Daily_Limit', String(dailyLimit)]);
  settingsSheet.appendRow(['OPD_Start_Time', "'" + opdStartTime]);
  settingsSheet.appendRow(['Patients_Per_Hour', String(patientsPerHour)]);
  settingsSheet.appendRow(['Booking_Status', bookingStatus]);
  settingsSheet.appendRow(['Booking_Open_Time', "'" + bookingOpenTime]);
  settingsSheet.appendRow(['Booking_Close_Time', "'" + bookingCloseTime]);

  var updatedState = buildLiveClinicState(ss);
  return jsonResponse({
    ok: true,
    dailySheetName: updatedState.dailySheetName,
    settings: updatedState.settings,
    appointments: updatedState.appointments,
    totalTodayRows: updatedState.totalTodayRows,
    highestTokenNo: updatedState.highestTokenNo,
    nextTokenNo: updatedState.nextTokenNo
  });
}

/**
 * Automatically creates today's dedicated daily sheet tab (named YYYY-MM-DD in Asia/Kolkata)
 * and scans all rows (including manual walk-in entries typed directly by the secretary)
 * so website tokens and expected times always stay 100% synced with the Google Sheet.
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
    patientsPerHour: Math.max(
      1,
      parseInt(rawMap.Patients_Per_Hour, 10) || DEFAULT_SETTINGS.Patients_Per_Hour
    ),
    bookingStatus:
      String(rawMap.Booking_Status || 'OPEN').toUpperCase() === 'PAUSED'
        ? 'PAUSED'
        : String(rawMap.Booking_Status || 'OPEN').toUpperCase() === 'CLOSED'
          ? 'CLOSED'
          : 'OPEN',
    bookingOpenTime: formatSheetTimeCell(
      rawMap.Booking_Open_Time,
      DEFAULT_SETTINGS.Booking_Open_Time
    ),
    bookingCloseTime: formatSheetTimeCell(
      rawMap.Booking_Close_Time,
      DEFAULT_SETTINGS.Booking_Close_Time
    )
  };

  // Automatically create today's separate Google Sheet tab (e.g. "2026-12-04") if it doesn't exist
  var dailySheet = ensureDailyAppointmentsSheet(ss, todayIST);
  var rows = dailySheet.getDataRange().getValues();
  var todayAppointments = [];
  var highestTokenNo = 0;
  var totalTodayRows = 0;
  var takenTokens = {};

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
    if (!rawDate && !rawToken && !rawName && !rawMobile && !rawProblem) {
      continue;
    }

    totalTodayRows++;

    var parsedToken = parseInt(String(rawToken).replace(/\D/g, ''), 10);
    var effectiveTokenNo = !isNaN(parsedToken) && parsedToken > 0 ? parsedToken : totalTodayRows;

    while (takenTokens[effectiveTokenNo]) {
      effectiveTokenNo++;
    }
    takenTokens[effectiveTokenNo] = true;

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
      patientName: (rawName || 'Walk-in Patient #' + effectiveTokenNo).replace(/^'+/, ''),
      mobile: normalizeIndianMobile(rawMobile),
      problem: (rawProblem || 'Walk-in / Manual Sheet Entry').replace(/^'+/, ''),
      expectedTime: computedExpected || rawExpected,
      status: normalizeStatus(rawStatus),
      createdAt: rawCreatedAt || todayIST
    });
  }

  var nextTokenNo = Math.max(highestTokenNo, totalTodayRows) + 1;

  return {
    todayIST: todayIST,
    dailySheetName: todayIST,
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
    sheet.getRange('A:B').setNumberFormat('@');
    sheet.appendRow(['Key', 'Value']);
    sheet.appendRow(['Daily_Limit', String(DEFAULT_SETTINGS.Daily_Limit)]);
    sheet.appendRow(['OPD_Start_Time', "'" + DEFAULT_SETTINGS.OPD_Start_Time]);
    sheet.appendRow(['Patients_Per_Hour', String(DEFAULT_SETTINGS.Patients_Per_Hour)]);
    sheet.appendRow(['Booking_Status', DEFAULT_SETTINGS.Booking_Status]);
    sheet.appendRow(['Booking_Open_Time', "'" + DEFAULT_SETTINGS.Booking_Open_Time]);
    sheet.appendRow(['Booking_Close_Time', "'" + DEFAULT_SETTINGS.Booking_Close_Time]);
  }
  return sheet;
}

/**
 * Automatically creates a separate sheet tab for each day's IST date (e.g. "2026-12-04").
 */
function ensureDailyAppointmentsSheet(ss, dateIST) {
  var sheetName = String(dateIST || Utilities.formatDate(new Date(), IST_TIMEZONE, 'yyyy-MM-dd'));
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName, 0);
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
    sheet.getRange('A1:I1').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function formatSheetTimeCell(cellValue, fallbackHHMM) {
  if (cellValue === null || cellValue === undefined || cellValue === '') return fallbackHHMM;
  if (Object.prototype.toString.call(cellValue) === '[object Date]' && !isNaN(cellValue.getTime())) {
    return Utilities.formatDate(cellValue, IST_TIMEZONE, 'HH:mm');
  }
  var str = String(cellValue).replace(/^'+/, '').trim();
  var match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(str);
  if (match) {
    return ('0' + parseInt(match[1], 10)).slice(-2) + ':' + match[2];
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
  var clean = formatSheetTimeCell(time24, '');
  var match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(clean);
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
