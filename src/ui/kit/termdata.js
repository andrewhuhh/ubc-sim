// The game terms the UI styles in copy (docs/ARCHITECTURE.md, HUD conventions): a pure registry, so the term check
// and the Worker can load it. Tiers and grades carry their colour (--ui-tier-N, --ui-term-grade in tokens.css);
// mechanics are bold in the surrounding ink. Copy stays plain text: kit/terms.js marks these words in the DOM.
// tools/terms-check.mjs keeps this list in step with fishloot.js (TIERS, GRADES, PHASES) and fabled.js (FABLED_PHASES, SIGNS).

export const TERM_TIERS = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Fabled'];
export const TERM_GRADES = ['Nice', 'Great', 'Excellent'];
/** Capitalised stage names a fight shows (fishloot.js PHASES, fabled.js FABLED_PHASES and SIGNS), but not "Hooked", an everyday word. */
export const TERM_STAGES = ['Sounding', 'Breaching', 'Breach', 'Final pull', 'Coils', 'Ink', 'Bite-through', 'Pinch'];
/** Lower-case mechanics, each a regex source for its forms; matched in any case ("Snagged!" opens a line). */
export const TERM_MECHANICS = ['streaks?', 'hot hands?', 'perfect casts?', 'ambush(?:es|ers?)?', 'snag(?:s|ged)?', 'shin(?:y|ies)', 'tension', 'strain'];

const stem = (name) => (name.endsWith('y') ? name.slice(0, -1) : name);
const plural = (name) => (name.endsWith('y') ? stem(name) + '(?:y|ies)' : name + 's?');
const anyCase = (source) => '[' + source[0].toUpperCase() + source[0].toLowerCase() + ']' + source.slice(1);
const RE = new RegExp([TERM_TIERS.map(plural), TERM_GRADES, TERM_STAGES, TERM_MECHANICS.map(anyCase)].map((g) => '\\b(' + g.join('|') + ')\\b').join('|'), 'g');

/** Splits text into plain strings and `{ text, kind, tier? }` terms ('tier', 'grade' or 'mech'), in order; the parts join back to the text. */
export function splitTerms(text) {
  const parts = [];
  let at = 0;
  for (const m of String(text).matchAll(RE)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push(m[1] ? { text: m[0], kind: 'tier', tier: TERM_TIERS.findIndex((t) => m[0].startsWith(stem(t))) } : { text: m[0], kind: m[2] ? 'grade' : 'mech' });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}
