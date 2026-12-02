import { gameAt } from '../core/gametime.js';
// The server's clock. Each sample is a server timestamp known to fall between when the request left and when its
// answer was read here, so its error is at most half that gap (plus the stamp's own rounding). The tightest sample
// of the last few minutes sets the offset, so an answer read late (a long frame, a busy tab) is outvoted by the next
// prompt one instead of skewing every timer. Pure (it imports only the pure game clock), so the server tests can load it.
const WINDOW = 5 * 60000, MAX = 32;

export class ServerClock {
  constructor() {
    this.samples = [];
    this.offset = 0;
  }

  /** The server's time, in ms. */
  now() {
    return Date.now() + this.offset;
  }

  /** The server stamped `server` (to within `err` ms) between local times `sent` and `got`. */
  sample(sent, server, got, err = 0) {
    if (!Number.isFinite(sent) || !Number.isFinite(server) || !Number.isFinite(got) || got < sent) return;
    this.samples.push({ at: got, off: server - (sent + got) / 2, spread: (got - sent) / 2 + err });
    while (this.samples.length > MAX || got - this.samples[0].at > WINDOW) this.samples.shift();
    this.offset = this.samples.reduce((a, s) => (s.spread < a.spread ? s : a)).off;
  }
}

/** The one clock the casino socket and the API answers both feed. */
export const serverClock = new ServerClock();

/** The game's time now (core/gametime.js): hour, day, season, month. */
export const gameNow = () => gameAt(serverClock.now());
