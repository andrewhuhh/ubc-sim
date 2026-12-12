// Staff reversal of a player-listing sale (AGA-488): the Mod app's Market tab. GET /api/admin/market/trades finds sales by
// player or listing (staff whose role may 'market', STAFF.can) and POST /api/admin/market/reverse undoes one ('marketReverse',
// mod and up; a sale over MARKET_REV.adminOver needs an admin). A reversal is one D1 batch: the listing paid -> reversed
// (or returning, when the item waits for room in the seller's save), its market_reversals row (the listing id is the key,
// so a sale is reversed at most once), the buyer's and the seller's saves at their versions, each followed by a
// market_moves guard, a relist of the item by the buyer closed, and for a print the poster's keep let go. Any race (a
// save moved, the relist sold, another reversal) fails the whole batch, and it is read again and retried.
// The item comes back from the buyer's backpack or home (a placed piece is taken down) or from their open relist, and
// goes to the seller, or is destroyed for reason dupe (and for alt when it can't go back). When it is gone (sold on, sold
// to a shop) a full reversal refuses (item_gone) and staff may reverse the premium only: the price above the floor.
// Money: the seller gives back what they got (c - fee; premium: c - ref) down to $0, never below. The buyer is refunded
// c (premium: c - ref), except reason alt, whose money goes to nobody, and when the seller is short: then the buyer is
// refunded in full only for MARKET_REV.refund reasons between accounts with no shared device (the rest is logged as a
// market_debt anomaly), and otherwise loses the shortfall, so no money is made. Every reversal passes staff.js guard on
// both sides, refuses a side linked to the actor by device id, counts toward STAFF.caps and MARKET_REV.hour, is written
// to the audit log (which tells the logs channel) and leaves each player a note their phone fetches (GET /api/market/notes).
import { MARKET_REV, STAFF, cleanCode } from '../src/net/protocol.js';
import { nameOf } from '../src/economy/prices.js';
import { PIECE, pieceName } from '../src/player/cosmeticdata.js';
import { cleanItem, WALLET_MAX } from '../src/economy/actions.js';
import { DECOR_PIECE } from '../src/activities/residences/decordata.js';
import { netWorth } from '../src/economy/worth.js';
import { money } from '../src/economy/format.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { requireRole, guard, audit, target } from './staff.js';
import { linkedOf } from './courier.js';
import { putEconomy, logAnomaly } from './save.js';
import { load, room, deliver, payOut, itemOfRow, isConstraint, guard as moved, EDITION_COLS } from './market.js';
import { presence } from './social.js';

const TRIES = 4, HOUR = 3600e3;
const ID = /^[0-9a-f]{16}$/;
const SOLD = "m.buyer_id IS NOT NULL AND m.state IN ('sold', 'paid', 'reversed', 'returning', 'returned')";

const canon = (e) => {
  if (e?.piece) return JSON.stringify([e.piece, e.c ?? null, e.s || 0]);
  const c = cleanItem(e);
  return c && JSON.stringify(Object.keys(c).sort().map((k) => [k, c[k]]));
};

/** A listed item's name for notes and the audit line. */
export const itemName = (item) => (item.print ? 'a poster print' : item.piece ? (PIECE[item.piece] ? pieceName(PIECE[item.piece], item.c) : item.piece) : item.decor ? DECOR_PIECE[item.decor]?.name || item.decor : (item.shiny ? 'Shiny ' : '') + nameOf(item));

/** Where the item sale r delivered is in the buyer's economy s: { decor: i }, { closet: i } or { bag: i }, or null. */
function held(s, r, item) {
  const decor = s.home.decor || [];
  if (item.piece) {
    const want = canon(item), pieces = s.closet.pieces;
    let i = pieces.findIndex((x) => String(x.u) === String(r.got_u) && canon({ piece: x.id, c: x.c, s: x.s }) === want);
    if (i < 0) i = pieces.findIndex((x) => canon({ piece: x.id, c: x.c, s: x.s }) === want);
    return i < 0 ? null : { closet: i };
  }
  if (item.print) {
    const i = decor.findIndex((e) => e.id === 'print' && e.m === r.id);
    return i < 0 ? null : { decor: i };
  }
  if (item.decor) {
    let i = decor[r.got_u]?.id === item.decor ? r.got_u : decor.findIndex((e) => e.id === item.decor && e.s == null);
    if (i < 0) i = decor.findIndex((e) => e.id === item.decor);
    return i < 0 ? null : { decor: i };
  }
  const bag = s.backpack.items, want = canon(item);
  let i = bag.findIndex((e) => e.u === r.got_u && e.k === item.k && e.id === item.id);
  if (i < 0) i = bag.findIndex((e) => e.k === item.k && e.id === item.id && canon(e) === want);
  return i < 0 ? null : { bag: i };
}

/** The buyer's own listing of the item sale r gave them that still holds it (open, in review or on its way back), or null. */
async function relistOf(env, r, item) {
  if (item.print) return null;
  const { results } = await env.DB.prepare("SELECT * FROM market_listings WHERE seller_id = ? AND k = ? AND item_id = ? AND created_at >= ? AND state IN ('open', 'pending', 'returning') ORDER BY created_at ASC LIMIT 10")
    .bind(r.buyer_id, r.k, r.item_id, r.sold_at).all();
  const want = item.decor ? null : canon(item);
  return results.find((x) => (item.decor ? itemOfRow(x).decor === item.decor : canon(itemOfRow(x)) === want)) || null;
}

/** The save UPDATE for sv at its version (server/save.js writeSave's statement, without running it). */
function saveWrite(env, id, sv, now) {
  putEconomy(sv.data, sv.s);
  const w = netWorth(sv.s);
  return env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ?, worth = ?, worth_peak = MAX(COALESCE(worth_peak, 0), ?) WHERE account_id = ? AND version = ?')
    .bind(JSON.stringify(sv.data), now, w, w, id, sv.version);
}

const ITEM_NOTE = {
  seller: { back: 'The item is back with you.', waiting: 'Make room, then claim the item in Marketplace.', destroyed: 'The item was removed.', removed: '', kept: '' },
  buyer: { back: 'The item was taken back.', waiting: 'The item was taken back.', destroyed: 'The item was removed.', removed: 'The print was taken down.', kept: '' },
};

/** The two notes: neutral, the reason's category, what moved; no staff name or free text. */
function notes(x, name) {
  if (x.auto) return {
    seller: ['Your sale of print No. ' + x.no + ' was refunded (' + MARKET_REV.auto[x.why] + ').', x.clawed ? money(x.clawed) + ' was taken back.' : ''].filter(Boolean).join(' '),
    buyer: ['Refunded · Print No. ' + x.no + ' removed.', x.refund ? money(x.refund) + ' is back in your wallet.' : ''].filter(Boolean).join(' '),
  };
  const why = MARKET_REV.reasons[x.why];
  const seller = ['A moderator reversed your sale of ' + name + ' (' + why + ').', x.clawed ? money(x.clawed) + ' was taken back.' : '', ITEM_NOTE.seller[x.item]];
  const buyer = ['A moderator reversed your purchase of ' + name + ' (' + why + ').', x.refund ? money(x.refund) + ' refunded.' : 'No refund.', ITEM_NOTE.buyer[x.item]];
  return { seller: seller.filter(Boolean).join(' '), buyer: buyer.filter(Boolean).join(' ') };
}

/** A market_reversals row as staff see it. */
const shown = (v) => v && { why: v.why, note: v.note || '', mode: v.mode, rule: v.rule, item: v.item, refund: v.refund, clawed: v.clawed, short: v.short, at: v.at, by: v.by_name || (v.actor === 'key' ? 'Admin key' : 'Staff') };

const reversalOf = (env, id) => env.DB.prepare('SELECT v.*, a.name AS by_name FROM market_reversals v LEFT JOIN accounts a ON a.id = v.actor WHERE v.listing_id = ?').bind(id).first();

/**
 * Plans and writes the reversal of sale r; resolves with the market_reversals row. Throws 409 item_gone, reversed.
 * auto (refundPrints): the print's number `no` goes in the notes, a print the buyer threw away is refunded all the same,
 * and a seller who is short still leaves an unlinked buyer refunded in full.
 */
async function undo(env, actor, r, { why, note, premium, linked, auto = false, no = 0 }, now) {
  const item = itemOfRow(r), name = itemName(item);
  for (let t = 0; t < TRIES; t++) {
    const cur = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(r.id).first();
    if (cur.state !== 'paid') {
      const v = await reversalOf(env, r.id);
      if (v) throw new HttpError(409, 'reversed', { reversal: shown(v) });
      throw new HttpError(409, 'not_sold');
    }
    const [sb, ss] = await Promise.all([load(env, r.buyer_id), load(env, r.seller_id)]);
    if (!sb || !ss) throw new HttpError(409, 'gone');
    let where = premium ? null : held(sb.s, r, item), relist = null;
    if (!premium && !where) relist = await relistOf(env, r, item);
    if (!premium && !where && !relist && !auto) throw new HttpError(409, 'item_gone');
    let buyerTouched = false, sellerTouched = false;
    if (where?.bag != null) sb.s.backpack.items.splice(where.bag, 1);
    if (where?.decor != null) sb.s.home.decor.splice(where.decor, 1);
    if (where?.closet != null) sb.s.closet.pieces.splice(where.closet, 1);
    if (where) buyerTouched = true;
    let outcome = premium ? 'kept' : item.print ? 'removed' : 'back';
    if (outcome === 'back') {
      const full = room(ss.s, item, now);
      if (why === 'dupe' || (full && why === MARKET_REV.burn)) outcome = 'destroyed';
      else if (full) outcome = 'waiting';
      else {
        deliver(ss.s, item, now);
        sellerTouched = true;
      }
    }
    const owed = premium ? r.c - r.ref : r.c - r.fee, back = premium ? r.c - r.ref : r.c;
    const clawed = Math.min(owed, Math.max(0, ss.s.wallet.cents)), short = owed - clawed;
    const rule = why === MARKET_REV.burn ? 'burn' : short && (linked || !(auto || MARKET_REV.refund.includes(why))) ? 'recovered' : 'refund';
    const due = rule === 'burn' ? 0 : rule === 'recovered' ? back - short : back;
    const refund = Math.max(0, Math.min(due, WALLET_MAX - sb.s.wallet.cents));
    if (clawed) {
      ss.s.wallet.cents -= clawed;
      sellerTouched = true;
    }
    if (refund) {
      sb.s.wallet.cents += refund;
      buyerTouched = true;
    }
    const x = { why, item: outcome, refund, clawed, auto, no };
    const told = notes(x, name);
    const row = {
      listing_id: r.id, seller_id: r.seller_id, buyer_id: r.buyer_id, actor: actor.id, role: actor.role, why, note: note || null, mode: auto ? 'auto' : premium ? 'premium' : 'full', rule, item: outcome,
      relist: relist?.id || null, refund, clawed, short, seller_note: told.seller, buyer_note: told.buyer, at: now,
    };
    const cols = Object.keys(row);
    const batch = [
      env.DB.prepare("UPDATE market_listings SET state = ?, why = 'reversed', at = ? WHERE id = ? AND state = 'paid'").bind(outcome === 'waiting' ? 'returning' : 'reversed', now, r.id),
      moved(env, r.seller_id, 'mkt:' + r.id + ':rev', 0, now),
      env.DB.prepare('INSERT INTO market_reversals (' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')').bind(...cols.map((k) => row[k])),
    ];
    if (relist) batch.push(
      env.DB.prepare("UPDATE market_listings SET state = 'reversed', why = 'staff', settled_at = ?, at = ? WHERE id = ? AND state = ?").bind(now, now, relist.id, relist.state),
      moved(env, r.buyer_id, 'mkt:' + relist.id + ':rev', 0, now),
    );
    if (buyerTouched) batch.push(saveWrite(env, r.buyer_id, sb, now), moved(env, r.buyer_id, 'mkt:' + r.id + ':rb-buyer', refund, now));
    if (sellerTouched) batch.push(saveWrite(env, r.seller_id, ss, now), moved(env, r.seller_id, 'mkt:' + r.id + ':rb-seller', -clawed, now));
    if (outcome === 'removed' && where) batch.push(env.DB.prepare('UPDATE posters SET keep = MAX(keep - 1, 0) WHERE id = ?').bind(r.item_id));
    try {
      await env.DB.batch(batch);
      return row;
    } catch (e) {
      if (!isConstraint(e)) throw e;
    }
  }
  throw new HttpError(503, 'busy');
}

/** Tells both players' open tabs to fetch their market notes (net/marketnotes.js) and sync their ledger. Never rejects. */
async function ping(env, ids) {
  try {
    const p = presence(env);
    await Promise.all(ids.flatMap((id) => [p.tell(id, { k: 'market' }), p.tell(id, { k: 'ledger' })]));
  } catch (err) {
    console.error('market reverse tell', String(err));
  }
}

/**
 * Refunds every sale of a print that staff took away for good: by { poster } when its poster was removed
 * (server/posters.js), by { hash } when its image was revoked (server/printqueue.js). Each sale not yet reversed is
 * reversed once (market_reversals mode auto, why removed, the actor who removed it): the buyer gets the price back and
 * the print leaves their home, the seller gives back what the sale paid them, down to $0. A buyer who shares a device
 * with a short seller gets back only what was recovered; any other shortfall is logged as a market_debt anomaly. Both
 * are told by a market note. A sale staff had reversed for its premium only left its buyer the print and out the
 * floor: that reversal is completed (settle). Never throws: resolves with { refunded, failed } so the removal stands either way.
 */
export async function refundPrints(env, actor, by, now = Date.now()) {
  const out = { refunded: 0, failed: 0 };
  let rows;
  try {
    rows = (await env.DB.prepare(
      'SELECT m.*, ' + EDITION_COLS + " FROM market_listings m WHERE m.k = 'print' AND m.state IN ('sold', 'paid') AND m.buyer_id IS NOT NULL AND " + (by.poster ? 'm.item_id = ?' : 'm.hash = ?') +
        ' AND NOT EXISTS (SELECT 1 FROM market_reversals v WHERE v.listing_id = m.id) ORDER BY m.sold_at ASC LIMIT 200',
    ).bind(by.poster || by.hash).all()).results;
  } catch (err) {
    console.error('print refunds', String(err));
    return out;
  }
  for (const r of rows) {
    try {
      if (r.state === 'sold' && (await payOut(env, r, now))) throw new Error('unpaid');
      const linked = (await linkedOf(env, r.buyer_id, now)).includes(r.seller_id);
      const v = await undo(env, actor, r, { why: 'removed', linked, auto: true, no: r.ed_no }, now);
      if (v.short && v.rule === 'refund') await logAnomaly(env, r.seller_id, { kind: 'market_debt', detail: { id: r.id, buyer: r.buyer_id, short: v.short, why: v.why } }, now);
      await ping(env, [r.seller_id, r.buyer_id]);
      out.refunded++;
    } catch (err) {
      console.error('print refund', r.id, String(err));
      out.failed++;
    }
  }
  try {
    const { results } = await env.DB.prepare(
      'SELECT m.*, ' + EDITION_COLS + " FROM market_listings m JOIN market_reversals v ON v.listing_id = m.id AND v.mode = 'premium' AND v.item = 'kept' AND v.rule != 'burn' WHERE m.k = 'print' AND " +
        (by.poster ? 'm.item_id = ?' : 'm.hash = ?') + ' ORDER BY m.sold_at ASC LIMIT 200',
    ).bind(by.poster || by.hash).all();
    for (const r of results) {
      try {
        if (await settle(env, r, r.ed_no, now)) out.refunded++;
      } catch (err) {
        console.error('print refund', r.id, String(err));
        out.failed++;
      }
    }
  } catch (err) {
    console.error('print refunds', String(err));
  }
  return out;
}

/**
 * Completes the premium-only reversal of print sale r once its artwork is removed for good: the buyer, who kept the
 * print, gets the rest of what they paid (the price less what that reversal refunded) and the print leaves their home;
 * the seller gives back the rest of what the sale paid them, down to $0. A sale is reversed once, so this finishes its
 * market_reversals row instead of adding one: item kept -> removed, the amounts added to refund and clawed, short set
 * to what is still owed, fresh notes for both; who reversed it, why and when stay. The row's change guards the batch
 * (market_moves 'mkt:<id>:rest'), so a retry or a second removal pays nothing. An alt reversal (rule burn) is never
 * topped up; a buyer who shares a device with a short seller gets only what was recovered; any other shortfall is
 * logged as a market_debt anomaly. True when it paid.
 */
async function settle(env, r, no, now) {
  const item = itemOfRow(r);
  for (let t = 0; t < TRIES; t++) {
    const v = await env.DB.prepare("SELECT * FROM market_reversals WHERE listing_id = ? AND mode = 'premium' AND item = 'kept' AND rule != 'burn'").bind(r.id).first();
    if (!v) return false;
    const [sb, ss] = await Promise.all([load(env, r.buyer_id), load(env, r.seller_id)]);
    if (!sb || !ss) throw new HttpError(409, 'gone');
    const where = held(sb.s, r, item);
    if (where) sb.s.home.decor.splice(where.decor, 1);
    const owed = Math.max(0, r.c - r.fee - v.clawed), back = Math.max(0, r.c - v.refund);
    const clawed = Math.min(owed, Math.max(0, ss.s.wallet.cents)), short = owed - clawed;
    const linked = short > 0 && (await linkedOf(env, r.buyer_id, now)).includes(r.seller_id);
    const refund = Math.max(0, Math.min(linked ? back - short : back, WALLET_MAX - sb.s.wallet.cents));
    ss.s.wallet.cents -= clawed;
    sb.s.wallet.cents += refund;
    const told = notes({ why: 'removed', refund, clawed, auto: true, no }, itemName(item));
    const batch = [
      env.DB.prepare("UPDATE market_reversals SET item = 'removed', refund = refund + ?, clawed = clawed + ?, short = ?, rule = ?, seller_note = ?, buyer_note = ?, seller_told = NULL, buyer_told = NULL WHERE listing_id = ? AND mode = 'premium' AND item = 'kept'")
        .bind(refund, clawed, short, linked ? 'recovered' : 'refund', told.seller, told.buyer, r.id),
      moved(env, r.buyer_id, 'mkt:' + r.id + ':rest', refund, now),
    ];
    if (where || refund) batch.push(saveWrite(env, r.buyer_id, sb, now), moved(env, r.buyer_id, 'mkt:' + r.id + ':rest-buyer', refund, now));
    if (clawed) batch.push(saveWrite(env, r.seller_id, ss, now), moved(env, r.seller_id, 'mkt:' + r.id + ':rest-seller', -clawed, now));
    if (where) batch.push(env.DB.prepare('UPDATE posters SET keep = MAX(keep - 1, 0) WHERE id = ?').bind(r.item_id));
    try {
      await env.DB.batch(batch);
    } catch (e) {
      if (!isConstraint(e)) throw e;
      continue;
    }
    if (short && !linked) await logAnomaly(env, r.seller_id, { kind: 'market_debt', detail: { id: r.id, buyer: r.buyer_id, short, why: 'removed' } }, now);
    await ping(env, [r.seller_id, r.buyer_id]);
    return true;
  }
  throw new HttpError(503, 'busy');
}

/**
 * POST /api/admin/market/reverse { id, why, note?, premium? }: reverses sale `id` for a MARKET_REV reason (note required
 * for other). premium: true moves back only the price above the floor and leaves the item. Answers { reversal }; 409
 * reversed (with it) when the sale already was, item_gone when the item left the buyer, not_sold for a listing that
 * never sold; 403 admin over MARKET_REV.adminOver, linked when a side shares a device with you; 429 cap.
 */
export async function adminReverse(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'marketReverse');
  const body = await readJson(request);
  if (typeof body?.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  if (!Object.hasOwn(MARKET_REV.reasons, body.why ?? '')) throw new HttpError(400, 'bad_reason');
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, MARKET_REV.noteMax) : '';
  if (body.why === 'other' && !note) throw new HttpError(400, 'note');
  const r = await env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(body.id).first();
  if (!r) throw new HttpError(404, 'not_found');
  const done = await reversalOf(env, r.id);
  if (done) throw new HttpError(409, 'reversed', { reversal: shown(done) });
  if (!r.buyer_id || !['sold', 'paid'].includes(r.state)) throw new HttpError(409, 'not_sold');
  if (r.c > MARKET_REV.adminOver && actor.role !== 'admin') throw new HttpError(403, 'admin');
  const premium = body.premium === true;
  if (premium && r.c <= r.ref) throw new HttpError(409, 'no_premium');
  const [seller, buyer] = await Promise.all([target(env, { id: r.seller_id }), target(env, { id: r.buyer_id })]);
  await guard(env, actor, 'marketReverse', seller, { action: 'market_reverse' }, now);
  await guard(env, actor, 'marketReverse', buyer, { action: 'market_reverse' }, now);
  if (!actor.key) {
    const mine = await linkedOf(env, actor.id, now);
    if (mine.includes(seller.id) || mine.includes(buyer.id)) throw new HttpError(403, 'linked');
    const cap = MARKET_REV.hour[actor.role];
    if (cap != null && (await env.DB.prepare('SELECT COUNT(*) AS n FROM market_reversals WHERE actor = ? AND at > ? AND mode != ?').bind(actor.id, now - HOUR, 'auto').first('n')) >= cap) throw new HttpError(429, 'cap');
  }
  if (r.state === 'sold' && (await payOut(env, r, now))) throw new HttpError(503, 'busy');
  const linked = (await linkedOf(env, buyer.id, now)).includes(seller.id);
  const v = await undo(env, actor, r, { why: body.why, note, premium, linked }, now);
  const item = itemOfRow(r);
  await audit(env, actor, 'market_reverse', seller.id, {
    id: r.id, buyer: { name: buyer.name, code: buyer.code }, item: itemName(item), c: r.c, why: v.why, mode: v.mode, rule: v.rule, moved: v.item, refund: v.refund, clawed: v.clawed, short: v.short, ...(note ? { note } : {}),
  }, now);
  if (v.short && v.rule === 'refund') await logAnomaly(env, seller.id, { kind: 'market_debt', detail: { id: r.id, buyer: buyer.id, short: v.short, why: v.why } }, now);
  await ping(env, [seller.id, buyer.id]);
  return json({ reversal: shown({ ...v, by_name: actor.label }) });
}

/** Whether the buyer of sale r still has its item (held), has it up in a listing of their own (relisted) or not (gone). */
async function holding(env, r) {
  const item = itemOfRow(r), sv = await load(env, r.buyer_id);
  if (sv && held(sv.s, r, item)) return 'held';
  return (await relistOf(env, r, item)) ? 'relisted' : 'gone';
}

const side = (r, p) => ({ name: r[p + '_name'], code: r[p + '_code'], role: r[p + '_role'] ?? null });

/**
 * GET /api/admin/market/trades?q=&page=: sales newest first, STAFF.page a page: by a listing id, or by a player (friend
 * code or name) on either side, or all. Each has the item, the price, floor and fee, both sides (name, code, role), the
 * reversal if any (who, why, what moved) and, for one not reversed, whether the buyer still holds the item.
 */
export async function adminTrades(request, env) {
  await requireRole(request, env, 'market');
  const url = new URL(request.url), q = (url.searchParams.get('q') || '').trim().slice(0, 40);
  const n = Math.max(0, Math.min(1000, Math.floor(Number(url.searchParams.get('page')) || 0)));
  const SEL = 'SELECT m.*, s.name AS s_name, s.code AS s_code, s.role AS s_role, b.name AS b_name, b.code AS b_code, b.role AS b_role FROM market_listings m ' +
    'LEFT JOIN accounts s ON s.id = m.seller_id LEFT JOIN accounts b ON b.id = m.buyer_id WHERE ' + SOLD;
  let res;
  if (ID.test(q.toLowerCase())) res = await env.DB.prepare(SEL + ' AND m.id = ?').bind(q.toLowerCase()).all();
  else if (q) {
    const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%', code = cleanCode(q) || '';
    const { results: who } = await env.DB.prepare("SELECT id FROM accounts WHERE code IS NOT NULL AND (code = ? OR name LIKE ? ESCAPE '\\') ORDER BY code = ? DESC LIMIT 5").bind(code, like, code).all();
    if (!who.length) return json({ trades: [], page: n, more: false });
    const ids = who.map((w) => w.id), marks = ids.map(() => '?').join(', ');
    res = await env.DB.prepare(SEL + ' AND (m.seller_id IN (' + marks + ') OR m.buyer_id IN (' + marks + ')) ORDER BY m.sold_at DESC LIMIT ? OFFSET ?').bind(...ids, ...ids, STAFF.page + 1, n * STAFF.page).all();
  } else res = await env.DB.prepare(SEL + ' ORDER BY m.sold_at DESC LIMIT ? OFFSET ?').bind(STAFF.page + 1, n * STAFF.page).all();
  const rows = res.results.slice(0, STAFF.page);
  const trades = await Promise.all(rows.map(async (r) => {
    const v = await reversalOf(env, r.id);
    return {
      id: r.id, item: itemOfRow(r), name: itemName(itemOfRow(r)), c: r.c, ref: r.ref, fee: r.fee, sold: r.sold_at, state: r.state,
      seller: side(r, 's'), buyer: side(r, 'b'), reversal: shown(v) || null, holds: v || !['sold', 'paid'].includes(r.state) ? null : await holding(env, r),
    };
  }));
  return json({ trades, page: n, more: res.results.length > STAFF.page });
}

/** GET /api/market/notes: the reversal notes this player hasn't fetched yet, as seller or buyer, oldest first; each is handed out once. */
export async function marketNotes(request, env, now = Date.now()) {
  const { accountId: me } = await requireSession(env, request);
  const [a, b] = await env.DB.batch([
    env.DB.prepare('UPDATE market_reversals SET seller_told = ? WHERE seller_id = ? AND seller_told IS NULL RETURNING listing_id AS id, seller_note AS text, at').bind(now, me),
    env.DB.prepare('UPDATE market_reversals SET buyer_told = ? WHERE buyer_id = ? AND buyer_told IS NULL RETURNING listing_id AS id, buyer_note AS text, at').bind(now, me),
  ]);
  return json({ notes: [...a.results, ...b.results].sort((x, y) => x.at - y.at) }, 200, { 'Cache-Control': 'no-store' });
}
