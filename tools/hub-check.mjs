// Hub data check: rebuilds each hub's interior layout (src/interiors/hubdata.js HUBS) and fails when the hub's
// footprint, floors, doors or seat count drift from it, so the Worker's copy of the numbers stays the client's.
// node tools/hub-check.mjs (prints the current values on a failure)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain } = await import('../src/world/terrain.js');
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
const scene = new THREE.Scene();
const interiors = new Interiors(data, world, physics, scene);
const { HUBS } = await import('../src/interiors/hubdata.js');
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const near = (a, b, tol) => Math.abs(a - b) <= tol;
let failed = 0;
for (const [key, hub] of Object.entries(HUBS)) {
  const rec = physics.list.find((p) => !p.under && data.buildings[interiors.byRec.get(p)]?.id === hub.id);
  const e = rec && interiors.entry(rec);
  if (!e) {
    console.log(`failed: ${key}: building ${hub.id} has no interior`);
    failed++;
    continue;
  }
  interiors.openEntry(e);
  const st = interiors.pending;
  while (st.build) interiors.pump(100, true);
  const room = st.room, ring = [];
  for (let k = 0; k < room.ring.length; k += 2) ring.push(...room.at(room.ring[k], room.ring[k + 1]).map(r2));
  const now = {
    y: r2(room.y), levels: room.levels.map(r2), top: r2(room.H),
    ring, doors: st.doors.map((d) => ({ x: r2(d.x), z: r2(d.z), nx: r3(d.nx), nz: r3(d.nz), w: d.w })),
    seats: room.spots.filter((s) => s.kind === 'seat').length,
  };
  const bad = [];
  if (!near(now.y, hub.y, 0.05)) bad.push('y');
  if (now.levels.length !== hub.levels.length || now.levels.some((v, i) => !near(v, hub.levels[i], 0.05))) bad.push('levels');
  if (!near(now.top, hub.top, 0.05)) bad.push('top');
  if (now.ring.length !== hub.ring.length || now.ring.some((v, i) => !near(v, hub.ring[i], 0.05))) bad.push('ring');
  if (now.doors.length !== hub.doors.length || now.doors.some((d, i) => ['x', 'z', 'w'].some((k) => !near(d[k], hub.doors[i][k], 0.05)) || ['nx', 'nz'].some((k) => !near(d[k], hub.doors[i][k], 0.01)))) bad.push('doors');
  if (now.seats !== hub.seats) bad.push('seats');
  if (bad.length) {
    failed++;
    console.log(`failed: ${key}: ${bad.join(', ')} differ from the layout; now ${JSON.stringify(now)}`);
  } else console.log(`hub ok: ${key}: ${now.doors.length} doors, ${now.levels.length} floors, ${now.seats} seats`);
}
process.exit(failed ? 1 : 0);
