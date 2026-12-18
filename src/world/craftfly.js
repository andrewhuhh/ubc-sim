// The aircraft's flight model (world/craftdata.js FLIGHT): pure maths the pilot's client steps in its fixed step
// (player/pilot.js) and tools/craft-check.mjs flies in Node. No three, no DOM. The client hands in the world through
// env = { surface(x, z) -> { h, water }, hit(s) -> contact | null }: the ground or water height under a point and
// whether it is water, and the deepest overlap of the craft with anything solid ({ nx, ny, nz, depth }, the normal
// pointing out of the obstacle; contact() below builds it from trees, boxes, players, vehicles and other craft).
//
// State: s = { i, x, y, z, a, pitch, roll, vx, vy, vz, w, throttle, onWater, onGround, stall, shock, stuck, ... }:
// craft i's origin (as craftdata.js toWorld draws it), heading a in (−π, π], pitch (+ nose down) and roll (+ lifts
// the craft's left side, +x: a bank to the right), world velocity m/s and turn rate w rad/s (+ turns the nose toward
// the craft's left, as a grows; a right turn is negative). Input: { c0, c1, c2, c3 } in −1..1.
// - Floatplane: c0 the elevator (+1 W, nose down), c1 the bank (+1 D, right; the rudder on water), c2 the throttle
//   lever (+1 Shift up, −1 C down; the throttle stays where it is left).
// - Helicopter: c0 the cyclic (+1 W, forward), c1 the pedals (+1 D, yaw right, banking with speed), c2 the
//   collective (+1 Space up, −1 C down). Hands off, it hovers level.
// Everything runs in whole STEP ticks (stepCraft keeps the remainder), so 30, 60 and 144 Hz fly the same.
// A collision never ends a flight: the craft is pushed out, loses its speed into the obstacle and levels itself
// (RECOVER); stuck in something or upside down for STUCK s, it rights itself where it is.
import { STEP, MAX_STEPS } from '../core/fixedstep.js';
import { CRAFTS, SHAPE, FLIGHT, FLOAT, HELI, SKY, restOn, toWorld } from './craftdata.js';

const G = 9.81, TAU = Math.PI * 2;

/**
 * Handling. Floatplane: full-throttle `thrust` (m/s²) against air drag that tops out at FLIGHT.top; on the water a
 * hull drag `hull` per m/s to taxi speed, then the plow hump `hump` that full throttle climbs over onto the step
 * (`step` from `plane` m/s), capped at `water` × rotate unless the pilot pulls back; `rudder` the water turn rate
 * per FLIGHT.turn, `scrape` the deceleration on land. Rates in rad/s: `pitchRate`, `rollRate`, `trim` (hands-off
 * pitch back to the held pitch), `drop` (the nose falling in a stall); `hold` the steepest pitch (rad, either way) the
 * elevator leaves held when let go (steeper trims back to level); `flare` the height (m) over the surface under which,
 * the elevator not pushed, the nose comes up to at most `flarePitch` at `flareRate` and the sink eases to `flareSink` m/s; `turn` how
 * much harder than a coordinated turn a bank turns it. Helicopter: `accel`/`brake` forward, `stop` the cyclic
 * held against the motion, `side` the sideways drag, `carry` the share of a yaw the velocity turns with and `slip`
 * the sideways speed's time constant (s), both at full share from `coord` m/s forward, `lift` the vertical
 * acceleration, `yawAcc` rad/s², `cushion` the ground effect's height in rotor radii, `hover` the height kept over
 * ground it may not set down on.
 */
export const FLY = {
  plane: { thrust: 6.5, hull: 0.36, hump: 3.9, plane: 14, step: 2.4, water: 1.15, throttle: 0.6, rudder: 1, scrape: 6, pitchRate: 0.4, rollRate: 1.4, trim: 0.25, drop: 0.35, hold: 0.15, flare: 4.5, flarePitch: 0.08, flareRate: 1, flareSink: 2.4, vAcc: 7, side: 3, turn: 2.5 },
  heli: { accel: 5, brake: 3.5, stop: 11, side: 2, carry: 0.6, slip: 0.35, coord: 12, lift: 8, yawAcc: 3, attRate: 1.5, cushion: 1.5, hover: 0.4 },
  /** A collision's bounce (restitution) and the seconds of RECOVER that follow, when the craft levels itself. */
  bounce: 0.25, recover: 0.8,
  /** Meeting anything faster than this (m/s) closes the floatplane's throttle. */
  crash: 8,
  /** In contact or upside down this long (s), the craft rights itself in place. */
  stuck: 2,
  /** Foliage (env.brush): never holds a craft up; it eases the craft toward the clearance at up to `push` m/s² and drags its horizontal speed by `drag` /s, both at full share. */
  leaf: { push: 4, drag: 0.8 },
};
export { STEP };

/** Heading wrapped to (−π, π]. */
export function wrap(a) {
  const w = a - TAU * Math.floor((a + Math.PI) / TAU);
  return w <= -Math.PI ? w + TAU : w;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

/** A new flight state for craft i at pose p ({ x, y, z, a, pitch, roll }); a y that is not finite rests it on the surface under it. */
export function newCraft(i, p, env) {
  const sf = env.surface(p.x, p.z), y = Number.isFinite(p.y) ? p.y : restOn(i, sf.h, sf.water);
  const floor = restOn(i, sf.h, sf.water), resting = y <= floor + 0.05;
  return {
    i, kind: CRAFTS[i].kind, x: p.x, y: Math.max(y, floor), z: p.z, a: wrap(p.a || 0), pitch: p.pitch || 0, roll: p.roll || 0,
    vx: 0, vy: 0, vz: 0, w: 0, throttle: 0, trim: 0, onWater: resting && sf.water, onGround: resting && !sf.water, stall: false,
    shock: 0, stuck: 0, hits: 0, contact: false, g: floor, acc: 0, alpha: 0, n: 0,
  };
}

/** The height craft s's origin rests at over the surface under it: what the pilot reports as `g`. */
export const groundOf = (s, env) => {
  const sf = env.surface(s.x, s.z);
  return restOn(s.i, sf.h, sf.water);
};

/** The steepest rise over run under the helicopter's skids, from the surface 2 m around (x, z). */
export function slopeUnder(env, x, z, r = 2) {
  const n = env.surface(x, z - r).h, so = env.surface(x, z + r).h, e = env.surface(x + r, z).h, w = env.surface(x - r, z).h;
  return Math.max(Math.abs(n - so), Math.abs(e - w)) / (2 * r);
}

/**
 * Steps craft s by dt seconds of frame time: as many whole STEP ticks as have built up (at most MAX_STEPS), keeping
 * the remainder in s.acc and the share of a tick left in s.alpha for drawing between ticks. Returns the ticks run.
 */
export function stepCraft(s, dt, input, env) {
  s.acc += Math.max(0, Number.isFinite(dt) ? dt : 0);
  let n = Math.floor(s.acc / STEP + 1e-6);
  if (n > MAX_STEPS) {
    n = MAX_STEPS;
    s.acc = n * STEP;
  }
  s.acc -= n * STEP;
  s.alpha = clamp(s.acc / STEP, 0, 1);
  for (let k = 0; k < n; k++) tickCraft(s, input, env);
  return n;
}

const _keep = {};
const KEYS = ['x', 'y', 'z', 'a', 'pitch', 'roll', 'vx', 'vy', 'vz', 'w', 'throttle'];

/** One STEP tick of craft s. */
export function tickCraft(s, input, env) {
  for (const k of KEYS) _keep[k] = s[k];
  const c0 = clamp(+input?.c0 || 0, -1, 1), c1 = clamp(+input?.c1 || 0, -1, 1), c2 = clamp(+input?.c2 || 0, -1, 1);
  const k = s.shock > 0 ? 0.3 : 1, sf = env.surface(s.x, s.z), floor = restOn(s.i, sf.h, sf.water);
  if (s.kind === FLOAT) plane(s, c0 * k, c1 * k, c2, sf, floor);
  else heli(s, c0 * k, c1 * k, c2, sf, floor, env);
  const px = s.x, py = s.y, pz = s.z;
  s.x += s.vx * STEP;
  s.y += s.vy * STEP;
  if (s.y > SKY.ceiling - 20) { s.y = SKY.ceiling - 20; s.vy = Math.min(0, s.vy); }
  s.z += s.vz * STEP;
  s.a = wrap(s.a + s.w * STEP);
  surface(s, env, px, py, pz);
  collide(s, env);
  brush(s, env);
  limit(s);
  if (!KEYS.every((key) => Number.isFinite(s[key]))) {
    for (const key of KEYS) s[key] = Number.isFinite(_keep[key]) ? _keep[key] : 0;
    s.vx = s.vy = s.vz = s.w = 0;
  }
  const upset = Math.abs(s.roll) > Math.PI / 2 || Math.abs(s.pitch) > Math.PI / 2;
  s.stuck = s.contact || upset ? s.stuck + STEP : 0;
  if (s.stuck >= FLY.stuck) right(s, env);
  s.shock = Math.max(0, s.shock - STEP);
  s.g = groundOf(s, env);
  s.n++;
}

/** Forward and sideways (toward the craft's left, +x) speeds of s. */
function split(s) {
  const fx = Math.sin(s.a), fz = Math.cos(s.a);
  return [s.vx * fx + s.vz * fz, s.vx * fz - s.vz * fx];
}
function join(s, u, v) {
  const fx = Math.sin(s.a), fz = Math.cos(s.a);
  s.vx = fx * u + fz * v;
  s.vz = fz * u - fx * v;
}

function plane(s, c0, c1, c2, sf, floor) {
  const F = FLIGHT[FLOAT], P = FLY.plane, dt = STEP, k = P.thrust / (F.top * F.top);
  s.throttle = clamp(s.throttle + c2 * P.throttle * dt, 0, 1);
  let [u, v] = split(s);
  const thrust = s.throttle * P.thrust;
  s.stall = false;
  if (s.onWater) {
    const water = u <= F.taxi ? P.hull * u : u < P.plane ? P.hump : P.step;
    u = clamp(u + (thrust - water * Math.sign(u) - k * u * Math.abs(u)) * dt, -2, F.rotate * P.water);
    const lift = c0 < 0 && u >= F.rotate;
    const plow = u > F.taxi * 0.8 && u < P.plane;
    s.pitch = toward(s.pitch, lift ? c0 * F.pitch * 0.5 : plow ? -0.06 : 0, 0.5 * dt);
    s.roll = toward(s.roll, 0, P.rollRate * dt);
    s.w = toward(s.w, -c1 * F.turn * P.rudder * clamp(Math.abs(u) / 4, 0, 1) * (u > P.plane ? 0.5 : 1), 2 * dt);
    s.vy = lift && s.pitch < -0.05 ? Math.min(F.climb, -u * Math.sin(s.pitch)) : 0;
    s.trim = 0;
    if (s.vy > 0) s.onWater = false;
    v *= Math.exp(-P.side * 2 * dt);
  } else if (s.onGround) {
    u = toward(u, 0, P.scrape * dt);
    s.w = toward(s.w, -c1 * 0.2 * clamp(Math.abs(u) / 3, 0, 1), 2 * dt);
    s.pitch = toward(s.pitch, 0, P.rollRate * dt);
    s.roll = toward(s.roll, 0, P.rollRate * dt);
    s.vy = 0;
    v *= Math.exp(-P.side * 3 * dt);
  } else {
    const flare = c0 <= 0 && s.shock <= 0 && s.y - floor < P.flare;
    if (s.shock > 0) s.trim = 0;
    if (u < F.stall && !flare) {
      s.stall = true;
      s.pitch = toward(s.pitch, F.pitch * 0.8, P.drop * dt);
    } else {
      s.pitch += c0 * P.pitchRate * dt;
      if (c0) s.trim = Math.abs(s.pitch) <= P.hold ? s.pitch : 0;
      else s.pitch = toward(s.pitch, s.shock > 0 ? 0 : s.trim, (s.shock > 0 ? 1.2 : P.trim) * dt);
    }
    if (flare && s.pitch > P.flarePitch) s.pitch = toward(s.pitch, P.flarePitch, P.flareRate * dt);
    s.pitch = clamp(s.pitch, -F.pitch, F.pitch) === s.pitch ? s.pitch : toward(s.pitch, clamp(s.pitch, -F.pitch, F.pitch), 2 * dt);
    s.roll = toward(s.roll, s.shock > 0 ? 0 : c1 * F.bank, P.rollRate * dt);
    u = clamp(u + (thrust - k * u * Math.abs(u) + G * Math.sin(s.pitch) * 0.5) * dt, s.shock > 0 ? -F.stall : 0, F.top);
    let vy = -u * Math.sin(s.pitch);
    if (u < F.stall) vy -= ((F.stall - u) / F.stall) * F.sink * 1.5;
    if (flare) vy = Math.max(vy, -P.flareSink);
    s.vy = toward(s.vy, clamp(vy, -F.sink, F.climb), P.vAcc * dt);
    s.w = clamp(-(P.turn * G * Math.tan(clamp(s.roll, -1.2, 1.2))) / Math.max(u, F.stall), -F.turn, F.turn);
    v *= Math.exp(-P.side * dt);
  }
  join(s, u, v);
}

function heli(s, c0, c1, c2, sf, floor, env) {
  const F = FLIGHT[HELI], H = FLY.heli, dt = STEP, R = SHAPE[HELI].sweep[0][3];
  let [u, v] = split(s);
  let vyT = c2 >= 0 ? c2 * F.climb : c2 * F.sink;
  const agl = s.y - floor, cush = H.cushion * R;
  if (agl < cush) vyT = Math.max(vyT, -F.sink * Math.max(0.15, agl / cush));
  if (s.onGround) {
    if (vyT > 0.5) s.onGround = false;
    else {
      s.vx = s.vy = s.vz = s.w = 0;
      s.pitch = toward(s.pitch, 0, H.attRate * dt);
      s.roll = toward(s.roll, 0, H.attRate * dt);
      s.throttle = 0;
      return;
    }
  }
  s.vy = toward(s.vy, vyT, H.lift * dt);
  const uT = c0 >= 0 ? c0 * F.top : c0 * F.top * 0.35;
  const against = c0 * u < 0, rate = against ? H.brake + (H.stop - H.brake) * Math.abs(c0) : Math.abs(uT) > Math.abs(u) && Math.sign(uT || 1) === Math.sign(u || uT || 1) ? H.accel : H.brake;
  u = toward(u, against ? 0 : uT, rate * dt);
  s.w = toward(s.w, -c1 * F.yaw, H.yawAcc * dt);
  const co = clamp(Math.abs(u) / H.coord, 0, 1), turn = H.carry * co * s.w * dt;
  v = toward(v, 0, H.side * dt) * Math.exp(-(co * dt) / H.slip);
  if (turn) {
    const c = Math.cos(turn), sn = Math.sin(turn);
    [u, v] = [u * c - v * sn, u * sn + v * c];
  }
  s.pitch = toward(s.pitch, s.shock > 0 ? 0 : clamp(c0 * F.pitch + (uT - u) * 0.01, -F.pitch, F.pitch), H.attRate * dt);
  s.roll = toward(s.roll, s.shock > 0 ? 0 : c1 * F.bank * clamp(Math.abs(u) / 12, 0, 1), H.attRate * dt);
  s.throttle = clamp(0.5 + c2 * 0.5, 0, 1);
  join(s, u, v);
}

/** Water, ground and terrain under s after it moved from (px, py, pz). */
function surface(s, env, px, py, pz) {
  const F = FLIGHT[s.kind], sf = env.surface(s.x, s.z), floor = restOn(s.i, sf.h, sf.water);
  s.contact = false;
  if (s.onWater || s.onGround) {
    if (s.kind === FLOAT) {
      s.onWater = sf.water;
      s.onGround = !sf.water;
      if (floor - py > 1.2) return wall(s, env, px, pz);
    }
    s.y = floor;
    s.vy = 0;
    return;
  }
  if (s.kind === HELI && s.y < floor + FLY.heli.hover && s.y > floor - 2 && (sf.water || slopeUnder(env, s.x, s.z) > F.slope)) {
    s.y = floor + FLY.heli.hover;
    s.vy = Math.max(s.vy, 0);
    return;
  }
  if (s.y > floor) return;
  if (floor - py > 2) return wall(s, env, px, pz);
  const sink = -s.vy;
  if (s.kind === FLOAT) {
    const sane = s.pitch > -F.pitch * 0.95 && s.pitch < 0.15;
    s.y = floor;
    if (sink <= (sf.water ? F.touch : F.touch * 1.5) && sane) {
      s.vy = 0;
      s.onWater = sf.water;
      s.onGround = !sf.water;
      s.pitch = Math.min(s.pitch, 0);
      return;
    }
    s.vy = Math.min(F.climb, Math.abs(s.vy) * 0.35);
    s.pitch = 0;
    s.roll = 0;
    const [u, v] = split(s);
    join(s, u * 0.7, v * 0.5);
    s.shock = FLY.recover;
    s.hits++;
    return;
  }
  const can = !sf.water && slopeUnder(env, s.x, s.z) <= F.slope;
  if (!can) {
    s.y = floor + FLY.heli.hover;
    s.vy = Math.max(s.vy, 0);
    return;
  }
  s.y = floor;
  if (sink <= F.touch) {
    s.onGround = true;
    s.vx = s.vy = s.vz = s.w = 0;
    return;
  }
  s.vy = Math.abs(s.vy) * 0.25;
  s.vx *= 0.5;
  s.vz *= 0.5;
  s.shock = FLY.recover;
  s.hits++;
}

/** Terrain rose into the craft's path: it stops at the face, bounces back and levels itself. */
function wall(s, env, px, pz) {
  s.x = px;
  s.z = pz;
  if (s.onWater || s.onGround) {
    const o = env.surface(px, pz);
    s.onWater = o.water;
    s.onGround = !o.water;
    s.y = restOn(s.i, o.h, o.water);
  }
  const [u, v] = split(s);
  if (u > FLY.crash) s.throttle = 0;
  join(s, -Math.max(0, u) * FLY.bounce, v * 0.5);
  s.shock = FLY.recover;
  s.contact = true;
  s.hits++;
}

const _h = { nx: 0, ny: 0, nz: 0, depth: 0 };
/** Pushes s out of whatever env.hit reports (up to three times a tick) and takes its speed into the obstacle away. */
function collide(s, env) {
  if (!env.hit) return;
  for (let n = 0; n < 3; n++) {
    const h = env.hit(s);
    if (!h || !(h.depth > 1e-4) || ![h.nx, h.ny, h.nz].every(Number.isFinite)) return;
    const l = Math.hypot(h.nx, h.ny, h.nz) || 1, nx = h.nx / l, ny = h.ny / l, nz = h.nz / l, d = Math.min(h.depth, 3);
    s.x += nx * d;
    s.y += ny * d;
    s.z += nz * d;
    const vn = s.vx * nx + s.vy * ny + s.vz * nz;
    if (vn < 0) {
      if (-vn > FLY.crash) s.throttle = 0;
      const j = (1 + FLY.bounce) * vn;
      s.vx -= j * nx;
      s.vy -= j * ny;
      s.vz -= j * nz;
      s.vx *= 0.7;
      s.vz *= 0.7;
    }
    if (ny > 0.7 && s.kind === HELI && Math.abs(s.vy) <= FLIGHT[HELI].touch) {
      s.vy = 0;
    }
    s.w *= 0.5;
    s.shock = FLY.recover;
    s.contact = true;
    s.hits++;
    s.onWater = s.onGround = false;
  }
}

/** Foliage the craft is in (env.brush: { x, z, w }, the way out and how deep in, 0..1) eases it toward the clearance and slows it sideways, never up or down. */
function brush(s, env) {
  const b = env.brush?.(s);
  if (!b || !(b.w > 0)) return;
  const L = FLY.leaf, w = Math.min(1, b.w), l = Math.hypot(b.x, b.z);
  if (l > 1e-6) {
    s.vx += (b.x / l) * L.push * w * STEP;
    s.vz += (b.z / l) * L.push * w * STEP;
  }
  const k = Math.exp(-L.drag * w * STEP);
  s.vx *= k;
  s.vz *= k;
}

/** Keeps s inside its FLIGHT limits whatever pushed it. */
function limit(s) {
  const F = FLIGHT[s.kind], top = F.top, sp = Math.hypot(s.vx, s.vz);
  if (sp > top) {
    s.vx *= top / sp;
    s.vz *= top / sp;
  }
  s.vy = clamp(s.vy, -F.sink, F.climb);
  const turn = s.kind === FLOAT ? F.turn : F.yaw;
  s.w = clamp(s.w, -turn, turn);
}

/** Rights s where it is: level, still, resting on the surface under it or just above an obstacle it was stuck in. */
function right(s, env) {
  const sf = env.surface(s.x, s.z), floor = restOn(s.i, sf.h, sf.water);
  s.pitch = s.roll = s.trim = 0;
  s.vx = s.vy = s.vz = s.w = 0;
  s.stuck = 0;
  s.shock = 0;
  s.throttle = 0;
  if (s.contact) s.y += 2;
  if (s.y <= floor + 0.5) {
    s.y = floor;
    s.onWater = s.kind === FLOAT && sf.water;
    s.onGround = !s.onWater && (s.kind === FLOAT || (!sf.water && slopeUnder(env, s.x, s.z) <= FLIGHT[HELI].slope));
    if (s.kind === HELI && !s.onGround) s.y = floor + FLY.heli.hover;
  }
  s.righted = (s.righted || 0) + 1;
}

// Collision envelopes. Each kind's hull boxes (SHAPE.hull) as craft-local spheres [lx, ly, lz, r] that cover them,
// and its sweep discs (rotor, propeller) as flat discs; contact() meets them with the client's obstacles.

function cover(box, out) {
  const [x0, y0, z0, x1, y1, z1] = box, h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  const ord = [0, 1, 2].sort((p, q) => h[p] - h[q]);
  const r = Math.max(h[ord[0]], Math.min(h[ord[1]], 0.6), 0.15);
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const n1 = Math.max(1, Math.ceil((2 * h[ord[1]]) / (r * 1.3))), n2 = Math.max(1, Math.ceil((2 * h[ord[2]]) / (r * 1.3)));
  for (let a = 0; a < n1; a++) for (let b = 0; b < n2; b++) {
    const p = c.slice();
    p[ord[1]] += n1 === 1 ? 0 : -h[ord[1]] + (2 * h[ord[1]] * a) / (n1 - 1);
    p[ord[2]] += n2 === 1 ? 0 : -h[ord[2]] + (2 * h[ord[2]] * b) / (n2 - 1);
    out.push([p[0], p[1], p[2], r]);
  }
  return out;
}

/** Per kind: { spheres: [[lx, ly, lz, r], ...] covering the hull, discs: SHAPE.sweep, R: the radius about the origin that holds all of it }. */
export const ENVELOPE = SHAPE.map((S) => {
  const spheres = [];
  for (const b of S.hull) cover(b, spheres);
  let R = 0;
  for (const [x, y, z, r] of spheres) R = Math.max(R, Math.hypot(x, y, z) + r);
  for (const [x, y, z, r] of S.sweep) R = Math.max(R, Math.hypot(x, y, z) + r);
  return { spheres, discs: S.sweep, R };
});

const DISC = 0.25;
const _w = [0, 0, 0], _c = { nx: 0, ny: 0, nz: 0, depth: 0, what: null };

function sphereVs(o, x, y, z, r, out) {
  let dx, dy, dz, d, depth;
  if (o.t === 'cyl') {
    const hx = x - o.x, hz = z - o.z, hd = Math.hypot(hx, hz) || 1e-6;
    if (o.side) return y > o.y0 && y < o.y1 && hd < o.r + r ? put(out, hx / hd, 0, hz / hd, o.r + r - hd) : false;
    const ex = Math.max(0, hd - o.r), ey = y < o.y0 ? y - o.y0 : y > o.y1 ? y - o.y1 : 0;
    if (!ex && !ey) {
      const side = o.r + r - hd, top = o.y1 + r - y, bot = y - (o.y0 - r);
      if (side <= Math.min(top, bot)) return put(out, hx / hd, 0, hz / hd, side);
      return top < bot ? put(out, 0, 1, 0, top) : put(out, 0, -1, 0, bot);
    }
    d = Math.hypot(ex, ey);
    if (d >= r) return false;
    return put(out, (hx / hd) * (ex / d), ey / d, (hz / hd) * (ex / d), r - d);
  }
  if (o.t === 'box') {
    const c = Math.cos(o.a || 0), sn = Math.sin(o.a || 0), rx = x - o.x, rz = z - o.z;
    const lx = rx * c - rz * sn, lz = rx * sn + rz * c, ly = y - (o.y0 + o.y1) / 2, hy = (o.y1 - o.y0) / 2;
    if (o.side) return y > o.y0 && y < o.y1 && sideOut(o, lx, lz, r, c, sn, out);
    const qx = clamp(lx, -o.hx, o.hx), qy = clamp(ly, -hy, hy), qz = clamp(lz, -o.hz, o.hz);
    dx = lx - qx; dy = ly - qy; dz = lz - qz;
    d = Math.hypot(dx, dy, dz);
    let nx, ny, nz;
    if (d > 1e-6) {
      if (d >= r) return false;
      depth = r - d;
      nx = dx / d; ny = dy / d; nz = dz / d;
    } else {
      const fx = o.hx - Math.abs(lx), fy = hy - Math.abs(ly), fz = o.hz - Math.abs(lz), m = Math.min(fx, fy, fz);
      nx = m === fx ? Math.sign(lx) || 1 : 0; ny = m === fy && !nx ? Math.sign(ly) || 1 : 0; nz = !nx && !ny ? Math.sign(lz) || 1 : 0;
      depth = m + r;
    }
    return put(out, nx * c + nz * sn, ny, -nx * sn + nz * c, depth);
  }
  if (o.t === 'sphere') {
    dx = x - o.x; dy = y - o.y; dz = z - o.z;
    d = Math.hypot(dx, dy, dz);
    if (d >= r + o.r) return false;
    return d > 1e-6 ? put(out, dx / d, dy / d, dz / d, r + o.r - d) : put(out, 0, 1, 0, r + o.r);
  }
  return false;
}
/** A circle of radius r at (lx, lz) in box o's own frame (turned by c, sn) pushed out of it sideways only: through the nearest side face when inside. */
function sideOut(o, lx, lz, r, c, sn, out) {
  const qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz), dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
  let nx, nz, depth;
  if (d > 1e-6) {
    if (d >= r) return false;
    nx = dx / d; nz = dz / d; depth = r - d;
  } else {
    const fx = o.hx - Math.abs(lx), fz = o.hz - Math.abs(lz);
    if (fx < fz) { nx = Math.sign(lx) || 1; nz = 0; depth = fx + r; } else { nx = 0; nz = Math.sign(lz) || 1; depth = fz + r; }
  }
  return put(out, nx * c + nz * sn, 0, -nx * sn + nz * c, depth);
}
function put(out, nx, ny, nz, depth) {
  out.nx = nx; out.ny = ny; out.nz = nz; out.depth = depth;
  return true;
}

/** A disc of radius r at (x, y, z), flat, against obstacle o: whether they meet, the push into out. */
function discVs(o, x, y, z, r, out) {
  if (o.t === 'cyl') {
    if (y - DISC > o.y1 || y + DISC < o.y0) return false;
    const hx = x - o.x, hz = z - o.z, hd = Math.hypot(hx, hz) || 1e-6;
    if (hd >= r + o.r) return false;
    return put(out, hx / hd, 0, hz / hd, r + o.r - hd);
  }
  if (o.t === 'box') {
    if (y - DISC > o.y1 || y + DISC < o.y0) return false;
    const c = Math.cos(o.a || 0), sn = Math.sin(o.a || 0), rx = x - o.x, rz = z - o.z;
    const lx = rx * c - rz * sn, lz = rx * sn + rz * c, qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz), dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
    if (d >= r) return false;
    if (d > 1e-6) return put(out, (dx / d) * c + (dz / d) * sn, 0, -(dx / d) * sn + (dz / d) * c, r - d);
    if (o.side) return sideOut(o, lx, lz, r, c, sn, out);
    const up = y > (o.y0 + o.y1) / 2;
    return put(out, 0, up ? 1 : -1, 0, up ? o.y1 + DISC - y : y + DISC - o.y0);
  }
  if (o.t === 'sphere') {
    if (Math.abs(y - o.y) >= o.r + DISC) return false;
    const hx = x - o.x, hz = z - o.z, hd = Math.hypot(hx, hz) || 1e-6;
    if (hd >= r + o.r) return false;
    return put(out, hx / hd, 0, hz / hd, r + o.r - hd);
  }
  return false;
}

const _o = { nx: 0, ny: 0, nz: 0, depth: 0 }, _q = { t: 'sphere', x: 0, y: 0, z: 0, r: 0 };

/** The parts of craft kind k at pose p, in world: calls each(t, x, y, z, r) with t 's' (sphere) or 'd' (disc); stops when it returns true. */
export function parts(k, p, each) {
  const E = ENVELOPE[k];
  for (const [lx, ly, lz, r] of E.spheres) {
    toWorld(p, lx, ly, lz, _w);
    if (each('s', _w[0], _w[1], _w[2], r)) return true;
  }
  for (const [lx, ly, lz, r] of E.discs) {
    toWorld(p, lx, ly, lz, _w);
    if (each('d', _w[0], _w[1], _w[2], r)) return true;
  }
  return false;
}

/**
 * The deepest overlap of craft s (any { i, x, y, z, a, pitch, roll }) with obstacles, or null: { nx, ny, nz, depth,
 * what } with the normal pointing out of the obstacle (the way to push the craft). An obstacle is one of
 * - { t: 'cyl', x, z, r, y0, y1, side }: an upright cylinder (a trunk, a crown, a player's capsule); one marked side
 *   (a trunk) only ever pushes sideways, so nothing rests on its top;
 * - { t: 'box', x, z, a, hx, hz, y0, y1, side }: a box turned a about y with half-sizes hx, hz (a building, a vehicle; a 0 for one on the axes);
 *   one marked side (a building's wall) only ever pushes sideways, so nothing rests on its top;
 * - { t: 'sphere', x, y, z, r };
 * - { t: 'craft', i, p }: another craft i at pose p.
 */
export function contact(s, obstacles, out = _c) {
  const k = CRAFTS[s.i].kind, R = ENVELOPE[k].R;
  let best = 0;
  out.depth = 0;
  out.what = null;
  const keep = (o) => {
    if (_o.depth > best) {
      best = _o.depth;
      out.nx = _o.nx; out.ny = _o.ny; out.nz = _o.nz; out.depth = _o.depth; out.what = o;
    }
  };
  for (const o of obstacles) {
    if (o.t === 'craft') {
      const ok = CRAFTS[o.i].kind, oR = ENVELOPE[ok].R;
      if ((o.p.x - s.x) ** 2 + (o.p.y - s.y) ** 2 + (o.p.z - s.z) ** 2 >= (R + oR) ** 2) continue;
      parts(k, s, (t, x, y, z, r) => {
        const ax = x, ay = y, az = z, ar = r, at = t;
        parts(ok, o.p, (t2, x2, y2, z2, r2) => {
          if (at === 'd' && t2 === 'd') return false;
          if (at === 's') {
            Object.assign(_q, { x: x2, y: y2, z: z2, r: r2 });
            if (t2 === 's' ? sphereVs(_q, ax, ay, az, ar, _o) : discVsSphere(x2, y2, z2, r2, ax, ay, az, ar, _o)) keep(o);
          } else {
            Object.assign(_q, { x: x2, y: y2, z: z2, r: r2 });
            if (discVs(_q, ax, ay, az, ar, _o)) keep(o);
          }
          return false;
        });
        return false;
      });
      continue;
    }
    if (!near(o, s, R)) continue;
    parts(k, s, (t, x, y, z, r) => {
      if (t === 's' ? sphereVs(o, x, y, z, r, _o) : discVs(o, x, y, z, r, _o)) keep(o);
      return false;
    });
  }
  return best > 0 ? out : null;
}

/** A sphere (ax, ay, az, ar) against a flat disc (x, y, z, r): the push on the sphere, into out. */
function discVsSphere(x, y, z, r, ax, ay, az, ar, out) {
  if (Math.abs(ay - y) >= ar + DISC) return false;
  const hx = ax - x, hz = az - z, hd = Math.hypot(hx, hz) || 1e-6;
  if (hd >= r + ar) return false;
  return put(out, hx / hd, 0, hz / hd, r + ar - hd);
}

function near(o, s, R) {
  if (o.t === 'cyl') return Math.hypot(o.x - s.x, o.z - s.z) < R + o.r && s.y - R < o.y1 && s.y + R > o.y0;
  if (o.t === 'box') return Math.hypot(o.x - s.x, o.z - s.z) < R + Math.hypot(o.hx, o.hz) && s.y - R < o.y1 && s.y + R > o.y0;
  if (o.t === 'sphere') return (o.x - s.x) ** 2 + (o.y - s.y) ** 2 + (o.z - s.z) ** 2 < (R + o.r) ** 2;
  return false;
}
