import { cleanSave, OWNED, SECTIONS, SECTION_OF, ownedKeys } from '../src/net/protocol.js';
import { cleanState, WALLET_MAX } from '../src/economy/actions.js';
import { fitFromCloset } from '../src/economy/closet.js';
import { netWorth } from '../src/economy/worth.js';
import { HttpError, json, readJson } from './http.js';
import { flagAlert } from './alerts.js';

export async function saveVersion(env, accountId) {
  const row = await env.DB.prepare('SELECT version FROM saves WHERE account_id = ?').bind(accountId).first();
  return row?.version ?? 0;
}

/** The stored blob as shape 2 (a shape-1 import is sorted into sections on read), with retired cloth sold. `econ` is the server's own bookkeeping. */
export const stored = (row) => {
  const data = JSON.parse(row.data);
  return retireCloth(data?.v === 2 ? data : cleanSave(data).data);
};

/** Cloth's last price by rarity band, in dollars, times its wear multiplier (CLOTH_WEAR: [top of the wear range, multiplier]). Cloth and patchwork were retired on Dec 2 2026. */
const CLOTH_BAND = [0.3, 0.8, 2.5, 7, 20, 60];
const CLOTH_WEAR = [[0.07, 1.15], [0.15, 1], [0.38, 0.85], [0.45, 0.7], [1, 0.55]];
const clothWear = (w) => CLOTH_WEAR.find(([max]) => w <= max)[1];
/** Saves whose cloth retireCloth sold on this read, for writeSave to log once the sale is stored. */
const RETIRED = new WeakMap();

/**
 * Sells the cloth a closet still holds into the wallet at cloth's last price, held to WALLET_MAX (the rest is
 * lost), and drops it. It comes out the same on every read until a write stores it, which writeSave logs. The
 * closet's numeric piece ids become instance ids the same way, in cleanCloset.
 */
function retireCloth(data) {
  const cl = data.sections?.closet?.keys?.closet;
  if (!Array.isArray(cl?.cloth)) return data;
  const cloth = cl.cloth.filter((x) => Number.isInteger(x?.b) && x.b >= 0 && x.b < CLOTH_BAND.length);
  delete cl.cloth;
  if (!cloth.length) return data;
  const want = cloth.reduce((s, x) => s + Math.max(1, Math.round(CLOTH_BAND[x.b] * clothWear(Math.min(1, Math.max(0, Number(x.w) || 0))) * 100)), 0);
  const name = SECTION_OF.wallet, keys = (data.sections[name] ||= { v: SECTIONS[name].v, keys: {} }).keys;
  const have = Math.max(0, Math.min(WALLET_MAX, Math.round(Number(keys.wallet?.cents) || 0))), got = Math.min(want, WALLET_MAX - have);
  keys.wallet = { ...keys.wallet, cents: have + got };
  RETIRED.set(data, { n: cloth.length, want, got, ...(got < want ? { clipped: true } : {}) });
  return data;
}

/** How many unacknowledged writers a save keeps in `writes`; only past this is the oldest dropped, raising `writesFloor`. */
const WRITERS_MAX = 512, ACKS_MAX = 64;

/** The save as clients see it: sections with only their `v` and `keys`, and no server bookkeeping. */
const visible = ({ econ, writes, writesFloor, ...data }) => ({
  ...data,
  sections: Object.fromEntries(Object.entries(data.sections).map(([name, { v, keys }]) => [name, { v, keys }])),
});

/** The economy kept in the OWNED keys, as actions.js runs it. */
export const economyOf = (data) => cleanState(ownedKeys(data.sections));

/** Writes an economy back into the OWNED keys of their sections. */
export function putEconomy(data, s) {
  for (const k of OWNED) {
    const name = SECTION_OF[k];
    (data.sections[name] ||= { v: SECTIONS[name].v, keys: {} }).keys[k] = s[k];
  }
}

/** The OWNED keys as clients see them, in their sections; an account without an economy yet gets the empty one. */
export const ownedOf = (data) => {
  const s = economyOf(data), out = {};
  for (const k of OWNED) {
    const name = SECTION_OF[k];
    (out[name] ||= { v: data.sections[name]?.v ?? SECTIONS[name].v, keys: {} }).keys[k] = s[k];
  }
  return out;
};

/** A look's fit rewritten from the account's closet: pieces it doesn't hold are dropped, the rest take its wear and seed. */
export async function closetFit(env, accountId, fit) {
  const row = accountId ? await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first() : null;
  return fitFromCloset(fit, row ? economyOf(stored(row)).closet : null);
}

/** Whether a D1 error is the saves table missing the net worth columns (migration 0014 not applied yet). */
const noWorth = (e) => /worth/i.test(String(e?.message)) && /column/i.test(String(e?.message));

/**
 * Writes the save if it is still at `expected`. Returns false when another write got there first. Logs a cloth sale (retireCloth) it stores.
 * Statements in `also` run in the same transaction right after the write, where changes() is 1 only if the write took.
 * A `guard` ({ sql, args }) is one more condition the write needs, checked in the same statement.
 * The same write stores the economy's net worth (economy/worth.js) in `worth` and raises `worth_peak` to it; until
 * migration 0014 adds those columns the save is written without them.
 */
export async function writeSave(env, accountId, expected, data, now, also = [], guard = null) {
  const text = JSON.stringify(data), worth = netWorth(economyOf(data));
  const [cond, args] = guard ? [' AND ' + guard.sql, guard.args] : ['', []];
  const statement = (withWorth) => expected === 0
    ? withWorth
      ? env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at, worth, worth_peak) SELECT ?, 1, ?, ?, ?, ? WHERE 1' + cond + ' ON CONFLICT (account_id) DO NOTHING').bind(accountId, text, now, worth, worth, ...args)
      : env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) SELECT ?, 1, ?, ? WHERE 1' + cond + ' ON CONFLICT (account_id) DO NOTHING').bind(accountId, text, now, ...args)
    : withWorth
      ? env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ?, worth = ?, worth_peak = MAX(COALESCE(worth_peak, 0), ?) WHERE account_id = ? AND version = ?' + cond).bind(text, now, worth, worth, accountId, expected, ...args)
      : env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ? WHERE account_id = ? AND version = ?' + cond).bind(text, now, accountId, expected, ...args);
  const run = (write) => (also.length ? env.DB.batch([write, ...also]).then((r) => r[0]) : write.run());
  let res;
  try {
    res = await run(statement(true));
  } catch (e) {
    if (!noWorth(e)) throw e;
    res = await run(statement(false));
  }
  const retired = res.meta.changes && RETIRED.get(data);
  if (retired) {
    RETIRED.delete(data);
    await logAnomaly(env, accountId, { kind: 'cloth_retired', detail: retired }, now);
  }
  return !!res.meta.changes;
}

/**
 * The account's net worth and the highest it has been, in cents, as { worth, peak }, from the columns writeSave keeps
 * (0 for both without a save), with open market listings added at their floor. A save last written before they existed is valued once here and stored. null until
 * migration 0014 adds the columns.
 */
export async function worthOf(env, accountId) {
  let row;
  try {
    row = await env.DB.prepare('SELECT worth, worth_peak FROM saves WHERE account_id = ?').bind(accountId).first();
  } catch (e) {
    if (noWorth(e)) return null;
    throw e;
  }
  if (!row) return { worth: 0, peak: 0 };
  const listed = await listedWorth(env, accountId);
  if (row.worth != null) return { worth: row.worth + listed, peak: Math.max(row.worth + listed, row.worth_peak ?? 0) };
  const full = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
  if (!full) return { worth: 0, peak: 0 };
  const worth = netWorth(economyOf(stored(full)));
  await env.DB.prepare('UPDATE saves SET worth = ?, worth_peak = MAX(COALESCE(worth_peak, 0), ?) WHERE account_id = ? AND version = ? AND worth IS NULL').bind(worth, worth, accountId, full.version).run();
  return { worth: worth + listed, peak: Math.max(worth + listed, row.worth_peak ?? 0) };
}

/** What an account's open and returning market listings are worth at their floor, in cents (server/market.js): worthOf adds it, as the items left the save. 0 until migration 0052. */
async function listedWorth(env, accountId) {
  try {
    return await env.DB.prepare("SELECT COALESCE(SUM(ref), 0) AS n FROM market_listings WHERE seller_id = ? AND state IN ('open', 'returning')").bind(accountId).first('n');
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return 0;
    throw e;
  }
}

/** GET /api/worth: the signed-in account's { worth, peak } in cents, or {} until migration 0014. */
export async function getWorth(env, accountId) {
  return json((await worthOf(env, accountId)) || {}, 200, { 'Cache-Control': 'no-store' });
}

/** GET /api/save */
export async function getSave(env, accountId) {
  const row = await env.DB.prepare('SELECT version, data, updated_at FROM saves WHERE account_id = ?').bind(accountId).first();
  const data = row && stored(row);
  const body = row ? { version: row.version, updatedAt: row.updated_at, data: visible(data), ...(data.writes ? { writes: data.writes, writesFloor: data.writesFloor || 0 } : {}) } : { version: 0, updatedAt: null, data: null };
  return json(body, 200, { ETag: '"' + body.version + '"' });
}

/**
 * PUT /api/save. Needs If-Match with the version the client last saw ("0" when the server save is empty,
 * which is how the first-sign-in import writes). A stale version gets 412 with the current one.
 * The body may carry only the sections that changed; the others are kept. OWNED keys are never taken (a
 * section keeps the server's copy of them): a PUT that carries them is logged, and `adjusted` carries the server's copy.
 * A Save-Write header (`<writer>:<write>`) names the write: the save keeps each writer's last landed write and
 * the version it made until the writer acknowledges it, and GET returns them as `writes`, so a device whose
 * answer was lost can tell whether its write landed. Save-Ack lists writers whose outcome the device has seen;
 * a write that lands retires them. Only past WRITERS_MAX unacknowledged writers is the oldest dropped, raising
 * `writesFloor` to its version, which tells a device that can no longer tell.
 */
export async function putSave(env, accountId, request, now = Date.now()) {
  const match = /^(?:W\/)?"?(\d+)"?$/.exec((request.headers.get('If-Match') || '').trim());
  if (!match) throw new HttpError(428, 'if_match_required');
  const expected = Number(match[1]);
  const { data: incoming, dropped } = cleanSave(await readJson(request));
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
  if ((row?.version ?? 0) !== expected) throw new HttpError(412, 'version_conflict', { version: row?.version ?? 0 });
  const data = row ? stored(row) : { v: incoming.v, sections: {} };
  const sent = Object.keys(ownedKeys(incoming.sections));
  for (const [name, section] of Object.entries(incoming.sections)) {
    const keys = Object.fromEntries(Object.entries(section.keys).filter(([k]) => !OWNED.includes(k)));
    const kept = Object.fromEntries(Object.entries(data.sections[name]?.keys || {}).filter(([k]) => OWNED.includes(k)));
    if (Object.keys(keys).length || Object.keys(kept).length) data.sections[name] = { v: section.v, keys: { ...keys, ...kept } };
  }
  const write = /^([\w-]{1,32}):([\w-]{1,32})$/.exec(request.headers.get('Save-Write') || '');
  if (write) {
    const writes = { ...data.writes };
    for (const acked of (request.headers.get('Save-Ack') || '').split(',').slice(0, ACKS_MAX)) if (acked !== write[1]) delete writes[acked];
    writes[write[1]] = [write[2], expected + 1];
    for (const [old, [, v]] of Object.entries(writes).sort((a, b) => a[1][1] - b[1][1]).slice(0, -WRITERS_MAX)) {
      delete writes[old];
      data.writesFloor = Math.max(data.writesFloor || 0, v);
    }
    data.writes = writes;
  }
  const anomaly = sent.length ? { kind: 'owned_put', detail: { keys: sent } } : null;
  if (!(await writeSave(env, accountId, expected, data, now))) throw new HttpError(412, 'version_conflict', { version: await saveVersion(env, accountId) });
  if (anomaly) await logAnomaly(env, accountId, anomaly, now);
  const version = expected + 1;
  const adjusted = sent.length ? ownedOf(data) : null;
  return json({ version, updatedAt: now, dropped, ...(adjusted ? { adjusted } : {}) }, 200, { ETag: '"' + version + '"' });
}

/** Records an anomaly for review. Never fails the request it came from. */
export async function logAnomaly(env, accountId, { kind, detail }, now) {
  console.warn('anomaly', kind, accountId, JSON.stringify(detail));
  try {
    await env.DB.prepare('INSERT INTO anomalies (account_id, kind, detail, at) VALUES (?, ?, ?, ?)').bind(accountId, kind, JSON.stringify(detail), now).run();
  } catch (err) {
    console.error('anomaly log failed', err);
  }
  await flagAlert(env, accountId, kind, detail, now);
}
