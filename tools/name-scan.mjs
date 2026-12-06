// Read-only scan of every account name through the name filter (src/net/namefilter.js): prints the names it would
// refuse today, with the rule and whether the name was disguised. Never writes; renaming is a moderator's call.
//   D1_CLOUDFLARE_KEY=... CLOUDFLARE_ACCOUNT_ID=... node tools/name-scan.mjs [--json]
import { readFileSync } from 'node:fs';
import { nameVerdict } from '../src/net/namefilter.js';

const token = process.env.D1_CLOUDFLARE_KEY || process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) {
  console.error('usage: D1_CLOUDFLARE_KEY=... CLOUDFLARE_ACCOUNT_ID=... node tools/name-scan.mjs [--json]');
  process.exit(2);
}
const db = /"database_id":\s*"([^"]+)"/.exec(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))[1];
const sql = 'SELECT id, code, name, email IS NOT NULL AS signed_in, created_at, updated_at FROM accounts WHERE name IS NOT NULL';
const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${db}/query`, {
  method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }),
});
const body = await res.json();
if (!body.success) throw new Error(JSON.stringify(body.errors));
const rows = body.result[0].results;
const hits = rows.map((r) => ({ ...r, verdict: nameVerdict(r.name) })).filter((r) => r.verdict).sort((a, b) => a.verdict.rule.localeCompare(b.verdict.rule) || a.name.localeCompare(b.name));
if (process.argv.includes('--json')) console.log(JSON.stringify({ scanned: rows.length, hits }, null, 2));
else {
  console.log(rows.length + ' named accounts, ' + hits.length + ' refused by the current filter');
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  for (const r of hits) console.log([r.verdict.rule.padEnd(9), r.verdict.evasion ? 'disguised' : 'plain    ', (r.code || r.id).padEnd(36), JSON.stringify(r.name), r.signed_in ? 'signed in' : 'guest', 'since ' + day(r.created_at), 'seen ' + day(r.updated_at)].join('  '));
}
