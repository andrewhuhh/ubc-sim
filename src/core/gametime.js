// The game's clock and weather, both pure functions of the server's clock (net/clock.js, the Worker's Date.now), so
// every client and the Worker agree with nothing stored: a day is 20 real minutes, a season is 8 days, a year is 4
// seasons, and the weather is a seeded schedule drawn from each season's odds. Pure, so the Worker imports it.
export const DAY_MS = 20 * 60000;
export const SEASON_DAYS = 8;
export const SEASONS = ['spring', 'summer', 'fall', 'winter'];
export const YEAR_DAYS = SEASON_DAYS * SEASONS.length;
export const TIDE_MS = 60 * 60000;
const EPOCH = Date.UTC(2026, 0, 1);

/** The game's time at `ms`: hour (0 to 24), day (0 up), weekday (0 to 6), dayOfYear, year, season, month (0 to 11, spring starts in March). */
export function gameAt(ms) {
  const t = (ms - EPOCH) / DAY_MS, day = Math.floor(t), dayOfYear = ((day % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
  return {
    hour: (t - day) * 24,
    day,
    weekday: ((day % 7) + 7) % 7,
    dayOfYear,
    year: Math.floor(day / YEAR_DAYS),
    season: SEASONS[Math.floor(dayOfYear / SEASON_DAYS)],
    month: (2 + Math.floor((dayOfYear * 12) / YEAR_DAYS)) % 12,
  };
}

/** The hour (0 to 24) of game time at `ms`. */
export const hourAt = (ms) => gameAt(ms).hour;

/** The tide at `ms`: 1 at high water, -1 at low, one cycle per TIDE_MS. */
export const tideAt = (ms) => Math.cos((2 * Math.PI * (((ms - EPOCH) % TIDE_MS) + TIDE_MS)) / TIDE_MS);

/** 'high' or 'low' while the tide is far enough out to change which fish bite, else null. */
export const tideState = (ms) => { const t = tideAt(ms); return t > 0.4 ? 'high' : t < -0.4 ? 'low' : null; };

/** The game hours the clock tower strikes, and the shortest real gap it allows between strikes. */
export const CHIME_HOURS = [9, 21];
export const CHIME_GAP_MS = 10 * 60000;

/** The clock tower's latest strike at or before `ms`: { at (ms), strikes }. */
export function lastChimeAt(ms) {
  for (let d = Math.floor((ms - EPOCH) / DAY_MS); ; d--) {
    for (let i = CHIME_HOURS.length - 1; i >= 0; i--) {
      const h = CHIME_HOURS[i], at = EPOCH + d * DAY_MS + (h * DAY_MS) / 24;
      if (at <= ms) return { at, strikes: h % 12 || 12 };
    }
  }
}

/** A game hour as a 12-hour clock stepped down to 15 minutes, e.g. 3:15 PM, so the shown time moves calmly. */
export function clockLabel(hour) {
  const h = Math.floor(hour), m = Math.floor((hour - h) * 4) * 15;
  return ((h + 11) % 12) + 1 + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}

/** A date as the phone shows it, e.g. Spring, day 3. */
export function dateLabel(ms) {
  const g = gameAt(ms);
  return g.season[0].toUpperCase() + g.season.slice(1) + ', day ' + ((g.dayOfYear % SEASON_DAYS) + 1);
}

const ODDS = {
  spring: { clear: 0.3, cloudy: 0.25, rain: 0.33, fog: 0.12 },
  summer: { clear: 0.55, cloudy: 0.2, rain: 0.1, fog: 0.15 },
  fall: { clear: 0.2, cloudy: 0.25, rain: 0.43, fog: 0.12 },
  winter: { clear: 0.1, cloudy: 0.28, rain: 0.37, snow: 0.15, fog: 0.1 },
};
const LABELS = { clear: 'Clear', cloudy: 'Overcast', fog: 'Fog', rain: 'Rain', snow: 'Snow' };
/** Timed events: a share of a season's segments of `kind` become one, with its own label and a temperature shift. */
const EVENTS = [
  { id: 'storm', kind: 'rain', p: 0.12, label: 'Thunderstorm', dt: -1 },
  { id: 'fogbank', kind: 'fog', p: 0.3, label: 'Fog bank', dt: -1 },
  { id: 'heat', kind: 'clear', season: 'summer', p: 0.15, label: 'Heat wave', dt: 8 },
  { id: 'cold', kind: 'clear', season: 'winter', p: 0.2, label: 'Cold snap', dt: -8 },
  { id: 'blizzard', kind: 'snow', p: 0.25, label: 'Snowstorm', dt: -3 },
];
const BASE_TEMP = { spring: 10, summer: 19, fall: 11, winter: 3 };
const BLOCK_MS = 40 * 60000, SEED = 0x5eed1234;

const hash = (a, b) => {
  let h = Math.imul(a ^ SEED, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

/**
 * The weather at `ms`: { kind (clear, cloudy, fog, rain, snow), label, event (an EVENTS id or null), temp (°C), start,
 * end (ms) }. Each 40-minute block splits into 1 to 3 segments, and a segment draws its kind from the season it starts
 * in, so a spell lasts from a few minutes up to 40.
 */
export function weatherAt(ms) {
  const b = Math.floor(ms / BLOCK_MS), n = 1 + Math.floor(hash(b, 1) * 3);
  const cuts = Array.from({ length: n + 1 }, (_, j) => (j === 0 ? 0 : j === n ? 1 : (j + (hash(b, 10 + j) - 0.5) * 0.6) / n));
  let j = 0;
  while (j < n - 1 && ms >= b * BLOCK_MS + cuts[j + 1] * BLOCK_MS) j++;
  const start = Math.round(b * BLOCK_MS + cuts[j] * BLOCK_MS), end = Math.round(b * BLOCK_MS + cuts[j + 1] * BLOCK_MS);
  const season = gameAt(start).season, id = b * 4 + j;
  let r = hash(id, 2), kind = 'cloudy';
  for (const [k, p] of Object.entries(ODDS[season])) if ((r -= p) < 0) { kind = k; break; }
  const ev = EVENTS.find((e, i) => e.kind === kind && (!e.season || e.season === season) && hash(id, 20 + i) < e.p);
  const g = gameAt(ms);
  const temp = Math.round(BASE_TEMP[season] - Math.cos(((g.hour - 15) / 24) * 2 * Math.PI) * 3 + (ev?.dt ?? 0) + (kind === 'clear' ? 1 : kind === 'rain' ? -1 : 0));
  return { kind, label: ev?.label ?? LABELS[kind], event: ev?.id ?? null, temp: kind === 'snow' ? Math.min(temp, 0) : temp, start, end };
}

/** Whether it rained at any point in [from, to] (ms), checked every 5 minutes. */
export function rainedBetween(from, to) {
  for (let t = from; t <= to + 300000; t += 300000) if (weatherAt(Math.min(t, to)).kind === 'rain') return true;
  return false;
}
