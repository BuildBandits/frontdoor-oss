// Scheduled backups: due times, retention, failures and the owner-only API (#227).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'backup-scheduler-test-secret-0123456789';

const { default: db } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');
const { analyzeBackupFile, createBackupFile, restoreBackupFile } = await import('../server/services/backup.js');
const { getOpenNotification, raiseNotification } = await import('../server/services/notifications.js');
const {
  BACKUP_DIR, getBackupSchedule, getScheduleSlots, listScheduledBackups, runDueBackup, startBackupScheduler, updateBackupSchedule,
  withScheduledBackupsPaused,
} = await import('../server/services/backupScheduler.js');

const ROME = 'Europe/Rome';
const DAILY = { frequency: 'daily', weekday: 0, time: '02:00', copies: 2 };
const at = (iso) => new Date(iso);
const slots = (settings, now, zone = 'UTC') => {
  const { previous, next } = getScheduleSlots(settings, at(now), zone);
  return [previous.toISOString(), next.toISOString()];
};
const names = async () => (await listScheduledBackups()).map((file) => file.name);
const readAttempts = () => db.prepare('SELECT attempts FROM backup_schedule').pluck().get();
const openFailure = () => getOpenNotification('backup_failed', 'scheduled');

let server;
let baseUrl;

function request(pathname, { userId = 'owner', body, ...options } = {}) {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '5m', issuer: 'frontdoor' });
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

before(async () => {
  for (const role of ['owner', 'admin', 'admin_readonly']) {
    db.prepare('INSERT INTO users (id, email, display_name, role, is_active) VALUES (?, ?, ?, ?, 1)').run(role, `${role}@contoso.com`, role, role);
  }
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  fs.rmSync(BACKUP_DIR, { recursive: true, force: true });
  db.exec("DELETE FROM backup_schedule; DELETE FROM notifications; DELETE FROM rbac_audit_logs");
});

test('daily and weekly times are found around now', () => {
  assert.equal(getScheduleSlots({ ...DAILY, frequency: 'off' }, new Date(), 'UTC'), null);
  assert.deepEqual(slots(DAILY, '2026-03-10T02:00:00Z'), ['2026-03-10T02:00:00.000Z', '2026-03-11T02:00:00.000Z']);
  assert.deepEqual(slots(DAILY, '2026-03-10T01:59:59Z'), ['2026-03-09T02:00:00.000Z', '2026-03-10T02:00:00.000Z']);
  // 2026-03-10 is a Tuesday.
  assert.deepEqual(slots({ ...DAILY, frequency: 'weekly', weekday: 1 }, '2026-03-10T12:00:00Z'), ['2026-03-09T02:00:00.000Z', '2026-03-16T02:00:00.000Z']);
  assert.deepEqual(slots({ ...DAILY, frequency: 'weekly', weekday: 2 }, '2026-03-10T01:00:00Z'), ['2026-03-03T02:00:00.000Z', '2026-03-10T02:00:00.000Z']);
});

test('the time follows the time zone when the clock changes', () => {
  const settings = { ...DAILY, time: '04:00' };
  assert.deepEqual(slots(settings, '2026-03-28T12:00:00Z', ROME), ['2026-03-28T03:00:00.000Z', '2026-03-29T02:00:00.000Z']);
  assert.deepEqual(slots(settings, '2026-10-24T12:00:00Z', ROME), ['2026-10-24T02:00:00.000Z', '2026-10-25T03:00:00.000Z']);
  // 02:30 does not exist on 2026-03-29 in Rome: one run, within the hour.
  const [previous, next] = slots({ ...DAILY, time: '02:30' }, '2026-03-29T12:00:00Z', ROME);
  assert.match(previous, /^2026-03-29T0[01]:30/);
  assert.equal(next, '2026-03-30T00:30:00.000Z');
});

test('a backup runs once per scheduled time, also when the time was missed', async () => {
  assert.equal(await runDueBackup(at('2026-03-10T12:00:00Z')), null, 'off by default');
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  assert.equal(await runDueBackup(at('2026-03-10T12:01:00Z')), null, 'a time already past when saving is not a missed run');

  assert.equal(await runDueBackup(at('2026-03-11T09:00:00Z')), true, 'missed at 02:00, run later');
  assert.equal(await runDueBackup(at('2026-03-11T09:01:00Z')), null);
  assert.deepEqual(await names(), ['frontdoor-auto-2026-03-11T09-00-00Z.tar.gz']);

  const report = await analyzeBackupFile(path.join(BACKUP_DIR, (await names())[0]));
  assert.ok(report.tables.some((table) => table.name === 'users' && table.rows >= 2));
  assert.deepEqual(report.tablesNotInArchive, []);
  assert.equal((await getBackupSchedule(at('2026-03-11T09:02:00Z'))).nextRunAt, '2026-03-12T02:00:00.000Z');
});

test('a run in progress is not started twice', async () => {
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  const [first, second] = await Promise.all([runDueBackup(at('2026-03-11T02:00:00Z')), runDueBackup(at('2026-03-12T02:00:00Z'))]);
  assert.deepEqual([first, second], [true, null]);
});

test('only old scheduled copies are removed', async () => {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const kept = ['frontdoor-backup-2020-01-01T00-00-00.tar.gz', 'notes.txt'];
  for (const name of kept) fs.writeFileSync(path.join(BACKUP_DIR, name), 'mine');
  fs.writeFileSync(path.join(BACKUP_DIR, 'frontdoor-auto-2020-01-01T00-00-00Z.tar.gz.partial'), 'cut off');
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  for (const day of ['11', '12', '13']) assert.equal(await runDueBackup(at(`2026-03-${day}T02:00:00Z`)), true);

  assert.deepEqual(await names(), ['frontdoor-auto-2026-03-13T02-00-00Z.tar.gz', 'frontdoor-auto-2026-03-12T02-00-00Z.tar.gz']);
  assert.deepEqual(fs.readdirSync(BACKUP_DIR).filter((name) => !name.startsWith('frontdoor-auto-')).sort(), kept);
  assert.equal(fs.readdirSync(BACKUP_DIR).some((name) => name.endsWith('.partial')), false);
});

test('a failure keeps the copies, notifies, and is cleared by the next success', async () => {
  updateBackupSchedule({ ...DAILY, copies: 1 }, 'owner', at('2026-03-10T12:00:00Z'));
  await runDueBackup(at('2026-03-11T02:00:00Z'));
  const copies = await names();

  // A folder in place of the partial file makes the write fail.
  const blocker = path.join(BACKUP_DIR, 'frontdoor-auto-2026-03-12T02-00-00Z.tar.gz');
  fs.mkdirSync(path.join(blocker, 'x'), { recursive: true });
  assert.equal(await runDueBackup(at('2026-03-12T02:00:00Z')), false);
  assert.deepEqual(await names(), copies);
  assert.ok(openFailure().payload.message);
  const failed = await getBackupSchedule();
  assert.ok(failed.lastError);
  assert.equal(failed.lastSuccessAt, '2026-03-11T02:00:00.000Z');

  fs.rmSync(blocker, { recursive: true });
  assert.equal(await runDueBackup(at('2026-03-13T02:00:00Z')), true);
  assert.equal(openFailure(), null);
  assert.equal((await getBackupSchedule()).lastError, null);
});

test('a failed run is tried again every hour, up to three times', async () => {
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  const createBackup = async () => { throw new Error('disk full'); };
  const run = (time, options) => runDueBackup(at(`2026-03-${time}:00Z`), options);
  assert.equal(await run('11T02:00', { createBackup }), false);
  assert.equal(await run('11T02:59', { createBackup }), null);
  assert.equal(await run('11T03:00', { createBackup }), false);
  assert.equal(await run('11T04:00', { createBackup }), false);
  assert.equal(await run('11T05:00', { createBackup }), null);
  assert.equal(await run('12T02:00', { createBackup }), false, 'the next scheduled time starts over');
  assert.equal(await run('12T03:00'), true);
  assert.equal(await run('12T04:00'), null);
  assert.equal(openFailure(), null);
});

test('a copy that cannot be read back, or misses rows, does not replace the others', async () => {
  updateBackupSchedule({ ...DAILY, copies: 1 }, 'owner', at('2026-03-10T12:00:00Z'));
  await runDueBackup(at('2026-03-11T02:00:00Z'));
  const copies = await names();
  const damaged = async (options) => {
    const result = await createBackupFile(options);
    fs.truncateSync(options.outputPath, Math.floor(fs.statSync(options.outputPath).size / 2));
    return result;
  };
  const incomplete = async (options) => {
    const { manifest } = await createBackupFile(options);
    return { manifest: { ...manifest, tables: manifest.tables.map((table) => ({ ...table, rows: table.rows + 1 })) } };
  };
  assert.equal(await runDueBackup(at('2026-03-12T02:00:00Z'), { createBackup: damaged }), false);
  assert.equal(await runDueBackup(at('2026-03-13T02:00:00Z'), { createBackup: incomplete }), false);
  assert.match(openFailure().payload.message, /all the exported rows/);
  assert.deepEqual(await names(), copies);
  assert.deepEqual(fs.readdirSync(BACKUP_DIR), copies);
});

test('backups go on after a wrong clock is corrected, and the new copy is kept', async () => {
  updateBackupSchedule({ ...DAILY, copies: 1 }, 'owner', at('2026-03-10T12:00:00Z'));
  assert.equal(await runDueBackup(at('2099-01-01T02:00:00Z')), true);
  assert.equal(await runDueBackup(at('2026-03-11T02:00:00Z')), true);
  assert.deepEqual(await names(), ['frontdoor-auto-2026-03-11T02-00-00Z.tar.gz']);
  assert.equal(await runDueBackup(at('2026-03-11T02:01:00Z')), null);
});

test('old copies that cannot be removed raise a notification until a cleanup works', async (t) => {
  const openCleanup = () => getOpenNotification('backup_cleanup_failed', 'scheduled');
  updateBackupSchedule({ ...DAILY, copies: 1 }, 'owner', at('2026-03-10T12:00:00Z'));
  await runDueBackup(at('2026-03-11T02:00:00Z'));
  const remove = fsp.rm;
  const blocked = t.mock.method(fsp, 'rm', async (target, options) => {
    if (String(target).endsWith('2026-03-11T02-00-00Z.tar.gz')) throw Object.assign(new Error(`EACCES: ${target}`), { code: 'EACCES' });
    return remove(target, options);
  });
  assert.equal(await runDueBackup(at('2026-03-12T02:00:00Z')), true);
  assert.match(openCleanup().payload.message, /EACCES/);
  assert.equal(openFailure(), null);
  assert.equal((await names()).length, 2);

  blocked.mock.restore();
  assert.equal(await runDueBackup(at('2026-03-13T02:00:00Z')), true);
  assert.equal(openCleanup(), null);
  assert.deepEqual(await names(), ['frontdoor-auto-2026-03-13T02-00-00Z.tar.gz']);
});

test('no backup starts during a restore', async () => {
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  await withScheduledBackupsPaused(async () => {
    assert.equal(await runDueBackup(at('2026-03-11T02:00:00Z')), null);
  });
  assert.equal(await runDueBackup(at('2026-03-11T02:01:00Z')), true);
});

test('a run cut off by a restart is reported at startup', () => {
  clearInterval(startBackupScheduler());
  assert.equal(openFailure(), null);
  updateBackupSchedule(DAILY, 'owner');
  db.prepare("UPDATE backup_schedule SET last_started_at = '2026-03-11T02:00:00.000Z', last_success_at = '2026-03-10T02:00:00.000Z'").run();
  clearInterval(startBackupScheduler());
  assert.match(openFailure().payload.message, /stopped while the backup was running/);
  assert.equal(readAttempts(), 3, 'not retried before the next scheduled time');
});

test('restoring a backup leaves the schedule alone', async () => {
  const file = path.join(os.tmpdir(), `frontdoor-schedule-test-${process.pid}.tar.gz`);
  try {
    await createBackupFile({ outputPath: file });
    updateBackupSchedule({ ...DAILY, copies: 5 }, 'owner');
    const result = await restoreBackupFile(file);
    assert.deepEqual(result.tablesNotInArchive, []);
    assert.deepEqual((await getBackupSchedule()).settings, { ...DAILY, copies: 5 });
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('the API is for owners only, validates settings and logs changes', async () => {
  const put = (body, userId) => request('/api/backups/schedule', { method: 'PUT', body, userId });
  assert.equal((await request('/api/backups/schedule', { userId: 'admin' })).status, 403);
  assert.equal((await put(DAILY, 'admin')).status, 403);
  for (const wrong of [{ frequency: 'hourly' }, { weekday: 7 }, { time: '24:00' }, { time: 2 }, { copies: 0 }, { copies: 91 }, { copies: '3' }]) {
    assert.equal((await put({ ...DAILY, ...wrong })).status, 400, JSON.stringify(wrong));
  }
  const res = await put(DAILY);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).settings, DAILY);
  const audit = db.prepare("SELECT details FROM rbac_audit_logs WHERE target_id = 'backup-schedule'").all();
  assert.equal(audit.length, 1);
  assert.deepEqual(JSON.parse(audit[0].details).changes.map((change) => change.field), ['frequency', 'copies']);
});

test('backup notifications are only for owners', async () => {
  const backupIds = ['backup_failed', 'backup_cleanup_failed'].map((type) => raiseNotification({ type, subjectKey: 'scheduled', payload: { message: 'x' } }));
  raiseNotification({ type: 'entra_sync_failed', subjectKey: 'force-sync' });
  const list = async (userId) => (await request('/api/notifications?include_resolved=1', { userId })).json();
  const post = (pathname, userId) => request(`/api/notifications/${pathname}`, { method: 'POST', body: { ids: backupIds }, userId });

  for (const userId of ['admin', 'admin_readonly']) {
    const seen = await list(userId);
    assert.deepEqual(seen.notifications.map((item) => item.type), ['entra_sync_failed'], userId);
    assert.equal(seen.unreadCount, 1, userId);
    assert.equal((await (await post('read', userId)).json()).marked, 0, userId);
  }
  assert.equal((await post(`${backupIds[0]}/resolve`, 'admin')).status, 404);
  assert.ok(openFailure());

  const seen = await list('owner');
  assert.equal(seen.notifications.length, 3);
  assert.equal(seen.unreadCount, 3);
  assert.equal((await post(`${backupIds[0]}/resolve`, 'owner')).status, 200);
  assert.equal(openFailure(), null);
  assert.deepEqual((await list('admin')).notifications.map((item) => item.type), ['entra_sync_failed'], 'also once resolved');
});

test('only stored copies can be downloaded, by owners', async () => {
  updateBackupSchedule(DAILY, 'owner', at('2026-03-10T12:00:00Z'));
  await runDueBackup(at('2026-03-11T02:00:00Z'));
  fs.writeFileSync(path.join(BACKUP_DIR, 'notes.txt'), 'private');
  const [name] = await names();

  const res = await request(`/api/backups/scheduled/${name}`);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), fs.readFileSync(path.join(BACKUP_DIR, name)));
  assert.equal((await request(`/api/backups/scheduled/${name}`, { userId: 'admin' })).status, 403);
  for (const other of ['notes.txt', '..%2Ffrontdoor.db', 'frontdoor-auto-2020-01-01T00-00-00Z.tar.gz']) {
    assert.equal((await request(`/api/backups/scheduled/${other}`)).status, 404, other);
  }
});
