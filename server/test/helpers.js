import { env } from 'cloudflare:test';
import worker from '../index.js';
import { SESSION_COOKIE, CHAT_GUARD, PROTOCOL } from '../../src/net/protocol.js';

/** Moves an account's sign-up past the new-player chat limits (CHAT_GUARD.fresh), for tests of an established player's chat. */
export const established = (id) => env.DB.prepare('UPDATE accounts SET created_at = created_at - ? WHERE id = ?').bind(CHAT_GUARD.fresh.ms, id).run();

/** Gives an account the visible Level 1 (standing.js levelsOf: some XP and a revealed Transcript), which cosmetic parcels need. */
export const levelUp = async (id) => {
  await env.DB.prepare('INSERT INTO activity_totals (account_id, xp) VALUES (?, 12) ON CONFLICT(account_id) DO UPDATE SET xp = MAX(xp, 12)').bind(id).run();
  await env.DB.prepare('UPDATE accounts SET returned_at = COALESCE(returned_at, 1) WHERE id = ?').bind(id).run();
};

/**
 * A cookie-jar client that calls the Worker directly, from its own CF-Connecting-IP unless a call sets one, so guest
 * sign-ups across the suite never share a GUEST_LIMIT bucket. It sends the game client's X-UBCSim-Protocol header unless a
 * call sets one; an empty value sends none.
 */
export function client(origin = 'https://ubcsim.test', overrides = {}) {
  const jar = { token: null };
  const ip = 'fd00::' + crypto.randomUUID().slice(-12).replace(/(.{4})(?=.)/g, '$1:');
  const call = async (method, path, { body, headers = {}, raw, cf } = {}) => {
    const h = new Headers(headers);
    if (!h.has('CF-Connecting-IP')) h.set('CF-Connecting-IP', ip);
    if (!h.has('X-UBCSim-Protocol')) h.set('X-UBCSim-Protocol', String(PROTOCOL));
    else if (!h.get('X-UBCSim-Protocol')) h.delete('X-UBCSim-Protocol');
    if (jar.token) h.set('Cookie', SESSION_COOKIE + '=' + jar.token);
    if (body !== undefined && !h.has('Content-Type')) h.set('Content-Type', 'application/json');
    const res = await worker.fetch(new Request(origin + path, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)), cf }), { ...env, ...overrides });
    const set = res.headers.get('Set-Cookie');
    if (set) jar.token = new RegExp(SESSION_COOKIE + '=([^;]*)').exec(set)[1] || null;
    return { status: res.status, headers: res.headers, data: await res.json().catch(() => null), setCookie: set };
  };
  return { jar, call };
}

/** A logs-channel alert (server/alerts.js payload) as one plain line: the headline without its class mark, then the embed's text. */
export const logLine = (b) => String(b.content).replace(/^\S+ /, '') + (b.embeds?.[0]?.description?.replace(/\u200b/g, '') ? ' · ' + b.embeds[0].description : '');
