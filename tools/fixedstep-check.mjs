// Fixed-step check: the player, a car and a paintball run from identical input at 30, 60, 144 and a jittery
// 70-160 Hz frame rate must end in the same place. Uses the real Traverse (jump, gravity, air steer), Driving
// (car handling, ground) and Balls (projectiles) code with browser globals stubbed.
// node tools/fixedstep-check.mjs
import assert from 'node:assert/strict';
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
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { FixedStep, Track, STEP, MAX_STEPS } = await src('core/fixedstep.js');
const { Traverse } = await src('player/traverse.js');
const { Driving } = await src('player/driving.js');
const { Balls } = await src('combat/ballistics.js');
const { DRIVE } = await src('world/vehicledata.js');
const { SURFACES } = await src('world/surface.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };

const STEPS = 360;
const at = (k) => k / 60;
// Input changes sit on odd step boundaries, which every tested rate samples before the same step. Anywhere else a
// 30 Hz frame can see a change one step later than a 144 Hz one: display latency, not a simulation difference.
const span = (a, b, v) => (t) => (t >= at(a) - 1e-9 && t < at(b) - 1e-9 ? v : 0);
const input = {
  fwd: span(1, 241, 1), side: span(101, 141, 1), sprint: span(61, 181, true),
  jumps: [at(31), at(91), at(151)],
  car: { fwd: (t) => span(1, 181, 1)(t) || span(241, 301, -1)(t), side: span(121, 201, 1), hand: span(271, 291, true) },
};

function world() {
  const P = { pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, swimming: false, climbing: false, riding: false };
  const trav = Object.create(Traverse.prototype);
  Object.assign(trav, {
    P, ctx: { state: () => 'play', keys: {}, settings: { fun: false } }, kickT: 9, dblT: 9, stun: 0, jumps: 1, free: false, hang: 0, stamina: 1,
    cut: false, wallAt: 9, slingWas: false, crouched: false, slide: null, lip: null, rope: null, mantle: null, kind: null, tumble: { kickT: 9 },
  });
  const T = { spec: DRIVE.sedan, axles: [1.4, -1.3], wheels: [1.4, -1.3], track: 1.6, z0: -2.3, z1: 2.3, W: 1.8, H: 1.5, L: 4.6, seats: [{ x: -0.4, y: 0.5, z: 0 }] };
  const car = new Driving({ vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (it, s, out) => out.set(it.x, it.y, it.z) }, physics: { groundAt: (x, z, y, h) => h }, water: () => null, tip() {}, sound: {} });
  Object.assign(car, { it: { T, x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 }, S: T.spec, idx: 0, air: false, collide() {}, traffic() {}, allowed: () => true, sync() {} });
  const balls = new Balls({ add() {} }, (m) => m);
  balls.spawn({ pos: new THREE.Vector3(0, 1.5, 0), vel: new THREE.Vector3(22, 14, 3), color: '#f00' });
  return { P, trav, car, balls, landed: null, jumped: 0 };
}

const grip = SURFACES.pave.grip;
function simulate(w, t, jump, dt) {
  const { P, trav, car, balls } = w;
  const fwd = input.fwd(t), side = input.side(t), sprint = input.sprint(t);
  const len = Math.hypot(fwd, side), speed = (sprint ? trav.gait.sprint : trav.gait.walk) * Math.min(1, len);
  const tx = len ? (side / len) * speed : 0, tz = len ? (fwd / len) * speed : 0;
  if (P.grounded) {
    const a = 1 - Math.exp(-grip * dt);
    P.vel.x += (tx - P.vel.x) * a;
    P.vel.z += (tz - P.vel.z) * a;
  } else trav.steer(dt, tx, tz, len > 0);
  const vy = P.vel.y;
  trav.move(dt, jump, jump || input.jumps.some((j) => t >= j - 1e-9 && t < j + 0.2 - 1e-9), true, fwd, side);
  if (P.vel.y > vy + 1) w.jumped++;
  P.pos.addScaledVector(P.vel, dt);
  if (P.pos.y <= 0) {
    P.pos.y = P.vel.y = P.air = 0;
    P.grounded = true;
  } else {
    P.grounded = false;
    P.air += dt;
  }
  car.step(dt, input.car.fwd(t), input.car.side(t), input.car.hand(t));
  balls.step(dt, (b, a, c) => (c.y < 0 ? { point: c.clone() } : null), (b, hit) => { w.landed ??= hit.point; });
}

/** The main.js frame loop in miniature: input sampled per frame, presses latched until a step uses them. */
function play(frames) {
  const w = world(), clock = new FixedStep();
  let t = 0, steps = 0, next = 0, latch = false, maxSteps = 0;
  for (const dt of frames) {
    t += dt;
    while (next < input.jumps.length && input.jumps[next] <= t + 1e-9) { latch = true; next++; }
    const n = clock.advance(dt);
    maxSteps = Math.max(maxSteps, n);
    assert.ok(clock.alpha >= 0 && clock.alpha <= 1, 'alpha in [0, 1]');
    for (let i = 0; i < n && steps < STEPS; i++, steps++) {
      simulate(w, t, latch, STEP);
      latch = false;
    }
    if (steps >= STEPS) break;
  }
  assert.equal(steps, STEPS, 'ran every step');
  return { ...w, maxSteps };
}

/** The old loop: one or two variable steps a frame, for comparison. */
function legacy(frames) {
  const w = world();
  let t = 0, next = 0, latch = false;
  for (const dt of frames) {
    t += dt;
    while (next < input.jumps.length && input.jumps[next] <= t + 1e-9) { latch = true; next++; }
    const sub = dt > 0.025 ? 2 : 1;
    for (let i = 0; i < sub; i++) {
      simulate(w, t, latch, dt / sub);
      latch = false;
    }
  }
  return w;
}

const fixed = (hz) => Array.from({ length: Math.ceil(STEPS / 60 * hz) + 4 }, () => 1 / hz);
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const jitter = Array.from({ length: 1200 }, () => 1 / 160 + rand() * (1 / 70 - 1 / 160));
const rates = { '30 Hz': fixed(30), '60 Hz': fixed(60), '144 Hz': fixed(144), '70-160 Hz jitter': jitter };

const pose = (w) => [w.P.pos.x, w.P.pos.y, w.P.pos.z, w.car.it.x, w.car.it.z, w.car.it.a, w.landed.x, w.landed.y, w.landed.z];
const spread = (runs) => Math.max(...pose(runs[0]).map((_, i) => { const v = runs.map((r) => pose(r)[i]); return Math.max(...v) - Math.min(...v); }));

const runs = Object.entries(rates).map(([name, frames]) => ({ name, ...play(frames) }));

check('every rate moves the player, jumps three times, drives the car and lands the ball', () => {
  for (const r of runs) {
    assert.ok(Math.hypot(r.P.pos.x, r.P.pos.z) > 10, r.name + ' player moved');
    assert.equal(r.jumped, 3, r.name + ' jumps: one per press, none lost or doubled');
    assert.ok(Math.hypot(r.car.it.x, r.car.it.z) > 30, r.name + ' car moved');
    assert.ok(r.landed, r.name + ' ball landed');
  }
});

check('end positions match across 30, 60, 144 Hz and a jittery rate', () => {
  const ref = pose(runs[1]);
  for (const r of runs) pose(r).forEach((v, i) => assert.ok(Math.abs(v - ref[i]) < 1e-9, r.name + ' differs at ' + i + ': ' + v + ' vs ' + ref[i]));
  console.log('    player (' + ref.slice(0, 3).map((v) => v.toFixed(3)).join(', ') + '), car (' + ref.slice(3, 6).map((v) => v.toFixed(3)).join(', ') + '), spread ' + spread(runs).toExponential(1));
});

check('the old variable-dt loop does drift with frame rate', () => {
  const s = spread(Object.values(rates).map(legacy));
  console.log('    old loop spread ' + s.toFixed(3) + ' m');
  assert.ok(s > 1e-3);
});

check('a long hitch runs at most MAX_STEPS and drops the rest', () => {
  const c = new FixedStep();
  assert.equal(c.advance(0.5), MAX_STEPS);
  assert.equal(c.alpha, 0);
  assert.equal(c.advance(STEP * 0.5), 0);
  assert.ok(Math.abs(c.alpha - 0.5) < 1e-9);
  assert.equal(c.advance(STEP * 0.5), 1);
  assert.equal(runs[0].maxSteps, 2);
  assert.equal(runs[2].maxSteps, 1);
});

check('tracks blend, wrap angles, snap on teleports and put the real state back', () => {
  const o = { x: 0, a: 3.1 }, tr = new Track((v) => { v.length = 0; v.push(o.x, 0, 0, o.a); }, (v) => { o.x = v[0]; o.a = v[3]; }, { angles: [3] });
  tr.begin();
  o.x = 1;
  o.a = -3.1;
  tr.end();
  const s = tr.at(0.5);
  assert.ok(Math.abs(s[0] - 0.5) < 1e-12);
  assert.ok(Math.abs(Math.abs(s[3]) - Math.PI) < 0.01, 'angle took the short way');
  let seen;
  tr.lend(0.25, () => { seen = o.x; });
  assert.ok(Math.abs(seen - 0.25) < 1e-12);
  assert.equal(o.x, 1);
  tr.show(0.5);
  assert.equal(o.x, 0.5);
  tr.restore();
  assert.equal(o.x, 1);
  tr.show(0.5);
  o.x = 7;
  tr.restore();
  assert.equal(o.x, 7, 'restore leaves a thing something else moved');
  tr.begin();
  o.x = 50;
  tr.end();
  assert.equal(tr.at(0.1)[0], 50, 'teleport snaps');
});

check('a frame with no step never blends stale state over a mount: the avatar stays on the bike', () => {
  const scene = new THREE.Group(), bike = new THREE.Group(), root = new THREE.Object3D();
  scene.add(bike, root);
  bike.position.set(120, 4, -80);
  const tr = new Track((v) => {
    v.length = 0;
    v.push(root.position.x, root.position.y, root.position.z, root.quaternion.x, root.quaternion.y, root.quaternion.z, root.quaternion.w);
  }, (v) => {
    root.position.set(v[0], v[1], v[2]);
    root.quaternion.set(v[3], v[4], v[5], v[6]);
  }, { quat: 3 });
  const clock = new FixedStep();
  let walk = 0;
  const frame = (dt) => {
    tr.restore();
    const n = clock.advance(dt);
    for (let i = 0; i < n; i++) {
      if (i === n - 1) tr.begin();
      if (root.parent === scene) root.position.set(119 + (walk += 0.02), 4, -80);
    }
    if (n) tr.end();
    tr.show(clock.alpha);
  };
  for (let i = 0; i < 30; i++) frame(1 / 144);
  bike.add(root);
  root.position.set(0, 0.11, -0.2);
  root.rotation.set(0, 0, 0);
  for (let i = 0; i < 30; i++) {
    frame(1 / 144);
    const w = root.getWorldPosition(new THREE.Vector3());
    assert.ok(w.distanceTo(bike.position) < 0.3, 'avatar ' + w.distanceTo(bike.position).toFixed(1) + ' m from the bike on frame ' + i);
  }
});

console.log(checks + ' fixed-step checks passed');
