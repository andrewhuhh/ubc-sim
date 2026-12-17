import { ICONS } from './icons.js';
import { TOUCH } from '../../core/quality.js';
import { icon } from '../kit/icons.js';
import { COMMUNITY } from '../../net/protocol.js';
import { keyConfirm } from './keyconfirm.js';

const RESETS = [['#btn-reset-tips', 'Reset tips?'], ['#keybinds [data-reset]', 'Reset keys to defaults?']];

/** onOpen('account') opens the Online tab at the Account block's email form. */
export const settingsApp = ({ sync }) => {
  let root = null, phone = null, more = null;
  const syncMore = () => {
    if (more) more.querySelector('[data-open="mod"]').hidden = !phone?.shown('mod');
  };
  const pick = (id) => {
    for (const t of root.querySelectorAll('[data-tab]')) t.classList.toggle('on', t.dataset.tab === id);
    for (const pane of root.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== id;
  };
  return {
    id: 'settings',
    name: 'Settings',
    icon: ICONS.settings,
    render(el, ph) {
      root = el;
      phone = ph;
      keyConfirm(el, (b) => RESETS.find(([selector]) => b.matches(selector))?.[1]);
      more = document.createElement('div');
      more.className = 'ph-set-more';
      more.innerHTML = '<button type="button" class="ui-btn sm" data-open="about">' + icon('info', 'sm') + 'About</button><button type="button" class="ui-btn sm" data-open="mod" hidden>' + icon('shield', 'sm') + 'Moderation</button>';
      if (COMMUNITY.discord) {
        const a = Object.assign(document.createElement('a'), { className: 'ui-btn sm', href: COMMUNITY.discord, target: '_blank', rel: 'noopener noreferrer' });
        a.dataset.act = 'discord';
        a.innerHTML = icon('message-square', 'sm') + 'Discord';
        more.append(a);
      }
      more.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) phone.openApp(b.dataset.open); });
      el.querySelector('.ph-feedback')?.after(more);
      syncMore();
      for (const tab of el.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => pick(tab.dataset.tab));
    },
    /** Called by the phone when an app opened from here (homeplan.js PARENT) comes or goes. */
    children: () => syncMore(),
    onOpen(topic) {
      sync();
      syncMore();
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
