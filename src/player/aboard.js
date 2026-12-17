import { DECK, YAW } from '../world/charterdata.js';

// Riding a charter's deck (world/charters.js). The player stands on the deck in the hull's frame: each frame carry()
// moves them, their velocity and their view with the hull from last frame's pose to this one, so the walk physics only
// ever sees a still deck. Their movement state carries where they stand in hull-local metres
// (drive = [charter, DECK, ly, lx, lz, YAW + hull heading + π], see net.js), and every other player draws them on the
// hull as their own client draws it, so a walker never slides on or off the deck however the hull moves.

const r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Aboard {
  constructor({ charters, player, turn }) {
    this.charters = charters;
    this.player = player;
    this.turn = turn;
    this.on = null;
    this.a = 0;
    this.steered = new Map();
    this.left = player.pos.clone();
    this._w = [0, 0, 0];
  }

  /** Carries the player with the deck they stood on last frame to its pose this frame (after charters.update), unless something moved them since (a teleport). */
  carry(body, view) {
    const P = this.player, on = this.on;
    if (!on || P.driving || P.swimming || P.riding || P.pos.distanceToSquared(this.left) > 1e-6) return;
    const [x, y, z] = this.charters.world(on.i, on.lx, on.ly, on.lz, this._w), d = wrap(this.charters.poses[on.i].a - this.a);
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
    const on = P.driving || P.swimming || P.riding ? null : this.charters.at(P.pos.x, P.pos.y, P.pos.z);
    this.on = on;
    this.left.copy(P.pos);
    if (!on) {
      P.deck = null;
      return;
    }
    this.a = this.charters.poses[on.i].a;
    const d = (this.net ||= [0, DECK, 0, 0, 0, 0]);
    d[0] = on.i;
    d[2] = r2(on.ly);
    d[3] = r2(on.lx);
    d[4] = r2(on.lz);
    d[5] = YAW + wrap(this.a) + Math.PI;
    P.deck = d;
  }

  /** Draws every other player who stands on a deck on the hull as drawn here (net.steer, applied after interpolation). */
  sync(net) {
    for (const [id, peer] of net.peers) {
      if (peer.state?.drive?.[1] !== DECK || this.steered.has(id)) continue;
      const out = { x: 0, y: 0, z: 0, heading: 0 };
      this.steered.set(id, out);
      net.steer(id, () => this.place(peer, out));
    }
    for (const id of this.steered.keys()) {
      if (net.peers.get(id)?.state?.drive?.[1] === DECK) continue;
      net.steer(id, null);
      this.steered.delete(id);
    }
  }

  /** A deck walker's world position and heading on the hull as drawn here, or null when their state isn't on a deck. */
  place(peer, out) {
    const s = peer.state, d = s?.drive;
    if (d?.[1] !== DECK || !this.charters.poses[d[0]]) return null;
    const [x, y, z] = this.charters.world(d[0], d[3], d[2], d[4], this._w);
    out.x = x;
    out.y = y;
    out.z = z;
    out.heading = wrap(s.heading - (d[5] - YAW - Math.PI) + this.charters.poses[d[0]].a);
    return out;
  }
}
