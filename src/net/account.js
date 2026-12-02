// The account client. Signs the browser in as a guest through the Worker API (server/), keeps the
// name and look in sync with the account, and uploads local progress once when the server save is empty.
// Every call fails soft: without the API (a static server, an outage) the game stays local-only.
import { store } from '../core/store.js';
import { note } from '../core/diag.js';
import { API, PROTOCOL, SAVE_KEYS, SAVE_SHAPE, SIGNIN_PARAM, cleanName, cleanLook } from './protocol.js';

export const account = { online: false, id: null, email: null, signedIn: false };
const listeners = new Set();
const changed = () => { for (const fn of listeners) fn(account); };

/** Calls fn(account) whenever the session or its email changes. */
export function onAccount(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function call(method, path, body, headers = {}) {
  const res = await fetch(API + path, {
    method,
    credentials: 'same-origin',
    keepalive: method !== 'GET' && body !== undefined && JSON.stringify(body).length < 60000,
    headers: { 'X-UBCSim-Protocol': String(PROTOCOL), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = /json/.test(res.headers.get('Content-Type') || '') ? await res.json().catch(() => null) : null;
  return { status: res.status, ok: res.ok && !!data, data };
}

/** The local game progress as a save blob, or null when there is none yet. */
export function localSave() {
  const keys = {};
  for (const k of SAVE_KEYS) {
    const v = store.get(k, undefined);
    if (v !== undefined && v !== null) keys[k] = v;
  }
  return Object.keys(keys).length ? { v: SAVE_SHAPE, keys } : null;
}

async function importLocal() {
  const blob = localSave();
  if (!blob) return;
  const r = await call('PUT', '/save', blob, { 'If-Match': '"0"' });
  if (r.ok) note('info', 'account: imported local progress', { version: r.data.version, dropped: r.data.dropped });
  else if (r.status !== 412) note('warn', 'account: import failed', { status: r.status });
}

let profileTimer = 0, profileBody = null;

async function pushProfile() {
  clearTimeout(profileTimer);
  profileTimer = 0;
  const body = profileBody;
  profileBody = null;
  if (!body || !account.online) return;
  const r = await call('PUT', '/profile', body).catch(() => null);
  if (r?.ok) store.set('profile', { ...store.get('profile', null), dirty: false });
}

/** Queues the avatar's name and look for the account. Local storage stays the copy the game reads. */
export function saveProfile(look) {
  const name = cleanName(look?.name), clean = cleanLook(look);
  if (!name && !clean) return;
  store.set('profile', { ...store.get('profile', null), dirty: true });
  profileBody = { ...(name ? { name } : {}), ...(clean ? { look: clean } : {}) };
  if (!profileTimer) profileTimer = setTimeout(pushProfile, 1000);
}

addEventListener('pagehide', () => { if (profileTimer) pushProfile(); });

/** Mails a sign-in link for the email. Resolves with 'sent', 'bad_email', 'rate_limited' or 'failed'. */
export async function requestLink(email) {
  const r = await call('POST', '/auth/email', { email }).catch(() => null);
  if (r?.ok) return 'sent';
  return ['bad_email', 'rate_limited'].includes(r?.data?.error) ? r.data.error : 'failed';
}

/** Uses a sign-in link token from the page URL, if there is one, and strips it from the address bar. */
async function consumeLink() {
  const url = new URL(location.href);
  const token = url.searchParams.get(SIGNIN_PARAM);
  if (!token) return;
  url.searchParams.delete(SIGNIN_PARAM);
  history.replaceState(history.state, '', url);
  const r = await call('POST', '/auth/consume', { token });
  if (!r.ok) {
    note('warn', 'account: sign-in link refused', { error: r.data?.error });
    account.linkError = r.data?.error || 'failed';
    return;
  }
  account.signedIn = true;
  store.set('profile', { ...store.get('profile', null), dirty: false });
}

/**
 * Starts or resumes the session. Resolves with the account's look (name included) when the server copy
 * should replace the local one, else null. Never rejects.
 */
export async function connect() {
  try {
    await consumeLink();
    const r = await call('POST', '/session');
    if (!r.ok) throw new Error('session ' + r.status);
    const { account: acc, save } = r.data;
    Object.assign(account, { online: true, id: acc.id, email: acc.email });
    changed();
    if (!save.version) importLocal().catch(() => {});
    const local = store.get('look', null);
    if (store.get('profile', null)?.dirty || !acc.name || !acc.look) {
      if (local) saveProfile(local);
      return null;
    }
    const remote = { ...acc.look, name: acc.name };
    const same = local && Object.keys(remote).every((k) => local[k] === remote[k]);
    return same ? null : remote;
  } catch (err) {
    note('warn', 'account: offline, progress stays on this device', { error: String(err?.message || err) });
    return null;
  }
}
