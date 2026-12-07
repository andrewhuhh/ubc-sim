// The newsletter's week on the Vancouver clock (TOPS in net/protocol.js): it starts at one publish (TOPS.day at
// TOPS.hour local time) and ends at the next, so it is 167, 168 or 169 hours long across a DST change. Pure, so the
// Worker (server/tops.js) and the browser (net/newsletter.js) share it.
import { TOPS } from './protocol.js';

const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TOPS.tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
const pad = (n) => String(n).padStart(2, '0');

/** The local wall-clock parts of time t: { y, m, d, h, mi, s, wd } (wd 0 Sunday). */
export function local(t) {
  const o = {};
  for (const p of fmt.formatToParts(new Date(t))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: WD[o.weekday] };
}

/** Local time minus UTC at t, in ms. */
const offset = (t) => {
  const p = local(t);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
};

/** The time of a local wall clock reading (day may run past the month's ends). */
export function wall(y, m, d, h) {
  const g = Date.UTC(y, m - 1, d, h);
  const t = g - offset(g);
  return g - offset(t);
}

/** The start of the newsletter week holding t: the last publish at or before it. */
export function weekStart(t) {
  const p = local(t), back = (p.wd - TOPS.day + 7) % 7;
  const s = wall(p.y, p.m, p.d - back, TOPS.hour);
  return s <= t ? s : wall(p.y, p.m, p.d - back - 7, TOPS.hour);
}

/** A week's key, the local date it starts on (YYYY-MM-DD). */
export const weekKey = (start) => {
  const p = local(start);
  return p.y + '-' + pad(p.m) + '-' + pad(p.d);
};

/** The start of the week a key names, or null for a malformed key. */
export function keyStart(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
  return m ? wall(+m[1], +m[2], +m[3], TOPS.hour) : null;
}

/** The time `days` local days after a week start, at the publish hour: 7 is the next publish, TOPS.tallyDay the tally. */
export const after = (start, days) => {
  const p = local(start);
  return wall(p.y, p.m, p.d + days, TOPS.hour);
};

export const weekEnd = (start) => after(start, 7);
export const tallyAt = (start) => after(start, TOPS.tallyDay);
