// Fixed-step check: the player, a car and a paintball run from identical input at 30, 60, 144 and a jittery
// 70-160 Hz frame rate must end in the same place. Uses the real Traverse (jump, gravity, air steer), Driving
// (car handling, ground) and Balls (projectiles) code with browser globals stubbed, plus the wall-run rules.
// node tools/fixedstep-check.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));

const mem = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { FixedStep, Track, STEP, MAX_STEPS } = await src('core/fixedstep.js');
const { Traverse } = await src('player/traverse.js');
const { GAIT } = await src('player/movedata.js');
const { Driving } = await src('player/driving.js');
const { Balls } = await src('combat/ballistics.js');
const { DRIVE } = await src('world/vehicledata.js');
const { SURFACES } = await src('world/surface.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };

const STEPS = 360;
const at = (k) => k / 60;
// Input changes sit on odd step boundaries, which every tested rate samples before the same step. Anywhere else a
// 30 Hz frame can see a change one step later than a 144 Hz one: display latency, not a simulation difference.
const span = (a, b, v) => (t) => (t >= at(a) - 1e-9 && t < at(b) - 1e-9 ? v : 0);
const input = {
  fwd: span(1, 241, 1), side: span(101, 141, 1), sprint: span(61, 181, true),
  jumps: [at(31), at(91), at(151)],
  car: { fwd: (t) => span(1, 181, 1)(t) || span(241, 301, -1)(t), side: span(121, 201, 1), hand: span(271, 291, true) },
};

function world() {
  const P = { pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, swimming: false, climbing: false, riding: false };
  const trav = Object.create(Traverse.prototype);
  Object.assign(trav, {
    P, ctx: { state: () => 'play', keys: {}, settings: { fun: false } }, kickT: 9, dblT: 9, stun: 0, jumps: 1, free: false, hang: 0, stamina: 1,
    cut: false, wallAt: 9, slingWas: false, crouched: false, slide: null, lip: null, rope: null, mantle: null, kind: null, tumble: { kickT: 9 },
  });
  const T = { spec: DRIVE.sedan, axles: [1.4, -1.3], wheels: [1.4, -1.3], track: 1.6, z0: -2.3, z1: 2.3, W: 1.8, H: 1.5, L: 4.6, seats: [{ x: -0.4, y: 0.5, z: 0 }] };
  const car = new Driving({ vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (it, s, out) => out.set(it.x, it.y, it.z) }, physics: { groundAt: (x, z, y, h) => h }, water: () => null, tip() {}, sound: {} });
  Object.assign(car, { it: { T, x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 }, S: T.spec, idx: 0, air: false, collide() {}, traffic() {}, allowed: () => true, sync() {} });
  const balls = new Balls({ add() {} }, (m) => m);
  balls.spawn({ pos: new THREE.Vector3(0, 1.5, 0), vel: new THREE.Vector3(22, 14, 3), color: '#f00' });
  return { P, trav, car, balls, landed: null, jumped: 0 };
}

const grip = SURFACES.pave.grip;
function simulate(w, t, jump, dt) {
  const { P, trav, car, balls } = w;
  const fwd = input.fwd(t), side = input.side(t), sprint = input.sprint(t);
  const len = Math.hypot(fwd, side), speed = (sprint ? trav.gait.sprint : trav.gait.walk) * Math.min(1, len);
  const tx = len ? (side / len) * speed : 0, tz = len ? (fwd / len) * speed : 0;
  if (P.grounded) trav.groundStep(dt, tx, tz, grip, trav.gait.walk * Math.min(1, len), sprint && len > 0);
  else trav.steer(dt, tx, tz, len > 0);
  const vy = P.vel.y;
  trav.move(dt, jump, jump || input.jumps.some((j) => t >= j - 1e-9 && t < j + 0.2 - 1e-9), true, fwd, side);
  if (P.vel.y > vy + 1) w.jumped++;
  P.pos.addScaledVector(P.vel, dt);
  if (P.pos.y <= 0) {
    P.pos.y = P.vel.y = P.air = 0;
    P.grounded = true;
  } else {
    P.grounded = false;
    P.air += dt;
  }
  car.step(dt, input.car.fwd(t), input.car.side(t), input.car.hand(t));
  balls.step(dt, (b, a, c) => (c.y < 0 ? { point: c.clone() } : null), (b, hit) => { w.landed ??= hit.point; });
}

/** The main.js frame loop in miniature: input sampled per frame, presses latched until a step uses them. */
function play(frames) {
  const w = world(), clock = new FixedStep();
  let t = 0, steps = 0, next = 0, latch = false, maxSteps = 0;
  for (const dt of frames) {
    t += dt;
    while (next < input.jumps.length && input.jumps[next] <= t + 1e-9) { latch = true; next++; }
    const n = clock.advance(dt);
    maxSteps = Math.max(maxSteps, n);
    assert.ok(clock.alpha >= 0 && clock.alpha <= 1, 'alpha in [0, 1]');
    for (let i = 0; i < n && steps < STEPS; i++, steps++) {
      simulate(w, t, latch, STEP);
      latch = false;
    }
    if (steps >= STEPS) break;
  }
  assert.equal(steps, STEPS, 'ran every step');
  return { ...w, maxSteps };
}

/** The old loop: one or two variable steps a frame, for comparison. */
function legacy(frames) {
  const w = world();
  let t = 0, next = 0, latch = false;
  for (const dt of frames) {
    t += dt;
    while (next < input.jumps.length && input.jumps[next] <= t + 1e-9) { latch = true; next++; }
    const sub = dt > 0.025 ? 2 : 1;
    for (let i = 0; i < sub; i++) {
      simulate(w, t, latch, dt / sub);
      latch = false;
    }
  }
  return w;
}

const fixed = (hz) => Array.from({ length: Math.ceil(STEPS / 60 * hz) + 4 }, () => 1 / hz);
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const jitter = Array.from({ length: 1200 }, () => 1 / 160 + rand() * (1 / 70 - 1 / 160));
const rates = { '30 Hz': fixed(30), '60 Hz': fixed(60), '144 Hz': fixed(144), '70-160 Hz jitter': jitter };

const pose = (w) => [w.P.pos.x, w.P.pos.y, w.P.pos.z, w.car.it.x, w.car.it.z, w.car.it.a, w.landed.x, w.landed.y, w.landed.z];
const spread = (runs) => Math.max(...pose(runs[0]).map((_, i) => { const v = runs.map((r) => pose(r)[i]); return Math.max(...v) - Math.min(...v); }));

const runs = Object.entries(rates).map(([name, frames]) => ({ name, ...play(frames) }));

check('every rate moves the player, jumps three times, drives the car and lands the ball', () => {
  for (const r of runs) {
    assert.ok(Math.hypot(r.P.pos.x, r.P.pos.z) > 10, r.name + ' player moved');
    assert.equal(r.jumped, 3, r.name + ' jumps: one per press, none lost or doubled');
    assert.ok(Math.hypot(r.car.it.x, r.car.it.z) > 30, r.name + ' car moved');
    assert.ok(r.landed, r.name + ' ball landed');
  }
});

check('end positions match across 30, 60, 144 Hz and a jittery rate', () => {
  const ref = pose(runs[1]);
  for (const r of runs) pose(r).forEach((v, i) => assert.ok(Math.abs(v - ref[i]) < 1e-9, r.name + ' differs at ' + i + ': ' + v + ' vs ' + ref[i]));
  console.log('    player (' + ref.slice(0, 3).map((v) => v.toFixed(3)).join(', ') + '), car (' + ref.slice(3, 6).map((v) => v.toFixed(3)).join(', ') + '), spread ' + spread(runs).toExponential(1));
});

check('the old variable-dt loop does drift with frame rate', () => {
  const s = spread(Object.values(rates).map(legacy));
  console.log('    old loop spread ' + s.toFixed(3) + ' m');
  assert.ok(s > 1e-3);
});

check('a long hitch runs at most MAX_STEPS and drops the rest', () => {
  const c = new FixedStep();
  assert.equal(c.advance(0.5), MAX_STEPS);
  assert.equal(c.alpha, 0);
  assert.equal(c.advance(STEP * 0.5), 0);
  assert.ok(Math.abs(c.alpha - 0.5) < 1e-9);
  assert.equal(c.advance(STEP * 0.5), 1);
  assert.equal(runs[0].maxSteps, 2);
  assert.equal(runs[2].maxSteps, 1);
});

check('tracks blend, wrap angles, snap on teleports and put the real state back', () => {
  const o = { x: 0, a: 3.1 }, tr = new Track((v) => { v.length = 0; v.push(o.x, 0, 0, o.a); }, (v) => { o.x = v[0]; o.a = v[3]; }, { angles: [3] });
  tr.begin();
  o.x = 1;
  o.a = -3.1;
  tr.end();
  const s = tr.at(0.5);
  assert.ok(Math.abs(s[0] - 0.5) < 1e-12);
  assert.ok(Math.abs(Math.abs(s[3]) - Math.PI) < 0.01, 'angle took the short way');
  let seen;
  tr.lend(0.25, () => { seen = o.x; });
  assert.ok(Math.abs(seen - 0.25) < 1e-12);
  assert.equal(o.x, 1);
  tr.show(0.5);
  assert.equal(o.x, 0.5);
  tr.restore();
  assert.equal(o.x, 1);
  tr.show(0.5);
  o.x = 7;
  tr.restore();
  assert.equal(o.x, 7, 'restore leaves a thing something else moved');
  tr.begin();
  o.x = 50;
  tr.end();
  assert.equal(tr.at(0.1)[0], 50, 'teleport snaps');
});

check('a frame with no step never blends stale state over a mount: the avatar stays on the bike', () => {
  const scene = new THREE.Group(), bike = new THREE.Group(), root = new THREE.Object3D();
  scene.add(bike, root);
  bike.position.set(120, 4, -80);
  const tr = new Track((v) => {
    v.length = 0;
    v.push(root.position.x, root.position.y, root.position.z, root.quaternion.x, root.quaternion.y, root.quaternion.z, root.quaternion.w);
  }, (v) => {
    root.position.set(v[0], v[1], v[2]);
    root.quaternion.set(v[3], v[4], v[5], v[6]);
  }, { quat: 3 });
  const clock = new FixedStep();
  let walk = 0;
  const frame = (dt) => {
    tr.restore();
    const n = clock.advance(dt);
    for (let i = 0; i < n; i++) {
      if (i === n - 1) tr.begin();
      if (root.parent === scene) root.position.set(119 + (walk += 0.02), 4, -80);
    }
    if (n) tr.end();
    tr.show(clock.alpha);
  };
  for (let i = 0; i < 30; i++) frame(1 / 144);
  bike.add(root);
  root.position.set(0, 0.11, -0.2);
  root.rotation.set(0, 0, 0);
  for (let i = 0; i < 30; i++) {
    frame(1 / 144);
    const w = root.getWorldPosition(new THREE.Vector3());
    assert.ok(w.distanceTo(bike.position) < 0.3, 'avatar ' + w.distanceTo(bike.position).toFixed(1) + ' m from the bike on frame ' + i);
  }
});

const { WALLRUN: WR } = await src('player/movedata.js');
/** A wall-run rig: wall A is the plane x = 0 (normal -x), wall B the plane x = -4 (normal +x), floor at y = 0. */
function wallRig(vel, aim = [Math.PI, 0]) {
  const P = { pos: new THREE.Vector3(-0.5, 6, 0), vel: new THREE.Vector3(...vel), heading: 0, grounded: false, air: 0.5, swimming: false, climbing: false, riding: false, wallrun: 0 };
  const trav = Object.create(Traverse.prototype);
  Object.assign(trav, {
    P, ctx: { state: () => 'play', keys: {}, settings: { fun: false } }, kickT: 9, dblT: 9, stun: 0, jumps: 1, free: false, hang: 0, cut: false, wallAt: 9, regrab: 0,
    wallN: { x: 0, z: 0 }, wasClimbing: false, slingWas: false, crouched: false, slide: null, lip: null, rope: null, mantle: null, kind: null, tumble: { kickT: 9 },
    run: null, runAgain: 0, lastRun: null, puff: { burst() {} }, playKick() {}, findLip: () => null,
  });
  trav.aim(...aim);
  return { P, trav, top: 6 };
}
function wallStep(w, dt, fwd, jump = false) {
  const { P, trav } = w;
  trav.move(dt, jump, jump, true, fwd, 0);
  P.pos.addScaledVector(P.vel, dt);
  let hit = null;
  if (P.pos.x >= 0) { P.pos.x = 0; hit = { b: {}, nx: -1, nz: 0 }; }
  if (P.pos.x <= -4) { P.pos.x = -4; hit = { b: {}, nx: 1, nz: 0 }; }
  if (P.pos.y <= 0) { P.pos.y = 0; P.vel.y = Math.max(0, P.vel.y); P.grounded = true; } else { P.grounded = false; P.air += dt; }
  trav.contact(dt, hit, fwd);
  w.top = Math.max(w.top, P.pos.y);
}
const wallSpeed = (P) => Math.hypot(P.vel.y, P.vel.z);
const until = (w, fwd, secs, stop) => { for (let i = 0; i < secs * 60; i++) { wallStep(w, STEP, fwd); if (stop?.(w)) return i / 60; } return secs; };

check('wall-run entry: a side-on jump starts a run, a steep or slow one does not', () => {
  const side = wallRig([3, 0, 10]);
  until(side, 1, 0.5, (w) => w.P.wallrun);
  assert.equal(side.P.wallrun, -1, 'heading +z with the wall at +x: wall on the left');
  for (const v of [[10, 0, 6], [2, 0, 4]]) {
    const w = wallRig(v);
    until(w, 1, 0.5, (x) => x.P.pos.x >= 0);
    assert.equal(w.P.wallrun, 0, 'no run from ' + v);
  }
  const back = wallRig([3, 0, 10]);
  until(back, 0, 0.5);
  assert.equal(back.P.wallrun, 0, 'no run without forward held');
});

check('wall-run carries 75% of the landing velocity along the wall', () => {
  const w = wallRig([0, 0, 0]);
  w.P.pos.x = 0;
  w.P.vel.set(3, -4, 12);
  w.trav.contact(STEP, { b: {}, nx: -1, nz: 0 }, 1);
  assert.ok(w.trav.run, 'running');
  assert.ok(Math.abs(w.P.vel.x) < 1e-12 && Math.abs(w.P.vel.y + 4 * WR.carry) < 1e-12 && Math.abs(w.P.vel.z - 12 * WR.carry) < 1e-12, 'carried ' + w.P.vel.toArray());
});

check('holding forward along the wall builds to the cap without sinking, and letting go keeps the speed', () => {
  const w = wallRig([3, 0, 10]);
  until(w, 1, 0.3, (x) => x.P.wallrun);
  const t = until(w, 1, 6, (x) => wallSpeed(x.P) >= WR.cap - 1e-9);
  assert.ok(t < (WR.cap - 10 * WR.carry) / WR.build + 0.5, 'reached the cap in ' + t + ' s');
  const y0 = w.P.pos.y;
  until(w, 1, 3);
  assert.ok(w.P.wallrun && Math.abs(wallSpeed(w.P) - WR.cap) < 1e-6, 'held at ' + wallSpeed(w.P));
  assert.ok(Math.abs(w.P.pos.y - y0) < 0.05, 'no sink: ' + (w.P.pos.y - y0) + ' m in 3 s');
  wallStep(w, STEP, 0);
  assert.equal(w.P.wallrun, 0, 'released');
  assert.ok(Math.abs(w.P.vel.z - WR.cap) < 0.6, 'kept ' + w.P.vel.z);
});

check('running straight up loses speed, slips and drops off, and stays bounded', () => {
  const w = wallRig([3, 0, 10]);
  until(w, 1, 0.3, (x) => x.P.wallrun);
  until(w, 1, 4);
  w.trav.aim(Math.PI, Math.PI / 2);
  const t = until(w, 1, 6, (x) => !x.P.wallrun);
  assert.equal(w.P.wallrun, 0, 'dropped off');
  assert.ok(t < WR.cap / (WR.lift - WR.build) + WR.hold + 0.5, 'dropped after ' + t + ' s');
  assert.ok(w.top - 6 < (WR.cap ** 2) / (2 * (WR.lift - WR.build)) + 1, 'rose ' + (w.top - 6) + ' m');
  assert.ok(w.P.vel.x < 0, 'pushed off the wall');
});

check('a slow run slides down and lets go', () => {
  const w = wallRig([3, 0, 10]);
  until(w, 1, 0.3, (x) => x.P.wallrun);
  w.P.vel.set(0, 0, 1);
  wallStep(w, STEP, 1);
  assert.ok(w.P.wallrun && Math.abs(w.P.vel.y + WR.slip) < 1e-12, 'slipping');
  const t = until(w, 1, 2, (x) => !x.P.wallrun);
  assert.ok(Math.abs(t - WR.hold) < 0.05, 'let go after ' + t + ' s');
});

check('jumping off adds the boost to the run speed and kicks away; facing walls chain', () => {
  const w = wallRig([3, 0, 10]);
  until(w, 1, 0.3, (x) => x.P.wallrun);
  until(w, 1, 4);
  wallStep(w, STEP, 1, true);
  assert.equal(w.P.wallrun, 0);
  assert.ok(Math.abs(w.P.vel.z - (WR.cap + WR.boost)) < 0.5 && Math.abs(w.P.vel.x + WR.kick) < 1e-9, 'launched ' + w.P.vel.toArray().map((v) => v.toFixed(2)));
  assert.ok(w.P.vel.y > WR.up - 1, 'up ' + w.P.vel.y);
  until(w, 1, 1.5, (x) => x.P.wallrun);
  assert.equal(w.P.wallrun, 1, 'running on the facing wall, now on the right');
  assert.ok(w.trav.run.nx === 1, 'wall B');
});

check('wall-runs end in the same place at 30, 60, 144 Hz and a jittery rate', () => {
  const end = Object.values(rates).map((frames) => {
    const w = wallRig([3, 0, 10]), clock = new FixedStep();
    let steps = 0;
    for (const dt of frames) {
      for (let i = clock.advance(dt); i > 0 && steps < 300; i--, steps++) {
        if (steps === 120) w.trav.aim(Math.PI, 0.6);
        wallStep(w, STEP, 1, steps === 240);
      }
      if (steps >= 300) break;
    }
    return [w.P.pos.x, w.P.pos.y, w.P.pos.z];
  });
  for (const e of end) e.forEach((v, i) => assert.ok(Math.abs(v - end[0][i]) < 1e-9, 'differs: ' + e + ' vs ' + end[0]));
});

/** Runs the real ground step on flat pavement: sprint held for `go` s, then `after` ('walk' or 'stop') for `then` s. */
function sprintRun(fun, go, after, then) {
  const { P, trav } = world();
  trav.ctx.settings.fun = fun;
  const G = trav.gait, speeds = [];
  for (let i = 0; i < Math.round((go + then) * 60); i++) {
    const sprinting = i < go * 60, top = sprinting ? G.sprint : after === 'walk' ? G.walk : 0;
    trav.groundStep(STEP, 0, top, grip, G.walk, sprinting);
    trav.feel(STEP);
    speeds.push([Math.hypot(P.vel.x, P.vel.z), trav.surge]);
  }
  return { G, speeds, at: (t) => speeds[Math.round(t * 60) - 1][0], surge: (t) => speeds[Math.round(t * 60) - 1][1] };
}

check('sprint builds like a car pulling away: walking pace at once, then quick gains tapering to top speed', () => {
  for (const fun of [false, true]) {
    const { G, at } = sprintRun(fun, 6, 'stop', 0);
    assert.ok(at(0.25) >= G.walk * 0.9, 'walking pace within a quarter second');
    assert.ok(at(0.5) < G.sprint * 0.85, 'top speed takes a noticeable time');
    const g1 = at(1) - at(0.5), g2 = at(1.5) - at(1), g3 = at(2) - at(1.5);
    assert.ok(g1 > g2 && g2 > g3 && g3 > 0, 'gains taper: ' + [g1, g2, g3].map((g) => g.toFixed(2)));
    assert.ok(at(5) > G.sprint * 0.98 && at(6) <= G.sprint + 1e-9, 'settles at top speed');
  }
});

check('outfit perks: Bolt and Web Slinger raise top speed, Web Slinger air control, none in a competitive mode', () => {
  for (const fun of [false, true]) {
    const base = GAIT[fun ? 'fun' : 'normal'];
    const top = (outfit, statFree = false) => {
      const { P, trav } = world();
      Object.assign(trav.ctx.settings, { fun });
      Object.assign(trav.ctx, { outfit: () => outfit, statFree: () => statFree });
      for (let i = 0; i < 6 * 60; i++) trav.groundStep(STEP, 0, trav.gait.sprint, grip, trav.gait.walk, true);
      return Math.hypot(P.vel.x, P.vel.z);
    };
    const air = (outfit) => {
      const { P, trav } = world();
      Object.assign(trav.ctx, { outfit: () => outfit, statFree: () => false });
      P.grounded = false;
      trav.steer(STEP, 0, 100, true);
      return P.vel.z;
    };
    assert.ok(Math.abs(top('none') - base.sprint) < 0.2, 'casual: ' + top('none'));
    assert.ok(Math.abs(top('bolt') / top('none') - 1.6) < 0.01, 'bolt +60%: ' + top('bolt'));
    assert.ok(Math.abs(top('web') / top('none') - 1.2) < 0.01, 'web +20%: ' + top('web'));
    assert.ok(Math.abs(top('bolt', true) - top('none')) < 1e-9, 'stat-free');
    assert.ok(Math.abs(air('web') / air('none') - 1.4) < 1e-9 && air('bolt') === air('none'), 'web air control +40%');
  }
});

check('letting go of sprint coasts down to walking pace; letting go of everything brakes to a stop', () => {
  for (const fun of [false, true]) {
    const walk = sprintRun(fun, 5, 'walk', 3), stop = sprintRun(fun, 5, 'stop', 3), G = walk.G;
    assert.ok(walk.at(5.2) > G.walk + 0.5, 'sprint release bleeds instead of snapping');
    assert.ok(Math.abs(walk.at(8) - G.walk) < 1e-6, 'settles at walking pace');
    assert.ok(stop.at(5.05) > 0.5, 'a hard stop is not instant');
    assert.ok(stop.at(5.25) < 0.5, 'a hard stop from a sprint takes about a quarter second: ' + stop.at(5.25).toFixed(2));
    assert.ok(stop.at(6.5) < 1e-3, 'and stops');
  }
});

check('a fast landing with no input plants within a couple of steps', () => {
  for (const fun of [false, true]) {
    const { P, trav } = world();
    trav.ctx.settings.fun = fun;
    P.vel.set(24, -12, 0);
    trav.fwdIn = trav.sideIn = 0;
    trav.touchdown(null);
    P.vel.y = 0;
    for (let i = 0; i < 2; i++) trav.groundStep(STEP, 0, 0, grip, trav.gait.walk, false);
    assert.ok(Math.hypot(P.vel.x, P.vel.z) < 3, 'planted: ' + Math.hypot(P.vel.x, P.vel.z).toFixed(2) + ' m/s after two steps');
    trav.fwdIn = 1;
    P.vel.set(24, -12, 0);
    trav.touchdown(null);
    assert.ok(P.vel.x > 20, 'holding a direction keeps the landing speed');
  }
});

check('felt surge: positive while speeding up, negative while braking, zero at a steady speed', () => {
  const { surge } = sprintRun(true, 5, 'stop', 2);
  assert.ok(surge(0.5) > 3, 'surge while building');
  assert.ok(Math.abs(surge(4.9)) < 0.5, 'steady at top speed');
  assert.ok(surge(5.3) < -3, 'negative while braking');
  assert.ok(Math.abs(surge(7)) < 0.1, 'settles once stopped');
});

console.log(checks + ' fixed-step checks passed');
