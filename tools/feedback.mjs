// Feedback triage (server/feedback.js): list player feedback, mark items, and see how many players hit each issue.
// Needs the Worker's ADMIN_KEY secret in the environment.
//   ADMIN_KEY=... node tools/feedback.mjs [--url https://ubcsim.ca] list [--status new|open|all|<status>] [--kind bug] [--days 7]
//   ADMIN_KEY=... node tools/feedback.mjs mark <id>[,<id>...] [--status <status>] [--issue AGA-1] [--fixed-in "#720 abc1234"] [--note "..."]
//   ADMIN_KEY=... node tools/feedback.mjs fix <issue> [--fixed-in "#720"] [--status fixed|wontfix]   every open item on the issue
//   ADMIN_KEY=... node tools/feedback.mjs issues [--status open] [--days 30]   items per issue, most players first
//   ADMIN_KEY=... node tools/feedback.mjs show <issue> [--days 365]
// Statuses: new, triaged, fixed, wontfix, duplicate, spam. Linking an item to an issue another item holds makes it a duplicate.
const USAGE = `usage: ADMIN_KEY=... node tools/feedback.mjs [--url <origin>] <command>
  list [--status new|open|all|<status>] [--kind bug] [--days 7]
  mark <id>[,<id>...] [--status s] [--issue AGA-1] [--fixed-in "#720 abc1234"] [--note "..."]
  fix <issue> [--fixed-in "#720"] [--status fixed|wontfix]   every open item on the issue
  issues [--status open] [--days 30]
  show <issue> [--days 365]`;
const args = process.argv.slice(2);
const opt = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const base = (opt('--url') || 'https://ubcsim.ca').replace(/\/+$/, '');
const flags = { status: opt('--status'), kind: opt('--kind'), days: opt('--days'), issue: opt('--issue'), fixed_in: opt('--fixed-in'), note: opt('--note') };
const [cmd, arg] = args;
const key = process.env.ADMIN_KEY;
if (!key || !['list', 'mark', 'fix', 'issues', 'show'].includes(cmd) || (['mark', 'fix', 'show'].includes(cmd) && !arg)) {
  console.error(key ? USAGE : 'Set ADMIN_KEY first.\n' + USAGE);
  process.exit(2);
}
const call = async (path, body) => {
  const res = await fetch(base + '/api/admin/feedback' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!res.ok) {
    console.error(res.status + ' ' + (await res.text()));
    process.exit(1);
  }
  return res.json();
};
const query = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined)).toString();
const when = (t) => (t == null ? '-' : new Date(t).toISOString().slice(0, 16).replace('T', ' '));
const item = (i) => [String(i.id).padStart(5), when(i.at), i.kind.padEnd(5), i.status.padEnd(9), (i.issue || '-').padEnd(9), i.fixed_in || '-', (i.name || '?') + (i.code ? ' (' + i.code + ')' : ''),
  JSON.stringify(i.text.length > 90 ? i.text.slice(0, 90) + '…' : i.text), i.note ? 'note: ' + i.note : ''].join('  ');
const set = Object.fromEntries(['status', 'issue', 'fixed_in', 'note'].map((k) => [k, flags[k]]).filter(([, v]) => v !== undefined));

if (cmd === 'list' || cmd === 'show') {
  const { items } = await call(query({ status: flags.status ?? (cmd === 'list' ? 'new' : 'all'), kind: flags.kind, days: flags.days ?? (cmd === 'show' ? 365 : 7), issue: cmd === 'show' ? arg : undefined, limit: 500 }));
  if (!items.length) console.log('Nothing matches.');
  for (const i of items) console.log(item(i));
} else if (cmd === 'mark') {
  const { items } = await call('', { items: arg.split(',').map((id) => ({ id: Number(id), ...set })) });
  for (const i of items) console.log(item(i));
} else if (cmd === 'fix') {
  const { updated, items } = await call('', { issue: arg, set: { status: flags.status ?? 'fixed', ...(flags.fixed_in ? { fixed_in: flags.fixed_in } : {}), ...(flags.note ? { note: flags.note } : {}) } });
  console.log(updated + ' marked');
  for (const i of items) console.log(item(i));
} else {
  const { groups } = await call(query({ group: 'issue', status: flags.status ?? 'all', days: flags.days ?? 30, limit: 500 }));
  if (!groups.length) console.log('No items are linked to an issue.');
  for (const g of groups) console.log([g.issue.padEnd(9), g.players + ' players', g.n + ' items', g.open + ' open', g.fixed + ' fixed', 'last ' + when(g.last), 'ids ' + g.ids.join(',')].join('  '));
}
