import { useState, useEffect, useEffectEvent, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Plus, Users, ChevronDown, RefreshCw, ArrowRightLeft, Filter } from 'lucide-react';
import api from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useLatestRequest } from '../hooks/useLatestRequest';
import { useBrandingLanguage } from '../stores/brandingStore';
import PageNotice from '../components/PageNotice';
import TopToastNotice from '../components/TopToastNotice';
import ConfirmDialog from '../components/ConfirmDialog';
import { DEFAULT_GROUP_ID } from '../../shared/groups.js';
import CreateGroupModal from './groups/CreateGroupModal';
import EntraImportModal from './groups/EntraImportModal';
import AddMembersModal from './groups/AddMembersModal';
import AddLinkedGroupsModal from './groups/AddLinkedGroupsModal';
import AddAppsModal from './groups/AddAppsModal';
import GroupDetailPanel from './groups/GroupDetailPanel';
import ForceSyncProgress from './groups/ForceSyncProgress';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import ClearableSearchField from '../components/ClearableSearchField';
import DropdownSelect from '../components/DropdownSelect';
import GroupsTable from './groups/GroupsTable';
import DeleteImpact from './groups/DeleteImpact';
import { getUiStrings, resolveAppLanguage } from '../i18n';
import { apiErrorMessage } from '../utils/apiErrors';
import DocsHelpLink from '../components/DocsHelpLink';


export default function AdminGroups() {
  const { user } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [scrollTargetGroupId, setScrollTargetGroupId] = useState(null);
  const [groupDetail, setGroupDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const groupRowRefs = useRef(new Map());

  const [pageNotice, setPageNotice] = useState(null);
  const { dialog: confirmDialog, open: openConfirm, dialogProps: confirmDialogProps } = useConfirmDialog();
  const [groupSearch, setGroupSearch] = useState('');
  // Column filters of the groups table (source, members, apps, ...), held here for "select filtered".
  const [groupColumnFilters, setGroupColumnFilters] = useState([]);
  // Groups left after search, problem toggle and column filters, across pages.
  const [tableGroups, setTableGroups] = useState([]);

  const showToast = (message, type = 'success') => setPageNotice({ message, type });

  // Create group modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit group inline
  const [editingGroup, setEditingGroup] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // Add members modal
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [allUsers, setAllUsers] = useState([]);
  const [memberSearch, setMemberSearch] = useState('');

  // Add linked groups modal
  const [showAddGroups, setShowAddGroups] = useState(false);
  const [groupLinkSearch, setGroupLinkSearch] = useState('');
  const [selectedLinkedGroupIds, setSelectedLinkedGroupIds] = useState([]);
  const [selectedLinkedEntraGroupIds, setSelectedLinkedEntraGroupIds] = useState([]);

  // Add apps modal
  const [showAddApps, setShowAddApps] = useState(false);
  const [allApps, setAllApps] = useState([]);
  const [appSearch, setAppSearch] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [showOnlyProblemGroups, setShowOnlyProblemGroups] = useState(false);
  const [pageSize, setPageSize] = useState(25);

  // Entra import modal
  const [showEntraImport, setShowEntraImport] = useState(false);
  const [entraCandidates, setEntraCandidates] = useState([]);
  const [entraCandidatesLoading, setEntraCandidatesLoading] = useState(false);
  const [entraSearch, setEntraSearch] = useState('');
  const [selectedEntraGroups, setSelectedEntraGroups] = useState([]);
  const [importingEntra, setImportingEntra] = useState(false);
  const [forceSyncing, setForceSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [syncSummary, setSyncSummary] = useState(null);
  const syncRunRef = useRef({ done: true, postInFlight: false, runId: null, pollFailures: 0 });
  const brandingLanguage = useBrandingLanguage();
  const canEdit = user?.role !== 'admin_readonly';
  const language = resolveAppLanguage(user?.preferredLanguage, brandingLanguage);
  const ui = getUiStrings(language);
  const t = ui.admin.common;
  const g = ui.admin.groups;

  const groupLabel = (group) => group.entra_display_name || group.name;
  const isEntraGroup = (group) => group.source === 'entra';
  const setGroupRowRef = useCallback((groupId) => (node) => {
    if (!node) {
      groupRowRefs.current.delete(groupId);
      return;
    }
    groupRowRefs.current.set(groupId, node);
  }, []);

  const loadGroups = useCallback(async () => {
    try {
      const res = await api.get('/groups');
      setGroups(res.data.groups);
    } catch {
      showToast(t.errorLoadingGroups, 'error');
    }
    setLoading(false);
  }, [t]);

  const loadEntraCandidates = useCallback(async () => {
    setEntraCandidatesLoading(true);
    try {
      const res = await api.get('/groups/entra/candidates');
      setEntraCandidates(res.data.groups || []);
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorLoadingGroups), 'error');
    }
    setEntraCandidatesLoading(false);
  }, [t, ui]);

  useEffect(() => { loadGroups(); }, [loadGroups]);
  // Effect events: run the latest handlers without re-running the route-state effects.
  const openIncomingGroup = useEffectEvent((groupId) => openGroupAndScroll(groupId, true));
  const openIncomingEntraImport = useEffectEvent((groupIds, search) => openEntraImport(groupIds, search));
  useEffect(() => {
    const incomingSearch = location.state?.groupSearch;
    const incomingGroupId = location.state?.openGroupDetail;
    if (!incomingSearch && !incomingGroupId) return;
    if (incomingSearch) setGroupSearch(incomingSearch);
    if (incomingGroupId) {
      void openIncomingGroup(incomingGroupId);
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);
  useEffect(() => {
    if (!scrollTargetGroupId || expandedGroup !== scrollTargetGroupId) return undefined;
    const node = groupRowRefs.current.get(scrollTargetGroupId);
    if (!node) return undefined;
    const timer = window.setTimeout(() => {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setScrollTargetGroupId(null);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [expandedGroup, groupDetail, groupSearch, scrollTargetGroupId, groups.length]);
  useEffect(() => {
    if (!showCreateMenu) return undefined;
    const closeMenu = () => setShowCreateMenu(false);
    document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showCreateMenu]);

  const closeCurrentModal = useCallback(() => {
    if (showCreate) {
      setShowCreate(false);
      setNewName('');
      setNewDesc('');
      setSaving(false);
      return;
    }
    if (showEntraImport) {
      setShowEntraImport(false);
      setSelectedEntraGroups([]);
      setEntraSearch('');
      setImportingEntra(false);
      return;
    }
    if (showAddMembers) {
      setShowAddMembers(false);
      setAllUsers([]);
      setMemberSearch('');
      return;
    }
    if (showAddGroups) {
      setShowAddGroups(false);
      setGroupLinkSearch('');
      setSelectedLinkedGroupIds([]);
      setSelectedLinkedEntraGroupIds([]);
      return;
    }
    if (showAddApps) {
      setShowAddApps(false);
      setAllApps([]);
      setAppSearch('');
    }
  }, [showCreate, showEntraImport, showAddMembers, showAddGroups, showAddApps]);

  const activeModal = showCreate
    ? 'create'
    : showEntraImport
      ? 'entraImport'
      : showAddMembers
        ? 'addMembers'
        : showAddGroups
          ? 'addGroups'
          : showAddApps
          ? 'addApps'
          : null;

  const activeModalDirty = (() => {
    if (activeModal === 'create') return Boolean(newName.trim() || newDesc.trim());
    if (activeModal === 'entraImport') return selectedEntraGroups.length > 0;
    if (activeModal === 'addGroups') return selectedLinkedGroupIds.length > 0 || selectedLinkedEntraGroupIds.length > 0;
    return false;
  })();

  // Escape, the backdrop and the X all close through here, so unsaved changes always ask first.
  const requestCloseActiveModal = useCallback(() => {
    if (activeModalDirty) {
      openConfirm({
        title: t.closeWithoutSavingTitle,
        message: t.closeWithoutSavingMessage,
        confirmLabel: t.close,
        onConfirm: async () => {
          closeCurrentModal();
        },
      });
      return;
    }
    closeCurrentModal();
  }, [activeModalDirty, closeCurrentModal, openConfirm, t]);

  useEffect(() => {
    if (!activeModal || confirmDialog) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      requestCloseActiveModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, confirmDialog, requestCloseActiveModal]);

  // Only the latest detail request may update the panel: a slower answer for a
  // group that is no longer expanded must not show up (and be acted on) under another one.
  const detailRequest = useLatestRequest();
  const loadGroupDetail = async (groupId) => {
    const isLatest = detailRequest.begin();
    setDetailLoading(true);
    try {
      const res = await api.get(`/groups/${groupId}`);
      if (isLatest()) setGroupDetail(res.data);
    } catch {
      if (isLatest()) showToast(t.errorLoadingGroupDetails, 'error');
    }
    if (isLatest()) setDetailLoading(false);
  };

  const toggleExpand = async (groupId) => {
    if (expandedGroup === groupId) {
      detailRequest.cancel();
      setExpandedGroup(null);
      setGroupDetail(null);
      setEditingGroup(null);
      setDetailLoading(false);
    } else {
      setExpandedGroup(groupId);
      setGroupDetail(null);
      setEditingGroup(null);
      await loadGroupDetail(groupId);
    }
  };

  const openGroupAndScroll = async (groupId, preserveSearch = false) => {
    // Filter the list to the group: otherwise it may sit on another page or behind a column filter.
    const target = groups.find((group) => group.id === groupId);
    if (!preserveSearch && target) {
      setGroupSearch(groupLabel(target));
      setGroupColumnFilters([]);
    }
    setScrollTargetGroupId(groupId);
    if (expandedGroup !== groupId) {
      await toggleExpand(groupId);
    }
  };

  const handleCreate = async () => {
    if (!canEdit) {
      showToast(ui.admin.groups.readOnly, 'error');
      return;
    }
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await api.post('/groups', { name: newName.trim(), description: newDesc.trim() });
      setShowCreate(false);
      setNewName('');
      setNewDesc('');
      showToast(g.groupCreated);
      await loadGroups();
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorCreatingGroup), 'error');
    }
    setSaving(false);
  };

  const syncSummaryFor = (summary) => {
    const errorCount = summary.errors?.length || 0;
    const firstError = summary.errors?.[0];
    const parts = [g.forceSyncComplete
      .replace('{usersSynced}', summary.usersSynced)
      .replace('{usersConsidered}', summary.usersConsidered)
      .replace('{discoveredGroups}', summary.discoveredGroups)];
    const usersDeactivated = summary.usersDeactivated || 0;
    const usersKeptActive = (summary.usersNotFound || 0) - usersDeactivated;
    if (usersDeactivated > 0) {
      parts.push(g.forceSyncUsersDeactivated.replace('{count}', usersDeactivated));
    }
    if (usersKeptActive > 0) {
      parts.push(g.forceSyncUsersKeptActive.replace('{count}', usersKeptActive));
    }
    if (errorCount > 0) {
      const hintText = (firstError?.hintCode && g.graphHints?.[firstError.hintCode]) || firstError?.hint;
      const detail = `${firstError?.message ? `: ${firstError.message}` : ''}${hintText ? ` (${hintText})` : ''}`;
      parts.push(`${g.forceSyncErrors.replace('{count}', errorCount)}${detail}`);
    }
    return {
      message: parts.join('. '),
      type: errorCount > 0 ? 'error' : summary.usersNotFound > 0 ? 'warning' : 'success',
    };
  };

  // A run ends once, either from this page's own request or from polling the
  // status (sync started in another tab, before a reload, or request cut off).
  const completeForceSync = async ({ result = null, error = null } = {}) => {
    if (syncRunRef.current.done) return;
    syncRunRef.current.done = true;
    setForceSyncing(false);
    setSyncStatus(null);
    setSyncSummary(result
      ? syncSummaryFor(result)
      : { type: 'error', failed: true, message: apiErrorMessage(error, ui, g.forceSyncError) });
    if (result) {
      await loadGroups();
      await loadEntraCandidates();
    }
  };

  // runId: the run this page waits for. Null means "the next run the status shows"
  // (adopting a sync started elsewhere, or joining one after a 409).
  const followForceSync = ({ runId = null, postInFlight = false } = {}) => {
    syncRunRef.current = { done: false, postInFlight, runId, pollFailures: 0 };
    setSyncSummary(null);
    setSyncStatus(null);
    setForceSyncing(true);
  };

  const handleForceSyncGroups = async () => {
    if (!canEdit) {
      showToast(ui.admin.groups.readOnly, 'error');
      return;
    }
    // randomUUID needs a secure context; plain-HTTP installs get the fallback.
    const runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    followForceSync({ runId, postInFlight: true });
    try {
      const res = await api.post('/groups/entra/force-sync', { runId });
      syncRunRef.current.postInFlight = false;
      await completeForceSync({ result: res.data });
    } catch (err) {
      syncRunRef.current.postInFlight = false;
      const status = err.response?.status;
      // Already running (another admin or tab): follow that run instead.
      if (status === 409) {
        syncRunRef.current.runId = null;
        showToast(g.forceSyncAlreadyRunning, 'info');
        return;
      }
      // Request cut off by a proxy or the network: if it reached the server the
      // sync goes on there, and the status polling delivers its outcome.
      if (!err.response || status === 502 || status === 503 || status === 504) return;
      await completeForceSync({ error: err });
    }
  };

  const onForceSyncStatus = useEffectEvent((status) => {
    const run = syncRunRef.current;
    run.pollFailures = 0;
    if (status.running) {
      if (!run.runId) run.runId = status.runId;
      setSyncStatus(status);
      return;
    }
    // Until this page's own request is answered, a stopped status is the previous run.
    if (run.postInFlight) return;
    // Only the run this page waits for counts. Anything else means it never
    // started (request lost before the server) or the server restarted.
    if (run.runId && status.runId !== run.runId) {
      void completeForceSync({ error: { code: 'entra_sync_outcome_unknown' } });
      return;
    }
    if (status.result) void completeForceSync({ result: status.result });
    else void completeForceSync({ error: status.error });
  });

  const onForceSyncPollError = useEffectEvent((err) => {
    const run = syncRunRef.current;
    run.pollFailures += 1;
    const status = err.response?.status;
    // A refused request (role changed, endpoint gone) will not get better; a
    // server that stays unreachable is given about ten seconds.
    if ((status >= 400 && status < 500) || run.pollFailures >= 10) {
      void completeForceSync({ error: status >= 400 && status < 500 ? err : { code: 'entra_sync_outcome_unknown' } });
    }
  });

  useEffect(() => {
    if (!forceSyncing) return undefined;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.get('/groups/entra/force-sync/status');
        if (!cancelled) onForceSyncStatus(res.data);
      } catch (err) {
        if (!cancelled) onForceSyncPollError(err);
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [forceSyncing]);

  // A sync started before this page opened (reload, another admin) is shown too.
  const adoptRunningForceSync = useEffectEvent((runId) => followForceSync({ runId }));
  useEffect(() => {
    let cancelled = false;
    api.get('/groups/entra/force-sync/status')
      .then((res) => { if (!cancelled && res.data?.running) adoptRunningForceSync(res.data.runId); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const openEntraImport = async (prefillGroupIds = [], prefillSearch = '') => {
    if (!canEdit) {
      showToast(ui.admin.groups.readOnly, 'error');
      return;
    }
    setShowCreateMenu(false);
    setEntraSearch(prefillSearch);
    setSelectedEntraGroups(prefillGroupIds);
    setShowEntraImport(true);
    await loadEntraCandidates();
  };

  useEffect(() => {
    const incomingGroupId = location.state?.openEntraImport;
    if (!incomingGroupId) return;
    openIncomingEntraImport([incomingGroupId], location.state?.entraSearch || '');
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const toggleEntraGroupSelection = (groupId) => {
    setSelectedEntraGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const toggleLinkedGroupSelection = (groupId) => {
    setSelectedLinkedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const toggleLinkedEntraGroupSelection = (groupId) => {
    setSelectedLinkedEntraGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const selectVisibleEntraGroups = (visibleGroups = filteredEntraCandidates) => {
    const visibleIds = visibleGroups
      .filter((group) => !group.is_imported)
      .map((group) => group.entra_group_id);
    setSelectedEntraGroups((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleImportEntraGroups = async () => {
    if (selectedEntraGroups.length === 0) return;
    setImportingEntra(true);
    try {
      const res = await api.post('/groups/entra/import', { groupIds: selectedEntraGroups });
      const importedGroups = Number(res.data.importedGroups ?? selectedEntraGroups.length);
      const importMessage = importedGroups === 1 ? g.entraGroupImported : g.entraGroupsImported;
      showToast(importMessage);
      setShowEntraImport(false);
      setSelectedEntraGroups([]);
      await loadGroups();
      await loadEntraCandidates();
    } catch (err) {
      showToast(apiErrorMessage(err, ui, g.importEntraGroupsError), 'error');
    }
    setImportingEntra(false);
  };

  const convertToLocal = (group) => {
    if (!canEdit) return;
    const groupName = groupLabel(group);
    openConfirm({
      title: g.convertToLocalTitle.replace('{name}', groupName),
      message: g.convertToLocalMessage,
      confirmLabel: g.convertToLocal,
      onConfirm: async () => {
        try {
          await api.post(`/groups/${group.id}/convert-to-local`);
          showToast(g.convertedToLocal.replace('{name}', groupName));
          await loadGroups();
          await loadGroupDetail(group.id);
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  const convertLinkedToLocal = (childGroup) => {
    if (!canEdit) return;
    const groupName = childGroup.display_name || childGroup.entra_group_id;
    openConfirm({
      title: g.convertToLocalTitle.replace('{name}', groupName),
      message: g.convertLinkedToLocalMessage,
      confirmLabel: g.convertToLocal,
      onConfirm: async () => {
        try {
          const res = await api.post(`/groups/entra-links/${encodeURIComponent(childGroup.entra_group_id)}/convert-to-local`);
          showToast(g.convertedToLocal.replace('{name}', res.data.name || groupName));
          await loadGroups();
          if (expandedGroup) await loadGroupDetail(expandedGroup);
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  // Deletions are confirmed only with their impact on screen; null when it could not be loaded.
  const loadDeleteImpact = async (groupIds) => {
    try {
      return (await api.post('/groups/delete-impact', { groupIds })).data;
    } catch (err) {
      showToast(apiErrorMessage(err, ui, g.deleteImpactError), 'error');
      return null;
    }
  };

  const handleDelete = async (group) => {
    if (!canEdit) {
      showToast(ui.admin.groups.readOnly, 'error');
      return;
    }
    const groupName = groupLabel(group);
    const sourceLabel = group.source === 'entra' ? g.importedFromEntra : g.local;
    const impact = await loadDeleteImpact([group.id]);
    if (!impact) return;
    openConfirm({
      title: g.deleteGroupTitle.replace('{source}', sourceLabel).replace('{name}', groupName),
      message: g.deleteGroupMessage,
      details: <DeleteImpact impact={impact} g={g} />,
      confirmLabel: g.deleteGroup,
      onConfirm: async () => {
        try {
          await api.delete(`/groups/${group.id}`);
          if (expandedGroup === group.id) {
            setExpandedGroup(null);
            setGroupDetail(null);
          }
          setSelectedGroupIds((prev) => prev.filter((id) => id !== group.id));
          showToast(g.groupDeleted.replace('{name}', groupName));
          await loadGroups();
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  const toggleGroupSelection = (groupId) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const clearSelection = () => setSelectedGroupIds([]);

  const selectAllGroups = () => {
    const groupIds = groups
      .filter((group) => group.id !== DEFAULT_GROUP_ID)
      .map((group) => group.id);
    setSelectedGroupIds((prev) => Array.from(new Set([...prev, ...groupIds])));
  };

  const selectVisibleGroups = () => {
    const visibleIds = tableGroups
      .filter((group) => group.id !== DEFAULT_GROUP_ID)
      .map((group) => group.id);
    setSelectedGroupIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const selectAllEntraGroups = () => {
    const entraIds = groups
      .filter((group) => group.source === 'entra' && group.id !== DEFAULT_GROUP_ID)
      .map((group) => group.id);
    setSelectedGroupIds((prev) => Array.from(new Set([...prev, ...entraIds])));
  };

  const selectAllLocalGroups = () => {
    const localIds = groups
      .filter((group) => group.source !== 'entra' && group.id !== DEFAULT_GROUP_ID)
      .map((group) => group.id);
    setSelectedGroupIds((prev) => Array.from(new Set([...prev, ...localIds])));
  };

  const invertSelection = () => {
    setSelectedGroupIds((prev) => {
      const next = groups
        .filter((group) => group.id !== DEFAULT_GROUP_ID)
        .map((group) => group.id)
        .filter((groupId) => !prev.includes(groupId));
      return next.length === 0 ? [] : next;
    });
  };

  const deleteSelectedGroups = async () => {
    if (selectedGroupIds.length === 0) return;
    const selectedCount = selectedGroupIds.length;
    const impact = await loadDeleteImpact(selectedGroupIds);
    if (!impact) return;
    openConfirm({
      title: g.bulkDeleteTitle.replace('{count}', selectedCount),
      message: g.bulkDeleteMessage,
      details: <DeleteImpact impact={impact} g={g} />,
      confirmLabel: g.bulkDeleteConfirm,
      onConfirm: async () => {
        try {
          const res = await api.post('/groups/bulk-delete', { groupIds: selectedGroupIds });
          const deletedGroups = res.data.deletedGroups || [];
          const localDeleted = deletedGroups.filter((group) => group.source !== 'entra').length;
          const entraDeleted = deletedGroups.filter((group) => group.source === 'entra').length;
          clearSelection();
          setExpandedGroup(null);
          setGroupDetail(null);
          showToast(g.bulkDeleteSuccess.replace('{count}', selectedCount).replace('{localDeleted}', localDeleted).replace('{entraDeleted}', entraDeleted));
          await loadGroups();
        } catch (err) {
          showToast(apiErrorMessage(err, ui, g.bulkDeleteError), 'error');
        }
      },
    });
  };

  const selectedCount = selectedGroupIds.length;
  const selectedLocalCount = groups.filter((group) => selectedGroupIds.includes(group.id) && group.source !== 'entra').length;
  const selectedEntraCount = groups.filter((group) => selectedGroupIds.includes(group.id) && group.source === 'entra').length;
  // --- Edit group ---
  const startEdit = (group) => {
    setEditingGroup(group.id);
    setEditName(groupDetail?.group?.name || group.name);
    setEditDesc(groupDetail?.group?.description || group.description || '');
  };

  const saveEdit = async () => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    if (!editName.trim()) return;
    try {
      await api.put(`/groups/${editingGroup}`, { name: editName.trim(), description: editDesc.trim() });
      setEditingGroup(null);
      showToast(g.groupUpdated);
      await loadGroups();
      if (expandedGroup === editingGroup) await loadGroupDetail(editingGroup);
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
    }
  };

  // --- Members ---
  const openAddMembers = async () => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    try {
      const res = await api.get('/users');
      setAllUsers(res.data.users);
      setMemberSearch('');
      setShowAddMembers(true);
    } catch {
      showToast(t.errorLoadingUsers, 'error');
    }
  };

  const openAddGroups = async () => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    setGroupLinkSearch('');
    setSelectedLinkedGroupIds([]);
    setSelectedLinkedEntraGroupIds([]);
    setShowAddGroups(true);
    await loadEntraCandidates();
  };

  const addMember = async (userId) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    try {
      await api.post(`/groups/${expandedGroup}/members`, { userIds: [userId] });
      await loadGroupDetail(expandedGroup);
      await loadGroups();
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
    }
  };

  const removeMember = async (userId, displayName) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    openConfirm({
      title: g.removeMemberTitle.replace('{name}', displayName || g.thisUser),
      message: g.removeMemberMessage,
      confirmLabel: t.removeFromGroup,
      onConfirm: async () => {
        try {
          await api.delete(`/groups/${expandedGroup}/members/${userId}`);
          await loadGroupDetail(expandedGroup);
          await loadGroups();
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  const addLinkedGroups = async () => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    if (selectedLinkedGroupIds.length === 0 && selectedLinkedEntraGroupIds.length === 0) return;
    try {
      if (selectedLinkedGroupIds.length > 0) {
        await api.post(`/groups/${expandedGroup}/groups`, { groupIds: selectedLinkedGroupIds });
      }
      if (selectedLinkedEntraGroupIds.length > 0) {
        await api.post(`/groups/${expandedGroup}/entra-groups`, { entraGroupIds: selectedLinkedEntraGroupIds });
      }
      closeCurrentModal();
      await loadGroupDetail(expandedGroup);
      await loadGroups();
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
    }
  };

  const removeLinkedGroup = async (childGroupId, childGroupName) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    openConfirm({
      title: g.removeLinkedGroupTitle.replace('{name}', childGroupName || g.thisGroup),
      message: g.removeLinkedGroupMessage,
      confirmLabel: g.removeLinkedGroup,
      onConfirm: async () => {
        try {
          await api.delete(`/groups/${expandedGroup}/groups/${childGroupId}`);
          await loadGroupDetail(expandedGroup);
          await loadGroups();
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  // --- Apps ---
  const openAddApps = async () => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    try {
      const res = await api.get('/apps/all');
      setAllApps(res.data.apps);
      setAppSearch('');
      setShowAddApps(true);
    } catch {
      showToast(t.errorLoadingGroups, 'error');
    }
  };

  const addApp = async (appId) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    try {
      await api.post(`/groups/${expandedGroup}/apps`, { appIds: [appId] });
      await loadGroupDetail(expandedGroup);
      await loadGroups();
    } catch (err) {
      showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
    }
  };

  const removeLinkedEntraGroup = (entraGroupId, groupName) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    const parentGroupId = expandedGroup;
    openConfirm({
      title: g.removeLinkedGroupTitle.replace('{name}', groupName || g.thisGroup),
      message: g.removeLinkedGroupMessage,
      confirmLabel: g.removeLinkedGroup,
      onConfirm: async () => {
        try {
          await api.delete(`/groups/${parentGroupId}/entra-groups/${encodeURIComponent(entraGroupId)}`);
          showToast(g.linkedEntraGroupRemoved.replace('{name}', groupName));
        } catch (err) {
          // Already gone (removed elsewhere or by an earlier click): just refresh the list.
          if (err?.response?.data?.code !== 'linked_entra_group_not_found') {
            showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
            return;
          }
        }
        await loadGroupDetail(parentGroupId);
        await loadGroups();
      },
    });
  };

  const removeApp = async (appId, appName) => {
    if (!canEdit) {
      showToast(t.readOnly, 'error');
      return;
    }
    openConfirm({
      title: g.removeAppTitle.replace('{name}', appName || g.thisApp),
      message: g.removeAppMessage,
      confirmLabel: g.deleteApp,
      onConfirm: async () => {
        try {
          await api.delete(`/groups/${expandedGroup}/apps/${appId}`);
          await loadGroupDetail(expandedGroup);
          await loadGroups();
        } catch (err) {
          showToast(apiErrorMessage(err, ui, t.errorSaving), 'error');
        }
      },
    });
  };

  // Filter for add-members modal: exclude already-in-group
  const currentMemberIds = new Set((groupDetail?.members || []).map((m) => m.id));
  const filteredUsers = allUsers.filter((u) => {
    if (currentMemberIds.has(u.id)) return false;
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return u.display_name?.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  // Filter for add-apps modal: exclude already-assigned
  const currentAppIds = new Set((groupDetail?.apps || []).map((a) => a.id));
  const filteredApps = allApps.filter((a) => {
    if (currentAppIds.has(a.id)) return false;
    if (!appSearch.trim()) return true;
    return a.name.toLowerCase().includes(appSearch.toLowerCase());
  });

  const linkedGroups = groupDetail?.childGroups || [];
  const linkedGroupIds = new Set(linkedGroups.map((group) => group.id));
  const linkedEntraGroups = groupDetail?.childEntraGroups || [];
  const linkedEntraGroupIds = new Set(linkedEntraGroups.map((group) => group.entra_group_id));
  const totalLinkedGroupCount = Number(groupDetail?.childGroups?.length || 0) + Number(groupDetail?.childEntraGroups?.length || 0);
  const linkableGroups = groups.filter((group) => {
    if (!expandedGroup || group.id === expandedGroup) return false;
    if (group.id === DEFAULT_GROUP_ID) return false;
    if (linkedGroupIds.has(group.id)) return false;
    return true;
  });
  const filteredLinkableGroups = linkableGroups.filter((group) => {
    if (!groupLinkSearch.trim()) return true;
    const q = groupLinkSearch.toLowerCase();
    return [
      groupLabel(group),
      group.description || '',
      group.entra_display_name || '',
      group.entra_group_id || '',
    ].join(' ').toLowerCase().includes(q);
  });
  const hasGroupLinkSearch = groupLinkSearch.trim().length > 0;

  const entraLinkableGroups = entraCandidates.filter((group) => {
    if (!expandedGroup) return false;
    if (group.is_imported) return false;
    if (linkedEntraGroupIds.has(group.entra_group_id)) return false;
    return true;
  });
  const filteredLinkableEntraGroups = entraLinkableGroups.filter((group) => {
    if (!groupLinkSearch.trim()) return true;
    const q = groupLinkSearch.toLowerCase();
    return [
      group.display_name || '',
      group.description || '',
      group.entra_group_id || '',
    ].join(' ').toLowerCase().includes(q);
  });
  const selectVisibleLinkedGroups = (visibleGroups = filteredLinkableGroups) => {
    const visibleIds = visibleGroups.map((group) => group.id);
    setSelectedLinkedGroupIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const selectVisibleLinkedEntraGroups = (visibleGroups = filteredLinkableEntraGroups) => {
    const visibleIds = visibleGroups.map((group) => group.entra_group_id);
    setSelectedLinkedEntraGroupIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const filteredEntraCandidates = entraCandidates.filter((group) => {
    if (!entraSearch.trim()) return true;
    const q = entraSearch.toLowerCase();
    return (
      group.display_name?.toLowerCase().includes(q)
      || group.entra_group_id?.toLowerCase().includes(q)
      || group.local_name?.toLowerCase().includes(q)
    );
  });
  const hasEntraSearch = entraSearch.trim().length > 0;

  // The default group and every non-Entra group count as local.
  const groupSource = (group) => (group.source === 'entra' ? 'entra' : 'local');
  const sourceCounts = useMemo(() => groups.reduce((counts, group) => {
    counts[groupSource(group)] += 1;
    return counts;
  }, { local: 0, entra: 0 }), [groups]);
  const filteredGroups = useMemo(() => {
    if (!groupSearch.trim()) return groups;
    const q = groupSearch.toLowerCase();
    return groups.filter((group) => {
      const searchable = [
        groupLabel(group),
        group.description || '',
        group.source || '',
        group.app_search_text || '',
        group.group_search_text || '',
      ].join(' ').toLowerCase();
      return searchable.includes(q);
    });
  }, [groups, groupSearch]);
  const groupsWithoutApps = useMemo(
    () => groups.filter((group) => Number(group.app_count || 0) === 0 && Number(group.child_group_count || 0) + Number(group.entra_child_group_count || 0) === 0),
    [groups],
  );
  const groupsWithoutMembers = useMemo(
    () => groups.filter((group) => Number(group.member_count || 0) === 0 && Number(group.child_group_count || 0) + Number(group.entra_child_group_count || 0) === 0),
    [groups],
  );
  const problemGroups = useMemo(
    () => groups.filter((group) => Number(group.child_group_count || 0) + Number(group.entra_child_group_count || 0) === 0 && (Number(group.app_count || 0) === 0 || Number(group.member_count || 0) === 0)),
    [groups],
  );
  const hasIncompleteGroupsNotice = problemGroups.length > 0;
  // Memoized: the table reports its filtered rows back to this page, so a new array on every
  // render would loop.
  const visibleGroups = useMemo(() => {
    if (!showOnlyProblemGroups) return filteredGroups;
    const problemIds = new Set(problemGroups.map((group) => group.id));
    return filteredGroups.filter((group) => problemIds.has(group.id));
  }, [filteredGroups, problemGroups, showOnlyProblemGroups]);
  const hasGroupFilter = groupSearch.trim().length > 0 || showOnlyProblemGroups || groupColumnFilters.length > 0;
  useEffect(() => {
    if (showOnlyProblemGroups && problemGroups.length === 0) {
      setShowOnlyProblemGroups(false);
    }
  }, [showOnlyProblemGroups, problemGroups.length]);

  // Detail panel under an expanded row.
  const renderGroupDetail = (group) => (
    <GroupDetailPanel
      group={group}
      ui={ui}
      expandedGroup={expandedGroup}
      t={t}
      detailLoading={detailLoading}
      groupDetail={groupDetail}
      editingGroup={editingGroup}
      g={g}
      editName={editName}
      setEditName={setEditName}
      isEntraGroup={isEntraGroup}
      editDesc={editDesc}
      setEditDesc={setEditDesc}
      saveEdit={saveEdit}
      setEditingGroup={setEditingGroup}
      startEdit={startEdit}
      canEdit={canEdit}
      totalLinkedGroupCount={totalLinkedGroupCount}
      openAddGroups={openAddGroups}
      linkedGroups={linkedGroups}
      groupLabel={groupLabel}
      removeLinkedGroup={removeLinkedGroup}
      linkedEntraGroups={linkedEntraGroups}
      removeLinkedEntraGroup={removeLinkedEntraGroup}
      openAddMembers={openAddMembers}
      removeMember={removeMember}
      openAddApps={openAddApps}
      removeApp={removeApp}
      convertToLocal={convertToLocal}
      convertLinkedToLocal={convertLinkedToLocal}
      deleteGroup={handleDelete}
      moveApps={(sourceGroupId) => navigate('/admin/group-transfer', { state: { sourceGroupId } })}
    />
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-8 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-dark dark:text-gray-100">{ui.admin.groups.pageTitle}</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">{ui.admin.groups.subtitle}</p>
          <DocsHelpLink page="admins/groups" className="mt-2" />
        </div>

        <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch">
          {selectedCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-sm max-sm:w-full dark:bg-red-950/30 dark:border-red-900/60">
              <span className="font-medium text-red-700">
                {selectedCount} {t.selected}
                <span className="ml-2 text-red-500 font-normal">
                  ({selectedLocalCount} {g.localSuffix}, {selectedEntraCount} {g.entraSuffix})
                </span>
              </span>
              <button
                onClick={clearSelection}
                disabled={!canEdit}
                className="text-red-600 hover:underline font-medium disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {ui.common.cancel}
              </button>
              <button
                onClick={deleteSelectedGroups}
                disabled={!canEdit}
                className="px-3 py-2 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t.deleteSelected}
              </button>
            </div>
          )}
          <div className="relative max-sm:w-full">
            <button
              onClick={(e) => { e.stopPropagation(); setShowCreateMenu((value) => !value); }}
              disabled={!canEdit}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-dark text-white rounded-xl font-semibold text-sm hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed max-sm:w-full"
            >
              <Plus className="w-4 h-4" />
              {g.newGroup}
              <ChevronDown className="w-4 h-4" />
            </button>

            {showCreateMenu && (
              <div
                className="absolute right-0 mt-2 w-56 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg z-50 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => {
                    setShowCreateMenu(false);
                    setShowCreate(true);
                  }}
                  disabled={!canEdit}
                  className="w-full px-4 py-3 text-left text-sm text-dark dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                  {g.newLocalGroup}
                </button>
                <button
                  onClick={() => openEntraImport()}
                  disabled={!canEdit}
                  className="w-full px-4 py-3 text-left text-sm text-dark dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2 border-t border-gray-100 dark:border-gray-800 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Users className="w-4 h-4" />
                  {g.newEntraGroup}
                </button>
              </div>
            )}
          </div>

          <button
            onClick={handleForceSyncGroups}
            disabled={forceSyncing || !canEdit}
            className="flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-200 dark:border-gray-700 text-dark dark:text-gray-100 rounded-xl font-semibold text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed max-sm:w-full"
          >
            <RefreshCw className={`w-4 h-4 ${forceSyncing ? 'animate-spin' : ''}`} />
            {g.syncGroups}
          </button>
          {canEdit && (
            <button
              onClick={() => navigate('/admin/group-transfer')}
              className="flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-200 dark:border-gray-700 text-dark dark:text-gray-100 rounded-xl font-semibold text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors max-sm:w-full"
            >
              <ArrowRightLeft className="w-4 h-4" />
              {g.transferGroups}
            </button>
          )}
        </div>
      </div>
      {!canEdit && (
        <div className="mb-6 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
          {t.readOnly}
        </div>
      )}

      {forceSyncing && <ForceSyncProgress status={syncStatus} strings={g} />}
      {!forceSyncing && syncSummary && (
        <div className="mb-6">
          <PageNotice
            type={syncSummary.type}
            title={syncSummary.failed ? g.forceSyncFailedTitle : g.forceSyncSummaryTitle}
            message={syncSummary.message}
            onClose={() => setSyncSummary(null)}
            closeLabel={ui.common.closeNotice}
          />
        </div>
      )}

      <TopToastNotice
        notice={pageNotice}
        onClose={() => setPageNotice(null)}
        closeLabel={ui.common.closeNotice}
        positionClassName="top-4 sm:top-6"
      />

      {hasIncompleteGroupsNotice && (
        <div className="mb-6">
          <PageNotice
            type="warning"
            title={g.problemGroupsNoticeTitle}
            message={g.problemGroupsNoticeHelp}
            actionLabel={showOnlyProblemGroups ? g.showAllGroups : g.showOnlyProblemGroups}
            onAction={() => setShowOnlyProblemGroups((prev) => !prev)}
          >
            <div className="space-y-4">
              {groupsWithoutApps.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
                    {g.groupsWithoutAppsLabel} ({groupsWithoutApps.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {groupsWithoutApps.map((group) => (
                      <button
                        key={`no-apps-${group.id}`}
                        type="button"
                        onClick={() => { void openGroupAndScroll(group.id); }}
                        className="inline-flex items-center rounded-full border border-amber-200 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100"
                      >
                        {groupLabel(group)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {groupsWithoutMembers.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
                    {g.groupsWithoutMembersLabel} ({groupsWithoutMembers.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {groupsWithoutMembers.map((group) => (
                      <button
                        key={`no-members-${group.id}`}
                        type="button"
                        onClick={() => { void openGroupAndScroll(group.id); }}
                        className="inline-flex items-center rounded-full border border-amber-200 bg-white dark:bg-gray-900 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100"
                      >
                        {groupLabel(group)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </PageNotice>
        </div>
      )}

      <div className="mb-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <ClearableSearchField
              value={groupSearch}
              onChange={setGroupSearch}
              placeholder={ui.admin.groups.searchPlaceholder}
              clearLabel={ui.common.clearSearch}
              searchShortcutTarget="primary"
              searchShortcutLabel={ui.common.searchShortcut}
            />
          </div>
          <DropdownSelect
            value={pageSize}
            onChange={(next) => setPageSize(parseInt(next, 10))}
            label={ui.admin.logs.rows}
            icon={Filter}
            options={[
              { value: 25, label: '25' },
              { value: 50, label: '50' },
              { value: 100, label: '100' },
              { value: 150, label: '150' },
            ]}
            className="min-w-[140px]"
          />
          <div className="text-xs text-gray-400 dark:text-gray-500">
            {tableGroups.length} {ui.nav.groups.toLowerCase()} {t.of} {groups.length}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="text-center py-16 text-gray-400 dark:text-gray-500">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p className="text-lg font-medium">{g.noGroups}</p>
          <p className="text-sm mt-1">{g.firstGroupHelp}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-gray-500 dark:text-gray-400">
            <div className="flex-1" />
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={selectAllGroups}
                disabled={!canEdit || groups.filter((group) => group.id !== DEFAULT_GROUP_ID).length === 0}
                className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {g.selectAll}
              </button>
              {hasGroupFilter && (
                <button
                  type="button"
                  onClick={selectVisibleGroups}
                  disabled={!canEdit || tableGroups.filter((group) => group.id !== DEFAULT_GROUP_ID).length === 0}
                  className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {g.selectAllFiltered}
                </button>
              )}
              <button
                type="button"
                onClick={selectAllEntraGroups}
                disabled={!canEdit || groups.filter((group) => group.source === 'entra' && group.id !== DEFAULT_GROUP_ID).length === 0}
                className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {g.selectAllEntraGroups}
              </button>
              <button
                type="button"
                onClick={selectAllLocalGroups}
                disabled={!canEdit || groups.filter((group) => group.source !== 'entra' && group.id !== DEFAULT_GROUP_ID).length === 0}
                className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {g.selectAllLocalGroups}
              </button>
              <button
                type="button"
                onClick={clearSelection}
                disabled={!canEdit}
                className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {g.deselectAll}
              </button>
              <button
                type="button"
                onClick={invertSelection}
                disabled={!canEdit}
                className="font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {g.invertSelection}
              </button>
            </div>
          </div>

          <GroupsTable
            groups={visibleGroups}
            sourceCounts={sourceCounts}
            pageSize={pageSize}
            pageResetKey={JSON.stringify([groupSearch, showOnlyProblemGroups])}
            columnFilters={groupColumnFilters}
            onColumnFiltersChange={setGroupColumnFilters}
            onFilteredRowsChange={setTableGroups}
            expandedGroup={expandedGroup}
            toggleExpand={toggleExpand}
            renderGroupDetail={renderGroupDetail}
            getRowRef={(group) => setGroupRowRef(group.id)}
            selectedGroupIds={selectedGroupIds}
            toggleGroupSelection={toggleGroupSelection}
            handleDelete={handleDelete}
            canEdit={canEdit}
            language={language}
            ui={ui}
            t={t}
            g={g}
          />
        </div>
      )}

      <CreateGroupModal
        showCreate={showCreate}
        requestCloseActiveModal={requestCloseActiveModal}
        groups={groups}
        g={g}
        ui={ui}
        newName={newName}
        setNewName={setNewName}
        handleCreate={handleCreate}
        newDesc={newDesc}
        setNewDesc={setNewDesc}
        t={t}
        setShowCreate={setShowCreate}
        saving={saving}
      />

      <EntraImportModal
        showEntraImport={showEntraImport}
        requestCloseActiveModal={requestCloseActiveModal}
        groups={groups}
        g={g}
        t={t}
        ui={ui}
        entraSearch={entraSearch}
        setEntraSearch={setEntraSearch}
        filteredEntraCandidates={filteredEntraCandidates}
        selectedEntraGroups={selectedEntraGroups}
        hasEntraSearch={hasEntraSearch}
        selectVisibleEntraGroups={selectVisibleEntraGroups}
        entraCandidatesLoading={entraCandidatesLoading}
        toggleEntraGroupSelection={toggleEntraGroupSelection}
        setShowEntraImport={setShowEntraImport}
        handleImportEntraGroups={handleImportEntraGroups}
        importingEntra={importingEntra}
      />

      <AddMembersModal
        showAddMembers={showAddMembers}
        requestCloseActiveModal={requestCloseActiveModal}
        groups={groups}
        g={g}
        ui={ui}
        memberSearch={memberSearch}
        setMemberSearch={setMemberSearch}
        filteredUsers={filteredUsers}
        addMember={addMember}
      />

      <AddLinkedGroupsModal
        groups={groups}
        showAddGroups={showAddGroups}
        requestCloseActiveModal={requestCloseActiveModal}
        g={g}
        ui={ui}
        groupLinkSearch={groupLinkSearch}
        setGroupLinkSearch={setGroupLinkSearch}
        filteredLinkableGroups={filteredLinkableGroups}
        filteredLinkableEntraGroups={filteredLinkableEntraGroups}
        selectedLinkedGroupIds={selectedLinkedGroupIds}
        selectedLinkedEntraGroupIds={selectedLinkedEntraGroupIds}
        hasGroupLinkSearch={hasGroupLinkSearch}
        selectVisibleLinkedGroups={selectVisibleLinkedGroups}
        selectVisibleLinkedEntraGroups={selectVisibleLinkedEntraGroups}
        toggleLinkedGroupSelection={toggleLinkedGroupSelection}
        groupLabel={groupLabel}
        toggleLinkedEntraGroupSelection={toggleLinkedEntraGroupSelection}
        t={t}
        closeCurrentModal={closeCurrentModal}
        addLinkedGroups={addLinkedGroups}
      />

      <AddAppsModal
        showAddApps={showAddApps}
        requestCloseActiveModal={requestCloseActiveModal}
        groups={groups}
        g={g}
        ui={ui}
        appSearch={appSearch}
        setAppSearch={setAppSearch}
        filteredApps={filteredApps}
        addApp={addApp}
      />

      <ConfirmDialog {...confirmDialogProps} ui={ui} />
    </div>
  );
}
