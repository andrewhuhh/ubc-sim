// Player listings: GET and POST /api/market. Listing an item takes it out of the seller's save and inserts its row in one
// D1 batch (the save's version-checked UPDATE, then INSERT ... WHERE changes() = 1), so an item is always in exactly
// one place. A purchase is one batch too: the buyer's save write (wallet down, item in on a new uid), the listing's
// open -> sold, each followed by a guard insert into market_moves whose NOT NULL c is CASE WHEN changes() = 1, so a
// batch that loses either race fails and rolls back whole. The seller is paid after, by a keyed tableMove (server/econ.js,
// game 'market', key 'mkt:<id>:pay'), and the row goes sold -> paid; a row left sold is paid on by the seller's next
// market call or the minute cron. Delist and expiry take an open row to returning, and the item goes back in the same
// kind of batch (returning -> returned), or waits there, claimable, while the backpack is full or a decor piece has no
// live lease. Prices come from economy/prices.js (marketBand, marketFee); the client names only uids and its price.
// Rows are the audit log: nothing deletes them. A print of your own poster (k 'print', item { print: poster id }) never
// leaves the save: its row holds one of the poster's `keep`, waits pending for staff review (server/printqueue.js) unless
// that image was approved before, and a sale hands the keep to the print it puts in the buyer's home. A poster sells
// PRINTQ.edition prints at most (printsSold), each numbered by the order it sold. A bought print resells (k RESALE,
// item { print, m, roy }: the listing it first sold from and the artist's royalty): it leaves the reseller's home like
// any decor, needs no review, keeps its number, and its sale pays the artist the royalty out of the reseller's proceeds.
// A closet piece (k 'piece', item { piece: id, c?, s }: its colourway and pattern seed, never its instance id) lists
// only while the Shop is open (shopOpen), and not while worn, locked or bound; whoever it goes to (the buyer, or the
// seller on a return) gets it under a freshly minted instance id, in the same colourway.
import { LISTINGS, XFER, PRINTQ } from '../src/net/protocol.js';
import { MARKET_OPEN, shopOpen } from '../src/core/flags.js';
import { marketBand, marketFee, marketRoyalty, bagCap } from '../src/economy/prices.js';
import { cleanItem, keyLive, receiveItem, posterId } from '../src/economy/actions.js';
import { DECOR_PIECE, DECOR_OWN, PRINT } from '../src/activities/residences/decordata.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, writeSave, logAnomaly } from './save.js';
import { tableMove, lookOf } from './econ.js';
import { PIECE } from '../src/player/cosmeticdata.js';
import { mintId, roomFor, fitFromCloset } from '../src/economy/closet.js';
import { pieceBound } from '../src/economy/prices.js';
import { postDiscord, escapeDiscord } from './discord.js';
import { printAlert } from './alerts.js';
import { presence } from './social.js';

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

export const isConstraint = (e) => /UNIQUE|constraint|NOT NULL/i.test(String(e?.message));

/** A guard statement for a write batch: fails the batch unless the statement before it changed exactly one row. */
export const guard = (env, account, key, c, now) => env.DB.prepare('INSERT INTO market_moves (account_id, key, c, at) VALUES (?, ?, CASE WHEN changes() = 1 THEN ? END, ?)').bind(account, key, c, now);

export async function load(env, id) {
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

/** Whether s has room for the listed item: a backpack slot, for a piece closet room (else 'closet'), for decor a live lease and room under DECOR_OWN, for a print also no print of that poster and room under PRINT.own. */
export function room(s, item, now) {
  const decor = s.home.decor || [];
  if (item.print) return !keyLive(s.home, now) ? 'locked' : decor.some((e) => e.poster === item.print) ? 'hung' : decor.filter((e) => DECOR_PIECE[e.id]?.print).length >= PRINT.own ? 'prints' : decor.length >= DECOR_OWN ? 'full' : null;
  if (item.decor) return !keyLive(s.home, now) ? 'locked' : (s.home.decor?.length || 0) >= DECOR_OWN ? 'full' : null;
  if (item.piece) return roomFor(s.closet) ? null : 'closet';
  return s.backpack.items.length >= bagCap(s.backpack) ? 'full' : null;
}

/** Puts the listed item into s: decor packed into the home (a print naming the listing it first sold from: item.m on a resale, else m), a piece in the closet on a new instance id, anything else in the backpack on a new uid. Returns the uid (decor: its index; piece: its instance id). */
export function deliver(s, item, now, m) {
  if (item.print) {
    (s.home.decor ||= []).push({ id: 'print', poster: item.print, m: item.m || m });
    return s.home.decor.length - 1;
  }
  if (item.decor) {
    (s.home.decor ||= []).push({ id: item.decor });
    return s.home.decor.length - 1;
  }
  if (item.piece) {
    const u = mintId(s.closet, Math.random);
    s.closet.pieces.push({ u, id: item.piece, ...(Number.isInteger(item.c) ? { c: item.c } : {}), s: item.s || 0, at: now });
    return u;
  }
  return receiveItem(s.backpack, cleanItem(item), now).u;
}

/** Takes the item a list request names out of s: { decor: i } a packed piece (a print bought on the Marketplace as { print, m }: a resale; one of your own poster is refused), { piece: u } a closet piece not in `worn`, else backpack uid u. Returns { item } or { err }. */
function takeOut(s, body, now, worn) {
  if (typeof body.piece === 'string') {
    const i = s.closet.pieces.findIndex((x) => x.u === body.piece), x = s.closet.pieces[i];
    if (!x) return { err: 'bad_item' };
    if (!PIECE[x.id] || pieceBound(PIECE[x.id])) return { err: 'not_listable' };
    if (x.lk) return { err: 'locked' };
    if (worn.has(x.u)) return { err: 'worn' };
    s.closet.pieces.splice(i, 1);
    return { item: { piece: x.id, ...(Number.isInteger(x.c) ? { c: x.c } : {}), s: x.s || 0 } };
  }
  if (Number.isInteger(body.decor)) {
    const e = s.home.decor?.[body.decor];
    if (!e || !DECOR_PIECE[e.id]) return { err: 'bad_item' };
    if (DECOR_PIECE[e.id].print && !(e.m && e.poster)) return { err: 'not_listable' };
    if (!keyLive(s.home, now)) return { err: 'locked' };
    if (e.s != null) return { err: 'out' };
    s.home.decor.splice(body.decor, 1);
    return { item: DECOR_PIECE[e.id].print ? { print: e.poster, m: e.m } : { decor: e.id } };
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

export const itemOfRow = (r) => JSON.parse(r.item);

/** The listing kind of a resold print: a row of its own kind, so it never counts toward the poster's edition or the review queue. */
export const RESALE = 'reprint';
/**
 * The first sale of the print a resale names (item.m), while it may still be sold on: its row (the artist is its
 * seller, its hash the image), or null when it isn't a sold print of that poster, the poster is no longer live or
 * staff revoked the image.
 */
export async function originOf(env, item) {
  if (!posterId(item.print) || typeof item.m !== 'string' || !ID.test(item.m)) return null;
  const o = await env.DB.prepare(
    "SELECT m.id, m.seller_id, m.hash, i.state AS image FROM market_listings m JOIN posters p ON p.id = m.item_id AND p.status = 'live' AND p.image IS NOT NULL LEFT JOIN print_images i ON i.hash = m.hash " +
      "WHERE m.id = ? AND m.k = 'print' AND m.item_id = ? AND m.buyer_id IS NOT NULL",
  ).bind(item.m, item.print).first();
  return o && o.image !== 'revoked' ? o : null;
}

/** A sale of a poster's print counts toward its edition for good, reversed or refunded: the row keeps its buyer. */
const EDITION = "s.k = 'print' AND s.buyer_id IS NOT NULL";
/** How many prints of a poster have sold, of PRINTQ.edition. */
export const printsSold = (env, poster) => env.DB.prepare('SELECT COUNT(*) AS n FROM market_listings s WHERE ' + EDITION + ' AND s.item_id = ?').bind(poster).first('n');
/** SQL for row m's edition columns: ed_sold, the prints of its poster sold, and ed_no, the number of sale m among them in the order they sold. */
export const EDITION_COLS = '(SELECT COUNT(*) FROM market_listings s WHERE ' + EDITION + ' AND s.item_id = m.item_id) AS ed_sold, ' +
  '(SELECT COUNT(*) FROM market_listings s WHERE ' + EDITION + ' AND s.item_id = m.item_id AND (s.sold_at < m.sold_at OR (s.sold_at = m.sold_at AND s.id <= m.id))) AS ed_no';

/** Closes a returning print row: nothing goes back, and the poster's keep the row held is let go. */
export async function letGo(env, r, now) {
  const [res] = await env.DB.batch([
    env.DB.prepare("UPDATE market_listings SET state = 'returned', settled_at = ?, at = ? WHERE id = ? AND state = 'returning'").bind(now, now, r.id),
    env.DB.prepare('UPDATE posters SET keep = MAX(keep - 1, 0) WHERE id = ? AND changes() = 1').bind(r.item_id),
  ]);
  if (res.meta.changes) Object.assign(r, { state: 'returned', settled_at: now, at: now });
  return null;
}

/** Takes a pending or open print listing down (`why`: revoked, poster) and closes it. True when it was still up. */
export async function pullPrint(env, r, why, now) {
  if (!(await step(env, r, r.state, { state: 'returning', why }, now))) return false;
  await letGo(env, r, now);
  return true;
}

/** Sends a returning row's item back to its seller. Answers null when it went back, else why it waits. */
async function giveBack(env, r, now) {
  if (r.k === 'print') return letGo(env, r, now);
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
      await tellLedger(env, [r.seller_id]);
      Object.assign(r, { state: 'returned', settled_at: now, at: now });
      return null;
    }
    const cur = await env.DB.prepare('SELECT state FROM market_listings WHERE id = ?').bind(r.id).first('state');
    if (cur !== 'returning') return 'gone';
  }
  return 'busy';
}

/** Tells these accounts' open tabs the server changed their save, so each syncs its ledger (['!', { k: 'ledger' }]). Never rejects. */
export async function tellLedger(env, ids) {
  try {
    const p = presence(env);
    await Promise.all([...new Set(ids)].map((id) => p.tell(id, { k: 'ledger' })));
  } catch (err) {
    console.error('market ledger tell', String(err));
  }
}

/** The artist of a resold print (the seller of its first sale) and the royalty the resale owes them, or null for any other row. */
export async function royaltyOf(env, r) {
  if (r.k !== RESALE) return null;
  const item = itemOfRow(r), to = await env.DB.prepare('SELECT seller_id FROM market_listings WHERE id = ?').bind(item.m).first('seller_id');
  return to && item.roy > 0 ? { to, c: item.roy } : null;
}

/**
 * Pays a sold row's seller what it sold for less the fee, once, and tells the seller's tabs. A resold print pays its
 * artist the royalty first (key 'mkt:<id>:roy'), and the seller the rest. Answers null when paid.
 */
export async function payOut(env, r, now) {
  const roy = await royaltyOf(env, r);
  if (roy) {
    const a = await tableMove(env, roy.to, 'mkt:' + r.id + ':roy', roy.c, GAME, now);
    if (!a.ok) return a.err;
    await tellLedger(env, [roy.to]);
  }
  const m = await tableMove(env, r.seller_id, 'mkt:' + r.id + ':pay', r.c - r.fee - (roy?.c || 0), GAME, now);
  if (!m.ok) return m.err;
  await tellLedger(env, [r.seller_id]);
  await step(env, r, 'sold', { state: 'paid', settled_at: now }, now);
  return null;
}

/** Takes an open row past its time (or a pending one never reviewed: stale) to returning and tries to send it back. */
async function expire(env, r, now) {
  if (await step(env, r, r.state, { state: 'returning', why: r.state === 'pending' ? 'stale' : 'expired' }, now)) await giveBack(env, r, now);
}

/** Drives what is due on rows the seller `me` holds: expired listings go back, waiting returns retry, unpaid sales pay. */
export async function settleMarket(env, me, now = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM market_listings WHERE seller_id = ?1 AND ((state IN ('open', 'pending') AND expires_at <= ?2) OR state = 'returning' OR (state = 'sold' AND at <= ?3)) LIMIT 50",
  ).bind(me, now, now - LISTINGS.stale).all();
  for (const r of results) {
    if (r.state === 'open' || r.state === 'pending') await expire(env, r, now);
    else if (r.state === 'returning') await giveBack(env, r, now);
    else await payOut(env, r, now);
  }
}

/** The minute cron (server/index.js): expires open listings past their time (pending ones: stale) and pays sales left unpaid, 50 a run. */
export async function tickMarket(env, now = Date.now()) {
  let due;
  try {
    due = await env.DB.prepare("SELECT * FROM market_listings WHERE (state IN ('open', 'pending') AND expires_at <= ?) OR (state = 'sold' AND at <= ?) LIMIT 50").bind(now, now - LISTINGS.stale).all();
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return;
    throw e;
  }
  for (const r of due.results) {
    if (r.state === 'open' || r.state === 'pending') await expire(env, r, now);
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
  const item = itemOfRow(r), what = escapeDiscord(item.print ? 'print' : item.piece ? 'piece:' + item.piece + (item.c != null ? ' c' + item.c : '') : item.decor || item.k + ':' + item.id + (item.shiny ? ' shiny' : ''));
  const why = ip ? 'same IP' : friends ? 'friends, ' + x.toFixed(1) + '× floor' : x >= LISTINGS.bigX ? x.toFixed(1) + '× floor' : 'big sale';
  if (ip || friends) await logAnomaly(env, r.buyer_id, { kind: 'market_pair', detail: { id: r.id, seller: r.seller_id, c: r.c, ref: r.ref, why } }, now);
  const usd = (c) => '$' + (c / 100).toFixed(2);
  await postDiscord(env, 'market', { content: 'Market sale ' + r.id + ': ' + tag(r.seller_id) + ' → ' + tag(r.buyer_id) + ', ' + what + ' for ' + usd(r.c) + ' (floor ' + usd(r.ref) + '), ' + why });
}

async function hashOf(bytes) {
  const d = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Lists a print of one of your own live posters ({ print: id }) at c cents inside MARKET.print. The image's earlier
 * decision (print_images, by hash) settles it: approved for you opens at once, rejected or revoked is refused; otherwise it waits
 * pending (at most PRINTQ.pending a seller) and the logs channel hears of it. PRINTQ.rejects rejections in PRINTQ.window
 * stop print listings for PRINTQ.cooldown. A poster whose PRINTQ.edition prints have sold is refused (sold_out).
 */
async function listPrint(env, me, body, request, ip, now) {
  const poster = posterId(body.print), c = body.c;
  if (!poster) throw new HttpError(400, 'bad_item');
  const p = await env.DB.prepare("SELECT image FROM posters WHERE id = ? AND account_id = ? AND status = 'live' AND image IS NOT NULL").bind(poster, me).first();
  if (!p) throw new HttpError(404, 'not_found');
  const band = marketBand({ print: poster });
  if (c < band[0] || c > band[1]) throw new HttpError(409, 'price', { lo: band[0], hi: band[1] });
  const rej = await env.DB.prepare("SELECT COUNT(*) AS n, MAX(reviewed_at) AS last FROM market_listings WHERE seller_id = ? AND state = 'rejected' AND reviewed_at > ?").bind(me, now - PRINTQ.window).first();
  if (rej.n >= PRINTQ.rejects && rej.last > now - PRINTQ.cooldown) throw new HttpError(429, 'cooldown', { until: rej.last + PRINTQ.cooldown });
  const hash = await hashOf(p.image);
  const seen = await env.DB.prepare('SELECT state, account_id FROM print_images WHERE hash = ?').bind(hash).first();
  if (seen && seen.state !== 'approved') throw new HttpError(409, 'rejected');
  if (await count(env, "SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND k = 'print' AND item_id = ? AND state IN ('pending', 'open')", me, poster)) throw new HttpError(409, 'listed');
  if ((await printsSold(env, poster)) >= PRINTQ.edition) throw new HttpError(409, 'sold_out');
  const ok = seen?.account_id === me;
  if (!ok && (await count(env, "SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND state = 'pending'", me)) >= PRINTQ.pending) throw new HttpError(429, 'pending');
  const r = {
    id: rid(), seller_id: me, nonce: body.nonce, k: 'print', item_id: poster, item: JSON.stringify({ print: poster }), ref: band[0], c, fee: marketFee(c),
    state: ok ? 'open' : 'pending', why: null, created_at: now, expires_at: now + (ok ? LISTINGS.ttl : PRINTQ.stale), at: now, seller_ip: ip, hash,
  };
  const cols = Object.keys(r);
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO market_listings (' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')').bind(...cols.map((k) => r[k])),
      env.DB.prepare('UPDATE posters SET keep = keep + 1 WHERE id = ?').bind(poster),
    ]);
  } catch (e) {
    if (!isConstraint(e)) throw e;
    const again = await env.DB.prepare('SELECT * FROM market_listings WHERE seller_id = ? AND nonce = ?').bind(me, body.nonce).first();
    if (again) return again;
    throw new HttpError(503, 'busy');
  }
  if (!ok) await printAlert(env, r, new URL(request.url).origin);
  return env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(r.id).first();
}

async function list(env, me, body, request, now) {
  const nonce = body.nonce;
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) throw new HttpError(400, 'bad_nonce');
  const again = await env.DB.prepare('SELECT * FROM market_listings WHERE seller_id = ? AND nonce = ?').bind(me, nonce).first();
  if (again) return again;
  const c = body.c;
  if (!Number.isSafeInteger(c) || c <= 0) throw new HttpError(400, 'bad_amount');
  if (body.print == null && !Number.isInteger(body.decor) && !Number.isInteger(body.u) && typeof body.piece !== 'string') throw new HttpError(400, 'bad_item');
  if (body.piece != null && !shopOpen(env)) throw new HttpError(409, 'closed');
  const acct = await env.DB.prepare('SELECT email, created_at FROM accounts WHERE id = ?').bind(me).first();
  if (!acct?.email) throw new HttpError(403, 'verify');
  if (now - acct.created_at < LISTINGS.age) throw new HttpError(403, 'too_new');
  if ((await count(env, 'SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND created_at > ?', me, now - HOUR)) >= LISTINGS.perHour) throw new HttpError(429, 'rate_limited');
  if ((await count(env, "SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND state IN ('open', 'pending')", me)) >= LISTINGS.open) throw new HttpError(429, 'too_many');
  const ip = await ipHash(request);
  if (body.print != null) return listPrint(env, me, body, request, ip, now);
  const look = body.piece != null ? await lookOf(env, me) : null;
  for (let t = 0; t < TRIES; t++) {
    const sv = await load(env, me);
    if (!sv) throw new HttpError(400, 'bad_item');
    const worn = new Set(look ? Object.values(fitFromCloset(look.fit, sv.s.closet)).map((e) => e[4]) : []);
    const out = takeOut(sv.s, body, now, worn);
    if (out.err) throw new HttpError(out.err === 'bad_item' ? 400 : 409, out.err);
    const band = marketBand(out.item);
    if (!band) throw new HttpError(409, 'not_listable');
    if (c < band[0] || c > band[1]) throw new HttpError(409, 'price', { lo: band[0], hi: band[1] });
    const origin = out.item.print ? await originOf(env, out.item) : null;
    if (out.item.print && !origin) throw new HttpError(409, 'gone');
    if (origin) out.item.roy = marketRoyalty(c);
    const r = {
      id: rid(), seller_id: me, nonce, k: origin ? RESALE : out.item.decor ? 'decor' : out.item.piece ? 'piece' : out.item.k, item_id: out.item.print || out.item.decor || out.item.piece || out.item.id, item: JSON.stringify(out.item),
      ref: band[0], c, fee: marketFee(c), state: 'open', why: null, created_at: now, expires_at: now + LISTINGS.ttl, at: now, seller_ip: ip, ...(origin ? { hash: origin.hash } : {}),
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
  if (item.print && !(await env.DB.prepare("SELECT 1 AS y FROM posters WHERE id = ? AND status = 'live' AND image IS NOT NULL").bind(item.print).first('y'))) throw new HttpError(409, 'gone');
  if (item.print && (item.m ? !(await originOf(env, item)) : (await printsSold(env, item.print)) >= PRINTQ.edition)) throw new HttpError(409, 'gone');
  for (let t = 0; t < TRIES; t++) {
    const sv = await load(env, me);
    if (!sv) throw new HttpError(402, 'funds');
    if (sv.s.wallet.cents < r.c) throw new HttpError(402, 'funds');
    const why = room(sv.s, item, now);
    if (why) throw new HttpError(409, why);
    sv.s.wallet.cents -= r.c;
    const u = deliver(sv.s, item, now, r.id);
    const ok = await put(env, me, sv, now, [
      guard(env, me, 'mkt:' + r.id + ':got', r.c, now),
      env.DB.prepare("UPDATE market_listings SET state = 'sold', buyer_id = ?, buy_nonce = ?, got_u = ?, buyer_ip = ?, sold_at = ?, at = ? WHERE id = ? AND state = 'open' AND expires_at > ?").bind(me, nonce, u, ip, now, now, r.id, now),
      guard(env, me, 'mkt:' + r.id + ':buy', r.c, now),
    ]);
    if (ok) {
      Object.assign(r, { state: 'sold', buyer_id: me, buy_nonce: nonce, got_u: u, buyer_ip: ip, sold_at: now, at: now });
      await payOut(env, r, now);
      await tellLedger(env, [me]);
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
  if ((r.state === 'open' || r.state === 'pending') && !(await step(env, r, r.state, { state: 'returning', why: 'delisted' }, now))) {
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

/**
 * A row as the client sees it: no IPs, nonces or other account's ids; your own sold rows name the buyer. A print carries
 * its edition: ed { sold, of }, and once sold its number in it (no). A resold print (item { print, m, roy }) carries the
 * number it first sold under and its artist (by), who is not its seller.
 */
const view = (r, me) => ({
  id: r.id, item: itemOfRow(r), c: r.c, ref: r.ref, fee: r.seller_id === me ? r.fee : undefined, state: r.state, why: r.why,
  until: r.expires_at, mine: r.seller_id === me, bought: r.buyer_id === me, seller: r.code ? { code: r.code, name: r.name } : undefined, sold: r.sold_at,
  buyer: r.seller_id === me && r.bname ? r.bname : undefined,
  ...(r.k === 'print' && r.ed_sold != null ? { ed: { sold: r.ed_sold, of: PRINTQ.edition }, ...(r.sold_at ? { no: r.ed_no } : {}) } : {}),
  ...(r.k === RESALE && r.first ? { ed: { sold: r.first.ed_sold, of: PRINTQ.edition }, no: r.first.ed_no, by: { code: r.first.code, name: r.first.name } } : {}),
});

async function listing(env, me, k, now = Date.now()) {
  const SEL = 'SELECT m.*, a.code, a.name, ' + EDITION_COLS + ' FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id';
  const kind = typeof k === 'string' && /^[a-z]{1,12}$/.test(k) ? k : null;
  const [open, mine, bought] = await env.DB.batch([
    kind
      ? env.DB.prepare(SEL + " WHERE m.state = 'open' AND m.expires_at > ? AND m.k = ? ORDER BY m.created_at DESC LIMIT ?").bind(now, kind, LISTINGS.page)
      : env.DB.prepare(SEL + " WHERE m.state = 'open' AND m.expires_at > ? ORDER BY m.created_at DESC LIMIT ?").bind(now, LISTINGS.page),
    env.DB.prepare('SELECT m.*, a.code, a.name, b.name AS bname, ' + EDITION_COLS + ' FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id LEFT JOIN accounts b ON b.id = m.buyer_id' + " WHERE m.seller_id = ? AND (m.state IN ('open', 'pending', 'returning') OR m.at > ?) ORDER BY m.created_at DESC LIMIT ?").bind(me, now - 7 * DAY, LISTINGS.page),
    env.DB.prepare(SEL + " WHERE m.buyer_id = ? AND m.k IN ('print', ?) ORDER BY m.sold_at DESC LIMIT 10").bind(me, RESALE),
  ]);
  const resold = [...open.results, ...mine.results, ...bought.results].filter((r) => r.k === RESALE), first = new Map();
  for (const id of new Set(resold.map((r) => itemOfRow(r).m))) {
    first.set(id, await env.DB.prepare('SELECT a.code, a.name, ' + EDITION_COLS + ' FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id WHERE m.id = ?').bind(id).first());
  }
  for (const r of resold) r.first = first.get(itemOfRow(r).m);
  return { open: open.results.map((r) => view(r, me)), mine: mine.results.map((r) => view(r, me)), bought: bought.results.map((r) => view(r, me)), max: LISTINGS.open };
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
 * POST /api/market: { action: 'list', u | decor | piece, c, nonce } lists a backpack item by uid, a packed decor piece by
 * index or a closet piece by instance id (409 closed while the Shop is, worn while the saved look wears it) at c cents; { action: 'buy', id, c, nonce } buys at the price the buyer saw (409 price when it differs); { action:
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
  const lists = await listing(env, me, null, now);
  return json({ row: (r.k === RESALE && [...lists.mine, ...lists.bought].find((x) => x.id === r.id)) || view(r, me), ...lists }, body.action === 'list' ? 201 : 200);
}
