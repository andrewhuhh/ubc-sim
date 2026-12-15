import { TOUCH } from '../../core/quality.js';
import { ownsEsc } from '../../core/escape.js';
import { armButton, armedButton, armEsc, disarm } from '../kit/arm.js';
import { canShortcut } from '../kit/shortcut.js';
import { guardRepeat } from '../kit/confirm.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

export function moneySteps(rows, filters = false) {
  if (TOUCH || (!rows && !filters)) return '';
  const pair = (label, prev, next) => ['Previous', 'Next'].map((dir, i) =>
    '<button type="button" data-step="' + (i ? 1 : -1) + '" aria-label="' + dir + ' ' + label + '"' + phoneShortcutAttr(i ? next : prev) + '></button>').join('') + label;
  return '<div class="money-steps">' + (rows ? '<span>' + pair('Row', 'PageUp', 'PageDown') + '</span>' : '')
    + (filters ? '<span class="money-filter">' + pair('Filter', 'BracketLeft', 'BracketRight') + '</span>' : '') + '</div>';
}

export function moneyKeys() {
  let el;
  const selection = () => el?.querySelector('.money-selected');
  const clear = () => {
    const row = selection();
    row?.classList.remove('money-selected');
    row?.querySelector('.ph-mk-detail')?.remove();
    if (el?.contains(armedButton())) disarm();
  };
  const step = (b) => {
    const filters = b.closest('.money-filter');
    const choices = [...el.querySelectorAll(filters ? '[data-filter]' : 'li[data-open], li[data-sell], li:has(button[data-phone-key]:enabled)')];
    if (!choices.length) return;
    const index = choices.indexOf(filters ? el.querySelector('[data-filter].on') : selection());
    const dir = +b.dataset.step;
    const next = choices[index < 0 ? (dir < 0 ? choices.length - 1 : 0) : (index + dir + choices.length) % choices.length];
    if (filters) return next.click();
    clear();
    next.classList.add('money-selected');
    if (next.dataset.open || next.dataset.sell) {
      const detail = document.createElement('button');
      detail.type = 'button';
      detail.className = 'ph-mk-detail';
      detail.textContent = next.dataset.sell ? 'Set price' : 'Details';
      setPhoneShortcut(detail, '4');
      next.querySelector('.ph-decor-name').append(detail);
    }
    next.scrollIntoView({ block: 'nearest' });
  };
  return {
    clear, step,
    bind(root) {
      el = root;
      if (TOUCH) return;
      el.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('button[data-money-ask]');
        if (b && b !== armedButton()) delete b.dataset.arm;
      });
      el.addEventListener('keydown', (e) => {
        guardRepeat(e);
        if (!(e.key === 'Enter' || e.code === 'Space') || !e.target.matches('button')) return;
        if (!document.hasFocus() || document.body.dataset.phoneKeys === 'off' || e.isComposing || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
        if (!e.defaultPrevented && e.target.dataset.moneyAsk) armButton(e.target, e.target.dataset.moneyAsk);
      });
    },
    onShortcut(e, owner) {
      if ((e.key === 'Enter' || e.code === 'Space') && e.target?.matches?.('button') && el.contains(e.target) && !ownsEsc(owner, armedButton() === e.target && armEsc)) {
        e.preventDefault();
        return true;
      }
      if (!['Digit9', 'Numpad9'].includes(e.code)) return false;
      const b = selection()?.querySelector('[data-money-ask]') || el.querySelector('[data-act="list"]');
      if (b?.dataset.keycap && canShortcut(e, b, owner)) armButton(b, b.dataset.moneyAsk);
      return false;
    },
    shortcutRoot(e) {
      if (!e || !el?.querySelector('.money-steps')) return el;
      const armed = armedButton();
      if (el.contains(armed)) return armed;
      return [...el.querySelectorAll('.money-steps, .ph-mk-modes, .bk-go'), selection()];
    },
  };
}
