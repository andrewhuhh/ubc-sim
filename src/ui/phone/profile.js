// A player's profile, opened by pressing E on them in the world: portrait, name, what they're doing, add friend or
// accept, message, and for friends a coin flip challenge (activities/duel/coinflip.js). Hidden from the home screen.
import { ICONS } from './icons.js';
import { face, paintFaces } from '../face.js';
import { DUEL } from '../../net/protocol.js';
import { balance, money } from '../../economy/wallet.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const DOING = { walk: 'Walking', air: 'In the air', climb: 'Climbing', ride: 'Riding', swim: 'Swimming', sit: 'Sitting', drive: 'Driving', study: 'Studying' };
const CHIPS = [100, 500, 2000, 10000];
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ERRORS = { rate_limited: 'Too many requests. Try later.', friends_full: 'Your friends list is full.' };

export function profileApp({ social, flip, peer, player, message, toast, tip, done }) {
  let el = null, timer = 0, html = '', who = null, note = '', wager = DUEL.min;
  const draw = () => {
    if (!who) return;
    const p = peer(who.code), rel = social.relation(who.code), f = social.friends.get(who.code);
    const name = f?.name || p?.name || who.name || 'Player', look = p?.look || f?.look || who.look;
    const sub = [p?.state ? fmtDist(Math.hypot(p.state.x - player.pos.x, p.state.z - player.pos.z)) : '', DOING[p?.state?.mode] || '', p?.away ? 'Away' : ''].filter(Boolean).join(' · ');
    const since = f?.since ? 'Friends since ' + dateFmt.format(new Date(f.since)) : '';
    const rb = !social.ready ? '' : rel === 'friend' ? '<button type="button" class="ui-btn sm on" disabled>Friends</button>' :
      rel === 'outgoing' ? '<button type="button" class="ui-btn sm" disabled>Requested</button>' :
      rel === 'blocked' ? '' : '<button type="button" class="ui-btn sm primary" data-act="' + (rel === 'incoming' ? 'accept' : 'add') + '">' + (rel === 'incoming' ? 'Accept' : 'Add friend') + '</button>';
    const duel = rel !== 'friend' ? '' :
      '<h3 class="ui-h">Coin flip</h3><div class="pf-duel ui-group"><div class="pf-chips">' + CHIPS.map((c) => '<button type="button" class="ui-btn sm' + (c === wager ? ' on' : '') + '" data-chip="' + c + '">' + money(c).replace('.00', '') + '</button>').join('') +
      '</div><div class="pf-wager"><span>$</span><input class="ui-input" type="number" min="' + DUEL.min / 100 + '" step="1" inputmode="decimal" value="' + wager / 100 + '" aria-label="Wager"><button type="button" class="ui-btn primary" data-act="flip"' + (flip.busy ? ' disabled' : '') + '>Challenge</button></div>' +
      '<small class="pf-note">' + esc(note || 'You have ' + money(balance())) + '</small></div>';
    const next = '<div class="pf">' + face(look, name, ' lg') + '<b class="pf-name">' + esc(name) + '</b><span class="pf-sub">' + esc(sub || since) + '</span>' + (sub && since ? '<span class="pf-sub">' + esc(since) + '</span>' : '') +
      '<div class="pf-btns" data-tip-clear>' + rb + (social.ready ? '<button type="button" class="ui-btn sm" data-act="message">Message</button>' : '') + '</div></div>' + duel;
    if (next === html) return;
    const input = el.querySelector('.pf-wager input'), typing = document.activeElement === input;
    if (typing) return;
    el.innerHTML = html = next;
    paintFaces(el);
  };
  return {
    id: 'profile',
    name: 'Profile',
    icon: ICONS.friends,
    color: '#5e5ce6',
    hidden: true,
    /** Shows this player ({ code, name, look }) the next time the app opens. */
    show(person) {
      if (who?.code !== person.code) note = '';
      who = person;
      html = '';
    },
    render(root) {
      el = root;
      el.addEventListener('input', (e) => {
        if (!e.target.matches('.pf-wager input')) return;
        wager = Math.round(Number(e.target.value) * 100) || 0;
        for (const b of el.querySelectorAll('[data-chip]')) b.classList.toggle('on', Number(b.dataset.chip) === wager);
      });
      el.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-chip]');
        if (chip) {
          wager = Number(chip.dataset.chip);
          html = '';
          return draw();
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act || !who) return;
        if (act === 'message') return message(who.code);
        if (act === 'flip') {
          note = flip.challenge(who.code, wager) || '';
          html = '';
          draw();
          return note ? null : done();
        }
        e.target.disabled = true;
        const err = await social.act(act, who.code);
        if (err) toast(ERRORS[err] || "Couldn't send the request", 1800);
        html = '';
        draw();
      });
      social.listen('friends', () => { if (!el.hidden) { html = ''; draw(); } });
    },
    onOpen() {
      html = '';
      draw();
      if (social.isFriend(who?.code)) tip(el.querySelector('.pf-duel'));
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => clearInterval(timer),
  };
}
