import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, regionName } from '../../src/net/protocol.js';
import { ZONES, FIGHT } from '../../src/activities/ballfight/fightdata.js';

const ORIGIN = 'https://ubcsim.test';
const HOUR = 3600e3;
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const zone = ZONES[0];

async function player(room, name) {
  const c = client(ORIGIN);
  const r = await c.call('POST', '/api/session', { body: {} });
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + encodeURIComponent(room), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).webSocket;
  const p = { ws, id: r.data.account.id, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, zone.x, 80, zone.z, 0, 0, 0, 0], 0, null]]));
  return p;
}

describe('ball fight stats', () => {
  /** The clock sits mid-hour, so a run near the top of the hour never sees the hour turn under it. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: Math.floor(Date.now() / HOUR) * HOUR + HOUR / 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts joins, throws, hits and knockouts per zone and account, and writes them to D1 in one batch when the hour turns', async () => {
    const room = 'fightstats';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    const t0 = Date.now();
    await runInDurableObject(region(room), (r) => {
      const [ca, cb] = [...r.conns.values()];
      for (const c of [ca, cb]) c.pos = { x: zone.x, y: 80, z: zone.z };
      ca.view.add(cb.tid);
      r.fights.message(ca, 'bf', { on: 1 }, t0);
      r.fights.message(cb, 'bf', { on: 1 }, t0);
      const z = ZONES.indexOf(zone);
      r.fights.rounds.get(z).ends = t0;
      r.fights.sync(z, t0);
      cb.bf.shield = 0;
      r.fights.message(cb, 'shot', { id: 'sw', swing: 1 }, t0);
      for (let i = 0; i < FIGHT.pips; i++) {
        r.fights.message(ca, 'shot', { id: 's' + i, o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, t0 + i * 200);
        r.fights.message(ca, 'hit', { target: cb.id, shot: 's' + i, point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, t0 + i * 200 + 1);
      }
    });
    const held = await runInDurableObject(region(room), (r) => r.fights.stats);
    expect(held.zones[zone.id]).toMatchObject({ joins: 2, throws: FIGHT.pips, hits: FIGHT.pips, kos: 1, peak: 2 });
    expect(Object.keys(held.zones[zone.id].players)).toHaveLength(2);
    expect(held.people[a.id + '|' + zone.id]).toMatchObject({ joins: 1, throws: FIGHT.pips, hits: FIGHT.pips, kos: 1, downs: 0 });
    expect(await env.DB.prepare('SELECT count(*) n FROM fight_hours WHERE room = ?').bind(room).first('n')).toBe(0);

    await runInDurableObject(region(room), async (r) => {
      const ca = [...r.conns.values()].find((o) => o.account === a.id);
      r.fights.leave(ca, ca.bf, t0 + 5000, null);
      await r.fights.save();
      expect(await r.ctx.storage.get('fightStats')).toMatchObject({ hour: held.hour });
      await r.fights.hour(held.hour + HOUR);
    });
    const row = await env.DB.prepare('SELECT * FROM fight_hours WHERE room = ? AND hour = ? AND zone = ?').bind(room, held.hour, zone.id).first();
    expect(row).toMatchObject({ joins: 2, players: 2, throws: FIGHT.pips, swings: 1, hits: FIGHT.pips, kos: 1, peak: 2, longest: 5000 });
    const pa = await env.DB.prepare('SELECT * FROM fight_players WHERE account_id = ? AND zone = ?').bind(a.id, zone.id).first();
    expect(pa).toMatchObject({ joins: 1, throws: FIGHT.pips, swings: 0, hits: FIGHT.pips, kos: 1, downs: 0, ms: 5000 });
    const pb = await env.DB.prepare('SELECT * FROM fight_players WHERE account_id = ? AND zone = ?').bind(b.id, zone.id).first();
    expect(pb).toMatchObject({ joins: 1, swings: 1, kos: 0, downs: 1, ms: 0 });
    expect(await runInDurableObject(region(room), (r) => r.ctx.storage.get('fightStats'))).toBeUndefined();
    a.ws.close();
    b.ws.close();
  });

  it('keeps the hour when the room empties and writes it at the turn of the hour', async () => {
    const room = 'fightstats-idle';
    const a = await player(room, 'Cy');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.hello)));
    const hour = await runInDurableObject(region(room), (r) => {
      const c = [...r.conns.values()][0];
      c.pos = { x: zone.x, y: 80, z: zone.z };
      r.fights.message(c, 'bf', { on: 1 }, Date.now());
      return r.fights.stats.hour;
    });
    a.ws.close();
    await until(() => runInDurableObject(region(room), async (r) => !r.conns.size && (await r.ctx.storage.get('fightStats'))?.zones[zone.id].joins === 1));
    expect(await runInDurableObject(region(room), (r) => r.ctx.storage.getAlarm())).toBeLessThanOrEqual(hour + HOUR);
    expect(await env.DB.prepare('SELECT count(*) n FROM fight_hours WHERE room = ?').bind(room).first('n')).toBe(0);
    const p = await env.DB.prepare('SELECT ms FROM fight_players WHERE account_id = ?').bind(a.id).first();
    expect(p).toBeNull();
  });
});
