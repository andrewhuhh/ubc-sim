import { Cast, castLook } from '../npc/cast.js';
import { bodyAxis } from '../core/interact.js';
import { staffLines } from './staffdata.js';

// Shop staff: someone behind the counter of every open shop. Interiors register 'counter' spots (types/shops.js);
// this keeps a small pool of cast bodies and stands one on each counter spot of an open building, in the shop's colours.
// Where ctx.talk() holds when a building opens (a hub realm), its staff carry the shop's name and lines (staffdata.js)
// and can be talked to; elsewhere they stand silent.

const POOL = 24;
/** How high (m over the feet) a staff member's name tag sits: just over the head, below the menu boards behind the counter. */
const TAG_Y = 1.9;
const [OPEN, CLOSE] = ['open', 'close'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export class ShopStaff {
  /** ctx: { scene, player, camera, talk?: () => boolean, state?: () => string }, interiors: the Interiors system. */
  constructor(ctx, interiors) {
    this.ctx = ctx;
    this.cast = new Cast(ctx, POOL);
    this.cast.indoor = true;
    interiors.riders.push(this.cast.bodies.people, this.cast.bodies.umbrellas);
    this.free = Array.from({ length: POOL }, () => this.cast.add({ name: '', x: 0, z: 0, shown: false, tagY: TAG_Y }));
    this.held = new Map();
    interiors.on(OPEN, (e, st) => {
      const mine = [], talk = !!ctx.talk?.();
      for (const s of st.spots || []) {
        if (s.kind !== 'counter' || !s.tag || !this.free.length) continue;
        const n = this.free.pop(), seed = Math.abs(Math.round(s.x * 13 + s.z * 7));
        n.look = castLook(seed, s.tag.shirt, s.tag.pants);
        this.cast.place(n, s.x, s.z, s.heading);
        n.y = s.y;
        n.name = talk && s.tag.name ? esc(s.tag.name) : '';
        n.target.name = n.name;
        n.lines = talk ? staffLines(s.tag.room) : null;
        n.line = seed;
        n.shown = true;
        mine.push(n);
      }
      if (mine.length) this.held.set(st, mine);
    });
    interiors.on(CLOSE, (e, st) => {
      for (const n of this.held.get(st) || []) {
        n.shown = false;
        n.lines = null;
        this.free.push(n);
      }
      this.held.delete(st);
    });
  }

  get materials() {
    return this.cast.materials;
  }

  /** The staff member in reach to talk to, as a small target for the E pick (only where they carry lines). */
  target(hint) {
    const n = this.held.size ? this.cast.nearest : null;
    if (!n) return null;
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + ' Talk to ' + (n.name ? n.name + ' staff' : 'staff'), act: () => (this.cast.talk(n), true), hl: { person: n } };
  }

  update(dt) {
    this.cast.update(dt, this.held.size > 0);
    this.cast.hud(this.held.size > 0 && !!this.ctx.talk?.() && this.ctx.state?.() === 'play');
  }
}
