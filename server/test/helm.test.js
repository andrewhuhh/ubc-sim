import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';
import { seaAt } from '../../src/activities/fishing/offshore.js';
import { CHARTER, DECK, YAW, HELM, HELMED, COASTING, ANCHORED, charterPose, hullPose, homeHull, toWorld, deckAt } from '../../src/world/charterdata.js';
import { Helm, steerHull, STATION, LADDER, ENGINE } from '../../src/player/helm.js';
import { GAIT, GRAVITY } from '../../src/player/movedata.js';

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

/** A Helm on stand-ins for the charters, the deck it stands on and the net: sent holds what it sends. */
function helmOn(on, tid = 5) {
  const poses = [0, 1, 2].map((i) => charterPose(i, 1000)), sent = [];
  const charters = { poses, recs: [null, null, null], local: null, apply(r) { this.recs[r[0]] = r[8] ? r : null; }, reset() {}, world: (i, lx, ly, lz) => { const [x, z] = toWorld(poses[i], lx, lz); return [x, ly, z]; } };
  const helm = new Helm({ charters, aboard: { on }, player: null, avatar: null, net: { tid, kind: 'relay', send: (t, d) => sent.push([t, d]) }, clock: () => 1e6, hint: () => 'E' });
  return { helm, sent };
}

describe('taking the helm again', () => {
  it('offers the helm from the foot of the flybridge ladder, which a normal-gait jump cannot climb', () => {
    expect(GAIT.normal.jump ** 2 / (2 * GRAVITY)).toBeLessThan(CHARTER.cabin[3]);
    const foot = helmOn({ i: 2, lx: 0.2, ly: deckAt(LADDER.lz), lz: LADDER.lz });
    expect(foot.helm.near()).toBe(2);
    foot.helm.target().act();
    expect(foot.sent).toEqual([['helm', [2, 1]]]);
    expect(helmOn({ i: 2, lx: 0, ly: STATION.ly, lz: STATION.lz }).helm.near()).toBe(2);
    expect(helmOn({ i: 2, lx: 0.5, ly: deckAt(-5), lz: -5 }).helm.near()).toBe(-1);
  });

  it('hands the helm back and forth from the ladder foot through the region, at her berth, coasting and anchored away', async () => {
    const room = 'retake-' + crypto.randomUUID().slice(0, 8), i = 1, home = charterPose(i, Date.now() / 1000);
    const foot = (p, lx = 0) => onDeck(i, p, lx, deckAt(LADDER.lz), LADDER.lz);
    const a = await player(room, foot(home).x, foot(home).z, 'Skipper'), b = await player(room, foot(home, 0.6).x, foot(home, 0.6).z, 'Mate');
    let seq = 1;
    const stand = (rec) => {
      const p = hullPose(rec, Date.now());
      a.state(seq, foot(p).a);
      b.state(seq++, foot(p, 0.6).a);
    };
    const take = async (p, rec) => {
      stand(rec);
      await wait(150);
      const n = p.hulls(i).length;
      p.send(['e', 'helm', [i, 1]]);
      return until(() => p.hulls(i)[n]);
    };
    const leave = async (p) => {
      const n = p.hulls(i).length;
      p.send(['e', 'helm', [i, 0]]);
      return until(() => p.hulls(i).slice(n).find((r) => r[9] === 0));
    };
    const first = await take(a, homeHull(i));
    expect([first[1], first[9]]).toEqual([HELMED, a.tid]);
    const s = { x: first[2], z: first[3], a: first[4], v: HELM.top, w: 0 };
    for (let k = 0; k < 20; k++) {
      steerHull(s, 0.1, 1, 0);
      stand([i, HELMED, s.x, s.z, s.a, 0, 0, 0, Date.now(), a.tid]);
      a.send(['e', 'hull', [i, s.x, s.z, s.a, Math.sin(s.a) * s.v, Math.cos(s.a) * s.v, 0]]);
      await wait(100);
    }
    const coast = await leave(a);
    expect(coast[1]).toBe(COASTING);
    const mate = await take(b, coast);
    expect([mate[1], mate[9]]).toEqual([HELMED, b.tid]);
    b.send(['e', 'hull', [i, mate[2], mate[3], mate[4], 0, 0, 0]]);
    await wait(100);
    const rest = await leave(b);
    expect(rest[1]).toBe(ANCHORED);
    expect(Math.hypot(rest[2] - first[2], rest[3] - first[3])).toBeGreaterThan(15);
    await wait(2100);
    const again = await take(a, rest);
    expect([again[1], again[9]]).toEqual([HELMED, a.tid]);
    for (const p of [a, b]) {
      const r = await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all();
      expect(r.results).toEqual([]);
    }
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);
});

describe('the helm with the rod out (AGA-493)', () => {
  it('offers the helm over the rod\'s prompt at the ladder foot and the console, and E puts the rod away and claims', () => {
    for (const on of [{ i: 1, lx: 0, ly: deckAt(LADDER.lz), lz: LADDER.lz }, { i: 1, lx: 0.3, ly: STATION.ly, lz: STATION.lz }]) {
      const { helm, sent } = helmOn(on), order = [];
      const t = helm.rodTarget('Hold LMB to cast', () => order.push('stow'));
      expect(t.prompt).toBe('E Take the helm · Hold LMB to cast');
      t.act();
      order.push(...sent.map((m) => m[0]));
      expect(order).toEqual(['stow', 'helm']);
      expect(sent).toEqual([['helm', [1, 1]]]);
    }
    expect(helmOn({ i: 1, lx: 0.5, ly: deckAt(-4), lz: -4 }).helm.rodTarget('Hold LMB to cast', () => {})).toBe(null);
  });
});

