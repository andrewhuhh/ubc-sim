import { note } from './diag.js';
import { allowLeave } from './keyguard.js';

const URL_ = new URL('version.json', location.href);
const EVERY = 5 * 60 * 1000;
const MIN_GAP = 30 * 1000;

async function fetchVersion() {
  try {
    const res = await fetch(URL_, { cache: 'no-store' });
    if (!res.ok) return null;
    const v = await res.json();
    return typeof v?.sha === 'string' ? v : null;
  } catch {
    return null;
  }
}

export const build = { sha: null, short: 'dev', built: null };

let gone = () => {
  allowLeave();
  globalThis.bootRetry?.();
};

export const releaseGone = () => gone();

export const versionLabel = () => (build.sha ? build.short + (build.built ? ' · ' + build.built.slice(0, 16).replace('T', ' ') + ' UTC' : '') : 'dev');

export async function loadVersion() {
  const v = await fetchVersion();
  if (v) Object.assign(build, { sha: v.sha, short: v.short || v.sha.slice(0, 7), built: v.built || null });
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
  setInterval(() => check(false), EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  addEventListener('focus', () => check(false));
  return () => check(true);
}
