// Hard rule 1 (docs/UI-SYSTEM.md): a single-edge accent never sits on a rounded corner.
// A rule has a single-edge accent when it draws a coloured line on one side only: border-<side> or
// border-inline/block-<start|end> in an accent colour, --ui-accent-top, a one-sided inset box-shadow, or
// a thin ::before/::after bar with an accent background. It fails when the corners on that side are
// rounded, either in the same rule or through a class in its selector that another rule rounds.
// Used by tools/ui-check.mjs; tools/ui-accent-check.mjs proves it against tools/fixtures/ui-accent.css.
const COLOUR = /var\(--|currentColor|#[0-9a-f]{3,8}\b|rgba?\(/i;
const NEUTRAL = /--[\w-]*(?:line|lip|border|shadow|stitch)\b|rgba?\(\s*(?:255\s*,\s*255\s*,\s*255|0\s*,\s*0\s*,\s*0)\b|transparent|#fff(?:fff)?\b|#000(?:000)?\b/i;
const accent = (v) => COLOUR.test(v) && !NEUTRAL.test(v);
const HAIR = /(?:^|\s)(?:0?\.\d+|1)px\b|var\(--ui-bw-hair\)/;
const SIDES = { top: ['tl', 'tr'], right: ['tr', 'br'], bottom: ['br', 'bl'], left: ['tl', 'bl'] };
const LOGICAL = { 'inline-start': 'left', 'inline-end': 'right', 'block-start': 'top', 'block-end': 'bottom' };
const THIN = /^(?:[0-4](?:\.\d+)?px|var\(--ui-(?:bw[\w-]*|s0|s1)\))$/;
const PSEUDO = /::?(?:before|after)\s*$/;

const decls = (body) => {
  const out = {};
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i > 0) out[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/, '').trim();
  }
  return out;
};
const zero = (v) => /^0(?:px|%)?$/.test(v);
const words = (v) => v.trim().split(/\s+(?![^(]*\))/);
const corners = (d) => {
  const c = {};
  if (d['border-radius'] !== undefined) {
    const [a, b = a, e = a, f = b] = words(d['border-radius'].split('/')[0]);
    Object.assign(c, { tl: a, tr: b, br: e, bl: f });
  }
  for (const [k, n] of [['top-left', 'tl'], ['top-right', 'tr'], ['bottom-right', 'br'], ['bottom-left', 'bl']]) if (d['border-' + k + '-radius'] !== undefined) c[n] = d['border-' + k + '-radius'];
  return c;
};
const drawn = (v) => {
  if (/\b(?:none|hidden)\b/.test(v)) return false;
  const w = words(v).find((p) => /^(?:[\d.]|var\(--ui-bw|calc)/.test(p));
  return w === undefined || !zero(w);
};

function accents(d) {
  const sides = new Set();
  for (const [prop, v] of Object.entries(d)) {
    const m = /^border-(top|right|bottom|left|inline-start|inline-end|block-start|block-end)$/.exec(prop);
    if (m && accent(v) && drawn(v) && !(HAIR.test(v) && !/var\(--ui-/.test(v))) sides.add(LOGICAL[m[1]] || m[1]);
  }
  const shadow = d['box-shadow'] || '';
  if (shadow.includes('var(--ui-accent-top')) sides.add('top');
  for (const part of shadow.split(/,(?![^(]*\))/)) {
    const m = /^\s*inset\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+0(?:px)?\s+(.+)$/.exec(part);
    if (!m || !accent(m[3])) continue;
    const x = parseFloat(m[1]), y = parseFloat(m[2]);
    if (x && !y) sides.add(x > 0 ? 'left' : 'right');
    if (y && !x) sides.add(y > 0 ? 'top' : 'bottom');
  }
  return sides;
}

function bar(d) {
  if (!accent(d.background || d['background-color'] || '')) return null;
  const edge = (a, b) => (d[a] !== undefined && d[b] === undefined && /^-|^0/.test(d[a]) ? a : d[b] !== undefined && d[a] === undefined && /^-|^0/.test(d[b]) ? b : d.inset !== undefined || (d[a] === undefined && d[b] === undefined) ? a : null);
  const inset = (a, b) => d[a] !== undefined && d[b] !== undefined && !/^-|^0/.test(d[a]) && !/^-|^0/.test(d[b]);
  if (THIN.test(d.width || '')) return inset('top', 'bottom') ? null : edge('left', 'right');
  if (THIN.test(d.height || '')) return inset('left', 'right') ? null : edge('top', 'bottom');
  return null;
}

const compound = (sel) => sel.replace(PSEUDO, '').replace(/:[\w-]+(?:\([^)]*\))?/g, '').split(/[\s>+~]+/).pop().match(/^[a-z][\w-]*|[.#][\w-]+|\[[^\]]+\]/gi) || [];

// sources: [{ file, rules: [{ sel, body }] }] -> error strings
export function accentErrors(sources) {
  const rounded = [];
  for (const { rules } of sources) for (const { sel, body } of rules) {
    if (!Object.values(corners(decls(body))).some((v) => !zero(v))) continue;
    for (const part of sel.split(',')) {
      const s = part.trim();
      if (PSEUDO.test(s)) continue;
      const tokens = compound(s).filter((t) => !t.startsWith('['));
      const above = s.replace(/[^\s>+~]+$/, '').trim();
      rounded.push({ tokens, above });
    }
  }
  const own = new Map();
  for (const { rules } of sources) for (const { sel, body } of rules) {
    const c = corners(decls(body));
    if (Object.keys(c).length) for (const part of sel.split(',')) own.set(part.trim(), { ...own.get(part.trim()), ...c });
  }
  const errors = [];
  for (const { file, rules } of sources) {
    for (const { sel, body } of rules) {
      const d = decls(body);
      for (const part of sel.split(',')) {
        const s = part.trim();
        const pseudo = PSEUDO.test(s);
        const sides = pseudo ? new Set([bar(d)].filter(Boolean)) : accents(d);
        if (!sides.size) continue;
        const set = { ...own.get(s.replace(PSEUDO, '')), ...(pseudo ? {} : corners(d)) };
        const tokens = compound(s);
        const byClass = rounded.some((r) => r.tokens.length && r.tokens.every((t) => tokens.includes(t)) && (!r.above || r.tokens.some((t) => /^[.#]/.test(t)) || s.includes(r.above)));
        const bad = [...sides].some((side) => SIDES[side].some((k) => (set[k] !== undefined ? !zero(set[k]) : byClass)));
        if (bad) errors.push(file + ': ' + s + ' has a single-edge accent (' + [...sides].join(', ') + ') on rounded corners (square its corners, or use --ui-accent-edge, a full ring)');
      }
    }
  }
  return errors;
}

export const cssRules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));

export function htmlRules(html) {
  const rules = [];
  for (const [, css] of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) rules.push(...cssRules(css));
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sstyle="[^"]*"[^>]*>/g)) {
    const cls = (/\sclass="([^"]*)"/.exec(tag)?.[1] || '').trim().split(/\s+/).filter(Boolean);
    rules.push({ sel: (cls.length ? cls.map((c) => '.' + c).join('') : tag.match(/^<([a-z0-9]+)/)[1]) + '[style]', body: /\sstyle="([^"]*)"/.exec(tag)[1] });
  }
  return rules;
}
