// The UBC Parking attendant who hands over a bought car's keys (AGA-460 §5.3). One stands at the kerb of each parkade
// (world/parkingdata.js PARKADES) holding a car the account bought and hasn't picked up; E on them sends `carkeys`
// (economy/garage.js), which the server takes only within CAR_PICKUP m of that parkade.
import { Cast, castLook } from '../../npc/cast.js';
import { BODY } from '../../core/interact.js';
import { PARKADES } from '../../world/parkingdata.js';
import { cars, takeKeys } from '../../economy/garage.js';
import { CAR_PICKUP } from '../../economy/actions.js';
import { CARS_OPEN } from '../../core/flags.js';

/** How far the attendant stands past the end of the parkade's motorcycle row, in m, and the reach of E on them. */
const AWAY = 3, REACH = 2.4, SHOWN = 200;

export class Valet {
  constructor(ctx) {
    this.ctx = ctx;
    this.cast = CARS_OPEN ? new Cast(ctx, PARKADES.length) : null;
    this.npcs = (this.cast ? PARKADES : []).map((p, i) => {
      const r = (p.a * Math.PI) / 180, ux = Math.cos(r), uz = -Math.sin(r);
      return this.cast.add({ spot: p.id, name: 'UBC Parking', x: p.x + ux * (1.2 + AWAY), z: p.z + uz * (1.2 + AWAY), heading: r + Math.PI / 2, look: castLook(41 + i, '#e3d22b', '#2b2e31'), shown: false });
    });
  }

  get materials() {
    return this.cast?.materials ?? [];
  }

  /** The cars waiting at parkade `spot` for their keys. */
  waiting(spot) {
    return cars().filter((c) => !c.keys && c.spot === spot);
  }

  update(dt, on) {
    if (!this.cast) return;
    const P = this.ctx.player.pos;
    let near = false;
    for (const n of this.npcs) {
      n.shown = on && this.waiting(n.spot).length > 0;
      near ||= n.shown && Math.hypot(n.x - P.x, n.z - P.z) < SHOWN;
    }
    this.cast.update(dt, near);
    this.cast.hud(near);
  }

  /** The attendant within reach with keys to hand over, as an E target. */
  target(hint) {
    const P = this.ctx.player.pos;
    for (const n of this.npcs) {
      if (!n.shown || Math.hypot(n.x - P.x, n.z - P.z) > REACH || Math.abs(n.y - P.y) > 2) continue;
      return { key: n, x: n.x, z: n.z, r: BODY, tight: true, prompt: hint + ' Get your keys', act: () => this.hand(n), hl: { person: { x: n.x, y: n.y, z: n.z, scale: n.scale, height: 1.75 } } };
    }
    return null;
  }

  hand(n) {
    const spot = PARKADES.find((p) => p.id === n.spot), P = this.ctx.player.pos;
    if (Math.hypot(spot.x - P.x, spot.z - P.z) > CAR_PICKUP) return;
    let got = 0;
    for (const car of this.waiting(n.spot)) if (takeKeys(car.id).ok) got++;
    if (!got) return this.ctx.toast('Can\'t hand them over now', 2000);
    this.cast.say(n, 'Drive safe.', 2400);
    this.ctx.sound?.chime?.([784, 988]);
    this.ctx.toast('Keys in hand', 1800);
    this.ctx.tips?.show('cars');
  }
}
