// Esc goes to the innermost open UI. A UI pushes its close function when it opens and pops it when it
// closes; Esc runs the newest one, and an entry that returns false passes Esc to the one below. The base
// (Settings) runs only when nothing else takes it. A focused text field counts as innermost and only loses
// focus. This module's listener is registered at import, ahead of every other keydown listener.
const stack = [];
let base = null;
let ours = false;
let lockEscAt = -1e9;

export function pushEsc(fn) {
  popEsc(fn);
  stack.push(fn);
}

export function popEsc(fn) {
  const i = stack.lastIndexOf(fn);
  if (i >= 0) stack.splice(i, 1);
}

export function setEscBase(fn) {
  base = fn;
}

// The browser's own Esc only releases pointer lock, and that release counts as the Esc: one press closes the
// innermost UI or, with nothing open, opens Settings. lockEscAt keeps the same press from running twice when
// the keydown also arrives.
export function escape() {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i]() !== false) return;
  base?.();
}

export function unlockPointer() {
  if (!document.pointerLockElement) return;
  ours = true;
  document.exitPointerLock();
}

const TEXT = new Set(['text', 'search', 'email', 'password', 'number', 'url', 'tel']);
const isField = (t) => t?.tagName === 'TEXTAREA' || (t?.tagName === 'INPUT' && TEXT.has(t.type));

addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (isField(e.target)) return e.target.blur();
  if (performance.now() - lockEscAt < 500) return;
  if (document.pointerLockElement) lockEscAt = performance.now();
  escape();
}, true);

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) return;
  if (ours) return void (ours = false);
  if (performance.now() - lockEscAt < 500 || !document.hasFocus()) return;
  lockEscAt = performance.now();
  escape();
});
