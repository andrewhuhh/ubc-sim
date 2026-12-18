import { ECON } from '../src/net/protocol.js';
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { activityAward } from './xp.js';
import { apply, retarget, named, WALLET_MAX, PAYOUTS } from '../src/economy/actions.js';
import { fitFromCloset, mintId, QUEST_KEY_RE, QUEST_MAX } from '../src/economy/closet.js';
import { PIECE } from '../src/player/cosmeticdata.js';
import { gearOf } from '../src/economy/gear.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave, logAnomaly } from './save.js';
import { announce, catchEvent, fabledEvent, forageEvent, whereIs } from './news.js';
import { recordFish } from './fishboard.js';
import { eventsCatch } from './events.js';
import { bump, countCatches } from './stats.js';
import { postersOpen } from './posters.js';
import { CARS_OPEN, shopOpen } from '../src/core/flags.js';
import { parcelsOpen } from '../src/net/levelrule.js';
import { forcedSky } from './sky.js';
import { garageFact, refreshGarage } from './cars.js';
import { recordLands } from './fishstats.js';
import { MASTERY_OPEN } from '../src/core/flags.js';
import { creditLand, masteryAction } from '../src/activities/fishing/mastery.js';
import { creditedStanding, levelsOf } from './standing.js';
import { schoolAt, seedOf } from '../src/activities/fishing/schools.js';
import { trackDrop, dropRecord } from './dropflags.js';

const TRIES = 4;
/**
 * Per client id (cid), the last act number taken and, for its latest RECEIPTS item-making acts, the uid each got:
 * in the econ_cids table (migration 0009), written with the save and kept as long as the account. Until that table
 * exists, in the save's econ book (`seen`), as before: there only the BOOK_CIDS ids used last are kept.
 */
const RECEIPTS = 256, BOOK_CIDS = 16;
const REF = /^([\w-]{1,40}):(\d{1,15})$/;

/** The econ_cids rows of `cids` as a Map; null while the table doesn't exist yet. */
async function cidRows(env, accountId, cids) {
  try {
    const { results } = await env.DB.prepare('SELECT cid, n, made FROM econ_cids WHERE account_id = ? AND cid IN (' + cids.map(() => '?').join(', ') + ')').bind(accountId, ...cids).all();
    return new Map(results.map((r) => [r.cid, { n: r.n, made: JSON.parse(r.made) }]));
  } catch (e) {
    if (/no such table: econ_cids/i.test(String(e?.message))) return null;
    throw e;
  }
}
/** Acts the worn clothing changes (economy/gear.js); a batch with one reads the saved look. */
const GEARED = new Set(['earn', 'sell', 'order', 'fare', 'cast', 'land', 'forage', 'harvest']);
/** Where a refused cast was thrown from, for the anomaly log: the throw point, the zone and boat flag it claimed, and where the region last placed the player (`age` ms ago). */
const castSpot = (a, fix, now) => {
  const xz = (v) => (Array.isArray(v) && v.length >= 2 && v.slice(0, 2).every(Number.isFinite) ? [Math.round(v[0] * 10) / 10, Math.round(v[1] * 10) / 10] : null);
  return { p: xz(a.p), zone: typeof a.zone === 'string' ? a.zone.slice(0, 24) : null, boat: a.boat ? 1 : 0, fix: fix ? { x: Math.round(fix.x * 10) / 10, z: Math.round(fix.z * 10) / 10, mode: fix.mode, age: now - fix.at } : null };
};
const QUIET = new Set(['funds', 'too_soon', 'full', 'in_hand', 'no_fix', 'snagged', 'locked', 'room', 'level']);
/** A table payout of at least this many cents is logged to anomalies for review. It is never refused. */
const BIG_WIN = 1_000_000;

/**
 * Credits a server-only payout (PAYOUTS with `server`) to an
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
 * What a server payout source could credit now without clipping: the whole cents left in its meter after refill, and
 * the wallet's room under WALLET_MAX. Read-only; nothing is drawn.
 */
export async function payable(env, accountId, src, now = Date.now()) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first();
  const data = row ? stored(row) : { v: 2, sections: {} };
  const def = PAYOUTS[src], b = data.econ?.meter?.pay?.[src];
  const left = b ? Math.min(def.burst, b.left + (def.perMin * Math.max(0, now - b.at)) / 60000) : def.burst;
  return { left: Math.floor(left), room: WALLET_MAX - economyOf(data).wallet.cents, max: def.max, perMin: def.perMin };
}

/** How many grantOnce keys a save keeps (newest), so a retried payout is recognised. */
const GRANT_KEYS = 64;

/**
 * Like grant(), once per `key`: the key and the cents it paid are kept in the save's econ book in the same write, so
 * a retry after save contention or a lost answer never pays twice. Returns the cents paid (a key already paid answers
 * what it paid), 0 when the meter or the wallet cap took it all, or null when the save stayed contended. With
 * `zero: false` a payout that would credit nothing is not recorded, so the key can be claimed again later. `also` (or
 * `also(paid)`) and `guard` pass to writeSave: statements committed with the credit, and a condition it needs.
 */
export async function grantOnce(env, accountId, src, c, key, now = Date.now(), { zero = true, also = [], guard = null } = {}) {
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    const keys = (book.grants ||= {});
    if (Object.hasOwn(keys, key)) return keys[key];
    const s = economyOf(data);
    const r = apply(s, { t: 'earn', src, c }, { now, meter: book.meter, trusted: true });
    const paid = r.ok ? r.c : 0;
    if (!paid && !zero) return 0;
    keys[key] = paid;
    const old = Object.keys(keys);
    for (const k of old.slice(0, Math.max(0, old.length - GRANT_KEYS))) delete keys[k];
    if (r.ok) putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now, typeof also === 'function' ? also(paid) : also, guard)) return paid;
  }
  return null;
}

/** Whether a hidden school is under (x, z) at t, from the SCHOOL_SEED secret; null (no schools) while it is unset. */
const schoolsOf = (env) => {
  const seed = seedOf(env.SCHOOL_SEED);
  return seed ? (t, x, z) => !!schoolAt(seed, t, x, z) : null;
};

/**
 * Gives an account one instance of a quest piece (src 'quest', player/cosmeticdata.js) for quest grant `key`
 * ('<quest id>:<reward id>'), once per account: the instance carries `q: key`, and a piece that can be traded also
 * leaves the key in the save's econ book (`quests`), so selling it never earns a second one. It goes in past
 * PIECES_MAX (up to QUEST_MAX quest pieces). Returns { u, id, c?, new } (new false: the key was granted before,
 * answering that instance, or null when it was granted and has since left the closet), or null when the save stayed
 * contended and nothing was written. Throws on a key or piece a quest can't grant.
 */
export async function grantPiece(env, accountId, key, pieceId, opts = {}, now = Date.now()) {
  const p = PIECE[pieceId];
  if (typeof key !== 'string' || !QUEST_KEY_RE.test(key)) throw new Error('grantPiece: bad key ' + key);
  if (p?.src !== 'quest') throw new Error('grantPiece: ' + pieceId + ' is not a quest piece');
  const n = p.chroma?.length || p.ways?.length;
  const c = n && Number.isInteger(opts.c) && opts.c >= 0 && opts.c < n ? opts.c : p.chroma ? 0 : undefined;
  const out = (x, fresh) => ({ u: x.u, id: x.id, ...(x.c !== undefined ? { c: x.c } : {}), new: fresh });
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data);
    const had = s.closet.pieces.find((x) => x.q === key);
    if (had) return out(had, false);
    const book = (data.econ ||= { meter: {}, seen: {} });
    if (book.quests?.includes(key)) return { u: null, id: pieceId, new: false };
    if (s.closet.pieces.filter((x) => x.q).length >= QUEST_MAX) throw new Error('grantPiece: closet holds ' + QUEST_MAX + ' quest pieces');
    const piece = { u: mintId(s.closet, Math.random), id: pieceId, ...(c !== undefined ? { c } : {}), s: Math.floor(Math.random() * 1000), at: now, q: key };
    s.closet.pieces.push(piece);
    if (p.trade) book.quests = [...(book.quests || []), key];
    putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now)) return out(piece, true);
  }
  return null;
}

/**
 * POST /api/econ: applies a device's queued economy actions in order with the server's clock and meters,
 * and answers with the resulting OWNED keys, in their sections, and the fishing streak `sk` after them (the HUD's streak chip). Each act carries an increasing number `n` per `cid`;
 * an act at or below the last number taken from that cid is a replay and is skipped, so a retried or
 * resent batch never applies twice. A refused act (not enough money, an unknown item) is skipped too.
 * An item an act makes lands on the uid `u` it asks for when that is free and new, else on the next uid. With
 * `refs`, acts name an item made by an act the client hasn't seen confirmed as '<cid>:<n>', resolved from the
 * receipts kept per cid (an act that names one no receipt holds is refused with stale_ref), and a uid always
 * means the item the server holds there. Without it (clients before receipts), later acts from the same cid that
 * use a uid an item asked for and didn't get are pointed at the uid it got. A replayed act answers with its uid.
 * Every batch first lays the forced rare sky events (server/sky.js) over the weather and conditions its acts read.
 */
export async function econ(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const cid = typeof body?.cid === 'string' && new RegExp('^[\\w-]{1,' + ECON.cidMax + '}$').test(body.cid) ? body.cid : null;
  const acts = Array.isArray(body?.acts) ? body.acts : null;
  if (!cid || !acts || acts.length > ECON.actsMax || acts.some((a) => !a || typeof a !== 'object' || !Number.isSafeInteger(a.n))) throw new HttpError(400, 'bad_actions');
  const fix = acts.some((a) => a.t === 'cast' || a.t === 'carkeys' || (a.t === 'mktbuy' && a.car !== undefined)) ? await whereIs(env, body.room, accountId) : null;
  await forcedSky(env, now);
  const mastery = MASTERY_OPEN || env.MASTERY_OPEN === '1';
  const standing = mastery && acts.some((a) => a.t === 'mastery') ? await creditedStanding(env, accountId) : null;
  const parcels = acts.some((a) => a.t === 'boxbuy' || a.t === 'open') ? parcelsOpen((await levelsOf(env, [accountId]).catch(() => null))?.get(accountId)) : true;
  const look = acts.some((a) => a.t === 'piecesell' || GEARED.has(a.t)) ? await lookOf(env, accountId) : null;
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const from = row?.version ?? 0;
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    delete book.house;
    const garageWas = garageFact(data.sections?.garage?.keys?.garage);
    const ctx = { now, meter: book.meter, server: true, fix, schools: schoolsOf(env), posters: postersOpen(env), cars: CARS_OPEN || env.CARS_OPEN === '1', shop: shopOpen(env), parcels };
    const s = economyOf(data);
    const wornFit = look ? fitFromCloset(look.fit, s.closet) : {}, off = new Set();
    const worn = look ? new Set(Object.values(wornFit).map((e) => e[4])) : null;
    const gear = look ? gearOf(wornFit) : null;
    const refCids = acts.flatMap((x) => (Array.isArray(x.us) ? x.us : [x.u])).map((u) => typeof u === 'string' && REF.exec(u)?.[1]).filter(Boolean);
    const table = await cidRows(env, accountId, [...new Set([cid, ...refCids])]);
    const entry = (c) => table?.get(c) ?? book.seen[c];
    const was = entry(cid);
    let seen = was?.n ?? 0;
    const made = Array.isArray(was?.made) ? [...was.made] : [], moved = new Map();
    const receipt = (ref) => {
      const m = REF.exec(ref);
      if (!m) return ref;
      const n = Number(m[2]), list = m[1] === cid ? made : entry(m[1])?.made;
      return (Array.isArray(list) ? list.find((x) => x[0] === n)?.[1] : undefined) ?? ref;
    };
    const results = [], odd = [], news = [], landed = [], fishReceipts = [], tels = [];
    const drops = new Map();
    let rides = 0;
    const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    for (const sent of acts) {
      if (sent.n <= seen) {
        const m = made.find((x) => x[0] === sent.n);
        if (Number.isInteger(m?.[2]) && m[2] !== m[1]) moved.set(m[2], m[1]);
        results.push({ n: sent.n, dup: true, ...(m ? { u: m[1] } : {}) });
        continue;
      }
      seen = sent.n;
      const a = body.refs ? retarget(sent, (u) => (typeof u === 'string' ? receipt(u) : u)) : retarget(sent, (u) => moved.get(u) ?? u);
      if (named(a)) {
        results.push({ n: a.n, ok: false, err: 'stale_ref' });
        odd.push({ t: a.t, err: 'stale_ref' });
        continue;
      }
      const before = book.meter.line;
      if (a.t === 'mastery') {
        const result = standing && a.rod === 'predator' && (a.op === 'read' || s.wallet.owned.includes(a.rod))
          ? masteryAction(book.mastery ??= {}, standing.level, now, a)
          : { ok: false, err: 'closed' };
        results.push({ n: a.n, ...result });
        continue;
      }
      if (mastery && a.t === 'cast') ctx.rig = book.mastery?.predator;
      const { items, seed, ...r } = apply(s, a, { ...ctx, rand, worn, gear, tel: (t) => tels.push(t) });
      const fb = fabledEvent(accountId, a, before, r, s.fishbook);
      if (fb) news.push(fb);
      if (r.ok && r.item) {
        made.push([a.n, r.item.u, a.u ?? null]);
        if (Number.isInteger(a.u) && r.item.u !== a.u) moved.set(a.u, r.item.u);
      }
      if (r.ok && a.t === 'piecesell') for (const u of a.us) if (worn.has(u)) off.add(u);
      const it = r.ok && a.t === 'land' && catchEvent(accountId, r.line);
      if (it) news.push(it);
      const found = r.ok && a.t === 'forage' && forageEvent(accountId, a.id, r.kg);
      if (found) news.push(found);
      if (r.ok && a.t === 'land' && r.line) {
        if (mastery && r.line.rod === 'predator') creditLand(book.mastery ??= {}, r.line);
        landed.push(r.line);
        if (recordable(FISH[r.line.id])) fishReceipts.push(cid + ':' + a.n);
      }
      if (r.ok && a.t === 'fare') rides++;
      results.push({ n: a.n, ...r });
      if (before !== book.meter.line) delete book.drop;
      if (a.t === 'drop' && (r.err === 'early' || r.ok)) {
        trackDrop(book, drops, before.at, r.ok, now);
        continue;
      }
      if (r.clipped || (!r.ok && !QUIET.has(r.err))) odd.push({ t: a.t, src: a.src ?? a.op, err: r.err, want: a.c, got: r.c, ...(a.t === 'cast' && !r.ok ? castSpot(a, fix, now) : {}) });
    }
    const kept = made.slice(-RECEIPTS), also = [];
    for (const d of drops.values()) also.push(dropRecord(env, accountId, d));
    if (table) {
      delete book.seen[cid];
      also.push(env.DB.prepare('INSERT INTO econ_cids (account_id, cid, n, made, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1 ON CONFLICT (account_id, cid) DO UPDATE SET n = excluded.n, made = excluded.made, at = excluded.at').bind(accountId, cid, seen, JSON.stringify(kept), now));
    } else {
      book.seen[cid] = { n: seen, at: now, ...(kept.length ? { made: kept } : {}) };
      const cids = Object.entries(book.seen).sort((x, y) => y[1].at - x[1].at);
      if (cids.length > BOOK_CIDS) book.seen = Object.fromEntries(cids.slice(0, BOOK_CIDS));
    }
    if (fishReceipts.length) also.push(activityAward(env, accountId, 'fish', fishReceipts, now));
    putEconomy(data, s);
    if (!(await writeSave(env, accountId, from, data, now, also))) continue;
    if (off.size) await takeOff(env, accountId, look, Object.keys(wornFit).filter((slot) => off.has(wornFit[slot][4])));
    if (odd.length) await logAnomaly(env, accountId, { kind: 'econ', detail: odd.slice(0, 20) }, now);
    if (news.length) await announce(env, body.room, news);
    await refreshGarage(env, accountId, body.room, garageWas, data);
    if (landed.length) await recordFish(env, accountId, landed, now).catch((e) => console.error('fish_records', e));
    if (landed.length) await countCatches(env, accountId, landed);
    if (rides) await bump(env, accountId, { bus: rides });
    if (landed.length) await eventsCatch(env, accountId, landed, body.room, now);
    if (tels.length) await recordLands(env, accountId, tels, now).catch((e) => console.error('fish_lands', e));
    return json({ version: from + 1, from, seen, sections: ownedOf(data), results, sk: book.meter.sk || 0 });
  }
  throw new HttpError(409, 'busy');
}

/** The account's saved look, for the pieces it wears. */
export async function lookOf(env, accountId) {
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
 * move, or { ok: false, err }. With `whole`, a payment the wallet cap would clip is refused with err 'cap' instead.
 */
export async function tableMove(env, accountId, key, c, game, now = Date.now(), whole = false) {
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
    if (whole && c > 0 && s.wallet.cents + c > WALLET_MAX) return { ok: false, err: 'cap' };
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
