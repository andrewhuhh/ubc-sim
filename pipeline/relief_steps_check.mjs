import '../tools/browserish.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Build only the terrain and the four ledges. Fresh processes isolate per-preset RTIN meshes.
const quality = process.argv[2];
if (!quality) {
  for (const tier of ['low', 'medium', 'high', 'ultra', 'off']) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), tier], { stdio: 'inherit' });
  }
  process.exit(0);
}
location.search = quality === 'off' ? '?relief=0' : '?quality=' + quality;
const { addMallSteps } = await import('../src/landmarks/mallsteps.js');
const { ARCS } = await import('../src/landmarks/mallstepsdata.js');
const { Merge } = await import('../src/landmarks/shapes.js');
const { colliders, RIM, STEP_UP } = await import('../src/world/colliders.js');
const { heightAt, loadTerrain, buildTerrain } = await import('../src/world/terrain.js');
await loadTerrain();
buildTerrain(() => {});
const batches = new Map();
const merge = mat => {
  if (!batches.has(mat)) batches.set(mat, new Merge());
  return batches.get(mat);
};
addMallSteps({ merge, mats: { stone: 'stone', concrete: 'concrete', darkConcrete: 'darkConcrete', soil: 'soil' } });
if (quality === 'off') {
  assert.equal(colliders.count, 0);
  assert.equal(batches.size, 0);
  console.log('Relief off, no terrace geometry or collision');
  process.exit(0);
}
const sections = ARCS.reduce((n, a) => n + a.cuts.length - 1, 0);
assert.equal(colliders.count, 2 * sections);
let triangles = 0, maxError = 0, maxStep = 0, embed = Infinity, transects = 0;
for (const batch of batches.values()) {
  const g = batch.geometry(), p = g.getAttribute('position'), normal = g.getAttribute('normal');
  triangles += p.count / 3;
  assert(p.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
  for (let i = 0; i < p.count; i += 3) {
    const centre = axis => (p[axis](i) + p[axis](i + 1) + p[axis](i + 2)) / 3;
    const x = centre('getX'), y = centre('getY'), z = centre('getZ'), base = heightAt(x, z);
    if (normal.getY(i) > 0.95 && y > base + 0.08) {
      maxError = Math.max(maxError, Math.abs(y - colliders.top(x, z, y, base)));
    }
  }
}
for (const arc of ARCS) for (let i = 1; i < arc.cuts.length; i++) for (let j = 1; j <= 9; j++) {
  const t = arc.cuts[i - 1] + (arc.cuts[i] - arc.cuts[i - 1]) * j / 10;
  transects++;
  let previous;
  for (let d = -0.8; d < 1.6; d += 0.04) {
    const x = arc.x + (arc.r + d) * Math.cos(t), z = arc.z + (arc.r + d) * Math.sin(t);
    const h = heightAt(x, z), y = colliders.top(x, z, previous ?? h, h);
    assert(Math.abs(y - colliders.top(x, z, h + 10, h)) < 0.02, 'Walker missed a tread');
    if (Math.abs(d) < 0.02) assert(y - h > 0.25, 'Buried stone');
    if (previous != null) maxStep = Math.max(maxStep, Math.abs(y - previous));
    previous = y;
  }
}
for (const [i, s] of colliders.groups.get('mall-steps').entries()) {
  assert.equal(s.f, RIM);
  if (i % 2) continue;
  for (const u of [-0.95, 0, 0.95]) for (const v of [-0.95, 0, 0.95]) {
    const x = s.x + s.ux * s.hx * u - s.uz * s.hz * v, z = s.z + s.uz * s.hx * u + s.ux * s.hz * v;
    embed = Math.min(embed, heightAt(x, z) - s.y0);
  }
}
assert(maxError < 0.03 && maxStep < STEP_UP && embed > 0.08 && triangles > 0 && triangles < 1200);
console.log(quality, { triangles, colliders: colliders.count, transects, maxError, maxStep, embed });
