// Checks the hidden aircraft (src/world/craftdata.js) in Node: their home spots against the terrain, the sea, the
// trees and the floatplane lane; the flight model (src/world/craftfly.js) taking off, flying and landing inside FLIGHT
// for both kinds, the same at 30, 60 and 144 Hz and a jittery frame rate, with the heading wrapped; remote drawing and
// reconciliation (src/net/craftnet.js) under latency, jitter, reordering and loss; and collisions with terrain, a tree,
// a building, water, another craft, a player and a vehicle, each followed by a recovery.
// Run: node tools/craft-check.mjs
import fs from 'node:fs';
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const A = await import('../src/world/aircraftdata.js');
const { SAFE, within } = await import('../src/world/bounddata.js');
const O = await import('../src/activities/fishing/offshore.js');
const { ANCHORAGES } = await import('../src/world/charterdata.js');
const { pointInRing } = await import('../src/world/physics.js');
const { decodePoints } = await import('../src/world/treefill.js');
const { SPECIES, OAK, MAPLE, ORNAMENTAL, FIR, CEDAR } = await import('../src/world/trees.js');
const D = await import('../src/world/craftdata.js');
const F = await import('../src/world/craftfly.js');
const N = await import('../src/net/craftnet.js');

const fails = [], notes = [];
const fail = (msg) => fails.push(msg);
const note = (msg) => notes.push(msg);
const { CRAFTS, SHAPE, FLIGHT, CORRIDOR, FLOAT, HELI, HOME } = D;
const DEG = Math.PI / 180, STEP = F.STEP;
const data = JSON.parse(fs.readFileSync('data/campus.json', 'utf8'));

// ---- What the region assumes of the terrain (craftdata SKY) ----
{
  if (D.SKY.water !== T.WATER_LEVEL) fail('SKY.water ' + D.SKY.water + ' is not terrain.js WATER_LEVEL ' + T.WATER_LEVEL);
  const { SAFE: S } = await import('../src/world/bounddata.js');
  let lo = Infinity, hi = -Infinity;
  for (let x = S[0]; x <= S[2]; x += 10) for (let z = S[1]; z <= S[3]; z += 10) if (!O.seaAt(x, z)) { const h = T.heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  for (const b of data.buildings) hi = Math.max(hi, T.heightAt(b.p[0], b.p[1]) + (b.H || 0));
  if (lo < D.SKY.ground[0] || hi > D.SKY.ground[1]) fail('SKY.ground ' + D.SKY.ground + ' misses the play area\'s surfaces ' + lo.toFixed(1) + '..' + hi.toFixed(1));
  if (D.SKY.ceiling < D.SKY.ground[1] + 100) fail('SKY.ceiling is under 100 m above the tallest roof');
}

// ---- Home spots ----
const plane = CRAFTS.findIndex((c) => c.kind === FLOAT), heli = CRAFTS.findIndex((c) => c.kind === HELI);
{
  const H = CRAFTS[plane].home, a = H.a * DEG, fx = Math.sin(a), fz = Math.cos(a);
  const depth = T.WATER_LEVEL - T.heightAt(H.x, H.z), coast = O.coastDist(H.x, H.z, 2500);
  if (!O.seaAt(H.x, H.z)) fail('floatplane: home is off the sea mask');
  if (depth < 3) fail('floatplane: only ' + depth.toFixed(1) + ' m of water at home');
  if (coast < 1000) fail('floatplane: home is ' + coast.toFixed(0) + ' m from the coast, under 1000');
  if (!within(SAFE, H.x, H.z, -150)) fail('floatplane: home within 150 m of the play area\'s edge');
  if (A.inLane(H.x, H.z, 300)) fail('floatplane: home within 300 m of the ambient floatplane lane');
  const charter = Math.min(...ANCHORAGES.map((c) => Math.hypot(c.x - H.x, c.z - H.z)));
  if (charter < 500) fail('floatplane: a charter anchors ' + charter.toFixed(0) + ' m away');
  for (const [lx, , lz] of [[-7.3, 0, 0], [7.3, 0, 0], [0, 0, 5.3], [0, 0, -5.3]]) {
    const [x, , z] = D.toWorld({ ...D.homePose(plane), y: 0 }, lx, 0, lz);
    if (!O.seaAt(x, z) || T.heightAt(x, z) > T.WATER_LEVEL - 2) fail('floatplane: hull point ' + lx + ', ' + lz + ' over shallow water or land');
  }
  let run = 0;
  for (let d = 0; d <= 3000; d += 10) {
    const x = H.x + fx * d, z = H.z + fz * d;
    if (!O.seaAt(x, z) || T.heightAt(x, z) > T.WATER_LEVEL - 1.5 || !within(SAFE, x, z, -20) || A.inLane(x, z, 30) || ANCHORAGES.some((c) => Math.hypot(c.x - x, c.z - z) < 60)) break;
    run = d;
  }
  if (run < 900) fail('floatplane: only ' + run + ' m of straight open water ahead of home, under 900');
  note('floatplane home: ' + depth.toFixed(1) + ' m deep, ' + coast.toFixed(0) + ' m off the coast, ' + run + ' m of clear water ahead, nearest charter ' + charter.toFixed(0) + ' m');
}

/** Every tree near (x, z) within reach: { x, z, h (ground), r (crown), top, base }. data.trees, the canopy map (data.veg.trees, unthinned) and the forest fill stands, as the game plants them. */
function treesNear(x, z, reach) {
  const out = [], x0 = Math.floor(data.bounds[0]), z0 = Math.floor(data.bounds[1]);
  const add = (t) => {
    if (Math.hypot(t[0] - x, t[1] - z) > reach) return;
    const S = SPECIES[t[4] ?? (t[3] === 1 ? FIR : MAPLE)];
    const r = (S.conifer ? S.R * (0.72 + (t[2] - 0.7) * 0.55) : S.R * 0.92 * t[2]) * (t[5] ?? 1) * 1.45;
    const h = T.heightAt(t[0], t[1]);
    out.push({ x: t[0], z: t[1], h, r, top: h + S.H * t[2], base: h + S.base * t[2] });
  };
  for (const t of data.trees) add(t);
  const real = (h, k) => (h >= 27 ? FIR : h >= 22 ? CEDAR : h >= 15 ? OAK : h >= 9.5 || k ? MAPLE : ORNAMENTAL);
  decodePoints(data.veg.trees, x0, z0, (tx, tz, v) => {
    const h = v / 5, sp = real(h, true);
    add([tx, tz, Math.min(1.4, Math.max(0.7, h / SPECIES[sp].H)), SPECIES[sp].conifer ? 1 : 0, sp]);
  });
  for (const zone of data.veg?.fill?.zones || []) decodePoints(zone.trees, x0, z0, (tx, tz, v) => {
    const h = v / 5, sp = zone.kind === 'conifer' ? (h >= 20 ? FIR : h >= 12 ? CEDAR : MAPLE) : real(h, true);
    add([tx, tz, Math.min(1.4, Math.max(0.7, h / SPECIES[sp].H)), SPECIES[sp].conifer ? 1 : 0, sp]);
  });
  return out;
}

const R = SHAPE[HELI].sweep[0][3];
const HP = { ...D.homePose(heli) };
HP.y = T.heightAt(HP.x, HP.z) + SHAPE[HELI].rest;
const homeTrees = treesNear(HP.x, HP.z, 900);
{
  const H = CRAFTS[heli].home, site = data.sites.find((s) => s.n === 'Ecological Reserve #74');
  if (!site) fail('helicopter: no Ecological Reserve #74 in data/campus.json sites');
  else if (!pointInRing(site.p, H.x, H.z)) fail('helicopter: home is outside Ecological Reserve #74');
  let crown = Infinity, trunk = Infinity, lo = Infinity, hi = -Infinity;
  for (const t of homeTrees) {
    const d = Math.hypot(t.x - H.x, t.z - H.z);
    crown = Math.min(crown, d - t.r);
    trunk = Math.min(trunk, d);
  }
  if (crown < R + 6) fail('helicopter: a crown comes within ' + crown.toFixed(1) + ' m of the pad, under rotor radius + 6 m (' + (R + 6).toFixed(1) + ')');
  for (let dx = -R; dx <= R; dx += 0.5) for (let dz = -R; dz <= R; dz += 0.5) {
    if (dx * dx + dz * dz > R * R) continue;
    const h = T.heightAt(H.x + dx, H.z + dz);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  if (hi - lo > 0.6) fail('helicopter: ' + (hi - lo).toFixed(2) + ' m of relief under the rotor, over 0.6');
  const slope = F.slopeUnder({ surface: (x, z) => ({ h: T.heightAt(x, z), water: false }) }, H.x, H.z);
  if (slope > FLIGHT[HELI].slope) fail('helicopter: home slope ' + slope.toFixed(2) + ' over FLIGHT.slope');
  for (const t of homeTrees) {
    const d = Math.hypot(t.x - H.x, t.z - H.z);
    if (d - t.r < R + 2 && t.top > HP.y) fail('helicopter: the climb corridor meets a crown ' + d.toFixed(1) + ' m out, ' + (t.top - HP.y).toFixed(0) + ' m tall');
  }
  const tallest = Math.max(...homeTrees.filter((t) => Math.hypot(t.x - H.x, t.z - H.z) < 120).map((t) => t.top - HP.y));
  if (CORRIDOR.clear < tallest + 3) fail('helicopter: CORRIDOR.clear ' + CORRIDOR.clear + ' m is under the trees around the pad (' + tallest.toFixed(0) + ' m)');
  const climb = (dir) => {
    const fx = Math.sin(dir), fz = Math.cos(dir), grad = FLIGHT[HELI].climb / 25;
    let worst = Infinity;
    for (const t of homeTrees) {
      const rx = t.x - H.x, rz = t.z - H.z, along = rx * fx + rz * fz, off = Math.abs(rx * fz - rz * fx);
      if (along < 0 || off > R + t.r + 3) continue;
      worst = Math.min(worst, HP.y + CORRIDOR.clear + along * grad - t.top);
    }
    for (let d = 0; d <= 900; d += 10) worst = Math.min(worst, HP.y + CORRIDOR.clear + d * grad - 15 - T.heightAt(H.x + fx * d, H.z + fz * d));
    return worst;
  };
  const ahead = climb(H.a * DEG);
  if (ahead < 3) fail('helicopter: climbing out ahead from CORRIDOR.clear at ' + FLIGHT[HELI].climb + ' m/s and 25 m/s clears the trees by only ' + ahead.toFixed(1) + ' m');
  note('helicopter home: nearest crown edge ' + crown.toFixed(1) + ' m, nearest trunk ' + trunk.toFixed(1) + ' m, relief ' + (hi - lo).toFixed(2) + ' m, slope ' + slope.toFixed(3) + ', trees within 120 m up to ' + tallest.toFixed(0) + ' m, departure ahead clears by ' + ahead.toFixed(0) + ' m (' + homeTrees.length + ' trees within 900 m)');
}

// ---- The flight model ----
const world = { surface: (x, z) => { const h = T.heightAt(x, z); return h < T.WATER_LEVEL ? { h: T.WATER_LEVEL, water: true } : { h, water: false }; } };
const flat = (h, water) => ({ surface: () => ({ h, water }) });
const speed = (s) => Math.hypot(s.vx, s.vz);
const fwd = (s) => s.vx * Math.sin(s.a) + s.vz * Math.cos(s.a);
const KEYS = ['x', 'y', 'z', 'a', 'pitch', 'roll', 'vx', 'vy', 'vz', 'w'];
const finite = (s) => KEYS.every((k) => Number.isFinite(s[k]));
/** Within FLIGHT for its kind (with float slack), and the heading wrapped. */
function inside(s, tag) {
  const L = FLIGHT[s.kind], turn = s.kind === FLOAT ? L.turn : L.yaw;
  if (!finite(s)) return fail(tag + ': state went non-finite'), false;
  if (speed(s) > L.top + 1e-6 || s.vy > L.climb + 1e-6 || -s.vy > L.sink + 1e-6 || Math.abs(s.w) > turn + 1e-6) return fail(tag + ': outside FLIGHT (v ' + speed(s).toFixed(2) + ', vy ' + s.vy.toFixed(2) + ', w ' + s.w.toFixed(3) + ')'), false;
  if (!(s.a > -Math.PI && s.a <= Math.PI)) return fail(tag + ': heading ' + s.a + ' not in (−π, π]'), false;
  return true;
}
/** Runs n ticks of craft s with input(s, t) at tick time t, checking limits; returns s. */
function run(s, n, input, env, tag, each) {
  for (let k = 0; k < n; k++) {
    F.tickCraft(s, input(s, s.n * STEP), env);
    if (!inside(s, tag)) return s;
    each?.(s);
  }
  return s;
}

// The floatplane: a take-off run from home, a climb, a turn, an approach and a water landing.
{
  const L = FLIGHT[FLOAT], s = F.newCraft(plane, D.homePose(plane), world);
  const x0 = s.x, z0 = s.z;
  let lift = null, touch = null, peak = 0, maxU = 0, wet = true;
  run(s, 60 * 40, (c) => ({ c2: 1, c0: c.onWater ? (fwd(c) >= L.rotate ? -1 : 0) : c.y < 120 ? (c.pitch > -0.2 ? -0.6 : 0) : 0 }), world, 'floatplane take-off', (c) => {
    if (!lift && !c.onWater) lift = { d: Math.hypot(c.x - x0, c.z - z0), u: fwd(c) };
    if (!lift && !O.seaAt(c.x, c.z)) wet = false;
    peak = Math.max(peak, c.y);
    maxU = Math.max(maxU, fwd(c));
  });
  if (!lift) fail('floatplane: never lifted off');
  else {
    if (lift.d > 900) fail('floatplane: lifted off after ' + lift.d.toFixed(0) + ' m, over the 900 m run');
    if (lift.u < L.rotate - 0.01) fail('floatplane: lifted off at ' + lift.u.toFixed(1) + ' m/s, under rotate');
    note('floatplane take-off: ' + lift.d.toFixed(0) + ' m at ' + lift.u.toFixed(1) + ' m/s, ' + peak.toFixed(0) + ' m up after 40 s, top ' + maxU.toFixed(1) + ' m/s');
  }
  if (!wet) fail('floatplane: the take-off run left the sea');
  const a0 = s.a;
  run(s, 60 * 8, () => ({ c1: -1 }), world, 'floatplane turn');
  const turned = Math.abs(D.turnTo(a0, s.a));
  if (turned < 1) fail('floatplane: an 8 s bank turned it only ' + turned.toFixed(2) + ' rad');
  run(s, 60 * 6, () => ({}), world, 'floatplane level');
  if (Math.abs(s.roll) > 0.02 || Math.abs(s.pitch) > 0.05) fail('floatplane: hands off, it does not level (pitch ' + s.pitch.toFixed(2) + ', roll ' + s.roll.toFixed(2) + ')');
  let hardest = 0;
  run(s, 60 * 120, (c) => {
    if (c.onWater) return { c2: -1 };
    const agl = c.y - T.WATER_LEVEL, vyT = -Math.max(1.2, Math.min(5, agl / 8)), u = fwd(c);
    return { c0: Math.max(-1, Math.min(1, (c.vy - vyT) * 0.8)), c2: Math.max(-1, Math.min(1, (31 - u) * 0.4 - (c.throttle - 0.5))) };
  }, world, 'floatplane landing', (c) => {
    if (!touch && c.onWater) touch = { vy: hardest, at: c.n };
    if (!c.onWater) hardest = c.vy;
  });
  if (!touch) fail('floatplane: never landed on the water');
  else if (-touch.vy > L.touch) fail('floatplane: touched down at ' + touch.vy.toFixed(2) + ' m/s');
  if (s.hits) fail('floatplane: ' + s.hits + ' bounces on a gentle approach');
  if (fwd(s) > L.taxi) fail('floatplane: still at ' + fwd(s).toFixed(1) + ' m/s a while after landing with the throttle closed');
  note('floatplane landing: touched down at ' + (touch ? touch.vy.toFixed(2) : '?') + ' m/s, ' + fwd(s).toFixed(1) + ' m/s after');
  const t = F.newCraft(plane, D.homePose(plane), world);
  t.throttle = 0.45;
  run(t, 60 * 60, () => ({}), world, 'floatplane taxi');
  if (fwd(t) > L.taxi) fail('floatplane: part throttle taxis at ' + fwd(t).toFixed(1) + ' m/s, over taxi');
}

// The floatplane stalls, sinks and recovers; a hard water landing bounces and settles; a land landing scrapes to a stop.
{
  const L = FLIGHT[FLOAT], env = flat(T.WATER_LEVEL, true);
  const s = Object.assign(F.newCraft(plane, { x: 0, y: 300, z: 0, a: 0 }, env), { onWater: false, vz: 18, throttle: 0 });
  let stalled = false, sank = 0, nose = 0;
  run(s, 60 * 6, () => ({ c0: -1 }), env, 'stall', (c) => { stalled ||= c.stall; sank = Math.min(sank, c.vy); nose = Math.max(nose, c.pitch); });
  if (!stalled || sank > -2 || nose < 0.1) fail('floatplane: a slow nose-up glide does not stall (sink ' + sank.toFixed(1) + ', nose ' + nose.toFixed(2) + ')');
  run(s, 60 * 20, () => ({ c2: 1 }), env, 'stall recovery');
  if (s.stall || fwd(s) < L.stall || s.y < 150) fail('floatplane: no stall recovery (' + fwd(s).toFixed(1) + ' m/s at ' + s.y.toFixed(0) + ' m)');
  note('stall: sank at up to ' + (-sank).toFixed(1) + ' m/s, nose down to ' + nose.toFixed(2) + ' rad, recovered at ' + fwd(s).toFixed(1) + ' m/s');
  const h = Object.assign(F.newCraft(plane, { x: 0, y: 4, z: 0, a: 0 }, env), { onWater: false, vz: 40, vy: -L.sink, pitch: 0.3, throttle: 0 });
  run(h, 60 * 30, () => ({}), env, 'hard landing');
  if (!h.hits || !h.onWater || h.y !== T.WATER_LEVEL) fail('floatplane: a hard water landing does not bounce and settle afloat');
  const ground = flat(5, false), g = Object.assign(F.newCraft(plane, { x: 0, y: 20, z: 0, a: 0 }, ground), { onGround: false, vz: 30, throttle: 0.3 });
  run(g, 60 * 30, (c) => ({ c0: c.y > 8 ? 0.4 : 0 }), ground, 'land landing');
  if (!g.onGround || speed(g) > 0.01 || g.y !== 5 + SHAPE[FLOAT].rest) fail('floatplane: a landing on land does not scrape to a stop on its floats');
}

// The helicopter: a vertical climb out of its clearing, a hover held hands off, forward flight, and landings.
const treeObstacles = homeTrees.filter((t) => Math.hypot(t.x - HP.x, t.z - HP.z) < 80).map((t) => ({ t: 'cyl', x: t.x, z: t.z, r: t.r, y0: t.base, y1: t.top }));
{
  const L = FLIGHT[HELI], env = { surface: world.surface, hit: (c) => F.contact(c, treeObstacles) };
  const s = F.newCraft(heli, D.homePose(heli), env), pad = F.support(heli, HP.x, HP.z, HP.a, env);
  if (!s.onGround || Math.abs(s.y - pad.y) > 1e-6 || Math.abs(s.pitch - pad.pitch) > 1e-6 || Math.abs(s.roll - pad.roll) > 1e-6) fail('helicopter: does not start on its pad, on its skids');
  let drift = 0;
  run(s, 60 * 20, (c) => ({ c2: c.y < HP.y + CORRIDOR.clear ? 1 : 0 }), env, 'VTO', (c) => { drift = Math.max(drift, Math.hypot(c.x - HP.x, c.z - HP.z)); });
  if (s.y < HP.y + CORRIDOR.clear - 1) fail('helicopter: climbed only ' + (s.y - HP.y).toFixed(1) + ' m in 20 s');
  if (drift > 0.05 || s.hits) fail('helicopter: drifted ' + drift.toFixed(2) + ' m or met a tree (' + s.hits + ') climbing out');
  const y0 = s.y, x0 = s.x, z0 = s.z;
  run(s, 60 * 2, () => ({}), env, 'hover settle');
  const hold = { y: s.y };
  let worst = 0, still = 0;
  run(s, 60 * 10, () => ({}), env, 'hover', (c) => { worst = Math.max(worst, Math.abs(c.y - hold.y)); still = Math.max(still, Math.hypot(c.x - x0, c.z - z0)); });
  if (worst > 0.05 || still > 0.05 || Math.abs(s.pitch) > 1e-3 || Math.abs(s.roll) > 1e-3) fail('helicopter: hands-off hover moved ' + worst.toFixed(2) + ' m up/down, ' + still.toFixed(2) + ' m across');
  note('helicopter: VTO to ' + (y0 - HP.y).toFixed(1) + ' m with ' + drift.toFixed(3) + ' m drift; hover held to ' + worst.toFixed(3) + ' m');
  run(s, 60 * 25, () => ({ c2: -1 }), env, 'vertical landing', null);
  if (!s.onGround || s.hits || Math.hypot(s.x - HP.x, s.z - HP.z) > 0.05 || Math.abs(s.y - pad.y) > 1e-6) fail('helicopter: did not set back down on its pad (' + (s.y - pad.y).toFixed(2) + ' m, hits ' + s.hits + ')');
  const fe = flat(0, false), f = F.newCraft(heli, { x: 0, z: 0, a: 0 }, fe);
  let top = 0, hardest = 0;
  run(f, 60 * 6, () => ({ c2: 1 }), fe, 'lift');
  run(f, 60 * 20, () => ({ c0: 1 }), fe, 'forward', (c) => { top = Math.max(top, fwd(c)); });
  if (top < L.top - 0.5) fail('helicopter: full cyclic tops out at ' + top.toFixed(1) + ' m/s');
  run(f, 60 * 15, () => ({}), fe, 'stop');
  if (speed(f) > 0.05) fail('helicopter: hands off, it does not come to a hover (' + speed(f).toFixed(2) + ' m/s)');
  let was = 0;
  run(f, 60 * 30, () => ({ c2: -1 }), fe, 'set down', (c) => { if (c.onGround && !hardest) hardest = was || -1e-9; was = c.vy; });
  if (!f.onGround || f.hits) fail('helicopter: full-down collective does not set it down softly (' + hardest.toFixed(2) + ' m/s)');
  note('helicopter: forward top ' + top.toFixed(1) + ' m/s; full-down collective arrives at ' + (-hardest).toFixed(2) + ' m/s (touch ' + L.touch + ')');
  const steep = { surface: (x, z) => ({ h: 0.3 * x, water: false }) }, st = F.newCraft(heli, { x: 0, y: 10, z: 0, a: 0 }, steep);
  st.onGround = false;
  run(st, 60 * 20, () => ({ c2: -1 }), steep, 'steep');
  if (st.onGround || st.y < 0.3 * st.x) fail('helicopter: set down on a 0.3 slope, steeper than FLIGHT.slope');
  const wet = flat(T.WATER_LEVEL, true), wt = F.newCraft(heli, { x: 0, y: 10, z: 0, a: 0 }, wet);
  wt.onGround = false;
  run(wt, 60 * 20, () => ({ c2: -1 }), wet, 'water');
  if (wt.onGround || wt.y < T.WATER_LEVEL) fail('helicopter: set down on water');
  if (Math.abs(wt.y - T.WATER_LEVEL - F.FLY.heli.wet) > 0.01) fail('helicopter: holds its skids ' + (wt.y - T.WATER_LEVEL).toFixed(2) + ' m over water, not FLY.heli.wet');
}

// ---- Handling ----
// The helicopter's velocity follows its nose through a turn and lines up soon after, S brakes it to a stop, letting go
// coasts, and a hover yaw stays in place. The floatplane holds a gentle pitch hands off, and an approach with the
// throttle closed or a gentle held descent at part throttle lands on the water without bouncing.
{
  const fe = flat(0, false), sea = flat(T.WATER_LEVEL, true), H = FLIGHT[HELI];
  const slip = (s) => Math.abs(D.turnTo(s.a, Math.atan2(s.vx, s.vz)));
  const flying = (u = 0) => Object.assign(F.newCraft(heli, { x: 0, y: 60, z: 0, a: 0 }, fe), { onGround: false, vz: u });
  const until = (s, input, tag, done, max = 60) => {
    for (let k = 0; k < max * 60; k++) {
      F.tickCraft(s, input, fe);
      if (!inside(s, tag)) return null;
      if (done(s)) return (k + 1) * STEP;
    }
    return null;
  };
  const h = flying(H.top);
  const t90 = until(h, { c0: 1, c1: 1 }, 'turn', (c) => Math.abs(c.a) >= Math.PI / 2, 10), at90 = slip(h);
  const lined = until(h, { c0: 1 }, 'turn out', (c) => slip(c) < 5 * DEG, 10);
  if (at90 > 15 * DEG) fail('helicopter: ' + (at90 / DEG).toFixed(1) + '° of slip when a turn at top speed reaches 90°, over 15°');
  if (lined === null || lined > 1) fail('helicopter: velocity lines up within 5° of the nose ' + (lined === null ? 'never' : lined.toFixed(2) + ' s') + ' after the turn, over 1 s');
  const sec = (v) => (v === null ? 'never' : v.toFixed(2) + ' s');
  const b = flying(H.top), z0 = b.z, stop = until(b, { c0: -1 }, 'brake', (c) => fwd(c) < 0.5, 30);
  const c = flying(H.top), coast = until(c, {}, 'coast', (q) => speed(q) < 0.5, 30);
  if (stop === null || stop < 4 || stop > 5) fail('helicopter: S stops it from ' + H.top + ' m/s in ' + sec(stop) + ', not 4–5 s');
  if (coast === null || coast < 10) fail('helicopter: letting go stops it from ' + H.top + ' m/s in ' + sec(coast) + ', under 10 s of coast');
  const y = flying(), turned = until(y, { c1: 1 }, 'hover yaw', (q) => Math.abs(q.a) >= Math.PI / 2, 5), moved = Math.hypot(y.x, y.z, y.y - 60);
  if (turned === null || moved > 1e-6) fail('helicopter: a hover yaw to 90° took ' + sec(turned) + ' and moved it ' + moved.toFixed(3) + ' m');
  note('helicopter handling: ' + (at90 / DEG).toFixed(1) + '° slip at 90° of a ' + sec(t90) + ' turn at top speed, lined up within 5° ' + sec(lined) + ' after; S stops it in ' + sec(stop) + ' over ' + (b.z - z0).toFixed(0) + ' m, letting go in ' + sec(coast) + '; hover yaw to 90° in ' + sec(turned) + ' in place');

  const L = FLIGHT[FLOAT];
  const glide = (u, thr, y = 40) => Object.assign(F.newCraft(plane, { x: 0, y: T.WATER_LEVEL + y, z: 0, a: 0 }, sea), { onWater: false, vz: u, throttle: thr });
  const level = Math.sqrt(0.4) * L.top, p = glide(level, 0.4, 300);
  run(p, 6, () => ({ c0: 1 }), sea, 'pitch tap');
  const held = p.pitch;
  run(p, 60 * 5, () => ({}), sea, 'pitch hold');
  const vy5 = p.vy;
  run(p, 60 * 10, () => ({}), sea, 'pitch hold');
  if (!(held > 0) || Math.abs(p.pitch - held) > 1e-9) fail('floatplane: a W tap\'s pitch ' + held.toFixed(3) + ' rad is not held hands off (' + p.pitch.toFixed(3) + ' 15 s later)');
  if (-p.vy < 1 || -p.vy > 3 || Math.abs(p.vy - vy5) > 0.3) fail('floatplane: a 0.1 s W tap at ' + level.toFixed(0) + ' m/s descends at ' + (-vy5).toFixed(2) + ' then ' + (-p.vy).toFixed(2) + ' m/s, not a steady 1–3 m/s');
  note('floatplane pitch hold: a 0.1 s W tap at ' + level.toFixed(0) + ' m/s holds ' + (held / DEG).toFixed(1) + '° and sinks a steady ' + (-p.vy).toFixed(2) + ' m/s');
  const landing = (s, input) => {
    let sink = 0;
    for (let k = 0; k < 60 * 120 && !s.onWater; k++) {
      F.tickCraft(s, input(s.n * STEP), sea);
      if (!inside(s, 'approach')) break;
      if (!s.onWater) sink = -s.vy;
    }
    return { sink, hits: s.hits, wet: s.onWater };
  };
  const seen = [];
  for (const u of [30, 40, 55]) {
    const r = landing(glide(u, 0), () => ({}));
    if (r.hits || !r.wet) fail('floatplane: idle and hands off from 40 m at ' + u + ' m/s, ' + (r.wet ? r.hits + ' bounce(s)' : 'never landed'));
    seen.push(r.sink);
  }
  for (const thr of [0.3, 0.45]) for (const tap of [0.1, 0.2]) {
    const r = landing(glide(40, thr), (t) => (t < tap ? { c0: 1 } : {}));
    if (r.hits || !r.wet) fail('floatplane: a ' + tap + ' s W tap at ' + thr + ' throttle from 40 m, ' + (r.wet ? r.hits + ' bounce(s)' : 'never landed'));
    seen.push(r.sink);
  }
  note('floatplane approaches (idle hands off; W tap at part throttle): touched down at up to ' + Math.max(...seen).toFixed(2) + ' m/s, no bounces');
}

// ---- Frame-rate determinism ----
function frames(kind, rate, seed = 1) {
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const env = flat(kind === FLOAT ? T.WATER_LEVEL : 0, kind === FLOAT);
  const s = F.newCraft(kind === FLOAT ? plane : heli, { x: 0, z: 0, a: 3.0 }, env);
  // Input changes sit on odd step boundaries (tools/fixedstep-check.mjs), sampled at the frame's end as main.js does.
  const k = (n) => n / 60 - 1e-9;
  const script = kind === FLOAT
    ? (t) => (t < k(601) ? { c2: 1 } : t < k(841) ? { c2: 1, c0: -1 } : t < k(1201) ? { c1: 1 } : t < k(1561) ? { c1: -0.5, c0: 0.3 } : {})
    : (t) => (t < k(241) ? { c2: 1 } : t < k(601) ? { c0: 1, c1: 1 } : t < k(841) ? { c0: -0.5, c2: -0.3 } : { c1: -1 });
  let t = 0;
  while (s.n < Math.round(30 / STEP) - 6) {
    const dt = rate ? 1 / rate : 1 / (70 + rand() * 90);
    t += dt;
    F.stepCraft(s, dt, script(t), env);
  }
  while (s.n < Math.round(30 / STEP)) F.stepCraft(s, STEP, script(t), env);
  return s;
}
for (const kind of [FLOAT, HELI]) {
  const ref = frames(kind, 60);
  for (const rate of [30, 144, 0]) {
    const s = frames(kind, rate, 7 + rate);
    const d = Math.hypot(s.x - ref.x, s.y - ref.y, s.z - ref.z), da = Math.abs(D.turnTo(ref.a, s.a));
    const tol = 1e-6;
    if (d > tol || s.n !== ref.n) fail((kind === FLOAT ? 'floatplane' : 'helicopter') + ': ' + (rate || 'jittery') + ' Hz ends ' + d.toFixed(4) + ' m from 60 Hz after ' + s.n + ' ticks');
    note((kind === FLOAT ? 'floatplane' : 'helicopter') + ' ' + (rate || '70-160') + ' Hz vs 60 Hz after ' + s.n + ' ticks: ' + d.toExponential(1) + ' m, ' + da.toExponential(1) + ' rad');
  }
}

// ---- Heading wrap ----
{
  const env = flat(0, false), s = F.newCraft(heli, { x: 0, z: 0, a: 3.0 }, env);
  let prev = s.a, wraps = 0, jump = 0;
  run(s, 60 * 3, () => ({ c2: 1 }), env, 'spin lift');
  run(s, 60 * 30, () => ({ c1: 1 }), env, 'spin', (c) => {
    if (Math.abs(c.a - prev) > Math.PI) wraps++;
    jump = Math.max(jump, Math.abs(D.turnTo(prev, c.a)));
    prev = c.a;
  });
  if (wraps < 3 || jump > FLIGHT[HELI].yaw * STEP + 1e-9) fail('heading wrap: ' + wraps + ' wraps, largest step ' + jump.toFixed(4) + ' rad');
  if (F.wrap(Math.PI) !== Math.PI || F.wrap(-Math.PI) !== Math.PI || Math.abs(F.wrap(3 * Math.PI + 0.1) - (-Math.PI + 0.1)) > 1e-9) fail('wrap() does not wrap to (−π, π]');
  const tr = new N.Track(0), rec = (t, a, w) => [heli, D.FLOWN, 0, 50, 0, a, 0, 0, 0, 0, 0, w, t, 9, 0];
  tr.push(rec(1000, 3.1, 0.8));
  tr.push(rec(1100, 3.1 + 0.08 - 2 * Math.PI, 0.8));
  const mid = tr.pose(1050 + N.NET.delay, {});
  if (Math.abs(D.turnTo(mid.a, 3.14)) > 0.01) fail('remote heading across ±π interpolates the long way round (' + mid.a.toFixed(3) + ')');
}

// ---- Remote drawing under latency, jitter, reordering and loss ----
function truthPath(kind) {
  const env = flat(kind === FLOAT ? T.WATER_LEVEL : 0, kind === FLOAT);
  const s = F.newCraft(kind === FLOAT ? plane : heli, { x: 0, y: 150, z: 0, a: 2.9 }, env);
  s.onWater = s.onGround = false;
  if (kind === FLOAT) Object.assign(s, { vx: Math.sin(2.9) * 45, vz: Math.cos(2.9) * 45, throttle: 0.9 });
  const path = [];
  for (let n = 0; n < 60 * 40; n++) {
    const t = n * STEP;
    F.tickCraft(s, kind === FLOAT ? { c1: Math.sin(t / 3), c0: 0.3 * Math.sin(t / 5) } : { c0: t < 20 ? 1 : 0.3, c1: Math.sin(t / 4), c2: Math.sin(t / 6) * 0.5 }, env);
    path.push({ x: s.x, y: s.y, z: s.z, a: s.a, pitch: s.pitch, roll: s.roll, vx: s.vx, vy: s.vy, vz: s.vz, w: s.w, n: s.n });
  }
  return path;
}
const at = (path, ms) => path[Math.max(0, Math.min(path.length - 1, Math.round(ms / 1000 / STEP) - 1))];
function netRun(kind, latency, jitter, drop, seed = 3) {
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const path = truthPath(kind), tr = new N.Track(), queue = [];
  const T0 = 5000;
  for (let ms = 100; ms <= 40000 - 100; ms += 100) {
    if (rand() < drop) continue;
    const p = at(path, ms);
    queue.push({ due: T0 + ms + latency + (rand() * 2 - 1) * jitter, rec: [kind === FLOAT ? plane : heli, D.FLOWN, p.x, p.y, p.z, p.a, p.pitch, p.roll, p.vx, p.vy, p.vz, p.w, T0 + ms, 9, 0] });
  }
  queue.sort((p, q) => p.due - q.due);
  let k = 0, worst = 0, sum = 0, n = 0, reordered = 0, last = 0;
  const errs = [];
  for (let now = T0 + 2000; now < T0 + 39000; now += 1000 / 60) {
    while (k < queue.length && queue[k].due <= now) {
      if (queue[k].rec[12] < last) reordered++;
      last = Math.max(last, queue[k].rec[12]);
      tr.push(queue[k++].rec);
    }
    const o = tr.pose(now, {}), truth = at(path, now - T0 - N.NET.delay);
    const e = Math.hypot(o.x - truth.x, o.y - truth.y, o.z - truth.z);
    errs.push(e);
    worst = Math.max(worst, e);
    sum += e;
    n++;
    if (!Number.isFinite(o.a) || o.a <= -Math.PI || o.a > Math.PI) fail('remote: heading ' + o.a);
  }
  errs.sort((p, q) => p - q);
  return { worst, mean: sum / n, p95: errs[Math.floor(errs.length * 0.95)], reordered };
}
const BOUNDS = { 0: 0.1, 100: 0.4, 250: 1.5 }, WORST = 4;
for (const kind of [FLOAT, HELI]) for (const lat of [0, 100, 250]) for (const jit of [0, 60]) {
  const res = netRun(kind, lat, jit, jit ? 0.1 : 0), lim = BOUNDS[lat] * (jit ? 2.5 : 1);
  const name = (kind === FLOAT ? 'floatplane' : 'helicopter') + ' ' + lat + ' ms' + (jit ? ' ±' + jit + ' ms, 10% lost' : '');
  if (res.p95 > lim) fail('remote ' + name + ': 95th percentile error ' + res.p95.toFixed(2) + ' m over ' + lim + ' m');
  if (res.worst > WORST) fail('remote ' + name + ': worst error ' + res.worst.toFixed(2) + ' m over ' + WORST + ' m');
  note('remote ' + name + ': mean ' + res.mean.toFixed(3) + ' m, p95 ' + res.p95.toFixed(3) + ' m, worst ' + res.worst.toFixed(3) + ' m' + (jit ? ', ' + res.reordered + ' records arrived out of order' : ''));
}

// Corrections: a pilot's prediction takes the region's record back, easing in over NET.ease ms unless it jumps.
{
  const s = { i: heli, x: 4, y: 50, z: 0, a: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, w: 0 }, view = { x: 0, y: 0, z: 0, a: 0, left: 0 };
  const rec = [heli, D.FLOWN, 0, 50, 0, 0, 0, 0, 0, 0, 0, 0, 1000, 9, 0];
  N.reconcile(s, rec, 1000, view);
  if (s.x !== 0 || Math.abs(view.x - 4) > 1e-9) fail('reconcile: the state does not take the record or the view does not keep the difference');
  let shown = [];
  for (let k = 0; k < 20; k++) shown.push(s.x + N.easeView(view, 1 / 60).x);
  if (Math.abs(shown[14]) > 1e-9 || !(shown[5] > 0 && shown[5] < 4)) fail('reconcile: the correction does not ease out within ' + N.NET.ease + ' ms');
  Object.assign(s, { x: 100 });
  N.reconcile(s, rec, 1000, view);
  if (view.x !== 0) fail('reconcile: a jump over NET.snap eases instead of snapping');
  const tr = new N.Track();
  tr.push([heli, D.FLOWN, 0, 50, 0, 0, 0, 0, 0, 0, 0, 0, 1000, 9, 0]);
  const p0 = tr.pose(1500, {});
  tr.push([heli, D.FLOWN, 5, 50, 0, 0, 0, 0, 0, 0, 0, 0, 1500, 9, 0]);
  const p1 = tr.pose(1500, {}), p2 = tr.pose(1500 + 130, {}), p3 = tr.pose(1500 + N.NET.ease + 20, {});
  if (Math.abs(p1.x - p0.x) > 1e-9 || !(p2.x > 0 && p2.x < 5) || Math.abs(p3.x - 5) > 1e-9) fail('remote: a correction does not ease in over NET.ease (' + [p1.x, p2.x, p3.x].map((v) => v.toFixed(2)) + ')');
  const pk = N.packCraft({ i: 0, x: 1.234, y: 2, z: 3, a: 7, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, w: 0, g: -1.1 });
  if (pk.length !== 12 || pk[4] > Math.PI) fail('packCraft: bad report ' + JSON.stringify(pk));
}

// ---- Collisions ----
/** Flies craft s into the obstacles with input, then hands off; checks the push-out, the speed into the obstacle and the recovery. */
function crash(tag, s, env, obstacles, input, ticks = 60 * 6, after = 60 * 8) {
  let normal = null;
  const e = { surface: env.surface, hit: (c) => { const h = F.contact(c, obstacles); if (h && !normal) normal = [h.nx, h.ny, h.nz]; return h; } };
  let first = null, deep = 0, into = 0;
  run(s, ticks, input, e, tag, (c) => {
    const h = F.contact(c, obstacles);
    if (h) deep = Math.max(deep, h.depth);
    if (c.hits && !first) {
      first = c.n;
      if (normal) into = c.vx * normal[0] + c.vy * normal[1] + c.vz * normal[2];
    }
  });
  if (!first) return fail(tag + ': never met the obstacle');
  if (deep > 0.35) fail(tag + ': still ' + deep.toFixed(2) + ' m inside after a tick');
  if (into < -0.5) fail(tag + ': still moving ' + into.toFixed(2) + ' m/s into it');
  run(s, after, () => ({}), e, tag + ' recovery');
  const level = Math.abs(s.roll) < 0.1 && Math.abs(s.pitch) <= FLIGHT[s.kind].pitch + 1e-6;
  if (!level || s.shock > 0 || s.stuck > 0.5 || F.contact(s, obstacles)?.depth > 0.05) fail(tag + ': no recovery (pitch ' + s.pitch.toFixed(2) + ', roll ' + s.roll.toFixed(2) + ', stuck ' + s.stuck.toFixed(1) + ')');
  note(tag + ': ' + s.hits + ' contacts, deepest left ' + deep.toFixed(3) + ' m, ' + into.toFixed(2) + ' m/s into it after the first, ' + (s.righted ? 'righted itself, ' : '') + 'recovered');
}
{
  const sea = flat(T.WATER_LEVEL, true), ground = flat(0, false);
  const flyer = (i, env, y, v, a = 0) => Object.assign(F.newCraft(i, { x: 0, y, z: 0, a }, env), { onWater: false, onGround: false, vx: Math.sin(a) * v, vz: Math.cos(a) * v, throttle: 0.8 });
  const cliff = { surface: (x, z) => (z > 150 ? { h: 60, water: false } : { h: T.WATER_LEVEL, water: true }) };
  crash('floatplane into a cliff', flyer(plane, cliff, 20, 45), cliff, [], () => ({ c2: 1 }));
  crash('helicopter into a tree', flyer(heli, ground, 15, 25), ground, [{ t: 'cyl', x: 0, z: 80, r: 4, y0: 6, y1: 38 }, { t: 'cyl', x: 0, z: 80, r: 0.5, y0: 0, y1: 38 }], () => ({ c0: 1 }));
  crash('floatplane into a building', flyer(plane, sea, 25, 45), sea, [{ t: 'box', x: 0, z: 150, a: 0.3, hx: 30, hz: 15, y0: -2, y1: 60 }], () => ({ c2: 1 }));
  crash('helicopter into a parked floatplane', flyer(heli, sea, 2.5, 8), sea, [{ t: 'craft', i: plane, p: { x: 0, y: T.WATER_LEVEL, z: 40, a: 1.2, pitch: 0, roll: 0 } }], () => ({ c0: 0.3 }));
  crash('helicopter into a player', flyer(heli, ground, 0.4, 4), ground, [{ t: 'cyl', x: 0.3, z: 20, r: 0.35, y0: 0, y1: 1.8 }], () => ({ c0: 0.15 }));
  const car = flyer(plane, ground, 0, 15);
  car.onGround = true;
  crash('floatplane into a vehicle', car, ground, [{ t: 'box', x: 0, z: 25, a: 0.5, hx: 1, hz: 2.3, y0: 0, y1: 1.5 }], () => ({}));
  const upset = flyer(heli, ground, 30, 0);
  upset.roll = Math.PI;
  run(upset, Math.round(60 * (F.FLY.stuck + 0.5)), () => ({}), ground, 'upside down');
  if (Math.abs(upset.roll) > 1e-9 || Math.abs(upset.pitch) > 1e-9) fail('helicopter: upside down, it is not level ' + (F.FLY.stuck + 0.5) + ' s later');
  const box = [{ t: 'box', x: 0, z: 0, a: 0, hx: 3, hz: 3, y0: -5, y1: 30 }], wedged = flyer(heli, ground, 10, 0);
  const pin = { surface: ground.surface, hit: () => ({ nx: 1, ny: 0, nz: 0, depth: 0.01 }) };
  run(wedged, 60 * 3, () => ({ c0: -1 }), pin, 'wedged');
  if (!wedged.righted) fail('helicopter: stuck against something for ' + F.FLY.stuck + ' s, it does not right itself');
  note('upside down: level again within ' + (F.FLY.stuck + 0.5) + ' s; wedged: righted ' + wedged.righted + ' time(s) in 3 s');
  void box;
}

// ---- On its skids ----
// The helicopter sets down on its skids where they meet the ground and leans with it: on a 0.1 or 0.2 slope at any
// heading every foot rests on the ground, it stays put, and on its collective it lifts off without touching down again.
// It never perches on a ledge (a roof edge under one skid): it holds a hover over it and slides off toward the side
// its centre is over, then lands there, with no foot ever below the surface. It doesn't set down with a door over water
// or its tail rotor over a bank, and something low under its belly between the skids never holds it up.
{
  const S = SHAPE[HELI];
  const tilt = (gx, gz) => ({ surface: (x, z) => ({ h: 3 + gx * x + gz * z, water: false }) });
  const air = (env, up, a = 0, x = 0, z = 0) => Object.assign(F.newCraft(heli, { x, y: env.surface(x, z).h + up, z, a }, env), { onGround: false });
  const gaps = (s, env) => S.feet.map(([lx, lz]) => { const w = D.toWorld(s, lx, 0, lz); return w[1] - env.surface(w[0], w[2]).h; });
  let foot = 0, moved = 0, cases = 0, relanded = 0, clear = Infinity;
  for (const g of [0.1, 0.2]) for (let k = 0; k < 8; k++) {
    const env = tilt(g * Math.sin(0.7), g * Math.cos(0.7)), s = air(env, 6, F.wrap(k * Math.PI / 4 + 0.3)), tag = 'slope ' + g + ' heading ' + k;
    run(s, 60 * 15, () => ({ c2: -1 }), env, tag);
    if (!s.onGround || s.hits) { fail('helicopter: did not set down softly on a ' + g + ' slope at heading ' + k + ' (hits ' + s.hits + ')'); continue; }
    foot = Math.max(foot, ...gaps(s, env).map(Math.abs));
    const p = { x: s.x, y: s.y, z: s.z, pitch: s.pitch, roll: s.roll };
    run(s, 60 * 10, () => ({}), env, tag + ' rest');
    moved = Math.max(moved, Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z), Math.abs(s.pitch - p.pitch), Math.abs(s.roll - p.roll));
    run(s, 60 * 2, () => ({ c2: 1 }), env, tag + ' lift', (c) => { if (c.onGround) relanded++; });
    clear = Math.min(clear, ...gaps(s, env));
    cases++;
  }
  if (foot > 0.03) fail('helicopter: on a slope a foot rests ' + foot.toFixed(3) + ' m off the ground');
  if (moved > 1e-6) fail('helicopter: resting on a slope it moved ' + moved.toExponential(1) + ' in 10 s');
  if (relanded) fail('helicopter: lifting off a slope it touched down again in ' + relanded + ' ticks');
  if (clear < 1) fail('helicopter: 2 s of collective up off a slope leaves a skid ' + clear.toFixed(2) + ' m over the ground');
  const steep = air(tilt(0.3, 0), 6);
  run(steep, 60 * 15, () => ({ c2: -1 }), tilt(0.3, 0), 'steep');
  const over = Math.min(...gaps(steep, tilt(0.3, 0)));
  if (steep.onGround || over < F.FLY.heli.hover - 0.01) fail('helicopter: over a 0.3 slope it set down or holds its lowest skid ' + over.toFixed(2) + ' m up');
  note('helicopter on its skids: ' + cases + ' slope landings at 0.1 and 0.2, every foot within ' + foot.toFixed(3) + ' m of the ground, still to ' + moved.toExponential(0) + ', lifts off clean (lowest skid ' + clear.toFixed(1) + ' m up after 2 s); a 0.3 slope holds it ' + over.toFixed(2) + ' m over its highest foot');

  // A roof edge 5 m up runs under the craft: it never rests across it and ends wholly on the side its centre was over.
  const roof = { surface: (x) => ({ h: x > 0.3 ? 5 : 0, water: false }) };
  for (const [x0, side] of [[0.8, 5], [-0.2, 0]]) {
    const s = air(roof, 8, 0, x0), tag = 'ledge from ' + x0;
    let into = 0, perched = 0;
    run(s, 60 * 20, () => ({ c2: -1 }), roof, tag, (c) => {
      const gp = gaps(c, roof);
      into = Math.max(into, -Math.min(...gp));
      if (c.onGround && Math.max(...gp) > 0.05) perched++;
    });
    const feet = gaps(s, roof);
    if (!s.onGround || into > 0.01 || perched || Math.abs(s.y - side) > 0.01 || Math.max(...feet) > 0.01) fail('helicopter: let down across a ledge from x ' + x0 + ' it ended ' + (s.onGround ? 'landed' : 'in the air') + ' at ' + s.y.toFixed(2) + ' m (wanted ' + side + '), a foot ' + into.toFixed(2) + ' m in, ' + perched + ' ticks perched');
    else note('helicopter over a 5 m roof edge from x ' + x0 + ': slid ' + Math.abs(s.x - x0).toFixed(1) + ' m and landed ' + (side ? 'on the roof' : 'beside it') + ', no foot below the surface');
  }
  const wet = { surface: (x) => (x < -1.7 ? { h: T.WATER_LEVEL, water: true } : { h: T.WATER_LEVEL + 0.3, water: false }) };
  const bank = { surface: (x, z) => ({ h: z < -5 ? 2.5 : 0, water: false }) };
  for (const [env, what] of [[wet, 'a door over water'], [bank, 'the tail rotor over a bank']]) {
    const s = air(env, 6);
    run(s, 60 * 15, () => ({ c2: -1 }), env, what);
    if (s.onGround || F.support(heli, s.x, s.z, s.a, env).ok) fail('helicopter: set down with ' + what);
  }
  const ground = flat(0, false), kerb = [{ t: 'box', x: 0, z: 0.3, a: 0, hx: 0.6, hz: 0.8, y0: 0, y1: 0.4 }];
  const low = air(ground, 4), e = { surface: ground.surface, hit: (c) => F.contact(c, kerb) };
  run(low, 60 * 10, () => ({ c2: -1 }), e, 'low prop');
  if (!low.onGround || low.hits || low.righted || Math.abs(low.y) > 1e-6) fail('helicopter: a 0.4 m prop under its belly held it ' + low.y.toFixed(2) + ' m up (hits ' + low.hits + ', righted ' + (low.righted || 0) + ')');
}

// ---- Collision envelopes cover the hull ----
for (const k of [FLOAT, HELI]) {
  const E = F.ENVELOPE[k];
  for (const [x0, y0, z0, x1, y1, z1] of SHAPE[k].hull) {
    for (const [x, y, z] of [[x0, y0, z0], [x1, y1, z1], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x0, (y0 + y1) / 2, z1], [x1, y0, (z0 + z1) / 2]]) {
      if (!E.spheres.some(([sx, sy, sz, r]) => Math.hypot(sx - x, sy - y, sz - z) <= r + 0.5)) fail('envelope ' + k + ': hull point ' + [x, y, z] + ' is not covered');
    }
  }
  note('envelope ' + (k === FLOAT ? 'floatplane' : 'helicopter') + ': ' + E.spheres.length + ' spheres, ' + E.discs.length + ' discs, bound ' + E.R.toFixed(2) + ' m');
}

// ---- The region's limits fit the movement budget ----
{
  const { TOP_SPEED } = await import('../src/world/vehicledata.js');
  const { TERMINAL } = await import('../src/player/movedata.js');
  for (const L of FLIGHT) {
    if (L.top * HOME.slack > TOP_SPEED * 1.5) fail('a craft at FLIGHT.top × HOME.slack outruns a seated player\'s movement cap');
    if (Math.max(L.climb || 0, L.sink || 0) * HOME.slack > TERMINAL) fail('a craft climbs or sinks past TERMINAL');
  }
}

for (const n of notes) console.log('  ' + n);
if (fails.length) {
  console.error(fails.map((f) => 'FAIL ' + f).join('\n'));
  process.exit(1);
}
console.log('craft-check: OK');
