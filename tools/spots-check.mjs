// Quest stand points (activities/quests/spots.js SPOTS, AGA-531): builds the world the way tools/clearance-check.mjs
// builds it (every roadside builder, the landmarks' drawn colliders, the storefronts), the farm (activities/farm/farm.js)
// and each hub realm a spot stands in (interiors.hubBuild at HUB.realmY, as activities/hubs/hubs.js builds it), then
// fails if a spot's body (its clear radius) would stand:
// - outside: in water or on a slope, in or against a building footprint, against a solid collider at body height,
//   within ROAD_CLEAR.tol of a car carriageway (world/clear.js, the AGA-540 lanes), on a tree's trunk or under a crown
//   lower than its head, on a bench, seat or picnic table, against a parked vehicle, inside a sports pitch's ball leash
//   (sportsdata.js RESET.leash), in a fountain, on a farm bed, hoop house, hedge, yard, hive, orchard or berry row, at a
//   derby poster stand, on the farm order board's customer side, within talk reach of a hub door's Enter prompt, or
//   with no open ground in front to talk from;
// - in a hub realm: outside the hub's ring, off a floor (a hole, a stair), against a collider (furniture, a wall), on a
//   seat, a table, a lift, a counter line or staff place, a door's exit mat, within talk reach of a door's Leave
//   prompt, or out of sight of the player landing through the door they come in by (the one by an outside spot);
// - on a roof (a y with no realm: a reach point such as the Skyline lobby): its reach circle r crossing the roof's
//   edge or another level (a player on the ground under it or beside the building would count as there);
// - and outside or in a realm: within CLEAR.cast of another cast NPC (shops, researchers, courier hands, race crews, club and rec
//   places, the other spots).
// Each rule also runs on a point known to break it (the negative test), and the check fails if one passes.
// node tools/spots-check.mjs                                  check
// node tools/spots-check.mjs --find x,z,R[,clear[,hub]]       the clear points within R m of (x, z), nearest first
// node tools/spots-check.mjs --why x,z,clear[,face[,y,hub]]   what a point breaks
// node tools/spots-check.mjs --plan key|x:z,R,out.png[,mark]  a top-down plan R m round a spot (mark: with its body)
// node tools/spots-check.mjs --margins                        each outside spot's nearest obstacle of every kind
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
await import('../src/render/instancecolor.js');
const { loadTerrain, heightAt, WATER_LEVEL } = await import('../src/world/terrain.js');
const { colliders, SOLID } = await import('../src/world/colliders.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes, addMacInnes } = await import('../src/landmarks/macinnes.js');
const { addTerraces } = await import('../src/landmarks/terraces.js');
const { addSites } = await import('../src/landmarks/sites.js');
const { initClearance, ROAD_CLEAR } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { planStreets } = await import('../src/world/streets.js');
const { addYards } = await import('../src/world/yards.js');
const { addKerbside } = await import('../src/world/kerbside.js');
const { addPlazas } = await import('../src/world/plazas.js');
const { plantCampus, treeShape, crownReach } = await import('../src/world/trees.js');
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
const { Physics, pointInRing } = await import('../src/world/physics.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { groundQueries } = await import('../src/world/ground.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');
const { HUB, HUBS, inRing } = await import('../src/interiors/hubdata.js');
const { liftAt, LIFT } = await import('../src/interiors/lifts.js');
const { Farm, prepareFarm } = await import('../src/activities/farm/farm.js');
const { RESET } = await import('../src/activities/sports/sportsdata.js');
const { POSTERS } = await import('../src/activities/events/eventdata.js');
const { standSpot } = await import('../src/activities/events/derbyprops.js');
const { SHOPS } = await import('../src/activities/shops/shopdata.js');
const { SPOTS: WANDER } = await import('../src/activities/shops/researchdata.js');
const { STOPS, handOf } = await import('../src/activities/courier/courierdata.js');
const { COURSES } = await import('../src/activities/races/coursedata.js');
const { CLUB_PLACES } = await import('../src/activities/clubs/clubdata.js');
const { REC_PLACES } = await import('../src/activities/rec/recdata.js');
const { FESTIVAL_PLACES } = await import('../src/activities/venues/venuedata.js');
const { TALK } = await import('../src/npc/cast.js');
const { SPOTS, CLEAR } = await import('../src/activities/quests/spots.js');

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
/** A body's height (m) over its floor: what it can meet, its head under a crown. */
const BODY = { foot: 0.05, head: 2.3 };
/** Slack (m) past a point: a bench or picnic table's, a hub seat's or counter place's, a hub table's; a player's radius. */
const BENCH = 1.0, SEAT = 0.6, TABLE = 0.9, PLAYER = 0.36;
/** Steepest ground (rise per metre) a body stands on, sampled at its clear radius. */
const SLOPE = 0.35;
/** A hub door's exit mat as activities/hubs/hubexit.js lays it (m in from the door's plane, depth). */
const MAT = { in: 0.3, d: 1.8 };
/** activities/hubs/hubs.js: the landing STEP_IN m in from the first door, the Leave prompt's reach DOOR_R round the
 *  point 1 m in; a realm spot stands within SIGHT m of the landing and AHEAD rad of its heading, with a clear line. */
const STEP_IN = 2.5, DOOR_R = 2.4, SIGHT = 30, AHEAD = 1.0;
/** How far (m) a lift's call zone reaches out of its door (interiors/lifts.js RIDE.reach). */
const LIFT_REACH = 1.6;

process.chdir(ROOT);
await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));

const group = new THREE.Group(), paint = (m) => m, drape = () => ({ poly() {}, tri() {}, clip() {} });
const failed = [];
const run = (name, fn) => { try { return fn(); } catch (e) { failed.push(name + ': ' + e.message); return null; } };
planStreets(data);
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
const farmPlan = prepareFarm(data);
initClearance(data);
planSupports(data);
const lots = indexLots(data.lots, data.buildings);
run('buildings', () => addBuildings({ data, group, renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots }));
const marks = new THREE.Group(), fronts = new THREE.Group();
run('yards', () => addYards({ lots, group }));
run('kerbside', () => addKerbside({ data, lots, group }));
const world = { group };
world.storefronts = run('storefronts', () => addStorefronts({ data, group: fronts }));
useStorefronts(world.storefronts);
run('landmarks', () => addLandmarks({ data, group: marks, paint }));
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
const sports = run('sports', () => addSports({ data, group, paint, drape }));
const furniture = run('furniture', () => addFurniture(data, group, paint, markings?.props || []));
const vehicles = run('vehicles', () => addVehicles(data, group, paint, PARKING.ubc));
run('busstops', () => new BusStops({ scene: { add() {} }, stops: data.stops, trees: data.trees, roads: data.roads, load: [], save() {}, onReplace() {}, busy: () => false, open: () => true, toast() {} }));
const physics = new Physics(data);
for (const it = drawnColliders([marks, fronts], physics); !it.next().done; );
const scene = new THREE.Scene();
const farm = run('farm', () => new Farm({ plan: farmPlan, world: { drape }, scene, camera: new THREE.PerspectiveCamera(), player: { pos: new THREE.Vector3() }, interiors: {}, sound: {}, toast() {}, state: () => ({}), busy: () => false, bikeNear: () => false }));
const interiors = new Interiors(data, world, physics, scene);
for (const f of failed) if (!f.startsWith('busstops')) console.error('builder ' + f);
const { openGround } = groundQueries(data, physics);

const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
/** Distance (m) from (x, z) to a ring's area: 0 inside, else to its outline. */
const ringDist = (ring, x, z) => {
  if (pointInRing(ring, x, z)) return 0;
  let d = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) d = Math.min(d, segDist(x, z, ring[j], ring[j + 1], ring[i], ring[i + 1]));
  return d;
};
/** Distance (m) from (x, z) to a collider's footprint: 0 inside. */
const shapeDist = (s, x, z) => {
  if (s.k === 1) return Math.max(0, Math.hypot(x - s.x, z - s.z) - s.r);
  const dx = x - s.x, dz = z - s.z, u = Math.abs(dx * s.ux + dz * s.uz) - s.hx, v = Math.abs(-dx * s.uz + dz * s.ux) - s.hz;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
};
const centroid = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [(x * 2) / p.length, (z * 2) / p.length];
};
const areaOf = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a) / 2;
};
const angle = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));

// What stands near: carriageways, trees (planted and filler), benches, vehicles, pitches, fountains, farm plantings,
// derby stands, hub doors and cast NPCs.
const lanes = data.roads.filter((r) => r.t === 'road');
const trees = [...data.trees.map((t, i) => [t, fill.crown[i] || 1]), ...fill.trees.map((t) => [t, 1])];
const SITS = new Set(['bench', 'seat', 'picnic']);
const benches = (furniture?.items || []).filter((it) => SITS.has(it.k)).map((it) => [it.x, it.z, it.k]);
const parked = (vehicles?.items || []).filter((it) => !it.T.spec.boat);
const venues = sports?.venues || [];
const fountains = data.pois.filter((p) => p.t === 'fountain').map((p) => [p.x, p.z, p.n === 'Martha Piper Fountain' ? 19 : 5, p.n || 'fountain']);
const beds = farmPlan ? ['plots', 'hoops', 'hedges', 'yards', 'hives', 'orchards', 'berries'].flatMap((k) => farmPlan[k].map((q) => [q.p, (q.name || '').trim() || k])) : [];
const named = (n) => {
  const a = data.areas.find((a) => a.n === n) || data.buildings.find((b) => b.n === n);
  if (a) { const [x, z] = centroid(a.p); return { x, z, size: areaOf(a.p) }; }
  const p = data.pois.find((p) => p.n === n);
  return p ? { x: p.x, z: p.z } : null;
};
const stands = POSTERS.map(named).filter(Boolean).map((pl) => standSpot(pl, openGround)).filter(Boolean);
const outsidePitch = (v, x, z) => {
  const dx = x - v.x, dz = z - v.z, s = Math.abs(dx * v.ux + dz * v.uz) - v.L / 2, t = Math.abs(-dx * v.uz + dz * v.ux) - v.W / 2;
  return Math.hypot(Math.max(0, s), Math.max(0, t));
};
const cast = [
  ...SHOPS.map((s) => [s.at[0], s.at[1], 'shop ' + s.name]),
  ...WANDER.map((s) => [s.at[0], s.at[1], 'researcher spot ' + s.id]),
  ...Object.keys(STOPS).map((id) => { const h = handOf(id); return [h.x, h.z, 'courier hand ' + id]; }),
  ...COURSES.flatMap((c) => [c.meet, ...(c.group || []), ...(c.hang || []), c.cue].filter(Boolean).map((p) => [p[0], p[1], 'race crew ' + c.id])),
  ...[...CLUB_PLACES, ...REC_PLACES, ...FESTIVAL_PLACES].map((p) => [p.x, p.z, 'activity ' + p.name]),
];
/** Ground a player uses at a prop, kept clear: the farm order board's customer side (orderboard.js: the table at the
 *  origin, the customer at about z = 2), as [x, z, ux, uz, half across, half deep, name]. */
const keep = [];
if (farm?.board) {
  const b = farm.board.root, ry = b.rotation.y, ux = Math.cos(ry), uz = -Math.sin(ry);
  keep.push([b.position.x + Math.sin(ry) * 1.7, b.position.z + Math.cos(ry) * 1.7, ux, uz, 1.2, 1.3, 'farm order board customer side']);
}
const hubDoors = Object.values(HUBS).flatMap((h) => h.doors.map((d, i) => [d, h, i]));

/** Why a body of radius c at (x, z) facing `face` can't stand outside, or [] when it can. */
function outdoor(x, z, c, face, self = null) {
  const why = [], g = heightAt(x, z);
  if (g < WATER_LEVEL + 0.3) why.push('water');
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(heightAt(x + dx * c, z + dz * c) - g) / c > SLOPE) { why.push('slope'); break; }
  if (physics.buildingAt(x, z)) why.push('inside a building');
  for (const b of data.buildings) {
    if (b.m > 2) continue;
    const d = ringDist(b.p, x, z);
    if (d < c) { why.push('building ' + (b.n || b.id) + ' ' + d.toFixed(2) + ' m'); break; }
  }
  colliders.query(x - c, z - c, x + c, z + c, (s) => {
    if (!(s.f & SOLID) || s.y1 < g + BODY.foot || s.y0 > g + BODY.head) return;
    const d = shapeDist(s, x, z);
    if (d < c) why.push('collider ' + (s.c?.kind || s.g || 'shape') + ' ' + d.toFixed(2) + ' m');
  }, SOLID);
  for (const r of lanes) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const d = segDist(x, z, r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]) - r.w / 2;
    if (d < c + ROAD_CLEAR.tol) { why.push('carriageway ' + (r.n || 'unnamed') + ' ' + d.toFixed(2) + ' m'); break; }
  }
  for (const [t, wide] of trees) {
    if (Math.abs(t[0] - x) > 16 || Math.abs(t[1] - z) > 16) continue;
    const sh = treeShape(t, heightAt(t[0], t[1]));
    if (wide !== 1) if (sh.cone) sh.r *= wide; else sh.rx *= wide;
    const d = Math.hypot(t[0] - x, t[1] - z);
    if (d < c + sh.trunk) why.push('tree trunk ' + d.toFixed(2) + ' m');
    else if (crownReach(sh, g + BODY.head) > d - c * 0.5) why.push('tree crown ' + d.toFixed(2) + ' m');
  }
  for (const [bx, bz, k] of benches) { const d = Math.hypot(bx - x, bz - z); if (d < c + BENCH) why.push(k + ' ' + d.toFixed(2) + ' m'); }
  for (const it of parked) { const d = Math.hypot(it.x - x, it.z - z) - Math.max(it.T.W, it.T.L) / 2; if (d < c) why.push('parked ' + it.T.cls + ' ' + d.toFixed(2) + ' m'); }
  for (const v of venues) { const d = outsidePitch(v, x, z); if (d < RESET.leash + c) why.push('ball leash ' + (v.name || v.sport) + ' ' + d.toFixed(1) + ' m'); }
  for (const [fx, fz, fr, n] of fountains) if (Math.hypot(fx - x, fz - z) < fr + c) why.push('fountain ' + n);
  for (const [p, n] of beds) { const d = ringDist(p, x, z); if (d < c) why.push('farm ' + n + ' ' + d.toFixed(2) + ' m'); }
  for (const s of stands) { const d = Math.hypot(s.x - x, s.z - z); if (d < c + 1.2) why.push('derby stand ' + d.toFixed(2) + ' m'); }
  for (const [kx, kz, ux, uz, hx, hz, n] of keep) { const d = shapeDist({ k: 0, x: kx, z: kz, ux, uz, hx, hz }, x, z); if (d < c) why.push(n + ' ' + d.toFixed(2) + ' m'); }
  for (const [d, h, i] of hubDoors) { const e = Math.hypot(d.x - x, d.z - z); if (e < HUB.near + TALK) why.push(h.name + ' door ' + i + ' Enter reach ' + e.toFixed(1) + ' m'); }
  if (face != null) {
    const tx = x + Math.sin(face) * CLEAR.talk, tz = z + Math.cos(face) * CLEAR.talk;
    if (!openGround(tx, tz, PLAYER)) why.push('no open ground to talk from in front');
  }
  return why.concat(crowd(x, z, c, self));
}

/** The door players come in by: the one nearest an outside spot within ENTRY m of a door (the quest's meeting outside), else the first. */
const ENTRY = 40;
function entryDoor(hub) {
  let best = 0, bd = ENTRY;
  for (const s of Object.values(SPOTS)) if (s.realm == null) hub.doors.forEach((d, i) => { const e = Math.hypot(d.x - s.x, d.z - s.z); if (e < bd) [best, bd] = [i, e]; });
  return best;
}

const realms = new Map();
function realmState(key) {
  if (realms.has(key)) return realms.get(key);
  const hub = HUBS[key], e = interiors.find({ id: hub.id });
  const it = interiors.hubBuild(e, HUB.realmY, null);
  let st = null;
  while (!(st = interiors.hubPump(it, hub.id, 1e9)));
  interiors.showHub(st);
  realms.set(key, st);
  return st;
}

/** Why a body of radius c can't stand in hub realm `key` at (x, y, z) facing `face`, or []. */
function realm(key, x, y, z, c, face, self = null) {
  const hub = HUBS[key], why = [];
  if (!hub) return ['no hub ' + key];
  const room = realmState(key).room, lv = room.levels.findIndex((l) => Math.abs(HUB.realmY + l - y) < 0.05);
  if (!inRing(hub.ring, x, z)) why.push('outside ' + hub.name);
  if (lv < 0) return why.concat('y ' + y + ' is no level of ' + hub.name);
  physics.scope('hub:' + hub.id, [interiors]);
  try {
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : c, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      const f = physics.groundAt(px, pz, y + 0.5, -1e4);
      if (Math.abs(f - y) > 0.05) { why.push('no floor ' + (r ? r + ' m out' : 'under it') + ' (' + f.toFixed(2) + ')'); break; }
    }
    colliders.query(x - c, z - c, x + c, z + c, (s) => {
      if (!(s.f & SOLID) || s.y1 < y + BODY.foot || s.y0 > y + BODY.head) return;
      const d = shapeDist(s, x, z);
      if (d < c) why.push('collider ' + (s.c?.kind || 'interior') + ' ' + d.toFixed(2) + ' m');
    }, SOLID);
    const d0 = hub.doors[entryDoor(hub)], lx = d0.x - d0.nx * STEP_IN, lz = d0.z - d0.nz * STEP_IN, dist = Math.hypot(x - lx, z - lz);
    const off = angle(Math.atan2(x - lx, z - lz) - Math.atan2(-d0.nx, -d0.nz));
    if (dist > SIGHT || off > AHEAD) why.push('not ahead of the landing (' + dist.toFixed(1) + ' m, ' + ((off * 180) / Math.PI).toFixed(0) + ' deg off)');
    if (physics.segmentBlocked(new THREE.Vector3(lx, y + 1.6, lz), new THREE.Vector3(x, y + 1.6, z)) < 0.98) why.push('hidden from the landing');
    if (face != null) {
      const tx = x + Math.sin(face) * CLEAR.talk, tz = z + Math.cos(face) * CLEAR.talk;
      if (Math.abs(physics.groundAt(tx, tz, y + 0.5, -1e4) - y) > 0.05) why.push('no floor to talk from in front');
    }
  } finally {
    physics.scope(null);
  }
  const by = (list, dy, gap, name, yOf) => {
    for (const s of list) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (Math.abs(yOf(s) - y) < dy && d < c + gap) return why.push(name(s) + ' ' + d.toFixed(2) + ' m');
    }
  };
  by(room.seats, 1, SEAT, () => 'seat', (s) => s.ground);
  by(room.tables, 1.5, TABLE, () => 'table', (t) => t.y);
  by(room.spots, 1, SEAT, (s) => s.kind + ' place', (s) => s.y);
  for (const l of room.lifts) {
    if (!l.levels.some((f) => Math.abs(HUB.realmY + room.ly(f) - y) < 0.05)) continue;
    const d = Math.min(...[[0, -LIFT.depth / 2], [0, 0], [0, LIFT_REACH]].map(([u, v]) => { const [px, pz] = room.at(...liftAt(l, u, v)); return Math.hypot(px - x, pz - z); }));
    if (d < c + LIFT.w / 2) why.push('lift ' + d.toFixed(2) + ' m');
  }
  hub.doors.forEach((d, i) => {
    const s = (x - d.x) * -d.nz + (z - d.z) * d.nx, t = (x - d.x) * -d.nx + (z - d.z) * -d.nz;
    if (Math.hypot(Math.max(0, Math.abs(s) - d.w / 2), Math.max(0, MAT.in - t, t - MAT.in - MAT.d)) < c) why.push('door ' + i + ' exit mat');
    const e = Math.hypot(x - (d.x - d.nx), z - (d.z - d.nz));
    if (e < DOOR_R + TALK) why.push('door ' + i + ' Leave reach ' + e.toFixed(1) + ' m');
  });
  return why.concat(crowd(x, z, c, self, key));
}

/** Other cast NPCs (outside) and spots (in the same place) within both clearances plus CLEAR.cast. */
function crowd(x, z, c, self, hub = null) {
  const why = [];
  if (hub == null) for (const [px, pz, n] of cast) { const d = Math.hypot(px - x, pz - z); if (d < c + CLEAR.human + CLEAR.cast) why.push(n + ' ' + d.toFixed(1) + ' m'); }
  for (const [k, s] of Object.entries(SPOTS)) {
    if (k === self || (s.realm ?? null) !== hub) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < c + s.clear + CLEAR.cast) why.push('spot ' + k + ' ' + d.toFixed(1) + ' m');
  }
  return why;
}

/** A spot on a roof (a y with no realm, a reach point such as the Skyline lobby): the whole reach circle is on the same
 *  roof, within ROOF m of y, so no building face crosses it; a body on it (clear > 0) meets no collider. */
const ROOF = 0.5;
function roof(x, y, z, r, c) {
  const why = [];
  for (const k of [0, 0.5, 1]) for (let i = 0; i < (k ? 24 : 1); i++) {
    const a = (i / 24) * Math.PI * 2, px = x + Math.sin(a) * r * k, pz = z + Math.cos(a) * r * k, f = physics.groundAt(px, pz, y + ROOF, -1e4);
    if (Math.abs(f - y) > ROOF) return why.concat('reach circle off the roof ' + (r * k).toFixed(1) + ' m out (' + f.toFixed(1) + ')');
  }
  if (c > 0) colliders.query(x - c, z - c, x + c, z + c, (s) => {
    if ((s.f & SOLID) && s.y1 > y + BODY.foot && s.y0 < y + BODY.head && shapeDist(s, x, z) < c) why.push('collider ' + (s.c?.kind || s.g || 'shape'));
  }, SOLID);
  return why;
}

const check = (k, s) => (s.realm != null ? realm(s.realm, s.x, s.y, s.z, s.clear, s.face, k) : s.y != null ? roof(s.x, s.y, s.z, s.r, s.clear) : outdoor(s.x, s.z, s.clear, s.face, k));

const find = opt('--find')?.split(',');
if (find) {
  const [fx, fz, R, c = CLEAR.mascot] = find.slice(0, 4).map(Number), hub = find[4], out = [];
  for (let dx = -R; dx <= R; dx += 0.5) for (let dz = -R; dz <= R; dz += 0.5) {
    if (dx * dx + dz * dz > R * R) continue;
    const x = fx + dx, z = fz + dz, why = hub ? realm(hub, x, HUB.realmY, z, c, null) : outdoor(x, z, c, null);
    if (!why.length) out.push([Math.hypot(dx, dz), x, z]);
  }
  out.sort((a, b) => a[0] - b[0]);
  console.log(out.length + ' clear points; nearest: ' + out.slice(0, 40).map(([d, x, z]) => x.toFixed(1) + ',' + z.toFixed(1) + ' (' + d.toFixed(1) + ')').join('  '));
  process.exit(0);
}
const why = opt('--why')?.split(',');
if (why) {
  const [x, z, c, face, y] = why.slice(0, 5).map((v) => (v === '' || v == null ? NaN : Number(v))), hub = why[5];
  const f = Number.isFinite(face) ? face : null;
  console.log((hub ? realm(hub, x, y, z, c, f) : outdoor(x, z, c, f)).join('\n') || 'clear');
  process.exit(0);
}

// A top-down plan round a spot as a PNG (the isolated capture of an outdoor or realm spot): carriageways dark grey,
// paths light, footprints grey (raised blocks over open ground pale), solid colliders at body height black, crowns at head height and trunks green,
// benches brown, pitches orange with their ball leash dashed, farm plantings tan, derby stands red, cast NPCs purple
// (a prop's customer side pale purple),
// hub doors blue with their Enter or Leave reach; in a realm, its floor light and holes dark, seats, tables and
// counter places brown, lifts black and the landing's line of sight blue. `mark`: the body (clear radius, facing) and
// its talk radius r dashed; without it the same ground empty.
const planArg = opt('--plan')?.split(',');
if (planArg) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const [key, R, file, mark] = planArg, s = SPOTS[key] || (([x, z]) => ({ x, z, r: 0, clear: 0, face: 0 }))(key.split(':').map(Number)), PX = 900, S = PX / (2 * +R), cv = createCanvas(PX, PX + 40), g = cv.getContext('2d');
  const X = (x) => (x - s.x + +R) * S, Z = (z) => (z - s.z + +R) * S, inWin = (x, z, m = 0) => Math.abs(x - s.x) < +R + m && Math.abs(z - s.z) < +R + m;
  const poly = (p, fill, stroke) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } };
  const disc = (x, z, r, fill, stroke, dash) => { g.beginPath(); g.arc(X(x), Z(z), Math.max(1.5, r * S), 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.setLineDash(dash || []); g.strokeStyle = stroke; g.stroke(); g.setLineDash([]); } };
  const shape = (sh, fill) => {
    if (sh.k === 1) return disc(sh.x, sh.z, sh.r, fill);
    g.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.lineTo(X(sh.x + sh.ux * a * sh.hx - sh.uz * b * sh.hz), Z(sh.z + sh.uz * a * sh.hx + sh.ux * b * sh.hz));
    g.fillStyle = fill;
    g.fill();
  };
  g.fillStyle = '#e9ecdf';
  g.fillRect(0, 0, PX, PX + 40);
  g.lineCap = 'round';
  const y0 = s.realm ? s.y : heightAt(s.x, s.z);
  if (s.realm) {
    const st = realmState(s.realm), room = st.room, hub = HUBS[s.realm];
    physics.scope('hub:' + hub.id, [interiors]);
    const step = 0.25;
    for (let x = s.x - +R; x < s.x + +R; x += step) for (let z = s.z - +R; z < s.z + +R; z += step) {
      const f = physics.groundAt(x + step / 2, z + step / 2, s.y + 0.5, -1e4);
      g.fillStyle = Math.abs(f - s.y) < 0.05 ? '#f4f1ea' : f > s.y ? '#c9c4b8' : '#5d5a55';
      g.fillRect(X(x), Z(z), step * S + 1, step * S + 1);
    }
    colliders.query(s.x - +R, s.z - +R, s.x + +R, s.z + +R, (c) => { if ((c.f & SOLID) && c.y1 > s.y + BODY.foot && c.y0 < s.y + BODY.head) shape(c, '#2a2a2a'); }, SOLID);
    physics.scope(null);
    for (const t of room.tables) if (Math.abs(t.y - s.y) < 1.5 && inWin(t.x, t.z)) disc(t.x, t.z, 0.5, '#8a6440');
    for (const q of room.seats) if (Math.abs(q.ground - s.y) < 1 && inWin(q.x, q.z)) disc(q.x, q.z, 0.25, '#b08a52');
    for (const q of room.spots) if (Math.abs(q.y - s.y) < 1 && inWin(q.x, q.z)) disc(q.x, q.z, 0.3, '#7a3fa0');
    hub.doors.forEach((d, i) => {
      g.strokeStyle = '#2f6fd1'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(X(d.x + d.nz * d.w / 2), Z(d.z - d.nx * d.w / 2)); g.lineTo(X(d.x - d.nz * d.w / 2), Z(d.z + d.nx * d.w / 2)); g.stroke();
      g.lineWidth = 1;
      disc(d.x - d.nx, d.z - d.nz, DOOR_R + TALK, null, '#2f6fd1', [6, 4]);
      if (i === entryDoor(hub)) {
        const lx = d.x - d.nx * STEP_IN, lz = d.z - d.nz * STEP_IN;
        disc(lx, lz, 0.36, '#2f6fd1');
        if (mark) { g.strokeStyle = 'rgba(47,111,209,0.8)'; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(X(lx), Z(lz)); g.lineTo(X(s.x), Z(s.z)); g.stroke(); g.setLineDash([]); }
      }
    });
  } else {
    for (const b of data.buildings) if (b.p.some((v, i) => i % 2 === 0 && inWin(v, b.p[i + 1], 60))) poly(b.p, b.m > 2 ? 'rgba(150,140,130,0.18)' : '#b9b4ab', '#8f8a80');
    for (const r of data.roads) {
      if (!r.p.some((v, i) => i % 2 === 0 && inWin(v, r.p[i + 1], 80))) continue;
      g.strokeStyle = r.t === 'road' ? '#7d7f84' : '#d6d2c4';
      g.lineWidth = Math.max(1, r.w * S);
      g.beginPath(); for (let i = 0; i < r.p.length; i += 2) g.lineTo(X(r.p[i]), Z(r.p[i + 1])); g.stroke();
    }
    g.lineWidth = 1;
    for (const [p] of beds) if (p.some((v, i) => i % 2 === 0 && inWin(v, p[i + 1], 40))) poly(p, '#cdb48a', '#9c7f52');
    for (const v of venues) {
      if (!inWin(v.x, v.z, 120)) continue;
      const rect = (m, fill, stroke, dash) => { g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.lineTo(X(v.x + v.ux * a * (v.L / 2 + m) - v.uz * b * (v.W / 2 + m)), Z(v.z + v.uz * a * (v.L / 2 + m) + v.ux * b * (v.W / 2 + m))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } g.setLineDash(dash || []); g.strokeStyle = stroke; g.stroke(); g.setLineDash([]); };
      rect(0, 'rgba(230,140,40,0.35)', '#d9822b');
      rect(RESET.leash, null, '#d9822b', [8, 6]);
    }
    colliders.query(s.x - +R, s.z - +R, s.x + +R, s.z + +R, (c) => { const h = heightAt(c.x, c.z); if ((c.f & SOLID) && c.y1 > h + BODY.foot && c.y0 < h + BODY.head) shape(c, '#2a2a2a'); }, SOLID);
    for (const [t, wide] of trees) {
      if (!inWin(t[0], t[1], 12)) continue;
      const gt = heightAt(t[0], t[1]), sh = treeShape(t, gt);
      if (wide !== 1) if (sh.cone) sh.r *= wide; else sh.rx *= wide;
      disc(t[0], t[1], crownReach(sh, gt + BODY.head), 'rgba(60,140,60,0.3)');
      disc(t[0], t[1], sh.trunk, '#3d6b2e');
    }
    for (const [bx, bz] of benches) if (inWin(bx, bz)) disc(bx, bz, 0.8, '#8a6440');
    for (const it of parked) if (inWin(it.x, it.z, 4)) disc(it.x, it.z, Math.max(it.T.W, it.T.L) / 2, '#3b6fd1');
    for (const st of stands) if (inWin(st.x, st.z)) disc(st.x, st.z, 0.6, '#d8281e');
    for (const [kx, kz, ux, uz, hx, hz] of keep) shape({ k: 0, x: kx, z: kz, ux, uz, hx, hz }, 'rgba(122,63,160,0.35)');
    for (const [px, pz] of cast) if (inWin(px, pz)) disc(px, pz, 0.4, '#7a3fa0');
    for (const [d] of hubDoors) if (inWin(d.x, d.z, 10)) {
      g.strokeStyle = '#2f6fd1'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(X(d.x + d.nz * d.w / 2), Z(d.z - d.nx * d.w / 2)); g.lineTo(X(d.x - d.nz * d.w / 2), Z(d.z + d.nx * d.w / 2)); g.stroke();
      g.lineWidth = 1;
      disc(d.x, d.z, HUB.near + TALK, null, '#2f6fd1', [6, 4]);
    }
  }
  if (mark) {
    disc(s.x, s.z, s.r, 'rgba(242,182,50,0.12)', '#c8961e', [10, 6]);
    disc(s.x, s.z, s.clear, 'rgba(242,182,50,0.55)', '#7a5a00');
    disc(s.x, s.z, 0.36, '#0c2340');
    g.strokeStyle = '#0c2340'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(X(s.x), Z(s.z)); g.lineTo(X(s.x + Math.sin(s.face) * (s.clear + 0.8)), Z(s.z + Math.cos(s.face) * (s.clear + 0.8))); g.stroke();
    g.lineWidth = 1;
  }
  g.fillStyle = '#e9ecdf';
  g.fillRect(0, PX, PX, 40);
  g.fillStyle = '#000';
  g.font = '18px sans-serif';
  g.fillText(key + (mark ? '' : ' (before)') + '  ' + s.x + ', ' + s.z + (s.realm ? ' in ' + s.realm + ', y ' + s.y : '') + '  ' + 2 * R + ' m across, north up (-z)' + (mark ? ', clear ' + s.clear + ' m, r ' + s.r + ' m' : ''), 12, PX + 26);
  fs.writeFileSync(file, cv.toBuffer('image/png'));
  console.log('plan written to ' + file);
  process.exit(0);
}

// --margins: each outside spot's nearest building, tree trunk, carriageway, bench, solid collider and cast NPC (m, edge
// to body centre), for the report.
if (args.includes('--margins')) {
  for (const [k, s] of Object.entries(SPOTS)) {
    if (s.y != null) continue;
    const near = (list) => list.reduce((b, v) => (v[0] < b[0] ? v : b), [Infinity, '']);
    const g = heightAt(s.x, s.z), m = {};
    m.building = near(data.buildings.filter((b) => !(b.m > 2)).map((b) => [ringDist(b.p, s.x, s.z), b.n || b.id]));
    m.trunk = near(trees.map(([t]) => [Math.hypot(t[0] - s.x, t[1] - s.z) - treeShape(t, heightAt(t[0], t[1])).trunk, 'tree']));
    m.carriageway = near(lanes.flatMap((r) => r.p.slice(0, -2).filter((_, i) => i % 2 === 0).map((_, j) => [segDist(s.x, s.z, r.p[2 * j], r.p[2 * j + 1], r.p[2 * j + 2], r.p[2 * j + 3]) - r.w / 2, r.n || 'unnamed'])));
    m.bench = near(benches.map(([x, z, n]) => [Math.hypot(x - s.x, z - s.z), n]));
    const cs = [];
    colliders.query(s.x - 15, s.z - 15, s.x + 15, s.z + 15, (c) => { if ((c.f & SOLID) && c.y1 > g + BODY.foot && c.y0 < g + BODY.head) cs.push([shapeDist(c, s.x, s.z), c.c?.kind || c.g || 'shape']); }, SOLID);
    m.collider = near(cs);
    m.cast = near(cast.map(([x, z, n]) => [Math.hypot(x - s.x, z - s.z), n]));
    m.leash = near(venues.map((v) => [outsidePitch(v, s.x, s.z) - RESET.leash, v.name || v.sport]));
    console.log(k.padEnd(12) + ' ' + Object.entries(m).map(([n, [d, w]]) => n + ' ' + d.toFixed(1) + ' (' + w + ')').join(', '));
  }
  process.exit(0);
}

let bad = 0;
for (const [k, s] of Object.entries(SPOTS)) {
  const shape = ['x', 'z', 'r', 'clear', 'face'].every((f) => Number.isFinite(s[f])) && s.r > 0 && (s.y == null || Number.isFinite(s.y)) && (s.realm == null || (s.y != null && HUBS[s.realm]));
  const w = shape ? check(k, s) : ['bad shape: x, z, r, clear and face are numbers; a realm spot has a y and a hub key'];
  console.log((w.length ? 'FAIL ' : 'ok   ') + k.padEnd(12) + ' ' + s.x + ', ' + s.z + (s.realm ? ' in ' + s.realm + ' at y ' + s.y : '') + ', r ' + s.r + ', clear ' + s.clear + (w.length ? ': ' + w.join('; ') : ''));
  if (w.length) bad++;
}
// The negative test: a point known to break each rule, which the check must refuse for that reason.
const nest = HUBS.nest, nestRoom = realmState('nest').room, d1 = nest.doors[1], RY = HUB.realmY;
const dry = (x, z) => heightAt(x, z) > WATER_LEVEL + 1;
const road = lanes.find((r) => r.w >= ROAD_CLEAR.serviceW), tree = data.trees.find((t) => dry(t[0], t[1])), bench = benches.find((b) => dry(b[0], b[1]));
const seat = nestRoom.seats.find((q) => Math.abs(q.ground - RY) < 0.05), lift = nestRoom.lifts.find((l) => l.levels.some((f) => Math.abs(nestRoom.ly(f)) < 0.05));
const hole = nestRoom.holes.find((h) => h.rect && nestRoom.levels[h.level] === 0), plot = farmPlan?.plots.find((q) => !q.hoop);
const board = farm?.board.root, fsc = [-317, 2.1, -0.975, -0.222];
const at = (l, u, v) => nestRoom.at(...liftAt(l, u, v));
const NEG = [
  ['water', () => outdoor(0, -2600, 1, null)],
  ['inside a building', () => outdoor(-395, -670, CLEAR.mascot, null)],
  ['carriageway', () => outdoor(road.p[0], road.p[1], CLEAR.human, null)],
  ['tree trunk', () => outdoor(tree[0], tree[1], CLEAR.human, null)],
  ['bench', () => outdoor(bench[0], bench[1], CLEAR.human, null)],
  ['ball leash', () => outdoor(venues[0].x, venues[0].z, CLEAR.human, null)],
  ['farm', () => outdoor(plot.cx, plot.cz, CLEAR.human, null)],
  ['derby stand', () => outdoor(stands[0].x, stands[0].z, CLEAR.human, null)],
  ['collider', () => outdoor(board.position.x, board.position.z, CLEAR.human, null)],
  ['customer side', () => outdoor(board.position.x + Math.sin(board.rotation.y) * 1.7, board.position.z + Math.cos(board.rotation.y) * 1.7, CLEAR.human, null)],
  ['parked', () => outdoor(parked[0].x, parked[0].z, CLEAR.human, null)],
  ['shop', () => outdoor(SHOPS[0].at[0] + 1, SHOPS[0].at[1], CLEAR.human, null)],
  ['Enter reach', () => outdoor(d1.x + d1.nx * 4, d1.z + d1.nz * 4, CLEAR.mascot, null)],
  ['no open ground to talk from', () => outdoor(fsc[0] + fsc[2] * 1.6, fsc[1] + fsc[3] * 1.6, 0.5, Math.atan2(-fsc[2], -fsc[3]))],
  ['spot nest-door', () => outdoor(SPOTS['nest-door'].x + 0.5, SPOTS['nest-door'].z, CLEAR.mascot, null)],
  ['outside the Nest', () => realm('nest', -376, RY, -625, CLEAR.mascot, null)],
  ['is no level', () => realm('nest', SPOTS['nest-in'].x, RY + 3, SPOTS['nest-in'].z, CLEAR.mascot, null)],
  ['no floor', () => realm('nest', ...(([px, pz]) => [px, RY, pz])(nestRoom.at((hole.rect[0] + hole.rect[1]) / 2, (hole.rect[2] + hole.rect[3]) / 2)), CLEAR.mascot, null)],
  ['exit mat', () => realm('nest', d1.x - d1.nx * 1.2, RY, d1.z - d1.nz * 1.2, CLEAR.mascot, null)],
  ['Leave reach', () => realm('nest', d1.x - d1.nx * 3, RY, d1.z - d1.nz * 3, CLEAR.mascot, null)],
  ['seat', () => realm('nest', seat.x, RY, seat.z, CLEAR.mascot, null)],
  ['lift', () => realm('nest', ...(([px, pz]) => [px, RY, pz])(at(lift, 0, LIFT_REACH)), CLEAR.mascot, null)],
  ['not ahead of the landing', () => realm('nest', d1.x + d1.nz * 20 - d1.nx * 2, RY, d1.z - d1.nx * 20 - d1.nz * 2, CLEAR.mascot, null)],
  ['spot nest-in', () => realm('nest', SPOTS['nest-in'].x + 0.5, RY, SPOTS['nest-in'].z, CLEAR.mascot, null)],
  ['off the roof', () => roof(-339, 140.2, -1010, 22, 0)],
];
let missed = 0;
for (const [rule, fn] of NEG) {
  const w = fn();
  if (!w.some((m) => m.includes(rule))) {
    missed++;
    console.log('FAIL negative test: a point that breaks "' + rule + '" passed' + (w.length ? ' (refused only for: ' + w.join('; ') + ')' : ''));
  }
}
console.log((NEG.length - missed) + '/' + NEG.length + ' negative tests refused for their rule');
if (bad || missed) process.exitCode = 1;
