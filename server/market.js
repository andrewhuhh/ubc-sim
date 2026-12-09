// Player listings: GET and POST /api/market. Listing an item takes it out of the seller's save and inserts its row in one
// D1 batch (the save's version-checked UPDATE, then INSERT ... WHERE changes() = 1), so an item is always in exactly
// one place. A purchase is one batch too: the buyer's save write (wallet down, item in on a new uid), the listing's
// open -> sold, each followed by a guard insert into market_moves whose NOT NULL c is CASE WHEN changes() = 1, so a
// batch that loses either race fails and rolls back whole. The seller is paid after, by a keyed tableMove (server/econ.js,
// game 'market', key 'mkt:<id>:pay'), and the row goes sold -> paid; a row left sold is paid on by the seller's next
// market call or the minute cron. Delist and expiry take an open row to returning, and the item goes back in the same
// kind of batch (returning -> returned), or waits there, claimable, while the backpack is full or a decor piece has no
// live lease. Prices come from economy/prices.js (marketBand, marketFee); the client names only uids and its price.
// Rows are the audit log: nothing deletes them.
import { LISTINGS, XFER } from '../src/net/protocol.js';
import { MARKET_OPEN } from '../src/core/flags.js';
import { marketBand, marketFee, bagCap } from '../src/economy/prices.js';
import { cleanItem, keyLive, receiveItem } from '../src/economy/actions.js';
import { DECOR_PIECE, DECOR_OWN } from '../src/activities/residences/decordata.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, writeSave, logAnomaly } from './save.js';
import { tableMove } from './econ.js';
import { postDiscord, escapeDiscord } from './discord.js';

const GAME = 'market';
const TRIES = 4;
const HOUR = 3600 * 1000, DAY = 24 * HOUR;
const NONCE = /^[\w-]{8,40}$/;
const ID = /^[0-9a-f]{16}$/;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

/** The market is open when the flag is, or when the Worker's MARKET_OPEN var is '1' (tests and wrangler dev). */
export const marketOpen = (env) => MARKET_OPEN || env?.MARKET_OPEN === '1';

async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return null;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('xfer:' + ip));
  return Array.from(new Uint8Array(d).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

const isConstraint = (e) => /UNIQUE|constraint|NOT NULL/i.test(String(e?.message));

/** A guard statement for a write batch: fails the batch unless the statement before it changed exactly one row. */
const guard = (env, account, key, c, now) => env.DB.prepare('INSERT INTO market_moves (account_id, key, c, at) VALUES (?, ?, CASE WHEN changes() = 1 THEN ? END, ?)').bind(account, key, c, now);

async function load(env, id) {
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(id).first();
  if (!row) return null;
  const data = stored(row);
  return { version: row.version, data, s: economyOf(data) };
}

/** Writes s back into the save at its version, batched with `also`; false when the version moved or a guard failed. */
async function put(env, id, sv, now, also) {
  putEconomy(sv.data, sv.s);
  try {
    return await writeSave(env, id, sv.version, sv.data, now, also);
  } catch (e) {
    if (isConstraint(e)) return false;
    throw e;
  }
}

/** Moves row r from state `from` to the fields in `set` if nothing else moved it first; true when it did. */
async function step(env, r, from, set, now) {
  const cols = Object.keys(set);
  const res = await env.DB.prepare('UPDATE market_listings SET ' + cols.map((k) => k + ' = ?').join(', ') + ', at = ? WHERE id = ? AND state = ?')
    .bind(...cols.map((k) => set[k]), now, r.id, from).run();
  if (!res.meta.changes) return false;
  Object.assign(r, set, { at: now });
  return true;
}

/** Whether s has room for the listed item: a backpack slot, or for decor a live lease and room under DECOR_OWN. */
function room(s, item, now) {
  if (item.decor) return !keyLive(s.home, now) ? 'locked' : (s.home.decor?.length || 0) >= DECOR_OWN ? 'full' : null;
  return s.backpack.items.length >= bagCap(s.backpack) ? 'full' : null;
}

/** Puts the listed item into s: decor packed into the home, anything else in the backpack on a new uid. Returns the uid (decor: its index). */
function deliver(s, item, now) {
  if (item.decor) {
    (s.home.decor ||= []).push({ id: item.decor });
    return s.home.decor.length - 1;
  }
  return receiveItem(s.backpack, cleanItem(item), now).u;
}

/** Takes the item a list request names out of s: { decor: i } a packed piece, else backpack uid u. Returns { item } or { err }. */
function takeOut(s, body, now) {
  if (Number.isInteger(body.decor)) {
    const e = s.home.decor?.[body.decor];
    if (!e || !DECOR_PIECE[e.id]) return { err: 'bad_item' };
    if (!keyLive(s.home, now)) return { err: 'locked' };
    if (e.s != null) return { err: 'out' };
    s.home.decor.splice(body.decor, 1);
    return { item: { decor: e.id } };
  }
  const i = s.backpack.items.findIndex((x) => x.u === body.u);
  if (i < 0) return { err: 'bad_item' };
  const e = s.backpack.items[i];
  if (e.lk) return { err: 'locked' };
  if (!marketBand(e)) return { err: 'not_listable' };
  s.backpack.items.splice(i, 1);
  const { u, at, lk, ...item } = e;
  return { item };
}

const itemOfRow = (r) => JSON.parse(r.item);

/** Sends a returning row's item back to its seller. Answers null when it went back, else why it waits. */
async function giveBack(env, r, now) {
  const item = itemOfRow(r);
  for (let t = 0; t < TRIES; t++) {
    const sv = await load(env, r.seller_id);
    if (!sv) return 'busy';
    const why = room(sv.s, item, now);
    if (why) return why;
    deliver(sv.s, item, now);
    const ok = await put(env, r.seller_id, sv, now, [
      guard(env, r.seller_id, 'mkt:' + r.id + ':saved', 0, now),
      env.DB.prepare("UPDATE market_listings SET state = 'returned', settled_at = ?, at = ? WHERE id = ? AND state = 'returning'").bind(now, now, r.id),
      guard(env, r.seller_id, 'mkt:' + r.id + ':back', 0, now),
    ]);
    if (ok) {
      Object.assign(r, { state: 'returned', settled_at: now, at: now });
      return null;
    }
    const cur = await env.DB.prepare('SELECT state FROM market_listings WHERE id = ?').bind(r.id).first('state');
    if (cur !== 'returning') return 'gone';
  }
  return 'busy';
}

/** Pays a sold row's seller what it sold for less the fee, once. Answers null when paid. */
async function payOut(env, r, now) {
  const m = await tableMove(env, r.seller_id, 'mkt:' + r.id + ':pay', r.c - r.fee, GAME, now);
  if (!m.ok) return m.err;
  await step(env, r, 'sold', { state: 'paid', settled_at: now }, now);
  return null;
}

/** Takes an open row past its time to returning and tries to send it back. */
async function expire(env, r, now) {
  if (await step(env, r, 'open', { state: 'returning', why: 'expired' }, now)) await giveBack(env, r, now);
}

/** Drives what is due on rows the seller `me` holds: expired listings go back, waiting returns retry, unpaid sales pay. */
export async function settleMarket(env, me, now = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM market_listings WHERE seller_id = ?1 AND ((state = 'open' AND expires_at <= ?2) OR state = 'returning' OR (state = 'sold' AND at <= ?3)) LIMIT 50",
  ).bind(me, now, now - LISTINGS.stale).all();
  for (const r of results) {
    if (r.state === 'open') await expire(env, r, now);
    else if (r.state === 'returning') await giveBack(env, r, now);
    else await payOut(env, r, now);
  }
}

/** The minute cron (server/index.js): expires open listings past their time and pays sales left unpaid, 50 of each a run. */
export async function tickMarket(env, now = Date.now()) {
  let due;
  try {
    due = await env.DB.prepare("SELECT * FROM market_listings WHERE (state = 'open' AND expires_at <= ?) OR (state = 'sold' AND at <= ?) LIMIT 50").bind(now, now - LISTINGS.stale).all();
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return;
    throw e;
  }
  for (const r of due.results) {
    if (r.state === 'open') await expire(env, r, now);
    else await payOut(env, r, now);
  }
}

/**
 * Premiums paid through the market in the last day, in cents: what sales in it cost above their floor, as the buyer
 * (`col` buyer_id) or the seller (seller_id). The e-transfer caps count them (server/etransfer.js), so an overpriced
 * listing moves no more between two accounts than a transfer could. 0 until migration 0052.
 */
export async function premiums(env, col, id, now = Date.now()) {
  try {
    return await env.DB.prepare('SELECT COALESCE(SUM(c - ref), 0) AS n FROM market_listings WHERE ' + col + " = ? AND sold_at > ? AND state IN ('sold', 'paid') AND c > ref").bind(id, now - DAY).first('n');
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return 0;
    throw e;
  }
}

/** Refuses a premium that would take either party past the e-transfer daily caps (transfers and market premiums together). */
async function caps(env, buyer, seller, premium, now) {
  if (premium <= 0) return;
  const sum = (col, id) => env.DB.prepare('SELECT COALESCE(SUM(c), 0) AS n FROM transfers WHERE ' + col + " = ? AND sent_at > ? AND state IN ('sending', 'pending', 'accepting', 'done', 'paying', 'paid')").bind(id, now - DAY).first('n');
  if ((await sum('from_id', buyer)) + (await premiums(env, 'buyer_id', buyer, now)) + premium > XFER.daySent) throw new HttpError(429, 'day_cap');
  if ((await sum('to_id', seller)) + (await premiums(env, 'seller_id', seller, now)) + premium > XFER.dayGot) throw new HttpError(429, 'their_day_cap');
}

const count = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first('n');

/** Posts a sale to the staff log when it is big, far over its floor, or between a pair that shares an IP or are friends well over the floor. */
async function watch(env, r, now) {
  const x = r.ref > 0 ? r.c / r.ref : 0;
  const ip = r.seller_ip && r.seller_ip === r.buyer_ip;
  const friends = !ip && x >= LISTINGS.flagX && (await count(env, 'SELECT COUNT(*) AS n FROM friends WHERE account_id = ? AND friend_id = ?', r.buyer_id, r.seller_id)) > 0;
  const big = r.c >= LISTINGS.big || x >= LISTINGS.bigX;
  if (!ip && !friends && !big) return;
  const who = await env.DB.prepare('SELECT id, code, name FROM accounts WHERE id IN (?, ?)').bind(r.seller_id, r.buyer_id).all();
  const tag = (id) => { const a = who.results.find((w) => w.id === id); return escapeDiscord((a?.name || '?') + ' (' + (a?.code || id.slice(0, 8)) + ')'); };
  const item = itemOfRow(r), what = escapeDiscord(item.decor || item.k + ':' + item.id + (item.shiny ? ' shiny' : ''));
  const why = ip ? 'same IP' : friends ? 'friends, ' + x.toFixed(1) + '× floor' : x >= LISTINGS.bigX ? x.toFixed(1) + '× floor' : 'big sale';
  if (ip || friends) await logAnomaly(env, r.buyer_id, { kind: 'market_pair', detail: { id: r.id, seller: r.seller_id, c: r.c, ref: r.ref, why } }, now);
  const usd = (c) => '$' + (c / 100).toFixed(2);
  await postDiscord(env, 'market', { content: 'Market sale ' + r.id + ': ' + tag(r.seller_id) + ' → ' + tag(r.buyer_id) + ', ' + what + ' for ' + usd(r.c) + ' (floor ' + usd(r.ref) + '), ' + why });
}

async function list(env, me, body, request, now) {
  const nonce = body.nonce;
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) throw new HttpError(400, 'bad_nonce');
  const again = await env.DB.prepare('SELECT * FROM market_listings WHERE seller_id = ? AND nonce = ?').bind(me, nonce).first();
  if (again) return again;
  const c = body.c;
  if (!Number.isSafeInteger(c) || c <= 0) throw new HttpError(400, 'bad_amount');
  if (!Number.isInteger(body.decor) && !Number.isInteger(body.u)) throw new HttpError(400, 'bad_item');
  const acct = await env.DB.prepare('SELECT email, created_at FROM accounts WHERE id = ?').bind(me).first();
  if (!acct?.email) throw new HttpError(403, 'verify');
  if (now - acct.created_at < LISTINGS.age) throw new HttpError(403, 'too_new');
  if ((await count(env, 'SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND created_at > ?', me, now - HOUR)) >= LISTINGS.perHour) throw new HttpError(429, 'rate_limited');
  if ((await count(env, "SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND state = 'open'", me)) >= LISTINGS.open) throw new HttpError(429, 'too_many');
  const ip = await ipHash(request);
  for (let t = 0; t < TRIES; t++) {
    const sv = await load(env, me);
    if (!sv) throw new HttpError(400, 'bad_item');
    const out = takeOut(sv.s, body, now);
    if (out.err) throw new HttpError(out.err === 'bad_item' ? 400 : 409, out.err);
    const band = marketBand(out.item);
    if (!band) throw new HttpError(409, 'not_listable');
    if (c < band[0] || c > band[1]) throw new HttpError(409, 'price', { lo: band[0], hi: band[1] });
    const r = {
      id: rid(), seller_id: me, nonce, k: out.item.decor ? 'decor' : out.item.k, item_id: out.item.decor || out.item.id, item: JSON.stringify(out.item),
      ref: band[0], c, fee: marketFee(c), state: 'open', why: null, created_at: now, expires_at: now + LISTINGS.ttl, at: now, seller_ip: ip,
    };
    const cols = Object.keys(r);
    const ins = env.DB.prepare('INSERT INTO market_listings (' + cols.join(', ') + ') SELECT ' + cols.map(() => '?').join(', ') + ' WHERE changes() = 1').bind(...cols.map((k) => r[k]));
    if (await put(env, me, sv, now, [ins])) {
      const got = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(r.id).first();
      if (got) return got;
    }
    const raced = await env.DB.prepare('SELECT * FROM market_listings WHERE seller_id = ? AND nonce = ?').bind(me, nonce).first();
    if (raced) return raced;
  }
  throw new HttpError(503, 'busy');
}

async function buy(env, me, body, request, now) {
  const nonce = body.nonce;
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) throw new HttpError(400, 'bad_nonce');
  const again = await env.DB.prepare('SELECT * FROM market_listings WHERE buyer_id = ? AND buy_nonce = ?').bind(me, nonce).first();
  if (again) return again;
  if (typeof body.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  const r = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(body.id).first();
  if (!r || r.state !== 'open' || r.expires_at <= now) throw new HttpError(409, 'gone');
  if (r.seller_id === me) throw new HttpError(400, 'own');
  if (body.c !== r.c) throw new HttpError(409, 'price', { c: r.c });
  if ((await count(env, 'SELECT COUNT(*) AS n FROM market_listings WHERE buyer_id = ? AND sold_at > ?', me, now - HOUR)) >= LISTINGS.buysHour) throw new HttpError(429, 'rate_limited');
  await caps(env, me, r.seller_id, r.c - r.ref, now);
  const item = itemOfRow(r), ip = await ipHash(request);
  for (let t = 0; t < TRIES; t++) {
    const sv = await load(env, me);
    if (!sv) throw new HttpError(402, 'funds');
    if (sv.s.wallet.cents < r.c) throw new HttpError(402, 'funds');
    const why = room(sv.s, item, now);
    if (why) throw new HttpError(409, why);
    sv.s.wallet.cents -= r.c;
    const u = deliver(sv.s, item, now);
    const ok = await put(env, me, sv, now, [
      guard(env, me, 'mkt:' + r.id + ':got', r.c, now),
      env.DB.prepare("UPDATE market_listings SET state = 'sold', buyer_id = ?, buy_nonce = ?, got_u = ?, buyer_ip = ?, sold_at = ?, at = ? WHERE id = ? AND state = 'open' AND expires_at > ?").bind(me, nonce, u, ip, now, now, r.id, now),
      guard(env, me, 'mkt:' + r.id + ':buy', r.c, now),
    ]);
    if (ok) {
      Object.assign(r, { state: 'sold', buyer_id: me, buy_nonce: nonce, got_u: u, buyer_ip: ip, sold_at: now, at: now });
      await payOut(env, r, now);
      await watch(env, r, now).catch((err) => console.error('market watch', String(err)));
      return r;
    }
    const cur = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(r.id).first();
    if (cur?.buyer_id === me && cur.buy_nonce === nonce) return cur;
    if (!cur || cur.state !== 'open' || cur.expires_at <= now) throw new HttpError(409, 'gone');
  }
  throw new HttpError(503, 'busy');
}

async function delist(env, me, body, now) {
  if (typeof body.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  const r = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ? AND seller_id = ?').bind(body.id, me).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.state === 'open' && !(await step(env, r, 'open', { state: 'returning', why: 'delisted' }, now))) {
    const cur = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(r.id).first();
    Object.assign(r, cur);
  }
  if (r.state === 'returning') await giveBack(env, r, now);
  if (r.state !== 'returning' && r.state !== 'returned') throw new HttpError(409, 'sold');
  return r;
}

async function claim(env, me, body, now) {
  if (typeof body.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  const r = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ? AND seller_id = ?').bind(body.id, me).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.state === 'returning') {
    const why = await giveBack(env, r, now);
    if (why && why !== 'gone') throw new HttpError(409, why);
  }
  return r;
}

/** A row as the client sees it: no IPs, nonces or other account's ids; your own sold rows name the buyer. */
const view = (r, me) => ({
  id: r.id, item: itemOfRow(r), c: r.c, ref: r.ref, fee: r.seller_id === me ? r.fee : undefined, state: r.state, why: r.why,
  until: r.expires_at, mine: r.seller_id === me, bought: r.buyer_id === me, seller: r.code ? { code: r.code, name: r.name } : undefined, sold: r.sold_at,
  buyer: r.seller_id === me && r.bname ? r.bname : undefined,
});

async function listing(env, me, k, now = Date.now()) {
  const SEL = 'SELECT m.*, a.code, a.name FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id';
  const kind = typeof k === 'string' && /^[a-z]{1,12}$/.test(k) ? k : null;
  const [open, mine] = await env.DB.batch([
    kind
      ? env.DB.prepare(SEL + " WHERE m.state = 'open' AND m.expires_at > ? AND m.k = ? ORDER BY m.created_at DESC LIMIT ?").bind(now, kind, LISTINGS.page)
      : env.DB.prepare(SEL + " WHERE m.state = 'open' AND m.expires_at > ? ORDER BY m.created_at DESC LIMIT ?").bind(now, LISTINGS.page),
    env.DB.prepare('SELECT m.*, a.code, a.name, b.name AS bname FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id LEFT JOIN accounts b ON b.id = m.buyer_id' + " WHERE m.seller_id = ? AND (m.state IN ('open', 'returning') OR m.at > ?) ORDER BY m.created_at DESC LIMIT ?").bind(me, now - 7 * DAY, LISTINGS.page),
  ]);
  return { open: open.results.map((r) => view(r, me)), mine: mine.results.map((r) => view(r, me)), max: LISTINGS.open };
}

function gate(env) {
  if (!marketOpen(env)) throw new HttpError(404, 'closed');
}

/** GET /api/market[?k=kind]: settles what is due on your rows, then lists open listings (newest first) and yours. */
export async function getMarket(request, env) {
  gate(env);
  const { accountId: me } = await requireSession(env, request);
  await settleMarket(env, me);
  return json(await listing(env, me, new URL(request.url).searchParams.get('k')), 200, { 'Cache-Control': 'no-store' });
}

/**
 * POST /api/market: { action: 'list', u | decor, c, nonce } lists a backpack item by uid or a packed decor piece by index
 * at c cents; { action: 'buy', id, c, nonce } buys at the price the buyer saw (409 price when it differs); { action:
 * 'delist', id } and { action: 'claim', id } take back a listing or a return that waited for room. A repeated nonce
 * answers as the first did. Answers with the row and the listing.
 */
export async function postMarket(request, env) {
  gate(env);
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  const now = Date.now();
  await settleMarket(env, me, now);
  let r;
  if (body?.action === 'list') r = await list(env, me, body, request, now);
  else if (body?.action === 'buy') r = await buy(env, me, body, request, now);
  else if (body?.action === 'delist') r = await delist(env, me, body, now);
  else if (body?.action === 'claim') r = await claim(env, me, body, now);
  else throw new HttpError(400, 'bad_action');
  return json({ row: view(r, me), ...(await listing(env, me, null, now)) }, body.action === 'list' ? 201 : 200);
}
