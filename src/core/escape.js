// Esc goes to the innermost open UI. A UI pushes its close function when it opens and pops it when it
// closes; Esc runs the newest one. A focused text field counts as innermost and only loses focus.
// This module's listener is registered at import, ahead of every other keydown listener.
const stack = [];

export function pushEsc(fn) {
  popEsc(fn);
  stack.push(fn);
}

export function popEsc(fn) {
  const i = stack.lastIndexOf(fn);
  if (i >= 0) stack.splice(i, 1);
}

const TEXT = new Set(['text', 'search', 'email', 'password', 'number', 'url', 'tel']);
const isField = (t) => t?.tagName === 'TEXTAREA' || (t?.tagName === 'INPUT' && TEXT.has(t.type));

addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  const field = isField(e.target);
  if (!field && !stack.length) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (field) e.target.blur();
  else stack[stack.length - 1]();
}, true);
