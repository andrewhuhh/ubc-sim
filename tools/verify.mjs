// Runs every repository check the merge gate requires, the same way locally and in CI (.github/workflows/ci.yml):
// syntax of every .js/.mjs under src/, server/ and tools/, every tools/*-check.mjs (found by name, so a new check joins
// the gate by being added; MANUAL lists the slow ones run by hand), the changelog fragments (tools/changelog.mjs --check) and the API tests (vitest). Checks run in parallel, then the SOLO ones one at a time (they read data/world/, which world-check re-bakes as it runs, or time frames); the summary lists each with its time.
// node tools/verify.mjs            everything
// node tools/verify.mjs --no-api   skip the API tests (no node_modules needed)
// node tools/verify.mjs --no-api --no-unlock   what CI's checks job runs: the API tests and each unlock-check walk are jobs of their own
// node tools/verify.mjs rods ui    only the checks whose names contain one of the words (plus syntax)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const api = !args.includes('--no-api') && !only.length, unlock = !args.includes('--no-unlock');

const MANUAL = new Set(['interiors-geometry-check.mjs']), SOLO = new Set(['near-cells-check.mjs', 'pin-check.mjs', 'unlock-check.mjs']);
// Checks whose report is printed when they pass too: unlock-check's frame times on both passes.
const SHOWN = new Set(['unlock-check.mjs']);

const walk = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const p = dir + '/' + e.name;
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return /\.m?js$/.test(e.name) ? [p] : [];
  });

const jobs = [], solo = [];
for (const f of ['src', 'server', 'tools'].flatMap(walk)) jobs.push({ name: 'syntax ' + f, cmd: [process.execPath, '--check', f], quiet: true });
for (const f of fs.readdirSync(path.join(ROOT, 'tools')).filter((f) => f.endsWith('-check.mjs') && !MANUAL.has(f)).sort()) {
  if (only.length && !only.some((w) => f.includes(w))) continue;
  if (!unlock && f === 'unlock-check.mjs') continue;
  (SOLO.has(f) ? solo : jobs).push({ name: f.replace('.mjs', ''), cmd: [process.execPath, 'tools/' + f], shown: SHOWN.has(f) });
}
jobs.push({ name: 'changelog', cmd: [process.execPath, 'tools/changelog.mjs', '--check'] });
if (api) jobs.push({ name: 'api tests', cmd: [process.execPath, 'node_modules/vitest/vitest.mjs', 'run'] });

const run = (job) =>
  new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(job.cmd[0], job.cmd.slice(1), { cwd: ROOT, env: { ...process.env, CI: process.env.CI || '1' } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (e) => (out += String(e)));
    child.on('close', (code) => resolve({ ...job, code, out, ms: Date.now() - start }));
  });

const limit = Math.max(2, os.availableParallelism?.() ?? os.cpus().length);
const results = [];
const done = (r) => {
  results.push(r);
  if (r.code !== 0 || !r.quiet) console.log((r.code === 0 ? 'ok   ' : 'FAIL ') + r.name + ' (' + (r.ms / 1000).toFixed(1) + 's)');
  if (r.code !== 0 || r.shown) console.log(r.out.trimEnd().split('\n').filter((l) => r.code !== 0 || !l.startsWith('THREE.')).join('\n').replace(/^/gm, '     | '));
};
let next = 0;
await Promise.all(
  Array.from({ length: limit }, async () => {
    while (next < jobs.length) done(await run(jobs[next++]));
  }),
);
for (const job of solo) done(await run(job));

const syntax = results.filter((r) => r.quiet);
const failed = results.filter((r) => r.code !== 0);
console.log('\n' + syntax.filter((r) => r.code === 0).length + '/' + syntax.length + ' files pass the syntax check');
console.log((results.length - syntax.length - failed.filter((r) => !r.quiet).length) + '/' + (results.length - syntax.length) + ' checks pass' + [!api && 'API tests', !unlock && 'unlock-check'].filter(Boolean).map((k) => ' (' + k + ' skipped)').join(''));
if (failed.length) {
  console.log('failed: ' + failed.map((r) => r.name).join(', '));
  process.exit(1);
}
