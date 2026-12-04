// UI token ratchet: counts raw values that belong in src/ui/kit/tokens.css (font sizes and families,
// durations, easing curves, z-index layers, spacing in padding/margin/gap, offsets, sizes, radii and
// colour literals) in every stylesheet and fails when a file gains any. 0 and 1 px (hairlines) and
// percentages are allowed. It also fails on any var(--ui-*) that no stylesheet defines.
// The same ratchet counts system glyphs and emoji (use icon() from src/ui/kit/icons.js) and
// hand-built dollar strings (use money() from src/economy/format.js) in the game's JS and HTML, and
// it fails outright on a single-edge accent on rounded corners (any side; see tools/ui-accent.mjs) and on
// text under WCAG AA contrast against the background its rule sets (see tools/ui-contrast.mjs).
// The scales and the rules for using them are in docs/UI-SYSTEM.md.
// node tools/ui-check.mjs          check against tools/ui-baseline.json
// node tools/ui-check.mjs --write  rewrite the baseline (commit it; counts should only go down)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { accentErrors, cssRules, htmlRules } from './ui-accent.mjs';
import { contrastErrors, dynamicProps, printScopes } from './ui-contrast.mjs';

const root = new URL('..', import.meta.url).pathname;
const BASELINE = join(root, 'tools/ui-baseline.json');
const TOKENS = 'src/ui/kit/tokens.css';
const SKIP = new Set(['node_modules', 'vendor', '.git', 'data', 'assets', 'fixtures']);

const GLYPH = /[\p{Extended_Pictographic}\u00d7\u00ab\u00bb\u2039\u203a\u2190-\u21ff\u2300-\u23ff\u25a0-\u25ff\u2600-\u27bf\u2b00-\u2bff]|&(?:times|lsaquo|rsaquo|laquo|raquo|larr|rarr|uarr|darr|check|hearts|spades|clubs|diams);/gu;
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
  glyph: GLYPH,
};
const SOURCE = { glyph: GLYPH, money: /\$['"`]\s*\+|\$\$\{/g };
const HINT = { glyph: 'glyph or emoji (use icon() from src/ui/kit/icons.js)', money: 'hand-built $ amount (use money() from src/economy/format.js)' };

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

const errors = accentErrors([
  ...sheets(root).filter((f) => f !== TOKENS).map((file) => ({ file, rules: cssRules(readFileSync(join(root, file), 'utf8')) })),
  ...['index.html', 'ui-kit.html'].map((file) => ({ file, rules: htmlRules(readFileSync(join(root, file), 'utf8')) })),
]);
const scripts = files(join(root, 'src'), '.js').map((f) => readFileSync(join(root, f), 'utf8'));
errors.push(...contrastErrors(cssRules(readFileSync(join(root, TOKENS), 'utf8')), [
  ...sheets(root).filter((f) => f !== TOKENS).map((file) => ({ file, rules: cssRules(readFileSync(join(root, file), 'utf8')) })),
  ...['index.html', 'ui-kit.html'].map((file) => ({ file, rules: htmlRules(readFileSync(join(root, file), 'utf8')) })),
], printScopes(scripts), dynamicProps(scripts)));
for (const file of [...files(join(root, 'src'), '.js').filter((f) => f !== 'src/ui/kit/icons.js'), 'index.html', 'ui-kit.html']) {
  const text = readFileSync(join(root, file), 'utf8');
  const row = counts[file] ?? {};
  for (const [rule, re] of Object.entries(SOURCE)) {
    const n = text.match(re)?.length ?? 0;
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
for (const [name, file] of used) if (!defined.has(name)) errors.push(`${file}: var(${name}) isn't defined (add it to ${TOKENS})`);
let total = 0;
for (const [file, row] of Object.entries(counts)) {
  for (const [rule, n] of Object.entries(row)) {
    total += n;
    const was = base[file]?.[rule] ?? 0;
    if (n > was) errors.push(HINT[rule] ? `${file}: ${n - was} new ${HINT[rule]}` : `${file}: ${n - was} new raw ${rule} value${n - was > 1 ? 's' : ''} (use the tokens in ${TOKENS})`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const stale = Object.entries(base).some(([file, row]) => Object.entries(row).some(([rule, n]) => (counts[file]?.[rule] ?? 0) < n));
console.log(`ui-check: OK, ${total} raw values, glyphs and $ strings left to migrate${stale ? ' (counts went down: run --write to lock them in)' : ''}`);
