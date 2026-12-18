import { DECK, YAW } from '../world/charterdata.js';
import { SHIP } from '../world/shipdata.js';

// Riding a deck: a charter's (world/charters.js) or a ship's (world/ships.js). The player stands on the deck in the
// hull's frame: each frame carry() moves them, their velocity and their view with the hull from last frame's pose to
// this one, so the walk physics only ever sees a still deck. Their movement state carries where they stand in
// hull-local metres (drive = [hull, DECK or SHIP, ly, lx, lz, YAW + hull heading + π], see net.js), and every other
// player draws them on the hull as their own client draws it, so a walker never slides on or off the deck however the
// hull moves. `on.mark` tells the two apart (DECK for a charter, SHIP for a ship).

const r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Aboard {
  constructor({ charters, ships = null, player, turn }) {
    this.charters = charters;
    this.ships = ships;
    this.decks = new Map([[DECK, charters], ...(ships ? [[SHIP, ships]] : [])]);
    this.player = player;
    this.turn = turn;
    this.on = null;
    this.a = 0;
    this.steered = new Map();
    this.left = player.pos.clone();
    this._w = [0, 0, 0];
  }

  /** The charters or ships whose deck the player stands on, or null. */
  get hulls() {
    return this.on ? this.decks.get(this.on.mark) : null;
  }

  /** The speed (m/s) of the deck underfoot, or null off every deck. */
  speed() {
    return this.on ? this.hulls.speed[this.on.i] : null;
  }

  /** Whether the deck underfoot is away from its anchorage or under way (its walkers keep the normal gait). */
  away() {
    return !!this.on && this.hulls.away(this.on.i);
  }

  /** Carries the player with the deck they stood on last frame to its pose this frame (after charters.update and ships.update), unless something moved them since (a teleport). */
  carry(body, view) {
    const P = this.player, on = this.on;
    if (!on || P.driving || P.swimming || P.riding || P.pos.distanceToSquared(this.left) > 1e-6) return;
    const H = this.hulls, [x, y, z] = H.world(on.i, on.lx, on.ly, on.lz, this._w), d = wrap(H.poses[on.i].a - this.a);
    const dx = x - P.pos.x, dy = y - P.pos.y, dz = z - P.pos.z;
    body?.carry(dx, dy, dz, d);
    view?.carry(dx, dy, dz, d, false);
    P.pos.set(x, y, z);
    if (!d) return;
    const c = Math.cos(d), s = Math.sin(d), vx = P.vel.x, vz = P.vel.z;
    P.vel.x = vx * c + vz * s;
    P.vel.z = -vx * s + vz * c;
    P.heading += d;
    this.turn?.(d);
  }

  /** After the frame's steps: finds the deck the player stands on and packs it into their movement state (P.deck). A player seated in an aircraft (P.seat.craft, player/cabin.js) keeps the cabin's. */
  update() {
    const P = this.player;
    if (P.seat?.craft != null) {
      this.on = null;
      return;
    }
    let on = null;
    if (!P.driving && !P.swimming && !P.riding) {
      for (const [mark, H] of this.decks) {
        on = H.at(P.pos.x, P.pos.y, P.pos.z);
        if (on) {
          on.mark = mark;
          break;
        }
      }
    }
    this.on = on;
    this.left.copy(P.pos);
    if (!on) {
      P.deck = null;
      return;
    }
    this.a = this.hulls.poses[on.i].a;
    const d = (this.net ||= [0, DECK, 0, 0, 0, 0]);
    d[0] = on.i;
    d[1] = on.mark;
    d[2] = r2(on.ly);
    d[3] = r2(on.lx);
    d[4] = r2(on.lz);
    d[5] = YAW + wrap(this.a) + Math.PI;
    P.deck = d;
  }

  /** Draws every other player who stands on a deck on the hull as drawn here (net.steer, applied after interpolation). */
  sync(net) {
    for (const [id, peer] of net.peers) {
      if (!this.decks.has(peer.state?.drive?.[1]) || this.steered.has(id)) continue;
      const out = { x: 0, y: 0, z: 0, heading: 0 };
      this.steered.set(id, out);
      net.steer(id, () => this.place(peer, out));
    }
    for (const id of this.steered.keys()) {
      if (this.decks.has(net.peers.get(id)?.state?.drive?.[1])) continue;
      net.steer(id, null);
      this.steered.delete(id);
    }
  }

  /** A deck walker's world position and heading on the hull as drawn here, or null when their state isn't on a deck. */
  place(peer, out) {
    const s = peer.state, d = s?.drive, H = this.decks.get(d?.[1]);
    if (!H?.poses[d[0]]) return null;
    const [x, y, z] = H.world(d[0], d[3], d[2], d[4], this._w);
    out.x = x;
    out.y = y;
    out.z = z;
    out.heading = wrap(s.heading - (d[5] - YAW - Math.PI) + H.poses[d[0]].a);
    return out;
  }
}
