// Bans and mutes. A mute (kind 'mute') stops room chat, party chat, DMs and voice (proximity, the party call and friend
// calls: their signalling stops and the other side hangs up), live and on reconnect, with no announcement. A ban names
// an account (guest or signed in), the session it came from, that session's device id and, off the shared networks in
// server/modconfig.js, its salted IP hash (server/session.js ipHash). requireSession refuses a banned account
// everywhere (every write, every socket), POST /api/session answers 403 banned with { ban } so the client shows the
// notice, to the account and to every session from the device, and a new guest from the ban's IP hash is refused for
// at most BAN.ipDays. A timeout is a quiet ban for a time. banAccount is the one write path (admin route here; autoban
// calls it from server code): it closes the account's live sockets with BAN.kick, hides its live posters (status
// 'banned', restored on unban) and, unless quiet, posts a system line from net/banlines.js to every room the
// Presence object knows of.
import { BAN, STAFF, HOME_ROOM, unitRoom, regionName, raceName } from '../src/net/protocol.js';
import { BAN_LINES } from '../src/net/banlines.js';
import { regionOf } from './rt.js';
import { COURSES } from '../src/activities/races/coursedata.js';
import { HttpError, json, readJson } from './http.js';
import { requireRole, requireAdmin, guard, audit, target } from './staff.js';
import { staffAlert } from './alerts.js';
import { activeBan, ipBlockable } from './session.js';
import { presence } from './social.js';

const DAY = 86400000;
const BASE_ROOMS = ['world'];

/**
 * Bans an account: { ms } (null or absent = permanent), { reason } (shown only to the banned player), { quiet } (no
 * announcement), { actor } (who issued it: 'key', 'auto' or an admin's account id). A new ban replaces an active one.
 * Returns the row id and public fields; `kicked` is false when an object was still on old code (just after a deploy:
 * Cloudflare defers Durable Object code updates up to 5 minutes), and POST { action: 'kick' } should be retried.
 */
export async function banAccount(env, accountId, { ms = null, reason = '', quiet = false, actor = null } = {}, now = Date.now()) {
  const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acct) throw new HttpError(404, 'not_found');
  if (ms != null && !(Number.isSafeInteger(ms) && ms > 0)) throw new HttpError(400, 'bad_duration');
  const why = String(reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, BAN.reasonMax);
  const last = await env.DB.prepare('SELECT token_hash, ip_hash, device, asn FROM sessions WHERE account_id = ? ORDER BY created_at DESC LIMIT 1').bind(accountId).first();
  const until = ms == null ? null : now + ms;
  const ip = last && ipBlockable(last.asn) ? last.ip_hash : null;
  const [, row] = await env.DB.batch([
    env.DB.prepare("UPDATE bans SET lifted_at = ? WHERE account_id = ? AND kind = 'ban' AND lifted_at IS NULL").bind(now, accountId),
    env.DB.prepare("INSERT INTO bans (account_id, kind, actor, session_hash, ip_hash, device, reason, issued_at, expires_at) VALUES (?, 'ban', ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(accountId, actor, last?.token_hash ?? null, ip ?? null, last?.device ?? null, why, now, until),
    env.DB.prepare("UPDATE posters SET status = 'banned' WHERE account_id = ? AND status = 'live'").bind(accountId),
  ]);
  const told = quiet ? null : notice(acct);
  const kicked = await enforce(env, accountId, told);
  if (!kicked) await env.DB.prepare('UPDATE bans SET kick = ? WHERE id = ?').bind(JSON.stringify(told || {}), row.results[0].id).run();
  return { id: row.results[0].id, account: accountId, code: acct.code, name: acct.name, until, reason: why, announced: !quiet, kicked };
}

/** Lifts the account's active ban and puts back the posters the ban hid. Returns whether there was one. */
export async function liftBan(env, accountId, now = Date.now()) {
  const [r] = await env.DB.batch([
    env.DB.prepare("UPDATE bans SET lifted_at = ? WHERE account_id = ? AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)").bind(now, accountId, now),
    env.DB.prepare("UPDATE posters SET status = 'live' WHERE account_id = ? AND status = 'banned'").bind(accountId),
  ]);
  return r.meta.changes > 0;
}

/** The system line a ban posts: the player's name and a random line in net/banlines.js. */
const notice = (acct) => ({ name: acct.name || 'A student', n: crypto.getRandomValues(new Uint32Array(1))[0] % BAN_LINES.length });

/**
 * Mutes an account's room chat, party chat, DMs and voice for ms (null = permanent), replacing an active mute. Nobody is told
 * but the player, whose lines answer 'muted' with the end. { actor } as for banAccount. Returns the row id and fields.
 */
export async function muteAccount(env, accountId, { ms = null, reason = '', actor = null } = {}, now = Date.now()) {
  const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acct) throw new HttpError(404, 'not_found');
  if (ms != null && !(Number.isSafeInteger(ms) && ms > 0)) throw new HttpError(400, 'bad_duration');
  const why = String(reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, BAN.reasonMax);
  const until = ms == null ? null : now + ms;
  const [, row] = await env.DB.batch([
    env.DB.prepare("UPDATE bans SET lifted_at = ? WHERE account_id = ? AND kind = 'mute' AND lifted_at IS NULL").bind(now, accountId),
    env.DB.prepare("INSERT INTO bans (account_id, kind, actor, reason, issued_at, expires_at) VALUES (?, 'mute', ?, ?, ?, ?) RETURNING id").bind(accountId, actor, why, now, until),
  ]);
  await muteLive(env, accountId, until ?? -1);
  return { id: row.results[0].id, account: accountId, code: acct.code, name: acct.name, until, reason: why };
}

/** Lifts the account's active mute. Returns whether there was one. */
export async function liftMute(env, accountId, now = Date.now()) {
  const r = await env.DB.prepare("UPDATE bans SET lifted_at = ? WHERE account_id = ? AND kind = 'mute' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)").bind(now, accountId, now).run();
  await muteLive(env, accountId, 0);
  return r.meta.changes > 0;
}

/**
 * Sets the mute on the account's live sockets: Presence (friend calls) and the Regions of the base rooms, its unit and
 * every room Presence knows (chat, proximity voice, the party call). Never throws.
 */
async function muteLive(env, accountId, until) {
  let seen = { room: null, rooms: [] };
  try {
    seen = await presence(env).mute(accountId, until).catch((err) => {
      console.error('mute presence', String(err));
      return presence(env).where(accountId);
    });
  } catch (err) {
    console.error('mute presence', String(err));
  }
  const rooms = new Set([...BASE_ROOMS, unitRoom(accountId), ...[seen.room, ...seen.rooms].filter((r) => r && !r.startsWith(HOME_ROOM))]);
  const calls = [...rooms].map((room) => env.REGION.get(env.REGION.idFromName(regionName(room))).mute(accountId, until));
  const visited = seen.pass && regionOf(env, seen.pass);
  if (visited) calls.push(visited.mute(accountId, until));
  for (const r of await Promise.allSettled(calls)) if (r.status === 'rejected') console.error('mute live', String(r.reason));
}

/**
 * Closes the account's sockets everywhere it can be: Presence, its room's Region (and the base rooms and its unit),
 * Casino and Race objects, and posts `notice` ({ name, n }) to every room Presence has a player in. `close` is the
 * close code (BAN.kick, or STAFF.kick.close for a staff kick). Never throws; resolves false when any object refused
 * the call.
 */
async function enforce(env, accountId, notice, close = BAN.kick) {
  let seen = { room: null, rooms: null };
  try {
    seen = await presence(env).ban(accountId, close);
  } catch (err) {
    console.error('ban presence', String(err));
  }
  const rooms = new Set([...BASE_ROOMS, ...(seen.rooms || []).filter((r) => !r.startsWith(HOME_ROOM))]);
  const mine = new Set([...BASE_ROOMS, ...(seen.room && !seen.room.startsWith(HOME_ROOM) ? [seen.room] : [])]);
  const calls = [];
  for (const room of rooms) calls.push(env.REGION.get(env.REGION.idFromName(regionName(room))).ban(accountId, notice, close));
  calls.push(env.REGION.get(env.REGION.idFromName(regionName(unitRoom(accountId)))).ban(accountId, null, close));
  const visited = seen.pass && regionOf(env, seen.pass);
  if (visited) calls.push(visited.ban(accountId, null, close));
  for (const room of mine) {
    calls.push(env.CASINO.get(env.CASINO.idFromName(room)).ban(accountId, close));
    for (const c of COURSES) calls.push(env.RACE.get(env.RACE.idFromName(raceName(room, c.id))).ban(accountId, close));
  }
  let ok = !!seen.rooms;
  for (const r of await Promise.allSettled(calls)) {
    if (r.status === 'fulfilled') continue;
    ok = false;
    console.error('ban kick', String(r.reason));
  }
  return ok;
}

/**
 * The Worker's cron (server/index.js): re-runs the kick, and the announcement it still owes, for each active ban from the
 * last BAN.kickRetryMs whose kick didn't land, and clears it once every object took it.
 */
export async function retryKicks(env, now = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT id, account_id, kick FROM bans WHERE kick IS NOT NULL AND kind = 'ban' AND lifted_at IS NULL AND issued_at > ? AND (expires_at IS NULL OR expires_at > ?)",
  ).bind(now - BAN.kickRetryMs, now).all();
  for (const b of results) {
    let told = null;
    try { told = JSON.parse(b.kick); } catch {}
    if (await enforce(env, b.account_id, told && Number.isInteger(told.n) ? told : null)) await env.DB.prepare('UPDATE bans SET kick = NULL WHERE id = ?').bind(b.id).run();
  }
  return results.length;
}

/**
 * GET /api/admin/bans[?page=&active=1]: bans, mutes and timeouts, active first, then the latest lifted or expired ones,
 * newest first; with page, STAFF.page a page and `more` when another follows; active=1 keeps only active ones.
 */
export async function adminBans(request, env, now = Date.now()) {
  await requireRole(request, env, 'active');
  const q = new URL(request.url).searchParams;
  const paged = q.has('page'), n = Math.max(0, Math.min(1000, Math.floor(Number(q.get('page')) || 0)));
  const size = paged ? STAFF.page : 200;
  const { results } = await env.DB.prepare(
    'SELECT * FROM (SELECT b.id, b.kind, b.actor, b.account_id, a.name, a.code, b.reason, b.issued_at, b.expires_at, b.lifted_at, (b.lifted_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > ?)) AS active ' +
      'FROM bans b JOIN accounts a ON a.id = b.account_id)' + (q.get('active') === '1' ? ' WHERE active' : '') + ' ORDER BY active DESC, issued_at DESC LIMIT ? OFFSET ?',
  ).bind(now, size + 1, n * size).all();
  const bans = results.slice(0, size).map((b) => ({ ...b, active: !!b.active }));
  return json(paged ? { bans, page: n, more: results.length > size } : { bans });
}

/**
 * POST /api/admin/bans: { action: 'ban', code | id, ms?, reason?, quiet? }, { action: 'timeout', code | id, ms, reason? }
 * (a quiet ban for ms), { action: 'mute', code | id, ms?, reason? }, { action: 'unban' | 'unmute', code | id }, or { action: 'kick', code | id, quiet? } to close a banned account's
 * sockets again (and announce it unless quiet) when the ban answered kicked: false. Each is checked against the actor's
 * role (server/staff.js guard: a permanent or announced ban and lifting one takes 'ban'/'unban', a timeout 'timeout',
 * lifting it and a mute 'lift'), logged, and a ban or timeout alerted to Discord.
 */
export async function adminBan(request, env, now = Date.now()) {
  const actor = await requireRole(request, env);
  const body = await readJson(request);
  const acct = await target(env, body), id = acct.id;
  const ms = body.ms ?? null;
  if (body.action === 'ban') {
    await guard(env, actor, 'ban', acct, {}, now);
    const ban = await banAccount(env, id, { ms, reason: body.reason, quiet: body.quiet === true, actor: actor.id }, now);
    await audit(env, actor, 'ban', id, { ms, reason: ban.reason }, now);
    await staffAlert(env, acct, actor, { action: 'ban', ms, reason: ban.reason });
    return json({ ban }, 201);
  }
  if (body.action === 'timeout') {
    if (!Number.isSafeInteger(body.ms) || body.ms <= 0) throw new HttpError(400, 'bad_duration');
    await guard(env, actor, 'timeout', acct, { ms }, now);
    const ban = await banAccount(env, id, { ms, reason: body.reason, quiet: true, actor: actor.id }, now);
    await audit(env, actor, 'timeout', id, { ms, reason: ban.reason }, now);
    await staffAlert(env, acct, actor, { action: 'timeout', ms, reason: ban.reason });
    return json({ ban }, 201);
  }
  if (body.action === 'mute') {
    await guard(env, actor, 'mute', acct, { ms }, now);
    const mute = await muteAccount(env, id, { ms, reason: body.reason, actor: actor.id }, now);
    await audit(env, actor, 'mute', id, { ms, reason: mute.reason }, now);
    return json({ mute }, 201);
  }
  if (body.action === 'unban') {
    const ban = await activeBan(env, id);
    await guard(env, actor, ban && ban.expires_at != null ? 'lift' : 'unban', acct, { action: 'unban' }, now);
    const lifted = await liftBan(env, id, now);
    if (lifted) await audit(env, actor, 'unban', id, {}, now);
    return json({ lifted });
  }
  if (body.action === 'unmute') {
    await guard(env, actor, 'lift', acct, { action: 'unmute' }, now);
    const lifted = await liftMute(env, id, now);
    if (lifted) await audit(env, actor, 'unmute', id, {}, now);
    return json({ lifted });
  }
  if (body.action === 'kick') {
    await guard(env, actor, 'ban', acct, { action: 'kick' }, now);
    const ban = await activeBan(env, id);
    if (!ban) throw new HttpError(409, 'not_banned');
    const kicked = await enforce(env, id, body.quiet === true ? null : notice(acct));
    if (kicked) await env.DB.prepare('UPDATE bans SET kick = NULL WHERE id = ?').bind(ban.id).run();
    return json({ kicked });
  }
  throw new HttpError(400, 'bad_action');
}

/**
 * POST /api/admin/kick { code | id }: a staff kick (STAFF.can kick, on players ranked below the actor). Closes every
 * socket the player has (room, Presence and its calls, party, race, casino) with STAFF.kick.close and no ban. Their
 * client stays disconnected on one screen until they press Reconnect (net/kick.js), which nothing refuses. Counts toward the hourly cap, logged as 'kick';
 * the same staff member may kick the same player once per STAFF.kick.cooldown (429 cooldown with retryAt).
 */
export async function adminKick(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'kick');
  const acct = await target(env, await readJson(request));
  const last = await env.DB.prepare("SELECT MAX(at) AS at FROM staff_actions WHERE actor = ? AND action = 'kick' AND target = ? AND at > ?")
    .bind(actor.id, acct.id, now - STAFF.kick.cooldown).first('at');
  if (last != null) throw new HttpError(429, 'cooldown', { retryAt: last + STAFF.kick.cooldown });
  await guard(env, actor, 'kick', acct, {}, now);
  const kicked = await enforce(env, acct.id, null, STAFF.kick.close);
  await audit(env, actor, 'kick', acct.id, {}, now);
  return json({ kicked });
}

/**
 * GET /api/admin/players?q=: accounts whose friend code is q or whose name contains it, most recently seen first,
 * with what tells them apart: when they were last seen and saved, chat reports against them, direct messages sent
 * this week and any active ban or mute.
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
      "(SELECT expires_at FROM bans WHERE account_id = a.id AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1) AS ban_until, " +
      "(SELECT COUNT(*) FROM bans WHERE account_id = a.id AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)) AS banned, " +
      "(SELECT expires_at FROM bans WHERE account_id = a.id AND kind = 'mute' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1) AS mute_until, " +
      "(SELECT COUNT(*) FROM bans WHERE account_id = a.id AND kind = 'mute' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)) AS muted " +
      "FROM accounts a WHERE a.code = ? OR a.name LIKE ? ESCAPE '\\' ORDER BY seen DESC LIMIT 25",
  ).bind(now - 7 * DAY, now, now, now, now, q.toUpperCase(), like).all();
  return json({ players: results.map((p) => ({ ...p, signed_in: !!p.signed_in, banned: !!p.banned, muted: !!p.muted })) });
}

/**
 * GET /api/admin/reports?days=7: chat reports, newest first, with the reporter and the reported player and their lines:
 * `log` the lines from the server's chat log (server/chatlog.js) with the original text of replaced ones, when the
 * report has them, and `lines` the text as it went out (or as the reporter's client sent it, for older reports).
 */
export async function adminReports(request, env, now = Date.now()) {
  await requireRole(request, env, 'reports');
  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7));
  const { results } = await env.DB.prepare(
    "SELECT n.id, n.at, n.detail, a.name AS by_name, a.code AS by_code FROM anomalies n JOIN accounts a ON a.id = n.account_id WHERE n.kind = 'chat_report' AND n.at > ? ORDER BY n.at DESC LIMIT 100",
  ).bind(now - days * DAY).all();
  return json({
    reports: results.map((r) => {
      let d = {};
      try { d = JSON.parse(r.detail); } catch {}
      return { id: r.id, at: r.at, by: { name: r.by_name, code: r.by_code }, about: { name: d.name, code: d.code }, reason: d.reason ?? null, note: d.note || '', lines: d.lines || [], log: d.log || [], dms: d.dms || [] };
    }),
  });
}
