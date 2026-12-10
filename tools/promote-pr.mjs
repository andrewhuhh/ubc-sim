#!/usr/bin/env node
// Opens or updates the one "Promote staging" pull request (staging into main) and writes its body: the pull requests
// it carries (staging's squash commits that main lacks) and any migration to apply to production first. It never
// merges; merge with a merge commit so the staged shas reach main (docs/DEVELOPMENT.md, Branches).
//   node tools/promote-pr.mjs [--repo owner/name] [--dry-run] [--verify]
// --dry-run prints the body and changes nothing. --verify starts CI on staging when its tip has no verify run (a pull
// request opened with a workflow token starts none). Uses gh and the GitHub API only, so it runs outside a checkout.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const BASE = 'main', HEAD = 'staging', TITLE = 'Promote staging', MIGRATIONS = 'server/migrations', MAX_BODY = 60000;

const gh = (a, input) => execFileSync('gh', a, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const api = (path, { method = 'GET', body } = {}) => {
  const out = gh(['api', '-X', method, path, ...(body ? ['--input', '-'] : [])], body ? JSON.stringify(body) : undefined);
  return out.trim() ? JSON.parse(out) : null;
};
const fail = (msg) => {
  console.error('✗ ' + msg);
  process.exit(1);
};

const repo = (args.includes('--repo') && args[args.indexOf('--repo') + 1]) || process.env.GITHUB_REPOSITORY || gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
const owner = repo.split('/')[0];
const R = 'repos/' + repo;

const first = api(`${R}/compare/${BASE}...${HEAD}?per_page=100`);
const commits = [...first.commits];
for (let page = 2; commits.length < first.total_commits; page++) {
  const more = api(`${R}/compare/${BASE}...${HEAD}?per_page=100&page=${page}`).commits;
  if (!more.length) break;
  commits.push(...more);
}
const head = commits.length ? commits[commits.length - 1].sha : null;
if (!first.ahead_by || !head) {
  console.log('nothing to promote: main has everything on staging');
  process.exit(0);
}

const names = (ref) => {
  try {
    return api(`${R}/contents/${MIGRATIONS}?ref=${ref}`).map((f) => f.name);
  } catch {
    return [];
  }
};
const live = new Set(names(BASE));
const migrations = names(HEAD).filter((n) => !live.has(n)).sort();

const carried = commits.filter((c) => c.parents.length === 1).map((c) => '- ' + c.commit.message.split('\n')[0] + ' (' + c.sha.slice(0, 7) + ')');
const lines = [
  'Promotes `staging` to `main` as one push and one deploy. Merge with a merge commit, never a squash, so every staged sha reaches `main`:',
  '',
  '```',
  'gh pr merge <this PR> --merge --match-head-commit ' + head,
  '```',
  '',
];
if (first.behind_by) lines.push('**staging is missing ' + first.behind_by + ' commit' + (first.behind_by === 1 ? '' : 's') + ' from main.** Run the Staging sync workflow before merging.', '');
if (migrations.length) lines.push('## Migrations to apply to production before merging', '', ...migrations.map((m) => '- `' + MIGRATIONS + '/' + m + '`'), '', '`npm run db:migrate:remote` from this head.', '');
lines.push('## Carries ' + carried.length + ' pull request' + (carried.length === 1 ? '' : 's'), '');
const tail = ['', 'Listed at staging `' + head.slice(0, 7) + '`.'];
let used = lines.join('\n').length + tail.join('\n').length, shown = 0;
for (const l of carried) {
  if (used + l.length + 1 > MAX_BODY) break;
  lines.push(l);
  used += l.length + 1;
  shown++;
}
if (shown < carried.length) lines.push('- and ' + (carried.length - shown) + ' more');
const body = [...lines, ...tail].join('\n') + '\n';

if (flag('--dry-run')) {
  console.log(body);
  process.exit(0);
}

let pr = api(`${R}/pulls?state=open&base=${BASE}&head=${owner}:${HEAD}`)[0];
if (pr) {
  pr = api(`${R}/pulls/${pr.number}`, { method: 'PATCH', body: { title: TITLE, body } });
  console.log('updated ' + pr.html_url);
} else {
  try {
    pr = api(`${R}/pulls`, { method: 'POST', body: { title: TITLE, head: HEAD, base: BASE, body } });
  } catch (e) {
    const why = String(e.stderr || e.message);
    if (/not permitted to create/i.test(why)) fail('this token may not open pull requests (repository setting "Allow GitHub Actions to create and approve pull requests" is off). Run node tools/promote-pr.mjs with your own gh login, then run this workflow again to refresh the body.');
    fail('could not open the promotion pull request: ' + why.trim());
  }
  console.log('opened ' + pr.html_url);
}

if (flag('--verify')) {
  // A CI run on the head, not its verify check run: verify only starts when the checks and unlock walks it needs end.
  const runs = api(`${R}/actions/workflows/ci.yml/runs?head_sha=${head}&per_page=1`);
  if (!runs.total_count) {
    api(`${R}/actions/workflows/ci.yml/dispatches`, { method: 'POST', body: { ref: HEAD } });
    console.log('started CI on staging (' + head.slice(0, 7) + ' had no verify run)');
  }
}

const summary = 'Promotion PR #' + pr.number + ' at `' + head + '`, ' + carried.length + ' pull request' + (carried.length === 1 ? '' : 's') + (migrations.length ? ', **' + migrations.length + ' migration' + (migrations.length === 1 ? '' : 's') + ' to apply first**' : '') + ': ' + pr.html_url;
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
console.log('pr=' + pr.number + ' head=' + head + ' carries=' + carried.length + ' migrations=' + migrations.length);
