import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, MODES, writeState, stateBytes, regionName } from '../../src/net/protocol.js';
import { MOVE } from '../region.js';
import { BACK, CRAFT_TOP } from '../crafts.js';
import { HARD } from '../../src/world/bounddata.js';
import { CRAFTS, SHAPE, FLIGHT, HOME, SETTLE, CABIN, SKY, PARKED, FLOWN, SETTLING, homePose, craftPose, toWorld } from '../../src/world/craftdata.js';

// The region's craft records (server/crafts.js): who sits where in the floatplane and the helicopter, where a flown
// craft may go, what happens when its pilot goes, and what a player joining later is told. Sockets carry the claims and
// the news; flown runs go to the Region with its clock set by hand, like hull.test.js.

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const inRegion = (room, fn) => runInDurableObject(region(room), fn);
const conn = (r, p) => [...r.conns.values()].find((o) => o.tid === p.tid);
const newRoom = () => 'craft-' + crypto.randomUUID().slice(0, 8);
const WALK = 1, SIT = MODES.indexOf('sit');
const PLANE = 0, HELI = 1;

function stateMsg(x, y, z, mode = WALK, drive = null) {
  const a = [1234, x, y, z, 0.5, mode, 3.2, 0, ...(drive ? [drive] : [])], buf = new ArrayBuffer(1 + stateBytes(a)), dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}
const cabinMsg = (x, y, z, i, seat) => stateMsg(x, y, z, SIT, [i, CABIN, seat, 0, 0, 0]);

/** Where door d of craft i stands at home (y 0: the region checks it across only while the craft is home). */
function door(i, d = 0) {
  const D = SHAPE[CRAFTS[i].kind].doors[d], [x, , z] = toWorld({ ...homePose(i), y: 0 }, D.lx, D.ly, D.lz);
  return { x, z };
}

/** A player in room whose region has placed them at (x, y, z): a new account, or `again`'s on a new socket (a reload). */
async function player(room, x, z, name, again = null, y = 0) {
  const c = again?.c || client(ORIGIN);
  const account = again?.account || (await c.call('POST', '/api/session')).data.account.id;
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, c, account, text: [], tid: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  /** The craft records and crews this socket was sent for craft i, oldest first. */
  p.recs = (i) => p.text.filter((m) => m[0] === 0 && m[1][1] === 'craft' && m[1][2][0] === i).map((m) => m[1][2]);
  p.crews = (i) => p.text.filter((m) => m[0] === 0 && m[1][1] === 'crew' && m[1][2][0] === i).map((m) => m[1][2].slice(1));
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, y, z, 0, 0, 0, 0], 0, null, 1]]));
  ws.send(stateMsg(x, y, z));
  await until(() => inRegion(room, (r) => !!conn(r, p)?.mv && !!conn(r, p).hello));
  return p;
}

/** Takes (or with on = 0 leaves) seat k of craft i over p's socket and waits for the region's answer: the crew. */
async function seat(p, i, k, on = 1) {
  const n = p.crews(i).length;
  p.send(['e', 'seat', [i, k, on]]);
  return until(() => p.crews(i)[n]);
}

/**
 * Flies craft i from p's connection with the region's clock set by hand: n reports ms apart from t0, the craft moving
 * `step` m along its heading and `rise` m up each time and saying it does v m/s, its pilot's cabin state at seat 0.
 * Returns { took, stood, rec, t }.
 */
const fly = (room, p, { i, t0, n, ms = 100, step, v, rise = 0, g = -1.1, seat: k = 0, also = [] }) => inRegion(room, (r) => {
  const c = conn(r, p), took = [], stood = [], S = SHAPE[CRAFTS[i].kind].seats[k];
  let t = t0;
  for (let j = 0; j < n; j++) {
    t += ms;
    r.clock = () => t;
    const h = r.crafts.rec(i), a = h[5], fx = Math.sin(a), fz = Math.cos(a), x = h[2] + fx * step, y = h[3] + rise, z = h[4] + fz * step;
    r.crafts.message(c, 'craft', [i, x, y, z, a, 0, 0, fx * v, (rise * 1000) / ms, fz * v, 0, g], t);
    took.push(r.crafts.rec(i)[12] === t && r.crafts.rec(i)[2] === x);
    const [sx, sy, sz] = toWorld({ x: r.crafts.rec(i)[2], y: r.crafts.rec(i)[3], z: r.crafts.rec(i)[4], a, pitch: 0, roll: 0 }, S.lx, S.ly, S.lz);
    r.state(c, cabinMsg(sx, sy, sz, i, k));
    stood.push(c.pos.x === Math.fround(sx) && c.pos.z === Math.fround(sz));
    for (const [o, ok] of also) {
      const Q = SHAPE[CRAFTS[i].kind].seats[ok], [qx, qy, qz] = toWorld({ x, y, z, a, pitch: 0, roll: 0 }, Q.lx, Q.ly, Q.lz), oc = conn(r, o);
      r.state(oc, cabinMsg(qx, qy, qz, i, ok));
    }
  }
  return { took, stood, rec: [...r.crafts.rec(i)], t };
});
const setClock = (room, t) => inRegion(room, (r) => { r.clock = () => t; r.crafts.sweep(t); return r.crafts.recs.map((h) => h && [...h]); });
const anomalies = async (p) => (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all()).results.map((r) => r.kind).sort();

describe('craft records', () => {
  it('refuses every craft event while the craft are closed', async () => {
    const room = newRoom(), d = door(PLANE);
    const a = await player(room, d.x, d.z, 'Closed');
    await inRegion(room, (r) => { r.crafts.open = false; });
    a.send(['e', 'seat', [PLANE, 0, 1]]);
    a.send(['e', 'craft', [PLANE, d.x, 0, d.z, 0, 0, 0, 0, 0, 0, 0, 0]]);
    await wait(150);
    const got = await inRegion(room, (r) => {
      const c = conn(r, a), before = { ...c.pos };
      r.state(c, cabinMsg(d.x + 1, 0, d.z, PLANE, 0));
      return { seats: r.crafts.seats.map((s) => [...s]), recs: r.crafts.recs.slice(), moved: c.pos.x !== before.x };
    });
    expect(got.seats.flat().every((t) => t === 0)).toBe(true);
    expect(got.recs).toEqual([null, null]);
    expect(got.moved).toBe(false);
    expect(a.text.filter((m) => m[0] === 0 && ['craft', 'crew', 'crafts', 'cabin'].includes(m[1][1]))).toEqual([]);
    a.ws.close(1000);
  });

  it('gives a seat to one claimer only, within reach of its door, and one seat per player', async () => {
    const room = newRoom(), d = door(PLANE), e = door(PLANE, 1);
    const a = await player(room, d.x, d.z, 'Ana'), b = await player(room, d.x + 0.5, d.z, 'Ben'), far = await player(room, d.x + 60, d.z, 'Far');
    a.send(['e', 'seat', [PLANE, 0, 1]]);
    b.send(['e', 'seat', [PLANE, 0, 1]]);
    const [ca, cb] = await Promise.all([until(() => a.crews(PLANE).length && a.crews(PLANE).at(-1)), until(() => b.crews(PLANE).find((x) => x[0]))]);
    expect(cb[0]).toBe(ca[0]);
    const pilot = ca[0] === a.tid ? a : b, other = pilot === a ? b : a;
    const held = await inRegion(room, (r) => r.crafts.seats[PLANE].slice());
    expect(held.filter(Boolean)).toEqual([pilot.tid]);
    const rec = await until(() => other.recs(PLANE).find((x) => x[1] === FLOWN));
    expect(rec[13]).toBe(pilot.tid);
    expect((await seat(far, PLANE, 2)).includes(far.tid)).toBe(false);
    expect((await seat(other, PLANE, 2))[2]).toBe(other.tid);
    expect((await seat(other, HELI, 1)).includes(other.tid)).toBe(false);
    expect((await seat(other, PLANE, 4))).toEqual([pilot.tid, 0, 0, 0, other.tid, 0]);
    const c = await player(room, e.x, e.z, 'Cal');
    expect((await seat(c, PLANE, 1))[1]).toBe(c.tid);
    expect((await seat(c, PLANE, 0))[0]).toBe(pilot.tid);
    expect(await inRegion(room, (r) => r.crafts.seats[PLANE].slice())).toEqual([pilot.tid, c.tid, 0, 0, other.tid, 0]);
    for (const p of [a, b, far, c]) p.ws.close(1000);
  });

  it('boards an empty craft from either door into the controls, and two boarding at once into the controls and a free seat', async () => {
    for (const i of [PLANE, HELI]) {
      const S = SHAPE[CRAFTS[i].kind], side = S.doors.findIndex((d) => !d.seats.includes(0)), near = S.doors[side].seats[0];
      const room = newRoom(), e = door(i, side);
      const a = await player(room, e.x, e.z, 'Ana'), b = await player(room, e.x + 0.4, e.z, 'Ben'), far = await player(room, e.x + 60, e.z, 'Far');
      expect((await seat(far, i, near, 2)).includes(far.tid)).toBe(false);
      a.send(['e', 'seat', [i, near, 2]]);
      b.send(['e', 'seat', [i, near, 2]]);
      await until(() => a.crews(i).some((c) => c.includes(a.tid)) && b.crews(i).some((c) => c.includes(b.tid)));
      const row = await inRegion(room, (r) => r.crafts.seats[i].slice()), first = row[0] === a.tid ? a : b, second = first === a ? b : a;
      expect(row[0]).toBe(first.tid);
      expect(row[near]).toBe(second.tid);
      expect((await until(() => second.recs(i).find((x) => x[1] === FLOWN)))[13]).toBe(first.tid);
      const c = await player(room, e.x - 0.3, e.z, 'Cal');
      const got = await seat(c, i, near, 2);
      expect(got[0]).toBe(first.tid);
      expect(got.indexOf(c.tid)).toBeGreaterThan(0);
      expect(got.filter((t) => t === c.tid)).toHaveLength(1);
      expect(await seat(first, i, near, 2)).toEqual(got);
      for (const p of [a, b, far, c]) p.ws.close(1000);
    }
  });

  it('rate-limits seat claims per connection', async () => {
    const room = newRoom(), d = door(PLANE);
    const a = await player(room, d.x, d.z, 'Spam');
    for (let k = 0; k < 10; k++) a.send(['e', 'seat', [PLANE, 2 + (k % 2) * 2, k % 3 ? 1 : 0]]);
    await wait(200);
    expect(a.crews(PLANE).length).toBeLessThanOrEqual(4);
    a.ws.close(1000);
  });

  it('flies a craft at its top speed, carries a seated passenger, and refuses speed, teleports and spoofed seats', async () => {
    const room = newRoom(), d = door(PLANE), t0 = Date.now();
    const pilot = await player(room, d.x, d.z, 'Pilot'), pax = await player(room, d.x + 0.4, d.z, 'Pax'), shore = await player(room, d.x + 300, d.z, 'Shore');
    expect((await seat(pilot, PLANE, 0))[0]).toBe(pilot.tid);
    expect((await seat(pax, PLANE, 2))[2]).toBe(pax.tid);
    const top = FLIGHT[0].top;
    const run = await fly(room, pilot, { i: PLANE, t0, n: 40, step: top / 10, v: top, rise: 0.5, also: [[pax, 2]] });
    expect(run.took.every(Boolean)).toBe(true);
    expect(run.stood.every(Boolean)).toBe(true);
    expect(run.rec[1]).toBe(FLOWN);
    const where = await inRegion(room, (r) => ({ pax: { ...conn(r, pax).pos }, cabin: conn(r, pax).cabin }));
    expect(where.cabin).toMatchObject({ i: PLANE, k: 2 });
    expect(Math.hypot(where.pax.x - run.rec[2], where.pax.z - run.rec[4])).toBeLessThan(3);
    expect(CRAFT_TOP * MOVE.slack).toBeGreaterThan(top * HOME.slack);
    const seen = await until(() => shore.recs(PLANE).find((x) => x[12] === run.t));
    expect(seen).toEqual(run.rec);
    expect(pilot.recs(PLANE).filter((x) => x[12] > run.t - 3000 && x[12] !== run.rec[12] && x[1] === FLOWN && x[12] > t0)).toEqual([]);
    const fast = await fly(room, pilot, { i: PLANE, t0: run.t, n: 1, step: 2, v: top * HOME.slack * 1.1 });
    expect(fast.took).toEqual([false]);
    const jump = await fly(room, pilot, { i: PLANE, t0: run.t + 100, n: 1, step: 400, v: top });
    expect(jump.took).toEqual([false]);
    const climb = await fly(room, pilot, { i: PLANE, t0: run.t + 200, n: 1, step: 2, v: 20, rise: 3 });
    expect(climb.took).toEqual([false]);
    expect(climb.rec).toEqual(run.rec);
    const spoof = await inRegion(room, (r) => {
      const c = conn(r, shore), before = { ...c.pos };
      r.clock = () => run.t + 300;
      r.state(c, cabinMsg(run.rec[2], run.rec[3], run.rec[4], PLANE, 0));
      const s1 = c.pos.x === before.x;
      const pc = conn(r, pax), pb = { ...pc.pos };
      r.state(pc, cabinMsg(pb.x + 40, pb.y, pb.z, PLANE, 2));
      return [s1, pc.pos.x === pb.x];
    });
    expect(spoof).toEqual([true, true]);
    const echo = await until(() => pilot.recs(PLANE).find((x) => x[12] === run.t));
    expect(echo).toEqual(run.rec);
    await until(async () => (await anomalies(pilot)).includes('rt_craft_speed') && (await anomalies(pilot)).includes('rt_craft_teleport'));
    await until(async () => (await anomalies(shore)).includes('rt_craft_seat'));
    expect(await anomalies(pax)).toEqual([]);
    for (const p of [pilot, pax, shore]) p.ws.close(1000);
  });

  it('settles a craft whose pilot disconnects, parks it on its ground, and keeps it while anyone is seated', async () => {
    const room = newRoom(), d = door(HELI), t0 = Date.now();
    const pilot = await player(room, d.x, d.z, 'Heli', null, 0), pax = await player(room, d.x, d.z + 0.3, 'Rider', null, 0);
    expect((await seat(pilot, HELI, 0))[0]).toBe(pilot.tid);
    expect((await seat(pax, HELI, 4))[4]).toBe(pax.tid);
    const g = (await inRegion(room, (r) => r.crafts.rec(HELI)[3]));
    const run = await fly(room, pilot, { i: HELI, t0, n: 30, step: 3, v: 30, rise: 0.6, g, also: [[pax, 4]] });
    expect(run.took.every(Boolean)).toBe(true);
    const watcher = await player(room, run.rec[2] + 30, run.rec[4], 'Watch', null, g);
    await inRegion(room, (r) => { r.clock = () => run.t + 50; });
    pilot.ws.close(1000);
    const settling = await until(() => watcher.recs(HELI).find((x) => x[1] === SETTLING));
    expect(settling[13]).toBe(0);
    expect(settling[14]).toBe(g);
    expect(settling.slice(2, 5).map((v, k) => Math.abs(v - run.rec[2 + k]) < 1.5)).toEqual([true, true, true]);
    expect((await until(() => watcher.crews(HELI).find((c) => c[0] === 0 && c[4] === pax.tid)))).toBeTruthy();
    const ms = Math.max(SETTLE.coast, (settling[3] - g) / SETTLE.sink) * 1000;
    const parked = (await setClock(room, settling[12] + ms + 10))[HELI];
    expect(parked[1]).toBe(PARKED);
    expect(parked[3]).toBe(g);
    const p = craftPose(settling, settling[12] + ms, {});
    expect(Math.hypot(parked[2] - p.x, parked[4] - p.z)).toBeLessThan(1e-6);
    const later = (await setClock(room, settling[12] + ms + HOME.ms * 3))[HELI];
    expect(later).toEqual(parked);
    pax.send(['e', 'seat', [HELI, 4, 0]]);
    await until(() => watcher.crews(HELI).find((c) => c.every((t) => t === 0)));
    await inRegion(room, (r) => { conn(r, watcher).pos = { x: parked[2] + 5, y: g, z: parked[4] }; conn(r, pax).pos = { x: parked[2] + 500, y: g, z: parked[4] }; });
    expect((await setClock(room, settling[12] + ms + HOME.ms * 4))[HELI]).toEqual(parked);
    await inRegion(room, (r) => { conn(r, watcher).pos = { x: parked[2] + HOME.pad + 50, y: g, z: parked[4] }; });
    const t1 = settling[12] + ms + HOME.ms * 4 + 1;
    expect((await setClock(room, t1))[HELI]).toEqual(parked);
    expect((await setClock(room, t1 + HOME.ms - 10))[HELI]).toEqual(parked);
    expect((await setClock(room, t1 + HOME.ms + 10))[HELI]).toBe(null);
    const home = await until(() => watcher.recs(HELI).find((x) => x[12] === 0));
    expect(home.slice(0, 3)).toEqual([HELI, PARKED, CRAFTS[HELI].home.x]);
    expect(await inRegion(room, (r) => r.ctx.storage.get('crafts'))).toBeUndefined();
    for (const q of [pax, watcher]) q.ws.close(1000);
  });

  it('loses a silent pilot\'s controls after HOME.stale and parks a craft at rest at once', async () => {
    const room = newRoom(), d = door(PLANE), t0 = Date.now();
    const pilot = await player(room, d.x, d.z, 'Quiet');
    await seat(pilot, PLANE, 0);
    const run = await fly(room, pilot, { i: PLANE, t0, n: 10, step: 0.5, v: 5 });
    expect(run.took.every(Boolean)).toBe(true);
    const settled = (await setClock(room, run.t + HOME.stale + 10))[PLANE];
    expect(settled[1]).toBe(SETTLING);
    expect(await inRegion(room, (r) => r.crafts.seats[PLANE][0])).toBe(0);
    // The craft settles straight down under the pilot's last report, so the pilot it lost is still at its door and may take it back.
    expect((await seat(pilot, PLANE, 0))[0]).toBe(pilot.tid);
    const room2 = newRoom(), p2 = await player(room2, d.x, d.z, 'Still');
    await seat(p2, PLANE, 0);
    const still = await fly(room2, p2, { i: PLANE, t0: Date.now(), n: 2, step: 0, v: 0, g: 0 });
    const r = await inRegion(room2, (rg) => { rg.crafts.seat(conn(rg, p2), PLANE, 0, false, still.t + 10); return [...rg.crafts.rec(PLANE)]; });
    expect(r[1]).toBe(PARKED);
    pilot.ws.close(1000);
    p2.ws.close(1000);
  });

  it('settles a craft that loses its pilot at speed straight down onto the surface reported under the last report', async () => {
    const got = await inRegion(newRoom(), (r) => {
      const t = r.clock() + 100;
      r.clock = () => t;
      r.crafts.recs[HELI] = [HELI, FLOWN, 900, 80, 1200, 0.5, 0.1, 0.2, 40, -3, 10, 0.4, t - 2500, 77, 52];
      r.crafts.seats[HELI][0] = 77;
      r.crafts.lose(HELI, t);
      const settling = [...r.crafts.recs[HELI]];
      r.crafts.sweep(t + r.crafts.settleMs(settling) + 1);
      return { settling, parked: [...r.crafts.recs[HELI]] };
    });
    expect(got.settling[1]).toBe(SETTLING);
    expect(got.settling.slice(2, 5)).toEqual([900, 80, 1200]);
    expect(got.settling.slice(8, 12)).toEqual([0, 0, 0, 0]);
    expect(got.parked[1]).toBe(PARKED);
    expect(got.parked.slice(2, 5)).toEqual([900, 52, 1200]);
  });

  it('takes a floatplane at rest only on the sea or on the surface it reports, and nothing outside HARD', async () => {
    const room = newRoom(), d = door(PLANE);
    const pilot = await player(room, d.x, d.z, 'Taxi');
    await seat(pilot, PLANE, 0);
    const got = await inRegion(room, (r) => {
      const c = conn(r, pilot), t = r.clock() + 100, land = { x: -300, z: -300 }, out = [];
      r.clock = () => t;
      r.crafts.recs[PLANE] = [PLANE, FLOWN, land.x, 40, land.z, 0, 0, 0, 0, 0, 0, 0, t - 1000, pilot.tid, 10];
      r.crafts.meta[PLANE].bank = MOVE.span;
      c.pos = { x: land.x - 0.34, y: 42.3, z: land.z + 1.6 };
      r.crafts.message(c, 'craft', [PLANE, land.x, 40, land.z, 0, 0, 0, 0, 0, 0, 0, 10], t);
      out.push(r.crafts.rec(PLANE)[12] === t);
      r.crafts.message(c, 'craft', [PLANE, land.x, 39.5, land.z, 0, 0, 0, 0, 0, 0, 0, 39.3], t + 50);
      out.push(r.crafts.rec(PLANE)[12] === t + 50);
      const edge = HARD[2] - 2;
      r.crafts.recs[PLANE] = [PLANE, FLOWN, edge, 60, 0, Math.PI / 2, 0, 0, 40, 0, 0, 0, t, pilot.tid, -1.1];
      c.pos = { x: edge + 1.6, y: 62.3, z: 0.34 };
      r.crafts.message(c, 'craft', [PLANE, edge + 4, 60, 0, Math.PI / 2, 0, 0, 40, 0, 0, 0, -1.1], t + 100);
      out.push(r.crafts.rec(PLANE)[12] === t + 100);
      r.crafts.message(c, 'craft', [PLANE, edge + 1.9, 60, 0, Math.PI / 2, 0, 0, 40, 0, 0, 0, -1.1], t + 150);
      out.push(r.crafts.rec(PLANE)[12] === t + 150);
      return out;
    });
    expect(got).toEqual([false, true, false, true]);
    pilot.ws.close(1000);
  });

  it('keeps the ground a pilot reports under the craft, on the water over the sea, and refuses reports above the ceiling', async () => {
    const room = newRoom(), d = door(PLANE);
    const pilot = await player(room, d.x, d.z, 'Liar');
    await seat(pilot, PLANE, 0);
    const got = await inRegion(room, (r) => {
      const c = conn(r, pilot), t = r.clock() + 100, H = CRAFTS[PLANE].home, out = [];
      r.clock = () => t;
      const fly = (x, y, z, g, at) => {
        r.crafts.recs[PLANE] = [PLANE, FLOWN, x, y, z, 0, 0, 0, 10, 0, 0, 0, at - 50, pilot.tid, 0];
        r.crafts.meta[PLANE].bank = MOVE.span;
        c.pos = { x: x - 0.34, y: y + 2.3, z: z + 1.6 };
        r.crafts.message(c, 'craft', [PLANE, x, y, z, 0, 0, 0, 10, 0, 0, 0, g], at);
        return [...r.crafts.rec(PLANE)];
      };
      out.push(fly(H.x, 30, H.z, 50, t)[14]);
      out.push(fly(-300, 40, -300, 5000, t + 100)[14]);
      out.push(fly(-300, 40, -300, -5000, t + 200)[14]);
      out.push(fly(-300, SKY.ceiling + 0.5, -300, 0, t + 300)[12] === t + 250);
      return { out };
    });
    expect(got.out[0]).toBe(SKY.water);
    expect(got.out[1]).toBe(41);
    expect(got.out[2]).toBe(SKY.ground[0] + SHAPE[CRAFTS[PLANE].kind].rest);
    expect(got.out[3]).toBe(true);
    pilot.ws.close(1000);
  });

  it('sends a late joiner the craft away from home and its crew, and keeps records over a restart', async () => {
    const room = newRoom(), d = door(PLANE), t0 = Date.now();
    const pilot = await player(room, d.x, d.z, 'Ace');
    await seat(pilot, PLANE, 0);
    const run = await fly(room, pilot, { i: PLANE, t0, n: 5, step: 5, v: 50 });
    const late = await player(room, run.rec[2] + 20, run.rec[4], 'Late');
    const list = (await until(() => late.text.find((m) => m[0] === 0 && m[1][1] === 'crafts')))[1][2];
    expect(list).toEqual([run.rec]);
    expect((await until(() => late.crews(PLANE)[0]))[0]).toBe(pilot.tid);
    const woken = await inRegion(room, async (r) => {
      const h = new r.crafts.constructor(r, MOVE);
      h.load(await r.ctx.storage.get('crafts'));
      return { recs: h.recs, seats: h.seats };
    });
    expect(woken.recs[PLANE].slice(0, 2)).toEqual([PLANE, FLOWN]);
    expect(woken.seats[PLANE][0]).toBe(pilot.tid);
    pilot.ws.close(1000);
    late.ws.close(1000);
  });

  it('tells a passenger who reloads to come back to their seat, or where they were once it is gone', async () => {
    const room = newRoom(), d = door(PLANE), t0 = Date.now();
    const pilot = await player(room, d.x, d.z, 'Cap'), pax = await player(room, d.x + 0.3, d.z, 'Back');
    await seat(pilot, PLANE, 0);
    await seat(pax, PLANE, 2);
    const run = await fly(room, pilot, { i: PLANE, t0, n: 10, step: 5, v: 50, also: [[pax, 2]] });
    expect(run.took.every(Boolean)).toBe(true);
    pax.ws.close(1000);
    await until(() => inRegion(room, (r) => r.crafts.left.has(pax.account)));
    expect((await inRegion(room, (r) => r.ctx.storage.get(BACK.key)))[0][0]).toBe(pax.account);
    const again = await player(room, d.x, d.z, 'Back', pax);
    const told = (await until(() => again.text.find((m) => m[0] === 0 && m[1][1] === 'cabin')))[1][2];
    expect(told).toEqual([PLANE, 2]);
    expect(await until(() => again.crews(PLANE).find((c) => c[2] === again.tid))).toEqual([pilot.tid, 0, again.tid, 0, 0, 0]);
    const kept = await inRegion(room, (r) => {
      const c = conn(r, again);
      r.state(c, stateMsg(d.x, 0, d.z));
      return r.crafts.seats[PLANE][2];
    });
    expect(kept).toBe(again.tid);
    again.ws.close(1000);
    await until(() => inRegion(room, (r) => r.crafts.left.has(pax.account)));
    const thief = await player(room, d.x + 0.2, d.z, 'Thief');
    await inRegion(room, (r) => { conn(r, thief).pos = { ...conn(r, pilot).pos }; });
    expect((await seat(thief, PLANE, 2))[2]).toBe(thief.tid);
    const third = await player(room, d.x, d.z, 'Back', pax);
    const gone = (await until(() => third.text.find((m) => m[0] === 0 && m[1][1] === 'cabin')))[1][2];
    expect(gone[0]).toBe(-1);
    expect(gone.length).toBe(3);
    for (const p of [pilot, third, thief]) p.ws.close(1000);
  });
});
