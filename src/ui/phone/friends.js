// The Friends app: your friend code, adding by code, requests, and friends with where they are, message,
// wave, track (an arrow on screen) and find on the map. Share invite link sits on your own row. A name opens the player's profile; your own row, pinned on top, opens yours.
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { FRIEND_ERRORS, WAVE_ERRORS } from './socialerrors.js';
import { face, paintFaces } from '../face.js';
import { HOME_ROOM } from '../../net/protocol.js';
import { atHome } from '../../activities/residences/homedata.js';
import { hubOf } from '../../interiors/hubdata.js';
import { requestedBtn, confirmCancel, selfRow } from './people.js';
import { TOUCH } from '../../core/quality.js';
import { socialKeys } from './socialkeys.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const btn = (act, code, text, cls = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '">' + text + '</button>';

export function friendsApp({ social, wave = null, where, me, marks, message, ping, call, profile, toast, visits = null, invite = null }) {
  const keys = socialKeys();
  let el = null, timer = 0, html = '', note = '';
  const status = (code) => {
    const o = social.online.get(code);
    if (!o) return 'Offline';
    const w = where();
    if (o.room === HOME_ROOM) return atHome(o.x, o.z);
    const inn = o.room && w?.room === o.room ? hubOf(o.hub) : null;
    if (inn) return 'In ' + inn.name + (o.away ? ' · away' : '');
    if (o.room && w?.room === o.room) return fmtDist(Math.hypot(o.x - w.x, o.z - w.z)) + (o.away ? ' · away' : '');
    return o.room?.startsWith('room-') ? 'In a private room' : o.room ? 'Online elsewhere' : 'Online';
  };
  const near = (code) => {
    const o = social.online.get(code), w = where();
    return !!o?.room && (w?.room === o.room || (o.room === HOME_ROOM && !!w?.room && !w.room.startsWith(HOME_ROOM)));
  };
  const waveBtn = (code) => {
    const ready = wave.canWave(code);
    return '<button type="button" class="ui-btn sm icon" data-act="wave" data-code="' + esc(code) + '" aria-label="' + (ready ? 'Wave' : 'Waved') + '" title="' + (ready ? 'Wave' : 'Waved') + '"' + (ready ? '' : ' disabled') + '>' + icon('hand', 'sm') + '</button>';
  };
  const draw = () => {
    if (!social.ready) {
      const next = selfRow(me(), !!invite) + '<p class="ui-empty">Friends need a connection.</p>';
      if (next === html) return;
      el.innerHTML = html = next;
      keys.draw(el);
      paintFaces(el);
      return;
    }
    const person = (f, acts, sub, cls = '') => '<li class="ui-row' + cls + '">' + face(f.look, f.name) + '<span class="fr-name" data-act="profile" data-code="' + esc(f.code) + '"><b>' + esc(f.name || 'Player') + '</b><small>' + sub + '</small></span><span class="fr-acts">' + acts + '</span></li>';
    const friends = [...social.friends.values()].sort((a, b) => (social.online.has(b.code) - social.online.has(a.code)) || String(a.name).localeCompare(String(b.name)));
    const friendRow = (f) => {
      const on = social.online.has(f.code), here = near(f.code), pinned = marks.pinned(f.code);
      const visit = visits?.offer(f.code);
      const acts = (visit ? btn('visit', f.code, visit === 'invite' ? 'Invite' : 'Visit') : '') + (on ? btn('call', f.code, 'Call') : '') + (on && wave ? waveBtn(f.code) : '') + btn('message', f.code, 'Message') + (here ? btn('pin', f.code, pinned ? 'Tracking' : 'Track', pinned ? ' on' : '') + btn('ping', f.code, 'Map') : '');
      return '<li class="ui-row fr-friend' + (on ? ' on' : '') + '" data-code="' + esc(f.code) + '">' + face(f.look, f.name) + '<span class="fr-name" data-act="profile" data-code="' + esc(f.code) + '"><b>' + esc(f.name || 'Player') + '</b><small>' + status(f.code) + '</small></span><span class="fr-acts">' + acts + '</span></li>';
    };
    const next = selfRow(me(), !!invite) +
      (social.incoming.length ? '<h3 class="ui-h">Requests</h3><ul class="ui-group fr-list">' + social.incoming.map((f) => person(f, btn('accept', f.code, 'Accept') + btn('decline', f.code, 'Decline', ' ghost'), 'wants to be friends')).join('') + '</ul>' : '') +
      '<h3 class="ui-h">Friends · ' + friends.filter((f) => social.online.has(f.code)).length + ' online</h3>' +
      (friends.length ? '<ul class="ui-group fr-list">' + friends.map(friendRow).join('') + '</ul>' : '<p class="ui-empty">Add players from Nearby, or by their code.</p>') +
      '<h3 class="ui-h">Add by code</h3><div class="ui-group"><div class="ui-row fr-mine">' + face(me(), 'Me') + '<span>Your code</span><b>' + esc(social.code || '…') + '</b><button type="button" class="ui-btn sm ghost" data-act="copy">Copy</button></div>' +
      '<form class="ui-row fr-add">' + (TOUCH ? '' : '<button type="button" class="ui-btn sm ghost" aria-label="Enter friend code"></button>') + '<input class="ui-input" name="code" maxlength="9" placeholder="Friend code" autocomplete="off" spellcheck="false" aria-label="Friend code"><button class="ui-btn sm" type="submit">' + (TOUCH ? '' : '<kbd class="ui-key sm">Enter</kbd>') + 'Add</button></form></div>' +
      (note ? '<p class="fr-note">' + esc(note) + '</p>' : '') +
      (social.outgoing.length ? '<h3 class="ui-h">Sent</h3><ul class="ui-group fr-list">' + social.outgoing.map((f) => person(f, requestedBtn(f.code, ' sm', ' data-code="' + esc(f.code) + '"'), '')).join('') + '</ul>' : '') +
      (social.blocked.length ? '<h3 class="ui-h">Blocked</h3><ul class="ui-group fr-list">' + social.blocked.map((f) => person(f, btn('unblock', f.code, 'Unblock', ' ghost'), '')).join('') + '</ul>' : '');
    if (next === html) return;
    const input = el.querySelector('.fr-add input'), typed = input?.value, focused = document.activeElement === input;
    el.innerHTML = html = next;
    keys.draw(el);
    paintFaces(el);
    const fresh = el.querySelector('.fr-add input');
    if (typed) fresh.value = typed;
    if (focused) fresh.focus();
  };
  const redraw = () => { if (el && !el.hidden) { html = ''; draw(); } };
  return {
    id: 'friends',
    name: 'Friends',
    icon: ICONS.friends,
    ...keys.routes,
    redraw,
    render(root) {
      el = root;
      keys.mount(root);
      el.addEventListener('click', async (e) => {
        if (e.target.closest('.fr-add [type="button"]')) return el.querySelector('.fr-add input').focus();
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act, code = b.dataset.code;
        if (act === 'copy') {
          navigator.clipboard?.writeText(social.code || '').then(() => toast('Code copied', 1200), () => {});
          return;
        }
        if (act === 'invite-link') return invite();
        if (act === 'profile') return profile(code, { id: 'friends', name: 'Friends' });
        if (act === 'message') return message(code);
        if (act === 'call') return call(code);
        if (act === 'wave') {
          b.disabled = true;
          const why = await wave.wave(code);
          if (why !== 'ok') toast(WAVE_ERRORS[why] || "Couldn't wave. Try again.", 1600);
          return redraw();
        }
        if (act === 'pin') {
          marks.toggle(code);
          return redraw();
        }
        if (act === 'ping') return ping(code);
        if (act === 'visit') {
          const invite = visits.offer(code) === 'invite';
          b.disabled = true;
          const err = await (invite ? visits.invite(code) : visits.ask(code));
          toast(err || (invite ? 'Invite sent' : 'Asked to visit'), 1600);
          return redraw();
        }
        if (act === 'cancel' && !confirmCancel(code, e)) return redraw();
        b.disabled = true;
        const err = await social.act(act, code);
        if (err) toast(FRIEND_ERRORS[err] || "Couldn't do that. Try again.", 1800);
        redraw();
      });
      el.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = e.target.elements.code;
        const err = await social.act('add', input.value);
        note = err ? FRIEND_ERRORS[err] || "Couldn't send the request." : social.isFriend(input.value.replace(/[\s-]/g, '').toUpperCase()) ? 'Added.' : 'Request sent.';
        if (!err) input.value = '';
        redraw();
      });
      social.listen('friends', redraw);
    },
    onOpen() {
      invite?.warm?.();
      note = '';
      redraw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave() {
      keys.reset();
      clearInterval(timer);
    },
  };
}
