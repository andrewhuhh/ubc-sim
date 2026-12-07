// Boot report: players' load times per boot stage, p50/p90 in seconds per group, with the loaded and loader-quit rates
// (server/boot.js, src/net/bootbeacon.js). est is the loader's first estimate over the time the load took.
// ADMIN_KEY=<key> node tools/boot-report.mjs [--days 7] [--by dev|tier|ret|cache|ect|cores|gpu|sw|sha] [--sha <sha>] [--url https://ubcsim.ca] [--json]
import { BOOT } from '../src/net/protocol.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('boot-report: set ADMIN_KEY'); process.exit(1); }
const q = new URLSearchParams({ days: opt('days', '7'), by: opt('by', 'dev') });
if (opt('sha')) q.set('sha', opt('sha'));
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/boot?' + q, { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('boot-report: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 1)); process.exit(0); }
const cell = (s) => (s.p50 == null ? '-' : s.p50 + '/' + s.p90).padStart(10);
const head = 'group'.padEnd(26) + 'n'.padStart(6) + 'loaded%'.padStart(8) + 'quitAt'.padStart(7) + 'load'.padStart(10) + BOOT.stages.map((s) => s.slice(0, 9).padStart(10)).join('') + 'est'.padStart(6);
console.log(r.all.n + ' loads over ' + r.days + ' days, by ' + r.by + '; seconds as p50/p90, loads hidden 1 s or more left out of the times');
console.log(head);
for (const g of [{ k: '(all)', ...r.all }, ...r.groups]) {
  console.log(String(g.k).slice(0, 25).padEnd(26) + String(g.n).padStart(6) + String(g.loadedRate ?? '-').padStart(8) + String(g.quitAfter.p50 ?? '-').padStart(7) + cell(g.load) + BOOT.stages.map((s) => cell(g.stages[s])).join('') + String(g.estimate.p50 ?? '-').padStart(6));
}
const quits = Object.entries(r.all.quitStages).sort((a, b) => b[1] - a[1]);
if (quits.length) console.log('quit in stage: ' + quits.map(([s, n]) => s + ' ' + n).join(', '));
