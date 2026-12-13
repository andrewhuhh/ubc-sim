// The autoban ladder. Every chat offence an account commits (a slur, flooding, repeats, filter evasion, a report from
// another player) is written to `offences` with its points; the account's score is those points halved every
// LADDER.halfLife. Its step on the ladder is the highest one the score reaches (reports count only up to the last
// mute step), and a step higher than any taken in the last LADDER.repeat is taken: a warning, a mute (server/bans.js
// muteAccount), a 24 h ban (banAccount) or, for an account already auto-banned within LADDER.reviewWithin, the same
// ban plus a flag for a moderator to confirm as permanent. Every step is logged to `mod_actions`, where
// tools/mod-admin.mjs lists, reverses and confirms them. Identity is the account (guests are accounts); each offence
// also keeps the latest session's IP hash for review, and weighs double when that session came through a VPN.
import { banAccount, liftBan, muteAccount, liftMute } from './bans.js';
import { HttpError, json, readJson } from './http.js';
import { requireRole, guard, audit } from './staff.js';
import { autobanAlert } from './alerts.js';
import { presence } from './social.js';
import { CHAT_GUARD, STAFF } from '../src/net/protocol.js';

const MINUTE = 60e3, HOUR = 3600e3, DAY = 86400e3;

export const LADDER = {
  halfLife: 12 * HOUR,
  lookback: 7 * DAY,
  /** Points per offence kind; harassment by its kind (detail.cat), evasion by the rule it dodged. An evasion of a slur or hate rule goes straight to the ban step. */
  points: { slur: 4, image: 3, harass: { selfharm: 4, threat: 4, insult: 3, sexual: 3 }, solicit: 3, flood: 1, dup: 1, evasion: { slur: 'ban', hate: 'ban', harass: 4, solicit: 3, sexual: 3, staff: 3, profanity: 1 } },
  /** Flood and repeat offences count at most once per this, per account. */
  every: MINUTE,
  /** Each distinct player past the new-player window who reported the account within `window` adds `each` points. */
  reports: { each: 2, window: DAY },
  steps: [
    { at: 3, action: 'warn' },
    { at: 6, action: 'mute', ms: 10 * MINUTE },
    { at: 10, action: 'mute', ms: HOUR },
    { at: 16, action: 'ban', ms: DAY },
  ],
  /** Offences on a session from a VPN, hosting or datacenter network (sessions.vpn, server/vpn.js) weigh this many times more. */
  vpnWeight: 2,
  /** A step is not taken again while one at least as high was taken within this. */
  repeat: DAY,
  /** A ban step for an account auto-banned within this becomes a review: the same ban, flagged to confirm as permanent. */
  reviewWithin: 30 * DAY,
};

const BAN_STEP = LADDER.steps.findIndex((s) => s.action === 'ban');
const MUTE_TOP = BAN_STEP - 1;
const stepFor = (score) => LADDER.steps.reduce((n, s, i) => (score >= s.at ? i : n), -1);
const REASON = { warn: 'Automatic warning', mute: 'Automatic chat mute', ban: 'Automatic ban for chat abuse', review: 'Automatic ban for chat abuse, pending review' };

/**
 * Records an offence and climbs the ladder. kind: 'slur' | 'harass' (detail.cat) | 'solicit' | 'image' (a newsletter photo removed as inappropriate) | 'flood' | 'dup' | 'chat_evasion' | 'name_evasion' (detail.rule
 * names the rule dodged) | 'report' (by: the reporter). Returns the step taken ({ id, action, ms }) or null. Never throws:
 * a failure is logged and the request that found the offence carries on. Durable Objects pass it to waitUntil.
 */
export const offend = (env, accountId, kind, opts, now = Date.now()) =>
  record(env, accountId, kind, opts, now).catch((err) => {
    console.error('autoban', kind, err);
    return null;
  });

async function record(env, accountId, kind, { detail = {}, by = null } = {}, now = Date.now()) {
  if (!accountId) return null;
  let points = 0, force = -1;
  if (kind === 'report') points = 0;
  else if (kind === 'chat_evasion' || kind === 'name_evasion') {
    const p = LADDER.points.evasion[detail?.rule] ?? 1;
    if (p === 'ban') force = BAN_STEP;
    else points = p;
  } else if (kind === 'harass') points = LADDER.points.harass[detail?.cat] ?? LADDER.points.harass.insult;
  else if (Object.hasOwn(LADDER.points, kind) && typeof LADDER.points[kind] === 'number') points = LADDER.points[kind];
  else return null;
  if (kind === 'flood' || kind === 'dup') {
    const recent = await env.DB.prepare('SELECT 1 FROM offences WHERE account_id = ? AND kind = ? AND at > ? LIMIT 1').bind(accountId, kind, now - LADDER.every).first();
    if (recent) return null;
  }
  if (kind === 'report') {
    const dup = await env.DB.prepare('SELECT 1 FROM offences WHERE account_id = ? AND kind = ? AND by_id = ? AND at > ? LIMIT 1').bind(accountId, kind, by, now - LADDER.reports.window).first();
    if (dup) return null;
  }
  const s = await env.DB.prepare('SELECT ip_hash, vpn FROM sessions WHERE account_id = ? ORDER BY created_at DESC LIMIT 1').bind(accountId).first();
  const ip = s?.ip_hash ?? null;
  if (s?.vpn) points *= LADDER.vpnWeight;
  const ok = await env.DB.prepare('INSERT INTO offences (account_id, kind, points, by_id, ip_hash, detail, at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?)')
    .bind(accountId, kind, points, by, ip, JSON.stringify({ ...(detail ?? {}), ...(s?.vpn ? { vpn: 1 } : {}) }).slice(0, 2000), now, accountId).run();
  if (!ok.meta.changes) return null;
  return climb(env, accountId, force, now);
}

/** The account's score now: { own, reports } (decayed points, and report points before the cap). */
export async function score(env, accountId, now = Date.now()) {
  const { results } = await env.DB.prepare('SELECT kind, points, by_id, at FROM offences WHERE account_id = ? AND at > ? AND cleared_at IS NULL').bind(accountId, now - LADDER.lookback).all();
  let own = 0;
  for (const o of results) if (o.kind !== 'report') own += o.points * 0.5 ** ((now - o.at) / LADDER.halfLife);
  const by = [...new Set(results.filter((o) => o.kind === 'report' && now - o.at < LADDER.reports.window).map((o) => o.by_id))];
  let reporters = 0;
  if (by.length) {
    const { results: rows } = await env.DB.prepare('SELECT id, email, created_at FROM accounts WHERE id IN (' + by.map(() => '?').join(',') + ')').bind(...by).all();
    reporters = rows.filter((r) => r.email || now - r.created_at >= CHAT_GUARD.fresh.ms).length;
  }
  return { own, reports: reporters * LADDER.reports.each };
}

async function climb(env, accountId, force, now) {
  const { own, reports } = await score(env, accountId, now);
  let step = stepFor(own + reports);
  if (step > MUTE_TOP) step = Math.max(stepFor(own), MUTE_TOP);
  step = Math.max(step, force);
  if (step < 0) return null;
  const last = await env.DB.prepare('SELECT MAX(step) AS s FROM mod_actions WHERE account_id = ? AND at > ? AND reversed_at IS NULL').bind(accountId, now - LADDER.repeat).first('s');
  if (last != null && step <= last) return null;
  const s = LADDER.steps[step];
  let action = s.action, ref = null;
  if (action === 'ban') {
    const before = await env.DB.prepare("SELECT 1 FROM mod_actions WHERE account_id = ? AND action IN ('ban', 'review') AND at > ? AND reversed_at IS NULL LIMIT 1").bind(accountId, now - LADDER.reviewWithin).first();
    if (before) action = 'review';
  }
  const why = REASON[action];
  if (action === 'mute') ref = (await muteAccount(env, accountId, { ms: s.ms, reason: why, actor: 'auto' }, now)).id;
  else if (action === 'ban' || action === 'review') ref = (await banAccount(env, accountId, { ms: s.ms, reason: why, quiet: true, actor: 'auto' }, now)).id;
  const row = await env.DB.prepare('INSERT INTO mod_actions (account_id, step, action, ms, score, reason, ref_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(accountId, step, action, s.ms ?? null, Math.round((own + reports) * 100) / 100, why, ref, now).first();
  if (action === 'warn') {
    try { await presence(env).tell(accountId, { k: 'warn' }); } catch (err) { console.error('autoban warn', err); }
  }
  if (action === 'mute' || action === 'ban' || action === 'review') {
    const acct = await env.DB.prepare('SELECT name, code FROM accounts WHERE id = ?').bind(accountId).first();
    await autobanAlert(env, acct, { id: row.id, action, ms: s.ms ?? null, score: Math.round((own + reports) * 10) / 10 });
  }
  return { id: row.id, action, ms: s.ms ?? null };
}

/**
 * GET /api/admin/autoban?open=1[&page=]: automatic actions, newest first, with the player; open=1 keeps only reviews
 * awaiting a decision. With page, STAFF.page a page and `more` when another follows.
 */
export async function adminAutoban(request, env) {
  await requireRole(request, env, 'reverse');
  const q = new URL(request.url).searchParams;
  const open = q.get('open') === '1', paged = q.has('page'), n = Math.max(0, Math.min(1000, Math.floor(Number(q.get('page')) || 0)));
  const size = paged ? STAFF.page : 200;
  const focus = q.get('focus');
  const { results } = await env.DB.prepare(
    'SELECT m.id, m.account_id, a.name, a.code, m.step, m.action, m.ms, m.score, m.reason, m.ref_id, m.at, m.reversed_at, m.confirmed_at FROM mod_actions m JOIN accounts a ON a.id = m.account_id WHERE 1' +
      (focus == null ? '' : ' AND m.id = ?') +
      (open ? " AND m.action = 'review' AND m.reversed_at IS NULL AND m.confirmed_at IS NULL" : '') + ' ORDER BY m.id DESC LIMIT ? OFFSET ?',
  ).bind(...(focus == null ? [] : [focus]), size + 1, n * size).all();
  const actions = results.slice(0, size);
  return json(paged ? { actions, page: n, more: results.length > size } : { actions });
}

/**
 * POST /api/admin/autoban: { action: 'reverse', id } lifts what the action put on (the mute or ban, while it is the
 * account's latest) and clears the offences it was built on, so the ladder starts over; { action: 'confirm', id } turns a
 * review into a permanent ban.
 */
export async function adminAutobanAct(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'reverse');
  const body = await readJson(request);
  const m = Number.isSafeInteger(body?.id) ? await env.DB.prepare('SELECT * FROM mod_actions WHERE id = ?').bind(body.id).first() : null;
  if (!m) throw new HttpError(404, 'not_found');
  if (m.reversed_at != null) throw new HttpError(409, 'reversed');
  const acct = await env.DB.prepare('SELECT id, role FROM accounts WHERE id = ?').bind(m.account_id).first();
  if (body.action === 'reverse' || body.action === 'confirm') await guard(env, actor, body.action, acct, {}, now);
  if (body.action === 'reverse') {
    const later = await env.DB.prepare('SELECT 1 FROM mod_actions WHERE account_id = ? AND id > ? AND reversed_at IS NULL AND ref_id IS NOT NULL LIMIT 1').bind(m.account_id, m.id).first();
    if (!later && m.action === 'mute') await liftMute(env, m.account_id, now);
    if (!later && (m.action === 'ban' || m.action === 'review')) await liftBan(env, m.account_id, now);
    await env.DB.batch([
      env.DB.prepare('UPDATE mod_actions SET reversed_at = ? WHERE account_id = ? AND id >= ? AND reversed_at IS NULL').bind(now, m.account_id, m.id),
      env.DB.prepare('UPDATE offences SET cleared_at = ? WHERE account_id = ? AND at <= ? AND cleared_at IS NULL').bind(now, m.account_id, now),
    ]);
    await audit(env, actor, 'reverse', m.account_id, { id: m.id, step: m.action }, now);
    return json({ reversed: m.id });
  }
  if (body.action === 'confirm') {
    if (m.action !== 'review' || m.confirmed_at != null) throw new HttpError(409, 'not_open');
    const ban = await banAccount(env, m.account_id, { ms: null, reason: 'Permanent ban for chat abuse', quiet: true, actor: 'review' }, now);
    await env.DB.prepare('UPDATE mod_actions SET confirmed_at = ? WHERE id = ?').bind(now, m.id).run();
    await audit(env, actor, 'confirm', m.account_id, { id: m.id }, now);
    return json({ confirmed: m.id, ban });
  }
  throw new HttpError(400, 'bad_action');
}
