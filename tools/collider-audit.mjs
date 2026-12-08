// Collider audit: visible exterior geometry a walker can meet but not touch. The world is built the way the game builds
// it (buildings with their near shells, landmarks, storefronts) and every triangle of it is sampled:
// - a top (facing up, steeper than 60 degrees counts as a wall) is landed on from 0.3 m above: the ground physics finds
//   there must be within 0.35 m of the face, else a walker sinks into it or drops through it;
// - a wall (facing sideways) is leaned on at body height from its visible side: a walker overlapping it by 15 cm must be
//   pushed out, else it walks through; a wall out of a walker's reach (more than body height over the ground before
//   it) is a climb face, leaned on by a climber centred on it, so an upper storey that oversails the walls below needs
//   its own collider.
// Samples are weighted by area and grouped by class (landmark, building shell, storefront) and by the nearest named
// building. Faces under 0.25 m2, inside a footprint (a closed building is solid) or below step height, tops narrower than
// half a metre (ledges, copings) and soft materials (foliage, flags, water; see world/drawn.js) are skipped.
// --parity prints each collider family's count and shape hash, to show a change leaves the rest alone; --bare skips the
// drawn colliders (the world as it was before them).
// node tools/collider-audit.mjs [--json out.json] [--top N] [--class landmark|shell|front] [--near x,z,r] [--parity] [--bare]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';
import { attachSurvey } from './campus-survey.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt, GROUND } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics } = await import('../src/world/physics.js');
const { STEP_UP, colliders } = await import('../src/world/colliders.js');
const { drawnColliders, unsolid } = await import('../src/world/drawn.js');

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const jsonOut = opt('--json'), topN = +(opt('--top') || 12), only = opt('--class'), near = opt('--near')?.split(',').map(Number);
const R = 0.36, TALL = 1.7, MIN_AREA = 0.25, LAND = 0.35, LEAN = 0.15, NARROW = 0.5;

await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
attachSurvey(data);
const { prepareSurvey } = await import('../src/buildings/survey.js');
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
prepareSurvey(data);
initClearance(data);
planSupports(data);
const shells = new THREE.Group(), marks = new THREE.Group(), fronts = new THREE.Group();
const buildings = addBuildings({ data, group: shells, renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
addLandmarks({ data, group: marks, paint: (m) => m });
addStorefronts({ data, group: fronts });
const physics = new Physics(data);
const terrain = (x, z) => heightAt(x, z) + GROUND;
const t0 = performance.now(), run = drawnColliders([marks, fronts], physics);
let step, slices = 0, worst = 0;
if (!args.includes('--bare')) for (;;) { const s0 = performance.now(); step = run.next(); worst = Math.max(worst, performance.now() - s0); slices++; if (step.done) break; }
const drawn = step?.value || 0;
console.log('drawn colliders: ' + drawn + ' in ' + (performance.now() - t0).toFixed(0) + ' ms, ' + slices + ' slices, longest ' + worst.toFixed(1) + ' ms');

// Every triangle under root in world space; skip(o) leaves a mesh out.
function* triangles(root, skip = () => false) {
  root.updateMatrixWorld(true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m = new THREE.Matrix4(), im = new THREE.Matrix4();
  const list = [];
  root.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position && o.visible !== false && !skip(o)) list.push(o); });
  for (const o of list) {
    const mats = [].concat(o.material);
    if (o.userData.soft || mats.some(unsolid)) continue;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      m.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiply(im); }
      for (let i = 0; i + 2 < n; i += 3) {
        for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(m);
        yield v;
      }
    }
  }
}

const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
const totals = {}, groups = new Map();
const owner = (x, z) => {
  const b = physics.nearestNamed(x, z, 25);
  return b ? b.name : Math.round(x / 50) * 50 + ',' + Math.round(z / 50) * 50;
};
const add = (cls, kind, x, y, z, area, gap) => {
  const t = (totals[cls + ' ' + kind] ||= { area: 0, gap: 0 });
  t.area += area;
  if (!gap) return;
  t.gap += area;
  const key = cls + ' ' + kind + ' | ' + owner(x, z);
  const g = groups.get(key) || groups.set(key, { cls, kind, owner: owner(x, z), area: 0, at: null, worst: 0 }).get(key);
  g.area += area;
  if (area > g.worst) { g.worst = area; g.at = [+x.toFixed(1), +y.toFixed(1), +z.toFixed(1)]; }
};
const inFoot = (x, z, y) => {
  const b = physics.buildingAt(x, z);
  return b && y < b.top - 0.05 && y > b.m;
};

// A point on the face (barycentric u, v), checked as a top or a wall. Returns whether it has a collider.
function sample(kind, tri, u, w, high) {
  p.copy(tri[0]).multiplyScalar(1 - u - w).addScaledVector(tri[1], u).addScaledVector(tri[2], w);
  if (kind === 'top') {
    const g = physics.groundAt(p.x, p.z, p.y + 0.3, terrain(p.x, p.z));
    sample.foot = physics.buildingAt(p.x, p.z) ? 'sinks' : 'drops';
    return g >= p.y - LAND;
  }
  const foot = physics.groundAt(p.x + nrm.x * 0.5, p.z + nrm.z * 0.5, p.y, terrain(p.x, p.z));
  if (p.y - foot < STEP_UP || (!high && p.y - foot > TALL)) return null;
  const y = high ? p.y - TALL / 2 : Math.max(foot, p.y - TALL + 0.2);
  const at = new THREE.Vector3(p.x + nrm.x * (R - LEAN), y, p.z + nrm.z * (R - LEAN));
  if (inFoot(at.x, at.z, y + 0.5)) return null;
  const was = at.clone();
  physics.resolve(at, R, TALL);
  return at.distanceToSquared(was) > 1e-6;
}

function audit(cls, root, skip) {
  for (const tri of triangles(root, skip)) {
    e1.subVectors(tri[1], tri[0]);
    e2.subVectors(tri[2], tri[0]);
    nrm.crossVectors(e1, e2);
    const area = nrm.length() / 2;
    if (area < MIN_AREA) continue;
    nrm.normalize();
    c.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3);
    if (near && Math.hypot(c.x - near[0], c.z - near[1]) > near[2]) continue;
    const ground = terrain(c.x, c.z);
    const kind = nrm.y > 0.5 ? 'top' : Math.abs(nrm.y) < 0.3 ? 'wall' : null;
    if (!kind || c.y - ground < STEP_UP) continue;
    if (kind === 'top' && inFoot(c.x, c.z, c.y)) continue;
    if (kind === 'top' && (2 * area) / Math.max(e1.length(), e2.length(), e1.clone().sub(e2).length()) < NARROW) continue;
    const high = kind === 'wall' && c.y - physics.groundAt(c.x + nrm.x * 0.5, c.z + nrm.z * 0.5, c.y, terrain(c.x, c.z)) > TALL;
    const pts = area > 6 ? [[1 / 3, 1 / 3], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]] : [[1 / 3, 1 / 3]];
    let held = 0, n = 0;
    for (const [u, w] of pts) {
      const h = sample(kind, tri, u, w, high);
      if (h == null) continue;
      n++;
      if (h) held++;
    }
    if (!n) continue;
    add(cls, kind === 'top' ? 'top ' + sample.foot : high ? 'climb' : kind, c.x, c.y, c.z, area, held / n < 0.5);
  }
}

// Building shells as the game draws them near the player: stream every cell in, a cell's worth of buildings at a time.
const seen = new Set();
for (const b of physics.list) {
  const k = Math.floor(b.minx / 120) + ',' + Math.floor(b.minz / 120);
  if (seen.has(k)) continue;
  seen.add(k);
  const at = new THREE.Vector3((b.minx + b.maxx) / 2, 0, (b.minz + b.maxz) / 2);
  if (near && Math.hypot(at.x - near[0], at.z - near[1]) > near[2] + 150) continue;
  for (let i = 0; i < 400; i++) buildings.update(at);
}
const farSet = new Set(buildings.far);
if (!only || only === 'shell') audit('shell', shells, (o) => farSet.has(o));
if (!only || only === 'landmark') audit('landmark', marks);
if (!only || only === 'front') audit('front', fronts);

// Parity: every collider's count and an FNV hash of its shape, by group family (the part of its group before ':').
const fams = new Map(), seenShapes = new Set();
for (const cell of colliders.cells.values()) {
  for (const sh of cell) {
    if (seenShapes.has(sh)) continue;
    seenShapes.add(sh);
    const fam = String(sh.g ?? '-').split(':')[0], f = fams.get(fam) || fams.set(fam, { n: 0, h: [] }).get(fam);
    f.n++;
    f.h.push([sh.k, sh.x, sh.z, sh.ux, sh.uz, sh.hx, sh.hz, sh.y0, sh.y1, sh.f].map((x) => (+x).toFixed(3)).join(','));
  }
}
const fnv = (list) => {
  let h = 0x811c9dc5;
  for (const ch of list.sort().join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
};
const parity = Object.fromEntries([...fams].sort().map(([k, f]) => [k, f.n + ' ' + fnv(f.h)]));
if (args.includes('--parity')) console.log('parity ' + JSON.stringify(parity));

const rows = [...groups.values()].sort((a, b) => b.area - a.area);
console.log('class kind: gap m2 of m2');
for (const [k, t] of Object.entries(totals)) console.log('  ' + k + ': ' + t.gap.toFixed(0) + ' of ' + t.area.toFixed(0));
console.log('worst ' + topN + ':');
for (const r of rows.slice(0, topN)) console.log('  ' + r.cls + ' ' + r.kind + ' ' + r.area.toFixed(1) + ' m2 ' + r.owner + ' at ' + r.at.join(','));
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ totals, parity, rows }, null, 1));
