// Bans. A ban names an account (guest or signed in), the session it came from and that session's salted IP hash
// (server/session.js ipHash). requireSession refuses a banned account everywhere (every write, every socket), POST
// /api/session answers 403 banned with { ban } so the client shows the notice, and a new guest from the ban's IP hash
// is refused for BAN.ipDays. banAccount is the one write path (admin route here; autoban calls it from server code):
// it closes the account's live sockets with BAN.kick, hides its live posters (status 'banned', restored on unban) and,
// unless quiet, posts a system line from net/banlines.js to every room the Presence object knows of.
import { BAN, HOME_ROOM, unitRoom, regionName, raceName, cleanCode } from '../src/net/protocol.js';
import { BAN_LINES } from '../src/net/banlines.js';
import { COURSES } from '../src/activities/races/coursedata.js';
import { HttpError, json, readJson } from './http.js';
import { requireAdmin } from './posters.js';
import { presence } from './social.js';

const DAY = 86400000;
const BASE_ROOMS = ['world', 'world-downtown'];

/**
 * Bans an account: { ms } (null or absent = permanent), { reason } (shown only to the banned player), { quiet } (no
 * announcement). A new ban replaces an active one. Returns the ban row's public fields.
 */
export async function banAccount(env, accountId, { ms = null, reason = '', quiet = false } = {}, now = Date.now()) {
  const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acct) throw new HttpError(404, 'not_found');
  if (ms != null && !(Number.isSafeInteger(ms) && ms > 0)) throw new HttpError(400, 'bad_duration');
  const why = String(reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, BAN.reasonMax);
  const last = await env.DB.prepare('SELECT token_hash, ip_hash FROM sessions WHERE account_id = ? ORDER BY created_at DESC LIMIT 1').bind(accountId).first();
  const until = ms == null ? null : now + ms;
  await env.DB.batch([
    env.DB.prepare('UPDATE bans SET lifted_at = ? WHERE account_id = ? AND lifted_at IS NULL').bind(now, accountId),
    env.DB.prepare('INSERT INTO bans (account_id, session_hash, ip_hash, reason, issued_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(accountId, last?.token_hash ?? null, last?.ip_hash ?? null, why, now, until),
    env.DB.prepare("UPDATE posters SET status = 'banned' WHERE account_id = ? AND status = 'live'").bind(accountId),
  ]);
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % BAN_LINES.length;
  await enforce(env, accountId, quiet ? null : { name: acct.name || 'A student', n });
  return { account: accountId, code: acct.code, name: acct.name, until, reason: why, announced: !quiet };
}

/** Lifts the account's active ban and puts back the posters the ban hid. Returns whether there was one. */
export async function liftBan(env, accountId, now = Date.now()) {
  const [r] = await env.DB.batch([
    env.DB.prepare('UPDATE bans SET lifted_at = ? WHERE account_id = ? AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)').bind(now, accountId, now),
    env.DB.prepare("UPDATE posters SET status = 'live' WHERE account_id = ? AND status = 'banned'").bind(accountId),
  ]);
  return r.meta.changes > 0;
}

/**
 * Closes the account's sockets everywhere it can be: Presence, its room's Region (and the base rooms and its unit),
 * Casino and Race objects, and posts `notice` ({ name, n }) to every room Presence has a player in. Never throws.
 */
async function enforce(env, accountId, notice) {
  let seen = { room: null, rooms: [] };
  try {
    seen = await presence(env).ban(accountId);
  } catch (err) {
    console.error('ban presence', err);
  }
  const rooms = new Set([...BASE_ROOMS, ...seen.rooms.filter((r) => !r.startsWith(HOME_ROOM))]);
  const mine = new Set([...BASE_ROOMS, ...(seen.room && !seen.room.startsWith(HOME_ROOM) ? [seen.room] : [])]);
  const calls = [];
  for (const room of rooms) calls.push(env.REGION.get(env.REGION.idFromName(regionName(room))).ban(accountId, notice));
  calls.push(env.REGION.get(env.REGION.idFromName(regionName(unitRoom(accountId)))).ban(accountId, null));
  for (const room of mine) {
    calls.push(env.CASINO.get(env.CASINO.idFromName(room)).ban(accountId));
    for (const c of COURSES) calls.push(env.RACE.get(env.RACE.idFromName(raceName(room, c.id))).ban(accountId));
  }
  for (const r of await Promise.allSettled(calls)) if (r.status === 'rejected') console.error('ban kick', r.reason);
}

/** An account by friend code or account id, or a 404. */
async function target(env, body) {
  const code = cleanCode(body?.code);
  const row = code ? await env.DB.prepare('SELECT id FROM accounts WHERE code = ?').bind(code).first()
    : typeof body?.id === 'string' && body.id.length <= 64 ? await env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(body.id).first() : null;
  if (!row) throw new HttpError(404, 'not_found');
  return row.id;
}

/** GET /api/admin/bans: active bans, then the latest lifted or expired ones, newest first. */
export async function adminBans(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const { results } = await env.DB.prepare(
    'SELECT b.id, b.account_id, a.name, a.code, b.reason, b.issued_at, b.expires_at, b.lifted_at, (b.lifted_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > ?)) AS active ' +
      'FROM bans b JOIN accounts a ON a.id = b.account_id ORDER BY active DESC, b.issued_at DESC LIMIT 200',
  ).bind(now).all();
  return json({ bans: results.map((b) => ({ ...b, active: !!b.active })) });
}

/** POST /api/admin/bans: { action: 'ban', code | id, ms?, reason?, quiet? } or { action: 'unban', code | id }. */
export async function adminBan(request, env) {
  await requireAdmin(request, env);
  const body = await readJson(request);
  const id = await target(env, body);
  if (body.action === 'ban') return json({ ban: await banAccount(env, id, { ms: body.ms ?? null, reason: body.reason, quiet: body.quiet === true }) }, 201);
  if (body.action === 'unban') return json({ lifted: await liftBan(env, id) });
  throw new HttpError(400, 'bad_action');
}

/**
 * GET /api/admin/players?q=: accounts whose friend code is q or whose name contains it, most recently seen first,
 * with what tells them apart: when they were last seen and saved, chat reports against them, direct messages sent
 * this week and any active ban.
 */
export async function adminPlayers(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 40);
  if (!q) throw new HttpError(400, 'bad_query');
  const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const { results } = await env.DB.prepare(
    'SELECT a.id, a.code, a.name, a.email IS NOT NULL AS signed_in, a.created_at, ' +
      '(SELECT MAX(created_at) FROM sessions WHERE account_id = a.id) AS seen, ' +
      '(SELECT updated_at FROM saves WHERE account_id = a.id) AS saved, ' +
      "(SELECT COUNT(*) FROM anomalies WHERE kind = 'chat_report' AND json_extract(detail, '$.about') = a.id) AS reports, " +
      '(SELECT COUNT(*) FROM messages WHERE from_id = a.id AND created_at > ?) AS dms, ' +
      '(SELECT expires_at FROM bans WHERE account_id = a.id AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1) AS ban_until, ' +
      '(SELECT COUNT(*) FROM bans WHERE account_id = a.id AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)) AS banned ' +
      "FROM accounts a WHERE a.code = ? OR a.name LIKE ? ESCAPE '\\' ORDER BY seen DESC LIMIT 25",
  ).bind(now - 7 * DAY, now, now, q.toUpperCase(), like).all();
  return json({ players: results.map((p) => ({ ...p, signed_in: !!p.signed_in, banned: !!p.banned })) });
}

/** GET /api/admin/reports?days=7: chat reports, newest first, with the reporter and the reported player and their lines. */
export async function adminReports(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7));
  const { results } = await env.DB.prepare(
    "SELECT n.id, n.at, n.detail, a.name AS by_name, a.code AS by_code FROM anomalies n JOIN accounts a ON a.id = n.account_id WHERE n.kind = 'chat_report' AND n.at > ? ORDER BY n.at DESC LIMIT 100",
  ).bind(now - days * DAY).all();
  return json({
    reports: results.map((r) => {
      let d = {};
      try { d = JSON.parse(r.detail); } catch {}
      return { id: r.id, at: r.at, by: { name: r.by_name, code: r.by_code }, about: { name: d.name, code: d.code }, lines: d.lines || [], dms: d.dms || [] };
    }),
  });
}
