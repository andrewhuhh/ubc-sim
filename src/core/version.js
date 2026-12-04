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
  const v = await fetchVersion();
  const pinned = /\/r\/([0-9a-f]{7,40})\//.exec(document.baseURI)?.[1];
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
