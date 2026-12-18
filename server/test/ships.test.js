import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt, regionName } from '../../src/net/protocol.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded, AMBUSH } from '../../src/activities/fishing/fishloot.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { BOAT_FISH, coastDist, offshoreZone, boatOf, rodWhy } from '../../src/activities/fishing/offshore.js';
import { YAW, toWorld } from '../../src/world/charterdata.js';
import { SHIPS, KINDS, SHIP, shipPose, shipAt, deckAt, wayAt, halfWidth } from '../../src/world/shipdata.js';

// Ship decks (world/shipdata.js, player/aboard.js): a walker's hull-local place on a ship rides the existing movement
// state through the real Region to another socket, on a tug's barge under way too, and a cast from a freighter's deck
// or its ladder counts as a boat cast, judged by the ship's pose at the region's fix, while one from the water beside
// her does not.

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
const WALK = 1;
const anchored = SHIPS.map((S, i) => i).filter((i) => SHIPS[i].lane == null);
const tow = SHIPS.findIndex((S) => S.lane != null);

async function player(room, x, z, name) {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account.id;
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ws, c, account, text: [], got: [], tid: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') p.text.push(JSON.parse(e.data));
    else e.data.arrayBuffer().then((b) => {
      const dv = new DataView(b);
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) p.got.push({ tid: dv.getUint16(o, true), a: readState(dv, o + 2) });
    });
  });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.state = (seq, a) => {
    const full = [seq, ...a], buf = new ArrayBuffer(1 + stateBytes(full));
    const dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, full);
    ws.send(buf);
  };
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 0, z, 0, 0, 0, 0], 0, null, 1]]));
  return p;
}

/** Where hull-local (lx, lz) on ship i's deck is at server time ms, and the state a walker standing there sends. */
function onDeck(i, lx, lz, ms = Date.now()) {
  const K = KINDS[SHIPS[i].kind], sec = K.sections.find((s) => Math.abs(lz - s.z) <= s.L / 2), p = shipPose(i, ms / 1000), [x, z] = toWorld(p, lx, lz), ly = deckAt(sec, lz);
  const drive = [i, SHIP, ly, lx, lz, YAW + Math.atan2(Math.sin(p.a), Math.cos(p.a)) + Math.PI];
  return { x, z, a: [x, -1.1 + p.y + ly, z, p.a, WALK, 1.2, 0, drive] };
}

describe('ship decks', () => {
  it('relays a walker on a tug\'s barge under way to another socket, unflagged, as the barge carries them', async () => {
    const room = 'ship-' + crypto.randomUUID().slice(0, 8), start = onDeck(tow, 0.5, -60);
    const obs = await player(room, start.x + 4, start.z, 'Obs'), walker = await player(room, start.x, start.z, 'Deckhand');
    await until(() => obs.text.some((m) => m[0] === '+' && m[1] === walker.tid));
    let seq = 1;
    const sent = [];
    for (let k = 0; k < 24; k++) {
      const s = onDeck(tow, 0.5, -60 + k * 0.25);
      walker.state(seq, s.a);
      sent.push({ seq: seq++, drive: s.a[7] });
      await wait(83);
    }
    await until(() => obs.got.filter((g) => g.tid === walker.tid).length >= sent.length);
    for (const g of obs.got.filter((g) => g.tid === walker.tid)) {
      const want = sent.find((s) => s.seq === g.a[0]).drive, d = g.a[8];
      expect(d[0]).toBe(tow);
      expect(d[1]).toBe(SHIP);
      for (let i = 2; i < 6; i++) expect(d[i]).toBeCloseTo(want[i], 4);
    }
    const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(walker.account).all();
    expect(r.results).toEqual([]);
    for (const p of [obs, walker]) p.ws.close(1000);
  });

  it('takes a boat cast from a walker the region placed on a freighter\'s deck, and refuses one from the water beside her', async () => {
    const room = 'shipfish-' + crypto.randomUUID().slice(0, 8), i = anchored[0], K = KINDS[SHIPS[i].kind];
    const econ = (p, acts) => p.c.call('POST', '/api/econ', { body: { cid: 'ship', room, acts: acts.map((a, n) => ({ n: Date.now() + n, ...a })) } });
    const placed = (p, x) => until(() => env.REGION.get(env.REGION.idFromName(regionName(room))).where(p.account).then((w) => w && Math.abs(w.x - x) < 0.01 && w));
    const s = onDeck(i, 6, 10), zone = offshoreZone(s.x, s.z);
    const p = await player(room, s.x, s.z, 'Bosun');
    p.state(1, s.a);
    await placed(p, s.x);
    const away = toWorld(shipPose(i, Date.now() / 1000), 6 + 25, 10);
    const ok = (await econ(p, [{ t: 'cast', zone, boat: 1, d: Math.hypot(away[0] - s.x, away[1] - s.z), p: [s.x, s.z], at: away }])).data.results[0];
    expect(ok.ok).toBe(true);
    const pose = shipPose(i, Date.now() / 1000), [wx, wz] = toWorld(pose, -(K.sections[0].W / 2 + BOAT_FISH.deck + 4), 10);
    p.state(2, [wx, -2.2, wz, 0, 5, 1, 0]);
    await placed(p, wx);
    const [ax, az] = toWorld(pose, -(K.sections[0].W / 2 + BOAT_FISH.deck + 14), 10);
    const off = (await econ(p, [{ t: 'cast', zone, boat: 1, d: Math.hypot(ax - wx, az - wz), p: [wx, wz], at: [ax, az] }])).data.results[0];
    expect(off.err).toBe('no_fix');
    p.ws.close(1000);
  });
});

describe('freighters at anchor', () => {
  it('lets the Deep-Sea Rod cast from every freighter\'s deck and ladder, judged as a boat cast at the ship\'s pose', () => {
    const T = Date.UTC(2026, 0, 1, 12);
    for (const i of anchored) {
      const K = KINDS[SHIPS[i].kind], W = K.way, p = shipPose(i, T / 1000), sec = K.sections[0];
      const spots = [[0, -sec.L / 2 + 8], [halfWidth(sec, 0) - 2, 0], [0, sec.L / 2 - 20], [W.s * (wayAt(K, W.foot).x0 + 0.8), W.foot + 1]];
      for (const [lx, lz] of spots) {
        const [x, z] = toWorld(p, lx, lz), zone = offshoreZone(x, z), at = toWorld(p, lx + (lx > 0 ? 20 : -20), lz);
        expect(shipAt(x, z, T / 1000)).toBe(i);
        expect(coastDist(x, z, ROD.deep.deep.off)).toBeGreaterThanOrEqual(ROD.deep.deep.off);
        const s = fresh();
        s.wallet.owned = ['deep'];
        s.fishbook.total = AMBUSH.after;
        const r = apply(s, { t: 'cast', zone, rod: 'deep', boat: 1, d: 20, at, p: [x, z] }, { now: T, rand: seeded(1), meter: {}, fix: { x, z, mode: 'walk', deck: -1, at: T } });
        expect(r.ok).toBe(true);
      }
      const [bx, bz] = toWorld(p, -(sec.W / 2 + BOAT_FISH.deck + 3), 0);
      const beside = apply(fresh(), { t: 'cast', zone: offshoreZone(bx, bz), boat: 1, d: 20, at: toWorld(p, -(sec.W / 2 + BOAT_FISH.deck + 23), 0), p: [bx, bz] }, { now: T, rand: seeded(1), meter: {}, fix: { x: bx, z: bz, mode: 'swim', deck: -1, at: T } });
      expect(beside.err).toBe('no_fix');
    }
  });

  it('refuses a cast that lands on a freighter, from her own deck or from beside her, and takes the same throw outward', () => {
    const T = Date.UTC(2026, 0, 1, 12), i = anchored[0], K = KINDS[SHIPS[i].kind], sec = K.sections[0], hw = halfWidth(sec, 30), p = shipPose(i, T / 1000);
    const throw_ = (from, to, fixAt = from) => {
      const s = fresh();
      s.wallet.owned = ['deep'];
      const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
      return apply(s, { t: 'cast', zone: offshoreZone(...from), rod: 'deep', boat: 1, d, at: to, p: from }, { now: T, rand: seeded(1), meter: {}, fix: { x: fixAt[0], z: fixAt[1], mode: 'walk', deck: -1, at: T } });
    };
    const deck = toWorld(p, -(hw - 1), 30), across = toWorld(p, -(hw - 1) + 20, 30), out = toWorld(p, -(hw - 1) - 20, 30);
    expect(throw_(deck, across).err).toBe('bad_spot');
    expect(throw_(deck, out).ok).toBe(true);
    const sea = toWorld(p, -(hw + 12), 30);
    const row = apply(fresh(), { t: 'cast', zone: offshoreZone(...sea), boat: 1, d: 20, at: toWorld(p, -(hw + 12) + 20, 30), p: sea }, { now: T, rand: seeded(1), meter: {}, fix: { x: sea[0], z: sea[1], mode: 'drive', at: T } });
    expect(row.err).toBe('bad_spot');
  });

  it('holds still enough to fish from at anchor, and makes way too fast to fish from on the tow lane, as a charter does', () => {
    const speedOf = (i, t) => {
      const a = shipPose(i, t), b = shipPose(i, t + 1);
      return Math.hypot(b.x - a.x, b.z - a.z);
    };
    const why = (speed) => rodWhy({ boat: !!boatOf(null, { speed }), speed });
    for (const i of anchored) expect(why(speedOf(i, 1e9))).toBe('');
    expect(why(speedOf(tow, 1e9))).toBe('Slow down to fish');
  });

  it('poses every ship as a pure function of the server clock', () => {
    SHIPS.forEach((S, i) => expect(shipPose(i, 1765432.25)).toEqual(shipPose(i, 1765432.25)));
  });
});
