// Sports check: the pickup ball sim (activities/sports/sportball.js) on the fixed step ends in the same place at 30, 60,
// 144 Hz and a jittery 70-160 Hz; a shot into a goal fires the goal and settles in the net; shots off the frame, over
// the bar or into the side netting don't; kick assist bends a near miss in and leaves a wide one alone; and the
// last-touch-wins rule for the 'sportball' message picks one owner whatever order two touches arrive in. Basketball: soft aim
// and the power meter's mark, a release on the mark drops in at every rate, releases off it miss short, long or off the rim,
// the rim and backboard deflect, and a steal among several players goes to the first contact with per-player cooldowns.
// node tools/sports-check.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
const mem = new Map();
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const { FixedStep, STEP } = await src('core/fixedstep.js');
const { BALLS, KICK, SHOOT, CONTEST } = await src('activities/sports/sportsdata.js');
const { makeBall, launch, stepBall, kickVelocity, softAim, shotMark, makeChance, shotVelocity } = await src('activities/sports/sportball.js');
const { Sports } = await src('activities/sports/sports.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };
const K = BALLS.soccer, DEG = Math.PI / 180;

// A pitch on a gentle slope (1 m in 100 m), with a wall across it at x = -30, and a full-size goal on the line at x = 40.
const floor = (x) => x * 0.01;
const ray = (ax, ay, az, bx, by, bz) => (ax > -30 && bx <= -30 ? { t: (ax + 30) / (ax - bx), nx: 1, ny: 0, nz: 0 } : null);
const env = { floor, ray, surface: 'turf' };
const goal = (x, depth = 2, bar = 0.06) => ({ x, y: floor(x), z: 0, nx: 1, nz: 0, tx: 0, tz: 1, hw: 3.66 - 0.06, h: 2.44, depth, bar });
const GOALS = [goal(40)];

function play(rates, kick, seconds = 8, goals = GOALS, start = [0, 0]) {
  const b = makeBall(K, start[0], floor(start[0]) + K.r, start[1]);
  launch(b, ...kick);
  const clock = new FixedStep();
  let steps = 0, scored = null, t = 0, i = 0;
  while (t < seconds - 1e-9) {
    const dt = Math.min(rates(i++), seconds - t);
    t += dt;
    for (let n = clock.advance(dt); n > 0; n--) {
      steps++;
      const g = stepBall(b, STEP, env, goals);
      scored ||= g;
    }
  }
  return { b, steps, scored };
}

const fixed = (hz) => () => 1 / hz;
let seed = 7;
const jitter = () => {
  seed = (seed * 16807) % 2147483647;
  return 1 / (70 + (seed / 2147483647) * 90);
};

check('a kicked ball ends in the same place at 30, 60, 144 Hz and a jittery rate', () => {
  let compared = 0;
  for (const kick of [[-14, 6, 3], [9, 2.5, -4], [0.5, 9, 0.2]]) {
    const ref = play(fixed(60), kick);
    for (const rates of [fixed(30), fixed(144), jitter]) {
      const run = play(rates, kick);
      assert.ok(Math.abs(run.steps - ref.steps) <= 1, 'step counts agree');
      if (run.steps !== ref.steps) continue;
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) assert.ok(Math.abs(run.b[k] - ref.b[k]) < 1e-9, k + ' agrees: ' + run.b[k] + ' vs ' + ref.b[k]);
      assert.equal(run.b.asleep, ref.b.asleep);
      compared++;
    }
  }
  assert.ok(compared >= 6, 'compared runs: ' + compared);
});

check('a ball bounces off a wall instead of passing through it, then rolls to sleep', () => {
  const { b } = play(fixed(60), [-20, 0, 0], 16);
  assert.ok(b.x > -30, 'stopped at the wall: ' + b.x);
  assert.ok(b.asleep && b.rolling, 'asleep on the ground');
  assert.ok(Math.abs(b.y - floor(b.x) - K.r) < 1e-6, 'resting on the slope');
});

check('a shot along the ground into the goal fires it once and settles in the net', () => {
  const run = play(fixed(60), [25, 0, 1]);
  assert.equal(run.scored, GOALS[0]);
  const d = run.b.x - 40;
  assert.ok(d > 0 && d < 2, 'inside the net: ' + d);
  assert.ok(Math.hypot(run.b.vx, run.b.vz) < 1, 'the net took its pace');
});

check('a lofted shot under the bar scores at every frame rate', () => {
  const v = kickVelocity({ x: 15, z: 0 }, { x: 1, z: 0 }, -6 * DEG, 1, 0, GOALS);
  for (const rates of [fixed(30), fixed(60), fixed(144), jitter]) assert.ok(play(rates, [v.x, v.y, v.z], 6, GOALS, [15, 0]).scored, 'scored');
});

check('a shot over the bar, wide of the post or into the side netting does not score', () => {
  assert.equal(play(fixed(60), [20, 9, 0], 6, GOALS, [20, 0]).scored, null, 'over the bar');
  assert.equal(play(fixed(60), [20, 0, 3], 6, GOALS, [20, 3]).scored, null, 'wide');
  const side = play(fixed(60), [0.2, 0, 8], 4, GOALS, [41, -10]);
  assert.equal(side.scored, null, 'side netting');
  assert.ok(side.b.z < -3.6, 'kept out by the side netting: ' + side.b.z);
});

check('the crossbar knocks a ball back out', () => {
  const run = play(fixed(60), [18, 0, 0], 3, GOALS, [38, 0]);
  const b = makeBall(K, 39.5, 2.44 + floor(39.5), 0);
  launch(b, 12, 0, 0);
  b.y = 2.44 + 0.05 + floor(39.5);
  let scored = null;
  for (let i = 0; i < 60; i++) {
    const g = stepBall(b, STEP, env, GOALS);
    scored ||= g;
  }
  assert.equal(scored, null, 'no goal off the bar');
  assert.ok(b.vx < 0 || b.vy > 0, 'deflected');
  assert.ok(run.scored, 'a ground shot from the same spot goes in');
});

check('posts without a net (rugby uprights) count a ball through under the bar', () => {
  const uprights = [goal(40, 0, 0.07)];
  assert.ok(play(fixed(60), [20, 0, 0], 4, uprights, [20, 0]).scored);
  assert.equal(play(fixed(60), [20, 9, 0], 4, uprights, [20, 0]).scored, null);
});

check('a tap passes at 12 m/s and a full charge shoots at 28 m/s', () => {
  const tap = kickVelocity({ x: 0, z: 0 }, { x: 0, z: 1 }, -90 * DEG, 0, 0, []), full = kickVelocity({ x: 0, z: 0 }, { x: 0, z: 1 }, -90 * DEG, 1, 0, []);
  assert.ok(Math.abs(Math.hypot(tap.x, tap.y, tap.z) - KICK.pass) < 1e-9);
  assert.ok(Math.abs(Math.hypot(full.x, full.y, full.z) - KICK.full) < 1e-9);
  assert.ok(Math.abs(Math.atan2(tap.y, Math.hypot(tap.x, tap.z)) - KICK.loftMin * DEG) < 1e-9, 'lowest loft');
});

check('assist bends a kick just wide of the post in and leaves a wide one alone', () => {
  const from = { x: 20, z: 0 }, aim = (deg) => ({ x: Math.cos(deg * DEG), z: Math.sin(deg * DEG) });
  const post = Math.atan2(3.6, 20) / DEG;
  for (const off of [2, 6, 11]) {
    const v = kickVelocity(from, aim(post + off), -30 * DEG, 1, 0, GOALS);
    assert.ok(play(fixed(60), [v.x, v.y, v.z], 4, GOALS, [20, 0]).scored, off + '° wide is bent in');
  }
  const wide = kickVelocity(from, aim(post + 14), -30 * DEG, 1, 0, GOALS);
  assert.equal(play(fixed(60), [wide.x, wide.y, wide.z], 4, GOALS, [20, 0]).scored, null, '14° wide still misses');
  const centre = kickVelocity(from, aim(1), -30 * DEG, 1, 0, GOALS);
  assert.ok(Math.abs(Math.atan2(centre.z, centre.x) - 1 * DEG) < 1e-9, 'a kick on target is untouched');
  const behind = kickVelocity({ x: 45, z: 0 }, aim(170), -30 * DEG, 1, 0, GOALS);
  assert.ok(Math.abs(Math.atan2(behind.z, behind.x) - 170 * DEG) < 1e-9, 'no assist from behind the goal');
});

check('the last touch owns the ball whichever order two touches arrive in', () => {
  const make = (selfId) => {
    const s = Object.create(Sports.prototype), b = makeBall(K, 0, K.r, 0);
    const sent = [];
    Object.assign(b, { id: 0, venue: { x: 0, z: 0, ux: 1, uz: 0, L: 100, W: 60, goals: [] }, owner: null, epoch: 3, stamp: 100, last: 0, off: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } } });
    Object.assign(s, { balls: [b], time: 0, ctx: { selfId, net: { send: (type, d, to) => sent.push([type, d, to]) } } });
    return { s, b, sent };
  };
  const state = (epoch, stamp, x) => [0, epoch, stamp, x, K.r, 0, 1, 0, 0, 0];
  for (const order of [[['a', state(4, 200, 1)], ['b', state(4, 205, 2)]], [['b', state(4, 205, 2)], ['a', state(4, 200, 1)]]]) {
    const { s, b } = make('z');
    for (const [from, d] of order) s.placed(d, from);
    assert.equal(b.owner, 'b');
    assert.equal(b.x, 2);
  }
  const { s, b, sent } = make('a');
  Object.assign(b, { owner: 'self', epoch: 5, stamp: 300 });
  s.placed(state(4, 400, 9), 'c');
  assert.equal(b.owner, 'self', 'an older touch is refused');
  assert.equal(sent.at(-1)?.[2], 'c', 'and the sender is told the newer state');
  s.placed(state(6, 10, 9), 'c');
  assert.equal(b.owner, 'c', 'a newer touch takes it');
  s.placed([0, 7, 10, 500, 0, 0, 1, 0, 0, 0], 'd');
  assert.equal(b.owner, 'c', 'a state far off the pitch is dropped');
});

// A hoop at the origin facing the court at -x, its backboard 0.28 m behind the rim.
const B = BALLS.basketball, flat = { floor: () => 0, ray: () => null, surface: 'court' };
const HOOPS = [{ x: 0, y: 3.05, z: 0, r: 0.23, nx: -1, nz: 0, board: { x: 0.28, y: 3.38, z: 0, hw: 0.9, hh: 0.525, hd: 0.02 } }];
function shot(rates, from, v, seconds = 3) {
  const b = makeBall(B, from.x, from.y, from.z);
  launch(b, v.x, v.y, v.z);
  b.rolling = false;
  const clock = new FixedStep();
  let made = null, t = 0, i = 0;
  while (t < seconds - 1e-9) {
    const dt = Math.min(rates(i++), seconds - t);
    t += dt;
    for (let n = clock.advance(dt); n > 0; n--) {
      const g = stepBall(b, STEP, flat, [], HOOPS);
      made ||= g;
    }
  }
  return { b, made };
}
const toward = (x, z, deg = 0) => { const a = Math.atan2(-z, -x) + deg * DEG; return { x: Math.cos(a), z: Math.sin(a) }; };

const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
const onMark = (x, z) => shotMark(Math.hypot(x, z)).at;

check('soft aim takes a hoop near the centre of the view, in range and in front of the board', () => {
  const eye = { x: -6, y: 2.6, z: 0 }, at = (deg, up = 0) => { const a = deg * DEG, e = Math.atan2(3.05 - 2.6, 6) + up * DEG; return { x: Math.cos(a) * Math.cos(e), y: Math.sin(e), z: Math.sin(a) * Math.cos(e) }; };
  assert.equal(softAim(eye, at(0, -20), eye, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), HOOPS[0], 'looking down at the player from behind');
  assert.equal(softAim(eye, at(0), eye, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), HOOPS[0], 'dead centre');
  assert.equal(softAim(eye, at(SHOOT.cone - 2), eye, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), HOOPS[0], 'inside the cone');
  assert.equal(softAim(eye, at(0, SHOOT.tilt + 3), eye, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), null, 'looking over it');
  assert.equal(softAim(eye, at(SHOOT.cone + 3), eye, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), null, 'looking past it');
  const far = { x: -SHOOT.range - 1, y: 2.6, z: 0 };
  assert.equal(softAim(far, at(0), far, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), null, 'out of range');
  const behind = { x: 4, y: 2.6, z: 0 };
  assert.equal(softAim(behind, { x: -1, y: 0, z: 0 }, behind, HOOPS, SHOOT.cone, SHOOT.tilt, SHOOT.range), null, 'from behind the board');
});

check('the mark moves up and narrows with distance, so close shots are easy', () => {
  const near = shotMark(1.5), far = shotMark(9);
  assert.ok(near.at < far.at && near.tol > far.tol);
  assert.ok(makeChance(near.at + 0.12, near) > 0.85, 'a sloppy layup still mostly drops');
  assert.ok(makeChance(far.at + 0.12, far) < 0.4, 'the same miss from 9 m mostly is not');
  assert.ok(makeChance(far.at, far) > 0.9, 'a deep shot on the mark is good');
});

check('a release on the mark drops in from under the rim to 9 m at every frame rate, wherever the scatter lands', () => {
  for (const [x, z] of [[-1.5, 0.4], [-4.2, 0], [-6, 5.3], [-2, -3], [-8.6, -1.5]]) for (const sc of [0.5, 0, 0.999]) {
    const from = { x, y: 1.9, z }, v = shotVelocity(from, toward(x, z), 0, onMark(x, z), HOOPS[0], B, seq(sc, 0));
    for (const rates of [fixed(30), fixed(60), fixed(144), jitter]) assert.equal(shot(rates, from, v).made, HOOPS[0], 'made from ' + [x, z] + ' scatter ' + sc);
  }
});

check('a release far off the mark lands short or long, and an unlucky one near it rims out', () => {
  for (const x of [-2.5, -4.2, -6.5, -8.8]) {
    const from = { x, y: 1.9, z: 0 }, m = shotMark(-x);
    for (const p of [0, m.at - m.tol * 2.2, m.at + m.tol * 2.2, 1].filter((p) => p >= 0 && p <= 1 && Math.abs(p - m.at) > m.tol * SHOOT.edge)) {
      const run = shot(fixed(60), from, shotVelocity(from, toward(x, 0), 0, p, HOOPS[0], B, seq(0.5, 0)), 4);
      assert.equal(run.made, null, 'missed from ' + x + ' at ' + p.toFixed(2));
    }
  }
  let rimmed = 0, n = 0;
  for (const x of [-3, -5, -7]) for (const kind of [0.1, 0.5, 0.9]) for (const side of [0.2, 0.8]) {
    const from = { x, y: 1.9, z: 0 }, m = shotMark(-x);
    const run = shot(fixed(60), from, shotVelocity(from, toward(x, 0), 0, m.at + m.tol * 0.5, HOOPS[0], B, seq(0.5, 0.999, kind, side)), 4);
    n++;
    if (!run.made) rimmed++;
  }
  assert.ok(rimmed >= n * 0.75, rimmed + ' of ' + n + ' rim shots stayed out');
});

check('a throw with no hoop in aim is a plain throw from the meter, and a ball rising through the rim does not count', () => {
  const v = shotVelocity({ x: -4, y: 1.9, z: 0 }, toward(-4, 0, 40), 0, 1, null, B);
  assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - SHOOT.full) < 1e-9, 'a full plain throw');
  assert.equal(shot(fixed(60), { x: 0, y: 2.2, z: 0 }, { x: 0, y: 5, z: 0 }, 0.6).made, null, 'upward');
});

check('the rim and backboard turn a ball away', () => {
  const rim = shot(fixed(60), { x: -0.34, y: 4, z: 0 }, { x: 0, y: 0, z: 0 }, 1);
  assert.equal(rim.made, null, 'dropped on the rim');
  assert.ok(rim.b.x < -0.4, 'bounced off the front of the rim: ' + rim.b.x);
  const board = shot(fixed(60), { x: -2, y: 3.4, z: 0.6 }, { x: 6, y: 1, z: 0 }, 0.6);
  assert.ok(board.b.x < 0.28 - 0.12 && board.b.vx < 0, 'off the backboard');
});

check('among several players a steal goes to the first contact, and each player has their own cooldown', () => {
  const ids = ['h', 'a', 'b', 'c'], world = new Map(), queue = [];
  const avatar = { prop: null, detachFromHands() { this.prop = null; }, attachToHands(p) { this.prop = p; } };
  for (const [n, id] of ids.entries()) {
    const s = Object.create(Sports.prototype), b = makeBall(B, 0, 1.3, 0);
    Object.assign(b, { id: 0, venue: { x: 0, z: 0, ux: 1, uz: 0, L: 28, W: 15, goals: [], hoops: HOOPS, ring: [] }, owner: 'h', holder: 'h', epoch: 2, stamp: 50, last: 0, off: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } }, thrown: -Infinity });
    const player = { pos: { x: n * 0.5, y: 0, z: 0 }, vel: { x: 2, y: 0, z: 0 }, grounded: true };
    const ctx = {
      selfId: id, player, avatar: { ...avatar }, sound: {}, camera: { getWorldDirection: (v) => Object.assign(v, { x: 0, y: 0, z: -1 }) },
      state: () => 'play', busy: () => false,
      peers: () => ids.filter((o) => o !== id).map((o) => ({ id: o, state: { ...world.get(o).ctx.player.pos, speed: 2 } })),
      net: { send: (type, d, to) => queue.push([type, d, id, to]) },
    };
    Object.assign(s, { ctx, balls: [b], time: 10, held: null, tries: new Map(), gotAt: -Infinity, tryT: 0, hands: {}, bouncing: true, charging: null });
    world.set(id, s);
  }
  const H = world.get('h');
  Object.assign(H, { held: H.balls[0], gotAt: 0 });
  H.balls[0].owner = 'self';
  const deliver = () => {
    while (queue.length) {
      const [type, d, from, to] = queue.shift();
      for (const [id, s] of world) {
        if (id === from || (to && to !== id)) continue;
        if (type === 'sportsteal') s.contested(d, from);
        else if (type === 'sportgive') s.given(d, from);
        else if (type === 'sportball') s.placed(d, from);
      }
    }
  };
  const random = Math.random;
  try {
    Math.random = () => 0.1;
    for (const id of ['b', 'a', 'c']) world.get(id).attempt(world.get(id).balls[0], 0);
    deliver();
    for (const [id, s] of world) {
      const b = s.balls[0];
      assert.equal(b.holder, id === 'b' ? 'self' : 'b', id + ' sees b holding the ball');
      assert.equal(b.epoch, 3, id + ' agrees on the epoch');
    }
    assert.equal(world.get('b').held, world.get('b').balls[0]);
    assert.equal(H.held, null, 'the old holder let go');
    const Bs = world.get('b');
    world.get('a').attempt(world.get('a').balls[0], 0);
    deliver();
    assert.equal(Bs.held, Bs.balls[0], 'a new holder is safe for the grace period');
    Bs.time += CONTEST.grace + 0.1;
    Math.random = () => 0.9;
    world.get('c').attempt(world.get('c').balls[0], 0);
    deliver();
    assert.equal(Bs.held, Bs.balls[0], 'a failed roll keeps the ball');
    Math.random = () => 0.1;
    world.get('c').attempt(world.get('c').balls[0], 0);
    deliver();
    assert.equal(Bs.held, Bs.balls[0], 'c is on cooldown');
    Bs.time += 0.1;
    world.get('h').attempt(world.get('h').balls[0], 0);
    deliver();
    assert.equal(world.get('h').held, world.get('h').balls[0], 'h, with its own cooldown, takes it back');
    for (const s of world.values()) assert.equal(s.balls[0].epoch, 4);
  } finally {
    Math.random = random;
  }
});

console.log('sports-check: ' + checks + ' checks OK');
