// Checks the ships offshore (src/world/shipdata.js, drawn and walked on through src/world/ships.js) against the sea,
// the coast and each other: every hull and ladder point over a freighter's whole swing and a tug's whole lane keeps
// CLEAR m from the coast (measured from the hull, not the ship's middle), deep water under it, inside the map and out
// of the floatplane lane; a freighter rides on the fishing sea mask, still enough to fish from; the ships keep clear
// of each other and of the charters; every pose is a pure function of time; and the decks hold walkers in, let them
// down the accommodation ladder to its landing and back up, keep them out of the deckhouses and cargo, drop one who
// jumped the bulwark clear of the hull, push swimmers and small boats away, leave the landing and a barge within a
// swimmer's reach, carry a walker with a barge under way, and keep the seascape's local boats clear of them.
// Run: node tools/ships-check.mjs
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const A = await import('../src/world/aircraftdata.js');
const { SAFE, within } = await import('../src/world/bounddata.js');
const O = await import('../src/activities/fishing/offshore.js');
const C = await import('../src/world/charterdata.js');
const D = await import('../src/world/shipdata.js');
const THREE = await import('three');
const { Ships } = await import('../src/world/ships.js');
const { Seascape } = await import('../src/world/seascape.js');
const { SWIM } = await import('../src/player/traverse.js');
const { Aboard } = await import('../src/player/aboard.js');
const { STEP, Physics } = await import('../src/world/physics.js');
const { Fishing } = await import('../src/activities/fishing/fishing.js');

const fails = [];
const fail = (msg) => fails.push(msg);

/** Hull-edge and ladder points of kind K in hull-local metres. */
function edges(K) {
  const out = [];
  for (const s of K.sections) {
    for (let lz = s.z - s.L / 2; lz <= s.z + s.L / 2 + 1e-6; lz += Math.min(8, s.L / 6)) for (const k of [-1, 1]) out.push([k * D.halfWidth(s, lz), lz]);
    out.push([0, s.z + s.L / 2]);
  }
  if (K.way) for (const lz of [K.way.top - 1.6, K.way.foot, K.way.foot + K.way.pad]) out.push([K.way.s * D.wayAt(K, lz).x1, lz]);
  return out;
}

const reach = D.SHIPS.map((S) => {
  const [lo, hi] = D.extent(D.KINDS[S.kind]);
  return Math.max(-lo, hi);
});
const anchored = D.SHIPS.map((S, i) => i).filter((i) => D.SHIPS[i].lane == null);
const laned = D.SHIPS.map((S, i) => i).filter((i) => D.SHIPS[i].lane != null);
const lap = D.PATH.total / D.LANE.speed;

D.SHIPS.forEach((S, i) => {
  const K = D.KINDS[S.kind], pts = edges(K), lane = S.lane != null, min = lane ? D.CLEAR.lane : D.CLEAR.anchor;
  if (!K) return fail(S.id + ': unknown kind ' + S.kind);
  let near = Infinity, shallow = Infinity, at = null, fast = 0, off = 0, edge = 0, plane = 0, charter = Infinity;
  const span = lane ? lap : D.RIDE.period, dt = lane ? 10 : 20;
  for (let t = 0; t <= span; t += dt) {
    const p = D.shipPose(i, t);
    if (!lane) {
      const q = D.shipPose(i, t + 1);
      for (const [lx, lz] of pts) {
        const [x0, z0] = C.toWorld(p, lx, lz), [x1, z1] = C.toWorld(q, lx, lz);
        fast = Math.max(fast, Math.hypot(x1 - x0, z1 - z0));
      }
    }
    for (const [lx, lz] of pts) {
      const [x, z] = C.toWorld(p, lx, lz), d = O.coastDist(x, z, min + 1);
      if (d < near) {
        near = d;
        at = [x, z];
      }
      shallow = Math.min(shallow, T.WATER_LEVEL - T.heightAt(x, z));
      if (!within(SAFE, x, z, -60)) edge++;
      if (!lane && !O.seaAt(x, z)) off++;
      if (A.inLane(x, z, 60)) plane++;
      for (const An of C.ANCHORAGES) charter = Math.min(charter, Math.hypot(x - An.x, z - An.z));
    }
  }
  if (near < min) fail(S.id + ': a hull point comes within ' + near.toFixed(0) + ' m of the coast at ' + at.map((v) => v.toFixed(0)).join(', ') + ' (CLEAR.' + (lane ? 'lane' : 'anchor') + ' ' + min + ' m)');
  if (shallow < 5) fail(S.id + ': only ' + shallow.toFixed(1) + ' m of water under the hull');
  if (edge) fail(S.id + ': ' + edge + ' hull points within 60 m of the edge of the play area');
  if (off) fail(S.id + ': ' + off + ' deck points off the fishing sea mask');
  if (plane) fail(S.id + ': crosses the floatplane lane');
  if (charter < 250) fail(S.id + ': comes within ' + charter.toFixed(0) + ' m of a charter\'s anchorage');
  if (fast > O.BOAT_FISH.drift) fail(S.id + ': the swing moves the deck ' + fast.toFixed(2) + ' m/s, faster than a boat may fish (' + O.BOAT_FISH.drift + ')');
  if (JSON.stringify(D.shipPose(i, 98765.4)) !== JSON.stringify(D.shipPose(i, 98765.4))) fail(S.id + ': pose is not a pure function of time');
  const p = D.shipPose(i, 4321), [x, z] = C.toWorld(p, 1, K.sections[0].z), [lx, lz] = C.toLocal(p, x, z);
  if (Math.hypot(lx - 1, lz - K.sections[0].z) > 1e-6) fail(S.id + ': toLocal does not undo toWorld');
  if (D.shipAt(x, z, 4321) !== i) fail(S.id + ': shipAt misses its own deck');
  const [ox, oz] = C.toWorld(p, -(K.sections[0].W + 6), K.sections[0].z);
  if (D.shipAt(ox, oz, 4321) !== -1) fail(S.id + ': shipAt counts open water beside the hull');
});

// The ships keep apart: no two hulls within SEP m at any moment of a tug's lap (the tugs pass on the lane's two legs).
const SEP = 60;
for (let t = 0; t <= lap; t += 5) {
  const poses = D.SHIPS.map((S, i) => D.shipPose(i, t));
  for (let i = 0; i < poses.length; i++) for (let j = i + 1; j < poses.length; j++) {
    const gap = Math.hypot(poses[i].x - poses[j].x, poses[i].z - poses[j].z) - reach[i] - reach[j];
    if (gap < SEP) {
      fail(D.SHIPS[i].id + ' and ' + D.SHIPS[j].id + ' come within ' + Math.max(0, gap).toFixed(0) + ' m of each other at t ' + t + ' s');
      t = Infinity;
      break;
    }
  }
}

// The decks as the walk physics meets them, at a fixed time.
const ms = 4321000, ships = new Ships({ scene: new THREE.Scene() });
ships.update(ms, { x: 0, z: 0 });
const physics = new Physics({ buildings: [] });
physics.extra.push(ships);
for (const key of ['groundAt', 'resolve', 'blocked']) if (typeof ships[key] !== 'function') fail('Ships is missing physics.extra ' + key + '()');
const W = (i, lx, ly, lz) => {
  const [x, y, z] = ships.world(i, lx, ly, lz);
  return new THREE.Vector3(x, y, z);
};
const local = (i, v) => {
  const [lx, lz] = C.toLocal(ships.poses[i], v.x, v.z);
  return [lx, v.y - C.heightOn(ships.poses[i], lx, 0, lz, T.WATER_LEVEL), lz];
};
/** Walks a body of radius r from hull-local `from` toward `to` in n steps, standing on whatever floor it meets. */
const walk = (i, from, to, { r = 0.36, n = 240, h = 1.7, floor = true } = {}) => {
  const v = W(i, ...from), a = W(i, ...from), b = W(i, ...to);
  for (let k = 1; k <= n; k++) {
    v.x += (b.x - a.x) / n;
    v.z += (b.z - a.z) / n;
    if (floor) v.y = Math.max(physics.groundAt(v.x, v.z, v.y, -100), T.WATER_LEVEL - 1.1);
    physics.resolve(v, r, h);
    if (floor) v.y = Math.max(physics.groundAt(v.x, v.z, v.y, -100), T.WATER_LEVEL - 1.1);
  }
  return local(i, v);
};
for (const i of anchored) {
  const S = D.SHIPS[i], K = D.KINDS[S.kind], sec = K.sections[0], Wy = K.way, s = Wy.s, hw = D.halfWidth(sec, 0), id = S.id;
  const lift = (lx, lz) => {
    const v = W(i, lx, 40, lz);
    return ships.groundAt(v.x, v.z, v.y, -100) - W(i, lx, 0, lz).y;
  };
  if (Math.abs(lift(-hw + 1, -10) - sec.deck) > 0.05) fail(id + ': the side deck is ' + lift(-hw + 1, -10).toFixed(2) + ' m above the waterline, not ' + sec.deck);
  const [rx] = walk(i, [-hw + 1, sec.deck, -10], [-hw - 4, sec.deck, -10]);
  if (rx < -(hw - K.inset)) fail(id + ': a walker crossed the bulwark (lx ' + rx.toFixed(2) + ')');
  const house = ships.solids[i][0], [, , hz] = walk(i, [-hw + 1.2, sec.deck, house.z + house.hz + 3], [-hw + 1.2, sec.deck, house.z]);
  if (hz < house.z + house.hz) {
    const [hx2, , hz2] = walk(i, [0, sec.deck, house.z + house.hz + 3], [0, sec.deck, house.z]);
    if (hz2 < house.z + house.hz) fail(id + ': a walker walked into the deckhouse (lz ' + hz2.toFixed(2) + ', lx ' + hx2.toFixed(2) + ')');
  }
  const gz = Wy.top - 0.8, top = D.wayAt(K, gz), foot = D.wayAt(K, Wy.foot + 1);
  const inside = s * (hw - K.inset - 0.5);
  const out = walk(i, [inside, sec.deck, gz], [s * (top.x1 - 0.2), sec.deck, gz]);
  if (out[0] * s < hw) fail(id + ': the bulwark gap at the ladder\'s head held a walker in (lx ' + out[0].toFixed(2) + ')');
  const mid = s * (top.x0 + top.x1) / 2, down = walk(i, [mid, sec.deck, gz], [mid, Wy.h, Wy.foot + 1], { n: 600 });
  if (Math.abs(down[1] - Wy.h) > 0.15 || Math.abs(down[2] - (Wy.foot + 1)) > 0.3) fail(id + ': walking down the ladder ended at ly ' + down[1].toFixed(2) + ', lz ' + down[2].toFixed(2) + ', not on its landing');
  const up = walk(i, [mid, Wy.h, Wy.foot + 1], [mid, sec.deck, gz], { n: 600 });
  if (Math.abs(up[1] - sec.deck) > 0.15 || Math.abs(up[2] - gz) > 0.3) fail(id + ': walking up the ladder from its landing ended at ly ' + up[1].toFixed(2) + ', lz ' + up[2].toFixed(2) + ', not on deck');
  const [ox] = walk(i, [mid, (sec.deck + Wy.h) / 2, (Wy.foot + Wy.top) / 2], [s * (top.x1 + 3), (sec.deck + Wy.h) / 2, (Wy.foot + Wy.top) / 2], { floor: false });
  if (ox * s > top.x1) fail(id + ': a walker stepped off the ladder through its rail (lx ' + ox.toFixed(2) + ')');
  if (Wy.h - (SWIM.y - T.WATER_LEVEL) > SWIM.reach - 0.3) fail(id + ': the ladder\'s landing is out of a swimmer\'s reach (SWIM.reach)');
  if (sec.deck - (SWIM.y - T.WATER_LEVEL) < SWIM.reach) fail(id + ': a swimmer can climb straight onto the deck; the ladder is for nothing');
  const swim = walk(i, [-hw - 4, SWIM.y - T.WATER_LEVEL, 0], [0, SWIM.y - T.WATER_LEVEL, 0], { floor: false });
  if (Math.abs(swim[0]) < hw) fail(id + ': a swimmer swam into the hull (lx ' + swim[0].toFixed(2) + ')');
  const boat = walk(i, [0, 0.2, sec.L], [0, 0.2, 0], { r: 0.8, h: 1.2, floor: false });
  if (boat[2] < sec.L / 2) fail(id + ': a small boat drove into the bow (lz ' + boat[2].toFixed(2) + ')');
  const under = walk(i, [s * (foot.x1 + 3), SWIM.y - T.WATER_LEVEL, Wy.foot + 1], [s * (foot.x0 + 0.5), SWIM.y - T.WATER_LEVEL, Wy.foot + 1], { floor: false });
  if (under[0] * s < foot.x1) fail(id + ': a swimmer swam under the ladder\'s landing (lx ' + under[0].toFixed(2) + ')');
  const jumped = W(i, -(hw - K.inset + 0.1), sec.deck + 0.2, -10);
  physics.resolve(jumped, 0.36, 1.7);
  if (Math.abs(local(i, jumped)[0]) <= hw) fail(id + ': a walker who jumped the bulwark was put back on deck');
  if (!ships.blocked(...W(i, 0, sec.deck - 1, 0).toArray()) || ships.blocked(...W(i, -hw + 1, sec.deck + 0.5, 20).toArray())) fail(id + ': blocked() should be solid below the deck and clear above the side deck');
}
for (const i of laned) {
  const K = D.KINDS[D.SHIPS[i].kind], barge = K.sections[1];
  if (barge.deck - (SWIM.y - T.WATER_LEVEL) > SWIM.reach - 0.3) fail(D.SHIPS[i].id + ': the barge is out of a swimmer\'s reach (SWIM.reach)');
}

// A walker on a barge under way rides with her: after 10 s of the lane they stand where they stood on her deck.
{
  const i = laned[0], K = D.KINDS[D.SHIPS[i].kind], barge = K.sections[1], P = { pos: W(i, 1, D.deckAt(barge, barge.z + 2), barge.z + 2), vel: new THREE.Vector3(), heading: 0, driving: null, swimming: false, riding: false };
  const aboard = new Aboard({ charters: { at: () => null, poses: [] }, ships, player: P });
  aboard.update();
  if (aboard.on?.mark !== D.SHIP || aboard.on.i !== i) fail('Aboard does not find a walker on a barge\'s deck');
  if (!aboard.away()) fail('a barge under way does not hold its walkers to the normal gait');
  const start = P.pos.clone();
  for (let k = 1; k <= 600; k++) {
    ships.update(ms + k * (1000 / 60), { x: 0, z: 0 });
    aboard.carry();
    aboard.update();
  }
  const [lx, , lz] = local(i, P.pos);
  if (P.pos.distanceTo(start) < 10 || Math.hypot(lx - 1, lz - (barge.z + 2)) > 0.05) fail('a walker on a barge under way was not carried with her (moved ' + P.pos.distanceTo(start).toFixed(1) + ' m, now at ' + lx.toFixed(2) + ', ' + lz.toFixed(2) + ')');
  if (P.deck?.[1] !== D.SHIP || P.deck[0] !== i) fail('a walker on a barge does not send a ship-deck movement state');
  ships.update(ms, { x: 0, z: 0 });
}

// A cast from a deck or the ladder: thrown outward it lands in open water; across the deck, onto cargo, back at the
// hull from the landing or just short of her side it rests on the ship out of the water (fishing.js rest, Ships.topAt),
// never in the sea beneath her.
{
  const fish = Object.assign(Object.create(Fishing.prototype), { ctx: { hull: (x, z) => ships.topAt(x, z) }, zone: { id: 'x', fresh: false } });
  const i = anchored[0], K = D.KINDS[D.SHIPS[i].kind], sec = K.sections[0], hw = D.halfWidth(sec, 0), Wy = K.way, s = Wy.s, p = ships.poses[i];
  const cast = (from, dir, d) => {
    const [fx, fz] = C.toWorld(p, from[0], from[1]), [tx, tz] = C.toWorld(p, from[0] + dir[0] * d, from[1] + dir[1] * d);
    const r = fish.rest(tx, tz);
    return { wet: r.wet, y: r.y - T.WATER_LEVEL, under: tx === fx && tz === fz };
  };
  const foot = D.wayAt(K, Wy.foot + 1), mid = s * (foot.x0 + foot.x1) / 2, bow = D.extent(K)[1];
  const CASES = [
    ['outward from the side deck', [-(hw - 1), -10], [-1, 0], 20, true],
    ['outward and aft from the deck at the stern corner', [-(hw - 1), -sec.L / 2 + 3], [-0.7, -0.7], 25, true],
    ['outward and forward from the bow', [0, bow - 8], [0.3, 0.95], 22, true],
    ['outward from the ladder\'s landing', [mid, Wy.foot + 1], [s, 0], 15, true],
    ['across the deck', [-(hw - 1), 30], [1, 0], 20, false],
    ['back at the hull from the ladder\'s landing', [mid, Wy.foot + 1], [-s, 0], 12, false],
    ['to just short of her side', [-(hw - 1), -10], [-1, 0], 1.5, false],
    ['onto the cargo', [-(hw - 1), 6], [1, 0], 6, false],
  ];
  for (const [name, from, dir, d, wet] of CASES) {
    const r = cast(from, dir, d);
    if (r.wet !== wet) fail('a cast ' + name + (wet ? ' does not land in open water' : ' counts as in the water'));
    if (!wet && r.y < -0.01) fail('a cast ' + name + ' rests ' + r.y.toFixed(2) + ' m below the waterline, beneath the ship');
  }
  const deckRest = cast([-(hw - 1), 30], [1, 0], 20).y;
  if (Math.abs(deckRest - sec.deck - 0.05) > 0.1) fail('a cast across the deck rests at ' + deckRest.toFixed(2) + ' m, not on the deck (' + sec.deck + ')');
}

// The seascape's local boats keep clear of the ships.
{
  const sea = new Seascape({ scene: new THREE.Scene(), sound: { live: () => false }, ships });
  const i = anchored[0], v = W(i, 0, 0, 0);
  if (sea.roomAt(v.x, v.z, 9) >= 0) fail('the seascape would sail a boat through a ship');
}

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log('ships-check: ' + anchored.length + ' freighters, ' + laned.length + ' tugs, clearance, decks and ladder: OK');
