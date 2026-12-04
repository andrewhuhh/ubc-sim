// The Esc state table (docs/ARCHITECTURE.md, Esc): every state x input cell core/escape.js owns, including
// both orders of a pointer-lock release and its keydown. Also checks that no module reads Esc or releases the
// pointer behind the stack's back.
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
const release = () => { document.pointerLockElement = null; doc.forEach((fn) => fn()); };
// A locked player's Esc: the browser releases the pointer and may or may not send the keydown, before or after.
const lockedEsc = (order) => {
  document.pointerLockElement = {};
  if (order === 'key-first') press();
  release();
  if (order === 'release-first') press();
};
const settings = () => log.push('settings');
const entry = (name, passes = false) => () => { log.push(name); return passes ? false : undefined; };
const shop = entry('shop');
const phone = entry('phone');
const popup = entry('popup?', true);
setEscBase(settings);

const cell = async (name, setup, input, want) => {
  setup?.();
  await input();
  assert.deepEqual(take(), want, name);
  await settle();
};
const clear = () => { popEsc(shop); popEsc(phone); popEsc(popup); };

// Bare gameplay (nothing on the stack).
await cell('gameplay, free mouse, Esc: Settings', clear, () => press(), ['settings']);
await cell('gameplay, locked, release only: Settings', clear, () => lockedEsc('none'), ['settings']);
await cell('gameplay, locked, release then keydown: Settings once', clear, () => lockedEsc('release-first'), ['settings']);
await cell('gameplay, locked, keydown then release: Settings once', clear, () => lockedEsc('key-first'), ['settings']);
await cell('gameplay, held Esc repeats nothing', clear, () => press({ repeat: true }), []);
await cell('gameplay, release the game asked for: nothing', clear, () => { document.pointerLockElement = {}; unlockPointer(); }, []);
await cell('gameplay, release on focus loss: nothing', () => { clear(); document.focused = false; }, () => lockedEsc('none'), []);
document.focused = true;

// A UI open (any stack entry).
await cell('UI open, Esc: the newest UI closes', () => { pushEsc(shop); pushEsc(phone); }, () => press(), ['phone']);
popEsc(phone);
await cell('UI open, Esc again: the one below, not Settings', null, () => press(), ['shop']);
await cell('UI open, locked, release only: ignored (the press frees the mouse)', null, () => lockedEsc('none'), []);
await cell('UI open, locked, release then keydown: the keydown closes it once', null, () => lockedEsc('release-first'), ['shop']);
await cell('UI open, locked, keydown then release: closes it once', null, () => lockedEsc('key-first'), ['shop']);
await cell('an entry that returns false passes Esc down', () => pushEsc(popup), () => press(), ['popup?', 'shop']);
await cell('pushing again moves an entry to the top', () => pushEsc(shop), () => press(), ['shop']);
popEsc(shop);
await cell('Settings only once every entry passes', null, () => press(), ['popup?', 'settings']);
clear();

// The last UI closes on a keydown and the release lands after it: the same press, so Settings stays shut.
const closing = () => { log.push('phone'); popEsc(closing); };
await cell('UI open, keydown closes the last UI, then a release: nothing more', () => pushEsc(closing), () => lockedEsc('key-first'), ['phone']);

// Closing the phone re-locks the pointer; a held Esc's repeats then make the browser release it again. Still one press.
await cell('UI open, held Esc closes it, the re-lock is released by a repeat: nothing more', () => pushEsc(closing), async () => { press(); document.pointerLockElement = {}; await settle(); press({ repeat: true }); release(); }, ['phone']);

let blurred = false;
await cell('a text field only loses focus', null, () => press({ target: { tagName: 'INPUT', type: 'text', blur: () => { blurred = true; } } }), []);
assert.ok(blurred);

// Chat open over a held screen: Esc only leaves the chat field (chat closes on blur), the screen stays; the next Esc closes it.
blurred = false;
await cell('screen open, chat focused, Esc: chat closes, the screen stays', () => pushEsc(shop), () => press({ target: { tagName: 'INPUT', type: 'text', blur: () => { blurred = true; } } }), []);
assert.ok(blurred);
await cell('screen open, chat closed, Esc: the screen closes', null, () => press(), ['shop']);
clear();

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
