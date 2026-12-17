// Native keyboard safety for phone actions that can't be taken back (a payment, a listing, a reset, Block, Remove,
// Leave party): a fresh Enter or Space on the focused button arms it through the kit (ui/kit/arm.js) and a second fresh
// press confirms. A click or tap still acts at once. A held, repeated or modified key never activates it. ask(button)
// names the action, or returns nothing for a button that acts at once. No key is assigned: this only guards the
// button's own native activation.
import { norm } from '../../core/bindings.js';
import { armButton, armedButton } from '../kit/arm.js';

const SOCIAL = { block: 'Block', kick: 'Remove', remove: 'Remove', cancel: 'Cancel request to', unblock: 'Unblock', leave: 'Leave party' };

/** The ask for a social row action (Friends, Nearby, Party, Messages, a profile), with the player's name. */
export const socialAsk = (b) => {
  const verb = SOCIAL[b.dataset.act];
  if (!verb || b.closest('.pf-staff') || (b.dataset.act === 'remove' && !b.closest('.pf-more'))) return '';
  const who = b.dataset.act === 'leave' ? '' : (b.closest('.ui-row, .ms-head')?.querySelector('.fr-name b, .ms-with span') || b.closest('[data-app]')?.querySelector('.pf-name'))?.textContent.trim();
  return verb + (who ? ' ' + who : '') + '?';
};

export function keyConfirm(root, ask = (b) => b.dataset.keyAsk) {
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button[data-key-arm]');
    if (!b || b === armedButton()) return;
    delete b.dataset.arm;
    delete b.dataset.keyArm;
  });
  root.addEventListener('keydown', (e) => {
    const b = e.target.closest?.('button');
    if (!b || b !== document.activeElement || !root.contains(b) || !['Enter', 'Space'].includes(norm(e.code))) return;
    if (b.dataset.arm && b.dataset.keyArm == null) return;
    const text = ask(b);
    if (!text) return;
    if (e.repeat || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !document.hasFocus()) return e.preventDefault();
    if (b === armedButton()) return;
    b.dataset.keyArm = '1';
    armButton(b, text);
  });
}
