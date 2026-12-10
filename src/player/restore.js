import { deckAt } from '../world/charterdata.js';
import { nearestOpen } from '../world/ground.js';

// Coming back after a reload on a charter's deck (AGA-548, server/hulls.js BACK): the region, from where it last had
// the player, says once after the hello whether that charter still runs ([i]: land on her deck) or not ([-1, x, z]:
// the nearest open shore to x, z). Held until the game plays, then the rod goes away and the player is put there. A
// socket that reconnects mid-game (RESTORE.late s into play) hears it too and ignores it: only a new page comes back.

/** The deck spot a player comes back to, hull-local: the cockpit aft of the cabin, clear of the helm and the rails. */
export const LANDING = { lx: 0, lz: -4 };
/** How many seconds into play a restore is still taken (a slow first connection), after which it is a reconnect's. */
export const RESTORE = { late: 15 };

export class Restore {
  constructor({ charters, fishing, teleport, openGround, face }) {
    this.ctx = { charters, fishing, teleport, openGround, face };
    this.due = null;
    this.played = 0;
  }

  /** The region's 'aboard' event. */
  heard(d) {
    if (this.played > RESTORE.late) return;
    if (Array.isArray(d) && Number.isInteger(d[0]) && (d[0] >= 0 || (Number.isFinite(d[1]) && Number.isFinite(d[2])))) this.due = d;
  }

  /** Once a frame after charters.update: lands a heard restore once the game plays. Returns where, or null. */
  frame(playing, dt) {
    if (playing) this.played += dt;
    const d = this.due;
    if (!d || !playing) return null;
    this.due = null;
    const { charters, fishing, teleport, openGround, face } = this.ctx;
    if (fishing.equipped) fishing.toggle(false);
    if (d[0] >= 0) {
      const p = charters.poses[d[0]];
      if (!p) return null;
      const [x, , z] = charters.world(d[0], LANDING.lx, deckAt(LANDING.lz), LANDING.lz);
      teleport(x, z, false);
      face(p.a);
      return { deck: d[0], x, z };
    }
    const at = nearestOpen(d[1], d[2], openGround);
    if (!at) return null;
    teleport(at.x, at.z, true);
    face(at.heading);
    return { deck: -1, x: at.x, z: at.z };
  }
}
