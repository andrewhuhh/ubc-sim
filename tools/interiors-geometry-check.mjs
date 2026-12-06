// Interiors geometry check: runs the interiors geometry audit (tools/interiors-geometry.mjs) over every interior and
// fails when one has more z-fighting faces, covered openings, floors without collision, invisible floors or walls, floor
// gaps or stray exterior surfaces than its budget in tools/interiors-geometry-budget.json allows (square metres per
// class; cracks and intersecting volumes are reported, not budgeted). A budget only shrinks: fix a finding, then run
// with --write to lower it. A new interior starts with no budget, so it must come in clean. Manual: tools/verify.mjs
// skips it (MANUAL there), since the audit takes minutes. node tools/interiors-geometry-check.mjs [--write]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'tools/interiors-geometry-budget.json');
const GATED = ['coplanar', 'covered', 'unbacked', 'invisible', 'gaps', 'stray'];
// Slack over a budget before it fails: raster sampling moves a finding's area by a cell or two.
const SLACK = (b) => Math.max(0.5, b * 0.05);

const out = path.join(os.tmpdir(), 'interiors-geometry-' + process.pid + '.json');
const run = spawnSync(process.execPath, ['tools/interiors-geometry.mjs', '--json', out], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
if (run.status !== 0) {
  console.error('interiors-geometry-check: the audit exited with ' + (run.status ?? run.signal) + '\n' + (run.stderr || run.stdout).trim().split('\n').slice(-12).join('\n'));
  process.exit(1);
}
const { interiors } = JSON.parse(fs.readFileSync(out, 'utf8'));
fs.rmSync(out, { force: true });
const size = (row, k) => row[k].reduce((s, f) => s + (k === 'volumes' ? f.n : f.area ?? f.drawn + f.walkable), 0);
const now = {};
for (const row of interiors) {
  const v = {};
  for (const k of GATED) if (size(row, k) >= 0.05) v[k] = +size(row, k).toFixed(1);
  if (Object.keys(v).length) now[row.id] = { name: row.name, ...v };
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
  console.log('interiors-geometry-check: wrote budgets for ' + Object.keys(now).length + ' interiors');
  process.exit(0);
}
const budget = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const over = [], under = [];
for (const row of interiors) {
  const b = budget[row.id] || {};
  for (const k of GATED) {
    const a = size(row, k), cap = b[k] || 0;
    if (a > cap + SLACK(cap)) over.push({ row, k, a, cap });
    else if (cap && a < cap - SLACK(cap)) under.push(row.id + ' ' + row.name + ' ' + k + ' ' + a.toFixed(1) + '/' + cap);
  }
}
const total = (k) => interiors.reduce((s, r) => s + size(r, k), 0).toFixed(0);
console.log('interiors-geometry-check: ' + interiors.length + ' interiors; ' + GATED.map((k) => k + ' ' + total(k)).join(', ') + ' m2; cracks ' + total('cracks') + ' m2 and ' + total('volumes') + ' intersecting box pairs (reported only)');
if (under.length) console.log('under budget (run with --write to lower it): ' + under.join('; '));
if (over.length) {
  for (const { row, k, a, cap } of over) {
    console.log('FAIL ' + row.id + ' ' + row.name + ': ' + k + ' ' + a.toFixed(1) + ' m2 (budget ' + cap + ')');
    for (const f of row[k].slice(0, 4)) console.log('     ' + JSON.stringify(f));
  }
  console.log('run node tools/interiors-geometry.mjs --only ' + over[0].row.id + ' for the details');
  process.exit(1);
}
console.log('ok');
