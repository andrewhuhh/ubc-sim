// Interior cost per building (AGA-445 spike tooling): opens each walk-in interior the way Interiors.update does, in
// BUILD_MS slices, and reports what it costs the main world while open or kept: slices and main-thread ms to build,
// the largest slice, meshes (draw calls), triangles, geometry bytes (CPU arrays, the same uploaded to the GPU),
// colliders, and the JS heap it holds after a forced GC. No page and no world build: the setup is
// interiors-reopen-check's (landmarks, buildings, storefronts, physics).
// worstWorkMs is the largest slice less the GC inside it.
// node --expose-gc tools/realm-cost.mjs [--ids 426,6722,...] [--json out.json]
import fs from 'node:fs';
import path from 'node:path';
import { PerformanceObserver } from 'node:perf_hooks';
import { ROOT } from './browserish.mjs';

const args = process.argv.slice(2), opt = (k) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : null);
const IDS = opt('ids')?.split(',').map(Number) ?? null;
const THREE = await import('three');
await import('../src/render/instancecolor.js');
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
const { colliders } = await import('../src/world/colliders.js');
const { vehicleShapes } = await import('../src/world/vehicles.js');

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
vehicleShapes();
const BUILD_MS = 0.75;
const gcs = [];
new PerformanceObserver((l) => gcs.push(...l.getEntries().map((g) => [g.startTime, g.startTime + g.duration]))).observe({ entryTypes: ['gc'] });
const heap = () => {
  globalThis.gc?.();
  globalThis.gc?.();
  const m = process.memoryUsage();
  return m.heapUsed + m.arrayBuffers;
};
const stats = (group) => {
  let meshes = 0, tris = 0, bytes = 0;
  const geos = new Set(), mats = new Set();
  group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    for (const m of [].concat(o.material)) mats.add(m);
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position?.count ?? 0;
    tris += Math.floor(n / 3) * (o.isInstancedMesh ? o.count : 1);
    if (o.isInstancedMesh) bytes += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength || 0);
    if (geos.has(g)) return;
    geos.add(g);
    for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
    if (g.index) bytes += g.index.array.byteLength;
  });
  return { meshes, tris, geoMB: +(bytes / 1048576).toFixed(2), materials: mats.size, shared: [...mats].every((m) => interiors.materials.includes(m)) };
};
const rows = [];
for (const rec of physics.list) {
  const i = interiors.byRec.get(rec), b = rec.under ? rec.src : data.buildings[i];
  if (IDS && !IDS.includes(b?.id)) continue;
  const e = interiors.entry(rec);
  if (!e) continue;
  const h0 = heap(), c0 = colliders.count;
  interiors.openEntry(e);
  const st = interiors.pending;
  let slices = 0, total = 0, worst = 0;
  const spans = [];
  while (st.build) {
    const t = performance.now();
    interiors.pump(BUILD_MS);
    const ms = performance.now() - t;
    spans.push([t, t + ms]);
    slices++;
    total += ms;
    worst = Math.max(worst, ms);
  }
  await new Promise((r) => setTimeout(r, 10));
  const work = spans.map(([a, b]) => gcs.reduce((w, [g0, g1]) => w - Math.max(0, Math.min(b, g1) - Math.max(a, g0)), b - a));
  gcs.length = 0;
  const whole = new THREE.Group();
  whole.children = [...st.group.children, ...(st.wait || [])];
  const s = stats(whole);
  const h1 = heap();
  rows.push({ id: e.id, name: e.name, type: e.type, slices, buildMs: +total.toFixed(1), worstMs: +worst.toFixed(2), worstWorkMs: +Math.max(...work).toFixed(2), ...s, heapMB: +((h1 - h0) / 1048576).toFixed(1), colliders: colliders.count - c0, doors: st.doors?.length ?? 0, spots: st.spots?.length ?? 0, levels: st.room?.levels.length ?? 0 });
  interiors.drop();
  for (const [, g] of interiors.kept) g.traverse((o) => o.geometry?.dispose());
  interiors.kept.clear();
  console.log(JSON.stringify(rows.at(-1)));
}
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(rows, null, 1));
