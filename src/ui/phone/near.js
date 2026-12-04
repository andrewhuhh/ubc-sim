// The Near me app (Tab): everyone in your room, in three groups: friends, strangers in view (nearest first) and
// everyone else from the region's player list (net/everyone.js), with add-friend and message.
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { face, paintFaces } from '../face.js';
import { roomList } from '../../net/everyone.js';
import { RT } from '../../net/protocol.js';
import { safetyButtons, safetyAct } from './safetyacts.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const btn = (act, code, text, extra = '', cls = 'sm') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';
const BUSY = new Set(['ride', 'sit', 'drive']);
const byDist = (a, b) => a.d - b.d || a.name.localeCompare(b.name);

export function nearApp({ mp, social, player, message, toast }) {
  let el = null, timer = 0, html = '', open = null;
  const safety = mp.safety;
  const list = roomList(mp.net);
  const draw = () => {
    const net = mp.net, me = player.pos;
    const dist = (x, z) => (Number.isFinite(x) && Number.isFinite(z) ? Math.hypot(x - me.x, z - me.z) : Infinity);
    const seen = new Set(), people = [];
    const add = (key, p) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (!p.code || (p.code !== social.code && social.relation(p.code) !== 'blocked')) people.push(p);
    };
    for (const p of net.peers.values()) add(p.code || p.id, { code: p.code, name: p.name, look: p.look, d: p.state ? dist(p.state.x, p.state.z) : Infinity, away: p.away, busy: BUSY.has(p.state?.mode) });
    for (const r of list.rows.values()) add(r.code || 'tid' + r.tid, { ...r, d: dist(r.x, r.z), far: true });
    if (net.status !== 'off') {
      for (const [code, o] of social.online) if (o.room === net.room) add(code, { code, name: social.name(code) || 'Player', look: social.friends.get(code)?.look, d: dist(o.x, o.z), away: o.away, far: true });
    }
    const friend = (p) => social.relation(p.code) === 'friend';
    const friends = people.filter(friend).sort(byDist);
    const nearby = people.filter((p) => !friend(p) && p.d <= RT.view).sort(byDist);
    const rest = people.filter((p) => !friend(p) && !(p.d <= RT.view)).sort(byDist);
    const row = (p) => {
      const rel = social.relation(p.code);
      const acts = !p.code || !social.ready ? '' :
        (rel === 'friend' ? '' : rel === 'outgoing' ? btn('add', p.code, 'Requested', ' disabled') : btn(rel === 'incoming' ? 'accept' : 'add', p.code, rel === 'incoming' ? 'Accept' : 'Add')) +
        btn('message', p.code, icon('message-square', 'sm'), ' aria-label="Message" title="Message"', 'icon sm');
      const info = [p.d < Infinity ? (p.far ? '~' : '') + fmtDist(p.d) : '', p.busy ? 'busy' : '', p.away ? 'away' : ''].filter(Boolean).join(' · ');
      const more = p.code && social.ready ? ' data-act="more" data-code="' + esc(p.code) + '"' : '';
      return '<li class="ui-row' + (rel === 'friend' ? ' friend' : '') + '">' + face(p.look, p.name) + '<span class="fr-name"' + more + '><b>' + esc(p.name) + '</b><small>' + info + '</small></span><span class="fr-acts">' + acts + '</span></li>' +
        (more && open === p.code ? '<li class="ui-row fr-more"><span class="fr-acts">' + safetyButtons(safety, p.code, btn) + '</span></li>' : '');
    };
    const group = (title, rows) => (rows.length ? '<h3 class="ui-h">' + title + ' · ' + rows.length + '</h3><ul class="ui-group fr-list">' + rows.map(row).join('') + '</ul>' : '');
    const next = (mp.code ? '<h3 class="ui-h">Private room ' + esc(mp.code) + '</h3>' : '') +
      (people.length ? group('Friends', friends) + group('Nearby', nearby) + group('Everyone else', rest) : '<p class="ui-empty">' + (net.status === 'off' ? 'Multiplayer is off.' : 'Nobody here.') + '</p>');
    if (next === html) return;
    el.innerHTML = html = next;
    paintFaces(el);
  };
  return {
    id: 'near',
    name: 'Near me',
    icon: ICONS.near,
    color: '#ff9f0a',
    render(root) {
      el = root;
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const code = b.dataset.code, act = b.dataset.act;
        if (act === 'message') return message(code);
        if (act === 'more') open = open === code ? null : code;
        else {
          b.disabled = true;
          if (await safetyAct(act, code, { safety, social, toast })) {
            if (act === 'block') open = null;
          } else {
            const err = await social.act(act === 'accept' ? 'accept' : 'add', code);
            if (err) toast(err === 'rate_limited' ? 'Too many requests. Try later.' : "Couldn't send the request", 1800);
          }
        }
        html = '';
        draw();
      });
      social.listen('friends', () => { if (!el.hidden) { html = ''; draw(); } });
    },
    onOpen() {
      list.open();
      html = '';
      draw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => {
      clearInterval(timer);
      list.close();
      open = null;
    },
  };
}
