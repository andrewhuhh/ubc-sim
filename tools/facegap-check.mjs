// Face-gap check: every upright face a building shell draws, against its own building's collider (the footprint prism
// in world/physics.js and the podium step a tall block's tower sits back from). A face the collider stands proud of
// holds a climber or a leaning walker that far out in the air (AGA-536: Cedar House's tower, drawn 1.6 m in from the
// footprint above its podium, was climbed 2 m off the brick). For each face, from its centre the collider is followed out
// along the face's normal to where it ends: that distance is the face's gap. A face whose collider runs on past REACH,
// or ends much further out than the footprint's nearest wall (through the building to its far side), is a back face
// inside the building and is skipped, as are faces under 0.25 m2 and faces below step height.
// Each podium tower is also probed: a climber is held on the tower's face and on the podium's wall, and the ledge
// between them is stood on. Fails when a building's largest gap passes MAX, but for the buildings in tools/facegap-known.json, which may not grow
// (--write rewrites it). --csv out.csv writes every building's largest gap; --near x,z,r limits the run to a disc;
// --top N lists the worst N buildings.
// node tools/facegap-check.mjs [--csv out.csv] [--near x,z,r] [--top N] [--write]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

await import('../src/render/instancecolor.js');
const THREE = await import('three');
const { loadTerrain, heightAt, GROUND } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics } = await import('../src/world/physics.js');
const { STEP_UP } = await import('../src/world/colliders.js');

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const csv = opt('--csv'), topN = +(opt('--top') || 10), near = opt('--near')?.split(',').map(Number);
/** Metres a face may sit inside its collider; window reveals and plinths sit well inside it. */
const MAX = 0.3;
const MIN_AREA = 0.25, STEP = 0.05, REACH = 4, OWN = 0.5;

await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
const shells = new THREE.Group();
const buildings = addBuildings({ data, group: shells, renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const physics = new Physics(data);

// The building a face belongs to: of the footprints holding its centre or within OWN m of it, the one whose wall is
// nearest (a lower part's wall inside a taller part's footprint is the lower part's).
function owner(x, z) {
  let best = null, bd = Infinity;
  physics.query(x - OWN, z - OWN, x + OWN, z + OWN, (b) => {
    if (b.under) return;
    const d2 = physics.closest(b, x, z)[2];
    if (d2 < bd && (d2 < OWN * OWN || physics.contains(b, x, z))) { bd = d2; best = b; }
  });
  return best;
}
// Whether the building's own collider fills (x, y, z), the way the walker meets it.
const solid = (b, x, y, z) => y > b.m && physics.contains(b, x, z) && y < (physics.topAt ? physics.topAt(b, x, z) : b.top) && (!b.tower || y < b.ledge || physics.contains(b.tower, x, z));

const per = new Map();
let pass = 0;
const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function measure(root, skip) {
  root.updateMatrixWorld(true);
  const list = [];
  root.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position && !skip(o)) list.push(o); });
  for (const o of list) {
    const pos = o.geometry.attributes.position, idx = o.geometry.index, cnt = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < cnt; i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld);
      e1.subVectors(v[1], v[0]);
      e2.subVectors(v[2], v[0]);
      n.crossVectors(e1, e2);
      const area = n.length() / 2;
      if (area < MIN_AREA) continue;
      n.normalize();
      if (Math.abs(n.y) > 0.3) continue;
      c.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3);
      if (near && Math.hypot(c.x - near[0], c.z - near[1]) > near[2]) continue;
      if (c.y - (heightAt(c.x, c.z) + GROUND) < STEP_UP) continue;
      const b = owner(c.x, c.z);
      if (!b) continue;
      const hx = n.x / Math.hypot(n.x, n.z), hz = n.z / Math.hypot(n.x, n.z);
      let d = STEP;
      while (d <= REACH && solid(b, c.x + hx * d, c.y, c.z + hz * d)) d += STEP;
      const gap = d - STEP;
      if (d > REACH || (gap > 0 && gap > Math.sqrt(physics.closest(b, c.x, c.z)[2]) * 1.5 + 0.1)) continue;
      const key = b.src;
      const r = per.get(key) || per.set(key, { b, gap: 0, at: null, area: 0, faces: 0, pass: -1, now: 0, n: 0 }).get(key);
      if (r.pass !== pass) { r.pass = pass; r.now = 0; r.n = 0; }
      r.n++;
      r.faces = Math.max(r.faces, r.n);
      if (gap > MAX) r.area = Math.max(r.area, (r.now += area));
      if (gap > r.gap || !r.at) { r.gap = Math.max(r.gap, gap); r.at = [c.x, c.y, c.z]; r.mesh = o.name; }
    }
  }
}

// Shells as the game streams them near the player: each window is measured while it is shown, since the next one reuses
// its pool space.
const seen = new Set(), far = new Set(buildings.far);
for (const b of physics.list) {
  const k = Math.floor(b.minx / 120) + ',' + Math.floor(b.minz / 120);
  if (seen.has(k)) continue;
  seen.add(k);
  const at = new THREE.Vector3((b.minx + b.maxx) / 2, 0, (b.minz + b.maxz) / 2);
  if (near && Math.hypot(at.x - near[0], at.z - near[1]) > near[2] + 150) continue;
  for (let i = 0; i < 400; i++) buildings.update(at);
  pass++;
  measure(shells, (o) => far.has(o));
}

const rows = [...per.values()].sort((a, b) => b.gap - a.gap);
const name = (r) => r.b.name || 'building ' + r.b.src.id;
const fmt = (r) => name(r) + ' (id ' + r.b.src.id + ', H ' + r.b.src.H + ' m' + (r.b.src.fac?.pod ? ', podium ' + r.b.src.fac.pod.toFixed(1) + ' m' : '') + '): ' + r.gap.toFixed(2) + ' m, ' + r.area.toFixed(0) + ' m2 over ' + MAX + ' m, at ' + r.at.map((x) => x.toFixed(1)).join(',');
if (csv) {
  const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
  const lines = ['id,name,kind,H,floors,podium,pitched,max_gap_m,area_over_m2,faces,mesh,under_top_m,x,y,z'];
  for (const r of rows) { const s = r.b.src; lines.push([s.id, q(s.n || ''), s.k || '', s.H, s.l || '', s.fac?.pod ? s.fac.pod.toFixed(2) : '', s.roof ? 1 : '', r.gap.toFixed(2), r.area.toFixed(1), r.faces, r.mesh || '', (r.b.top - r.at[1]).toFixed(1), ...r.at.map((x) => x.toFixed(1))].join(',')); }
  fs.writeFileSync(csv, lines.join('\n') + '\n');
}
// Buildings whose gaps predate this check, by id and first corner (ids repeat), each held to its gap:
// a building may not join the list or grow (one that leaves it is noted, and --write rewrites the list from this run).
const KNOWN = path.join(ROOT, 'tools/facegap-known.json');
const known = fs.existsSync(KNOWN) ? JSON.parse(fs.readFileSync(KNOWN, 'utf8')) : {};
const now = {};
const keyOf = (d) => d.id + '@' + Math.round(d.p[0]) + ',' + Math.round(d.p[1]);
for (const r of rows) if (r.gap > MAX) now[keyOf(r.b.src)] = +r.gap.toFixed(2);
const towers = data.buildings.filter((b) => b.tower).length;
console.log('facegap-check: ' + rows.length + ' buildings (' + towers + ' podium towers), ' + Object.keys(now).length + ' with a face more than ' + MAX + ' m inside its collider, ' + Object.keys(known).length + ' known');
for (const r of rows.slice(0, topN)) console.log('  ' + fmt(r));
if (args.includes('--write')) {
  fs.writeFileSync(KNOWN, JSON.stringify(Object.fromEntries(Object.entries(now).sort(([a], [b]) => parseInt(a) - parseInt(b))), null, 1) + '\n');
  console.log('wrote ' + path.relative(ROOT, KNOWN));
  process.exit(0);
}
let failed = 0;
for (const r of rows) {
  const k = known[keyOf(r.b.src)];
  if (r.gap <= MAX || (k != null && r.gap <= k + 0.05)) continue;
  console.log('FAIL ' + fmt(r) + (k != null ? ' (known ' + k + ' m)' : ''));
  failed++;
}
const gone = near ? [] : Object.keys(known).filter((id) => now[id] == null);
if (gone.length) console.log('note: ' + gone.join(', ') + ' no longer have a face inside their collider; --write takes them out of tools/facegap-known.json');
// Each podium tower, at the middle of its longest wall: a climber leaning on the tower is held on its face, the ledge in
// front of it is stood on at the podium's roof, and the podium's wall below still holds a climber at the footprint.
const R = 0.36, body = new THREE.Vector3();
const held = (x, y, z, ex, ez) => {
  body.set(x, y, z);
  physics.resolve(body, R, 1.7);
  return Math.hypot(body.x - ex, body.z - ez);
};
for (const b of physics.list) {
  if (!b.tower) continue;
  const r = b.tower.rings[0];
  let best = -1, ax = 0, az = 0, dx = 0, dz = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (l > best) { best = l; ax = r[i]; az = r[i + 1]; dx = (r[j] - r[i]) / l; dz = (r[j + 1] - r[i + 1]) / l; }
  }
  const mx = ax + dx * best / 2, mz = az + dz * best / 2;
  let nx = dz, nz = -dx;
  if (physics.contains(b.tower, mx + nx * 0.1, mz + nz * 0.1)) { nx = -nx; nz = -nz; }
  const [ox, oz, od2] = physics.closest(b, mx + nx * 0.8, mz + nz * 0.8), od = Math.sqrt(od2);
  const oy = b.ledge + Math.min(6, (b.top - b.ledge) / 2), lift = physics.groundAt(mx + nx * 0.8, mz + nz * 0.8, b.ledge + 0.3, -Infinity);
  const tower = held(mx + nx * (R - 0.15), oy, mz + nz * (R - 0.15), mx, mz);
  const podium = held(ox + (ox - mx - nx * 0.8) / od * (R - 0.15), b.ledge - 3, oz + (oz - mz - nz * 0.8) / od * (R - 0.15), ox, oz);
  const bad = [Math.abs(tower - R) > 0.05 && 'a climber on the tower is held ' + tower.toFixed(2) + ' m off its face', Math.abs(lift - b.ledge) > 0.05 && 'the ledge stands at ' + lift.toFixed(2) + ' m, not the podium roof ' + b.ledge.toFixed(2) + ' m', Math.abs(podium - R) > 0.05 && 'a climber on the podium is held ' + podium.toFixed(2) + ' m off its wall'].filter(Boolean);
  for (const m of bad) console.log('FAIL ' + (b.name || 'building ' + b.src.id) + ': ' + m);
  failed += bad.length;
}
if (failed) process.exit(1);
console.log('ok');
