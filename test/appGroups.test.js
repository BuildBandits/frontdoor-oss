// Changing the groups of one app (#229).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'app-groups-test-secret-0123456789abc';

const { default: db } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');

let server;
let baseUrl;
const groupsOf = () => db.prepare("SELECT group_id FROM app_permissions WHERE app_id = 'a-1' ORDER BY group_id").pluck().all();
const post = async (body, userId = 'owner') => {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '5m', issuer: 'frontdoor' });
  const res = await fetch(`${baseUrl}/api/apps/a-1/groups`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  db.exec(`
    INSERT INTO users (id, email, display_name, role, is_active) VALUES ('owner', 'owner@contoso.com', 'Owner', 'owner', 1), ('viewer', 'viewer@contoso.com', 'Viewer', 'admin_readonly', 1);
    INSERT INTO user_groups (id, name) VALUES ('g-1', 'One'), ('g-2', 'Two'), ('g-3', 'Three');
    INSERT INTO apps (id, name, slug, target_url, mode) VALUES ('a-1', 'App', 'app-1', 'https://app.example.com', 'redirect-plain');
  `);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  db.exec("DELETE FROM app_permissions WHERE app_id = 'a-1'; DELETE FROM rbac_audit_logs; INSERT INTO app_permissions (app_id, group_id) VALUES ('a-1', 'g-1'), ('a-1', 'g-2')");
});

test('adding and removing groups leaves the other assignments alone', async () => {
  // The page only knew about g-1; g-2 was assigned elsewhere meanwhile.
  const res = await post({ addGroupIds: ['g-3'], removeGroupIds: ['g-1'] });
  assert.deepEqual(res, { status: 200, body: { added: 1, removed: 1 } });
  assert.deepEqual(groupsOf(), ['g-2', 'g-3']);

  const details = JSON.parse(db.prepare('SELECT details FROM rbac_audit_logs').get().details);
  assert.deepEqual(details.groupIds, ['g-2', 'g-3']);
  assert.deepEqual(details.addedGroupIds, ['g-3']);
  assert.deepEqual(details.removedGroupIds, ['g-1']);
  assert.equal(details.refs.groups['g-1'], 'One');
});

test('removing a group that no longer exists or is not assigned is not an error', async () => {
  assert.deepEqual(await post({ removeGroupIds: ['gone', 'g-3'] }), { status: 200, body: { added: 0, removed: 0 } });
  assert.deepEqual(groupsOf(), ['g-1', 'g-2']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM rbac_audit_logs').get().n, 0);
});

test('groupIds still replaces the whole set', async () => {
  assert.deepEqual(await post({ groupIds: ['g-3', 'g-1'] }), { status: 200, body: { added: 1, removed: 1 } });
  assert.deepEqual(groupsOf(), ['g-1', 'g-3']);
  assert.deepEqual((await post({ groupIds: [] })).body, { added: 0, removed: 2 });
});

test('invalid requests change nothing', async () => {
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ groupIds: 'g-3' })).status, 400);
  assert.equal((await post({ addGroupIds: 'g-3' })).status, 400);
  assert.equal((await post({ addGroupIds: ['gone'], removeGroupIds: ['g-1'] })).status, 400);
  assert.equal((await post({ removeGroupIds: ['g-1'] }, 'viewer')).status, 403);
  assert.deepEqual(groupsOf(), ['g-1', 'g-2']);
});
