// Checks the charter boats (src/world/charterdata.js, drawn and walked on through src/world/charters.js) against the
// sea and themselves: every deck point over a full swing is open sea, deep, at least the Deep-Sea Rod's line from the
// coast, clear of the floatplane lane and inside the map; each anchorage fishes its own coast zone; the swing is slow
// enough to fish from; the pose is a pure function of time; and the deck holds walkers in, lets them through the
// transom gate, pushes swimmers and small boats out, and is low enough at the swim platform for a swimmer to climb.
// Run: node tools/charter-check.mjs
import './browserish.mjs';
import fs from 'node:fs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const A = await import('../src/world/aircraftdata.js');
const O = await import('../src/activities/fishing/offshore.js');
const { ROD } = await import('../src/activities/fishing/roddata.js');
const D = await import('../src/world/charterdata.js');
const THREE = await import('three');
const { Charters } = await import('../src/world/charters.js');
const { SWIM } = await import('../src/player/traverse.js');
const { STEP } = await import('../src/world/physics.js');

const fails = [];
const fail = (msg) => fails.push(msg);
const bounds = JSON.parse(fs.readFileSync('data/campus.json', 'utf8')).bounds;
const C = D.CHARTER, OFF = Math.max(ROD.deep.deep.off, O.DEEP_SEA.off);

const pts = [];
for (let lz = -C.L / 2; lz <= C.L / 2; lz += 1) for (const s of [-1, 0, 1]) pts.push([s * D.halfWidth(lz), lz]);
for (const s of [-1, 1]) pts.push([s * C.swim[1], C.swim[0]]);

D.ANCHORAGES.forEach((An, i) => {
  let near = Infinity, shallow = Infinity, fast = 0;
  const prev = D.charterPose(i, 0);
  for (let t = 0; t <= D.SWING.period; t += 0.5) {
    const p = D.charterPose(i, t);
    fast = Math.max(fast, Math.hypot(p.x - prev.x, p.z - prev.z) / 0.5 + Math.abs(p.a - prev.a) / 0.5 * (C.L / 2));
    Object.assign(prev, p);
    for (const [lx, lz] of pts) {
      const [x, z] = D.toWorld(p, lx, lz);
      if (x < bounds[0] + 60 || x > bounds[2] - 60 || z < bounds[1] + 60 || z > bounds[3] - 60) fail(An.id + ': deck point ' + x.toFixed(0) + ', ' + z.toFixed(0) + ' within 60 m of the map edge');
      if (!O.seaAt(x, z)) fail(An.id + ': deck point ' + x.toFixed(0) + ', ' + z.toFixed(0) + ' is off the sea mask');
      if (A.inLane(x, z, 60)) fail(An.id + ': swings into the floatplane lane');
      near = Math.min(near, O.coastDist(x, z, OFF + 50));
      shallow = Math.min(shallow, T.WATER_LEVEL - T.heightAt(x, z));
    }
  }
  if (near < OFF + 5) fail(An.id + ': a deck point comes within ' + near.toFixed(0) + ' m of the coast (the deep sea and the Deep-Sea Rod need ' + OFF + ' m, +5 m margin)');
  if (shallow < 3) fail(An.id + ': only ' + shallow.toFixed(1) + ' m of water under the hull');
  if (fast > O.BOAT_FISH.drift) fail(An.id + ': the swing moves the deck ' + fast.toFixed(2) + ' m/s, faster than a boat may fish (' + O.BOAT_FISH.drift + ')');
  if (O.offshoreZone(An.x, An.z) !== An.id) fail(An.id + ': fishes the ' + O.offshoreZone(An.x, An.z) + ' zone, not its own');
  const p = D.charterPose(i, 1234.5), q = D.charterPose(i, 1234.5);
  if (JSON.stringify(p) !== JSON.stringify(q)) fail(An.id + ': pose is not a pure function of time');
  const [x, z] = D.toWorld(p, 0.7, -3), [lx, lz] = D.toLocal(p, x, z);
  if (Math.hypot(lx - 0.7, lz + 3) > 1e-6) fail(An.id + ': toLocal does not undo toWorld');
  if (D.charterAt(x, z, 1234.5) !== i) fail(An.id + ': charterAt misses its own deck');
  const [ox, oz] = D.toWorld(p, C.W, 0);
  if (D.charterAt(ox, oz, 1234.5) !== -1) fail(An.id + ': charterAt counts open water beside the hull');
});
for (let i = 0; i < D.ANCHORAGES.length; i++) for (let j = i + 1; j < D.ANCHORAGES.length; j++) {
  if (Math.hypot(D.ANCHORAGES[i].x - D.ANCHORAGES[j].x, D.ANCHORAGES[i].z - D.ANCHORAGES[j].z) < 200) fail(D.ANCHORAGES[i].id + ' and ' + D.ANCHORAGES[j].id + ' anchor within 200 m');
}

// The deck as the walk physics meets it, on charter 0 at a fixed time.
const ch = new Charters({ scene: new THREE.Scene() });
ch.update(1234500, { x: 0, z: 0 });
const P = ch.poses[0], W = (lx, ly, lz) => { const [x, y, z] = ch.world(0, lx, ly, lz); return new THREE.Vector3(x, y, z); };
const local = (v) => D.toLocal(P, v.x, v.z);
const floor = (lx, lz) => { const v = W(lx, 5, lz); return ch.groundAt(v.x, v.z, v.y, -100) - W(lx, 0, lz).y; };
if (Math.abs(floor(0, -4) - C.deck) > 0.02) fail('deck floor at the cockpit is ' + floor(0, -4).toFixed(2) + ' m above the waterline, not ' + C.deck);
if (Math.abs(floor(0, C.swim[0] + 0.2) - C.swim[2]) > 0.02) fail('swim platform floor is ' + floor(0, C.swim[0] + 0.2).toFixed(2));
if (C.step[1] - C.swim[2] > STEP || C.deck - C.step[1] > STEP) fail('platform, step and deck rise more than a step (' + STEP + ' m) apart');
if (C.swim[2] - (SWIM.y - T.WATER_LEVEL) > SWIM.reach - 0.3) fail('the swim platform is out of a swimmer\'s reach (SWIM.reach)');
for (const key of ['groundAt', 'resolve', 'blocked']) if (typeof ch[key] !== 'function') fail('Charters is missing physics.extra ' + key + '()');
{
  const v = W(0, C.deck - 0.5, -3), u = W(0, C.deck + 0.5, -3), c = W(0, C.deck + 1, (C.cabin[0] + C.cabin[1]) / 2);
  if (!ch.blocked(v.x, v.y, v.z) || ch.blocked(u.x, u.y, u.z) || !ch.blocked(c.x, c.y, c.z)) fail('blocked() should be solid below the deck and in the cabin, and clear above the cockpit');
}
const walk = (from, to, r = 0.36) => {
  const v = W(...from), a = W(...from), b = W(...to), n = 60;
  for (let k = 1; k <= n; k++) {
    v.x += (b.x - a.x) / n;
    v.z += (b.z - a.z) / n;
    ch.resolve(v, r, 1.7);
  }
  return local(v);
};
const [rx] = walk([0, C.deck, -3], [4, C.deck, -3]);
if (rx > D.halfWidth(-3) - C.inset) fail('a walker crossed the starboard rail (lx ' + rx.toFixed(2) + ')');
const [, gz] = walk([0, C.deck, -5], [0, C.deck, -C.L / 2 - 0.4]);
if (gz > -C.L / 2) fail('the transom gate held a walker in (lz ' + gz.toFixed(2) + ')');
const [, tz] = walk([1.4, C.deck, -5], [1.4, C.deck, -C.L / 2 - 0.4]);
if (tz < -C.L / 2) fail('a walker passed through the transom beside the gate (lz ' + tz.toFixed(2) + ')');
const [, cz] = walk([0, C.deck, -3], [0, C.deck, 1]);
if (cz > C.cabin[0]) fail('a walker walked into the cabin (lz ' + cz.toFixed(2) + ')');
const [bx, bz] = walk([1.65, C.deck, -1], [1.65, C.deck, 2.5]);
if (bz < 2.4) fail('the side deck past the cabin is blocked (stopped at lz ' + bz.toFixed(2) + ', lx ' + bx.toFixed(2) + ')');
const swim = walk([4, SWIM.y - T.WATER_LEVEL, 0], [0, SWIM.y - T.WATER_LEVEL, 0]);
if (Math.abs(swim[0]) < D.halfWidth(0)) fail('a swimmer swam into the hull (lx ' + swim[0].toFixed(2) + ')');
const boat = walk([0, 0.2, C.L], [0, 0.2, 0], 0.8);
if (boat[1] < C.L / 2) fail('a small boat drove into the bow (lz ' + boat[1].toFixed(2) + ')');

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log('charter-check: ' + D.ANCHORAGES.length + ' anchorages, deck walls and floors: OK');
