// UI token ratchet: counts raw values that belong in src/ui/kit/tokens.css (font sizes, durations,
// easing curves, z-index layers, spacing in padding/margin/gap, and colour literals) in every stylesheet
// and fails when a file gains any. A 0 or 1 px spacing value (hairlines) is allowed.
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
  colour: /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g,
};

function sheets(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sheets(path, out);
    else if (entry.name.endsWith('.css')) out.push(relative(root, path));
  }
  return out;
}

const counts = {};
for (const file of sheets(root).sort()) {
  if (file === TOKENS) continue;
  const css = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const row = {};
  for (const [rule, re] of Object.entries(RULES)) {
    const n = css.match(re)?.length ?? 0;
    if (n) row[rule] = n;
  }
  if (Object.keys(row).length) counts[file] = row;
}

if (process.argv.includes('--write')) {
  writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
  console.log('ui-check: baseline written');
  process.exit(0);
}

const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
const errors = [];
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
