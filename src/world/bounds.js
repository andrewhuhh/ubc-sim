// The map's edge for the local player (AGA-437; the rects are world/bounddata.js). Outside SAFE a countdown of OUT.count s
// runs on the HUD (ui/boundshud.js); when it ends the region is asked for the return (['e', 'back'], answered
// ['e', 'back', 1 or 0] from tid 0, server/region.js back) and the player is sent to the fountain. A refusal (the region
// has not yet seen the player out long enough) asks again every RETRY s, up to TRIES times; with no region (peer to peer,
// offline), no answer within WAIT s or TRIES refusals the return goes ahead anyway, announced like any other travel.
// A passenger whose driver has gone (sent back, or out) goes at once. Within OUT.warn m inside SAFE, heading out, the
// first-time tip points out the edge. The count holds while another rule owns the player (the ball fight's own zone
// count, an interior, the residence realm) and while the game is not running. A state the region dropped past the hard
// wall comes back as ['e', 'wall', [x, y, z]], the position it holds, and the player is put there.
import { SAFE, OUT, beyond } from './bounddata.js';

const WAIT = 1.5, RETRY = 0.5, TRIES = 3;

export class Bounds {
  /**
   * ctx: { player, hud (ui/boundshud.js), tips, net, live() (the world runs for the player), held() (another rule owns
   * the player now), alone() (a passenger with no driver), relay() (a region answers), stop() (leave what the player is
   * doing), park() (get out of a vehicle and send it back where it was parked if nobody is left aboard), land() (to the
   * fountain), wall(x, z) (put the player where the region holds them), toast }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.t = 0;
    this.near = 0;
    this.asked = false;
    this.wait = 0;
    this.tries = 0;
    ctx.net.on('back', (ok, from) => { if (!from) this.answer(ok === 1); });
    ctx.net.on('wall', (at, from) => { if (!from && Array.isArray(at)) ctx.wall(at[0], at[2]); });
  }

  /** Seconds the player has been outside SAFE, 0 inside. */
  get out() {
    return this.t;
  }

  update(dt) {
    const { player: P, hud } = this.ctx;
    if (!this.ctx.live() || this.ctx.held()) return this.reset();
    const d = beyond(SAFE, P.pos.x, P.pos.z, true);
    if (d <= 0) {
      if (d > -OUT.warn && d > this.near + 0.05) this.ctx.tips.show('bounds');
      this.near = d;
      return this.reset();
    }
    this.near = 0;
    this.t += dt;
    if (this.ctx.alone()) return this.go();
    hud.show(Math.max(0, Math.ceil(OUT.count - this.t)), Math.min(1, this.t / OUT.count));
    if (this.t < OUT.count) return;
    if (!this.asked) this.ask();
    else if ((this.wait -= dt) <= 0) this.go();
  }

  ask() {
    if (!this.ctx.relay()) return this.go();
    this.asked = true;
    this.wait = WAIT;
    this.ctx.net.send('back');
  }

  answer(ok) {
    if (!this.asked) return;
    this.asked = false;
    if (ok || ++this.tries >= TRIES) return this.go();
    this.t = OUT.count - RETRY;
  }

  go() {
    this.reset();
    this.tries = 0;
    this.ctx.stop();
    this.ctx.park();
    this.ctx.land();
    this.ctx.toast('Back at the fountain', 2400);
  }

  reset() {
    if (!this.t && !this.asked) return;
    this.t = 0;
    this.asked = false;
    this.ctx.hud.hide();
  }
}
