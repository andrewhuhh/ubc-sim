// Collider check: runs the collider audit (tools/collider-audit.mjs) and fails when visible geometry a walker can meet
// but not touch grows past its budget, by class: landmark and storefront tops and walls (drawn colliders cover them,
// world/drawn.js), and the building shells' tops and walls (their colliders come from the builders).
// node tools/collider-check.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Square metres of uncollided face allowed per class; the shell's remainder is thin trim and freestanding panels. A
// climb face is an upright face out of a walker's reach that a climber meets; its budgets hold today's gaps (AGA-395).
const BUDGET = { 'landmark top': 10, 'landmark wall': 40, 'landmark climb': 4900, 'front top': 5, 'front wall': 5, 'front climb': 5, 'shell top': 120, 'shell wall': 400, 'shell climb': 1260 };

const out = path.join(os.tmpdir(), 'collider-audit-' + process.pid + '.json');
const run = spawnSync(process.execPath, ['tools/collider-audit.mjs', '--json', out], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
if (run.status !== 0) {
  console.error('collider-check: the audit exited with ' + (run.status ?? run.signal) + '\n' + (run.stderr || run.stdout).trim().split('\n').slice(-12).join('\n'));
  process.exit(1);
}
const { totals } = JSON.parse(fs.readFileSync(out, 'utf8'));
fs.rmSync(out, { force: true });
const gap = {};
for (const [k, t] of Object.entries(totals)) {
  const cls = k.split(' ').slice(0, 2).join(' ');
  gap[cls] = (gap[cls] || 0) + t.gap;
}
const over = Object.entries(BUDGET).filter(([k, b]) => (gap[k] || 0) > b);
console.log('collider-check: ' + Object.keys(BUDGET).map((k) => k + ' ' + (gap[k] || 0).toFixed(0) + '/' + BUDGET[k] + ' m2').join(', '));
if (over.length) {
  for (const [k, b] of over) console.log('FAIL ' + k + ': ' + gap[k].toFixed(0) + ' m2 of visible faces have no collider (budget ' + b + '); run node tools/collider-audit.mjs for where');
  process.exit(1);
}
console.log('ok');
