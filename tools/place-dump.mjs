// Place dump: a building's record for tools/capture.js PLACES, read off the isolated world (built as
// tools/entrances-check.mjs builds it: buildings, landmarks, storefronts and their colliders, no renderer) with its
// interior opened as the game opens it. A building with no layout is opened with the generic shell layout, as
// ?interiors=all opens it (fallback: 'shell'). campus.json ids repeat, so a building is matched by id and name.
// Prints the entry (footprint, frame, door level, roof, base, the doors handed to the layout, indoor shops) and, as a
// comment, every door the interior opened with its frame s, t, its stoop rise from the terrain and whatever fields it carries.
// node tools/place-dump.mjs <campus id> [name] [--json]   (--json: { place, y, levels, opened } for scripts)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt, GROUND, baseOf } = await import('../src/world/terrain.js');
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
const { DOOR } = await import('../src/interiors/room.js');

const json = process.argv.includes('--json'), [id, name] = process.argv.slice(2).filter((a) => a !== '--json');
if (!id) {
  console.error('usage: node tools/place-dump.mjs <campus id> [name]');
  process.exit(2);
}
process.chdir(ROOT);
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

const recs = physics.list.filter((r) => String(r.src?.id) === id && !r.under);
const pick = recs.filter((r) => (name ? r.src.n === name : r.src.n || recs.length === 1));
if (pick.length !== 1) {
  console.error('place-dump: ' + pick.length + ' buildings match id ' + id + (name ? ' named ' + JSON.stringify(name) : ' with a name') + '; rings with that id: ' + recs.map((r) => JSON.stringify(r.src.n ?? null)).join(', '));
  process.exit(1);
}
const rec = pick[0], b = rec.src;
let e = interiors.entry(rec), fallback = null;
if (!e) {
  interiors.entries.delete(rec);
  interiors.fallback = fallback = 'shell';
  e = interiors.entry(rec);
}
if (!e) {
  console.error('place-dump: ' + (b.n || id) + ' cannot have an interior (skipped, a wing, raised, too small or low)');
  process.exit(1);
}
interiors.openEntry(e, true);
const st = interiors.open.get(rec);

// The stoop rise at a door as interiors.js stepRise measures it, with TREAD read from the checkout's interiors.js.
const tread = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/interiors/interiors.js'), 'utf8').match(/const TREAD = (\{[^}]*\})/)[1].replace(/(\w+):/g, '"$1":'));
const stepRise = (d, y) => {
  const drop = (r) => y - heightAt(d.x + d.nx * r, d.z + d.nz * r) - GROUND;
  let rise = drop(0.7);
  for (let k = 0; k < 2 && rise > 0.05; k++) rise = Math.max(rise, drop(1.3 + tread.run * Math.ceil(rise / tread.rise)));
  return Math.max(0, rise);
};

const r = (v, n = 1) => +v.toFixed(n);
const fmt = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' ? (Number.isFinite(x) ? +x.toFixed(4) : null) : x)).replace(/"(\w+)":/g, '$1: ').replace(/,(?=\S)/g, ', ').replace(/\{(?=\S)/g, '{ ').replace(/(?<=\S)\}/g, ' }').replace(/'/g, "\\'").replace(/"/g, "'");
const ring = (p) => p.map((v) => r(v));
const prim = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v == null || typeof v !== 'object' || (Array.isArray(v) && v.every((x) => typeof x !== 'object'))));

// The layout file: the place or type file whose source holds the layout's build function.
const build = e.build.toString();
let file = null;
for (const dir of ['places', 'types']) {
  for (const f of fs.readdirSync(path.join(ROOT, 'src/interiors', dir)).filter((f) => f.endsWith('.js'))) {
    if (!file && fs.readFileSync(path.join(ROOT, 'src/interiors', dir, f), 'utf8').includes(build)) file = dir + '/' + f.replace(/\.js$/, '');
  }
}

const shops = (world.storefronts.indoor || []).filter((it) => it.b === b).map((it) => it.shop);
const doors = e.doors.map((d) => {
  const rest = prim(d);
  delete rest.x; delete rest.z;
  if (rest.w === DOOR.w) delete rest.w;
  if (rest.h === DOOR.h) delete rest.h;
  return Object.keys(rest).length ? { x: r(d.x), z: r(d.z), ...rest } : [r(d.x), r(d.z)];
});
const key = (b.n || 'b' + id).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
const lines = [];
lines.push(key + ': {');
lines.push('  // node tools/place-dump.mjs ' + id + (name ? " '" + name + "'" : '') + (fallback ? ' (no layout: opened with the ' + fallback + ' fallback)' : ''));
lines.push("  file: '" + (file || '?') + "', name: " + fmt(b.n ?? '') + ', id: ' + b.id + ', H: ' + b.H + ', y: ' + r(e.y, 3) + ', roof: ' + r(rec.H, 3) + ',' + (fallback ? " fallback: '" + fallback + "'," : ''));
lines.push('  frame: { x: ' + r(e.frame.x, 4) + ', z: ' + r(e.frame.z, 4) + ', a: ' + r(e.frame.a, 7) + ', L: ' + r(e.frame.L, 4) + ', W: ' + r(e.frame.W, 4) + ' },');
lines.push('  p: ' + fmt(ring(b.p)) + ',');
if (e.p && e.p !== b.p) lines.push('  ip: ' + fmt(ring(e.p)) + ',');
if (e.blocks?.length > 1) lines.push('  blocks: [' + e.blocks.slice(1).map((k) => '{ p: ' + fmt(ring(k.p)) + ', lo: ' + (Number.isFinite(k.lo) ? r(k.lo, 2) : 'null') + ', hi: ' + r(k.hi, 2) + ' }').join(', ') + '],');
lines.push('  doors: ' + fmt(doors) + ',');
if (shops.length) lines.push('  shops: ' + fmt(shops) + ',');
const front = world.storefronts.fronts.filter((f) => f.b === b).map(({ shop, bays, door, x, z, ux, uz, nx, nz, w, g }) => ({ shop, bays, door, x, z, ux, uz, nx, nz, w, g }));
if (front.length) lines.push('  fronts: ' + fmt(front) + ',');
lines.push('  base: ' + r(baseOf(b), 2) + ',');
lines.push('},');
lines.push('// doors opened (' + st.doors.length + '), door level y ' + r(st.y, 3) + ', levels ' + fmt(st.room.levels.map((v) => r(v, 2))) + ':');
for (const d of st.doors) {
  const f = prim(d), rise = d.steps === false ? 0 : stepRise(d, d.y);
  for (const k of ['s', 't', 'x', 'z', 'y', 'w', 'h', 'k']) delete f[k];
  lines.push('//   s ' + r(d.s, 2) + ', t ' + r(d.t, 2) + ' [' + r(d.x) + ', ' + r(d.z) + '] y +' + r(d.y - st.y, 2) + ' w ' + r(d.w, 2) + ' h ' + r(d.h, 2) + ' rise ' + r(rise, 2) + ' ' + fmt(f));
}
if (json) {
  const place = { file, name: b.n, id: b.id, H: b.H, y: e.y, roof: rec.H, ...(fallback && { fallback }), frame: e.frame, p: b.p, ...(e.p && e.p !== b.p && { ip: e.p }), doors, ...(shops.length && { shops }), ...(front.length && { fronts: front }), base: baseOf(b) };
  const opened = st.doors.map((d) => ({ ...prim(d), rise: d.steps === false ? 0 : stepRise(d, d.y), dy: d.y - st.y }));
  console.log(JSON.stringify({ place, y: st.y, levels: st.room.levels, opened }));
} else console.log(lines.join('\n'));
interiors.close(st);
