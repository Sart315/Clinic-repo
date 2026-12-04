/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — AUTOMATIC DAILY CLINIC OPD TOKEN & QUEUE ENGINE
 * ============================================================================
 * Web App URL:
 * https://script.google.com/macros/s/AKfycbwoJABLcQI_Et28C-MDAGRAv6K62AmCgfBesRIFRUzTL_33tSVDMy7zSQssO6Bbmxco/exec
 *
 * Key Fixes Included:
 * 1. Prevents Date cells in Column A (e.g., "2026-12-04" = 1796322600000 ms)
 *    from ever being parsed as a 1.79-trillion token number.
 * 2. Formats Column A as integer ("0") so Google Sheets never turns Token #1
 *    into a Date.
 * 3. Updates BOTH Booking_Start_Time / Booking_End_Time and
 *    Booking_Open_Time / Booking_Close_Time in the Settings tab so old and
 *    new setting rows never conflict.
 * 4. Returns full `appointments` array in GET and POST so the website's live
 *    booking table updates automatically.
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
  return nowMin >= startMin || nowMin < endMin;
}

function calculateExpectedTimeIST(opdStartHHmm, tokenNumber, patientsPerHour) {
  var startMin = timeToMinutes(normalizeHHmm(opdStartHHmm, '09:30'));
  var pph = Math.max(1, parseInt(patientsPerHour, 10) || 8);
  var safeToken = tokenNumber > 0 && tokenNumber <= 10000 ? tokenNumber : 1;
  var offsetMinutes = Math.round(((safeToken - 1) * 60) / pph);
  var totalMin = (startMin + offsetMinutes) % (24 * 60);
  var h24 = Math.floor(totalMin / 60);
  var min = totalMin % 60;
  var period = h24 >= 12 ? 'PM' : 'AM';
  var h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  var hStr = h12 < 10 ? '0' + h12 : '' + h12;
  var mStr = min < 10 ? '0' + min : '' + min;
  return hStr + ':' + mStr + ' ' + period + ' IST';
}

function parseSafeTokenCell(cell) {
  if (cell === null || cell === undefined || cell === '') return null;
  if (Object.prototype.toString.call(cell) === '[object Date]') return null;
  if (typeof cell === 'number') {
    if (cell >= 1 && cell <= 10000) return Math.floor(cell);
    return null;
  }
  var str = String(cell).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
  var cleaned = str.replace(/^#/, '').trim();
  if (!/^\d+$/.test(cleaned)) return null;
  var num = parseInt(cleaned, 10);
  if (!isNaN(num) && num >= 1 && num <= 10000) return num;
  return null;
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
    Booking_Start_Time: normalizeHHmm(
      map['Booking_Start_Time'] || map['Booking_Open_Time'] || map['bookingOpenTime'],
      '07:00'
    ),
    Booking_End_Time: normalizeHHmm(
      map['Booking_End_Time'] || map['Booking_Close_Time'] || map['bookingCloseTime'],
      '09:00'
    ),
    OPD_Start_Time: normalizeHHmm(map['OPD_Start_Time'] || map['opdStartTime'], '09:30'),
    Daily_Limit: Math.max(
      1,
      Math.min(300, parseInt(map['Daily_Limit'] || map['dailyLimit'], 10) || 80)
    ),
    Patients_Per_Hour: Math.max(
      1,
      Math.min(60, parseInt(map['Patients_Per_Hour'] || map['patientsPerHour'], 10) || 8)
    ),
    Booking_Status: bookingStatus,
  };
}

function writeSettingsToSheet(ss, payload) {
  var current = readSettingsFromSheet(ss);
  var next = {
    Booking_Start_Time: normalizeHHmm(
      payload.Booking_Start_Time || payload.Booking_Open_Time,
      current.Booking_Start_Time
    ),
    Booking_End_Time: normalizeHHmm(
      payload.Booking_End_Time || payload.Booking_Close_Time,
      current.Booking_End_Time
    ),
    OPD_Start_Time: normalizeHHmm(payload.OPD_Start_Time, current.OPD_Start_Time),
    Daily_Limit: Math.max(
      1,
      Math.min(300, parseInt(payload.Daily_Limit, 10) || current.Daily_Limit)
    ),
    Patients_Per_Hour: Math.max(
      1,
      Math.min(60, parseInt(payload.Patients_Per_Hour, 10) || current.Patients_Per_Hour)
    ),
    Booking_Status:
      String(payload.Booking_Status || current.Booking_Status)
        .trim()
        .toUpperCase() === 'CLOSED'
        ? 'CLOSED'
        : 'OPEN',
  };

  var sheet = ensureSettingsSheet(ss);
  sheet.clearContents();
  sheet.getRange(1, 1, 9, 2).setValues([
    ['Key', 'Value'],
    ['Booking_Start_Time', "'" + next.Booking_Start_Time],
    ['Booking_End_Time', "'" + next.Booking_End_Time],
    ['Booking_Open_Time', "'" + next.Booking_Start_Time],
    ['Booking_Close_Time', "'" + next.Booking_End_Time],
    ['OPD_Start_Time', "'" + next.OPD_Start_Time],
    ['Daily_Limit', next.Daily_Limit],
    ['Patients_Per_Hour', next.Patients_Per_Hour],
    ['Booking_Status', next.Booking_Status],
  ]);
  return next;
}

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
    // Safely check Column A (new format) or Column B (if Column A was a Date in an older row)
    var tokA = parseSafeTokenCell(row[0]);
    var tokB = parseSafeTokenCell(row[1]);
    var tokenNo = tokA !== null ? tokA : tokB !== null ? tokB : bookedCount;
    if (tokenNo > highestToken) highestToken = tokenNo;

    var isOldFormat = tokA === null && tokB !== null;
    var name = String((isOldFormat ? row[2] : row[1]) || 'Patient').trim();
    var phone = String((isOldFormat ? row[3] : row[2]) || '').trim();
    var problem = String((isOldFormat ? row[4] : row[3]) || 'General Consultation').trim();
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
      status: String((isOldFormat ? row[6] : row[5]) || 'Waiting').trim(),
      createdAt: String((isOldFormat ? row[7] : row[6]) || ''),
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
    success: true,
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

    var sheet = ss.getSheetByName(todayIST);
    if (!sheet) {
      sheet = ss.insertSheet(todayIST);
      sheet.getRange('A:A').setNumberFormat('0');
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
    } else {
      sheet.getRange('A:A').setNumberFormat('0');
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
