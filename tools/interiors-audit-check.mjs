// Interiors audit check: runs tools/interiors-audit.mjs, which opens every walk-in interior the way the game does, and
// fails if it crashes. Its findings (z-fighting, faces poking out, stuck walks) are a report, not a gate: run the audit
// with --fail to gate on them.
// node tools/interiors-audit-check.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = spawnSync(process.execPath, ['tools/interiors-audit.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const tail = (s) => (s || '').trim().split('\n').slice(-12).join('\n');
if (run.status !== 0) {
  console.error('interiors-audit-check: the audit exited with ' + (run.status ?? run.signal) + '\n' + tail(run.stderr || run.stdout));
  process.exit(1);
}
console.log('interiors-audit-check: ' + (run.stdout.trim().split('\n').find((l) => / of \d+ buildings flagged/.test(l)) || 'ran'));
