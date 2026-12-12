import { allowLeave } from './keyguard.js';
import { releaseGone } from './version.js';
import { stageEnd, setPart } from './bootclock.js';
const RESUME_KEY = 'ubcsim.resume';

/** How far the current boot stage (core/bootclock.js) is, 0 to 1, where a step can count its own work (tiles fetched). */
export const setProgress = setPart;

export function loaded() {
  stageEnd('finish');
  document.getElementById('backdrop').classList.add('ready');
}

/** Fades the backdrop still out over the live title shot, keeping the title. */
export function reveal() {
  document.getElementById('backdrop')?.classList.add('live');
}

let files = null;
const listed = (id) => JSON.parse(document.getElementById(id)?.textContent || '{}');

/** The URL this release serves a source path from: its content-hashed copy when the page lists one (tools/pin-release.mjs). */
export function releaseUrl(url) {
  files ??= { ...listed('release-files'), ...listed('release-workers') };
  return files[url] || url;
}

export async function fetchRelease(url, optional = false, init = undefined) {
  const res = await fetch(releaseUrl(url), init);
  if (res.status !== 410) return res;
  releaseGone(optional);
  throw Object.assign(new Error(url + ': this page\'s release was replaced'), { gone: true });
}

export function takeResume() {
  try {
    const v = JSON.parse(sessionStorage.getItem(RESUME_KEY));
    sessionStorage.removeItem(RESUME_KEY);
    return v && Number.isFinite(v.x) && Number.isFinite(v.z) && Number.isFinite(v.heading) ? v : null;
  } catch {
    return null;
  }
}

export function reloadAt(where) {
  allowLeave();
  try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(where)); } catch {}
  location.reload();
}

export function guardContext(canvas, where) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (document.getElementById('gl-lost')) return;
    const el = document.createElement('div');
    el.id = 'gl-lost';
    el.innerHTML = '<div class="ui-card"><p><b>The 3D view was paused.</b></p><p>The browser reclaimed graphics memory, which phones do when a game is in the background or gets too big. Reload to carry on from where you were.</p><button type="button" class="ui-btn primary">Reload</button></div>';
    el.querySelector('button').addEventListener('click', () => reloadAt(where()));
    document.body.append(el);
  });
}
