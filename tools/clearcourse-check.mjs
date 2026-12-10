// Clear course check: while a player races, every vehicle outside the race is a ghost for them alone.
// 1. keeps/touches: the racer's own vehicle and cars other racers drive stay solid; parked cars, club loaners, owned cars
//    and cars non-racers drive do not; only racers on foot or bikes touch the racer.
// 2. ClearCourse over real world/vehicles.js (the ghost batch shares the body batch's geometry): during a race the ghosts lose their colliders (no SOLID shape is gathered
//    there) and draw from the ghost batch, a car a racer takes mid-race comes back solid, an owned car is faded, Driving's
//    own solid() calls never bring a ghost back, a vehicle Driving made non-solid before the race stays non-solid after
//    it, and when the race ends every other vehicle is solid and drawn as before.
// node tools/clearcourse-check.mjs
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
const { keeps, touches, ClearCourse } = await src('activities/races/clearcourse.js');
const { addVehicles } = await src('world/vehicles.js');
const { colliders, SOLID } = await src('world/colliders.js');

const racers = new Set(['peerA']);
assert.equal(keeps({ driver: 'self' }, null, racers), false, 'a car only counts as mine through mine');
const mine = { driver: 'self' };
assert.equal(keeps(mine, mine, racers), true, 'my own car stays solid');
assert.equal(keeps({ driver: 'peerA' }, mine, racers), true, 'a racer\'s car stays solid');
assert.equal(keeps({ driver: 'peerB' }, mine, racers), false, 'a non-racer\'s car is a ghost');
assert.equal(keeps({ driver: null, loan: true }, mine, racers), false, 'a parked loaner is a ghost');
assert.equal(touches('peerA', racers), true);
assert.equal(touches('peerB', racers), false);
assert.equal(touches('peerB', null), true, 'outside a race everyone touches');

const group = new THREE.Group();
const V = addVehicles({ vehicles: { car: [0, 0, 0, 40, 0, 0, 80, 0, 0], bus: [] } }, group, (m) => m, { loan: [{ kind: 'coupe', x: 120, z: 0, a: 0 }] });
const own = V.spawn('coupe', 2, 160, 0, 0, -7);
own.mine = false;
const ghosts = group.children.find((o) => o.name === 'vehicle-ghosts'), body = group.children.find((o) => o.name === 'vehicles');
assert.ok(ghosts, 'the ghost batch is built with the world');
assert.equal(ghosts.geometry, body.geometry, 'the ghost batch draws the body batch\'s vertices, no copy');
const solidAt = (it) => colliders.gather(it.x - 0.1, it.z - 0.1, it.x + 0.1, it.z + 0.1, SOLID) > 0;
const [a, b, c, loan] = V.items;
V.update({ x: 60, z: 0 });
a.driver = 'self';
b.driver = 'peerA';
c.driver = 'peerB';
let field = null;
const off = V.spawn('coupe', 1, 200, 0, 0, -8);
V.solid(off, false);
const clear = new ClearCourse({ vehicles: V, racers: () => field, mine: () => a });
clear.update();
for (const it of [a, b, c, loan, own]) assert.ok(solidAt(it), 'solid before the race');
assert.ok(!solidAt(off), 'Driving made it non-solid');
field = racers;
clear.update();
assert.ok(solidAt(a) && solidAt(b), 'mine and a racer\'s stay solid');
assert.ok(!solidAt(c) && !solidAt(loan) && !solidAt(own), 'others are ghosts');
assert.equal(clear.touches('peerB'), false);
assert.ok(c.on, 'the non-racer\'s car is in range');
assert.equal(body.getVisibleAt(c.id), false, 'a ghost leaves the solid batch');
assert.equal(ghosts.getVisibleAt(c.fid), true, 'a ghost draws from the ghost batch');
assert.equal(own.own.children[0].material, V.materials[3], 'an owned car fades');
V.solid(c, true);
assert.ok(!solidAt(c), 'solid() keeps a ghost without colliders');
c.driver = 'peerA';
clear.update();
assert.ok(solidAt(c), 'a car a racer takes comes back');
field = null;
clear.update();
for (const it of [a, b, c, loan, own]) {
  assert.ok(solidAt(it), 'solid after the race');
  assert.ok(!it.ghost);
  if (!it.own && it.on) assert.equal(body.getVisibleAt(it.id), true);
  if (!it.own) assert.equal(ghosts.getVisibleAt(it.fid), false);
}
assert.equal(own.own.children[0].material, V.materials[0], 'an owned car gets its paint back');
assert.ok(!solidAt(off), 'a vehicle non-solid before the race stays non-solid after it');
V.solid(off, true);
assert.ok(solidAt(off), 'and Driving can make it solid again');
console.log('clearcourse-check: ok');
