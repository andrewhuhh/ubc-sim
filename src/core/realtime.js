// Real time: the server's clock and how real durations are shown. Everything a player waits for (casino rounds, races,
// study sessions, crop tends, restocks, frenzies, cooldowns) is measured here in real ms and shown in real s/m/h. The
// decorative day/night clock is core/gametime.js and never times a wait (docs/TIME.md). Pure, so the Worker imports it.
export const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;

// Each sample is a server timestamp known to fall between when the request left and when its answer was read here, so
// its error is at most half that gap (plus the stamp's own rounding). The tightest sample of the last few minutes sets
// the offset, so an answer read late (a long frame, a busy tab) is outvoted by the next prompt one instead of skewing
// every timer.
const WINDOW = 5 * MINUTE, MAX = 32;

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

  /** The server said this clock is off (a device clock that jumped leaves a stale tight sample in charge): only the newest sample counts from now. */
  renew() {
    if (this.samples.length < 2) return;
    this.samples = this.samples.slice(-1);
    this.offset = this.samples[0].off;
  }
}

/** The one clock the casino socket, the race socket and the API answers all feed. */
export const serverClock = new ServerClock();

/** Real time now on the server's clock, in ms. */
export const now = () => serverClock.now();

const pad = (n) => String(n).padStart(2, '0');

/** A real duration as a ticking clock: 0:42, 4:05, 2:59:07. Rounds up by default, so a countdown never reads 0:00 early. */
export function clock(ms, round = Math.ceil) {
  const s = Math.max(0, round(ms / SECOND)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60);
}

/** A race time to the tenth: 0:42.3, 6:41.0. */
export const lapClock = (ms) => clock(ms, Math.floor) + '.' + (Math.floor(Math.max(0, ms) / 100) % 10);

/** A real duration in words: 45 s, 12 min, 2 h 5 min, 3 d. Rounds down by default; pass Math.ceil for a wait. */
export function formatDuration(ms, round = Math.floor) {
  const s = Math.max(0, round(ms / SECOND));
  if (s < 60) return s + ' s';
  const m = round(s / 60);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  return Math.floor(h / 24) + ' d';
}
