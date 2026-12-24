// RDP apps: signed .rdp files for programs published on a Windows server (#234).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { createCertificate } from './helpers/rdpCertificate.js';

process.env.JWT_SECRET = 'rdp-apps-test-secret-0123456789abc';
process.env.ADMIN_API_KEY = 'rdp-apps-test-key-0123456789abcdef';

const { default: db } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');
const { checkRdpSigning } = await import('../server/services/rdpSigning.js');
const { countUnreadNotifications, listNotifications } = await import('../server/services/notifications.js');
const { parseRdpSettings } = await import('../shared/rdpApp.js');

const signer = createCertificate();
const issuer = createCertificate({ name: 'Contoso Test CA', serial: 8 });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontdoor-rdp-'));
const certPath = path.join(dir, 'rdp.crt');
const keyPath = path.join(dir, 'rdp.key');
const useCertificate = ({ cert, key }, chain = '') => {
  // The chain first: the signer is found by its key, not by its position.
  fs.writeFileSync(certPath, chain + cert);
  fs.writeFileSync(keyPath, key);
};

let server;
let baseUrl;
const RDP_APP = { name: 'Accounting', slug: 'accounting', mode: 'rdp', rdp_server: 'RDS01.contoso.com', rdp_program: '||ExampleApp', groupIds: ['g-1'] };
const call = async (method, url, { body, userId = 'owner', headers = {} } = {}) => {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '5m', issuer: 'frontdoor' });
  return fetch(`${baseUrl}/api${url}`, {
    method, redirect: 'manual', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body),
  });
};
const createRdpApp = async (extra = {}) => {
  const res = await call('POST', '/apps', { body: { ...RDP_APP, ...extra } });
  return { status: res.status, body: await res.json() };
};
const openNotifications = (userId = 'owner') => listNotifications(userId).map(({ type, severity, payload }) => ({ type, severity, payload }));

before(async () => {
  db.exec(`
    INSERT INTO users (id, email, display_name, role, is_active) VALUES
      ('owner', 'owner@contoso.com', 'Owner', 'owner', 1), ('admin', 'admin@contoso.com', 'Admin', 'admin', 1),
      ('member', 'member@contoso.com', 'Member', 'user', 1), ('other', 'other@contoso.com', 'Other', 'user', 1);
    INSERT INTO user_groups (id, name) VALUES ('g-1', 'One');
    INSERT INTO user_group_members (user_id, group_id) VALUES ('member', 'g-1');
  `);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  db.exec('DELETE FROM app_permissions; DELETE FROM access_logs; DELETE FROM apps; DELETE FROM notifications; DELETE FROM rbac_audit_logs');
  process.env.RDP_SIGNING_CERT = certPath;
  process.env.RDP_SIGNING_KEY = keyPath;
  useCertificate(signer);
});

test('a member downloads a signed file with only what the app asks for', async () => {
  useCertificate(signer, issuer.cert);
  assert.equal((await createRdpApp({ name: 'Accounting\r\nredirectdrives:i:1' })).status, 201);

  const res = await call('GET', '/apps/accounting/rdp', { userId: 'member' });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/x-rdp/);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="accounting.rdp"');
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const file = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...file.subarray(0, 2)], [0xff, 0xfe]);
  const lines = file.toString('utf16le').slice(1).split('\r\n');
  for (const line of [
    'full address:s:rds01.contoso.com', 'alternate full address:s:rds01.contoso.com', 'remoteapplicationprogram:s:||ExampleApp',
    'remoteapplicationname:s:Accounting redirectdrives:i:1', 'redirectclipboard:i:1', 'redirectdrives:i:0', 'drivestoredirect:s:',
    'redirectprinters:i:0', 'redirectsmartcards:i:0', 'redirectcomports:i:0', 'redirectwebauthn:i:0',
  ]) assert.ok(lines.includes(line), line);
  assert.ok(!lines.includes('redirectdrives:i:1'));

  // Rebuild the signed text from the file alone, as Windows does.
  const scope = lines.find((line) => line.startsWith('signscope:s:'));
  // The list rdpsign.exe writes for these same settings: one left out makes Windows refuse the file.
  assert.equal(scope, 'signscope:s:Full Address,Alternate Full Address,PromptCredentialOnce,Alternate Shell,RemoteApplicationProgram,RemoteApplicationMode,RemoteApplicationName,RedirectDrives,RedirectPrinters,RedirectCOMPorts,RedirectSmartCards,RedirectPOSDevices,RedirectClipboard,DevicesToRedirect,DrivesToRedirect,RedirectWebAuthn');
  const covered = scope.slice('signscope:s:'.length).split(',').map((name) => lines.find((line) => line.toLowerCase().startsWith(`${name.toLowerCase()}:`)));
  const message = Buffer.from([...covered, scope, '\0'].join('\r\n'), 'utf16le');
  const blob = Buffer.from(lines.find((line) => line.startsWith('signature:s:')).slice('signature:s:'.length), 'base64');
  assert.deepEqual([blob.readUInt32LE(0), blob.readUInt32LE(4), blob.readUInt32LE(8)], [0x00010001, 1, blob.length - 12]);
  assert.ok(blob.includes(signer.raw) && blob.includes(issuer.raw));
  assert.ok(verify('sha256', message, signer.publicKey, blob.subarray(-256)));
  assert.ok(covered.some((line) => line.startsWith('full address')) && covered.some((line) => line.startsWith('redirectdrives')));

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM access_logs WHERE user_id = 'member'").get().n, 1);
});

test('clipboard and drives follow the app settings', async () => {
  const { body } = await createRdpApp();
  await call('PUT', `/apps/${body.app.id}`, { body: { rdp_clipboard: false, rdp_drives: true } });
  const text = Buffer.from(await (await call('GET', '/apps/accounting/rdp', { userId: 'member' })).arrayBuffer()).toString('utf16le');
  for (const line of ['redirectclipboard:i:0', 'redirectdrives:i:1', 'drivestoredirect:s:*', 'full address:s:rds01.contoso.com']) {
    assert.ok(text.includes(`${line}\r\n`), line);
  }
  const details = JSON.parse(db.prepare("SELECT details FROM rbac_audit_logs WHERE action = 'update'").get().details);
  assert.deepEqual(details.changes, [{ field: 'rdp_clipboard', from: 1, to: 0 }, { field: 'rdp_drives', from: 0, to: 1 }]);
});

test('only users with a group of the app get the file', async () => {
  await createRdpApp();
  assert.equal((await call('GET', '/apps/accounting/rdp', { userId: 'other' })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/apps/accounting/rdp`)).status, 401);
  assert.equal((await call('GET', '/apps/missing/rdp', { userId: 'member' })).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM access_logs').get().n, 0);

  const { apps } = await (await call('GET', '/apps', { userId: 'member' })).json();
  assert.equal(apps[0].url, '/api/apps/accounting/rdp');
  assert.equal(apps[0].rdp_server, undefined);
  assert.equal((await call('GET', '/apps/accounting/sso-redirect', { userId: 'member' })).headers.get('location'), '/api/apps/accounting/rdp');

  db.exec('UPDATE apps SET is_active = 0');
  assert.equal((await call('GET', '/apps/accounting/rdp', { userId: 'member' })).status, 404);
});

test('settings that could add lines to the file are refused', () => {
  const valid = { rdp_server: 'rds01.contoso.com:3390', rdp_program: 'Example App (2)' };
  assert.deepEqual(parseRdpSettings(valid).settings, { ...valid, rdp_clipboard: 1, rdp_drives: 0 });
  for (const rdp_server of ['', 'rds01 contoso', 'rds01\r\nredirectdrives:i:1', 'https://rds01', 'rds01:', undefined, 5]) {
    assert.equal(parseRdpSettings({ ...valid, rdp_server }).code, 'rdp_server_invalid', String(rdp_server));
  }
  for (const rdp_program of ['', 'App\nredirectdrives:i:1', 'App\u2028x', 'App\0', 'a'.repeat(129), undefined]) {
    assert.equal(parseRdpSettings({ ...valid, rdp_program }).code, 'rdp_program_invalid', String(rdp_program));
  }
});

test('changing mode needs the settings of the new mode', async () => {
  const { body } = await createRdpApp();
  assert.equal(body.app.target_url, '');
  assert.equal((await call('PUT', `/apps/${body.app.id}`, { body: { mode: 'redirect-plain' } })).status, 400);
  assert.equal((await call('PUT', `/apps/${body.app.id}`, { body: { mode: 'redirect-plain', target_url: 'https://app.example.com' } })).status, 200);
  assert.equal((await call('GET', '/apps/accounting/rdp', { userId: 'member' })).status, 404);
  assert.equal((await createRdpApp({ slug: 'second', rdp_server: '' })).body.code, 'rdp_server_invalid');
});

test('the bulk API leaves RDP apps alone', async () => {
  await createRdpApp();
  const res = await call('POST', '/apps/bulk', {
    headers: { 'x-api-key': process.env.ADMIN_API_KEY },
    body: { apps: [{ slug: 'accounting', name: 'Changed', target_url: 'https://app.example.com' }, { slug: 'new-rdp', name: 'New', target_url: 'https://app.example.com', mode: 'rdp' }] },
  });
  assert.deepEqual((await res.json()).results.map((result) => result.status), ['skipped', 'skipped']);
  assert.deepEqual(db.prepare('SELECT name, mode FROM apps').all(), [{ name: 'Accounting', mode: 'rdp' }]);
});

test('without a usable certificate nothing is served and owners are told once', async () => {
  await createRdpApp();
  fs.writeFileSync(keyPath, issuer.key);

  const res = await call('GET', '/apps/accounting/rdp', { userId: 'member' });
  assert.equal(res.status, 503);
  const body = await res.text();
  assert.equal(JSON.parse(body).code, 'rdp_signing_unavailable');
  assert.ok(!body.includes(dir));
  assert.deepEqual(openNotifications(), [{ type: 'rdp_signing_failed', severity: 'critical', payload: { reason: 'key_mismatch' } }]);
  assert.deepEqual(openNotifications('admin'), []);

  db.prepare("INSERT INTO notification_reads (notification_id, user_id) SELECT id, 'owner' FROM notifications").run();
  checkRdpSigning();
  assert.equal(countUnreadNotifications('owner'), 0);

  assert.equal((await createRdpApp({ slug: 'second' })).body.code, 'app_mode_disabled');
  assert.equal((await (await call('GET', '/apps/all')).json()).rdpAvailable, false);

  for (const [setup, reason] of [
    [() => fs.writeFileSync(keyPath, 'not a key'), 'key_unreadable'],
    [() => fs.writeFileSync(certPath, 'not a certificate'), 'certificate_unreadable'],
    [() => { delete process.env.RDP_SIGNING_KEY; }, 'not_configured'],
  ]) {
    setup();
    checkRdpSigning();
    assert.equal(openNotifications()[0].payload.reason, reason);
  }

  process.env.RDP_SIGNING_KEY = keyPath;
  useCertificate(signer);
  checkRdpSigning();
  assert.deepEqual(openNotifications(), []);
});

test('an installation without RDP apps gets no notification', () => {
  delete process.env.RDP_SIGNING_CERT;
  delete process.env.RDP_SIGNING_KEY;
  checkRdpSigning();
  assert.deepEqual(openNotifications(), []);
});

test('owners are told before the certificate expires, and it still signs afterwards', async () => {
  const now = Date.now();
  const notAfter = new Date(now + 40 * 24 * 3600 * 1000);
  useCertificate(createCertificate({ notAfter }));
  checkRdpSigning();
  assert.deepEqual(openNotifications(), []);
  checkRdpSigning(new Date(now + 15 * 24 * 3600 * 1000));
  assert.equal(openNotifications()[0].severity, 'warning');
  checkRdpSigning(new Date(now + 41 * 24 * 3600 * 1000));
  assert.deepEqual(openNotifications().map(({ type, severity }) => [type, severity]), [['rdp_certificate_expiring', 'critical']]);

  useCertificate(createCertificate({ notAfter: new Date(now - 24 * 3600 * 1000) }));
  await createRdpApp();
  assert.equal((await call('GET', '/apps/accounting/rdp', { userId: 'member' })).status, 200);
});
