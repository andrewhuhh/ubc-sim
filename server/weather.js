import { WEATHER_URL, weatherOf } from '../src/core/weather.js';

const FRESH = 10 * 60000, STALE = 2 * 3600000;
let last = null;

/**
 * Vancouver's weather kind now (clear, cloudy, fog, rain, snow): the Open-Meteo reading the game's sky shows,
 * cached for 10 minutes per isolate. A failed fetch keeps the last reading for up to 2 hours, then gives null.
 */
export async function liveWeather(now = Date.now()) {
  if (last && now - last.at < FRESH) return last.kind;
  try {
    const res = await fetch(WEATHER_URL);
    if (res.ok) {
      last = { kind: weatherOf(await res.json()).kind, at: now };
      return last.kind;
    }
  } catch {}
  return last && now - last.at < STALE ? last.kind : null;
}
