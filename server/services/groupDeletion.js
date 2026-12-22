import db, { logRbacAudit } from '../db.js';

// Deleting groups: what a deletion would affect, and the deletion itself, which
// first stores the full content of each group in the audit log so it can be rebuilt.

const byGroup = {
  members: db.prepare(`
    SELECT u.id, COALESCE(NULLIF(u.display_name, ''), u.email) AS name
    FROM user_group_members m JOIN users u ON u.id = m.user_id
    WHERE m.group_id = ? ORDER BY name, u.id
  `),
  apps: db.prepare(`
    SELECT a.id, a.name FROM app_permissions p JOIN apps a ON a.id = p.app_id
    WHERE p.group_id = ? ORDER BY a.name, a.id
  `),
  childGroups: db.prepare(`
    SELECT g.id, g.name FROM group_group_memberships m JOIN user_groups g ON g.id = m.child_group_id
    WHERE m.parent_group_id = ? ORDER BY g.name
  `),
  parentGroups: db.prepare(`
    SELECT g.id, g.name FROM group_group_memberships m JOIN user_groups g ON g.id = m.parent_group_id
    WHERE m.child_group_id = @id
    UNION
    -- Groups that link an imported group deleted in Entra: its members reach their apps
    -- through the memberships that deleteGroups drops.
    SELECT g.id, g.name FROM user_groups d
    JOIN group_entra_group_memberships m ON m.entra_group_id = d.entra_group_id
    JOIN user_groups g ON g.id = m.parent_group_id
    WHERE d.id = @id AND d.source = 'entra' AND d.entra_deleted_at IS NOT NULL
    ORDER BY 2
  `),
  entraGroups: db.prepare(`
    SELECT m.entra_group_id AS id, COALESCE(c.display_name, m.entra_group_id) AS name
    FROM group_entra_group_memberships m LEFT JOIN entra_group_cache c ON c.entra_group_id = m.entra_group_id
    WHERE m.parent_group_id = ? ORDER BY name
  `),
};

function readContent(groupId) {
  return Object.fromEntries(Object.entries(byGroup).map(([key, statement]) => [key, key === 'parentGroups' ? statement.all({ id: groupId }) : statement.all(groupId)]));
}

function mergeById(lists) {
  const items = new Map(lists.flat().map((item) => [item.id, item]));
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** What deleting these groups together would affect, including the apps left with no group. */
export function getDeletionImpact(groupIds) {
  const selected = new Set(groupIds);
  const contents = groupIds.map(readContent);
  const merged = (key) => mergeById(contents.map((content) => content[key]));
  const apps = merged('apps');
  const appGroups = db.prepare('SELECT group_id FROM app_permissions WHERE app_id = ?').pluck();
  return {
    members: merged('members'),
    childGroups: merged('childGroups').filter((group) => !selected.has(group.id)),
    parentGroups: merged('parentGroups').filter((group) => !selected.has(group.id)),
    entraGroups: merged('entraGroups'),
    apps,
    orphanedApps: apps.filter((app) => appGroups.all(app.id).every((groupId) => selected.has(groupId))),
  };
}

function auditSnapshot(group) {
  const content = readContent(group.id);
  const ids = (key) => content[key].map((item) => item.id);
  return {
    name: group.name,
    description: group.description || '',
    source: group.source || 'local',
    ...(group.entra_group_id ? { entraGroupId: group.entra_group_id } : {}),
    userIds: ids('members'),
    appIds: ids('apps'),
    childGroupIds: ids('childGroups'),
    entraGroupIds: ids('entraGroups'),
    parentGroupIds: ids('parentGroups'),
  };
}

/**
 * Deletes the given user_groups rows. Every snapshot is written before the first
 * delete, so links between groups deleted together are kept too, and a snapshot
 * that cannot be written rolls everything back.
 */
export const deleteGroups = db.transaction((groups, actorId, { bulk = false } = {}) => {
  for (const group of groups) {
    const logged = logRbacAudit(actorId, 'delete', 'group', group.id, { ...auditSnapshot(group), ...(bulk ? { bulk: true } : {}) });
    if (!logged) throw new Error('Group snapshot could not be written to the audit log');
  }
  for (const group of groups) {
    db.prepare('DELETE FROM user_group_members WHERE group_id = ?').run(group.id);
    db.prepare('DELETE FROM app_permissions WHERE group_id = ?').run(group.id);
    db.prepare('DELETE FROM group_group_memberships WHERE parent_group_id = ? OR child_group_id = ?').run(group.id, group.id);
    db.prepare('DELETE FROM group_entra_group_memberships WHERE parent_group_id = ?').run(group.id);
    // Deleting an imported group that Entra already deleted also drops the cached Entra
    // memberships kept while it was frozen, so linked local groups stop granting access.
    if (group.source === 'entra' && group.entra_group_id && group.entra_deleted_at) {
      db.prepare('DELETE FROM entra_user_group_memberships WHERE entra_group_id = ?').run(group.entra_group_id);
    }
    db.prepare('DELETE FROM user_groups WHERE id = ?').run(group.id);
  }
});
