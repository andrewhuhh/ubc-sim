// Henry Angus Building and the David Lam Centre alone on real terrain, on every graphics tier: the landmark takes the
// two records and falls back when they move, no furniture on any floor of the Sauder interior reaches its walls, and a
// walker gets from Main Mall and the tower's side door into the atrium and back, crosses the floor over the colonnade,
// and is stopped by the walls. No campus boot or streamed tiles.
// node tools/angus-check.mjs [low|medium|high|ultra] [-v]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const TIERS = ['low', 'medium', 'high', 'ultra'], tier = process.argv.find((a) => TIERS.includes(a)), verbose = process.argv.includes('-v');
if (!tier) {
  for (const t of TIERS) execFileSync(process.execPath, [fileURLToPath(import.meta.url), t, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(0);
}

await import('./browserish.mjs');
location.search = '?quality=' + tier;
const THREE = await import('three');
const { ANGUS, LAM, at } = await import('../src/landmarks/angusdata.js');
const { prepareAngus, addAngus } = await import('../src/landmarks/angus.js');
const { Physics } = await import('../src/world/physics.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { FOOT } = await import('../src/interiors/interior-props.js');
const { heightAt, loadTerrain, GROUND } = await import('../src/world/terrain.js');
await loadTerrain();

const campus = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url)));
const records = () => structuredClone(campus.buildings.filter((b) => (b.id === ANGUS.id && b.n === ANGUS.name) || (b.id === ANGUS.lam && !b.n)));
for (const i of [0, 1]) {
  const buildings = records();
  buildings[i].p[0] += 3;
  const was = structuredClone(buildings);
  assert.equal(prepareAngus({ buildings }), null, 'a moved outline should fall back to the generic shells');
  assert.deepEqual(buildings, was, 'the fallback changed the records');
}

const data = { buildings: records(), pois: [], areas: [], roads: [], trees: [], shops: [], furniture: {}, entrances: {}, sites: [] };
const plan = prepareAngus(data), group = new THREE.Group();
assert(plan, 'the landmark no longer matches the campus data');
addAngus(plan, { group, M: (color, o) => new THREE.MeshStandardMaterial({ color, ...o }) });
let triangles = 0;
group.traverse((m) => { if (m.isMesh) triangles += (m.geometry.index || m.geometry.attributes.position).count / 3; });

const physics = new Physics(data), scene = new THREE.Scene();
for (const _ of drawnColliders([group], physics)) { /* drain */ }
const interiors = new Interiors(data, { group }, physics, scene), entry = interiors.find({ id: ANGUS.id });
interiors.openEntry(entry, true);
const { room } = interiors.open.get(entry.rec);

/** How far (s, t) is inside a ring, negative outside. */
const depth = (r, s, t) => {
  let d = Infinity, inside = false;
  for (let i = 0, n = r.length; i < n; i += 2) {
    const [a, b, c, e] = [r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n]], f = Math.max(0, Math.min(1, ((s - a) * (c - a) + (t - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2)));
    d = Math.min(d, Math.hypot(s - a - f * (c - a), t - b - f * (e - b)));
    if (b > t !== e > t && s < a + ((t - b) / (e - b)) * (c - a)) inside = !inside;
  }
  return inside ? d : -d;
};
const levels = room.levels.map((y, i) => ({ i, y, ring: room.printAt(y), props: 0, least: Infinity }));
for (const [kind, list] of room.props) {
  const [w, d] = FOOT[kind] ?? [0.4, 0.4];
  for (const p of list) {
    const L = levels.findLast((l) => l.y <= p.y + 0.1), c = Math.cos(p.rot), n = Math.sin(p.rot);
    L.props++;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = (u * w) / 2, z = (v * d) / 2, in_ = depth(L.ring, p.s + x * c + z * n, p.t - x * n + z * c);
      if (in_ < L.least) Object.assign(L, { least: in_, worst: kind + ' at ' + p.s.toFixed(1) + ', ' + p.t.toFixed(1) });
    }
  }
}
for (const l of levels) {
  if (verbose) console.log('  Level ' + l.i + ': ' + l.props + ' props, the nearest ' + l.least.toFixed(2) + ' m inside the wall (' + l.worst + ')');
  assert(l.props > 0, 'Level ' + l.i + ' is empty');
  assert(l.least > 0.25, 'Level ' + l.i + ': ' + l.worst + ' reaches the outside wall (' + l.least.toFixed(2) + ' m inside it)');
}

const floorAt = (x, z, y) => {
  const h = interiors.groundAt(x, z, y, heightAt(x, z) + GROUND);
  return Math.max(h, physics.groundAt(x, z, y, h));
};
/** Walks local points from height y (over Level 1), or the ground; returns where it stopped, or null when it got there. */
function walk(points, y = null) {
  const pos = new THREE.Vector3(), [x0, z0] = at(...points[0]);
  pos.set(x0, y == null ? heightAt(x0, z0) + GROUND : plan.y + y, z0);
  pos.y = floorAt(x0, z0, pos.y + 0.1);
  for (let j = 1; j < points.length; j++) {
    const [a, b] = [points[j - 1], points[j]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.075);
    for (let i = 1; i <= n; i++) {
      const s = a[0] + ((b[0] - a[0]) * i) / n, t = a[1] + ((b[1] - a[1]) * i) / n, [x, z] = at(s, t);
      pos.x = x;
      pos.z = z;
      physics.resolve(pos, 0.36, 1.75);
      if (Math.hypot(pos.x - x, pos.z - z) > 0.02) return 'blocked at ' + s.toFixed(1) + ', ' + t.toFixed(1);
      const h = floorAt(x, z, pos.y);
      if (Math.abs(h - pos.y) > 0.42) return 'a ' + (h - pos.y).toFixed(2) + ' m step at ' + s.toFixed(1) + ', ' + t.toFixed(1);
      pos.y = h;
    }
  }
  return null;
}
/** There and back: from height y, or the ground outside, to height end. */
const passes = (name, pts, y, end = y) => {
  assert.equal(walk(pts, y), null, name);
  assert.equal(walk(pts.toReversed(), end), null, name + ', back');
};
const stops = (name, pts, y) => assert.match(walk(pts, y) ?? 'walked through', /blocked/, name);

const L2 = ANGUS.levels[2], L3 = ANGUS.levels[3];
passes('Main Mall to the atrium', [[15.3, -31.5], [15.3, -14]], null, 0);
passes('the side door to the atrium lounge', [[42.6, -2.6], [37, -2.6], [30.8, -5], [30.8, -9]], null, 0);
passes('the length of the colonnade', [[44, -26], [-19, -26]]);
passes('an office over the colonnade', [[-8.5, -27.2], [-8.5, -19]], L2);
stops('the ground floor wall', [[0, -26], [0, -20]]);
stops('the glass over the colonnade', [[-8.5, -26], [-8.5, -31]], L2);
stops('the glass of the University Boulevard corner', [[48.9, -26.5], [48.9, -31]], L3);
stops('the octagon', [[LAM.octagon.s, -38], [LAM.octagon.s, -27]]);
stops('the Lam Centre', [[-75, -31], [-75, -20]]);
stops('the tower', [[32, 34], [32, 26]]);
console.log('angus-check: ' + tier + ' ok, ' + levels.reduce((n, l) => n + l.props, 0) + ' props inside, ' + triangles + ' triangles');
