// The tide, -1 (low) to 1 (high), on the same curve fishing reads for its lowTide and highTide tags (fishloot.js).
// Pure, so tools and the Worker can import it.
export const TIDE_HOURS = 12.42;

const vanFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: 'numeric', day: 'numeric' });

export function tideAt(hour, now = new Date()) {
  const p = Object.fromEntries(vanFmt.formatToParts(now).map((x) => [x.type, x.value]));
  return Math.cos((2 * Math.PI * (Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 3600000 + hour)) / TIDE_HOURS);
}
