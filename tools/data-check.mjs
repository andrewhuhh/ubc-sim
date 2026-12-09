// Checks that a campus.json rebuild keeps what its base has: every top-level key, every furniture kind and most of each
// list. A rebuild from a narrower Overpass query drops whole kinds silently (hydrants, masts, Mobi docks, toilets).
// Usage: node tools/data-check.mjs [base ref]. The default is the pull request's base branch in CI (staging for a
// feature, main for a hotfix or the promotion) when it is fetched, and origin/main otherwise.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'data/campus.json', KEEP = 0.8;
const has = (r) => {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', r + '^{commit}'], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const prBase = process.env.GITHUB_BASE_REF && 'origin/' + process.env.GITHUB_BASE_REF;
const ref = process.argv[2] || (prBase && has(prBase) ? prBase : 'origin/main');
const base = JSON.parse(execFileSync('git', ['show', ref + ':' + FILE], { cwd: ROOT, maxBuffer: 1 << 28 }).toString());
const now = JSON.parse(fs.readFileSync(path.join(ROOT, FILE), 'utf8'));
const size = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 1);
const bad = [];
for (const [k, v] of Object.entries(base)) {
  if (!(k in now)) bad.push(k + ' is missing');
  else if (size(now[k]) < size(v) * KEEP) bad.push(k + ' shrank from ' + size(v) + ' to ' + size(now[k]));
}
for (const [k, v] of Object.entries(base.furniture || {})) {
  const n = (now.furniture || {})[k];
  if (!n) bad.push('furniture.' + k + ' is missing');
  else if (n.length < v.length * KEEP) bad.push('furniture.' + k + ' shrank from ' + v.length / 4 + ' to ' + n.length / 4);
}
if (bad.length) {
  for (const b of bad) console.error('data-check: ' + b + ' (vs ' + ref + ')');
  process.exit(1);
}
console.log('data-check: ' + FILE + ' keeps every key and furniture kind ' + ref + ' has');
