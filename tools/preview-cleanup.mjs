#!/usr/bin/env node
// Deletes Cloudflare Workers preview deployments of the ubc-sim Worker.
//   node tools/preview-cleanup.mjs --branch <name>   delete the preview named <name>
//   node tools/preview-cleanup.mjs --sweep           delete every preview whose branch has no open PR
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID; --sweep also needs GITHUB_TOKEN and GITHUB_REPOSITORY.
// Missing Cloudflare credentials skip with a notice instead of failing.

const WORKER = 'ubc-sim';
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
const [mode, branch] = process.argv.slice(2);

if (!token || !account) {
  console.log('::notice::CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set; skipping preview cleanup.');
  process.exit(0);
}

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/workers/${WORKER}/previews`;

async function cf(path, method = 'GET') {
  const res = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const err = new Error(`${method} previews${path}: HTTP ${res.status} ${JSON.stringify(body.errors ?? [])}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function listPreviews() {
  const all = [];
  for (let page = 1; ; page++) {
    const { result = [], result_info: info } = await cf(`?per_page=100&page=${page}`);
    all.push(...result);
    if (!result.length || !info || all.length >= info.total_count) return all;
  }
}

async function openBranches() {
  const names = new Set();
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/pulls?state=open&per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`GitHub pulls: HTTP ${res.status}`);
    const pulls = await res.json();
    for (const pr of pulls) names.add(pr.head.ref);
    if (pulls.length < 100) return names;
  }
}

async function remove(preview) {
  try {
    await cf(`/${preview.id}`, 'DELETE');
    console.log(`Deleted preview ${preview.name} (${preview.id})`);
  } catch (err) {
    if (err.status !== 404) throw err;
    console.log(`Preview ${preview.name} was already gone`);
  }
}

const previews = await listPreviews();
let doomed;
if (mode === '--branch' && branch) {
  doomed = previews.filter((p) => p.name === branch);
  if (!doomed.length) console.log(`No preview named ${branch}`);
} else if (mode === '--sweep') {
  if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) throw new Error('--sweep needs GITHUB_TOKEN and GITHUB_REPOSITORY');
  const open = await openBranches();
  doomed = previews.filter((p) => !open.has(p.name));
  console.log(`${previews.length} previews, ${open.size} open PRs, deleting ${doomed.length}`);
} else {
  console.error('Usage: preview-cleanup.mjs --branch <name> | --sweep');
  process.exit(2);
}

let failed = 0;
for (const p of doomed) await remove(p).catch((err) => { failed++; console.log(`::error::${err.message}`); });
if (failed) process.exit(1);
