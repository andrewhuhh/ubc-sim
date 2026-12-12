import * as THREE from 'three';

// A realm: a place of its own, off the map. While the player is in one, the campus is taken out of the scene (every
// top-level object but the kept ones and the lights), physics sees only the realm's collider group, the world's
// streaming and simulation pause (main.js skips them while `inside`), and multiplayer moves to the realm's own room (a
// hub realm has none: it is a zone of the room the player is in, activities/hubs/). Entering and leaving fade through
// black; a realm with a load (a hub's interior, built in steps) holds the black until it is ready. The realm stands high above its door (REALM_Y), clear of the terrain, the
// water and every building, so the player's step, camera and floor queries work there unchanged.

/** The height (m) a realm stands at, above anything on campus. */
export const REALM_Y = 500;
/** Each half of the fade (s): out to black, swap, back in. */
export const FADE = 0.3;
/** How often (s) the realm asks whether the player may still be inside. */
const CHECK = 0.5;
/** Frames a loaded realm stays black once shown, so its first draw (the uploads) happens before the fade lifts. */
const SETTLE = 2;

/** The fade's opacity t seconds in, rising over the first FADE and falling over the second. */
export const veilAt = (t) => Math.max(0, Math.min(1, t < FADE ? t / FADE : 2 - t / FADE));

/** Whether a scene child stays in the scene inside a realm: the kept objects, the lights and the bare anchors (light targets). */
const stays = (o, keep) => keep.has(o) || o.isLight || (o.constructor === THREE.Object3D && !o.children.length);

export class Realm {
  /** ctx: { scene, player, cam, physics, net, ready() (play has started), keep() returning the Object3Ds to keep shown, teleport(x, z), spot({ x, z, heading }), toast } */
  constructor(ctx) {
    this.ctx = ctx;
    this.inside = null;
    this.pending = null;
    this.fading = null;
    this.stash = new THREE.Group();
    this.order = null;
    this.room = null;
    this.check = 0;
    this.veil = document.createElement('div');
    this.veil.className = 'realm-fade';
    this.veil.hidden = true;
    document.body.append(this.veil);
  }

  /**
   * Enters a realm. spec: { room (multiplayer room key; none for a hub, which stays on the room's socket), group (its Object3D), cg (its collider group), build() (fills
   * group and cg, run once the fade is black so its cost never shows), at { x, y, z,
   * heading } (where the player appears), back { x, z, heading } (the return point), out() (optional: the return point as it
   * stands when leaving, else back), live() (false shows the player
   * out), lapsed (the toast then), leaving() (optional: just before the room is left), close() (after leaving), load()
   * (optional: run once a frame at black, the campus already put away, until it returns true; build() then runs as
   * usual; 'abort' gives the entry up: the campus comes back, the player stands at out() or back, and the fade lifts) }.
   * `instant` skips the fade and waits for ctx.ready()
   * (waking there on load, once play starts).
   */
  enter(spec, instant = false) {
    if (this.inside || this.fading || this.pending) return false;
    this.ctx.spot(spec.back);
    if (instant) this.pending = spec;
    else this.run(() => this.swapIn(spec), spec.load ?? null, spec);
    return true;
  }

  /** Leaves the realm for its return point, with an optional toast. */
  leave(note = null) {
    if (!this.inside || this.fading) return;
    this.run(() => this.swapOut(note));
  }

  run(fn, load = null, spec = null) {
    this.fading = { t: 0, fn, done: false, load, settle: load ? SETTLE : 0, spec };
    this.veil.hidden = false;
    this.veil.style.opacity = '0';
  }

  /** Puts the campus away: every top-level object but the kept ones and the lights, in its order for the way back. */
  stashCampus() {
    const { scene } = this.ctx, keep = new Set(this.ctx.keep());
    this.order = new Map(scene.children.map((o, i) => [o, i]));
    for (const o of [...scene.children]) if (!stays(o, keep)) this.stash.add(o);
  }

  /** Puts the campus back in its order. */
  restoreCampus() {
    const { scene } = this.ctx, order = this.order;
    for (const o of [...this.stash.children]) scene.add(o);
    scene.children.sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
    this.order = null;
  }

  /** Puts the player at spec's return point as it stands now. */
  land(spec) {
    const at = spec.out?.() ?? spec.back;
    this.ctx.teleport(at.x, at.z);
    this.place(this.ctx.player.pos.x, this.ctx.player.pos.y, this.ctx.player.pos.z, at.heading);
  }

  swapIn(spec) {
    const { scene, physics, net } = this.ctx;
    this.inside = spec;
    spec.build?.();
    if (!this.order) this.stashCampus();
    scene.add(spec.group);
    physics.scope(spec.cg, spec.layers);
    this.room = null;
    if (spec.room) {
      this.room = net.room;
      net.join(spec.room);
    }
    this.place(spec.at.x, spec.at.y, spec.at.z, spec.at.heading);
    this.check = CHECK;
  }

  /**
   * Leaves at once, with no fade and no return point: the player is being moved somewhere else (a teleport out of a hub).
   * A leave already fading out is cut short the same way, so the leave goes out before the teleport's travel.
   */
  drop() {
    if (!this.inside || (this.fading && this.fading.done)) return false;
    this.fading = null;
    this.veil.hidden = true;
    this.swapOut(null, false);
    return true;
  }

  swapOut(note, back = true) {
    const { physics, net } = this.ctx, spec = this.inside;
    this.inside = null;
    physics.scope(null);
    spec.group.removeFromParent();
    this.restoreCampus();
    spec.leaving?.();
    if (spec.room) net.join(this.room);
    if (back) this.land(spec);
    spec.close();
    if (note) this.ctx.toast?.(note, 2400);
  }

  place(x, y, z, heading) {
    const P = this.ctx.player;
    P.pos.set(x, y, z);
    P.vel.set(0, 0, 0);
    P.heading = heading;
    this.ctx.cam.yaw = heading + Math.PI;
  }

  update(dt) {
    if (this.pending && this.ctx.ready()) {
      this.swapIn(this.pending);
      this.pending = null;
    }
    const f = this.fading;
    if (f) {
      f.t = f.load || f.settle ? Math.min(FADE, f.t + dt) : f.t + dt;
      if (f.load && f.t >= FADE) {
        if (!this.order) this.stashCampus();
        this.hold = this.hold ?? { x: this.ctx.player.pos.x, y: this.ctx.player.pos.y, z: this.ctx.player.pos.z };
        this.ctx.player.pos.set(this.hold.x, this.hold.y, this.hold.z);
        this.ctx.player.vel.set(0, 0, 0);
        const r = f.load();
        if (r === 'abort') {
          Object.assign(f, { load: null, done: true, settle: 0 });
          this.hold = null;
          this.restoreCampus();
          this.land(f.spec);
        } else if (r) {
          f.load = null;
          this.hold = null;
        }
      } else if (!f.done && f.t >= FADE) {
        f.done = true;
        f.fn();
      } else if (f.done && f.settle) f.settle--;
      this.veil.style.opacity = veilAt(f.t).toFixed(3);
      if (f.t >= 2 * FADE) {
        this.fading = null;
        this.veil.hidden = true;
      }
    }
    const s = this.inside;
    if (s && !this.fading && (this.check -= dt) <= 0) {
      this.check = CHECK;
      if (!s.live()) this.leave(s.lapsed);
    }
  }
}
