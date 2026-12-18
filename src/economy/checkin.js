// The weekly check-in's calendar: Vancouver dates, the Sunday-to-Saturday week they fall in, and which of the week's
// visits can still be reached. Pure, so the Worker (server/checkin.js), the client and the tests share it. Dates are
// 'YYYY-MM-DD' strings on America/Vancouver's calendar, so a 23- or 25-hour day at a DST change is still one day.
import { CHECKIN } from './prices.js';
import { TIERS, THEMES } from '../player/boxdata.js';

const DAY = 864e5;
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const civil = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));

/** Visits in a week: one a day at most. */
export const VISITS = CHECKIN.length;

/** The Vancouver date at ms. */
export const dayOf = (ms) => fmt.format(new Date(ms));

/** The date n days after day. */
export const addDays = (day, n) => new Date(civil(day) + n * DAY).toISOString().slice(0, 10);

/** Day of the week, 0 for Sunday. */
export const weekday = (day) => new Date(civil(day)).getUTCDay();

/** The week a date falls in, named by its Sunday. */
export const weekOf = (day) => addDays(day, -weekday(day));

/** Days of the week from day to Saturday, day included. */
export const daysLeft = (day) => 7 - weekday(day);

/** Vancouver's offset from UTC at ms, in ms (from the runtime's time zone data, so a change to BC's clocks follows it). */
function offsetAt(ms) {
  const p = Object.fromEntries(clock.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}

/** The ms Vancouver's day starts. Clocks change at 2 am, never across midnight, so the offset at that midnight is the one to use. */
export function startOf(day) {
  let t = civil(day) - offsetAt(civil(day) + 12 * 3600e3);
  t = civil(day) - offsetAt(t);
  return t;
}

/** When the day after ms's starts, and when the week after ms's starts (the Sunday reset). */
export const nextDay = (ms) => startOf(addDays(dayOf(ms), 1));
export const nextWeek = (ms) => startOf(addDays(weekOf(dayOf(ms)), 7));

/**
 * The highest visit the week can still reach: those taken, plus one for every day left that hasn't had one (today
 * counts unless it already has). A missed day takes the seventh, two take the sixth too, and so on; nothing comes back.
 */
export const reachable = (taken, day, today) => Math.min(VISITS, taken + daysLeft(day) - (today ? 1 : 0));

/** The reward for visit n (1 to VISITS), or null. */
export const rewardOf = (n) => CHECKIN[n - 1] ?? null;

/** The box id (player/cosmeticdata.js BOX keys) a reward's tier gives, in a random seller's theme. */
export function boxOf(tier, rand) {
  const t = TIERS.find((x) => x.key === tier);
  return t ? THEMES[Math.floor(rand() * THEMES.length)].id + t.id : null;
}
