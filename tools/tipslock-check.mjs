// Tips guidebook spoiler locks (ui/phone/tipsguide.js, ui/tipshown.js): a topic with `lock` shows in the index only as a
// count, with no title or text, and opening it lands on the index, until its tip has shown in play (Tips.show). Tips
// seen before the shown list existed (the legacy `tips` key) stay unlocked, and Reset tips never relocks.
// Real modules with a minimal DOM. node tools/tipslock-check.mjs
import assert from 'node:assert/strict';

class El {
  constructor() { this.innerHTML = ''; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.events = []; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  closest() { return null; }
  getClientRects() { return [{}]; }
  get children() { return []; }
  focus() {}
  scrollIntoView() {}
  addEventListener() {}
  removeEventListener() {}
  setAttribute() {}
  removeAttribute() {}
  append() {}
  remove() {}
  dispatchEvent(e) { this.events.push(e.detail); }
}
const surface = Object.assign(new El(), { isConnected: true });
const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
Object.assign(globalThis, {
  window: globalThis, localStorage: storage(), sessionStorage: storage(), location: new URL('http://localhost/'),
  addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o?.detail; } },
  document: { baseURI: 'http://localhost/', head: new El(), body: new El(), createElement: () => new El(), getElementById: (id) => (id === 'tip-stack' ? surface : null), addEventListener() {}, removeEventListener() {}, pointerLockElement: null, hidden: false, visibilityState: 'visible' },
  fetch: async () => ({ ok: false, status: 503, json: async () => null, text: async () => '' }),
});

const [{ mountGuide }, { Tips }] = await Promise.all([import('../src/ui/phone/tipsguide.js'), import('../src/ui/tips.js')]);
const open = (topic) => { const el = new El(); mountGuide(el, topic); return el; };
const fresh = (seen) => { localStorage.clear(); if (seen) localStorage.setItem('ubcsim.tips', JSON.stringify(seen)); };
const LOCKED = { fabled: 'Fight a Fabled', ambush: 'Survive an ambush' };
let failed = 0;
const check = (what, fn) => { try { fn(); console.log('ok   ' + what); } catch (e) { failed++; console.log('FAIL ' + what + ': ' + e.message); } };

check('locked topics are hidden from the index, as a count', () => {
  fresh();
  const html = open().innerHTML;
  for (const title of Object.values(LOCKED)) assert.ok(!html.includes(title), title + ' listed');
  assert.ok(!html.includes('data-topic="fabled"'));
  assert.match(html, /tg-locked.*?2 locked/);
  for (const title of ['Make a perfect cast', 'Hunt with the Predator Rig', 'Haul with the Heavy-Line Rod', 'Double up with the Twin Rig', 'Drag the harbour with the Dredge Rod', 'Lock what you keep']) assert.ok(html.includes(title), title + ' locked');
});

check('no readable topic names the Fabled', () => {
  fresh();
  const ids = [...open().innerHTML.matchAll(/data-topic="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length > 50);
  for (const id of ids) assert.ok(!/fabled/i.test(open(id).innerHTML.replace(/data-scene="[^"]*"/g, '')), id + ' names the Fabled');
});

check('opening a locked topic shows the index, not the article', () => {
  fresh();
  for (const id of Object.keys(LOCKED)) {
    const el = open(id);
    assert.ok(!el.innerHTML.includes('tg-detail'), id + ' opened');
    assert.ok(!el.innerHTML.includes(LOCKED[id]), id + ' title shown');
    assert.deepEqual(el.events, []);
  }
  assert.ok(open('reel').innerHTML.includes('Land a running fish'));
});

check('a tip shown in play unlocks its topic', () => {
  fresh();
  const tips = new Tips(() => {});
  tips.active = 'other';
  tips.show('fabled');
  assert.ok(!open('fabled').innerHTML.includes('Fight a Fabled'), 'a tip that never showed unlocks nothing');
  tips.active = null;
  tips.show('fabled');
  assert.ok(open('fabled').innerHTML.includes('Fight a Fabled'));
  assert.ok(!open().innerHTML.includes('tg-locked'), 'the Fabled tip also unlocks the ambush topic');
  tips.hide();
});

check('the ambush topic unlocks from the Legendary or Fabled tip', () => {
  fresh({ legend: 1 });
  assert.ok(open('ambush').innerHTML.includes('Survive an ambush'));
  fresh({ fabled: 1 });
  assert.ok(open('ambush').innerHTML.includes('Survive an ambush'));
});

check('tips seen before the shown list existed stay unlocked', () => {
  fresh({ fabled: 1 });
  const html = open().innerHTML;
  for (const title of Object.values(LOCKED)) assert.ok(html.includes(title), title + ' locked');
  assert.ok(!html.includes('tg-locked'));
});

check('Reset tips does not relock', () => {
  fresh();
  const tips = new Tips(() => {});
  tips.show('fabled');
  tips.reset();
  assert.deepEqual(JSON.parse(localStorage.getItem('ubcsim.tips')), {});
  assert.ok(open('fabled').innerHTML.includes('Fight a Fabled'));
});

if (failed) process.exit(1);
process.exit(0);
