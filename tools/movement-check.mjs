import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(threeURL) + ' : s, c); }'));
const any = new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any,
  apply: () => any, construct: () => any, set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
const THREE = await import(threeURL);
const { Traverse } = await import('../src/player/traverse.js');
const { SpeedFx } = await import('../src/render/speedfx.js');
const { CameraRig } = await import('../src/player/camera.js');
const { GAIT } = await import('../src/player/movedata.js');
const { FixedStep, STEP } = await import('../src/core/fixedstep.js');
let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };
const near = (a, b, epsilon = 1e-9) => assert.ok(Math.abs(a - b) < epsilon, `${a} vs ${b}`);
function walker(fun = false) {
  const trav = Object.create(Traverse.prototype);
  trav.P = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  trav.ctx = { settings: { fun } };
  return trav;
}
function run(trav, seconds, { sprint = true, x = 0, z = 1, scale = 1, grip = 14 } = {}) {
  const G = trav.gait, speed = (sprint ? G.sprint : G.walk) * scale;
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    trav.groundStep(STEP, x * speed, z * speed, grip, sprint ? G.walk * scale : 0);
    trav.P.pos.addScaledVector(trav.P.vel, STEP);
  }
  return trav.P.vel.length();
}
for (const fun of [false, true]) {
  const G = GAIT[fun ? 'fun' : 'normal'];
  check(`${fun ? 'Fun' : 'standard'} sprint builds nonlinearly over seconds`, () => {
    const trav = walker(fun), speeds = [];
    for (let i = 0; i < 8; i++) speeds.push(run(trav, 0.5));
    assert.ok(speeds[0] > G.walk * 0.95 && speeds[0] < G.walk + (G.sprint - G.walk) * 0.2);
    assert.ok(speeds[1] < G.sprint * 0.9);
    assert.ok(speeds[2] - speeds[1] > speeds[1] - speeds[0], 'buildup accelerates after its opening');
    near(speeds.at(-1), G.sprint, 0.002);
    console.log('    speed every 0.5 s: ' + speeds.map((s) => s.toFixed(2)).join(', '));
  });
  check(`${fun ? 'Fun' : 'standard'} walk, braking and turning stay responsive`, () => {
    const trav = walker(fun);
    near(run(trav, 0.25, { sprint: false }), G.walk * (1 - Math.exp(-14 * 0.25)));
    run(trav, 4);
    run(trav, 0.25, { sprint: false });
    assert.ok(trav.P.vel.z < G.walk + (G.sprint - G.walk) * 0.04);
    run(trav, 4);
    run(trav, 0.5, { x: 1, z: 0 });
    assert.ok(trav.P.vel.x < G.walk + (G.sprint - G.walk) * 0.2 && Math.abs(trav.P.vel.z) < 0.02);
    run(trav, 4);
    run(trav, 0.5, { z: -1 });
    assert.ok(trav.P.vel.z < -G.walk * 0.95 && -trav.P.vel.z < G.walk + (G.sprint - G.walk) * 0.2);
    trav.groundStep(0.25, 0, 0, 14);
    assert.ok(trav.P.vel.length() < G.walk * 0.04);
    trav.P.vel.set(0, 0, 0);
    assert.ok(run(trav, 0.5) < G.walk + (G.sprint - G.walk) * 0.2, 'collision cannot bank sprint buildup');
  });
  check(`${fun ? 'Fun' : 'standard'} terrain scaling and air momentum are preserved`, () => {
    const trav = walker(fun);
    near(run(trav, 5, { scale: 0.48, grip: 6 }), G.sprint * 0.48, 0.002);
    trav.P.vel.set(0, 0, G.sprint * 1.4);
    trav.steer(STEP, 0, G.walk, false);
    near(trav.P.vel.z, G.sprint * 1.4);
    trav.steer(STEP, G.walk, 0, true);
    near(trav.P.vel.length(), G.sprint * 1.4);
    assert.ok(trav.P.vel.x > 0);
  });
}
const rates = [() => 1 / 30, () => 1 / 60, () => 1 / 144, (i) => 1 / (70 + (i * 37 % 91))];
check('real sprint simulation matches at 30, 60, 144 Hz and jitter', () => {
  const results = rates.map((frame) => {
    const trav = walker(true), clock = new FixedStep();
    let steps = 0;
    for (let frameNo = 0; steps < 360; frameNo++) {
      for (let n = clock.advance(frame(frameNo)); n > 0 && steps < 360; n--, steps++) {
        const x = steps >= 120 && steps < 240 ? 1 : 0, z = steps < 120 ? 1 : steps < 240 ? 0 : -1;
        run(trav, STEP, { sprint: steps < 300, x, z });
      }
    }
    return [...trav.P.pos.toArray(), ...trav.P.vel.toArray()];
  });
  for (const r of results) r.forEach((v, i) => near(v, results[0][i]));
});
function effect() {
  const fx = new SpeedFx(), pos = new THREE.Vector3(), velocity = new THREE.Vector3();
  const step = (dt, vel, options = {}) => {
    velocity.set(...vel);
    pos.addScaledVector(velocity, dt);
    fx.update(dt, pos, { on: true, level: 'full', velocity, ...options });
    return fx.fov;
  };
  step(STEP, [0, 0, 0]);
  return { fx, pos, step };
}
check('FOV responds from zero, contracts on braking and settles at cruise', () => {
  const { fx, step } = effect();
  assert.ok(step(STEP, [0, 0, 0.1]) > 0);
  assert.equal(fx.amt, 0);
  for (let i = 1; i <= 60; i++) step(STEP, [0, 0, i / 10]);
  assert.ok(fx.fov > 0.8 && fx.fov < 3);
  for (let i = 0; i < 180; i++) step(STEP, [0, 0, 6]);
  near(fx.fov, 0, 1e-6);
  for (let i = 59; i >= 0; i--) step(STEP, [0, 0, i / 10]);
  assert.ok(fx.fov < -0.8 && fx.fov > -3);
});
check('direction changes trigger FOV without changing speed', () => {
  const { fx, step } = effect();
  for (let i = 0; i < 180; i++) step(STEP, [0, 0, 10]);
  for (let i = 1; i <= 60; i++) step(STEP, [10 * Math.sin(i / 60), 0, 10 * Math.cos(i / 60)]);
  assert.ok(fx.fov > 0.4 && fx.fov < 3);
  for (let i = 0; i < 180; i++) step(STEP, [10 * Math.sin(1), 0, 10 * Math.cos(1)]);
  near(fx.fov, 0, 1e-6);
});
check('speedlines and blur remain off through 90 km/h, independent of FOV', () => {
  const { fx, step } = effect();
  for (let i = 0; i < 300; i++) step(STEP, [0, 0, 25]);
  assert.equal(fx.amt, 0);
  near(fx.fov, 0, 1e-6);
  for (let i = 0; i < 300; i++) step(STEP, [0, 0, 25.1]);
  assert.ok(fx.amt > 0, 'even just above 90 km/h activates the overlay');
  for (let i = 0; i < 300; i++) step(STEP, [0, 0, 40]);
  assert.ok(fx.amt > 0.1);
  near(fx.fov, 0, 1e-6);
});
check('disabled, low and reduced-motion settings, warps and hitches are safe', () => {
  for (const options of [{ on: false }, { level: 'off' }, { reduced: true }]) {
    const { fx, step } = effect();
    for (let i = 0; i < 60; i++) step(STEP, [0, 0, 50]);
    step(STEP, [0, 0, 60], options);
    assert.equal(fx.fov, 0);
    assert.equal(fx.amt, 0);
  }
  const full = effect(), low = effect();
  for (let i = 0; i < 120; i++) {
    full.step(STEP, [0, 0, i / 2]);
    low.step(STEP, [0, 0, i / 2], { level: 'low' });
  }
  near(full.fx.fov / 2, low.fx.fov);
  near(full.fx.amt / 2, low.fx.amt);
  full.pos.x += 100;
  full.step(STEP, [0, 0, 0]);
  assert.equal(full.fx.fov, 0);
  assert.equal(full.fx.amt, 0);
  full.step(0.5, [0, 0, 100]);
  assert.equal(full.fx.fov, 0);
  assert.equal(full.fx.amt, 0);
});
check('acceleration camera response is consistent across render frame rates', () => {
  const results = rates.map((frame) => {
    const { fx, step } = effect();
    let t = 0, peak = 0;
    for (let i = 0; t < 3; i++) {
      const dt = Math.min(frame(i), 3 - t);
      t += dt;
      step(dt, [0, 0, Math.min(t, 1) * 8]);
      peak = Math.max(peak, fx.fov);
    }
    return { peak, settled: fx.fov };
  });
  for (const r of results) {
    near(r.peak, results[1].peak, 0.04);
    near(r.settled, 0, 1e-5);
  }
});
check('fixed-step velocity samples keep camera feedback stable between renders', () => {
  const results = rates.map((frame) => {
    const trav = walker(true), clock = new FixedStep(), fx = new SpeedFx();
    fx.update(STEP, trav.P.pos, { on: true, level: 'full', velocity: trav.P.vel });
    let elapsed = 0, peak = 0;
    for (let i = 0; elapsed < 6; i++) {
      const dt = Math.min(frame(i), 6 - elapsed);
      elapsed += dt;
      for (let n = clock.advance(dt); n > 0; n--) run(trav, STEP);
      fx.update(dt, trav.P.pos, { on: true, level: 'full', velocity: trav.P.vel });
      peak = Math.max(peak, fx.fov);
    }
    return { peak, settled: fx.fov };
  });
  for (const r of results) {
    near(r.peak, results[1].peak, 0.08);
    near(r.settled, 0, 1e-6);
  }
});
function cameraRig(fp, kick, blocked = false) {
  const avatar = { w: { ground: 1, wallrun: 0 }, tag: {}, land: 0, setVisible() {}, hide() {} };
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1000);
  const ctx = {
    camera, cam: { shoulder: 1, view: 0, yaw: 0, pitch: 0, ads: 0 }, views: [{ fp, dist: 5, side: 0 }],
    player: { pos: new THREE.Vector3(0, 100, 0), vel: new THREE.Vector3(), heading: 0, grounded: true },
    bike: {}, avatar, interiors: { inside: false }, paintball: {}, settings: { fov: 65, shake: false }, baseFov: 65,
    killcam: {}, vehicles: { cockpit() {} }, state: () => 'play', selfie: () => false, rolling: () => false, flip: () => 0,
    speedFov: () => kick,
  };
  const rig = new CameraRig(ctx);
  rig.follow = () => rig.eye.set(0, 101.67, 0);
  rig.ground = () => 99;
  rig.blocked = () => blocked ? 0 : 1;
  rig.update(STEP);
  return { camera, rig };
}
check('camera applies signed FOV and bounded, collision-tested dolly offsets', () => {
  for (const fp of [true, false]) {
    const base = cameraRig(fp, 0), wide = cameraRig(fp, 3), narrow = cameraRig(fp, -3);
    near(wide.camera.fov, 68);
    near(narrow.camera.fov, 62);
    assert.ok(wide.camera.position.distanceTo(base.camera.position) <= (fp ? 0.076 : 0.451));
    assert.ok(narrow.camera.position.distanceTo(base.camera.position) <= (fp ? 0.076 : 0.451));
    const wall = cameraRig(fp, 3, true);
    assert.ok(wall.camera.position.distanceTo(fp ? wall.rig.eye : wall.rig.target) <= (fp ? 1e-9 : 0.301));
  }
});
console.log(checks + ' movement checks passed');
