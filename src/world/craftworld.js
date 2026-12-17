import { heightAt, WATER_LEVEL } from './terrain.js';
import { SPECIES, treeSpec } from './trees.js';
import { colliders, SOLID } from './colliders.js';
import { seaAt } from '../activities/fishing/offshore.js';
import { CRAFTS } from './craftdata.js';
import { ENVELOPE, contact } from './craftfly.js';

// The world as a flown craft meets it (world/craftfly.js env): the ground or water under a point, and the deepest
// overlap with tree trunks and crowns, buildings (their walls as thin boxes, and the roof under a craft over one), the
// colliders' solid shapes (props, parked and driven vehicles), other players and the other craft. Crowns come from
// data.trees, bucketed by CELL m at construction (boot); a building's wall boxes are made the first time a craft
// comes near it and kept.

const CELL = 32;
/** A crown meets a craft at this share of its drawn radius (the outer leaves give). */
const LEAVES = 0.8;
/** Wall boxes are this thick (m). */
const WALL = 0.6;
/** A player's capsule: radius and height. */
const BODY = { r: 0.35, h: 1.8 };

export class CraftWorld {
  /** trees: data.trees; physics: the world's Physics; players(): [{ x, y, z }] other players; poses: Crafts.poses. */
  constructor({ trees, physics, players = () => [], poses }) {
    this.physics = physics;
    this.players = players;
    this.poses = poses;
    this.crowns = new Map();
    for (const t of trees) {
      const { sp, s, sy } = treeSpec(t), S = SPECIES[sp], g = heightAt(t[0], t[1]);
      const o = { t: 'cyl', x: t[0], z: t[1], r: S.R * s * LEAVES * (t[5] ?? 1), y0: g + S.base * sy, y1: g + S.H * sy };
      const k = this.key(Math.floor(t[0] / CELL), Math.floor(t[1] / CELL));
      let l = this.crowns.get(k);
      if (!l) this.crowns.set(k, (l = []));
      l.push(o);
    }
    this.walls = new WeakMap();
    this.list = [];
    this.roofs = [];
    this.bodies = [];
    this.others = CRAFTS.map((c, i) => ({ t: 'craft', i, p: poses[i] }));
    this.surface = this.surface.bind(this);
    this.hit = this.hit.bind(this);
    this._sf = { h: 0, water: false };
  }

  key(ix, iz) {
    return ix * 65536 + iz;
  }

  /** The ground, roof or water height under (x, z), and whether it is water. */
  surface(x, z) {
    const h = heightAt(x, z), sf = this._sf;
    const w = this.physics.waterAt?.(x, z), level = w ? w.level : seaAt(x, z) || h < WATER_LEVEL ? WATER_LEVEL : -Infinity;
    sf.water = level > h;
    sf.h = sf.water ? level : h;
    const b = this.physics.buildingAt?.(x, z);
    if (b && !b.open) {
      const top = this.physics.topAt(b, x, z);
      if (top > sf.h) {
        sf.h = top;
        sf.water = false;
      }
    }
    return sf;
  }

  /** A building's walls as boxes, made once. */
  wallsOf(b) {
    let w = this.walls.get(b);
    if (w) return w;
    w = [];
    for (const r of b.rings) for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      w.push({ t: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, a: Math.atan2(-uz, ux), hx: len / 2, hz: WALL / 2, y0: b.m, y1: b.top });
    }
    this.walls.set(b, w);
    return w;
  }

  /** The obstacles within reach of craft s, gathered into this.list. */
  gather(s) {
    const R = ENVELOPE[CRAFTS[s.i].kind].R + 2, x0 = s.x - R, x1 = s.x + R, z0 = s.z - R, z1 = s.z + R, list = this.list;
    list.length = 0;
    for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
      const l = this.crowns.get(this.key(ix, iz));
      if (l) for (const o of l) if (o.y1 > s.y - R && o.y0 < s.y + R) list.push(o);
    }
    const n = colliders.gather(x0, z0, x1, z1, SOLID);
    for (let k = 0; k < n; k++) {
      const c = colliders.buf[k];
      if (c.y1 < s.y - R || c.y0 > s.y + R) continue;
      list.push(c.k === 1 ? { t: 'cyl', x: c.x, z: c.z, r: c.r, y0: c.y0, y1: c.y1 } : { t: 'box', x: c.x, z: c.z, a: Math.atan2(-c.uz, c.ux), hx: c.hx, hz: c.hz, y0: c.y0, y1: c.y1 });
    }
    let r = 0;
    this.physics.query(x0, z0, x1, z1, (b) => {
      if (b.top < s.y - R || b.m > s.y + R) return;
      for (const w of this.wallsOf(b)) list.push(w);
      if (this.physics.contains(b, s.x, s.z)) {
        const o = (this.roofs[r++] ||= { t: 'box', x: 0, z: 0, a: 0, hx: 0, hz: 0, y0: 0, y1: 0 });
        Object.assign(o, { x: s.x, z: s.z, a: 0, hx: R, hz: R, y0: b.m, y1: this.physics.topAt(b, s.x, s.z) });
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

  /** env.hit: the deepest overlap of craft s with the world. */
  hit(s) {
    return contact(s, this.gather(s));
  }
}
