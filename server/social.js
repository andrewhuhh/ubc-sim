import { reportAlert, staffChatAlert } from './alerts.js';
import { profileIdentity } from './identity.js';
import { SOCIAL, CHAT, REPORT, HOME_ROOM, unitRoom, regionName, cleanCode, cleanMessage, safeText, staffCan } from '../src/net/protocol.js';
import { regionOf } from './rt.js';
import { visitBlocked } from './visit.js';
import { maskProfanity, hasSlur } from '../src/net/chatfilter.js';
import { sillyLine } from '../src/net/silly.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { guardMessage } from './chatguard.js';
import { offend } from './autoban.js';
import { isVpn } from './vpn.js';
import { worthOf, stored, economyOf } from './save.js';
import { reportedLines } from './chatlog.js';
import { statsOf } from './stats.js';
import { chatOffence } from './offences.js';
import { recordsOf, cardOf } from './card.js';
import { serverMilestone } from './funnel.js';
import { creditedStanding, revealedOf } from './standing.js';

const HOUR = 3600 * 1000;
const MINUTE = 60 * 1000;

/** The one Presence Durable Object (server/presence.js). */
export const presence = (env) => env.PRESENCE.get(env.PRESENCE.idFromName('global'));

/** Tells the Presence object, without failing the request, that these accounts' friends changed. */
/** Tells the rooms the two accounts are in that a block between them changed, so room and party chat stop (or resume) at once. */
async function blocksChanged(env, ids) {
  try {
    const rooms = new Set((await Promise.all(ids.map((id) => presence(env).where(id)))).map((w) => w.room).filter(Boolean));
    await Promise.all([...rooms].map((room) => env.REGION.get(env.REGION.idFromName(regionName(room))).blocksChanged(ids)));
  } catch (err) {
    console.error('blocks changed', err);
  }
}

async function changed(env, ids) {
  try { await presence(env).changed(ids); } catch (err) { console.error('presence changed', err); }
}

function newCode() {
  const a = SOCIAL.codeAlphabet;
  return Array.from(crypto.getRandomValues(new Uint8Array(SOCIAL.codeLength)), (b) => a[b % a.length]).join('');
}

/** The account's friend code, giving it one on first use. */
export async function ensureCode(env, id) {
  const row = await env.DB.prepare('SELECT code FROM accounts WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(401, 'no_session');
  if (row.code) return row.code;
  for (let i = 0; i < 5; i++) {
    try {
      await env.DB.prepare('UPDATE accounts SET code = ? WHERE id = ? AND code IS NULL').bind(newCode(), id).run();
    } catch {
      continue;
    }
    const after = await env.DB.prepare('SELECT code FROM accounts WHERE id = ?').bind(id).first();
    if (after?.code) return after.code;
  }
  throw new Error('no free friend code');
}

async function byCode(env, raw) {
  const code = cleanCode(raw);
  const row = code && (await env.DB.prepare('SELECT id, code, name FROM accounts WHERE code = ?').bind(code).first());
  if (!row) throw new HttpError(404, 'not_found');
  return row;
}

export const blockedEither = (env, a, b) =>
  env.DB.prepare('SELECT 1 FROM blocks WHERE (account_id = ? AND blocked_id = ?) OR (account_id = ? AND blocked_id = ?)').bind(a, b, b, a).first();

export const areFriends = (env, a, b) => env.DB.prepare('SELECT 1 FROM friends WHERE account_id = ? AND friend_id = ?').bind(a, b).first();

const person = (r) => ({ code: r.code, name: r.name, look: r.look ? JSON.parse(r.look) : null, since: r.created_at });

/** @returns {Promise<import('../src/net/protocol.js').FriendsResponse>} */
async function listing(env, me) {
  const [friends, incoming, outgoing, blocked] = await env.DB.batch([
    env.DB.prepare('SELECT a.code, a.name, a.look, f.created_at FROM friends f JOIN accounts a ON a.id = f.friend_id WHERE f.account_id = ? ORDER BY a.name COLLATE NOCASE').bind(me),
    env.DB.prepare('SELECT a.code, a.name, a.look, r.created_at FROM friend_requests r JOIN accounts a ON a.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC').bind(me),
    env.DB.prepare('SELECT a.code, a.name, a.look, r.created_at FROM friend_requests r JOIN accounts a ON a.id = r.to_id WHERE r.from_id = ? ORDER BY r.created_at DESC').bind(me),
    env.DB.prepare('SELECT a.code, a.name FROM blocks b JOIN accounts a ON a.id = b.blocked_id WHERE b.account_id = ? ORDER BY b.created_at DESC').bind(me),
  ]);
  return {
    code: await ensureCode(env, me),
    friends: friends.results.map(person),
    incoming: incoming.results.map(person),
    outgoing: outgoing.results.map(person),
    blocked: blocked.results.map((r) => ({ code: r.code, name: r.name })),
  };
}

/** Makes a and b friends, and marks the funnel's first friend for either one still in it (server/funnel.js). */
async function befriend(env, a, b, now) {
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO friends (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind(a, b, now),
    env.DB.prepare('INSERT OR IGNORE INTO friends (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind(b, a, now),
    env.DB.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').bind(a, b, b, a),
  ]);
  await serverMilestone(env, [a, b], 'friend', now);
}

const count = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first('n');
const requested = (env, from, to) => env.DB.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').bind(from, to).first();

// Each action returns whether it changed anything either player's Presence connection should hear about.
const ACTIONS = {
  async add(env, me, them, now) {
    if (await blockedEither(env, me, them.id)) throw new HttpError(404, 'not_found');
    if (await areFriends(env, me, them.id)) return false;
    if ((await count(env, 'SELECT COUNT(*) AS n FROM friends WHERE account_id = ?', me)) >= SOCIAL.friendsMax) throw new HttpError(409, 'friends_full');
    if (await requested(env, them.id, me)) {
      await befriend(env, me, them.id, now);
      return true;
    }
    if (await requested(env, me, them.id)) return false;
    if ((await count(env, 'SELECT COUNT(*) AS n FROM friend_requests WHERE from_id = ?', me)) >= SOCIAL.pendingMax) throw new HttpError(429, 'rate_limited');
    if ((await count(env, 'SELECT COUNT(*) AS n FROM friend_requests WHERE from_id = ? AND created_at > ?', me, now - HOUR)) >= SOCIAL.requestsPerHour) throw new HttpError(429, 'rate_limited');
    await env.DB.prepare('INSERT INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').bind(me, them.id, now).run();
    return true;
  },
  async accept(env, me, them, now) {
    if (!(await requested(env, them.id, me))) throw new HttpError(404, 'no_request');
    await befriend(env, me, them.id, now);
    return true;
  },
  async decline(env, me, them) {
    return (await env.DB.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').bind(them.id, me).run()).meta.changes > 0;
  },
  async cancel(env, me, them) {
    return (await env.DB.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').bind(me, them.id).run()).meta.changes > 0;
  },
  async remove(env, me, them) {
    return (await env.DB.prepare('DELETE FROM friends WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)').bind(me, them.id, them.id, me).run()).meta.changes > 0;
  },
  async block(env, me, them, now) {
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO blocks (account_id, blocked_id, created_at) VALUES (?, ?, ?)').bind(me, them.id, now),
      env.DB.prepare('DELETE FROM friends WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)').bind(me, them.id, them.id, me),
      env.DB.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').bind(me, them.id, them.id, me),
    ]);
    return true;
  },
  async unblock(env, me, them) {
    await env.DB.prepare('DELETE FROM blocks WHERE account_id = ? AND blocked_id = ?').bind(me, them.id).run();
    return false;
  },
};

/** GET /api/friends */
export async function getFriends(request, env) {
  const { accountId } = await requireSession(env, request);
  return json(await listing(env, accountId));
}

/** POST /api/friends: { action, code }. Answers with the new listing. */
export async function postFriends(request, env) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const act = Object.hasOwn(ACTIONS, body?.action) ? ACTIONS[body.action] : null;
  if (!act) throw new HttpError(400, 'bad_action');
  await ensureCode(env, accountId);
  const them = await byCode(env, body.code);
  if (them.id === accountId) throw new HttpError(400, 'self');
  if (await act(env, accountId, them, Date.now())) await changed(env, [accountId, them.id]);
  if (body.action === 'block' || body.action === 'unblock') await blocksChanged(env, [accountId, them.id]);
  if (body.action === 'block') await visitBlocked(env, accountId, them.id);
  return json(await listing(env, accountId));
}

const message = (r, codes) => ({ id: r.id, from: codes[r.from_id], to: codes[r.to_id], body: r.body, at: r.created_at, read: r.read_at != null });

const THREADS = [
  'SELECT m.*, a.id AS other_id, a.code AS other_code, a.name AS other_name, a.look AS other_look,',
  '  (SELECT COUNT(*) FROM messages u WHERE u.to_id = ?1 AND u.from_id = a.id AND u.read_at IS NULL) AS unread',
  'FROM (SELECT CASE WHEN from_id = ?1 THEN to_id ELSE from_id END AS other, MAX(id) AS last FROM messages WHERE from_id = ?1 OR to_id = ?1 GROUP BY other) t',
  'JOIN messages m ON m.id = t.last JOIN accounts a ON a.id = t.other',
  'WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE b.account_id = ?1 AND b.blocked_id = a.id)',
  'ORDER BY t.last DESC LIMIT ?2',
].join(' ');

/** GET /api/messages: the newest conversations. GET /api/messages?with=CODE[&before=id]: one conversation, newest first. */
export async function getMessages(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const myCode = await ensureCode(env, me);
  const url = new URL(request.url);
  if (url.searchParams.has('with')) {
    const them = await byCode(env, url.searchParams.get('with'));
    const before = Math.floor(Number(url.searchParams.get('before'))) || Number.MAX_SAFE_INTEGER;
    const rows = await env.DB.prepare('SELECT * FROM messages WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND id < ? ORDER BY id DESC LIMIT ?')
      .bind(me, them.id, them.id, me, before, SOCIAL.page).all();
    const codes = { [me]: myCode, [them.id]: them.code };
    return json({ with: { code: them.code, name: them.name }, messages: rows.results.map((r) => message(r, codes)) });
  }
  const rows = await env.DB.prepare(THREADS).bind(me, SOCIAL.page).all();
  const threads = rows.results.map((r) => ({ code: r.other_code, name: r.other_name, look: r.other_look ? JSON.parse(r.other_look) : null, unread: r.unread, last: message(r, { [me]: myCode, [r.other_id]: r.other_code }) }));
  return json({ code: myCode, threads });
}

/** POST /api/messages: { to, body }. Stores it and hands it to the Presence object for live delivery; a slur or harassment is stored and delivered as a generated line (net/silly.js). */
export async function postMessage(request, env) {
  const { accountId: me, mute, vpn } = await requireSession(env, request);
  if (mute === -1 || mute > Date.now()) throw new HttpError(403, 'muted');
  const body = await readJson(request);
  let text = cleanMessage(body?.body);
  if (!text) throw new HttpError(400, 'bad_message');
  const myCode = await ensureCode(env, me);
  const them = await byCode(env, body.to);
  if (them.id === me) throw new HttpError(400, 'self');
  const role = await env.DB.prepare('SELECT role FROM accounts WHERE id = ?').bind(me).first('role');
  const bypass = staffCan(role, 'chatBypass');
  const slur = bypass && hasSlur(text);
  const caught = bypass ? slur : chatOffence(env, {}, me, 'dm', text, [them.name]);
  if (caught) {
    if (slur) await staffChatAlert(env, { ...(await env.DB.prepare('SELECT name, code FROM accounts WHERE id = ?').bind(me).first()), role }, text, 'dm');
    else await caught;
    text = sillyLine(await env.DB.prepare('SELECT body FROM messages WHERE from_id = ? ORDER BY id DESC LIMIT 1').bind(me).first('body'));
  }
  if (await blockedEither(env, me, them.id)) throw new HttpError(404, 'not_found');
  const now = Date.now();
  if (!bypass && (await count(env, 'SELECT COUNT(*) AS n FROM messages WHERE from_id = ? AND created_at > ?', me, now - MINUTE)) >= SOCIAL.messagesPerMinute) {
    await offend(env, me, 'flood', { detail: { where: 'dm' } }, now);
    throw new HttpError(429, 'rate_limited');
  }
  const friends = !!(await areFriends(env, me, them.id));
  if (!bypass) await guardMessage(env, me, them.id, text, { friends, near: (r) => presence(env).near(me, them.id, r), vpn: vpn || isVpn(request) }, now).catch(async (err) => {
    if (err.message === 'duplicate') await offend(env, me, 'dup', { detail: { where: 'dm' } }, now);
    throw err;
  });
  if (!friends) {
    const unanswered = await count(env, 'SELECT COUNT(*) AS n FROM messages WHERE from_id = ? AND to_id = ? AND id > COALESCE((SELECT MAX(id) FROM messages WHERE from_id = ? AND to_id = ?), 0)', me, them.id, them.id, me);
    if (unanswered >= SOCIAL.strangerMax) throw new HttpError(403, 'wait_reply');
  }
  const row = await env.DB.prepare('INSERT INTO messages (from_id, to_id, body, created_at) VALUES (?, ?, ?, ?) RETURNING *').bind(me, them.id, text, now).first();
  const out = message(row, { [me]: myCode, [them.id]: them.code });
  const name = await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(me).first('name');
  try { await presence(env).deliver(them.id, { ...out, name }); } catch (err) { console.error('presence deliver', err); }
  return json({ message: out }, 201);
}

/** POST /api/messages/read: { with } marks that conversation read. */
export async function readMessages(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  const them = await byCode(env, body?.with);
  await env.DB.prepare('UPDATE messages SET read_at = ? WHERE to_id = ? AND from_id = ? AND read_at IS NULL').bind(Date.now(), me, them.id).run();
  return json({ ok: true });
}

/**
 * POST /api/report: { code, reason, note, lines }. Reports a player for one of REPORT.reasons (400 bad_reason without
 * one) with an optional note (safeText, swears masked, REPORT.noteMax characters; 400 note_required for 'other'
 * without one): the reported player's last CHATLOG.reportLines lines from the server's chat log in the reporter's
 * room, Global and the reporter's party (`log`, with the original text of replaced lines, staff only; `lines` the text
 * as it went out), or when the log has none, up to CHAT.reportLines lines as the reporter's client saw them; and the
 * newest CHAT.reportDms direct messages between the two, read here. One row goes to anomalies (kind 'chat_report',
 * the reporter's account, the reported player under `about`).
 */
export async function postReport(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  const them = await byCode(env, body?.code);
  if (them.id === me) throw new HttpError(400, 'self');
  const reason = body.reason;
  if (typeof reason !== 'string' || !Object.hasOwn(REPORT.reasons, reason)) throw new HttpError(400, 'bad_reason');
  const note = maskProfanity([...safeText(body.note)].slice(0, REPORT.noteMax).join('')).trim();
  if (reason === 'other' && !note) throw new HttpError(400, 'note_required');
  const now = Date.now();
  if ((await count(env, "SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind IN ('chat_report', 'poster_report') AND at > ?", me, now - HOUR)) >= CHAT.reportsPerHour) throw new HttpError(429, 'rate_limited');
  const log = await serverLines(env, me, them.id, now);
  const lines = log.length ? log.filter((l) => !l.verdict.startsWith('dropped')).map((l) => l.sent ?? l.text)
    : (Array.isArray(body.lines) ? body.lines : []).slice(-CHAT.reportLines).filter((l) => typeof l === 'string').map((l) => [...l.replace(/[\u0000-\u001f\u007f]/g, ' ')].slice(0, CHAT.max).join(''));
  const dms = await env.DB.prepare('SELECT from_id, body, created_at FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY id DESC LIMIT ?')
    .bind(me, them.id, them.id, me, CHAT.reportDms).all();
  const detail = { about: them.id, code: them.code, name: them.name, reason, note, lines, ...(log.length ? { log } : {}), dms: dms.results.reverse().map((r) => ({ from: r.from_id === me ? 'reporter' : 'reported', body: r.body, at: r.created_at })) };
  await env.DB.prepare('INSERT INTO anomalies (account_id, kind, detail, at) VALUES (?, ?, ?, ?)').bind(me, 'chat_report', JSON.stringify(detail), now).run();
  await offend(env, them.id, 'report', { by: me }, now);
  await reportAlert(env, them.id, now);
  return json({ ok: true }, 201);
}

/** The reported player's logged lines a report reads (server/chatlog.js): the reporter's room and party, and Global. In a residence unit (the reporter's own, or the one whose pass their Presence tab reported) the room is HOME_ROOM. Never throws. */
async function serverLines(env, me, about, now) {
  try {
    const seen = await presence(env).where(me).catch(() => null), room = seen?.room;
    const home = room?.startsWith(HOME_ROOM), stub = !room ? null : home ? regionOf(env, seen.pass || unitRoom(me)) : regionOf(env, room);
    const rooms = stub ? await stub.reportRooms(me).catch(() => [home ? HOME_ROOM : room]) : [];
    return await reportedLines(env, about, [...rooms, 'global'], now);
  } catch (err) {
    console.error('report lines', String(err));
    return [];
  }
}

/**
 * GET /api/player?code=: what a player's profile shows besides presence. Anyone signed in gets their public records,
 * the ones the race boards and spot signboards already show: race bests on each course's current layout as
 * [route, ms] and spot records held as [zone, kind, item, kg, shiny], their profile's bio, tint and showcase
 * (server/card.js cardOf) and their highest net worth (`peak`, cents). An
 * accepted friend also gets their wallet and current net worth (`worth`, cents) and biggest coin flip win (net cents, 0
 * when none). Net worth comes from the columns writeSave keeps (server/save.js worthOf); both are absent before
 * migration 0014. `stats` (server/stats.js statsOf) is the profile's Stats: fishing and races for
 * anyone, the casino games too for a friend. A staff session whose role may see ids (STAFF.can ids: mods and admins)
 * also gets the account `id`; no one else does. A block either way answers not_found.
 */
export async function getPlayer(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const them = await byCode(env, new URL(request.url).searchParams.get('code'));
  if (them.id !== me && (await blockedEither(env, me, them.id))) throw new HttpError(404, 'not_found');
  const friend = them.id === me || !!(await areFriends(env, me, them.id));
  const [records, flip] = await Promise.all([
    recordsOf(env, them.id),
    env.DB.prepare("SELECT MAX(c) AS c FROM table_moves WHERE account_id = ? AND key LIKE 'duel:%:w' AND c > 0").bind(them.id).first(),
  ]);
  const worth = await worthOf(env, them.id);
  const save = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(them.id).first();
  const econ = save ? economyOf(stored(save)) : null;
  const viewer = await env.DB.prepare('SELECT role FROM accounts WHERE id = ?').bind(me).first();
  const out = {
    code: them.code,
    ...(staffCan(viewer?.role, 'ids') ? { id: them.id } : {}),
    ...records,
    ...(await cardOf(env, them.id, records)),
    ...(await profileIdentity(env, them.id)),
    ...(worth ? { peak: worth.peak } : {}),
    stats: await statsOf(env, them.id, econ?.fishbook, friend),
  };
  const st = await creditedStanding(env, them.id);
  if (st.xp > 0 && (await revealedOf(env, them.id))) out.level = st.level;
  if (friend) {
    out.wallet = econ?.wallet.cents ?? 0;
    if (worth) out.worth = worth.worth;
    out.flip = Math.floor((flip?.c || 0) / 2);
  }
  return json(out, 200, { 'Cache-Control': 'no-store' });
}
