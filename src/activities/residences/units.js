import * as THREE from 'three';
import { UNITS, UNIT, PAINTS } from './homedata.js';
import { UNIT_PLANS } from './unitplan.js';
import { paintMaterial } from '../../render/paint.js';
import { merge } from '../kit/clubkit.js';
import { baseOf, heightAt } from '../../world/terrain.js';
import { colliders, ARCH, RIM } from '../../world/colliders.js';
import { economy, onEconomy } from '../../net/ledger.js';
import { keyLive } from '../../economy/actions.js';
import { price, category, HOME } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { repaint } from '../../economy/home.js';
import { now } from '../../core/realtime.js';
import { store } from '../../core/store.js';
import { addEmitter } from '../../render/emitters.js';

// The units themselves: each residence's room (unitplan.js) built behind its lobby (homedata.js `door`), with a short hall
// from the building's door to the unit's own door, which opens only while the account's key is live. Inside: the bed
// (where you wake), the wardrobe that is the locker, and the display hooks, which hang the locker's best finds (trophy
// mounts first) as their own 3D models. A unit is built when the player comes near and dropped past LEAVE.

/** The hall between the building's door and the unit's door, in metres. */
const HALL = 1.8;
const WALL = 0.12;
const NEAR = 30, LEAVE = 45;
const REACH = 1.6;
/** Plaque size (m) and how big a hung find may be. */
const PLAQUE = [0.36, 0.44], FIT = 0.34;
const FRAME = '#c8a57a';
/** The entrance frame and canopy on the facade. */
const FRAME_OUT = '#e8e4da', CANOPY = '#002145';
/** Indoors gets no sky light from above, so the room carries a little of its own: the ceiling lights, without a real light. */
const ROOM_GLOW = '#3a3832';
/** The saved choice to wake in the home's bed (a unit id), on this device. */
const WAKE = 'homewake';

/** Where a unit's room sits: G is its door wall's centre, r its right (looking in), n out of the building, y its floor. */
function placeOf(unit, physics) {
  const P = UNIT_PLANS[unit.id], [x, z, yaw] = unit.door, [W] = P.size;
  const n = { x: Math.sin(yaw), z: Math.cos(yaw) }, r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const wall = { x: x - n.x * 3, z: z - n.z * 3 }, off = W / 2 - P.door[0];
  const G = { x: wall.x - n.x * HALL + r.x * off, z: wall.z - n.z * HALL + r.z * off };
  const rec = physics?.list.find((b) => b.name === unit.building && physics.contains(b, wall.x - n.x, wall.z - n.z)) ?? null;
  const pl = { P, yaw, n, r, wall, G, rec, y: rec ? baseOf(rec.src) : 0 }, D = P.size[1];
  for (let s = 0; s <= W; s += W / 3) for (let t = -HALL; t <= D; t += (D + HALL) / 4) { const [x, z] = world(pl, s, t); pl.y = Math.max(pl.y, heightAt(x, z) + 0.03); }
  return pl;
}

/** Unit-local (s, t) to world [x, z]. */
const world = (pl, s, t) => [pl.G.x + pl.r.x * (s - pl.P.size[0] / 2) - pl.n.x * t, pl.G.z + pl.r.z * (s - pl.P.size[0] / 2) - pl.n.z * t];

/** Whether a world point stands inside the room itself (not the hall, and not outside its walls). */
function inRoom(pl, p) {
  const dx = p.x - pl.G.x, dz = p.z - pl.G.z, [W, D, H] = pl.P.size;
  const s = W / 2 + dx * pl.r.x + dz * pl.r.z, t = -(dx * pl.n.x + dz * pl.n.z);
  return s > 0 && s < W && t > 0 && t < D && p.y > pl.y - 0.5 && p.y < pl.y + H;
}

/** The room's boxes: the plan's furniture plus the floor, ceiling, walls (gaps at both doors) and the hooks' plaques. */
function boxes(P, wall = P.wall) {
  const [W, D, H] = P.size, [ds, dw] = P.door, out = [...P.boxes];
  out.push([W / 2, (D - HALL) / 2, -0.02, W + 2 * WALL, 0.02, D + HALL, P.floor, false], [W / 2, (D - HALL) / 2, H, W + 2 * WALL, 0.04, D + HALL, '#f7f6f2', false]);
  out.push([-WALL / 2, (D - HALL) / 2, 0, WALL, H, D + HALL, wall, true], [W + WALL / 2, (D - HALL) / 2, 0, WALL, H, D + HALL, wall, true], [W / 2, D + WALL / 2, 0, W + 2 * WALL, H, WALL, wall, true]);
  const l = ds - dw / 2, rgt = ds + dw / 2;
  out.push([l / 2, 0, 0, l, H, WALL, wall, true], [(rgt + W) / 2, 0, 0, W - rgt, H, WALL, wall, true], [ds, 0, 2.1, dw, H - 2.1, WALL, wall, false]);
  const f = -HALL + WALL / 2 + 0.03;
  out.push([l / 2, f, 0, l, H, WALL, '#d9d4ca', true], [(rgt + W) / 2, f, 0, W - rgt, H, WALL, '#d9d4ca', true], [ds, f, 2.2, dw, H - 2.2, WALL, '#d9d4ca', false]);
  const o = -HALL - WALL / 2 - 0.06;
  out.push([ds, o, 0, dw, 2.2, 0.02, '#1f262e', false], [l - 0.05, o, 0, 0.1, 2.3, 0.08, '#3b3f44', false], [rgt + 0.05, o, 0, 0.1, 2.3, 0.08, '#3b3f44', false], [ds, o, 2.2, dw + 0.2, 0.1, 0.08, '#3b3f44', false]);
  for (const [s, t, y, f] of P.hooks) out.push([s + f * 0.015, t - (f ? 0 : 0.015), y, f ? 0.03 : PLAQUE[0], PLAQUE[1], f ? PLAQUE[0] : 0.03, FRAME, false]);
  return out;
}

/** What the hooks hang: trophy mounts first, then treasure, then the most valuable, from the locker. */
const shown = (items, n) => [...items].sort((a, b) => rank(b) - rank(a) || price(b) - price(a)).slice(0, n);
const rank = (e) => (e.k === 'trophy' ? 2 : category(e) === 'treasure' ? 1 : 0);

export class Units {
  /** ctx: { scene, player, physics, interiors, toast, model(item) returning an Object3D } */
  constructor(ctx) {
    this.ctx = ctx;
    this.material = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, emissive: ROOM_GLOW }), { snow: false });
    this.built = new Map();
    this.wake = store.get(WAKE, null);
    this.atLocker = false;
    let seen = economy().home;
    onEconomy((s) => {
      if (s.home === seen) return;
      seen = s.home;
      for (const b of [...this.built.values()]) {
        if (b.paint === this.paintOf(b.unit)) continue;
        this.drop(b);
        this.build(b.unit);
      }
      this.dress();
    });
    this.update(0);
  }

  get home() {
    return economy().home;
  }

  build(unit) {
    const pl = placeOf(unit, this.ctx.physics), group = new THREE.Group(), cg = 'unit:' + unit.id;
    group.position.set(pl.G.x, pl.y, pl.G.z);
    group.rotation.y = pl.yaw;
    const paint = this.paintOf(unit), all = boxes(pl.P, paint);
    const parts = all.map(([s, t, y, w, h, d, c]) => [new THREE.BoxGeometry(w, h, d).translate(s - pl.P.size[0] / 2, y + h / 2, -t), c]);
    const mesh = new THREE.Mesh(merge(parts), this.material);
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const [s, t, y, w, h, d, , solid] of all) {
      if (!solid) continue;
      const [x, z] = world(pl, s, t);
      colliders.obb(x, z, pl.r.x, pl.r.z, w / 2, d / 2, pl.y + y, pl.y + y + h, ARCH, cg);
    }
    const [ds, dw] = pl.P.door, leaf = new THREE.Mesh(merge([[new THREE.BoxGeometry(dw - 0.04, 2.08, 0.05).translate((dw - 0.04) / 2, 1.04, 0), '#c49a68'], [new THREE.BoxGeometry(0.03, 0.03, 0.14).translate(dw - 0.16, 1.0, 0), '#9aa0a6']]), this.material);
    leaf.position.set(ds - dw / 2 - pl.P.size[0] / 2 + 0.02, 0, 0);
    group.add(leaf);
    const [W, D] = pl.P.size, [fx, fz] = world(pl, W / 2, (D - HALL) / 2);
    colliders.obb(fx, fz, pl.r.x, pl.r.z, W / 2 + WALL, (D + HALL) / 2, pl.y - 0.4, pl.y, RIM, cg);
    if (pl.rec) this.open(pl, cg);
    const hung = new THREE.Group();
    group.add(hung);
    this.ctx.scene.add(group);
    const front = new THREE.Group(), [fs, fw] = pl.P.door, ex = fs - pl.P.size[0] / 2, ft = HALL + 0.06;
    front.position.copy(group.position);
    front.rotation.y = pl.yaw;
    const frame = new THREE.Mesh(merge([
      [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(ex - fw / 2 - 0.07, 1.2, ft), FRAME_OUT], [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(ex + fw / 2 + 0.07, 1.2, ft), FRAME_OUT],
      [new THREE.BoxGeometry(fw + 0.28, 0.16, 0.2).translate(ex, 2.32, ft), FRAME_OUT], [new THREE.BoxGeometry(fw + 0.9, 0.12, 0.9).translate(ex, 2.5, ft + 0.35), CANOPY], [new THREE.BoxGeometry(fw + 0.92, 0.04, 0.04).translate(ex, 2.46, ft + 0.8), '#f2a900'],
    ]), this.material);
    const panel = new THREE.Mesh(merge([[new THREE.BoxGeometry(fw, 2.24, 0.04).translate(ex, 1.12, ft - 0.04), '#26313a'], [new THREE.BoxGeometry(0.04, 0.3, 0.05).translate(ex + fw / 2 - 0.12, 1.05, ft), '#9aa0a6']]), this.material);
    front.add(frame, panel);
    this.ctx.scene.add(front);
    const [ls, lt, ly] = pl.P.lamp, [lx, lz] = world(pl, ls, lt);
    const lamp = addEmitter({ x: lx, y: pl.y + ly + 0.15, z: lz, color: '#ffd9a0', power: 0.6, range: 6, floor: pl.y, pool: 2.5, rank: 1.2 });
    const b = { unit, pl, group, mesh, leaf, hung, cg, lamp, paint, front, panel, door: null, open: 0, inside: null };
    this.reveal(b);
    this.built.set(unit.id, b);
    this.dressOne(b);
    return b;
  }

  /**
   * Opens the building's shell (physics record `open`, so it stops colliding) and stands in for it with a collider along
   * each outline edge, leaving a gap at the building's door: the only way in is the hall.
   */
  open(pl, cg) {
    pl.rec.open = true;
    const gap = pl.P.door[1] / 2 + 0.2, y0 = pl.y, y1 = pl.y + Math.min(pl.rec.H - pl.y, 6);
    for (const ring of pl.rec.rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const ax = ring[j], az = ring[j + 1], L = Math.hypot(ring[i] - ax, ring[i + 1] - az);
        if (L < 0.05) continue;
        const ux = (ring[i] - ax) / L, uz = (ring[i + 1] - az) / L, at = (pl.wall.x - ax) * ux + (pl.wall.z - az) * uz;
        const off = Math.abs((pl.wall.x - ax) * uz - (pl.wall.z - az) * ux) < 0.5;
        const spans = off && at > -gap && at < L + gap ? [[0, at - gap], [at + gap, L]] : [[0, L]];
        for (const [a, b] of spans) {
          if (b - a < 0.05) continue;
          const m = (a + b) / 2;
          colliders.obb(ax + ux * m, az + uz * m, ux, uz, (b - a) / 2, 0.15, y0, y1, ARCH, cg);
        }
      }
    }
  }

  drop(b) {
    if (b.pl.rec) b.pl.rec.open = false;
    this.ctx.interiors?.cut(b.cg, null);
    b.lamp.remove();
    colliders.remove(b.cg);
    colliders.remove(b.cg + ':door');
    b.group.removeFromParent();
    b.front.removeFromParent();
    for (const m of b.front.children) m.geometry.dispose();
    this.ctx.interiors?.cut(b.cg, null);
    b.mesh.geometry.dispose();
    b.leaf.geometry.dispose();
    this.clearHung(b);
    this.built.delete(b.unit.id);
  }

  clearHung(b) {
    for (const o of [...b.hung.children]) o.removeFromParent();
  }

  /** The wall colour of a unit: the account's own paint in its own unit, else the plan's. */
  paintOf(unit) {
    const h = this.home;
    return h?.unit === unit.id && h.paint ? PAINTS[h.paint] : UNIT_PLANS[unit.id].wall;
  }

  /** Re-hangs the finds in the account's unit. */
  dress() {
    for (const b of this.built.values()) this.dressOne(b);
  }

  dressOne(b) {
    this.clearHung(b);
    const h = this.home;
    if (h?.unit !== b.unit.id) return;
    const P = b.pl.P, W = P.size[0], list = shown(h.items, P.hooks.length);
    list.forEach((e, i) => {
      const obj = this.ctx.model?.(e);
      if (!obj) return;
      const [s, t, y, f] = P.hooks[i], box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const k = FIT / Math.max(size.x, size.y, size.z, 1e-3), holder = new THREE.Group();
      obj.position.sub(c);
      holder.add(obj);
      holder.scale.setScalar(k);
      holder.position.set(s - W / 2 + f * 0.16, y + PLAQUE[1] / 2, -(t - (f ? 0 : 0.16)));
      holder.rotation.y = f === 1 ? Math.PI / 2 : f === -1 ? -Math.PI / 2 : Math.PI;
      b.hung.add(holder);
    });
  }

  /** The door opens for the account's own unit while its key is live; otherwise it is shut and solid. */
  doors(dt) {
    const h = this.home, t = now(), P = this.ctx.player.pos;
    for (const b of this.built.values()) {
      const [ds] = b.pl.P.door, [x, z] = world(b.pl, ds, 0);
      const want = h?.unit === b.unit.id && keyLive(h, t) && Math.hypot(P.x - x, P.z - z) < 3 ? 1 : 0;
      b.open += Math.sign(want - b.open) * Math.min(Math.abs(want - b.open), dt * 2.5);
      b.leaf.rotation.y = -b.open * Math.PI * 0.55;
      const shut = b.open < 0.5;
      if (shut && !b.door) b.door = colliders.obb(x, z, b.pl.r.x, b.pl.r.z, b.pl.P.door[1] / 2, 0.06, b.pl.y, b.pl.y + 2.1, ARCH, b.cg + ':door');
      else if (!shut && b.door) { colliders.remove(b.cg + ':door'); b.door = null; }
    }
  }

  /** Bed and locker in reach in the account's own unit, as faced-pick candidates. */
  target(hint, actions) {
    const h = this.home, b = h?.unit && this.built.get(h.unit);
    this.atLocker = false;
    if (!b || !keyLive(h, now()) || !inRoom(b.pl, this.ctx.player.pos)) return null;
    const P = this.ctx.player.pos, out = [];
    const [ls, lt, lf] = b.pl.P.locker, [lx, lz] = world(b.pl, ls, lf + 0.4);
    const [bs, bt] = b.pl.P.bed, [bx, bz] = world(b.pl, bs, bt);
    if (Math.hypot(P.x - lx, P.z - lz) < REACH + 0.6) {
      this.atLocker = true;
      out.push({ key: 'locker:' + b.unit.id, x: lx, z: lz, prompt: hint + ' Open locker', act: actions.locker });
    }
    const [ps, pt] = [b.pl.P.door[0], 0.6], [px, pz] = world(b.pl, ps, pt);
    if (Math.hypot(P.x - px, P.z - pz) < REACH) {
      out.push({ key: 'paint:' + b.unit.id, x: px, z: pz, prompt: hint + ' Repaint · ' + money(HOME.paint), act: () => {
        const r = repaint(((h.paint || 0) + 1) % PAINTS.length);
        if (!r.ok) this.ctx.toast?.(r.err === 'funds' ? 'Not enough on your meal plan' : 'Can\'t repaint now', 1800);
      } });
    }
    if (Math.hypot(P.x - bx, P.z - bz) < REACH + 0.4) {
      const here = this.wake === b.unit.id;
      out.push({ key: 'bed:' + b.unit.id, x: bx, z: bz, prompt: hint + (here ? ' Stop waking here' : ' Wake up here'), act: () => this.setWake(here ? null : b.unit.id) });
    }
    return out;
  }

  setWake(id) {
    this.wake = id;
    store.set(WAKE, id);
    this.ctx.toast?.(id ? 'You\'ll wake up here' : 'You\'ll wake up where you leave off', 2000);
  }

  /**
   * The room shows only while the player is in it, its hall or just outside its door, so it is never seen through the
   * building's windows; then the facade opens at the door (a shell cut) in place of the closed glass panel.
   */
  reveal(b) {
    const pl = b.pl, p = this.ctx.player.pos, [W, D] = pl.P.size, dx = p.x - pl.G.x, dz = p.z - pl.G.z;
    const s = W / 2 + dx * pl.r.x + dz * pl.r.z, t = -(dx * pl.n.x + dz * pl.n.z);
    const near = s > -1.5 && s < W + 1.5 && t > -HALL - 5 && t < D + 0.5 && p.y < pl.y + 4;
    if (near === b.inside) return;
    b.inside = near;
    b.group.visible = near;
    b.panel.visible = !near;
    b.lamp.on = near ? 1 : 0;
    if (!pl.rec) return;
    const [ds, dw] = pl.P.door, [cx, cz] = world(pl, ds, -HALL);
    this.ctx.interiors?.cut(b.cg, near ? { x: cx, y: pl.y + 1.1, z: cz, ux: pl.r.x, uz: pl.r.z, hs: dw / 2 + 0.05, hy: 1.12, ht: 0.8 } : null);
  }

  update(dt) {
    const P = this.ctx.player.pos;
    for (const unit of UNITS) {
      const [x, z] = unit.door, d = Math.hypot(P.x - x, P.z - z), b = this.built.get(unit.id);
      if (!b && d < NEAR) this.build(unit);
      else if (b && d > LEAVE) this.drop(b);
    }
    for (const b of this.built.values()) this.reveal(b);
    this.doors(dt);
  }
}

/** Where to wake on a fresh load: the bed of the account's unit, if the player chose it there and the key is live. */
export function wakeSpot() {
  const h = economy().home, id = store.get(WAKE, null), u = id && UNIT[id];
  if (!u || h?.unit !== u.id || !keyLive(h, now())) return null;
  const pl = placeOf(u, null), [bs, bt] = pl.P.bed, [x, z] = world(pl, bs, bt);
  return { x, z, heading: pl.yaw + Math.PI, label: u.name };
}
