// When the cinematic-mode nudge (ui/cinematic.js) may show: after AIR_S seconds continuously airborne (web sling,
// parkour, a long fall), DRIVE_S seconds continuously driving, or the CASTS-th cast of one fishing session (rod out to
// rod away). Landing, leaving the vehicle or putting the rod away restarts that count. It shows at most once in total,
// never once the player has used cinematic mode (the hide UI key, or the touch entry), both saved under STORE.
// Pure: no DOM, so tools/cinematic-check.mjs runs it in Node.

export const CINE = { airS: 15, driveS: 10, casts: 2 };
export const STORE = 'cinematic';

export class CineTrigger {
  /** store: { get(key, fallback), set(key, value) } (core/store.js). */
  constructor(store) {
    this.store = store;
    this.saved = { ...store.get(STORE, {}) };
    this.air = 0;
    this.drive = 0;
    this.casts = 0;
    this.casting = false;
  }

  /** Whether the nudge can never show again: it has shown, or the player already used cinematic mode. */
  get done() {
    return !!(this.saved.shown || this.saved.used);
  }

  /** The player used cinematic mode: the nudge never shows. */
  used() {
    if (this.saved.used) return;
    this.saved.used = 1;
    this.store.set(STORE, this.saved);
  }

  /** The nudge appeared: it never shows again. */
  shown() {
    this.saved.shown = 1;
    this.store.set(STORE, this.saved);
  }

  /**
   * Advances the counts by dt seconds of play. f: { air, driving, fishing, casting }, each a boolean for this frame:
   * airborne, driving a vehicle, the rod out, a cast in flight. Returns the trigger met now ('air', 'drive' or 'fish'),
   * or null; always null once done.
   */
  tick(f, dt) {
    this.air = f.air ? this.air + dt : 0;
    this.drive = f.driving ? this.drive + dt : 0;
    if (!f.fishing) this.casts = 0;
    else if (f.casting && !this.casting) this.casts++;
    this.casting = !!(f.fishing && f.casting);
    if (this.done) return null;
    return this.air >= CINE.airS ? 'air' : this.drive >= CINE.driveS ? 'drive' : f.fishing && this.casts >= CINE.casts ? 'fish' : null;
  }

  /** Not playing (a menu, the title, a respawn): every count restarts. */
  reset() {
    this.air = this.drive = this.casts = 0;
    this.casting = false;
  }
}
