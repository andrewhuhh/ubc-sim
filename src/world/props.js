import * as THREE from 'three';
import { colliders, BRUSH } from './colliders.js';
import { BREAKABLE, RESPAWN, classOf, respond, softKeep, respawnDelay } from './propdata.js';

const G = 9.8;
const DUST = { pool: 10, n: 18, life: 1.1 };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _rot = new THREE.Matrix4(), _base = new THREE.Matrix4();
const sturdy = new Map();
/** Per model key: the first breakable tagged with it and how many share it. Props.prime builds the shared ones. */
const models = new Map();

/**
 * Tags collider shapes as one prop of `kind` (see world/propdata.js). Sturdy and soft kinds need no `src`. A breakable
 * passes `src`: { x, y, z (base), h (height), m (Matrix4 placing the model's base), model (pool key), make() returning an Object3D
 * drawn from that base, hide(), show(), and optionally axis [ux, uz], a hinge it always falls across, rest, its angle
 * once down, and drop(obj), which frees a model only this prop can use instead of pooling it }.
 */
export function tag(shapes, kind, src = null) {
  let rec = src ? { kind, shapes, ...src, down: false, t: 0, fall: null } : sturdy.get(kind);
  if (!rec) sturdy.set(kind, (rec = { kind }));
  if (src) {
    const m = models.get(src.model);
    if (m) m.n++;
    else models.set(src.model, { rec, n: 1 });
  }
  for (const s of shapes) s.c = rec;
  return rec;
}

/** Whether a model key is shared by several props and pooled: Props.prime builds one ahead. A one-off model (a tree, a farm fence panel) or one freed by `drop` is built on the knock from materials the warm-up already covers. */
const pooled = ({ rec, n }) => n > 1 && rec.drop == null;

/** One tagged breakable for each kind and each model key several props share, pooled or freed by `drop`, as tagged so far (tools/unlock-check.mjs knocks them all). */
export function breakables() {
  const out = new Set(), kinds = new Set();
  for (const m of models.values()) {
    if (m.n > 1 || !kinds.has(m.rec.kind)) out.add(m.rec);
    kinds.add(m.rec.kind);
  }
  return [...out];
}

/**
 * Collision responses of tagged props and the knocked-over ones: a scripted tip-over with a dust puff, pooled models,
 * and a respawn once the prop is out of view. Knocks are client-local; peers keep their own props standing. Each pooled
 * model is built once at load (`prime`), hidden in the scene, so the warm-up compiles and uploads what a fallen prop
 * draws (a plain mesh on its standing twin's material) and the first knock builds nothing. A fallen model casts a
 * shadow only when its `make` says so, on a variant its standing twin already draws (a sapling), never a new one.
 */
export class Props {
  constructor(ctx) {
    this.ctx = ctx;
    this.down = [];
    this.pool = new Map();
    this.out = { act: '', vx: 0, vz: 0, push: true, shake: 0 };
    this.rustleAt = 0;
    this.frustum = new THREE.Frustum();
    this.group = new THREE.Group();
    this.group.name = 'props';
    ctx.scene.add(this.group);
    this.puffs = [];
    this.prime();
    const dir = [];
    for (let i = 0; i < DUST.n; i++) {
      const a = (i / DUST.n) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4, up = 0.4 + ((i * 0.618) % 1) * 0.9;
      dir.push(Math.cos(a), up, Math.sin(a));
    }
    this.dir = dir;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const g = cv.getContext('2d'), grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const dot = new THREE.CanvasTexture(cv);
    for (let i = 0; i < DUST.pool; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST.n * 3), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.45, map: dot, color: '#b9ab92', transparent: true, depthWrite: false, opacity: 0 }));
      pts.frustumCulled = false;
      pts.visible = false;
      this.group.add(pts);
      this.puffs.push({ pts, t: DUST.life, x: 0, y: 0, z: 0, r: 1 });
    }
  }

  /** Builds one fallen model for every shared model key tagged so far that has none yet, hidden in the scene until a knock takes it. */
  prime() {
    for (const [key, m] of models) {
      const { rec } = m;
      if (!pooled(m) || this.pool.has(key)) continue;
      const obj = this.build(rec);
      obj.visible = false;
      this.group.add(obj);
      this.pool.set(key, [obj]);
    }
  }

  build(rec) {
    const obj = rec.make();
    obj.matrixAutoUpdate = false;
    return obj;
  }

  /**
   * A vehicle touching a tagged shape, `n` the unit push out of it. Returns null when the prop answers like a hard one
   * (the caller keeps its own response), else the velocity after and whether to push the vehicle out.
   */
  contact(s, mover, vx, vz, nx, nz) {
    const o = this.out, vn = -(vx * nx + vz * nz);
    o.vx = vx;
    o.vz = vz;
    o.shake = 0;
    o.push = true;
    o.act = 'rest';
    if (vn <= 0) return o;
    const tx = -nz, tz = nx, vt = vx * tx + vz * tz, r = respond(s.c.kind, mover, vn, vt);
    if (r.act === 'block' || r.act === 'pass') return null;
    o.act = r.act;
    o.vx = tx * r.vt - nx * r.vn;
    o.vz = tz * r.vt - nz * r.vn;
    o.shake = r.shake;
    o.push = r.act !== 'snap';
    if (r.act === 'snap') this.knock(s.c, -nx, -nz, vn);
    else this.thud(r.shake);
    return o;
  }

  /** For `Physics.resolve`: true when a bike at (x, z) moving at `vel` snaps the breakable `s` and rides through; `vel` keeps what the hit leaves it. */
  through(s, mover, x, z, vel) {
    if (classOf(s.c.kind) !== BREAKABLE) return false;
    let nx, nz;
    if (s.k === 1) {
      nx = x - s.x;
      nz = z - s.z;
    } else {
      const dx = x - s.x, dz = z - s.z, lx = dx * s.ux + dz * s.uz, lz = dz * s.ux - dx * s.uz;
      if (Math.abs(lx) / s.hx > Math.abs(lz) / s.hz) [nx, nz] = [Math.sign(lx) * s.ux, Math.sign(lx) * s.uz];
      else [nx, nz] = [-Math.sign(lz) * s.uz, Math.sign(lz) * s.ux];
    }
    const l = Math.hypot(nx, nz) || 1, vn = -(vel.x * nx + vel.z * nz) / l;
    if (vn <= 0 || respond(s.c.kind, mover, vn, 0).act !== 'snap') return false;
    const o = this.contact(s, mover, vel.x, vel.z, nx / l, nz / l);
    vel.x = o.vx;
    vel.z = o.vz;
    return true;
  }

  /** Velocity share kept this step by a mover of radius `r` inside soft props (bushes), with a rustle as it pushes through. */
  brush(mover, x, y, z, r, speed, dt) {
    let keep = 1;
    colliders.query(x - r, z - r, x + r, z + r, (s) => {
      if (!s.c || y > s.y1 || y + 1.2 < s.y0 || !colliders.inside(s, x, z, r)) return;
      keep = Math.min(keep, softKeep(s.c.kind, mover, dt));
    }, BRUSH);
    if (keep < 1 && speed > 1.2 && (this.clock || 0) - this.rustleAt > 0.3) {
      this.rustleAt = this.clock || 0;
      this.ctx.sound?.step?.('grass', Math.min(4, 1 + speed * 0.4));
      this.puff(x, y + 0.6, z, 0.6, '#5f8a45');
    }
    return keep;
  }

  knock(rec, dx, dz, speed) {
    if (rec.down) return;
    rec.down = true;
    rec.t = 0;
    rec.delay ??= respawnDelay(rec.x, rec.z);
    for (const s of rec.shapes) colliders.knock(s);
    rec.hide();
    this.down.push(rec);
    if (this.down.length > RESPAWN.cap) this.restore(this.down[0]);
    const side = Math.sin(rec.x * 3.1 + rec.z * 1.7) < 0 ? -0.75 : 0.75;
    let fx = dx - dz * side, fz = dz + dx * side;
    if (rec.axis) {
      const [ax, az] = rec.axis, side = -az * dx + ax * dz < 0 ? -1 : 1;
      [fx, fz] = [-az * side, ax * side];
    }
    const l = Math.hypot(fx, fz) || 1;
    const obj = this.pool.get(rec.model)?.pop() ?? this.build(rec);
    obj.visible = true;
    this.group.add(obj);
    rec.fall = { obj, fx: fx / l, fz: fz / l, ang: 0, w: Math.min(3.5, 0.5 + (speed * 0.3) / Math.max(0.6, rec.h)), off: 0, sv: speed * 0.2, still: false };
    this.pose(rec);
    this.puff(rec.x, rec.y + 0.2, rec.z, 1, '#b9ab92');
    this.snap(rec, speed);
  }

  restore(rec) {
    const i = this.down.indexOf(rec);
    if (i >= 0) this.down.splice(i, 1);
    rec.down = false;
    for (const s of rec.shapes) colliders.restore(s);
    rec.show();
    const obj = rec.fall?.obj;
    rec.fall = null;
    if (!obj) return;
    this.group.remove(obj);
    if (rec.drop) return rec.drop(obj);
    if (!this.pool.has(rec.model)) this.pool.set(rec.model, []);
    this.pool.get(rec.model).push(obj);
  }

  pose(rec) {
    const F = rec.fall;
    _q.setFromAxisAngle(_ax.set(F.fz, 0, -F.fx), F.ang);
    _base.copy(rec.m).setPosition(0, 0, 0);
    _v.setFromMatrixPosition(rec.m);
    F.obj.matrix.makeRotationFromQuaternion(_q).multiply(_base).setPosition(_v.x + F.fx * F.off, _v.y, _v.z + F.fz * F.off);
    F.obj.matrixWorldNeedsUpdate = true;
  }

  update(dt, focus) {
    this.clock = (this.clock || 0) + dt;
    for (const p of this.puffs) {
      if (p.t >= DUST.life) continue;
      p.t += dt;
      const k = p.t / DUST.life, a = p.pts.geometry.attributes.position, s = p.r * (0.3 + 1.6 * (1 - (1 - k) ** 3)), d = this.dir;
      for (let i = 0; i < DUST.n; i++) a.setXYZ(i, p.x + d[i * 3] * s, p.y + d[i * 3 + 1] * s * 0.7 - k * k * 0.3, p.z + d[i * 3 + 2] * s);
      a.needsUpdate = true;
      p.pts.material.opacity = 0.75 * (1 - k);
      p.pts.material.size = (0.5 + 0.9 * k) * p.r;
      p.pts.visible = p.t < DUST.life;
    }
    if (!this.down.length) return;
    const rest = (rec) => rec.rest ?? Math.PI / 2 - 0.05;
    for (const rec of this.down) {
      const F = rec.fall;
      if (!F || F.still) continue;
      F.w += ((1.5 * G) / Math.max(0.5, rec.h)) * Math.sin(F.ang + 0.08) * dt;
      F.ang += F.w * dt;
      F.off += F.sv * dt;
      F.sv = Math.max(0, F.sv - 8 * dt);
      if (F.ang >= rest(rec)) {
        F.ang = rest(rec);
        if (F.w > 1.5) {
          this.puff(rec.x + F.fx * (rec.h * 0.8 + F.off), rec.y + 0.1, rec.z + F.fz * (rec.h * 0.8 + F.off), Math.min(1.4, rec.h * 0.4), '#b9ab92');
          F.w *= -0.22;
        } else if (F.sv <= 0) F.still = true;
      }
      this.pose(rec);
    }
    const cam = this.ctx.camera;
    this.frustum.setFromProjectionMatrix(_rot.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (let i = this.down.length - 1; i >= 0; i--) {
      const rec = this.down[i];
      rec.t += dt;
      if (rec.t < rec.delay || !focus) continue;
      const d = Math.hypot(rec.x - focus.x, rec.z - focus.z);
      if (d > 4 && (d > RESPAWN.clear || !this.frustum.containsPoint(_v.set(rec.x, rec.y + rec.h / 2, rec.z)))) this.restore(rec);
    }
  }

  puff(x, y, z, r, color) {
    const p = this.puffs.reduce((a, b) => (b.t > a.t ? b : a));
    Object.assign(p, { t: 0, x, y, z, r });
    p.pts.material.color.set(color);
    p.pts.visible = true;
  }

  snap(rec, speed) {
    const { sound } = this.ctx;
    if (!sound?.live?.()) return;
    const t = sound.ctx.currentTime, v = Math.min(1, speed / 15), metal = rec.kind === 'lamp' || rec.kind === 'signal' || rec.kind === 'sign';
    sound.thump(t, metal ? 160 : 95, 0.12 + v * 0.25, metal ? 0.35 : 0.2, sound.out(0));
    sound.step(rec.kind === 'sapling' || rec.kind === 'fence' ? 'grass' : 'dirt', 2 + v * 3);
  }

  thud(v) {
    const { sound } = this.ctx;
    if (!sound?.live?.() || (this.clock || 0) - (this.thudAt || 0) < 0.25) return;
    this.thudAt = this.clock || 0;
    sound.thump(sound.ctx.currentTime, 70, 0.08 + v * 0.3, 0.25, sound.out(0));
  }
}
