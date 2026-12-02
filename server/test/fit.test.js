import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT } from '../../src/net/protocol.js';
import { CATALOG } from '../../src/player/cosmeticdata.js';
import { legacyId } from '../../src/economy/closet.js';

const ORIGIN = 'https://ubcsim.test';
const TOP = CATALOG.find((p) => p.slot === 'top' && p.band === 0);
const SHOES = CATALOG.find((p) => p.slot === 'shoes' && p.band === 1);
const LEG = CATALOG.find((p) => p.slot === 'outfit' && p.chroma);
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A signed-in account whose closet holds TOP (wear 0.3, seed 42) and LEG in its Prismatic variant. */
async function dressed() {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': '10.9.' + Math.floor(Math.random() * 255) + '.' + Math.floor(Math.random() * 255) } })).data.account.id;
  await c.call('POST', '/api/econ', { body: { cid: 'fit', acts: [{ n: 1, t: 'earn', src: 'cairn', c: 100 }] } });
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  const pieces = [{ u: 1, id: TOP.id, w: 0.3, s: 42, at: 1 }, { u: 2, id: LEG.id, c: 4, w: 0.01, s: 7, at: 1 }];
  data.sections.closet = { v: 1, keys: { closet: { v: 1, next: 3, pieces, cloth: [] } } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
  return c;
}

const FORGED = () => ({
  top: [TOP.id, null, 0, 999],
  shoes: [SHOES.id, null, 0, 1],
  head: [TOP.id, null, 0, 1],
  outfit: [LEG.id, 2, 0, 1],
});

describe('worn cosmetics', () => {
  it('PUT /api/profile keeps only pieces the closet holds, with its wear and seed', async () => {
    const c = await dressed();
    const r = await c.call('PUT', '/api/profile', { body: { look: { top: 'tee', fit: FORGED() } } });
    expect(r.status).toBe(200);
    expect(r.data.account.look).toEqual({ top: 'tee', fit: { top: [TOP.id, null, 0.3, 42, legacyId(1)] } });
    const ok = await c.call('PUT', '/api/profile', { body: { look: { fit: { outfit: [LEG.id, 4, 0.9, 0] } } } });
    expect(ok.data.account.look.fit).toEqual({ outfit: [LEG.id, 4, 0.01, 7, legacyId(2)] });
    const gone = await c.call('PUT', '/api/profile', { body: { look: { fit: { top: [TOP.id, null, 0.3, 42, 'zzzzzzzz'] } } } });
    expect(gone.data.account.look).toEqual({});
  });

  it('drops a forged fit entirely for an account without a closet', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': '10.8.0.' + Math.floor(Math.random() * 255) } });
    const r = await c.call('PUT', '/api/profile', { body: { look: { hair: 'bun', fit: FORGED() } } });
    expect(r.data.account.look).toEqual({ hair: 'bun' });
  });

  it('rewrites a hello fit in the region before peers see it', async () => {
    const room = 'fit-' + crypto.randomUUID().slice(0, 8);
    const join = async (c, name, look) => {
      const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
      const ws = res.webSocket, text = [];
      ws.accept();
      ws.addEventListener('message', (e) => {
        if (typeof e.data === 'string') text.push(JSON.parse(e.data));
      });
      const tid = (await until(() => text.find((m) => m[0] === 'w')))[1];
      ws.send(JSON.stringify([0, ['h', 'id-' + name, name, look, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
      return { ws, text, tid };
    };
    const a = await join(await dressed(), 'Ann', { top: 'tee', fit: FORGED() });
    const viewer = client(ORIGIN);
    await viewer.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': '10.8.1.' + Math.floor(Math.random() * 255) } });
    const b = await join(viewer, 'Bo', { top: 'tee' });
    const seen = await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
    expect(seen[2][3]).toEqual({ top: 'tee', fit: { top: [TOP.id, null, 0.3, 42, legacyId(1)] } });
    a.ws.close();
    b.ws.close();
  });
});
