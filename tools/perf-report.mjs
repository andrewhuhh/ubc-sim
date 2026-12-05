// Long-frame report: what players' frames of 200 ms or more were spent on (server/perf.js, src/core/longframes.js).
// ADMIN_KEY=<key> node tools/perf-report.mjs [--days 7] [--by cause|state|sha|tier|lap|gl|gpu] [--sha <sha>] [--url https://ubcsim.ca]
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('perf-report: set ADMIN_KEY'); process.exit(1); }
const q = new URLSearchParams({ days: opt('days', '7'), by: opt('by', 'cause') });
if (opt('sha')) q.set('sha', opt('sha'));
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/perf?' + q, { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('perf-report: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
console.log(r.frames + ' long frames over ' + r.days + ' days from ' + r.builds + ' build(s), by ' + r.by);
const w = Math.min(70, Math.max(10, ...r.rows.map((x) => String(x.k).length)));
console.log('n'.padStart(6) + '  ' + 'total s'.padStart(8) + '  ' + 'mean'.padStart(6) + '  ' + 'worst'.padStart(6) + '  ' + '≥1s'.padStart(4) + '  ' + r.by);
for (const x of r.rows) console.log(String(x.n).padStart(6) + '  ' + (x.total / 1000).toFixed(1).padStart(8) + '  ' + String(x.mean).padStart(6) + '  ' + String(x.worst).padStart(6) + '  ' + String(x.over1s).padStart(4) + '  ' + String(x.k || '(none)').slice(0, w));
