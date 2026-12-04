// Esc stack ordering: the newest UI closes first, Settings (the base) runs only when nothing else is open,
// and the browser's pointer-lock release is the Esc itself, so one press opens Settings. Also checks that no module reads Esc or
// releases the pointer behind the stack's back.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const win = [], doc = [];
globalThis.addEventListener = (type, fn) => { if (type === 'keydown') win.push(fn); };
globalThis.document = {
  pointerLockElement: null,
  focused: true,
  hasFocus() { return this.focused; },
  exitPointerLock() { this.pointerLockElement = null; doc.forEach((fn) => fn()); },
  addEventListener: (type, fn) => { if (type === 'pointerlockchange') doc.push(fn); },
};
const { pushEsc, popEsc, setEscBase, unlockPointer } = await import('../src/core/escape.js');

let log = [];
const take = () => { const r = log; log = []; return r; };
const settle = () => new Promise((r) => setTimeout(r, 550));
const press = (o = {}) => {
  const e = { code: 'Escape', repeat: false, target: null, preventDefault() {}, stopImmediatePropagation() {}, ...o };
  win.forEach((fn) => fn(e));
};
const browserUnlock = (keydown) => {
  document.pointerLockElement = {};
  if (keydown) press();
  document.pointerLockElement = null;
  doc.forEach((fn) => fn());
};
const settings = () => log.push('settings');
const shop = () => log.push('shop');
const phone = () => log.push('phone');
const popup = () => { log.push('popup?'); return false; };

setEscBase(settings);
press();
assert.deepEqual(take(), ['settings'], 'nothing open: Settings');

pushEsc(shop);
pushEsc(phone);
press();
assert.deepEqual(take(), ['phone'], 'newest UI closes first');
popEsc(phone);
press();
assert.deepEqual(take(), ['shop'], 'then the one below, not Settings');

pushEsc(popup);
press();
assert.deepEqual(take(), ['popup?', 'shop'], 'an entry that returns false passes Esc down');
pushEsc(shop);
press();
assert.deepEqual(take(), ['shop'], 'pushing again moves an entry to the top');
popEsc(shop);
press();
assert.deepEqual(take(), ['popup?', 'settings'], 'Settings only once every entry passes');
popEsc(popup);

press({ repeat: true });
assert.deepEqual(take(), [], 'a held Esc repeats nothing');

let blurred = false;
press({ target: { tagName: 'INPUT', type: 'text', blur: () => { blurred = true; } } });
assert.ok(blurred);
assert.deepEqual(take(), [], 'a text field only loses focus');

browserUnlock(false);
assert.deepEqual(take(), ['settings'], 'pointer-lock release with nothing open opens Settings');
press();
assert.deepEqual(take(), [], 'a keydown landing after the release is the same press');
await settle();
browserUnlock(true);
assert.deepEqual(take(), ['settings'], 'once, when the keydown also arrives');
await settle();

pushEsc(shop);
browserUnlock(false);
assert.deepEqual(take(), ['shop'], 'pointer-lock release closes the open UI, not Settings');
await settle();
browserUnlock(true);
assert.deepEqual(take(), ['shop'], 'once, when the keydown also arrives');
await settle();

document.pointerLockElement = {};
unlockPointer();
assert.deepEqual(take(), [], 'a release the game asked for is not an Esc');

document.focused = false;
browserUnlock(false);
assert.deepEqual(take(), [], 'losing focus is not an Esc');
document.focused = true;
popEsc(shop);

const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : f.endsWith('.js') ? [join(d, f)] : []));
const stray = [];
for (const f of files('src')) {
  if (f === join('src', 'core', 'escape.js')) continue;
  const src = readFileSync(f, 'utf8');
  if (src.includes('exitPointerLock')) stray.push(f + ': exitPointerLock, use unlockPointer');
  if (src.includes("e.code === 'Escape'") && f !== join('src', 'net', 'chat.js')) stray.push(f + ': reads Escape, use pushEsc');
}
assert.deepEqual(stray, [], 'Esc and pointer release go through core/escape.js');

console.log('escape-check: ok');
