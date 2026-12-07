// The cinematic-mode nudge and touch cinematic mode (ui/cinetrigger.js, ui/cinematic.js): the three triggers and the
// resets that keep each one continuous (landing, leaving the vehicle, a new fishing session), that the nudge shows at
// most once in total, and that using cinematic mode disqualifies it for good. Then, with the real Hud and Cinematic on a
// stand-in DOM, that pressing the hide UI key saves the flag and keeps the nudge away, that the desktop nudge names the
// bound key, and (re-run with ?touch=1) that the touch pill turns the mode on, the corner chip shows, Esc restores the
// UI through the Esc stack and the chip goes. Both platforms: Esc leaves hide UI first, and critical notices are tagged
// .ui-crit, which hide UI keeps on screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const touch = process.argv.includes('--touch');

// A stand-in DOM: just what Hud, Cinematic, escape.js and the kit touch.
const listeners = {};
const on = (type, fn) => (listeners[type] ??= []).push(fn);
const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
const classes = () => {
  const s = new Set();
  return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), toggle: (c, force = !s.has(c)) => (force ? s.add(c) : s.delete(c), force) };
};
const element = (tag = 'div') => {
  const el = {
    tagName: tag.toUpperCase(), style: { setProperty() {} }, dataset: {}, classList: classes(), children: [], hidden: false, isConnected: true,
    firstElementChild: { textContent: '' }, textContent: '', html: '', offsetWidth: 0, events: {},
    get innerHTML() { return el.html; }, set innerHTML(v) { el.html = v; el.children = Array.from(v.matchAll(/<button/g), () => element('button')); },
    set className(v) { v.split(' ').filter(Boolean).forEach((c) => el.classList.add(c)); }, get className() { return ''; },
    get firstChild() { return el.children[0] ?? element(); }, get lastChild() { return el.children.at(-1) ?? element(); },
    append(...c) { for (const x of c) { el.children.push(x); x.parent = el; } }, remove() { const p = el.parent; if (p) p.children.splice(p.children.indexOf(el), 1); el.parent = null; },
    addEventListener(type, fn) { (el.events[type] ??= []).push(fn); }, click() { (el.events.click || []).forEach((fn) => fn({ stopPropagation() {}, target: el })); },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, closest: () => null, matches: () => false, replaceChildren(...c) { el.children = [...c]; }, insertAdjacentHTML() {},
  };
  return el;
};
const byId = new Map();
const store = new Map();
Object.assign(globalThis, {
  location: new URL('http://localhost/' + (touch ? '?touch=1' : '?touch=0')),
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: () => null, length: 0 },
  addEventListener: on,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  document: {
    body: element('body'), documentElement: element('html'), hidden: false, pointerLockElement: null,
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, Object.assign(element(), { id })); return byId.get(id); },
    createElement: element, createTextNode: (t) => ({ textContent: t }), addEventListener() {}, querySelector: () => null, hasFocus: () => true,
  },
});

const { CineTrigger, CINE, STORE } = await import('../src/ui/cinetrigger.js');
const memory = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? structuredClone(m.get(k)) : d), set: (k, v) => m.set(k, structuredClone(v)) }; };
const F = { air: false, driving: false, fishing: false, casting: false };
const run = (t, facts, s, dt = 1 / 60) => { let met = null; for (let i = 0; i < Math.round(s / dt); i++) met = t.tick({ ...F, ...facts }, dt) || met; return met; };

if (!touch) {
  // Airborne: 15 s continuously; landing restarts it.
  let t = new CineTrigger(memory());
  assert.equal(run(t, { air: true }, CINE.airS - 0.5), null, 'air: not before 15 s');
  t.tick(F, 1 / 60);
  assert.equal(run(t, { air: true }, CINE.airS - 0.5), null, 'air: landing restarts the count');
  assert.equal(run(t, { air: true }, 0.6), 'air', 'air: 15 s continuous meets it');

  // Driving: 10 s continuously; leaving the vehicle restarts it.
  t = new CineTrigger(memory());
  assert.equal(run(t, { driving: true }, CINE.driveS - 0.5), null, 'drive: not before 10 s');
  t.tick(F, 1 / 60);
  assert.equal(run(t, { driving: true }, CINE.driveS - 0.5), null, 'drive: leaving the vehicle restarts the count');
  assert.equal(run(t, { driving: true }, 0.6), 'drive', 'drive: 10 s continuous meets it');

  // Fishing: the 2nd cast of one session (rod out to rod away); a long flight is one cast; a new session restarts it.
  t = new CineTrigger(memory());
  assert.equal(run(t, { fishing: true }, 2), null, 'fish: rod out, no cast');
  assert.equal(run(t, { fishing: true, casting: true }, 1.2), null, 'fish: the 1st cast (a long flight counts once)');
  assert.equal(run(t, { fishing: true }, 5), null, 'fish: waiting after the 1st cast');
  run(t, {}, 0.5);
  assert.equal(run(t, { fishing: true, casting: true }, 0.6), null, 'fish: a new session restarts the count');
  run(t, { fishing: true }, 3);
  assert.equal(run(t, { fishing: true, casting: true }, 0.6), 'fish', 'fish: the 2nd cast of a session meets it');

  // Once in total: after it shows, no trigger meets again, also after a reload.
  const saved = memory();
  t = new CineTrigger(saved);
  assert.equal(run(t, { air: true }, CINE.airS + 1), 'air');
  t.shown();
  assert.equal(run(t, { driving: true }, CINE.driveS + 1), null, 'once: no second trigger after it showed');
  t = new CineTrigger(saved);
  assert.equal(t.done, true, 'once: saved');
  assert.equal(run(t, { fishing: true, casting: true }, 1) ?? run(t, { fishing: true }, 1) ?? run(t, { fishing: true, casting: true }, 1), null, 'once: no fishing trigger after a reload');

  // Disqualified: having used cinematic mode keeps every trigger away, saved across a reload.
  const used = memory();
  t = new CineTrigger(used);
  t.used();
  assert.equal(run(t, { air: true }, CINE.airS + 1), null, 'used: air never meets');
  assert.equal(run(t, { driving: true }, CINE.driveS + 1), null, 'used: drive never meets');
  assert.deepEqual(new CineTrigger(used).saved, { used: 1 }, 'used: saved');
  t.reset();
  assert.equal(t.air + t.drive + t.casts, 0, 'reset: every count restarts');
}

// The real Hud and Cinematic.
const { Hud } = await import('../src/ui/hud.js');
const { Cinematic } = await import('../src/ui/cinematic.js');
const { bindings: K } = await import('../src/core/bindings.js');
const body = document.body.classList;
const P = { grounded: true, climbing: false, swimming: false, driving: null, riding: false, seat: null, vel: { x: 0, y: 0, z: 0 } };
const host = document.getElementById('tip-stack');
const tips = { active: null, toast: null, crowded: () => false };
let cine = null;
const hud = new Hud({ mp: { net: { peers: new Map() } }, player: P, avatar: { tag: { material: {} } }, settings: {}, save() {}, state: () => 'play', mark() {}, onUi: (v) => cine.changed(v) });
cine = new Cinematic({ hud, tips, player: P, fishing: { equipped: false, state: 'off' }, drone: { on: false }, playing: () => true, busy: () => false, host: () => host, close() {} });
const frames = (s, dt = 1 / 30) => { for (let i = 0; i < Math.round(s / dt); i++) cine.update(dt); };
const key = (code) => fire('keydown', { code, key: code, repeat: false, target: document.body, preventDefault() {}, stopImmediatePropagation() {} });
const saved = () => JSON.parse(store.get('ubcsim.' + STORE) ?? '{}');

if (!touch) {
  P.grounded = false;
  frames(CINE.airS - 1);
  assert.equal(host.children.length, 0, 'desktop: no nudge before 15 s airborne');
  tips.active = 'cast';
  frames(2);
  assert.equal(host.children.length, 0, 'desktop: waits while a first-time tip shows');
  tips.active = null;
  frames(0.1);
  assert.equal(host.children.length, 1, 'desktop: the nudge shows once the tip has gone');
  assert.match(host.children[0].innerHTML, new RegExp('<kbd[^>]*>F1</kbd> Cinematic mode'), 'desktop: it names the bound hide UI key');
  assert.deepEqual(saved(), { shown: 1 }, 'desktop: saved as shown');
  key(K.code('hideUi'));
  assert.equal(body.contains('ui-off'), true, 'desktop: the hide UI key hides the UI');
  assert.deepEqual(saved(), { shown: 1, used: 1 }, 'desktop: the key press is saved');
  key(K.code('hideUi'));
  assert.equal(body.contains('ui-off'), false, 'desktop: and shows it again');

  // Desktop seams: Esc leaves hide UI first (the Esc stack), then does what it did before; critical notices still show.
  const { setEscBase } = await import('../src/core/escape.js');
  let based = 0;
  setEscBase(() => { based++; });
  key(K.code('hideUi'));
  key('Escape');
  assert.equal(body.contains('ui-off'), false, 'desktop: the first Esc shows the UI again');
  assert.equal(based, 0, 'desktop: and does nothing else');
  key('Escape');
  assert.equal(based, 1, 'desktop: the next Esc does what Esc did before (Settings)');
  key(K.code('hideUi'));
  key(K.code('hideUi'));
  key('Escape');
  assert.equal(based, 2, 'desktop: F1 off again leaves no Esc entry behind');
  const [{ Notices, callNote, friendNote }, { fillToast }] = await Promise.all([import('../src/ui/notices.js'), import('../src/ui/toast.js')]);
  const toastEl = document.getElementById('toast');
  const notices = new Notices({ phone: { ctx: {}, notify() {}, renderNotes() {} }, el: toastEl, toast: (text) => fillToast(toastEl, text), out: () => false, open() {} });
  notices.post(callNote({ call: { phase: 'ringing' } }, 'Maya is calling'));
  assert.equal(toastEl.classList.contains('ui-crit'), true, 'an incoming call is a critical notice');
  notices.post(friendNote({ relation: () => 'incoming', isFriend: () => false }, { code: 'x', name: 'Theo' }));
  assert.equal(toastEl.classList.contains('ui-crit'), false, 'a friend request is not');
  fillToast(toastEl, 'Caught a coho');
  assert.equal(toastEl.classList.contains('ui-crit'), false, 'a plain toast is not');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const hide = css.split('\n').find((l) => l.startsWith('body.ui-off') && l.includes('#hud >'));
  assert.match(hide, /#hud > :not\(#chat\)[^,]*:not\(\.ui-crit\)/, 'hide UI keeps .ui-crit on screen');
  assert.equal(/body\.ui-off[^{]*\.ui-crit[^{]*\{[^}]*display:\s*none/.test(css.replace(hide, '')), false, 'no rule hides .ui-crit under hide UI on either platform');
  store.clear();
  cine.trigger.saved = {};
  host.children.length = 0;
  key(K.code('hideUi'));
  key(K.code('hideUi'));
  assert.deepEqual(saved(), { used: 1 }, 'desktop: pressing hide UI before any nudge disqualifies it');
  P.grounded = true;
  P.driving = {};
  frames(CINE.driveS + 2);
  assert.equal(host.children.length, 0, 'desktop: no nudge once disqualified');
  assert.equal(byId.has('cine-chip'), false, 'desktop: no touch chip');
} else {
  const chip = document.body.children.find((el) => el.id === 'cine-chip');
  assert.ok(chip, 'touch: the corner chip is built');
  assert.equal(chip.hidden, true, 'touch: hidden while the UI shows');
  P.driving = {};
  frames(CINE.driveS + 0.2);
  assert.equal(host.children.length, 1, 'touch: the nudge shows after 10 s driving');
  const pill = host.children[0].children[0];
  assert.equal(pill.textContent, 'Cinematic mode', 'touch: a pill');
  pill.click();
  assert.equal(body.contains('ui-off'), true, 'touch: the pill turns cinematic mode on');
  assert.deepEqual(saved(), { shown: 1, used: 1 }, 'touch: using it is saved');
  cine.update(1 / 30);
  assert.equal(chip.hidden, false, 'touch: the chip shows in cinematic mode');
  assert.equal(chip.classList.contains('dim'), false, 'touch: at full strength first');
  await new Promise((r) => setTimeout(r, 2100));
  assert.equal(chip.classList.contains('dim'), true, 'touch: it fades after 2 s');
  fire('pointerdown', { target: document.body });
  assert.equal(chip.classList.contains('dim'), false, 'touch: any tap shows it again');
  key('Escape');
  assert.equal(body.contains('ui-off'), false, 'touch: Esc restores the UI');
  cine.update(1 / 30);
  assert.equal(chip.hidden, true, 'touch: the chip goes with it');
  key('Escape');
  cine.enter();
  cine.update(1 / 30);
  fire('pointerdown', { target: chip });
  chip.click();
  assert.equal(body.contains('ui-off'), false, 'touch: tapping the chip restores the UI');
  cine.enter();
  chip.classList.add('dim');
  fire('pointerdown', { target: chip });
  chip.click();
  assert.equal(body.contains('ui-off'), true, 'touch: a tap on the faded chip only shows it');
  fire('pointerdown', { target: chip });
  chip.click();
  assert.equal(body.contains('ui-off'), false, 'touch: the next tap restores the UI');
}

if (!touch) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--touch'], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(r.stdout + r.stderr);
    process.exit(1);
  }
  console.log('cinematic-check: triggers, once in total, disqualify, desktop key, Esc and critical notices, touch mode ok');
}
process.exit(0);
