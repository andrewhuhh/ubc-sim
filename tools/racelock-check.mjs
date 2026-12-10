// Race lock check: a car racer's exit prompt (activities/races/meets.js seatTarget, through core/interact.js PressHold).
// During the race the vehicle prompt is hidden; the interact key going down shows "Hold E to exit vehicle and abandon
// race" for PEEK ms from the press, and it stays up while the key is held; a tap does nothing, and holding through LEAVE_HOLD quits the
// race and gets out. Before the countdown and after the finish there is no lock.
// node tools/racelock-check.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));
const mem = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
let clock = 1000;
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const { Meets, PEEK } = await src('activities/races/meets.js');
const { PressHold } = await src('core/interact.js');
const { LEAVE_HOLD } = await src('ui/leave.js');

let exited = 0, stopped = null;
const driving = { it: { T: { kind: 'coupe' }, loan: true }, idx: 0, exit: () => { exited++; } };
const P = { driving };
const meets = Object.create(Meets.prototype);
Object.assign(meets, { ctx: { player: P, toast() {} }, run: null, ride: { run: null }, racing: { race: null } });
meets.stop = (text) => { stopped = text; meets.run = null; };
const press = new PressHold();
const shown = () => !!meets.seatTarget()?.prompt;
const step = (ms) => {
  clock += ms;
  return press.step(meets.seatTarget(), clock);
};

assert.equal(meets.seatTarget(), null, 'no lock outside a race');
meets.run = { route: { def: { kind: 'car' }, short: 'Grand Loop' }, phase: 'count' };
assert.ok(meets.seatLocked, 'locked from the countdown');
assert.equal(shown(), false, 'the prompt is hidden during the race');

press.down(meets.seatTarget(), clock);
assert.equal(shown(), true, 'the key going down shows the prompt');
assert.match(meets.seatTarget().prompt, /^Hold <kbd[^>]*>.+<\/kbd> to exit vehicle and abandon race$/);
step(100);
const tap = press.up(meets.seatTarget(), clock);
tap?.();
assert.equal(exited, 0, 'a tap does nothing');
assert.equal(shown(), true, 'still shown after the tap');
step(PEEK - 150);
assert.equal(shown(), true, 'shown until PEEK after the press');
step(100);
assert.equal(shown(), false, 'hidden again PEEK after the press');

meets.run.phase = 'go';
press.down(meets.seatTarget(), clock);
for (let t = 0; t < LEAVE_HOLD - 50; t += 50) assert.ok(step(50) < 1 && shown(), 'shown while held');
assert.equal(exited, 0, 'not out before LEAVE_HOLD');
step(100);
assert.equal(exited, 1, 'held through LEAVE_HOLD: out of the car');
assert.equal(stopped, 'Quit the Grand Loop', 'and out of the race first');
assert.equal(meets.seatTarget(), null, 'no lock after quitting');

meets.run = { route: { def: { kind: 'car' }, short: 'Grand Loop' }, phase: 'go' };
press.down(meets.seatTarget(), clock);
step(300);
press.cancel();
assert.equal(exited, 1, 'let go before LEAVE_HOLD: still in');
assert.equal(shown(), true, 'shown after letting go');
step(PEEK);
assert.equal(shown(), false, 'and hidden PEEK after the press');
meets.run.phase = 'wait';
assert.equal(meets.seatTarget(), null, 'no lock after the finish');
console.log('racelock-check: ok');
