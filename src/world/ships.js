import * as THREE from 'three';
import { WATER_LEVEL } from './terrain.js';
import { STEP } from './physics.js';
import { kit, hull } from './seascape.js';
import { paintMaterial } from '../render/paint.js';
import { toLocal, toWorld, heightOn } from './charterdata.js';
import { SHIPS, KINDS, RIDE, shipPose, halfWidth, deckAt, sectionAt, wayAt, onShip, extent } from './shipdata.js';

// The ships offshore (world/shipdata.js): the freighters at anchor and the tugs on the tow lane, built at boot, posed
// every frame from the server's clock and drawn within RIDE.range, so every player sees the same ships. A physics.extra
// provider as world/charters.js is: decks, the accommodation ladder and the tops of what stands on deck are floors; the
// bulwarks and deckhouses hold walkers in or out; the hulls push swimmers and small boats away. Players aboard ride
// along through player/aboard.js.

/** Feet within LAND m of a deck count as standing on it. */
const LAND = 0.35;
const HULL = { container: ['#1f3550', '#2d3b2f', '#3b2d2a', '#25282b'], bulk: ['#2b2e33', '#5a2a24'], tanker: ['#25282b', '#30475e'], tow: ['#9b2c25'] };
const DECK = { container: '#5c6d5a', bulk: '#6d4b3a', tanker: '#7a6a55', tow: '#55606a' };
const BOOT = '#8e2f28', WHITE = '#ece9e2', GLASS = '#1d2833', STEEL = '#c9c3b6', DARK = '#26292c', RAIL = '#d9d6cc';
const BOXES = ['#b3392f', '#2f5d8c', '#d08a2b', '#3f7f4f', '#8c8f93', '#6b3f2a', '#c9c2b0', '#1f4f6f', '#7a2f5a', '#e0b13a'];

const box = () => new THREE.BoxGeometry(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

/** A bar t thick from a to b. */
function bar(k, a, b, t, color) {
  _a.set(...a);
  _b.set(...b);
  _d.subVectors(_b, _a);
  const len = _d.length();
  const g = box().applyMatrix4(new THREE.Matrix4().compose(_a.clone().addScaledVector(_d, 0.5), new THREE.Quaternion().setFromUnitVectors(_y, _d.normalize()), new THREE.Vector3(t, len, t)));
  k.add(g, color);
}

/** A plate h tall standing on the line from (x1, y1, z1) to (x2, y2, z2). */
function plate(k, x1, y1, z1, x2, y2, z2, h, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x1, y1, z1, x2, y2, z2, x2, y2 + h, z2, x1, y1, z1, x2, y2 + h, z2, x1, y1 + h, z1], 3));
  k.add(g, color);
}

/** A seeded random in [0, 1) from n, so every client draws the same containers. */
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The solids of kind K as boxes in hull-local metres above the waterline: { x, z, hx, hz, y0, y1 }. */
function solidsOf(K) {
  return (K.solids || []).map(([x, z, hx, hz, from, to]) => {
    const base = deckAt(sectionAt(K, z), z);
    return { x, z, hx, hz, y0: base + from, y1: base + to };
  });
}

/** One ship's geometry in hull-local metres, waterline at y 0. */
function shipGeo(S, i) {
  const K = KINDS[S.kind], k = kit(), hulls = HULL[S.kind], hc = hulls[i % hulls.length];
  K.sections.forEach((sec, n) => {
    const L = sec.L, z0 = sec.z - L / 2;
    k.add(hull(L, sec.W, sec.depth, sec.deck), n && S.kind === 'tow' ? '#55606a' : hc, 0, 0, sec.z);
    if (L > 60) k.add(box(), BOOT, 0, 0.4, sec.z - 2, sec.W * 0.87, 1, L * 0.86);
    k.add(box(), DECK[S.kind], 0, sec.deck + 0.03, z0 + (0.7 * L) / 2, sec.W * 0.94, 0.06, 0.7 * L - 0.6);
    const gap = K.way && sectionAt(K, K.way.top) === sec ? [K.way.top - 1.6, K.way.top] : null;
    for (const s of [-1, 1]) {
      const step = L > 60 ? 4 : 1;
      for (let z = z0 + K.inset; z < z0 + L - 0.01; z += step) {
        const z2 = Math.min(z0 + L, z + step), w1 = Math.max(0, halfWidth(sec, z) - K.inset), w2 = Math.max(0, halfWidth(sec, z2) - K.inset);
        if (gap && s === K.way.s && z2 > gap[0] && z < gap[1]) continue;
        plate(k, s * w1, deckAt(sec, z), z, s * w2, deckAt(sec, z2), z2, K.rail, n && S.kind === 'tow' ? '#3f474e' : S.kind === 'tow' ? DARK : hc);
      }
    }
    const tw = halfWidth(sec, z0 + K.inset) - K.inset;
    plate(k, -tw, sec.deck, z0 + K.inset, tw, sec.deck, z0 + K.inset, K.rail, S.kind === 'tow' ? DARK : hc);
  });
  const solids = solidsOf(K);
  if (S.kind === 'tow') towParts(k, solids);
  else freighterParts(k, S, i, K, solids);
  if (K.way) wayParts(k, K);
  return k.geo();
}

function freighterParts(k, S, i, K, solids) {
  const [house, funnel, ...rest] = solids, top = house.y1;
  k.add(box(), WHITE, house.x, (house.y0 + top) / 2, house.z, house.hx * 2, top - house.y0, house.hz * 2);
  for (let y = house.y0 + 2.6; y < top - 3; y += 2.8) k.add(box(), '#cfcac0', house.x, y, house.z, house.hx * 2 + 0.06, 0.25, house.hz * 2 + 0.06);
  k.add(box(), GLASS, 0, top - 1.6, house.z + house.hz + 0.02, house.hx * 2 - 1, 1.3, 0.05);
  k.add(box(), WHITE, 0, top - 0.4, house.z + house.hz - 2, KINDS[S.kind].sections[0].W, 0.5, 4);
  k.add(box(), GLASS, 0, top - 1.6, house.z + house.hz - 2, KINDS[S.kind].sections[0].W - 0.4, 1.2, 3.6);
  k.add(box(), ['#2f3b52', '#8c2a2a', '#d08a2b'][i % 3], funnel.x, (funnel.y0 + funnel.y1) / 2, funnel.z, funnel.hx * 2, funnel.y1 - funnel.y0, funnel.hz * 2);
  k.add(box(), DARK, funnel.x, funnel.y1 + 0.3, funnel.z, funnel.hx * 2 + 0.1, 0.6, funnel.hz * 2 + 0.1);
  bar(k, [0, top, house.z + 2], [0, top + 9, house.z + 2], 0.5, '#d9d9d6');
  const bow = extent(K)[1], sec = K.sections[0];
  bar(k, [0, deckAt(sec, bow - 6), bow - 6], [0, deckAt(sec, bow - 6) + 12, bow - 6], 0.5, '#d9d9d6');
  if (S.kind === 'container') {
    for (const b of rest) {
      if (b.hz < 5) continue;
      const rows = Math.round((b.hx * 2) / 2.6), tiers = Math.round((b.y1 - b.y0) / 2.6);
      for (let r = 0; r < rows; r++) for (let t = 0; t < tiers; t++) {
        const x = b.x - b.hx + (r + 0.5) * ((b.hx * 2) / rows), c = BOXES[Math.floor(hash(i * 997 + b.z * 13 + r * 7 + t * 3) * BOXES.length)];
        k.add(box(), c, x, b.y0 + (t + 0.5) * 2.6, b.z, (b.hx * 2) / rows - 0.12, 2.5, b.hz * 2 - 0.1);
      }
    }
  } else if (S.kind === 'bulk') {
    for (const b of rest) {
      if (b.hz > 4) {
        k.add(box(), '#6f7f6a', b.x, (b.y0 + b.y1) / 2, b.z, b.hx * 2, b.y1 - b.y0, b.hz * 2);
        k.add(box(), '#5a6a56', b.x, b.y1 + 0.05, b.z, 0.3, 0.1, b.hz * 2);
      } else {
        k.add(box(), '#d6b23a', b.x, (b.y0 + b.y1) / 2, b.z, b.hx * 2, b.y1 - b.y0, b.hz * 2);
        bar(k, [b.x, b.y1 - 1, b.z], [b.x + 9, b.y1 + 5, b.z + 12], 0.6, '#d6b23a');
        bar(k, [b.x, b.y1 + 1.5, b.z], [b.x + 9, b.y1 + 5, b.z + 12], 0.08, '#2a2a2a');
      }
    }
  } else {
    const [rack, manifold] = rest;
    k.add(box(), STEEL, rack.x, (rack.y0 + rack.y1) / 2, rack.z, rack.hx * 2, rack.y1 - rack.y0, rack.hz * 2);
    for (const dx of [-1.4, 0, 1.4]) bar(k, [rack.x + dx, rack.y1 + 0.25, rack.z - rack.hz], [rack.x + dx, rack.y1 + 0.25, rack.z + rack.hz], 0.5, '#b8b2a5');
    k.add(box(), '#a83a2e', manifold.x, (manifold.y0 + manifold.y1) / 2, manifold.z, manifold.hx * 2, manifold.y1 - manifold.y0, manifold.hz * 2);
  }
}

function towParts(k, solids) {
  const [house, ...boxes] = solids;
  k.add(box(), '#f0efe9', house.x, (house.y0 + house.y1) / 2, house.z, house.hx * 2, house.y1 - house.y0, house.hz * 2);
  k.add(box(), '#f0efe9', house.x, house.y1 + 0.8, house.z + 0.8, 3.4, 1.6, 3.2);
  k.add(box(), GLASS, house.x, house.y1 + 1, house.z + 0.8, 3.45, 0.5, 3.25);
  k.add(box(), '#e1b23a', 0, house.y1 + 0.6, house.z - 2.6, 1.2, 2.6, 1.4);
  k.add(box(), DARK, 0, house.y1 + 2, house.z - 2.6, 1.25, 0.4, 1.45);
  bar(k, [0, house.y1 + 1.6, house.z + 1.3], [0, house.y1 + 5, house.z + 1.3], 0.15, '#d9d9d6');
  bar(k, [0, 1.6, -8.8], [0, 1.4, -30.2], 0.08, '#2a2a2a');
  boxes.forEach((b, n) => {
    const tiers = Math.round((b.y1 - b.y0) / 2.6);
    for (let t = 0; t < tiers; t++) for (const s of [-1, 1]) k.add(box(), BOXES[(n * 3 + t * 5 + (s > 0 ? 1 : 0)) % BOXES.length], b.x + (s * b.hx) / 2, b.y0 + (t + 0.5) * 2.6, b.z, b.hx - 0.1, 2.5, b.hz * 2 - 0.1);
  });
}

function wayParts(k, K) {
  const W = K.way, s = W.s, top = wayAt(K, W.top), foot = wayAt(K, W.foot), x0 = top.x0, x1 = top.x1, xm = s * (x0 + x1) / 2;
  k.add(box(), STEEL, xm, foot.y - 0.08, W.foot + W.pad / 2, W.w, 0.16, W.pad);
  k.add(box(), STEEL, xm, top.y - 0.08, W.top - 0.8, W.w, 0.16, 1.6);
  const len = Math.hypot(W.foot - W.top, top.y - foot.y), ang = Math.atan2(top.y - foot.y, W.foot - W.top);
  k.add(box(), '#a9a397', xm, (top.y + foot.y) / 2 - 0.1, (W.foot + W.top) / 2, W.w, 0.12, len, ang);
  const ox = s * (x1 - 0.05);
  bar(k, [ox, top.y + 1, W.top - 1.6], [ox, top.y + 1, W.top], 0.06, RAIL);
  bar(k, [ox, top.y + 1, W.top], [ox, foot.y + 1, W.foot], 0.06, RAIL);
  for (let u = 0; u <= 1.001; u += 0.2) {
    const z = W.top + (W.foot - W.top) * u, y = top.y + (foot.y - top.y) * u;
    bar(k, [ox, y, z], [ox, y + 1, z], 0.05, RAIL);
  }
  bar(k, [s * (x0 + 0.1), top.y, W.top - 0.4], [s * (x0 + 0.1), 0.3, W.foot], 0.08, DARK);
}

export class Ships {
  constructor({ scene, wake = null }) {
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }));
    this.lampMat = new THREE.PointsMaterial({ color: '#ffe3a8', size: 3, sizeAttenuation: false });
    this.materials = [this.mat];
    this.poses = SHIPS.map(() => ({}));
    this.speed = SHIPS.map(() => 0);
    this.prev = SHIPS.map(() => ({ x: NaN, z: NaN }));
    this.wake = wake;
    this.last = 0;
    this.night = false;
    this.kinds = SHIPS.map((S) => KINDS[S.kind]);
    this.solids = this.kinds.map(solidsOf);
    this.reach = this.kinds.map((K) => {
      const [lo, hi] = extent(K);
      return Math.max(-lo, hi) + 4;
    });
    this.floor = this.kinds.map((K) => Math.min(K.way ? K.way.h : Infinity, ...K.sections.map((s) => s.deck)));
    this.bows = new Map();
    const geos = {};
    this.meshes = SHIPS.map((S, i) => {
      const m = new THREE.Mesh(shipGeo(S, i), this.mat);
      m.castShadow = false;
      m.receiveShadow = true;
      m.rotation.order = 'YXZ';
      m.visible = false;
      m.matrixAutoUpdate = false;
      const K = KINDS[S.kind], sec = K.sections[0], [, bow] = extent(K), house = this.solids[i][0];
      const pts = S.kind === 'tow' ? [[0, house.y1 + 5.2, house.z + 1.3], [0, 2.4, K.sections[1].z]] : [[0, house.y1 + 9.4, house.z + 2], [0, deckAt(sec, bow - 6) + 12.4, bow - 6], [sec.W / 2 - 1, sec.deck + 2, 0], [-sec.W / 2 + 1, sec.deck + 2, 0]];
      const g = (geos[S.kind + pts.length] ||= new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)));
      const lamps = new THREE.Points(g, this.lampMat);
      lamps.visible = false;
      m.add(lamps);
      scene.add(m);
      return m;
    });
    this._l = [0, 0];
    this._w = [0, 0];
    this.update(0);
  }

  /** Poses every ship at server time `ms` and shows the ones within RIDE.range of `focus`. */
  update(ms, focus = null, hidden = false) {
    const dt = Math.max(0, ms - this.last) / 1000;
    this.last = ms;
    this.poses.forEach((p, i) => {
      shipPose(i, ms / 1000, p);
      const q = this.prev[i], sp = dt > 0 && dt < 0.5 ? Math.hypot(p.x - q.x, p.z - q.z) / dt : 0;
      this.speed[i] += ((Number.isFinite(sp) ? sp : 0) - this.speed[i]) * 0.2;
      q.x = p.x;
      q.z = p.z;
      const m = this.meshes[i];
      m.visible = !hidden && !!focus && Math.hypot(p.x - focus.x, p.z - focus.z) < RIDE.range;
      if (!m.visible) return;
      if (this.wake && this.kinds[i].moving) {
        const K = this.kinds[i], [aft] = extent(K), [sx, sz] = toWorld(p, 0, aft, this._w);
        this.wake.add('ship' + i, sx, WATER_LEVEL + 0.1, sz, p.a, this.speed[i], K.sections[K.sections.length - 1].W / 2);
      }
      m.children[0].visible = this.night;
      m.position.set(p.x, WATER_LEVEL + p.y, p.z);
      m.rotation.set(p.pitch, p.a, p.roll);
      m.updateMatrix();
      m.matrixWorldNeedsUpdate = true;
    });
  }

  /** Lights the masthead and deck lamps after dark (day as render/sky.js gives it). */
  light(day) {
    this.night = day < 0.35;
  }

  /** Whether ship i is under way (its walkers keep the normal gait). */
  away(i) {
    return !!this.kinds[i]?.moving;
  }

  /** Where world (x, y, z) stands on a ship: { i, lx, ly, lz } within pad m of its decks or ladder and no lower than its lowest floor, or null. */
  at(x, y, z, pad = 0.3) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i];
      if (Math.abs(x - p.x) > this.reach[i] || Math.abs(z - p.z) > this.reach[i]) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), ly = y - heightOn(p, lx, 0, lz, WATER_LEVEL);
      if (ly > this.floor[i] - 0.4 && onShip(this.kinds[i], lx, lz, pad)) return { i, lx, ly, lz };
    }
    return null;
  }

  /** The ship whose hull or ladder lies within pad m of world (x, z) as drawn this frame, or -1. */
  over(x, z, pad = 0) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i];
      if (Math.abs(x - p.x) > this.reach[i] + pad || Math.abs(z - p.z) > this.reach[i] + pad) continue;
      const [lx, lz] = toLocal(p, x, z, this._l);
      if (onShip(this.kinds[i], lx, lz, pad)) return i;
    }
    return -1;
  }

  /** The height a cast lure rests at on a ship at world (x, z): her highest floor there, or the waterline within pad m of her hull; null clear of every ship. */
  topAt(x, z, pad = 0.8) {
    if (this.over(x, z, pad) < 0) return null;
    return Math.max(this.groundAt(x, z, 1e4, -Infinity), WATER_LEVEL);
  }

  /** Whether world (x, z) lies within r m of an anchored ship's hull (a small boat tied up alongside). */
  near(x, z, r) {
    const i = this.over(x, z, r);
    return i >= 0 && !this.kinds[i].moving;
  }

  /** Hull-local (lx, ly, lz) on ship i as world [x, y, z] at this frame's pose. */
  world(i, lx, ly, lz, out = [0, 0, 0]) {
    const p = this.poses[i], w = toWorld(p, lx, lz, this._w);
    out[0] = w[0];
    out[1] = heightOn(p, lx, ly, lz, WATER_LEVEL);
    out[2] = w[1];
    return out;
  }

  /** The furthest forward a body of radius r stands on section sec's bow before the bulwarks meet. */
  bowLimit(K, sec, r) {
    const key = sec.L + ':' + sec.W + ':' + sec.z + ':' + r;
    let z = this.bows.get(key);
    if (z !== undefined) return z;
    for (z = sec.z + sec.L / 2; z > sec.z && halfWidth(sec, z) - K.inset - r < 0.05; z -= 0.05);
    this.bows.set(key, z);
    return z;
  }

  /** physics.extra: the deck, the ladder and the tops of deck solids under (x, z), for a body at y. */
  groundAt(x, z, y, h) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], K = this.kinds[i];
      if (Math.abs(x - p.x) > this.reach[i] || Math.abs(z - p.z) > this.reach[i]) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), lift = (top) => {
        const w = heightOn(p, lx, top, lz, WATER_LEVEL);
        if (w <= y + STEP && w > h) h = w;
      };
      const sec = sectionAt(K, lz);
      if (sec && Math.abs(lx) <= halfWidth(sec, lz)) lift(deckAt(sec, lz));
      for (const b of this.solids[i]) if (Math.abs(lx - b.x) <= b.hx && Math.abs(lz - b.z) <= b.hz) lift(b.y1);
      const w = wayAt(K, lz);
      if (w && lx * K.way.s >= w.x0 && lx * K.way.s <= w.x1) lift(w.y);
    }
    return h;
  }

  /** physics.extra: whether (x, y, z) is inside a hull below its deck or inside something standing on it. */
  blocked(x, y, z) {
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], K = this.kinds[i];
      if (Math.abs(x - p.x) > this.reach[i] || Math.abs(z - p.z) > this.reach[i]) continue;
      const [lx, lz] = toLocal(p, x, z, this._l), ly = y - heightOn(p, lx, 0, lz, WATER_LEVEL), sec = sectionAt(K, lz);
      if (sec && Math.abs(lx) <= halfWidth(sec, lz) && ly > sec.deck - sec.depth && ly < deckAt(sec, lz)) return true;
      for (const b of this.solids[i]) if (Math.abs(lx - b.x) <= b.hx && Math.abs(lz - b.z) <= b.hz && ly >= b.y0 && ly < b.y1) return true;
    }
    return false;
  }

  /**
   * physics.extra: keeps a body of radius r and height `height` at pos out of the ships' solid parts. On a deck (feet
   * within LAND of it, below the bulwark's top) the bulwarks hold it in except at the ladder's head, unless its centre
   * is past one (jumped over), which drops it clear of the hull, and the deckhouses and cargo push it out; on the
   * ladder its outer rail and the hull keep it on; lower (in the water or a small boat) the hulls and the ladder's
   * landing push it away.
   */
  resolve(pos, r, height) {
    let hit = null;
    for (let i = 0; i < this.poses.length; i++) {
      const p = this.poses[i], K = this.kinds[i];
      if (Math.abs(pos.x - p.x) > this.reach[i] + r || Math.abs(pos.z - p.z) > this.reach[i] + r) continue;
      const [lx0, lz0] = toLocal(p, pos.x, pos.z, this._l);
      let lx = lx0, lz = lz0;
      const ly = pos.y - heightOn(p, lx0, 0, lz0, WATER_LEVEL), W = K.way, ws = W ? W.s : 0;
      const sec = sectionAt(K, lz, r), zc = sec ? Math.max(sec.z - sec.L / 2, Math.min(sec.z + sec.L / 2, lz)) : lz, deck = sec ? deckAt(sec, zc) : Infinity;
      const side = sec ? halfWidth(sec, zc) : 0, way = wayAt(K, lz);
      const inGap = !!W && sec === sectionAt(K, W.top) && lz >= W.top - 1.6 && lz <= W.top && lx * ws > 0;
      if (sec && ly >= deck - LAND && Math.abs(lx) <= side + r && (!way || lx * ws <= side + r || inGap)) {
        if (ly < deck + K.rail) {
          if (inGap) {
            if (lx * ws > side - K.inset - r) lz = Math.max(W.top - 1.6 + r, lx * ws > side ? lz : Math.min(W.top - r, lz));
            if (lx * ws > way.x1 - r) lx = ws * (way.x1 - r);
          } else if (lz > sec.z - sec.L / 2 + K.inset && Math.abs(lx) > side - K.inset) lx = Math.sign(lx || 1) * (side + r);
          else {
            const bow = this.bowLimit(K, sec, r);
            if (lz > bow) lz = bow;
            const lim = Math.max(0, halfWidth(sec, Math.max(sec.z - sec.L / 2, lz)) - K.inset - r);
            if (Math.abs(lx) > lim) lx = Math.sign(lx) * lim;
            const back = sec.z - sec.L / 2 + K.inset + r;
            if (lz < back) lz = back;
          }
        }
        for (const b of this.solids[i]) {
          if (ly >= b.y1 - LAND || ly + height <= b.y0) continue;
          const ox = b.hx + r - Math.abs(lx - b.x), oz = b.hz + r - Math.abs(lz - b.z);
          if (ox <= 0 || oz <= 0) continue;
          if (ox < oz) lx = b.x + Math.sign(lx - b.x || 1) * (b.hx + r);
          else lz = b.z + Math.sign(lz - b.z || 1) * (b.hz + r);
        }
      } else if (way && lx * ws >= way.x0 - r && lx * ws <= way.x1 + r && ly >= way.y - LAND) {
        if (lz <= W.foot && lx * ws > way.x1 - r) lx = ws * (way.x1 - r);
        if (lz > W.top && lx * ws < way.x0 + r) lx = ws * (way.x0 + r);
      } else if (sec && ly + height > sec.deck - sec.depth && ly < deck - LAND) {
        for (const s of K.sections) {
          const z0 = s.z - s.L / 2, z1 = s.z + s.L / 2;
          if (lz <= z0 - r || lz >= z1 + r) continue;
          const hw = halfWidth(s, Math.max(z0, Math.min(z1, lz)));
          if (Math.abs(lx) >= hw + r) continue;
          const out = [hw + r - Math.abs(lx), lz - (z0 - r), z1 + r - lz], m = Math.min(...out);
          if (m === out[0]) lx = Math.sign(lx || 1) * (hw + r);
          else if (m === out[1]) lz = z0 - r;
          else lz = z1 + r;
        }
      }
      if (way && ly < way.y - LAND && ly + height > way.y - 0.3 && lx * ws > way.x0 - r && lx * ws < way.x1 + r) {
        const out = [way.x1 + r - lx * ws, W.foot + W.pad + r - lz];
        if (out[0] <= out[1] || lz < W.foot) lx = ws * (way.x1 + r);
        else lz = W.foot + W.pad + r;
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
