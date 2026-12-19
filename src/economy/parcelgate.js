// Whether cosmetic parcels are unlocked on this device (net/levelrule.js PARCEL_LEVEL). The server decides (server/econ.js
// refuses boxbuy and open with 'level' below it); this is what every parcel surface reads to show its locked state first.
// It keeps the highest visible level each source has reported ('relay': the region's level for your tab, 'progress': the
// Progress app's, shown once revealed and with XP), starts locked, drops to locked when the server refuses, and
// opens the moment either source reports the level. `check()` re-asks the sources, at most every CHECK_MS, for a surface
// that finds it locked, so a level reached a minute ago unlocks as it is opened.
import { PARCEL_LEVEL, parcelsOpen } from '../net/levelrule.js';

const CHECK_MS = 8000;
const levels = new Map(), subs = new Set(), asks = new Set();
let asked = -Infinity, open = false;

const read = () => parcelsOpen(Math.max(0, ...levels.values()));
function settle() {
  const was = open;
  open = read();
  if (open !== was) for (const fn of subs) fn(open);
}

export const parcelGate = {
  level: PARCEL_LEVEL,
  /** Whether parcels are unlocked now. */
  get open() { return open; },
  /** A source's latest visible level (0 or null when it shows none). */
  set(source, level) {
    levels.set(source, Number.isFinite(level) ? level : 0);
    settle();
  },
  /** The server refused a parcel act for level: locked until a source reports it again. */
  refused() {
    for (const k of levels.keys()) levels.set(k, 0);
    settle();
  },
  /** Why a parcel act is closed, for a disabled button or a toast, or null while open. */
  why: () => (open ? null : 'Parcels unlock at Level ' + PARCEL_LEVEL),
  /** Calls fn(open) whenever the gate flips; returns the function that stops it. */
  on(fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  /** Registers a function that re-asks a source (it calls set()); returns the function that removes it. */
  asker(fn) {
    asks.add(fn);
    return () => asks.delete(fn);
  },
  /** While locked, re-asks the sources (at most every CHECK_MS) and resolves with whether it is open. */
  async check(now = Date.now()) {
    if (open || now - asked < CHECK_MS) return open;
    asked = now;
    await Promise.allSettled([...asks].map((fn) => fn()));
    return open;
  },
  /**
   * Feeds the gate from the region's level (`net.level`, and its 'level' message) and the Progress app (`progress`: the
   * transcript app, summary() null until revealed, load() its fetch), and has check() reload Progress. Call refresh() after a load.
   */
  link({ net, progress }) {
    const refresh = () => {
      const t = progress.summary();
      this.set('progress', t?.xp > 0 ? t.level : 0);
    };
    this.set('relay', net.level);
    net.on('level', (n) => this.set('relay', n));
    this.asker(async () => {
      await progress.load();
      refresh();
    });
    return refresh;
  },
  /** Back to locked with nothing reported (tests, and an account that signs out). */
  reset() {
    levels.clear();
    asked = -Infinity;
    settle();
  },
};
