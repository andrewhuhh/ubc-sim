import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mock } from 'node:test';
import { setMaxListeners } from 'node:events';

const memory = new Map([['ubcsim.tips', '{"old":1,"planting":1}']]);
globalThis.localStorage = { getItem: (k) => memory.get(k), setItem: (k, v) => memory.set(k, v) };
globalThis.location = { search: '' };
const win = new EventTarget();
setMaxListeners(40, win);
globalThis.addEventListener = win.addEventListener.bind(win);
let card = null;
const host = { isConnected: true, hidden: false, closest() { return this.hidden; }, append(el) { card = el; } };
globalThis.document = {
  addEventListener() {},
  body: { classList: { contains: () => false } },
  getElementById: () => host,
  createElement: (tag) => tag === 'canvas' ? { getContext: () => new Proxy({}, { get: () => () => {} }) }
    : { style: { setProperty(k, v) { this[k] = v; } }, removeAttribute(k) { delete this[k]; }, setAttribute(k, v) { this[k] = v; }, remove() { card = null; }, addEventListener(type, fn) { this[type] = fn; } },
};
const { Tips } = await import('../src/ui/tips.js');
const opened = [];
const tips = new Tips((id) => opened.push(id));
const click = (link) => card.click({ target: { closest: () => link }, stopPropagation() {} });
const seen = () => JSON.parse(memory.get('ubcsim.tips'));

tips.show('planting', host);
tips.show('flashlight');
assert.equal(card, null, 'saved nudges and retired ids stay silent');
host.hidden = true;
tips.show('liars', host);
host.hidden = false;
document.hidden = true;
tips.show('cast');
document.hidden = false;
assert.deepEqual(seen(), { old: 1, planting: 1 }, 'unseen contexts do not consume their hint');

tips.show('cast');
assert.equal(tips.active, 'cast');
assert.deepEqual(seen(), { old: 1, planting: 1, cast: 1 }, 'first display is durable before any close');
const reload = new Tips(() => assert.fail());
reload.show('cast');
assert.equal(reload.active, null, 'reloading before manual dismissal does not replay');
tips.show('liars', host);
tips.hide('liars');
assert.equal(tips.active, 'cast', 'another context ending cannot dismiss this one');
tips.hide('cast');
assert.equal(card, null, 'natural exit leaves no queued hint');
tips.show('cast');
assert.equal(card, null, 'the next equip stays silent');
tips.show('liars', host);
click(true);
assert.deepEqual(opened, ['liars'], 'the guide link carries the current topic');
assert.equal(card, null);
tips.reset();
assert.deepEqual(seen(), {});
tips.show('planting', host);
click(false);
assert.equal(card, null, 'manual dismissal closes without opening the guide');
assert.deepEqual(opened, ['liars']);
tips.show('planting', host);
assert.equal(card, null);

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export function resolve(s,c,n){return n(s==="three"?' + JSON.stringify(three) + ':s,c)}'));
mock.timers.enable({ apis: ['setTimeout'] });
tips.reset();
tips.show('cast');
mock.timers.tick(1000);
tips.hide('cast');
tips.show('liars', host);
assert.equal(card['data-timed'], '');
assert.equal(card.style['--ui-drain'], '8000ms');
mock.timers.tick(7999);
assert.equal(tips.active, 'liars', 'an earlier nudge cannot shorten the next countdown');
mock.timers.tick(1);
assert.equal(card, null, 'the nudge closes when its meter runs out');
tips.show('liars', host);
assert.equal(card, null, 'timed dismissal does not rearm the lesson');
mock.timers.reset();

globalThis.window = globalThis;
document.body.classList.remove = () => {};
const { Fishing } = await import('../src/activities/fishing/fishing.js');
const { Farming } = await import('../src/activities/farm/farming.js');
const { Festival } = await import('../src/activities/venues/festival.js');
const { TouchControls } = await import('../src/ui/touch.js');
const ctx = { tips, player: { pos: { x: 0, z: 0 } }, cam: { yaw: 0 }, camera: { position: { distanceTo: () => 10 }, fov: 70 }, state: () => 'play', paintball: { releaseFire() {} }, resume() {} };
const fishing = Object.assign(Object.create(Fishing.prototype), {
  ctx, equipped: true, state: 'idle', t: 0, gear: 'bait', aim: { position: { set() {} }, scale: { setScalar() {} }, material: { color: { set() {} } } }, isWater: () => true, surface: () => 0, view: {}, el: { card: { hidden: true } }, board: { update() {} },
  zone: {}, findZone() { return this.zone; }, updateRings() {}, updateRemote() {}, updateRig() {}, updateHud() {},
  cast() { this.setState('flight'); },
});
ctx.fishing = fishing;
const tick = () => fishing.update(0.016);
const button = () => {
  const b = new EventTarget(), classes = new Set();
  b.classList = { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) };
  return b;
};
const jump = button(), web = button();
host.addEventListener = () => {};
const keys = [];
const touch = Object.assign(Object.create(TouchControls.prototype), {
  ctx, root: { classList: { contains: () => fishing.equipped } }, btns: { jump, sling: web }, zone: host, ctxEl: host, looks: new Map(),
  key: (code, type) => keys.push([code, type]),
});
touch.bind();
const pointer = (type) => jump.dispatchEvent(Object.assign(new Event(type), { pointerId: 7 }));

tips.reset();
tips.show('cast');
pointer('pointerdown');
tick();
assert.equal(fishing.state, 'charge');
assert.equal(tips.active, null, 'beginning the cast retires the equip nudge');
tick();
assert.equal(fishing.state, 'charge', 'touch holds the charge');
pointer('pointerup');
tick();
assert.equal(fishing.state, 'flight', 'releasing the rod launches the cast');
for (const cancel of ['pointercancel', 'lostpointercapture', 'blur', 'pointercancel-before-tick']) {
  fishing.setState('idle');
  pointer('pointerdown');
  if (cancel !== 'pointercancel-before-tick') tick();
  if (cancel === 'blur') win.dispatchEvent(new Event('blur'));
  else pointer(cancel.split('-')[0]);
  tick();
  assert.equal(fishing.state, 'idle', cancel + ' releases the rod without throwing a cast');
}
assert.equal(keys.some(([, type]) => type === 'keydown'), false, 'the rod never synthesises a key press');
keys.length = 0;
fishing.equipped = false;
pointer('pointerdown');
pointer('pointerup');
assert.deepEqual(keys, [['Space', 'keydown'], ['Space', 'keyup']], 'without the rod the button still jumps');
const presses = [];
ctx.sling = (on) => presses.push(on);
keys.length = 0;
web.dispatchEvent(new Event('pointerdown'));
web.dispatchEvent(new Event('pointerup'));
web.dispatchEvent(new Event('pointerdown'));
web.dispatchEvent(new Event('pointercancel'));
assert.deepEqual(presses, [true, false, true, false]);
assert.deepEqual(keys, [], 'the touch web button is independent of keyboard bindings');

tips.show('planting', host);
Farming.prototype.leave.call({ ctx });
assert.equal(tips.active, null, 'closing the cabinet retires its nudge');
tips.show('liars', host);
Festival.prototype.close.call({ ctx, active: {}, hover: {}, rail: { hide() {} } });
assert.equal(tips.active, null, 'leaving the table retires bidding');

const { Traverse } = await import('../src/player/traverse.js');
const { PerspectiveCamera, Vector3, Mesh } = await import(three);
const camera = new PerspectiveCamera(70, 1, 0.1, 100);
globalThis.innerWidth = globalThis.innerHeight = 500;
const slinger = () => Object.assign(Object.create(Traverse.prototype), {
  ctx: { settings: { fun: true }, state: () => 'play', indoors: () => false, physics: { segmentBlocked: () => 1 } },
  P: { pos: new Vector3(), vel: new Vector3() }, anchors: [0, 6, -15], grid: new Map(), refs: new Map(), target: -1,
  pickAt: Infinity, ring: new Mesh(), line: {}, puff: { update() {} }, tumble: { release() {} }, stats() {}, lipHint() {}, playThwip() {},
});
const aim = (s) => { s.pick(camera); s.update(0, camera); };
const sling = slinger();
aim(sling);
sling.attach();
assert.equal(memory.has('ubcsim.slingUses'), false, 'a miss does not count');
sling.grid.set(sling.key(0, -1), [0]);
for (let i = 1; i <= 3; i++) {
  aim(sling);
  assert.ok(sling.slingEl && !sling.slingEl.hidden, 'the target is labelled before grapple ' + i);
  assert.equal(sling.slingEl.textContent, 'X / RMB');
  sling.attach();
  assert.equal(memory.get('ubcsim.slingUses'), String(i));
  sling.release(false);
}
aim(sling);
assert.ok(sling.ring.visible && sling.slingEl.hidden, 'the ring remains but its label retires');
const resumed = slinger();
resumed.grid = sling.grid;
aim(resumed);
assert.ok(resumed.ring.visible && !resumed.slingEl, 'a new session keeps the label retired');

globalThis.getComputedStyle = () => ({ getPropertyValue: () => '0ms' });
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
const { bindings: Keys } = await import('../src/core/bindings.js');
const toasts = [];
const stack = { isConnected: true, append(el) { el.querySelector = () => ({}); el.remove = () => toasts.splice(toasts.indexOf(el), 1); toasts.push(el); } };
const passiveRun = (settings = { fun: false }, now = {}) => {
  const t = new Tips((id) => opened.push(id));
  const run = { t, quiet: false, clock: 0, log: [], settings };
  t.watch({ playing: () => true, quiet: () => run.quiet, onFoot: () => true, pos: () => ({ x: 0, z: 0 }), settings, now, host: () => stack });
  run.play = async (seconds) => {
    for (const end = run.clock + seconds - 1e-6; run.clock < end;) {
      t.tick(0.1);
      mock.timers.tick(100);
      await Promise.resolve();
      run.clock = Math.round((run.clock + 0.1) * 10) / 10;
      assert.ok(toasts.length <= 1, 'at most one passive tip at a time');
      const el = toasts[0];
      if (el && !run.log.some((l) => l.el === el)) run.log.push({ el, at: run.clock, text: el.innerHTML.replace(/^<svg.*?<\/svg>/, '').replace(/<button[^>]*class="ui-x[^]*$/, '') });
    }
  };
  return run;
};
const press = (code) => win.dispatchEvent(Object.assign(new Event('keydown'), { code }));

memory.set('ubcsim.tips', '{}');
let run = passiveRun();
await run.play(30);
assert.deepEqual(run.log.map((l) => [Math.round(l.at), l.text]), [
  [5, '<p>Press <kbd data-act="view">F</kbd> to cycle between POVs</p>'],
  [15, '<p>Hold <kbd data-act="sprint">Shift</kbd> to sprint</p>'],
  [25, '<p>Press <kbd data-act="fun">Z</kbd> to turn on fun movement mode</p>'],
], 'the POV tip fires 5 s after spawn, sprint at 15 s and fun mode at 25 s');
assert.equal(run.log[0].el.style['--ui-drain'], '6000ms', 'passive tips run the autoclose meter for 6 s');
assert.ok(run.log[0].el.className.includes('ui-nudge'), 'passive tips use the bare kit nudge');
await run.play(1);
assert.equal(toasts.length, 0, 'each tip closes itself after 6 s');
assert.deepEqual(seen(), { pov: 1, sprint: 1, funmode: 1 });
run = passiveRun();
await run.play(40);
assert.deepEqual(run.log, [], 'a new session never repeats a seen tip');

memory.set('ubcsim.tips', '{}');
run = passiveRun();
run.quiet = true;
await run.play(30);
assert.deepEqual(run.log, [], 'nothing shows over an open menu');
run.quiet = false;
await run.play(13);
assert.deepEqual(run.log.map((l) => Math.round(l.at)), [30, 36, 42], 'tips that came due behind a menu queue one after another');
assert.ok(run.log[0].text.includes('POVs') && run.log[1].text.includes('sprint') && run.log[2].text.includes('fun movement'));

memory.set('ubcsim.tips', '{}');
run = passiveRun();
await run.play(5.2);
run.quiet = true;
await run.play(1);
run.quiet = false;
await run.play(0.2);
assert.equal(run.log.filter((l) => l.text.includes('POVs')).length, 2, 'a tip a menu interrupts early comes back once the menu closes');
await run.play(17);

memory.set('ubcsim.tips', '{}');
document.querySelectorAll = () => [];
Keys.set('fun', 0, 'KeyV');
run = passiveRun();
press('KeyF');
await run.play(30);
assert.deepEqual(run.log.map((l) => l.text), ['<p>Hold <kbd data-act="sprint">Shift</kbd> to sprint</p>', '<p>Press <kbd data-act="fun">V</kbd> to turn on fun movement mode</p>'], 'the key label follows a rebind, and pressing the view key first retires the POV tip');
await run.play(7);
Keys.reset();

memory.set('ubcsim.tips', '{}');
run = passiveRun({ fun: true });
await run.play(30);
assert.deepEqual(run.log.map((l) => l.text.includes('fun movement')), [false, false], 'fun mode already on retires its tip');
assert.deepEqual(seen(), { pov: 1, sprint: 1, funmode: 1 });
await run.play(7);

memory.set('ubcsim.tips', '{}');
run = passiveRun();
press('ShiftLeft');
await run.play(30);
assert.equal(run.log.some((l) => l.text.includes('sprint')), false, 'sprinting before the tip shows disqualifies it');
assert.equal(seen().sprint, 1, 'a disqualified tip is saved as seen');
await run.play(7);

const { stat } = await import('../src/core/stats.js');
memory.set('ubcsim.tips', '{}');
stat('blackjack.hand');
run = passiveRun();
await run.play(530);
assert.deepEqual(run.log.map((l) => [Math.round(l.at), l.text.replace(/<[^>]+>/g, '')]), [
  [5, 'Press F to cycle between POVs'], [15, 'Hold Shift to sprint'], [25, 'Press Z to turn on fun movement mode'], [45, 'Press B to summon your bicycle'], [90, 'Hold Ctrl to emote'],
  [210, 'Head to the sea and catch some fish'], [330, 'Head to UBC Farm to harvest some crops'], [450, 'Head to a nearby seed cabinet and start growing'],
], 'location tips wait two minutes after the last tip, and a blackjack hand already played retires its tip');
assert.equal(seen().blackjack, 1);
await run.play(7);

memory.set('ubcsim.tips', JSON.stringify({ pov: 1, sprint: 1, funmode: 1, bike: 1 }));
const live = { running: false, sliding: false, carNear: false };
run = passiveRun({ fun: false }, { running: () => live.running, sliding: () => live.sliding, carNear: () => live.carNear });
await run.play(10);
assert.deepEqual(run.log, [], 'contextual tips wait for their moment');
live.running = true;
await run.play(1);
assert.deepEqual(run.log.map((l) => l.text), ['<p>Press <kbd data-act="crouch">C</kbd> while running to slide</p>'], 'the slide tip shows while running, with its bound key');
live.running = false;
live.carNear = true;
live.sliding = true;
await run.play(7);
assert.equal(run.log[1]?.text, '<p>Press <kbd data-act="interact">E</kbd> by a car door to drive around</p>', 'the car tip shows by a drivable car');
assert.deepEqual(seen(), { pov: 1, sprint: 1, funmode: 1, bike: 1, blackjack: 1, slide: 1, car: 1 });
await run.play(7);

memory.set('ubcsim.tips', JSON.stringify({ pov: 1, sprint: 1, funmode: 1, bike: 1 }));
live.carNear = false;
live.running = true;
run = passiveRun({ fun: false }, { running: () => live.running, sliding: () => live.sliding, carNear: () => live.carNear });
await run.play(5);
assert.deepEqual(run.log, [], 'sliding before the tip shows disqualifies it');
assert.equal(seen().slide, 1);
await run.play(7);

memory.set('ubcsim.tips', JSON.stringify({ pov: 1, sprint: 1, funmode: 1, bike: 1, slide: 1, car: 1 }));
stat('shop.sold.fish');
run = passiveRun();
await run.play(1);
assert.equal(seen().sellfish, 1, 'a fish already sold retires the sell tip before any catch');
assert.equal(seen().sellmushroom, undefined);
mock.timers.reset();

console.log('tips-check: OK');
