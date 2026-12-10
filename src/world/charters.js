import * as THREE from 'three';
import { WATER_LEVEL } from './terrain.js';
import { STEP } from './physics.js';
import { kit, hull } from './seascape.js';
import { paintMaterial } from '../render/paint.js';
import { CHARTER as C, SWING, ANCHORAGES, HELMED, toLocal, toWorld, halfWidth, deckAt, heightOn, onHull, homeHull, hullPose } from './charterdata.js';

// The charter boats (world/charterdata.js): one sportfisher per anchorage, built at boot and drawn within SWING.range,
// posed every frame from the region's hull records (server/hulls.js; at home, the server's clock) so every player sees
// the same hull. The helm's holder poses theirs from player/helm.js instead (local). It is a physics.extra provider: the
// deck, cockpit sole, cabin roof, swim platform and step are floors; the rails, transom and cabin are walls to anyone
// standing on the deck; and the hull and swim platform push swimmers and small boats out. Players aboard ride along
// through player/aboard.js.

const HULLS = ['#eef0ee', '#1f3550', '#ece6da'], STRIPES = ['#1f3550', '#d9d6cc', '#8c2a2a'];
const TEAK = '#b58a5a', WHITE = '#f3f3ef', GLASS = '#1d2833', STEEL = '#c9cbcc', DARK = '#2a2e33';
const LAND = 0.35;
/** A record's correction eases in over EASE ms; one that moves a hull more than SNAP m is a jump. */
const EASE = 250, SNAP = 25;
const [CZ0, CZ1, CW, CH] = C.cabin;
const ROOF = C.deck + CH;
/** The furthest forward a body of radius r stands on the bow before the rails meet. */
const BOWS = new Map();
const bowLimit = (r) => {
  let z = BOWS.get(r);
  if (z !== undefined) return z;
  for (z = C.L / 2; z > 0 && halfWidth(z) - C.inset - r < 0.05; z -= 0.02);
  BOWS.set(r, z);
  return z;
};

function rod(k, a, b, t, color) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.BoxGeometry(t, len, t).applyMatrix4(new THREE.Matrix4().compose(A.add(d.clone().multiplyScalar(0.5)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  k.add(g, color);
}

/** One sportfisher's geometry in hull-local metres, waterline at y 0. */
function charter(i) {
  const k = kit(), box = () => new THREE.BoxGeometry(1, 1, 1), y = C.deck, L = C.L;
  k.add(hull(L, C.W, 2, C.deck), HULLS[i % 3]);
  for (const s of [-1, 1]) rod(k, [s * (halfWidth(-L / 2) + 0.005), 0.55, -L / 2 + 0.05], [s * (halfWidth(L / 2 - 1.3) + 0.005), 0.75, L / 2 - 1.3], 0.16, STRIPES[i % 3]);
  k.add(box(), TEAK, 0, y + 0.015, (-L / 2 + CZ0) / 2, C.W * 0.86, 0.03, CZ0 + L / 2 - 0.3);
  // Cabin, windows and the flybridge on its roof.
  k.add(box(), WHITE, 0, y + CH / 2, (CZ0 + CZ1) / 2, CW * 2, CH, CZ1 - CZ0);
  k.add(box(), GLASS, 0, y + CH * 0.68, (CZ0 + CZ1) / 2, CW * 2 + 0.03, 0.5, CZ1 - CZ0 - 0.4);
  k.add(box(), GLASS, 0, y + CH * 0.62, CZ0 - 0.01, 1.2, 1.1, 0.03);
  k.add(box(), DARK, 0, ROOF + 0.45, CZ1 - 0.7, 1, 0.9, 0.5);
  k.add(box(), WHITE, 0, ROOF + 0.55, CZ0 + 1, 1.4, 0.12, 0.6);
  for (const [x, z] of [[-CW + 0.05, CZ0 + 0.1], [CW - 0.05, CZ0 + 0.1], [-CW + 0.05, CZ1 - 0.2], [CW - 0.05, CZ1 - 0.2]]) rod(k, [x, ROOF, z], [x, ROOF + 2, z], 0.06, STEEL);
  k.add(box(), WHITE, 0, ROOF + 2.03, (CZ0 + CZ1) / 2 - 0.05, CW * 2 + 0.3, 0.08, CZ1 - CZ0 + 0.1);
  k.add(new THREE.IcosahedronGeometry(1, 1), WHITE, 0, ROOF + 2.2, CZ1 - 0.6, 0.28, 0.15, 0.28);
  for (const s of [-1, 1]) {
    rod(k, [s * CW, ROOF + 0.9, CZ0 + 0.2], [s * CW, ROOF + 0.9, CZ1 - 0.2], 0.04, STEEL);
    rod(k, [s * (CW - 0.1), ROOF + 2, (CZ0 + CZ1) / 2], [s * 4.2, ROOF + 6.2, CZ0 - 1.2], 0.05, STEEL);
  }
  for (const s of [-1, 1]) rod(k, [s * 0.3, y, CZ0 - 0.25], [s * 0.3, ROOF + 0.05, CZ0 - 0.05], 0.05, STEEL);
  for (let h = y + 0.35; h < ROOF; h += 0.35) rod(k, [-0.3, h, CZ0 - 0.25 + ((h - y) / (ROOF - y)) * 0.2], [0.3, h, CZ0 - 0.25 + ((h - y) / (ROOF - y)) * 0.2], 0.04, STEEL);
  // The fighting chair and rod holders in the cockpit.
  k.add(new THREE.CylinderGeometry(0.09, 0.14, 0.45, 8), STEEL, 0, y + 0.22, -4.2);
  k.add(box(), WHITE, 0, y + 0.5, -4.2, 0.6, 0.12, 0.55);
  k.add(box(), WHITE, 0, y + 0.8, -4.45, 0.6, 0.55, 0.1);
  for (const [x, z] of [[-1.6, -5.6], [1.6, -5.6], [-1.75, -3.4], [1.75, -3.4]]) rod(k, [x, y + 0.6, z], [x * 1.25, y + 2.6, z - 0.6], 0.03, DARK);
  // Rails along the edge, open across the transom gate.
  const side = [];
  for (let z = -L / 2 + C.inset; z <= bowLimit(0) + 1e-6; z += 0.5) side.push(z);
  side.push(L / 2 - 0.05);
  for (const s of [-1, 1]) {
    let prev = null;
    for (const z of side) {
      const x = s * Math.max(0, halfWidth(z) - C.inset), top = [x, deckAt(z) + C.rail, z];
      if (Math.round((z + L / 2) * 2) % 3 === 0 || z === side[side.length - 1]) rod(k, [x, deckAt(z), z], top, 0.04, STEEL);
      if (prev) rod(k, prev, top, 0.045, STEEL);
      prev = top;
    }
    const tz = -L / 2 + C.inset, tx = s * (halfWidth(-L / 2) - C.inset);
    rod(k, [tx, y + C.rail, tz], [s * C.gate, y + C.rail, tz], 0.045, STEEL);
    rod(k, [s * C.gate, y, tz], [s * C.gate, y + C.rail, tz], 0.04, STEEL);
    k.add(box(), HULLS[i % 3], s * (C.gate + (halfWidth(-L / 2) - C.gate) / 2), y + 0.25, -L / 2 + 0.04, halfWidth(-L / 2) - C.gate, 0.5, 0.08);
  }
  // Swim platform, the step up to the gate and the ladder down into the sea.
  const [sz, sw, sh] = C.swim, [dd, dh] = C.step;
  k.add(box(), TEAK, 0, sh - 0.05, (sz - L / 2) / 2, sw * 2, 0.1, -L / 2 - sz);
  k.add(box(), TEAK, 0, (sh + dh) / 2, -L / 2 - dd / 2, C.gate * 2, dh - sh, dd);
  for (const s of [-1, 1]) rod(k, [s * 0.25, sh, sz + 0.08], [s * 0.25, -0.9, sz + 0.02], 0.04, STEEL);
  for (let h = -0.75; h < sh; h += 0.3) rod(k, [-0.25, h, sz + 0.05], [0.25, h, sz + 0.05], 0.03, STEEL);
  return k.geo();
}

/** The anchor rode, out from the bow into the water: shown only while the hull is anchored. */
function rode() {
  const k = kit();
  rod(k, [0, deckAt(C.L / 2) - 0.1, C.L / 2 - 0.1], [0, -1.2, C.L / 2 + SWING.rode], 0.03, '#8a7a5c');
  return k.geo();
}

export class Charters {
  constructor({ scene, wake = null }) {
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }));
    this.materials = [this.mat];
    this.poses = ANCHORAGES.map(() => ({}));
    this.t = 0;
    this.meshes = ANCHORAGES.map((A, i) => {
      const m = new THREE.Mesh(charter(i), this.mat);
      m.castShadow = false;
      m.receiveShadow = true;
      m.rotation.order = 'YXZ';
      m.visible = false;
      m.matrixAutoUpdate = false;
      const r = new THREE.Mesh(this.rodeGeo ||= rode(), this.mat);
      r.matrixAutoUpdate = false;
      m.add(r);
      scene.add(m);
      return m;
    });
    /** The region's record for each charter, or null while it is at home. */
    this.recs = ANCHORAGES.map(() => null);
    /** The pose the helm's holder steers, { i, x, z, a }, or null: it wins over that charter's record here. */
    this.local = null;
    /** How far each hull is drawn from its record, eased away after a record moves it (x, z, a). */
    this.err = ANCHORAGES.map(() => ({ x: 0, z: 0, a: 0 }));
    this.last = 0;
    /** render/wake.js, fed from each hull's stern while she makes way (set by main.js). */
    this.wake = wake;
    this.speed = ANCHORAGES.map(() => 0);
    this.prev = ANCHORAGES.map(() => ({ x: NaN, z: NaN }));
    this.bow = bowLimit(0.36);
    this._l = [0, 0];
    this._w = [0, 0];
    this.update(0);
  }

  /** Poses every charter at server time `ms` and shows the ones within SWING.range of `focus`. */
  update(ms, focus = null, hidden = false) {
    this.t = ms / 1000;
    const dt = Math.max(0, ms - this.last) / 1000, ease = Math.exp(-dt * 1000 / EASE);
    this.last = ms;
    this.poses.forEach((p, i) => {
      const L = this.local?.i === i ? this.local : null, e = this.err[i];
      if (L) {
        hullPose(this.held(L, ms), ms, p);
        e.x = e.z = e.a = 0;
      } else {
        hullPose(this.recs[i] || homeHull(i), ms, p);
        e.x *= ease;
        e.z *= ease;
        e.a *= ease;
        p.x += e.x;
        p.z += e.z;
        p.a += e.a;
      }
      const m = this.meshes[i];
      m.children[0].visible = !L && !(this.recs[i] && this.recs[i][1]);
      m.visible = !hidden && !!focus && Math.hypot(p.x - focus.x, p.z - focus.z) < SWING.range;
      const q = this.prev[i], sp = dt > 0 && dt < 0.5 ? Math.hypot(p.x - q.x, p.z - q.z) / dt : 0;
      this.speed[i] += ((Number.isFinite(sp) ? sp : 0) - this.speed[i]) * 0.2;
      q.x = p.x;
      q.z = p.z;
      if (!m.visible) return;
      if (this.wake) {
        const [sx, sz] = toWorld(p, 0, -C.L / 2, this._w);
        this.wake.add('charter' + i, sx, WATER_LEVEL + 0.1, sz, p.a, this.speed[i], C.W / 2);
      }
      m.position.set(p.x, WATER_LEVEL + p.y, p.z);
      m.rotation.set(p.pitch, p.a, p.roll);
      m.updateMatrix();
      m.matrixWorldNeedsUpdate = true;
    });
  }

  /** The steered pose L as a helmed record at ms, for hullPose (its swell). */
  held(L, ms) {
    const r = (this._held ||= [0, HELMED, 0, 0, 0, 0, 0, 0, 0, 0]);
    r[0] = L.i;
    r[2] = L.x;
    r[3] = L.z;
    r[4] = L.a;
    r[8] = ms;
    return r;
  }

  /**
   * Takes the region's record for its charter (a home one clears it). The hull is drawn on from where it was, easing to
   * the record's path over EASE ms, unless that is a jump (the region sent it home or snapped it back).
   */
  apply(rec, ms) {
    const i = rec[0], p = this.poses[i], e = this.err[i];
    const was = { x: p.x, z: p.z, a: p.a };
    this.recs[i] = rec[8] ? rec : null;
    if (this.local?.i === i) return;
    hullPose(rec, ms, p);
    const dx = was.x - p.x, dz = was.z - p.z, da = Math.atan2(Math.sin(was.a - p.a), Math.cos(was.a - p.a));
    const jump = !Number.isFinite(dx) || Math.hypot(dx, dz) > SNAP;
    e.x = jump ? 0 : dx;
    e.z = jump ? 0 : dz;
    e.a = jump ? 0 : da;
    p.x += e.x;
    p.z += e.z;
    p.a += e.a;
  }

  /** Every charter back at home (a new connection, before the region's hulls). */
  reset() {
    this.recs.fill(null);
    for (const e of this.err) e.x = e.z = e.a = 0;
  }

  /** Whether charter i is away from its anchorage or under way (its walkers keep the normal gait). */
  away(i) {
    return !!this.recs[i] || this.local?.i === i;
  }

  /** Where world (x, y, z) stands on a charter: { i, lx, ly, lz } within pad m of its deck or platform and no lower than the platform, or null. */
  at(x, y, z, pad = 0.3) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i];
      if (Math.abs(x - p.x) > C.L || Math.abs(z - p.z) > C.L) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), ly = y - heightOn(p, lx, 0, lz, WATER_LEVEL);
      if (onHull(lx, lz, pad) && ly > C.swim[2] - 0.4) return { i, lx, ly, lz };
    }
    return null;
  }

  /** Whether world (x, z) lies within r m of a charter's hull (a small boat tied up alongside). */
  near(x, z, r) {
    return this.poses.some((p) => Math.hypot(x - p.x, z - p.z) < C.L / 2 + r);
  }

  /** Hull-local (lx, ly, lz) on charter i as world [x, y, z] at this frame's pose. */
  world(i, lx, ly, lz, out = [0, 0, 0]) {
    const p = this.poses[i], w = toWorld(p, lx, lz, this._w);
    out[0] = w[0];
    out[1] = heightOn(p, lx, ly, lz, WATER_LEVEL);
    out[2] = w[1];
    return out;
  }

  /** physics.extra: the deck, cockpit sole, cabin roof, swim platform and step under (x, z), for a body at y. */
  groundAt(x, z, y, h) {
    for (const p of this.poses) {
      if (Math.abs(x - p.x) > C.L || Math.abs(z - p.z) > C.L) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), ax = Math.abs(lx);
      let top = null;
      if (lz >= -C.L / 2 && lz <= C.L / 2 && ax <= halfWidth(lz)) top = lz >= CZ0 && lz <= CZ1 && ax <= CW ? ROOF : deckAt(lz);
      else if (lz < -C.L / 2 && lz >= C.swim[0] && ax <= C.swim[1]) top = lz >= -C.L / 2 - C.step[0] && ax <= C.gate ? C.step[1] : C.swim[2];
      if (top == null) continue;
      const w = heightOn(p, lx, top, lz, WATER_LEVEL);
      if (w <= y + STEP && w > h) h = w;
    }
    return h;
  }

  /** physics.extra: whether (x, y, z) is inside a hull below its deck or inside a cabin. */
  blocked(x, y, z) {
    for (const p of this.poses) {
      if (Math.abs(x - p.x) > C.L || Math.abs(z - p.z) > C.L) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), ly = y - heightOn(p, lx, 0, lz, WATER_LEVEL), ax = Math.abs(lx);
      if (lz >= -C.L / 2 && lz <= C.L / 2 && ax <= halfWidth(lz) && ly > C.deck - 2 && ly < deckAt(lz)) return true;
      if (lz >= CZ0 && lz <= CZ1 && ax <= CW && ly >= C.deck && ly < ROOF) return true;
    }
    return false;
  }

  /**
   * physics.extra: keeps a body of radius r and height `height` at pos out of the charters' solid parts. Standing on the
   * deck (feet within LAND of it and below the rail's top), the rails, transom and cabin hold it in, unless its centre
   * is past a side rail (jumped over it), which drops it clear of the hull; lower (on the swim platform or in the
   * water), the hull and the platform push it out, except through the transom gate.
   */
  resolve(pos, r, height) {
    let hit = null;
    for (const p of this.poses) {
      if (Math.abs(pos.x - p.x) > C.L + r || Math.abs(pos.z - p.z) > C.L + r) continue;
      const [lx0, lz0] = toLocal(p, pos.x, pos.z, this._l);
      let lx = lx0, lz = lz0;
      const ly = pos.y - heightOn(p, lx0, 0, lz0, WATER_LEVEL), deck = deckAt(Math.max(-C.L / 2, Math.min(C.L / 2, lz)));
      if (ly >= deck - LAND && onHull(lx, lz, r)) {
        if (ly >= deck + C.rail) continue;
        const side = halfWidth(Math.max(-C.L / 2, Math.min(C.L / 2, lz)));
        if (lz > -C.L / 2 + C.inset && Math.abs(lx) > side - C.inset) lx = Math.sign(lx || 1) * (side + r);
        else if (lz > -C.L / 2 - r) {
          const bow = bowLimit(r);
          if (lz > bow) lz = bow;
          const lim = Math.max(0, halfWidth(Math.max(-C.L / 2, lz)) - C.inset - r);
          if (Math.abs(lx) > lim) lx = Math.sign(lx) * lim;
          const back = -C.L / 2 + C.inset + r;
          if (lz < back && Math.abs(lx) > C.gate - r) lz = back;
        }
        if (ly < ROOF - LAND && lz > CZ0 - r && lz < CZ1 + r && Math.abs(lx) < CW + r) {
          const push = [CW + r - Math.abs(lx), lz - (CZ0 - r), CZ1 + r - lz];
          const m = Math.min(...push);
          if (m === push[0]) lx = Math.sign(lx || 1) * (CW + r);
          else if (m === push[1]) lz = CZ0 - r;
          else lz = CZ1 + r;
        }
      } else if (ly + height > 0 && ly < deck - LAND) {
        const gate = Math.abs(lx) <= C.gate - r && lz < -C.L / 2 + 0.6 && ly >= C.swim[2] - LAND;
        if (!gate && lz > -C.L / 2 - r && lz < C.L / 2 + r) {
          const zc = Math.max(-C.L / 2, Math.min(C.L / 2, lz)), hw = halfWidth(zc);
          if (Math.abs(lx) < hw + r) {
            const out = [hw + r - Math.abs(lx), lz - (-C.L / 2 - r), C.L / 2 + r - lz];
            const m = Math.min(...out);
            if (m === out[0]) lx = Math.sign(lx || 1) * (hw + r);
            else if (m === out[1]) lz = -C.L / 2 - r;
            else lz = C.L / 2 + r;
          }
        }
        if (ly < C.swim[2] - LAND && lz < -C.L / 2 && lz > C.swim[0] - r && Math.abs(lx) < C.swim[1] + r && ly + height > C.swim[2] - 0.1) {
          const out = [C.swim[1] + r - Math.abs(lx), lz - (C.swim[0] - r)];
          if (out[0] < out[1]) lx = Math.sign(lx || 1) * (C.swim[1] + r);
          else lz = C.swim[0] - r;
        }
      }
      if (lx === lx0 && lz === lz0) continue;
      const [x, z] = toWorld(p, lx, lz, this._w), nx = x - pos.x, nz = z - pos.z, d = Math.hypot(nx, nz) || 1;
      pos.x = x;
      pos.z = z;
      hit = { nx: nx / d, nz: nz / d };
    }
    return hit;
  }
}
