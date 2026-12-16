// Play samples per group (server/play.js, core/playsample.js): ADMIN_KEY=… node tools/play-report.mjs [--days 7] [--by tier|gpu|dev|loc|state|sha|crowd] [--json]
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('play-report: set ADMIN_KEY'); process.exit(1); }
const q = new URLSearchParams({ days: opt('days', '7'), by: opt('by', 'tier') });
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/play?' + q, { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('play-report: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 1)); process.exit(0); }
const v = (x) => (x == null ? '-' : String(x));
const pair = (p, w = 14) => (p.p50 == null ? '-' : p.p50 + '/' + p.p95).padStart(w);
console.log(r.all.n + ' samples, ' + r.all.minutes + ' minutes of play over ' + r.days + ' days, by ' + r.by + '; ft and gpu in ms, ft as p50/p95, cpu = work ÷ wall');
console.log('group'.padEnd(32) + 'n'.padStart(6) + 'min'.padStart(8) + 'ft'.padStart(12) + '>33%'.padStart(7) + '>50%'.padStart(7) + 'cpu%'.padStart(7) + 'tris'.padStart(18) + 'calls'.padStart(12) + 'gpu'.padStart(7) + 'scale'.padStart(10));
for (const g of [{ k: '(all)', ...r.all }, ...r.groups]) {
  console.log(String(g.k).slice(0, 31).padEnd(32) + v(g.n).padStart(6) + v(g.minutes).padStart(8) + pair(g.ft, 12) + v(g.over33).padStart(7) + v(g.over50).padStart(7) + v(g.cpu).padStart(7) + pair(g.tris, 18) + pair(g.calls, 12) + v(g.gpu50).padStart(7) + (g.scale?.p50 == null ? '-' : g.scale.p50 + '/' + g.scale.min).padStart(10));
}
