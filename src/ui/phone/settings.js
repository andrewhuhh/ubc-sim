import { ICONS } from './icons.js';
import { TOUCH } from '../../core/quality.js';

/** onOpen('account') opens the Online tab at the Account block's email form. */
export const settingsApp = ({ sync }) => {
  let root = null;
  const pick = (id) => {
    for (const t of root.querySelectorAll('[data-tab]')) t.classList.toggle('on', t.dataset.tab === id);
    for (const pane of root.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== id;
  };
  return {
    id: 'settings',
    name: 'Settings',
    icon: ICONS.settings,
    color: '#8e8e93',
    render(el) {
      root = el;
      for (const tab of el.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => pick(tab.dataset.tab));
    },
    onOpen(topic) {
      sync();
      if (topic !== 'account') return;
      pick('online');
      const email = root.querySelector('.acct input[type="email"]');
      if (!email || email.form.hidden) return;
      requestAnimationFrame(() => {
        email.scrollIntoView({ block: 'center' });
        if (!TOUCH) email.focus({ preventScroll: true });
      });
    },
  };
};
