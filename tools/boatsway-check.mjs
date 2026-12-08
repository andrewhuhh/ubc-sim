// Boat sway check: the per-frame camera pitch and roll (rad) a player sees on a boat, from the real Driving.float wave,
// FixedStep/Track render interpolation, the net.js remote sample and the camera's hull share, at a jittery 144 Hz and
// 60 Hz display. Cases: your own boat as driver or passenger (first person: the camera; third person: the hull as
// drawn), a remote player's boat as its passenger or an onlooker (12 Hz packets, 40-70 ms latency), and an idle boat.
// Prints per case the frames where neither pitch nor roll moved (holds) and the largest frame-to-frame step against the
// 95th percentile step (jump: a smooth curve sits near 1-2); --csv <dir> writes each trace. Fails when a case steps, or
// when a first-person camera tilts with Shake off.
// node tools/boatsway-check.mjs [--shake 0..100] [--csv dir] [--report]
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));

const mem = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
let clock = 0;
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const SHAKE = Number(opt('shake', 0)) / 100, CSV = opt('csv', null);

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { FixedStep, Track, STEP } = await src('core/fixedstep.js');
const { Driving } = await src('player/driving.js');
const { DRIVE } = await src('world/vehicledata.js');
const net = await src('net/net.js');
const camera = await src('player/camera.js');
const hullShare = camera.hullShare ?? ((tilt) => tilt);

const SECS = 8, SEND_HZ = 12;
const T = { z0: -1.8, z1: 1.8, W: 1.4, H: 0.62, L: 3.6, spec: DRIVE.rowboat, seats: [{ x: 0, y: 0.3, z: -0.4 }, { x: 0, y: 0.3, z: 0.6 }] };
const ctx = () => ({ vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (it, s, out) => out.set(it.x, it.y, it.z) }, physics: { groundAt: () => -9 }, water: () => ({ level: 0 }), tip() {}, sound: {}, player: any, avatar: any });

function boat(slot) {
  const d = new Driving(ctx());
  const it = { T, slot, x: 0, y: 0, z: 0, a: 0.4, pitch: 0, roll: 0, vx: 0, vz: 0, on: true, driver: null, pax: [null, null], home: { x: 0, z: 0, a: 0.4 } };
  Object.assign(d, { it, S: T.spec, idx: 0, turn: 0, net: [slot, 0, 0, 0, 0, 0], touch: () => [-1, -1, -1], wash() {} });
  return d;
}

/** Display frame times (ms): `hz` with up to ±`jit` ms of jitter. */
function frames(hz, jit, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const out = [];
  for (let t = 0; t < SECS * 1000; t += 1000 / hz) out.push(Math.max(0, t + rnd() * 2 * jit));
  return out.sort((a, b) => a - b);
}

const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), look = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** The first-person camera's pitch and roll on a hull at (pitch, a, roll), as camera.js aims it: level along the heading, then the hull's tilt (vehicles.view) at the camera's share. */
function fpCamera(pitch, a, roll, share) {
  tilt.setFromEuler(_e.set(pitch, a, roll, 'YXZ')).multiply(_q.setFromAxisAngle(UP, -a));
  hullShare(tilt, { T }, share);
  look.setFromEuler(_e.set(0, a + Math.PI, 0, 'YXZ')).premultiply(tilt);
  _e.setFromQuaternion(look, 'YXZ');
  return [_e.x, _e.z];
}

const weave = (d) => {
  d.turn = 0.35 * Math.sin((clock / 1000) * 0.6);
  d.vx = Math.sin(d.it.a) * 2;
  d.vz = Math.cos(d.it.a) * 2;
};

/** Your own boat, simulated in fixed steps and drawn through a Track (main.js frame()); the driver weaves, a passenger sits in an undriven boat. */
function own(hz, jit, view, driver) {
  const d = boat(1), it = d.it, fixed = new FixedStep(), tr = new Track((v) => { v.length = 0; v.push(it.x, it.y, it.z, it.a, it.pitch, it.roll); }, () => {}, { angles: [3] });
  const rest = { it, vx: 0, vz: 0, vy: 0 }, out = [];
  let last = 0;
  for (const t of frames(hz, jit)) {
    clock = t;
    const n = fixed.advance((t - last) / 1000);
    last = t;
    for (let i = 0; i < n; i++) {
      if (i === n - 1) tr.begin();
      if (driver) weave(d);
      d.float(driver ? d : rest, STEP);
    }
    if (n) tr.end();
    const s = tr.ready ? tr.at(fixed.alpha) : [it.x, it.y, it.z, it.a, it.pitch, it.roll];
    out.push([t, ...(view === 'fp' ? fpCamera(s[4], s[3], s[5], SHAKE) : [s[4], s[5]])]);
  }
  return out;
}

/** An idle boat bobbing in Driving.tick's fixed steps: drawn straight from its fields, or through a Track when Driving.moving lists it. */
function idle(hz, jit) {
  const d = boat(2), it = d.it, fixed = new FixedStep();
  d.boats = [it];
  const tracked = typeof d.moving === 'function' && d.moving([]).includes(it);
  const tr = new Track((v) => { v.length = 0; v.push(it.x, it.y, it.z, it.a, it.pitch, it.roll); }, () => {}, { angles: [3] });
  const out = [];
  let last = 0;
  for (const t of frames(hz, jit)) {
    clock = t;
    const n = fixed.advance((t - last) / 1000);
    last = t;
    for (let i = 0; i < n; i++) {
      if (tracked && i === n - 1) tr.begin();
      d.float((it.rest ||= { it, vx: 0, vz: 0, vy: 0 }), STEP);
    }
    if (tracked && n) tr.end();
    const s = tracked && tr.ready ? tr.at(fixed.alpha) : [0, 0, 0, it.a, it.pitch, it.roll];
    out.push([t, s[4], s[5]]);
  }
  return out;
}

/** A remote player's boat: their client runs it at 60 Hz and sends 12 Hz packets (Driving.sync's pitch and roll); this client samples them with net.js. */
function remote(hz, jit, view) {
  const d = boat(3), it = d.it, sender = new FixedStep(), packets = [];
  let last = 0, sentAt = -1e9, seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const t of frames(60, 2, 11)) {
    clock = t;
    const n = sender.advance((t - last) / 1000);
    last = t;
    for (let i = 0; i < n; i++) {
      weave(d);
      d.float(d, STEP);
    }
    d.sync();
    if (t - sentAt >= 1000 / SEND_HZ) {
      sentAt = t;
      packets.push({ at: t + 40 + rnd() * 30, s: { t, x: it.x, y: it.y, z: it.z, heading: it.a, mode: 'drive', speed: 2, tp: 0, drive: [...d.net], pose: 0, act: 0, light: false, tilt: 0 } });
    }
  }
  packets.sort((a, b) => a.at - b.at);
  const track = { buf: [], off: null, snap: false }, peer = { state: null }, out = [];
  let k = 0;
  for (const t of frames(hz, jit, 5)) {
    while (k < packets.length && packets[k].at <= t) {
      const s = packets[k++].s, dd = t - s.t;
      track.off = track.off == null ? dd : Math.min(dd, track.off + 0.5);
      track.buf.push(s);
    }
    if (!track.buf.length) continue;
    net.sample(peer, track, t);
    const p = Number(peer.state.drive[3]) || 0, r = Number(peer.state.drive[4]) || 0;
    out.push([t, ...(view === 'fp' ? fpCamera(p, peer.state.heading, r, SHAKE) : [p, r])]);
  }
  return out;
}

function score(trace) {
  const body = trace.slice(Math.floor(trace.length * 0.15)), steps = [];
  let holds = 0, worst = 0;
  for (let i = 1; i < body.length; i++) {
    const dt = Math.max(1e-6, body[i][0] - body[i - 1][0]), v = Math.hypot(body[i][1] - body[i - 1][1], body[i][2] - body[i - 1][2]) / dt;
    steps.push(v);
    if (v < 1e-9) holds++;
    worst = Math.max(worst, v);
  }
  steps.sort((a, b) => a - b);
  const p95 = steps[Math.floor(steps.length * 0.95)] || 1e-9;
  const range = Math.max(...body.map((r) => Math.max(Math.abs(r[1]), Math.abs(r[2]))));
  return { holds: holds / steps.length, jump: worst / p95, range };
}

const CASES = [
  ['own boat, driver, fp camera', (hz, j) => own(hz, j, 'fp', true)],
  ['own boat, driver, tp hull', (hz, j) => own(hz, j, 'tp', true)],
  ['own boat, passenger, fp camera', (hz, j) => own(hz, j, 'fp', false)],
  ['own boat, passenger, tp hull', (hz, j) => own(hz, j, 'tp', false)],
  ['remote boat, passenger, fp camera', (hz, j) => remote(hz, j, 'fp')],
  ['remote boat, passenger/onlooker, tp hull', (hz, j) => remote(hz, j, 'tp')],
  ['idle boat, onlooker, hull', (hz, j) => idle(hz, j)],
];

let bad = 0;
console.log(`shake ${SHAKE * 100}% · holds: frames where the view did not move · jump: worst frame step / p95 step · range: largest |pitch|, |roll| (rad)`);
for (const [hz, jit] of [[144, 0.4], [60, 1.5]]) {
  for (const [name, run] of CASES) {
    const tr = run(hz, jit), r = score(tr), level = name.includes('fp') && SHAKE === 0;
    const ok = level ? r.range < 1e-4 : r.holds < 0.02 && r.jump < 4;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${String(hz).padStart(3)} Hz  ${name.padEnd(42)} holds ${(r.holds * 100).toFixed(1).padStart(5)}%  jump ${r.jump.toFixed(1).padStart(6)}  range ${r.range.toFixed(4)}`);
    if (CSV) {
      fs.mkdirSync(CSV, { recursive: true });
      fs.writeFileSync(path.join(CSV, `${hz}hz-${name.replace(/[^a-z]+/g, '-')}.csv`), 't_ms,pitch,roll\n' + tr.map((row) => row.map((v) => +v.toFixed(5)).join(',')).join('\n') + '\n');
    }
  }
}
if (bad && !args.includes('--report')) {
  console.log(bad + ' case(s) step or tilt');
  process.exit(1);
}
