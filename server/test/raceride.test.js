import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE } from '../../src/net/protocol.js';
import { course } from '../../src/activities/races/racerules.js';
import { LINE } from './racecourses.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 4000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A signed-in player's race socket on route in room as net player pid, riding along with `ride` when set. */
async function sock(room, route, pid, ride = '') {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account.id;
  const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=' + room + '&route=' + route + '&pid=' + pid + (ride ? '&ride=' + ride : ''), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket, msgs = [];
  let closed = false;
  ws.accept();
  ws.addEventListener('message', (e) => msgs.push(JSON.parse(e.data)));
  ws.addEventListener('close', () => { closed = true; });
  const me = (await until(() => msgs.find((m) => m[0] === 'hi')))[3];
  return { ws, msgs, me, account, send: (m) => ws.send(JSON.stringify(m)), got: (k) => until(() => msgs.find((m) => m[0] === k)), get closed() { return closed; } };
}

const room = () => 'ride-' + crypto.randomUUID().slice(0, 8);

/** Drives racer r through every gate of route after the go. */
async function drive(r, route, at) {
  await until(() => Date.now() > at + 20);
  const { seq } = course(route);
  let t = Date.now();
  r.send(['p', seq[0].x - 40, 0, seq[0].z, 0, t, 0]);
  for (const g of seq) {
    await new Promise((ok) => setTimeout(ok, 5));
    t = Math.max(t + 1, Date.now());
    r.send(['p', g.x, g.y ?? 0, g.z, 0, t, 0]);
  }
}

describe('race riders', () => {
  it('takes one passenger per driver, never as a member, and refuses a driver who is not in the lobby', async () => {
    const R = room(), drv = await sock(R, LINE.id, 'drv');
    await drv.got('lobby');
    drv.send(['rider', 'pax']);
    const pax = await sock(R, LINE.id, 'pax', 'drv');
    expect((await pax.got('aboard'))[1]).toBe(drv.me);
    const second = await sock(R, LINE.id, 'pax2', 'drv');
    await second.got('noride');
    await until(() => second.closed);
    const stray = await sock(R, LINE.id, 'pax3', 'nobody');
    await stray.got('noride');
    const self = await sock(R, LINE.id, 'drv', 'drv');
    await self.got('noride');
    pax.send(['ready', true]);
    await new Promise((r) => setTimeout(r, 60));
    const lobby = drv.msgs.findLast((m) => m[0] === 'lobby');
    expect(lobby[1].members.map((m) => m[0])).toEqual([drv.me]);
    expect(lobby[1].members[0][2]).toBe(false);
    expect(pax.msgs.some((m) => m[0] === 'lobby')).toBe(false);
    drv.ws.close(1000);
    expect((await pax.got('unride'))[1]).toBe('out');
    await until(() => pax.closed);
  });

  it('tells the passenger the go and the driver\'s finish, drops them, and gives them no record or stat', async () => {
    const R = room(), drv = await sock(R, LINE.id, 'drv');
    await drv.got('lobby');
    drv.send(['rider', 'pax']);
    const pax = await sock(R, LINE.id, 'pax', 'drv');
    await pax.got('aboard');
    drv.send(['ready', true]);
    const go = await drv.got('go'), pgo = await pax.got('go');
    expect(pgo[1].ride).toBe(drv.me);
    expect(pgo[1].at).toBe(go[1].at);
    expect(pgo[1].racers.map((r) => r[0])).toEqual([drv.me]);
    expect(go[1].ride).toBeUndefined();
    const late = await sock(R, LINE.id, 'late', 'drv');
    await late.got('noride');
    pax.send(['p', 0, 0, 0, 0, Date.now(), 0]);
    await drive(drv, LINE.id, go[1].at);
    const f = await pax.got('f');
    expect(f[1]).toBe(drv.me);
    expect((await pax.got('unride'))[1]).toBe('done');
    await until(() => pax.closed);
    await drv.got('res');
    const res = drv.msgs.find((m) => m[0] === 'res')[1];
    expect(res.map((r) => r[3])).toEqual([drv.me]);
    const rows = async (id) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM race_records WHERE route = ? AND account_id = ?').bind(LINE.id, id).first()).n;
    const stats = async (id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM player_stats WHERE account_id = ? AND stat LIKE 'race%'").bind(id).first()).n;
    expect(await rows(drv.account)).toBe(1);
    expect(await rows(pax.account)).toBe(0);
    expect(await stats(drv.account)).toBeGreaterThan(0);
    expect(await stats(pax.account)).toBe(0);
  });

  it('drops the passenger when the driver quits mid-race and never seats them in a lobby', async () => {
    const R = room(), drv = await sock(R, LINE.id, 'drv');
    await drv.got('lobby');
    drv.send(['rider', 'pax']);
    const pax = await sock(R, LINE.id, 'pax', 'drv');
    await pax.got('aboard');
    drv.send(['ready', true]);
    await pax.got('go');
    drv.ws.close(1000);
    expect((await pax.got('unride'))[1]).toBe('out');
    await until(() => pax.closed);
    expect(pax.msgs.some((m) => m[0] === 'lobby' && m[1].members.some((x) => x[0] === pax.me))).toBe(false);
    expect(pax.msgs.some((m) => m[0] === 'res')).toBe(false);
  });

  it('seats only the passenger the driver confirms, holds one waiting for it, and drops a rider the driver stops naming', async () => {
    const R = room(), drv = await sock(R, LINE.id, 'drv');
    await drv.got('lobby');
    const unconfirmed = await sock(R, LINE.id, 'pax', 'drv');
    await new Promise((r) => setTimeout(r, 100));
    expect(unconfirmed.msgs.some((m) => m[0] === 'aboard' || m[0] === 'noride')).toBe(false);
    await unconfirmed.got('noride');
    await until(() => unconfirmed.closed);
    drv.send(['rider', 'pax']);
    const stranger = await sock(R, LINE.id, 'zed', 'drv');
    await stranger.got('noride');
    await until(() => stranger.closed);
    expect(stranger.msgs.some((m) => m[0] === 'aboard')).toBe(false);
    const pax = await sock(R, LINE.id, 'pax', 'drv');
    expect((await pax.got('aboard'))[1]).toBe(drv.me);
    drv.send(['rider', 'other']);
    expect((await pax.got('unride'))[1]).toBe('out');
    await until(() => pax.closed);
    const waiting = await sock(R, LINE.id, 'pax2', 'drv');
    await new Promise((r) => setTimeout(r, 50));
    drv.send(['rider', 'pax2']);
    expect((await waiting.got('aboard'))[1]).toBe(drv.me);
    drv.send(['rider', null]);
    expect((await waiting.got('unride'))[1]).toBe('out');
  });
});
