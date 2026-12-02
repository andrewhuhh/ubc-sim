// Writes version.json at the site root so clients can tell when a newer build is deployed.
// Run by wrangler as the custom build command (wrangler.jsonc "build"), so Workers Builds runs it
// before every deploy and preview upload. Locally: node tools/stamp-version.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (cmd) => { try { return execSync('git ' + cmd, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

function contentHash() {
  const h = crypto.createHash('sha1');
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else { h.update(path.relative(ROOT, p)); h.update(fs.readFileSync(p)); }
    }
  };
  for (const f of ['index.html', 'style.css', 'ui.css', 'touch.css']) h.update(fs.readFileSync(path.join(ROOT, f)));
  walk(path.join(ROOT, 'src'));
  return h.digest('hex');
}

const sha = process.env.WORKERS_CI_COMMIT_SHA || git('rev-parse HEAD') || contentHash();
const source = process.env.WORKERS_CI_COMMIT_SHA ? 'workers-ci' : git('rev-parse HEAD') ? 'git' : 'hash';
const branch = process.env.WORKERS_CI_BRANCH || git('rev-parse --abbrev-ref HEAD') || null;
const out = { sha, short: sha.slice(0, 7), branch, built: new Date().toISOString(), source };
fs.writeFileSync(path.join(ROOT, 'version.json'), JSON.stringify(out) + '\n');
console.log('version.json: ' + out.short + ' (' + source + (branch ? ', ' + branch : '') + ')');
