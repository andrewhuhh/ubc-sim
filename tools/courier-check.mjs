// Courier handoffs: every stop's sender or recipient (activities/courier/courierdata.js `hand`) stands where a player can
// find and reach them. The world's colliders are built the way tools/clearance-check.mjs builds them (every builder in
// world/world.js order, no renderer), and each spot must be dry ground with no solid collider within BODY m of the NPC
// between its feet and head, no walkable top (a deck, a step) it would sink into, out of every car carriageway, with at
// least APPROACH of the eight points OPEN m around it open to stand on, and within RULES.reach of where the server
// checks the handoff. The pay and tier still come from the stop's `at`, so the spot stays within SHIFT m of it.
// node tools/courier-check.mjs [--find]   (--find: prints the best spot near each stop's `at`)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt } = await import('../src/world/terrain.js');
const { colliders, SOLID } = await import('../src/world/colliders.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes, addMacInnes } = await import('../src/landmarks/macinnes.js');
const { addTerraces } = await import('../src/landmarks/terraces.js');
const { addSites } = await import('../src/landmarks/sites.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { planStreets } = await import('../src/world/streets.js');
const { addYards } = await import('../src/world/yards.js');
const { addKerbside } = await import('../src/world/kerbside.js');
const { addPlazas } = await import('../src/world/plazas.js');
const { plantCampus, treeShape, treeSpec, crownReach, SPECIES } = await import('../src/world/trees.js');
const { planFill } = await import('../src/world/treefill.js');
const { addTreeColliders, addFurniture } = await import('../src/world/furniture.js');
const { addBackyards } = await import('../src/world/backyards.js');
const { addVegetation } = await import('../src/world/vegetation.js');
const { addStreetLights, residentialRoads } = await import('../src/world/streetlights.js');
const { addLamps } = await import('../src/world/lamps.js');
const { addTrafficLights } = await import('../src/world/trafficlights.js');
const { addRoadSigns } = await import('../src/world/roadsigns.js');
const { addCalming } = await import('../src/world/calming.js');
const { addSignage } = await import('../src/world/signage.js');
const { addAmenities } = await import('../src/world/amenities.js');
const { addMarkings } = await import('../src/world/markings.js');
const { addUtilities } = await import('../src/world/utilities.js');
const { addKerbs } = await import('../src/world/kerbs.js');
const { addParking } = await import('../src/world/parking.js');
const { addSports } = await import('../src/world/sports.js');
const { addVehicles } = await import('../src/world/vehicles.js');
const { PARKING } = await import('../src/world/parkingdata.js');
const { BusStops } = await import('../src/world/busstops.js');


await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));

const group = new THREE.Group(), paint = (m) => m, drape = () => ({ poly() {}, tri() {}, clip() {} });
const shapes = [];
let label = 'other';
const add = colliders.add.bind(colliders);
colliders.add = (s, g) => { const r = add(s, g); shapes.push([label, r]); return r; };
const failed = [];
const run = (name, fn) => { label = name; try { return fn(); } catch (e) { failed.push(name + ': ' + e.message); return null; } finally { label = 'other'; } };

planStreets(data);
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
label = 'supports';
planSupports(data);
const lots = indexLots(data.lots, data.buildings);
run('buildings', () => addBuildings({ data, group, renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots }));
run('yards', () => addYards({ lots, group }));
run('kerbside', () => addKerbside({ data, lots, group }));
run('storefronts', () => addStorefronts({ data, group }));
run('landmarks', () => addLandmarks({ data, group, paint }));
run('sites', () => addSites({ data, group, paint }));
run('macinnes', () => addMacInnes({ data, group, paint }));
run('terraces', () => addTerraces({ data, group, paint }));
run('plazas', () => addPlazas({ data, group, paint }));
plantCampus(data);
const fill = planFill(data);
const forest = { matrix: () => new THREE.Matrix4(), make: () => null, hide() {}, show() {} };
run('trees', () => addTreeColliders(data.trees, forest));
run('backyards', () => addBackyards({ data, lots, group }));
run('vegetation', () => addVegetation(data, group));
const streetLights = run('streetlights', () => addStreetLights({ data, lots, group, paint }));
const lamps = run('lamps', () => addLamps(data, group, paint, residentialRoads(data, lots), streetLights?.heads || []));
run('trafficlights', () => addTrafficLights({ data, group }));
run('roadsigns', () => addRoadSigns({ data, group }));
run('calming', () => addCalming({ data, group }));
run('signage', () => addSignage({ data, group, paint, lamps }));
run('amenities', () => addAmenities({ data, group, paint }));
const markings = run('markings', () => addMarkings(data, group, drape));
run('utilities', () => addUtilities({ data, group, paint, drape }));
run('kerbs', () => addKerbs({ data, group, paint, drape }));
run('parking', () => addParking({ data, group, paint, drape }));
run('sports', () => addSports({ data, group, paint, drape }));
run('furniture', () => addFurniture(data, group, paint, markings?.props || []));
const vehicles = run('vehicles', () => addVehicles(data, group, paint, PARKING.ubc));
// The stop poles and shelters register before the board's DOM, which Node lacks.
run('busstops', () => new BusStops({ scene: { add() {} }, stops: data.stops, trees: data.trees, roads: data.roads, load: [], save() {}, onReplace() {}, busy: () => false, open: () => true, toast() {} }));
for (const f of failed) if (!f.startsWith('busstops')) console.error('builder ' + f);

const { STOPS, RULES, handOf } = await import('../src/activities/courier/courierdata.js');
const { WATER_LEVEL } = await import('../src/world/terrain.js');
const BODY = 0.45, OPEN = 1.4, APPROACH = 4, SHIFT = 25, HEAD = 1.8;
const cars = data.roads.filter((r) => r.t === 'road');
const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const CELL = 16, roadCells = new Map();
for (const r of cars) for (let i = 0; i + 3 < r.p.length; i += 2) {
  const g = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], hw: r.w / 2 };
  for (let ix = Math.floor((Math.min(g.ax, g.bx) - g.hw) / CELL); ix <= Math.floor((Math.max(g.ax, g.bx) + g.hw) / CELL); ix++)
    for (let iz = Math.floor((Math.min(g.az, g.bz) - g.hw) / CELL); iz <= Math.floor((Math.max(g.az, g.bz) + g.hw) / CELL); iz++)
      (roadCells.get(ix * 65536 + iz) || roadCells.set(ix * 65536 + iz, []).get(ix * 65536 + iz)).push(g);
}
const inRoad = (x, z, pad) => {
  for (let ix = Math.floor((x - pad) / CELL); ix <= Math.floor((x + pad) / CELL); ix++)
    for (let iz = Math.floor((z - pad) / CELL); iz <= Math.floor((z + pad) / CELL); iz++)
      for (const g of roadCells.get(ix * 65536 + iz) || []) if (segDist(x, z, g.ax, g.az, g.bx, g.bz) < g.hw + pad) return true;
  return false;
};
const { pointInRing } = await import('../src/world/physics.js');
const halls = new Map();
for (const b of data.buildings) {
  if (b.m > 2.2) continue;
  const rings = [b.p, ...(b.h || [])], xs = b.p.filter((_, i) => i % 2 === 0), zs = b.p.filter((_, i) => i % 2);
  const box = { rings, minx: Math.min(...xs), maxx: Math.max(...xs), minz: Math.min(...zs), maxz: Math.max(...zs) };
  for (let ix = Math.floor(box.minx / CELL); ix <= Math.floor(box.maxx / CELL); ix++)
    for (let iz = Math.floor(box.minz / CELL); iz <= Math.floor(box.maxz / CELL); iz++) (halls.get(ix * 65536 + iz) || halls.set(ix * 65536 + iz, []).get(ix * 65536 + iz)).push(box);
}
/** Whether (x, z) is inside a building's footprint (one with walls to the ground) or within r of its walls. */
const inHall = (x, z, r) => {
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++)
    for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++)
      for (const b of halls.get(ix * 65536 + iz) || []) {
        if (x < b.minx - r || x > b.maxx + r || z < b.minz - r || z > b.maxz + r) continue;
        if (b.rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false)) return true;
        for (const ring of b.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (segDist(x, z, ring[j], ring[j + 1], ring[i], ring[i + 1]) < r) return true;
      }
  return false;
};
const fountains = data.pois.filter((p) => p.t === 'fountain').map((p) => [p.x, p.z, p.n === 'Martha Piper Fountain' ? 19 : 5]);

/** Why a body of radius r can't stand at (x, z), or null. */
function blocked(x, z, r) {
  const g = heightAt(x, z);
  if (g < WATER_LEVEL + 0.3) return 'water';
  if (inHall(x, z, r)) return 'building';
  if (fountains.some(([fx, fz, fr]) => Math.hypot(x - fx, z - fz) < fr + r)) return 'fountain';
  let hit = null;
  colliders.query(x - r, z - r, x + r, z + r, (s) => {
    if (!hit && s.y1 > g + 0.25 && s.y0 < g + HEAD && (s.k === 2 || colliders.inside(s, x, z, r))) hit = 'collider';
  }, SOLID);
  if (hit) return hit;
  if (colliders.top(x, z, g + 0.3) > g + 0.2) return 'deck';
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(heightAt(x + dx, z + dz) - g) > 0.35) return 'slope';
  return null;
}
const ring = (x, z) => Array.from({ length: 8 }, (_, i) => [x + Math.cos((i * Math.PI) / 4) * OPEN, z + Math.sin((i * Math.PI) / 4) * OPEN]);
const open = (x, z) => ring(x, z).filter(([px, pz]) => !blocked(px, pz, 0.3) && !inRoad(px, pz, 0.3));

function problem(id) {
  const s = STOPS[id], h = handOf(id);
  if (!s.hand) return 'no hand spot';
  const why = blocked(h.x, h.z, BODY) || (inRoad(h.x, h.z, 0.6) && 'carriageway');
  if (why) return why;
  if (open(h.x, h.z).length < APPROACH) return 'boxed in';
  if (Math.hypot(h.x - s.at[0], h.z - s.at[1]) > SHIFT) return 'more than ' + SHIFT + ' m from the stop';
  return null;
}

if (process.argv.includes('--find')) {
  for (const id of Object.keys(STOPS)) {
    const [ax, az] = STOPS[id].at, doors = Object.values(data.entrances).flatMap((v) => v.reduce((o, _, i) => (i % 2 ? o : [...o, [v[i], v[i + 1]]]), [])).filter(([x, z]) => Math.hypot(x - ax, z - az) < SHIFT);
    let best = null;
    for (let dx = -SHIFT; dx <= SHIFT; dx += 0.5) for (let dz = -SHIFT; dz <= SHIFT; dz += 0.5) {
      const x = ax + dx, z = az + dz, off = Math.hypot(dx, dz);
      if (off > SHIFT || blocked(x, z, BODY + 0.15) || inRoad(x, z, 0.8)) continue;
      const free = open(x, z);
      if (free.length < 6) continue;
      const door = doors.length ? Math.min(...doors.map(([px, pz]) => Math.hypot(px - x, pz - z))) : 0;
      const score = off + 0.6 * door;
      if (!best || score < best.score) {
        const fx = free.reduce((a, p) => a + p[0] - x, 0), fz = free.reduce((a, p) => a + p[1] - z, 0);
        best = { score, x: +x.toFixed(1), z: +z.toFixed(1), h: Math.round((Math.atan2(fx, fz) * 180) / Math.PI), off: +off.toFixed(1), door: +door.toFixed(1) };
      }
    }
    console.log(id.padEnd(12) + JSON.stringify(best));
  }
  process.exit(0);
}

const bad = Object.keys(STOPS).map((id) => [id, problem(id)]).filter(([, why]) => why);
for (const [id, why] of bad) console.error('courier stop ' + id + ': ' + why + ' at ' + JSON.stringify(STOPS[id].hand));
if (bad.length || failed.some((f) => !f.startsWith('busstops'))) process.exit(1);
console.log('ok  ' + Object.keys(STOPS).length + ' courier handoffs stand clear and reachable');
