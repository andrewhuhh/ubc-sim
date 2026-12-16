import { bindings as K, norm } from '../../core/bindings.js';
import { ownsEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { DUEL } from '../../net/protocol.js';
import { money } from '../../economy/wallet.js';
import { armButton, armedButton, armEsc, disarm } from '../kit/arm.js';
import { canShortcut } from '../kit/shortcut.js';
import { icon } from '../kit/icons.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

const KEYS = {
  edit: 'weapon1', look: 'weapon2', booth: 'weapon3', transcript: '4', copy: '5',
  identity: 'weapon2', discard: '8', save: '9', identityClose: '8', identitySave: '9',
  message: 'weapon2', call: 'weapon3', pin: 'track',
};
const CHOICES = new Set(['add', 'accept', 'cancel', 'ping', 'wave', 'remove', 'unblock', 'mute', 'report', 'block']);
const ASKS = { remove: 'Remove', block: 'Block', unblock: 'Unblock', cancel: 'Cancel request to' };

export function profileKeys(social, flip) {
  let selected, cursor, buttons, root, target, player, since, relation;
  const wager = (cents) => {
    const b = root.querySelector('[data-act="flip"]:enabled');
    if (!b) return;
    if (armedButton() === b) disarm();
    delete b.dataset.arm;
    b.dataset.cents = cents;
    b.dataset.ask = `Challenge ${player} for ${money(cents)}?`;
    setPhoneShortcut(b, canChallenge(cents) ? '9' : null);
  };
  const canChallenge = (cents) => social.ready && social.relation(target) === 'friend' && social.online.has(target) &&
    !flip.busy && Number.isSafeInteger(cents) && cents >= DUEL.min && !flip.refuse?.(target, cents);
  const select = (b) => {
    if (selected) setPhoneShortcut(selected, null);
    selected = b;
    if (b) {
      cursor = b.dataset.choice;
      setPhoneShortcut(b, 'weapon1');
    }
  };
  return {
    selection: () => selected,
    wager,
    pointer(e) {
      if (e.target.closest('[data-step]')) e.preventDefault();
      const b = e.target.closest('button[data-ask]');
      if (b && b !== armedButton()) delete b.dataset.arm;
    },
    choose(b) {
      if (b.dataset.choice && b !== selected) select(b);
    },
    current(b, e, who, cents) {
      if (target !== who.code || !root?.contains(b)) return false;
      if (!e.detail && b.dataset.ask && (e.isTrusted || !b.dataset.arm)) return false;
      if (!e.detail && target && relation !== social.relation(target)) return false;
      if (b.dataset.act !== 'flip') return true;
      const value = root.querySelector('.pf-wager input').valueAsNumber;
      return b.dataset.player === who.code && Number(b.dataset.cents) === cents && Math.round(value * 100) === cents &&
        (e.detail || canChallenge(cents));
    },
    active(e) {
      return !e || e.timeStamp >= since ? root : null;
    },
    reset() {
      if (root?.contains(armedButton())) disarm();
      root = null;
      cursor = selected = null;
    },
    replace(el, html, { code, name, cents, reported } = {}) {
      const armed = armedButton();
      const ask = el.contains(armed) && armed?.dataset.ask;
      el.innerHTML = html;
      root = el;
      target = code;
      relation = code && social.relation(code);
      player = name;
      since = performance.now();
      buttons = [];
      selected = null;
      wager(cents);
      let chip = 4;
      for (const b of el.querySelectorAll('button:enabled:not(.pf-staff button)')) {
        const d = b.dataset, act = d.act;
        if (act === 'report' && reported) continue;
        if (act === 'flip' || ASKS[act]) {
          d.player = code;
          if (ASKS[act]) d.ask = `${ASKS[act]} ${name}?`;
          if (ask === d.ask) armButton(b, ask);
        }
        if (TOUCH || (code && !social.ready)) continue;
        if (KEYS[act]) setPhoneShortcut(b, KEYS[act]);
        else if (d.chip) setPhoneShortcut(b, String(chip++));
        else if ('tint' in d || 'pick' in d || CHOICES.has(act) || (act === 'ext' && ['party', 'bank'].includes(d.ext))) {
          d.choice = 'tint' in d ? 'tint:' + d.tint : 'pick' in d ? 'pick:' + d.pick : d.ext || act;
          buttons.push(b);
        }
      }
      if (!buttons.length) return;
      const current = buttons.find((b) => b.dataset.choice === cursor);
      select(current || (cursor ? undefined : buttons[0]));
      if (buttons.length > 1 || !selected) {
        const step = (dir, label, side) => '<button type="button" data-step="' + dir + '" aria-label="' + label + '"' +
          phoneShortcutAttr('Bracket' + side) + '>' + icon('chevron-' + side.toLowerCase(), 'sm') + '</button>';
        el.insertAdjacentHTML('afterbegin', '<div class="pf-nav">' + step(-1, 'Previous choice', 'Left') + step(1, 'Next choice', 'Right') + '</div>');
      }
    },
    move(by) {
      const i = buttons.indexOf(selected);
      const start = i < 0 && by < 0 ? 0 : i;
      select(buttons[(start + by + buttons.length) % buttons.length]);
      selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: 'nearest' });
    },
    onShortcut(e, owner) {
      const native = e.target?.closest?.('button:not(.pf-staff button)');
      if (native && root.contains(native) && ['Enter', 'Space'].includes(norm(e.code))) {
        const armed = armedButton();
        const allowed = !e.defaultPrevented && !e.repeat && !e.isComposing && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey &&
          native === document.activeElement && document.hasFocus() && (!armed || armed === native) && ownsEsc(owner, armed && armEsc);
        if (allowed && !native.dataset.ask) return false;
        e.preventDefault();
        if (allowed && (native.dataset.act !== 'flip' || canChallenge(+native.dataset.cents))) armButton(native, native.dataset.ask).click();
        return true;
      }
      const b = K.is(e, 'weapon1') ? selected : /^(Digit|Numpad)9$/.test(e.code) ? root.querySelector('[data-act="flip"]') : null;
      if (b?.dataset.ask && b.dataset.keycap && !b.dataset.arm && canShortcut(e, b, owner, selected)) armButton(b, b.dataset.ask);
      return false;
    },
  };
}
