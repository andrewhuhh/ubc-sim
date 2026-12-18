import { heightAt, WATER_LEVEL } from './terrain.js';
import { SPECIES, TRUNK, treeSpec } from './trees.js';
import { colliders, SOLID } from './colliders.js';
import { seaAt } from '../activities/fishing/offshore.js';
import { CRAFTS } from './craftdata.js';
import { ENVELOPE, contact } from './craftfly.js';

// The world as a flown craft meets it (world/craftfly.js env): the ground or water under a point, the crowns it brushes
// (env.brush: foliage never holds a craft up, it eases it toward the clearance), and the deepest overlap with tree
// trunks (pushing only sideways, so nothing perches on one), buildings (their walls as thin boxes that also push only sideways, and the roof under a craft that got below it), the
// colliders' solid shapes (props, parked and driven vehicles), other players and the other craft. Crowns and trunks come from
// data.trees, bucketed by CELL m at construction (boot); a building's wall boxes are made the first time a craft
// comes near it and kept.

const CELL = 32;
/** A crown meets a craft at this share of its drawn radius (the outer leaves give). */
const LEAVES = 0.8;
/** Wall boxes are this thick (m). */
const WALL = 0.6;
/** A collider cylinder thinner than this (m: a trunk, a post, a pole) only pushes sideways, as the trunks do. */
const POLE = 1;
/** A trunk reaches this share of its tree's height (up through the crown). */
const TRUNK_UP = 0.9;
/** A crown brushes a craft within this share of the craft's reach (its rotor or wings, not its outer bound). */
const BRUSH = 0.6;
/** A craft whose origin is this far (m) under a roof it is over has got inside the building: the roof pushes it out. Above, the roof is the surface (surface()). */
const ROOF = 0.05;
/** A player's capsule: radius and height. */
const BODY = { r: 0.35, h: 1.8 };

export class CraftWorld {
  /** trees: data.trees; physics: the world's Physics; players(): [{ x, y, z }] other players; poses: Crafts.poses. */
  constructor({ trees, physics, players = () => [], poses }) {
    this.physics = physics;
    this.players = players;
    this.poses = poses;
    this.crowns = new Map();
    this.trunks = new Map();
    const add = (m, k, o) => {
      let l = m.get(k);
      if (!l) m.set(k, (l = []));
      l.push(o);
    };
    for (const t of trees) {
      const { sp, s, sy } = treeSpec(t), S = SPECIES[sp], g = heightAt(t[0], t[1]), k = this.key(Math.floor(t[0] / CELL), Math.floor(t[1] / CELL));
      add(this.crowns, k, { t: 'cyl', x: t[0], z: t[1], r: S.R * s * LEAVES * (t[5] ?? 1), y0: g + S.base * sy, y1: g + S.H * sy });
      add(this.trunks, k, { t: 'cyl', x: t[0], z: t[1], r: TRUNK[sp] * s, y0: g - 0.3, y1: g + S.H * sy * TRUNK_UP, side: true });
    }
    this._b = { x: 0, z: 0, w: 0 };
    this.walls = new WeakMap();
    this.list = [];
    this.roofs = [];
    this.bodies = [];
    this.others = CRAFTS.map((c, i) => ({ t: 'craft', i, p: poses[i] }));
    this.surface = this.surface.bind(this);
    this.hit = this.hit.bind(this);
    this.brush = this.brush.bind(this);
    this._sf = { h: 0, water: false };
  }

  key(ix, iz) {
    return ix * 65536 + iz;
  }

  /**
   * The ground, roof or water height under (x, z), and whether it is water. A building's roof (with what stands on it)
   * is the surface whether or not its interior is open here, so every client and the pilot's reports agree on it.
   */
  surface(x, z) {
    const h = heightAt(x, z), sf = this._sf;
    const w = this.physics.waterAt?.(x, z), level = w ? w.level : seaAt(x, z) || h < WATER_LEVEL ? WATER_LEVEL : -Infinity;
    sf.water = level > h;
    sf.h = sf.water ? level : h;
    const b = this.physics.buildingAt?.(x, z);
    if (b) {
      const top = this.physics.surfaceAt ? this.physics.surfaceAt(b, x, z) : this.physics.topAt(b, x, z);
      if (top > sf.h) {
        sf.h = top;
        sf.water = false;
      }
    }
    return sf;
  }

  /** A building's walls as boxes, made once; `out` the side of each (along its box's z) that faces out of the building, which a craft in it is pushed to. */
  wallsOf(b) {
    let w = this.walls.get(b);
    if (w) return w;
    w = [];
    for (const r of b.rings) for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const out = this.physics.contains(b, mx - uz * 0.05, mz + ux * 0.05) ? -1 : 1;
      w.push({ t: 'box', x: mx, z: mz, a: Math.atan2(-uz, ux), hx: len / 2, hz: WALL / 2, y0: b.m, y1: b.top, side: true, out });
    }
    this.walls.set(b, w);
    return w;
  }

  /** The obstacles within reach of craft s, gathered into this.list. */
  gather(s) {
    const R = ENVELOPE[CRAFTS[s.i].kind].R + 2, x0 = s.x - R, x1 = s.x + R, z0 = s.z - R, z1 = s.z + R, list = this.list;
    list.length = 0;
    for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
      const l = this.trunks.get(this.key(ix, iz));
      if (l) for (const o of l) if (o.y1 > s.y - R && o.y0 < s.y + R) list.push(o);
    }
    const n = colliders.gather(x0, z0, x1, z1, SOLID);
    for (let k = 0; k < n; k++) {
      const c = colliders.buf[k];
      if (c.y1 < s.y - R || c.y0 > s.y + R) continue;
      list.push(c.k === 1 ? { t: 'cyl', x: c.x, z: c.z, r: c.r, y0: c.y0, y1: c.y1, side: c.r < POLE } : { t: 'box', x: c.x, z: c.z, a: Math.atan2(-c.uz, c.ux), hx: c.hx, hz: c.hz, y0: c.y0, y1: c.y1 });
    }
    let r = 0;
    this.physics.query(x0, z0, x1, z1, (b) => {
      if (b.top < s.y - R || b.m > s.y + R) return;
      for (const w of this.wallsOf(b)) list.push(w);
      const top = this.physics.topAt(b, s.x, s.z);
      if (s.y < top - ROOF && this.physics.contains(b, s.x, s.z)) {
        const o = (this.roofs[r++] ||= { t: 'box', x: 0, z: 0, a: 0, hx: 0, hz: 0, y0: 0, y1: 0 });
        Object.assign(o, { x: s.x, z: s.z, a: 0, hx: R, hz: R, y0: b.m, y1: top });
        list.push(o);
      }
    });
    let n2 = 0;
    for (const p of this.players()) {
      if (Math.abs(p.x - s.x) > R || Math.abs(p.z - s.z) > R) continue;
      const o = (this.bodies[n2++] ||= { t: 'cyl', x: 0, z: 0, r: BODY.r, y0: 0, y1: 0 });
      o.x = p.x;
      o.z = p.z;
      o.y0 = p.y;
      o.y1 = p.y + BODY.h;
      list.push(o);
    }
    for (const o of this.others) if (o.i !== s.i) list.push(o);
    return list;
  }

  /**
   * env.brush: the crowns craft s is in, which never hold it up: { x, z } the way out of them (away from each crown's
   * trunk, the deeper the more) and w how deep in it is, 0 clear to 1 at a trunk.
   */
  brush(s) {
    const R = ENVELOPE[CRAFTS[s.i].kind].R, reach = R * BRUSH, b = this._b;
    b.x = b.z = b.w = 0;
    for (let ix = Math.floor((s.x - R - 8) / CELL); ix <= Math.floor((s.x + R + 8) / CELL); ix++) for (let iz = Math.floor((s.z - R - 8) / CELL); iz <= Math.floor((s.z + R + 8) / CELL); iz++) {
      const l = this.crowns.get(this.key(ix, iz));
      if (l) for (const o of l) {
        if (o.y1 < s.y - R || o.y0 > s.y + R) continue;
        const hx = s.x - o.x, hz = s.z - o.z, hd = Math.hypot(hx, hz), far = o.r + reach;
        if (hd >= far) continue;
        const w = 1 - hd / far;
        if (hd > 1e-3) {
          b.x += (hx / hd) * w;
          b.z += (hz / hd) * w;
        } else {
          b.x += Math.sin(s.a) * w;
          b.z += Math.cos(s.a) * w;
        }
        b.w = Math.max(b.w, w);
      }
    }
    return b;
  }

  /** env.hit: the deepest overlap of craft s with the world. */
  hit(s) {
    return contact(s, this.gather(s));
  }
}
