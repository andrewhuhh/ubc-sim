// Window heights on the generic campus buildings (src/buildings/storeys.js, drawn by src/buildings/facade.js): every
// building in data/campus.json gets a storey grid whose storeys fall within [STOREY.min, STOREY.max] (a levels tag that
// would leave them outside is replaced by a count from the height), and on every storey of every building each facade
// type's window keeps its one real height (within BAND), so a window is the same size on a residence tower and an
// office block. It also proves the facade shader draws every window type through fWin with its WINDOWS entry.
// node tools/windows-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STOREY, WINDOWS, SILL_MIN, RESIDENTIAL, storeyGrid, windowSpan } from '../src/buildings/storeys.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BAND = 0.01, EPS = 1e-6;
const bad = [];
const { buildings } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
const shader = fs.readFileSync(path.join(ROOT, 'src/buildings/facade.js'), 'utf8');

for (const [k, w] of Object.entries(WINDOWS)) {
  if (w.h + w.head + SILL_MIN > STOREY.min + EPS) bad.push(k + ': a ' + w.h + ' m window with its head and the lowest sill does not fit a ' + STOREY.min + ' m storey');
  if (!shader.includes('fWin( fH, W_' + k.toUpperCase()) && !shader.includes(': W_' + k.toUpperCase()) && !shader.includes('? W_' + k.toUpperCase())) bad.push(k + ': facade.js never draws a window with W_' + k.toUpperCase());
}

const seen = Object.fromEntries(Object.keys(WINDOWS).map((k) => [k, [Infinity, -Infinity]]));
let grids = 0, tall = 0, short = 0, retagged = 0;
for (const b of buildings) {
  const m = b.m || 0;
  if (b.H - m < 2.4 || b.H < 3 || b.k === 'roof') continue;
  const res = RESIDENTIAL.has(b.k || 'yes');
  const { floors, gh, fh } = storeyGrid(b, res);
  const name = (b.n || 'building') + ' #' + b.id;
  grids++;
  if (b.l && Math.round(b.l) !== floors) retagged++;
  if (floors > 1) {
    tall++;
    if (fh < STOREY.min - EPS || fh > STOREY.max + EPS) bad.push(name + ': ' + floors + ' storeys of ' + fh.toFixed(2) + ' m');
    if (m < 0.5 && gh < STOREY.min - EPS) bad.push(name + ': a ' + gh.toFixed(2) + ' m ground storey');
  }
  for (const fH of new Set([gh, fh])) {
    if (fH < STOREY.min - EPS) { short++; continue; }
    for (const [k, w] of Object.entries(WINDOWS)) {
      const [lo, hi] = windowSpan(w, fH), h = hi - lo;
      if (lo < SILL_MIN - EPS || hi > fH - w.head + EPS) bad.push(name + ': ' + k + ' window [' + lo.toFixed(2) + ', ' + hi.toFixed(2) + '] leaves its ' + fH.toFixed(2) + ' m storey');
      const s = seen[k];
      s[0] = Math.min(s[0], h);
      s[1] = Math.max(s[1], h);
    }
  }
}
for (const [k, [lo, hi]] of Object.entries(seen)) {
  if (hi - lo > BAND || Math.abs(hi - WINDOWS[k].h) > BAND) bad.push(k + ': windows span ' + lo.toFixed(2) + '..' + hi.toFixed(2) + ' m, not ' + WINDOWS[k].h + ' m');
}

if (bad.length) {
  console.error('windows-check: ' + bad.length + ' problem(s)\n' + bad.slice(0, 40).map((s) => '  ' + s).join('\n'));
  process.exit(1);
}
console.log('windows-check: ' + grids + ' facades (' + tall + ' multi-storey, ' + retagged + ' levels tags recounted, ' + short + ' single storeys under ' + STOREY.min + ' m), every window type at one height: ' + Object.entries(seen).map(([k, [, hi]]) => k + ' ' + hi.toFixed(2)).join(', '));
