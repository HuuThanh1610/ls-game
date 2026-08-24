const SHEET_NAME = 'TuTuongHCM_ConNguoi';
const HEADERS = ['Tên', 'Lần sai', 'Thời gian', 'Ngày chơi'];
const LEADERBOARD_LIMIT = 30;
const SCHEMA_VERSION = 'wrong-count-v2';

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const action = (params.action || '').toLowerCase();

  if (action === 'submit') {
    return submitScore_(params);
  }

  if (action === 'fetch') {
    return fetchLeaderboard_();
  }

  return jsonOutput_({
    ok: false,
    error: 'Missing or invalid action. Use ?action=submit or ?action=fetch',
  });
}

function submitScore_(params) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(10000);

  try {
    const sheet = getLeaderboardSheet_();
    const displayName = sanitizeText_(params.name, 'Ẩn danh');
    const nextWrongCount = toNumber_(params.wrongCount, null);
    const nextSeconds = toNumber_(params.seconds, null);
    if (nextWrongCount === null || nextSeconds === null || nextWrongCount < 0 || nextSeconds < 0) {
      return jsonOutput_({ ok: false, error: 'Invalid result data' });
    }
    const completedAt = parseClientDate_(params.completedAt);
    const nextTime = formatDuration_(nextSeconds);
    const nextDate = formatDate_(completedAt);
    const existingRow = findPlayerRow_(sheet, displayName);
    const nextResult = [[displayName, Math.floor(nextWrongCount), nextTime, nextDate]];

    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, HEADERS.length).setValues(nextResult);
    } else {
      sheet.appendRow(nextResult[0]);
    }
    sortLeaderboardSheet_(sheet);

    return jsonOutput_({
      ok: true,
      message: 'Result saved',
    });
  } finally {
    lock.releaseLock();
  }
}

function fetchLeaderboard_() {
  const sheet = getLeaderboardSheet_();
  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return jsonOutput_([]);
  }

  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  const ranked = rows
    .map(function(row, index) {
      const timeInfo = parseLeaderboardTime_(row[2], row[3]);
      const playerMeta = parsePlayerMeta_(row[0]);
      return {
        id: 'row-' + (index + 2),
        rowNumber: index + 2,
        name: playerMeta.displayName,
        displayName: playerMeta.displayName,
        playerId: playerMeta.playerId,
        wrongCount: toNumber_(row[1], 0),
        time: timeInfo.seconds,
        timeLabel: timeInfo.timeLabel,
        date: timeInfo.date,
        playedAt: timeInfo.playedAt,
        seconds: timeInfo.seconds,
      };
    })
    .filter(function(entry) {
      return entry.name || entry.wrongCount || entry.playedAt;
    })
    .sort(function(a, b) {
      if (a.wrongCount !== b.wrongCount) return a.wrongCount - b.wrongCount;
      if (a.seconds !== b.seconds) return a.seconds - b.seconds;
      return a.rowNumber - b.rowNumber;
    })
    .slice(0, LEADERBOARD_LIMIT);

  return jsonOutput_(ranked);
}

function getLeaderboardSheet_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  } else if (isLegacySheet_(sheet)) {
    const archiveName = `${SHEET_NAME}_legacy_${Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMdd_HHmmss')}`;
    sheet.setName(archiveName);
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }

  ensureHeaders_(sheet);
  sheet.getRange(1, 1).setNote(SCHEMA_VERSION);
  return sheet;
}

function isLegacySheet_(sheet) {
  if (sheet.getLastRow() < 2) return false;
  const headers = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  return sheet.getRange(1, 1).getNote() !== SCHEMA_VERSION || headers[1] !== HEADERS[1];
}

function ensureHeaders_(sheet) {
  const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  const currentHeaders = headerRange.getValues()[0];

  HEADERS.forEach(function(header, index) {
    if (currentHeaders[index] !== header) {
      sheet.getRange(1, index + 1).setValue(header);
    }
  });
}

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function sanitizeText_(value, fallback) {
  const text = String(value || '').trim();
  return text || fallback;
}

function toNumber_(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatDuration_(seconds) {
  return Math.floor(seconds) + 's';
}

function formatDate_(date) {
  return Utilities.formatDate(date, 'Asia/Ho_Chi_Minh', 'd/M/yyyy');
}

function parseClientDate_(value) {
  const parsed = new Date(String(value || ''));
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function parseLeaderboardTime_(value, dateValue) {
  const raw = String(value || '').trim();
  if (!raw) {
    return { playedAt: '', timeLabel: '', date: '', seconds: 999999999 };
  }

  if (!raw.includes(' - ')) {
    const date = formatSheetDate_(dateValue);
    const seconds = parseSeconds_(raw);
    return {
      playedAt: date,
      timeLabel: seconds === 999999999 ? raw : formatDuration_(seconds),
      date: date,
      seconds: seconds,
    };
  }

  const parts = raw.split(' - ');
  const timeLabel = parts[0] || '';
  const playedAt = parts.slice(1).join(' - ') || raw;
  const stampParts = playedAt.split(' ');
  return {
    playedAt: playedAt,
    timeLabel: timeLabel || raw,
    date: stampParts.slice(1).join(' ') || playedAt,
    seconds: parseSeconds_(timeLabel),
  };
}

function formatSheetDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return formatDate_(value);
  }

  const text = String(value || '').trim();
  if (!text) return '';
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) return text;

  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? text : formatDate_(parsed);
}

function sortLeaderboardSheet_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 3) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  rows.sort(function(a, b) {
    const wrongDifference = toNumber_(a[1], 999999999) - toNumber_(b[1], 999999999);
    if (wrongDifference !== 0) return wrongDifference;
    return parseSeconds_(a[2]) - parseSeconds_(b[2]);
  });
  sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
}

function parseSeconds_(value) {
  const match = String(value || '').match(/(\d+)/);
  return match ? Number(match[1]) : 999999999;
}

function parsePlayerMeta_(value) {
  const text = sanitizeText_(value, 'Ẩn danh');
  const match = text.match(/^(.*?)\s*[·-]\s*#(\d{4})$/);
  if (!match) {
    return {
      displayName: text,
      playerId: text.toLowerCase(),
    };
  }

  return {
    displayName: match[1].trim() + ' · #' + match[2],
    playerId: match[1].trim().toLowerCase() + '#' + match[2],
  };
}

function findPlayerRow_(sheet, displayName) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const target = sanitizeText_(displayName, '').toLowerCase();
  const names = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var index = 0; index < names.length; index += 1) {
    if (sanitizeText_(names[index][0], '').toLowerCase() === target) {
      return index + 2;
    }
  }

  return null;
}
