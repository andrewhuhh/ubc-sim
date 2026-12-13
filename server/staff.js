// Staff roles (accounts.role: STAFF in src/net/protocol.js, helper < mod < admin). requireRole gates every moderation
// route by permission; a staff action then passes `guard` (only on players ranked below the actor; within the role's
// hourly cap, STAFF.caps, past which it is refused and Discord told) and is written to staff_actions with the actor and
// the role they held. Also the Mod app's own routes: the report queue (open chat reports grouped by player, resolve or
// dismiss), the audit log, promoting and demoting staff, finding players and locating online ones.
import { STAFF, CHATLOG, staffRank, staffCan, cleanCode, cleanEmail } from '../src/net/protocol.js';
import { HttpError, json, readJson, sha256 } from './http.js';
import { findSession } from './session.js';
import { capAlert, auditAlert } from './alerts.js';
import { presence } from './social.js';

const HOUR = 3600e3, DAY = 24 * HOUR;
const COUNTED = new Set(['mute', 'timeout', 'ban', 'unban', 'unmute', 'reverse', 'confirm', 'kick', 'print_approve', 'print_reject', 'print_revoke', 'market_reverse', 'photo_reject']);

/**
 * Admin and staff calls need `Authorization: Bearer <ADMIN_KEY>` (scripts; acts as an admin, and alone may make or
 * unmake admins) or the session of a staff account whose role may `perm` (STAFF.can). A wrong key, or no key and no
 * session, finds nothing (404); any other session gets 403. Resolves with the actor: { id ('key' or the account id),
 * role, key, label (for alerts: name and code, and role) }.
 */
export async function requireRole(request, env, perm) {
  const key = env.ADMIN_KEY, got = /^Bearer (.{16,200})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (got) {
    if (!key || (await sha256(got)) !== (await sha256(key))) throw new HttpError(404, 'not_found');
    return { id: 'key', role: 'admin', key: true, label: 'admin key' };
  }
  const s = await findSession(env, request);
  if (!s) throw new HttpError(404, 'not_found');
  const row = !s.ban && (await env.DB.prepare('SELECT name, code, role FROM accounts WHERE id = ?').bind(s.accountId).first());
  if (!row || staffRank(row.role) < 0 || (perm && !staffCan(row.role, perm))) throw new HttpError(403, 'forbidden');
  return { id: s.accountId, role: row.role, key: false, label: (row.name || 'Staff') + ' (' + (row.code || '?') + ', ' + row.role + ')' };
}

/** Admin-only routes (posters, perf, feedback and the rest): resolves with 'key' or the admin's account id. */
export const requireAdmin = async (request, env) => (await requireRole(request, env, 'admin')).id;

/** The account a body names by friend code or id, with its role, or a 404. */
export async function target(env, body) {
  const code = cleanCode(body?.code);
  const row = code ? await env.DB.prepare('SELECT id, name, code, role FROM accounts WHERE code = ?').bind(code).first()
    : typeof body?.id === 'string' && body.id.length <= 64 ? await env.DB.prepare('SELECT id, name, code, role FROM accounts WHERE id = ?').bind(body.id).first() : null;
  if (!row) throw new HttpError(404, 'not_found');
  return row;
}

/** Writes one staff action to the audit log and tells the logs channel (server/alerts.js auditAlert). */
export async function audit(env, actor, action, targetId, detail = {}, now = Date.now()) {
  const done = await env.DB.prepare('INSERT INTO staff_actions (at, actor, role, action, target, detail, counted) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(now, actor.id, actor.role, action, targetId ?? null, JSON.stringify(detail).slice(0, 1000), COUNTED.has(action) ? 1 : 0).run();
  await auditAlert(env, actor, action, targetId, detail);
  return done;
}

/**
 * Checks a staff action before it runs: `perm` (and `ms` for mute and timeout) allowed for the actor's role, a target
 * other than themselves ranked below them (400 self, 403 staff), and the role's hourly cap (429 cap: logged and alerted).
 */
export async function guard(env, actor, perm, acct, { ms, action = perm } = {}, now = Date.now()) {
  if (!staffCan(actor.role, perm, ms)) throw new HttpError(403, 'forbidden');
  if (acct) {
    if (acct.id === actor.id) throw new HttpError(400, 'self');
    if (staffRank(acct.role) >= staffRank(actor.role)) throw new HttpError(403, 'staff');
  }
  const cap = STAFF.caps[actor.role];
  if (actor.key || cap == null || !COUNTED.has(action)) return;
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM staff_actions WHERE actor = ? AND counted = 1 AND at > ?').bind(actor.id, now - HOUR).first('n');
  if (n < cap) return;
  await audit(env, actor, 'cap', acct?.id, { refused: action }, now);
  await capAlert(env, actor, n, now);
  throw new HttpError(429, 'cap');
}

/** The roles of staff accounts by friend code, for badges: { CODE: 'mod', ... }. */
export async function staffRoles(env) {
  const { results } = await env.DB.prepare("SELECT code, role FROM accounts WHERE role IN ('helper', 'mod', 'admin') AND code IS NOT NULL").all();
  return Object.fromEntries(results.map((r) => [r.code, r.role]));
}

/** The friend codes of accounts with the Contributor badge (accounts.contributor), sent beside the staff roles. */
export async function contributorCodes(env) {
  const { results } = await env.DB.prepare('SELECT code FROM accounts WHERE contributor = 1 AND code IS NOT NULL').all();
  return results.map((r) => r.code);
}

const page = (request) => Math.max(0, Math.min(1000, Math.floor(Number(new URL(request.url).searchParams.get('page')) || 0)));
const parse = (s) => {
  try { return JSON.parse(s) || {}; } catch { return {}; }
};

/**
 * GET /api/admin/queue?page=: open chat reports grouped by the reported player, most recent first, STAFF.page players a
 * page: the player (name, code, role, active mute and ban; the account `id` for a role that may see ids, STAFF.can ids), how many reports and distinct reporters, the reasons given
 * as [reason, count] (most first), the notes of the newest 5 and their reported lines (newest last, at most 10), and
 * `log`, their lines from the server's chat log those reports carry (server/chatlog.js: room, verdict, the original
 * text and what went out instead when replaced; newest last, at most CHATLOG.reportLines).
 * `more` when another page follows.
 */
export async function adminQueue(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'reports'), ids = staffCan(actor.role, 'ids');
  const focus = new URL(request.url).searchParams.get('focus');
  const n = page(request);
  const { results } = await env.DB.prepare(
    "SELECT json_extract(detail, '$.about') AS about, COUNT(*) AS reports, COUNT(DISTINCT account_id) AS reporters, MAX(at) AS last, MIN(at) AS first FROM anomalies " +
      "WHERE kind = 'chat_report' AND closed_at IS NULL " +
      (focus == null ? '' : "AND json_extract(detail, '$.about') = (SELECT id FROM accounts WHERE code = ?) ") +
      'GROUP BY about ORDER BY last DESC LIMIT ? OFFSET ?',
  ).bind(...(focus == null ? [] : [focus]), STAFF.page + 1, n * STAFF.page).all();
  const rows = results.slice(0, STAFF.page);
  const players = await Promise.all(rows.map(async (r) => {
    const [acct, reps, why, mute, ban] = await Promise.all([
      env.DB.prepare('SELECT id, name, code, role FROM accounts WHERE id = ?').bind(r.about).first(),
      env.DB.prepare("SELECT detail FROM anomalies WHERE kind = 'chat_report' AND closed_at IS NULL AND json_extract(detail, '$.about') = ? ORDER BY id DESC LIMIT 5").bind(r.about).all(),
      env.DB.prepare("SELECT json_extract(detail, '$.reason') AS reason, COUNT(*) AS n FROM anomalies WHERE kind = 'chat_report' AND closed_at IS NULL AND json_extract(detail, '$.about') = ? AND json_extract(detail, '$.reason') IS NOT NULL GROUP BY reason ORDER BY n DESC").bind(r.about).all(),
      env.DB.prepare("SELECT expires_at FROM bans WHERE account_id = ? AND kind = 'mute' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").bind(r.about, now).first(),
      env.DB.prepare("SELECT expires_at FROM bans WHERE account_id = ? AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").bind(r.about, now).first(),
    ]);
    const lines = [...new Set(reps.results.reverse().flatMap((x) => parse(x.detail).lines || []))].slice(-10);
    const logged = new Map();
    for (const l of reps.results.flatMap((x) => parse(x.detail).log || [])) logged.set(l.at + '|' + l.room + '|' + l.text, l);
    const log = [...logged.values()].sort((a, b) => a.at - b.at).slice(-CHATLOG.reportLines);
    const notes = reps.results.map((x) => parse(x.detail).note).filter(Boolean).reverse();
    const d = parse(reps.results[0]?.detail);
    return {
      ...(ids ? { id: r.about } : {}), name: acct?.name ?? d.name ?? null, code: acct?.code ?? d.code ?? null, role: acct?.role ?? null,
      reports: r.reports, reporters: r.reporters, first: r.first, last: r.last, lines, log, reasons: why.results.map((x) => [x.reason, x.n]), notes,
      muted: mute ? mute.expires_at ?? -1 : 0, banned: ban ? ban.expires_at ?? -1 : 0,
    };
  }));
  return json({ players, page: n, more: results.length > STAFF.page });
}

/** POST /api/admin/queue { code | id, action: 'resolve' | 'dismiss' }: closes every open report about the player. */
export async function adminQueueAct(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'resolve');
  const body = await readJson(request);
  if (!['resolve', 'dismiss'].includes(body?.action)) throw new HttpError(400, 'bad_action');
  const acct = await target(env, body);
  const r = await env.DB.prepare("UPDATE anomalies SET closed_at = ?, closed_by = ?, outcome = ? WHERE kind = 'chat_report' AND closed_at IS NULL AND json_extract(detail, '$.about') = ?")
    .bind(now, actor.id, body.action, acct.id).run();
  await audit(env, actor, body.action, acct.id, { reports: r.meta.changes }, now);
  return json({ closed: r.meta.changes });
}

/** GET /api/admin/audit?page=: staff actions newest first, STAFF.page a page, with the actor's and target's names. */
export async function adminAudit(request, env) {
  await requireRole(request, env, 'audit');
  const n = page(request);
  const { results } = await env.DB.prepare(
    'SELECT s.id, s.at, s.actor, s.role, s.action, s.target, s.detail, a.name AS actor_name, a.code AS actor_code, t.name AS target_name, t.code AS target_code ' +
      'FROM staff_actions s LEFT JOIN accounts a ON a.id = s.actor LEFT JOIN accounts t ON t.id = s.target ORDER BY s.id DESC LIMIT ? OFFSET ?',
  ).bind(STAFF.page + 1, n * STAFF.page).all();
  return json({ actions: results.slice(0, STAFF.page).map((r) => ({ ...r, detail: parse(r.detail) })), page: n, more: results.length > STAFF.page });
}

/**
 * GET /api/admin/find?q=: staff (STAFF.can kick) look up players by friend code or a name containing q, at most 10,
 * online first: { players: [{ code, name, role, online }] }, with each account `id` for a role that may see ids (STAFF.can ids).
 */
export async function adminFind(request, env) {
  const actor = await requireRole(request, env, 'kick'), ids = staffCan(actor.role, 'ids');
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 40);
  if (!q) throw new HttpError(400, 'bad_query');
  const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const { results } = await env.DB.prepare(
    "SELECT id, code, name, role FROM accounts WHERE code IS NOT NULL AND (code = ? OR name LIKE ? ESCAPE '\\') ORDER BY code = ? DESC, updated_at DESC LIMIT 25",
  ).bind(q.toUpperCase(), like, q.toUpperCase()).all();
  const live = results.length ? await presence(env).live(results.map((r) => r.id)) : [];
  const players = results.map((r, i) => ({ ...(ids ? { id: r.id } : {}), code: r.code, name: r.name, role: r.role ?? null, online: !!live[i] }));
  return json({ players: players.filter((p) => p.online).concat(players.filter((p) => !p.online)).slice(0, 10) });
}

/**
 * POST /api/admin/locate { code | id, start? }: where an online player is, friend or not, for staff whose role may
 * locate (mod and admin), on players ranked below them: { code, name, room, x, z, away }. Their away flag doesn't hide
 * them and they aren't told. The role is checked on every ask, so a tracker (net/locate.js, every STAFF.locate.poll)
 * stops at the first ask after a demotion (403); an offline player answers 404 offline. A start ({ start: true }), or
 * any ask STAFF.locate.audit after this staff member's last 'locate' row for the player, is logged as 'locate'.
 */
export async function adminLocate(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'locate');
  const body = await readJson(request);
  const acct = await target(env, body);
  await guard(env, actor, 'locate', acct, {}, now);
  const at = await presence(env).locate(acct.id);
  if (!at) throw new HttpError(404, 'offline');
  const logged = body.start !== true && (await env.DB.prepare("SELECT 1 AS y FROM staff_actions WHERE actor = ? AND action = 'locate' AND target = ? AND at > ? LIMIT 1")
    .bind(actor.id, acct.id, now - STAFF.locate.audit).first('y'));
  if (!logged) await audit(env, actor, 'locate', acct.id, {}, now);
  const [, room, x, z, away] = at;
  return json({ code: acct.code, name: acct.name, room, x, z, away: !!away });
}

/**
 * POST /api/admin/role { code | id, role: 'helper' | 'mod' | null }: an admin promotes or demotes a player or staff
 * member below admin. Making or unmaking an admin takes the ADMIN_KEY (tools/mod-admin.mjs role).
 */
export async function adminRole(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'roles');
  const body = await readJson(request);
  const role = body?.role ?? null;
  if (role !== null && !STAFF.roles.includes(role)) throw new HttpError(400, 'bad_role');
  const acct = await target(env, body);
  if (!actor.key) {
    await guard(env, actor, 'roles', acct, {}, now);
    if (staffRank(role) >= staffRank(actor.role)) throw new HttpError(403, 'forbidden');
  }
  await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, acct.id).run();
  await audit(env, actor, 'role', acct.id, { from: acct.role ?? null, to: role }, now);
  return json({ code: acct.code, name: acct.name, role });
}

/**
 * POST /api/admin/contributor { code | id | email, on: boolean }: an admin (the ADMIN_KEY or an admin session) gives or
 * takes the Contributor badge (accounts.contributor). Recognition only: no role, rank, permission or cap changes. The
 * answer names the account by code and name only, never its email, and the change is written to staff_actions.
 */
export async function adminContributor(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'admin');
  const body = await readJson(request);
  if (typeof body?.on !== 'boolean') throw new HttpError(400, 'bad_on');
  let acct;
  if (body.email !== undefined) {
    const email = cleanEmail(body.email);
    if (!email) throw new HttpError(400, 'bad_email');
    acct = await env.DB.prepare('SELECT id, name, code, contributor FROM accounts WHERE email = ?').bind(email).first();
    if (!acct) throw new HttpError(404, 'not_found');
  } else {
    acct = await target(env, body);
    acct.contributor = await env.DB.prepare('SELECT contributor FROM accounts WHERE id = ?').bind(acct.id).first('contributor');
  }
  const on = body.on ? 1 : 0;
  if ((acct.contributor ? 1 : 0) !== on) {
    await env.DB.prepare('UPDATE accounts SET contributor = ? WHERE id = ?').bind(on, acct.id).run();
    await audit(env, actor, 'contributor', acct.id, { on: !!on }, now);
  }
  return json({ code: acct.code ?? null, name: acct.name ?? null, contributor: !!on });
}
