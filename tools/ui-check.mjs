// UI token ratchet: counts raw values that belong in src/ui/kit/tokens.css (font sizes and families,
// durations, easing curves, z-index layers, spacing in padding/margin/gap, offsets, sizes, radii and
// colour literals) in every stylesheet and fails when a file gains any. 0 and 1 px (hairlines) and
// percentages are allowed. It also fails on any var(--ui-*) that no stylesheet defines.
// The scales and the rules for using them are in docs/UI-SYSTEM.md.
// node tools/ui-check.mjs          check against tools/ui-baseline.json
// node tools/ui-check.mjs --write  rewrite the baseline (commit it; counts should only go down)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const BASELINE = join(root, 'tools/ui-baseline.json');
const TOKENS = 'src/ui/kit/tokens.css';
const SKIP = new Set(['node_modules', 'vendor', '.git', 'data', 'assets']);

const RULES = {
  'font-size': /font(?:-size)?\s*:[^;{}]*?(?<![\w-])\d*\.?\d+(?:px|rem|em)\b/g,
  duration: /(?:transition|animation)(?:-duration|-delay)?\s*:[^;{}]*?(?<![\w-])\d*\.?\d+m?s\b/g,
  easing: /cubic-bezier\(/g,
  'z-index': /z-index\s*:\s*-?(?:[4-9]|\d{2,})\b/g,
  spacing: /(?<![\w-])(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?\s*:[^;{}]*?(?<![\w.-])(?:[2-9]|\d{2,}|\d*\.\d+)px\b/g,
  offset: /(?<![\w-])(?:top|right|bottom|left|inset(?:-(?:inline|block)(?:-(?:start|end))?)?)\s*:[^;{}]*?(?<![\w.-])(?:[2-9]|\d{2,}|\d*\.\d+)px\b/g,
  size: /(?<![\w-])(?:(?:min-|max-)?(?:width|height)|flex-basis|(?:min-|max-)?(?:inline|block)-size)\s*:[^;{}]*?(?<![\w.-])(?:[2-9]|\d{2,}|\d*\.\d+)px\b/g,
  radius: /border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:[^;{}]*?(?<![\w.-])(?:[2-9]|\d{2,}|\d*\.\d+)px\b/g,
  'font-family': /font-family\s*:(?!\s*(?:var\(|inherit|initial))[^;{}]+/g,
  colour: /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g,
};

function files(dir, ext, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files(path, ext, out);
    else if (entry.name.endsWith(ext)) out.push(relative(root, path));
  }
  return out;
}
const sheets = (dir) => files(dir, '.css');

const counts = {};
const defined = new Set(), used = new Map();
for (const file of sheets(root).sort()) {
  const css = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/(--ui-[\w-]+)\s*:/g)) defined.add(m[1]);
  for (const m of css.matchAll(/var\(\s*(--ui-[\w-]+)/g)) if (!used.has(m[1])) used.set(m[1], file);
  if (file === TOKENS) continue;
  const row = {};
  for (const [rule, re] of Object.entries(RULES)) {
    const n = css.match(re)?.length ?? 0;
    if (n) row[rule] = n;
  }
  if (Object.keys(row).length) counts[file] = row;
}

for (const file of [...files(root, '.js'), 'index.html']) for (const m of readFileSync(join(root, file), 'utf8').matchAll(/(--ui-[\w-]+)['"`]?\s*[:,]/g)) defined.add(m[1]);

if (process.argv.includes('--write')) {
  writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
  console.log('ui-check: baseline written');
  process.exit(0);
}

const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
const errors = [];
for (const [name, file] of used) if (!defined.has(name)) errors.push(`${file}: var(${name}) isn't defined (add it to ${TOKENS})`);
let total = 0;
for (const [file, row] of Object.entries(counts)) {
  for (const [rule, n] of Object.entries(row)) {
    total += n;
    const was = base[file]?.[rule] ?? 0;
    if (n > was) errors.push(`${file}: ${n - was} new raw ${rule} value${n - was > 1 ? 's' : ''} (use the tokens in ${TOKENS})`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const stale = Object.entries(base).some(([file, row]) => Object.entries(row).some(([rule, n]) => (counts[file]?.[rule] ?? 0) < n));
console.log(`ui-check: OK, ${total} raw values left to migrate${stale ? ' (counts went down: run --write to lock them in)' : ''}`);
