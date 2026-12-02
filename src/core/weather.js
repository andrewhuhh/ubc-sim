// Vancouver's live weather from Open-Meteo: the reading the sky shows (render/sky.js) and the Worker uses for
// weather-dependent rolls and prices (server/weather.js), so both see the same kind. Pure, so the Worker imports it.
export const LAT = 49.2605;
export const LON = -123.2445;
export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + '&current=temperature_2m,weather_code&timezone=America%2FVancouver';

const WMO = {
  0: ['Clear', 'clear'], 1: ['Mainly clear', 'clear'], 2: ['Partly cloudy', 'clear'], 3: ['Overcast', 'cloudy'],
  45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'], 56: ['Freezing drizzle', 'rain'], 57: ['Freezing drizzle', 'rain'],
  61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
  71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
  80: ['Rain showers', 'rain'], 81: ['Rain showers', 'rain'], 82: ['Downpour', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'],
  95: ['Thunderstorm', 'rain'], 96: ['Thunderstorm', 'rain'], 99: ['Thunderstorm', 'rain'],
};

/** { label, kind, temp } from an Open-Meteo answer to WEATHER_URL. */
export function weatherOf(j) {
  const [label, kind] = WMO[j?.current?.weather_code] || ['Cloudy', 'cloudy'];
  return { label, kind, temp: j?.current?.temperature_2m ?? null };
}
