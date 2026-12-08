import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt, regionName } from '../../src/net/protocol.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded, AMBUSH } from '../../src/activities/fishing/fishloot.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { BOAT_FISH, coastDist, offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ANCHORAGES, CHARTER, DECK, YAW, charterPose, toWorld, charterAt, deckAt } from '../../src/world/charterdata.js';

// Charter decks (world/charterdata.js, player/aboard.js): a walker's hull-local place rides the existing movement
// state through the real Region to another socket, and a cast from a deck counts as a boat cast, the Deep-Sea Rod's included.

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
const WALK = 1, IDLE = 0;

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

/** Where hull-local (lx, lz) on charter i is now, and the state a walker standing there sends. */
function onDeck(i, lx, lz, mode = WALK) {
  const p = charterPose(i, Date.now() / 1000), [x, z] = toWorld(p, lx, lz), ly = deckAt(lz);
  const drive = [i, DECK, ly, lx, lz, YAW + Math.atan2(Math.sin(p.a), Math.cos(p.a)) + Math.PI];
  return { x, z, a: [x, -1.1 + p.y + ly, z, p.a, mode, 1.2, 0, drive] };
}

describe('charter decks', () => {
  it('relays a deck walker\'s hull-local place to another socket as it walks the swinging deck, unflagged', async () => {
    const room = 'charter-' + crypto.randomUUID().slice(0, 8), start = onDeck(0, 0.6, -5);
    const obs = await player(room, start.x + 3, start.z, 'Obs'), walker = await player(room, start.x, start.z, 'Deckie');
    await until(() => obs.text.some((m) => m[0] === '+' && m[1] === walker.tid));
    let seq = 1;
    const sent = [];
    for (let k = 0; k < 18; k++) {
      const s = onDeck(0, 0.6, -5 + k * 0.25, k % 6 ? WALK : IDLE);
      walker.state(seq, s.a);
      sent.push({ seq: seq++, drive: s.a[7] });
      await wait(83);
    }
    await until(() => obs.got.filter((g) => g.tid === walker.tid).length >= sent.length);
    for (const g of obs.got.filter((g) => g.tid === walker.tid)) {
      const want = sent.find((s) => s.seq === g.a[0]).drive, d = g.a[8];
      expect(d[0]).toBe(0);
      expect(d[1]).toBe(DECK);
      for (let i = 2; i < 6; i++) expect(d[i]).toBeCloseTo(want[i], 4);
    }
    const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(walker.account).all();
    expect(r.results).toEqual([]);
    for (const p of [obs, walker]) p.ws.close(1000);
  });

  it('takes a boat cast from a walker the region placed on a deck, and refuses one from the water beside it', async () => {
    const room = 'charterfish';
    const econ = (p, acts) => p.c.call('POST', '/api/econ', { body: { cid: 'deck', room, acts: acts.map((a, i) => ({ n: Date.now() + i, ...a })) } });
    const placed = (p, x) => until(() => env.REGION.get(env.REGION.idFromName(regionName(room))).where(p.account).then((w) => w && Math.abs(w.x - x) < 0.01 && w));
    const s = onDeck(0, 0.5, -4), zone = offshoreZone(s.x, s.z);
    expect(zone).toBe(ANCHORAGES[0].id);
    const p = await player(room, s.x, s.z, 'Angler');
    p.state(1, s.a);
    await placed(p, s.x);
    const ok = (await econ(p, [{ t: 'cast', zone, boat: 1, d: 10, p: [s.x, s.z], at: [s.x + 10, s.z] }])).data.results[0];
    expect(ok.ok).toBe(true);
    const pose = charterPose(0, Date.now() / 1000), [wx, wz] = toWorld(pose, CHARTER.W / 2 + BOAT_FISH.deck + 4, 0);
    p.state(2, [wx, -2.2, wz, 0, 5, 1, 0]);
    await placed(p, wx);
    const off = (await econ(p, [{ t: 'cast', zone, boat: 1, d: 10, p: [wx, wz], at: [wx + 10, wz] }])).data.results[0];
    expect(off.err).toBe('no_fix');
    p.ws.close(1000);
  });
});

describe('charter anchorages', () => {
  it('lets the Deep-Sea Rod cast from every deck, judged as a boat cast at the hull\'s pose', () => {
    const T = Date.UTC(2026, 0, 1, 12);
    ANCHORAGES.forEach((A, i) => {
      for (const lz of [-6, 0, 5]) {
        const p = charterPose(i, T / 1000), [x, z] = toWorld(p, 0, lz), zone = offshoreZone(x, z);
        expect(charterAt(x, z, T / 1000)).toBe(i);
        expect(coastDist(x, z, ROD.deep.deep.off)).toBeGreaterThanOrEqual(ROD.deep.deep.off);
        const s = fresh();
        s.wallet.owned = ['deep'];
        s.fishbook.total = AMBUSH.after;
        const r = apply(s, { t: 'cast', zone, rod: 'deep', boat: 1, d: 20, at: [x + 20, z], p: [x, z] }, { now: T, rand: seeded(1), meter: {}, fix: { x, z, mode: 'walk', at: T } });
        expect(r.ok).toBe(true);
        const beside = apply(fresh(), { t: 'cast', zone, boat: 1, d: 20, at: [x + 20, z], p: [x, z] }, { now: T, rand: seeded(1), meter: {}, fix: { ...toWorld(p, CHARTER.W + BOAT_FISH.deck, lz).reduce((o, v, k) => ({ ...o, [k ? 'z' : 'x']: v }), {}), mode: 'swim', at: T } });
        expect(beside.err).toBe('no_fix');
      }
    });
  });
});
