// The call screen: who you're calling or who is calling, the call time, and answer, decline, mute and end.
import { ICONS } from './icons.js';
import { face, paintFaces } from '../face.js';

const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const STATES = { connecting: 'Connecting…' };

/** The words for the call's state: Calling…, Incoming call, Connecting… or the time on the call. */
export const callState = (c) => (c.phase === 'live' ? clock(Date.now() - c.since) : c.phase === 'ringing' ? (c.dir === 'in' ? 'Incoming call' : 'Calling…') : STATES[c.phase]);

export function callApp({ calls, look, done }) {
  let el = null, timer = 0, html = '';
  const btn = (act, text, cls) => '<button type="button" class="cl-btn ' + cls + '" data-act="' + act + '">' + text + '</button>';
  const draw = () => {
    const c = calls.call;
    const next = !c ? '<div class="cl"><b class="cl-name">Call ended</b></div>' :
      '<div class="cl">' + face(look(c.code), calls.name(c.code), ' lg') + '<b class="cl-name"></b><span class="cl-state">' + callState(c) + '</span><div class="cl-btns">' +
      (c.dir === 'in' && c.phase === 'ringing' ? btn('decline', 'Decline', 'end') + btn('accept', 'Accept', 'go') : btn('mute', c.muted ? 'Unmute' : 'Mute', c.muted ? 'on' : '') + btn('hang', 'End', 'end')) + '</div></div>';
    if (next !== html) {
      el.innerHTML = html = next;
      const name = el.querySelector('.cl-name');
      if (c) name.textContent = calls.name(c.code);
      paintFaces(el);
    }
  };
  return {
    id: 'call',
    name: 'Call',
    icon: ICONS.call,
    color: '#34c759',
    hidden: true,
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
      html = '';
      draw();
      clearInterval(timer);
      timer = setInterval(draw, 500);
    },
    onLeave: () => clearInterval(timer),
  };
}
