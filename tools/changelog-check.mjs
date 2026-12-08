// Runs tools/changelog.mjs against a scratch copy of CHANGELOG.md and changes/ (plus one extra fragment, so a fold
// would change both) and fails if --help, -h or an unknown argument touches either, or if they exit with the wrong code.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-check-'));
fs.mkdirSync(path.join(tmp, 'tools'));
fs.copyFileSync(path.join(ROOT, 'tools/changelog.mjs'), path.join(tmp, 'tools/changelog.mjs'));
fs.copyFileSync(path.join(ROOT, 'CHANGELOG.md'), path.join(tmp, 'CHANGELOG.md'));
fs.cpSync(path.join(ROOT, 'changes'), path.join(tmp, 'changes'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'changes/changelog-check-probe.md'), '---\ntype: fixed\n---\nProbe fragment.\n');

const snapshot = () => {
  const files = { 'CHANGELOG.md': fs.readFileSync(path.join(tmp, 'CHANGELOG.md')) };
  for (const f of fs.readdirSync(path.join(tmp, 'changes')).sort()) files['changes/' + f] = fs.readFileSync(path.join(tmp, 'changes', f));
  return files;
};
const same = (a, b) => Object.keys(a).join() === Object.keys(b).join() && Object.keys(a).every((k) => a[k].equals(b[k]));
const run = (...a) => spawnSync(process.execPath, ['tools/changelog.mjs', ...a], { cwd: tmp, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_EVENT_NAME: '' } });

const failures = [];
const before = snapshot();
const cases = [
  [['--help'], 0],
  [['-h'], 0],
  [['--date', '2026-01-01', '--help'], 0],
  [['--bogus'], 2],
  [['help'], 2],
  [['--check', '--date', '2026-01-01'], 2],
  [['--new', 'fixed', 'x', '--bogus'], 2],
];
for (const [a, want] of cases) {
  const r = run(...a);
  if (r.status !== want) failures.push(a.join(' ') + ': exit ' + r.status + ', expected ' + want);
  if (!/usage: node tools\/changelog\.mjs/.test(r.stdout + r.stderr)) failures.push(a.join(' ') + ': no usage printed');
  if (!same(before, snapshot())) {
    failures.push(a.join(' ') + ': changed CHANGELOG.md or changes/');
    break;
  }
}
const fold = run('--date', '2026-01-01');
if (fold.status !== 0 || !fs.readFileSync(path.join(tmp, 'CHANGELOG.md'), 'utf8').includes('- Probe fragment.') || fs.existsSync(path.join(tmp, 'changes/changelog-check-probe.md')))
  failures.push('explicit fold no longer folds: ' + (fold.stderr || fold.stdout).trim());
fs.rmSync(tmp, { recursive: true, force: true });

if (failures.length) {
  for (const f of failures) console.error('✗ ' + f);
  process.exit(1);
}
console.log('changelog: --help, -h and unknown arguments leave CHANGELOG.md and changes/ untouched; the fold still folds');
