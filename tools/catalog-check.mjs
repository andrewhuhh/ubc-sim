// The cosmetics catalogue is frozen (player/cosmeticdata.js): pieces players own must keep their id, band and slot.
// - Every id in data/catalog-ids.json is still in CATALOG with the same band and slot; a piece leaves sale with
//   retired: true, never by deletion.
// - New pieces may be added; `--write` appends them to the list.
// node tools/catalog-check.mjs [--write]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG, PIECE } from '../src/player/cosmeticdata.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data/catalog-ids.json');
const frozen = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const bad = [];
for (const [id, band, slot] of frozen) {
  const p = PIECE[id];
  if (!p) bad.push(id + ' is gone from the catalog: mark it retired: true instead');
  else if (p.band !== band || p.slot !== slot) bad.push(id + ' moved from band ' + band + ' ' + slot + ' to band ' + p.band + ' ' + p.slot);
}
const known = new Set(frozen.map(([id]) => id));
const added = CATALOG.filter((p) => !known.has(p.id));
if (bad.length) {
  console.error('catalog-check: ' + bad.length + ' problems\n' + bad.slice(0, 40).join('\n'));
  process.exit(1);
}
if (process.argv.includes('--write') && added.length) {
  const rows = [...frozen, ...added.map((p) => [p.id, p.band, p.slot])];
  fs.writeFileSync(FILE, '[' + rows.map((r) => JSON.stringify(r)).join(',\n') + ']\n');
}
console.log('catalog-check: ' + frozen.length + ' frozen ids' + (added.length ? ', ' + added.length + ' new' + (process.argv.includes('--write') ? ' (written)' : ' (run --write to freeze them)') : '') + ': ok');
