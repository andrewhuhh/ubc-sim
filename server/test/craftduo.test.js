import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import campus from '../../data/campus.json';
import { SESSION_COOKIE, RT, MODES, writeState, stateBytes, stateSizeAt, readState, stateDrive, regionName } from '../../src/net/protocol.js';
import { CRAFTS, SHAPE, FLIGHT, FLOAT, HELI, CABIN, PARKED, FLOWN, SETTLING, HOME, toWorld, turnTo, restOn } from '../../src/world/craftdata.js';
import { NET } from '../../src/net/craftnet.js';
import { wrap, slopeUnder, support, restAt } from '../../src/world/craftfly.js';
import { BACK } from '../crafts.js';

// Two real client stacks (world/crafts.js, world/craftworld.js with the real terrain and data/campus.json trees,
// player/pilot.js, player/cabin.js, as tools/cabin-check.mjs builds them) against the real Region over the harness's
// sockets. One virtual clock drives the region (its clock, tick, craft sweep and per-connection rate bucket) and both
// clients (serverClock.now() and the frame loop, one fixed step per 60 Hz frame); a pump between them holds every message
// for a set latency with jitter, reorders it and loses a share of the movement states and craft reports.

const ORIGIN = 'https://ubcsim.test';
const DT = 1 / 60, FRAME = 1000 / 60, SEND_HZ = 12, IDLE_HZ = 2;
const SIT = MODES.indexOf('sit'), IDLE = MODES.indexOf('idle');
const CONFIGS = [
  { name: '0 ms', lat: 0, jit: 0, loss: 0, seed: 1 },
  { name: '100 ms ±60', lat: 100, jit: 60, loss: 0.1, seed: 2 },
  { name: '250 ms ±60', lat: 250, jit: 60, loss: 0.1, seed: 3 },
];
const V = { T: 0 };
const results = [];
let M;

const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pct = (xs, p) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const max = (xs) => xs.reduce((m, v) => Math.max(m, v), 0);
const tick0 = () => new Promise((r) => setTimeout(r, 0));
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeAll(async () => {
  const store = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
  };
  const element = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, appendChild() {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, querySelector: () => null, querySelectorAll: () => [], getContext: () => null, width: 1, height: 1 });
  Object.assign(globalThis, {
    window: globalThis, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, localStorage: store(), sessionStorage: store(), requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    document: { createElement: () => element(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: element(), documentElement: element() },
  });
  if (!globalThis.location) globalThis.location = new URL('http://localhost/');
  // The game's files come from the Worker's static assets (wrangler.jsonc assets: the repository root).
  const net = globalThis.fetch;
  globalThis.fetch = (u, o) => (/^[a-z]+:/i.test(String(u)) ? net(u, o) : env.ASSETS.fetch('http://assets.local/' + String(u)));
  // workerd compiles no WebAssembly from bytes; the chunk decoder (meshopt) that loads it is never used here.
  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = () => new Promise(() => {});
  try {
    const T = await import('../../src/world/terrain.js');
    await T.loadTerrain('data/terrain.bin');
    const THREE = await import('three');
    const { Physics } = await import('../../src/world/physics.js');
    const { Crafts } = await import('../../src/world/crafts.js');
    const { CraftWorld } = await import('../../src/world/craftworld.js');
    const { Pilot } = await import('../../src/player/pilot.js');
    const { Cabin } = await import('../../src/player/cabin.js');
    const { seatRoot } = await import('../../src/player/craftpose.js');
    const { seaAt } = await import('../../src/activities/fishing/offshore.js');
    M = { THREE, heightAt: T.heightAt, Physics, Crafts, CraftWorld, Pilot, Cabin, seatRoot, seaAt, physics: new Physics({ buildings: campus.buildings }) };
  } finally {
    WebAssembly.instantiate = instantiate;
  }
}, 120000);

afterAll(() => {
  if (!results.length) return;
  console.log('\ncraftduo results\n' + results.map((r) => Object.entries(r).map(([k, v]) => k + ': ' + (typeof v === 'number' ? r2(v) : v)).join(' | ')).join('\n'));
});

/** One client stack, as main.js wires it: Crafts + CraftWorld + Pilot + Cabin, a fake player and avatar, and net. */
function stack(name) {
  const { THREE } = M;
  const crafts = new M.Crafts({ scene: new THREE.Scene() });
  const world = new M.CraftWorld({ trees: campus.trees, physics: M.physics, poses: crafts.poses, players: () => [] });
  crafts.env = world;
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, seat: null, deck: null };
  const C = { name, P, crafts, world, link: null, room: null, peers: new Map(), steers: new Map(), toasts: [], teleported: [], inbox: [], events: [], sentAt: -1e9, last: null, seen: new Map(), heardFrom: new Map() };
  const clock = () => V.T;
  C.net = {
    get tid() {
      return C.link?.open ? C.link.tid : 0;
    },
    peers: C.peers,
    send: (type, data) => C.room?.up(C, JSON.stringify([0, ['e', String(type), data ?? null]]), type === 'craft'),
    steer: (id, fn) => (fn ? C.steers.set(id, fn) : C.steers.delete(id)),
  };
  C.avatar = { root: new THREE.Object3D(), queue() {} };
  C.pilot = new M.Pilot({ crafts, world, net: C.net, clock });
  C.cabin = new M.Cabin({
    crafts, world, pilot: C.pilot, player: P, avatar: C.avatar, net: C.net, clock, toast: (t) => C.toasts.push(t), tips: null, hint: () => '[E]', swapHint: () => '[U]',
    teleport: (x, z) => { C.teleported.push([x, z]); P.pos.set(x, M.heightAt(x, z), z); }, openGround: () => true, nearestOpen: (x, z) => ({ x, z }),
  });
  return C;
}

/** A movement state as net.js packs it: [1][state]. */
function stateBuf(C, s) {
  const a = [Math.round(V.T) % 4294967296, r2(s.x), r2(s.y), r2(s.z), r2(wrap(s.heading)), s.mode, 0, 0, s.drive, s.pose];
  const buf = new ArrayBuffer(1 + stateBytes(a)), dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}

/** net.update's sending: 12 Hz while moving, 2 Hz otherwise; mode 'sit' and drive P.deck in a seat (multiplayer.js). */
function sendState(C) {
  const P = C.P, cur = { x: P.pos.x, y: P.pos.y, z: P.pos.z, heading: P.heading, mode: P.seat ? SIT : IDLE, drive: P.deck ? [...P.deck] : null, pose: P.seat ? 1 : 0 };
  const l = C.last, moved = !l || Math.hypot(cur.x - l.x, cur.y - l.y, cur.z - l.z) > 0.02 || Math.abs(wrap(cur.heading - l.heading)) > 0.02 || cur.mode !== l.mode || cur.pose !== l.pose;
  if (V.T - C.sentAt < 1000 / (moved ? SEND_HZ : IDLE_HZ)) return;
  C.sentAt = V.T;
  C.last = cur;
  C.room.up(C, stateBuf(C, cur), true);
}

const driveOf = (d) => (Array.isArray(d) && d.length >= 5 && d.slice(0, 5).every(Number.isFinite) ? d.slice(0, Number.isFinite(d[5]) ? 6 : 5) : null);

/** A message from the region reaches client C: events go where main.js routes them, movement to its peers. */
function hear(C, data) {
  if (typeof data !== 'string') {
    const dv = new DataView(data);
    if (dv.getUint8(0) !== 1) return;
    for (let o = 1; o + 2 < dv.byteLength;) {
      const tid = dv.getUint16(o, true), size = stateSizeAt(dv, o + 2);
      if (!size) break;
      const a = readState(dv, o + 2);
      const peer = C.peers.get(tid) || { id: tid, state: null };
      peer.state = { x: a[1], y: a[2], z: a[3], heading: a[4], mode: MODES[a[5]], drive: driveOf(a[8]) };
      C.peers.set(tid, peer);
      C.heardFrom.set(tid, V.T);
      o += 2 + size;
    }
    return;
  }
  const m = JSON.parse(data);
  if (m[0] === '-') C.peers.delete(m[1]);
  if (m[0] !== 0 || !Array.isArray(m[1]) || m[1][0] !== 'e') return;
  const [, type, d] = m[1];
  C.events.push([V.T, type, d]);
  if (type === 'craft' && Array.isArray(d)) C.cabin.heardCraft(d, V.T);
  else if (type === 'crafts' && Array.isArray(d)) for (const r of d) C.cabin.heardCraft(r, V.T);
  else if (type === 'crew') C.cabin.heardCrew(d, V.T);
  else if (type === 'cabin') C.cabin.heardBack(d);
}

/** One frame of client C (main.js order): the fixed step's cabin.hold, cabin.frame and sync, then the movement state. */
function frame(C, keys = {}) {
  if (!C.link?.open) return;
  C.cabin.hold(keys.fwd || 0, keys.side || 0, !!keys.sprint, !!keys.jump, !!keys.crouch);
  C.cabin.frame(V.T, DT, true, C.peers, C.P.pos, false);
  C.cabin.sync(C.net);
  for (const [id, fn] of C.steers) {
    const p = C.peers.get(id), f = p?.state && fn();
    if (f) Object.assign(p.state, f);
  }
  sendState(C);
}

/** A region room with the pump: latency, jitter, reordering and loss both ways, and the virtual clock it drives. */
class Room {
  constructor(cfg) {
    this.cfg = cfg;
    this.name = 'duo-' + crypto.randomUUID().slice(0, 8);
    this.stub = env.REGION.get(env.REGION.idFromName(regionName(this.name)));
    this.rand = rng(cfg.seed);
    this.ups = [];
    this.seq = 0;
    this.upSent = 0;
    this.upSeen = 0;
    this.clients = [];
    this.log = { flags: [], refused: [], dropped: [] };
    this.lost = { up: 0, down: 0, n: 0 };
    this.hooks = [];
  }

  in(fn) {
    return runInDurableObject(this.stub, fn);
  }

  /** Puts the region on the virtual clock: its clock, its tick and craft sweep (run by the pump), and its rate bucket; logs flags, refused reports and dropped cabin states. */
  async open() {
    V.T = Math.round(Date.now());
    this.nextTick = V.T;
    this.nextSweep = V.T;
    const log = this.log;
    await this.in((r) => {
      r.clock = () => V.T;
      r.schedule = () => {};
      clearTimeout(r.timer);
      r.timer = null;
      r.crafts.watch = () => {};
      r.got = 0;
      const take = r.take.bind(r), send = r.send.bind(r), flag = r.flag.bind(r), refuse = r.crafts.refuse.bind(r.crafts), state = r.crafts.state.bind(r.crafts);
      r.take = (c) => {
        r.got++;
        if (c.vt !== undefined) c.filled = Date.now() - (V.T - c.vt);
        c.vt = V.T;
        return take(c);
      };
      r.send = (c, d) => {
        c.sent = (c.sent || 0) + 1;
        send(c, d);
      };
      r.flag = (c, kind, detail) => {
        log.flags.push({ tid: c.tid, kind, detail, t: V.T });
        flag(c, kind, detail);
      };
      r.crafts.refuse = (c, i, now, kind, detail) => {
        log.refused.push({ tid: c.tid, i, kind, detail, t: now });
        refuse(c, i, now, kind, detail);
      };
      r.crafts.state = (c, dv, now) => {
        const ok = state(c, dv, now);
        if (!ok) log.dropped.push({ tid: c.tid, t: now, seat: stateDrive(dv, 1, 2), held: c.cabin?.k ?? null });
        return ok;
      };
    });
    return this;
  }

  delay(lossy) {
    const { lat, jit } = this.cfg;
    return Math.max(0, lat + (jit && lossy ? (this.rand() * 2 - 1) * jit : 0));
  }

  lose(lossy) {
    return lossy && this.cfg.loss > 0 && this.rand() < this.cfg.loss;
  }

  /** Client C sends data; lossy for movement states and craft reports. Reliable messages keep their order. */
  up(C, data, lossy) {
    if (!C.link?.open) return;
    this.lost.n++;
    if (this.lose(lossy)) return void this.lost.up++;
    let at = V.T + this.delay(lossy);
    if (!lossy) at = C.link.upAt = Math.max(at, C.link.upAt || 0);
    this.ups.push({ at, seq: this.seq++, link: C.link, data });
  }

  /** Connects client C over a harness socket at its P.pos (again: the same account on a new socket). */
  async connect(C, name, again = null) {
    const c = again?.c || client(ORIGIN);
    const account = again?.account || (await c.call('POST', '/api/session')).data.account.id;
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + this.name, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
    const ws = res.webSocket;
    const link = { ws, c, account, tid: 0, open: true, raw: [], bin: 0, stamped: 0, upAt: 0 };
    ws.accept();
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string' && e.data.startsWith('["w",')) link.tid = JSON.parse(e.data)[1];
      else if (typeof e.data === 'string') link.raw.push(e.data);
      else {
        const k = link.raw.push(null) - 1;
        link.bin++;
        e.data.arrayBuffer().then((b) => {
          link.raw[k] = b;
          link.bin--;
        });
      }
    });
    for (let n = 0; !link.tid; n++) {
      if (n > 5000) throw new Error('no welcome');
      await tick0();
    }
    C.link = link;
    C.room = this;
    C.sentAt = -1e9;
    C.last = null;
    C.peers.clear();
    C.cabin.reset();
    if (!this.clients.includes(C)) this.clients.push(C);
    const P = C.P;
    ws.send(JSON.stringify([0, ['h', 'id-' + name + '-' + link.tid, name, { top: 'tee' }, [0, r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), 0, IDLE, 0, 0], 0, null, 1]]));
    this.upSent++;
    await this.sync(true);
    return link;
  }

  /** Closes client C's socket and waits for the region to drop it. */
  async disconnect(C) {
    const tid = C.link.tid;
    C.link.open = false;
    C.link.ws.close(1000);
    this.ups = this.ups.filter((u) => u.link !== C.link);
    for (let n = 0; await this.in((r) => r.conns.has(tid)); n++) {
      if (n > 5000) throw new Error('never dropped');
      await tick0();
    }
    await this.sync(true);
  }

  /** The region's side of one frame: due messages go over the sockets, then (once it has them all) its tick and sweep when due; what it sent is stamped now. */
  async sync(force = false) {
    const due = this.ups.filter((u) => u.at <= V.T).sort((a, b) => a.at - b.at || a.seq - b.seq);
    if (due.length) {
      this.ups = this.ups.filter((u) => u.at > V.T);
      for (const u of due) if (u.link.open) {
        u.link.ws.send(u.data);
        this.upSent++;
      }
    }
    const tick = V.T >= this.nextTick, sweep = V.T >= this.nextSweep;
    if (!force && !due.length && !tick && !sweep) return;
    if (tick) this.nextTick += RT.tick;
    if (sweep) this.nextSweep += 500;
    const want = this.upSent;
    let counts = null;
    for (let n = 0; !counts; n++) {
      if (n > 20000) throw new Error('region never took ' + want + ' messages');
      counts = await this.in((r) => {
        if (r.got < want) return null;
        if (tick) r.tick();
        if (sweep) r.crafts.sweep(V.T);
        return [...r.conns.values()].map((c) => [c.tid, c.sent || 0]);
      });
      if (!counts) await tick0();
    }
    const sent = new Map(counts);
    for (const C of this.clients) {
      const l = C.link;
      if (!l?.open) continue;
      const need = sent.get(l.tid) ?? 0;
      for (let n = 0; l.raw.length < need || l.bin; n++) {
        if (n > 20000) throw new Error(C.name + ' never got ' + need + ' messages');
        await tick0();
      }
      for (; l.stamped < l.raw.length; l.stamped++) {
        const data = l.raw[l.stamped];
        const lossy = typeof data !== 'string' || /^\[0,\["e","craft",\[\d+,1,/.test(data);
        this.lost.n++;
        if (this.lose(lossy)) {
          this.lost.down++;
          continue;
        }
        C.inbox.push({ at: V.T + this.delay(lossy), seq: this.seq++, data });
      }
    }
  }

  /** One frame of virtual time: due messages reach each client, each client runs its frame, the region its share. */
  async step(keys = {}) {
    V.T += FRAME;
    for (const C of this.clients) {
      if (!C.link?.open) continue;
      const due = C.inbox.filter((m) => m.at <= V.T).sort((a, b) => a.at - b.at || a.seq - b.seq);
      if (due.length) C.inbox = C.inbox.filter((m) => m.at > V.T);
      for (const m of due) hear(C, m.data);
      frame(C, keys[C.name]);
    }
    for (const h of this.hooks) h();
    await this.sync();
  }

  /** Runs frames with keys(frame) until done() or n frames. Returns the frames run. */
  async run(n, keys = () => ({}), done = null) {
    for (let k = 0; k < n; k++) {
      if (done?.()) return k;
      await this.step(keys(k));
    }
    if (!done || done()) return n;
    throw new Error('ran ' + n + ' frames without getting there');
  }

  /** The region's view: records, seats, and each connection's cabin and position. */
  peek() {
    return this.in((r) => ({ recs: r.crafts.recs.map((h) => h && [...h]), seats: r.crafts.seats.map((s) => [...s]), conns: Object.fromEntries([...r.conns.values()].map((c) => [c.tid, { pos: c.pos && { ...c.pos }, cabin: c.cabin && { ...c.cabin } }])) }));
  }

  close() {
    for (const C of this.clients) if (C.link?.open) {
      C.link.open = false;
      C.link.ws.close(1000);
    }
  }
}

/** Where door d of craft i stands as client C draws it. */
function doorAt(C, i, d) {
  const D = SHAPE[CRAFTS[i].kind].doors[d];
  return toWorld(C.crafts.poses[i], D.lx, D.ly, D.lz);
}

/** Two players at craft i's doors (A at the controls' door, B at door db), connected and settled. */
async function pair(cfg, i, db) {
  const R = await new Room(cfg).open();
  const A = stack('A'), B = stack('B');
  for (const [C, d] of [[A, 0], [B, db]]) {
    C.crafts.update(V.T, C.P.pos);
    C.P.pos.set(...doorAt(C, i, d));
    C.crafts.update(V.T, C.P.pos);
  }
  await R.connect(A, 'Ace');
  await R.connect(B, 'Bea');
  await R.run(30);
  return { R, A, B };
}

/** Boards A at the controls and B in seat `seat` through cabin.target().act() (and the passenger key), each on the region's grant. */
async function board(R, A, B, i, seat) {
  const ta = A.cabin.target();
  expect(ta?.prompt).toMatch(/Fly the/);
  ta.act();
  await R.run(120, () => ({}), () => A.cabin.on?.seat === 0 && A.pilot.on === i && B.cabin.crew[i][0] === A.link.tid);
  const tb = B.cabin.target();
  if (!tb) { const p = B.crafts.poses[i]; console.log('DBG', JSON.stringify({ speed: B.crafts.speed, pose: p, P: B.P.pos, door: doorAt(B, i, 0), vis: B.crafts.models[i].root.visible, crew: B.cabin.crew[i], rec: B.crafts.recs[i], home: B.crafts.homeY })); }
  expect(tb?.prompt).toMatch(/Board the/);
  tb.act();
  await R.run(120, () => ({}), () => !!B.cabin.on);
  if (B.cabin.on.seat !== seat) {
    expect(B.cabin.swap()).toBe(true);
    await R.run(120, () => ({}), () => B.cabin.on?.seat === seat);
  }
  await R.run(120, () => ({}), () => A.cabin.crew[i][seat] === B.link.tid);
  // A draws B from B's relayed movement state, which can trail the crew news (2 Hz at rest, a lost one): wait for the new seat's.
  await R.run(120, () => ({}), () => A.peers.get(B.link.tid)?.state?.drive?.[2] === seat);
  const want = SHAPE[CRAFTS[i].kind].seats.map((_, k) => (k === 0 ? A.link.tid : k === seat ? B.link.tid : 0));
  const held = await R.peek(), server = held.seats[i];
  expect(Math.abs(held.recs[i][3] - A.crafts.homeY[i])).toBeLessThan(0.01);
  expect(A.cabin.crew[i]).toEqual(want);
  expect(B.cabin.crew[i]).toEqual(want);
  expect(server).toEqual(want);
  expect(B.cabin.on).toEqual({ i, seat });
  expect(B.P.deck?.slice(0, 3)).toEqual([i, CABIN, seat]);
}

/**
 * Per frame while A flies craft i with B in seat `seat`: B's drawn craft against A's drawn pose NET.delay ms earlier (and
 * against it NET.delay + the uplink latency earlier), B's body against its seat on B's craft, and A's drawing of B
 * (cabin.place from B's relayed state) against B's seat on A's craft.
 */
function measure(R, A, B, i, seat) {
  const kind = CRAFTS[i].kind, hist = [], m = { err: [], lagErr: [], head: [], body: 0, view: 0, viewN: 0, gap: 0, wrapped: false, hits: 0, frames: 0, top: 0 };
  const back = Math.round(NET.delay / FRAME), lag = Math.round((NET.delay + R.cfg.lat) / FRAME);
  let lastA = null;
  R.hooks.push(() => {
    if (A.pilot.on !== i || B.cabin.on?.i !== i) return;
    const a = A.crafts.poses[i];
    hist.push({ x: a.x, y: a.y, z: a.z, a: a.a });
    m.frames++;
    m.top = Math.max(m.top, Math.hypot(A.pilot.s.vx, A.pilot.s.vz));
    if (lastA !== null && Math.abs(A.pilot.s.a - lastA) > Math.PI) m.wrapped = true;
    lastA = A.pilot.s.a;
    const b = B.crafts.poses[i];
    if (hist.length > back) {
      const h = hist[hist.length - 1 - back];
      m.err.push(Math.hypot(b.x - h.x, b.y - h.y, b.z - h.z));
      m.head.push(Math.abs(turnTo(h.a, b.a)));
    }
    if (hist.length > lag) {
      const h = hist[hist.length - 1 - lag];
      m.lagErr.push(Math.hypot(b.x - h.x, b.y - h.y, b.z - h.z));
    }
    const r = M.seatRoot(kind, seat), [wx, wy, wz] = toWorld(b, r.x, r.y, r.z), q = B.avatar.root.position;
    m.body = Math.max(m.body, Math.hypot(q.x - wx, q.y - wy, q.z - wz));
    const pb = A.peers.get(B.link.tid);
    if (pb?.state?.drive) {
      const out = A.cabin.place(pb, {}), d = pb.state.drive, rr = M.seatRoot(kind, d[2]), [vx, vy, vz] = toWorld(a, rr.x, rr.y, rr.z);
      m.view = Math.max(m.view, out ? Math.hypot(out.x - vx, out.y - vy, out.z - vz) : Infinity);
      if (d[0] !== i || d[1] !== CABIN || d[2] !== seat) m.view = Infinity;
      m.viewN++;
    }
    m.gap = Math.max(m.gap, V.T - (A.heardFrom.get(B.link.tid) ?? -Infinity));
  });
  return m;
}

/**
 * For these players: every craft flag, every refused craft report, and the cabin states the region dropped, apart from
 * those naming a seat they had just left for another (sent before the change reached them: `stale`).
 */
function refusals(R, tids) {
  const mine = R.log.dropped.filter((f) => tids.includes(f.tid)), stale = mine.filter((f) => f.held !== null && f.seat !== f.held);
  return { flags: R.log.flags.filter((f) => tids.includes(f.tid) && /^craft_/.test(f.kind)), refused: R.log.refused.filter((f) => tids.includes(f.tid)), dropped: mine.filter((f) => !stale.includes(f)), stale };
}

const forward = (s) => s.vx * Math.sin(s.a) + s.vz * Math.cos(s.a);

/** Helicopter autopilot: toward (x, z) at most maxU m/s with the pedals and cyclic, holding altitude alt with the collective (Space/C). */
function heliTo(s, x, z, alt, maxU = 30) {
  const dx = x - s.x, dz = z - s.z, dist = Math.hypot(dx, dz), err = turnTo(s.a, Math.atan2(dx, dz));
  const want = dist < 1 ? 0 : Math.min(maxU, dist * 0.3) * Math.max(0, Math.cos(err)) ** 2, u = forward(s);
  const stop = s.y + (s.vy * Math.abs(s.vy)) / (2 * 8);
  return { fwd: clamp(want / FLIGHT[1].top + (want - u) / 8, -1, 1), side: dist < 3 ? 0 : clamp(-err * 2, -1, 1), jump: stop < alt - 0.3, crouch: stop > alt + 0.3, dist };
}

/** A whole helicopter flight by A: up to +60 m, out, a right turn across ±π, back, a hover, down onto the pad. */
async function heliFlight(R, A) {
  const s = () => A.pilot.s, home = CRAFTS[HELI].home, pad = A.crafts.homeY[HELI], a0 = home.a * Math.PI / 180;
  const out = { x: home.x + Math.sin(a0) * 450, z: home.z + Math.cos(a0) * 450 };
  const keys = (k) => ({ A: k });
  await R.run(60 * 20, () => keys({ jump: true }), () => s().y >= pad + 60);
  await R.run(60 * 40, () => keys(heliTo(s(), out.x, out.z, pad + 70, 40)), () => Math.hypot(s().x - out.x, s().z - out.z) < 40);
  const back = Math.atan2(home.x - out.x, home.z - out.z);
  await R.run(60 * 20, () => keys({ fwd: 0.6, side: 1, ...heliTo(s(), s().x, s().z, pad + 70), fwd: 0.6, side: 1 }), () => Math.abs(turnTo(s().a, back)) < 0.25);
  await R.run(60 * 60, () => keys(heliTo(s(), home.x, home.z, pad + 70, 40)), () => Math.hypot(s().x - home.x, s().z - home.z) < 1.5 && Math.hypot(s().vx, s().vz) < 0.5);
  await R.run(60 * 5, () => keys(heliTo(s(), home.x, home.z, pad + 70, 5)));
  await R.run(60 * 60, () => keys({ ...heliTo(s(), home.x, home.z, pad - 50, 3), jump: false, crouch: true }), () => s().onGround);
  await R.run(60 * 3, () => keys({}));
}

/** A floatplane flight by A: the take-off run, a climb to 40 m, a left turn back across ±π, a descent and a water landing. */
async function planeFlight(R, A) {
  const s = () => A.pilot.s, home = CRAFTS[FLOAT].home, water = A.crafts.homeY[FLOAT], a0 = home.a * Math.PI / 180;
  const fly = (alt, vmin, vmax, side = null, sink = 4) => {
    const S = s(), u = Math.max(forward(S), 1), vy = clamp((alt - S.y) * 0.4, -sink, 5), pt = Math.asin(clamp(-vy / u, -0.3, 0.3));
    return { fwd: clamp((pt - S.pitch) * 4, -1, 1), side: side ?? 0, sprint: u < vmin, crouch: u > vmax };
  };
  await R.run(60 * 60, () => ({ A: { sprint: true, fwd: forward(s()) > 24 ? -1 : 0 } }), () => !s().onWater && s().y > water + 3);
  await R.run(60 * 40, () => ({ A: fly(water + 40, 38, 42) }), () => s().y > water + 35 && Math.hypot(s().x - home.x, s().z - home.z) > 700);
  const back = wrap(a0 + Math.PI);
  await R.run(60 * 30, () => ({ A: fly(water + 40, 36, 40, -1) }), () => Math.abs(turnTo(s().a, back)) < 0.2 && Math.abs(turnTo(s().a, Math.atan2(home.x - s().x, home.z - s().z))) < 0.3);
  const steer = () => clamp(turnTo(s().a, Math.atan2(home.x - s().x, home.z - s().z)) * -2, -1, 1) * 0.5;
  await R.run(60 * 60, () => ({ A: fly(water + 40, 36, 40, steer()) }), () => Math.hypot(s().x - home.x, s().z - home.z) < 500);
  await R.run(60 * 90, () => ({ A: { ...fly(water - 2, 30, 33, steer(), s().y - water < 4 ? 0.8 : 2.2) } }), () => s().onWater);
  await R.run(60 * 60, () => ({ A: { crouch: true } }), () => A.pilot.resting());
  await R.run(60 * 2, () => ({ A: { crouch: true } }));
}

function report(cfg, scenario, m, R, A, B) {
  const ref = refusals(R, [A.link.tid, B.link.tid]);
  const row = {
    config: cfg.name, scenario, frames: m.frames, topSpeed: m.top, errP95: pct(m.err, 0.95), errMax: max(m.err), lagErrP95: pct(m.lagErr, 0.95), lagErrMax: max(m.lagErr), headMax: max(m.head),
    bodyMax: m.body, viewMax: m.view, viewN: m.viewN, gapMs: m.gap, wrapped: String(m.wrapped), flags: ref.flags.length, refused: ref.refused.length, dropped: ref.dropped.length, stale: ref.stale.length, lostUp: R.lost.up, lostDown: R.lost.down,
  };
  results.push(row);
  return { row, ref };
}

/** Error bound for B's drawn craft against A's NET.delay ms earlier: the uplink latency and jitter at the fastest speed flown, plus 3 m. */
const bound = (cfg, m) => m.top * (cfg.lat + cfg.jit) / 1000 + 3;

describe('two clients fly a craft through the real region', () => {
  for (const cfg of CONFIGS) {
    it('helicopter with a passenger, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, HELI, 1);
      await board(R, A, B, HELI, 2);
      const m = measure(R, A, B, HELI, 2);
      await heliFlight(R, A);
      const { row, ref } = report(cfg, 'heli', m, R, A, B);
      console.log(JSON.stringify(row));
      expect(m.wrapped).toBe(true);
      expect(A.pilot.s.hits).toBe(0);
      expect(row.errMax).toBeLessThan(bound(cfg, m));
      expect(m.body).toBeLessThan(1e-6);
      expect(m.view).toBeLessThan(1e-6);
      expect(m.viewN).toBeGreaterThan(m.frames * 0.9);
      expect(ref.flags).toEqual([]);
      expect(ref.refused).toEqual([]);
      expect(ref.dropped).toEqual([]);
      expect(A.cabin.resting(HELI)).toBe(true);
      const rec = (await R.peek()).recs[HELI];
      expect(Math.hypot(rec[2] - A.pilot.s.x, rec[4] - A.pilot.s.z)).toBeLessThan(0.05);
      R.close();
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('floatplane off the water and back with a passenger, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, FLOAT, 0);
      await board(R, A, B, FLOAT, 2);
      const m = measure(R, A, B, FLOAT, 2);
      await planeFlight(R, A);
      const { row, ref } = report(cfg, 'plane', m, R, A, B);
      console.log(JSON.stringify(row));
      expect(A.pilot.s.hits).toBe(0);
      expect(M.seaAt(A.pilot.s.x, A.pilot.s.z)).toBeTruthy();
      expect(row.errMax).toBeLessThan(bound(cfg, m));
      expect(m.body).toBeLessThan(1e-6);
      expect(m.view).toBeLessThan(1e-6);
      expect(m.viewN).toBeGreaterThan(m.frames * 0.9);
      expect(ref.flags).toEqual([]);
      expect(ref.refused).toEqual([]);
      expect(ref.dropped).toEqual([]);
      R.close();
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('helicopter into the tree line and down hard onto the ground, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, HELI, 1);
      await board(R, A, B, HELI, 2);
      const s = () => A.pilot.s, home = CRAFTS[HELI].home, pad = A.crafts.homeY[HELI];
      let tree = null;
      for (const l of A.world.crowns.values()) for (const o of l) {
        const d = Math.hypot(o.x - home.x, o.z - home.z);
        if (!tree || d < tree.d) tree = { ...o, d };
      }
      const alt = clamp(tree.y0 + 4, pad + 8, tree.y1 - 3), b = Math.atan2(tree.x - home.x, tree.z - home.z);
      const depth = (st) => A.world.hit(st)?.depth ?? 0;
      const drawn = (C) => ({ ...C.crafts.poses[HELI], i: HELI, kind: HELI });
      const out = { tree: r2(tree.d), alt: r2(alt - pad), hits: [], depth: [], drawnDepth: [], min: Infinity };
      const yaw = (a) => ({ fwd: clamp(-forward(s()) / 8, -1, 1), side: clamp(-turnTo(s().a, a) * 2, -1, 1), jump: s().y < alt - 0.5, crouch: s().y > alt + 0.5 });
      const shove = (a, v) => () => {
        if (s().hits > out.n && R.after-- <= 0) return { A: {} };
        s().vx = Math.sin(a) * v;
        s().vz = Math.cos(a) * v;
        return { A: { jump: s().y < alt - 0.5, crouch: s().y > alt + 0.5 } };
      };
      // Up over the pad to the crowns' height, then into the nearest tree side on (the script slides it at 12 m/s) and
      // nose first, each held in contact for a second and let go to recover.
      await R.run(60 * 30, () => ({ A: { jump: s().y < alt - 0.5 } }), () => s().y >= alt - 0.5);
      for (const [name, face] of [['side', b + Math.PI / 2], ['nose', b]]) {
        await R.run(60 * 40, () => ({ A: heliTo(s(), home.x, home.z, alt, 4) }), () => Math.hypot(s().x - home.x, s().z - home.z) < 2 && Math.hypot(s().vx, s().vz) < 0.5);
        await R.run(60 * 20, () => ({ A: yaw(face) }), () => Math.abs(turnTo(s().a, face)) < 0.05 && Math.hypot(s().vx, s().vz) < 0.3 && Math.abs(s().w) < 0.05);
        out.n = s().hits;
        R.after = 60;
        await R.run(60 * 10, shove(b, 12), () => s().hits > out.n && R.after <= 0);
        out.hits.push(name + ' ' + (s().hits - out.n));
        await R.run(60 * 4, () => ({ A: {} }));
        out.depth.push(depth(s()));
        out.drawnDepth.push(depth(drawn(B)));
      }
      // Back over the pad and straight down into the ground at the fastest sink.
      await R.run(60 * 40, () => ({ A: heliTo(s(), home.x, home.z, pad + 12, 10) }), () => Math.hypot(s().x - home.x, s().z - home.z) < 1 && Math.hypot(s().vx, s().vz) < 0.3);
      out.n = s().hits;
      await R.run(60 * 10, () => {
        s().vy = -FLIGHT[HELI].sink;
        out.min = Math.min(out.min, s().y - pad);
        return { A: { crouch: true } };
      }, () => s().hits > out.n);
      out.hits.push('ground ' + (s().hits - out.n));
      await R.run(60 * 30, () => {
        out.min = Math.min(out.min, s().y - pad);
        return { A: { crouch: true } };
      }, () => s().onGround);
      await R.run(60 * 3, () => ({ A: {} }));
      out.depth.push(depth(s()));
      out.drawnDepth.push(depth(drawn(B)));
      const ref = refusals(R, [A.link.tid, B.link.tid]), rec = (await R.peek()).recs[HELI];
      const row = { config: cfg.name, scenario: 'collide', tree: out.tree, alt: out.alt, hits: out.hits.join(', '), depthMax: max(out.depth), drawnDepthMax: max(out.drawnDepth), lowest: out.min, flags: ref.flags.length, refused: ref.refused.length, dropped: ref.dropped.length, stale: ref.stale.length };
      results.push(row);
      console.log(JSON.stringify(row));
      expect(out.hits.every((h) => !/ 0$/.test(h))).toBe(true);
      expect(max(out.depth)).toBeLessThanOrEqual(0.05);
      expect(max(out.drawnDepth)).toBeLessThanOrEqual(0.05);
      expect(out.min).toBeGreaterThan(-0.05);
      expect(ref.flags).toEqual([]);
      expect(ref.refused).toEqual([]);
      expect(ref.dropped).toEqual([]);
      expect(rec[13]).toBe(A.link.tid);
      expect(Math.hypot(rec[2] - s().x, rec[3] - s().y, rec[4] - s().z)).toBeLessThan(0.05);
      expect(B.cabin.on).toEqual({ i: HELI, seat: 2 });
      R.close();
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('a pilot dropping mid-air settles the craft for the passenger, who flies on; the pilot comes back, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, HELI, 1);
      await board(R, A, B, HELI, 2);
      const s = () => A.pilot.s, home = CRAFTS[HELI].home, pad = A.crafts.homeY[HELI];
      await R.run(60 * 20, () => ({ A: { jump: true } }), () => s().y >= pad + 30);
      await R.run(60 * 2, () => ({ A: { ...heliTo(s(), home.x + 30, home.z, pad + 30, 2) } }));
      const flying = (await R.peek()).recs[HELI];
      expect(flying[1]).toBe(FLOWN);
      const gone = V.T, old = A.link;
      await R.disconnect(A);
      const after = await R.peek();
      const settling = after.recs[HELI];
      expect(settling[1]).toBe(SETTLING);
      expect(settling[13]).toBe(0);
      expect(after.seats[HELI]).toEqual([0, 0, B.link.tid, 0, 0]);
      const g = settling[14];
      expect(Math.abs(g - pad)).toBeLessThan(0.5);
      await R.run(60 * 5, () => ({}), () => B.crafts.recs[HELI]?.[1] === SETTLING);
      expect(B.cabin.crew[HELI]).toEqual([0, 0, B.link.tid, 0, 0]);
      const ms = Math.max(6, (settling[3] - g) / 4) * 1000;
      const m = { body: 0, frames: 0 };
      R.hooks.push(() => {
        const r = M.seatRoot(HELI, 2), [x, y, z] = toWorld(B.crafts.poses[HELI], r.x, r.y, r.z), q = B.avatar.root.position;
        if (B.cabin.on?.seat === 2) m.body = Math.max(m.body, Math.hypot(q.x - x, q.y - y, q.z - z));
        m.frames++;
      });
      await R.run(Math.ceil((ms + 1500) / FRAME));
      const parked = (await R.peek()).recs[HELI];
      expect(parked[1]).toBe(PARKED);
      expect(parked[3]).toBe(g);
      expect(B.crafts.recs[HELI][1]).toBe(PARKED);
      expect(Math.abs(B.crafts.poses[HELI].y - g)).toBeLessThan(0.01);
      expect(Math.hypot(B.crafts.poses[HELI].x - parked[2], B.crafts.poses[HELI].z - parked[4])).toBeLessThan(0.01);
      expect(B.cabin.on).toEqual({ i: HELI, seat: 2 });
      expect(m.body).toBeLessThan(1e-6);
      // Nobody despawns an occupied craft: a sweep long past HOME.ms leaves it parked with its passenger.
      const later = await R.in((r) => ({ rec: [...r.crafts.sweep(V.T + HOME.ms * 2) ?? r.crafts.rec(HELI)], seats: [...r.crafts.seats[HELI]] }));
      expect(later.rec[1]).toBe(PARKED);
      expect(later.seats).toEqual([0, 0, B.link.tid, 0, 0]);
      // The passenger takes the controls and flies.
      B.cabin.claim(HELI, 0);
      await R.run(120, () => ({}), () => B.pilot.on === HELI);
      expect(B.cabin.on).toEqual({ i: HELI, seat: 0 });
      const t = B.pilot.s;
      await R.run(60 * 4, () => ({ B: { jump: true } }));
      await R.run(60 * 3, () => ({ B: { fwd: 0.4, side: 0.3 } }));
      const flown = (await R.peek()).recs[HELI];
      expect(flown[1]).toBe(FLOWN);
      expect(flown[13]).toBe(B.link.tid);
      expect(flown[3]).toBeGreaterThan(g + 10);
      expect(Math.hypot(flown[2] - t.x, flown[4] - t.z)).toBeLessThan(Math.hypot(t.vx, t.vz) * (cfg.lat + cfg.jit + 200) / 1000 + 0.5);
      // The old pilot reloads within BACK.ms: told where they were (their seat has a new pilot), and the client lands them there.
      expect(V.T - gone).toBeLessThan(BACK.ms);
      A.P.pos.set(home.x + 40, pad, home.z);
      await R.connect(A, 'Ace', old);
      await R.run(120, () => ({}), () => A.teleported.length > 0);
      const told = A.events.find((e) => e[1] === 'cabin')[2];
      expect(told[0]).toBe(-1);
      expect(A.teleported[0]).toEqual([told[1], told[2]]);
      expect(A.cabin.on).toBe(null);
      expect(A.cabin.crew[HELI][0]).toBe(B.link.tid);
      const ref = refusals(R, [A.link.tid, old.tid, B.link.tid]);
      const row = { config: cfg.name, scenario: 'drop', settleMs: ms, g: r2(g - pad), parkedAt: r2(parked[3] - pad), bodyMax: m.body, newPilotY: r2(flown[3] - pad), told: JSON.stringify(told), flags: ref.flags.length, refused: ref.refused.length, dropped: ref.dropped.length, stale: ref.stale.length };
      results.push(row);
      console.log(JSON.stringify(row));
      expect(ref.flags).toEqual([]);
      expect(ref.refused).toEqual([]);
      expect(ref.dropped).toEqual([]);
      R.close();
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('a pilot dropping while hovering over ground too steep to land on leaves the passenger a craft to get out of, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, HELI, 1);
      await board(R, A, B, HELI, 2);
      const s = () => A.pilot.s, pad = A.crafts.homeY[HELI], steep = { x: 1162.4, z: 1685.2 };
      // Level over its highest skid's ground (where it holds its hover), and where it rests on its skids when parked.
      const floor = (C, x, z, a = s()?.a ?? 0) => restAt(support(HELI, x, z, a, C.world, {}), 0, 0);
      const rest = (C, p) => support(HELI, p.x, p.z, p.a, C.world, {}).y;
      const alt = Math.max(pad, floor(A, steep.x, steep.z)) + 40;
      await R.run(60 * 20, () => ({ A: { jump: true } }), () => s().y >= alt - 1);
      await R.run(60 * 60, () => ({ A: heliTo(s(), steep.x, steep.z, alt, 40) }), () => Math.hypot(s().x - steep.x, s().z - steep.z) < 1.5 && Math.hypot(s().vx, s().vz) < 0.5);
      // Down on the collective until it holds its hover over the slope, where neither the pilot nor the passenger may get out.
      await R.run(60 * 40, () => ({ A: { ...heliTo(s(), steep.x, steep.z, -1e3, 2), jump: false, crouch: true } }), () => s().y - floor(A, s().x, s().z) < 0.45);
      await R.run(60 * 3, () => ({ A: { crouch: true } }));
      const hover = s().y - floor(A, s().x, s().z);
      expect(hover).toBeGreaterThan(0.3);
      expect(s().onGround).toBe(false);
      expect(A.cabin.resting(HELI)).toBe(false);
      expect(B.cabin.resting(HELI)).toBe(false);
      B.cabin.act();
      expect(B.cabin.on).toEqual({ i: HELI, seat: 2 });
      // The pilot drops: the region parks the still craft on the slope under it at once, and the passenger gets out there.
      await R.disconnect(A);
      await R.run(60 * 20, () => ({}), () => B.crafts.recs[HELI]?.[1] === PARKED);
      await R.run(60 * 2, () => ({}));
      const parked = (await R.peek()).recs[HELI], p = B.crafts.poses[HELI];
      expect(parked[1]).toBe(PARKED);
      expect(Math.abs(p.y - rest(B, p))).toBeLessThan(0.01);
      expect(B.cabin.resting(HELI)).toBe(true);
      B.cabin.act();
      expect(B.cabin.on).toBe(null);
      await R.run(60, () => ({}));
      expect((await R.peek()).seats[HELI]).toEqual([0, 0, 0, 0, 0]);
      expect(B.P.pos.y).toBeGreaterThanOrEqual(B.world.surface(B.P.pos.x, B.P.pos.z).h - 0.01);
      const ref = refusals(R, [B.link.tid]);
      results.push({ config: cfg.name, scenario: 'steep drop', slope: r2(slopeUnder(B.world, p.x, p.z)), hover: r2(hover), parkedAbove: r2(p.y - rest(B, p)), out: r2(B.P.pos.y - B.world.surface(B.P.pos.x, B.P.pos.z).h), flags: ref.flags.length });
      expect(ref.flags).toEqual([]);
      R.close();
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('seat swaps while setting down on a roof whose interior is open never put the helicopter under it, ' + cfg.name, async () => {
      // The In-Vessel Composting Facility's flat roof, its interior open on both clients as when players are near one
      // (an open building's roof once dropped out of the surface, so a let-go craft settled through it to the street).
      const roof = { x: 1197.9, z: 1731.4 }, b = M.physics.buildingAt(roof.x, roof.z);
      b.open = true;
      try {
        const { R, A, B } = await pair(cfg, HELI, 1);
        await board(R, A, B, HELI, 2);
        const s = () => A.pilot.s, alt = Math.max(b.top, A.crafts.homeY[HELI]) + 30;
        let under = 0, low = Infinity, read = 0;
        R.hooks.push(() => {
          for (const C of [A, B]) {
            const p = C.crafts.poses[HELI];
            if (Math.hypot(p.x - roof.x, p.z - roof.z) > 3) continue;
            for (const [lx, lz] of SHAPE[HELI].feet) {
              const w = toWorld(p, lx, 0, lz);
              under = Math.max(under, C.world.surface(w[0], w[2]).h - w[1]);
            }
          }
          for (; read < B.events.length; read++) {
            const e = B.events[read];
            if (e[1] === 'craft' && e[2][0] === HELI && Math.hypot(e[2][2] - roof.x, e[2][4] - roof.z) < 3) low = Math.min(low, e[2][3], Number.isFinite(e[2][14]) ? e[2][14] : Infinity);
          }
        });
        await R.run(60 * 20, () => ({ A: { jump: true } }), () => s().y >= alt - 1);
        await R.run(60 * 60, () => ({ A: heliTo(s(), roof.x, roof.z, alt, 40) }), () => Math.hypot(s().x - roof.x, s().z - roof.z) < 1 && Math.hypot(s().vx, s().vz) < 0.3);
        await R.run(60 * 40, () => ({ A: { ...heliTo(s(), roof.x, roof.z, -1e3, 2), jump: false, crouch: true } }), () => s().y - b.top < 1.2);
        // The pilot changes seat as it comes down and takes the controls back, three times (each claim 2 s apart, as the region allows).
        let swaps = 0;
        for (let k = 0; k < 3; k++) {
          A.cabin.claim(HELI, 3);
          await R.run(150, () => ({}), () => A.cabin.on?.seat === 3 && A.pilot.on === null);
          await R.run(150);
          A.cabin.claim(HELI, 0);
          await R.run(150, () => ({}), () => A.pilot.on === HELI);
          swaps++;
          await R.run(150, () => ({ A: { crouch: true } }));
        }
        await R.run(60 * 10, () => ({ A: { crouch: true } }), () => s().onGround && A.cabin.resting(HELI));
        await R.run(60 * 2, () => ({ A: {} }));
        expect(swaps).toBe(3);
        expect(Math.abs(s().y - b.top)).toBeLessThan(0.01);
        expect(B.cabin.resting(HELI)).toBe(true);
        // Let go on the roof: parked there, drawn the same (height and lean) by both, and both get out onto it.
        A.cabin.claim(HELI, 3);
        await R.run(150, () => ({}), () => A.cabin.on?.seat === 3 && B.crafts.recs[HELI]?.[1] === PARKED && A.crafts.recs[HELI]?.[1] === PARKED);
        await R.run(30);
        const rec = (await R.peek()).recs[HELI], pa = A.crafts.poses[HELI], pb = B.crafts.poses[HELI];
        expect(rec[1]).toBe(PARKED);
        expect(Math.abs(rec[3] - b.top)).toBeLessThan(0.02);
        expect(Math.abs(pa.y - b.top)).toBeLessThan(0.01);
        expect(Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z)).toBeLessThan(0.01);
        expect(Math.abs(pa.pitch - pb.pitch) + Math.abs(pa.roll - pb.roll)).toBeLessThan(1e-3);
        expect(low).toBeGreaterThan(b.top - 0.02);
        expect(under).toBeLessThan(0.02);
        for (const C of [A, B]) {
          expect(C.cabin.resting(HELI)).toBe(true);
          C.cabin.act();
          expect(C.cabin.on).toBe(null);
          expect(C.P.pos.y - b.top).toBeGreaterThan(-0.01);
          expect(C.P.pos.y - b.top).toBeLessThan(0.2);
        }
        await R.run(60);
        expect((await R.peek()).seats[HELI]).toEqual([0, 0, 0, 0, 0]);
        const ref = refusals(R, [A.link.tid, B.link.tid]);
        const row = { config: cfg.name, scenario: 'roof swaps', swaps, recLow: r2(low - b.top), footUnder: r2(under), parkedAt: r2(rec[3] - b.top), flags: ref.flags.length, refused: ref.refused.length, dropped: ref.dropped.length };
        results.push(row);
        console.log(JSON.stringify(row));
        expect(ref.flags).toEqual([]);
        expect(ref.refused).toEqual([]);
        R.close();
      } finally {
        b.open = false;
      }
    }, 900000);
  }

  for (const cfg of CONFIGS) {
    it('a passenger cannot drive from the pilot\'s seat or get out in the air, ' + cfg.name, async () => {
      const { R, A, B } = await pair(cfg, HELI, 1);
      await board(R, A, B, HELI, 2);
      const s = () => A.pilot.s, pad = A.crafts.homeY[HELI];
      await R.run(60 * 20, () => ({ A: { jump: true } }), () => s().y >= pad + 20);
      let seen0 = 0;
      R.hooks.push(() => {
        if (A.peers.get(B.link.tid)?.state?.drive?.[2] === 0) seen0++;
      });
      const before = (await R.peek()).conns[B.link.tid].pos;
      const P = B.P;
      R.up(B, stateBuf(B, { x: P.pos.x, y: P.pos.y, z: P.pos.z, heading: P.heading, mode: SIT, drive: [HELI, CABIN, 0, 1, 1, 1], pose: 1 }), false);
      await R.run(Math.ceil((cfg.lat + cfg.jit + 200) / FRAME), () => ({ A: {} }));
      const spoof = R.log.flags.filter((f) => f.tid === B.link.tid && f.kind === 'craft_seat');
      expect(spoof.length).toBe(1);
      expect(spoof[0].detail).toMatchObject({ i: HELI, seat: 0, held: A.link.tid });
      expect(R.log.dropped.some((d) => d.tid === B.link.tid)).toBe(true);
      expect(seen0).toBe(0);
      expect((await R.peek()).recs[HELI][13]).toBe(A.link.tid);
      B.toasts.length = 0;
      B.cabin.act();
      expect(B.toasts).toEqual(['Land first']);
      await R.run(60, () => ({ A: {} }));
      expect(B.cabin.on).toEqual({ i: HELI, seat: 2 });
      expect((await R.peek()).seats[HELI]).toEqual([A.link.tid, 0, B.link.tid, 0, 0]);
      const row = { config: cfg.name, scenario: 'spoof', flagged: spoof.length, seen0, before: !!before, landFirst: B.toasts.join() };
      results.push(row);
      console.log(JSON.stringify(row));
      R.close();
    }, 900000);
  }
});
