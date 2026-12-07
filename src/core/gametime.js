// The game's clock and weather, both pure functions of the server's clock (net/clock.js, the Worker's Date.now), so
// every client and the Worker agree with nothing stored: a day is 20 real minutes, a season is 8 days, a year is 4
// seasons, and the weather is a seeded schedule drawn from each season's odds, with rare sky events (core/skydata.js)
// on top. Pure, so the Worker imports it.
import { SKY } from './skydata.js';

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
 * The seeded weather at `ms` before rare sky events: { kind (clear, cloudy, fog, rain, snow), label, event (an EVENTS
 * id or null), temp (°C), start, end (ms) }. Each 40-minute block splits into 1 to 3 segments, and a segment draws its
 * kind from the season it starts in, so a spell lasts from a few minutes up to 40.
 */
export function baseWeatherAt(ms) {
  const b = Math.floor(ms / BLOCK_MS), n = 1 + Math.floor(hash(b, 1) * 3);
  const cuts = Array.from({ length: n + 1 }, (_, j) => (j === 0 ? 0 : j === n ? 1 : (j + (hash(b, 10 + j) - 0.5) * 0.6) / n));
  let j = 0;
  while (j < n - 1 && ms >= Math.round(b * BLOCK_MS + cuts[j + 1] * BLOCK_MS)) j++;
  const start = Math.round(b * BLOCK_MS + cuts[j] * BLOCK_MS), end = Math.round(b * BLOCK_MS + cuts[j + 1] * BLOCK_MS);
  const season = gameAt(start).season, id = b * 4 + j;
  let r = hash(id, 2), kind = 'cloudy';
  for (const [k, p] of Object.entries(ODDS[season])) if ((r -= p) < 0) { kind = k; break; }
  const ev = EVENTS.find((e, i) => e.kind === kind && (!e.season || e.season === season) && hash(id, 20 + i) < e.p);
  const g = gameAt(ms);
  const temp = Math.round(BASE_TEMP[season] - Math.cos(((g.hour - 15) / 24) * 2 * Math.PI) * 3 + (ev?.dt ?? 0) + (kind === 'clear' ? 1 : kind === 'rain' ? -1 : 0));
  return { kind, label: ev?.label ?? LABELS[kind], event: ev?.id ?? null, temp: kind === 'snow' ? Math.min(temp, 0) : temp, start, end };
}

/**
 * The weather at `ms`: baseWeatherAt with the rare sky events laid over it. A snowfall window is Snow throughout (event
 * 'snowfall'); any other window holds its own weather, putting in its `keeps` kind (Clear under meteors or aurora,
 * Overcast under glowing water) whenever the spell under it is not one of its `kinds`. A spell a window cuts into ends
 * or starts at the window's edge, so render/weathermix.js eases into and out of it like any other change.
 */
export function weatherAt(ms) {
  return overlay(ms, windows);
}

/** baseWeatherAt with the windows `find(from, to)` lists laid over it (weatherAt; snowWeatherAt with snowfall alone). */
function overlay(ms, find) {
  const w = baseWeatherAt(ms);
  let start = w.start, end = w.end, kind = w.kind, by = null;
  for (const s of find(w.start - SKY.forcedMax, w.end)) {
    if (s.end <= w.start || s.start >= w.end) continue;
    if (ms < s.start) {
      end = Math.min(end, s.start);
      continue;
    }
    if (ms >= s.end) {
      start = Math.max(start, s.end);
      continue;
    }
    start = Math.max(start, s.start);
    end = Math.min(end, s.end);
    const e = SKY.events[s.id];
    if (e.weather) [kind, by] = [e.weather, s.id];
    else if (by !== 'snowfall' && !e.kinds.includes(kind)) [kind, by] = [e.keeps, s.id];
  }
  if (by === 'snowfall') return { kind, label: SKY.events.snowfall.label, event: 'snowfall', temp: Math.min(w.temp - 3, -1), start, end };
  if (by) return { kind, label: LABELS[kind], event: null, temp: w.temp + (kind === 'clear' ? 1 : 0), start, end };
  return start === w.start && end === w.end ? w : { ...w, start, end };
}

/** The weather with only snowfall laid over it: what a night event's window opens on (rollOf), never reading its own kind. */
const snowWeatherAt = (ms) => overlay(ms, (from, to) => windows(from, to, 'snowfall'));

/** Whether it rained at any point in [from, to] (ms), checked every 5 minutes. */
export function rainedBetween(from, to) {
  for (let t = from; t <= to + 300000; t += 300000) if (weatherAt(Math.min(t, to)).kind === 'rain') return true;
  return false;
}

// Rare sky events (core/skydata.js SKY): meteor showers, aurora, bioluminescent water and snowfall, each kind rolled
// once per real day from the seed and the server clock, plus windows staff force (POST /api/admin/sky, forceSky).

const DEG = Math.PI / 180, LAT = 49.2605;

/** The sine of the sun's elevation at game `hour` on fractional game `day` of the year (render/sky.js sunDirection's y). */
export function sunHeight(hour, day) {
  const d = -23.44 * Math.cos(((2 * Math.PI) / 365) * (60 + (day / YEAR_DAYS) * 365 + 10)) * DEG, phi = LAT * DEG;
  return Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos((hour - 12) * 15 * DEG);
}

/** The sun's height at `ms` (sunHeight). */
export const sunHeightAt = (ms) => {
  const g = gameAt(ms);
  return sunHeight(g.hour, g.dayOfYear + g.hour / 24);
};

const KINDS = Object.keys(SKY.events), MINUTE_MS = 60000;
const rolls = new Map();
let forced = [];

const dark = (t) => sunHeightAt(t) < SKY.dark;

/** Whether event `e` may start at `t`: its season, its weather, and for a night event a sun below SKY.dark now and SKY.settle later. */
function opens(e, t) {
  if (e.seasons && !e.seasons.includes(gameAt(t).season)) return false;
  if (e.night && !(dark(t) && dark(t + SKY.settle))) return false;
  return e.kinds.includes(e.weather ? baseWeatherAt(t).kind : snowWeatherAt(t).kind);
}

/** Whether event `e`, running, shows at `ms`: a night event only in the dark, and none under another's weather (a snowfall over the aurora). */
function holds(e, ms) {
  if (e.night && !dark(ms)) return false;
  return e.weather ? true : e.kinds.includes(weatherAt(ms).kind);
}

/** When a window from `start` has shown `len` ms: then for a day event, after `len` ms of dark for a night event (at most SKY.forcedMax). */
function endOf(e, start, len) {
  if (!e.night) return start + len;
  let t = start;
  for (let seen = 0; seen < len && t < start + SKY.forcedMax; t += MINUTE_MS) if (dark(t)) seen += MINUTE_MS;
  return t;
}

/**
 * The window kind KINDS[i] rolled in real day `s`, or null: inside the day, so a kind never overlaps itself. A night
 * event's window runs until it has shown its length in the dark, so it spans the days between. Memoised.
 */
function rollOf(i, s) {
  const key = s * KINDS.length + i;
  if (rolls.has(key)) return rolls.get(key);
  const id = KINDS[i], e = SKY.events[id], salt = SKY.seed ^ (i * 977);
  let w = null;
  if (hash(s ^ salt, 1) < e.week / 7) {
    const len = Math.round(e.mins[0] + hash(s ^ salt, 3) * (e.mins[1] - e.mins[0])) * MINUTE_MS;
    const from = Math.ceil((s + hash(s ^ salt, 2)) * SKY.slot / SKY.step) * SKY.step;
    for (let t = from; t <= from + SKY.scan && !w; t += SKY.step) {
      if (!opens(e, t)) continue;
      const end = endOf(e, t, len);
      if (end <= (s + 1) * SKY.slot) w = { id, start: t, end };
    }
  }
  if (rolls.size > 256) rolls.clear();
  rolls.set(key, w);
  return w;
}

/** Every window (scheduled, then forced) that overlaps [from, to], of kind `only` when given. */
function windows(from, to, only = null) {
  const out = [];
  for (let s = Math.floor(from / SKY.slot); s <= Math.floor(to / SKY.slot); s++) {
    for (let i = 0; i < KINDS.length; i++) {
      if (only && KINDS[i] !== only) continue;
      const w = rollOf(i, s);
      if (w && w.end > from && w.start <= to) out.push(w);
    }
  }
  for (const w of forced) if ((!only || w.id === only) && w.end > from && w.start <= to) out.push(w);
  return out;
}

/**
 * The rare sky events whose window holds `ms`: [{ id (a SKY.events key), start, end (ms), live, forced? }]. `live` is
 * whether it shows now (holds); a forced window is always live.
 */
export function skyEventsAt(ms) {
  const out = [];
  for (const w of windows(ms, ms)) if (ms >= w.start && ms < w.end) out.push({ ...w, live: !!w.forced || holds(SKY.events[w.id], ms) });
  return out;
}

/** The ids of the rare sky events live at `ms`, as a Set (the fishing condition tags, activities/fishing/fishloot.js conditions). */
export function skyLive(ms) {
  const out = new Set();
  for (const w of skyEventsAt(ms)) if (w.live) out.add(w.id);
  return out;
}

/** The scheduled windows (never forced ones) that start in (from, to], earliest first: the room news (server/region.js). */
export function skyStarting(from, to) {
  return windows(from, to).filter((w) => !w.forced && w.start > from && w.start <= to).sort((a, b) => a.start - b.start);
}

/**
 * Sets the forced windows ([{ id, start, end }], from POST /api/session or a forced feed line, or server/sky.js on the
 * Worker), replacing them, or with `add` adding to them (a window with the same id and start replaces its old end).
 * Windows longer than SKY.forcedMax or of an unknown kind are dropped.
 */
export function forceSky(list, add = false) {
  const ok = (Array.isArray(list) ? list : []).filter((w) => w && SKY.events[w.id] && Number.isSafeInteger(w.start) && Number.isSafeInteger(w.end) && w.end > w.start && w.end - w.start <= SKY.forcedMax)
    .map((w) => ({ id: w.id, start: w.start, end: w.end, forced: 1 }));
  const all = add ? [...forced.filter((f) => !ok.some((w) => w.id === f.id && w.start === f.start)), ...ok] : ok;
  forced = all.sort((a, b) => a.start - b.start).slice(-8);
}

/** The forced windows in force now. */
export const forcedSky = () => forced;
