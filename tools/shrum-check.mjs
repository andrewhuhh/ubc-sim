// Isolated SHRM walk on real terrain. No campus boot or streamed tiles.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const tier = process.argv[2];
if (!tier) {
  for (const t of ['low', 'medium', 'high', 'ultra']) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), t], { stdio: 'inherit' });
  }
  process.exit(0);
}

await import('./browserish.mjs');
location.search = '?quality=' + tier;
const THREE = await import('three');
const { prepareShrum, addShrum } = await import('../src/landmarks/shrum.js');
const { shopPlan } = await import('../src/landmarks/shrumshop.js');
const { Physics } = await import('../src/world/physics.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { heightAt, loadTerrain, GROUND } = await import('../src/world/terrain.js');
await loadTerrain();
const b = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url))).buildings.find(b => b.n === 'Gordon B. Shrum Building');
const ring = b.p.slice(), data = { buildings: [b] }, plan = prepareShrum(data), group = new THREE.Group();
assert(plan && plan.shop, 'SHRM plan missing for the current campus data');

const untouched = (r) => assert(!('shell' in r) && !('tower' in r) && !('recess' in r), 'fallback marked the record');
const corner = plan.front.P(0, 0, 0), n = ring.length / 2;
const k = [...Array(n).keys()].find((i) => Math.hypot(ring[i * 2] - corner[0], ring[i * 2 + 1] - corner[2]) < 0.01);
const prev = ((k + n - 1) % n) * 2, turn = 1, dx = ring[prev] - corner[0], dz = ring[prev + 1] - corner[2];
const skew = { ...b, p: ring.slice() };
delete skew.shell; delete skew.tower; delete skew.recess;
skew.p[prev] = corner[0] + dx * Math.cos(turn) - dz * Math.sin(turn);
skew.p[prev + 1] = corner[2] + dx * Math.sin(turn) + dz * Math.cos(turn);
assert.equal(prepareShrum({ buildings: [skew] }), null, 'a skewed courtyard wall should fall back');
untouched(skew);
const moved = { p: ring.map((v) => v + 1) };
assert.equal(shopPlan(moved, plan.front, plan.walls, plan.grade), null, 'a missing storefront corner should fall back');
untouched(moved);
addShrum(plan, { group, M: (color, opts) => new THREE.MeshStandardMaterial({ color, ...opts }) });
const physics = new Physics(data);
for (const _ of drawnColliders([group], physics)) { /* drain */ }
assert.deepEqual(b.p, ring);
const { front, shop: { side, floor }, y } = plan;
const S = (s, t) => new THREE.Vector3(...side.P(side.len - s, floor, t));
const F = (x, d) => new THREE.Vector3(...front.P(x, floor, -d));
function walk(path) {
  const pos = path[0].clone();
  pos.y = heightAt(pos.x, pos.z) + GROUND;
  for (let j = 1; j < path.length; j++) {
    const a = path[j - 1], b = path[j], n = Math.ceil(a.distanceTo(b) / 0.075);
    for (let i = 1; i <= n; i++) {
      const target = a.clone().lerp(b, i / n);
      pos.x = target.x;
      pos.z = target.z;
      physics.resolve(pos, 0.36, 1.75);
      assert(Math.hypot(pos.x - target.x, pos.z - target.z) < 0.002, 'Blocked at ' + target.toArray());
      const h = physics.groundAt(pos.x, pos.z, pos.y, heightAt(pos.x, pos.z) + GROUND);
      assert(Math.abs(h - pos.y) < 0.32, 'Step at ' + pos.toArray());
      assert(physics.ceilingAt(pos.x, pos.z, h) - h > 1.95);
      pos.y = h;
    }
  }
}
for (const s of [3.6, 3.88, 4.15]) {
  const path = [S(s, 2.5), S(s, -1.6), F(1.62, 4.96), F(1.62, 2.05)];
  walk([...path, ...path.slice(0, -1).reverse()]);
}
for (const p of [F(1, -0.16), S(1.4, 0.15), F(1.6, 5.43), F(12, -0.12), F(plan.entry, -0.12)]) {
  const at = p.clone();
  physics.resolve(at, 0.36, 1.75);
  assert(at.distanceTo(p) > 0.1, 'Missing wall at ' + p.toArray());
}
const a = F(1.4, 3);
assert(!physics.solidAt(a.x, a.y + 1.5, a.z));
assert(physics.solidAt(a.x, a.y + 5, a.z));
assert(Math.abs(physics.groundAt(a.x, a.z, y + plan.eave, y) - (y + plan.eave)) < 0.001);
console.log('SHRM ' + tier + ' courtyard, counter, seats, exit, walls and roof OK');
