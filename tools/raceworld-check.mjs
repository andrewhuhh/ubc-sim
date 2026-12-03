import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s,c,n){return n(s==="three"?' + JSON.stringify(three) + ':s,c)}'));
const any = new Proxy(function () {}, { get: (_, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : any, apply: () => any, construct: () => any });
Object.assign(globalThis, { window: globalThis, document: any, location: { search: '', hostname: 'localhost' }, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, matchMedia: () => any, innerWidth: 1280, innerHeight: 720 });
globalThis.fetch = async () => new Response(await readFile(new URL('../data/terrain.bin', import.meta.url)));
const THREE = await import(three);
const { loadTerrain, heightAt } = await import('../src/world/terrain.js');
const { prepareRaces, buildRaceWorld } = await import('../src/activities/trials/raceworld.js');
const { TRIALS, TRIAL_PLACES, CEDAR_DECKS, MEET_CARS } = await import('../src/activities/trials/trialroutes.js');
const { colliders } = await import('../src/world/colliders.js');
const { pointInRing } = await import('../src/world/physics.js');
const { mergeSection } = await import('../src/net/savemerge.js');
const { Driving } = await import('../src/player/driving.js');
await loadTerrain();
const data = JSON.parse(await readFile(new URL('../data/campus.json', import.meta.url)));
prepareRaces(data);
assert.equal(data.vehicles.loan.length, 8);
for (const car of MEET_CARS) {
  assert.equal(car.kind, 'coupe');
  assert(data.areas.some((a) => a.t === 'parking' && pointInRing(a.p, car.x, car.z)), 'loan coupe must be inside a real parking area');
  assert(!data.buildings.some((b) => pointInRing(b.p, car.x, car.z)), 'loan coupe must not intersect a building');
}
const scene = new THREE.Scene(), before = colliders.count;
buildRaceWorld(scene);
assert(colliders.count > before);
assert(scene.children[0].geometry.attributes.position.array.every(Number.isFinite));
for (const [x, z, top] of CEDAR_DECKS) {
  assert(top > heightAt(x, z) + 1);
  assert(top < heightAt(x, z) + 7);
}
assert.equal(TRIALS.filter((r) => r.hidden && r.parkour).length, 2);
assert.equal(TRIAL_PLACES.length, 3);
assert(TRIALS.filter((r) => r.vehicle !== 'car').every((r) => r.firstPerson));
assert(TRIALS.filter((r) => !r.parkour).every((r) => r.mode === 'normal'));
assert(TRIALS.find((r) => r.vehicle === 'car').km >= 4);
assert(TRIALS.every((r) => !['loop', 'wreck', 'core', 'thunderbird', 'hop'].includes(r.id)));
const merged = mergeSection('notebook', { trialDiscoveries: [] }, { trialDiscoveries: ['canopy'] }, { trialDiscoveries: ['rooftops'] });
assert.deepEqual(new Set(merged.trialDiscoveries), new Set(['canopy', 'rooftops']));
const loan = { loan: true, slot: 0, T: { spec: {} }, x: 100, y: 0, z: 100, a: 1, home: { x: 0, z: 0, a: 0 }, pax: [], driver: null };
const sent = [];
const driving = new Driving({ vehicles: { items: [loan], kinds: [], pose() {} }, bounds: [-1000, -1000, 1000, 1000], send: (...args) => sent.push(args) });
driving.ground = () => {};
driving.tick(59);
assert.equal(loan.x, 100, 'loan cars do not reset immediately');
loan.driver = 'occupied';
driving.tick(2);
assert.equal(loan.x, 100, 'occupied cars never reset');
loan.driver = null;
driving.tick(60);
assert.equal(loan.x, 0, 'abandoned coupe returns to the meetup');
assert.equal(loan.z, 0);
assert.equal(sent.length, 1, 'return is published to other players');
console.log('raceworld-check: eight staged coupes, physical timber decks, route policies and discovery merging OK');
