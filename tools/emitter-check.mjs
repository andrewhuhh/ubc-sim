// Emitter check: walking a loop through campus and back leaves the same light emitters registered as before it.
// Buildings near the player are rebuilt per 100 m cell as you move (buildings/buildings.js); each rebuilt cell's door
// lights must replace the old ones rather than pile up in render/emitters.js.
// node tools/emitter-check.mjs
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
const { EMITTERS } = await src('render/emitters.js');

const data = JSON.parse(await readFile(path.join(ROOT, 'data/campus.json'), 'utf8'));
const special = { style: () => null, skip: () => false, labelHeight: (b) => b.H };
const buildings = addBuildings({ data, group: new THREE.Group(), renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: null });

const settle = (x, z) => {
  for (let i = 0; i < 5000; i++) buildings.update({ x, z });
};
const START = [0, 0];
const LOOP = [[0, 0], [400, 0], [800, 300], [400, 700], [-300, 600], [-700, 100], [-300, -400], [0, 0]];
const walk = () => {
  for (let i = 1; i < LOOP.length; i++) {
    const [ax, az] = LOOP[i - 1], [bx, bz] = LOOP[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 25);
    for (let k = 1; k <= n; k++) settle(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
  }
};

settle(...START);
const before = EMITTERS.size;
walk();
const lap1 = EMITTERS.size;
walk();
const lap2 = EMITTERS.size;
console.log(`emitters at start ${before}, after one loop ${lap1}, after two ${lap2}`);
assert.ok(before > 0, 'the start cells register door lights');
assert.equal(lap1, before, 'a loop back to the start leaves the same emitters');
assert.equal(lap2, before, 'a second loop leaves the same emitters');
console.log('ok  door emitters follow the rebuilt cells');
