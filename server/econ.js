import { ECON } from '../src/net/protocol.js';
import { apply, WALLET_MAX } from '../src/economy/actions.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { liveWeather } from './weather.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave, logAnomaly } from './save.js';
import { announce, catchEvent, casinoEvent } from './news.js';

const TRIES = 4, CIDS = 16, TABLES = 4;
/** Acts whose outcome depends on the weather, which the server reads itself (weather.js) instead of taking the client's. */
const WEATHERED = new Set(['cast', 'sell', 'clothsell']);
const QUIET = new Set(['funds', 'too_soon', 'full', 'in_hand']);
/** A casino payout or poker cash-out of at least this many cents is logged to anomalies for review. It is never refused. */
const BIG_WIN = 1_000_000, CASINO = new Set(['bj', 'poker']);

/**
 * The poker tables' banks (D1 casino_tables): the chips bought in at each table and not yet cashed out.
 * apply() draws on the copy read for this try; commit() takes what it drew out of D1 before the save is written
 * (refused if another account got there first) and adds what was bought in after, so a crash between the two
 * writes can lose chips but never make them.
 */
async function banks(env, acts) {
  const ids = [...new Set(acts.filter((a) => a.t === 'poker' && typeof a.tb === 'string').map((a) => a.tb))];
  if (ids.length > TABLES) throw new HttpError(400, 'bad_actions');
  const have = new Map(), delta = new Map();
  for (const id of ids) have.set(id, (await env.DB.prepare('SELECT chips FROM casino_tables WHERE id = ?').bind(id).first('chips')) ?? 0);
  const move = (id, c) => {
    have.set(id, have.get(id) + c);
    delta.set(id, (delta.get(id) ?? 0) + c);
  };
  const credit = (list) => Promise.all(list.map(([id, c]) => env.DB.prepare('INSERT INTO casino_tables (id, chips) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET chips = chips + excluded.chips').bind(id, c).run()));
  return {
    tables: {
      take(id, c) {
        const got = Math.max(0, Math.min(c, have.get(id)));
        move(id, -got);
        return got;
      },
      put: move,
    },
    /** Takes the chips cashed out from D1. Returns a function that gives them back, or null when a bank ran short. */
    async reserve() {
      const done = [];
      for (const [id, d] of delta) {
        if (d >= 0) continue;
        const res = await env.DB.prepare('UPDATE casino_tables SET chips = chips - ? WHERE id = ? AND chips >= ?').bind(-d, id, -d).run();
        if (!res.meta.changes) {
          await credit(done);
          return null;
        }
        done.push([id, -d]);
      }
      return () => credit(done);
    },
    commit: () => credit([...delta].filter(([, d]) => d > 0)),
  };
}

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
 * Casino acts carry their outcome back in the result's out.
 */
/**
 * A settled casino act's net win in cents, for the room news (server/news.js): a roulette or dice round's wallet change, a
 * blackjack round's payout less every hand's bet once it settles, and a poker cash-out less the buy-ins at that table since the last one.
 */
function winOf(a, r, delta, book) {
  if (a.t === 'roulette' || a.t === 'dice') return delta;
  if (a.t === 'bj') return r.c > 0 && r.out?.phase === 'done' ? r.c - (book.house.bj?.hands || []).reduce((n, h) => n + h.bet, 0) : 0;
  const bought = (book.buyin ||= {});
  if (a.op === 'in') {
    bought[a.tb] = (bought[a.tb] || 0) + r.c;
    return 0;
  }
  const net = r.c - (bought[a.tb] || 0);
  delete bought[a.tb];
  return net;
}

export async function econ(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const cid = typeof body?.cid === 'string' && new RegExp('^[\\w-]{1,' + ECON.cidMax + '}$').test(body.cid) ? body.cid : null;
  const acts = Array.isArray(body?.acts) ? body.acts : null;
  if (!cid || !acts || acts.length > ECON.actsMax || acts.some((a) => !a || typeof a !== 'object' || !Number.isSafeInteger(a.n))) throw new HttpError(400, 'bad_actions');
  const weather = acts.some((a) => WEATHERED.has(a.t)) ? ((await liveWeather(now)) ?? 'clear') : 'clear';
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const from = row?.version ?? 0;
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    const bank = await banks(env, acts);
    const ctx = { now, meter: book.meter, house: (book.house ||= {}), tables: bank.tables, weather };
    const s = economyOf(data);
    let seen = book.seen[cid]?.n ?? 0;
    const results = [], odd = [], news = [];
    const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    for (const a of acts) {
      if (a.n <= seen) { results.push({ n: a.n, dup: true }); continue; }
      seen = a.n;
      const before = s.wallet.cents;
      const { items, seed, ...r } = apply(s, a, { ...ctx, rand });
      if (r.ok) {
        const it = a.t === 'land' ? catchEvent(accountId, r.line) : CASINO.has(a.t) ? casinoEvent(accountId, a.t, winOf(a, r, s.wallet.cents - before, book)) : null;
        if (it) news.push(it);
      }
      results.push({ n: a.n, ...r });
      if (r.clipped || (!r.ok && !QUIET.has(r.err))) odd.push({ t: a.t, src: a.src ?? a.op, err: r.err, want: a.c, got: r.c });
      else if (r.ok && CASINO.has(a.t) && r.c >= BIG_WIN) odd.push({ t: a.t, src: a.op, big: r.c });
    }
    book.seen[cid] = { n: seen, at: now };
    const cids = Object.entries(book.seen).sort((x, y) => y[1].at - x[1].at);
    if (cids.length > CIDS) book.seen = Object.fromEntries(cids.slice(0, CIDS));
    putEconomy(data, s);
    const undo = await bank.reserve();
    if (!undo) continue;
    if (!(await writeSave(env, accountId, from, data, now))) {
      await undo();
      continue;
    }
    await bank.commit();
    if (odd.length) await logAnomaly(env, accountId, { kind: 'econ', detail: odd.slice(0, 20) }, now);
    if (news.length) await announce(env, body.room, news);
    return json({ version: from + 1, from, seen, sections: ownedOf(data), results });
  }
  throw new HttpError(409, 'busy');
}

const MOVES_KEPT = 128;
/**
 * Moves money between an account's wallet and a table the Casino DO deals (server/casino.js): c < 0 stakes a bet
 * and is refused when the wallet can't cover it, c > 0 pays back. Each move carries a unique key; a key already
 * applied is skipped, so a retried move never applies twice. Payouts of BIG_WIN or more are logged to anomalies.
 * Returns { ok, c } with the cents moved, { ok, c: 0, dup } for a replay, or { ok: false, err }.
 */
export async function tableMove(env, accountId, key, c, game, now = Date.now()) {
  if (!accountId || !Number.isSafeInteger(c) || !c) return { ok: false, err: 'bad_amount' };
  for (let i = 0; i < TRIES; i++) {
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
    if (!(await writeSave(env, accountId, row?.version ?? 0, data, now))) continue;
    if (c >= BIG_WIN || got < c) await logAnomaly(env, accountId, { kind: 'econ', detail: [{ t: game, src: 'table', ...(got < c ? { clipped: true, want: c, got } : { big: c }) }] }, now);
    return { ok: true, c: got };
  }
  return { ok: false, err: 'busy' };
}

