import fs from 'node:fs';
import { isDevLoginEnabled } from '../config.js';

// New-release check: compares the running version with the latest stable
// GitHub release of the public repository (the one `:latest` is built from).
// No token is needed. It runs only on images built from a release
// (BUILD_CHANNEL=release, set by docker-publish.yml on the release event):
// `:dev` images carry the version of the last release, so a comparison would
// mean nothing. RELEASE_CHECK=off turns it off. With Dev Login it fakes the
// next patch version, so the notice can be seen without network access.

const RELEASES_URL = 'https://api.github.com/repos/BuildBandits/frontdoor-oss/releases/latest';
const FRESH_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

const runningVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version || null;
  } catch {
    return null;
  }
})();

export function currentVersion() {
  return runningVersion;
}

/** Strips a leading "v" and returns the version only when it is plain X.Y.Z. */
export function parseVersion(tag) {
  if (typeof tag !== 'string') return null;
  const version = tag.trim().replace(/^v/i, '');
  return SEMVER.test(version) ? version : null;
}

/** True when `candidate` is a later X.Y.Z than `current`. */
export function isNewerVersion(candidate, current) {
  const a = SEMVER.exec(candidate || '');
  const b = SEMVER.exec(current || '');
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(a[i]) - Number(b[i]);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

function isDemo() {
  return isDevLoginEnabled();
}

export function isReleaseCheckActive() {
  if ((process.env.RELEASE_CHECK || '').trim().toLowerCase() === 'off') return false;
  if (isDemo()) return true;
  return (process.env.BUILD_CHANNEL || '').trim().toLowerCase() === 'release';
}

async function fetchLatestRelease(fetchImpl) {
  if (isDemo()) {
    const [major, minor, patch] = (currentVersion() || '0.0.0').split('.').map(Number);
    const version = `${major}.${minor}.${patch + 1}`;
    return { latestVersion: version, releaseUrl: `https://github.com/BuildBandits/frontdoor-oss/releases/tag/v${version}`, error: null };
  }
  let response;
  try {
    response = await fetchImpl(RELEASES_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'frontdoor-release-check',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return { latestVersion: null, releaseUrl: null, error: 'network' };
  }
  if (!response.ok) {
    return { latestVersion: null, releaseUrl: null, error: `http_${response.status}` };
  }
  const body = await response.json().catch(() => null);
  const version = parseVersion(body?.tag_name);
  const url = typeof body?.html_url === 'string' && body.html_url.startsWith('https://github.com/') ? body.html_url : null;
  if (!version || !url) {
    return { latestVersion: null, releaseUrl: null, error: 'invalid_response' };
  }
  return { latestVersion: version, releaseUrl: url, error: null };
}

// shortcut: the last answer lives in memory, so each restart asks GitHub once more; move it to the database if restarts get frequent.
let state = null;
let inFlight = null;

export function runReleaseCheck(fetchImpl = fetch, now = new Date()) {
  if (!inFlight) {
    inFlight = fetchLatestRelease(fetchImpl)
      .then((result) => {
        state = { checkedAt: now.getTime(), ...result };
        if (state.error) console.warn(`[release-check] Latest release check failed: ${state.error}`);
        return state;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

function isStale(now) {
  if (!state) return true;
  const age = now.getTime() - state.checkedAt;
  return !(age >= 0 && age < (state.error ? RETRY_AFTER_ERROR_MS : FRESH_MS));
}

/**
 * The notice for owners and admins. Only the first call after a start waits
 * for GitHub (the header loads it on its own, never blocking a page); later
 * calls get the stored answer and refresh it in the background when old.
 * Null when the check is off or the running version is already the latest.
 */
export async function getUpdateNotice(now = new Date(), fetchImpl = fetch) {
  if (!isReleaseCheckActive()) return null;
  if (!state) {
    await runReleaseCheck(fetchImpl, now);
  } else if (isStale(now)) {
    runReleaseCheck(fetchImpl, now).catch(() => {});
  }
  if (state?.latestVersion && state.releaseUrl && isNewerVersion(state.latestVersion, currentVersion())) {
    return { version: state.latestVersion, url: state.releaseUrl, currentVersion: currentVersion() };
  }
  return null;
}

export function resetReleaseCheckForTests() {
  state = null;
  inFlight = null;
}
