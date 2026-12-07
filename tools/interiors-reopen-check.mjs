// Interiors reopen check: every walk-in interior opens, closes and opens again from its kept meshes (Room draws: false),
// which must not throw. Then the walk from the AGA-298 report: standing by the Ladner Clock Tower, walking away past the
// close radius and back, through Interiors.update as the frame loop calls it.
// node tools/interiors-reopen-check.mjs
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

const fails = [];
let reopened = 0;
for (const rec of physics.list) {
  const e = interiors.entry(rec);
  if (!e) continue;
  const name = e.name || rec.name || 'building';
  for (const pass of ['open', 'reopen']) {
    try {
      interiors.openEntry(e, true);
      const st = interiors.open.get(rec);
      if (!st) break;
      interiors.close(st);
      if (pass === 'reopen') reopened++;
    } catch (err) {
      fails.push(name + ' (' + pass + '): ' + err.message);
      break;
    }
  }
}
for (const st of [...interiors.open.values()]) interiors.close(st);

const REPORT = new THREE.Vector3(-668.8, 138.7, -778.4);
const pos = REPORT.clone(), opened = new Set();
interiors.on('open', (e) => opened.add(e.name));
const tick = () => {
  try {
    interiors.update(1 / 30, pos, 0);
    // The frame's render: every mesh in the scene draws (Interiors stages a new interior's meshes by their first draws).
    scene.traverseVisible((o) => o.isMesh && o.onBeforeRender(null, scene, null, o.geometry, o.material, null));
    return true;
  } catch (err) {
    fails.push('Ladner Clock Tower walk at ' + pos.toArray().map((v) => v.toFixed(1)) + ': ' + err.message);
    return false;
  }
};
const walk = (to, steps) => {
  const from = pos.clone();
  for (let i = 1; i <= steps; i++) {
    pos.lerpVectors(from, to, i / steps);
    for (let k = 0; k < 8; k++) if (!tick()) return false;
  }
  for (let k = 0; k < 4000 && (interiors.pending || k < 40); k++) if (!tick()) return false;
  return true;
};
const away = REPORT.clone().add(new THREE.Vector3(400, 0, 0));
walk(REPORT, 1);
for (let lap = 0; lap < 3 && walk(away, 8) && walk(REPORT, 8); lap++);

if (fails.length) {
  console.log('interiors-reopen: ' + fails.length + ' failure(s)');
  for (const f of fails) console.log('  ' + f);
  process.exit(1);
}
console.log('interiors-reopen: ' + reopened + ' interiors reopen from kept meshes; Ladner Clock Tower walk opened ' + ([...opened].join(', ') || 'nothing'));
