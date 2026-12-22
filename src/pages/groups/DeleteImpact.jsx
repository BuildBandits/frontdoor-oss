const MAX_NAMES = 10;

function Names({ items, g, max = MAX_NAMES }) {
  const hidden = items.length - max;
  return (
    <>
      {items.slice(0, max).map((item) => item.name).join(', ')}
      {hidden > 0 && ` ${g.deleteImpactMore.replace('{count}', hidden)}`}
    </>
  );
}

// What a group deletion would affect, from POST /groups/delete-impact.
export default function DeleteImpact({ impact, g }) {
  const sections = [
    [g.deleteImpactMembers, impact.members],
    [g.deleteImpactChildGroups, impact.childGroups],
    [g.deleteImpactEntraGroups, impact.entraGroups],
    [g.deleteImpactParentGroups, impact.parentGroups],
    [g.deleteImpactApps, impact.apps],
  ].filter(([, items]) => items.length > 0);

  if (sections.length === 0) {
    return <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{g.deleteImpactNone}</p>;
  }

  return (
    <div tabIndex={0} role="group" aria-label={g.deleteImpactLabel} className="mt-4 max-h-[45vh] space-y-3 overflow-y-auto text-sm">
      {impact.orphanedApps.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-semibold">{g.deleteImpactOrphanedApps} ({impact.orphanedApps.length})</p>
          <p className="mt-1 wrap-anywhere"><Names items={impact.orphanedApps} g={g} max={Infinity} /></p>
          <p className="mt-1 text-xs">{g.deleteImpactOrphanedAppsHelp}</p>
        </div>
      )}
      <dl className="space-y-2">
        {sections.map(([label, items]) => (
          <div key={label}>
            <dt className="font-medium text-dark dark:text-gray-100">{label} ({items.length})</dt>
            <dd className="text-gray-600 dark:text-gray-300 wrap-anywhere"><Names items={items} g={g} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
