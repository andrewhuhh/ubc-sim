// Contrast (docs/UI-SYSTEM.md): text meets WCAG AA contrast on the surface it sits on.
// For every rule that sets both a text colour and a background, resolves both through the tokens
// (tokens.css :root, .ui-print and :root.ui-night, plus custom properties any stylesheet defines, every
// variant of a property defined in several places), composites translucent layers over the backdrop
// (navy for the default theme, paper for .ui-print) and fails below 4.5:1, or 3:1 for large text
// (>= 24 px, or >= 18.66 px bold). Disabled and placeholder text is exempt (WCAG 1.4.3).
// A property a script also sets (style="--c: ..." or setProperty) is unknown here and resolves to its var() fallback.
// A gradient background counts as its last colour stop or base colour, the layer the text mostly sits on.
// Used by tools/ui-check.mjs; tools/ui-contrast-check.mjs proves it against tools/fixtures/ui-contrast.css.
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };
const AA = 4.5, LARGE = 3;
// containers that set the ink their pages inherit; no text sits on their own fill
const FRAMES = new Set(['.nb-book']);
const EXEMPT = /:disabled|\[disabled\]|\[aria-disabled|\.disabled\b|\.is-disabled\b|::placeholder|\.locked\b|:not\(/;

const decls = (body) => {
  const out = {};
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i > 0) out[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/, '').trim();
  }
  return out;
};

function args(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return [s.slice(open + 1, i), i + 1];
  }
  return [s.slice(open + 1), s.length];
}
const split = (s) => {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
};

// every expansion of the var()s in a value, one string per combination of property variants
function expand(value, props, fam, seen = new Set()) {
  const at = value.indexOf('var(');
  if (at < 0) return [value];
  const [inner, end] = args(value, at + 3);
  const [name, ...fb] = split(inner);
  const defs = seen.has(name) ? [] : props.get(name) || [];
  const near = defs.filter((d) => d.fam === fam);
  const options = (near.length ? near : defs.filter((d) => !d.dynamic)).map((d) => d.v);
  const subs = options.length ? options : fb.length ? [fb.join(', ')] : [];
  if (!subs.length) return [];
  const out = [];
  for (const sub of subs) for (const v of expand(sub, props, fam, new Set([...seen, name]))) for (const rest of expand(value.slice(end), props, fam, seen)) out.push(value.slice(0, at) + v + rest);
  return out.slice(0, 64);
}

function parse(c) {
  c = c.trim().toLowerCase();
  if (NAMED[c]) return NAMED[c];
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255));
    return [n[0], n[1], n[2], n[3] / 255];
  }
  m = /^rgba?\(([^)]*)\)$/.exec(c);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x)));
    if (p.length < 3 || p.some(Number.isNaN)) return null;
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  if (c.startsWith('color-mix(')) {
    const [inner] = args(c, 9);
    const [space, a, b] = split(inner);
    if (space !== 'in srgb' || !b) return null;
    const pa = /\s(\d*\.?\d+)%$/.exec(a), pb = /\s(\d*\.?\d+)%$/.exec(b);
    const ca = parse(pa ? a.slice(0, pa.index) : a), cb = parse(pb ? b.slice(0, pb.index) : b);
    if (!ca || !cb) return null;
    const wa = pa ? +pa[1] / 100 : pb ? 1 - pb[1] / 100 : 0.5;
    const alpha = ca[3] * wa + cb[3] * (1 - wa);
    if (!alpha) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (ca[i] * ca[3] * wa + cb[i] * cb[3] * (1 - wa)) / alpha).concat(alpha);
  }
  return null;
}

// the colour a background value paints most of its box with
function fill(bg) {
  const layers = split(bg);
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (/^(?:none|inherit|initial|unset|currentcolor)$/i.test(l) || /^url\(/i.test(l)) continue;
    const g = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.exec(l);
    if (g) {
      const stops = split(args(l, g[0].length - 1)[0]).map((s) => s.replace(/\s+-?[\d.]+(?:%|px|deg)?(?:\s+-?[\d.]+(?:%|px))?$/, ''));
      for (let j = stops.length - 1; j >= 0; j--) { const c = parse(stops[j]); if (c && c[3] > 0) return c; }
      continue;
    }
    const c = parse(l.replace(/\s+(?:no-repeat|repeat|center|top|bottom|left|right|\/|cover|contain|fixed|border-box|padding-box)\b.*$/i, ''));
    if (c) return c;
  }
  return null;
}

const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const lum = (c) => {
  const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

function px(size, props, fam) {
  for (const v of expand(size || '', props, fam)) {
    const m = /(\d*\.?\d+)px/.exec(v);
    if (m) return +m[1];
  }
  return 0;
}

const THEMES = { root: /^:root$/, night: /^:root\.ui-night$/, print: /^\.ui-print$/ };

// a rule's family: the prefix of its first class or id (.nb-dex and .nb-rar are both "nb"), so a property several
// features define (--tier, --c) resolves to the definitions of the feature that uses it
const family = (sel) => (firstScope(sel) || '').split('-')[0];
const sizeOf = (d) => d['font-size'] || (d.font || '').split(/\s+(?![^(]*\))/).find((w) => /^(?:[\d.]+px|var\(--ui-t-)/.test(w)) || '';

// tokens: tokens.css rules; sources: [{ file, rules: [{ sel, body }] }]; print: printScopes(); dynamic: dynamicProps()
// -> error strings.
export function contrastErrors(tokens, sources, print = new Set(), dynamic = new Set()) {
  const theme = { root: new Map(), night: new Map(), print: new Map() };
  for (const { sel, body } of tokens) for (const [name, re] of Object.entries(THEMES)) if (re.test(sel)) for (const [k, v] of Object.entries(decls(body))) if (k.startsWith('--')) theme[name].set(k, v);
  const scoped = new Map();
  for (const { rules } of sources) for (const { sel, body } of rules) for (const [k, v] of Object.entries(decls(body))) {
    if (!k.startsWith('--') || theme.root.has(k)) continue;
    if (!scoped.has(k)) scoped.set(k, []);
    for (const part of sel.split(',')) scoped.get(k).push({ v, fam: family(part.trim()), dynamic: dynamic.has(k) });
  }
  const props = (name) => {
    const m = new Map();
    for (const [k, v] of theme.root) m.set(k, [{ v }]);
    if (name !== 'root') for (const [k, v] of theme[name]) m.set(k, [{ v }]);
    for (const [k, defs] of scoped) m.set(k, defs);
    return m;
  };
  const env = { root: props('root'), night: props('night'), print: props('print') };
  const backdrop = { root: parse(theme.root.get('--ui-navy')), night: parse(theme.root.get('--ui-navy')), print: parse(theme.root.get('--ui-paper')) };

  const own = new Map();
  for (const { rules } of sources) for (const { sel, body } of rules) for (const part of sel.split(',')) own.set(part.trim(), { ...own.get(part.trim()), ...decls(body) });
  const errors = [];
  for (const { file, rules } of sources) for (const { sel, body } of rules) {
    for (const part of sel.split(',').map((s) => s.trim())) {
      if (EXEMPT.test(part) || FRAMES.has(part) || /::?(?:before|after)$/.test(part) && !/content:\s*(?:attr|counter|['"][^'"])/.test(body)) continue;
      const base = part.replace(/(?<!:):(?:hover|focus|focus-visible|focus-within|active|checked|is-hover|is-focus)\b/g, '');
      const d = { ...(base !== part && own.get(base)), ...decls(body) };
      const paper = /\.ui-print\b/.test(part) || print.has(firstScope(part));
      const fg = d.color, bg = d['background-color'] || d.background;
      if (!fg || !bg || /^(?:inherit|currentcolor|transparent|initial|unset)$/i.test(fg)) continue;
      const fam = family(part);
      let worst = null;
      for (const t of paper ? ['print'] : ['root', 'night']) {
        const p = env[t];
        const size = px(sizeOf(d), p, fam);
        const bold = /^(?:[6-9]00|bold|var\(--ui-w-(?:bold|heavy)\))/.test(d['font-weight'] || '') || /^(?:[6-9]\d0|bold|var\(--ui-w-(?:bold|heavy)\))\s/.test(d.font || '');
        const need = size >= 24 || (bold && size >= 18.66) ? LARGE : AA;
        for (const b of expand(bg, p, fam)) {
          const under = fill(b);
          if (!under) continue;
          const back = under[3] < 1 ? over(under, backdrop[t]) : under;
          for (const f of expand(fg, p, fam)) {
            const c = parse(f);
            if (!c || !c[3]) continue;
            const r = ratio(c[3] < 1 ? over(c, back) : c, back);
            if (r < need && (!worst || r < worst.r)) worst = { r, need, f, b, t };
          }
        }
      }
      if (worst) errors.push(file + ': ' + part + ' text contrast ' + worst.r.toFixed(2) + ':1 is under ' + worst.need + ':1 (' + worst.f + ' on ' + worst.b + (worst.t === 'root' ? '' : ', ' + worst.t) + ')');
    }
  }
  return errors;
}

// the classes and ids that only live on paper: in a script that marks an element .ui-print, that element's other
// classes and its id, and the first class of every element it builds in markup (kit classes, ui-*, also live on dark
// surfaces and stay out). A rule whose first class or id is one of these is checked against the .ui-print tokens.
export function printScopes(scripts) {
  const out = new Set();
  const add = (kind, c) => /^[a-z][\w-]*$/i.test(c || '') && !c.startsWith('ui-') && out.add(kind + c);
  for (const js of scripts) {
    for (const m of js.matchAll(/(?:className\s*=\s*|classList\.add\()(['"][^)\n;]*ui-print[^)\n;]*)/g)) {
      for (const [, c] of m[1].matchAll(/([\w-]+)/g)) add('.', c);
      const near = js.slice(Math.max(0, m.index - 120), m.index + 160);
      for (const [, id] of near.matchAll(/\.id\s*=\s*'([\w-]+)'/g)) add('#', id);
    }
    if (!/(?:className\s*=\s*|classList\.add\()['"][^)\n;]*ui-print/.test(js)) continue;
    for (const [, list] of js.matchAll(/class="([^"]*)"/g)) add('.', list.trim().split(/\s+/)[0]);
  }
  return out;
}

export const firstScope = (sel) => /[.#][\w-]+/.exec(sel)?.[0];

// custom properties scripts set per element, whose values the stylesheets can't know
export function dynamicProps(scripts) {
  const out = new Set();
  for (const js of scripts) for (const [, name] of js.matchAll(/(?:setProperty\(\s*['"]|style="[^"]*?|style=\\?['"][^'"]*?|[;'"\s])(--[a-z][\w-]*)\s*['":]/gi)) if (!name.startsWith('--ui-')) out.add(name);
  return out;
}
