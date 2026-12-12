// Moderation (server/bans.js): find a player, ban, mute or lift, list bans and triage chat reports. Needs the
// Worker's ADMIN_KEY secret in the environment. <who> is a friend code, an account id or a display name (exact,
// any case; with several matches it lists them so you can pick a code). A ban posts a system line to every room
// unless --quiet; a timeout is a quiet ban for a time; a mute (chat, DMs and voice) tells only the player. Bans and
// timeouts also lock the player's device. Reasons are shown only to that player.
//   ADMIN_KEY=... node tools/mod-admin.mjs [--url https://ubcsim.ca] find <name | code>
//   ADMIN_KEY=... node tools/mod-admin.mjs ban <who> [--for 7d] [--reason "..."] [--quiet]
//   ADMIN_KEY=... node tools/mod-admin.mjs timeout <who> [--for 1h] [--reason "..."]
//   ADMIN_KEY=... node tools/mod-admin.mjs mute <who> [--for 1h] [--reason "..."]
//   ADMIN_KEY=... node tools/mod-admin.mjs unban <who> | unmute <who>
//   ADMIN_KEY=... node tools/mod-admin.mjs kick <who> [--quiet]     re-run a ban's kick and announcement
//   ADMIN_KEY=... node tools/mod-admin.mjs list
//   ADMIN_KEY=... node tools/mod-admin.mjs reports [--days 7]
//   ADMIN_KEY=... node tools/mod-admin.mjs auto [--open]        automatic actions (server/autoban.js); --open: reviews awaiting a decision
//   ADMIN_KEY=... node tools/mod-admin.mjs reverse <action id>  lifts an automatic mute or ban and clears the offences behind it
//   ADMIN_KEY=... node tools/mod-admin.mjs confirm <action id>  makes a review a permanent ban
//   ADMIN_KEY=... node tools/mod-admin.mjs offences [--days 7]   filter evasion: disguised names and chat, retried names
//   ADMIN_KEY=... node tools/mod-admin.mjs chat <who> [--hours 24]   their room, Global and party lines from the chat log (originals of replaced lines)
//   ADMIN_KEY=... node tools/mod-admin.mjs role <who> <helper|mod|admin|none>   promote or demote staff (STAFF in src/net/protocol.js)
//   ADMIN_KEY=... node tools/mod-admin.mjs contrib <who|email> <on|off>   give or take the Contributor badge (recognition only, no staff powers)
// Durations: 30m, 12h, 7d, 2w. A ban without --for is permanent; a timeout or mute without --for lasts 1h.
const USAGE = `usage: ADMIN_KEY=... node tools/mod-admin.mjs [--url <origin>] <command>
  find <name|code>                              who is it (recent first)
  ban <who> [--for 7d] [--reason "..."] [--quiet]   permanent without --for
  timeout <who> [--for 1h] [--reason "..."]         quiet ban, 1h without --for
  mute <who> [--for 1h] [--reason "..."]            1h without --for
  unban <who> | unmute <who>
  kick <who> [--quiet]                          re-run a ban's kick and announcement
  list                                          bans and mutes
  reports [--days 7]                            chat reports with their lines
  auto [--open]                                 automatic actions (autoban); --open: reviews waiting
  reverse <action id>                           undo an automatic mute or ban, clear its offences
  confirm <action id>                           make a review a permanent ban
  offences [--days 7]                           filter evasion: disguised names and chat, retried names
  chat <who> [--hours 24]                       their logged room, Global and party lines
  role <who> <helper|mod|admin|none>            promote or demote staff
  contrib <who|email> <on|off>                  give or take the Contributor badge
<who> is a friend code, an account id or an exact display name.`;
process.on('uncaughtException', (err) => {
  console.error(/not_banned/.test(err.message) ? 'That player is not banned.' : /not_found/.test(err.message) ? 'No such player.' : err.message);
  process.exit(1);
});
const args = process.argv.slice(2);
const opt = (name, flag = false) => {
  const at = args.indexOf(name);
  if (at < 0) return null;
  return flag ? args.splice(at, 1) && true : args.splice(at, 2)[1];
};
const base = (opt('--url') || 'https://ubcsim.ca').replace(/\/+$/, '');
const span = opt('--for'), reason = opt('--reason'), days = opt('--days'), hours = opt('--hours'), quiet = opt('--quiet', true), open = opt('--open', true);
const [cmd, ...rest] = args;
const role = cmd === 'role' || cmd === 'contrib' ? rest.pop() : null;
const arg = rest.join(' ').trim();
const key = process.env.ADMIN_KEY;
const UNITS = { m: 60e3, h: 3600e3, d: 86400e3, w: 7 * 86400e3 };
const dur = span ? /^(\d+)([mhdw])$/.exec(span) : null;
const NEEDS = ['find', 'ban', 'timeout', 'mute', 'unban', 'unmute', 'kick', 'reverse', 'confirm', 'role', 'contrib', 'chat'];
if (!key || ![...NEEDS, 'list', 'reports', 'auto', 'offences'].includes(cmd) || (NEEDS.includes(cmd) && !arg) || (span && !dur)) {
  console.error(key ? USAGE : 'Set ADMIN_KEY first.\n' + USAGE);
  process.exit(2);
}
const ms = dur ? Number(dur[1]) * UNITS[dur[2]] : cmd === 'mute' || cmd === 'timeout' ? UNITS.h : null;
const call = async (path, init = {}) => {
  const res = await fetch(base + '/api/admin/' + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...init.headers } });
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()));
  return res.json();
};
const when = (t) => (t == null ? '-' : new Date(t).toISOString().slice(0, 16).replace('T', ' '));
const until = (t) => (t == null || t === -1 ? 'permanent' : 'until ' + when(t));
const said = (l) => [when(l.at), l.room, l.verdict, JSON.stringify(l.text), l.sent != null ? 'shown as ' + JSON.stringify(l.sent) : ''].join('  ').trim();
const line = (p) => [p.code || p.id, JSON.stringify(p.name || ''), p.signed_in ? 'signed in' : 'guest', 'joined ' + when(p.created_at), 'seen ' + when(p.seen),
  p.reports + ' reports', p.dms + ' DMs/7d', p.banned ? 'BANNED ' + until(p.ban_until) : '', p.muted ? 'MUTED ' + until(p.mute_until) : ''].join('  ');

/** A friend code or account id as is; a name resolved to the one account that has it. */
async function who(q) {
  if (/^[0-9A-Z]{7}$/.test(q.toUpperCase()) && !q.includes(' ')) {
    const { players } = await call('players?q=' + encodeURIComponent(q));
    const hit = players.find((p) => p.code === q.toUpperCase());
    if (hit) return { code: hit.code, label: hit.name };
  }
  if (/^[0-9a-f-]{36}$/.test(q)) return { id: q, label: q };
  const { players } = await call('players?q=' + encodeURIComponent(q));
  const exact = players.filter((p) => (p.name || '').toLowerCase() === q.toLowerCase());
  const pick = exact.length === 1 ? exact[0] : players.length === 1 ? players[0] : null;
  if (pick) return pick.code ? { code: pick.code, label: pick.name } : { id: pick.id, label: pick.name };
  console.error(players.length ? 'Several players match "' + q + '". Run again with a code:' : 'No player matches "' + q + '".');
  for (const p of exact.length ? exact : players) console.error('  ' + line(p));
  process.exit(1);
}

if (cmd === 'find') {
  const { players } = await call('players?q=' + encodeURIComponent(arg));
  if (!players.length) console.log('No players match.');
  for (const p of players) console.log(line(p));
} else if (cmd === 'list') {
  const { bans } = await call('bans');
  if (!bans.length) console.log('No bans or mutes.');
  for (const b of bans) console.log([(b.kind || 'ban').toUpperCase(), b.active ? 'active' : b.lifted_at ? 'lifted ' + when(b.lifted_at) : 'expired', b.code || b.account_id, JSON.stringify(b.name || ''), 'issued ' + when(b.issued_at), until(b.expires_at), b.reason ? 'reason: ' + b.reason : ''].join('  '));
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
} else if (cmd === 'reports') {
  const { reports } = await call('reports' + (days ? '?days=' + Number(days) : ''));
  if (!reports.length) console.log('No chat reports.');
  for (const r of reports) {
    console.log('#' + r.id + '  ' + when(r.at) + '  ' + (r.about.name || '?') + ' ' + (r.about.code || '') + '  reported by ' + (r.by.name || '?') + ' ' + (r.by.code || ''));
    if (r.log?.length) for (const l of r.log) console.log('    ' + said(l));
    else for (const l of r.lines) console.log('    say: ' + l);
    for (const d of r.dms) console.log('    dm ' + d.from + ': ' + d.body);
  }
} else if (cmd === 'offences') {
  const { offences } = await call('offences' + (days ? '?days=' + Number(days) : ''));
  if (!offences.length) console.log('No offences.');
  for (const o of offences) {
    const nameKind = o.kind !== 'chat_evasion';
    console.log(['#' + o.id, when(o.at), o.kind, o.why, o.rule, o.where, (o.name || '?') + ' ' + (o.code || o.account), (nameKind ? 'attempted ' : '') + JSON.stringify(o.text), nameKind && o.assigned ? 'assigned ' + JSON.stringify(o.assigned) : '', o.n > 1 ? 'x' + o.n : ''].filter(Boolean).join('  '));
    if (o.names) console.log('    tried: ' + o.names.map((n) => JSON.stringify(n)).join(', '));
  }
} else if (cmd === 'chat') {
  const { code, id } = await who(arg);
  const out = await call('chat?' + new URLSearchParams({ ...(code ? { code } : { id }), ...(hours ? { hours: String(Number(hours)) } : {}) }));
  console.log((out.player.name || '?') + ' ' + (out.player.code || '') + ', last ' + out.hours + 'h: ' + out.lines.length + ' lines');
  for (const l of out.lines.reverse()) console.log('  ' + said(l));
} else if (cmd === 'contrib') {
  if (!['on', 'off'].includes(role)) {
    console.error(USAGE);
    process.exit(2);
  }
  const target = arg.includes('@') ? { email: arg } : await who(arg);
  delete target.label;
  const out = await call('contributor', { method: 'POST', body: JSON.stringify({ ...target, on: role === 'on' }) });
  console.log((out.name || '?') + ' ' + (out.code || '') + (out.contributor ? ' now has the Contributor badge' : ' no longer has the Contributor badge'));
} else {
  const { label, ...target } = await who(arg);
  const post = (body) => call('bans', { method: 'POST', body: JSON.stringify({ action: cmd, ...target, ...body }) });
  const name = (label || '?') + ' ' + (target.code || target.id);
  if (cmd === 'role') {
    if (!['helper', 'mod', 'admin', 'none'].includes(role)) {
      console.error(USAGE);
      process.exit(2);
    }
    const out = await call('role', { method: 'POST', body: JSON.stringify({ ...target, role: role === 'none' ? null : role }) });
    console.log(name + ' is now ' + (out.role || 'a player'));
  } else if (cmd === 'ban') {
    const { ban } = await post({ ms, reason: reason || '', quiet });
    console.log('Banned ' + name + ' ' + until(ban.until) + (ban.announced ? ', announced' : ', quietly'));
    if (ban.kicked === false) console.log('Some game servers were still restarting after a deploy; the kick and announcement retry on their own every minute.');
  } else if (cmd === 'timeout') {
    const { ban } = await post({ ms, reason: reason || '' });
    console.log('Timed out ' + name + ' ' + until(ban.until));
    if (ban.kicked === false) console.log('Some game servers were still restarting after a deploy; the kick retries on its own every minute.');
  } else if (cmd === 'mute') {
    const { mute } = await post({ ms, reason: reason || '' });
    console.log('Muted ' + name + ' ' + until(mute.until));
  } else if (cmd === 'kick') {
    const { kicked } = await post({ quiet });
    console.log(kicked ? 'Kicked ' + name : 'Some game servers are still restarting; try again in a few minutes.');
  } else {
    const { lifted } = await post({});
    console.log(lifted ? (cmd === 'unban' ? 'Unbanned ' : 'Unmuted ') + name : 'No active ' + cmd.slice(2) + ' on ' + name);
  }
}
