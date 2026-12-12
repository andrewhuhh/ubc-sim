// Timed events (server/events.js): each is data, { id, kind, name, start, mins }, on the server's clock (ms since the
// epoch, UTC). The server alone says whether one is live; the game only draws what GET /api/events reports. The admin
// endpoint (POST /api/admin/events) can move, cancel or add one without a deploy, and its row overrides the entry here
// with the same id. A kind names its rules module on the server (server/derby.js for 'derby'). Pure, so tools and the
// Worker import it.

const HOUR = 3600e3, DAY = 24 * HOUR;

export const EVENT = {
  /** Posters, the countdown and the login notice show this long before the start. */
  announce: 48 * HOUR,
  /** The board stays up, and visits are still measured, this long after the end. */
  after: 48 * HOUR,
  /** The login notice goes to accounts whose save changed within this long. */
  recent: 7 * DAY,
  /** The baseline the event is measured against: the same hours this long earlier. */
  baseline: 7 * DAY,
  /** Rows per species on the board. */
  top: 3,
  /** An event lasts at most this long. */
  maxMins: 24 * 60,
};

/** Each kind's look and default length; its rules are on the server. */
export const KINDS = {
  derby: { name: 'Fishing derby', mins: 45 },
};

export const shoutTimes = (start) => [start - HOUR, start - 15 * 60e3, start - 5 * 60e3];

/** The schedule. Dean sets the date: the Exam Break Derby, Sun Dec 13 2026 at 16:00 PT (00:00 UTC Dec 14). */
export const EVENTS = [
  { id: 'derby26', kind: 'derby', name: 'Exam Break Derby', start: Date.UTC(2026, 11, 14, 0, 0), mins: 45 },
];

/** Where a shown derby's poster stands go (activities/events/derbyprops.js): named places (world/places.js), each stand on open ground beside it. */
export const POSTERS = ['Nest Outdoor Basketball Court', 'UBC Bookstore', 'Martha Piper Fountain'];

/** Award items (economy/prices.js `award`, bound like a residence key): a trophy for each species' top catch, a badge for taking part. */
export const AWARDS = [
  { id: 'trophy', name: 'Trophy' },
  { id: 'badge', name: 'Badge' },
];

/** An event or award id: lowercase letters, digits and dashes. */
export const eventId = (v) => (typeof v === 'string' && /^[a-z0-9-]{1,24}$/.test(v) ? v : null);

/** The event's dated title, "Exam Break Derby '26", from its name and the start's year (UTC). */
export const titleOf = (ev) => ev.name + " '" + String(new Date(ev.start).getUTCFullYear()).slice(2);

/** ms the event ends. */
export const endOf = (ev) => ev.start + ev.mins * 60e3;

/** Where an event stands at `now`: 'soon' (announced), 'live', 'over' (board still up), or null (not shown). */
export function stateOf(ev, now) {
  if (ev.off) return null;
  const end = endOf(ev);
  if (now < ev.start - EVENT.announce || now >= end + EVENT.after) return null;
  return now < ev.start ? 'soon' : now < end ? 'live' : 'over';
}

/** A countdown in words: 2 d 4 h, 5 h 12 min, 34 min (rounded up to the minute, so it never reads 0 early). */
export function countdown(ms) {
  const m = Math.max(1, Math.ceil(ms / 60e3)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? d + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '') : h ? h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min';
}
