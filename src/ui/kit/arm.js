// Arm-to-confirm for a button that acts on another player (kit.css .ui-btn.armed): mark it with armAttr or armButton
// and its owner's click handler runs only on the second press. The first press arms it with the action beside it
// and a countdown under it. A second press (tap, click, or Enter or Space while focused) within ARM_MS
// passes the click through; one sooner than ARM_GUARD after arming is ignored, so a double click or double tap arms
// and never confirms. Esc, the mouse leaving it after it was over it, a press anywhere else or the timeout disarms
// it. One button is armed at a time, page-wide. A button the owner redraws keeps its armed state, and the focus if it
// had it, when the new markup has the same ask and data attributes. The listeners are registered at import, ahead of
// the owners' own.
import { pushEsc, popEsc } from '../../core/escape.js';
import { place } from './overlay.js';
import { CONFIRM, guardRepeat } from './confirm.js';

export const ARM_MS = 3000;
/** A second press this soon after arming (ms) is taken as part of the first: a double click or double tap. */
export const ARM_GUARD = 350;
let armed = null;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const keyOf = (b) => JSON.stringify(Object.entries(b.dataset).sort());
const ownerOf = (b) => b.closest('[data-app], [role="dialog"], .ui-pop') || document.body;

/** The attribute for a button in markup: ' data-arm="Kick Sam?"'. */
export const armAttr = (ask) => ' data-arm="' + esc(ask) + '"';

/** Marks a button built in JS. */
export function armButton(el, ask) {
  el.dataset.arm = ask;
  return el;
}

/** The armed button, or null. */
export const armedButton = () => (armed?.el.isConnected ? armed.el : null);
export { onEsc as armEsc };

function position() {
  if (!armed) return;
  const { el, context } = armed;
  if (!context.hidden) place(context, el, el.dataset.armSide || 'top');
}

function show(el) {
  armed.el = el;
  armed.nodes = [...el.childNodes];
  armed.attrs = ['aria-live', 'aria-label', 'aria-describedby'].map((name) => [name, el.getAttribute(name)]);
  armed.minWidth = el.style.minWidth;
  el.style.minWidth = el.offsetWidth + 'px';
  el.style.setProperty('--arm-ms', ARM_MS + 'ms');
  el.style.setProperty('--arm-gone', performance.now() - armed.at + 'ms');
  const context = armed.context;
  context.textContent = el.dataset.arm === CONFIRM ? el.textContent : el.dataset.arm;
  for (const key of el.querySelectorAll('kbd')) context.append(' ', key.cloneNode(true));
  el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), context.id].filter(Boolean).join(' '));
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-label', CONFIRM);
  el.textContent = CONFIRM;
  el.classList.add('armed');
  armed.visibility.disconnect();
  armed.visibility.observe(el);
  context.hidden = el.dataset.arm === CONFIRM;
  position();
  el.addEventListener('pointerenter', enter);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('keydown', guardRepeat);
  armed.watch.observe(el, { attributes: true });
}

function hide({ el, nodes, attrs, minWidth }) {
  el.removeEventListener('pointerenter', enter);
  el.removeEventListener('pointerleave', leave);
  el.removeEventListener('keydown', guardRepeat);
  el.classList.remove('armed');
  for (const [name, value] of attrs) {
    if (value == null) el.removeAttribute(name);
    else el.setAttribute(name, value);
  }
  el.style.minWidth = minWidth;
  for (const p of ['--arm-ms', '--arm-gone']) el.style.removeProperty(p);
  el.replaceChildren(...nodes);
}

/** Disarms the armed button, if any. */
export function disarm() {
  if (!armed) return;
  const previous = armed;
  armed = null;
  clearTimeout(previous.timer);
  previous.watch.disconnect();
  previous.visibility.disconnect();
  removeEventListener('scroll', position, true);
  removeEventListener('resize', position);
  previous.context.remove();
  popEsc(onEsc);
  hide(previous);
}

function arm(el) {
  disarm();
  const watch = new MutationObserver(follow);
  const context = document.createElement('div');
  const visibility = new IntersectionObserver(([entry]) => {
    if (entry.target !== armed?.el) return;
    context.hidden = !entry.isIntersecting || entry.target.dataset.arm === CONFIRM;
    position();
  });
  context.className = 'ui-pop ui-arm-context';
  context.id = 'ui-arm-context';
  document.body.append(context);
  armed = { key: keyOf(el), owner: ownerOf(el), at: performance.now(), over: el.matches(':hover'), focus: document.activeElement === el, timer: setTimeout(disarm, ARM_MS), watch, context, visibility };
  show(el);
  addEventListener('scroll', position, { capture: true, passive: true });
  addEventListener('resize', position);
  watch.observe(document.body, { childList: true, subtree: true });
  pushEsc(onEsc);
}

function onEsc() {
  disarm();
  return true;
}

/** The owner redrew: carry the armed state to the button that replaced it, or disarm when it is gone. */
function follow(records) {
  if (!armed) return;
  if (armed.el.isConnected) {
    if (records.some((r) => r.target === armed.el) && (!isArmed(armed.el) || armed.el.disabled)) disarm();
    return;
  }
  const next = [...armed.owner.querySelectorAll('button[data-arm]:enabled')].find((b) => ownerOf(b) === armed.owner && keyOf(b) === armed.key && b.getClientRects().length);
  if (!next) return disarm();
  hide(armed);
  show(next);
  if (armed.focus) next.focus({ preventScroll: true });
}

function enter(e) {
  if (armed && e.pointerType === 'mouse') armed.over = true;
}

function leave(e) {
  if (armed?.over && e.pointerType === 'mouse') disarm();
}

const isArmed = (b) => b === armed?.el && ownerOf(b) === armed.owner && keyOf(b) === armed.key;

addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('button');
  if (armed && !(b && isArmed(b))) disarm();
}, true);

addEventListener('click', (e) => {
  const b = e.target.closest?.('button[data-arm]');
  if (!b || b.disabled) return;
  if (isArmed(b) && performance.now() - armed.at >= ARM_GUARD) return disarm();
  e.preventDefault();
  e.stopImmediatePropagation();
  if (isArmed(b)) return;
  arm(b);
}, true);

addEventListener('focusin', (e) => {
  if (armed && e.target === armed.el) armed.focus = true;
}, true);

addEventListener('focusout', (e) => {
  if (armed && e.target === armed.el && e.relatedTarget && !isArmed(e.relatedTarget)) disarm();
}, true);

/**
 * An inline confirm for a long or permanent action (kit.css .ui-confirm): the action as its title ("Ban Sam"), the
 * detail ("Permanent"), an optional reason field of at most reasonMax characters (0: none) and the owner's own Cancel
 * and Confirm buttons as markup, so its click handler runs them.
 */
export function confirmSheet({ title, detail, reasonMax = 0, placeholder = 'Reason (optional)', cancel, confirm }) {
  return '<div class="ui-confirm" role="group" aria-label="' + esc(title) + '"><b>' + esc(title) + '</b>' + (detail ? '<small>' + esc(detail) + '</small>' : '') +
    (reasonMax ? '<input class="ui-input" type="text" name="reason" maxlength="' + reasonMax + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) + '" autocomplete="off">' : '') +
    '<div class="ui-confirm-foot">' + cancel + confirm + '</div></div>';
}

/** The reason typed in the confirm a button sits in, trimmed, or ''. */
export const sheetReason = (b) => b?.closest?.('.ui-confirm')?.querySelector('input[name="reason"]')?.value.trim() || '';
