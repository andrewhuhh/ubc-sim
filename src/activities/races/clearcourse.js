// A clear course for racers: while this player's meet race counts down or runs, every vehicle outside the race is a
// ghost for this client alone (drawn faded, no colliders, world/vehicles.js ghost()): parked cars, the club loaners,
// owned cars and other players' cars. The vehicle this player sits in and the cars other racers drive stay solid. Other
// players on foot or on bikes who aren't racing no longer push or block this player's car (Driving.riders through
// main.js riders()). Every other client sees and hits everything as usual. Pure: imports nothing, so a node check runs it.

/** Whether vehicle `it` stays solid for a racer: the one they sit in, or one a racer in their race drives (`racers`: peer ids). */
export const keeps = (it, mine, racers) => it === mine || (typeof it.driver === 'string' && it.driver !== 'self' && racers.has(it.driver));

/** Whether another player (peer `id`) still touches a racer's car: only when they race too. */
export const touches = (id, racers) => !racers || racers.has(id);

export class ClearCourse {
  /** ctx: { vehicles (world/vehicles.js), racers: () => Set of the other racers' peer ids while a race is on, else null; mine: () => the vehicle this player sits in }. */
  constructor(ctx) {
    this.ctx = ctx;
    this.racers = null;
    this.ghosts = new Set();
  }

  /** Ghosts or restores each vehicle for this frame. */
  update() {
    const { vehicles } = this.ctx, racers = (this.racers = this.ctx.racers());
    if (!racers) {
      if (!this.ghosts.size) return;
      for (const it of this.ghosts) vehicles.ghost(it, false);
      this.ghosts.clear();
      return;
    }
    const mine = this.ctx.mine();
    const each = (it) => {
      const on = !keeps(it, mine, racers);
      if (on === this.ghosts.has(it)) return;
      vehicles.ghost(it, on);
      if (on) this.ghosts.add(it);
      else this.ghosts.delete(it);
    };
    for (const it of vehicles.items) each(it);
    for (const it of vehicles.own.values()) each(it);
    for (const it of this.ghosts) if (it.own && vehicles.own.get(it.slot) !== it) this.ghosts.delete(it);
  }

  /** Whether peer `id` (on foot or a bike) touches this player's vehicle now. */
  touches(id) {
    return touches(id, this.racers);
  }
}
