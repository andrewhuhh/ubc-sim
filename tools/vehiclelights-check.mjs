// Vehicle lights check: which vehicles have lights, the default (automatic after dark, the old headlight rule) until
// the player toggles them, a new ride starting on automatic again, the L binding shared with Hold, and the presence
// bit other players see (the driver's lights, never a passenger's, the bike rider's lamp or flashlight). Runs the real
// player/vehiclelights.js and player/flashlight.js against the real vehicle kinds with browser globals stubbed.
// node tools/vehiclelights-check.mjs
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
const { AUTO_DARK, LightSwitch, lampsOf, controls, sharedLight, baseOf, drawnBase, BIKE_LAMPS } = await src('player/vehiclelights.js');
const { Flashlight } = await src('player/flashlight.js');
const { TYPES } = await src('world/vehicles.js');
const { bindings: K, ACTIONS } = await src('core/bindings.js');

// Which vehicles have lights: every car, bus, motorcycle, scooter and the motorboat; the rowboat has none.
const kind = (k) => TYPES.find((T) => T.kind === k);
for (const T of TYPES) {
  const L = lampsOf(T);
  if (T.kind === 'rowboat') assert.equal(L, null, 'the rowboat has no lights');
  else {
    assert.ok(L, T.kind + ' has lights');
    assert.ok(L.front > 0 && L.rear < 0 && L.half >= 0 && L.half < T.W / 2 && L.y > 0, T.kind + ' lamps sit on the body');
  }
}
assert.ok(lampsOf(kind('sedan')).half > 0 && lampsOf(kind('motorcycle')).half === 0, 'cars have a pair, bikes and scooters one lamp');

// The default: automatic, on after dark at the old headlight threshold, until toggled.
const sw = new LightSwitch();
sw.ride('car');
assert.equal(sw.mode, 'auto');
assert.equal(sw.lit(0), false, 'automatic lights are off by day');
assert.equal(sw.lit(AUTO_DARK + 0.01), true, 'automatic lights come on after dark');
assert.equal(AUTO_DARK, 0.35, 'the automatic threshold is the one headlights always used');

// Toggling flips what shows now, and holds through day and night for the rest of the ride.
assert.equal(sw.toggle(1), false, 'at night the first toggle turns them off');
assert.equal(sw.lit(1), false);
assert.equal(sw.lit(0), false);
assert.equal(sw.toggle(1), true);
assert.equal(sw.lit(0), true, 'switched on, they stay on by day');
sw.ride('car');
assert.equal(sw.mode, 'on', 'the same ride keeps the choice');
sw.ride('bike');
assert.equal(sw.mode, 'auto', 'a new ride starts on automatic');
const day = new LightSwitch();
day.ride('car');
assert.equal(day.toggle(0), true, 'by day the first toggle turns them on');

// Whose switch it is: the driver of a lit vehicle or the bike rider, never a passenger or a rowboat.
assert.equal(controls({ driving: true, seat: 0, T: kind('sedan') }), true);
assert.equal(controls({ driving: true, seat: 1, T: kind('sedan') }), false);
assert.equal(controls({ driving: true, seat: 0, T: kind('rowboat') }), false);
assert.equal(controls({ riding: true }), true);

// Presence: the existing light bit carries the lights, so peers see them.
assert.equal(sharedLight({ driving: true, mine: true, lit: true, torch: false }), true, 'a driver with lights on shows them');
assert.equal(sharedLight({ driving: true, mine: true, lit: false, torch: true }), false, 'the hand flashlight is never shown from a vehicle');
assert.equal(sharedLight({ driving: true, mine: false, lit: true }), false, 'a passenger never sends the car\'s lights');
assert.equal(sharedLight({ driving: false, mine: true, lit: true, torch: false }), true, 'a bike lamp shows');
assert.equal(sharedLight({ driving: false, mine: false, lit: false, torch: true }), true, 'the flashlight on foot still shows');

// A peer's vehicle base from their seated state matches where the seat really is (vehicles.js seatAt).
const T = kind('suv'), seat = T.seats[0], it = { x: 12, y: 3.5, z: -40, a: 0.9 };
const m = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y - 0.04, it.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, it.a, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
const at = new THREE.Vector3(seat.x, seat.y + 0.04, seat.z).applyMatrix4(m);
const b = baseOf({ x: at.x, y: at.y, z: at.z, heading: it.a }, { x: seat.x, y: seat.y + 0.04, z: seat.z });
for (const [k, v] of [['x', it.x], ['y', it.y - 0.04], ['z', it.z]]) assert.ok(Math.abs(b[k] - v) < 1e-6, 'base ' + k);

// Lights follow the body as drawn (it.drawn, after render interpolation), heading and position, on a slope and banked.
for (const [pitch, roll, a] of [[0, 0, 0.9], [0.11, -0.07, -2.6], [-0.12, 0.05, 3.1]]) {
  const d = drawnBase(new THREE.Matrix4().compose(new THREE.Vector3(5, 2, -7), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, a, roll, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  assert.ok(Math.abs(d.x - 5) + Math.abs(d.y - 2) + Math.abs(d.z + 7) < 1e-6, 'drawn base position');
  assert.ok(Math.abs(Math.atan2(Math.sin(d.a - a), Math.cos(d.a - a))) < 1e-6, 'drawn base heading ' + a);
}

// The real Flashlight: pooled spot only (no new lights), glows built with it, lights follow the switch.
const scene = new THREE.Scene();
const fl = new Flashlight(scene);
const built = scene.children.length;
const P = { pos: new THREE.Vector3(), heading: 0, driving: null, riding: false };
const car = { key: {}, x: 0, y: 0, z: 0, a: 0, lamps: lampsOf(kind('sedan')), mine: true, driverLit: null };
P.driving = {};
fl.update(P, null, car, 0);
assert.equal(fl.spot.intensity, 0, 'headlights off by day by default');
assert.ok(fl.glow.meshes.every((g) => !g.visible));
assert.equal(fl.shining(P), false);
fl.update(P, null, car, 0.9);
assert.ok(fl.spot.intensity > 0, 'headlights on at night by default');
assert.equal(fl.glow.meshes.filter((g) => g.visible).length, 4, 'two head and two tail glows');
assert.equal(fl.shining(P), true, 'peers see the driver\'s lights');
assert.equal(fl.lights(), true, 'L takes the key in the driver\'s seat');
fl.update(P, null, car, 0.9);
assert.equal(fl.spot.intensity, 0, 'toggled off at night');
assert.equal(fl.shining(P), false);
fl.lights();
fl.update(P, null, car, 0);
assert.ok(fl.spot.intensity > 0, 'toggled on by day');
fl.update(P, null, { ...car, key: {} }, 0);
assert.equal(fl.spot.intensity, 0, 'the next vehicle starts on automatic');
fl.update(P, null, { ...car, mine: false, driverLit: true }, 0);
assert.ok(fl.spot.intensity > 0 && fl.shining(P) === false, 'a passenger sees the driver\'s lights and sends none');
assert.equal(fl.lights(), false, 'a passenger\'s L falls through');
fl.update(P, null, { ...car, key: 'boat', lamps: lampsOf(kind('rowboat')) }, 1);
assert.equal(fl.spot.intensity, 0, 'no lights in a rowboat');
assert.equal(fl.lights(), false);
P.driving = null;
P.riding = true;
const bike = { key: 'bike', bike: true, mine: true, x: 0, y: 0, z: 0, a: 0, lamps: BIKE_LAMPS };
fl.update(P, null, bike, 1);
assert.ok(fl.spot.intensity > 0 && fl.shining(P), 'the bike lamp comes on after dark and shows to peers');
assert.equal(fl.glow.meshes.filter((g) => g.visible).length, 2, 'one head and one tail glow on the bike');
fl.toggle();
fl.update(P, null, bike, 1);
assert.equal(fl.spot.distance, 40, 'a flashlight switched on while riding takes the spot');
fl.toggle();
P.riding = false;
fl.update(P, null, null, 1);
assert.equal(fl.spot.intensity, 0, 'off the bike, the lamp is gone');
assert.equal(fl.lights(), false, 'on foot L falls through to Hold');
assert.equal(scene.children.length, built, 'nothing is added to the scene after the flashlight is built');

// Key: L for lights, shared with Hold, never with the horn or rod (R).
const lights = ACTIONS.find((a) => a.id === 'lights'), hold = ACTIONS.find((a) => a.id === 'hold');
assert.deepEqual(lights.keys, ['KeyL']);
assert.ok(lights.shares.includes('hold') && hold.shares.includes('lights'));
K.context(() => ({ driving: true }));
const down = (code) => ({ code, key: code, type: 'keydown' });
assert.ok(K.is(down('KeyL'), 'lights') && !K.is(down('KeyL'), 'horn') && K.is(down('KeyR'), 'horn'), 'L is lights and R the horn while driving');
// Touch Lights button: aria-pressed follows the lights state, alongside the on class.
const { press } = await src('ui/touch.js');
const attrs = {}, cls = new Set();
const lamp = { setAttribute: (k, v) => (attrs[k] = v), classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
press(lamp, true);
assert.equal(attrs['aria-pressed'], 'true', 'lit lights read as pressed');
assert.ok(cls.has('on'));
press(lamp, false);
assert.equal(attrs['aria-pressed'], 'false', 'unlit lights read as not pressed');
assert.ok(!cls.has('on'));
const touchSrc = (await import('node:fs')).readFileSync(path.join(ROOT, 'src/ui/touch.js'), 'utf8');
assert.ok(touchSrc.includes('press(this.btns.lights, !!lamps?.lit)'), 'the touch Lights button is pressed by the lights state');
console.log('vehiclelights-check: ok');
