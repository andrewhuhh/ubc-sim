// The account client. Signs the browser in as a guest through the Worker API (server/), keeps the
// name and look in sync with the account. Game progress syncs through net/saves.js once connect() is online.
// Every call fails soft: without the API (a static server, an outage) the game stays local-only.
import { store } from '../core/store.js';
import { note } from '../core/diag.js';
import { API, PROTOCOL, BAN, SIGNIN_PARAM, FIT_KEYS, cleanName, cleanLook, placeholderName } from './protocol.js';
import { nameVerdict } from './namefilter.js';
import { serverClock } from '../core/realtime.js';
import { pageArrival } from './arrival.js';
import { forceSky } from '../core/gametime.js';

export const account = { online: false, lost: false, id: null, email: null, name: null, renameAt: 0, signedIn: false, confirmedLook: false, created: false, banned: null, role: null, contributor: false, staff: new Set(), roles: new Map(), contributors: new Set(), chatOpenAt: 0 };
const listeners = new Set();
const changed = () => { for (const fn of listeners) fn(account); };

/** Calls fn(account) whenever the session or its email changes. */
export function onAccount(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The server's clock in ms (frenzies and breaches run on it), fed by API answers' X-Server-Time stamps and the casino socket. */
export const serverNow = () => serverClock.now();

export function needsOnboarding(localLook) {
  return !localLook && !store.get('profile', null)?.onboarded && !account.confirmedLook;
}

/** Calls the API. Resolves with { status, ok, data }; rejects only when the request can't be made. */
export async function call(method, path, body, headers = {}) {
  const sent = Date.now();
  const res = await fetch(API + path, {
    method,
    credentials: 'same-origin',
    keepalive: method !== 'GET' && body !== undefined && JSON.stringify(body).length < 60000,
    headers: { 'X-UBCSim-Protocol': String(PROTOCOL), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const stamp = Number(res.headers.get('X-Server-Time')), date = Date.parse(res.headers.get('Date') || '');
  if (stamp > 0) serverClock.sample(sent, stamp, Date.now());
  else if (date) serverClock.sample(sent, date + 500, Date.now(), 500);
  const data = /json/.test(res.headers.get('Content-Type') || '') ? await res.json().catch(() => null) : null;
  if (res.status === 403 && data?.error === 'banned' && account.online) location.reload();
  return { status: res.status, ok: res.ok && !!data, data };
}

/** A socket closed with BAN.kick: the account was banned, so the page reloads into the ban letter (ui/shell.js). */
export function kicked(code) {
  if (code !== BAN.kick) return false;
  location.reload();
  return true;
}

let profileTimer = 0, profileBody = null;

async function pushProfile() {
  clearTimeout(profileTimer);
  profileTimer = 0;
  const body = profileBody;
  profileBody = null;
  if (!body || !account.online) return;
  let r = await call('PUT', '/profile', body).catch(() => null);
  if (r?.status === 400 && body.name && body.look && /name/.test(r.data?.error)) r = await call('PUT', '/profile', { look: body.look }).catch(() => null);
  if (!r?.ok) return;
  store.set('profile', { ...store.get('profile', null), dirty: false });
  named(r.data.account);
}

/** A draft name (server/names.js: generated, or picked before the player started) is not the player's own yet, so here the account has none. */
const ownName = (acc) => (acc.draft ? null : acc.name);

function named(acc) {
  account.name = ownName(acc);
  account.renameAt = acc.renameAt || 0;
  changed();
}

/**
 * Queues the avatar's look for the account, with its name only while the account has none yet (the free first name;
 * later names go through rename). Local storage stays the copy the game reads.
 */
export function saveProfile(look) {
  const name = placeholderName(account.name) && !placeholderName(look?.name) && cleanName(look?.name), clean = cleanLook(look);
  if (!name && !clean) return;
  store.set('profile', { ...store.get('profile', null), dirty: true });
  profileBody = { ...(name ? { name } : {}), ...(clean ? { look: clean, fitKeys: FIT_KEYS.length } : {}) };
  if (!profileTimer) profileTimer = setTimeout(pushProfile, 1000);
}

/**
 * Asks the server for a new name. Resolves { ok, name } or { ok: false, error } with error bad_name, name_blocked,
 * name_cooldown (account.renameAt then says until when) or failed. draft saves it as a draft (before the player starts:
 * others see it, the player may still change it freely, and saveProfile confirms it). Offline the name stays on this device.
 * A name the filter here refuses still goes to the server as a dry check, which keeps the record of refused names.
 * Online, a staff look-alike is left to the server, which lets an admin account pick one.
 */
export async function rename(raw, draft = false) {
  const name = cleanName(raw);
  if (!name) return { ok: false, error: 'bad_name' };
  if (placeholderName(name)) return { ok: false, error: 'name_blocked' };
  const refused = nameVerdict(name);
  if (refused && !(refused.rule === 'staff' && account.online)) {
    if (account.online) call('PUT', '/profile', { name, dry: true }).catch(() => null);
    return { ok: false, error: 'name_blocked' };
  }
  if (!account.online) return { ok: true, name };
  const r = await call('PUT', '/profile', draft ? { name, draft } : { name }).catch(() => null);
  if (!r?.ok) {
    if (r?.data?.retryAt) account.renameAt = r.data.retryAt;
    return { ok: false, error: r?.data?.error || 'failed' };
  }
  named(r.data.account);
  return { ok: true, name: r.data.account.name };
}

/**
 * Saves profile header extras ({ bio?, tint?, showcase? }, player/carddata.js). Resolves { ok, card } with the card as
 * others now see it, or { ok: false, error }: bad_bio, bio_blocked, bio_cooldown, bad_tint, locked, bad_showcase,
 * not_owned or failed.
 */
export async function saveCard(body) {
  if (!account.online) return { ok: false, error: 'failed' };
  const r = await call('PUT', '/profile', body).catch(() => null);
  return r?.ok ? { ok: true, card: r.data.card } : { ok: false, error: r?.data?.error || 'failed' };
}

addEventListener('pagehide', () => { if (profileTimer) pushProfile(); });

/** Mails a sign-in link for the email. Resolves with 'sent', 'bad_email', 'rate_limited' or 'failed'. */
export async function requestLink(email) {
  const r = await call('POST', '/auth/email', { email }).catch(() => null);
  if (r?.ok) return 'sent';
  return ['bad_email', 'rate_limited'].includes(r?.data?.error) ? r.data.error : 'failed';
}

/**
 * Ends this browser's session on the server and forgets the account's name and look here. Resolves true once it
 * ended; the caller reloads, and the next connect() starts a new guest. net/saves.js signOut() calls it.
 */
export async function logout() {
  const r = await call('POST', '/auth/logout').catch(() => null);
  if (!r?.ok) return false;
  clearTimeout(profileTimer);
  profileTimer = 0;
  profileBody = null;
  for (const k of ['look', 'profile', 'friendPins', 'known']) store.del(k);
  store.set('fresh', true);
  Object.assign(account, { online: false, id: null, email: null, name: null, renameAt: 0, signedIn: false, confirmedLook: false, chatOpenAt: 0 });
  return true;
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

let session = null, lost = null;

/**
 * Sets what happens when this browser had an email's account and its session is gone (POST /api/session 409
 * session_lost): fn() resolves 'retry' once the player has signed in again (a link opened in another tab), or 'fresh'
 * when they chose a new guest. Until it resolves no account is made. Without one the page stays offline.
 */
export function onSessionLost(fn) {
  lost = fn;
}

/**
 * Starts or resumes the session, once per page: the shell starts it and main.js shares the result. Resolves with the
 * account's look (name included) when the server copy should replace the local one, else null. Never rejects.
 */
export function connect() {
  return (session ??= open());
}

async function open() {
  try {
    await consumeLink();
    const device = store.get('device', null);
    const start = (how) => call('POST', '/session', pageArrival(), { ...(typeof device === 'string' ? { 'X-Device': device } : {}), ...(how ? { 'X-Session': how } : {}) });
    let r = await start(store.get('fresh', false) ? 'fresh' : store.get('known', null)?.email ? 'known' : null);
    while (r.status === 409 && r.data?.error === 'session_lost' && lost) {
      account.lost = true;
      r = await start((await lost()) === 'fresh' ? 'fresh' : store.get('known', null)?.email ? 'known' : null);
    }
    account.lost = false;
    if (typeof r.data?.device === 'string') store.set('device', r.data.device);
    if (r.status === 403 && r.data?.error === 'banned') {
      account.banned = r.data.ban || {};
      return null;
    }
    if (!r.ok) throw new Error('session ' + r.status);
    const { account: acc } = r.data, name = ownName(acc);
    account.confirmedLook = !placeholderName(name) && !!acc.look;
    Object.assign(account, { online: true, created: r.data.created === true, id: acc.id, email: acc.email, name, renameAt: acc.renameAt || 0, role: acc.role || null, staff: new Set(Array.isArray(r.data.staff) ? r.data.staff : []), roles: new Map(Object.entries(r.data.roles && typeof r.data.roles === 'object' ? r.data.roles : {})), contributor: acc.contributor === true, contributors: new Set(Array.isArray(r.data.contributors) ? r.data.contributors : []), chatOpenAt: acc.chatOpenAt || 0 });
    store.set('known', { id: acc.id, email: !!acc.email });
    store.del('fresh');
    forceSky(r.data.sky);
    changed();
    const local = store.get('look', null);
    if ((local && store.get('profile', null)?.dirty) || !name || !acc.look) {
      if (local) saveProfile(local);
      return local && name && local.name !== name ? { ...local, name } : null;
    }
    const remote = { ...acc.look, name };
    const same = local && Object.keys(remote).every((k) => local[k] === remote[k]);
    return same ? null : remote;
  } catch (err) {
    note('warn', 'account: offline, progress stays on this device', { error: String(err?.message || err) });
    return null;
  }
}
