// Inbound and first-day funnel report (server/funnel.js, GET /api/admin/funnel): cohorts by source, by sign-up day and by
// device, the milestone drop-off curve, first-session quit points and day-1/7/30 returns. Suspected bots are left out
// unless --bots all (or shown alone with --bots only); an in-app arrival that reopened in the browser counts once.
// ADMIN_KEY=<key> node tools/funnel-report.mjs [--days 14] [--by source|onboard|link|utm|ref|dev|device|os|devos|day|social|who|quest] [--bots exclude|only|all] [--url https://ubcsim.ca] [--json]
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const key = process.env.ADMIN_KEY;
if (!key) { console.error('funnel-report: set ADMIN_KEY'); process.exit(1); }
const q = new URLSearchParams({ days: opt('days', '14'), by: opt('by', 'source'), bots: opt('bots', 'exclude') });
const res = await fetch(opt('url', 'https://ubcsim.ca') + '/api/admin/funnel?' + q, { headers: { Authorization: 'Bearer ' + key } });
if (!res.ok) { console.error('funnel-report: ' + res.status + ' ' + (await res.text()).slice(0, 200)); process.exit(1); }
const r = await res.json();
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }

const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
const t = r.totals;
console.log(`${t.n} new accounts in ${r.days} days from ${t.devices} devices (${t.nodevice} without a device id); ${t.relinked} tied to an earlier account on the same device`);
if (r.suspected) console.log(`Suspected bots: ${r.suspected.n} (${r.suspected.cold} cold, ${r.suspected.driver} automated), ${{ exclude: 'left out', only: 'shown alone', all: 'included' }[r.bots]}`);
if (r.handoff) console.log(`In-app gate: ${r.handoff.reopened} reopened in the browser (${r.handoff.continued} as a new account), ${r.handoff.left} left`);

function table(title, rows) {
  console.log('\n' + title);
  const w = Math.min(44, Math.max(8, ...rows.map((x) => String(x.k).length)));
  const cols = [['n', (x) => x.n], ['relink', (x) => x.relinked], ['loaded', (x) => pct(x.loaded, x.n)], ['play', (x) => pct(x.play, x.n)], ['move', (x) => pct(x.move, x.n)],
    ['act', (x) => pct(x.act, x.n)], ['chat', (x) => pct(x.chat, x.n)], ['5m', (x) => pct(x.m5, x.n)], ['15m', (x) => pct(x.m15, x.n)], ['30m', (x) => pct(x.m30, x.n)],
    ['friend', (x) => pct(x.friend, x.n)], ['party', (x) => pct(x.party, x.n)], ['voice', (x) => pct(x.voice, x.n)], ['host', (x) => x.host ?? '-'], ['guest', (x) => x.guest ?? '-'],
    ['quick', (x) => x.quick ?? '-'], ['custom', (x) => x.custom ?? '-'], ['invite', (x) => x.invite ?? '-'], ['room', (x) => x.room ?? '-'], ['invited', (x) => x.invited ?? '-'], ['min0', (x) => x.min0 ?? '-'], ['pD1', (x) => pct(x.pd1, x.e1)], ['pD1+', (x) => pct(x.pback, x.e1)], ['pD7', (x) => pct(x.pd7, x.e7)], ['D1', (x) => pct(x.d1, x.e1)], ['D1+', (x) => pct(x.back, x.e1)], ['D7', (x) => pct(x.d7, x.e7)], ['D30', (x) => pct(x.d30, x.e30)]];
  console.log(''.padEnd(w) + cols.map(([h]) => h.padStart(7)).join(''));
  for (const x of rows) console.log(String(x.k ?? '(none)').slice(0, w).padEnd(w) + cols.map(([, f]) => String(f(x)).padStart(7)).join(''));
}
table('Cohorts by ' + r.by, r.cohorts);
table('By sign-up day (UTC)', r.byDay);
table('By device and tier', r.byDev);

console.log('\nMilestones (share of new accounts, how many in the first page session, median minutes after sign-up)');
for (const m of r.curve) {
  const bar = '#'.repeat(Math.round((40 * m.n) / (t.n || 1)));
  console.log(m.key.padEnd(18) + String(m.n).padStart(6) + pct(m.n, t.n).padStart(6) + String(m.first).padStart(7) + String(m.medianMin ?? '-').padStart(8) + 'm  ' + bar);
}
console.log('\nFirst-session quit points');
for (const x of r.quits) console.log(String(x.quit).padEnd(14) + String(x.n).padStart(6) + pct(x.n, t.n).padStart(6));
if (r.fails?.length) {
  console.log('\nLoad failures (kind, browser, detail)');
  for (const x of r.fails) console.log(String(x.quit).padEnd(9) + String(x.k).padEnd(11) + String(x.n).padStart(5) + '  ' + (x.fail || ''));
}
console.log('\nD1/D7/D30: returned on that exact day after sign-up, over accounts old enough. D1+: returned any day from day 1.');
console.log('min0: mean minutes in play on the sign-up day (UTC-8), from the server. pD1/pD1+/pD7: in play, not just a page load, on calendar day 1, any later day, day 7.');
console.log('friend, party, voice, host, guest: first times the server saw itself (up to 30 days after sign-up). quick, custom: the onboarding path the client reported. invite, room: arrivals on that link; invited: those whose inviter the server knows' + (t.inviters != null ? ' (' + t.inviters + ' distinct inviters)' : '') + '.');
if (r.by === 'quest') console.log('quest: accounts that reached m15, split by a Courier job taken in their first 24 h (day 0), so D1 and D7 never overlap the questing window.');
