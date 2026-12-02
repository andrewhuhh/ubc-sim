// The coin flip screen: a friend's challenge with Accept and Decline and the time left to answer, your own
// challenge waiting on them, then the toss and who won. activities/duel/coinflip.js runs the duel.
import { ICONS } from './icons.js';
import { face, paintFaces } from '../face.js';
import { money } from '../../economy/wallet.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export function flipApp({ flip, look, tip, done }) {
  let el = null, timer = 0, html = '';
  const btn = (act, text, cls) => '<button type="button" class="cl-btn ' + cls + '" data-act="' + act + '">' + text + '</button>';
  const draw = () => {
    const d = flip.cur;
    const btns = !d ? '' : d.dir === 'in' && d.phase === 'ask' ? btn('no', 'Decline', 'end') + btn('yes', 'Accept', 'go') : d.phase === 'off' || d.phase === 'done' ? btn('ok', 'Done', '') : '';
    const next = !d ? '<div class="cl"><b class="cl-name">No flip</b></div>' :
      '<div class="cl fl ' + d.phase + (d.won ? ' won' : '') + '">' + face(look(d.code), flip.name(d.code), ' lg') + '<b class="fl-amt">' + money(d.c) + '</b><span class="cl-state">' + esc(flip.status()) + '</span>' +
      '<div class="ui-meter thin fl-time"' + (flip.left() == null ? ' hidden' : '') + '><i></i></div><div class="cl-btns">' + btns + '</div></div>';
    if (next !== html) {
      el.innerHTML = html = next;
      paintFaces(el);
    }
    const left = flip.left(), bar = el.querySelector('.fl-time > i');
    if (bar && left != null) bar.style.width = (left * 100).toFixed(1) + '%';
  };
  return {
    id: 'flip',
    name: 'Coin flip',
    icon: ICONS.friends,
    color: '#f2a900',
    hidden: true,
    draw: () => { if (el && !el.hidden) draw(); },
    render(root) {
      el = root;
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'yes' || act === 'no') flip.answer(act === 'yes');
        if (act === 'ok') {
          flip.close();
          done();
        }
        draw();
      });
    },
    onOpen() {
      html = '';
      draw();
      if (flip.cur?.dir === 'in' && flip.cur.phase === 'ask') tip(el.querySelector('.cl-btns'));
      clearInterval(timer);
      timer = setInterval(draw, 100);
    },
    onLeave: () => {
      clearInterval(timer);
      if (flip.cur && !flip.busy) flip.close();
    },
  };
}
