import fsp from 'fs/promises';
import path from 'path';
import db, { dbPath, logRbacAudit } from '../db.js';
import { getAppTimeZone } from '../config.js';
import { diffAuditFields } from './auditDetails.js';
import { analyzeBackupFile, createBackupFile } from './backup.js';
import { UserFacingError } from './errors.js';
import { NOTIFICATION_TYPES, raiseNotification, resolveNotifications } from './notifications.js';

// Scheduled backups: the regular export, written to a folder next to the database.
// Settings and state live in backup_schedule, which archives never contain, so
// restoring a backup does not change them.

export const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(dbPath), 'backups'));

const FREQUENCIES = ['off', 'daily', 'weekly'];
const MAX_COPIES = 90;
const CHECK_INTERVAL_MS = 60 * 1000;
const MAX_ATTEMPTS = 3;
const RETRY_AFTER_MS = 60 * 60 * 1000;
const NOTIFICATION_SUBJECT = 'scheduled';
// UTC time in the name: it gives the age of a copy even if the file is copied or
// touched. Only files with this exact name are listed, downloaded or removed.
const FILE_NAME = /^frontdoor-auto-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.tar\.gz$/;
const PARTIAL_FILE_NAME = /^frontdoor-auto-[\dTZ-]+\.tar\.gz\.partial$/;

// The run in progress, if any, and how many restores are holding back new ones.
let running = null;
let paused = 0;

// Used until an owner saves the settings for the first time.
const DEFAULTS = { frequency: 'off', weekday: 0, time_of_day: '02:00', copies: 7, last_success_at: null, last_error_at: null, last_error: null };

const readRow = () => db.prepare("SELECT * FROM backup_schedule WHERE id = 'default'").get() || DEFAULTS;

function settingsOf(row) {
  return { frequency: row.frequency, weekday: row.weekday, time: row.time_of_day, copies: row.copies };
}

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const pick = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: pick('year'), month: pick('month'), day: pick('day'), hour: pick('hour'), minute: pick('minute'), second: pick('second') };
}

// The instant of a wall-clock time in a time zone. The second pass settles the
// offset on the days the clock changes; a time skipped by the change moves by an hour.
function zonedTimeToDate({ year, month, day, hour, minute }, timeZone) {
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wallClock;
  for (let pass = 0; pass < 2; pass += 1) {
    const local = localParts(new Date(instant), timeZone);
    instant += wallClock - Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  }
  return new Date(instant);
}

/** The scheduled times around `now`: the latest one reached and the next one, or null when off. */
export function getScheduleSlots({ frequency, weekday, time }, now, timeZone) {
  if (frequency === 'off') return null;
  const [hour, minute] = time.split(':').map(Number);
  const today = localParts(now, timeZone);
  let previous = null;
  for (let offset = -8; offset <= 8; offset += 1) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    if (frequency === 'weekly' && day.getUTCDay() !== weekday) continue;
    const slot = zonedTimeToDate({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour, minute }, timeZone);
    if (slot > now) return { previous, next: slot };
    previous = slot;
  }
  return { previous, next: null };
}

export async function listScheduledBackups() {
  let names;
  try {
    names = await fsp.readdir(BACKUP_DIR);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = [];
  for (const name of names.filter((entry) => FILE_NAME.test(entry)).sort().reverse()) {
    const stats = await fsp.lstat(path.join(BACKUP_DIR, name)).catch(() => null);
    if (stats?.isFile()) files.push({ name, bytes: stats.size, createdAt: name.replace(FILE_NAME, '$1T$2:$3:$4Z') });
  }
  return files;
}

/** Full path of a stored copy, or null when the name is not one of them. */
export async function findScheduledBackup(name) {
  const file = (await listScheduledBackups()).find((entry) => entry.name === name);
  return file ? path.join(BACKUP_DIR, file.name) : null;
}

export async function getBackupSchedule(now = new Date()) {
  const row = readRow();
  const settings = settingsOf(row);
  const timeZone = getAppTimeZone();
  let files = [];
  let folderError = null;
  try {
    files = await listScheduledBackups();
  } catch (error) {
    folderError = error.code || 'unknown';
  }
  return {
    settings,
    timeZone,
    directory: BACKUP_DIR,
    running: Boolean(running),
    nextRunAt: getScheduleSlots(settings, now, timeZone)?.next?.toISOString() || null,
    lastSuccessAt: row.last_success_at,
    lastErrorAt: row.last_error_at,
    lastError: row.last_error,
    folderError,
    files,
  };
}

export function updateBackupSchedule(input, actorId, now = new Date()) {
  const invalid = (message, code) => new UserFacingError(message, { code });
  const { frequency, weekday, time, copies } = input || {};
  if (!FREQUENCIES.includes(frequency)) throw invalid('frequency must be off, daily or weekly', 'backup_schedule_frequency_invalid');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw invalid('weekday must be between 0 (Sunday) and 6', 'backup_schedule_weekday_invalid');
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw invalid('time must be HH:MM', 'backup_schedule_time_invalid');
  if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) throw invalid(`copies must be between 1 and ${MAX_COPIES}`, 'backup_schedule_copies_invalid');

  const next = { frequency, weekday, time, copies };
  const changes = diffAuditFields(settingsOf(readRow()), next, ['frequency', 'weekday', 'time', 'copies']);
  if (changes.length === 0) return;
  // updated_at is also the starting point of the schedule: a time already past when
  // the settings are saved is not a missed run.
  db.prepare(`
    INSERT INTO backup_schedule (id, frequency, weekday, time_of_day, copies, updated_at) VALUES ('default', ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET frequency = excluded.frequency, weekday = excluded.weekday,
      time_of_day = excluded.time_of_day, copies = excluded.copies, updated_at = excluded.updated_at
  `).run(frequency, weekday, time, copies, now.toISOString());
  if (frequency === 'off') {
    resolveNotifications(NOTIFICATION_TYPES.BACKUP_FAILED, NOTIFICATION_SUBJECT, actorId);
    resolveNotifications(NOTIFICATION_TYPES.BACKUP_CLEANUP_FAILED, NOTIFICATION_SUBJECT, actorId);
  }
  logRbacAudit(actorId, 'update', 'branding', 'backup-schedule', { changes });
}

// The full message is for the owners' page; notifications reach every admin and carry only a code.
function recordFailure(message, code) {
  db.prepare("UPDATE backup_schedule SET last_error = ?, last_error_at = ? WHERE id = 'default'").run(message, new Date().toISOString());
  raiseNotification({
    type: NOTIFICATION_TYPES.BACKUP_FAILED,
    subjectKey: NOTIFICATION_SUBJECT,
    severity: 'critical',
    payload: { code },
  });
}

// Keeps the copy just written plus the newest others, whatever the names say: a copy
// dated in the future by a wrong clock must not push out the new ones.
async function removeOldCopies(writtenName, copies) {
  const others = (await listScheduledBackups()).filter((file) => file.name !== writtenName);
  for (const file of others.slice(copies - 1)) {
    await fsp.rm(path.join(BACKUP_DIR, file.name), { force: true });
  }
}

// Reads the archive back in full and compares it with what was exported.
async function verifyCopy(filePath, manifest) {
  const report = await analyzeBackupFile(filePath);
  const rows = new Map(report.tables.map((table) => [table.name, table.rows]));
  if (!manifest.tables.every((table) => rows.get(table.name) === table.rows)) {
    throw new UserFacingError('The backup does not contain all the exported rows', { code: 'backup_incomplete' });
  }
}

async function runBackup(now, attempt, createBackup) {
  // Recorded first, so a run that takes the process down is not repeated at every start.
  db.prepare("UPDATE backup_schedule SET last_started_at = ?, attempts = ? WHERE id = 'default'").run(now.toISOString(), attempt);
  const name = `frontdoor-auto-${now.toISOString().slice(0, 19).replace(/:/g, '-')}Z.tar.gz`;
  const target = path.join(BACKUP_DIR, name);
  const partial = `${target}.partial`;
  try {
    await fsp.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
    for (const entry of await fsp.readdir(BACKUP_DIR)) {
      if (PARTIAL_FILE_NAME.test(entry)) await fsp.rm(path.join(BACKUP_DIR, entry), { force: true });
    }
    const { manifest } = await createBackup({ outputPath: partial });
    // Checked before it counts as a copy and older ones are removed.
    await verifyCopy(partial, manifest);
    await fsp.chmod(partial, 0o600);
    await fsp.rename(partial, target);
  } catch (error) {
    await fsp.rm(partial, { force: true }).catch(() => {});
    console.error('Scheduled backup failed:', error.message);
    recordFailure(String(error.message || error.code || 'unknown').slice(0, 300), error.code || null);
    return false;
  }
  db.prepare("UPDATE backup_schedule SET last_success_at = ?, last_error = NULL, last_error_at = NULL WHERE id = 'default'").run(now.toISOString());
  resolveNotifications(NOTIFICATION_TYPES.BACKUP_FAILED, NOTIFICATION_SUBJECT);
  console.log(`Scheduled backup written: ${name}`);
  try {
    await removeOldCopies(name, readRow().copies);
    resolveNotifications(NOTIFICATION_TYPES.BACKUP_CLEANUP_FAILED, NOTIFICATION_SUBJECT);
  } catch (error) {
    // The new copy is fine, but old ones pile up on the disk of the database.
    console.error('Scheduled backup cleanup failed:', error.message);
    raiseNotification({
      type: NOTIFICATION_TYPES.BACKUP_CLEANUP_FAILED,
      subjectKey: NOTIFICATION_SUBJECT,
      severity: 'warning',
      payload: { code: error.code || null },
    });
  }
  return true;
}

// Which attempt is due now (1 for a new scheduled time, 2 or more for a retry), or 0.
function dueAttempt(row, now) {
  const previous = getScheduleSlots(settingsOf(row), now, getAppTimeZone())?.previous;
  if (!previous) return 0;
  // Times after now come from a clock that has since been corrected: following them
  // would stop the backups until that date.
  const past = (value) => {
    const time = value ? new Date(value).getTime() : 0;
    return time <= now.getTime() ? time : 0;
  };
  const started = past(row.last_started_at);
  if (previous.getTime() > Math.max(started, past(row.updated_at))) return 1;
  const succeeded = row.last_success_at && row.last_success_at >= row.last_started_at;
  if (started && !succeeded && row.attempts < MAX_ATTEMPTS && now.getTime() - started >= RETRY_AFTER_MS) return row.attempts + 1;
  return 0;
}

/** Runs the backup if one is due. Returns null when there is nothing to do. */
export async function runDueBackup(now = new Date(), { createBackup = createBackupFile } = {}) {
  if (running || paused) return null;
  const attempt = dueAttempt(readRow(), now);
  if (!attempt) return null;
  running = runBackup(now, attempt, createBackup);
  try {
    return await running;
  } finally {
    running = null;
  }
}

/** Runs fn (a restore) with no scheduled backup in progress, so a copy never mixes old and new data. */
export async function withScheduledBackupsPaused(fn) {
  paused += 1;
  try {
    await running?.catch(() => {});
    return await fn();
  } finally {
    paused -= 1;
  }
}

/** Reports a run cut off by a restart, then checks the schedule now and every minute. */
export function startBackupScheduler() {
  const row = readRow();
  const finished = [row.last_success_at, row.last_error_at].filter(Boolean).sort().at(-1) || '';
  if (row.last_started_at && row.last_started_at > finished) {
    // Not retried: if the backup itself takes the process down, retrying would loop.
    db.prepare("UPDATE backup_schedule SET attempts = ? WHERE id = 'default'").run(MAX_ATTEMPTS);
    recordFailure('Frontdoor was stopped while the backup was running', 'interrupted');
  }
  const check = () => runDueBackup().catch((error) => console.error('Backup schedule check failed:', error.message));
  void check();
  const timer = setInterval(check, CHECK_INTERVAL_MS);
  timer.unref?.();
  return timer;
}
