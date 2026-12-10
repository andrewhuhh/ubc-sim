// Collide check: every prop class answers a car, a bike and a walker the way world/propdata.js says, at a few speeds.
// The class table is checked on respond() directly, then a real Driving car and a bike run into real tagged colliders
// (a lamp post, a tree, a fence panel, a bush and an untagged hard post) through Driving.collide and Physics.resolve.
// node tools/collide-check.mjs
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
const { KINDS, HARD, STURDY, BREAKABLE, SOFT, respond, softKeep, classOf } = await src('world/propdata.js');
const { colliders, POST, BRUSH } = await src('world/colliders.js');
const { Props, tag } = await src('world/props.js');
const { Driving } = await src('player/driving.js');
const { DRIVE } = await src('world/vehicledata.js');
const { STEP } = await src('core/fixedstep.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };
const SPEEDS = [2, 5, 9, 14, 22];

check('every kind has a known class and breakables snap a car before a bike', () => {
  for (const [kind, K] of Object.entries(KINDS)) {
    assert.ok([STURDY, BREAKABLE, SOFT].includes(K.cls), kind);
    if (K.cls === BREAKABLE) assert.ok(K.snap.car < K.snap.bike && K.keep > 0 && K.keep < 1, kind);
  }
  assert.equal(classOf(undefined), HARD);
});

check('hard props and anything on foot block', () => {
  for (const v of SPEEDS) {
    for (const mover of ['car', 'bike']) assert.equal(respond(undefined, mover, v, 1).act, 'block');
    for (const kind of ['tree', 'pillar', 'lamp', 'fence']) assert.equal(respond(kind, 'foot', v, 1).act, 'block');
  }
});

check('sturdy: rebound with less restitution the faster the hit, and more grip lost head-on', () => {
  for (const mover of ['car', 'bike']) {
    let last = Infinity;
    for (const v of SPEEDS) {
      const r = respond('tree', mover, v, 0);
      assert.equal(r.act, 'bounce');
      const e = -r.vn / v;
      assert.ok(e > 0 && e < 0.5 && e <= last, mover + ' ' + v + ' e=' + e);
      last = e;
    }
    const head = respond('pillar', mover, 10, 2), glance = respond('pillar', mover, 2, 10);
    assert.ok(head.vt / 2 < glance.vt / 10, 'head-on hits keep less of their sliding speed');
    assert.ok(head.shake > glance.shake);
  }
});

check('breakable: rebound below the snap speed, snap above it keeping part of the speed', () => {
  for (const [kind, K] of Object.entries(KINDS)) {
    if (K.cls !== BREAKABLE) continue;
    for (const mover of ['car', 'bike']) {
      for (const v of SPEEDS) {
        const r = respond(kind, mover, v, 0);
        if (v < K.snap[mover]) assert.equal(r.act, 'bounce', kind + ' ' + mover + ' ' + v);
        else {
          assert.equal(r.act, 'snap', kind + ' ' + mover + ' ' + v);
          assert.ok(Math.abs(r.vn - v * K.keep) < 1e-9 && r.vn > 0);
        }
      }
    }
  }
});

check('soft: pass through and slow down, never block', () => {
  for (const mover of ['car', 'bike', 'foot']) {
    for (const v of SPEEDS) assert.equal(respond('bush', mover, v, 0).act, 'pass');
    const keep = softKeep('bush', mover, 1);
    assert.ok(keep > 0.1 && keep < 1, mover + ' keeps ' + keep);
  }
  assert.equal(softKeep('tree', 'car', 1), 1);
});

check('roadside matrix (AGA-540): bollards, hydrants, shelters and utility poles rebound; a signal falls to a car at 10 m/s, never to a bike; a sign at 4 and 6', () => {
  for (const kind of ['bollard', 'hydrant', 'shelter', 'pole']) for (const mover of ['car', 'bike']) for (const v of [...SPEEDS, 40]) assert.equal(respond(kind, mover, v, 0).act, 'bounce', kind + ' ' + mover + ' ' + v);
  assert.equal(respond('signal', 'car', 9.9, 0).act, 'bounce');
  assert.equal(respond('signal', 'car', 10, 0).act, 'snap');
  for (const v of [...SPEEDS, 40]) assert.equal(respond('signal', 'bike', v, 0).act, 'bounce', 'bike ' + v);
  assert.equal(respond('sign', 'car', 3.9, 0).act, 'bounce');
  assert.equal(respond('sign', 'car', 4, 0).act, 'snap');
  assert.equal(respond('sign', 'bike', 5.9, 0).act, 'bounce');
  assert.equal(respond('sign', 'bike', 6, 0).act, 'snap');
  for (const kind of ['bollard', 'hydrant', 'shelter', 'pole', 'signal', 'sign']) assert.equal(respond(kind, 'foot', 20, 0).act, 'block', kind);
});

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
camera.position.set(0, 50, -200);
camera.lookAt(0, 50, -300);
camera.updateMatrixWorld();
const props = new Props({ scene, camera, sound: {} });
const breakable = (shape, kind, x, z) => {
  const state = { hidden: false };
  tag([shape], kind, { x, y: 0, z, h: 3, m: new THREE.Matrix4().makeTranslation(x, 0, z), model: kind, make: () => new THREE.Object3D(), hide: () => (state.hidden = true), show: () => (state.hidden = false) });
  return state;
};

/** Props at z = 8 (a post) or along x (a fence), each in its own collider group so scenarios don't see each other. */
const PLACE = {
  hard: () => ({ shape: colliders.cyl(0, 8, 0.2, -1, 5, POST, 'cc') }),
  tree: () => { const shape = colliders.cyl(0, 8, 0.4, -1, 8, POST, 'cc'); tag([shape], 'tree'); return { shape }; },
  lamp: () => { const shape = colliders.cyl(0, 8, 0.09, -1, 5, POST, 'cc'); return { shape, state: breakable(shape, 'lamp', 0, 8) }; },
  fence: () => { const shape = colliders.obb(0, 8, 1, 0, 1.5, 0.06, -1, 2.2, POST, 'cc'); return { shape, state: breakable(shape, 'fence', 0, 8) }; },
  bush: () => { const shape = colliders.cyl(0, 8, 1.2, -0.3, 1.6, BRUSH, 'cc'); tag([shape], 'bush'); return { shape }; },
};

function car(speed) {
  const kind = 'sedan', T = { axles: [1.4, -1.3], wheels: [1.4, -1.3], track: 1.6, z0: -2.3, z1: 2.3, W: 1.8, H: 1.5, L: 4.6, mass: 1400, inertia: 2500, circles: [-1.4, 0, 1.4], spec: DRIVE[kind], seats: [{ x: 0, y: 0.5, z: 0 }] };
  const physics = { groundAt: () => 0, query() {}, extra: [] };
  const d = new Driving({ props, physics, vehicles: { kinds: [], items: [], solid() {}, pose() {} }, water: () => null, tip() {}, sound: { live: () => false }, riders() {} });
  Object.assign(d, { it: { T, x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 }, S: T.spec, idx: 0, air: false, traffic() {}, allowed: () => true, sync() {} });
  d.vz = speed;
  return d;
}

/** A car coasting at `speed` m/s into a prop for 2.5 s: its least and last forward speed and whether the prop went down. */
function drive(what, speed) {
  const p = PLACE[what]();
  const d = car(speed);
  let min = Infinity, inside = false, hit = null;
  for (let i = 0; i < Math.round(2.5 / STEP); i++) {
    const before = d.vz;
    d.step(STEP, 0, 0, false);
    if (hit === null && p.shape.c?.down) hit = d.vz / before;
    const keep = props.brush('car', d.it.x, d.it.y, d.it.z, 0.9, Math.hypot(d.vx, d.vz), STEP);
    d.vx *= keep;
    d.vz *= keep;
    min = Math.min(min, d.vz);
    inside ||= Math.abs(d.it.z - 8) < 0.5;
  }
  const out = { min, end: d.vz, kept: hit, z: d.it.z, down: !!p.shape.c?.down, hidden: p.state?.hidden, inside };
  colliders.remove('cc');
  for (const rec of [...props.down]) props.restore(rec);
  return out;
}

check('car into a hard post keeps its own bounce (unchanged) at any speed', () => {
  for (const v of [4, 12, 20]) {
    const r = drive('hard', v);
    assert.ok(r.z < 8 && !r.down && r.min <= 0 && -r.min <= 0.35 * v, v + ' ' + JSON.stringify(r));
  }
});

check('car into a big tree rebounds, harder hits keeping a smaller share', () => {
  let last = Infinity;
  for (const v of [4, 10, 18]) {
    const r = drive('tree', v), share = -r.min / v;
    assert.ok(r.min < -0.2 && r.z < 8 && share <= last, v + ' ' + JSON.stringify(r));
    last = share;
  }
});

check('car into a lamp post: bounces slow, snaps it fast and carries on', () => {
  const slow = drive("lamp", 4), fast = drive("lamp", 14), K = KINDS.lamp;
  assert.ok(!slow.down && slow.min < 0 && slow.z < 8, JSON.stringify(slow));
  assert.ok(fast.down && fast.hidden && fast.z > 10 && fast.kept >= K.keep - 0.02 && fast.kept < 1, JSON.stringify(fast));
});

check('car into a fence panel: knocks it over above the snap speed', () => {
  assert.ok(!drive('fence', 3).down);
  const r = drive('fence', 10);
  assert.ok(r.down && r.z > 10 && r.kept >= KINDS.fence.keep - 0.02, JSON.stringify(r));
});

check('car through a bush slows but is never blocked', () => {
  const r = drive('bush', 8);
  assert.ok(r.inside && r.z > 10 && r.end < 8 * 0.9 && r.end > 1, JSON.stringify(r));
});

check('bike: snaps a lamp at speed and rides through, bounces off it slowly', () => {
  const ride = (v) => {
    const p = PLACE.lamp(), pos = new THREE.Vector3(0, 0, 0), vel = new THREE.Vector3(0, 0, v);
    let min = v;
    for (let i = 0; i < Math.round(2 / STEP); i++) {
      const px = pos.x, pz = pos.z;
      pos.addScaledVector(vel, STEP);
      const hit = colliders.resolve(pos, 0.5, 1.7, (s) => props.through(s, 'bike', pos.x, pos.z, vel));
      if (hit) {
        const cx = pos.x - px - vel.x * STEP, cz = pos.z - pz - vel.z * STEP, d = Math.hypot(cx, cz);
        const o = d > 1e-6 && props.contact(hit.shape, 'bike', vel.x, vel.z, cx / d, cz / d);
        if (o) vel.set(o.vx, 0, o.vz);
      }
      min = Math.min(min, vel.z);
    }
    const out = { down: !!p.shape.c.down, z: pos.z, min, end: vel.z };
    colliders.remove('cc');
    for (const rec of [...props.down]) props.restore(rec);
    return out;
  };
  const fast = ride(13), slow = ride(5);
  assert.ok(fast.down && fast.z > 10 && fast.end > 13 * KINDS.lamp.keep * 0.95, JSON.stringify(fast));
  assert.ok(!slow.down && slow.min < 0 && slow.z < 8, JSON.stringify(slow));
});

check('knocked props come back out of view after their delay, and their collider with them', () => {
  const p = PLACE.lamp();
  props.knock(p.shape.c, 0, 1, 12);
  assert.ok(p.state.hidden && !p.shape.f && colliders.gather(-1, 7, 1, 9, 1) === 0);
  props.update(30, { x: 0, z: 0 });
  assert.ok(p.state.hidden, 'not before the delay');
  props.update(100, { x: 0, z: 0 });
  assert.ok(!p.state.hidden && p.shape.f && colliders.gather(-1, 7, 1, 9, 1) === 1 && !props.down.length);
  colliders.remove('cc');
});

const { addYards } = await src('world/yards.js');
const { RESPAWN } = await src('world/propdata.js');

check('yard fences: knocked panels hide in cell offset 0, stay down without a collider across unload and reload, respawn with it, and free their models', () => {
  const run = (z) => [0.5, z, 63.5, z];
  const yards = addYards({ lots: { list: [{ ring: [0, 0], style: 'privacy', fence: [run(10), run(20)], gates: [] }], barriers: [] }, group: new THREE.Group() });
  const near = { x: 30, z: 15 }, far = { x: 5000, z: 5000 }, away = { x: 300, z: 300 };
  const sunk = () => { let n = 0; for (const m of yards.fences.children) { const a = m.geometry.attributes.position; for (let i = 0; i < (a?.count || 0); i++) if (a.getY(i) < -40) n++; } return n; };
  const shapes = () => colliders.groups.get('yard:0,0') || [];
  const panel = () => shapes().find((s) => Math.abs(s.x - 1.67) < 0.1 && s.z === 10);
  const solid = () => colliders.gather(1, 9.9, 2.3, 10.1, 1);
  const respawn = () => { for (let i = 0; i < 3 && props.down.length; i++) props.update(100, away); };
  const yardModels = () => [...props.pool.keys()].filter((k) => k.startsWith('yard:')).length;
  const reload = () => { for (let i = 0; i < 100; i++) yards.update(near); };

  yards.update(near);
  assert.ok(panel() && panel().c?.kind === 'fence' && solid() === 1 && sunk() === 0);
  let disposed = 0;
  props.knock(panel().c, 0, 1, 12);
  props.down.at(-1).fall.obj.geometry.addEventListener('dispose', () => disposed++);
  const hid = sunk();
  assert.ok(hid > 0 && solid() === 0, 'the panel at offset 0 hides with its collider');

  yards.update(far);
  assert.equal(shapes().length, 0);
  reload();
  assert.ok(panel().c.down && !panel().f && solid() === 0 && sunk() === hid, 'reloaded panel is still down, hidden and walk-through');

  respawn();
  assert.ok(!props.down.length && panel().f && !panel().c.down && solid() === 1 && sunk() === 0, 'respawned panel stands with its collider');
  assert.ok(disposed === 1 && yardModels() === 0, 'the per-panel model is freed, not pooled');

  props.knock(panel().c, 0, 1, 12);
  yards.update(far);
  respawn();
  reload();
  assert.ok(panel().f && !panel().c.down && solid() === 1 && sunk() === 0, 'respawned while unloaded comes back standing');

  const all = shapes().filter((s) => s.c?.kind === 'fence');
  assert.ok(all.length > RESPAWN.cap);
  for (const s of all) props.knock(s.c, 0, 1, 12);
  const models = props.group.children.filter((o) => o.isMesh).length;
  assert.ok(props.down.length === RESPAWN.cap && models === RESPAWN.cap, 'at most RESPAWN.cap panels are down at once: ' + models);
  respawn();
  assert.ok(!props.down.length && yardModels() === 0 && props.group.children.filter((o) => o.isMesh).length === 0 && sunk() === 0 && solid() === 1);
  yards.update(far);
});

console.log(checks + ' collide checks passed');
