// The newsletter's bulletin board (src/activities/newsletter/board.js) must come with the boot, never load after
// play unlocks (docs/CONSTITUTION.md): its art is a canvas it draws itself, main.js builds it before the boot ends,
// and a newer issue only redraws that canvas. Fails on an asset load in the board's modules, on the board being
// built after the boot, or on a redraw that makes anything new.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const errors = [];

const LOADS = [/\bfetch\s*\(/, /\bimport\s*\(/, /Loader\b/, /new\s+Image\b/, /\.load\s*\(/, /\burl\s*\(/, /\.(png|jpe?g|webp|ktx2|glb|gltf)\b/];
for (const f of ['src/activities/newsletter/board.js', 'src/activities/newsletter/newsdata.js']) {
  const src = read(f);
  for (const re of LOADS) if (re.test(src)) errors.push(f + ' loads an asset (' + re + ')');
}

const board = read('src/activities/newsletter/board.js');
const redraw = /\n  redraw\([^)]*\) \{\n([\s\S]*?)\n  \}\n/.exec(board)?.[1];
if (!redraw) errors.push('board.js has no redraw(snap) method');
else if (/\bnew\s+|createElement|Geometry|Texture\(/.test(redraw)) errors.push('board.js redraw makes something new; it may only redraw the canvas');

const main = read('src/main.js');
const built = main.indexOf('new NewsBoard('), done = main.indexOf("bootMark('systems')"), unlock = main.indexOf('booting = false');
if (built < 0) errors.push('main.js never builds the NewsBoard');
else if (done < 0 || built > done || (unlock >= 0 && built > unlock)) errors.push("main.js builds the NewsBoard after the boot (it must come before bootMark('systems'))");
if (!/loadNewsletter\(\)/.test(read('src/ui/shell.js'))) errors.push('ui/shell.js must start loadNewsletter() as the page starts');

if (errors.length) {
  for (const e of errors) console.error('newsboard-check: ' + e);
  process.exit(1);
}
console.log('newsboard-check: the board is drawn at boot from a canvas and only redraws it: OK');
