// Group deletion: impact preview and the full snapshot kept in the audit log (#228).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'group-deletion-test-secret-0123456789';

const { default: db } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');
const { getOpenNotification, raiseNotification } = await import('../server/services/notifications.js');
const { describeAuditLog } = await import('../src/utils/auditFormatters.js');
const { getUiStrings, loadLanguage } = await import('../src/i18n/index.js');
await loadLanguage('en');

let server;
let baseUrl;
const run = (sql, ...params) => db.prepare(sql).run(...params);
const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

function request(pathname, { userId = 'owner', body, ...options } = {}) {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '5m', issuer: 'frontdoor' });
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const impactOf = async (groupIds) => {
  const res = await request('/api/groups/delete-impact', { method: 'POST', body: { groupIds } });
  assert.equal(res.status, 200);
  return res.json();
};
const names = (items) => items.map((item) => item.name);
const deleteRows = () => db.prepare("SELECT target_id, details FROM rbac_audit_logs WHERE action = 'delete' AND target_type = 'group' ORDER BY id").all()
  .map((row) => ({ targetId: row.target_id, details: JSON.parse(row.details) }));

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  for (const table of ['notifications', 'entra_user_group_memberships', 'rbac_audit_logs', 'user_group_members', 'app_permissions', 'group_group_memberships', 'group_entra_group_memberships', 'entra_group_cache', 'apps']) {
    run(`DELETE FROM ${table}`);
  }
  run("DELETE FROM user_groups WHERE id LIKE 'g-%'");
  run('DELETE FROM users');
  for (const [id, name, role] of [['owner', 'Owner', 'owner'], ['viewer', 'Viewer', 'admin_readonly'], ['u-1', 'Alice', 'user'], ['u-2', 'Bob', 'user']]) {
    run('INSERT INTO users (id, email, display_name, role, is_active) VALUES (?, ?, ?, ?, 1)', id, `${id}@contoso.com`, name, role);
  }
  run("INSERT INTO user_groups (id, name, description) VALUES ('g-a', 'Alpha', 'Alpha team'), ('g-b', 'Beta', ''), ('g-parent', 'Parent', ''), ('g-child', 'Child', '')");
  run("INSERT INTO entra_group_cache (entra_group_id, display_name) VALUES ('entra-1', 'Entra One')");
  for (const id of ['app-1', 'app-2', 'app-3']) {
    run("INSERT INTO apps (id, name, slug, target_url, mode) VALUES (?, ?, ?, 'https://app.example.com', 'redirect-plain')", id, id, id);
  }
  // app-1 only in Alpha, app-2 in Alpha and Beta, app-3 also in a group that stays.
  run("INSERT INTO app_permissions (app_id, group_id) VALUES ('app-1', 'g-a'), ('app-2', 'g-a'), ('app-2', 'g-b'), ('app-3', 'g-a'), ('app-3', 'g-parent')");
  run("INSERT INTO user_group_members (user_id, group_id) VALUES ('u-1', 'g-a'), ('u-2', 'g-a'), ('u-1', 'g-b')");
  run("INSERT INTO group_group_memberships (parent_group_id, child_group_id) VALUES ('g-parent', 'g-a'), ('g-a', 'g-child'), ('g-a', 'g-b')");
  run("INSERT INTO group_entra_group_memberships (parent_group_id, entra_group_id) VALUES ('g-a', 'entra-1')");
});

test('the impact of one group lists its content and the apps left with no group', async () => {
  const impact = await impactOf(['g-a']);
  assert.deepEqual(names(impact.members), ['Alice', 'Bob']);
  assert.deepEqual(names(impact.childGroups), ['Beta', 'Child']);
  assert.deepEqual(names(impact.entraGroups), ['Entra One']);
  assert.deepEqual(names(impact.parentGroups), ['Parent']);
  assert.deepEqual(names(impact.apps), ['app-1', 'app-2', 'app-3']);
  assert.deepEqual(names(impact.orphanedApps), ['app-1']);
  assert.equal(count('rbac_audit_logs'), 0);
});

test('the impact of several groups is computed over the whole selection', async () => {
  const impact = await impactOf(['g-a', 'g-b']);
  assert.deepEqual(names(impact.members), ['Alice', 'Bob']);
  assert.deepEqual(names(impact.childGroups), ['Child'], 'groups being deleted are not listed as linked');
  assert.deepEqual(names(impact.orphanedApps), ['app-1', 'app-2']);
});

test('the impact endpoint validates its input and is refused to read-only admins', async () => {
  const post = (body, userId) => request('/api/groups/delete-impact', { method: 'POST', body, userId });
  assert.equal((await post({ groupIds: ['g-a'] }, 'viewer')).status, 403);
  assert.equal((await post({ groupIds: [] })).status, 400);
  assert.equal((await post({ groupIds: [{}] })).status, 400);
  assert.equal((await post({ groupIds: ['missing'] })).status, 404);
});

test('deleting a group stores everything needed to rebuild it', async () => {
  assert.equal((await request('/api/groups/g-a', { method: 'DELETE' })).status, 200);
  assert.equal(db.prepare("SELECT 1 FROM user_groups WHERE id = 'g-a'").get(), undefined);

  const [{ targetId, details }] = deleteRows();
  assert.equal(targetId, 'g-a');
  assert.equal(details.name, 'Alpha');
  assert.equal(details.description, 'Alpha team');
  assert.equal(details.source, 'local');
  assert.deepEqual(details.userIds, ['u-1', 'u-2']);
  assert.deepEqual(details.appIds, ['app-1', 'app-2', 'app-3']);
  assert.deepEqual(details.childGroupIds, ['g-b', 'g-child']);
  assert.deepEqual(details.entraGroupIds, ['entra-1']);
  assert.deepEqual(details.parentGroupIds, ['g-parent']);
  assert.equal(details.refs.users['u-1'], 'Alice');
  assert.equal(details.refs.apps['app-1'], 'app-1');
  assert.equal(details.refs.groups['g-parent'], 'Parent');
  assert.equal(details.refs.entraGroups['entra-1'], 'Entra One');

  const event = describeAuditLog({ action: 'delete', target_type: 'group', target_id: 'g-a', details }, { ui: getUiStrings('en') });
  assert.equal(event.facts.find((fact) => fact.key === 'parentGroupIds').value, 'Parent');
});

test('bulk delete keeps the links between groups deleted together', async () => {
  const res = await request('/api/groups/bulk-delete', { method: 'POST', body: { groupIds: ['g-a', 'g-b'] } });
  assert.equal(res.status, 200);
  const rows = Object.fromEntries(deleteRows().map((row) => [row.targetId, row.details]));
  assert.deepEqual(rows['g-a'].childGroupIds, ['g-b', 'g-child']);
  assert.deepEqual(rows['g-b'].parentGroupIds, ['g-a']);
  assert.equal(rows['g-b'].refs.groups['g-a'], 'Alpha');
  assert.equal(rows['g-a'].bulk, true);
});

test('deleting an imported group already deleted in Entra reports the groups that link it', async () => {
  run("INSERT INTO user_groups (id, name, source, entra_group_id, entra_deleted_at) VALUES ('g-e', 'Imported', 'entra', 'entra-1', datetime('now'))");
  run("INSERT INTO user_group_members (user_id, group_id) VALUES ('u-2', 'g-e')");
  run("INSERT INTO entra_user_group_memberships (user_id, entra_group_id) VALUES ('u-2', 'entra-1')");
  raiseNotification({ type: 'entra_group_deleted', subjectKey: 'g-e' });
  assert.deepEqual(names((await impactOf(['g-e'])).parentGroups), ['Alpha']);

  assert.equal((await request('/api/groups/g-e', { method: 'DELETE' })).status, 200);
  const [{ details }] = deleteRows();
  assert.equal(details.source, 'entra');
  assert.equal(details.entraGroupId, 'entra-1');
  assert.deepEqual(details.parentGroupIds, ['g-a']);
  assert.equal(count('entra_user_group_memberships'), 0);
  assert.equal(getOpenNotification('entra_group_deleted', 'g-e'), null);
});

test('an imported group still in Entra keeps the access of the groups that link it', async () => {
  run("INSERT INTO user_groups (id, name, source, entra_group_id) VALUES ('g-e', 'Imported', 'entra', 'entra-1')");
  run("INSERT INTO entra_user_group_memberships (user_id, entra_group_id) VALUES ('u-2', 'entra-1')");
  assert.deepEqual((await impactOf(['g-e'])).parentGroups, []);
  assert.equal((await request('/api/groups/g-e', { method: 'DELETE' })).status, 200);
  assert.equal(count('entra_user_group_memberships'), 1);
});

test('members without a display name are listed by address', async () => {
  run("UPDATE users SET display_name = '' WHERE id = 'u-1'");
  assert.ok(names((await impactOf(['g-b'])).members).includes('u-1@contoso.com'));
});

test('nothing is deleted when the snapshot cannot be written', async () => {
  db.exec("CREATE TEMP TRIGGER refuse_audit BEFORE INSERT ON main.rbac_audit_logs BEGIN SELECT RAISE(ABORT, 'refused'); END");
  try {
    const single = await request('/api/groups/g-a', { method: 'DELETE' });
    assert.equal(single.status, 500);
    assert.equal((await single.json()).code, 'failed_to_delete_groups');
    assert.equal((await request('/api/groups/bulk-delete', { method: 'POST', body: { groupIds: ['g-a', 'g-b'] } })).status, 500);
  } finally {
    db.exec('DROP TRIGGER refuse_audit');
  }
  assert.ok(db.prepare("SELECT 1 FROM user_groups WHERE id = 'g-a'").get());
  assert.equal(count('user_group_members'), 3);
  assert.equal(count('app_permissions'), 5);
});
