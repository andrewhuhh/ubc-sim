// Checks the hidden parkour lines (activities/races/coursedata.js kind 'parkour'): the canopy-map trees near each line,
// and so the swing anchors traversal builds from them, are the same on every graphics preset (QUALITY.decor), every
// aerial checkpoint sits above the roof or ground under it, and each line's rig registers its fixed anchors.
import './browserish.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const { loadTerrain, heightAt } = await import('../src/world/terrain.js');
const { Physics } = await import('../src/world/physics.js');
const { plantRealTrees } = await import('../src/world/vegetation.js');
const { QUALITY } = await import('../src/core/quality.js');
const { COURSES } = await import('../src/activities/races/coursedata.js');
const { course, nearLine } = await import('../src/activities/races/racerules.js');

await loadTerrain('data/terrain.bin');
const raw = fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8');
let bad = 0;
const fail = (m) => { bad++; console.error('lines-check: ' + m); };

const near = (decor) => {
  QUALITY.decor = decor;
  const data = JSON.parse(raw);
  plantRealTrees(data, nearLine);
  return new Set(data.trees.filter((t) => nearLine(t[0], t[1], 48)).map((t) => t.slice(0, 2).join(',')));
};
const decor = QUALITY.decor, full = near(1), sets = [0.4, 0.6, 1.25].map(near);
QUALITY.decor = decor;
for (const [i, s] of sets.entries()) if (s.size !== full.size || [...s].some((k) => !full.has(k))) fail('trees near the lines differ at decor ' + [0.4, 0.6, 1.25][i] + ': ' + s.size + ' vs ' + full.size);

const physics = new Physics(JSON.parse(raw));
const lines = COURSES.filter((c) => c.kind === 'parkour');
if (!lines.length) fail('no parkour lines');
for (const c of lines) {
  const plan = course(c.id);
  for (const [k, g] of plan.seq.entries()) {
    if (g.y == null) continue;
    const b = physics.buildingAt(g.x, g.z), s = b && !b.open ? Math.max(b.top, heightAt(g.x, g.z)) : heightAt(g.x, g.z);
    if (g.y - g.band < s - 0.5 && g.y < s + 2) fail(c.id + ' checkpoint ' + (k + 1) + ' at ' + g.x + ',' + g.z + ' is inside ' + (b?.name || 'the ground') + ' (top ' + s.toFixed(1) + ', gate ' + g.y + ')');
  }
  for (const r of c.rig || []) {
    const [kind, x, z, base] = r;
    const top = kind === 'mast' ? physics.buildingAt(x, z)?.top : heightAt(x, z);
    if (top == null || Math.abs(top - base) > 1) fail(c.id + ' ' + kind + ' at ' + x + ',' + z + ' stands at ' + base + ' but the ' + (kind === 'mast' ? 'roof' : 'ground') + ' is at ' + (top?.toFixed(1) ?? 'nothing'));
    if (kind === 'crane' && physics.buildingAt(x, z)) fail(c.id + ' crane at ' + x + ',' + z + ' stands in a building');
  }
}
if (bad) process.exit(1);
console.log('lines-check: ' + lines.length + ' lines, ' + full.size + ' trees near them on every preset, checkpoints clear, rigs on their roofs');
