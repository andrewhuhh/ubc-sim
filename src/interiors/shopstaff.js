import { Cast, castLook } from '../npc/cast.js';

// Shop staff: someone behind the counter of every open shop. Interiors register 'counter' spots (types/shops.js);
// this keeps a small pool of cast bodies and stands one on each counter spot of an open building, in the shop's colours.

const POOL = 10;
const [OPEN, CLOSE] = ['open', 'close'];

export class ShopStaff {
  /** ctx: { scene, player, camera }, interiors: the Interiors system. */
  constructor(ctx, interiors) {
    this.cast = new Cast(ctx, POOL);
    interiors.riders.push(this.cast.bodies.people, this.cast.bodies.umbrellas);
    this.free = Array.from({ length: POOL }, () => this.cast.add({ name: '', x: 0, z: 0, shown: false }));
    this.held = new Map();
    interiors.on(OPEN, (e, st) => {
      const mine = [];
      for (const s of st.spots || []) {
        if (s.kind !== 'counter' || !s.tag || !this.free.length) continue;
        const n = this.free.pop(), seed = Math.abs(Math.round(s.x * 13 + s.z * 7));
        n.look = castLook(seed, s.tag.shirt, s.tag.pants);
        this.cast.place(n, s.x, s.z, s.heading);
        n.y = s.y;
        n.shown = true;
        mine.push(n);
      }
      if (mine.length) this.held.set(st, mine);
    });
    interiors.on(CLOSE, (e, st) => {
      for (const n of this.held.get(st) || []) {
        n.shown = false;
        this.free.push(n);
      }
      this.held.delete(st);
    });
  }

  get materials() {
    return this.cast.materials;
  }

  update(dt) {
    this.cast.update(dt, this.held.size > 0);
  }
}
