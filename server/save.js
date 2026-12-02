import { cleanSave, WALLET_GAIN } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';

export async function saveVersion(env, accountId) {
  const row = await env.DB.prepare('SELECT version FROM saves WHERE account_id = ?').bind(accountId).first();
  return row?.version ?? 0;
}

/** The stored blob as shape 2 (a shape-1 import is sorted into sections on read). */
const stored = (row) => {
  const data = JSON.parse(row.data);
  return data?.v === 2 ? data : cleanSave(data).data;
};

/** The wallet section as clients see it, without the server's rate-cap bookkeeping. */
const visible = (data) => ({
  ...data,
  sections: Object.fromEntries(Object.entries(data.sections).map(([name, { v, keys }]) => [name, { v, keys }])),
});

/** GET /api/save */
export async function getSave(env, accountId) {
  const row = await env.DB.prepare('SELECT version, data, updated_at FROM saves WHERE account_id = ?').bind(accountId).first();
  const body = row ? { version: row.version, updatedAt: row.updated_at, data: visible(stored(row)) } : { version: 0, updatedAt: null, data: null };
  return json(body, 200, { ETag: '"' + body.version + '"' });
}

/**
 * Applies the wallet's gain cap: a token bucket of WALLET_GAIN.burst cents refilling at perMinute, kept on the
 * stored wallet section as `gain: { at, left }`. A wallet with no bucket yet (the import, or a shape-1 save)
 * is taken as is. Returns the section to store and the anomaly to log, if any.
 */
export function capWallet(prev, next, now) {
  const fresh = { at: now, left: WALLET_GAIN.burst };
  if (!prev?.gain || !prev.keys?.wallet) return { section: { ...next, gain: fresh }, anomaly: null };
  const left = Math.min(WALLET_GAIN.burst, prev.gain.left + (WALLET_GAIN.perMinute * Math.max(0, now - prev.gain.at)) / 60000);
  const was = prev.keys.wallet.cents, want = next.keys.wallet.cents, gain = want - was;
  if (gain <= left) return { section: { ...next, gain: { at: now, left: left - Math.max(0, gain) } }, anomaly: null };
  const cents = was + Math.floor(left);
  return {
    section: { ...next, keys: { ...next.keys, wallet: { ...next.keys.wallet, cents } }, gain: { at: now, left: left - Math.floor(left) } },
    anomaly: { kind: 'wallet_gain', detail: { was, want, kept: cents, allowed: Math.floor(left) } },
  };
}

/**
 * PUT /api/save. Needs If-Match with the version the client last saw ("0" when the server save is empty,
 * which is how the first-sign-in import writes). A stale version gets 412 with the current one.
 * The body may carry only the sections that changed; the others are kept.
 */
export async function putSave(env, accountId, request, now = Date.now()) {
  const match = /^(?:W\/)?"?(\d+)"?$/.exec((request.headers.get('If-Match') || '').trim());
  if (!match) throw new HttpError(428, 'if_match_required');
  const expected = Number(match[1]);
  const { data: incoming, dropped } = cleanSave(await readJson(request));
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
  if ((row?.version ?? 0) !== expected) throw new HttpError(412, 'version_conflict', { version: row?.version ?? 0 });
  const data = row ? stored(row) : { v: incoming.v, sections: {} };
  const adjusted = {};
  let anomaly = null;
  for (const [name, section] of Object.entries(incoming.sections)) {
    if (name !== 'wallet') { data.sections[name] = section; continue; }
    if (!section.keys.wallet) continue;
    const capped = capWallet(data.sections.wallet, section, now);
    data.sections.wallet = capped.section;
    if (capped.anomaly) {
      anomaly = capped.anomaly;
      adjusted.wallet = { v: capped.section.v, keys: capped.section.keys };
    }
  }
  const text = JSON.stringify(data);
  const res = expected === 0
    ? await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT (account_id) DO NOTHING').bind(accountId, text, now).run()
    : await env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ? WHERE account_id = ? AND version = ?').bind(text, now, accountId, expected).run();
  if (!res.meta.changes) throw new HttpError(412, 'version_conflict', { version: await saveVersion(env, accountId) });
  if (anomaly) await logAnomaly(env, accountId, anomaly, now);
  const version = expected + 1;
  return json({ version, updatedAt: now, dropped, ...(anomaly ? { adjusted } : {}) }, 200, { ETag: '"' + version + '"' });
}

/** Records an anomaly for review. Never fails the request it came from. */
async function logAnomaly(env, accountId, { kind, detail }, now) {
  console.warn('anomaly', kind, accountId, JSON.stringify(detail));
  try {
    await env.DB.prepare('INSERT INTO anomalies (account_id, kind, detail, at) VALUES (?, ?, ?, ?)').bind(accountId, kind, JSON.stringify(detail), now).run();
  } catch (err) {
    console.error('anomaly log failed', err);
  }
}
