import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'release-check-test-secret-0123456789abcdef';

const { default: db } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');
const {
  currentVersion,
  getUpdateNotice,
  isNewerVersion,
  isReleaseCheckActive,
  parseVersion,
  resetReleaseCheckForTests,
} = await import('../server/services/releaseCheck.js');

const realFetch = globalThis.fetch;
let server;
let baseUrl;

const tokenFor = (userId) => jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '5m', issuer: 'frontdoor' });
const call = (path, userId) => realFetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${tokenFor(userId)}` } });
const nextPatch = () => {
  const [major, minor, patch] = currentVersion().split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
};
const githubAnswer = (body, status = 200) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetchImpl, calls };
};

before(async () => {
  const insert = db.prepare('INSERT INTO users (id, email, display_name, microsoft_id, role, is_active) VALUES (?, ?, ?, ?, ?, 1)');
  insert.run('r-owner', 'owner@contoso.com', 'Owner', null, 'owner');
  insert.run('r-admin', 'admin@contoso.com', 'Admin', null, 'admin');
  insert.run('r-viewer', 'viewer@contoso.com', 'Viewer', null, 'admin_readonly');
  insert.run('r-user', 'user1@contoso.com', 'User', null, 'user');
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  resetReleaseCheckForTests();
  process.env.BUILD_CHANNEL = 'release';
  delete process.env.RELEASE_CHECK;
});

test('parseVersion accepts plain X.Y.Z with an optional v only', () => {
  assert.equal(parseVersion('v1.7.2'), '1.7.2');
  assert.equal(parseVersion(' 1.10.0 '), '1.10.0');
  assert.equal(parseVersion('v1.8.0-rc.1'), null);
  assert.equal(parseVersion('latest'), null);
  assert.equal(parseVersion(null), null);
});

test('isNewerVersion compares numerically', () => {
  assert.equal(isNewerVersion('1.7.10', '1.7.9'), true);
  assert.equal(isNewerVersion('2.0.0', '1.99.99'), true);
  assert.equal(isNewerVersion('1.7.2', '1.7.2'), false);
  assert.equal(isNewerVersion('1.7.1', '1.7.2'), false);
  assert.equal(isNewerVersion('garbage', '1.7.2'), false);
});

test('the check runs only on release builds and can be turned off', () => {
  assert.equal(isReleaseCheckActive(), true);
  process.env.RELEASE_CHECK = 'off';
  assert.equal(isReleaseCheckActive(), false);
  delete process.env.RELEASE_CHECK;
  delete process.env.BUILD_CHANNEL;
  assert.equal(isReleaseCheckActive(), false);
});

test('a newer release becomes a notice, fetched without credentials', async () => {
  const version = nextPatch();
  const { fetchImpl, calls } = githubAnswer({ tag_name: `v${version}`, html_url: `https://github.com/BuildBandits/frontdoor-oss/releases/tag/v${version}` });
  const notice = await getUpdateNotice(new Date(), fetchImpl);
  assert.deepEqual(notice, { version, url: `https://github.com/BuildBandits/frontdoor-oss/releases/tag/v${version}`, currentVersion: currentVersion() });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.Authorization, undefined);
});

test('the same or an older release gives no notice', async () => {
  const { fetchImpl } = githubAnswer({ tag_name: `v${currentVersion()}`, html_url: 'https://github.com/BuildBandits/frontdoor-oss/releases/latest' });
  assert.equal(await getUpdateNotice(new Date(), fetchImpl), null);
});

test('a release URL outside github.com is rejected', async () => {
  const { fetchImpl } = githubAnswer({ tag_name: `v${nextPatch()}`, html_url: 'https://example.com/evil' });
  assert.equal(await getUpdateNotice(new Date(), fetchImpl), null);
});

test('an answer is reused for a day, an error is retried after an hour', async () => {
  const now = new Date('2026-12-18T10:00:00Z');
  const ok = githubAnswer({ tag_name: `v${nextPatch()}`, html_url: 'https://github.com/BuildBandits/frontdoor-oss/releases/latest' });
  await getUpdateNotice(now, ok.fetchImpl);
  await getUpdateNotice(new Date(now.getTime() + 23 * 3600_000), ok.fetchImpl);
  assert.equal(ok.calls.length, 1);
  await getUpdateNotice(new Date(now.getTime() + 25 * 3600_000), ok.fetchImpl);
  assert.equal(ok.calls.length, 2);
  await new Promise((resolve) => setImmediate(resolve)); // let the background refresh settle

  resetReleaseCheckForTests();
  const failing = githubAnswer({ message: 'rate limited' }, 403);
  assert.equal(await getUpdateNotice(now, failing.fetchImpl), null);
  await getUpdateNotice(new Date(now.getTime() + 30 * 60_000), failing.fetchImpl);
  assert.equal(failing.calls.length, 1);
  await getUpdateNotice(new Date(now.getTime() + 61 * 60_000), failing.fetchImpl);
  assert.equal(failing.calls.length, 2);
});

test('no request is made when the check is off', async () => {
  delete process.env.BUILD_CHANNEL;
  const { fetchImpl, calls } = githubAnswer({});
  assert.equal(await getUpdateNotice(new Date(), fetchImpl), null);
  assert.equal(calls.length, 0);
});

test('only owners and admins can read the notice', async () => {
  delete process.env.BUILD_CHANNEL;
  for (const userId of ['r-owner', 'r-admin']) {
    const response = await call('/api/release-check', userId);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { update: null });
  }
  for (const userId of ['r-viewer', 'r-user']) {
    assert.equal((await call('/api/release-check', userId)).status, 403);
  }
});
