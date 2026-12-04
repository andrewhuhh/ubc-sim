import { PROTOCOL } from '../src/net/protocol.js';

export const BODY_MAX = 300 * 1024;

export class HttpError extends Error {
  constructor(status, error, extra = {}) {
    super(error);
    this.status = status;
    this.extra = extra;
  }
}

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-UBCSim-Protocol': String(PROTOCOL), 'X-Server-Time': String(Date.now()), ...headers },
  });
}

export async function readJson(request) {
  if (!/^application\/json\b/.test(request.headers.get('Content-Type') || '')) throw new HttpError(415, 'json_required');
  if (Number(request.headers.get('Content-Length')) > BODY_MAX) throw new HttpError(413, 'too_large');
  const text = await request.text();
  if (text.length > BODY_MAX) throw new HttpError(413, 'too_large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

export function getCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const randomToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
