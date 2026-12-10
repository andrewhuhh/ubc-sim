import { bindings as K } from '../../core/bindings.js';
import { seatTaken, TAKEN } from '../residences/seatheld.js';

// Sitting in a hub realm. The shown hub's seats are its layout's (Interiors.hub.seats, Room.seat: every chair, booth and
// armchair place and the shop bays' seats), keyed 'h<i>' in layout order (HUB.seatKey). E at a free seat in reach asks
// the region for it ([0, ['e', 'seat', key]], one tab per key, server/hubzone.js) and sits on the grant; standing up
// frees it, and leaving the hub or losing the socket frees it on the region's side. A seat reads as held (held(i)) while
// it is this player's, the region refused it in the last TAKEN.ms or another player sits on it; that is all a client
// can know, as the region answers a claim to the claimer only.

/** How close (m, planar) a seat's Sit shows, and how long (ms) a claim waits for the region's answer. */
const REACH = 1.1, CLAIM_MS = 3000;

export class HubSeats {
  /** ctx: { net, seats (world/furniture.js Seats), player, toast, tips } */
  constructor(ctx) {
    this.ctx = ctx;
    this.list = null;
    this.mine = -1;
    this.pend = null;
    this.refused = new Map();
    ctx.net.on('seat', (key, _a, _b, ok) => this.answer(key, ok));
  }

  /** The seats of the hub shown now ({ x, y, z, h, ground, level, table }, index i is key 'h<i>'), or null outside. */
  show(list) {
    this.list = list || null;
    this.mine = -1;
    this.pend = null;
    this.refused.clear();
  }

  /** Whether seat i reads as held: this player's, refused lately, or another player sits on it. */
  held(i, now = performance.now()) {
    const s = this.list?.[i];
    if (!s) return false;
    return i === this.mine || seatTaken('h' + i, s.x, s.z, this.ctx.net.peers.values(), this.refused.get(i), now);
  }

  /** The E target for the free seat nearest the player in reach, on their floor; null while seated or a claim waits. */
  target() {
    const { seats, player } = this.ctx, P = player.pos;
    if (!this.list || !seats || seats.sitting || this.pend) return null;
    let best = -1, bd = REACH;
    this.list.forEach((s, i) => {
      if (Math.abs(s.ground - P.y) > 0.8) return;
      const d = Math.hypot(s.x - P.x, s.z - P.z);
      if (d < bd && !this.held(i)) [best, bd] = [i, d];
    });
    if (best < 0) return null;
    const s = this.list[best];
    return { key: 'hub-seat:' + best, x: s.x, z: s.z, r: 0.3, prompt: K.hint('interact') + ' Sit', act: () => this.claim(best) };
  }

  claim(i) {
    this.pend = { i, until: performance.now() + CLAIM_MS, rise: { x: this.ctx.player.pos.x, z: this.ctx.player.pos.z } };
    this.ctx.net.send('seat', 'h' + i);
  }

  answer(key, ok) {
    const p = this.pend;
    if (!p || key !== 'h' + p.i) return;
    this.pend = null;
    const s = this.list?.[p.i];
    if (!ok || !s) {
      if (s) this.refused.set(p.i, performance.now() + TAKEN.ms);
      if (!ok) this.ctx.toast?.('Someone is sitting there', 1600);
      return;
    }
    this.mine = p.i;
    this.ctx.seats.sit({ x: s.x, z: s.z, h: s.h, y: s.y, ground: s.ground, rise: p.rise, shape: null, desk: s.table });
    if (s.table != null) this.ctx.tips?.show('deskstudy');
  }

  /** The tabletop's height over the root of an avatar seated at (x, y, z) (root y: seat top less the hips), or null at no table. */
  deskAt(x, y, z) {
    for (const s of this.list || []) if (s.table != null && Math.abs(s.x - x) < 0.3 && Math.abs(s.z - z) < 0.3 && Math.abs(s.y - 0.45 - y) < 0.3) return s.table - y;
    return null;
  }

  /** A frame: drops an unanswered claim, and frees the seat once the player is up. */
  update() {
    if (this.pend && performance.now() > this.pend.until) this.pend = null;
    if (this.mine >= 0 && !this.ctx.seats?.sitting) {
      this.mine = -1;
      this.ctx.net.send('seat', null);
    }
  }
}
