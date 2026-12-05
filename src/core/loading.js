import { allowLeave } from './keyguard.js';
import { releaseGone } from './version.js';
const RESUME_KEY = 'ubcsim.resume';

export function setProgress(p) {
  document.documentElement.style.setProperty('--load', Math.min(1, p).toFixed(3));
}

export function setStage(text) {
  const el = document.querySelector('#backdrop .bd-stage');
  if (el) el.textContent = text;
}

export function loaded() {
  document.getElementById('backdrop').classList.add('ready');
}

/** Fades the backdrop still and its loop out over the live title shot, keeping the title; the loop stops once hidden. */
export function reveal() {
  const el = document.getElementById('backdrop'), v = el?.querySelector('video');
  el?.classList.add('live');
  v?.parentElement.addEventListener('transitionend', (e) => e.target === v.parentElement && v.pause());
}

let files = null;
const listed = (id) => JSON.parse(document.getElementById(id)?.textContent || '{}');

/** The URL this release serves a source path from: its content-hashed copy when the page lists one (tools/pin-release.mjs). */
export function releaseUrl(url) {
  files ??= { ...listed('release-files'), ...listed('release-workers') };
  return files[url] || url;
}

export async function fetchRelease(url, optional = false) {
  const res = await fetch(releaseUrl(url));
  if (res.status !== 410) return res;
  releaseGone(optional);
  throw Object.assign(new Error(url + ': this page\'s release was replaced'), { gone: true });
}

export async function fetchJSON(url, from, to) {
  const res = await fetchRelease(url);
  const length = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !length) return res.json();
  const total = res.headers.get('content-encoding') ? length * 3.5 : length;
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    setProgress(from + (to - from) * Math.min(0.98, got / total));
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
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
