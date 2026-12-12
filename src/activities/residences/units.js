import * as THREE from 'three';
import { UNIT, PAINTS, BUILDINGS, RESIDENCE, siteOf, homeSite } from './homedata.js';
import { UNIT_PLANS, ROOM_SCALE } from './unitplan.js';
import { roomBoxes, fineRoom, fineRoomSteps, roomMaterials, decorMaterials, decorMesh, printFace, lightHung, paintWalls, WALL, PLAQUE } from './roomlook.js';
import { DECOR_PIECE, PRINT_PIECE } from './decordata.js';
import { pieceBoxes, extent, bare, stockBoxes, stockOf } from './decorfit.js';
import { zoneAt } from './zones.js';
import { seatsOf, restOf, seatBoxes } from './seating.js';
import { entranceGeometry } from './entrance.js';
import { REALM_Y } from './realm.js';
import { merge } from '../kit/clubkit.js';
import { baseOf, heightAt } from '../../world/terrain.js';
import { colliders, ARCH, RIM } from '../../world/colliders.js';
import { economy, onEconomy } from '../../net/ledger.js';
import { keyLive } from '../../economy/actions.js';
import { setLights, setLamp } from '../../economy/home.js';
import { price, category } from '../../economy/prices.js';
import { now } from '../../core/realtime.js';
import { store } from '../../core/store.js';
import { addEmitter } from '../../render/emitters.js';
import { unitRoom, POSTERS } from '../../net/protocol.js';
import { printImage } from '../../net/posters.js';
import { drawPrint } from '../posters/printface.js';
import { account } from '../../net/account.js';
import { stat, stats } from '../../core/stats.js';
import { outline } from '../../render/highlight.js';
import { Beam } from '../races/beam.js';

// The units: each residence building's entrance on its facade (homedata.js `door`), and the room itself
// (unitplan.js), which is a realm (realm.js) of its own: E at the entrance takes the live key holder in, E at the
// room's door takes them back out to the kit. Inside: the bed (where you wake), the wardrobe that is the locker, the
// paint, and the display hooks, which hang the locker's best finds (trophy mounts first) as their own 3D models, and the
// decor the account has put out (decordata.js; arranged in decor.js).

/** The patch behind the facade entrance (across, deep, m) whose highest ground sets the entrance's floor. */
const SAMPLE = [3, 4.5];
const NEAR = 30, LEAVE = 45;
const REACH = 1.6;
/** Plaque size (m) and how big a hung find may be. */
const FIT = 0.34;
/** The most decor pieces that light the room around them. */
const GLOWS = 3;
/** Until the player first walks in, a column of light stands on their door: its colour and radius (m, near). */
const BEAM = '#7fd8ff', BEAM_R = 0.8;
/** A lamp piece's own light: power per unit of its glow, reach and floor pool (m, plan), and how near (m) E switches it. */
const LAMP = { power: 2, range: 2.4, pool: 1.0, reach: 1.3 };
/** A unit corner normal's component (1 / √3), for the outline shapes. */
const CORNER = 1 / Math.sqrt(3);
/** How long (ms) a frame may spend building a prepared room (prepare). */
const PREP_MS = 1.5;
/** The saved choice to wake in the home's bed (a unit id), on this device. */
const WAKE = 'homewake';
/** The unit whose room the player is in (a unit id), kept while inside so a reload wakes there. */
const INSIDE = 'homein';

/** The sky's sun (or moon) strength, which the room's window light follows: the scene's shadow-casting directional light. */
const sunOf = (scene) => scene.children.find((o) => o.isDirectionalLight && o.castShadow)?.intensity ?? 0;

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

/**
 * The room in its realm: above the lobby kit at REALM_Y, its door wall's centre G on the kit, the room behind it, drawn
 * k = ROOM_SCALE times the plan's size. Plan points stay in plan metres; world() and k turn them into world ones.
 */
function roomOf(unit) {
  const P = UNIT_PLANS[unit.id], [x, z, yaw] = unit.door, [W] = P.size, k = ROOM_SCALE;
  const n = { x: Math.sin(yaw), z: Math.cos(yaw) }, r = { x: Math.cos(yaw), z: -Math.sin(yaw) }, off = (W / 2 - P.door[0]) * k;
  return { P, yaw, n, r, k, G: { x: x + r.x * off, z: z + r.z * off }, y: REALM_Y };
}

/** A plan direction [fs, ft] as a world heading (the way sin, cos of it point). */
const headingOf = (pl, [fs, ft]) => Math.atan2(pl.r.x * fs - pl.n.x * ft, pl.r.z * fs - pl.n.z * ft);
/** How near (m, plan) a seat offers Sit, and the body length (m, world) a resting player lies along. */
const SIT = { reach: 1.1, body: 1.62 };

/** Unit-local (s, t) to world [x, z]. */
export const world = (pl, s, t) => [pl.G.x + (pl.r.x * (s - pl.P.size[0] / 2) - pl.n.x * t) * pl.k, pl.G.z + (pl.r.z * (s - pl.P.size[0] / 2) - pl.n.z * t) * pl.k];
/** World (x, z) to unit-local [s, t], world's inverse. */
const plan = (pl, x, z) => {
  const dx = (x - pl.G.x) / pl.k, dz = (z - pl.G.z) / pl.k;
  return [dx * pl.r.x + dz * pl.r.z + pl.P.size[0] / 2, -(dx * pl.n.x + dz * pl.n.z)];
};

/** What the hooks hang: trophy mounts first, then treasure, then the most valuable, from the locker. */
const shown = (items, n) => [...items].sort((a, b) => rank(b) - rank(a) || price(b) - price(a)).slice(0, n);
const rank = (e) => (e.k === 'trophy' ? 2 : category(e) === 'treasure' ? 1 : 0);

/** What the hooks show and what decor is out, as keys: a change in the home that leaves them alone (the lights, the paint, another act) rebuilds nothing. */
const hungKey = (h, b, guest = false) => (h?.unit !== b.unit.id ? '' : guest ? JSON.stringify(h.hung || []) : shown(h.items, b.pl.P.hooks.length).map((e) => e.u).join());
const decorKey = (h) => (h?.decor || []).map((e) => [e.id, e.s, e.t, e.r, e.y, e.k, e.poster].join()).join(';') + '|' + (h?.gone || []).join();

/** How far (m) a wall piece's outline stands off the wall, as a print's face does, so the wall doesn't hide it. */
const LIFT = 0.006;
/** A decor piece's boxes for its outline (Units.shape): a wall piece's lifted off the wall. */
export function outlineBoxes(piece, P, e) {
  const boxes = pieceBoxes(piece, P, e);
  if (piece.kind !== 'wall') return boxes;
  const c = [1, 0, -1, 0][e.r], n = [0, 1, 0, -1][e.r];
  return boxes.map(([s, t, ...rest]) => [s + LIFT * n, t - LIFT * c, ...rest]);
}

/** Buildings that share an entrance (Arbutus and Maple's lobby) share one front: its key is the door point. */
const doorKey = (b) => b.door[0] + ',' + b.door[1];

/** The kit's door point, facing out: where the player stands before going in and after coming out. */
const kitOf = (unit) => ({ x: unit.door[0], z: unit.door[1], heading: unit.door[2], label: unit.name, unit: unit.id });

export class Units {
  /** ctx: { scene, player, physics, realm, toast, model(item) returning an Object3D, busy(), seats (world/furniture.js Seats, which sits and lays the player down), decorate() starting decor.js's edit mode, paint() opening painting.js's swatch strip, claim(key, go) and taken(key, x, z) from visits.js } */
  constructor(ctx) {
    this.ctx = ctx;
    this.material = decorMaterials().placed;
    /** What the loader's warm-up compiles (main.js warmMaterials): the entrance and decor materials (the ghost too) and the room's, textures drawn here. */
    this.beam = new Beam(ctx.scene);
    this.beam.u.uR.value = BEAM_R;
    this.materials = [...decorMaterials().list, ...roomMaterials().list, this.beam.mat];
    this.fronts = new Map();
    this.room = null;
    this.held = -1;
    /** The visit the player is a guest on (visits.js), or null: { room (the pass), owner [code, name], home, note }. */
    this.visit = null;
    this.wake = store.get(WAKE, null);
    let seen = economy().home;
    onEconomy((s) => {
      if (s.home === seen) return;
      seen = s.home;
      if (!this.visit) this.refresh();
    });
    this.update(0);
  }

  get home() {
    return economy().home;
  }

  /** The home whose room is shown: the host's (the server's copy) while visiting, else the account's own. */
  get shown() {
    return this.visit?.home ?? this.home;
  }

  /** Brings the room in step with the home it shows: its paint, its hung finds, its decor and its lamps. */
  refresh() {
    const b = this.room, h = this.shown;
    if (!b) return;
    if (b.look && b.paint !== this.paintOf(b.unit)) paintWalls({ from: (b.paint = this.paintOf(b.unit)) });
    if (hungKey(h, b, !!this.visit) !== b.hungKey) this.dress(b);
    else if (decorKey(h) !== b.decorKey) this.furnish(b);
    else this.light(b);
  }

  /** Whether the player is in their own unit's realm: the whole room is home, so the locker opens anywhere in it. */
  get inside() {
    return !!this.room && this.ctx.realm.inside?.room === this.room.key;
  }

  /** Whether the player is inside their own room with its live key, so the decor box (and the furnish key) works. */
  get keyed() {
    const h = this.home;
    return this.inside && !this.visit && keyLive(h, now()) && hasKey(h.unit);
  }

  /** The facade entrance: a frame, a canopy and a shut glass door on the building's wall. */
  front(unit) {
    const pl = placeOf(unit, this.ctx.physics), group = new THREE.Group();
    group.position.set(pl.wall.x, pl.y, pl.wall.z);
    group.rotation.y = pl.yaw;
    const geometry = entranceGeometry(pl.P.door[1]);
    group.add(new THREE.Mesh(geometry, this.material));
    this.ctx.scene.add(group);
    const f = { unit, pl, group, geometry, x: pl.wall.x + pl.n.x * 0.6, z: pl.wall.z + pl.n.z * 0.6, glow: null };
    this.fronts.set(doorKey(unit), f);
    return f;
  }

  /** Whether the account's own entrance glows: its key is live and the player has not yet walked in through it. */
  get glowing() {
    const h = this.home;
    return !!h?.unit && keyLive(h, now()) && hasKey(h.unit) && !(stats()['home.enter'] > 0);
  }

  /** Where the account's own entrance is, for the maps, while its key is live; null otherwise or inside. */
  markers() {
    const h = this.home, unit = homeSite(h);
    if (!unit || this.room || !keyLive(h, now())) return {};
    const [x, z, yaw] = unit.door;
    return { home: { x: x - Math.sin(yaw) * 2.4, z: z - Math.cos(yaw) * 2.4, name: unit.building } };
  }

  dropFront(f) {
    f.glow?.();
    f.group.removeFromParent();
    f.geometry.dispose();
    this.fronts.delete(doorKey(f.unit));
  }

  /**
   * Goes into the account's own unit: `at` is 'entry' (inside the door) or 'bed'. `from` is where the room's door lets
   * the player out ({ x, z, heading }, the kit by default), checked again on the way out by `ok(x, z)`, which falls back
   * to the kit. A room prepare() built is used as it stands; otherwise it is built behind the fade.
   */
  enter(unit, at = 'entry', instant = false, from = null) {
    const h = this.home;
    if (this.room || h?.unit !== unit.id || !keyLive(h, now()) || !hasKey(unit.id)) return false;
    const ready = this.prep?.unit === unit && this.prep.b;
    this.unprep(!!ready);
    const b = ready || this.make(unit), pl = b.pl, [ds] = pl.P.door, [bs, bt] = pl.P.bed;
    this.room = b;
    this.ceiling(b);
    if (ready) this.furnish(b);
    else this.dress(b);
    const [ex, ez] = at === 'bed' ? world(pl, bs, bt) : world(pl, ds, 0.45);
    b.key = unitRoom(account.id || 'guest');
    const kit = kitOf(unit), back = from ? { ...kit, x: from.x, z: from.z, heading: from.heading } : kit;
    const ok = this.ctx.realm.enter({
      room: b.key,
      group: b.group,
      cg: b.cg,
      at: { x: ex, y: pl.y, z: ez, heading: pl.yaw + Math.PI },
      back,
      out: () => {
        const spot = from && !this.ctx.ok?.(from.x, from.z) ? kit : back;
        if (from) this.ctx.landed?.(spot, spot !== kit);
        return spot;
      },
      build: () => this.paintRoom(b),
      live: () => this.home?.unit === unit.id && keyLive(this.home, now()),
      lapsed: 'Your lease has ended',
      close: () => this.close(),
    }, instant);
    if (!ok) {
      this.close();
      return false;
    }
    store.set(INSIDE, unit.id);
    stat('home.enter');
    return true;
  }

  /**
   * Goes into another account's room as their guest: v { room (the pass), owner, home (the server's copy, VISIT) }, left
   * by the door (leaving() runs first) or once v.over is set, with v.note as the toast. Back out at the host's entrance.
   */
  visitIn(v, leaving) {
    const unit = homeSite(v.home);
    if (this.room || !unit || !UNIT_PLANS[unit.id]) return false;
    this.unprep();
    this.visit = v;
    const b = this.make(unit), pl = b.pl, [ds] = pl.P.door;
    this.room = b;
    b.key = v.room;
    this.ceiling(b);
    this.dress(b);
    const [ex, ez] = world(pl, ds, 0.45);
    const ok = this.ctx.realm.enter({
      room: v.room,
      group: b.group,
      cg: b.cg,
      at: { x: ex, y: pl.y, z: ez, heading: pl.yaw + Math.PI },
      back: kitOf(unit),
      build: () => this.paintRoom(b),
      live: () => this.visit === v && !v.over,
      get lapsed() { return v.note || null; },
      leaving: () => { if (!v.over) leaving?.(); },
      close: () => this.close(),
    });
    if (!ok) {
      this.close();
      return false;
    }
    return true;
  }

  /** Takes in the host's home as the room sends it again (VISIT ['e', 'home', home]) while visiting. */
  visitHome(home) {
    const v = this.visit;
    if (!v || !home || home.unit !== v.home.unit) return;
    v.home = home;
    this.refresh();
  }

  /** A unit's room group, not yet shown: its hung finds and look come with dress() and paintRoom(), or prepare(). */
  make(unit) {
    const pl = roomOf(unit), group = new THREE.Group(), cg = 'realm:unit:' + unit.id;
    group.name = 'realm-unit';
    group.position.set(pl.G.x, pl.y, pl.G.z);
    group.rotation.y = pl.yaw;
    group.scale.setScalar(pl.k);
    const hung = new THREE.Group();
    group.add(hung);
    return { unit, pl, group, hung, cg, lamp: null, look: null, paint: null, decor: null, prints: [], glows: [], shapes: new Map(), closet: false, hungKey: null, decorKey: null };
  }

  /** The room's ceiling lamp, lit as it is shown. */
  ceiling(b) {
    const pl = b.pl, [ls, lt, ly] = pl.P.lamp, [lx, lz] = world(pl, ls, lt);
    b.lamp = addEmitter({ x: lx, y: pl.y + (ly + 0.15) * pl.k, z: lz, color: '#ffd9a0', power: 0.6, range: 6 * pl.k, floor: pl.y, pool: 2.5 * pl.k, rank: 1.2 });
  }

  /**
   * The lamp pieces' lights (decor pieces with `glow`): a small pool of light round each one that is switched on
   * (home.decor[i].o), at most GLOWS, as emitters the light pool (render/lightpool.js) lights with its fixed real lights,
   * so switching one changes no light count and compiles nothing.
   */
  light(b) {
    for (const g of b.glows) g.remove();
    b.glows = [];
    const h = this.shown, pl = b.pl, P = pl.P;
    if (h?.unit !== b.unit.id) return;
    for (const [i, e] of (h.decor || []).entries()) {
      const piece = DECOR_PIECE[e.id];
      if (i === this.held || e.s == null || !piece?.glow || e.o === 0 || b.glows.length >= GLOWS) continue;
      const [, , , , , y1] = extent(piece, P, e), [x, z] = world(pl, e.s, e.t);
      b.glows.push(addEmitter({ x, y: pl.y + y1 * pl.k, z, color: '#ffd9a0', power: LAMP.power * piece.glow, range: LAMP.range * pl.k, floor: pl.y, pool: LAMP.pool * pl.k, rank: 1 }));
    }
  }

  /**
   * The pick's outline (render/highlight.js) for a thing drawn inside one of the room's merged meshes: its own boxes
   * (plan boxes, from `boxes()`) as one shape, kept under `key` until the decor next changes. Its normals point out of
   * each box's corners, so the hull shows all round a flat piece seen face on (a print on the wall).
   */
  shape(b, key, boxes) {
    let g = b.shapes.get(key);
    if (!g) {
      const W = b.pl.P.size[0];
      g = merge(boxes().map(([s, t, y, w, hh, d, c]) => {
        const box = new THREE.BoxGeometry(w, hh, d), at = box.attributes.position, n = box.attributes.normal;
        for (let i = 0; i < at.count; i++) n.setXYZ(i, Math.sign(at.getX(i)) * CORNER, Math.sign(at.getY(i)) * CORNER, Math.sign(at.getZ(i)) * CORNER);
        return [box.translate(s - W / 2, y + hh / 2, -t), c];
      }));
      b.shapes.set(key, g);
    }
    b.group.updateMatrixWorld();
    return { geometry: g, matrix: b.group.matrixWorld };
  }

  /** The outline of decor piece i that is out, or of stock chair n (decor.js, for the piece under the aim while decorating); null when it isn't there. */
  outlineOf(i, stock = -1) {
    const b = this.room, P = b?.pl.P, e = i >= 0 ? this.shown?.decor?.[i] : null, piece = DECOR_PIECE[e?.id], st = i < 0 ? stockOf(P)[stock] : null;
    if (piece && e.s != null) return this.shape(b, 'decor:' + i, () => outlineBoxes(piece, P, e));
    return st ? this.shape(b, 'stock:' + st.n, () => st.boxes.map((j) => P.boxes[j])) : null;
  }

  /** Faced-pick candidates for the lamp pieces out in the room within reach: E switches each, outlined by its own shape. */
  lamps(b, hint) {
    const h = this.home, pl = b.pl, P = pl.P, me = this.ctx.player.pos, out = [];
    if (this.visit || h?.unit !== b.unit.id) return out;
    for (const [i, e] of (h.decor || []).entries()) {
      const piece = DECOR_PIECE[e.id];
      if (i === this.held || e.s == null || !piece?.glow) continue;
      const [x, z] = world(pl, e.s, e.t);
      if (Math.hypot(me.x - x, me.z - z) > LAMP.reach * pl.k) continue;
      const on = e.o !== 0;
      out.push({ key: 'lamp:' + i, x, z, r: 0.25 * pl.k, prompt: hint + (on ? ' Turn off' : ' Turn on'), act: () => setLamp(i, !on), hl: this.shape(b, 'decor:' + i, () => outlineBoxes(piece, P, e)) });
    }
    return out;
  }

  /**
   * Starts building the home's room ahead of going in (residences/recall.js, during the channel): each update() runs
   * slices of it (the hung finds one at a time, then roomlook.js fineRoomSteps) for at most PREP_MS, then hands its
   * meshes to the GPU one a frame through a stage the size of a point, so going in builds and uploads nothing.
   */
  prepare(unit) {
    if (this.room || this.prep?.unit === unit) return;
    this.unprep();
    this.prep = { unit, it: this.preparing(unit), b: null, staged: null, queue: null };
  }

  /** Drops a prepared room that was not used (the channel was cancelled); `kept` keeps the room itself (enter took it). */
  unprep(kept = false) {
    const p = this.prep;
    if (!p) return;
    this.prep = null;
    this.unstage(p);
    if (kept) return;
    const b = p.b || p.part;
    if (!b) return;
    b.look?.dispose();
    this.clearHung(b);
  }

  *preparing(unit) {
    const b = this.make(unit), h = this.home, P = b.pl.P;
    this.prep.part = b;
    yield;
    const list = h?.unit === unit.id ? shown(h.items, P.hooks.length) : [];
    for (let i = 0; i < list.length; i++) {
      this.hang(b, list[i], i);
      yield;
    }
    b.hungKey = hungKey(h, b);
    b.paint = this.paintOf(unit);
    b.look = yield* fineRoomSteps(bare(P), b.paint);
    b.group.add(b.look.group);
    return b;
  }

  stepPrep() {
    const p = this.prep;
    if (!p) return;
    if (p.queue) return this.stagePrep(p);
    const t0 = performance.now();
    while (performance.now() - t0 < PREP_MS) {
      const r = p.it.next();
      if (!r.done) continue;
      p.b = r.value;
      p.queue = [];
      r.value.group.traverse((o) => o.isMesh && p.queue.push(o));
      this.stage ??= Object.assign(new THREE.Group(), { name: 'residence-stage' });
      this.stage.scale.setScalar(1e-6);
      return;
    }
  }

  /** Moves the next prepared mesh onto the stage for a frame (so the renderer uploads it) and the last one back. */
  stagePrep(p) {
    this.unstage(p);
    const m = p.queue.pop();
    if (!m) return;
    p.staged = { m, parent: m.parent, culled: m.frustumCulled };
    if (!this.stage.parent) this.ctx.scene.add(this.stage);
    m.frustumCulled = false;
    this.stage.add(m);
  }

  unstage(p) {
    const s = p.staged;
    if (s) {
      s.parent.add(s.m);
      s.m.frustumCulled = s.culled;
      p.staged = null;
    }
    if (!p.queue?.length) this.stage?.removeFromParent();
  }

  /** Whether a prepared room is fully built and handed to the GPU. */
  get prepared() {
    return !!this.prep?.b && !this.prep.queue.length && !this.prep.staged;
  }

  /** (Re)builds the room's look (roomlook.js) and solid colliders in the unit's current paint. */
  paintRoom(b) {
    const pl = b.pl, k = pl.k;
    colliders.remove(b.cg);
    if (!b.look || b.paint !== this.paintOf(b.unit)) {
      b.look?.dispose();
      b.paint = this.paintOf(b.unit);
      b.look = fineRoom(bare(pl.P), b.paint);
      b.group.add(b.look.group);
    }
    const all = roomBoxes(pl.P, b.paint), [W, D, H] = pl.P.size, [fx, fz] = world(pl, W / 2, D / 2), hw = (W / 2 + WALL) * k, hd = (D / 2 + WALL) * k;
    colliders.obb(fx, fz, pl.r.x, pl.r.z, hw, hd, pl.y - 0.4, pl.y, RIM, b.cg);
    colliders.obb(fx, fz, pl.r.x, pl.r.z, hw, hd, pl.y + H * k, pl.y + H * k + 0.3, RIM, b.cg);
    for (const [s, t, y, w, h, d, , solid] of all) {
      if (!solid) continue;
      const [x, z] = world(pl, s, t);
      colliders.obb(x, z, pl.r.x, pl.r.z, (w / 2) * k, (d / 2) * k, pl.y + y * k, pl.y + (y + h) * k, ARCH, b.cg);
    }
  }

  /** Takes the room down once the realm has let the player out. */
  close() {
    const b = this.room;
    store.set(INSIDE, null);
    if (!b) return;
    this.room = null;
    this.visit = null;
    b.lamp?.remove();
    colliders.remove(b.cg);
    b.group.removeFromParent();
    b.look?.dispose();
    this.clearHung(b);
    this.clearDecor(b);
    this.held = -1;
  }

  clearHung(b) {
    for (const o of [...b.hung.children]) {
      o.removeFromParent();
      o.userData.lit?.dispose();
    }
  }

  /** The wall colour of a unit: the account's own paint in its own unit, else the plan's. */
  paintOf(unit) {
    const h = this.shown;
    return h?.unit === unit.id && h.paint ? PAINTS[h.paint] : UNIT_PLANS[unit.id].wall;
  }

  /** Hangs the locker's finds on the room's hooks and puts the decor out. */
  dress(b) {
    this.clearHung(b);
    this.furnish(b);
    const h = this.shown;
    if (h?.unit !== b.unit.id) return;
    (this.visit ? (h.hung || []).slice(0, b.pl.P.hooks.length) : shown(h.items, b.pl.P.hooks.length)).forEach((e, i) => this.hang(b, e, i));
    b.hungKey = hungKey(h, b, !!this.visit);
  }

  /** Hangs one locker find on hook i as its own model. */
  hang(b, e, i) {
    const P = b.pl.P, W = P.size[0], obj = this.ctx.model?.(e);
    if (!obj) return;
    const [s, t, y, f] = P.hooks[i], box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = FIT / Math.max(size.x, size.y, size.z, 1e-3), holder = new THREE.Group();
    obj.position.sub(c);
    holder.add(obj);
    holder.scale.setScalar(k);
    holder.position.set(s - W / 2 + f * 0.16, y + PLAQUE[1] / 2, -(t - (f ? 0 : 0.16)));
    holder.rotation.y = f === 1 ? Math.PI / 2 : f === -1 ? -Math.PI / 2 : Math.PI;
    holder.userData.lit = lightHung(P, holder, holder.position.x, holder.position.y, holder.position.z, f, f ? 0 : 1);
    b.hung.add(holder);
  }

  /** Builds the decor that is out (but the piece in hand, `held`) and the plan's stock chairs not put away: one merged mesh, a solid collider per floor piece, and a few lights. */
  furnish(b) {
    this.clearDecor(b);
    const h = this.shown, pl = b.pl, P = pl.P, W = P.size[0], cg = b.cg + ':decor', mine = h?.unit === b.unit.id;
    const boxes = stockBoxes(P, mine ? h.gone : []);
    (mine ? h.decor || [] : []).forEach((e, i) => {
      const piece = DECOR_PIECE[e.id];
      if (i === this.held || e.s == null || !piece) return;
      boxes.push(...pieceBoxes(piece, P, e));
      if (piece.kind === 'floor') {
        const [s0, s1, t0, t1, y0, y1] = extent(piece, P, e), [x, z] = world(pl, (s0 + s1) / 2, (t0 + t1) / 2);
        colliders.obb(x, z, pl.r.x, pl.r.z, ((s1 - s0) / 2) * pl.k, ((t1 - t0) / 2) * pl.k, pl.y + y0 * pl.k, pl.y + y1 * pl.k, ARCH, cg);
      }
    });
    this.light(b);
    this.hangPrints(b, (mine ? h.decor || [] : []).filter((e, i) => i !== this.held && e.s != null && DECOR_PIECE[e.id]?.print && e.poster));
    b.decorKey = decorKey(h);
    if (!boxes.length) return;
    b.decor = decorMesh(P, merge(boxes.map(([s, t, y, w, hh, d, c]) => [new THREE.BoxGeometry(w, hh, d).translate(s - W / 2, y + hh / 2, -t), c])));
    b.group.add(b.decor);
  }

  /**
   * The faces of the prints out in room b: each draws its poster's image (GET /api/posters/:id, served only while the poster
   * is live, so a print that moderation hides or removes stays a blank frame); one bought on the Marketplace is matted,
   * signed and numbered (posters/printface.js). A room shows at most PRINT.out, each a
   * POSTERS.w x POSTERS.h RGBA texture with mipmaps, about 1 MB of GPU memory.
   */
  hangPrints(b, prints) {
    const W = b.pl.P.size[0], [fw, , fh] = PRINT_PIECE.size, [pw, ph] = POSTERS.size;
    for (const e of prints) {
      const k = e.k || 1, c = [1, 0, -1, 0][e.r], n = [0, 1, 0, -1][e.r], out = 0.006 * k, y0 = e.y ?? PRINT_PIECE.y;
      const face = { mesh: null, dead: false };
      b.prints.push(face);
      printImage(e.poster, e.m).then((got) => {
        const img = got?.img;
        if (face.dead || !img) return img?.close?.();
        const cv = document.createElement('canvas');
        drawPrint(cv, img, got);
        img.close?.();
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        face.mesh = printFace(b.pl.P, tex, Math.min(pw, fw) * k, Math.min(ph, fh) * k, e.s + out * n - W / 2, y0 + (fh / 2) * k, -(e.t - out * c), Math.atan2(n, c));
        b.group.add(face.mesh);
      });
    }
  }

  clearDecor(b) {
    for (const f of b.prints) {
      f.dead = true;
      if (!f.mesh) continue;
      f.mesh.removeFromParent();
      f.mesh.geometry.dispose();
      f.mesh.material.map.dispose();
      f.mesh.material.dispose();
    }
    b.prints = [];
    colliders.remove(b.cg + ':decor');
    for (const g of b.glows) g.remove();
    b.glows = [];
    for (const g of b.shapes.values()) g.dispose();
    b.shapes.clear();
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

  /**
   * Faced-pick candidates: in the room, the one prompt of the zone the player stands in (zones.js: the doorway, the
   * closet's face, the bed's sides, the paint tin, the decor box), its object outlined; outside, the own unit's entrance.
   */
  target(hint, actions) {
    const b = this.room, P = this.ctx.player.pos;
    if (!b) return this.entrance(hint);
    if (this.ctx.realm.fading) return null;
    const seats = this.ctx.seats;
    if (seats?.sitting) return [{ key: 'stand:' + b.unit.id, x: P.x, z: P.z, prompt: hint + (seats.seat.lie ? ' Get up' : ' Stand up'), act: () => seats.stand() }];
    const pl = b.pl, zone = zoneAt(pl.P, ...plan(pl, P.x, P.z)), use = zone && this.use(b, zone.k, hint, actions), out = [...this.lamps(b, hint), ...this.chairs(b, hint)];
    if (use) {
      const [x, z] = world(pl, ...zone.at), object = b.look?.objects[zone.o || zone.k];
      out.unshift({ key: zone.k + ':' + b.unit.id, x, z, ...use, hl: object ? { object } : null });
    }
    return out.length ? out : null;
  }

  /** Faced-pick candidates for the seats within reach (seating.js): the plan's chairs and sofas and the decor seats. */
  chairs(b, hint) {
    const pl = b.pl, me = plan(pl, this.ctx.player.pos.x, this.ctx.player.pos.z), out = [];
    if (!this.ctx.seats || this.ctx.busy?.()) return out;
    const h = this.shown, mine = h?.unit === b.unit.id, decor = mine ? (h.decor || []).map((e, i) => (i === this.held ? {} : e)) : [];
    for (const st of seatsOf(pl.P, decor, mine ? h.gone : [])) {
      if (Math.hypot(me[0] - st.s, me[1] - st.t) > SIT.reach) continue;
      const [x, z] = world(pl, st.s, st.t);
      if (this.ctx.taken?.(st.key, x, z)) continue;
      const i = st.key.startsWith('decor:') ? Number(st.key.slice(6)) : -1, e = decor[i];
      const hl = this.shape(b, i >= 0 ? st.key : 'seat:' + (st.sofa ?? st.box), () => (i >= 0 ? outlineBoxes(DECOR_PIECE[e.id], pl.P, e) : seatBoxes(pl.P, st)));
      out.push({ key: 'seat:' + st.key, x, z, r: 0.25 * pl.k, prompt: hint + ' Sit', act: () => this.sit(b, st), hl });
    }
    return out;
  }

  /** Sits on seat `st` (seating.js), standing back up where the player stood; while visits are on, once the room gives the seat (ctx.claim). */
  sit(b, st) {
    if (this.ctx.claim) return this.ctx.claim(st.key, () => this.room === b && this.seatNow(b, st));
    this.seatNow(b, st);
  }

  seatNow(b, st) {
    const pl = b.pl, P = this.ctx.player.pos, [x, z] = world(pl, st.s, st.t);
    this.ctx.seats.sit({ x, z, h: headingOf(pl, st.f), y: pl.y + st.y * pl.k, ground: pl.y, rise: { x: P.x, z: P.z }, shape: null });
  }

  /** Lies down on the bed, head on the pillow (seating.js restOf), getting up where the player stood. */
  rest(b) {
    if (!restOf(b.pl.P)) return;
    if (this.ctx.claim) return this.ctx.claim('bed', () => this.room === b && this.restNow(b));
    this.restNow(b);
  }

  restNow(b) {
    const pl = b.pl, r = restOf(pl.P), P = this.ctx.player.pos;
    const [hx, hz] = world(pl, r.s, r.t), h = headingOf(pl, r.f), fx = Math.sin(h), fz = Math.cos(h), y = pl.y + r.y * pl.k;
    this.ctx.seats.sit({ lie: true, x: hx + fx * SIT.body * 0.5, z: hz + fz * SIT.body * 0.5, h, y, feet: { x: hx + fx * SIT.body, z: hz + fz * SIT.body }, ground: pl.y, rise: { x: P.x, z: P.z }, shape: null });
  }

  /** Where the player stands in the room, unit-local [s, t]. */
  planPos() {
    const P = this.ctx.player.pos;
    return this.room ? plan(this.room.pl, P.x, P.z) : [0, 0];
  }

  /** What a zone's prompt says and does, or null when it has nothing to offer. */
  use(b, k, hint, actions) {
    if (k === 'leave') return { prompt: hint + ' Leave', act: () => this.ctx.realm.leave() };
    if (this.visit && k !== 'rest') return null;
    if (k === 'switch') {
      const dark = !!this.home?.dark;
      return { prompt: hint + (dark ? ' Lights on' : ' Lights off'), act: () => setLights(dark) };
    }
    if (k === 'closet') return { prompt: hint + ' Open closet', act: () => { b.closet = !!actions.locker(); } };
    if (k === 'paint') return { prompt: hint + ' Repaint', act: () => this.ctx.paint?.() };
    if (k === 'decor') return { prompt: hint + ' Decorate', act: () => this.ctx.decorate?.() };
    if (k === 'rest') return this.ctx.seats && !this.ctx.busy?.() ? { prompt: hint + ' Rest', act: () => this.rest(b) } : null;
    if (k !== 'bed') return null;
    const here = this.wake === b.unit.id;
    return { prompt: hint + (here ? ' Stop waking here' : ' Wake up here'), act: () => this.setWake(here ? null : b.unit.id) };
  }

  /** The entrance of the account's own unit, for the live key holder only. */
  entrance(hint) {
    const h = this.home, site = homeSite(h), f = site && this.fronts.get(doorKey(site)), P = this.ctx.player;
    if (!f || !keyLive(h, now()) || !hasKey(h.unit) || this.ctx.busy?.() || P.riding || P.driving || P.swimming) return null;
    if (Math.hypot(P.pos.x - f.x, P.pos.z - f.z) > REACH || Math.abs(P.pos.y - f.pl.y) > 2) return null;
    return [{ key: 'in:' + site.id + '@' + site.b, x: f.x, z: f.z, prompt: hint + ' Enter your room', act: () => this.enter(site) }];
  }

  /** Puts a fresh load back in the room when homeSpawn said so. */
  resume(at) {
    if (at?.realm) this.enter(homeSite(this.home), at.realm, true);
  }

  setWake(id) {
    this.wake = id;
    store.set(WAKE, id);
    this.ctx.toast?.(id ? 'You\'ll wake up here' : 'You\'ll wake up where you leave off', 2000);
  }

  update() {
    if (this.room) {
      const b = this.room;
      b.closet &&= !!this.ctx.closetOpen?.();
      b.look?.doors(b.closet);
      const lights = !this.shown?.dark;
      if (b.lamp) b.lamp.on = lights ? 1 : 0;
      return b.look?.update(sunOf(this.ctx.scene), { lights, hour: this.ctx.hour?.() ?? 12 });
    }
    this.stepPrep();
    const P = this.ctx.player.pos, own = homeSite(this.home);
    for (const b of BUILDINGS) {
      const mine = own?.b === b.id, [x, z] = b.door, d = Math.hypot(P.x - x, P.z - z), f = this.fronts.get(doorKey(b));
      if (!f && d < NEAR && (mine || b.src !== 'estimate')) this.front(mine ? own : siteOf(RESIDENCE[b.res].units[0], b.id));
      else if (f && f.unit.b === b.id && (d > LEAVE || (!mine && b.src === 'estimate'))) this.dropFront(f);
    }
    const glowing = this.glowing, f = own && this.fronts.get(doorKey(own)), glow = !!f && glowing;
    if (f && glow !== !!f.glow) f.glow = glow ? outline(f.group) : (f.glow(), null);
    const at = glowing && this.markers().home;
    if (!at) this.beam.hide();
    else if (this.beam.pos?.x !== at.x || this.beam.pos?.z !== at.z) this.beam.place({ x: at.x, z: at.z, base: heightAt(at.x, at.z), color: BEAM });
  }
}

/**
 * Where a fresh load starts for a resident: back in the room when the tab closed inside it, or in bed when they chose
 * to wake there, as the kit's point with `realm` saying where in the room ('bed' or 'entry'); at the kit when the
 * lease lapsed meanwhile; else null. A reload in place (`recovered`) skips the bed but not the room.
 */
export function homeSpawn(recovered) {
  const h = economy().home, live = keyLive(h, now()), wake = store.get(WAKE, null), id = UNIT[store.get(INSIDE, null)]?.id;
  if (id) {
    const site = siteOf(id, h.unit === id ? h.b : null);
    if (live && h.unit === id) return { ...kitOf(site), realm: wake === id ? 'bed' : 'entry' };
    store.set(INSIDE, null);
    return kitOf(site);
  }
  if (recovered || !live || wake !== h.unit) return null;
  return { ...kitOf(homeSite(h)), realm: 'bed' };
}
