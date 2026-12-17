import * as THREE from 'three';
import { WATER_LEVEL, heightAt } from './terrain.js';
import { STEP } from './physics.js';
import { paintMaterial } from '../render/paint.js';
import { CRAFTS, SHAPE, FLOAT, FLOWN, craftPose, homeCraft, toWorld, toCraft, turnTo } from './craftdata.js';

// The hidden aircraft (world/craftdata.js): the floatplane and the helicopter, built at boot while CRAFT_OPEN is on and
// drawn within RANGE m, posed every frame from the region's craft records (server/crafts.js; at home, their fixed
// spot) so every player sees the same craft. The pilot's client poses theirs from player/pilot.js instead (`local`).
// It is a physics.extra provider: the floats are floors, and the hull boxes (SHAPE.hull) push walkers, swimmers and
// small boats out. Seated players ride through player/cabin.js, which reads `world` and `matrix`.

/** Drawn within this many metres of the focus. */
export const RANGE = 1800;
/** A record's correction eases in over EASE ms; one that moves a craft more than SNAP m is a jump. */
const EASE = 250, SNAP = 30;
/** Feet within LAND m above a floor stand on it. */
const LAND = 0.35;

/** Stand-in geometry from the hull boxes, for when no model builder is given (checks and tools). */
function boxes(i) {
  const geos = SHAPE[CRAFTS[i].kind].hull.map(([x0, y0, z0, x1, y1, z1]) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  const root = new THREE.Group();
  for (const g of geos) root.add(new THREE.Mesh(g));
  return { root, parts: {} };
}

export class Crafts {
  /** build(i, material) → { root, parts, ... } (world/craftmodels.js); without it, boxes. */
  constructor({ scene, build = null }) {
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true, side: THREE.DoubleSide }));
    this.materials = [this.mat];
    this.homeY = CRAFTS.map((c) => (c.kind === FLOAT ? WATER_LEVEL : heightAt(c.home.x, c.home.z) + SHAPE[c.kind].rest));
    this.poses = CRAFTS.map(() => ({ x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 }));
    this.models = CRAFTS.map((c, i) => {
      const m = build ? build(i, this.mat) : boxes(i);
      m.root.rotation.order = 'YXZ';
      m.root.visible = false;
      m.root.matrixAutoUpdate = false;
      scene.add(m.root);
      return m;
    });
    /** The region's record for each craft, or null while it is at home. */
    this.recs = CRAFTS.map(() => null);
    /** The pilot's own craft state, { i, x, y, z, a, pitch, roll, ... }, or null: it wins over that craft's record here. */
    this.local = null;
    this.err = CRAFTS.map(() => ({ x: 0, y: 0, z: 0, a: 0 }));
    this.last = 0;
    this.prev = CRAFTS.map(() => ({ x: NaN, y: NaN, z: NaN }));
    this.speed = CRAFTS.map(() => 0);
    this._l = [0, 0, 0];
    this._w = [0, 0, 0];
    this.update(0);
  }

  /** Craft i's pose from its record at ms, with the home height filled in. */
  pose(i, ms, out) {
    craftPose(this.recs[i] || homeCraft(i), ms, out);
    if (!Number.isFinite(out.y)) out.y = this.homeY[i];
    return out;
  }

  /** Poses every craft at server time ms and shows the ones within RANGE of focus. */
  update(ms, focus = null, hidden = false) {
    const dt = Math.max(0, ms - this.last) / 1000, ease = Math.exp((-dt * 1000) / EASE);
    this.last = ms;
    this.poses.forEach((p, i) => {
      const L = this.local?.i === i ? this.local : null, e = this.err[i];
      if (L) {
        p.x = L.x;
        p.y = L.y;
        p.z = L.z;
        p.a = L.a;
        p.pitch = L.pitch;
        p.roll = L.roll;
        e.x = e.y = e.z = e.a = 0;
      } else {
        this.pose(i, ms, p);
        e.x *= ease;
        e.y *= ease;
        e.z *= ease;
        e.a *= ease;
        p.x += e.x;
        p.y += e.y;
        p.z += e.z;
        p.a += e.a;
      }
      const q = this.prev[i], sp = dt > 0 && dt < 0.5 ? Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / dt : 0;
      this.speed[i] += ((Number.isFinite(sp) ? sp : 0) - this.speed[i]) * 0.2;
      q.x = p.x;
      q.y = p.y;
      q.z = p.z;
      const root = this.models[i].root;
      root.visible = !hidden && !!focus && Math.hypot(p.x - focus.x, p.z - focus.z) < RANGE;
      if (!root.visible) return;
      root.position.set(p.x, p.y, p.z);
      root.rotation.set(p.pitch, p.a, p.roll);
      root.updateMatrix();
      root.matrixWorldNeedsUpdate = true;
    });
  }

  /** Takes the region's record for its craft (a home one clears it), easing to it over EASE ms unless it is a jump. */
  apply(rec, ms) {
    const i = rec[0], p = this.poses[i], e = this.err[i];
    const was = { x: p.x, y: p.y, z: p.z, a: p.a };
    this.recs[i] = rec[12] ? rec : null;
    if (this.local?.i === i) return;
    this.pose(i, ms, p);
    const dx = was.x - p.x, dy = was.y - p.y, dz = was.z - p.z, da = turnTo(p.a, was.a);
    const jump = !Number.isFinite(dx) || Math.hypot(dx, dy, dz) > SNAP;
    e.x = jump ? 0 : dx;
    e.y = jump ? 0 : dy;
    e.z = jump ? 0 : dz;
    e.a = jump ? 0 : da;
  }

  /** Every craft back home (a new connection, before the region's records). */
  reset() {
    this.recs.fill(null);
    for (const e of this.err) e.x = e.y = e.z = e.a = 0;
  }

  /** Whether craft i is away from home or flown here. */
  away(i) {
    return !!this.recs[i] || this.local?.i === i;
  }

  /** Whether craft i's record has a pilot (anyone's). */
  flown(i) {
    return this.local?.i === i || this.recs[i]?.[1] === FLOWN;
  }

  /** Craft-local (lx, ly, lz) on craft i as world [x, y, z] at this frame's pose. */
  world(i, lx, ly, lz, out = [0, 0, 0]) {
    return toWorld(this.poses[i], lx, ly, lz, out);
  }

  /** World (x, y, z) in craft i's frame at this frame's pose. */
  local3(i, x, y, z, out = [0, 0, 0]) {
    return toCraft(this.poses[i], x, y, z, out);
  }

  /** The craft's drawn matrix (for seats and the cockpit). */
  matrix(i) {
    return this.models[i].root.matrix;
  }

  /** Where world (x, y, z) stands on a craft's floor: { i, lx, ly, lz } within pad m of a float top, or null. */
  at(x, y, z, pad = 0.2) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], S = SHAPE[CRAFTS[i].kind];
      if (!S.floors.length || Math.abs(x - p.x) > S.L || Math.abs(z - p.z) > S.L) continue;
      const [lx, ly, lz] = toCraft(p, x, y, z, this._l);
      for (const f of S.floors) if (lx >= f[0] - pad && lx <= f[3] + pad && lz >= f[2] - pad && lz <= f[5] + pad && ly > f[4] - 0.4 && ly < f[4] + 1) return { i, lx, ly, lz };
    }
    return null;
  }

  /** Whether world (x, z) lies within r m of a craft. */
  near(x, z, r) {
    return this.poses.some((p, i) => Math.hypot(x - p.x, z - p.z) < SHAPE[CRAFTS[i].kind].L / 2 + r);
  }

  /** physics.extra: the float tops under (x, z) for a body at y. */
  groundAt(x, z, y, h) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], S = SHAPE[CRAFTS[i].kind];
      if (!S.floors.length || Math.abs(x - p.x) > S.L || Math.abs(z - p.z) > S.L) continue;
      const [lx, , lz] = toCraft(p, x, y, z, this._l);
      for (const f of S.floors) {
        if (lx < f[0] || lx > f[3] || lz < f[2] || lz > f[5]) continue;
        const w = toWorld(p, lx, f[4], lz, this._w)[1];
        if (w <= y + STEP && w > h) h = w;
      }
    }
    return h;
  }

  /** physics.extra: whether (x, y, z) is inside a craft's hull. */
  blocked(x, y, z) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], S = SHAPE[CRAFTS[i].kind];
      if (Math.abs(x - p.x) > S.L || Math.abs(z - p.z) > S.L) continue;
      const [lx, ly, lz] = toCraft(p, x, y, z, this._l);
      for (const b of S.hull) if (lx > b[0] && lx < b[3] && ly > b[1] && ly < b[4] && lz > b[2] && lz < b[5]) return true;
    }
    return false;
  }

  /**
   * physics.extra: keeps a body of radius r and height `height` at pos out of the crafts' hull boxes, pushing it out
   * sideways along the shortest way in the craft's frame. Feet at or above a box's top stand on it instead.
   */
  resolve(pos, r, height) {
    let hit = null;
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], S = SHAPE[CRAFTS[i].kind];
      if (Math.abs(pos.x - p.x) > S.L + r || Math.abs(pos.z - p.z) > S.L + r) continue;
      for (const b of S.hull) {
        const [lx, ly, lz] = toCraft(p, pos.x, pos.y, pos.z, this._l);
        if (ly + height <= b[1] || ly >= b[4] - LAND) continue;
        if (lx <= b[0] - r || lx >= b[3] + r || lz <= b[2] - r || lz >= b[5] + r) continue;
        const out = [lx - (b[0] - r), b[3] + r - lx, lz - (b[2] - r), b[5] + r - lz], m = Math.min(...out);
        let nx = lx, nz = lz;
        if (m === out[0]) nx = b[0] - r;
        else if (m === out[1]) nx = b[3] + r;
        else if (m === out[2]) nz = b[2] - r;
        else nz = b[5] + r;
        const [x, , z] = toWorld(p, nx, ly, nz, this._w), dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz) || 1;
        pos.x = x;
        pos.z = z;
        hit = { nx: dx / d, nz: dz / d };
      }
    }
    return hit;
  }
}

