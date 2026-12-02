// The reveal gate: a game whose outcome arrives before its animation shows it opens a gate, queues every side effect
// that would give the result away (history entries, payout lines, chat, sounds) and settles it when the animation
// lands. A gate can also hold the shown wallet, and it settles on its own after its timeout, the game's reveal bound.
import { holdWallet } from './wallet.js';

export class Reveal {
  constructor() {
    this.q = [];
    this.on = false;
    this.release = null;
    this.timer = 0;
  }

  /** Opens the gate for at most ms (restarting the timeout when it is already open); wallet also holds the shown wallet. */
  open(ms, wallet = false) {
    this.on = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), Math.max(0, ms));
    if (wallet && !this.release) this.release = holdWallet(Math.max(0, ms) + 5000);
    return this;
  }

  /** Runs fn when the gate settles, or now when it is shut. */
  after(fn) {
    if (this.on) this.q.push(fn);
    else fn();
  }

  /** The animation landed: lets the wallet catch up and runs what was queued, in order. */
  settle() {
    clearTimeout(this.timer);
    const q = this.q, release = this.release;
    this.on = false;
    this.q = [];
    this.release = null;
    release?.();
    for (const fn of q) fn();
  }
}
