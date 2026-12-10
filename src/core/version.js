import { note } from './diag.js';
import { allowLeave } from './keyguard.js';

const EVERY = 5 * 60 * 1000;
const MIN_GAP = 30 * 1000;

async function fetchVersion() {
  try {
    const res = await fetch(new URL('version.json', location.href), { cache: 'no-store' });
    if (!res.ok) return null;
    const v = await res.json();
    return typeof v?.sha === 'string' ? v : null;
  } catch {
    return null;
  }
}

export const build = { sha: null, short: 'dev', built: null };

/** The first version.json of this page, fetched once: the shell asks at its start and loadVersion reads the same answer. */
let first = null;
const firstVersion = () => (first ??= fetchVersion());
/** The release this page is pinned to (its <base>), or null on an unpinned page. */
export const pageSha = () => /\/r\/([0-9a-f]{7,40})\//.exec(document.baseURI)?.[1];
const FRESH_KEY = 'ubcsim.fresh', FRESH_MS = 1500;

/**
 * Whether this page is a release the site has replaced (a tab Safari restored from its cache boots the old build from
 * cached files, then the live one: two full loads back to back), asked before anything boots. True at most once a tab
 * (sessionStorage), so a lagging edge can't loop it; false when version.json fails or takes over FRESH_MS.
 */
export async function replacedRelease() {
  const pinned = pageSha();
  if (!pinned) return false;
  const v = await Promise.race([firstVersion(), new Promise((r) => setTimeout(r, FRESH_MS, null))]);
  if (!v || v.sha === pinned) return false;
  try {
    if (sessionStorage.getItem(FRESH_KEY)) return false;
    sessionStorage.setItem(FRESH_KEY, pinned);
  } catch {
    return false;
  }
  return true;
}

let stale = false;
let gone = (optional) => {
  if (optional) return void (stale = true);
  allowLeave();
  globalThis.bootRetry?.();
};

/** A file of this page's release is gone. Before watchVersion a required file reloads the page; an optional one waits for the update prompt. */
export const releaseGone = (optional = false) => gone(optional);

export const versionLabel = () => (build.sha ? build.short + (build.built ? ' · ' + build.built.slice(0, 16).replace('T', ' ') + ' UTC' : '') : 'dev');

export async function loadVersion() {
  const v = await firstVersion();
  const pinned = pageSha();
  if (v && pinned && v.sha !== pinned) {
    stale = true;
    Object.assign(build, { sha: pinned, short: pinned.slice(0, 7), built: null });
  } else if (v) Object.assign(build, { sha: v.sha, short: v.short || v.sha.slice(0, 7), built: v.built || null });
  note('page', 'build ' + versionLabel());
  return build;
}

export function watchVersion(onNewer) {
  if (!build.sha) return () => {};
  let at = 0, told = false;
  const check = async (force) => {
    const now = performance.now();
    if (told || (!force && now - at < MIN_GAP)) return;
    at = now;
    const v = await fetchVersion();
    if (!v || v.sha === build.sha || told) return;
    told = true;
    note('page', 'new build deployed: ' + (v.short || v.sha.slice(0, 7)) + ' (running ' + build.short + ')');
    onNewer(v);
  };
  gone = () => check(true);
  if (stale) check(true);
  setInterval(() => check(false), EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  addEventListener('focus', () => check(false));
  return () => check(true);
}
