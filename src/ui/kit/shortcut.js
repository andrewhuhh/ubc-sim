import { bindings as K, keyName, norm } from '../../core/bindings.js';
import { ownsEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { armedButton, armEsc, disarm } from './arm.js';

const esc = (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const LOCAL = /^(Key[A-Z]|PageUp|PageDown|BracketLeft|BracketRight)$/;
const BUTTON = 'button[data-shortcut]';

function codes(spec) {
  const [action, ...reserved] = spec.split(' ');
  const keys = /^[1-9]$/.test(action) ? ['Digit' + action, 'Numpad' + action]
    : LOCAL.test(action) ? [action] : K.live(action) ? K.bound(action) : [];
  return keys.filter((code) => !['Shift', 'Alt', 'Ctrl', 'Meta'].includes(code) && !K.is(code, 'chat') && !K.is(code, 'command')
    && !reserved.some((id) => id === code || K.is(code, id)));
}

export function shortcutAttr(action, reserved = []) {
  if (TOUCH) return '';
  const spec = [action, ...reserved].join(' '), label = keyName(codes(spec)[0]);
  return ' data-shortcut="' + esc(spec) + '"' + (label ? ' data-keycap="' + esc(label) + '"' : '');
}

function labelButton(b, spec) {
  const label = spec && keyName(codes(spec)[0]);
  if (armedButton() === b && (b.dataset.shortcut !== spec || b.dataset.keycap !== label)) disarm();
  if (spec) b.dataset.shortcut = spec;
  else delete b.dataset.shortcut;
  if (label) b.dataset.keycap = label;
  else delete b.dataset.keycap;
}

export function setShortcut(button, action, reserved = []) {
  labelButton(button, !TOUCH && action ? [action, ...reserved].join(' ') : '');
}

function buttons(root) {
  const found = new Set();
  for (const el of Array.isArray(root) ? root : [root]) {
    if (!el) continue;
    if (el.matches?.(BUTTON)) found.add(el);
    else for (const b of el.querySelectorAll(BUTTON)) found.add(b);
  }
  return found;
}

export function refreshShortcuts(root) {
  for (const b of buttons(root)) labelButton(b, b.dataset.shortcut);
}

K.on(() => refreshShortcuts(document));

export function available(b) {
  if (b.matches(':disabled') || b.closest('[inert], [hidden], [aria-disabled="true"], [aria-hidden="true"]')) return false;
  if (!b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  if (!b.matches('button')) return true;
  const r = b.getBoundingClientRect();
  return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
}

export function canShortcut(e, target, escOwner, selected = null) {
  if (TOUCH || e.touch || e.type !== 'keydown' || e.repeat || e.defaultPrevented || e.isComposing || !target?.isConnected || !document.hasFocus()) return false;
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || K.is(e, 'chat') || K.is(e, 'command')) return false;
  const focus = document.activeElement, armed = armedButton();
  if (focus?.isContentEditable || focus?.matches('input, textarea, select') || (e.target !== window && e.target !== focus)) return false;
  if (focus !== document.body && focus !== target && focus !== selected) return false;
  return (!armed || armed === target) && ownsEsc(escOwner, armed && armEsc) && available(target);
}

export function pressShortcut(e, root, escOwner, selected = null) {
  if (TOUCH || e.touch || e.type !== 'keydown') return false;
  const code = norm(e.code);
  if (e.repeat) {
    if (code !== 'Enter' || e.isComposing || e.target?.isContentEditable || e.target !== document.activeElement || !buttons(root).has(e.target)) return false;
    e.preventDefault();
    return true;
  }
  let match;
  for (const b of buttons(root)) {
    if (!b.dataset.keycap || !codes(b.dataset.shortcut).includes(code)) continue;
    if (!available(b)) continue;
    if (match) return false;
    match = b;
  }
  if (!canShortcut(e, match, escOwner, selected)) return false;
  e.preventDefault();
  match.click();
  return true;
}
