// E-transfers between friends: GET and POST /api/transfers. A send takes the money from the sender at once and holds
// it in escrow (the transfers row) until the friend accepts, which deposits it, or it goes back: on a decline, the
// sender's cancel, XFER.ttl unanswered, or the pair no longer being friends. A request moves no money until the friend
// pays it, which takes it from them and deposits it in one step. Every wallet change is a tableMove (server/econ.js,
// game 'xfer') keyed 'xfer:<id>:out|in|back', so each applies once however often it is retried. A row's state changes
// only by a conditional UPDATE from the state it was read in, which is the lock; once money has started to move a row
// only goes forward, and a row caught between two moves (a restart, a busy save) is driven on by the next settle of
// either party after XFER.stale. The rows are the audit log: nothing deletes them.
import { XFER, cleanCode, cleanMemo } from '../src/net/protocol.js';
import { hasSlur } from '../src/net/chatfilter.js';
import { WALLET_MAX } from '../src/economy/actions.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { tableMove, walletOf } from './econ.js';
import { presence, ensureCode } from './social.js';
import { premiums } from './market.js';

const GAME = 'xfer';
const HOUR = 3600 * 1000, DAY = 24 * HOUR;
/** States whose cents count against the daily caps: sent and not given back. */
const COUNTED = "('sending', 'pending', 'accepting', 'done', 'paying', 'paid')";
const OPEN = "('sending', 'pending', 'accepting', 'returning', 'paying')";
const DONE = "('done', 'paid', 'returned', 'closed')";
const NONCE = /^[\w-]{8,40}$/;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const key = (r, part) => 'xfer:' + r.id + ':' + part;

async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return null;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('xfer:' + ip));
  return Array.from(new Uint8Array(d).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Tells both parties' tabs to refetch, without failing the request. */
async function tell(env, ids) {
  try { await presence(env).transfers(ids); } catch (err) { console.error('presence transfers', err); }
}

/** Whether a and b are friends both ways and neither blocks the other: 'ok', 'blocked' or 'friends'. */
async function pair(env, a, b) {
  const r = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM friends WHERE (account_id = ?1 AND friend_id = ?2) OR (account_id = ?2 AND friend_id = ?1)) AS f,' +
    ' (SELECT COUNT(*) FROM blocks WHERE (account_id = ?1 AND blocked_id = ?2) OR (account_id = ?2 AND blocked_id = ?1)) AS b').bind(a, b).first();
  return r.b ? 'blocked' : r.f < 2 ? 'friends' : 'ok';
}

/** Cents counted against a daily cap: transfers, plus what market sales paid above their floor (server/market.js premiums). */
const sum = async (env, col, id, now) =>
  (await env.DB.prepare('SELECT COALESCE(SUM(c), 0) AS n FROM transfers WHERE ' + col + ' = ? AND sent_at > ? AND state IN ' + COUNTED).bind(id, now - DAY).first('n'))
  + (await premiums(env, col === 'from_id' ? 'buyer_id' : 'seller_id', id, now));

/** Refuses a payment of c from \`from\` to \`to\` that would pass either daily cap. */
async function caps(env, from, to, c, now) {
  if ((await sum(env, 'from_id', from, now)) + c > XFER.daySent) throw new HttpError(429, 'day_cap');
  if ((await sum(env, 'to_id', to, now)) + c > XFER.dayGot) throw new HttpError(429, 'their_day_cap');
}

async function verified(env, id) {
  return !!(await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(id).first('email'));
}

/** Moves r from state \`from\` to the fields in \`set\` if nothing else moved it first; true when it did. */
async function step(env, r, from, set, now) {
  const cols = Object.keys(set);
  const res = await env.DB.prepare('UPDATE transfers SET ' + cols.map((k) => k + ' = ?').join(', ') + ', at = ? WHERE id = ? AND state = ?')
    .bind(...cols.map((k) => set[k]), now, r.id, from).run();
  if (!res.meta.changes) return false;
  Object.assign(r, set, { at: now });
  return true;
}

// Each drive takes a row in its in-between state to its next resting state and answers null or why it stopped.
const DRIVE = {
  async sending(env, r, now) {
    const m = await tableMove(env, r.from_id, key(r, 'out'), -r.c, GAME, now);
    if (!m.ok && m.err === 'funds') return (await step(env, r, 'sending', { state: 'failed', why: 'funds', settled_at: now }, now)) ? 'funds' : null;
    if (!m.ok) return 'busy';
    await step(env, r, 'sending', { state: 'pending' }, now);
    return null;
  },
  async accepting(env, r, now) {
    const m = await tableMove(env, r.to_id, key(r, 'in'), r.c, GAME, now, true);
    if (!m.ok) return m.err;
    await step(env, r, 'accepting', { state: 'done', settled_at: now }, now);
    return null;
  },
  async returning(env, r, now) {
    const m = await tableMove(env, r.from_id, key(r, 'back'), r.c, GAME, now, true);
    if (!m.ok) return m.err;
    await step(env, r, 'returning', { state: 'returned', settled_at: now }, now);
    return null;
  },
  async paying(env, r, now) {
    const out = await tableMove(env, r.from_id, key(r, 'out'), -r.c, GAME, now);
    if (!out.ok && out.err === 'funds') return (await step(env, r, 'paying', { state: 'pending', sent_at: null }, now)) ? 'funds' : null;
    if (!out.ok) return 'busy';
    const got = await tableMove(env, r.to_id, key(r, 'in'), r.c, GAME, now, true);
    if (!got.ok) return got.err;
    await step(env, r, 'paying', { state: 'paid', settled_at: now }, now);
    return null;
  },
};

/** Ends a pending row: a send starts back to its sender, a request closes. */
async function end(env, r, why, now) {
  if (r.kind === 'request') return step(env, r, 'pending', { state: 'closed', why, settled_at: now }, now);
  if (!(await step(env, r, 'pending', { state: 'returning', why }, now))) return false;
  await DRIVE.returning(env, r, now);
  return true;
}

/**
 * Settles what is due among the rows that name \`me\`: pending rows past their time or between a pair that is no longer
 * friends (or blocked) end, and rows left between two moves for XFER.stale are driven on. Answers the other parties
 * whose rows changed.
 */
export async function settle(env, me, now = Date.now()) {
  const { results } = await env.DB.prepare(
    'SELECT t.* FROM transfers t WHERE (t.from_id = ?1 OR t.to_id = ?1) AND (' +
    "(t.state = 'pending' AND (t.expires_at <= ?2 OR EXISTS (SELECT 1 FROM blocks b WHERE (b.account_id = t.from_id AND b.blocked_id = t.to_id) OR (b.account_id = t.to_id AND b.blocked_id = t.from_id))" +
    ' OR (SELECT COUNT(*) FROM friends f WHERE (f.account_id = t.from_id AND f.friend_id = t.to_id) OR (f.account_id = t.to_id AND f.friend_id = t.from_id)) < 2))' +
    " OR (t.state IN ('sending', 'accepting', 'returning', 'paying') AND t.at <= ?3)) LIMIT 50").bind(me, now, now - XFER.stale).all();
  const others = new Set();
  for (const r of results) {
    if (r.state === 'pending') {
      if (await end(env, r, r.expires_at <= now ? 'expired' : 'ended', now)) others.add(r.from_id === me ? r.to_id : r.from_id);
    } else {
      const was = r.state;
      await DRIVE[was](env, r, now);
      if (r.state !== was) others.add(r.from_id === me ? r.to_id : r.from_id);
    }
  }
  return [...others];
}

const LIST = 'SELECT t.*, a.code, a.name, a.look FROM transfers t JOIN accounts a ON a.id = (CASE WHEN t.from_id = ?1 THEN t.to_id ELSE t.from_id END) WHERE (t.from_id = ?1 OR t.to_id = ?1) AND t.state IN ';

const view = (r, me) => ({
  id: r.id, kind: r.kind, mine: r.by_id === me, code: r.code, name: r.name, look: r.look ? JSON.parse(r.look) : null,
  c: r.c, memo: r.memo || '', state: r.state, why: r.why || null, at: r.created_at, until: r.expires_at, done: r.settled_at || null,
});

/** @returns {Promise<import('../src/net/protocol.js').TransfersResponse>} */
async function listing(env, me, now = Date.now()) {
  const [open, done, sent, got, email] = await env.DB.batch([
    env.DB.prepare(LIST + OPEN + ' ORDER BY t.created_at DESC LIMIT 50').bind(me),
    env.DB.prepare(LIST + DONE + ' ORDER BY t.settled_at DESC LIMIT ?2').bind(me, XFER.history),
    env.DB.prepare('SELECT COALESCE(SUM(c), 0) AS n FROM transfers WHERE from_id = ? AND sent_at > ? AND state IN ' + COUNTED).bind(me, now - DAY),
    env.DB.prepare('SELECT COALESCE(SUM(c), 0) AS n FROM transfers WHERE to_id = ? AND sent_at > ? AND state IN ' + COUNTED).bind(me, now - DAY),
    env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(me),
  ]);
  return {
    open: open.results.map((r) => view(r, me)),
    history: done.results.map((r) => view(r, me)),
    verified: !!email.results[0]?.email,
    left: Math.max(0, XFER.daySent - sent.results[0].n),
    room: Math.max(0, XFER.dayGot - got.results[0].n),
  };
}

/** GET /api/transfers: settles what is due, then lists open transfers and requests and the latest finished ones. */
export async function getTransfers(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const others = await settle(env, me);
  if (others.length) await tell(env, others);
  return json(await listing(env, me));
}

async function create(env, me, body, kind, request, now) {
  const nonce = body.nonce;
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) throw new HttpError(400, 'bad_nonce');
  const again = await env.DB.prepare('SELECT * FROM transfers WHERE by_id = ? AND nonce = ?').bind(me, nonce).first();
  if (again) return { r: again, others: [] };
  const c = body.c;
  if (!Number.isSafeInteger(c) || c < XFER.min || c > XFER.max) throw new HttpError(400, 'bad_amount');
  const memo = cleanMemo(body.memo);
  if (memo == null) throw new HttpError(400, 'bad_memo');
  if (memo && hasSlur(memo)) throw new HttpError(422, 'not_sent');
  const code = cleanCode(body.code);
  const them = code && (await env.DB.prepare('SELECT id FROM accounts WHERE code = ?').bind(code).first());
  if (!them) throw new HttpError(404, 'not_found');
  if (them.id === me) throw new HttpError(400, 'self');
  const p = await pair(env, me, them.id);
  if (p === 'blocked') throw new HttpError(404, 'not_found');
  if (p !== 'ok') throw new HttpError(403, 'friends');
  if (kind === 'send' && !(await verified(env, me))) throw new HttpError(403, 'verify');
  const n = (sql, ...a) => env.DB.prepare(sql).bind(...a).first('n');
  if ((await n('SELECT COUNT(*) AS n FROM transfers WHERE by_id = ? AND created_at > ?', me, now - HOUR)) >= XFER.perHour) throw new HttpError(429, 'rate_limited');
  if (kind === 'send') {
    if ((await n("SELECT COUNT(*) AS n FROM transfers WHERE from_id = ? AND kind = 'send' AND state IN ('sending', 'pending', 'accepting')", me)) >= XFER.outMax) throw new HttpError(429, 'too_many');
    await caps(env, me, them.id, c, now);
  } else {
    if ((await n("SELECT COUNT(*) AS n FROM transfers WHERE to_id = ? AND kind = 'request' AND state IN ('pending', 'paying')", me)) >= XFER.asksMax) throw new HttpError(429, 'too_many');
    if (await n("SELECT COUNT(*) AS n FROM transfers WHERE to_id = ? AND from_id = ? AND kind = 'request' AND state = 'pending'", me, them.id)) throw new HttpError(409, 'pending');
  }
  const send = kind === 'send';
  const r = {
    id: rid(), kind, from_id: send ? me : them.id, to_id: send ? them.id : me, by_id: me, nonce, c, memo: memo || null,
    state: send ? 'sending' : 'pending', why: null, created_at: now, expires_at: now + (send ? XFER.ttl : XFER.askTtl), sent_at: send ? now : null, at: now, settled_at: null, by_ip: await ipHash(request), answer_ip: null,
  };
  const cols = Object.keys(r);
  const ins = await env.DB.prepare('INSERT INTO transfers (' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ') ON CONFLICT DO NOTHING').bind(...cols.map((k) => r[k])).run();
  if (!ins.meta.changes) return { r: await env.DB.prepare('SELECT * FROM transfers WHERE by_id = ? AND nonce = ?').bind(me, nonce).first(), others: [] };
  if (send) {
    const why = await DRIVE.sending(env, r, now);
    if (why === 'funds') throw new HttpError(402, 'funds');
  }
  return { r, others: [them.id] };
}

/** Pay a request, accept or decline one sent to me, or cancel my own: the row, after its owner is checked. */
async function answer(env, me, body, action, request, now) {
  const r = typeof body.id === 'string' && (await env.DB.prepare('SELECT * FROM transfers WHERE id = ?').bind(body.id).first());
  const other = r && (r.from_id === me ? r.to_id : r.to_id === me ? r.from_id : null);
  if (!other) throw new HttpError(404, 'not_found');
  const mineToAnswer = r.by_id !== me;
  if (action === 'cancel' ? r.by_id !== me : !mineToAnswer) throw new HttpError(404, 'not_found');
  if ((action === 'accept' && r.kind !== 'send') || (action === 'pay' && r.kind !== 'request')) throw new HttpError(400, 'bad_action');
  if (r.state !== 'pending') {
    const done = (action === 'accept' && ['accepting', 'done'].includes(r.state)) || (action === 'pay' && ['paying', 'paid'].includes(r.state));
    if (done) return { r, others: [] };
    throw new HttpError(409, 'gone');
  }
  if (action === 'decline' || action === 'cancel') {
    if (!(await end(env, r, action === 'decline' ? 'declined' : 'cancelled', now))) throw new HttpError(409, 'gone');
    return { r, others: [other] };
  }
  if (r.expires_at <= now) {
    await end(env, r, 'expired', now);
    throw new HttpError(409, 'gone');
  }
  const p = await pair(env, me, other);
  if (p !== 'ok') {
    await end(env, r, 'ended', now);
    throw new HttpError(p === 'blocked' ? 404 : 403, p === 'blocked' ? 'not_found' : 'friends');
  }
  const ip = await ipHash(request);
  if (action === 'accept') {
    if ((await walletOf(env, me)) + r.c > WALLET_MAX) throw new HttpError(409, 'cap');
    if (!(await step(env, r, 'pending', { state: 'accepting', answer_ip: ip }, now))) throw new HttpError(409, 'gone');
    const why = await DRIVE.accepting(env, r, now);
    if (why === 'cap') throw new HttpError(409, 'cap');
    return { r, others: [other] };
  }
  if (!(await verified(env, me))) throw new HttpError(403, 'verify');
  await caps(env, me, other, r.c, now);
  if ((await walletOf(env, other)) + r.c > WALLET_MAX) throw new HttpError(409, 'their_cap');
  if (!(await step(env, r, 'pending', { state: 'paying', sent_at: now, answer_ip: ip }, now))) throw new HttpError(409, 'gone');
  const why = await DRIVE.paying(env, r, now);
  if (why === 'funds') throw new HttpError(402, 'funds');
  if (why === 'cap') throw new HttpError(409, 'their_cap');
  return { r, others: [other] };
}

/**
 * POST /api/transfers: { action: 'send' | 'request', code, c, memo?, nonce } or { action: 'accept' | 'decline' | 'pay' |
 * 'cancel', id }. A repeated nonce or an answer already given answers as the first did. Answers with the listing and
 * the row's id.
 */
export async function postTransfers(request, env) {
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  const action = body?.action, now = Date.now();
  await ensureCode(env, me);
  const due = await settle(env, me, now);
  let out;
  try {
    if (action === 'send' || action === 'request') out = await create(env, me, body, action, request, now);
    else if (['accept', 'decline', 'pay', 'cancel'].includes(action)) out = await answer(env, me, body, action, request, now);
    else throw new HttpError(400, 'bad_action');
  } finally {
    if (due.length) await tell(env, due);
  }
  await tell(env, [...out.others, me]);
  return json({ id: out.r.id, state: out.r.state, ...(await listing(env, me)) }, action === 'send' || action === 'request' ? 201 : 200);
}
