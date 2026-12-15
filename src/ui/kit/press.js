const held = new Map();
const presses = new Map();
const options = { capture: true, passive: true };
const inactive = ':disabled, [aria-disabled="true"], [hidden], [inert]';

function release(id) {
  const button = held.get(id);
  if (!button) return;
  held.delete(id);
  const press = presses.get(button);
  if (--press.count) return;
  press.animation?.cancel();
  cancelAnimationFrame(press.frame);
  presses.delete(button);
  button.classList.remove('ui-press-edge', 'ui-press-after', 'ui-press-clip');
  if (!held.size) watch.disconnect();
}

function clear() {
  for (const id of held.keys()) release(id);
}

const watch = new MutationObserver(() => {
  for (const [id, button] of held) {
    if (!button.isConnected || button.closest(inactive)) release(id);
  }
});

function shrink(button, press, touch) {
  const style = getComputedStyle(button);
  const duration = parseFloat(style.getPropertyValue('--ui-dur-1'));
  if (!duration || !button.animate) return;
  const face = button.matches('.ui-group') && button.childElementCount === 1 ? button.firstElementChild : button;
  if (!touch && face === button) {
    const edge = getComputedStyle(button, '::before').content === 'none' ? 'ui-press-edge'
      : getComputedStyle(button, '::after').content === 'none' ? 'ui-press-after' : null;
    if (edge && style.overflow === 'hidden' && button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight) button.classList.add('ui-press-clip');
    if (edge) button.classList.add(edge);
  }
  press.animation = face.animate([{ transform: 'scale(1)' }, { transform: 'scale(var(--ui-press-scale))' }], {
    duration, fill: 'both', composite: 'add', easing: style.getPropertyValue('--ui-ease-out').trim(),
  });
}

addEventListener('pointerdown', (e) => {
  release(e.pointerId);
  const button = e.target.closest?.('button, .ui-btn, [role="button"]');
  if (!button || e.button !== 0 || button.closest(inactive)) return;
  held.set(e.pointerId, button);
  const existing = presses.get(button);
  if (existing) return existing.count++;
  const press = { count: 1, frame: 0 };
  presses.set(button, press);
  press.frame = requestAnimationFrame(() => shrink(button, press, e.pointerType === 'touch'));
  watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['disabled', 'aria-disabled', 'hidden', 'inert'] });
}, options);

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  addEventListener(type, (e) => release(e.pointerId), options);
}
addEventListener('pointerout', (e) => {
  const button = held.get(e.pointerId);
  if (button && e.pointerType !== 'touch' && !button.contains(e.relatedTarget)) release(e.pointerId);
}, options);
addEventListener('focusout', (e) => {
  for (const [id, button] of held) if (button === e.target) release(id);
}, options);
addEventListener('blur', clear);
addEventListener('pagehide', clear);
document.addEventListener('visibilitychange', clear);
