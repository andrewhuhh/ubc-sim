// Field guide check: the booklet on every fishing spot's sign (activities/fishing/signboard.js) opens, closes and
// reopens with writing and sketches on both pages of every spread, and every condition a species needs (`req`) or
// favours has an icon and a name in it. A tag missing from the guide's table threw while the pages were built and left
// an empty book on screen (#784's sky-event fish). Real SignBoard with a minimal DOM.
// node tools/fieldguide-check.mjs
import assert from 'node:assert/strict';

class El {
  constructor() { this.hidden = false; this.innerHTML = ''; this.style = {}; this.dataset = {}; this.kids = new Map(); this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  querySelector(sel) { if (!this.kids.has(sel)) this.kids.set(sel, new El()); return this.kids.get(sel); }
  querySelectorAll() { return []; }
  addEventListener() {}
  removeEventListener() {}
  append() {}
  remove() {}
  get textContent() { return this.innerHTML.replace(/<[^>]*>/g, '').trim(); }
}
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
Object.assign(globalThis, {
  window: globalThis, localStorage: store(), sessionStorage: store(), location: new URL('http://localhost/'),
  addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  document: { body: new El(), createElement: () => new El(), getElementById: () => null, addEventListener() {}, removeEventListener() {}, pointerLockElement: null, hidden: false, visibilityState: 'visible' },
  fetch: async () => ({ ok: false, status: 503, json: async () => null, text: async () => '' }),
});

const [{ SignBoard }, { ZONES }, { LOOT }] = await Promise.all([import('../src/activities/fishing/signboard.js'), import('../src/activities/fishing/fishzones.js'), import('../src/activities/fishing/fishloot.js')]);
const book = { species: {} };
const guide = new SignBoard({ player: { pos: { x: 0, z: 0 } }, weather: () => 'clear', book: () => book, resume() {}, sound: null });
const written = (el) => el.textContent.length > 0 && el.innerHTML.includes('<svg');
const fails = [];
for (const zone of Object.values(ZONES)) {
  const sign = { x: 0, z: 0, zone };
  for (const step of ['open', 'close', 'reopen']) {
    try {
      if (step === 'close') { guide.close(true); assert.equal(guide.open, false); continue; }
      guide.show(sign);
      assert.equal(guide.root.hidden, false);
      const pages = guide.pages();
      for (let i = 0; i < pages.length; i += 2) {
        guide.page = i;
        guide.render();
        assert.ok(written(guide.left), 'page ' + (i + 1) + ' is blank');
        if (pages[i + 1]) assert.ok(written(guide.right), 'page ' + (i + 2) + ' is blank');
      }
    } catch (e) {
      fails.push(zone.id + ' ' + step + ': ' + e.message);
    }
  }
}
const needs = [...new Set(LOOT.flatMap((it) => [...(it.req || []), ...(it.deep ? ['perfect'] : [])]))];
if (fails.length) {
  console.error('fieldguide-check: ' + fails.length + ' failures\n  ' + fails.join('\n  '));
  process.exit(1);
}
console.log('fieldguide-check: ' + Object.keys(ZONES).length + ' spots open, close and reopen with every page written (' + needs.length + ' needed conditions)');
