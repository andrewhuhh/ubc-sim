import { SIM, KICK } from './sportsdata.js';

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
 * table entry. Returns the goal the ball scored in this step, or null.
 */
export function stepBall(b, dt, env, goals = []) {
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

const vel = (dx, dz, speed, loft) => ({ x: dx * speed * Math.cos(loft), y: speed * Math.sin(loft), z: dz * speed * Math.cos(loft) });
