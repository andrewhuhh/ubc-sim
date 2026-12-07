import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, regionName } from '../../src/net/protocol.js';
import { ZONES, FIGHT, ROUND } from '../../src/activities/ballfight/fightdata.js';

const S = 1000;
const ORIGIN = 'https://ubcsim.test';
const zone = ZONES[0];
const FAR = { x: zone.x + RT.viewLeave * 3, y: 80, z: zone.z };
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const settle = () => new Promise((r) => setTimeout(r, 50));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const conn = (r, p) => [...r.conns.values()].find((o) => o.id === p.id);

async function player(room, name, at) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session', { body: {} });
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + encodeURIComponent(room), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).webSocket;
  const p = { ws, id: 'id-' + name, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', p.id, name, { top: 'tee' }, [0, at.x, at.y, at.z, 0, 0, 0, 0], 0, null, 1]]));
  return p;
}

/**
 * The fighters a client knows, replaying what it was sent by the rules of src/net/net.js (an event framed under a
 * player's tid is dropped unless that tid came into view with '+' or the frame names its sender) and of BallFight's
 * 'bf' handler (a list adds, a fighter's on or off adds or drops them, a welcome clears them; joining and leaving keep them).
 */
function fighters(p) {
  const known = new Set(), out = new Set();
  for (const m of p.text) {
    if (m[0] === 'w') out.clear();
    else if (m[0] === '+') known.add(m[1]);
    else if (m[0] === '-') known.delete(m[1]);
    else if (Number.isInteger(m[0]) && m[1]?.[0] === 'e' && m[1][1] === 'bf') {
      if (m[0] !== 0 && !known.has(m[0]) && !Array.isArray(m[2])) continue;
      const d = m[1][2];
      if (Array.isArray(d.list)) for (const [id] of d.list) out.add(id);
      else if (d.from) d.on ? out.add(d.from) : out.delete(d.from);
    }
  }
  return [...out];
}

/** One throw and its hit from fc on tc at `now`; returns tc's pips after it. */
function throwAt(r, fc, tc, id, now) {
  r.fights.message(fc, 'shot', { id, o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, now);
  r.fights.message(fc, 'hit', { target: tc.id, shot: id, point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, now + 1);
  return tc.bf.hp ? tc.bf.hp.left : FIGHT.pips;
}

/** Ann and Bo in one region; `first` joins zone 0 while the other stands out of view, then the other walks in and joins. */
async function oneOnOne(room, order) {
  const a = await player(room, 'Ann', { x: zone.x, y: 80, z: zone.z }), b = await player(room, 'Bo', FAR);
  const [first, second] = order === 'ab' ? [a, b] : [b, a];
  await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
  const t0 = Date.now() - 30 * S;
  await runInDurableObject(region(room), (r) => {
    conn(r, first).pos = { x: zone.x, y: 80, z: zone.z };
    conn(r, second).pos = { ...FAR };
    r.review();
    expect(conn(r, second).view.has(conn(r, first).tid)).toBe(false);
    r.fights.message(conn(r, first), 'bf', { on: 1 }, t0);
  });
  await settle();
  await runInDurableObject(region(room), (r) => {
    conn(r, second).pos = { x: zone.x + 2, y: 80, z: zone.z };
    r.review();
    expect(conn(r, second).view.has(conn(r, first).tid)).toBe(true);
    r.fights.message(conn(r, second), 'bf', { on: 1 }, t0 + S);
  });
  await settle();
  return { a, b, first, second, live: t0 + S + ROUND.count * S };
}

describe('ball fight 1v1 roster', () => {
  for (const order of ['ab', 'ba']) {
    it('both fighters list each other and land hits both ways after the shield, and again after a respawn (' + order + ' join order)', async () => {
      const room = 'fightroster-' + order;
      const { a, b, live } = await oneOnOne(room, order);
      expect(fighters(a)).toEqual([b.id]);
      expect(fighters(b)).toEqual([a.id]);
      await runInDurableObject(region(room), (r) => {
        const ca = conn(r, a), cb = conn(r, b);
        r.fights.sync(0, live);
        expect(r.fights.rounds.get(0).ph).toBe('live');
        const free = live + ROUND.shield * S + 1;
        for (const o of [ca, cb]) o.bf.shield = 0;
        expect(throwAt(r, ca, cb, 'a1', free)).toBe(FIGHT.pips - 1);
        expect(throwAt(r, cb, ca, 'b1', free + 10)).toBe(FIGHT.pips - 1);
        for (let i = 2; i <= FIGHT.pips; i++) throwAt(r, ca, cb, 'a' + i, free + i * 400);
        expect(cb.bf.down).toBeGreaterThan(0);
      });
      await until(() => a.text.some((m) => m[1]?.[0] === 'e' && m[1][1] === 'spawn'));
      expect(fighters(a)).toEqual([b.id]);
      expect(fighters(b)).toEqual([a.id]);
      await runInDurableObject(region(room), (r) => {
        const ca = conn(r, a), cb = conn(r, b);
        const after = cb.bf.hold + 1, had = r.fights.pips(ca, after);
        expect(throwAt(r, cb, ca, 'b2', after)).toBe(had - 1);
        expect(throwAt(r, ca, cb, 'a9', after + 400)).toBe(FIGHT.pips - 1);
      });
      for (const p of [a, b]) p.ws.close();
    });
  }

  it('a fighter who leaves and rejoins in the same session, the opponent staying in, still lists the opponent', async () => {
    const room = 'fightroster-rejoin';
    const { a, b, second } = await oneOnOne(room, 'ab');
    await runInDurableObject(region(room), (r) => {
      const c = conn(r, second);
      r.fights.leave(c, c.bf, Date.now(), null);
      c.bf.lock = 0;
      r.fights.message(c, 'bf', { on: 1 }, Date.now());
      expect(c.bf.zone).toBe(0);
    });
    await settle();
    expect(fighters(a)).toEqual([b.id]);
    expect(fighters(b)).toEqual([a.id]);
    for (const p of [a, b]) p.ws.close();
  });
});
