// Game terms in copy (ui/kit/termdata.js, ui/kit/terms.js, docs/ARCHITECTURE.md HUD conventions): the registry names every
// tier, grade and Fabled stage the game has; the term colours pass 4.5:1 on the dark HUD surface and on paper; every
// sentence a tip, the Tips guidebook or a toast can show has its listed terms found by the marker, in both desktop and touch
// copy (a lower-case "legendary" or a form the registry misses is left unstyled, so it fails here); and each surface that
// shows copy runs it through markTerms. node tools/terms-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const touch = process.argv.includes('--touch');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

class El {
  constructor() { this.innerHTML = ''; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  scrollIntoView() {}
  addEventListener() {}
  removeEventListener() {}
  setAttribute() {}
  removeAttribute() {}
  append() {}
  remove() {}
  dispatchEvent() {}
}
const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
Object.assign(globalThis, {
  window: globalThis, localStorage: storage(), sessionStorage: storage(), location: new URL('http://localhost/?touch=' + (touch ? 1 : 0)),
  addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o?.detail; } },
  document: { baseURI: 'http://localhost/', head: new El(), body: new El(), createElement: () => new El(), getElementById: () => null, addEventListener() {}, removeEventListener() {}, pointerLockElement: null, hidden: false, visibilityState: 'visible' },
  fetch: async () => ({ ok: false, status: 503, json: async () => null, text: async () => '' }),
});

const [{ TERM_TIERS, TERM_GRADES, TERM_STAGES, TERM_MECHANICS, splitTerms }, { TIERS, GRADES, PHASES }, { SIGNS, FABLED_PHASES }, { nudges }, { groups }, { PASSIVE }] = await Promise.all([
  import('../src/ui/kit/termdata.js'), import('../src/activities/fishing/fishloot.js'), import('../src/activities/fishing/fabled.js'),
  import('../src/ui/tips.js'), import('../src/ui/phone/tipsguide.js'), import('../src/ui/tipdata.js'),
]);
let failed = 0;
const check = (what, fn) => { try { fn(); console.log('ok   ' + what); } catch (e) { failed++; console.log('FAIL ' + what + ': ' + e.message); } };

const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
};
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };

if (!touch) {
  check('the registry lists every tier, grade and Fabled stage the game has', () => {
    assert.deepEqual(TERM_TIERS, TIERS, 'TERM_TIERS differs from fishloot.js TIERS');
    assert.deepEqual(TERM_GRADES, GRADES.slice(1), 'TERM_GRADES differs from fishloot.js GRADES');
    for (const stage of [...PHASES, ...FABLED_PHASES, ...Object.values(SIGNS)].filter((s) => s && s !== 'Hooked')) assert.ok(TERM_STAGES.includes(stage), stage + ' is a stage name missing from TERM_STAGES');
  });

  check('splitTerms finds each form and joins back to its text', () => {
    const text = 'Great or better catches build your streak. Legendaries, a Legendary, Snagged! Hot hand, perfect casts, Final pull, shinies and an Uncommon.';
    const parts = splitTerms(text);
    assert.equal(parts.map((p) => p.text ?? p).join(''), text);
    assert.deepEqual(parts.filter((p) => p.text).map((p) => p.kind + ':' + p.text), ['grade:Great', 'mech:streak', 'tier:Legendaries', 'tier:Legendary', 'mech:Snagged', 'mech:Hot hand', 'mech:perfect casts', 'mech:Final pull', 'mech:shinies', 'tier:Uncommon']);
    assert.equal(splitTerms('Fabled').at(0).tier, 5);
    assert.equal(splitTerms('rarer fish, a greater catch, snagging').filter((p) => p.text).length, 0, 'whole words only: rarer, greater');
  });

  check('term colours pass 4.5:1 on the dark HUD surface and on paper, and a tier colour is its own', () => {
    const css = read('src/ui/kit/tokens.css');
    const block = (head) => css.slice(css.indexOf(head), css.indexOf('\n}', css.indexOf(head)));
    const sets = { dark: block(':root, .ui-ink, .ui-toast'), paper: block('.ui-print {') };
    const raw = (name) => css.match(new RegExp('^\\s*' + name + ':\\s*([^;]+);', 'm'))?.[1].trim();
    const resolve = (set, name) => {
      let v = set.match(new RegExp('^\\s*' + name + ':\\s*([^;]+);', 'm'))?.[1].trim();
      for (let i = 0; v?.startsWith('var(') && i < 4; i++) { const ref = v.slice(4, -1); v = sets.dark.includes(ref + ':') && set === sets.dark ? resolve(set, ref) : set.match(new RegExp('^\\s*' + ref + ':\\s*([^;]+);', 'm'))?.[1].trim() ?? raw(ref); }
      return v;
    };
    const surface = { dark: '#0a1e3e', paper: '#fbf7ee' };
    for (const [name, set] of Object.entries(sets)) {
      const colours = [...TERM_TIERS.keys()].map((i) => resolve(set, '--ui-tier-' + i)).concat(resolve(set, '--ui-term-grade'));
      for (const c of colours) assert.match(c ?? '', /^#[0-9a-f]{6}$/i, name + ': a term colour is missing or not a hex value (' + c + ')');
      assert.equal(new Set(colours.slice(0, 6)).size, 6, name + ': two tiers share a colour');
      colours.forEach((c, i) => assert.ok(ratio(c, surface[name]) >= 4.5, name + ': ' + (i < 6 ? TERM_TIERS[i] : 'grade') + ' ' + c + ' is ' + ratio(c, surface[name]).toFixed(2) + ':1 on ' + surface[name]));
    }
  });

  check('tips, the guidebook and toasts run their copy through markTerms', () => {
    assert.equal(read('src/ui/tips.js').match(/markTerms\(/g)?.length, 2, 'tips.js marks the guided tip and the passive toast');
    assert.match(read('src/ui/phone/tipsguide.js'), /markTerms\(el\.querySelector\('\.tg-steps'\)\)/, 'mountGuide marks the steps');
    assert.match(read('src/ui/toast.js'), /markTerms\(el\)/, 'fillToast marks the toast');
  });
}

const FORMS = [...TERM_TIERS.map((t) => (t.endsWith('y') ? t.slice(0, -1) + '(?:y|ies)' : t + 's?')), ...TERM_STAGES, ...TERM_MECHANICS].join('|');
const LOOSE = new RegExp('\\b(?:' + FORMS + ')\\b', 'gi');
/** Words that name a term in any case but aren't marked by splitTerms, which matches tiers and stages as capitalised words. */
const unmarked = (copy) => {
  const text = copy.replace(/<[^>]*>/g, ' '), marked = new Set();
  let at = 0;
  for (const p of splitTerms(text)) { const s = p.text ?? p; if (p.text) marked.add(at); at += s.length; }
  return [...text.matchAll(LOOSE)].filter((m) => !marked.has(m.index)).map((m) => m[0]);
};

check((touch ? 'touch' : 'desktop') + ' copy: every listed term in a tip or guidebook step is marked', () => {
  const copy = [];
  for (const [id, fn] of Object.entries(nudges)) copy.push(['tip ' + id, fn()]);
  for (const t of PASSIVE) copy.push(['passive tip ' + t.id, t.text('<kbd>K</kbd>', touch)]);
  for (const g of groups) for (const [id, , , , , a, b] of g.topics) copy.push(['guide ' + id + ' step 1', a], ['guide ' + id + ' step 2', b]);
  const missed = copy.flatMap(([where, text]) => (text ? unmarked(text).map((w) => where + ': "' + w + '"') : []));
  assert.deepEqual(missed, [], 'unstyled term (capitalise it or add its form to ui/kit/termdata.js):\n  ' + missed.join('\n  '));
  assert.ok(copy.some(([, text]) => text && splitTerms(text).some((p) => p.text)), 'no copy names a term');
});

if (!touch) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--touch'], { encoding: 'utf8' });
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  if (r.status !== 0) failed++;
  console.log(failed ? 'terms-check: ' + failed + ' failed' : 'terms-check: registry, colours, copy and surfaces ok');
}
process.exit(failed ? 1 : 0);
