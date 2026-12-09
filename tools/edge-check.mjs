// Edge check: every activity sits EDGE_MARGIN (src/world/playarea.js) inside the safe rect (world/bounddata.js SAFE), so it
// follows that edge wherever it moves.
// 1. Registries: every point in the activity registries (src/activities/**/*data.js, *zones.js, *loot.js, fishwater.js)
//    and the charter anchorages. An {x, z} object is a point, and so is any [x, z, ...] array outside NOT_PLACES;
//    `spawns` and `podium` are [x, y, z]; an {x, z, r} or a `lot`/`lobby` [x, z, r] circle keeps its whole disc inside.
// 2. Derived: the coast fishing spots (activities/fishing/coast.js) built from the terrain, the bus stops and the
//    named spawn points.
// 3. Fungi: Fungi.validGround refuses ground inside the margin that passes every other test it makes.
// node tools/edge-check.mjs           check
// node tools/edge-check.mjs --near N  also list every point within N m of the edge
import './browserish.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './browserish.mjs';

console.warn = () => {};

const { EDGE_MARGIN, edgeDistance } = await import(pathToFileURL(path.join(ROOT, 'src/world/playarea.js')).href);
const { SAFE } = await import(pathToFileURL(path.join(ROOT, 'src/world/bounddata.js')).href);
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
const nearAt = process.argv.indexOf('--near'), near = nearAt > 0 ? +process.argv[nearAt + 1] : null;
const NOT_PLACES = new Set(['kg', 'cm', 'range', 'beat', 'chords', 'big', 'small']);
const XYZ = new Set(['spawns', 'podium']), DISC = new Set(['lot', 'lobby']);
const points = [];
const add = (what, x, z, r = 0) => points.push({ what, x, z, r, d: edgeDistance(x, z) - r });

const num = (v) => typeof v === 'number' && Number.isFinite(v);
function visit(v, trail, key, seen) {
  if (!v || typeof v !== 'object' || seen.has(v) || NOT_PLACES.has(key)) return;
  seen.add(v);
  if (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every(num)) {
    if (XYZ.has(key) || XYZ.has(trail.split('.').at(-2))) add(trail, v[0], v[2] ?? v[1]);
    else add(trail, v[0], v[1], DISC.has(key) ? v[2] || 0 : 0);
    return;
  }
  if (!Array.isArray(v) && num(v.x) && num(v.z)) add(trail + (v.name ? ' (' + v.name + ')' : v.id ? ' (' + v.id + ')' : ''), v.x, v.z, num(v.r) ? v.r : 0);
  for (const [k, c] of Object.entries(v)) if (!(num(v.x) && num(v.z) && (k === 'x' || k === 'z'))) visit(c, trail + '.' + k, k, seen);
}
const walk = (d) => fs.readdirSync(d).sort().flatMap((f) => {
  const p = path.join(d, f);
  return fs.statSync(p).isDirectory() ? walk(p) : /(data|zones|loot|fishwater)\.js$/.test(f) ? [p] : [];
});
const registries = [...walk(path.join(ROOT, 'src/activities')), path.join(ROOT, 'src/world/charterdata.js')];
for (const f of registries) {
  const rel = path.relative(path.join(ROOT, 'src'), f).split(path.sep).join('/');
  const m = await import(pathToFileURL(f).href);
  const seen = new Set();
  for (const [k, v] of Object.entries(m)) visit(v, rel + ' ' + k, k, seen);
}

const T = await import(pathToFileURL(path.join(ROOT, 'src/world/terrain.js')).href);
await T.loadTerrain();
(await import(pathToFileURL(path.join(ROOT, 'src/world/clear.js')).href)).initClearance(data);
const { Coast } = await import(pathToFileURL(path.join(ROOT, 'src/activities/fishing/coast.js')).href);
const coast = new Coast(data.bounds, data.areas);
for (const s of coast.spots) add('fishing spot (' + s.section.id + ')', s.x, s.z);
for (const s of data.stops) add('bus stop (' + s.n + ')', s.x, s.z);

const { SPAWN_POINTS } = await import(pathToFileURL(path.join(ROOT, 'src/world/places.js')).href);
const centre = (p) => [0, 1].map((o) => p.filter((_, i) => i % 2 === o).reduce((a, b) => a + b, 0) / (p.length / 2));
const errors = [];
for (const [name] of SPAWN_POINTS) {
  const poi = data.pois.find((p) => p.n === name), shape = !poi && [...data.buildings, ...data.areas].find((b) => b.n === name && b.p?.length);
  const at = poi ? [poi.x, poi.z] : shape ? centre(shape.p) : null;
  if (at) add('spawn point (' + name + ')', ...at);
  else errors.push('spawn point ' + name + ' names no POI, building or area in data/campus.json');
}

const { Fungi } = await import(pathToFileURL(path.join(ROOT, 'src/activities/foraging/fungi.js')).href);
const { isClear } = await import(pathToFileURL(path.join(ROOT, 'src/world/clear.js')).href);
const { Vector3 } = await import('three');
const normal = new Vector3(), inside = EDGE_MARGIN / 2, [sx0, sz0, sx1, sz1] = SAFE;
const otherwise = (x, z) => T.heightAt(x, z) >= T.WATER_LEVEL + 1 && T.slopeAt(x, z, normal).y >= 0.84 && isClear(x, z, 2.5);
const fungi = { ctx: { physics: { buildingAt: () => false }, surface: { at: () => ({ t: 'wood' }) } } };
const rim = [];
for (let t = 0; t <= 1; t += 1 / 200) {
  const x = sx0 + inside + t * (sx1 - sx0 - 2 * inside), z = sz0 + inside + t * (sz1 - sz0 - 2 * inside);
  rim.push([x, sz0 + inside], [x, sz1 - inside], [sx0 + inside, z], [sx1 - inside, z]);
}
const land = rim.filter(([x, z]) => otherwise(x, z));
if (!land.length) errors.push('fungi: no ground ' + inside + ' m inside the safe rect to probe validGround with');
for (const [x, z] of land) if (Fungi.prototype.validGround.call(fungi, x, z, ['wood'])) errors.push('fungi: validGround takes [' + x + ', ' + z + '], ' + inside + ' m inside the safe rect');

for (const p of points) if (p.d < EDGE_MARGIN) errors.push(p.what + ' at [' + p.x + ', ' + p.z + ']' + (p.r ? ' r ' + p.r : '') + ' is ' + p.d.toFixed(1) + ' m inside the safe rect (EDGE_MARGIN ' + EDGE_MARGIN + ')');
if (near != null) for (const p of points.filter((p) => p.d < near).sort((a, b) => a.d - b.d)) console.log(p.d.toFixed(1).padStart(7) + '  [' + p.x + ', ' + p.z + ']  ' + p.what);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('edge OK: ' + points.length + ' points from ' + registries.length + ' registries, ' + coast.spots.length + ' fishing spots, ' + data.stops.length + ' bus stops and ' + SPAWN_POINTS.length + ' spawn points sit ' + EDGE_MARGIN + ' m inside the safe rect ' + JSON.stringify(SAFE) + '; fungi refuse ' + land.length + ' probes inside the margin');
