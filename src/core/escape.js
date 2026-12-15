// Esc goes to the innermost open UI. A UI pushes its close function when it opens and pops it when it
// closes; Esc runs the newest one, and an entry that returns false passes Esc to the one below. The base
// (Settings) runs only when nothing else takes it. A focused text field counts as innermost and only loses
// focus, unless it sits inside [data-esc-close] (a dialog that is mostly that field), where Esc goes to the stack.
// This module's listener is registered at import, ahead of every other keydown listener.
//
// Only the Esc keydown drives the stack. The browser keeps a locked player's Esc to release the pointer and
// may never send the keydown, so a release the game didn't ask for counts as Esc only from bare gameplay
// (nothing on the stack): it opens the base. Every other release is ignored. The release and a keydown that
// also arrives are one press, in either order, within SAME_PRESS_MS.
const SAME_PRESS_MS = 500;
const stack = [];
let base = null;
let ours = false;
let keyAt = -1e9;
let releaseAt = -1e9;

export function pushEsc(fn) {
  popEsc(fn);
  stack.push(fn);
}

export function popEsc(fn) {
  const i = stack.lastIndexOf(fn);
  if (i >= 0) stack.splice(i, 1);
}

export const WORLD_ESC = Symbol('world');

export function ownsEsc(owner, overlay) {
  if (owner === WORLD_ESC) return !overlay && !stack.length;
  return !!owner && (overlay ? stack.at(-1) === overlay && stack.at(-2) === owner : stack.at(-1) === owner);
}

export function setEscBase(fn) {
  base = fn;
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
  const now = performance.now();
  const sameAsRelease = now - releaseAt < SAME_PRESS_MS;
  keyAt = now;
  if (e.repeat) return;
  if (isField(e.target) && !e.target.closest?.('[data-esc-close]')) return e.target.blur();
  if (sameAsRelease) return;
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i]() !== false) return;
  base?.();
}, true);

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) return;
  if (ours) return void (ours = false);
  if (stack.length || !document.hasFocus() || performance.now() - keyAt < SAME_PRESS_MS) return;
  releaseAt = performance.now();
  base?.();
});
