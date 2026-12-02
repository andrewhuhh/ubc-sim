import { env } from 'cloudflare:test';
import worker from '../index.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';

/** A cookie-jar client that calls the Worker directly. */
export function client(origin = 'https://ubcsim.test', overrides = {}) {
  const jar = { token: null };
  const call = async (method, path, { body, headers = {}, raw } = {}) => {
    const h = new Headers(headers);
    if (jar.token) h.set('Cookie', SESSION_COOKIE + '=' + jar.token);
    if (body !== undefined && !h.has('Content-Type')) h.set('Content-Type', 'application/json');
    const res = await worker.fetch(new Request(origin + path, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }), { ...env, ...overrides });
    const set = res.headers.get('Set-Cookie');
    if (set) jar.token = new RegExp(SESSION_COOKIE + '=([^;]+)').exec(set)[1];
    return { status: res.status, headers: res.headers, data: await res.json().catch(() => null), setCookie: set };
  };
  return { jar, call };
}
