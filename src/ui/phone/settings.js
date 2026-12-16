import { ICONS } from './icons.js';
import { TOUCH } from '../../core/quality.js';
import { icon } from '../kit/icons.js';
import { COMMUNITY } from '../../net/protocol.js';
import { bindings as K, norm } from '../../core/bindings.js';
import { armButton, armedButton, disarm } from '../kit/arm.js';
import { menuKey, menuKeyAttr } from './menukeys.js';

const TAB_KEYS = ['weapon1', 'weapon2', 'weapon3', '4'];
/** The resets a key arms first (the kit's Click to confirm); a click or tap still resets at once. */
const RESETS = [['#btn-reset-tips', 'Reset tips?'], ['#keybinds [data-reset]', 'Reset keys to defaults?']];
const RESET_KEY = '9';

/** onOpen('account') opens the Online tab at the Account block's email form. */
export const settingsApp = ({ sync }) => {
  let root = null, phone = null, more = null;
  const syncMore = () => {
    if (more) more.querySelector('[data-open="mod"]').hidden = !phone?.shown('mod');
  };
  const stale = () => { if (root?.contains(armedButton())) disarm(); };
  /** A fresh 9 on a visible reset, or Enter or Space on a focused one, arms it before the click goes through. */
  const armReset = (e) => {
    if (e.repeat || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const code = norm(e.code);
    for (const [selector, ask] of RESETS) {
      const b = root.querySelector(selector);
      if (!b?.dataset.keycap || b === armedButton() || !b.checkVisibility()) continue;
      if (['Digit' + RESET_KEY, 'Numpad' + RESET_KEY].includes(code) || (b === e.target && ['Enter', 'Space'].includes(code))) armButton(b, ask);
    }
  };
  /** Fun mode's key toggles it only while the World layer is live and a club weapon isn't out (Z aims then). */
  const syncFun = () => {
    const kbd = root.querySelector('kbd[data-act="fun"]');
    if (kbd) kbd.hidden = !K.live('fun') || K.live('aim');
  };
  const pick = (id) => {
    stale();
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
      menuKey(el.querySelector('#btn-reset-tips'), RESET_KEY);
      menuKey(el.querySelector('#btn-invite'), '6');
      el.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('button[data-arm]');
        if (b && b !== armedButton() && RESETS.some(([selector]) => b.matches(selector))) delete b.dataset.arm;
      });
      more = document.createElement('div');
      more.className = 'ph-set-more';
      more.innerHTML = '<button type="button" class="ui-btn sm" data-open="about"' + menuKeyAttr('5') + '>' + icon('info', 'sm') + 'About</button><button type="button" class="ui-btn sm" data-open="mod" hidden>' + icon('shield', 'sm') + 'Moderation</button>';
      if (COMMUNITY.discord) {
        const a = Object.assign(document.createElement('a'), { className: 'ui-btn sm', href: COMMUNITY.discord, target: '_blank', rel: 'noopener noreferrer' });
        a.dataset.act = 'discord';
        a.innerHTML = icon('message-square', 'sm') + 'Discord';
        more.append(a);
      }
      more.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) phone.openApp(b.dataset.open); });
      el.querySelector('.ph-feedback')?.after(more);
      syncMore();
      el.querySelectorAll('[data-tab]').forEach((tab, i) => {
        menuKey(tab, TAB_KEYS[i]);
        tab.addEventListener('click', () => pick(tab.dataset.tab));
      });
    },
    shortcutRoot(e) {
      syncFun();
      if (e) armReset(e);
      return root;
    },
    onLeave: stale,
    shortcutSelection: () => {
      const focus = document.activeElement;
      return focus?.matches('.kb-slot') && root.contains(focus) ? focus : null;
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
