// Owner check: world builders run inside own(key) (world/owner.js) leave the collider and light-emitter registries
// exactly as they found them after release(key), which is what lets a streamed tile be unloaded (docs/STREAMING.md).
// node tools/owner-check.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));

const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { addBuildings } = await src('buildings/buildings.js');

const { colliders } = await src('world/colliders.js');
const { EMITTERS } = await src('render/emitters.js');
const { own, release, ownerCounts } = await src('world/owner.js');
const { initClearance } = await src('world/clear.js');
const { addLamps } = await src('world/lamps.js');
const { addVegetation } = await src('world/vegetation.js');
const { addVehicles } = await src('world/vehicles.js');
const { addFurniture } = await src('world/furniture.js');
const { PARKING } = await src('world/parkingdata.js');

const data = JSON.parse(await readFile(path.join(ROOT, 'data/campus.json'), 'utf8'));
initClearance(data);
const paint = (m) => m;
const BUILDERS = {
  lamps: () => addLamps(data, new THREE.Group(), paint),
  vegetation: () => addVegetation(data, new THREE.Group()),
  vehicles: () => addVehicles(data, new THREE.Group(), paint, PARKING.ubc),
  furniture: () => addFurniture(data, new THREE.Group(), paint),
};

const { addEmitter } = await src('render/emitters.js');
colliders.cyl(0, 0, 1, 0, 2);
addEmitter({ x: 0, y: 3, z: 0 });

for (const [name, build] of Object.entries(BUILDERS)) {
  const before = [colliders.count, EMITTERS.size];
  own('check:' + name, build);
  const counts = ownerCounts()['check:' + name] || {};
  release('check:' + name);
  const after = [colliders.count, EMITTERS.size];
  console.log(name + ': ' + JSON.stringify(counts) + ', registries before ' + before + ', after release ' + after);
  assert.deepEqual(after, before, name + ' leaves nothing behind after release');
}
console.log('ok  owned builders release everything they registered');
