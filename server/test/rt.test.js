import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, MODES, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';
import { PAYOUTS } from '../../src/economy/actions.js';
import { ZONES } from '../../src/activities/ballfight/fightzones.js';
import { FIGHT, zoneAt } from '../../src/activities/ballfight/fightdata.js';
import { DRIVE } from '../../src/world/vehicledata.js';
import { GAIT } from '../../src/player/movedata.js';
import { PERK_TOP } from '../../src/player/outfitdata.js';
import { STANDING } from '../standing.js';
import { TOP, MOVE } from '../region.js';
import { BUS_STOPS } from '../../src/world/stopdata.js';
import { SAFE, HARD, OUT, RETURN, WALL } from '../../src/world/bounddata.js';
import { HELMED, charterPose, homeHull } from '../../src/world/charterdata.js';
import { announce, broadcast, recordEvent, casinoEvent, catchEvent, fabledEvent, forageEvent, roundEvent } from '../news.js';
import { regionName, NEWS, HOME_ROOM, unitRoom } from '../../src/net/protocol.js';
import { starting } from '../../src/activities/fishing/frenzy.js';
import { BY_ID as FISH, TIERS } from '../../src/activities/fishing/fishloot.js';
import { FRENZY_AT } from '../../src/activities/fishing/fishwater.js';
import { FUNGI, RARITY } from '../../src/activities/foraging/fungiloot.js';

const ORIGIN = 'https://ubcsim.test';
// Several cases wait out real region timers (a census delta every RT.census.every, a roster or feed batch, a fight
// round), 1.5 to 4 s on an idle machine, so the default 5 s case timeout and a 2 s poll fail on a busy CI runner. A
// case that passes never waits longer for these; only a failure takes longer to report.
vi.setConfig({ testTimeout: 30000 });
/** Polls fn every 10 ms until it is truthy, for at least ms; counts its own waits, so a faked Date can't stall it. */
const until = async (fn, ms = 8000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
/** A player's feed batches without frenzy or sky event lines, which the region alarm posts to every room whenever one starts. */
const feed = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'feed').map((m) => m[1][2].filter((it) => it.k !== 'frenzy' && it.k !== 'sky')).filter((b) => b.length);
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
/** Waits until the room's Region has taken every player's hello, so room news reaches them. */
const greeted = (room, ...ps) => until(() => runInDurableObject(region(room), (r) => ps.every((p) => [...r.conns.values()].some((o) => o.tid === p.tid && o.hello))));

/** A client's binary state message: at x, z (y 1), with the teleport counter and movement mode (MODES index). */
function stateMsg(x, z, tp = 0, mode = 1) {
  const a = [1234, x, 1, z, 0.5, mode, 3.2, tp];
  const buf = new ArrayBuffer(1 + stateBytes(a));
  const dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}

/**
 * Hands the room's Region a player's states with its clock set by hand, so a movement check never depends on how long
 * the test run took. steps: [{ t (ms on the region's clock), x, z, tp, mode }]. Returns, per step, whether the region
 * took the position (a refused state leaves the player where they were), and leaves the clock at the last step's time.
 */
const stepped = (room, p, steps) => runInDurableObject(region(room), (r) => {
  const c = [...r.conns.values()].find((o) => o.tid === p.tid);
  return steps.map(({ t, x, z = 0, tp = 0, mode = 1 }) => {
    r.clock = () => t;
    r.state(c, stateMsg(x, z, tp, mode));
    return c.pos.x === Math.fround(x) && c.pos.z === Math.fround(z);
  });
});
/** Sets the region's clock, then sends the announced travel a client sends before a jump and waits for the region to hold it. */
async function announceJump(room, p, t, x, z) {
  await runInDurableObject(region(room), (r) => { r.clock = () => t; });
  p.send(0, ['t', x, z]);
  await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].find((o) => o.tid === p.tid).travel?.x === x));
}
const flagsOf = (room, p) => runInDurableObject(region(room), (r) => Object.keys([...r.conns.values()].find((o) => o.tid === p.tid).flags));
/** Modes with a speed cap of their own, as [name, MODES index, m/s]. */
const CAPPED = MODES.map((name, i) => [name, i, TOP[name] ?? TOP.air]);
const SEND_MS = 1000 / 12;

/** Connects a player to the room; `of` (another player) makes it a second connection of that player's account. */
async function player(room, x, z, name, of) {
  const c = of?.c ?? client(ORIGIN);
  const account = of?.account ?? (await c.call('POST', '/api/session')).data.account.id;
  if (name && !of) expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, c, account, text: [], bin: [], tid: 0, x, z };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') e.data === 'pong' || p.text.push(JSON.parse(e.data));
    else e.data.arrayBuffer().then((b) => p.bin.push(b));
  });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (to, msg) => ws.send(JSON.stringify([to, msg]));
  p.move = (x2, z2, tp = 0, mode = 1) => ws.send(stateMsg(x2, z2, tp, mode));
  p.send(0, ['h', 'id-' + name + (of ? '-2' : ''), name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null, 1]);
  return p;
}

describe('realtime regions', () => {
  it('needs a session', async () => {
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=world', { headers: { Upgrade: 'websocket' } }), env);
    expect(res.status).toBe(401);
  });

  it('refuses other origins and bad rooms', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const h = { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token };
    expect((await worker.fetch(new Request(ORIGIN + RT.path + '?room=world', { headers: { ...h, Origin: 'https://evil.test' } }), env)).status).toBe(403);
    expect((await worker.fetch(new Request(ORIGIN + RT.path + '?room=../x', { headers: h }), env)).status).toBe(400);
  });

  it('lets only its own account into a unit realm room', async () => {
    const c = client(ORIGIN);
    const account = (await c.call('POST', '/api/session')).data.account.id;
    const h = { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token };
    const open = (room) => worker.fetch(new Request(ORIGIN + RT.path + '?room=' + encodeURIComponent(room), { headers: h }), env);
    const own = await open(unitRoom(account));
    expect(own.status).toBe(101);
    own.webSocket.accept();
    own.webSocket.close(1000);
    expect((await open(unitRoom('00000000-0000-4000-8000-000000000000'))).status).toBe(403);
    expect((await open(HOME_ROOM)).status).toBe(403);
  });

  it('round-trips a packed state through the binary codec', () => {
    const a = [99, 1.5, 2.25, -3.5, 1.2345, 4, 5.5, 7, [1, 2, 3, 4, 5], 2];
    const dv = new DataView(new ArrayBuffer(stateBytes(a)));
    writeState(dv, 0, a);
    expect(stateSizeAt(dv, 0)).toBe(stateBytes(a));
    expect(readState(dv, 0)).toEqual([99, 1.5, 2.25, -3.5, 1.2345, 4, 5.5, 7, [1, 2, 3, 4, 5], 2]);
  });

  it('carries the body tilt as an optional tail', () => {
    for (const [a, out] of [
      [[5, 0, 0, 0, 0, 2, 9, 1, null, 0, 0xc0ff], [5, 0, 0, 0, 0, 2, 9, 1, null, 0, 0xc0ff]],
      [[5, 0, 0, 0, 0, 2, 9, 1, [1, 2], 3, 513], [5, 0, 0, 0, 0, 2, 9, 1, [1, 2], 3, 513]],
      [[5, 0, 0, 0, 0, 2, 9, 1, null, 3], [5, 0, 0, 0, 0, 2, 9, 1, null, 3]],
    ]) {
      const dv = new DataView(new ArrayBuffer(stateBytes(a) + 4));
      expect(writeState(dv, 0, a)).toBe(stateBytes(a));
      expect(stateSizeAt(dv, 0)).toBe(stateBytes(a));
      expect(readState(dv, 0)).toEqual(out);
    }
  });

  it('marks a first voice use for whoever offers a voice link to a player in earshot, and not for the listener', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann'), b = await player(room, 20, 0, 'Bo'), far = await player(room, 2000, 0, 'Cy');
    await greeted(room, a, b, far);
    const voiced = async (p) => (await env.DB.prepare("SELECT count(*) n FROM milestones WHERE account_id = ? AND key = 'voice'").bind(p.account).first('n')) === 1;
    far.send(a.tid, ['v', { d: { type: 'offer', sdp: 'v=0' } }]);
    b.send(a.tid, ['v', { d: { type: 'offer', sdp: 'v=0' } }]);
    await until(() => a.text.find((m) => m[1]?.[0] === 'v'));
    a.send(b.tid, ['v', { d: { type: 'answer', sdp: 'v=0' } }]);
    a.send(b.tid, ['v', { c: { candidate: 'x' } }]);
    await until(() => b.text.filter((m) => m[1]?.[0] === 'v').length === 2);
    await until(() => voiced(b));
    expect([await voiced(a), await voiced(far)]).toEqual([false, false]);
    for (const p of [a, b, far]) p.ws.close(1000);
  });

  it('opens a play day with one visit on an in-play hello and credits the time in play when the socket closes', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    await greeted(room, a);
    const row = () => env.DB.prepare('SELECT visits, ms FROM play_days WHERE account_id = ?').bind(a.account).first();
    expect(await until(row)).toEqual({ visits: 1, ms: 0 });
    await new Promise((r) => setTimeout(r, 60));
    a.ws.close(1000);
    const done = await until(async () => { const r = await row(); return r.ms > 0 ? r : null; });
    expect(done.visits).toBe(1);
    expect(done.ms).toBeLessThan(60e3);
  });

  it('shows nearby players, relays their movement and scopes events', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 20, 0, 'Bo');
    const far = await player(room, 1000, 0, 'Far');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
    expect(a.text.find((m) => m[0] === '+' && m[1] === b.tid)[2][2]).toBe('Bo');
    expect(a.text.find((m) => m[0] === '+' && m[1] === b.tid)[4]).toMatch(/^[2-9A-Z]{7}$/);
    expect(far.text.some((m) => m[0] === '+')).toBe(false);
    await until(() => far.text.find((m) => m[0] === 'n' && m[1] === 3));

    b.move(21, 0);
    const bin = await until(() => a.bin[0]);
    const dv = new DataView(bin);
    expect(dv.getUint8(0)).toBe(1);
    expect(dv.getUint16(1, true)).toBe(b.tid);
    expect(readState(dv, 3).slice(1, 4)).toEqual([21, 1, 0]);
    expect(far.bin.length).toBe(0);

    b.send(0, ['e', 'emote', 'wave']);
    b.send(0, ['e', 'chat', 'hi all']);
    await until(() => a.text.find((m) => m[1]?.[1] === 'chat'));
    expect(a.text.find((m) => m[1]?.[1] === 'chat')).toEqual([b.tid, ['e', 'chat', 'hi all'], ['id-Bo', 'Bo', a.text.find((m) => m[0] === '+' && m[1] === b.tid)[4]]]);
    await until(() => a.text.find((m) => m[1]?.[1] === 'emote'));
    expect(far.text.some((m) => m[1]?.[1] === 'chat')).toBe(false);
    expect(far.text.some((m) => m[1]?.[1] === 'emote')).toBe(false);

    b.send(far.tid, ['v', { d: 'offer' }]);
    b.send(a.tid, ['v', { d: 'offer' }]);
    await until(() => a.text.find((m) => m[1]?.[0] === 'v'));
    expect(far.text.some((m) => m[1]?.[0] === 'v')).toBe(false);

    b.ws.close(1000);
    await until(() => a.text.find((m) => m[0] === '-' && m[1] === b.tid && m[2] === 1));
    for (const p of [a, far]) p.ws.close(1000);
  });

  it('announces joins to the whole region in batches, never leaves, and keeps reconnects quiet', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const roster = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'roster').map((m) => m[1][2]);
    const a = await player(room, 0, 0, 'Ann');
    await new Promise((r) => setTimeout(r, 2200));
    a.text.length = 0;
    const others = [await player(room, 1000, 0, 'Bo'), await player(room, 2000, 0, 'Cy'), await player(room, -1000, 0, 'Di')];
    const news = await until(() => roster(a)[0]);
    expect(news.leave).toBeUndefined();
    expect(news.join.n).toBe(3);
    expect(news.join.names.map((w) => w[0])).toEqual(['Bo', 'Cy', 'Di']);
    expect(news.join.names[0][1]).toMatch(/^[2-9A-Z]{7}$/);
    expect(roster(others[0])).toEqual([]);

    others[0].send(0, ['e', 'roster', { join: { n: 1, names: [['Fake', '']] } }]);
    await new Promise((r) => setTimeout(r, 300));
    expect(roster(a)).toHaveLength(1);

    const di = others[2];
    di.ws.close(1000);
    await new Promise((r) => setTimeout(r, 100));
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + di.c.jar.token } }), env);
    res.webSocket.accept();
    res.webSocket.send(JSON.stringify([0, ['h', 'id-Di', 'Di', { top: 'tee' }, [0, -1000, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
    others[1].ws.close(1000);
    await new Promise((r) => setTimeout(r, 2500));
    expect(roster(a)).toHaveLength(1);

    await new Promise((r) => setTimeout(r, 30500));
    expect(roster(a)).toHaveLength(1);
    for (const ws of [a.ws, others[0].ws, res.webSocket]) ws.close(1000);
  }, 45000);

  it('records play only from an in-play hello, and a return only after a break of STANDING.returnMs', async () => {
    const room = 'standing-' + Date.now();
    const playOf = (id) => env.DB.prepare('SELECT played_at p, returned_at r FROM accounts WHERE id = ?').bind(id).first();
    const c = client(ORIGIN), account = (await c.call('POST', '/api/session')).data.account.id;
    const enter = async (inPlay) => {
      const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
      res.webSocket.accept();
      res.webSocket.send(JSON.stringify([0, ['h', 'id-Ro', 'Ro', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null, inPlay ? 1 : 0]]));
      return res.webSocket;
    };
    // The region writes played_at after the hello or the close that caused it (ctx.waitUntil), so each step waits for
    // that write itself: a fixed sleep let a late one land on top of the value the next step had just set.
    const heard = () => until(() => runInDurableObject(region(room), (r) => r.conns.size === 1 && [...r.conns.values()][0].hello));
    const stamped = async (act) => {
      await env.DB.prepare('UPDATE accounts SET played_at = 1 WHERE id = ?').bind(account).run();
      await act();
      return until(async () => (await playOf(account)).p > 1);
    };
    const leave = (sock) => stamped(async () => {
      sock.close(1000);
      await until(() => runInDurableObject(region(room), (r) => r.conns.size === 0));
    });
    let ws = await enter(false);
    await heard();
    expect(await playOf(account)).toEqual({ p: null, r: null });
    ws.send(JSON.stringify([0, ['h', 'id-Ro', 'Ro', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
    await until(async () => (await playOf(account)).p);
    await env.DB.prepare('UPDATE accounts SET played_at = 1 WHERE id = ?').bind(account).run();
    await runInDurableObject(region(room), async (r) => { r.beatAt = 0; await r.alarm(); });
    expect((await playOf(account)).p).toBeGreaterThan(Date.now() - 60e3);
    await leave(ws);
    const recent = Date.now() - 1000;
    await env.DB.prepare('UPDATE accounts SET played_at = ? WHERE id = ?').bind(recent, account).run();
    ws = await enter(true);
    await until(async () => (await playOf(account)).p > recent);
    expect((await playOf(account)).r).toBe(null);
    await leave(ws);
    await env.DB.prepare('UPDATE accounts SET played_at = ? WHERE id = ?').bind(Date.now() - STANDING.returnMs - 1000, account).run();
    ws = await enter(true);
    await until(async () => (await playOf(account)).r);
    ws.close(1000);
  });

  it('announces Epic and better or shiny catches and casino wins the Worker settled, only in the room the account is in, within a rate limit', async () => {
    expect(catchEvent('x', { id: 'herring' })).toBe(null);
    expect(catchEvent('x', { id: 'coho' })).toBe(null);
    const told = new Set(Object.values(FISH).filter((f) => catchEvent('x', { id: f.id, amb: 1 })).map((f) => TIERS[f.tier]));
    expect([...told].sort()).toEqual(['Epic', 'Legendary']);
    const shinies = new Set(Object.values(FISH).filter((f) => catchEvent('x', { id: f.id, shiny: 1 })).map((f) => TIERS[f.tier]));
    expect([...shinies].sort()).toEqual(['Common', 'Epic', 'Legendary', 'Rare', 'Uncommon']);
    expect(catchEvent('x', { id: 'herring', shiny: 1 })).toEqual({ kind: 'fish', account: 'x', id: 'herring', shiny: true });
    expect(catchEvent('x', { id: 'coho', shiny: 1 })).toEqual({ kind: 'fish', account: 'x', id: 'coho', shiny: true });
    expect(catchEvent('x', { id: 'lingcod' })).toEqual({ kind: 'fish', account: 'x', id: 'lingcod', shiny: false });
    expect(catchEvent('x', { id: 'sturgeon' })).toEqual({ kind: 'fish', account: 'x', id: 'sturgeon', shiny: false });
    expect(catchEvent('x', { id: 'compass', shiny: 1 })).toBe(null);
    expect(catchEvent('x', { id: 'caddy', shiny: 1 })).toBe(null);
    expect(fabledEvent('x', { t: 'land' }, { id: 'caddy', zone: 'z', hk: 1 }, { ok: true, line: { id: 'caddy' } })).toEqual({ kind: 'fabled', account: 'x', id: 'caddy', zone: 'z', st: 'won' });
    expect(casinoEvent('x', 'dice', 2000)).toBe(null);
    expect(casinoEvent('x', 'slots', 9000)).toBe(null);
    expect(casinoEvent('x', 'bj', 2001)).toEqual({ kind: 'casino', account: 'x', game: 'Blackjack', net: 2001 });

    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 1000, 0, 'Bo');
    await until(() => b.text.find((m) => m[0] === 'n' && m[1] === 2));
    const acc = a.account;
    await announce(env, 'test-elsewhere', [{ kind: 'casino', account: acc, game: 'Roulette', net: 5000 }]);
    await announce(env, room, [
      { kind: 'fish', account: acc, id: 'herring' }, { kind: 'fish', account: acc, id: 'coho' }, { kind: 'fish', account: acc, id: 'herring', shiny: true },
      { kind: 'casino', account: acc, game: 'Dice', net: 1500 }, { kind: 'casino', account: acc, game: 'roulette', net: 9000 }, { kind: 'casino', name: 'Ann', game: 'Roulette', net: 2500 },
      { kind: 'casino', name: 'Nobody', game: 'Poker', net: 9000 }, { kind: 'ko', account: acc, who: 'Ann' },
    ]);
    const first = await until(() => feed(b)[0]);
    expect(first).toEqual([
      { k: 'fish', id: 'herring', shiny: true, name: 'Ann', code: expect.stringMatching(/^[2-9A-Z]{7}$/) },
      { k: 'win', game: 'Roulette', c: 2500, name: 'Ann', code: expect.any(String) },
    ]);
    expect(feed(a)).toEqual([first]);

    await announce(env, room, [{ kind: 'casino', account: acc, game: 'Blackjack', net: 3000 }]);
    await until(() => feed(b)[1]);
    await announce(env, room, [{ kind: 'casino', account: acc, game: 'Poker', net: 9000 }]);
    await new Promise((r) => setTimeout(r, 2500));
    expect(feed(b)).toHaveLength(2);
    expect(feed(b)[1]).toEqual([{ k: 'win', game: 'Blackjack', c: 3000, name: 'Ann', code: expect.any(String) }]);

    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('announces a Rare or better mushroom the Worker settled from a forage, and not a common one', async () => {
    expect(forageEvent('x', 'shaggy', 1.2)).toBe(null);
    expect(forageEvent('x', 'winecap', 1.2)).toBe(null);
    expect(forageEvent('x', 'gold', 1.2)).toBe(null);
    expect([...new Set(FUNGI.filter((f) => forageEvent('x', f.id, 1)).map((f) => TIERS[RARITY[f.tier]]))].sort()).toEqual(['Legendary', 'Rare']);
    expect(forageEvent('x', 'thunderbird', 4.25)).toEqual({ kind: 'forage', account: 'x', id: 'thunderbird', kg: 4.25 });

    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 1000, 0, 'Bo');
    await greeted(room, a, b);
    const forage = (n, id) => a.c.call('POST', '/api/econ', { body: { cid: 'woods', room, acts: [{ n, t: 'forage', id }] } });
    expect((await forage(1, 'shaggy')).data.results[0].ok).toBe(true);
    await new Promise((r) => setTimeout(r, 2600));
    const rare = (await forage(2, 'chanterelle')).data.results[0];
    expect(rare.ok).toBe(true);
    const finds = (p) => feed(p).flat().filter((it) => it.k === 'forage');
    await until(() => finds(b).length && finds(a).length);
    expect(finds(b)).toEqual([{ k: 'forage', id: 'chanterelle', kg: rare.kg, name: 'Ann', code: expect.stringMatching(/^[2-9A-Z]{7}$/) }]);
    expect(finds(a)).toEqual(finds(b));
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('sends a published newsletter to every room and an all-time record as its holder\'s line', async () => {
    const room = 'world';
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 1000, 0, 'Bo');
    await greeted(room, a, b);
    await broadcast(env, { kind: 'issue', n: 4 });
    await until(() => feed(b).flat().some((it) => it.k === 'issue'));
    expect(feed(b).flat().filter((it) => it.k === 'issue')).toEqual([{ k: 'issue', n: 4 }]);
    await announce(env, room, [recordEvent(a.account, 'rich', 1_234_500), recordEvent(a.account, 'fish', 0, 'herring')]);
    await until(() => feed(b).flat().some((it) => it.k === 'record'));
    expect(feed(b).flat().filter((it) => it.k === 'record')).toEqual([{ k: 'record', rec: 'rich', c: 1_234_500, name: 'Ann', code: expect.any(String) }]);
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('sends a paid ball fight win to every room, with a known zone only', async () => {
    const room = 'world';
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 1000, 0, 'Bo');
    await greeted(room, a, b);
    await broadcast(env, { kind: 'fightwin', account: 'x', name: 'Maya', code: 'MAYA1', zone: 'nowhere', kos: 20, n: 6 });
    await broadcast(env, { kind: 'fightwin', account: 'x', name: 'Maya', code: 'MAYA1', zone: 'stadium', kos: 20, n: 6 });
    await until(() => feed(b).flat().some((it) => it.k === 'fightwin'));
    expect(feed(b).flat().filter((it) => it.k === 'fightwin')).toEqual([{ k: 'fightwin', name: 'Maya', code: 'MAYA1', z: ZONES.findIndex((z) => z.id === 'stadium'), kos: 20, n: 6 }]);
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('announces a casino round lost by more than NEWS.minLoss, as a loss line under the same rate limit', async () => {
    expect(roundEvent('x', 'Roulette', -NEWS.minLoss)).toBe(null);
    expect(roundEvent('x', 'Roulette', -NEWS.minLoss - 1)).toEqual({ kind: 'loss', account: 'x', game: 'Roulette', net: -NEWS.minLoss - 1 });
    expect(roundEvent('x', 'Coin flip', -50000)).toEqual({ kind: 'loss', account: 'x', game: 'Coin flip', net: -50000 });
    expect(roundEvent('x', 'Slots', -50000)).toBe(null);
    expect(roundEvent('x', 'Poker', -500)).toBe(null);
    expect(roundEvent('x', 'Poker', NEWS.minWin + 1)).toEqual({ kind: 'casino', account: 'x', game: 'Poker', net: NEWS.minWin + 1 });

    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 1000, 0, 'Bo');
    await greeted(room, a, b);
    const acc = a.account;
    await announce(env, room, [
      { kind: 'loss', account: acc, game: 'Roulette', net: -NEWS.minLoss }, { kind: 'loss', account: acc, game: 'Dice', net: 50000 },
      { kind: 'loss', account: acc, game: 'Slots', net: -50000 }, { kind: 'loss', account: acc, game: 'Blackjack', net: -24000 },
      { kind: 'casino', account: acc, game: 'Roulette', net: 2500 },
    ]);
    const first = await until(() => feed(b)[0]);
    expect(first).toEqual([
      { k: 'loss', game: 'Blackjack', c: 24000, name: 'Ann', code: expect.stringMatching(/^[2-9A-Z]{7}$/) },
      { k: 'win', game: 'Roulette', c: 2500, name: 'Ann', code: expect.any(String) },
    ]);
    await announce(env, room, [{ kind: 'loss', account: acc, game: 'Coin flip', net: -30000 }]);
    await until(() => feed(b)[1]);
    await announce(env, room, [{ kind: 'loss', account: acc, game: 'Poker', net: -90000 }]);
    await new Promise((r) => setTimeout(r, 2500));
    expect(feed(b)).toHaveLength(2);
    expect(feed(b)[1]).toEqual([{ k: 'loss', game: 'Coin flip', c: 30000, name: 'Ann', code: expect.any(String) }]);
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('announces each frenzy once when it starts, from the region alarm', async () => {
    const f = starting(Date.now() + 60000, Date.now() + 3 * 3600000).find((x) => starting(x.start - 120000, x.start + 60000).length === 1);
    vi.useFakeTimers({ toFake: ['Date'], now: f.start - 30000 });
    try {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const frenzy = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'feed').flatMap((m) => m[1][2]).filter((it) => it.k === 'frenzy');
      const a = await player(room, 0, 0, 'Ann');
      const stub = region(room);
      await greeted(room, a);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(frenzy(a)).toEqual([]);
      vi.setSystemTime(f.start + 1000);
      await announce(env, room, [{ kind: 'frenzy', id: f.id, start: f.start + 1 }, { kind: 'frenzy', id: 'x', start: f.start }]);
      const b = await player(room, 1000, 0, 'Bo');
      await greeted(room, b);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await until(() => frenzy(a)[0])).toEqual({ k: 'frenzy', id: f.item.id, zone: f.zone });
      await until(() => frenzy(b)[0]);
      await runDurableObjectAlarm(stub);
      await new Promise((r) => setTimeout(r, 100));
      expect(frenzy(a)).toHaveLength(1);
      expect(frenzy(b)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lists everyone in the room for subscribers, with throttled deltas', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const list = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'everyone').map((m) => m[1][2]);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 20, 0, 'Bo');
    const c = await player(room, 1004, 0, 'Cy');
    await new Promise((r) => setTimeout(r, 100));
    a.send(0, ['e', 'everyone', 1]);
    const all = await until(() => list(a)[0]);
    expect(all.all).toBe(1);
    expect(all.add.map((r) => r[1]).sort()).toEqual(['Bo', 'Cy']);
    const cy = all.add.find((r) => r[1] === 'Cy');
    expect(cy[0]).toBe(c.tid);
    expect(cy[2]).toMatch(/^[2-9A-Z]{7}$/);
    expect(cy[3]).toEqual({ top: 'tee' });
    expect([cy[4], cy[5], cy[6]]).toEqual([1000, 0, 0]);
    expect(list(b)).toEqual([]);
    a.send(b.tid, ['q']);
    expect((await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid && m[3] === 0)))[4]).toBe(all.add.find((r) => r[1] === 'Bo')[2]);

    b.send(a.tid, ['e', 'everyone', { all: 1, add: [[9, 'Fake', '', null, 0, 0, 0]] }]);
    b.send(0, ['e', 'everyone', { add: [[9, 'Fake', '', null, 0, 0, 0]] }]);
    const d = await player(room, -3000, 0, 'Di');
    for (let i = 1; i <= 20; i++) c.move(1004 + i, 0);
    await new Promise((r) => setTimeout(r, RT.census.every + 600));
    expect(a.text.some((m) => m[0] === b.tid && m[1]?.[1] === 'everyone')).toBe(false);
    const deltas = list(a).slice(1);
    expect(deltas).toHaveLength(1);
    expect(deltas[0].add.map((r) => r[1])).toEqual(['Di']);
    expect(deltas[0].move).toEqual([[c.tid, 1020, 0, 0]]);
    expect(list(b).every((x) => !x.add?.some((r) => r[0] === b.tid))).toBe(true);

    d.ws.close(1000);
    await until(() => list(a).some((x) => x.gone?.includes(d.tid)), RT.census.every + 1000);

    a.send(0, ['e', 'everyone', 0]);
    const n = list(a).length;
    c.move(1060, 0);
    await new Promise((r) => setTimeout(r, RT.census.every + 600));
    expect(list(a)).toHaveLength(n);

    for (let i = 0; i < 6; i++) a.send(0, ['e', 'everyone', 1]);
    await new Promise((r) => setTimeout(r, 300));
    expect(list(a).filter((x) => x.all).length).toBeLessThanOrEqual(RT.census.asks + 1);
    for (const p of [a, b, c]) p.ws.close(1000);
  }, 20000);

  it('answers a throttled summary of the room: how many others and up to three names', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const sums = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'everyone' && m[1][2]?.sum).map((m) => m[1][2].sum);
    const a = await player(room, 0, 0, 'Ann');
    const others = [];
    for (const name of ['Bo', 'Cy', 'Di', 'Ed']) others.push(await player(room, 3000, 0, name));
    await new Promise((r) => setTimeout(r, 100));
    a.send(0, ['e', 'everyone', 2]);
    const [n, names] = await until(() => sums(a)[0]);
    expect(n).toBe(4);
    expect(names).toHaveLength(3);
    expect(names.every((x) => ['Bo', 'Cy', 'Di', 'Ed'].includes(x))).toBe(true);
    a.send(0, ['e', 'everyone', 2]);
    await new Promise((r) => setTimeout(r, 300));
    expect(sums(a)).toHaveLength(1);
    expect(a.text.some((m) => m[0] === 0 && m[1]?.[2]?.all)).toBe(false);
    for (const p of [a, ...others]) p.ws.close(1000);
  });

  it('never shows or lists an account\'s other connection to itself, and counts the player once', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const list = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'everyone').map((m) => m[1][2]);
    const a = await player(room, 0, 0, 'Ann');
    const twin = await player(room, 5, 0, 'Ann', a);
    const b = await player(room, 10, 0, 'Bo');
    expect(twin.account).toBe(a.account);
    await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid) && b.text.find((m) => m[0] === '+' && m[1] === twin.tid));
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid) && twin.text.find((m) => m[0] === '+' && m[1] === b.tid));
    await until(() => [a, twin, b].every((p) => p.text.findLast((m) => m[0] === 'n')?.[1] === 2));
    twin.send(0, ['a', 1]);
    twin.move(6, 0);
    a.send(0, ['e', 'everyone', 1]);
    twin.send(0, ['e', 'everyone', 2]);
    expect((await until(() => list(a)[0])).add.map((r) => r[0])).toEqual([b.tid]);
    expect((await until(() => list(twin)[0])).sum).toEqual([1, ['Bo']]);
    await until(() => b.bin.length);
    await new Promise((r) => setTimeout(r, RT.census.every + 400));
    expect(list(a).flatMap((d) => [...(d.add || []), ...(d.move || [])]).some((r) => r[0] === twin.tid)).toBe(false);
    for (const [p, o] of [[a, twin], [twin, a]]) expect(p.text.some((m) => (m[0] === '+' && m[1] === o.tid) || m[0] === o.tid)).toBe(false);
    expect(a.bin.length).toBe(0);
    expect((await runInDurableObject(region(room), (r) => r.where(a.account))).x).toBe(6);
    twin.ws.close(1000);
    await until(() => b.text.find((m) => m[0] === '-' && m[1] === twin.tid && m[2] === 1));
    expect(a.text.some((m) => m[0] === '-' && m[1] === twin.tid)).toBe(false);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('drops a connection that went silent without a close, and keeps one that still pings', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const ghost = await player(room, 10, 0, 'Bo');
    const idle = await player(room, 20, 0, 'Cy');
    const closed = [];
    ghost.ws.addEventListener('close', (e) => closed.push(e.code));
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === ghost.tid) && a.text.find((m) => m[0] === '+' && m[1] === idle.tid));
    const tids = () => runInDurableObject(region(room), (r) => [...r.conns.keys()]);
    await runInDurableObject(region(room), async (r) => { await r.alarm(); });
    expect(await tids()).toEqual([a.tid, ghost.tid, idle.tid]);
    idle.ws.send('ping');
    await until(() => runInDurableObject(region(room), (r, ctx) => ctx.getWebSocketAutoResponseTimestamp(r.conns.get(idle.tid).ws)));
    await runInDurableObject(region(room), async (r) => {
      for (const tid of [ghost.tid, idle.tid]) r.conns.get(tid).heard = Date.now() - RT.silent - 1000;
      await r.alarm();
    });
    expect(await tids()).toEqual([a.tid, idle.tid]);
    await until(() => a.text.find((m) => m[0] === '-' && m[1] === ghost.tid && m[2] === 1));
    await until(() => closed.length);
    expect(closed).toEqual([RT.silentClose]);
    await until(() => a.text.findLast((m) => m[0] === 'n')?.[1] === 2);
    expect(a.text.some((m) => m[0] === 0 && m[1]?.[1] === 'roster' && m[1][2].leave)).toBe(false);
    for (const p of [a, idle]) p.ws.close(1000);
  });

  it('drops players from view when they walk away', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    b.move(RT.viewLeave + 50, 0);
    await until(() => a.text.find((m) => m[0] === '-' && m[1] === b.tid && m[2] === 0));
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('relays a boat driven at its top speed without flagging it', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    const seen = () => a.bin.flatMap((buf) => {
      const dv = new DataView(buf), out = [];
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) out.push(readState(dv, o + 2)[1]);
      return out;
    });
    const drive = 7, top = Math.max(DRIVE.motorboat.top, DRIVE.rowboat.top);
    b.move(10, 0, 0, drive);
    await until(() => seen().includes(10));
    let x = 10, at = Date.now();
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 200));
      x = Math.round(x + (top * (Date.now() - at)) / 1000);
      at = Date.now();
      b.move(x, 0, 0, drive);
    }
    await until(() => seen().includes(x));
    const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(b.account).all();
    expect(r.results).toEqual([]);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('relays a swimmer diving under the sea at its depth, down and back up, without flagging it', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    const seen = () => a.bin.flatMap((buf) => {
      const dv = new DataView(buf), out = [];
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) {
        const s = readState(dv, o + 2);
        if (MODES[s[5]] === 'swim') out.push([s[1], s[2]]);
      }
      return out;
    });
    const swim = MODES.indexOf('swim'), at = (x, y) => {
      const st = [1234, x, y, 0, 0.5, swim, 2.5, 0], buf = new ArrayBuffer(1 + stateBytes(st)), dv = new DataView(buf);
      dv.setUint8(0, 1);
      writeState(dv, 1, st);
      b.ws.send(buf);
    };
    const DIVE = { line: -2.2, sink: 2.2, rise: 2.6 }, line = DIVE.line, path = [];
    for (let i = 0; i <= 8; i++) path.push([10 + i * 0.4, line - (DIVE.sink * i) / 4]);
    for (let i = 1; i <= 8; i++) path.push([13.2 + i * 0.4, line - 2 * DIVE.sink + (DIVE.rise * i) / 4]);
    for (const [x, y] of path) {
      at(x, y);
      await new Promise((r) => setTimeout(r, 250));
    }
    const [lastX, lastY] = path.at(-1);
    await until(() => seen().some(([x]) => x === Math.fround(lastX)));
    const got = seen(), deepest = Math.min(...got.map(([, y]) => y));
    expect(deepest).toBeCloseTo(Math.fround(line - 2 * DIVE.sink), 4);
    expect(got.at(-1)[1]).toBeCloseTo(Math.fround(lastY), 4);
    const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(b.account).all();
    expect(r.results).toEqual([]);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('relays a fun-mode sprint in the fastest outfit without flagging it', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    const seen = () => a.bin.flatMap((buf) => {
      const dv = new DataView(buf), out = [];
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) out.push(readState(dv, o + 2)[1]);
      return out;
    });
    const top = GAIT.fun.sprint * PERK_TOP;
    b.move(10, 0);
    await until(() => seen().includes(10));
    let x = 10, at = Date.now();
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 200));
      x = Math.round(x + (top * (Date.now() - at)) / 1000);
      at = Date.now();
      b.move(x, 0);
    }
    await until(() => seen().includes(x));
    const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(b.account).all();
    expect(r.results).toEqual([]);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('refuses movement faster than the mode allows and teleports the counter does not cover', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    const seen = () => a.bin.flatMap((buf) => {
      const dv = new DataView(buf), out = [];
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) out.push(readState(dv, o + 2)[1]);
      return out;
    });
    const t0 = Date.now();
    /** One state at ms on the region's clock, then a wait for the relay of a state the region took. */
    const step = async (ms, x, tp, took) => {
      expect(await stepped(room, b, [{ t: t0 + ms, x, tp }])).toEqual([took]);
      if (took) await until(() => seen().includes(x));
    };
    await step(0, 10, 0, true);
    await step(100, 50, 0, true);
    await step(200, 90, 0, false);
    await step(300, 130, 0, false);
    await step(400, 51, 0, true);
    expect(seen()).not.toContain(90);
    expect(seen()).not.toContain(130);

    await step(500, -120, 0, false);
    await step(600, 120, 1, true);
    await step(700, -121, 2, true);
    await step(800, 122, 3, true);
    await step(900, -123, 4, false);
    await announceJump(room, b, t0 + 1000, -124, 0);
    await step(1100, -125, 5, true);
    expect(seen()).not.toContain(-120);
    expect(seen()).not.toContain(-123);
    const kinds = await until(async () => {
      const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(b.account).all();
      return r.results.length >= 3 && r.results.map((x) => x.kind);
    });
    expect(kinds.sort()).toEqual(['rt_jumps', 'rt_speed', 'rt_teleport']);
    for (const p of [a, b]) p.ws.close(1000);
  });

  describe('movement budget', () => {
    const solo = async (x = 0, z = 0) => {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const p = await player(room, x, z, 'Bo');
      await greeted(room, p);
      const t0 = Date.now();
      expect(await stepped(room, p, [{ t: t0, x: x + 0.5, z }])).toEqual([true]);
      return { room, p, t0 };
    };
    /** Steps along +x from x0: speed m/s for secs seconds, one state every `every` ms, starting `every` after t0. */
    const run = (t0, x0, speed, secs, { every = SEND_MS, mode = 1, tp = 0 } = {}) => {
      const out = [];
      for (let ms = every; ms <= secs * 1000 + 1e-6; ms += every) out.push({ t: t0 + ms, x: x0 + (speed * ms) / 1000, mode, tp });
      return out;
    };
    const anomalies = async (p) => (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all()).results.map((r) => r.kind);

    it.each(CAPPED)('holds a sustained run in %s mode to its cap, and flags it', async (name, mode, top) => {
      const { room, p, t0 } = await solo();
      const secs = 6, steps = run(t0, 0.5, top * 2.5, secs, { mode });
      const took = await stepped(room, p, steps);
      const far = Math.max(...steps.filter((s, i) => took[i]).map((s) => s.x));
      expect(far).toBeLessThanOrEqual(0.5 + top * MOVE.slack * (secs + MOVE.span + MOVE.grace) + 0.01);
      expect(took.filter((ok) => !ok).length).toBeGreaterThan(20);
      expect(await flagsOf(room, p)).toEqual(['speed', 'teleport']);
      expect((await until(async () => (await anomalies(p)).length >= 2 && anomalies(p))).sort()).toEqual(['rt_speed', 'rt_teleport']);
      p.ws.close(1000);
    });

    it.each(CAPPED)('takes every state of a run at the %s cap, at 12 Hz with jitter and at a throttled phone\'s 2 Hz and 1 Hz', async (name, mode, top) => {
      for (const every of [SEND_MS, 500, 1000]) {
        const { room, p, t0 } = await solo();
        const steps = run(t0, 0.5, top, 30, { every, mode });
        if (every === SEND_MS) steps.forEach((s, i) => { s.t += [0, 60, -40, 75, 20, -70][i % 6]; });
        expect(await stepped(room, p, steps)).not.toContain(false);
        expect(await flagsOf(room, p)).toEqual([]);
        p.ws.close(1000);
      }
    });

    it('takes the burst that follows a network stall or a frame hitch of 1 to 2 s', async () => {
      for (const [mode, top] of [[1, TOP.walk], [4, TOP.ride], [7, TOP.drive]]) {
        for (const stall of [1000, 1500, 2000]) {
          const { room, p, t0 } = await solo();
          const before = run(t0, 0.5, top, 3, { mode }), at = before.at(-1);
          const queued = run(at.t, at.x, top, stall / 1000, { mode }).map((s) => ({ ...s, t: at.t + stall }));
          const after = run(at.t + stall, queued.at(-1).x, top, 3, { mode }), end = after.at(-1);
          const hitch = { t: end.t + stall, x: end.x + (top * stall) / 1000, mode };
          const steps = [...before, ...queued, ...after, hitch, ...run(hitch.t, hitch.x, top, 3, { mode })];
          expect(await stepped(room, p, steps)).not.toContain(false);
          expect(await flagsOf(room, p)).toEqual([]);
          p.ws.close(1000);
        }
      }
    });

    it('takes a reconnect\'s first state wherever it is', async () => {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const p = await player(room, 0, 0, 'Bo');
      await greeted(room, p);
      const t0 = Date.now();
      expect(await stepped(room, p, [{ t: t0, x: 900, z: -700 }, ...run(t0, 900, TOP.walk, 2).map((s) => ({ ...s, z: -700 }))])).not.toContain(false);
      expect(await flagsOf(room, p)).toEqual([]);
      p.ws.close(1000);
    });

    it('takes a Home recall, a bus ride, doors and race resets, each announced the way the client announces a jump', async () => {
      const { room, p, t0 } = await solo();
      const top = TOP.walk;
      let t = t0, x = 0.5, z = 0, tp = 0;
      /** A sprint at the cap for 2 s from where the player stands: a jump must leave the budget whole. */
      const sprint = async () => {
        const steps = run(t, x, top, 2, { tp }).map((s) => ({ ...s, z }));
        expect(await stepped(room, p, steps)).not.toContain(false);
        ({ t, x } = steps.at(-1));
      };
      /** The client's jump: announce it, then send the state there, with the teleport counter moved when it is over 15 m. */
      const jump = async (x2, z2, wait = 100) => {
        if (Math.hypot(x2 - x, z2 - z) > 15) tp++;
        await announceJump(room, p, t, x2, z2);
        t += wait;
        expect(await stepped(room, p, [{ t, x: x2, z: z2, tp }])).toEqual([true]);
        [x, z] = [x2, z2];
      };
      await sprint();
      await jump(1400, -900);
      await sprint();
      t += 9000;
      const [, ax, az] = BUS_STOPS[0], [, bx, bz] = BUS_STOPS.at(-1);
      await jump(ax, az);
      t += 9000;
      await jump(bx, bz, 4000);
      await sprint();
      const hop = (await runInDurableObject(region(room), (r) => r.fixes(p.account)))[0].hops.at(-1);
      expect(hop).toMatchObject({ fx: Math.fround(ax), fz: Math.fround(az), x: Math.fround(bx), z: Math.fround(bz) });
      t += 9000;
      await jump(x + 9, z + 8);
      await sprint();
      await jump(x - 300, z + 250);
      await sprint();
      t += 9000;
      for (let i = 0; i < 4; i++) {
        await sprint();
        await jump(x - 80, z);
      }
      await sprint();
      expect(await flagsOf(room, p)).toEqual([]);
      expect(await anomalies(p)).toEqual([]);
      p.ws.close(1000);
    });
  });

  describe('map bounds', () => {
    const solo = async (x, z) => {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const p = await player(room, x, z, 'Bo');
      await greeted(room, p);
      const t0 = Date.now();
      expect(await stepped(room, p, [{ t: t0, x: x + 0.5, z }])).toEqual([true]);
      return { room, p, t0 };
    };
    const anomalies = async (p) => (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all()).results.map((r) => r.kind);
    const said = (p, kind) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === kind).map((m) => m[1][2]);
    /** Asks the region to send the player back, at region time t, and waits for its answer (1 granted, 0 refused). */
    const ask = async (room, p, t) => {
      const n = said(p, 'back').length;
      await runInDurableObject(region(room), (r) => { r.clock = () => t; });
      p.send(0, ['e', 'back']);
      return (await until(() => said(p, 'back').length > n && said(p, 'back')))[n];
    };
    const left = (room, p) => runInDurableObject(region(room), (r) => {
      const c = [...r.conns.values()].find((o) => o.tid === p.tid);
      return { jumps: Math.floor(c.jumps.left), trips: Math.floor(c.trips.left) };
    });

    it('drops a state past the hard wall and sends back the position it holds, flagging nothing', async () => {
      const x = SAFE[2] - 20, { room, p, t0 } = await solo(x, 0);
      const past = HARD[2] + WALL.slack + 40;
      expect(await stepped(room, p, [{ t: t0 + 100, x: past, tp: 1 }, { t: t0 + 200, x: past + 1, tp: 1 }])).toEqual([false, false]);
      const back = await until(() => said(p, 'wall').length && said(p, 'wall'));
      expect(back).toEqual([[Math.fround(x + 0.5), 1, 0]]);
      expect(await stepped(room, p, [{ t: t0 + 200 + WALL.every, x: past, tp: 1 }])).toEqual([false]);
      await until(() => said(p, 'wall').length === 2);
      expect(await stepped(room, p, [{ t: t0 + 300 + WALL.every, x: x + 1 }])).toEqual([true]);
      expect(await flagsOf(room, p)).toEqual([]);
      expect(await anomalies(p)).toEqual([]);
      p.ws.close(1000);
    });

    it('grants the fountain return only after OUT.count s outside SAFE, without spending the travel or jump budget', async () => {
      const x0 = SAFE[2] - 10, { room, p, t0 } = await solo(x0, 0);
      expect(await ask(room, p, t0 + 50)).toBe(0);
      const walk = Array.from({ length: 36 }, (_, i) => ({ t: t0 + 100 + i * 100, x: x0 + 0.5 + (i + 1) * 0.7 }));
      expect(await stepped(room, p, walk)).not.toContain(false);
      const outAt = walk.find((s) => s.x > SAFE[2]).t;
      let t = walk.at(-1).t, tp = 0;
      const x = walk.at(-1).x;
      for (let i = 0; i < 3; i++) {
        t += 100;
        expect(await stepped(room, p, [{ t, x, z: i % 2 ? 0 : 200, tp: ++tp }])).toEqual([true]);
      }
      t += 100;
      expect(await stepped(room, p, [{ t, x: RETURN.x, z: RETURN.z, tp: tp + 1 }])).toEqual([false]);
      expect(t - outAt).toBeLessThan((OUT.count - OUT.grace) * 1000);
      expect(await ask(room, p, t)).toBe(0);
      t = outAt + (OUT.count - OUT.grace) * 1000;
      const before = await left(room, p);
      expect(await ask(room, p, t)).toBe(1);
      t += 150;
      expect(await stepped(room, p, [{ t, x: RETURN.x + 4, z: RETURN.z - 3, tp: ++tp }])).toEqual([true]);
      expect(await left(room, p)).toEqual(before);
      t += 150;
      expect(await stepped(room, p, [{ t, x: x, z: 0, tp: ++tp }])).toEqual([false]);
      expect(await ask(room, p, t + 100)).toBe(0);
      expect(await flagsOf(room, p)).toEqual(['jumps']);
      p.ws.close(1000);
    });

    it('refuses a granted return that lands anywhere but the fountain', async () => {
      const x0 = SAFE[2] - 2, { room, p, t0 } = await solo(x0, 0);
      const walk = Array.from({ length: 10 }, (_, i) => ({ t: t0 + 100 + i * 100, x: x0 + 0.5 + (i + 1) * 0.7 }));
      expect(await stepped(room, p, walk)).not.toContain(false);
      let t = walk.find((s) => s.x > SAFE[2]).t + OUT.count * 1000, tp = 0;
      for (let i = 0; i < 3; i++) expect(await stepped(room, p, [{ t: (t += 100), x: walk.at(-1).x, z: i % 2 ? 0 : 200, tp: ++tp }])).toEqual([true]);
      expect(await ask(room, p, t)).toBe(1);
      expect(await stepped(room, p, [{ t: t + 100, x: RETURN.x + RETURN.r + 40, z: RETURN.z, tp: ++tp }])).toEqual([false]);
      p.ws.close(1000);
    });

    it('sends a charter home at once when the region sends its holder back to the fountain', async () => {
      const b = charterPose(0, Date.now() / 1000), { room, p } = await solo(b.x - 0.5, b.z);
      p.send(0, ['e', 'helm', [0, 1]]);
      await until(() => said(p, 'hull').some((h) => h[1] === HELMED && h[9] === p.tid));
      const n = said(p, 'hull').length;
      const held = await runInDurableObject(region(room), (r) => {
        const c = [...r.conns.values()].find((o) => o.tid === p.tid), t = r.clock() + 10;
        r.clock = () => t;
        c.pos = { x: SAFE[0] - 50, y: 1, z: c.pos.z };
        c.out = t - OUT.count * 1000;
        r.back(c);
        return r.hulls.recs[0];
      });
      expect(held).toBe(null);
      expect(await until(() => said(p, 'hull')[n])).toEqual(homeHull(0));
      expect(await until(() => said(p, 'back').length && said(p, 'back'))).toEqual([1]);
      expect(await anomalies(p)).toEqual([]);
      p.ws.close(1000);
    });
  });

  describe('seasonal ball fight', () => {
    const SPANISH = ZONES.find((z) => z.id === 'spanish');
    const ev = (p, type) => p.text.filter((m) => m[1]?.[0] === 'e' && m[1][1] === type).map((m) => m[1][2]);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Two players 30 m apart in the Spanish Trail zone, in view of each other, with fights switched on in their room. */
    async function pair(names = ['Ann', 'Bo']) {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const a = await player(room, SPANISH.x, SPANISH.z, names[0]);
      await runInDurableObject(region(room), (r) => { r.fightsOpen = true; });
      const b = await player(room, SPANISH.x + 30, SPANISH.z, names[1]);
      await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
      await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
      return { room, a, b };
    }
    const join = async (p, on = 1) => {
      const n = ev(p, 'bf').filter((d) => !d.from && !d.list).length;
      p.send(0, ['e', 'bf', { on }]);
      return until(() => ev(p, 'bf').filter((d) => !d.from && !d.list)[n]);
    };
    const throwAt = (p, id) => p.send(0, ['e', 'shot', { id, o: [SPANISH.x, 1.5, SPANISH.z], dir: [1, 0, 0] }]);
    const volley = async (p, n) => {
      for (let i = 1; i <= n; i++) {
        throwAt(p, 'ann:' + i);
        await wait(FIGHT.cadence * 1000 + 20);
      }
    };
    const hit = (p, target, shot) => p.send(0, ['e', 'hit', { target, shot, point: [SPANISH.x + 30, 1.2, SPANISH.z], dir: [1, 0, 0] }]);
    /** Ends the zone's countdown now (throws and hits count only once the round is live) and drops the round-start shields. */
    const go = (room) => runInDurableObject(region(room), (r) => {
      const z = ZONES.indexOf(SPANISH), round = r.fights.rounds.get(z);
      round.ends = Date.now();
      r.fights.sync(z, Date.now());
      expect(round.ph).toBe('live');
      for (const o of r.conns.values()) if (o.bf) o.bf.shield = 0;
    });

    it('relays nothing while fights are switched off', async () => {
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const a = await player(room, SPANISH.x, SPANISH.z, 'Ann');
      await runInDurableObject(region(room), (r) => { r.fightsOpen = false; });
      const b = await player(room, SPANISH.x + 30, SPANISH.z, 'Bo');
      await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
      a.send(0, ['e', 'bf', { on: 1 }]);
      throwAt(a, 'ann:1');
      a.send(0, ['e', 'hit', { target: 'id-Bo', shot: 'ann:1' }]);
      b.send(a.tid, ['e', 'paid', { c: 200, v: 1 }]);
      await wait(300);
      const combat = (p) => p.text.filter((m) => m[1]?.[0] === 'e' && RT.combat.includes(m[1][1]));
      expect(combat(a)).toEqual([]);
      expect(combat(b)).toEqual([]);
      for (const p of [a, b]) p.ws.close(1000);
    });

    it('joins only inside a zone, and never hits a player who has not joined', async () => {
      const { room, a, b } = await pair();
      const far = await player(room, 0, 0, 'Far');
      expect(await join(far)).toMatchObject({ on: 0, why: 'zone', v: 1 });
      expect(await join(a)).toMatchObject({ on: 1, zone: ZONES.indexOf(SPANISH), v: 1 });
      expect(await until(() => ev(b, 'bf').find((d) => d.from === 'id-Ann'))).toMatchObject({ on: 1, zone: ZONES.indexOf(SPANISH) });
      throwAt(a, 'ann:1');
      await until(() => ev(b, 'shot').length);
      expect(ev(b, 'shot')[0]).toMatchObject({ id: 'ann:1', from: 'id-Ann', dir: [1, 0, 0], v: 1 });
      await wait(400);
      hit(a, 'id-Bo', 'ann:1');
      await wait(200);
      expect(ev(b, 'hit')).toEqual([]);
      expect(ev(a, 'hit')).toEqual([]);

      b.send(0, ['e', 'shot', { id: 'bo:1', o: [0, 1, 0], dir: [1, 0, 0] }]);
      await wait(200);
      expect(ev(a, 'shot')).toEqual([]);
      const late = await player(room, SPANISH.x - 20, SPANISH.z, 'Late');
      expect(await until(() => ev(late, 'bf').find((d) => d.list))).toMatchObject({ list: [['id-Ann', ZONES.indexOf(SPANISH), 3]] });
      for (const p of [a, b, far, late]) p.ws.close(1000);
    });

    it('refuses a fight, a hit and a call at a removed zone a stale client still shows (the Nest rooftops)', async () => {
      const NEST = { x: -430, z: -730 };
      expect(zoneAt(NEST.x, NEST.z)).toBe(-1);
      const room = 'test-' + crypto.randomUUID().slice(0, 8);
      const a = await player(room, NEST.x, NEST.z, 'Ann');
      await runInDurableObject(region(room), (r) => { r.fightsOpen = true; });
      const b = await player(room, NEST.x + 30, NEST.z, 'Bo');
      await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
      expect(await join(a)).toMatchObject({ on: 0, zone: -1, why: 'zone', v: 1 });
      expect(await join(b)).toMatchObject({ on: 0, zone: -1, why: 'zone', v: 1 });
      a.send(0, ['e', 'bfcall', {}]);
      expect(await until(() => ev(a, 'bfcall')[0])).toEqual({ why: 'zone', v: 1 });
      a.send(0, ['e', 'shot', { id: 'ann:1', o: [NEST.x, 1.5, NEST.z], dir: [1, 0, 0] }]);
      await wait(300);
      a.send(0, ['e', 'hit', { target: 'id-Bo', shot: 'ann:1', point: [NEST.x + 30, 1.2, NEST.z], dir: [1, 0, 0] }]);
      await wait(200);
      for (const p of [a, b]) expect(ev(p, 'shot').concat(ev(p, 'hit'), ev(p, 'out'), ev(p, 'bfr'))).toEqual([]);
      await runInDurableObject(region(room), (r) => {
        expect(r.fights.rounds.size).toBe(0);
        for (const o of r.conns.values()) expect(o.bf?.zone ?? -1).toBe(-1);
      });
      for (const p of [a, b]) p.ws.close(1000);
    });

    it('counts five charges, three pips to a knockout, and respawns at the farthest point behind a shield', async () => {
      const { room, a, b } = await pair();
      await join(a);
      await join(b);
      await go(room);
      await volley(a, 6);
      await until(() => ev(b, 'shot').length >= 5);
      expect(ev(b, 'shot').map((d) => d.id)).toEqual(['ann:1', 'ann:2', 'ann:3', 'ann:4', 'ann:5']);
      hit(a, 'id-Bo', 'ann:1');
      hit(a, 'id-Bo', 'ann:1');
      hit(a, 'id-Bo', 'ann:6');
      a.send(0, ['e', 'hit', { target: 'id-Bo', shot: 'ann:2', point: [0, 0, 0] }]);
      await until(() => ev(b, 'hit').length >= 2);
      await wait(150);
      expect(ev(b, 'hit').map((d) => [d.shot, d.pips])).toEqual([['ann:1', 2], ['ann:2', 1]]);
      expect(await join(b, 0)).toMatchObject({ on: 1, why: 'lock' });
      hit(a, 'id-Bo', 'ann:3');
      const out = await until(() => ev(b, 'out').find((d) => d.at));
      const spawn = SPANISH.spawns.reduce((best, s) => ((s[0] - SPANISH.x) ** 2 + (s[2] - SPANISH.z) ** 2 > (best[0] - SPANISH.x) ** 2 + (best[2] - SPANISH.z) ** 2 ? s : best));
      expect(out).toMatchObject({ from: 'id-Bo', by: 'id-Ann', at: spawn, v: 1 });
      expect(await until(() => ev(a, 'out')[0])).toMatchObject({ from: 'id-Bo', by: 'id-Ann' });
      expect(ev(a, 'out')[0].at).toBeUndefined();

      b.send(0, ['e', 'spawn', {}]);
      expect(await until(() => ev(a, 'spawn')[0])).toMatchObject({ from: 'id-Bo', ms: FIGHT.shield * 1000, v: 1 });
      await wait(FIGHT.reload * 1000);
      throwAt(a, 'ann:7');
      await until(() => ev(b, 'shot').length >= 6);
      await wait(200);
      hit(a, 'id-Bo', 'ann:7');
      expect(await until(() => ev(b, 'hit')[3])).toMatchObject({ shot: 'ann:7', pips: 2 });
      const econ = (await b.c.call('GET', '/api/save')).data.data?.sections.wallet?.keys.wallet.cents ?? 0;
      expect(econ).toBe(0);
      expect(ev(a, 'paid')).toEqual([]);
      for (const p of [a, b]) p.ws.close(1000);
    }, 30000);

    it('tells the thrower of its own hit as from the region, which a client takes, and the target of its knockout once, with its respawn point', async () => {
      const { room, a, b } = await pair();
      await join(a);
      await join(b);
      await go(room);
      const tagged = (p, type) => p.text.filter((m) => m[1]?.[0] === 'e' && m[1][1] === type).map((m) => [m[0], m[1][2]]);
      await volley(a, 3);
      await until(() => ev(b, 'shot').length >= 3);
      hit(a, 'id-Bo', 'ann:1');
      expect(await until(() => tagged(a, 'hit')[0])).toMatchObject([0, { from: 'id-Ann', target: 'id-Bo', pips: 2, v: 1 }]);
      expect(await until(() => tagged(b, 'hit')[0])).toMatchObject([a.tid, { from: 'id-Ann', target: 'id-Bo', pips: 2 }]);
      hit(a, 'id-Bo', 'ann:2');
      hit(a, 'id-Bo', 'ann:3');
      await until(() => ev(b, 'out').length);
      await wait(150);
      expect(tagged(b, 'out')).toEqual([[0, expect.objectContaining({ from: 'id-Bo', by: 'id-Ann', at: expect.any(Array) })]]);
      expect(tagged(a, 'out')).toEqual([[b.tid, expect.not.objectContaining({ at: expect.anything() })]]);
      for (const p of [a, b]) p.ws.close(1000);
    });

    it('takes a knocked-out fighter\'s respawn jump and a round\'s start spot without an announcement from the client', async () => {
      const { room, a, b } = await pair();
      await join(a);
      await join(b);
      const spot = await until(() => ev(b, 'bfpos')[0]);
      expect(Math.hypot(spot.at[0] - SPANISH.x - 30, spot.at[2] - SPANISH.z)).toBeGreaterThan(TOP.walk * MOVE.slack * (MOVE.span + MOVE.grace));
      let t = Date.now() + 50;
      expect(await stepped(room, b, [{ t, x: SPANISH.x + 30.5, z: SPANISH.z }, { t: (t += 100), x: spot.at[0], z: spot.at[2], tp: 1 }])).toEqual([false, true]);
      await go(room);
      await volley(a, 3);
      await until(() => ev(b, 'shot').length >= 3);
      await wait((Math.hypot(spot.at[0] - SPANISH.x, spot.at[2] - SPANISH.z) / FIGHT.speed) * 1000 + 100);
      for (let i = 1; i <= 3; i++) hit(a, 'id-Bo', 'ann:' + i);
      const out = await until(() => ev(b, 'out').find((d) => d.at));
      expect(Math.hypot(out.at[0] - spot.at[0], out.at[2] - spot.at[2])).toBeGreaterThan(TOP.walk * MOVE.slack * (MOVE.span + MOVE.grace));
      b.send(0, ['e', 'spawn', {}]);
      await until(() => ev(a, 'spawn')[0]);
      t = Date.now() + 50;
      const steps = [{ t, x: out.at[0], z: out.at[2], tp: 2 }];
      for (let i = 1; i <= 24; i++) steps.push({ t: t + i * SEND_MS, x: out.at[0] + (TOP.walk * i * SEND_MS) / 1000, z: out.at[2], tp: 2 });
      expect(await stepped(room, b, steps)).not.toContain(false);
      expect(await flagsOf(room, b)).toEqual([]);
      for (const p of [a, b]) p.ws.close(1000);
    }, 30000);

    it('posts no knockout to room news (the round result is the news line)', async () => {
      const { room, a, b } = await pair();
      await join(a);
      await join(b);
      await go(room);
      await volley(a, 3);
      await until(() => ev(b, 'shot').length >= 3);
      for (let i = 1; i <= 3; i++) hit(a, 'id-Bo', 'ann:' + i);
      await until(() => ev(b, 'out').length);
      await wait(2500);
      for (const p of [a, b]) expect(feed(p).flat().filter((it) => it.k === 'ko')).toEqual([]);
      for (const p of [a, b]) p.ws.close(1000);
    });

    it('swings only at arm\'s length', async () => {
      const { room, a, b } = await pair();
      await join(a);
      await join(b);
      await go(room);
      a.send(0, ['e', 'shot', { id: 'ann:s1', swing: 1 }]);
      await until(() => ev(b, 'shot').length);
      expect(ev(b, 'shot')[0]).toEqual({ id: 'ann:s1', from: 'id-Ann', swing: 1, v: 1 });
      hit(a, 'id-Bo', 'ann:s1');
      await wait(200);
      expect(ev(b, 'hit')).toEqual([]);
      b.move(SPANISH.x + 2, SPANISH.z);
      await wait(150);
      await wait(300);
      a.send(0, ['e', 'shot', { id: 'ann:s2', swing: 1 }]);
      await until(() => ev(b, 'shot').length === 2);
      hit(a, 'id-Bo', 'ann:s2');
      expect(await until(() => ev(b, 'hit')[0])).toMatchObject({ shot: 'ann:s2', pips: 2, swing: 1 });
      for (const p of [a, b]) p.ws.close(1000);
    });

    it('removes a fighter who stays out of the zone, then holds the rejoin for the cooldown', async () => {
      const { a, b } = await pair();
      await join(b);
      b.move(SPANISH.x + SPANISH.r + 20, SPANISH.z, 1);
      await wait(1500);
      b.move(SPANISH.x + 30, SPANISH.z, 2);
      await wait(3500);
      expect(ev(b, 'bf').filter((d) => d.why === 'out')).toEqual([]);
      b.move(SPANISH.x + SPANISH.r + 20, SPANISH.z, 3);
      const out = await until(() => ev(b, 'bf').find((d) => d.why === 'out'));
      expect(out).toMatchObject({ on: 0 });
      expect(out.wait).toBeGreaterThan(4000);
      expect(await until(() => ev(a, 'bf').find((d) => d.from === 'id-Bo' && d.on === 0))).toBeTruthy();
      b.send(0, ['t', SPANISH.x + 30, SPANISH.z]);
      b.move(SPANISH.x + 30, SPANISH.z, 4);
      await wait(200);
      expect(await join(b)).toMatchObject({ on: 0, why: 'cooldown' });
      for (const p of [a, b]) p.ws.close(1000);
    }, 30000);

    it('keeps a fighter in an interior within the zone in the fight, hitting and being hit (FIGHT.interiorsInBounds)', async () => {
      expect(FIGHT.interiorsInBounds).toBe(true);
      const { room, a, b } = await pair();
      b.send(0, ['e', 'bf', { inside: 1 }]);
      expect(await join(b)).toMatchObject({ on: 1, zone: ZONES.indexOf(SPANISH) });
      await join(a);
      await go(room);
      a.send(0, ['e', 'bf', { inside: 1 }]);
      throwAt(a, 'ann:1');
      await until(() => ev(b, 'shot').length);
      await wait(400);
      hit(a, 'id-Bo', 'ann:1');
      expect(await until(() => ev(b, 'hit')[0])).toMatchObject({ shot: 'ann:1', from: 'id-Ann', pips: 2 });
      b.send(0, ['e', 'shot', { id: 'bo:1', o: [SPANISH.x + 30, 1.5, SPANISH.z], dir: [-1, 0, 0] }]);
      await until(() => ev(a, 'shot').length);
      await wait(400);
      b.send(0, ['e', 'hit', { target: 'id-Ann', shot: 'bo:1', point: [SPANISH.x, 1.2, SPANISH.z], dir: [-1, 0, 0] }]);
      expect(await until(() => ev(a, 'hit').find((d) => d.shot === 'bo:1'))).toMatchObject({ from: 'id-Bo', target: 'id-Ann', pips: 2 });
      await wait(FIGHT.outside * 1000 + 800);
      expect([...ev(a, 'bf'), ...ev(b, 'bf')].filter((d) => d.why === 'out')).toEqual([]);
      for (const p of [a, b]) p.ws.close(1000);
    }, 30000);

    it('counts an interior as outside the zone with FIGHT.interiorsInBounds off', async () => {
      FIGHT.interiorsInBounds = false;
      try {
        const { a, b } = await pair();
        b.send(0, ['e', 'bf', { inside: 1 }]);
        expect(await join(b)).toMatchObject({ on: 0, why: 'zone' });
        b.send(0, ['e', 'bf', { inside: 0 }]);
        await join(a);
        a.send(0, ['e', 'bf', { inside: 1 }]);
        expect(await until(() => ev(a, 'bf').find((d) => d.why === 'out'), FIGHT.outside * 1000 + 2000)).toMatchObject({ on: 0 });
        for (const p of [a, b]) p.ws.close(1000);
      } finally {
        FIGHT.interiorsInBounds = true;
      }
    }, 30000);
  });

  it('serves STUN-only ICE servers without TURN secrets', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const r = await c.call('GET', '/api/rt/ice');
    expect(r.status).toBe(200);
    expect(r.data.turn).toBe(false);
    expect(r.data.iceServers[0].urls[0]).toMatch(/^stun:/);
  });
});

describe('casts from a boat', () => {
  const room = 'boatfish';
  const [x, z] = FRENZY_AT.tower[1];
  const econ = (p, acts) => p.c.call('POST', '/api/econ', { body: { cid: 'boat', room, acts: acts.map((a, i) => ({ n: Date.now() + i, ...a })) } });
  const placed = (p) => until(() => env.REGION.get(env.REGION.idFromName(regionName(room))).where(p.account).then((w) => w?.mode === 'drive' && w));

  it('takes a cast from the boat the region placed the player in, and refuses one forged far off', async () => {
    const p = await player(room, x, z, 'Skipper');
    p.move(x, z, 0, 7);
    await placed(p);
    const far = FRENZY_AT.tower[5];
    const forged = await econ(p, [{ t: 'cast', zone: 'tower', boat: 1, d: 10, p: far, at: [far[0] - 10, far[1]] }, { t: 'cast', zone: 'tower', d: 10, p: far, at: [far[0] - 10, far[1]] }]);
    expect(forged.data.results.map((r) => r.err)).toEqual(['bad_spot', 'bad_spot']);
    const ok = (await econ(p, [{ t: 'cast', zone: 'tower', boat: 1, d: 10, p: [x, z], at: [x - 10, z] }])).data.results[0];
    expect(ok.ok).toBe(true);
    expect(ok.line.zone).toBe('tower');
    p.ws.close(1000);
  });

  it('refuses a boat cast on land, in the wrong zone, or with no position from the region', async () => {
    const p = await player(room, x, z, 'Deckhand');
    p.move(x, z, 0, 7);
    await placed(p);
    const [r1, r2] = (await econ(p, [{ t: 'cast', zone: 'tower', boat: 1, d: 10, p: [0, 0], at: [-10, 0] }, { t: 'cast', zone: 'spanish', boat: 1, d: 10, p: [x, z], at: [x - 10, z] }])).data.results;
    expect(r1.err).toBe('bad_spot');
    expect(r2.err).toBe('bad_spot');
    p.ws.close(1000);
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const off = await c.call('POST', '/api/econ', { body: { cid: 'boat', acts: [{ n: 1, t: 'cast', zone: 'tower', boat: 1, d: 10, p: [x, z], at: [x - 10, z] }] } });
    expect(off.data.results[0].err).toBe('no_fix');
  });
});
