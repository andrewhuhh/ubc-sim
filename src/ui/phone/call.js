// The call screen: who you're calling or who is calling, the call time, and answer, decline, mute and end.
import { ICONS } from './icons.js';
import { face, paintFaces } from '../face.js';
import { clock } from '../../core/realtime.js';
import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';
import { setShortcut } from '../kit/shortcut.js';
import { phoneShortcutReserved, setPhoneShortcut } from './shortcuts.js';

const STATES = { connecting: 'Connecting…', reconnecting: 'Reconnecting…' };
const KEYS = { decline: '6', accept: '7', mute: 'weapon1', hang: 'weapon2' };
const RESERVED = phoneShortcutReserved('phone').filter((id) => id !== 'phone');

/** The words for the call's state: Calling…, Incoming call, Connecting… or the time on the call. */
export const callState = (c) => (c.phase === 'live' ? clock(Date.now() - c.since, Math.floor) : c.phase === 'ringing' ? (c.dir === 'in' ? 'Incoming call' : 'Calling…') : STATES[c.phase]);

export function callApp({ calls, chip, look, done }) {
  let el = null, timer = 0, html = '', shown;
  const btn = (act, text, cls) => '<button type="button" class="cl-btn ' + cls + '" data-act="' + act + '">' + text + '</button>';
  const draw = () => {
    const c = calls.call;
    const next = !c ? '<div class="cl"><b class="cl-name">Call ended</b></div>' :
      '<div class="cl">' + face(look(c.code), calls.name(c.code), ' lg') + '<b class="cl-name"></b><span class="cl-state">' + callState(c) + '</span><div class="cl-btns">' +
      (c.dir === 'in' && c.phase === 'ringing' ? btn('decline', 'Decline', 'end') + btn('accept', 'Accept', 'go') : btn('mute', c.muted ? 'Unmute' : 'Mute', c.muted ? 'on' : '') + btn('hang', 'End', 'end')) + '</div></div>';
    if (next !== html || c !== shown?.call) {
      shown = { call: c, phase: c?.phase, muted: c?.muted, at: performance.now() };
      el.innerHTML = html = next;
      for (const b of el.querySelectorAll('.cl-btn')) setPhoneShortcut(b, KEYS[b.dataset.act]);
      const name = el.querySelector('.cl-name');
      if (c) name.textContent = calls.name(c.code);
      paintFaces(el);
    }
  };
  return {
    id: 'call',
    name: 'Call',
    icon: ICONS.call,
    hidden: true,
    syncChip(canOpen) {
      if (TOUCH || !chip) return;
      const live = canOpen && K.live('phone') && document.hasFocus() && (document.activeElement === document.body || document.activeElement === chip);
      if (live !== chip.hasAttribute('data-shortcut')) setShortcut(chip, live ? 'phone' : null, RESERVED);
    },
    shortcutRoot(e) {
      const c = calls.call;
      if (!c || c !== shown?.call || e?.timeStamp < shown.at) return null;
      return c.phase === shown.phase && c.muted === shown.muted ? el : null;
    },
    draw: () => { if (el && !el.hidden) draw(); },
    render(root) {
      el = root;
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'accept') calls.accept();
        else if (act === 'decline') calls.decline();
        else if (act === 'mute') calls.mute();
        else if (act === 'hang') calls.hangUp();
        if (act === 'decline' || act === 'hang') done();
        draw();
      });
    },
    onOpen() {
      chip?.blur();
      html = '';
      draw();
      clearInterval(timer);
      timer = setInterval(draw, 500);
    },
    onLeave: () => clearInterval(timer),
  };
}
