import { env, runInDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, stateBytes, regionName } from '../../src/net/protocol.js';
import { GAIT } from '../../src/player/movedata.js';
import { MOVE } from '../region.js';
import { BACK } from '../hulls.js';
import { seaAt } from '../../src/activities/fishing/offshore.js';
import { ANCHORAGES, HELM, ANCHORED, HELMED, COASTING, charterPose, charterAt, hullPose, homeHull, toWorld } from '../../src/world/charterdata.js';

// The region's hull records (server/hulls.js): who holds a charter's helm, where a helmed hull may go, and what a
// player joining later is told. Sockets carry the claims and the news; steered runs go to the Region with its clock
// set by hand, like rt.test.js's movement checks.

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
const inRegion = (room, fn) => runInDurableObject(region(room), fn);
const conn = (r, p) => [...r.conns.values()].find((o) => o.tid === p.tid);
const newRoom = () => 'hull-' + crypto.randomUUID().slice(0, 8);
const WALK = 1;

function stateMsg(x, z, mode = WALK, tp = 0) {
  const a = [1234, x, 1, z, 0.5, mode, 3.2, tp], buf = new ArrayBuffer(1 + stateBytes(a)), dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}

/** A player in room whose region has placed them at (x, z): a new account, or `again`'s on a new socket (a reload). */
async function player(room, x, z, name, again = null) {
  const c = again?.c || client(ORIGIN);
  const account = again?.account || (await c.call('POST', '/api/session')).data.account.id;
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, c, account, text: [], tid: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  /** The hull records this socket was sent for charter i, oldest first. */
  p.hulls = (i = 0) => p.text.filter((m) => m[0] === 0 && m[1][1] === 'hull' && m[1][2][0] === i).map((m) => m[1][2]);
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 0, z, 0, 0, 0, 0], 0, null, 1]]));
  ws.send(stateMsg(x, z));
  await until(() => inRegion(room, (r) => !!conn(r, p)?.mv && !!conn(r, p).hello));
  return p;
}

/** Charter i's home centre now, and the unit vector of its bow. */
function berth(i = 0, now = Date.now()) {
  const p = charterPose(i, now / 1000);
  return { x: p.x, z: p.z, a: p.a, fx: Math.sin(p.a), fz: Math.cos(p.a) };
}
const onDeck = (i, lx, lz) => toWorld(charterPose(i, Date.now() / 1000), lx, lz);

/** Claims charter i's helm over p's socket and waits for the region's answer: the record. */
async function claim(p, i = 0) {
  const n = p.hulls(i).length;
  p.send(['e', 'helm', [i, 1]]);
  return until(() => p.hulls(i)[n]);
}

/**
 * Steers charter i from p's connection with the region's clock set by hand: `n` updates `ms` apart from time t0, the
 * hull moving `step` m along its heading each time and saying it does `v` m/s, the helm's player standing `lz` m
 * along the deck in `mode`. Returns { took: [whether each hull was taken], stood: [whether each player state was],
 * rec, t (the clock it left) }.
 */
const steer = (room, p, { i = 0, t0, n, ms = 100, step, v, lz = 0, mode = WALK }) => inRegion(room, (r) => {
  const c = conn(r, p), took = [], stood = [];
  let t = t0;
  for (let k = 0; k < n; k++) {
    t += ms;
    r.clock = () => t;
    const h = r.hulls.rec(i), a = h[4], fx = Math.sin(a), fz = Math.cos(a), x = h[2] + fx * step, z = h[3] + fz * step;
    const px = x + fx * lz, pz = z + fz * lz;
    r.state(c, stateMsg(px, pz, mode));
    stood.push(c.pos.x === Math.fround(px) && c.pos.z === Math.fround(pz));
    r.hulls.message(c, 'hull', [i, x, z, a, fx * v, fz * v, 0], t);
    took.push(r.hulls.rec(i)[8] === t && r.hulls.rec(i)[2] === x);
  }
  return { took, stood, rec: [...r.hulls.rec(i)], t };
});
const setClock = (room, t) => inRegion(room, (r) => { r.clock = () => t; r.hulls.sweep(t); return r.hulls.recs.map((h) => h && [...h]); });
const anomalies = async (p) => (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all()).results.map((r) => r.kind).sort();

describe('hull records', () => {
  it('holds nothing and sends nothing while every charter is at home', async () => {
    const room = newRoom(), [x, z] = onDeck(1, 0.5, -3);
    const a = await player(room, x, z, 'Home'), b = await player(room, x + 2, z, 'Late');
    await until(() => b.text.some((m) => m[0] === '+' && m[1] === a.tid));
    expect([...a.text, ...b.text].filter((m) => m[0] === 0 && (m[1][1] === 'hull' || m[1][1] === 'hulls'))).toEqual([]);
    const w = await inRegion(room, (r) => ({ recs: r.hulls.recs.slice(), stored: r.ctx.storage.get('hulls'), where: r.where(a.account) }));
    expect(w.recs).toEqual(ANCHORAGES.map(() => null));
    expect(await w.stored).toBeUndefined();
    expect(w.where.deck).toBe(1);
    expect(charterAt(w.where.x, w.where.z, w.where.at / 1000, 2)).toBe(1);
    for (let i = 0; i < ANCHORAGES.length; i++) expect(hullPose(homeHull(i), 1765000000000)).toEqual(charterPose(i, 1765000000));
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('keeps stored hull IDs when waking a three-charter room', async () => {
    expect(ANCHORAGES.map((a) => a.id)).toEqual(['spanish', 'fraser', 'wreck', 'acadia', 'southwest']);
    const stored = [0, 1, 2].map((i) => [i, ANCHORED, ANCHORAGES[i].x - 20, ANCHORAGES[i].z, 0, 0, 0, 0, Date.now(), 0]);
    const recs = await inRegion(newRoom(), (r) => {
      r.hulls.load(stored);
      return r.hulls.recs;
    });
    expect(recs).toEqual([...stored, null, null]);
  });

  it('tells a late joiner where a helmed hull is, who holds it, and where it anchors', async () => {
    const room = newRoom(), t0 = Date.now(), home = berth(0, t0);
    const helm = await player(room, home.x, home.z, 'Skipper'), near = await player(room, home.x + 1, home.z, 'Mate');
    const got = await claim(helm);
    expect(got.slice(0, 2)).toEqual([0, HELMED]);
    expect(got[9]).toBe(helm.tid);
    expect(Math.hypot(got[2] - home.x, got[3] - home.z)).toBeLessThan(0.5);
    await until(() => near.hulls().some((h) => h[9] === helm.tid));
    const run = await steer(room, helm, { t0, n: 40, step: HELM.top / 10, v: HELM.top });
    expect(run.took.every(Boolean)).toBe(true);
    expect(run.stood.every(Boolean)).toBe(true);
    expect(Math.hypot(run.rec[2] - got[2], run.rec[3] - got[3])).toBeCloseTo(4 * HELM.top, 3);
    const seen = await until(() => near.hulls().find((h) => h[8] === run.t));
    expect(seen).toEqual(run.rec);
    expect(helm.hulls().filter((h) => h[8] > got[8])).toEqual([]);
    const late = await player(room, run.rec[2] + 8, run.rec[3], 'Late');
    const list = (await until(() => late.text.find((m) => m[0] === 0 && m[1][1] === 'hulls')))[1][2];
    expect(list).toEqual([run.rec]);
    expect(list[0]).toEqual([0, HELMED, run.rec[2], run.rec[3], run.rec[4], Math.sin(run.rec[4]) * HELM.top, Math.cos(run.rec[4]) * HELM.top, 0, run.t, helm.tid]);
    expect((await inRegion(room, (r) => r.where(late.account))).deck).toBe(-1);
    expect((await inRegion(room, (r) => r.where(helm.account))).deck).toBe(0);
    helm.send(['e', 'helm', [0, 0]]);
    const coast = await until(() => late.hulls().find((h) => h[1] === COASTING));
    expect(coast).toEqual([0, COASTING, run.rec[2], run.rec[3], run.rec[4], run.rec[5], run.rec[6], 0, run.t, 0]);
    const rest = (await setClock(room, run.t + HELM.coast * 1000 + 1))[0], far = (HELM.top * HELM.coast) / 2;
    expect(rest.slice(0, 2)).toEqual([0, ANCHORED]);
    expect(rest[2]).toBeCloseTo(run.rec[2] + Math.sin(run.rec[4]) * far, 6);
    expect(rest[3]).toBeCloseTo(run.rec[3] + Math.cos(run.rec[4]) * far, 6);
    expect(rest.slice(5)).toEqual([0, 0, 0, run.t + HELM.coast * 1000, 0]);
    expect(seaAt(rest[2], rest[3])).toBe(true);
    await until(() => late.hulls().some((h) => h[1] === ANCHORED));
    const expected = ANCHORAGES.map((_, i) => i === 0 ? rest : null);
    expect(await inRegion(room, (r) => r.ctx.storage.get('hulls'))).toEqual(expected);
    const woken = await inRegion(room, async (r) => {
      const h = new r.hulls.constructor(r, MOVE);
      h.load(await r.ctx.storage.get('hulls'));
      return h.recs;
    });
    expect(woken).toEqual(expected);
    const later = await player(room, rest[2], rest[3], 'Later');
    expect((await until(() => later.text.find((m) => m[0] === 0 && m[1][1] === 'hulls')))[1][2]).toEqual([rest]);
    expect((await inRegion(room, (r) => r.where(later.account))).deck).toBe(0);
    expect(charterAt(rest[2], rest[3], Date.now() / 1000, 2)).toBe(-1);
    for (const p of [helm, near, late, later]) p.ws.close(1000);
  });

  it('hands the helm over only once its holder lets go, and takes no hull from anyone else', async () => {
    const room = newRoom(), t0 = Date.now(), home = berth(0, t0);
    const a = await player(room, home.x, home.z, 'First'), b = await player(room, home.x, home.z + 1, 'Second'), ashore = await player(room, home.x + 40, home.z, 'Swimmer');
    expect((await claim(a))[9]).toBe(a.tid);
    expect((await claim(b))[9]).toBe(a.tid);
    expect((await claim(a, 1))[9]).toBe(0);
    const before = await inRegion(room, (r) => {
      r.hulls.message(conn(r, b), 'hull', [0, home.x + 5, home.z, home.a, 1, 0, 0], r.clock());
      return [...r.hulls.rec(0)];
    });
    expect(before[9]).toBe(a.tid);
    expect(Math.hypot(before[2] - home.x, before[3] - home.z)).toBeLessThan(0.5);
    b.send(['e', 'helm', [0, 0]]);
    a.send(['e', 'helm', [0, 0]]);
    const free = await until(() => b.hulls().find((h) => h[9] === 0));
    expect(free[1]).toBe(ANCHORED);
    expect(free.slice(2, 5)).toEqual(before.slice(2, 5));
    expect((await claim(ashore))[9]).toBe(0);
    const mine = await claim(b);
    expect(mine[9]).toBe(b.tid);
    expect(mine[1]).toBe(HELMED);
    await until(() => a.hulls().some((h) => h[9] === b.tid));
    b.send(['e', 'hull', [0, mine[2], mine[3], mine[4], 0, 0, 0.25]]);
    const turned = await until(() => a.hulls().find((h) => h[7] === 0.25));
    expect(turned.slice(0, 5)).toEqual(mine.slice(0, 5));
    expect(turned[9]).toBe(b.tid);
    a.send(['e', 'hulls', [[0, 0, 0, 0, 0, 0, 0, 0, 1, 0]]]);
    a.send(['e', 'hull', [0, mine[2] + 1, mine[3], mine[4], 1, 0, 0]]);
    const stale = await inRegion(room, (r) => {
      r.hulls.message(conn(r, a), 'hull', [0, mine[2] + 1, mine[3], mine[4], 1, 0, 0], r.clock());
      return [...r.hulls.rec(0)];
    });
    expect(stale).toEqual(turned);
    expect(b.text.filter((m) => m[0] !== 0 && (m[1]?.[1] === 'hull' || m[1]?.[1] === 'hulls'))).toEqual([]);
    expect((await steer(room, b, { t0: Date.now(), n: 10, step: 0.5, v: 5, lz: 1 })).took.every(Boolean)).toBe(true);
    for (const p of [a, b, ashore]) p.ws.close(1000);
  });

  it('lets a hull whose holder disconnects or falls silent coast to anchor, and sends an empty charter home', async () => {
    const room = newRoom(), t0 = Date.now(), home = berth(0, t0);
    const helm = await player(room, home.x, home.z, 'Skipper'), mate = await player(room, home.x, home.z + 1, 'Mate');
    await claim(helm);
    const run = await steer(room, helm, { t0, n: 20, step: 0.8, v: 8 });
    expect(run.took.every(Boolean)).toBe(true);
    helm.ws.close(1000);
    const coast = await until(() => mate.hulls().find((h) => h[1] === COASTING));
    expect(coast).toEqual([0, COASTING, run.rec[2], run.rec[3], run.rec[4], run.rec[5], run.rec[6], 0, run.t, 0]);
    await inRegion(room, (r) => r.state(conn(r, mate), stateMsg(coast[2], coast[3])));
    const again = await claim(mate);
    expect(again[9]).toBe(mate.tid);
    expect(again.slice(2, 4)).toEqual(coast.slice(2, 4));
    expect(Math.hypot(again[5], again[6])).toBeCloseTo(8, 6);
    const on = await steer(room, mate, { t0: run.t, n: 10, step: 0.8, v: 8 });
    expect(on.took.every(Boolean)).toBe(true);
    expect((await setClock(room, on.t + HELM.stale))[0]).toEqual(on.rec);
    const lost = (await setClock(room, on.t + HELM.stale + 1))[0];
    expect(lost).toEqual([0, COASTING, on.rec[2], on.rec[3], on.rec[4], on.rec[5], on.rec[6], 0, on.t + HELM.stale + 1, 0]);
    await until(() => mate.hulls().some((h) => h[1] === COASTING && h[8] === lost[8]));
    const down = lost[8] + HELM.coast * 1000, rest = (await setClock(room, down))[0];
    expect(rest[1]).toBe(ANCHORED);
    await inRegion(room, (r) => r.state(conn(r, mate), stateMsg(rest[2], rest[3])));
    expect((await setClock(room, down + HELM.home * 3))[0]).toEqual(rest);
    await inRegion(room, (r) => r.state(conn(r, mate), stateMsg(rest[2] + 30, rest[3])));
    expect((await setClock(room, down + HELM.home * 4 - 1))[0]).toEqual(rest);
    expect((await setClock(room, down + HELM.home * 4))[0]).toBe(null);
    expect((await until(() => mate.hulls().find((h) => h[8] === 0)))).toEqual(homeHull(0));
    await until(() => inRegion(room, async (r) => (await r.ctx.storage.get('hulls')) === undefined));
    mate.ws.close(1000);
  });

  it('refuses a spoofed hull speed or teleport, flags it, and keeps the record where it was', async () => {
    const room = newRoom(), t0 = Date.now(), home = berth(0, t0);
    const helm = await player(room, home.x, home.z, 'Cheat');
    await setClock(room, t0);
    const got = await claim(helm), top = HELM.top * HELM.slack * 0.999;
    const legit = await steer(room, helm, { t0, n: 60, step: HELM.top / 10, v: HELM.top });
    expect(legit.took.every(Boolean)).toBe(true);
    const edge = await steer(room, helm, { t0: legit.t, n: 30, step: top * 0.1, v: top });
    expect(edge.took.every(Boolean)).toBe(true);
    expect(await anomalies(helm)).toEqual([]);
    const said = await steer(room, helm, { t0: edge.t, n: 5, step: 1, v: 30 });
    expect(said.took).toEqual([false, false, false, false, false]);
    expect(said.rec).toEqual(edge.rec);
    const fast = await steer(room, helm, { t0: said.t, n: 40, step: 2 * HELM.top / 10, v: HELM.top });
    expect(fast.took.includes(false)).toBe(true);
    expect(Math.hypot(fast.rec[2] - edge.rec[2], fast.rec[3] - edge.rec[3])).toBeLessThanOrEqual(HELM.top * HELM.slack * ((fast.t - edge.t) / 1000 + MOVE.span + MOVE.grace));
    expect(await until(async () => (await anomalies(helm)).length && anomalies(helm))).toEqual(['rt_hull_speed']);
    const at = fast.rec, t1 = fast.t + 1000;
    const jump = await inRegion(room, (r) => {
      r.clock = () => t1;
      r.hulls.message(conn(r, helm), 'hull', [0, at[2] + 500, at[3], at[4], 0, 0, 0], t1);
      r.hulls.message(conn(r, helm), 'hull', [0, at[2], at[3], at[4] + 3, 0, 0, 0], t1);
      r.hulls.message(conn(r, helm), 'hull', [0, at[2], at[3], at[4], 0, 0, 5], t1);
      r.hulls.message(conn(r, helm), 'hull', [0, ANCHORAGES[0].x, -1200, at[4], 0, 0, 0], t1);
      r.hulls.message(conn(r, helm), 'hull', [0, NaN, at[3], at[4], 0, 0, 0], t1);
      return [...r.hulls.rec(0)];
    });
    expect(jump).toEqual(at);
    expect(await until(async () => (await anomalies(helm)).length > 1 && anomalies(helm))).toEqual(['rt_hull_speed', 'rt_hull_teleport']);
    expect(helm.hulls().filter((h) => h[9] === helm.tid && h[8] > got[8]).length).toBeGreaterThan(0);
    const adrift = await inRegion(room, (r) => {
      const c = conn(r, helm), a = at[4], t = t1 + 100;
      r.clock = () => t;
      const x = at[2] - Math.sin(a) * 16, z = at[3] - Math.cos(a) * 16;
      expect(seaAt(x, z)).toBe(true);
      r.hulls.message(c, 'hull', [0, x, z, a, 0, 0, 0], t);
      return [...r.hulls.rec(0)];
    });
    expect(adrift).toEqual(at);
    helm.ws.close(1000);
  });

  it('keeps deck walkers on a hull at full helm speed inside the movement checks, and a sprinter off the deck out of them', async () => {
    const room = newRoom(), t0 = Date.now(), i = 4, home = berth(i, t0);
    const helm = await player(room, home.x, home.z, 'Skipper'), walker = await player(room, home.x - home.fx * 4, home.z - home.fz * 4, 'Deckie');
    await claim(helm, i);
    const top = HELM.top * HELM.slack * 0.999;
    const run = await inRegion(room, (r) => {
      const h = conn(r, helm), w = conn(r, walker), out = { hull: 0, walk: 0, n: 150 };
      let t = t0, lz = -4, dir = 1;
      for (let k = 0; k < out.n; k++) {
        t += 100;
        r.clock = () => t;
        const rec = r.hulls.rec(i), a = rec[4], fx = Math.sin(a), fz = Math.cos(a), x = rec[2] + fx * top * 0.1, z = rec[3] + fz * top * 0.1;
        r.state(h, stateMsg(x, z));
        r.hulls.message(h, 'hull', [i, x, z, a, fx * top, fz * top, 0], t);
        if (r.hulls.rec(i)[8] === t) out.hull++;
        lz += dir * GAIT.normal.sprint * 0.1;
        if (Math.abs(lz) > 5) dir = -dir;
        const wx = x + fx * lz, wz = z + fz * lz;
        r.state(w, stateMsg(wx, wz));
        if (w.pos.x === Math.fround(wx) && w.pos.z === Math.fround(wz)) out.walk++;
      }
      out.deck = r.where(walker.account).deck;
      out.t = t;
      return out;
    });
    expect(run).toMatchObject({ hull: 150, walk: 150, deck: i });
    expect(await anomalies(walker)).toEqual([]);
    expect(await anomalies(helm)).toEqual([]);
    const cheat = await inRegion(room, (r) => {
      const w = conn(r, walker), from = { ...w.pos };
      let t = run.t, ok = 0;
      for (let k = 1; k <= 40; k++) {
        t += 100;
        r.clock = () => t;
        r.state(w, stateMsg(from.x + k * 10, from.z));
        if (w.pos.x === Math.fround(from.x + k * 10)) ok++;
      }
      return ok;
    });
    expect(cheat).toBeLessThan(20);
    expect(await until(async () => (await anomalies(walker)).length && anomalies(walker))).toContain('rt_speed');
    for (const p of [helm, walker]) p.ws.close(1000);
  });
});

describe('coming back aboard after a reload (AGA-548)', () => {
  const aboard = (p) => p.text.filter((m) => m[0] === 0 && m[1][1] === 'aboard').map((m) => m[1][2]);
  const left = (room, p) => inRegion(room, (r) => r.hulls.left.get(p.account) || null);
  const shore = (i) => { const b = berth(i); return [b.x - b.fx * 400, b.z - b.fz * 400]; };
  const settle = () => new Promise((r) => setTimeout(r, 150));

  it('brings a player who reloads on a deck back aboard once, and keeps nobody who left from elsewhere', async () => {
    const room = newRoom(), [x, z] = onDeck(1, 0.5, -3), [sx, sz] = shore(1);
    const a = await player(room, x, z, 'Deckhand'), b = await player(room, x + 40, z, 'Swimmer');
    a.ws.close(1000);
    b.ws.close(1000);
    const kept = await until(() => left(room, a));
    expect(kept).toMatchObject({ i: 1, away: false });
    expect(await left(room, b)).toBe(null);
    expect((await inRegion(room, (r) => r.ctx.storage.get(BACK.key))).map((e) => e[0])).toEqual([a.account]);
    const back = await player(room, sx, sz, 'Deckhand', a);
    expect(await until(() => aboard(back)[0])).toEqual([1]);
    const travel = await inRegion(room, (r) => conn(r, back).travel);
    expect(charterAt(travel.x, travel.z, Date.now() / 1000, 1)).toBe(1);
    expect(await left(room, a)).toBe(null);
    back.ws.close(1000);
    await until(() => inRegion(room, (r) => !conn(r, back)));
    const twice = await player(room, sx, sz, 'Deckhand', a), other = await player(room, sx, sz, 'Swimmer', b);
    await settle();
    expect(aboard(twice)).toEqual([]);
    expect(aboard(other)).toEqual([]);
    for (const p of [twice, other]) p.ws.close(1000);
  });

  it('sends a player whose charter went home, or who comes back after the window, to the shore or nowhere', async () => {
    const room = newRoom(), t0 = Date.now(), home = berth(0, t0);
    const helm = await player(room, home.x, home.z, 'Skipper'), late = await player(room, home.x, home.z + 1, 'Mate');
    await claim(helm);
    const run = await steer(room, helm, { t0, n: 20, step: 0.8, v: 8 });
    await inRegion(room, (r) => { conn(r, late).pos = { x: run.rec[2], y: 1, z: run.rec[3] + 0.5 }; });
    helm.ws.close(1000);
    late.ws.close(1000);
    const was = await until(() => left(room, helm));
    expect(was).toMatchObject({ i: 0, away: true });
    await until(() => left(room, late));
    await inRegion(room, (r) => { r.hulls.recs[0] = null; const e = r.hulls.left.get(late.account); e.at -= BACK.ms + 1; });
    const [sx, sz] = shore(0), back = await player(room, sx, sz, 'Skipper', helm), gone = await player(room, sx, sz, 'Mate', late);
    expect(await until(() => aboard(back)[0])).toEqual([-1, Math.round(was.x * 10) / 10, Math.round(was.z * 10) / 10]);
    const [lx, lz] = [sx + 276, sz];
    back.send(['t', lx, lz]);
    back.ws.send(stateMsg(lx, lz, WALK, 1));
    const landed = await until(() => inRegion(room, (r) => { const c = conn(r, back); return c.pos?.x === Math.fround(lx) && { hops: c.hops?.length || 0, flags: Object.keys(c.flags) }; }));
    expect(landed).toEqual({ hops: 1, flags: [] });
    await settle();
    expect(aboard(gone)).toEqual([]);
    for (const p of [back, gone]) p.ws.close(1000);
  });

  it('keeps its leavers across a restart, and forgets those past the window', async () => {
    const room = newRoom();
    const got = await inRegion(room, (r) => {
      const now = Date.now();
      r.hulls.left.clear();
      r.hulls.loadLeft([['acct-a', 2, 1, 10, 20, now - 1000], ['acct-b', 1, 0, 0, 0, now - BACK.ms - 1], ['acct-c', 9, 0, 0, 0, now], 'junk'], now);
      return [...r.hulls.left];
    });
    expect(got).toEqual([['acct-a', { i: 2, away: true, x: 10, z: 20, at: expect.any(Number) }]]);
  });
});
