// The nudge on the Parcels buttons (the HUD's K button, and the Inventory button on touch, where Parcels lives in the Tools tab)
// while the backpack holds a parcel the player hasn't seen. Every backpack item carries a uid that only grows, so "seen" is one
// number: the highest uid when Parcels was last open, kept in the account's save (`parcelseen`, notebook section) and merged by max.
// A parcel above it is new, whatever granted it (gift, event, study, shop). Pure: the save and the backpack are injected.
export const SEEN_KEY = 'parcelseen';

export class ParcelNudge {
  /** @param {{ items: () => any[], next: () => number, get: (k: string) => any, set: (k: string, v: any) => void, show: (on: boolean) => void, unlocked?: () => boolean }} ctx */
  constructor(ctx) {
    this.ctx = ctx;
    this.opened = false;
    this.on = false;
    this.subs = new Set();
  }

  /** Calls fn whenever a refresh runs (the backpack's own dots follow it). */
  watch(fn) {
    this.subs.add(fn);
  }

  seen() {
    const v = this.ctx.get(SEEN_KEY);
    return Number.isFinite(v) ? v : null;
  }

  /** Whether a parcel above the seen mark is in the backpack. An account with no mark yet starts at what it holds now. */
  unseen() {
    const mark = this.seen();
    if (mark === null) {
      this.ctx.set(SEEN_KEY, this.ctx.next() - 1);
      return false;
    }
    return this.ctx.items().some((e) => e.k === 'box' && e.u > mark);
  }

  /** Re-reads the backpack and the save; call it when either changes. While Parcels is open everything in the bag counts as seen, and while parcels are locked (ctx.unlocked) nothing is nudged or seen. */
  refresh() {
    const open = this.ctx.unlocked?.() !== false;
    if (this.opened && open) this.mark();
    const on = open && !this.opened && this.unseen();
    this.on = on;
    this.ctx.show(on);
    for (const fn of this.subs) fn(on);
  }

  mark() {
    const top = this.ctx.next() - 1;
    if (!(this.seen() >= top)) this.ctx.set(SEEN_KEY, top);
  }

  /** The Parcels screen opened or closed. */
  open(on) {
    this.opened = on;
    this.refresh();
  }
}

/** Toggles the kit's HUD dot (`.hud-dot`) on every HUD button the nudge covers; the backpack's Tools tab and Parcels tile carry the same dot (ui/inventory/inventory.js, `dots`). */
export function showDots(root, on) {
  for (const b of root.querySelectorAll('#parcels-btn, #t-bag')) {
    const dot = b.querySelector('.hud-dot');
    if (dot) dot.hidden = !on;
  }
}
