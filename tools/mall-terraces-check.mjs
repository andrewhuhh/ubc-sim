// Run the four terraces on each preset's real RTIN terrain, without starting a game.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tier = process.argv[2];
if (!tier) {
  const profiles = [];
  for (const preset of ['low', 'medium', 'high', 'ultra']) {
    const result = execFileSync(process.execPath, [fileURLToPath(import.meta.url), preset, '--compare'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
    });
    const { summary, elevations } = JSON.parse(result);
    console.log(summary);
    profiles.push(elevations);
  }
  const ranges = profiles[0].map((_, i) => {
    const tops = profiles.map(heights => heights[i]);
    return Math.max(...tops) - Math.min(...tops);
  }).sort((a, b) => a - b);
  const median = ranges[Math.floor(ranges.length / 2)], max = ranges.at(-1);
  assert(median < 0.12 && max < 0.40, 'Excessive cross-preset height difference');
  console.log('Cross-preset stone height range: median ' + median.toFixed(3) + ' m, maximum ' + max.toFixed(3) + ' m');
  process.exit(0);
}

await import('./browserish.mjs');
location.search = '?quality=' + tier;
const { QUALITY } = await import('../src/core/quality.js');
const { addMallTerraces } = await import('../src/landmarks/mallterraces.js');
const { TERRACES } = await import('../src/landmarks/mallterracesdata.js');
const { Merge } = await import('../src/landmarks/shapes.js');
const { colliders, RIM, STEP_UP } = await import('../src/world/colliders.js');
const { Physics } = await import('../src/world/physics.js');
const { buildTerrain, heightAt, loadTerrain } = await import('../src/world/terrain.js');
assert.equal(QUALITY.tier, tier);
await loadTerrain();
buildTerrain(() => {});

const physics = new Physics({ buildings: [] });
const materials = ['stone', 'concrete', 'darkConcrete', 'soil', 'turf'];
const batches = new Map(materials.map(material => [material, new Merge()]));
addMallTerraces({ merge: material => batches.get(material), mats: Object.fromEntries(materials.map(m => [m, m])) });
const segments = TERRACES.reduce((n, arc) => n + arc.cuts.length - 1, 0);
assert.equal(segments, 46);
assert.equal(colliders.count, 2 * segments);
assert(colliders.groups.get('mall-terraces').every(s => s.f === RIM));

// Fixed survey control points on the stone. The samples in the three gaps and
// a metre past each end must see neither a hidden top nor a raised ground plane.
const controls = [[-692.02, -744.76], [-690.89, -746.58], [-687.01, -751.70], [-684.72, -755.35]];
const polar = (arc, a, radius) => [arc.x + Math.cos(a) * radius, arc.z + Math.sin(a) * radius];
function bareGround(x, z) {
  const base = heightAt(x, z);
  assert.equal(colliders.top(x, z, base + 5), -Infinity, 'Unexpected support outside a terrace');
  assert.equal(physics.groundAt(x, z, base + 5, base), base, 'Raised lawn in a gap');
}
for (let i = 0; i < controls.length; i++) {
  const [x, z] = controls[i], base = heightAt(x, z);
  assert(physics.groundAt(x, z, base, base) > base + 0.25, 'Missing surveyed stone cap');
  const arc = TERRACES[i];
  bareGround(...polar(arc, arc.cuts[0] - 1 / arc.r, arc.r));
  bareGround(...polar(arc, arc.cuts.at(-1) + 1 / arc.r, arc.r));
  if (i === 0) continue;
  const [px, pz] = controls[i - 1];
  // The first gap is narrow; allow for the first stone's outer earth bank.
  const t = i === 1 ? 0.75 : 0.5;
  bareGround(px + t * (x - px), pz + t * (z - pz));
}

let triangles = 0, maxSurfaceError = 0, buriedEdges = 0;
for (const [material, batch] of batches) {
  const g = batch.geometry(), p = g.getAttribute('position'), normal = g.getAttribute('normal');
  assert(p.count && p.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
  triangles += p.count / 3;
  for (let i = 0; i < p.count; i += 3) {
    const center = axis => (p[axis](i) + p[axis](i + 1) + p[axis](i + 2)) / 3;
    const x = center('getX'), y = center('getY'), z = center('getZ'), base = heightAt(x, z);
    if (normal.getY(i) > 0.95 || material === 'turf') {
      const floor = physics.groundAt(x, z, y, base);
      maxSurfaceError = Math.max(maxSurfaceError, Math.abs(floor - Math.max(y, base)));
    }
    if (material === 'stone' || material === 'concrete') {
      if (p.getY(i) < heightAt(p.getX(i), p.getZ(i)) - 0.08) buriedEdges++;
    }
  }
  g.dispose();
}
assert(triangles <= 1000 && buriedEdges >= segments, 'Expected a small mesh with embedded stone footings');
assert(maxSurfaceError < 0.035, 'Visible top to collision error: ' + maxSurfaceError);

// Use the same body radius, side resolution and foot-height query as the walking
// loop. Carry the previous foot height to the next sample: a levitating probe
// could land on a ledge whose riser a player could never mount.
let maxStep = 0, transects = 0;
const elevations = [];
function cross(arc, angle, reverse) {
  let previousY;
  for (let j = 0; j <= 60; j++) {
    const d = -0.8 + (reverse ? 60 - j : j) * 0.04;
    const [x, z] = polar(arc, angle, arc.r + d);
    const base = heightAt(x, z), feet = previousY ?? base;
    const pos = { x, y: feet, z };
    assert.equal(physics.resolve(pos, 0.36, 1.7), null, 'Terrace pushed a walker sideways');
    const y = physics.groundAt(x, z, feet, base);
    assert.equal(y, physics.groundAt(x, z, base + 5, base), 'Walker failed to mount a tread');
    if (Math.abs(d) < 0.01) assert(y > base + 0.25, 'Buried stone or a seam hole');
    if (previousY != null) maxStep = Math.max(maxStep, Math.abs(y - previousY));
    previousY = y;
  }
  transects++;
}
for (const arc of TERRACES) {
  for (let i = 1; i < arc.cuts.length; i++) {
    const left = arc.cuts[i - 1], right = arc.cuts[i];
    for (const t of [0.1, 0.5, 0.9]) {
      const angle = left + (right - left) * t;
      const [x, z] = polar(arc, angle, arc.r), base = heightAt(x, z);
      elevations.push(physics.groundAt(x, z, base, base));
      cross(arc, angle, false);
      cross(arc, angle, true);
    }
    if (i < arc.cuts.length - 1) cross(arc, right, false);
  }
}
assert(maxStep < STEP_UP, 'Walking profile exceeds the step limit: ' + maxStep);
const summary = tier + ': ' + triangles + ' triangles, ' + colliders.count + ' supports, ' + transects +
  ' walking profiles; worst step ' + maxStep.toFixed(3) + ' m, surface error ' + maxSurfaceError.toFixed(3) + ' m';
console.log(process.argv[3] === '--compare' ? JSON.stringify({ summary, elevations }) : summary);
