// Keyboard shortcuts for the home surfaces (the leasing sheet, the Decor app): a button marked with data-key-ask spends or
// sells at once on a pointer press, but a shortcut or a focused Enter or Space arms it first through the kit
// (ui/kit/arm.js), so the second fresh press says "Click to confirm" beside the action, the home or piece, its price
// and term. Pointer and touch presses stay one step; a stale mark is cleared before a pointer press reaches the kit.
import { TOUCH } from '../core/quality.js';
import { ownsEsc } from '../core/escape.js';
import { armButton, armedButton, armEsc } from './kit/arm.js';
import { guardRepeat } from './kit/confirm.js';
import { shortcutAttr } from './kit/shortcut.js';
import { phoneShortcutReserved } from './phone/shortcuts.js';

const ASK = 'button[data-key-ask]';
const asks = (root) => (Array.isArray(root) ? root : [root]).flatMap((el) => (!el ? [] : el.matches?.(ASK) ? [el] : [...el.querySelectorAll(ASK)]));

/** A shortcut over the free world: the world's own live keys stay reserved, as for the phone. */
export const homeShortcutAttr = (action) => shortcutAttr(action, phoneShortcutReserved(action));

/** The attribute for a button that spends or sells: what the armed button's context says. */
export const askAttr = (ask) => ' data-key-ask="' + String(ask).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';') + '"';

/** Before a shortcut press inside root: every ask there arms on its click; the marks go again once the press is done. */
export function armAsks(root) {
  if (TOUCH) return;
  const list = asks(root).filter((b) => b !== armedButton());
  for (const b of list) armButton(b, b.dataset.keyAsk);
  queueMicrotask(() => {
    for (const b of list) if (b !== armedButton()) delete b.dataset.arm;
  });
}

/** Arms an ask on a focused Enter or Space, holds back a repeat, and lets a pointer press act at once. */
export function bindAsks(root) {
  if (TOUCH) return;
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.(ASK);
    if (b && b !== armedButton()) delete b.dataset.arm;
  }, true);
  root.addEventListener('keydown', (e) => {
    guardRepeat(e);
    const b = e.target.closest?.(ASK);
    if (!b || e.target !== b || !(e.key === 'Enter' || e.code === 'Space') || e.defaultPrevented) return;
    if (e.repeat || e.isComposing || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || !document.hasFocus()) return e.preventDefault();
    if (b !== armedButton()) armButton(b, b.dataset.keyAsk);
  });
}

/**
 * Which of a sheet's shortcut caps show: 'off' (another owner has the keys), 'app' (all), 'focus' (only the focused
 * button's) or 'armed' (only the armed one's).
 */
export function keyMode(owner, sheet) {
  if (TOUCH) return 'off';
  const focus = document.activeElement, armed = armedButton();
  if (!document.hasFocus() || document.getElementById('chat')?.classList.contains('open') || focus?.isContentEditable || focus?.matches('input, textarea, select')) return 'off';
  if (!ownsEsc(owner, armed && armEsc)) return 'off';
  const free = !focus || focus === document.body;
  if (armed) return sheet.contains(armed) && (free || focus === armed) ? 'armed' : 'off';
  return free ? 'app' : sheet.contains(focus) ? 'focus' : 'off';
}
