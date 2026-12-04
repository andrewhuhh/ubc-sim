import { SIM, KICK, SHOOT, HOOP } from './sportsdata.js';

const G = 9.81;
const DEG = Math.PI / 180;

/** A ball at rest at (x, y, z) of a kind from BALLS. */
export function makeBall(K, x, y, z) {
  return { K, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, rolling: true, asleep: true, still: 0, net: null, thud: 0, spin: 0 };
}

/** Wakes a ball with a new velocity, off the ground when it has lift. */
export function launch(b, vx, vy, vz) {
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  b.asleep = false;
  b.still = 0;
  if (vy > 0.5) b.rolling = false;
}

/** Signed distance of a point past a goal line (outward), across it, and above its base. */
const frame = (g, x, y, z) => [(x - g.x) * g.nx + (z - g.z) * g.nz, (x - g.x) * g.tx + (z - g.z) * g.tz, y - g.y];

function toWorld(b, g, vd, vt) {
  b.vx = g.nx * vd + g.tx * vt;
  b.vz = g.nz * vd + g.tz * vt;
}

/** The crossbar is a rod along the line at the goal's height; a ball touching it bounces off. */
function crossbar(b, g) {
  if (!g.bar) return;
  const [d, t, y] = frame(g, b.x, b.y, b.z);
  if (Math.abs(t) > g.hw) return;
  const ed = d, ey = y - g.h, dist = Math.hypot(ed, ey), R = b.K.r + g.bar;
  if (dist >= R || dist < 1e-6) return;
  const nd = ed / dist, ny = ey / dist, push = R - dist;
  b.x += g.nx * nd * push;
  b.z += g.nz * nd * push;
  b.y += ny * push;
  const vd = b.vx * g.nx + b.vz * g.nz, vt = b.vx * g.tx + b.vz * g.tz, vn = vd * nd + b.vy * ny;
  if (vn >= 0) return;
  const k = (1 + b.K.bounce) * vn;
  toWorld(b, g, vd - k * nd, vt);
  b.vy -= k * ny;
  b.thud = Math.max(b.thud, -vn);
  b.rolling = false;
}

/** A goal with a net keeps a ball that went in through the mouth, and turns away one that hits its sides from outside. */
function netBox(b, g, wasIn) {
  if (!g.depth) return false;
  const r = b.K.r, [d, t, y] = frame(g, b.x, b.y, b.z);
  const inside = d > 0 && d < g.depth + r && Math.abs(t) < g.hw + r && y < g.h + r;
  if (!inside) return false;
  let vd = b.vx * g.nx + b.vz * g.nz, vt = b.vx * g.tx + b.vz * g.tz;
  if (!wasIn) {
    const [d0, t0] = frame(g, b.px, b.py, b.pz);
    if (d0 > 0 || Math.abs(t0) > g.hw) {
      const side = Math.sign(t) || 1, lim = g.hw + r;
      b.x += g.tx * (side * lim - t);
      b.z += g.tz * (side * lim - t);
      if (vt * side < 0) vt = -vt * SIM.netBounce;
      toWorld(b, g, vd, vt);
      return false;
    }
    vd *= SIM.net;
    vt *= SIM.net;
    b.vy *= SIM.net;
  }
  const back = g.depth - r, side = g.hw - r, top = g.h - r;
  let cd = d, ct = t;
  if (cd > back) { cd = back; if (vd > 0) vd = -vd * SIM.netBounce; }
  if (Math.abs(ct) > side) { ct = Math.sign(ct) * side; if (vt * ct > 0) vt = -vt * SIM.netBounce; }
  if (y > top) { b.y = g.y + top; if (b.vy > 0) b.vy = -b.vy * SIM.netBounce; }
  b.x += g.nx * (cd - d) + g.tx * (ct - t);
  b.z += g.nz * (cd - d) + g.tz * (ct - t);
  toWorld(b, g, vd, vt);
  return true;
}

/** Pushes a ball out of a sphere-shaped contact along (nx, ny, nz) by `push` and reflects its approach with `bounce`. */
function bounceOff(b, nx, ny, nz, push, bounce) {
  b.x += nx * push;
  b.y += ny * push;
  b.z += nz * push;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return;
  const k = (1 + bounce) * vn;
  b.vx -= k * nx; b.vy -= k * ny; b.vz -= k * nz;
  b.thud = Math.max(b.thud, -vn);
  b.rolling = false;
}

/** The rim is a ring (an analytic torus) and the backboard a box. */
function hoopContact(b, o) {
  const r = b.K.r, dx = b.x - o.x, dz = b.z - o.z, rho = Math.hypot(dx, dz);
  if (rho > 1e-6) {
    const cx = o.x + (dx / rho) * o.r, cz = o.z + (dz / rho) * o.r, ex = b.x - cx, ey = b.y - o.y, ez = b.z - cz, d = Math.hypot(ex, ey, ez), R = r + HOOP.tube;
    if (d < R && d > 1e-6) bounceOff(b, ex / d, ey / d, ez / d, R - d, HOOP.rim);
  }
  const B = o.board, tx = -o.nz, tz = o.nx, lx = b.x - B.x, lz = b.z - B.z;
  const ln = lx * o.nx + lz * o.nz, lt = lx * tx + lz * tz, ly = b.y - B.y;
  const cn = Math.max(-B.hd, Math.min(B.hd, ln)), ct = Math.max(-B.hw, Math.min(B.hw, lt)), cy = Math.max(-B.hh, Math.min(B.hh, ly));
  const en = ln - cn, et = lt - ct, ey = ly - cy, d = Math.hypot(en, et, ey);
  if (d < r && d > 1e-6) bounceOff(b, (en * o.nx + et * tx) / d, ey / d, (en * o.nz + et * tz) / d, r - d, HOOP.board);
}

/** True when the ball's centre passed down through the rim's plane inside the ring. */
function basket(b, o) {
  if (b.py < o.y || b.y >= o.y) return false;
  const k = (b.py - o.y) / (b.py - b.y);
  return Math.hypot(b.px + (b.x - b.px) * k - o.x, b.pz + (b.z - b.pz) * k - o.z) < o.r;
}

/** True when the ball's centre crossed from in front of a goal line to a full ball past it, inside the mouth. */
function scored(b, g) {
  const r = b.K.r, [d0] = frame(g, b.px, b.py, b.pz), [d1] = frame(g, b.x, b.y, b.z);
  if (d0 >= r || d1 < r) return false;
  const k = (r - d0) / (d1 - d0), x = b.px + (b.x - b.px) * k, y = b.py + (b.y - b.py) * k, z = b.pz + (b.z - b.pz) * k;
  const [, t, h] = frame(g, x, y, z);
  return Math.abs(t) <= g.hw - r && h <= g.h - (g.bar ? r : -r);
}

/**
 * Advances one ball by dt (one fixed step). `env.floor(x, z, y)` is the walkable height under a point, `env.ray`
 * traces a segment against the world and returns { t, nx, ny, nz } or null, and `env.surface` names the roll
 * table entry. Returns the goal or hoop the ball scored in this step, or null.
 */
export function stepBall(b, dt, env, goals = [], hoops = []) {
  if (b.asleep) return null;
  const K = b.K, r = K.r;
  b.thud = 0;
  let sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp > SIM.maxSpeed) {
    const k = SIM.maxSpeed / sp;
    b.vx *= k; b.vy *= k; b.vz *= k;
    sp = SIM.maxSpeed;
  }
  const n = sp > SIM.substep ? 2 : 1, h = dt / n;
  let goal = null;
  for (let i = 0; i < n; i++) {
    b.px = b.x; b.py = b.y; b.pz = b.z;
    const drag = Math.exp(-K.drag * h);
    b.vx *= drag; b.vz *= drag;
    if (b.rolling) {
      const s = Math.hypot(b.vx, b.vz), roll = K.roll[env.surface] ?? K.roll.grass;
      const k = s > 1e-6 ? Math.max(0, s - roll * h) / s : 0;
      b.vx *= k; b.vz *= k;
      const e = 0.5, gx = (env.floor(b.x + e, b.z, b.y) - env.floor(b.x - e, b.z, b.y)) / (2 * e), gz = (env.floor(b.x, b.z + e, b.y) - env.floor(b.x, b.z - e, b.y)) / (2 * e);
      if (Math.abs(gx) < 0.6 && Math.abs(gz) < 0.6) {
        b.vx -= G * K.grav * gx * h;
        b.vz -= G * K.grav * gz * h;
      }
      b.vy = 0;
    } else {
      b.vy -= G * K.grav * h;
      b.vy *= drag;
    }
    let nx = b.x + b.vx * h, ny = b.y + b.vy * h, nz = b.z + b.vz * h;
    const hit = env.ray?.(b.x, b.y, b.z, nx, ny, nz);
    if (hit) {
      const vn = b.vx * hit.nx + b.vy * hit.ny + b.vz * hit.nz;
      const t = Math.max(0, hit.t - 0.02);
      nx = b.x + (nx - b.x) * t + hit.nx * 0.01;
      ny = b.y + (ny - b.y) * t + hit.ny * 0.01;
      nz = b.z + (nz - b.z) * t + hit.nz * 0.01;
      if (vn < 0) {
        const k = (1 + K.bounce) * vn;
        b.vx -= k * hit.nx; b.vy -= k * hit.ny; b.vz -= k * hit.nz;
        b.thud = Math.max(b.thud, -vn);
      }
    }
    b.x = nx; b.y = ny; b.z = nz;
    for (const g of goals) {
      crossbar(b, g);
      const wasIn = b.net === g;
      b.net = netBox(b, g, wasIn) ? g : wasIn ? null : b.net;
      if (!goal && scored(b, g)) goal = g;
    }
    for (const o of hoops) {
      hoopContact(b, o);
      if (!goal && basket(b, o)) goal = o;
    }
    const f = env.floor(b.x, b.z, b.y);
    if (b.rolling) {
      if (b.y - r > f + 0.08) b.rolling = false;
      else b.y = f + r;
    } else if (b.y - r <= f) {
      b.y = f + r;
      if (b.vy < -SIM.rollBelow) {
        b.thud = Math.max(b.thud, -b.vy);
        b.vy = -b.vy * K.bounce;
        b.vx *= SIM.skid; b.vz *= SIM.skid;
      } else {
        b.vy = 0;
        b.rolling = true;
      }
    }
  }
  b.spin += Math.hypot(b.x - b.px, b.z - b.pz) / r;
  if (b.rolling && Math.hypot(b.vx, b.vz) < SIM.sleepSpeed) {
    if ((b.still += dt) >= SIM.sleepAfter) {
      b.vx = b.vy = b.vz = 0;
      b.asleep = true;
      b.px = b.x; b.py = b.y; b.pz = b.z;
    }
  } else b.still = 0;
  return goal;
}

/**
 * A kick's velocity: `dir` is the horizontal aim, `pitch` the camera's elevation in radians (looking up is positive), `charge` 0 to 1,
 * `run` the kicker's speed. A kick aimed within KICK.cone degrees of a goal mouth in range turns onto the nearest point
 * KICK.inset metres inside it; one already aimed inside the mouth is left alone.
 */
export function kickVelocity(b, dir, pitch, charge, run, goals = []) {
  const speed = (KICK.pass + (KICK.full - KICK.pass) * Math.min(1, Math.max(0, charge))) * (1 + KICK.run * Math.min(1, run / KICK.runAt));
  const loft = Math.min(KICK.loftMax, Math.max(KICK.loftMin, pitch / DEG + KICK.loftAt)) * DEG;
  let dx = dir.x, dz = dir.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  let best = null, ba = KICK.cone * DEG;
  for (const g of goals) {
    const cx = g.x - b.x, cz = g.z - b.z;
    if (Math.hypot(cx, cz) > KICK.range || cx * g.nx + cz * g.nz <= 0) continue;
    const ang = (t) => Math.atan2((g.x + g.tx * t - b.x) * dz - (g.z + g.tz * t - b.z) * dx, (g.x + g.tx * t - b.x) * dx + (g.z + g.tz * t - b.z) * dz);
    const a0 = ang(-g.hw), a1 = ang(g.hw);
    if (Math.min(a0, a1) <= 0 && Math.max(a0, a1) >= 0) return vel(dx, dz, speed, loft);
    const side = Math.abs(a0) < Math.abs(a1) ? -1 : 1, off = Math.min(Math.abs(a0), Math.abs(a1));
    if (off < ba) {
      ba = off;
      best = ang(side * (g.hw - KICK.inset));
    }
  }
  if (best !== null) {
    const c = Math.cos(-best), s = Math.sin(-best);
    [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
  }
  return vel(dx, dz, speed, loft);
}

/**
 * Soft aim: of `targets` (each with x, y, z), the one nearest the centre of the view, seen from `eye` along the unit
 * vector `look`: within `cone` degrees across and `tilt` degrees up or down (a third-person view looks down at the
 * player), and within `range` m of `from` on the ground. A target with a facing (nx, nz) only counts from in front of it.
 * Null when none is.
 */
export function softAim(eye, look, from, targets = [], cone, tilt, range) {
  let best = null, ba = cone * DEG;
  const yaw = Math.atan2(look.x, look.z), pitch = Math.asin(Math.max(-1, Math.min(1, look.y)));
  for (const o of targets) {
    const hx = o.x - from.x, hz = o.z - from.z, d = Math.hypot(hx, hz);
    if (d > range || d < 0.5 || (o.nx !== undefined && hx * o.nx + hz * o.nz > 0.2 * d)) continue;
    const ex = o.x - eye.x, ey = o.y - eye.y, ez = o.z - eye.z, da = Math.atan2(ex, ez) - yaw, a = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
    if (a < ba && Math.abs(Math.atan2(ey, Math.hypot(ex, ez)) - pitch) < tilt * DEG) { ba = a; best = o; }
  }
  return best;
}

/** The power meter's best release for a shot of `d` metres: the mark's place (0 to 1) and its half-width, wider close in. */
export function shotMark(d) {
  const k = Math.min(1, Math.max(0, d / SHOOT.range));
  return { at: SHOOT.mark[0] + (SHOOT.mark[1] - SHOOT.mark[0]) * k, tol: SHOOT.tol[0] + (SHOOT.tol[1] - SHOOT.tol[0]) * k };
}

/** Chance that a release at `power` against `mark` drops: SHOOT.best near the mark, falling to none SHOOT.edge half-widths away. */
export function makeChance(power, mark) {
  const e = Math.abs(power - mark.at) / mark.tol;
  return e <= SHOOT.free ? SHOOT.best : Math.max(0, SHOOT.best * (1 - (e - SHOOT.free) / (SHOOT.edge - SHOOT.free)));
}

/** Launch velocity from `from` that drops onto (tx, ty, tz) at SHOOT.entry degrees for a ball of kind K, its drag made up for. */
function arc(from, tx, ty, tz, K) {
  const hx = tx - from.x, hz = tz - from.z, d = Math.hypot(hx, hz) || 1e-3, h = ty - from.y;
  const t = Math.tan(SHOOT.entry * DEG) + (2 * h) / d, th = Math.atan(t), c = Math.cos(th);
  const speed = Math.sqrt((G * K.grav * d * d) / (2 * c * c * Math.max(1e-3, d * t - h))), T = d / (speed * c);
  return vel(hx / d, hz / d, speed * Math.exp((K.drag * T) / 2), th);
}

/**
 * A shot's velocity from the hands at `from`, released at `power` (0 to 1) on the meter. With a hoop from softAim it rolls
 * makeChance: a make drops through the rim; a miss lands short, or long off the back of the rim and the board (by which side
 * of the mark the release fell, further the further off it was), or, from a release near the mark, catches the front or a side of the rim. With no hoop it is a
 * plain throw, its speed from the power and its loft from the camera's `pitch` along `dir`. `rand` returns 0 to 1.
 */
export function shotVelocity(from, dir, pitch, power, hoop, K = { grav: 1, drag: 0 }, rand = Math.random) {
  if (!hoop) {
    const l = Math.hypot(dir.x, dir.z) || 1;
    return vel(dir.x / l, dir.z / l, SHOOT.throw + (SHOOT.full - SHOOT.throw) * Math.min(1, Math.max(0, power)), Math.min(SHOOT.loftMax, Math.max(SHOOT.loftMin, pitch / DEG + SHOOT.loftAt)) * DEG);
  }
  const hx = hoop.x - from.x, hz = hoop.z - from.z, d = Math.hypot(hx, hz), ux = hx / d, uz = hz / d, mark = shotMark(d);
  const e = Math.abs(power - mark.at) / mark.tol, side = power < mark.at ? -1 : 1;
  let along = 0, across = (rand() - 0.5) * SHOOT.scatter;
  if (rand() >= makeChance(power, mark)) {
    const off = e < SHOOT.edge ? 0 : Math.min(1, (e - SHOOT.edge) / SHOOT.edge) * SHOOT.miss * (0.5 + 0.5 * Math.min(1, d / SHOOT.range)), kind = e < SHOOT.edge ? Math.floor(rand() * 3) : side, lr = rand() < 0.5 ? -1 : 1;
    if (kind === -1 || kind === 0) along = -(e < SHOOT.edge ? SHOOT.rim : SHOOT.short + off);
    else {
      along = SHOOT.back;
      across = lr * (SHOOT.rim + off * 0.3);
    }
  }
  return arc(from, hoop.x + ux * along - uz * across, hoop.y, hoop.z + uz * along + ux * across, K);
}

const vel = (dx, dz, speed, loft) => ({ x: dx * speed * Math.cos(loft), y: speed * Math.sin(loft), z: dz * speed * Math.cos(loft) });
