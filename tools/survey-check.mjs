import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';
import { attachSurvey } from './campus-survey.mjs';

const { prepareSurvey, drawOverride, drawTiers } = await import('../src/buildings/survey.js');
const { Acc, TRIM_ATTRS } = await import('../src/buildings/buildkit.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { Physics, pointInRing } = await import('../src/world/physics.js');
const { loadTerrain, baseOf } = await import('../src/world/terrain.js');
const { Color } = await import('three');
const read = name => JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8'));
const data = read('data/campus.json');
data.lots = read('data/lots.json');
const n = data.buildings.length;
const initial = attachSurvey(data);
const source = data.buildings.filter(b => b.survey);
assert.equal(source.length, read('docs/building-survey.json').eligibleHeights);
assert.equal(source.filter(b => b.id === 9822).length, 1);
assert.equal(source.find(b => b.id === 9822).n, 'Gordon B. Shrum Building');
assert(!source.some(b => /Irving K\. Barber|Koerner Library|AMS Student Nest/.test(b.n)));
const stale = structuredClone(source[0]);
delete stale.survey;
stale.p[0] += 1;
assert.equal(attachSurvey({buildings:[stale]}, read('data/building-survey.json'), {}, {}).count, 0);
await loadTerrain();
addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
const before = data.buildings.map(b => b.H);
prepareSurvey(data, false);
assert.deepEqual(data.buildings.map(b => b.H), before);
prepareSurvey(data, true);
const physics = new Physics(data);
assert.equal(physics.list.length, data.buildings.length + (data.under?.length || 0));
const active = data.buildings.filter(b => b.surveyed);
const stepped = active.filter(b => b.roofTiers);
let parts = 0, maxDeviation = 0;
const lidar = data.buildings.filter(b => b.lidarRoof);
assert.equal(lidar.length, 12, 'LiDAR footprint drift: rerun the roof fit');
const moved = structuredClone(lidar[0]);
delete moved.lidarRoof;
moved.p[0] += 0.1;
prepareSurvey({ buildings: [moved] });
assert(!moved.lidarRoof, 'Refused a stale LiDAR footprint');
let lidarParts = 0;
for (const b of active.concat(lidar)) {
  const top = b.H + Math.max(0, ...(b.roofTiers || []).map(t => t[0]));
  assert.ok(Number.isFinite(baseOf(b)) && b.H >= 3.5);
  if (b.lidarRoof) assert.equal(b.lh, top);
  else maxDeviation = Math.max(maxDeviation, Math.abs(top - b.survey.h));
  if (!b.roofTiers?.length) continue;
  const trim = new Acc(TRIM_ATTRS);
  drawTiers(trim, b, new Color('#aaaaaa'));
  const {position, normal} = trim.arrays();
  assert.ok(position.length && position.every(Number.isFinite) && normal.every(Number.isFinite));
  for (const [rise, p] of b.roofTiers) {
    const body = physics.tiers.find(t => t.rings[0] === p);
    if (b.lidarRoof) lidarParts++;
    else parts++;
    assert.equal(body.rings[0], p);
    assert.equal(body.top, baseOf(b) + (b.H + rise));
    // Pick a triangle centroid inside this tier, including for concave outlines.
    let found = false;
    for (let j = 0; j < position.length; j += 9) {
      if (normal[j+1] < 0.99 || Math.abs(position[j+1] - (b.H+rise)) > 0.001) continue;
      const x = (position[j]+position[j+3]+position[j+6])/3, z = (position[j+2]+position[j+5]+position[j+8])/3;
      if (!pointInRing(p,x,z)) continue;
      assert(physics.contains(body, x, z));
      assert(physics.groundAt(x,z,body.top+0.05,-Infinity) >= body.top - 0.001);
      found = true;
      break;
    }
    assert(found, 'Missing walkable top on ' + b.n);
  }
}
assert.equal(lidarParts, 48);
assert.equal(physics.tiers.length, parts + lidarParts);
console.log('LiDAR roofs', lidar.length, 'walkable patches', lidarParts);
assert(maxDeviation < 1e-6);
const trim = new Acc(TRIM_ATTRS);
const model = {vertices:[[0,0,0],[0,0,1],[1,0,0]],faces:[[0,1,2,'#ff0000']]};
for (const _ of drawOverride(trim, model)) { /* drain near-cell slices */ }
assert.deepEqual([...trim.arrays().color], [1,0,0,1,0,0,1,0,0]);
assert.equal(trim.arrays().normal[1], 1);
const stats = { sourceRecords:n, eligible:initial.count, applied:active.length, stepped:stepped.length, parts,
  overrides:active.filter(b=>b.customModel).length, maxDeviationMetres:+maxDeviation.toFixed(6),
  held:source.filter(b=>!b.surveyed).map(b=>b.n) };
console.log('survey-check',stats);
if (process.argv.includes('--write')) fs.writeFileSync(path.join(ROOT,'docs/survey-runtime.json'),JSON.stringify(stats,null,2)+'\n');
