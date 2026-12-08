import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';
import { seaAt } from '../../src/activities/fishing/offshore.js';
import { DECK, YAW, HELM, HELMED, COASTING, charterPose, hullPose, toWorld, deckAt } from '../../src/world/charterdata.js';
import { steerHull, STATION, ENGINE } from '../../src/player/helm.js';

// The helm from the client's side (player/helm.js): the hull it steers stays within what the region allows, and two
// sockets through the real Region carry a helmed charter under way at the helm's top speed with a walker on her deck:
// the hull records reach the deck walker's socket, the walker's hull-local place reaches the helm's, and neither is
// flagged. Letting go leaves her coasting.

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
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  p.state = (seq, a) => {
    const full = [seq, ...a], buf = new ArrayBuffer(1 + stateBytes(full));
    const dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, full);
    ws.send(buf);
  };
  p.hulls = (i) => p.text.filter((m) => m[0] === 0 && m[1][1] === 'hull' && m[1][2][0] === i).map((m) => m[1][2]);
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 0, z, 0, 0, 0, 0], 0, null, 1]]));
  return p;
}

/** The state of a walker at hull-local (lx, ly, lz) on charter i in pose p. */
function onDeck(i, p, lx, ly, lz) {
  const [x, z] = toWorld(p, lx, lz);
  return { x, z, a: [x, -1.1 + p.y + ly, z, p.a, WALK, 1.2, 0, [i, DECK, ly, lx, lz, YAW + Math.atan2(Math.sin(p.a), Math.cos(p.a)) + Math.PI]] };
}

describe('steerHull', () => {
  it('opens up to the helm\'s top speed and turn rate and no further, and comes about astern slowly', () => {
    const p = charterPose(1, 1000), s = { x: p.x, z: p.z, a: p.a, v: 0, w: 0 };
    let top = 0, turn = 0;
    for (let k = 0; k < 300; k++) {
      steerHull(s, 1 / 30, 1, k > 200 ? 1 : 0);
      top = Math.max(top, s.v);
      turn = Math.max(turn, Math.abs(s.w));
    }
    expect(top).toBeCloseTo(HELM.top, 5);
    expect(turn).toBeLessThanOrEqual(HELM.turn);
    for (let k = 0; k < 300; k++) steerHull(s, 1 / 30, -1, 0);
    expect(s.v).toBeCloseTo(-ENGINE.astern, 5);
  });

  it('stops her at the edge of the sea', () => {
    const p = charterPose(0, 1000), s = { x: p.x, z: p.z, a: p.a + Math.PI, v: HELM.top, w: 0 };
    for (let k = 0; k < 3000 && s.v > 0; k++) steerHull(s, 1 / 30, 1, 0);
    expect(s.v).toBe(0);
    expect(seaAt(s.x, s.z)).toBe(true);
  });
});

describe('helm under way', () => {
  it('carries a helmed hull at top speed and a walker on her deck between two sockets, unflagged, then coasts when let go', async () => {
    const room = 'helm-' + crypto.randomUUID().slice(0, 8), i = 1, home = charterPose(i, Date.now() / 1000);
    const at = onDeck(i, home, 0, STATION.ly, STATION.lz), deck = onDeck(i, home, 0.5, deckAt(-4), -4);
    const helm = await player(room, at.x, at.z, 'Skipper'), walker = await player(room, deck.x, deck.z, 'Deckie');
    let seq = 1;
    helm.state(seq, at.a);
    walker.state(seq++, deck.a);
    await until(() => walker.text.some((m) => m[0] === '+' && m[1] === helm.tid) && helm.text.some((m) => m[0] === '+' && m[1] === walker.tid));
    helm.send(['e', 'helm', [i, 1]]);
    const grant = await until(() => helm.hulls(i).find((r) => r[1] === HELMED));
    expect(grant[9]).toBe(helm.tid);
    await until(() => walker.hulls(i).some((r) => r[1] === HELMED && r[9] === helm.tid));

    const s = { x: grant[2], z: grant[3], a: grant[4], v: HELM.top, w: 0 }, sent = [];
    for (let k = 0; k < 40; k++) {
      steerHull(s, 0.1, 1, k > 25 ? 0.4 : 0);
      const p = hullPose([i, HELMED, s.x, s.z, s.a, 0, 0, 0, Date.now(), helm.tid], Date.now()), lz = -4 + 2 * Math.sin(k * 0.3);
      helm.state(seq, onDeck(i, p, 0, STATION.ly, STATION.lz).a);
      walker.state(seq++, onDeck(i, p, 0.5, deckAt(lz), lz).a);
      const x = Math.round(s.x * 100) / 100, z = Math.round(s.z * 100) / 100;
      sent.push([x, z]);
      helm.send(['e', 'hull', [i, x, z, Math.round(s.a * 1000) / 1000, Math.round(Math.sin(s.a) * s.v * 100) / 100, Math.round(Math.cos(s.a) * s.v * 100) / 100, Math.round(s.w * 1000) / 1000]]);
      await wait(100);
    }
    expect(s.v).toBeCloseTo(HELM.top, 5);
    await wait(300);
    const seen = walker.hulls(i).filter((r) => r[1] === HELMED && r[9] === helm.tid);
    expect(seen.length).toBeGreaterThan(25);
    for (const r of seen.slice(1)) expect(sent.some(([x, z]) => x === r[2] && z === r[3])).toBe(true);
    const last = seen.at(-1);
    expect(Math.hypot(last[2] - sent.at(-1)[0], last[3] - sent.at(-1)[1])).toBeLessThan(0.01);
    expect(Math.hypot(last[2] - grant[2], last[3] - grant[3])).toBeGreaterThan(30);
    expect(helm.hulls(i).filter((r) => r[1] === HELMED && r !== grant).every((r) => r[9] === helm.tid)).toBe(true);
    const relayed = helm.got.filter((g) => g.tid === walker.tid && g.a[8]?.[1] === DECK);
    expect(relayed.length).toBeGreaterThan(30);

    helm.send(['e', 'helm', [i, 0]]);
    const coast = await until(() => walker.hulls(i).find((r) => r[1] === COASTING));
    expect(coast[9]).toBe(0);
    expect(Math.hypot(coast[5], coast[6])).toBeGreaterThan(3);
    for (const p of [helm, walker]) {
      const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all();
      expect(r.results).toEqual([]);
    }
    for (const p of [helm, walker]) p.ws.close(1000);
  }, 20000);
});
