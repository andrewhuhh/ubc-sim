// Road clearance: everything the world places that a vehicle can meet in a drivable lane. The roadside builders run the
// way the game runs them (world/world.js order) over the whole map, and every solid collider they register, every tree
// crown and every parked car is tested against the car carriageways (data.roads t 'road', the centreline +- w / 2):
// - prop: a solid collider reaching more than ROAD_CLEAR.tol into a carriageway below its clearance (world/clear.js
//   clearHeight: the tallest vehicle that uses the road plus headroom): a pole, a sign post, a trunk;
// - crown: a tree crown (world/trees.js treeShape, widened by world/treefill.js) reaching more than ROAD_CLEAR.tol into
//   a carriageway below its clearance;
// - car-lane: a parked vehicle standing in a carriageway, unless flush to a street's kerb where world/clear.js kerbPark
//   allows it; car-kerb: one straddling a carriageway's edge.
// The race courses on roads (activities/races/coursedata.js: the car courses and the road crit) are routed over the
// road graph gate to gate and counted first.
// Fails on anything in a street or on a race route, or on a collider with no width or height; service roads are reported.
// node tools/clearance-check.mjs [--list N] [--json out.json] [--near x,z,r] [--census] [--plan x,z,r,out.png]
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
const { initClearance, kerbPark, clearHeight, ROAD_CLEAR } = await import('../src/world/clear.js');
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
const { COURSES } = await import('../src/activities/races/coursedata.js');

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const listN = +(opt('--list') || 0), jsonOut = opt('--json'), nearArg = opt('--near')?.split(',').map(Number);
const TOL = ROAD_CLEAR.tol, SERVICE_W = ROAD_CLEAR.serviceW;

await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const roadsIn = data.roads.filter((r) => r.t === 'road').slice();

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

if (args.includes('--census')) {
  const n = {};
  for (const [src, sh] of shapes) { const k = src + (sh.c?.kind ? ':' + sh.c.kind : '') + ((sh.f & SOLID) ? '' : ' (not solid)'); n[k] = (n[k] || 0) + 1; }
  console.log(Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join('\n'));
}

// A collider with no width, no height or a flag that is not a number blocks nothing it was placed to block (AGA-540:
// furniture specs that shifted a column left bollards, bins, fountains and repair stands as zero-width slabs).
const broken = shapes.filter(([, s]) => !(s.hx > 0 && s.hz > 0 && s.y1 > s.y0 && Number.isInteger(s.f)));
const kinds = {};
for (const [, s] of shapes) if (s.c?.kind) kinds[s.c.kind] = (kinds[s.c.kind] || 0) + 1;
console.log('prop kinds: ' + Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', '));

// Carriageway segments on a grid.
const CELL = 16, grid = new Map(), segs = [];
for (const r of roadsIn) for (let i = 0; i + 3 < r.p.length; i += 2) {
  const s = { r, id: segs.length, ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], hw: r.w / 2 };
  segs.push(s);
  for (let ix = Math.floor((Math.min(s.ax, s.bx) - s.hw) / CELL); ix <= Math.floor((Math.max(s.ax, s.bx) + s.hw) / CELL); ix++)
    for (let iz = Math.floor((Math.min(s.az, s.bz) - s.hw) / CELL); iz <= Math.floor((Math.max(s.az, s.bz) + s.hw) / CELL); iz++) {
      const k = ix * 65536 + iz;
      (grid.get(k) || grid.set(k, []).get(k)).push(s);
    }
}
const along = (x, z, s) => {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  return Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1e-9)));
};
const segDist = (x, z, s) => { const t = along(x, z, s); return Math.hypot(x - s.ax - (s.bx - s.ax) * t, z - s.az - (s.bz - s.az) * t); };
/** How deep (m) points with reach r go into any carriageway at their deepest, and that segment. */
function depth(pts, r, x0, z0, x1, z1, only = null) {
  let best = -Infinity, seg = null;
  const seen = new Set();
  for (let ix = Math.floor((x0 - r) / CELL); ix <= Math.floor((x1 + r) / CELL); ix++) for (let iz = Math.floor((z0 - r) / CELL); iz <= Math.floor((z1 + r) / CELL); iz++)
    for (const s of grid.get(ix * 65536 + iz) || []) {
      if (seen.has(s) || (only && !only(s.r))) continue;
      seen.add(s);
      for (let i = 0; i < pts.length; i += 2) {
        const d = s.hw - (segDist(pts[i], pts[i + 1], s) - r);
        if (d > best) { best = d; seg = s; }
      }
    }
  return { d: best, seg };
}
const cls = (seg) => ((seg.r.cw || seg.r.w) < SERVICE_W ? 'service' : 'street');
const findings = [];

for (const [src, s] of shapes) {
  if (!(s.f & SOLID) || s.d?.veh) continue;
  const g = heightAt(s.x, s.z);
  if (s.y1 - g < 0.45 || s.y0 - g > ROAD_CLEAR.street) continue;
  let pts, r = 0;
  if (s.k === 1) { pts = [s.x, s.z]; r = s.r; }
  else {
    pts = [];
    for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, -0.5, 0, 0.5, 1]) pts.push(s.x + s.ux * a * s.hx - s.uz * b * s.hz, s.z + s.uz * a * s.hx + s.ux * b * s.hz);
  }
  const { d, seg } = depth(pts, r, s.minx, s.minz, s.maxx, s.maxz);
  if (d > TOL && s.y0 - g < clearHeight(seg.r)) findings.push({ type: 'prop', group: s.g, src: src + (s.c?.kind ? ':' + s.c.kind : ''), x: s.x, z: s.z, d, seg, cls: cls(seg) });
}

const osmTrees = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8')).trees.length;
const treesAll = [...data.trees.map((t, i) => [t, fill.crown[i] || 1, i < osmTrees ? 'tree' : 'planted']), ...fill.trees.map((t) => [t, 1, 'filler'])];
for (const [t, wide, src] of treesAll) {
  const g = heightAt(t[0], t[1]), sh = treeShape(t, g);
  if (wide !== 1) if (sh.cone) sh.r *= wide; else sh.rx *= wide;
  let d = -Infinity, seg = null, reach = 0;
  for (const h of [ROAD_CLEAR.street, ROAD_CLEAR.local, ROAD_CLEAR.service]) {
    const r = crownReach(sh, g + h);
    if (r <= 0) continue;
    const q = depth([t[0], t[1]], r, t[0], t[1], t[0], t[1], (road) => clearHeight(road) === h);
    if (q.d > d) ({ d, seg } = q), (reach = r);
  }
  if (d > TOL) findings.push({ type: 'crown', src: src + ':' + SPECIES[treeSpec(t).sp].name, x: t[0], z: t[1], d, seg, cls: cls(seg), reach });
}

for (const it of vehicles?.items || []) {
  if (it.T.spec.boat) continue;
  const c = Math.cos(it.a), s = Math.sin(it.a);
  let seg = null, dmax = -Infinity, dmin = Infinity;
  for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, -0.5, 0, 0.5, 1]) {
    const ox = (a * it.T.W) / 2, oz = (b * it.T.L) / 2, x = it.x + ox * c + oz * s, z = it.z - ox * s + oz * c;
    const q = depth([x, z], 0, x, z, x, z);
    dmin = Math.min(dmin, q.d);
    if (q.d > dmax) { dmax = q.d; seg = q.seg; }
  }
  if (dmax <= TOL) continue;
  const at = cls(seg) === 'street' && dmin >= -TOL && kerbPark(it.x, it.z, it.a, it.T.W, it.T.L);
  if (at && Math.hypot(at[0] - it.x, at[1] - it.z) < 0.15) continue;
  const kind = it.T.cls === 'bus' ? 'bus' : it.loan ? 'loan' : it.T.cls;
  findings.push({ type: dmin < -TOL ? 'car-kerb' : 'car-lane', src: 'vehicles:' + kind, x: it.x, z: it.z, d: dmax, seg, cls: cls(seg) });
}

// The road graph. Ways that meet without sharing a vertex (a T-join, a simplified way) are joined where an end lies on
// another carriageway.
const key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);
const ends = new Map();
for (const r of roadsIn) for (const i of [0, r.p.length - 2]) ends.set(key(r.p[i], r.p[i + 1]), (ends.get(key(r.p[i], r.p[i + 1])) || 0) + 1);
const taps = new Map();
for (const r of roadsIn) for (const i of [0, r.p.length - 2]) {
  const x = r.p[i], z = r.p[i + 1];
  if (ends.get(key(x, z)) > 1) continue;
  for (const s of grid.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) {
    if (s.r === r || segDist(x, z, s) > Math.max(s.hw, 2)) continue;
    (taps.get(s) || taps.set(s, []).get(s)).push([along(x, z, s), x, z]);
  }
}
const adj = new Map(), nodeXZ = new Map();
const link = (a, b, s, w) => { (adj.get(a) || adj.set(a, []).get(a)).push([b, w, s]); (adj.get(b) || adj.set(b, []).get(b)).push([a, w, s]); };
for (const s of segs) {
  const pts = [[0, s.ax, s.az], ...(taps.get(s) || []).map(([t, x, z]) => [t, s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, x, z]), [1, s.bx, s.bz]].sort((p, q) => p[0] - q[0]);
  for (const p of pts) {
    nodeXZ.set(key(p[1], p[2]), [p[1], p[2]]);
    if (p.length > 3) link(key(p[1], p[2]), key(p[3], p[4]), s, 0);
  }
  for (let i = 0; i + 1 < pts.length; i++) link(key(pts[i][1], pts[i][2]), key(pts[i + 1][1], pts[i + 1][2]), s, Math.hypot(pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]));
}
const nearestNode = (x, z) => {
  let b = null, bd = Infinity;
  for (const [k, [nx, nz]] of nodeXZ) { const d = Math.hypot(nx - x, nz - z); if (d < bd) { bd = d; b = k; } }
  return b;
};
function route(a, b) {
  const dist = new Map([[a, 0]]), prev = new Map(), done = new Set(), q = [[0, a]];
  while (q.length) {
    let m = 0;
    for (let i = 1; i < q.length; i++) if (q[i][0] < q[m][0]) m = i;
    const [d, u] = q[m];
    q[m] = q[q.length - 1];
    q.pop();
    if (done.has(u)) continue;
    done.add(u);
    if (u === b) break;
    for (const [v, w, s] of adj.get(u) || []) {
      const nd = d + w * ((s.r.cw || s.r.w) < SERVICE_W ? 3 : 1);
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, [u, s]); q.push([nd, v]); }
    }
  }
  if (!done.has(b)) return null;
  const out = [];
  for (let u = b; prev.has(u); u = prev.get(u)[0]) out.push(prev.get(u)[1]);
  return out;
}
const routes = [];
for (const c of COURSES.filter((c) => c.kind === 'car' || c.id === 'crit')) {
  const gates = c.gates.map((g) => (Array.isArray(g) ? g : [g.x, g.z])), legs = c.loop ? [...gates, gates[0]] : gates, on = new Set();
  let len = 0, miss = 0;
  for (let i = 0; i + 1 < legs.length; i++) {
    const r = route(nearestNode(...legs[i]), nearestNode(...legs[i + 1]));
    if (!r) { miss++; continue; }
    for (const s of r) if (!on.has(s.id)) { on.add(s.id); len += Math.hypot(s.bx - s.ax, s.bz - s.az); }
  }
  routes.push({ id: c.id, name: c.name, kind: c.kind, on, len, miss });
}

const near = nearArg ? (f) => Math.hypot(f.x - nearArg[0], f.z - nearArg[1]) < nearArg[2] : () => true;
const shown = findings.filter(near);
const TYPES = ['prop', 'crown', 'car-lane', 'car-kerb'];
const summary = (list) => TYPES.map((k) => k + ' ' + list.filter((f) => f.type === k).length).join(', ');
const sources = (list) => {
  const n = {};
  for (const f of list) n[f.type + ' ' + f.src] = (n[f.type + ' ' + f.src] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ');
};
console.log('road clearance: ' + segs.length + ' carriageway segments, ' + shapes.length + ' colliders, ' + treesAll.length + ' trees, ' + (vehicles?.items.length || 0) + ' vehicles');
for (const R of routes) {
  const hit = shown.filter((f) => R.on.has(f.seg.id));
  console.log('route ' + R.id + ' (' + R.name + ', ' + R.kind + ', ' + (R.len / 1000).toFixed(1) + ' km of road' + (R.miss ? ', ' + R.miss + ' legs unrouted' : '') + '): ' + hit.length + ' (' + summary(hit) + ')');
  if (hit.length) console.log('    ' + sources(hit));
}
for (const c of ['street', 'service']) {
  const l = shown.filter((f) => f.cls === c);
  console.log('whole map, ' + c + ' roads: ' + l.length + ' (' + summary(l) + ')');
  if (l.length) console.log('    ' + sources(l));
}
if (listN) for (const f of [...shown].sort((a, b) => b.d - a.d).slice(0, listN)) console.log('  ' + f.type.padEnd(9) + f.src.padEnd(30) + f.x.toFixed(1) + ', ' + f.z.toFixed(1) + '  ' + f.d.toFixed(2) + ' m into ' + (f.seg.r.n || 'unnamed') + ' (w ' + f.seg.r.w + ')');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ routes: routes.map((R) => ({ id: R.id, segs: [...R.on] })), findings: shown.map((f) => ({ type: f.type, src: f.src, x: +f.x.toFixed(2), z: +f.z.toFixed(2), d: +f.d.toFixed(2), reach: f.reach && +f.reach.toFixed(2), road: f.seg.r.n || null, w: f.seg.r.w, seg: f.seg.id, cls: f.cls })) }));
// A plan of the window x, z, r (m) as a PNG: carriageways grey, crowns green at their reach below clearance, solid
// colliders dark, parked cars blue, and everything the check lists in red.
const planArg = opt('--plan')?.split(',');
if (planArg) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const [px, pz, pr] = planArg.slice(0, 3).map(Number), file = planArg[3], S = 1000 / (2 * pr), cv = createCanvas(1000, 1000), c = cv.getContext('2d');
  const X = (x) => (x - px + pr) * S, Z = (z) => (z - pz + pr) * S, inWin = (x, z, m = 0) => Math.abs(x - px) < pr + m && Math.abs(z - pz) < pr + m;
  const flagged = new Set(findings.map((f) => f.x.toFixed(2) + ',' + f.z.toFixed(2)));
  const hit = (x, z) => flagged.has(x.toFixed(2) + ',' + z.toFixed(2));
  c.fillStyle = '#e9ecdf';
  c.fillRect(0, 0, 1000, 1000);
  c.lineCap = 'round';
  for (const s of segs) {
    if (!inWin(s.ax, s.az, 60) && !inWin(s.bx, s.bz, 60)) continue;
    c.strokeStyle = (s.r.cw || s.r.w) < SERVICE_W ? '#b9b9b4' : '#8d8f93';
    c.lineWidth = s.r.w * S;
    c.beginPath(); c.moveTo(X(s.ax), Z(s.az)); c.lineTo(X(s.bx), Z(s.bz)); c.stroke();
  }
  for (const [t, wide] of treesAll) {
    if (!inWin(t[0], t[1], 12)) continue;
    const g = heightAt(t[0], t[1]), sh = treeShape(t, g);
    if (wide !== 1) if (sh.cone) sh.r *= wide; else sh.rx *= wide;
    const r = Math.max(...[ROAD_CLEAR.street, ROAD_CLEAR.local].map((h) => crownReach(sh, g + h)));
    c.fillStyle = hit(t[0], t[1]) ? 'rgba(220,40,30,0.35)' : 'rgba(60,140,60,0.28)';
    if (r > 0) { c.beginPath(); c.arc(X(t[0]), Z(t[1]), r * S, 0, Math.PI * 2); c.fill(); }
  }
  for (const [, s] of shapes) {
    if (!(s.f & SOLID) || !inWin(s.x, s.z, 5)) continue;
    c.fillStyle = s.d?.veh ? (hit(s.d.veh.x, s.d.veh.z) ? '#d8281e' : '#3b6fd1') : hit(s.x, s.z) ? '#d8281e' : '#2a2a2a';
    if (s.k === 1) { c.beginPath(); c.arc(X(s.x), Z(s.z), Math.max(2.5, s.r * S), 0, Math.PI * 2); c.fill(); continue; }
    c.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.lineTo(X(s.x + s.ux * a * s.hx - s.uz * b * s.hz), Z(s.z + s.uz * a * s.hx + s.ux * b * s.hz));
    c.fill();
  }
  c.fillStyle = '#000';
  c.font = '22px sans-serif';
  c.fillText(px + ', ' + pz + '  ' + 2 * pr + ' m across, ' + shown.filter((f) => inWin(f.x, f.z)).length + ' in a lane', 14, 30);
  fs.writeFileSync(file, cv.toBuffer('image/png'));
  console.log('plan written to ' + file);
}

const onRoute = (f) => routes.some((R) => R.on.has(f.seg.id));
if (broken.length) {
  console.error('clearance-check: ' + broken.length + ' degenerate colliders, e.g. ' + broken.slice(0, 5).map(([src, s]) => src + ' at ' + s.x.toFixed(1) + ', ' + s.z.toFixed(1) + ' (' + [s.hx, s.hz, s.y0, s.y1, s.f].map(String).join(' ') + ')').join('; '));
  process.exitCode = 1;
}
const gate = findings.filter((f) => f.cls === 'street' || onRoute(f));
if (gate.length) {
  console.error('clearance-check: ' + gate.length + ' in a street or on a race route, e.g. ' + gate.slice(0, 5).map((f) => f.type + ' ' + f.src + ' at ' + f.x.toFixed(1) + ', ' + f.z.toFixed(1)).join('; '));
  process.exit(1);
}
if (!broken.length) console.log('ok  streets and race routes clear');
