// Proves tools/ui-contrast.mjs (the text contrast check in ui-check) against tools/fixtures/ui-contrast.css
// and an inline-style HTML case: every .bad- rule that sets a background fails (a :hover state inherits its base rule's text
// colour), every .ok- one passes.
// node tools/ui-contrast-check.mjs
import { readFileSync } from 'node:fs';
import { cssRules, htmlRules } from './ui-accent.mjs';
import { contrastErrors } from './ui-contrast.mjs';

const tokens = cssRules(readFileSync(new URL('../src/ui/kit/tokens.css', import.meta.url), 'utf8'));
const rules = cssRules(readFileSync(new URL('fixtures/ui-contrast.css', import.meta.url), 'utf8'));
const html = '<b class="bad-inline" style="background: var(--ui-gold-ink); color: var(--ui-white)">1</b><b class="ok-inline" style="background: var(--ui-gold-ink); color: var(--ui-on-gold)">1</b>';
const flagged = new Set(contrastErrors(tokens, [{ file: 'fixture.css', rules }, { file: 'fixture.html', rules: htmlRules(html) }]).map((e) => e.split(': ')[1].split(' text contrast')[0]));
const want = new Set([...rules.filter((r) => /background/.test(r.body)).map((r) => r.sel).filter((s) => /^\.bad-/.test(s)), '.bad-inline[style]']);
const missed = [...want].filter((s) => !flagged.has(s));
const extra = [...flagged].filter((s) => !want.has(s));
if (missed.length || extra.length) {
  if (missed.length) console.error('ui-contrast-check: not flagged: ' + missed.join(', '));
  if (extra.length) console.error('ui-contrast-check: wrongly flagged: ' + extra.join(', '));
  process.exit(1);
}
console.log('ui-contrast-check: OK, ' + flagged.size + ' fixture violations caught, none wrongly flagged');
