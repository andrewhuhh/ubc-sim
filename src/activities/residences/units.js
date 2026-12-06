import * as THREE from 'three';
import { UNITS, UNIT, PAINTS } from './homedata.js';
import { UNIT_PLANS } from './unitplan.js';
import { DECOR_PIECE } from './decordata.js';
import { pieceBoxes, extent } from './decorfit.js';
import { REALM_Y } from './realm.js';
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
import { unitRoom } from '../../net/protocol.js';
import { account } from '../../net/account.js';

// The units: each residence's entrance on its facade (by the lobby kit, homedata.js `door`), and the room itself
// (unitplan.js), which is a realm (realm.js) of its own: E at the entrance takes the live key holder in, E at the
// room's door takes them back out to the kit. Inside: the bed (where you wake), the wardrobe that is the locker, the
// paint, and the display hooks, which hang the locker's best finds (trophy mounts first) as their own 3D models, and the
// decor the account has put out (decordata.js; arranged in decor.js).

/** The patch behind the facade entrance (across, deep, m) whose highest ground sets the entrance's floor. */
const SAMPLE = [3, 4.5];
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
/** The most decor pieces that light the room around them. */
const GLOWS = 3;
/** The saved choice to wake in the home's bed (a unit id), on this device. */
const WAKE = 'homewake';
/** The unit whose room the player is in (a unit id), kept while inside so a reload wakes there. */
const INSIDE = 'homein';

/** Whether the backpack holds the residence key to a unit (economy/actions.js syncKey). */
const hasKey = (unit) => economy().backpack.items.some((e) => e.k === 'key' && e.id === unit);

/** Where a unit's facade entrance sits: `wall` is its centre on the building's wall, n out of the building, y its floor. */
function placeOf(unit, physics) {
  const P = UNIT_PLANS[unit.id], [x, z, yaw] = unit.door, [W, D] = SAMPLE;
  const n = { x: Math.sin(yaw), z: Math.cos(yaw) }, r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const wall = { x: x - n.x * 3, z: z - n.z * 3 };
  const rec = physics?.list.find((b) => b.name === unit.building && physics.contains(b, wall.x - n.x, wall.z - n.z)) ?? null;
  let y = rec ? baseOf(rec.src) : 0;
  for (let s = -W / 2; s <= W / 2; s += W / 3) for (let t = 0; t <= D; t += D / 4) y = Math.max(y, heightAt(wall.x + r.x * s - n.x * t, wall.z + r.z * s - n.z * t) + 0.03);
  return { P, yaw, n, r, wall, y };
}

/** The room in its realm: above the lobby kit at REALM_Y, its door wall's centre G on the kit, the room behind it. */
function roomOf(unit) {
  const P = UNIT_PLANS[unit.id], [x, z, yaw] = unit.door, [W] = P.size;
  const n = { x: Math.sin(yaw), z: Math.cos(yaw) }, r = { x: Math.cos(yaw), z: -Math.sin(yaw) }, off = W / 2 - P.door[0];
  return { P, yaw, n, r, G: { x: x + r.x * off, z: z + r.z * off }, y: REALM_Y };
}

/** Unit-local (s, t) to world [x, z]. */
export const world = (pl, s, t) => [pl.G.x + pl.r.x * (s - pl.P.size[0] / 2) - pl.n.x * t, pl.G.z + pl.r.z * (s - pl.P.size[0] / 2) - pl.n.z * t];

/** The room's boxes: the plan's furniture plus the floor, ceiling, walls, the shut door and the hooks' plaques. */
function boxes(P, wall = P.wall) {
  const [W, D, H] = P.size, [ds, dw] = P.door, out = P.boxes.map((b) => (b[6] === 'wall' ? [...b.slice(0, 6), wall, b[7]] : b));
  out.push([W / 2, D / 2, -0.02, W + 2 * WALL, 0.02, D + 2 * WALL, P.floor, false], [W / 2, D / 2, H, W + 2 * WALL, 0.04, D + 2 * WALL, '#f7f6f2', false]);
  out.push([-WALL / 2, D / 2, 0, WALL, H, D, wall, true], [W + WALL / 2, D / 2, 0, WALL, H, D, wall, true], [W / 2, D + WALL / 2, 0, W + 2 * WALL, H, WALL, wall, true]);
  const l = ds - dw / 2, rgt = ds + dw / 2;
  out.push([l / 2, -WALL / 2, 0, l, H, WALL, wall, true], [(rgt + W) / 2, -WALL / 2, 0, W - rgt, H, WALL, wall, true], [ds, -WALL / 2, 2.1, dw, H - 2.1, WALL, wall, false]);
  out.push([ds, -0.03, 0, dw - 0.04, 2.08, 0.05, '#c49a68', true], [ds + dw / 2 - 0.16, 0.03, 1.0, 0.12, 0.03, 0.04, '#9aa0a6', false]);
  out.push([l - 0.04, 0.01, 0, 0.08, 2.18, 0.02, '#d9d4ca', false], [rgt + 0.04, 0.01, 0, 0.08, 2.18, 0.02, '#d9d4ca', false], [ds, 0.01, 2.1, dw + 0.16, 0.08, 0.02, '#d9d4ca', false]);
  for (const [s, t, y, f] of P.hooks) out.push([s + f * 0.015, t - (f ? 0 : 0.015), y, f ? 0.03 : PLAQUE[0], PLAQUE[1], f ? PLAQUE[0] : 0.03, FRAME, false]);
  return out;
}

/** What the hooks hang: trophy mounts first, then treasure, then the most valuable, from the locker. */
const shown = (items, n) => [...items].sort((a, b) => rank(b) - rank(a) || price(b) - price(a)).slice(0, n);
const rank = (e) => (e.k === 'trophy' ? 2 : category(e) === 'treasure' ? 1 : 0);

/** The kit's door point, facing out: where the player stands before going in and after coming out. */
const kitOf = (unit) => ({ x: unit.door[0], z: unit.door[1], heading: unit.door[2], label: unit.name, unit: unit.id });

export class Units {
  /** ctx: { scene, player, physics, realm, toast, model(item) returning an Object3D, busy(), decorate() starting decor.js's edit mode } */
  constructor(ctx) {
    this.ctx = ctx;
    this.material = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, emissive: ROOM_GLOW }), { snow: false });
    this.fronts = new Map();
    this.room = null;
    this.held = -1;
    this.wake = store.get(WAKE, null);
    let seen = economy().home;
    onEconomy((s) => {
      if (s.home === seen) return;
      seen = s.home;
      if (this.room && this.room.paint !== this.paintOf(this.room.unit)) this.paintRoom(this.room);
      if (this.room) this.dress(this.room);
    });
    this.update(0);
  }

  get home() {
    return economy().home;
  }

  /** Whether the player is in their own unit's realm: the whole room is home, so the locker opens anywhere in it. */
  get inside() {
    return !!this.room && this.ctx.realm.inside?.room === this.room.key;
  }

  /** The facade entrance: a frame, a canopy and a shut glass door on the building's wall. */
  front(unit) {
    const pl = placeOf(unit, this.ctx.physics), fw = pl.P.door[1], ft = 0.06, group = new THREE.Group();
    group.position.set(pl.wall.x, pl.y, pl.wall.z);
    group.rotation.y = pl.yaw;
    const geometry = merge([
      [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(-fw / 2 - 0.07, 1.2, ft), FRAME_OUT], [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(fw / 2 + 0.07, 1.2, ft), FRAME_OUT],
      [new THREE.BoxGeometry(fw + 0.28, 0.16, 0.2).translate(0, 2.32, ft), FRAME_OUT], [new THREE.BoxGeometry(fw + 0.9, 0.12, 0.9).translate(0, 2.5, ft + 0.35), CANOPY], [new THREE.BoxGeometry(fw + 0.92, 0.04, 0.04).translate(0, 2.46, ft + 0.8), '#f2a900'],
      [new THREE.BoxGeometry(fw, 2.24, 0.04).translate(0, 1.12, ft - 0.04), '#26313a'], [new THREE.BoxGeometry(0.04, 0.3, 0.05).translate(fw / 2 - 0.12, 1.05, ft), '#9aa0a6'],
    ]);
    group.add(new THREE.Mesh(geometry, this.material));
    this.ctx.scene.add(group);
    const f = { unit, pl, group, geometry, x: pl.wall.x + pl.n.x * 0.6, z: pl.wall.z + pl.n.z * 0.6 };
    this.fronts.set(unit.id, f);
    return f;
  }

  dropFront(f) {
    f.group.removeFromParent();
    f.geometry.dispose();
    this.fronts.delete(f.unit.id);
  }

  /** Goes into the account's own unit: `at` is 'entry' (inside the door) or 'bed'. */
  enter(unit, at = 'entry', instant = false) {
    const h = this.home;
    if (this.room || h?.unit !== unit.id || !keyLive(h, now()) || !hasKey(unit.id)) return false;
    const b = this.build(unit), pl = b.pl, [ds] = pl.P.door, [bs, bt] = pl.P.bed;
    const [ex, ez] = at === 'bed' ? world(pl, bs, bt) : world(pl, ds, 0.45);
    b.key = unitRoom(account.id || 'guest');
    const ok = this.ctx.realm.enter({
      room: b.key,
      group: b.group,
      cg: b.cg,
      at: { x: ex, y: pl.y, z: ez, heading: pl.yaw + Math.PI },
      back: kitOf(unit),
      live: () => this.home?.unit === unit.id && keyLive(this.home, now()),
      lapsed: 'Your lease has ended',
      close: () => this.close(),
    }, instant);
    if (!ok) {
      this.close();
      return false;
    }
    store.set(INSIDE, unit.id);
    return true;
  }

  /** Builds the room in its realm: the merged mesh, its colliders, the lamp and the hung finds. */
  build(unit) {
    const pl = roomOf(unit), group = new THREE.Group(), cg = 'realm:unit:' + unit.id;
    group.name = 'realm-unit';
    group.position.set(pl.G.x, pl.y, pl.G.z);
    group.rotation.y = pl.yaw;
    const hung = new THREE.Group();
    group.add(hung);
    const [ls, lt, ly] = pl.P.lamp, [lx, lz] = world(pl, ls, lt);
    const lamp = addEmitter({ x: lx, y: pl.y + ly + 0.15, z: lz, color: '#ffd9a0', power: 0.6, range: 6, floor: pl.y, pool: 2.5, rank: 1.2 });
    const b = { unit, pl, group, hung, cg, lamp, mesh: null, paint: null, decor: null, glows: [] };
    this.paintRoom(b);
    this.room = b;
    this.dress(b);
    return b;
  }

  /** (Re)builds the room's mesh and solid colliders in the unit's current paint. */
  paintRoom(b) {
    const pl = b.pl;
    if (b.mesh) {
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
      colliders.remove(b.cg);
    }
    b.paint = this.paintOf(b.unit);
    const all = boxes(pl.P, b.paint);
    b.mesh = new THREE.Mesh(merge(all.filter((x) => x[6]).map(([s, t, y, w, h, d, c]) => [new THREE.BoxGeometry(w, h, d).translate(s - pl.P.size[0] / 2, y + h / 2, -t), c])), this.material);
    b.mesh.castShadow = b.mesh.receiveShadow = true;
    b.group.add(b.mesh);
    const [W, D, H] = pl.P.size, [fx, fz] = world(pl, W / 2, D / 2);
    colliders.obb(fx, fz, pl.r.x, pl.r.z, W / 2 + WALL, D / 2 + WALL, pl.y - 0.4, pl.y, RIM, b.cg);
    colliders.obb(fx, fz, pl.r.x, pl.r.z, W / 2 + WALL, D / 2 + WALL, pl.y + H, pl.y + H + 0.3, RIM, b.cg);
    for (const [s, t, y, w, h, d, , solid] of all) {
      if (!solid) continue;
      const [x, z] = world(pl, s, t);
      colliders.obb(x, z, pl.r.x, pl.r.z, w / 2, d / 2, pl.y + y, pl.y + y + h, ARCH, b.cg);
    }
  }

  /** Takes the room down once the realm has let the player out. */
  close() {
    const b = this.room;
    store.set(INSIDE, null);
    if (!b) return;
    this.room = null;
    b.lamp.remove();
    colliders.remove(b.cg);
    b.group.removeFromParent();
    b.mesh.geometry.dispose();
    this.clearHung(b);
    this.clearDecor(b);
    this.held = -1;
  }

  clearHung(b) {
    for (const o of [...b.hung.children]) o.removeFromParent();
  }

  /** The wall colour of a unit: the account's own paint in its own unit, else the plan's. */
  paintOf(unit) {
    const h = this.home;
    return h?.unit === unit.id && h.paint ? PAINTS[h.paint] : UNIT_PLANS[unit.id].wall;
  }

  /** Hangs the locker's finds on the room's hooks and puts the decor out. */
  dress(b) {
    this.clearHung(b);
    this.furnish(b);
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

  /** Builds the decor that is out (but the piece in hand, `held`): one merged mesh, a solid collider per floor piece, and a few lights. */
  furnish(b) {
    this.clearDecor(b);
    const h = this.home, pl = b.pl, P = pl.P, W = P.size[0], cg = b.cg + ':decor', boxes = [];
    if (h?.unit !== b.unit.id) return;
    (h.decor || []).forEach((e, i) => {
      const piece = DECOR_PIECE[e.id];
      if (i === this.held || e.s == null || !piece) return;
      const at = { s: e.s, t: e.t, r: e.r };
      boxes.push(...pieceBoxes(piece, P, at));
      if (piece.kind === 'floor') {
        const [s0, s1, t0, t1, y0, y1] = extent(piece, P, at), [x, z] = world(pl, (s0 + s1) / 2, (t0 + t1) / 2);
        colliders.obb(x, z, pl.r.x, pl.r.z, (s1 - s0) / 2, (t1 - t0) / 2, pl.y + y0, pl.y + y1, ARCH, cg);
      }
      if (piece.glow && b.glows.length < GLOWS) {
        const [, , , , y0, y1] = extent(piece, P, at), [x, z] = world(pl, e.s, e.t);
        b.glows.push(addEmitter({ x, y: pl.y + y1, z, color: '#ffd9a0', power: 0.35 * piece.glow, range: 4, floor: pl.y, pool: 1.6, rank: 1 }));
      }
    });
    if (!boxes.length) return;
    b.decor = new THREE.Mesh(merge(boxes.map(([s, t, y, w, hh, d, c]) => [new THREE.BoxGeometry(w, hh, d).translate(s - W / 2, y + hh / 2, -t), c])), this.material);
    b.decor.castShadow = b.decor.receiveShadow = true;
    b.group.add(b.decor);
  }

  clearDecor(b) {
    colliders.remove(b.cg + ':decor');
    for (const g of b.glows) g.remove();
    b.glows = [];
    if (!b.decor) return;
    b.decor.removeFromParent();
    b.decor.geometry.dispose();
    b.decor = null;
  }

  /** Takes decor piece i out of the room while it is in hand (decor.js), or puts it back with -1. */
  hold(i) {
    if (this.held === i) return;
    this.held = i;
    if (this.room) this.furnish(this.room);
  }

  /** Faced-pick candidates: in the room, its door (out), bed, locker and paint; outside, the own unit's entrance. */
  target(hint, actions) {
    const b = this.room, P = this.ctx.player.pos;
    if (!b) return this.entrance(hint);
    if (this.ctx.realm.fading) return null;
    const pl = b.pl, out = [];
    const [ds] = pl.P.door, [dx, dz] = world(pl, ds, 0.3);
    if (Math.hypot(P.x - dx, P.z - dz) < REACH) out.push({ key: 'out:' + b.unit.id, x: dx, z: dz, prompt: hint + ' Leave', act: () => this.ctx.realm.leave() });
    const [ls, lt] = pl.P.locker, [lx, lz] = world(pl, ls, lt);
    if (Math.hypot(P.x - lx, P.z - lz) < REACH) {
      out.push({ key: 'locker:' + b.unit.id, x: lx, z: lz, prompt: hint + ' Open locker', act: actions.locker });
    }
    const [px, pz] = world(pl, ds, 0.6);
    if (Math.hypot(P.x - px, P.z - pz) < REACH) {
      out.push({ key: 'paint:' + b.unit.id, x: px, z: pz, prompt: hint + ' Repaint · ' + money(HOME.paint), act: () => {
        const r = repaint(((this.home?.paint || 0) + 1) % PAINTS.length);
        if (!r.ok) this.ctx.toast?.(r.err === 'funds' ? 'Not enough on your meal plan' : 'Can\'t repaint now', 1800);
      } });
    }
    const [ex, ez] = world(pl, ds, 0.9);
    if (this.home?.decor?.length && Math.hypot(P.x - ex, P.z - ez) < REACH) out.push({ key: 'decor:' + b.unit.id, x: ex, z: ez, prompt: hint + ' Decorate', act: () => this.ctx.decorate?.() });
    const [bs, bt] = pl.P.bed, [bx, bz] = world(pl, bs, bt);
    if (Math.hypot(P.x - bx, P.z - bz) < REACH + 0.4) {
      const here = this.wake === b.unit.id;
      out.push({ key: 'bed:' + b.unit.id, x: bx, z: bz, prompt: hint + (here ? ' Stop waking here' : ' Wake up here'), act: () => this.setWake(here ? null : b.unit.id) });
    }
    return out;
  }

  /** The entrance of the account's own unit, for the live key holder only. */
  entrance(hint) {
    const h = this.home, f = h?.unit && this.fronts.get(h.unit), P = this.ctx.player;
    if (!f || !keyLive(h, now()) || !hasKey(h.unit) || this.ctx.busy?.() || P.riding || P.driving || P.swimming) return null;
    if (Math.hypot(P.pos.x - f.x, P.pos.z - f.z) > REACH || Math.abs(P.pos.y - f.pl.y) > 2) return null;
    return [{ key: 'in:' + f.unit.id, x: f.x, z: f.z, prompt: hint + ' Enter your room', act: () => this.enter(f.unit) }];
  }

  /** Puts a fresh load back in the room when homeSpawn said so. */
  resume(at) {
    if (at?.realm) this.enter(UNIT[at.unit], at.realm, true);
  }

  setWake(id) {
    this.wake = id;
    store.set(WAKE, id);
    this.ctx.toast?.(id ? 'You\'ll wake up here' : 'You\'ll wake up where you leave off', 2000);
  }

  update() {
    if (this.room) return;
    const P = this.ctx.player.pos;
    for (const unit of UNITS) {
      const [x, z] = unit.door, d = Math.hypot(P.x - x, P.z - z), f = this.fronts.get(unit.id);
      if (!f && d < NEAR) this.front(unit);
      else if (f && d > LEAVE) this.dropFront(f);
    }
  }
}

/**
 * Where a fresh load starts for a resident: back in the room when the tab closed inside it, or in bed when they chose
 * to wake there, as the kit's point with `realm` saying where in the room ('bed' or 'entry'); at the kit when the
 * lease lapsed meanwhile; else null. A reload in place (`recovered`) skips the bed but not the room.
 */
export function homeSpawn(recovered) {
  const h = economy().home, live = keyLive(h, now()), wake = store.get(WAKE, null), inside = UNIT[store.get(INSIDE, null)];
  if (inside) {
    if (live && h.unit === inside.id) return { ...kitOf(inside), realm: wake === inside.id ? 'bed' : 'entry' };
    store.set(INSIDE, null);
    return kitOf(inside);
  }
  if (recovered || !live || wake !== h.unit) return null;
  return { ...kitOf(UNIT[h.unit]), realm: 'bed' };
}
