import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, POSTERS, CHAT, regionName, writeState, stateBytes, posterTile } from '../../src/net/protocol.js';
import { POSTER } from '../../src/economy/prices.js';
import { apply, fresh, cleanState, postersOf } from '../../src/economy/actions.js';
import { webpSize, imageOf, keptOut } from '../posters.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer ' + env.ADMIN_KEY };
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A still WebP header of w x h (VP8L), padded to len bytes: enough for webpSize, never decoded. */
function fakeWebp(w = POSTERS.w, h = POSTERS.h, len = 400) {
  const b = new Uint8Array(len);
  b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  new DataView(b.buffer).setUint32(4, len - 8, true);
  b.set([...'WEBPVP8L'].map((c) => c.charCodeAt(0)), 8);
  new DataView(b.buffer).setUint32(16, len - 20, true);
  b[20] = 0x2f;
  new DataView(b.buffer).setUint32(21, ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), true);
  return b;
}
const b64 = (b) => btoa(String.fromCharCode(...b));

let rooms = 0;
/** A signed-in player standing at (x, z) in its own room, its email verified unless `guest`. */
async function player(x = 100, z = 100, { guest = false, cents = 0 } = {}) {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account.id;
  if (!guest) await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(account + '@example.test', account).run();
  if (cents) {
    const data = { v: 2, sections: { wallet: { v: 1, keys: { wallet: { cents, owned: [] } } } } };
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(account, JSON.stringify(data), Date.now()).run();
  }
  const room = 'posters' + ++rooms;
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const text = [];
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') text.push(JSON.parse(e.data));
  });
  await until(() => text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', 'id-' + account, 'P' + rooms, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null]]));
  const a = [1234, x, 1, z, 0.5, 1, 3.2, 0];
  const buf = new ArrayBuffer(1 + stateBytes(a));
  const dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  ws.send(buf);
  const region = env.REGION.get(env.REGION.idFromName(regionName(room)));
  await until(() => runInDurableObject(region, (r) => r.where(account)));
  return { c, account, room, x, z, ws };
}

const place = (p, over = {}) => p.c.call('POST', '/api/posters', { body: { room: p.room, image: b64(fakeWebp()), x: p.x + 1, y: 2, z: p.z, n: [-1, 0, 0], spin: 0, ...over } });
const list = (c, x, z, me = false) => c.call('GET', '/api/posters?tiles=' + posterTile(x, z).join(':') + (me ? '&me=1' : ''));
/** Moves the account's newest poster back in time, so the gap and daily limits let the next one through. */
const age = (account, ms) => env.DB.prepare('UPDATE posters SET created_at = created_at - ? WHERE account_id = ?').bind(ms, account).run();

describe('poster rules', () => {
  it('reads WebP sizes and refuses anything else', () => {
    expect(webpSize(fakeWebp(384, 512))).toEqual({ w: 384, h: 512 });
    const bad = fakeWebp();
    bad[8] = 0x50;
    expect(webpSize(bad)).toBe(null);
    expect(webpSize(fakeWebp().slice(0, 300))).toBe(null);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 2, 0, 1, 128, 3, 0, 0, 0, 0]);
    expect(imageOf(jpeg)).toEqual({ type: 'image/jpeg', w: 384, h: 512 });
    expect(imageOf(fakeWebp())).toEqual({ type: 'image/webp', w: 384, h: 512 });
  });

  it('keeps the fountain clear', () => {
    const [x, z, r] = POSTERS.keep[0];
    expect(keptOut(x + r - 0.5, z)).toBe(true);
    expect(keptOut(x + r + 0.5, z)).toBe(false);
  });

  it('starts every account with POSTER.start and sells more at the Bookstore', () => {
    const s = fresh();
    expect(postersOf(s.wallet)).toBe(POSTER.start);
    expect(postersOf(cleanState({ wallet: { cents: 5 } }).wallet)).toBe(POSTER.start);
    expect(cleanState({ wallet: { posters: 999 } }).wallet.posters).toBe(POSTER.max);
    s.wallet.cents = 1000;
    expect(apply(s, { t: 'posterbuy', shop: 'fish' }, { now: 0, posters: true }).err).toBe('bad_shop');
    expect(apply(s, { t: 'posterbuy', shop: POSTER.shop }, { now: 0, posters: false }).err).toBe('closed');
    expect(apply(s, { t: 'posterbuy', shop: POSTER.shop }, { now: 0, posters: true })).toMatchObject({ ok: true, c: POSTER.cents, posters: POSTER.start + 1 });
    expect(s.wallet.cents).toBe(1000 - POSTER.cents);
  });
});

describe('placing posters', () => {
  it('needs a verified email', async () => {
    const p = await player(100, 100, { guest: true });
    expect((await place(p)).data.error).toBe('email_required');
  });

  it('pins a poster, spends one and lists it per tile', async () => {
    const p = await player(300, 300);
    const r = await place(p);
    expect(r.status).toBe(201);
    expect(r.data.left).toBe(POSTER.start - 1);
    expect(r.data.sections.wallet.keys.wallet.posters).toBe(POSTER.start - 1);
    const other = client(ORIGIN);
    const l = await list(other, 300, 300);
    expect(l.data.posters.map((x) => x.id)).toContain(r.data.poster.id);
    expect(l.data.posters.find((x) => x.id === r.data.poster.id).mine).toBeUndefined();
    const mine = await list(p.c, 300, 300, true);
    expect(mine.data.posters.find((x) => x.id === r.data.poster.id).mine).toBe(true);
    expect(mine.data.me).toEqual({ left: POSTER.start - 1, live: 1, verified: true });
    const img = await worker.fetch(new Request(ORIGIN + '/api/posters/' + r.data.poster.id), env);
    expect(img.status).toBe(200);
    expect(img.headers.get('Content-Type')).toBe('image/webp');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(fakeWebp());
  });

  it('checks the spot, the normal and the image', async () => {
    const p = await player(500, 500);
    expect((await place(p, { x: p.x + POSTERS.reach + 1 })).data.error).toBe('too_far');
    expect((await place(p, { n: [0.5, 0, 0] })).data.error).toBe('bad_normal');
    expect((await place(p, { image: b64(fakeWebp(512, 512)) })).data.error).toBe('bad_image');
    expect((await place(p, { image: b64(fakeWebp(POSTERS.w, POSTERS.h, POSTERS.bytes + 2)) })).data.error).toBe('image_too_large');
    expect((await place(p, { room: 'nowhere' })).data.error).toBe('no_fix');
    const [fx, fz] = POSTERS.keep[0];
    const f = await player(fx + 3, fz);
    expect((await place(f, { x: fx + 4 })).data.error).toBe('keep_out');
  });

  it('holds the gap, the stock and the live cap, and never refunds a take-down', async () => {
    const p = await player(700, 700, { cents: 100000 });
    expect((await place(p)).status).toBe(201);
    expect((await place(p)).data.error).toBe('too_soon');
    await age(p.account, POSTERS.gap);
    const second = await place(p);
    expect(second.data.left).toBe(0);
    await age(p.account, POSTERS.gap);
    expect((await place(p)).data.error).toBe('no_posters');
    const buy = await p.c.call('POST', '/api/econ', { body: { cid: 'pst', acts: [1, 2, 3].map((n) => ({ n, t: 'posterbuy', shop: POSTER.shop })) } });
    expect(buy.data.results.every((x) => x.ok)).toBe(true);
    expect((await place(p)).status).toBe(201);
    await age(p.account, POSTERS.gap);
    expect((await place(p)).status).toBe(201);
    await age(p.account, POSTERS.gap);
    expect((await place(p)).data.error).toBe('max_live');
    expect((await p.c.call('DELETE', '/api/posters/' + second.data.poster.id)).status).toBe(200);
    expect((await list(p.c, 700, 700, true)).data.me).toEqual({ left: 1, live: 3, verified: true });
    expect((await worker.fetch(new Request(ORIGIN + '/api/posters/' + second.data.poster.id), env)).status).toBe(404);
    const stranger = await player(710, 700);
    const mineFirst = (await list(p.c, 700, 700)).data.posters[0].id;
    expect((await stranger.c.call('DELETE', '/api/posters/' + mineFirst)).status).toBe(404);
  });

  it('holds the daily cap', async () => {
    const p = await player(900, 900, { cents: 100000 });
    await p.c.call('POST', '/api/econ', { body: { cid: 'pst', acts: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, t: 'posterbuy', shop: POSTER.shop })) } });
    for (let i = 0; i < POSTERS.perDay; i++) {
      const r = await place(p);
      expect(r.status).toBe(201);
      await p.c.call('DELETE', '/api/posters/' + r.data.poster.id);
      await age(p.account, POSTERS.gap);
    }
    expect((await place(p)).data.error).toBe('daily');
  });
});

describe('reports and review', () => {
  it('hides a poster after POSTERS.reports distinct reports, and admin can list, view, restore and remove it', async () => {
    const owner = await player(1100, 1100);
    const id = (await place(owner)).data.poster.id;
    expect((await owner.c.call('POST', '/api/posters/' + id + '/report')).data.error).toBe('self');
    const reporters = [];
    for (let i = 0; i < POSTERS.reports; i++) {
      const c = client(ORIGIN);
      await c.call('POST', '/api/session');
      reporters.push(c);
    }
    for (const c of reporters.slice(0, -1)) {
      expect((await c.call('POST', '/api/posters/' + id + '/report')).status).toBe(201);
      expect((await c.call('POST', '/api/posters/' + id + '/report')).status).toBe(201);
    }
    expect((await list(client(ORIGIN), 1100, 1100)).data.posters.map((x) => x.id)).toContain(id);
    await reporters.at(-1).call('POST', '/api/posters/' + id + '/report');
    expect((await list(client(ORIGIN), 1100, 1100)).data.posters.map((x) => x.id)).not.toContain(id);
    expect((await list(owner.c, 1100, 1100, true)).data.me.live).toBe(1);

    const admin = client(ORIGIN);
    expect((await admin.call('GET', '/api/admin/posters')).status).toBe(404);
    const q = await admin.call('GET', '/api/admin/posters', { headers: ADMIN });
    const row = q.data.posters.find((x) => x.id === id);
    expect(row).toMatchObject({ status: 'hidden', reports: POSTERS.reports, reporters: POSTERS.reports });
    expect((await worker.fetch(new Request(ORIGIN + '/api/admin/posters/' + id, { headers: ADMIN }), env)).status).toBe(200);
    expect((await admin.call('POST', '/api/admin/posters/' + id, { body: { action: 'restore' }, headers: ADMIN })).status).toBe(200);
    expect((await list(client(ORIGIN), 1100, 1100)).data.posters.map((x) => x.id)).toContain(id);
    expect((await admin.call('POST', '/api/admin/posters/' + id, { body: { action: 'remove' }, headers: ADMIN })).status).toBe(200);
    expect((await list(client(ORIGIN), 1100, 1100)).data.posters.map((x) => x.id)).not.toContain(id);
    expect((await owner.c.call('DELETE', '/api/posters/' + id)).status).toBe(404);
  });

  it('shares the chat report rate', async () => {
    const owner = await player(1300, 1300, { cents: 100000 });
    await owner.c.call('POST', '/api/econ', { body: { cid: 'pst', acts: [1, 2].map((n) => ({ n, t: 'posterbuy', shop: POSTER.shop })) } });
    const ids = [];
    for (let i = 0; i < 4; i++) {
      ids.push((await place(owner)).data.poster.id);
      await age(owner.account, POSTERS.gap);
    }
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const them = client(ORIGIN);
    await them.call('POST', '/api/session');
    const code = (await them.call('GET', '/api/friends')).data.code;
    for (let i = 0; i < CHAT.reportsPerHour - ids.length; i++) expect((await c.call('POST', '/api/report', { body: { code } })).status).toBe(201);
    for (const id of ids) expect((await c.call('POST', '/api/posters/' + id + '/report')).status).toBe(201);
    expect((await c.call('POST', '/api/report', { body: { code } })).status).toBe(429);
  });
});
