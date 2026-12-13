// Fishing grade telemetry report (server/fishstats.js, GET /api/admin/fishstats): per tier (or rod or species) the lands,
// the lost rate, the grade rates over won lands, the quartiles (p25/p50/p75) of the hook, fight and reel parts and the
// score, which part held back the lands under Great, the inputs (hook s, bite window s, fight share, snaps, slack,
// reel over par), and per player-day the Great rate and the longest Great run. Players are never named.
// ADMIN_KEY=<key> node tools/fishstats.mjs [--days 7] [--by tier|rod|fish|zone|sea|shiny] [--tier n] [--url https://ubcsim.ca] [--json]
import { TIERS } from '../src/activities/fishing/fishloot.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('fishstats: set ADMIN_KEY'); process.exit(1); }
const q = new URLSearchParams({ days: opt('days', '7'), by: opt('by', 'tier'), ...(opt('tier') != null ? { tier: opt('tier') } : {}) });
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/fishstats?' + q, { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('fishstats: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }

const row = (cells, w) => cells.map((c, i) => String(c ?? '-')[i ? 'padStart' : 'padEnd'](w[i])).join(' ');
const pc = (v) => (v == null ? '-' : v + '%');
const q3 = (s, d = 2) => (s?.n ? [s.p25, s.p50, s.p75].map((v) => v.toFixed(d)).join('/') : '-');
const name = (k) => (r.by === 'tier' ? TIERS[k] ?? k : k);
const groups = [...r.groups, { k: 'all', ...r.all }];
console.log(`Fishing lands over ${r.days} days by ${r.by} (quartiles p25/p50/p75)\n`);
const gw = [10, 6, 6, 6, 6, 6, 14, 14, 14, 14];
console.log(row(['', 'lands', 'lost', 'Nice+', 'Great+', 'Exc', 'hook part', 'fight part', 'reel part', 'score'], gw));
for (const g of groups) console.log(row([name(g.k), g.n, pc(g.lostRate), pc(g.niceRate), pc(g.greatRate), pc(g.excellentRate), q3(g.parts.h), q3(g.parts.f), q3(g.parts.r), q3(g.parts.s)], gw));
console.log('\nInputs on won lands');
const iw = [10, 14, 14, 14, 6, 6, 14, 11];
console.log(row(['', 'hook s', 'bite window s', 'fight share', 'snaps', 'slack', 'reel / par', 'held h/f/r'], iw));
for (const g of groups) {
  const i = g.inputs;
  console.log(row([name(g.k), q3(i.hook), q3(i.win), q3(i.fight), i.snaps.p50, i.slack.p50, q3(i.reelPar), `${g.held.h}/${g.held.f}/${g.held.r}`], iw));
}
console.log('\nPer player-day');
const runs = Object.keys(r.all.players.runs);
const pw = [10, 6, 8, 13, ...runs.map(() => 8)];
console.log(row(['', 'days', `>=5 won`, 'Great rate %', ...runs.map((k) => 'run ' + k)], pw));
for (const g of groups) console.log(row([name(g.k), g.players.days, g.players.steady, q3(g.players.greatRate, 0), ...runs.map((k) => g.players.runs[k])], pw));
