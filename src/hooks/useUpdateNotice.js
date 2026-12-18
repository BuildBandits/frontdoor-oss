import { useEffect, useState } from 'react';
import api from '../services/api';

// One request per page load, shared by the top banner and the footer badge.
let pending = null;

/** The newer Frontdoor release ({ version, url, currentVersion }) or null; only asked when enabled (owners and admins). */
export default function useUpdateNotice(enabled) {
  const [update, setUpdate] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setUpdate(null);
      return undefined;
    }
    let cancelled = false;
    pending ??= api.get('/release-check').then(({ data }) => data?.update || null).catch(() => {
      pending = null;
      return null;
    });
    pending.then((value) => {
      if (!cancelled) setUpdate(value);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return update;
}
