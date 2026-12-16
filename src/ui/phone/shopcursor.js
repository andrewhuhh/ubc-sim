import { TOUCH } from '../../core/quality.js';
import { icon } from '../kit/icons.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

const steps = [
  ['PageUp', 'up', 'Previous page'],
  ['BracketLeft', 'left', 'Previous choice'],
  ['BracketRight', 'right', 'Next choice'],
  ['PageDown', 'down', 'Next page'],
];
const identity = (b) => {
  const d = b.dataset;
  if (d.v != null) return b.closest('[data-key]').dataset.key + ':' + d.v;
  if (d.off) return 'off:' + d.off;
  if (d.open && b.classList.contains('ph-shop-feature')) return 'feature:' + d.open;
  return d.open || d.g || d.id || d.cu || b.id || (d.slot ?? d.way ?? d.pose ?? d.light ?? d.drop ?? b.className);
};

export function shopCursor(el) {
  if (TOUCH) return null;
  const nav = document.createElement('div');
  nav.className = 'ph-choice-nav';
  nav.innerHTML = steps.map(([action, dir, label], i) => (i === 2 ? '<small></small>' : '') + '<button type="button" aria-label="' + label + '"' + phoneShortcutAttr(action) + '>' + icon('chevron-' + dir, 'sm') + '</button>').join('');
  const buttons = [...nav.querySelectorAll('button')];
  let items = [], pages = [], groups = [], selected = null, other = null, selection = null, more;
  const scroller = () => el.closest('.ph-app-body') || el;
  const hittable = (b) => {
    const r = b.getBoundingClientRect();
    return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  };
  /** Hides keycaps a press can't reach, and lets the steps bring a selection that is out of reach back into view. */
  const reach = () => {
    for (const b of el.querySelectorAll('.ph-choice, [data-choice-key]')) b.classList.toggle('ph-choice-off', !!b.dataset.keycap && !hittable(b));
    const box = scroller();
    nav.hidden = !selected || (items.length < 2 && box.scrollHeight <= box.clientHeight);
    if (!selected) return;
    const at = items.indexOf(selected), shown = hittable(selected);
    for (const [i, b] of buttons.entries()) b.disabled = i < 2 ? at === 0 && shown : at === items.length - 1 && !more && shown;
  };
  addEventListener('scroll', () => nav.isConnected && reach(), { capture: true, passive: true });
  addEventListener('resize', () => nav.isConnected && reach());

  const select = (next, scroll) => {
    const focus = document.activeElement;
    const moveFocus = focus === selected || focus === other || nav.contains(focus);
    if (selected) {
      selected.classList.remove('ph-choice', 'ph-choice-off');
      setPhoneShortcut(selected, selected.dataset.choiceKey);
    }
    if (other) setPhoneShortcut(other);
    selected = next;
    selection = next && identity(next);
    other = selected?.parentElement.querySelector(':scope > .ph-shop-heart, :scope > .lk-n') ?? null;
    if (!selected) return reach();
    selected.classList.add('ph-choice');
    setPhoneShortcut(selected, selected.dataset.choiceKey || '4');
    if (other) setPhoneShortcut(other, '5');
    const at = items.indexOf(selected);
    const group = groups.findLast((g) => g.start <= at);
    nav.querySelector('small').textContent = (at - group.start + 1) + ' / ' + group.count;
    if (scroll) {
      if (moveFocus) selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    reach();
  };

  nav.addEventListener('click', (e) => {
    const i = buttons.indexOf(e.target.closest('button'));
    if (i < 0 || !selected) return;
    const at = items.indexOf(selected);
    if (more && ((i === 2 && at === items.length - 1) || (i === 3 && at >= pages.at(-1)))) more();
    const next = i === 0 ? pages.findLast((n) => n < at) ?? 0 : i === 3 ? pages.find((n) => n > at) ?? items.length - 1 : at + (i === 1 ? -1 : 1);
    select(items[Math.max(0, Math.min(next, items.length - 1))], true);
  });

  return {
    get selected() { return document.activeElement === other ? other : selected; },
    get key() { return selection; },
    keyOf: identity,
    hide() {
      nav.remove();
      for (const b of el.querySelectorAll('button[data-shortcut]')) setPhoneShortcut(b);
      selected?.classList.remove('ph-choice');
      for (const b of el.querySelectorAll('.ph-choice-off')) b.classList.remove('ph-choice-off');
    },
    update(rows, preferred, key = this.key) {
      if (!nav.isConnected) el.prepend(nav);
      items = [];
      pages = [];
      groups = [];
      more = null;
      for (const [row, size = 8, total, load] of rows) {
        const start = items.length;
        for (const b of row) {
          if (b.disabled || b.closest('[hidden], [data-covers].covered :is(.swatches, .lk-opts)')) continue;
          if ((items.length - start) % size === 0) pages.push(items.length);
          items.push(b);
        }
        if (items.length > start) {
          groups.push({ start, count: total ?? items.length - start });
          if (total > row.length) more = load;
        }
      }
      const match = key != null && items.find((b) => identity(b) === key);
      select(match || (items.includes(preferred) ? preferred : items[0]), false);
    },
  };
}
