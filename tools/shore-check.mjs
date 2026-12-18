// Checks the shore's static floats and narrow strips against what is drawn: the Fraser log booms, pile dolphins, old
// pilings and boat launch and the North Arm jetty (src/world/southshore.js), and the boat launch piers
// (src/world/vehicles.js piers). Every drawn vertex of a boom, pier deck or pile sits inside its collider and the
// collider reaches no further than the drawing; a walker stands on the drawn top; a swimmer coming in from the water is
// held at the drawn edge or wades up onto it; a rowboat and a motorboat (the real Driving.props, at the top of the hull's
// heave) stop at it; a diver passes under the booms in the water beneath them and not under the jetty, piles or piers,
// which stand on the sea floor.
// Run: node tools/shore-check.mjs
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const THREE = await import('three');
const { colliders } = await import('../src/world/colliders.js');
const { Physics } = await import('../src/world/physics.js');
const { SWIM, STAND_H } = await import('../src/player/traverse.js');
const { addSouthShore } = await import('../src/world/southshore.js');
const { piers, TYPES } = await import('../src/world/vehicles.js');
const { PARKING } = await import('../src/world/parkingdata.js');
const { Driving } = await import('../src/player/driving.js');

const WL = T.WATER_LEVEL, R = 0.36, fails = [];
const fail = (msg) => fails.push(msg);
const f2 = (v) => v.toFixed(2);

const shapes = [], add = colliders.add.bind(colliders);
colliders.add = (s, g) => (shapes.push(s), add(s, g));
const group = new THREE.Group();
addSouthShore(group, []);
const pier = piers(PARKING.ubc.pier);
for (const [x, z, ux, uz, hx, hz, y0, y1] of pier.shapes) colliders.obb(x, z, ux, uz, hx, hz, y0, y1);
for (const [x, z, y0, y1] of pier.posts) colliders.cyl(x, z, 0.13, y0, y1);
colliders.add = add;
const physics = new Physics({ buildings: [] });

const verts = [];
for (const m of group.children) {
  const p = m.geometry?.attributes.position;
  if (p) for (let i = 0; i < p.count; i++) verts.push([p.getX(i), p.getY(i), p.getZ(i)]);
}
const pierVerts = [];
for (const [geo, mat] of pier.parts) {
  if (geo.type === 'CylinderGeometry') continue;
  const p = geo.clone().applyMatrix4(mat).attributes.position;
  for (let i = 0; i < p.count; i++) pierVerts.push([p.getX(i), p.getY(i), p.getZ(i)]);
}
const local = (s, x, z) => [(x - s.x) * s.ux + (z - s.z) * s.uz, (z - s.z) * s.ux - (x - s.x) * s.uz];
const world = (s, lx, lz) => [s.x + s.ux * lx - s.uz * lz, s.z + s.uz * lx + s.ux * lz];

// A box's drawing (vertices within pad of its footprint) against it: extents along both axes and in height.
function fits(name, s, list, { pad = 1, out = 0.12, slack = 0.25, top = [0, 0.2], bottom = 0.06 } = {}) {
  let ex = 0, ez = 0, lo = Infinity, hi = -Infinity;
  for (const [x, y, z] of list) {
    const [lx, lz] = local(s, x, z);
    if (Math.abs(lx) > s.hx + pad || Math.abs(lz) > s.hz + pad) continue;
    ex = Math.max(ex, Math.abs(lx)); ez = Math.max(ez, Math.abs(lz)); lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  if (ex > s.hx + out || ez > s.hz + out) fail(name + ': drawn ' + f2(ex) + ' x ' + f2(ez) + ' m reaches past its collider (' + f2(s.hx) + ' x ' + f2(s.hz) + ')');
  if (ex < s.hx - slack || ez < s.hz - slack) fail(name + ': collider ' + f2(s.hx) + ' x ' + f2(s.hz) + ' reaches past what is drawn (' + f2(ex) + ' x ' + f2(ez) + ')');
  if (lo < s.y0 - bottom) fail(name + ': drawn down to ' + f2(lo - WL) + ' m, its collider only from ' + f2(s.y0 - WL));
  if (s.y1 < hi - top[1] || s.y1 > hi - top[0]) fail(name + ': top ' + f2(s.y1 - WL) + ' m against a drawn top of ' + f2(hi - WL));
  return { ex, ez, lo, hi };
}

// A swimmer at the surface swim line from `from` toward `to` (x, z), stepped as main.js steps one: walking where the
// ground is over the swim line, pushed out of solids.
function swim(from, to, n = 400) {
  const p = new THREE.Vector3(from[0], SWIM.y, from[1]);
  let walked = false;
  for (let k = 1; k <= n; k++) {
    const prev = p.y;
    p.x += (to[0] - from[0]) / n;
    p.z += (to[1] - from[1]) / n;
    const g = physics.groundAt(p.x, p.z, prev, T.heightAt(p.x, p.z));
    if (g > SWIM.y) { p.y = g; walked = true; } else p.y = SWIM.y;
    physics.resolve(p, R, STAND_H);
  }
  return { p, walked };
}
// A diver with feet at y along the same path.
function dive(from, to, y, n = 400) {
  const p = new THREE.Vector3(from[0], y, from[1]);
  for (let k = 1; k <= n; k++) {
    p.x += (to[0] - from[0]) / n;
    p.z += (to[1] - from[1]) / n;
    p.y = Math.max(y, T.heightAt(p.x, p.z));
    physics.resolve(p, R, STAND_H);
  }
  return p;
}
// A boat driven from `from` toward `to` through its real collision with props (Driving.props), at the top of its heave.
const ctx = { vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (it, s, o) => o }, physics, water: () => ({ level: WL }), tip() {}, sound: {} };
function sail(kind, from, to, n = 400) {
  const K = TYPES.find((t) => t.kind === kind), d = new Driving(ctx), a = Math.atan2(to[0] - from[0], to[1] - from[1]);
  const it = { T: K, slot: 0, x: from[0], y: WL + Math.max(...K.spec.boat.bob) + 0.01, z: from[1], a, pitch: 0, roll: 0, on: true, driver: null, pax: [], shapes: [] };
  Object.assign(d, { it, S: K.spec, vx: 0, vz: 0, bump() {} });
  for (let k = 1; k <= n; k++) {
    d.vx = Math.sin(a); d.vz = Math.cos(a);
    it.x += (to[0] - from[0]) / n;
    it.z += (to[1] - from[1]) / n;
    d.props(d);
  }
  return { x: it.x + (Math.sin(a) * K.L) / 2, z: it.z + (Math.cos(a) * K.L) / 2 };
}

// Log booms.
const booms = shapes.filter((s) => s.k === 0 && s.hx > 18 && s.y1 < WL + 1);
if (booms.length < 4) fail('expected the Fraser log booms, found ' + booms.length);
for (const [i, s] of booms.entries()) {
  const name = 'log boom ' + i, d = fits(name, s, verts, { pad: 0.9, top: [0.05, 0.2] });
  const ground = physics.groundAt(s.x, s.z, WL + 2, -Infinity);
  if (Math.abs(ground - s.y1) > 0.01) fail(name + ': a walker on it stands at ' + f2(ground - WL));
  const depth = WL - T.heightAt(s.x, s.z), a = world(s, 0, -3), b = world(s, 0, 3);
  const under = dive(a, b, s.y0 - STAND_H - 0.05);
  if (depth > STAND_H + (WL - s.y0) + 0.3 && Math.hypot(under.x - b[0], under.z - b[1]) > 0.05) fail(name + ': a diver under the logs (' + f2(depth) + ' m of water) is held');
  if (physics.ceilingAt(s.x, s.z, s.y0 - 0.5) > d.lo + 0.08) fail(name + ': a diver under it rises past the logs');
  for (const side of [-1, 1]) {
    const o = world(s, 0, side * (s.hz + 6)), c = world(s, 0, 0);
    const sw = swim(o, c), into = s.hz + R - Math.abs(local(s, sw.p.x, sw.p.z)[1]);
    if (sw.walked || into > 0.05) fail(name + ': a swimmer from the side got ' + f2(into) + ' m into it');
    for (const kind of ['rowboat', 'motorboat']) {
      const bt = sail(kind, o, c), reach = d.ez - Math.abs(local(s, bt.x, bt.z)[1]);
      if (reach > 0.15) fail(name + ': a ' + kind + ' drove ' + f2(reach) + ' m into the drawn logs');
    }
  }
}

// Dolphins, old pilings and the launch's mooring piles: every drawn pile vertex inside a cylinder at its height.
const posts = shapes.filter((s) => s.k === 1 && T.heightAt(s.x, s.z) < WL - 0.5);
const near = (x, z, r) => verts.filter(([vx, , vz]) => Math.hypot(vx - x, vz - z) < r);
let piles = 0;
for (const s of posts) {
  const list = near(s.x, s.z, s.r + 0.5), bed = T.heightAt(s.x, s.z);
  if (!list.length) continue;
  if (s.y0 < WL - 0.5) piles++;
  for (const [x, y, z] of list) {
    const held = posts.some((c) => y >= c.y0 - 0.05 && y <= c.y1 + 0.35 && Math.hypot(x - c.x, z - c.z) <= c.r + 0.03);
    if (!held) { fail('pile at ' + f2(s.x) + ', ' + f2(s.z) + ': drawn point ' + f2(x) + ', ' + f2(y - WL) + ', ' + f2(z) + ' outside its collider'); break; }
  }
  if (Math.min(...list.map((v) => v[1])) > bed) fail('pile at ' + f2(s.x) + ', ' + f2(s.z) + ' drawn hanging over the sea floor');
  if (Math.min(...posts.filter((c) => Math.hypot(c.x - s.x, c.z - s.z) < 0.6).map((c) => c.y0)) > bed) fail('pile at ' + f2(s.x) + ', ' + f2(s.z) + ': a diver passes under its collider');
}
if (piles < 12) fail('expected the Fraser dolphins and pilings, found ' + piles);

// The North Arm jetty: crest boxes and a slope on each flank, solid to the sea floor.
const solid = group.children.filter((m) => m.isMesh);
for (const m of solid) m.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
group.updateMatrixWorld(true);
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
const hits = (x, z) => {
  ray.set(new THREE.Vector3(x, WL + 20, z), DOWN);
  return ray.intersectObjects(solid, false).map((h) => h.point.y);
};
const crest = shapes.filter((s) => s.k === 0 && s.hz === 3.4);
if (crest.length < 50) fail('expected the North Arm jetty, found ' + crest.length + ' crest boxes');
let flank = 0, miss = 0, walked = 0, tried = 0;
for (const [i, s] of crest.entries()) {
  if (i % 7) continue;
  for (const side of [-1, 1]) {
    for (let o = 3.6; o <= 8.2; o += 0.8) {
      const [x, z] = world(s, 0, side * o), g = physics.groundAt(x, z, WL + 3, -Infinity);
      flank++;
      if (!hits(x, z).some((y) => Math.abs(y - g) < 0.5)) miss++;
    }
    const [fx, fz] = world(s, 0, side * 9.4);
    if (physics.groundAt(fx, fz, WL + 3, -Infinity) > -Infinity) fail('jetty ' + i + ': a collider top past its toe, over open water');
    const o = world(s, 0, side * 16), c = world(s, 0, 0);
    const sw = swim(o, c);
    tried++;
    if (sw.p.y > WL + 1.3) walked++;
    else fail('jetty ' + i + ': a swimmer from the ' + (side < 0 ? 'left' : 'right') + ' stopped ' + f2(Math.abs(local(s, sw.p.x, sw.p.z)[1])) + ' m out, ' + f2(sw.p.y - WL) + ' m up');
    const dv = dive(o, c, Math.max(T.heightAt(...o), T.heightAt(...c)) + 0.4), at = Math.abs(local(s, dv.x, dv.z)[1]);
    if (at < 8.5) fail('jetty ' + i + ': a diver passed under its flank to ' + f2(at) + ' m from its middle');
    for (const kind of ['rowboat', 'motorboat']) {
      const b = sail(kind, o, c), stop = Math.abs(local(s, b.x, b.z)[1]);
      const rub = hits(b.x, b.z).filter((y) => y < WL + 0.6).reduce((m, y) => Math.max(m, y), -Infinity);
      if (stop < 4.8 || stop > 6.8) fail('jetty ' + i + ': a ' + kind + ' stopped ' + f2(stop) + ' m from its middle (the rubble breaks the surface about 5.2 m out)');
      else if (rub > WL + 0.1) fail('jetty ' + i + ': a ' + kind + "'s bow is in rubble drawn " + f2(rub - WL) + ' m above the water');
    }
  }
}
if (miss > flank * 0.05) fail('jetty: ' + miss + ' of ' + flank + ' flank points stand a walker more than 0.5 m off the drawn rubble');
// The bends: both flanks drawn and solid through the joint (where two crest boxes' axes meet), on the outside too.
let bends = 0;
for (let i = 1; i < crest.length; i++) {
  const A = crest[i - 1], B = crest[i], cr = A.ux * B.uz - A.uz * B.ux;
  if (Math.abs(cr) < 0.035) continue;
  const t = ((B.x - A.x) * B.uz - (B.z - A.z) * B.ux) / cr, jx = A.x + A.ux * t, jz = A.z + A.uz * t;
  const mx = -A.uz - B.uz, mz = A.ux + B.ux, ml = Math.hypot(mx, mz);
  bends++;
  for (const side of [-1, 1]) for (const o of [4, 6, 8]) {
    const x = jx + (mx / ml) * side * o, z = jz + (mz / ml) * side * o;
    if (!hits(x, z).length || physics.groundAt(x, z, WL + 3, -Infinity) === -Infinity) fail('jetty: a notch ' + o + ' m out in the bend at ' + f2(jx) + ', ' + f2(jz));
  }
}
if (bends < 20) fail('jetty: expected its bends, found ' + bends);

// The boat launch piers: the deck and its posts against their parts.
for (const [i, sh] of pier.shapes.entries()) {
  const [x, z, ux, uz, hx, hz, y0, y1] = sh, s = { x, z, ux, uz, hx, hz, y0, y1 };
  const name = 'pier ' + PARKING.ubc.pier[i].name, deck = pierVerts.filter(([vx, vy, vz]) => vy > y1 - 0.35 && Math.abs(local(s, vx, vz)[0]) < hx + 0.05);
  fits(name + ' deck', s, deck, { pad: 0.05, top: [-0.01, 0.01], bottom: Infinity });
  const end = world(s, 0, hz + 6), mid = world(s, 0, hz - 3);
  for (const kind of ['rowboat', 'motorboat']) {
    const b = sail(kind, end, mid), reach = hz - Math.abs(local(s, b.x, b.z)[1]);
    if (reach > 0.15) fail(name + ': a ' + kind + ' drove ' + f2(reach) + ' m under its deck');
  }
  for (const side of [-1, 1]) {
    const b = sail('rowboat', world(s, side * (hx + 4), hz - 6), world(s, 0, hz - 6)), into = hx - Math.abs(local(s, b.x, b.z)[0]);
    if (into > 0.15) fail(name + ': a rowboat drove ' + f2(into) + ' m in under its side');
  }
}
for (const [x, z, , top] of pier.posts) if (physics.groundAt(x, z, top + 1, -Infinity) > top || !colliders.query(x, z, x, z, () => {})) fail('pier post at ' + f2(x) + ', ' + f2(z) + ' with no collider');

// The Fraser boat launch: a walker stands on the drawn slabs.
const slabs = shapes.filter((s) => s.k === 2 && s.hx === 2.6);
if (slabs.length < 40) fail('expected the Fraser boat launch slabs, found ' + slabs.length);
let worst = 0;
for (const s of slabs) for (const lx of [-2.2, 0, 2.2]) {
  const [x, z] = world(s, lx, 0), g = physics.groundAt(x, z, WL + 4, T.heightAt(x, z)), h = hits(x, z).reduce((m, y) => Math.max(m, y), -Infinity);
  worst = Math.max(worst, Math.abs(g - h));
}
if (worst > 0.03) fail('boat launch: a walker stands up to ' + f2(worst) + ' m off the drawn slab');

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log('shore-check: ' + booms.length + ' log booms, ' + piles + ' piles, ' + crest.length + ' jetty boxes (' + walked + '/' + tried + ' swims out, ' + bends + ' bends), ' + pier.shapes.length + ' piers, ' + slabs.length + ' launch slabs: OK');
