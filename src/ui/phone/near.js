// The Nearby app (Tab): friends online, strangers in view (nearest first) and everyone else in your room from the
// region's player list (net/everyone.js), which the phone asks for as it comes out so it is usually here already.
// Until it is, the summary's names and a few placeholder rows stand in. A row opens the player's profile; your own
// row, pinned on top, opens yours.
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { CONFIRM } from '../kit/confirm.js';
import { face, paintFaces } from '../face.js';
import { RT } from '../../net/protocol.js';
import { BUSY, status, requestedBtn, confirmCancel, selfRow } from './people.js';
import { nameBadges } from '../badges.js';
import { socialKeys } from './socialkeys.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const btn = (act, code, text, extra = '', cls = 'sm') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';
const byDist = (a, b) => a.d - b.d || a.name.localeCompare(b.name);
const SKELETONS = 6;
/** How long (ms) Ask to leave stays armed for its confirming second tap. */
const ARM_MS = 3000;

export function nearApp({ mp, social, list, people, profile, message, toast, me, visits = null, invite = null }) {
  let leaving = null;
  let el = null, timer = 0, html = '';
  const keys = socialKeys();
  const guest = (code) => visits?.isGuest(code) && (people.peer(code) || code);
  const draw = () => {
    const net = mp.net;
    if (leaving && (leaving.until <= performance.now() || leaving.peer !== guest(leaving.code))) leaving = null;
    const seen = new Set(), all = [];
    const add = (key, p) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (!p.code || (p.code !== social.code && social.relation(p.code) !== 'blocked')) all.push(p);
    };
    for (const p of net.peers.values()) add(p.code || p.id, { code: p.code, name: p.name, look: p.look, d: p.state ? people.dist(p.state.x, p.state.z) : Infinity, away: p.away, busy: BUSY.has(p.state?.mode), here: true });
    for (const r of list.rows.values()) add(r.code || 'tid' + r.tid, { ...r, d: people.dist(r.x, r.z), far: true });
    if (net.status !== 'off') for (const code of social.online.keys()) if (social.relation(code) === 'friend') add(code, { ...people.find(code), name: social.name(code) || 'Player' });
    const friend = (p) => social.relation(p.code) === 'friend';
    const friends = all.filter(friend).sort((a, b) => (!!a.where - !!b.where) || byDist(a, b));
    const nearby = all.filter((p) => !friend(p) && p.d <= RT.view).sort(byDist);
    const rest = all.filter((p) => !friend(p) && !(p.d <= RT.view)).sort(byDist);
    const row = (p) => {
      const rel = social.relation(p.code), open = p.code && social.ready;
      const removing = leaving && leaving.code === p.code && leaving.until > performance.now();
      const acts = !open ? '' :
        (rel === 'friend' ? '' : rel === 'outgoing' ? requestedBtn(p.code, ' sm', ' data-code="' + esc(p.code) + '"') : btn(rel === 'incoming' ? 'accept' : 'add', p.code, rel === 'incoming' ? 'Accept' : 'Add')) +
        btn('message', p.code, icon('message-square', 'sm'), ' aria-label="Message" title="Message"', 'icon sm') +
        (p.here && visits?.isGuest(p.code) ? btn('remove', p.code, removing ? CONFIRM : 'Ask to leave', removing ? ' aria-description="Ask ' + esc(p.name) + ' to leave"' : '', removing ? 'sm ghost armed' : 'sm ghost') : '');
      const at = open ? ' data-act="profile" data-code="' + esc(p.code) + '"' : '';
      return '<li class="ui-row' + (rel === 'friend' ? ' friend' : '') + (open ? ' nm-open' : '') + '"' + at + '>' + face(p.look, p.name) + '<span class="fr-name"><b>' + esc(p.name) + (p.code && nameBadges(p.code) ? ' ' + nameBadges(p.code) : '') + '</b><small>' + status(p) + '</small></span><span class="fr-acts">' + acts + '</span></li>';
    };
    const group = (title, rows, extra = '', n = rows.length) => (rows.length || extra ? '<h3 class="ui-h">' + title + ' · ' + n + '</h3><ul class="ui-group fr-list">' + rows.map(row).join('') + extra + '</ul>' : '');
    const sum = list.summary, others = Math.max(sum?.n ?? 0, (net.population || 0) - 1);
    const known = nearby.length + rest.length + friends.filter((p) => !p.where).length;
    const missing = list.live && !list.fresh ? Math.max(0, others - known) : 0;
    const names = (sum?.names || []).filter((n) => !all.some((p) => p.name === n));
    const skeleton = Array.from({ length: Math.min(missing, SKELETONS) }, (_, i) => '<li class="ui-row nm-skel" aria-hidden="true"><i class="face"></i><span class="fr-name">' + (names[i] ? '<b>' + esc(names[i]) + '</b>' : '<b><i></i></b>') + '<small><i></i></small></span></li>').join('');
    const next = selfRow(me(), !!invite) + (mp.code ? '<h3 class="ui-h">Private room ' + esc(mp.code) + '</h3>' : '') +
      (all.length || skeleton ? group('Friends online', friends) + group('Within ' + RT.view + ' m', nearby) + group('Everyone else', rest, skeleton, rest.length + missing) :
        '<p class="ui-empty">' + (net.status === 'off' ? 'Multiplayer is off.' : 'Nobody here.') + '</p>');
    if (next === html) return;
    el.innerHTML = html = next;
    keys.draw(el);
    paintFaces(el);
  };
  const redraw = () => { if (el && !el.hidden) { html = ''; draw(); } };
  return {
    id: 'near',
    name: 'Nearby',
    icon: ICONS.near,
    ...keys.routes,
    render(root) {
      el = root;
      keys.mount(root);
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const code = b.dataset.code, act = b.dataset.act;
        if (act === 'invite-link') return invite();
        if (act === 'profile') return profile(code || null, { id: 'near', name: 'Nearby' });
        if (act === 'message') return message(code);
        if (act === 'remove') {
          const peer = guest(code);
          if (!peer) {
            leaving = null;
            return redraw();
          }
          if (leaving?.code !== code || leaving.peer !== peer || leaving.until <= performance.now()) {
            leaving = { code, peer, until: performance.now() + ARM_MS };
            return redraw();
          }
          leaving = null;
          b.disabled = true;
          const err = await visits.remove(code);
          if (err) toast(err, 1800);
          return redraw();
        }
        if (act === 'cancel' && !confirmCancel(code, e)) return redraw();
        b.disabled = true;
        const err = await social.act(act === 'accept' || act === 'cancel' ? act : 'add', code);
        if (err) toast(err === 'rate_limited' ? 'Too many requests. Try later.' : act === 'cancel' ? "Couldn't cancel the request" : "Couldn't send the request", 1800);
        redraw();
      });
      social.listen('friends', redraw);
      list.listen(() => { if (el && !el.hidden) draw(); });
    },
    onOpen() {
      invite?.warm?.();
      list.watch('near', true);
      redraw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => {
      leaving = null;
      keys.reset();
      clearInterval(timer);
      list.watch('near', false);
    },
  };
}
