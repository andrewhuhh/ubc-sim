import { cleanSave } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';

export async function saveVersion(env, accountId) {
  const row = await env.DB.prepare('SELECT version FROM saves WHERE account_id = ?').bind(accountId).first();
  return row?.version ?? 0;
}

/** GET /api/save */
export async function getSave(env, accountId) {
  const row = await env.DB.prepare('SELECT version, data, updated_at FROM saves WHERE account_id = ?').bind(accountId).first();
  const body = row ? { version: row.version, updatedAt: row.updated_at, data: JSON.parse(row.data) } : { version: 0, updatedAt: null, data: null };
  return json(body, 200, { ETag: '"' + body.version + '"' });
}

/**
 * PUT /api/save. Needs If-Match with the version the client last saw ("0" when the server save is empty,
 * which is how the first-sign-in import writes). A stale version gets 412 with the current one.
 */
export async function putSave(env, accountId, request, now = Date.now()) {
  const match = /^(?:W\/)?"?(\d+)"?$/.exec((request.headers.get('If-Match') || '').trim());
  if (!match) throw new HttpError(428, 'if_match_required');
  const expected = Number(match[1]);
  const { data, dropped } = cleanSave(await readJson(request));
  const text = JSON.stringify(data);
  const res = expected === 0
    ? await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT (account_id) DO NOTHING').bind(accountId, text, now).run()
    : await env.DB.prepare('UPDATE saves SET version = version + 1, data = ?, updated_at = ? WHERE account_id = ? AND version = ?').bind(text, now, accountId, expected).run();
  if (!res.meta.changes) throw new HttpError(412, 'version_conflict', { version: await saveVersion(env, accountId) });
  const version = expected + 1;
  return json({ version, updatedAt: now, dropped }, 200, { ETag: '"' + version + '"' });
}
