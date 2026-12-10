// Checks the charter boats (src/world/charterdata.js, drawn and walked on through src/world/charters.js) against the
// sea and themselves: every deck point over a full swing is open sea, deep, at least the Deep-Sea Rod's line from the
// coast, clear of the floatplane lane and inside the map; each anchorage fishes its own coast zone; the swing is slow
// enough to fish from; the pose is a pure function of time; and the deck holds walkers in, lets them through the
// transom gate, pushes swimmers and small boats out, and is low enough at the swim platform for a swimmer to climb;
// a walker on the normal gait who taps jump at a side rail goes over it (AGA-547) and one who jumps on the spot stays
// aboard; and a jump at the helm lets go of it.
// Run: node tools/charter-check.mjs
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const A = await import('../src/world/aircraftdata.js');
const { SAFE, within } = await import('../src/world/bounddata.js');
const O = await import('../src/activities/fishing/offshore.js');
const { ROD } = await import('../src/activities/fishing/roddata.js');
const D = await import('../src/world/charterdata.js');
const THREE = await import('three');
const { Charters } = await import('../src/world/charters.js');
const { SWIM, Traverse } = await import('../src/player/traverse.js');
const { Aboard } = await import('../src/player/aboard.js');
const { Helm } = await import('../src/player/helm.js');
const { STEP, Physics } = await import('../src/world/physics.js');

const fails = [];
const fail = (msg) => fails.push(msg);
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
      if (!within(SAFE, x, z, -60)) fail(An.id + ': deck point ' + x.toFixed(0) + ', ' + z.toFixed(0) + ' within 60 m of the edge of the play area');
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
const P0 = ch.poses[0], P = P0, W = (lx, ly, lz) => { const [x, y, z] = ch.world(0, lx, ly, lz); return new THREE.Vector3(x, y, z); };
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

// A walker on the normal gait (as on a charter away from her anchorage) stepped as main.js steps one: the jump key
// tapped (held 0.05 s) at the starboard rail while walking at it goes over and into the sea; jumping on the spot there
// lands back on the deck.
{
  const physics = new Physics({ buildings: [] });
  physics.extra.push(ch);
  const jumpAt = (walk) => {
    const P = { pos: W(D.halfWidth(-3) - C.inset - 0.36, C.deck, -3), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, swimming: false, climbing: false, riding: false, driving: null };
    const aboard = new Aboard({ charters: ch, player: P });
    const trav = Object.assign(Object.create(Traverse.prototype), { ctx: { settings: { fun: false }, keys: new Set(), state: () => 'play', outfit: () => null, statFree: () => true, deck: () => true }, P, jumps: 1, hang: 0, kickT: 9, dblT: 9, wallAt: 9, wallN: { x: 0, z: 0 }, stun: 0, crouched: false, run: null, rope: null, slide: null, mantle: null, lip: null, regrab: 0, runAgain: 0 });
    trav.tumble = { kick() {} };
    aboard.update();
    const dt = 1 / 60, sx = Math.cos(P0.a), sz = -Math.sin(P0.a), v = walk ? trav.gait.walk : 0;
    for (let k = 0; k < 90; k++) {
      const prevY = P.pos.y;
      if (P.grounded) trav.groundStep(dt, sx * v, sz * v, 14, trav.gait.walk, false);
      else trav.steer(dt, sx * v, sz * v, walk);
      trav.move(dt, k === 0, k < 3, true, walk ? 1 : 0, 0);
      P.pos.addScaledVector(P.vel, dt);
      physics.resolve(P.pos, 0.36, 1.7);
      const g = physics.groundAt(P.pos.x, P.pos.z, Math.max(P.pos.y, prevY), -100);
      if (P.pos.y <= g && P.vel.y <= 0) {
        P.pos.y = g;
        P.vel.y = 0;
        P.grounded = true;
      } else P.grounded = false;
      aboard.update();
      if (P.pos.y < T.WATER_LEVEL) return 'off';
    }
    return aboard.on ? 'aboard' : 'off';
  };
  if (jumpAt(true) !== 'off') fail('a walker on the normal gait who taps jump at the rail lands back on the deck (AGA-547)');
  if (jumpAt(false) !== 'aboard') fail('a walker who jumps on the spot at the rail goes over it');
}
{
  const sent = [], P = { pos: W(0, C.deck, -3), vel: new THREE.Vector3() };
  const helm = new Helm({ charters: ch, aboard: { on: null }, player: P, avatar: { queue() {}, root: new THREE.Object3D() }, net: { tid: 0, send: (...a) => sent.push(a) }, clock: () => 1234500 });
  helm.take(null, 0, 1234500);
  if (helm.hold(0, 0, false) !== true || helm.on !== 0) fail('the helm does not hold its holder');
  if (helm.hold(0, 0, true) !== false || helm.on !== null) fail('a jump at the helm does not let go of it');
  ch.local = null;
  ch.recs.fill(null);
}

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log('charter-check: ' + D.ANCHORAGES.length + ' anchorages, deck walls and floors: OK');
