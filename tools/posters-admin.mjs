// Reviews reported posters (server/posters.js): lists the hidden and reported ones, saves one's image to look at,
// and removes or restores one. Needs the Worker's ADMIN_KEY secret in the environment.
//   ADMIN_KEY=... node tools/posters-admin.mjs [--url https://ubcsim.ca] list
//   ADMIN_KEY=... node tools/posters-admin.mjs show <id> [file.webp]
//   ADMIN_KEY=... node tools/posters-admin.mjs remove <id>
//   ADMIN_KEY=... node tools/posters-admin.mjs restore <id>
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const at = args.indexOf('--url');
const base = (at >= 0 ? args.splice(at, 2)[1] : 'https://ubcsim.ca').replace(/\/+$/, '');
const [cmd, id, file] = args;
const key = process.env.ADMIN_KEY;
if (!key || !['list', 'show', 'remove', 'restore'].includes(cmd) || (cmd !== 'list' && !id)) {
  console.error('usage: ADMIN_KEY=... node tools/posters-admin.mjs [--url <origin>] list | show <id> [file] | remove <id> | restore <id>');
  process.exit(2);
}
const headers = { Authorization: 'Bearer ' + key };
const call = async (path, init = {}) => {
  const res = await fetch(base + '/api/admin/posters' + path, { ...init, headers: { ...headers, ...init.headers } });
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()));
  return res;
};
const when = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

if (cmd === 'list') {
  const { posters } = await (await call('')).json();
  if (!posters.length) console.log('No reported posters.');
  for (const p of posters) console.log([p.id, p.status, p.reports + ' reports', (p.name || '?') + ' ' + (p.code || ''), p.email || '', 'at ' + [p.x, p.y, p.z].map((v) => v.toFixed(1)).join(','), 'placed ' + when(p.created_at), 'expires ' + when(p.expires_at)].join('  '));
} else if (cmd === 'show') {
  const out = file || id + '.webp';
  writeFileSync(out, Buffer.from(await (await call('/' + id)).arrayBuffer()));
  console.log('Saved ' + out);
} else {
  await call('/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: cmd }) });
  console.log(cmd === 'remove' ? 'Removed ' + id : 'Restored ' + id);
}
