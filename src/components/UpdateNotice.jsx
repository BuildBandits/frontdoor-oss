import { useState } from 'react';
import { ArrowUpCircle } from 'lucide-react';
import { formatMessage } from '../i18n';
import Tooltip from './Tooltip';

const DISMISS_KEY = 'frontdoor_update_banner_dismissed';
const DISMISS_FOR_MS = 24 * 60 * 60 * 1000;

function isDismissed(version) {
  try {
    const saved = JSON.parse(localStorage.getItem(DISMISS_KEY) || 'null');
    return saved?.version === version && Date.now() - saved.at < DISMISS_FOR_MS;
  } catch {
    return false;
  }
}

// Small badge next to the version in the footer.
export function UpdateBadge({ ui, update }) {
  if (!update) return null;
  const tooltip = formatMessage(ui.layout.updateAvailableTooltip, { version: update.version, current: update.currentVersion });
  return (
    <Tooltip content={tooltip} placement="top">
      <a
        href={update.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={tooltip}
        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
      >
        <ArrowUpCircle className="h-3.5 w-3.5" />
        {formatMessage(ui.layout.updateAvailable, { version: update.version })}
      </a>
    </Tooltip>
  );
}

// Full-width bar under the top bar; closing it hides this version for 24 hours.
export function UpdateBanner({ ui, update }) {
  const [dismissedVersion, setDismissedVersion] = useState(null);
  if (!update || dismissedVersion === update.version || isDismissed(update.version)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify({ version: update.version, at: Date.now() }));
    } catch {
      // Storage unavailable: hide it for this page only.
    }
    setDismissedVersion(update.version);
  };

  return (
    <div className="bg-emerald-50 text-emerald-900 border-b border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-100 dark:border-emerald-900/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 text-sm">
        <ArrowUpCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span role="status" className="min-w-0">
          {formatMessage(ui.layout.updateBanner, { version: update.version, current: update.currentVersion })}{' '}
          <a href={update.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-emerald-700 dark:hover:text-white">
            {ui.layout.updateBannerLink}
          </a>
          <span aria-hidden="true">{' · '}</span>
          <Tooltip content={ui.layout.updateBannerDismissHint}>
            <button
              type="button"
              onClick={dismiss}
              className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300"
            >
              {ui.layout.updateBannerDismiss}
            </button>
          </Tooltip>
        </span>
      </div>
    </div>
  );
}
