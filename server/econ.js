import { ECON } from '../src/net/protocol.js';
import { apply, retarget, WALLET_MAX } from '../src/economy/actions.js';
import { fitFromCloset } from '../src/economy/closet.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave, logAnomaly } from './save.js';
import { announce, catchEvent, whereIs } from './news.js';

const TRIES = 4, CIDS = 32, MOVED_KEPT = 32;
const QUIET = new Set(['funds', 'too_soon', 'full', 'in_hand', 'no_fix']);
/** A table payout of at least this many cents is logged to anomalies for review. It is never refused. */
const BIG_WIN = 1_000_000;

/**
 * Credits a server-only payout (PAYOUTS with `server`, such as a paintball knockout the Region confirmed) to an
 * account, through the same rules and meters as POST /api/econ. Returns the cents paid (0 when the meter or
 * the wallet cap took it all).
 */
export async function grant(env, accountId, src, c, now = Date.now()) {
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    const s = economyOf(data);
    const r = apply(s, { t: 'earn', src, c }, { now, meter: book.meter, trusted: true });
    if (!r.ok) return 0;
    putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now)) return r.c;
  }
  return 0;
}

/**
 * POST /api/econ: applies a device's queued economy actions in order with the server's clock and meters,
 * and answers with the resulting OWNED keys, in their sections. Each act carries an increasing number `n` per `cid`;
 * an act at or below the last number taken from that cid is a replay and is skipped, so a retried or
 * resent batch never applies twice. A refused act (not enough money, an unknown item) is skipped too.
 * An item an act makes lands on the uid `u` it asks for unless the backpack already holds one there (made in
 * another tab or on another device); then later acts from that cid that use `u` are pointed at the uid it got,
 * and a replay of the act answers with that uid, so a device never uses up an item it didn't make.
 */
export async function econ(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const cid = typeof body?.cid === 'string' && new RegExp('^[\\w-]{1,' + ECON.cidMax + '}$').test(body.cid) ? body.cid : null;
  const acts = Array.isArray(body?.acts) ? body.acts : null;
  if (!cid || !acts || acts.length > ECON.actsMax || acts.some((a) => !a || typeof a !== 'object' || !Number.isSafeInteger(a.n))) throw new HttpError(400, 'bad_actions');
  const fix = acts.some((a) => a.t === 'cast') ? await whereIs(env, body.room, accountId) : null;
  const look = acts.some((a) => a.t === 'piecesell') ? await lookOf(env, accountId) : null;
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const from = row?.version ?? 0;
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    delete book.house;
    const ctx = { now, meter: book.meter, server: true, fix };
    const s = economyOf(data);
    const wornFit = look ? fitFromCloset(look.fit, s.closet) : {}, off = new Set();
    const worn = look ? new Set(Object.values(wornFit).map((e) => e[4])) : null;
    const was = book.seen[cid] || {};
    let seen = was.n ?? 0;
    const made = Array.isArray(was.m) ? [...was.m] : [], moved = new Map();
    const results = [], odd = [], news = [];
    const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    for (const sent of acts) {
      if (sent.n <= seen) {
        const m = made.find((x) => x[0] === sent.n);
        if (m) moved.set(m[1], m[2]);
        results.push({ n: sent.n, dup: true, ...(m ? { u: m[2] } : {}) });
        continue;
      }
      seen = sent.n;
      const a = retarget(sent, moved);
      const { items, seed, ...r } = apply(s, a, { ...ctx, rand, worn });
      if (r.ok && r.item && Number.isInteger(a.u) && r.item.u !== a.u) {
        moved.set(a.u, r.item.u);
        made.push([a.n, a.u, r.item.u]);
      }
      if (r.ok && a.t === 'piecesell') for (const u of a.us) if (worn.has(u)) off.add(u);
      const it = r.ok && a.t === 'land' && catchEvent(accountId, r.line);
      if (it) news.push(it);
      results.push({ n: a.n, ...r });
      if (r.clipped || (!r.ok && !QUIET.has(r.err))) odd.push({ t: a.t, src: a.src ?? a.op, err: r.err, want: a.c, got: r.c });
    }
    book.seen[cid] = { n: seen, at: now, ...(made.length ? { m: made.slice(-MOVED_KEPT) } : {}) };
    const cids = Object.entries(book.seen).sort((x, y) => y[1].at - x[1].at);
    if (cids.length > CIDS) book.seen = Object.fromEntries(cids.slice(0, CIDS));
    putEconomy(data, s);
    if (!(await writeSave(env, accountId, from, data, now))) continue;
    if (off.size) await takeOff(env, accountId, look, Object.keys(wornFit).filter((slot) => off.has(wornFit[slot][4])));
    if (odd.length) await logAnomaly(env, accountId, { kind: 'econ', detail: odd.slice(0, 20) }, now);
    if (news.length) await announce(env, body.room, news);
    return json({ version: from + 1, from, seen, sections: ownedOf(data), results });
  }
  throw new HttpError(409, 'busy');
}

/** The account's saved look, for the pieces it wears. */
async function lookOf(env, accountId) {
  const row = await env.DB.prepare('SELECT look FROM accounts WHERE id = ?').bind(accountId).first();
  try {
    return JSON.parse(row?.look || 'null') || {};
  } catch {
    return {};
  }
}

/** Takes the slots of pieces sold with `off` out of the saved look, so it never names a piece the closet no longer holds. */
async function takeOff(env, accountId, look, slots) {
  const fit = Object.fromEntries(Object.entries(look.fit || {}).filter(([slot]) => !slots.includes(slot)));
  const next = { ...look, fit };
  if (!Object.keys(fit).length) delete next.fit;
  await env.DB.prepare('UPDATE accounts SET look = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(next), Date.now(), accountId).run();
}

/** The account's wallet in cents (0 without a save). */
export async function walletOf(env, accountId) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first();
  return row ? economyOf(stored(row)).wallet.cents : 0;
}

const MOVES_KEPT = 128;
/**
 * Moves money between an account's wallet and a table the Casino DO deals (server/casino.js): c < 0 stakes a bet
 * and is refused when the wallet can't cover it, c > 0 pays back. Each move carries a unique key, recorded in
 * table_moves in the same transaction as the wallet and kept as long as the account, so a retried move never applies
 * twice however late it comes; a key in the save's list of its last moves (econ.moves) counts as applied too. Until
 * migration 0008 has made table_moves, that list alone keeps moves from applying twice, as before. Payouts of BIG_WIN
 * or more are logged to anomalies. Returns { ok, c } with the cents moved, { ok, c: 0, dup } for a replay or a voided
 * move, or { ok: false, err }.
 */
export async function tableMove(env, accountId, key, c, game, now = Date.now()) {
  if (!accountId || !Number.isSafeInteger(c) || !c) return { ok: false, err: 'bad_amount' };
  for (let i = 0; i < TRIES; i++) {
    const r = await receipt(env, accountId, key);
    if (r) return { ok: true, c: 0, dup: true };
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    const done = (book.moves ||= []);
    if (done.includes(key)) return { ok: true, c: 0, dup: true };
    const s = economyOf(data);
    if (-c > s.wallet.cents) return { ok: false, err: 'funds' };
    const got = c < 0 ? c : Math.min(c, WALLET_MAX - s.wallet.cents);
    s.wallet.cents += got;
    done.push(key);
    if (done.length > MOVES_KEPT) done.splice(0, done.length - MOVES_KEPT);
    putEconomy(data, s);
    const also = r === undefined ? [] : [env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) SELECT ?, ?, ?, ? WHERE changes() = 1').bind(accountId, key, got, now)];
    try {
      if (!(await writeSave(env, accountId, row?.version ?? 0, data, now, also))) continue;
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String(e?.message))) continue;
      throw e;
    }
    if (c >= BIG_WIN || got < c) await logAnomaly(env, accountId, { kind: 'econ', detail: [{ t: game, src: 'table', ...(got < c ? { clipped: true, want: c, got } : { big: c }) }] }, now);
    return { ok: true, c: got };
  }
  return { ok: false, err: 'busy' };
}

/**
 * Takes back table move `key` of c cents when it is not known whether it applied (a table crashed or gave up after
 * asking for it): if it applied, the cents it moved go back under the key `key:back`; if it never did, it is voided
 * (a receipt of 0 cents, or the key in econ.moves before table_moves exists), so a late copy of it can't apply.
 * Returns what tableMove returns for the move back, or { ok, c: 0, void } for a void.
 */
export async function tableUndo(env, accountId, key, c, game, now = Date.now()) {
  for (let i = 0; i < TRIES; i++) {
    const r = await receipt(env, accountId, key);
    if (r) return r.c ? tableMove(env, accountId, key + ':back', -r.c, game, now) : { ok: true, c: 0, dup: true };
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const done = ((data.econ ||= { meter: {}, seen: {} }).moves ||= []);
    if (done.includes(key)) return tableMove(env, accountId, key + ':back', -c, game, now);
    if (r === undefined) {
      done.push(key);
      if (done.length > MOVES_KEPT) done.splice(0, done.length - MOVES_KEPT);
      if (await writeSave(env, accountId, row?.version ?? 0, data, now)) return { ok: true, c: 0, void: true };
      continue;
    }
    const v = await env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, 0, ?) ON CONFLICT DO NOTHING').bind(accountId, key, now).run();
    if (v.meta.changes) return { ok: true, c: 0, void: true };
  }
  return { ok: false, err: 'busy' };
}

/** The receipt of a table move, { c }; null when the key never applied; undefined while table_moves doesn't exist yet. */
async function receipt(env, accountId, key) {
  try {
    return await env.DB.prepare('SELECT c FROM table_moves WHERE account_id = ? AND key = ?').bind(accountId, key).first();
  } catch (e) {
    if (/no such table: table_moves/i.test(String(e?.message))) return undefined;
    throw e;
  }
}
