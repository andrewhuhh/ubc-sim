import { WEATHER_URL, weatherOf } from '../src/core/weather.js';

const FRESH = 10 * 60000, STALE = 2 * 3600000;
const URL = WEATHER_URL + '&hourly=weather_code&past_hours=7&forecast_hours=1&timeformat=unixtime';
let last = null;

/**
 * Vancouver's weather now, from the Open-Meteo reading the game's sky shows: { kind (clear, cloudy, fog, rain,
 * snow), rain (the start, in ms, of each rainy hour in the last 7) }. Cached for 10 minutes per isolate; a failed
 * fetch keeps the last reading for up to 2 hours, then gives null.
 */
export async function liveWeather(now = Date.now()) {
  if (last && Math.abs(now - last.at) < FRESH) return last.sky;
  try {
    const res = await fetch(URL);
    if (res.ok) {
      const j = await res.json(), h = j.hourly || {};
      const rain = (h.time || []).filter((t, i) => weatherOf({ current: { weather_code: h.weather_code?.[i] } }).kind === 'rain').map((t) => t * 1000);
      last = { sky: { kind: weatherOf(j).kind, rain }, at: now };
      return last.sky;
    }
  } catch {}
  return last && Math.abs(now - last.at) < STALE ? last.sky : null;
}
