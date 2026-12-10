// A preview pose takes the arms from a held object (player/held.js, ctx.posing): while the Closet poses your avatar
// the phone-holding weight goes to zero and the phone prop hides, and both come back when the preview ends. Real Held
// with a recording avatar. main.js must wire posing to the Closet's preview.
// node tools/held-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
try { globalThis.navigator ??= { userAgent: '', maxTouchPoints: 0 }; } catch { /* Node's own navigator */ }

const { Held } = await import('../src/player/held.js');
let posing = false, last = null;
const avatar = {
  prop: null,
  attachToHands(prop, pose, w) { this.prop = prop; last = { pose, w, shown: w > 0.05 }; },
  detachFromHands() { this.prop = null; last = null; },
};
const root = { hidden: true, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} };
const held = new Held({ avatar, player: {}, lock() {}, release() {}, blocked: () => false, posing: () => posing });
held.register({ id: 'phone', prop: 'phone', pose: 'phone', taps: true, free: true, root });
assert.ok(held.open('phone'), 'the phone opens');
held.flat = false;
const run = (s) => { for (let k = 0; k < s * 60; k++) held.update(1 / 60); };

run(1);
assert.equal(last.pose, 'phone');
assert.ok(Math.abs(last.w - 1) < 1e-9 && last.shown, 'the avatar holds the phone when no pose is previewed');
posing = true;
run(1);
assert.equal(held.grip, 0, 'the phone layer weight is zero while a preview pose is active');
assert.ok(last.w === 0 && !last.shown, 'the avatar gets that weight and the phone prop hides');
run(5);
assert.equal(last.w, 0, 'and it stays zero for as long as the preview lasts');
posing = false;
run(1);
assert.ok(Math.abs(last.w - 1) < 1e-9 && last.shown, 'the holding arm and the phone return when the preview ends');
posing = true;
run(1);
held.close();
run(1);
assert.equal(last, null, 'leaving the phone puts it away');
posing = false;
held.open('phone');
held.flat = false;
run(1);
assert.ok(Math.abs(last.w - 1) < 1e-9, 'and it is held again the next time it opens');

assert.match(fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8'), /posing: \(\) => !!selfie,/, 'main.js gives Held the Closet preview as ctx.posing');
console.log('held-check: ok');
