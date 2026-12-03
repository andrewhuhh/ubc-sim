// Proves tools/ui-accent.mjs (hard rule 1, the single-edge accent check in ui-check) against
// tools/fixtures/ui-accent.css and an inline-style HTML case: every .bad- selector fails, every .ok- one passes.
// node tools/ui-accent-check.mjs
import { readFileSync } from 'node:fs';
import { accentErrors, cssRules, htmlRules } from './ui-accent.mjs';

const css = readFileSync(new URL('fixtures/ui-accent.css', import.meta.url), 'utf8');
const rules = cssRules(css);
const html = '<div class="bad-inline" style="border-left: var(--ui-bw-key) solid var(--ui-gold); border-radius: var(--ui-r)"></div><div class="ok-inline" style="border-left: var(--ui-bw-key) solid var(--ui-gold); border-radius: 0"></div>';
const flagged = new Set(accentErrors([{ file: 'fixture.css', rules }, { file: 'fixture.html', rules: htmlRules(html) }]).map((e) => e.split(': ')[1].split(' has ')[0]));
const want = new Set([...rules.map((r) => r.sel).filter((s) => /\.bad-[\w-]+(?:::before|::after)?$/.test(s) && !(rules.some((r) => r.sel === s + '::before'))), '.bad-bar::before', '.bad-inline[style]']);
want.delete('.bad-bar');
const missed = [...want].filter((s) => !flagged.has(s));
const extra = [...flagged].filter((s) => !want.has(s));
if (missed.length || extra.length) {
  if (missed.length) console.error('ui-accent-check: not flagged: ' + missed.join(', '));
  if (extra.length) console.error('ui-accent-check: wrongly flagged: ' + extra.join(', '));
  process.exit(1);
}
console.log('ui-accent-check: OK, ' + flagged.size + ' fixture violations caught, none wrongly flagged');
