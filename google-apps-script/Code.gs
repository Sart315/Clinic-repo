/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — AUTOMATIC DAILY CLINIC OPD TOKEN & QUEUE ENGINE
 * ============================================================================
 * Web App URL:
 * https://script.google.com/macros/s/AKfycbwoJABLcQI_Et28C-MDAGRAv6K62AmCgfBesRIFRUzTL_33tSVDMy7zSQssO6Bbmxco/exec
 *
 * Features:
 * 1. Google Sheets is the ONLY source of truth (never resets to Token 1 mid-day).
 * 2. Automatic daily sheet tab creation (YYYY-MM-DD), 7-day history cleanup,
 *    and Weekly_Recap update when the first booking of the day arrives.
 * 3. GET ?t=... returns:
 *    {
 *      nextToken, bookedCount, dailyLimit, remainingSlots,
 *      expectedTime, withinWindow, isBookingOpen,
 *      settings: {
 *        Booking_Start_Time, Booking_End_Time, OPD_Start_Time,
 *        Daily_Limit, Patients_Per_Hour, Booking_Status
 *      },
 *      appointments
 *    }
 * 4. POST { name, phone, problem } books the next token using LockService
 *    and returns { token, expectedTime }.
 * 5. POST { action: "updateSettings", email: "shivathakur007551@gmail.com",
 *    Booking_Start_Time, Booking_End_Time, OPD_Start_Time, Daily_Limit,
 *    Patients_Per_Hour, Booking_Status } updates Settings in 24h HH:mm format
 *    while preserving same-day bookedCount and nextToken continuity.
 * ============================================================================
 */

var TIMEZONE = 'Asia/Kolkata';
var ADMIN_EMAIL = 'shivathakur007551@gmail.com';
var SETTINGS_SHEET = 'Settings';
var WEEKLY_RECAP_SHEET = 'Weekly_Recap';

function getTodayIST() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function getCurrentTimeHHmmIST() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'HH:mm');
}

function normalizeHHmm(val, fallback) {
  if (val === null || val === undefined || val === '') return fallback;
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, TIMEZONE, 'HH:mm');
  }
  var str = String(val).trim();
  var m = str.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    var h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
    var min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
    return (h < 10 ? '0' + h : '' + h) + ':' + (min < 10 ? '0' + min : '' + min);
  }
  return fallback;
}

function timeToMinutes(hhmm) {
  var parts = normalizeHHmm(hhmm, '00:00').split(':');
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

function isTimeWithinWindow(nowHHmm, startHHmm, endHHmm) {
  var nowMin = timeToMinutes(nowHHmm);
  var startMin = timeToMinutes(startHHmm);
  var endMin = timeToMinutes(endHHmm);
  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  // Cross-midnight window (e.g., 21:00 to 09:00)
  return nowMin >= startMin || nowMin < endMin;
}

function calculateExpectedTimeIST(opdStartHHmm, tokenNumber, patientsPerHour) {
  var startMin = timeToMinutes(normalizeHHmm(opdStartHHmm, '09:30'));
  var pph = Math.max(1, parseInt(patientsPerHour, 10) || 8);
  var offsetMinutes = Math.round(((Math.max(1, tokenNumber) - 1) * 60) / pph);
  var totalMin = (startMin + offsetMinutes) % (24 * 60);
  var h24 = Math.floor(totalMin / 60);
  var min = totalMin % 60;
  var period = h24 >= 12 ? 'PM' : 'AM';
  var h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  var hStr = h12 < 10 ? '0' + h12 : '' + h12;
  var mStr = min < 10 ? '0' + min : '' + min;
  return hStr + ':' + mStr + ' ' + period + ' IST';
}

function ensureSettingsSheet(ss) {
  var sheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_SHEET);
    sheet.appendRow(['Key', 'Value']);
    sheet.appendRow(['Booking_Start_Time', '07:00']);
    sheet.appendRow(['Booking_End_Time', '09:00']);
    sheet.appendRow(['OPD_Start_Time', '09:30']);
    sheet.appendRow(['Daily_Limit', 80]);
    sheet.appendRow(['Patients_Per_Hour', 8]);
    sheet.appendRow(['Booking_Status', 'OPEN']);
  }
  return sheet;
}

function readSettingsFromSheet(ss) {
  var sheet = ensureSettingsSheet(ss);
  var rows = sheet.getDataRange().getValues();
  var map = {};
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || '').trim();
    if (k) map[k] = rows[i][1];
  }
  var bookingStatusRaw = String(map['Booking_Status'] || map['bookingStatus'] || 'OPEN')
    .trim()
    .toUpperCase();
  var bookingStatus = bookingStatusRaw === 'CLOSED' ? 'CLOSED' : 'OPEN';

  return {
    Booking_Start_Time: normalizeHHmm(map['Booking_Start_Time'] || map['bookingOpenTime'], '07:00'),
    Booking_End_Time: normalizeHHmm(map['Booking_End_Time'] || map['bookingCloseTime'], '09:00'),
    OPD_Start_Time: normalizeHHmm(map['OPD_Start_Time'] || map['opdStartTime'], '09:30'),
    Daily_Limit: Math.max(1, Math.min(300, parseInt(map['Daily_Limit'] || map['dailyLimit'], 10) || 80)),
    Patients_Per_Hour: Math.max(1, Math.min(60, parseInt(map['Patients_Per_Hour'] || map['patientsPerHour'], 10) || 8)),
    Booking_Status: bookingStatus,
  };
}

function writeSettingsToSheet(ss, payload) {
  var current = readSettingsFromSheet(ss);
  var next = {
    Booking_Start_Time: normalizeHHmm(payload.Booking_Start_Time, current.Booking_Start_Time),
    Booking_End_Time: normalizeHHmm(payload.Booking_End_Time, current.Booking_End_Time),
    OPD_Start_Time: normalizeHHmm(payload.OPD_Start_Time, current.OPD_Start_Time),
    Daily_Limit: Math.max(1, Math.min(300, parseInt(payload.Daily_Limit, 10) || current.Daily_Limit)),
    Patients_Per_Hour: Math.max(1, Math.min(60, parseInt(payload.Patients_Per_Hour, 10) || current.Patients_Per_Hour)),
    Booking_Status:
      String(payload.Booking_Status || current.Booking_Status).trim().toUpperCase() === 'CLOSED'
        ? 'CLOSED'
        : 'OPEN',
  };

  var sheet = ensureSettingsSheet(ss);
  sheet.clearContents();
  sheet.getRange(1, 1, 7, 2).setValues([
    ['Key', 'Value'],
    ['Booking_Start_Time', "'" + next.Booking_Start_Time],
    ['Booking_End_Time', "'" + next.Booking_End_Time],
    ['OPD_Start_Time', "'" + next.OPD_Start_Time],
    ['Daily_Limit', next.Daily_Limit],
    ['Patients_Per_Hour', next.Patients_Per_Hour],
    ['Booking_Status', next.Booking_Status],
  ]);
  return next;
}

/**
 * Automatic 7-day history cleanup and Weekly Recap update when a new daily sheet is created.
 */
function runAutomaticDailyMaintenance(ss, todayIST) {
  var allSheets = ss.getSheets();
  var cutoffMs = new Date().getTime() - 7 * 24 * 60 * 60 * 1000;
  var recapRows = [['Date', 'Total_Bookings']];

  for (var i = 0; i < allSheets.length; i++) {
    var sh = allSheets[i];
    var name = sh.getName();
    if (/^\d{4}-\d{2}-\d{2}$/.test(name)) {
      var parts = name.split('-');
      var sheetDate = new Date(
        parseInt(parts[0], 10),
        parseInt(parts[1], 10) - 1,
        parseInt(parts[2], 10)
      );
      if (sheetDate.getTime() < cutoffMs && name !== todayIST && allSheets.length > 2) {
        ss.deleteSheet(sh);
      } else {
        var lastRow = sh.getLastRow();
        var count = Math.max(0, lastRow - 1);
        recapRows.push([name, count]);
      }
    }
  }

  var recapSheet = ss.getSheetByName(WEEKLY_RECAP_SHEET);
  if (!recapSheet) {
    recapSheet = ss.insertSheet(WEEKLY_RECAP_SHEET);
  }
  recapSheet.clearContents();
  recapSheet.getRange(1, 1, recapRows.length, 2).setValues(recapRows);
}

function readTodayQueue(ss, todayIST, settings) {
  var sheet = ss.getSheetByName(todayIST);
  if (!sheet) {
    return {
      bookedCount: 0,
      highestToken: 0,
      nextToken: 1,
      appointments: [],
    };
  }

  var rows = sheet.getDataRange().getValues();
  var bookedCount = 0;
  var highestToken = 0;
  var appointments = [];

  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var nonEmpty = false;
    for (var c = 0; c < row.length; c++) {
      if (String(row[c] || '').trim() !== '') {
        nonEmpty = true;
        break;
      }
    }
    if (!nonEmpty) continue;

    bookedCount++;
    var parsedToken = parseInt(String(row[0] || '').replace(/[^0-9]/g, ''), 10);
    var tokenNo = !isNaN(parsedToken) && parsedToken > 0 ? parsedToken : bookedCount;
    if (tokenNo > highestToken) highestToken = tokenNo;

    var name = String(row[1] || 'Patient').trim();
    var phone = String(row[2] || '').trim();
    var problem = String(row[3] || 'General Consultation').trim();
    var expectedTime = calculateExpectedTimeIST(
      settings.OPD_Start_Time,
      tokenNo,
      settings.Patients_Per_Hour
    );

    appointments.push({
      id: 'apt-' + todayIST + '-' + tokenNo,
      date: todayIST,
      tokenNo: tokenNo,
      patientName: name,
      mobile: phone,
      problem: problem,
      expectedTime: expectedTime,
      status: String(row[5] || 'Waiting').trim(),
      createdAt: String(row[6] || ''),
    });
  }

  var nextToken = Math.max(highestToken, bookedCount) + 1;
  return {
    bookedCount: bookedCount,
    highestToken: highestToken,
    nextToken: nextToken,
    appointments: appointments,
  };
}

function buildStatePayload(ss) {
  var todayIST = getTodayIST();
  var nowHHmm = getCurrentTimeHHmmIST();
  var settings = readSettingsFromSheet(ss);
  var queue = readTodayQueue(ss, todayIST, settings);

  var dailyLimit = settings.Daily_Limit;
  var bookedCount = queue.bookedCount;
  var nextToken = queue.nextToken;
  var remainingSlots = Math.max(0, dailyLimit - bookedCount);
  var expectedTime = calculateExpectedTimeIST(
    settings.OPD_Start_Time,
    nextToken,
    settings.Patients_Per_Hour
  );
  var withinWindow = isTimeWithinWindow(
    nowHHmm,
    settings.Booking_Start_Time,
    settings.Booking_End_Time
  );
  var isBookingOpen =
    settings.Booking_Status === 'OPEN' && withinWindow && remainingSlots > 0;

  return {
    status: 'ok',
    date: todayIST,
    nextToken: nextToken,
    bookedCount: bookedCount,
    dailyLimit: dailyLimit,
    remainingSlots: remainingSlots,
    expectedTime: expectedTime,
    withinWindow: withinWindow,
    isBookingOpen: isBookingOpen,
    settings: settings,
    appointments: queue.appointments,
  };
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return jsonResponse(buildStatePayload(ss));
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // 1. Admin Settings Update (Same-Day Continuity: Never resets bookedCount or nextToken)
    if (body.action === 'updateSettings') {
      if (
        body.email &&
        String(body.email).trim().toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        return jsonResponse({ error: 'Unauthorized admin email.' });
      }
      writeSettingsToSheet(ss, body);
      return jsonResponse(buildStatePayload(ss));
    }

    // 2. Patient Booking ({ name, phone, problem })
    var todayIST = getTodayIST();
    var nowHHmm = getCurrentTimeHHmmIST();
    var settings = readSettingsFromSheet(ss);
    var queue = readTodayQueue(ss, todayIST, settings);

    var withinWindow = isTimeWithinWindow(
      nowHHmm,
      settings.Booking_Start_Time,
      settings.Booking_End_Time
    );
    var remainingSlots = Math.max(0, settings.Daily_Limit - queue.bookedCount);
    var isBookingOpen =
      settings.Booking_Status === 'OPEN' && withinWindow && remainingSlots > 0;

    if (!isBookingOpen) {
      return jsonResponse({
        error:
          settings.Booking_Status !== 'OPEN'
            ? 'Booking is currently closed by the admin.'
            : remainingSlots <= 0
              ? 'Daily token limit reached for today.'
              : 'Booking window is currently closed.',
      });
    }

    var name = String(body.name || '').trim();
    var phone = String(body.phone || '').replace(/[^0-9]/g, '').slice(-10);
    var problem = String(body.problem || 'General Consultation').trim();

    if (!name || phone.length !== 10 || !problem) {
      return jsonResponse({ error: 'Please provide valid name, 10-digit phone, and problem.' });
    }

    // Automatic sheet creation, 7-day cleanup, and Weekly Recap on first booking of the day
    var sheet = ss.getSheetByName(todayIST);
    if (!sheet) {
      sheet = ss.insertSheet(todayIST);
      sheet.appendRow([
        'Token',
        'Name',
        'Phone',
        'Problem',
        'Expected_Time',
        'Status',
        'Timestamp',
      ]);
      runAutomaticDailyMaintenance(ss, todayIST);
    }

    var assignedToken = queue.nextToken;
    var expectedTime = calculateExpectedTimeIST(
      settings.OPD_Start_Time,
      assignedToken,
      settings.Patients_Per_Hour
    );

    sheet.appendRow([
      assignedToken,
      name,
      phone,
      problem,
      expectedTime,
      'Waiting',
      new Date().toISOString(),
    ]);

    runAutomaticDailyMaintenance(ss, todayIST);

    var updatedState = buildStatePayload(ss);
    updatedState.token = assignedToken;
    updatedState.expectedTime = expectedTime;
    return jsonResponse(updatedState);
  } catch (err) {
    return jsonResponse({ error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}
