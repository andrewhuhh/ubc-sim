// Drive check: a car, a motorcycle and a scooter run with constant throttle and steer over flat ground, small bumps
// and a rolling campus-style hill. Over rough ground they must keep turning at close to the flat-ground rate, stay on
// their wheels, and only lose authority (keeping modest air control) on real airtime off a drop.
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
const { DRIVE, SCOOT } = await src('world/vehicledata.js');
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

check('a scooter outruns the bike on pavement and kicks, but the bike wins on grass and uphill', () => {
  const top = (ground, surface, kickAt = -1, secs = 8) => {
    const d = car('scooter', ground, { spec: DRIVE.scooter, surface });
    let best = 0;
    for (let i = 0; i < Math.round(secs / STEP); i++) {
      d.step(STEP, 1, 0, false, i === kickAt || i === kickAt + 30);
      best = Math.max(best, d.speed);
    }
    return { end: d.speed, best };
  };
  const bike = BIKE.sprint * BIKE.boost, pave = top(flat).end, grass = top(flat, () => 'grass').end, hillUp = top((x, z) => 0.12 * z).end;
  const kicked = top(flat, undefined, Math.round(8 / STEP) - 60, 9);
  const climb = bike * (1 - 0.12 * 2.5), onGrass = BIKE.cruise * BIKE.boost * 0.8;
  console.log('    scooter ' + pave.toFixed(1) + ' m/s on pavement (bike sprint ' + bike.toFixed(1) + '), ' + grass.toFixed(1) + ' on grass (bike cruise ' + onGrass.toFixed(1) + '), ' + hillUp.toFixed(1) + ' up a 12% grade (bike ' + climb.toFixed(1) + '), ' + kicked.best.toFixed(1) + ' kicking');
  assert.ok(pave > bike, 'faster than the bike on pavement');
  assert.ok(grass < onGrass, 'slower than a cruising bike on grass');
  assert.ok(hillUp < climb, 'slower than the bike uphill');
  assert.ok(kicked.best > pave + SCOOT.kick.add * 0.5, 'a kick adds a burst');
  const twice = car('scooter', flat, { spec: DRIVE.scooter });
  twice.step(STEP, 1, 0, false, true);
  const cool = twice.kickCool;
  twice.step(STEP, 1, 0, false, true);
  assert.ok(twice.kickCool < cool, 'a second kick waits out the rest');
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
