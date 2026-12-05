// Moderation (server/bans.js): find a player, ban or unban them, list bans and triage chat reports. Needs the Worker's
// ADMIN_KEY secret in the environment. A ban posts a system line to every room unless --quiet; the reason is shown
// only to the banned player.
//   ADMIN_KEY=... node tools/mod-admin.mjs [--url https://ubcsim.ca] find <name | friend code>
//   ADMIN_KEY=... node tools/mod-admin.mjs ban <code> [--for 7d] [--reason "..."] [--quiet]
//   ADMIN_KEY=... node tools/mod-admin.mjs unban <code>
//   ADMIN_KEY=... node tools/mod-admin.mjs list
//   ADMIN_KEY=... node tools/mod-admin.mjs reports [--days 7]
//   ADMIN_KEY=... node tools/mod-admin.mjs auto [--open]        automatic actions (server/autoban.js); --open: reviews awaiting a decision
//   ADMIN_KEY=... node tools/mod-admin.mjs reverse <action id>  lifts an automatic mute or ban and clears the offences behind it
//   ADMIN_KEY=... node tools/mod-admin.mjs confirm <action id>  makes a review a permanent ban
// <code> is a friend code, or an account id (from find) for a player who has none.
const args = process.argv.slice(2);
const opt = (name, flag = false) => {
  const at = args.indexOf(name);
  if (at < 0) return null;
  return flag ? args.splice(at, 1) && true : args.splice(at, 2)[1];
};
const base = (opt('--url') || 'https://ubcsim.ca').replace(/\/+$/, '');
const span = opt('--for'), reason = opt('--reason'), days = opt('--days'), quiet = opt('--quiet', true), open = opt('--open', true);
const [cmd, ...rest] = args;
const arg = rest.join(' ');
const key = process.env.ADMIN_KEY;
const UNITS = { m: 60e3, h: 3600e3, d: 86400e3, w: 7 * 86400e3 };
const ms = span ? (/^(\d+)([mhdw])$/.exec(span) || []).slice(1) : null;
if (!key || !['find', 'ban', 'unban', 'list', 'reports', 'auto', 'reverse', 'confirm'].includes(cmd) || (['find', 'ban', 'unban', 'reverse', 'confirm'].includes(cmd) && !arg) || (span && !ms.length)) {
  console.error('usage: ADMIN_KEY=... node tools/mod-admin.mjs [--url <origin>] find <name|code> | ban <code> [--for 7d] [--reason "..."] [--quiet] | unban <code> | list | reports [--days 7] | auto [--open] | reverse <id> | confirm <id>');
  process.exit(2);
}
const call = async (path, init = {}) => {
  const res = await fetch(base + '/api/admin/' + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...init.headers } });
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()));
  return res.json();
};
const when = (t) => (t == null ? '-' : new Date(t).toISOString().slice(0, 16).replace('T', ' '));
const who = (code) => (/^[0-9A-Z]{4,12}$/i.test(code) ? { code: code.toUpperCase() } : { id: code });
const until = (t) => (t == null ? 'permanent' : 'until ' + when(t));

if (cmd === 'find') {
  const { players } = await call('players?q=' + encodeURIComponent(arg));
  if (!players.length) console.log('No players match.');
  for (const p of players) {
    console.log([p.code || p.id, JSON.stringify(p.name || ''), p.signed_in ? 'signed in' : 'guest', 'joined ' + when(p.created_at), 'seen ' + when(p.seen), 'saved ' + when(p.saved), p.reports + ' reports', p.dms + ' DMs/7d', p.banned ? 'BANNED ' + until(p.ban_until) : ''].join('  '));
  }
} else if (cmd === 'ban') {
  const { ban } = await call('bans', { method: 'POST', body: JSON.stringify({ action: 'ban', ...who(arg), ms: ms ? Number(ms[0]) * UNITS[ms[1]] : null, reason: reason || '', quiet }) });
  console.log('Banned ' + (ban.name || '?') + ' ' + (ban.code || ban.account) + ' ' + until(ban.until) + (ban.announced ? ', announced' : ', quietly'));
} else if (cmd === 'unban') {
  const { lifted } = await call('bans', { method: 'POST', body: JSON.stringify({ action: 'unban', ...who(arg) }) });
  console.log(lifted ? 'Unbanned ' + arg : 'No active ban on ' + arg);
} else if (cmd === 'list') {
  const { bans } = await call('bans');
  if (!bans.length) console.log('No bans.');
  for (const b of bans) console.log([b.active ? 'ACTIVE' : b.lifted_at ? 'lifted ' + when(b.lifted_at) : 'expired', b.code || b.account_id, JSON.stringify(b.name || ''), 'issued ' + when(b.issued_at), until(b.expires_at), b.reason ? 'reason: ' + b.reason : ''].join('  '));
} else if (cmd === 'auto') {
  const { actions } = await call('autoban' + (open ? '?open=1' : ''));
  if (!actions.length) console.log(open ? 'No reviews waiting.' : 'No automatic actions.');
  for (const a of actions) {
    const state = a.reversed_at ? 'reversed ' + when(a.reversed_at) : a.confirmed_at ? 'confirmed ' + when(a.confirmed_at) : a.action === 'review' ? 'AWAITING REVIEW' : '';
    console.log(['#' + a.id, when(a.at), a.action + (a.ms ? ' ' + Math.round(a.ms / 60e3) + ' min' : ''), a.code || a.account_id, JSON.stringify(a.name || ''), 'score ' + a.score, state].join('  '));
  }
} else if (cmd === 'reverse' || cmd === 'confirm') {
  const out = await call('autoban', { method: 'POST', body: JSON.stringify({ action: cmd, id: Number(arg) }) });
  console.log(cmd === 'reverse' ? 'Reversed #' + out.reversed + ' and cleared its offences' : 'Confirmed #' + out.confirmed + ': permanent ban');
} else {
  const { reports } = await call('reports' + (days ? '?days=' + Number(days) : ''));
  if (!reports.length) console.log('No chat reports.');
  for (const r of reports) {
    console.log('#' + r.id + '  ' + when(r.at) + '  ' + (r.about.name || '?') + ' ' + (r.about.code || '') + '  reported by ' + (r.by.name || '?') + ' ' + (r.by.code || ''));
    for (const l of r.lines) console.log('    say: ' + l);
    for (const d of r.dms) console.log('    dm ' + d.from + ': ' + d.body);
  }
}
