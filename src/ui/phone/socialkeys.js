import { norm } from '../../core/bindings.js';
import { ownsEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { armButton, armedButton, armEsc, disarm } from '../kit/arm.js';
import { guardRepeat } from '../kit/confirm.js';
import { icon } from '../kit/icons.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

const KEYS = {
  message: 'weapon2', add: 'weapon3', accept: 'weapon3', wave: 'weapon3', decline: '7',
  visit: '4', call: '5', ping: '6', pin: 'track', cancel: '8', unblock: '9', remove: '9',
  over: 'weapon2', invite: 'weapon3', yes: 'weapon3', no: '7', kick: '9',
  join: 'weapon2', mute: 'weapon3', hang: '7', leave: '9', report: '7', block: '9',
  'invite-link': '4', copy: '5',
};
const CONFIRM = { block: 'Block', kick: 'Remove', cancel: 'Cancel request to', unblock: 'Unblock', leave: 'Leave party' };
const native = (e) => ['Enter', 'Space'].includes(norm(e.code)) && e.target.matches?.('button');

function identity(row) {
  if (row.matches('.fr-add')) return 'code';
  if (row.matches('.ms-threads > li, .ms-head')) return 'thread:' + row.dataset.code;
  const profile = row.matches('[data-act="profile"]') ? row : row.querySelector('[data-act="profile"]');
  if (profile) return 'profile:' + (profile.dataset.code || 'self');
  if (row.matches('.pt-foot') && row.querySelector('[data-act="leave"]')) return 'party';
  const b = row.querySelector('button[data-act]:enabled');
  return KEYS[b?.dataset.act] && b.dataset.act + ':' + b.dataset.code + ':' + (row.dataset.at || '');
}

function confirm(b, row) {
  const who = row.querySelector('.fr-name b, .ms-with span')?.textContent;
  armButton(b, CONFIRM[b.dataset.act] + (who ? ' ' + who : '') + '?');
}

export function socialKeys() {
  let root, current, nav, open, picked, scope;
  const select = (row) => {
    if (current) {
      current.classList.remove('fr-selected');
      for (const b of current.querySelectorAll('[data-phone-key]')) setPhoneShortcut(b);
      if (open) open.replaceWith(...open.childNodes);
    }
    current = row;
    open = null;
    if (!row) {
      if (picked !== undefined) picked = null;
      return;
    }
    picked = identity(row);
    row.classList.add('fr-selected');
    if (row.matches('.fr-add')) {
      setPhoneShortcut(row.querySelector('[type="button"]'), 'weapon1');
    } else if (picked.startsWith('profile:') || row.matches('.ms-threads > li')) {
      const name = row.querySelector('.fr-name');
      open = document.createElement('button');
      open.type = 'button';
      open.className = 'fr-open';
      if (name.dataset.act) Object.assign(open.dataset, name.dataset);
      name.before(open);
      open.append(name);
      setPhoneShortcut(open, 'weapon1');
    }
    for (const b of row.querySelectorAll('button[data-act]:enabled')) {
      const act = b.dataset.act;
      if (KEYS[act]) setPhoneShortcut(b, KEYS[act]);
    }
  };
  const reset = (selection) => {
    if (root?.contains(armedButton())) disarm();
    current = open = nav = null;
    picked = selection;
  };
  return {
    reset,
    mount(el) {
      el.addEventListener('keydown', (e) => {
        guardRepeat(e);
        if (!TOUCH && native(e) && (document.body.dataset.phoneKeys === 'off' || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey)) e.preventDefault();
      });
      el.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('button[data-arm]');
        if (b && b !== armedButton() && CONFIRM[b.dataset.act]) delete b.dataset.arm;
      });
    },
    draw(el, context) {
      if (TOUCH) return;
      if (scope !== context) reset();
      scope = context;
      root = el;
      const rows = [...el.querySelectorAll('.ui-row, .pt-foot, .ms-head')].filter(identity);
      const prior = current?.querySelector('button.armed[data-arm]');
      current = open = null;
      let index = picked === undefined ? 0 : rows.findIndex((row) => identity(row) === picked);
      select(rows[index]);
      if (prior && current) {
        const next = current.querySelector(`button[data-act="${prior.dataset.act}"]:enabled`);
        if (next) confirm(next, current);
      }
      if (!rows.length || (rows.length === 1 && current)) return;
      nav = document.createElement('div');
      nav.className = 'fr-nav';
      nav.innerHTML = '<button type="button" class="ui-btn sm ghost" aria-label="Previous row"' + phoneShortcutAttr('BracketLeft') + '>' + icon('arrow-up', 'sm') + '</button><span></span>' +
        '<button type="button" class="ui-btn sm ghost" aria-label="Next row"' + phoneShortcutAttr('BracketRight') + '>' + icon('arrow-down', 'sm') + '</button>';
      el.prepend(nav);
      const [prev, count, next] = nav.children;
      const update = () => { count.textContent = (index < 0 ? '–' : index + 1) + ' / ' + rows.length; };
      const move = (delta) => {
        index = ((index < 0 && delta < 0 ? 0 : index) + delta + rows.length) % rows.length;
        select(rows[index]);
        update();
        current.scrollIntoView({ block: 'nearest' });
      };
      prev.onclick = () => move(-1);
      next.onclick = () => move(1);
      update();
    },
    routes: {
      shortcutSelection: () => nav?.contains(document.activeElement) ? document.activeElement : open,
      onShortcut(e, owner) {
        if (!native(e) || !root.contains(e.target) || ownsEsc(owner, armedButton() === e.target && armEsc)) return false;
        e.preventDefault();
        return true;
      },
      shortcutRoot(e) {
        if (!e || e.repeat || e.isComposing || !current || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return root;
        for (const b of current.querySelectorAll('button[data-keycap]')) {
          const act = b.dataset.act;
          if (!CONFIRM[act] || b === armedButton()) continue;
          if (['Digit' + KEYS[act], 'Numpad' + KEYS[act]].includes(e.code) || (b === e.target && ['Enter', 'Space'].includes(norm(e.code)))) {
            confirm(b, current);
          }
        }
        return root;
      },
    },
  };
}
