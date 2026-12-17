// Drive check: a car, a motorcycle and a scooter run with constant throttle and steer over flat ground, small bumps
// and a rolling campus-style hill. Over rough ground they must keep turning at close to the flat-ground rate, stay on
// their wheels, and only lose authority (keeping modest air control) on real airtime off a drop. A Lyme scooter's own
// moves (player/scoot.js) are checked too: sprint, stored kicks and the boost they hold, riding up a building wall onto
// its roof, and the web sling.
// node tools/drive-check.mjs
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
const { STEP } = await src('core/fixedstep.js');
const { Driving } = await src('player/driving.js');
const { Scoot } = await src('player/scoot.js');
const { DRIVE, SCOOT, TOP_SPEED } = await src('world/vehicledata.js');
const { BIKE } = await src('player/movedata.js');
const { Physics } = await src('world/physics.js');
const { colliders, ARCH } = await src('world/colliders.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };

const BODY = {
  sedan: { axles: [1.4, -1.3], wheels: [1.4, -1.3], track: 1.6, z0: -2.3, z1: 2.3, W: 1.8, H: 1.5, L: 4.6 },
  motorcycle: { axles: [0.7, -0.7], wheels: [0.7, -0.7], track: 0.1, z0: -1, z1: 1, W: 0.8, H: 1.2, L: 2 },
  scooter: { axles: [0.45, -0.45], wheels: [0.45, -0.45], track: 0.1, z0: -0.6, z1: 0.6, W: 0.5, H: 1.1, L: 1.2 },
};
const flat = () => 0;
const bumps = (x, z) => 0.12 * Math.sin(x * 1.7) * Math.cos(z * 1.3) + 0.08 * Math.sin(x * 2.9 + z * 2.3) + 0.06 * Math.sin(z * 4.1 - x * 0.7);
const hill = (x, z) => 3 * Math.sin(x / 9) * Math.cos(z / 11) + bumps(x, z) * 0.5;
const slope = (x, z) => -0.35 * z + bumps(x, z) * 0.3;
const ledge = (x, z) => (z > 10 ? -8 : 0);

// Steering over rough ground is compared at the flat-ground speed, so the scooter's climb cap (checked on its own
// below) is off here.
const STEER_SPEC = { scooter: { ...DRIVE.scooter, scoot: { ...SCOOT, climb: 0 } } };

function car(kind, ground, { spec = STEER_SPEC[kind] ?? DRIVE[kind], surface } = {}) {
  const T = { ...BODY[kind], spec, seats: [{ x: 0, y: 0.5, z: 0 }] };
  const d = new Driving({ vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (it, s, out) => out.set(it.x, it.y, it.z) }, physics: { groundAt: (x, z) => ground(x, z) }, water: () => null, tip() {}, sound: {}, surface });
  Object.assign(d, { it: { T, x: 0, y: ground(0, 0), z: 0, a: 0, pitch: 0, roll: 0 }, S: T.spec, idx: 0, air: false, collide() {}, traffic() {}, allowed: () => true, sync() {} });
  if (spec.scoot) (d.scoot = new Scoot(d)).mount();
  return d;
}

/** Drive for `secs` at full throttle, then hold `side` steer for `turn` more seconds; returns the heading change while steering and stats. */
function run(kind, ground, { secs = 3, turn = 2, side = 1, speed } = {}) {
  const d = car(kind, ground), it = d.it;
  if (speed) d.vz = speed;
  const n = Math.round(secs / STEP), m = Math.round(turn / STEP);
  let a0 = 0, airSteps = 0, sink = 0, tilt = 0;
  for (let i = 0; i < n + m; i++) {
    if (i === n) a0 = it.a;
    d.step(STEP, speed && i < n ? 0 : 1, i >= n ? side : 0, false);
    if (d.air) airSteps++;
    sink = Math.max(sink, ground(it.x, it.z) - 0.6 - it.y);
    tilt = Math.max(tilt, Math.abs(it.pitch), it.T.spec.lean ? 0 : Math.abs(it.roll));
  }
  return { turned: it.a - a0, air: airSteps / (n + m), sink, tilt, speed: Math.abs(d.speed), d };
}

for (const kind of ['sedan', 'motorcycle', 'scooter']) {
  check(kind + ' turns over small bumps and a rolling hill at close to the flat-ground rate', () => {
    const base = run(kind, flat);
    assert.ok(Math.abs(base.turned) > 0.5, kind + ' turns on flat ground: ' + base.turned);
    for (const [name, g] of [['bumps', bumps], ['hill', hill]]) {
      const r = run(kind, g);
      const ratio = r.turned / base.turned;
      console.log('    ' + kind + ' ' + name + ': heading ' + r.turned.toFixed(3) + ' vs flat ' + base.turned.toFixed(3) + ' (' + (ratio * 100).toFixed(0) + '%), airborne ' + (r.air * 100).toFixed(0) + '% of steps, max tilt ' + r.tilt.toFixed(2) + ' rad');
      assert.ok(ratio > 0.85 && ratio < 1.15, kind + ' ' + name + ' turn ratio ' + ratio.toFixed(3));
      if (kind === 'sedan' && name === 'hill') assert.ok(r.air < 0.1, 'sedan keeps its wheels on a rolling hill, airborne ' + r.air.toFixed(2));
      assert.ok(r.sink < 1e-6, kind + ' ' + name + ' fell through the ground by ' + r.sink);
      assert.ok(r.tilt < 0.6, kind + ' ' + name + ' tilted ' + r.tilt.toFixed(2) + ' rad');
    }
  });
}

check('a car stays on its wheels down a steep hill and still turns', () => {
  const base = run('sedan', flat, { secs: 1, turn: 1.5, side: 0.4 }), r = run('sedan', slope, { secs: 1, turn: 1.5, side: 0.4 });
  console.log('    steep downhill: airborne ' + (r.air * 100).toFixed(0) + '% of steps, heading ' + r.turned.toFixed(3) + ' vs flat ' + base.turned.toFixed(3));
  assert.ok(r.air < 0.15, 'airborne ' + r.air.toFixed(2));
  assert.ok(Math.abs(r.turned / base.turned - 1) < 0.25, 'turn ratio ' + (r.turned / base.turned).toFixed(3));
});

check('a big drop is real airtime: control eases to a modest share and comes back on landing', () => {
  const steerOn = (d, secs) => { const a = d.it.a; for (let i = 0; i < Math.round(secs / STEP); i++) d.step(STEP, 0, 1, false); return d.it.a - a; };
  const flatCar = car('sedan', flat);
  flatCar.vz = 20;
  const ref = steerOn(flatCar, 0.2);
  const d = car('sedan', ledge);
  d.vz = 20;
  for (let i = 0; i < 60 && !d.air; i++) d.step(STEP, 0, 0, false);
  assert.ok(d.air, 'left the ledge');
  for (let i = 0; i < 36; i++) d.step(STEP, 0, 0, false);
  assert.ok(d.air, 'still airborne after 0.6 s');
  const late = steerOn(d, 0.2) / ref;
  console.log('    air steer after 0.6 s of airtime: ' + (late * 100).toFixed(0) + '% of ground rate');
  assert.ok(late > 0.15 && late < 0.6, 'air control is modest but present: ' + late.toFixed(3));
  for (let i = 0; i < 180 && d.air; i++) d.step(STEP, 0, 0, false);
  assert.ok(!d.air, 'landed');
  for (let i = 0; i < 30; i++) d.step(STEP, 0, 0, false);
  const same = car('sedan', flat);
  same.vz = Math.abs(d.speed);
  const back = steerOn(d, 0.2) / steerOn(same, 0.2);
  console.log('    steer after landing: ' + (back * 100).toFixed(0) + '% of ground rate');
  assert.ok(Math.abs(back - 1) < 0.2, 'full control after landing');
});

check('a sprinting scooter outruns the bike on pavement, but the bike wins on grass and uphill', () => {
  const top = (ground, surface, sprint = true) => {
    const d = car('scooter', ground, { spec: DRIVE.scooter, surface });
    for (let i = 0; i < Math.round(8 / STEP); i++) d.step(STEP, 1, 0, false, sprint);
    return d.speed;
  };
  const bike = BIKE.sprint * BIKE.boost, pave = top(flat), cruise = top(flat, undefined, false), grass = top(flat, () => 'grass'), hillUp = top((x, z) => 0.12 * z);
  const climb = bike * (1 - 0.12 * 2.5), onGrass = BIKE.cruise * BIKE.boost * 0.8;
  console.log('    scooter ' + pave.toFixed(1) + ' m/s on pavement sprinting, ' + cruise.toFixed(1) + ' cruising (bike sprint ' + bike.toFixed(1) + '), ' + grass.toFixed(1) + ' on grass (bike cruise ' + onGrass.toFixed(1) + '), ' + hillUp.toFixed(1) + ' up a 12% grade (bike ' + climb.toFixed(1) + ')');
  assert.ok(pave > bike, 'faster than the bike on pavement');
  assert.ok(Math.abs(cruise - DRIVE.scooter.top * SCOOT.cruise) < 0.5 && cruise < pave - 5, 'cruises well under its sprint without the sprint key');
  assert.ok(grass < onGrass, 'slower than a cruising bike on grass');
  assert.ok(hillUp < climb, 'slower than the bike uphill');
});

check('a scooter kick adds a share of its speed, holds the boost, and stores a few kicks that refill', () => {
  const K = SCOOT.kick, d = car('scooter', flat, { spec: DRIVE.scooter });
  for (let i = 0; i < Math.round(8 / STEP); i++) d.step(STEP, 1, 0, false, true);
  const before = d.speed;
  d.step(STEP, 1, 0, false, true, false, true);
  const after = d.speed;
  assert.ok(after - before >= Math.min(K.max - before, K.pct * before) - 0.5, 'a kick adds ' + (K.pct * 100) + '% of the speed: ' + before.toFixed(1) + ' to ' + after.toFixed(1));
  assert.ok(after <= K.max + 1e-6 && K.max < TOP_SPEED, 'a kick never passes its cap, under the region\'s limit');
  for (let i = 0; i < Math.round((K.hold - 0.5) / STEP); i++) d.step(STEP, 1, 0, false, true);
  assert.ok(d.speed > after - 1, 'the boost holds while held for ' + K.hold + ' s: ' + d.speed.toFixed(1));
  for (let i = 0; i < Math.round((K.fade + 2) / STEP); i++) d.step(STEP, 1, 0, false, true);
  assert.ok(Math.abs(d.speed - DRIVE.scooter.top) < 0.5, 'then eases back to the sprint top speed: ' + d.speed.toFixed(1));
  const slow = car('scooter', flat, { spec: DRIVE.scooter });
  for (let i = 0; i < Math.round(1 / STEP); i++) slow.step(STEP, 1, 0, false, true);
  const v0 = slow.speed;
  slow.step(STEP, 1, 0, false, true, false, true);
  assert.ok(slow.speed - v0 >= K.min - 0.5, 'a slow kick still adds ' + K.min + ' m/s');
  const store = car('scooter', flat, { spec: DRIVE.scooter });
  const kicked = [];
  for (let i = 0; i <= K.charges; i++) {
    const was = store.scoot.charges;
    store.step(STEP, 1, 0, false, true, false, true);
    kicked.push(store.scoot.charges < was);
  }
  assert.deepEqual(kicked, [...Array(K.charges).fill(true), false], 'kicks spend the store, then wait for a refill');
  for (let i = 0; i < Math.round((K.refill + 0.1) / STEP); i++) store.step(STEP, 1, 0, false, true);
  assert.equal(store.scoot.charges, 1, 'one kick refills every ' + K.refill + ' s');
  assert.ok(store.scoot.meter.next < 0.2, 'and the meter starts on the next');
});

/** A scooter driving from z0 at `speed` toward a building's face at z = 6 (20 m wide, `H` m tall, its roof `deep` m deep), heading `a`. */
function wallRun({ speed = 20, a = 0, H = 12, deep = 20, secs = 6, fwd = 1, side = 0, jumpAt = -1, z0 = 0 } = {}) {
  const real = new Physics({ buildings: [{ p: [-10, 6, 10, 6, 10, 6 + deep, -10, 6 + deep], H, y: 0 }] });
  const d = car('scooter', flat, { spec: DRIVE.scooter });
  const T = d.it.T, r = T.W / 2, n = Math.max(2, Math.ceil((T.z1 - T.z0 - 2 * r) / r) + 1);
  T.circles = Array.from({ length: n }, (_, i) => T.z0 + r + ((T.z1 - T.z0 - 2 * r) * i) / (n - 1));
  delete d.collide;
  d.ctx.physics = real;
  d.ctx.riders = () => {};
  d.ctx.sound = { live: () => false };
  d.ctx.player = { pos: { x: 0, y: 0, z: 0 } };
  d.it.a = a;
  d.it.z = z0;
  d.vx = Math.sin(a) * speed;
  d.vz = Math.cos(a) * speed;
  const log = { walled: false, peak: 0, roll: 0, end: null };
  for (let i = 0; i < Math.round(secs / STEP); i++) {
    d.step(STEP, fwd, side, false, true, i === jumpAt);
    if (d.scoot.wall) {
      log.walled = true;
      log.roll = Math.max(log.roll, Math.abs(d.it.roll));
    }
    log.peak = Math.max(log.peak, d.it.y);
  }
  log.end = { x: d.it.x, y: d.it.y, z: d.it.z, air: d.air, wall: !!d.scoot.wall, pitch: d.it.pitch, roll: d.it.roll };
  return log;
}

check('a fast scooter rides up a wall and over onto the roof, and settles upright', () => {
  const r = wallRun({ deep: 300 });
  assert.ok(r.walled, 'it takes the wall');
  assert.ok(Math.abs(r.end.y - 12) < 0.05 && r.end.z > 6 && !r.end.air && !r.end.wall, 'it ends on the roof: ' + JSON.stringify(r.end));
  assert.ok(Math.abs(r.end.pitch) < 0.05 && Math.abs(r.end.roll) < 0.05, 'standing level again');
  const tall = wallRun({ H: 60, secs: 8 });
  assert.ok(tall.walled && tall.peak > 8 && tall.peak < 40 && Math.abs(tall.end.y) < 0.05 && tall.end.z < 6, 'a wall too tall to top peels off and lands back on the ground, peaked at ' + tall.peak.toFixed(1));
});

check('a scooter skims a wall it meets too slowly, too sideways or without throttle, and carves along one it meets glancing', () => {
  assert.ok(!wallRun({ speed: 5, z0: 4, secs: 1 }).walled, 'too slow');
  assert.ok(!wallRun({ fwd: 0, secs: 1.5 }).walled, 'without throttle');
  assert.ok(!wallRun({ a: 1.45, secs: 1.5 }).walled, 'nearly parallel');
  const glance = wallRun({ a: 0.9, speed: 24, secs: 1 });
  assert.ok(glance.walled && glance.roll > 0.6, 'a glancing hit rides along the wall on its side');
});

check('the jump key leaps off a ridden wall', () => {
  const r = wallRun({ H: 60, secs: 2.5, jumpAt: Math.round(0.8 / STEP) });
  assert.ok(r.walled && !r.end.wall && Math.abs(r.end.y) < 0.05 && r.end.z < 5, 'it leaps back off the wall and lands: ' + JSON.stringify(r.end));
});

check('a scooter swings on the web: it lifts off, the rope holds its length, and letting go flings it on', () => {
  const d = car('scooter', flat, { spec: DRIVE.scooter });
  d.ctx.player = { pos: { x: 0, y: 0, z: 0 } };
  d.vz = 15;
  const A = { i: 0, x: 0, y: 25, z: 25 };
  let longest = 0, swung = false;
  for (let i = 0; i < Math.round(1.5 / STEP); i++) {
    d.step(STEP, 1, 0, false, true, false, false, i > 0, () => A);
    const R = d.scoot.rope;
    if (R) swung = true;
    if (R && R.L <= R.min) longest = Math.max(longest, Math.hypot(d.it.x - A.x, d.it.y + 1.7 - A.y, d.it.z - A.z) - R.L);
  }
  assert.ok(swung && d.air, 'it swings in the air');
  assert.ok(longest < 0.6, 'once reeled in, the rope never stretches far: ' + longest.toFixed(2));
  const hs = Math.hypot(d.vx, d.vz);
  d.step(STEP, 1, 0, false, true, false, false, false, () => A);
  assert.ok(!d.scoot.rope && Math.hypot(d.vx, d.vz) > hs, 'letting go flings it on');
  for (let i = 0; i < Math.round(6 / STEP) && d.air; i++) d.step(STEP, 0, 0, false, true);
  assert.ok(!d.air && Math.abs(d.it.y) < 1e-6 && Math.abs(d.it.pitch) < 0.05, 'and it lands upright');
});

check('a scooter hop and double jump under a canopy bonk and land back on the ground', () => {
  const real = new Physics({ buildings: [] }), canopy = 'drive-check canopy';
  colliders.box(0, 0, 4, 4, 2.6, 2.9, ARCH, canopy);
  const d = car('scooter', flat);
  d.ctx.physics = { groundAt: (x, z, y) => real.groundAt(x, z, y, 0), headroom: (...a) => real.headroom(...a) };
  d.ctx.fun = () => true;
  let peak = 0;
  for (let i = 0; i < Math.round(3 / STEP); i++) {
    d.step(STEP, 0, 0, false, false, i === 0 || (i > 2 && d.vy <= 0 && d.jumps > 0));
    peak = Math.max(peak, d.it.y);
  }
  colliders.remove(canopy);
  assert.ok(peak <= 2.6 - 1.85 + 1e-6, 'the rider\'s head stays under the canopy, scooter peaked at ' + peak.toFixed(2));
  assert.ok(Math.abs(d.it.y) < 1e-6 && !d.air, 'the scooter lands back on the ground, at ' + d.it.y.toFixed(2));
});

console.log(checks + ' drive checks passed');
