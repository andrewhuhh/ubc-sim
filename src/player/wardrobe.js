// The wardrobe: outfits the player owns and their best records toward the locked ones. Saved as its own
// key (`wardrobe`, its own section in net/protocol.js) so the account can hold it apart from the economy.
import { OUTFITS, outfitById } from './outfitdata.js';

const V = 1, SAVE_EVERY = 5000;

export class Wardrobe {
  /** ctx: { load(), save(data), unlocked(outfit) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.dirty = false;
    this.savedAt = 0;
    this.reload(ctx.load());
  }

  reload(d) {
    const best = d?.v === V ? d.best : null;
    this.data = { v: V, owned: d?.v === V && Array.isArray(d.owned) ? [...d.owned] : [], best: { air: Number(best?.air) || 0, speed: Number(best?.speed) || 0 } };
  }

  owns(id) {
    const o = outfitById(id);
    return o.id === id && (!o.unlock || this.data.owned.includes(id));
  }

  /** 0 to 1 toward an outfit's unlock record. */
  progress(o) {
    return o.unlock ? Math.min(1, this.data.best[o.unlock.stat] / o.unlock.at) : 1;
  }

  /** Takes the traverse bests (funbest) each frame: keeps the records and unlocks what they reach. */
  update(bests) {
    for (const o of OUTFITS) {
      if (!o.unlock) continue;
      const k = o.unlock.stat, v = Number(bests?.[k]) || 0;
      if (v > this.data.best[k]) {
        this.data.best[k] = v;
        this.dirty = true;
      }
      if (v >= o.unlock.at && !this.data.owned.includes(o.id)) {
        this.data.owned.push(o.id);
        this.dirty = true;
        this.savedAt = 0;
        this.ctx.unlocked(o);
      }
    }
    const now = performance.now();
    if (this.dirty && now - this.savedAt > SAVE_EVERY) {
      this.dirty = false;
      this.savedAt = now;
      this.ctx.save(this.data);
    }
  }
}
