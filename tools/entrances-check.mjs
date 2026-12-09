// Entrances check: the main entrances of the buildings in ENTRANCES can be reached on foot from open ground and lead in
// to the floor they open on. The world is built as interiors-walk-check builds it (buildings, landmarks, storefronts and
// their colliders, no renderer) and each listed building's interior is opened. For every door it opens (a wing's portal
// aside): a walker flood-fills a 0.5 m grid from open ground 16 m out to the door's foot (1 m outside it), stepped like
// interiors-walk-check, then walks in straight on at 3 m/s and must arrive `reach` metres inside (1.2 m for a door that
// isn't named), standing on the door's own floor, and walk back out. A named entrance must also stand within 1.5 m of
// its spot on its level, so moving, dropping or re-levelling one fails. interiors-walk-check fails a door only when a
// walker stalls more than 0.2 m out, which a wall across the doorway (0.25 m in) never makes it do; this check fails it.
// node tools/entrances-check.mjs [-v]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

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
const { Interiors } = await import('../src/interiors/interiors.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');
const { GRAVITY } = await import('../src/player/movedata.js');

/**
 * Buildings by campus id, with their named entrances: at [s, t] in the interior's frame, level (an index into its
 * levels) and reach (metres a walker must get in straight on, on that floor). Every other door of the building is
 * checked with a 1.2 m reach (past its threshold) on its own floor.
 */
const ENTRANCES = {
  2116: {
    name: 'Irving K. Barber Learning Centre',
    doors: [
      { name: 'East Mall (Level 1, at grade)', at: [10.5, -29.66], level: 0, reach: 3.5 },
      // Straight on through the heritage hall, between the twin stairs, to the Level 2 foyer.
      { name: 'Main Mall heritage steps (Level 2)', at: [10.8, 29.66], level: 1, reach: 33 },
      { name: 'Agricultural Road (Level 1, south-east stair)', at: [65.44, -25.4], level: 0, reach: 4 },
    ],
  },
  2114: { name: 'Walter C. Koerner Library', doors: [] },
  426: { name: 'AMS Student Nest', doors: [] },
};

const verbose = process.argv.includes('-v');
await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
addBuildings({ data, group: new THREE.Group(), renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const marks = new THREE.Group(), fronts = new THREE.Group();
addLandmarks({ data, group: marks, paint: (m) => m });
const world = { group: new THREE.Group() };
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const interiors = new Interiors(data, world, physics, new THREE.Scene());

const TALL = 1.7, R = 0.36, DT = 1 / 60, H = 0.5, OUT = 16;
const terrain = (x, z) => heightAt(x, z) + GROUND;
const clear = (x, y, z) => {
  const p = new THREE.Vector3(x, y, z);
  physics.resolve(p, R, TALL);
  return Math.hypot(p.x - x, p.z - z) < 1e-6;
};

// Walk from (x0, y, z0) to (x1, z1) at 5.5 m/s, held to the ground; returns where it ends.
function walk(x0, y, z0, x1, z1) {
  const pos = new THREE.Vector3(x0, y, z0), n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (5.5 * DT)));
  for (let k = 0; k < n; k++) {
    const fromY = pos.y;
    pos.x += (x1 - x0) / n;
    pos.z += (z1 - z0) / n;
    physics.headroom(pos, fromY, TALL);
    physics.resolve(pos, R, TALL);
    pos.y = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
  }
  return pos;
}

// Walk at velocity (vx, vz) from (x0, y0, z0) for up to secs, stepped like main.js (sub-steps of at most 0.3 m, the
// ground snap once per step, gravity off a ledge). Returns where it stopped, or null once done(pos) holds.
function stride(x0, y0, z0, vx, vz, secs, done) {
  const pos = new THREE.Vector3(x0, y0, z0), sub = Math.min(8, Math.ceil((Math.hypot(vx, vz) * DT) / 0.3) || 1);
  let vy = 0;
  for (let t = 0; t < secs; t += DT) {
    const fromY = pos.y;
    vy -= GRAVITY * DT;
    for (let i = 0; i < sub; i++) {
      pos.x += (vx * DT) / sub;
      pos.z += (vz * DT) / sub;
      pos.y += (vy * DT) / sub;
      physics.resolve(pos, R, TALL);
    }
    const g = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
    if (pos.y <= g || pos.y - g < 0.25) { pos.y = g; vy = 0; }
    if (done(pos)) return null;
  }
  return pos;
}

// Whether a walker gets on foot from open ground (OUT m out, outside every footprint, on the terrain) to within 0.75 m
// of (fx, fz): a flood fill over a 0.5 m grid round it, each move a walk to the next cell that must land on it.
function reachable(fx, fz) {
  const key = (i, j, y) => i + ',' + j + ',' + Math.round(y * 2), seen = new Set(), q = [], N = Math.ceil(OUT / H);
  for (let i = -N; i <= N; i++) {
    for (let j = -N; j <= N; j++) {
      const d = Math.hypot(i, j) * H;
      if (d < OUT - 0.75 || d > OUT) continue;
      const x = fx + i * H, z = fz + j * H, ty = terrain(x, z);
      if (physics.buildingAt(x, z)) continue;
      const y = physics.groundAt(x, z, ty + 0.3, ty);
      if (Math.abs(y - ty) > 0.3 || !clear(x, y, z)) continue;
      seen.add(key(i, j, y));
      q.push([i, j, y]);
    }
  }
  const seeds = q.length;
  for (let k = 0; k < q.length; k++) {
    const [i, j, y] = q[k];
    if (Math.hypot(i, j) * H <= 0.75) return { seeds, nodes: q.length };
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj;
      if (Math.hypot(ni, nj) * H > OUT) continue;
      const tx = fx + ni * H, tz = fz + nj * H, p = walk(fx + i * H, y, fz + j * H, tx, tz);
      if (Math.hypot(p.x - tx, p.z - tz) > 0.05) continue;
      const kk = key(ni, nj, p.y);
      if (seen.has(kk)) continue;
      seen.add(kk);
      q.push([ni, nj, p.y]);
    }
  }
  return { seeds, nodes: q.length, none: true };
}

const fails = [];
let checked = 0;
for (const [id, spec] of Object.entries(ENTRANCES)) {
  const rec = physics.list.find((r) => String(r.src?.id) === id);
  const e = rec && interiors.entry(rec);
  if (!e) {
    fails.push(spec.name + ': no building ' + id + ' with an interior');
    continue;
  }
  interiors.openEntry(e, true);
  const st = interiors.open.get(rec), Rm = st.room, doors = (rec.doors || []).filter((d) => !d.portal), named = new Map();
  for (const n of spec.doors) {
    const y = st.y + Rm.ly(n.level), d = doors.find((d) => Math.hypot(d.s - n.at[0], d.t - n.at[1]) < 1.5 && Math.abs(d.y - y) < 0.05);
    if (d) named.set(d, n);
    else fails.push(spec.name + ', ' + n.name + ': no door within 1.5 m of ' + n.at.join(', ') + ' on ' + (Rm.names?.[n.level] || 'level ' + n.level));
  }
  for (const d of doors) {
    checked++;
    const n = named.get(d), what = spec.name + ', ' + (n ? n.name : 'door at ' + d.s.toFixed(1) + ', ' + d.t.toFixed(1)), reach = n?.reach ?? 1.2;
    const fx = d.x + d.nx, fz = d.z + d.nz, r = reachable(fx, fz);
    if (r.none) {
      fails.push(what + ': not reachable on foot from open ground ' + OUT + ' m out (' + r.seeds + ' starts, ' + r.nodes + ' places reached)');
      continue;
    }
    const fy = physics.groundAt(fx, fz, d.y + 0.3, terrain(fx, fz)), into = (p) => -((p.x - d.x) * d.nx + (p.z - d.z) * d.nz);
    let end = null;
    const stop = stride(fx, fy, fz, -d.nx * 3, -d.nz * 3, (reach + 1) / 3 + 1.5, (p) => into(p) >= reach && Boolean((end = p.clone())));
    if (stop) {
      fails.push(what + ': walking in stops ' + into(stop).toFixed(2) + ' m inside, short of ' + reach + ' m');
      continue;
    }
    if (Math.abs(end.y - d.y) > 0.1) {
      fails.push(what + ': arrives ' + (end.y - d.y).toFixed(2) + ' m off its floor');
      continue;
    }
    const back = stride(end.x, end.y, end.z, d.nx * 3, d.nz * 3, (reach + 4) / 3 + 1.5, (p) => into(p) <= -3);
    if (back) fails.push(what + ': walking back out stops ' + into(back).toFixed(2) + ' m inside');
    else if (verbose) console.log('  ' + what + ': reached from ' + r.seeds + ' starts (' + r.nodes + ' places), in ' + reach + ' m and back out');
  }
  interiors.close(st);
}

console.log('entrances check: ' + checked + ' doors of ' + Object.keys(ENTRANCES).length + ' buildings');
for (const f of fails) console.log('FAIL ' + f);
if (fails.length) process.exit(1);
console.log('ok');
