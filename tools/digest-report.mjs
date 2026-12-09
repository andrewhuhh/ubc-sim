// Daily digest report (server/digest.js, GET /api/admin/digest): per day players, returning players, new arrivals,
// players online (peak, its hour, median), visits with another player in sight, friendships and parties formed; arrivals
// and their loaded rate by source, device and identity answer; day-1/7/30 returns per sign-up day. Days run on UTC-8.
// ADMIN_KEY=<key> node tools/digest-report.mjs [--days 7] [--url https://ubcsim.ca] [--json]
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('digest-report: set ADMIN_KEY'); process.exit(1); }
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/digest?days=' + encodeURIComponent(opt('days', '7')), { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('digest-report: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }

const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
const row = (cells, w) => cells.map((c, i) => String(c ?? '-')[i ? 'padStart' : 'padEnd'](w[i])).join('');
console.log(`Digest ${r.first} to ${r.end} (${r.tz} days)\n`);
const dw = [12, 9, 7, 6, 6, 7, 7, 8, 7, 9, 9];
console.log(row(['day', 'players', 'back', 'new', 'peak', 'at', 'median', 'visits', 'saw', 'friends', 'parties'], dw));
for (const d of r.daily) console.log(row([d.day, d.players, d.returning, d.new, d.peak, d.peakHour == null ? '-' : d.peakHour + ':00', d.median, d.sessions, pct(d.social, d.sessions), d.friends, d.parties], dw));

const { suspected, ...arrivals } = r.arrivals;
if (suspected) console.log(`\n${suspected} suspected bots left out of arrivals`);
for (const [name, rows] of Object.entries(arrivals)) {
  console.log('\nArrivals by ' + name);
  const w = Math.min(40, Math.max(8, ...rows.map((x) => String(x.k).length))) + 2;
  for (const x of rows) console.log(row([String(x.k).slice(0, w - 2), x.n, pct(x.loaded, x.n) + ' loaded'], [w, 6, 12]));
}

console.log('\nReturns by sign-up day (over accounts old enough)');
const cw = [12, 6, 7, 7, 7];
console.log(row(['day', 'n', 'D1', 'D7', 'D30'], cw));
for (const c of r.cohorts) console.log(row([c.day, c.n, pct(c.d1, c.e1), pct(c.d7, c.e7), pct(c.d30, c.e30)], cw));

console.log('\nRooms by peak');
for (const x of r.rooms) console.log(row([x.room, x.peak + ' peak', x.sessions + ' visits', pct(x.social, x.sessions) + ' saw'], [28, 10, 12, 10]));
