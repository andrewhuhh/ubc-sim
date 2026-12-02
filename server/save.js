import { cleanSave, OWNED } from '../src/net/protocol.js';
import { cleanState } from '../src/economy/actions.js';
import { HttpError, json, readJson } from './http.js';

export async function saveVersion(env, accountId) {
  const row = await env.DB.prepare('SELECT version FROM saves WHERE account_id = ?').bind(accountId).first();
  return row?.version ?? 0;
}

/** The stored blob as shape 2 (a shape-1 import is sorted into sections on read). `econ` is the server's own bookkeeping. */
export const stored = (row) => {
  const data = JSON.parse(row.data);
  return data?.v === 2 ? data : cleanSave(data).data;
};

/** The save as clients see it: sections with only their `v` and `keys`, and no server bookkeeping. */
const visible = ({ econ, ...data }) => ({
  ...data,
  sections: Object.fromEntries(Object.entries(data.sections).map(([name, { v, keys }]) => [name, { v, keys }])),
});

/** The economy kept in the OWNED sections, as actions.js runs it. */
export const economyOf = (data) => cleanState({ wallet: data.sections.wallet?.keys.wallet, backpack: data.sections.backpack?.keys.backpack, shops: data.sections.shops?.keys.shops });

/** Writes an economy back into the OWNED sections. */
export function putEconomy(data, s) {
  for (const name of OWNED) data.sections[name] = { v: data.sections[name]?.v ?? 1, keys: { [name]: s[name] } };
}

/** The OWNED sections as clients see them; an account without an economy yet gets the empty one. */
export const ownedOf = (data) => {
  const s = economyOf(data);
  return Object.fromEntries(OWNED.map((n) => [n, { v: data.sections[n]?.v ?? 1, keys: { [n]: s[n] } }]));
};

/** Writes the save if it is still at `expected`. Returns false when another write got there first. */
export async function writeSave(env, accountId, expected, data, now) {
  const text = JSON.stringify(data);
  const res = expected === 0
    ? await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT (account_id) DO NOTHING').bind(accountId, text, now).run()
    : await env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ? WHERE account_id = ? AND version = ?').bind(text, now, accountId, expected).run();
  return !!res.meta.changes;
}

/** GET /api/save */
export async function getSave(env, accountId) {
  const row = await env.DB.prepare('SELECT version, data, updated_at FROM saves WHERE account_id = ?').bind(accountId).first();
  const body = row ? { version: row.version, updatedAt: row.updated_at, data: visible(stored(row)) } : { version: 0, updatedAt: null, data: null };
  return json(body, 200, { ETag: '"' + body.version + '"' });
}

/**
 * PUT /api/save. Needs If-Match with the version the client last saw ("0" when the server save is empty,
 * which is how the first-sign-in import writes). A stale version gets 412 with the current one.
 * The body may carry only the sections that changed; the others are kept. OWNED sections are never taken:
 * a PUT that carries them is logged, and the response's `adjusted` carries the server's copy.
 */
export async function putSave(env, accountId, request, now = Date.now()) {
  const match = /^(?:W\/)?"?(\d+)"?$/.exec((request.headers.get('If-Match') || '').trim());
  if (!match) throw new HttpError(428, 'if_match_required');
  const expected = Number(match[1]);
  const { data: incoming, dropped } = cleanSave(await readJson(request));
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
  if ((row?.version ?? 0) !== expected) throw new HttpError(412, 'version_conflict', { version: row?.version ?? 0 });
  const data = row ? stored(row) : { v: incoming.v, sections: {} };
  const sent = OWNED.filter((n) => incoming.sections[n]);
  for (const [name, section] of Object.entries(incoming.sections)) if (!OWNED.includes(name)) data.sections[name] = section;
  const anomaly = sent.length ? { kind: 'owned_put', detail: { sections: sent } } : null;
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
}
