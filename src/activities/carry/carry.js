import { items, has, onBag } from '../../economy/inventory.js';
import { itemOf } from '../../economy/prices.js';
import { heldModel, cardWarmMaterials } from './carrymodels.js';
import { saves } from '../../net/saves.js';

const wire = (e) => ({ k: e.k, id: e.id, ...(Number.isFinite(e.kg) && { kg: e.kg }), ...(Number.isFinite(e.v) && { v: e.v }), ...(e.shiny && { shiny: 1 }), ...(Array.isArray(e.items) && { items: e.items.slice(0, 4).map(String) }) });
const LIFT = 2.4;

// Holding a backpack item in the avatar's hands to show it off. The local player holds one entry
// at a time; other players see it through the 'carry' message, re-sent to late joiners on 'join'.
// Waving (G) while holding lifts the item overhead.
export class Carry {
  constructor(ctx) {
    this.ctx = ctx;
    this.entry = null;
    this.last = saves.get('held')?.u ?? null;
    saves.onReplace('held', (v) => { this.last = v?.u ?? null; });
    this.self = { m: null, prop: null, w: 0 };
    this.remote = new Map();
    this.materials = cardWarmMaterials();
    onBag(() => { if (this.entry && !has(this.entry.u)) this.putAway(); });
    const { net } = ctx;
    net.on('join', (peer) => { if (this.entry) this.send(peer.id); });
    net.on('leave', (peer) => this.remote.delete(peer.id));
    net.on('carry', (d, id) => {
      const s = this.remote.get(id) || this.remote.set(id, { m: null, prop: null, w: 0 }).get(id);
      s.m = d && typeof d.k === 'string' && typeof d.id === 'string' && itemOf(d) ? heldModel(wire(d), ctx.models) : null;
    });
  }

  hold(e) {
    if (!has(e.u)) return false;
    if (this.ctx.busy()) {
      this.ctx.toast('Hands busy', 1200);
      return false;
    }
    this.self.m = heldModel(e, this.ctx.models);
    this.entry = e;
    if (this.last !== e.u) saves.set('held', { u: e.u });
    this.last = e.u;
    this.send();
    return true;
  }

  putAway() {
    if (!this.entry) return;
    this.self.m = null;
    this.entry = null;
    this.send();
  }

  toggle() {
    if (this.entry) return this.putAway();
    const e = items().find((it) => it.u === this.last);
    if (e) this.hold(e);
    else this.ctx.toast('Pick something in your inventory first', 1600);
  }

  send(to) {
    this.ctx.net.send('carry', this.entry ? wire(this.entry) : null, to);
  }

  step(av, s, dt) {
    s.w += ((s.m ? 1 : 0) - s.w) * (1 - Math.exp(-10 * dt));
    if (s.m) s.prop = s.m;
    if (!s.prop) return;
    if (!s.m && s.w < 0.02) {
      if (av.prop === s.prop.object) av.detachFromHands();
      s.prop = null;
      return;
    }
    av.attachToHands(s.prop.object, (av.waveT < LIFT ? 'lift' : 'show') + (s.prop.twoHanded ? 'Two' : ''), s.w);
  }

  update(dt) {
    if (this.entry && this.ctx.busy()) {
      this.putAway();
      this.self.w = 0;
    }
    this.step(this.ctx.avatar, this.self, dt);
    for (const [id, s] of this.remote) {
      const av = this.ctx.players.entries.get(id)?.avatar;
      if (av) this.step(av, s, dt);
    }
  }
}
