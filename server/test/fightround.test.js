import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { Round } from '../fightround.js';
import { SESSION_COOKIE, RT, regionName } from '../../src/net/protocol.js';
import { ZONES, FIGHT, ROUND, startSpot } from '../../src/activities/ballfight/fightdata.js';

const S = 1000;
const T0 = 1_000_000;
const who = (name) => ({ id: 'id-' + name, name, code: name.toUpperCase(), account: 'acc-' + name });

/** A round with `names` in it, counted down and live at T0 + count. */
function live(names) {
  const r = new Round(0), ps = names.map(who);
  for (const p of ps) r.join(p, T0);
  expect(r.step(T0)).toBe('count');
  expect(r.step(T0 + ROUND.count * S)).toBe('live');
  return { r, ps, at: T0 + ROUND.count * S };
}

describe('ball fight rounds', () => {
  it('waits for a 2nd fighter, counts down, then starts with everyone at 0', () => {
    const r = new Round(0), [a, b] = [who('Ann'), who('Bo')];
    r.join(a, T0);
    expect(r.step(T0)).toBe('');
    expect(r.board(T0)).toMatchObject({ ph: 'open', left: 0 });
    r.join(b, T0 + S);
    expect(r.step(T0 + S)).toBe('count');
    expect(r.board(T0 + 2 * S)).toMatchObject({ ph: 'count', left: (ROUND.count - 1) * S });
    expect(r.ko(a, b, T0 + 2 * S)).toBe(false);
    expect(r.step(T0 + 5 * S)).toBe('');
    expect(r.step(T0 + S + ROUND.count * S)).toBe('live');
    expect(r.board(T0 + S + ROUND.count * S).board.map((x) => x[2])).toEqual([0, 0]);
    expect(r.wake()).toBe(T0 + S + (ROUND.count + ROUND.live) * S);
  });

  it('a countdown back to one fighter goes back to open', () => {
    const r = new Round(0), [a, b] = [who('Ann'), who('Bo')];
    r.join(a, T0);
    r.join(b, T0);
    r.step(T0);
    r.leave(b, T0 + S);
    expect(r.step(T0 + S)).toBe('open');
    expect(r.rows.size).toBe(1);
  });

  it('ends on the score cap, places by KOs and pays out the result', () => {
    const { r, ps: [a, b, c], at } = live(['Ann', 'Bo', 'Cy']);
    for (let i = 0; i < ROUND.first - 1; i++) expect(r.ko(a, i % 2 ? b : c, at + i)).toBe(false);
    r.ko(b, a, at + 50);
    expect(r.ko(a, b, at + 100)).toBe(true);
    expect(r.end('score', at + 100)).toBe('done');
    const res = r.result('room', 'stadium');
    expect(res).toMatchObject({ room: 'room', zone: 'stadium', started: at, ended: at + 100, reason: 'score' });
    expect(res.players.map((p) => [p.name, p.kos, p.place])).toEqual([['Ann', ROUND.first, 1], ['Bo', 1, 2], ['Cy', 0, 3]]);
    expect(res.players[0].victims).toEqual({ 'acc-Bo': 10, 'acc-Cy': 10 });
    expect(r.board(at + 100)).toMatchObject({ ph: 'done', why: 'score', left: ROUND.results * S });
  });

  it('ends on the clock, then counts down the next round with 2 or more still in', () => {
    const { r, ps: [a, b], at } = live(['Ann', 'Bo']);
    r.ko(a, b, at + S);
    expect(r.step(at + ROUND.live * S - 1)).toBe('');
    expect(r.step(at + ROUND.live * S)).toBe('done');
    expect(r.reason).toBe('time');
    expect(r.ko(a, b, at + ROUND.live * S + S)).toBe(false);
    expect(r.step(at + (ROUND.live + ROUND.results) * S)).toBe('count');
    expect(r.step(at + (ROUND.live + ROUND.results + ROUND.count) * S)).toBe('live');
    expect(r.n).toBe(2);
    expect(r.board(0).board.map((x) => x[2])).toEqual([0, 0]);
  });

  it('breaks ties on fewer downs, then on who reached the score first', () => {
    const { r, ps: [a, b, c, d], at } = live(['Ann', 'Bo', 'Cy', 'Di']);
    r.ko(a, d, at + 10);
    r.ko(b, d, at + 20);
    r.ko(c, d, at + 5);
    r.ko(d, a, at + 30);
    expect(r.ranked().map((x) => x.name)).toEqual(['Cy', 'Bo', 'Ann', 'Di']);
  });

  it('keeps a leaver greyed with the score frozen, picks it back up on rejoin, and places only those still in', () => {
    const { r, ps: [a, b, c], at } = live(['Ann', 'Bo', 'Cy']);
    r.ko(a, b, at + 1);
    r.ko(a, c, at + 2);
    r.leave(a, at + 10 * S);
    expect(r.board(at + 10 * S).board[0]).toEqual(['id-Ann', 'Ann', 2, 0, 0]);
    expect(r.ko(b, a, at + 11 * S)).toBe(false);
    r.join(a, at + 20 * S);
    expect(r.rows.get('acc-Ann')).toMatchObject({ kos: 2, ms: 10 * S, in: true });
    r.leave(c, at + 30 * S);
    r.end('time', at + 60 * S);
    const res = r.result('room', 'z');
    expect(res.players.map((p) => [p.name, p.place])).toEqual([['Ann', 1], ['Bo', 2], ['Cy', 0]]);
    expect(res.players[0].ms).toBe(50 * S);
  });

  it('pauses the clock down to one fighter, resumes on a join, and ends with no contest after the grace', () => {
    const { r, ps: [a, b], at } = live(['Ann', 'Bo']);
    r.leave(b, at + 60 * S);
    expect(r.step(at + 60 * S)).toBe('pause');
    expect(r.board(at + 70 * S)).toMatchObject({ ph: 'live', paused: 1, left: (ROUND.live - 60) * S, grace: (ROUND.grace - 10) * S });
    r.join(b, at + 80 * S);
    expect(r.step(at + 80 * S)).toBe('resume');
    expect(r.wake()).toBe(at + 80 * S + (ROUND.live - 60) * S);
    r.leave(b, at + 90 * S);
    r.step(at + 90 * S);
    expect(r.step(at + 90 * S + ROUND.grace * S - 1)).toBe('');
    expect(r.step(at + 90 * S + ROUND.grace * S)).toBe('done');
    expect(r.reason).toBe('empty');
    expect(r.step(at + 90 * S + (ROUND.grace + ROUND.results) * S)).toBe('open');
  });
});

const ORIGIN = 'https://ubcsim.test';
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
const rounds = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'bfr').map((m) => m[1][2]);

describe('ball fight rounds in the region', () => {
  it('tells the zone the round, scores a knockout while live, turns throws off for the results and posts the result, not the knockout, as news', async () => {
    const room = 'fightround';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 3));
    const t0 = Date.now();
    await runInDurableObject(region(room), (r) => {
      const all = [...r.conns.values()];
      for (const o of all) o.pos = { x: zone.x, y: 80, z: zone.z };
      all[0].view.add(all[1].tid);
      for (const o of all) r.fights.message(o, 'bf', { on: 1 }, t0);
    });
    await until(() => rounds(b).some((d) => d.ph === 'count'));
    expect(rounds(a).at(-1)).toMatchObject({ zone: 0, ph: 'count', v: 1 });
    const live = t0 + ROUND.count * S;
    await runInDurableObject(region(room), (r) => {
      const [ca, cb] = [...r.conns.values()];
      r.fights.sync(0, live);
      expect(cb.bf.shield).toBe(live + ROUND.shield * S);
      cb.bf.shield = 0;
      for (let i = 0; i < FIGHT.pips; i++) {
        r.fights.message(ca, 'shot', { id: 's' + i, o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + i * 300);
        r.fights.message(ca, 'hit', { target: cb.id, shot: 's' + i, point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + i * 300 + 1);
      }
    });
    await until(() => rounds(a).some((d) => d.ph === 'live' && d.board[0][2] === 1));
    expect(rounds(a).at(-1).board.map((x) => [x[0], x[2], x[3]])).toEqual([['id-Ann', 1, 0], ['id-Cy', 0, 0], ['id-Bo', 0, 1]]);
    await runInDurableObject(region(room), async (r) => {
      const [ca] = [...r.conns.values()];
      r.fights.sync(0, live + ROUND.live * S);
      expect(r.fights.rounds.get(0).ph).toBe('done');
      r.fights.message(ca, 'shot', { id: 'late', o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + ROUND.live * S + S);
      expect(ca.bf.shots.has('late')).toBe(false);
      await r.fights.settling;
    });
    await until(() => rounds(b).some((d) => d.ph === 'done'));
    expect(rounds(b).find((d) => d.ph === 'done')).toMatchObject({ why: 'time' });
    expect(rounds(b).find((d) => d.ph === 'done').board.map((x) => [x[0], x[2], x[3], x[4]])).toEqual([['id-Ann', 1, 0, 1], ['id-Cy', 0, 0, 2], ['id-Bo', 0, 1, 3]]);
    expect(await env.DB.prepare('SELECT reason, fighters FROM fight_rounds WHERE room = ?').bind(room).first()).toEqual({ reason: 'time', fighters: 3 });
    const news = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'feed').flatMap((m) => m[1][2]);
    expect(await until(() => news(c).find((it) => it.k === 'fightround'))).toMatchObject({ k: 'fightround', z: 0, kos: 1, n: 3 });
    expect(news(c).some((it) => it.k === 'ko')).toBe(false);
    for (const p of [a, b, c]) p.ws.close();
  });
  it('holds every fighter on their own start spot through the countdown, ignoring throws, hits and positions off it until the go', async () => {
    const room = 'fightspots';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 3));
    const t0 = Date.now();
    await runInDurableObject(region(room), (r) => {
      const all = [...r.conns.values()];
      for (const o of all) o.pos = { x: zone.x, y: 80, z: zone.z };
      all[0].view.add(all[1].tid);
      r.fights.message(all[0], 'bf', { on: 1 }, t0);
      r.fights.message(all[1], 'bf', { on: 1 }, t0);
    });
    const spot = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'bfpos').map((m) => m[1][2]);
    await until(() => spot(a).length && spot(b).length);
    await runInDurableObject(region(room), (r) => r.fights.message([...r.conns.values()][2], 'bf', { on: 1 }, t0 + S));
    await until(() => spot(c).length);
    expect([a, b, c].map((p) => spot(p)[0].at)).toEqual([0, 1, 2].map((i) => startSpot(zone, i)));
    expect(spot(a)[0]).toMatchObject({ zone: 0, v: 1 });
    await runInDurableObject(region(room), (r) => {
      const [ca, cb] = [...r.conns.values()];
      expect(r.fights.rounds.get(0).ph).toBe('count');
      const [x, , z] = startSpot(zone, 1);
      expect(cb.travel).toMatchObject({ x, z });
      expect(r.fights.pinned(cb, x + 1, z)).toBe(false);
      expect(r.fights.pinned(cb, x + ROUND.spot + 1, z)).toBe(true);
      r.fights.message(ca, 'shot', { id: 'early', o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, t0 + 2 * S);
      expect(ca.bf.shots.has('early')).toBe(false);
      ca.bf.shots.set('forged', { swing: false, at: t0 + 2 * S, pos: { ...ca.pos }, hit: new Set() });
      r.fights.message(ca, 'hit', { target: cb.id, shot: 'forged', point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, t0 + 2 * S + 1);
      expect(cb.bf.hp).toBe(null);
      const live = t0 + ROUND.count * S;
      r.fights.sync(0, live);
      expect(r.fights.rounds.get(0).ph).toBe('live');
      expect(cb.bf.spot).toBe(null);
      expect(r.fights.pinned(cb, x + ROUND.spot + 1, z)).toBe(false);
      r.fights.message(ca, 'shot', { id: 'go', o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + S);
      expect(ca.bf.shots.has('go')).toBe(true);
    });
    for (const p of [a, b, c]) p.ws.close();
  });

  it('brings a knocked-out fighter back FIGHT.respawn s later on the region\'s clock, then holds their throws and hits on them for FIGHT.shield s', async () => {
    const room = 'fightrespawn';
    const a = await player(room, 'Ann'), b = await player(room, 'Bo');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    const t0 = Date.now() - 20 * S;
    const down = t0 + ROUND.count * S + 2 * 300;
    await runInDurableObject(region(room), (r) => {
      const [ca, cb] = [...r.conns.values()];
      for (const o of [ca, cb]) o.pos = { x: zone.x, y: 80, z: zone.z };
      ca.view.add(cb.tid);
      cb.seenBy.add(ca.tid);
      for (const o of [ca, cb]) r.fights.message(o, 'bf', { on: 1 }, t0);
      const live = t0 + ROUND.count * S;
      r.fights.sync(0, live);
      cb.bf.shield = 0;
      for (let i = 0; i < FIGHT.pips; i++) {
        r.fights.message(ca, 'shot', { id: 's' + i, o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + i * 300);
        r.fights.message(ca, 'hit', { target: cb.id, shot: 's' + i, point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, live + i * 300 + 1);
      }
      expect(cb.bf.down).toBe(down + 1);
      r.fights.message(cb, 'spawn', {}, down + FIGHT.respawn * S - 100);
      expect(cb.bf.down).toBe(down + 1);
    });
    const spawned = (p) => p.text.filter((m) => m[1]?.[0] === 'e' && m[1][1] === 'spawn').map((m) => m[1][2]);
    expect(await until(() => spawned(a)[0])).toMatchObject({ from: 'id-Bo', ms: FIGHT.shield * S, v: 1 });
    await runInDurableObject(region(room), (r) => {
      const [ca, cb] = [...r.conns.values()];
      const f = cb.bf, back = f.hold - FIGHT.shield * S;
      expect(f.down).toBe(0);
      expect(f.shield).toBe(f.hold);
      expect(back - (down + 1)).toBeGreaterThanOrEqual(FIGHT.respawn * S);
      r.fights.message(cb, 'shot', { id: 'held', o: [zone.x, 81, zone.z], dir: [-1, 0, 0] }, f.hold - 1);
      expect(f.shots.has('held')).toBe(false);
      r.fights.message(ca, 'shot', { id: 'shielded', o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, f.hold - 2);
      r.fights.message(ca, 'hit', { target: cb.id, shot: 'shielded', point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, f.hold - 1);
      expect(f.hp).toBe(null);
      const after = f.hold + 1;
      r.fights.message(cb, 'shot', { id: 'free', o: [zone.x, 81, zone.z], dir: [-1, 0, 0] }, after);
      expect(f.shots.has('free')).toBe(true);
      r.fights.message(ca, 'shot', { id: 'lands', o: [zone.x, 81, zone.z], dir: [1, 0, 0] }, after + 300);
      r.fights.message(ca, 'hit', { target: cb.id, shot: 'lands', point: [zone.x, 81, zone.z], dir: [1, 0, 0] }, after + 301);
      expect(f.hp.left).toBe(FIGHT.pips - 1);
    });
    for (const p of [a, b]) p.ws.close();
  });
});
