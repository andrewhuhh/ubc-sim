// The Party app: your party (leader, who's offline or in the call, kick for the leader), the party call (join, mute,
// leave), Leave, invites waiting for you, the players in view you can invite, and Share invite link (net/invite.js). Parties live on the server (net/party.js); party chat is /p in the chat box.
// While you host in your own room (residences/visits.js), the party you came from can be invited over: the region's
// roster of it (residences/visitcrew.js), read again every READ_MS while the app is open.
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { face, paintFaces } from '../face.js';
import { PARTY } from '../../net/protocol.js';
import { VISIT_ERRORS } from '../../activities/residences/visits.js';
import { socialKeys } from './socialkeys.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const btn = (act, code, text, extra = '', cls = 'sm') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';
const NEARBY = 8;
/** How long (ms) a room invite's button stays Sent. */
const SENT_MS = 10000;
/** How often (ms) the open app reads the party's live roster while you host (the region allows one every 6 s). */
const READ_MS = 6000;

export function partyApp({ party, call, net, social, player, me, look, visits = null, crew = null, toast = () => {}, invite = null }) {
  const keys = socialKeys();
  let el = null, timer = 0, html = '';
  const sent = new Map(), asked = new Map(), refused = new Set();
  const over = () => (visits?.hosting && crew ? crew.list((code) => social.isFriend(code), (code) => refused.has(code) || social.relation(code) === 'blocked' || visits.isGuest(code) || (social.isFriend(code) && !social.online.has(code))) : []);
  const dist = (p) => (p?.state ? Math.hypot(p.state.x - player.pos.x, p.state.z - player.pos.z) : Infinity);
  let read = -Infinity;
  const draw = () => {
    if (!el || el.hidden) return;
    if (visits?.hosting && crew && performance.now() - read >= READ_MS) {
      read = performance.now();
      crew.refresh().then(() => { html = ''; draw(); });
    }
    const mine = me();
    const rows = [];
    if (party.id) {
      const acts = (m) => (party.leading && m.code !== mine ? btn('kick', m.code, icon('x', 'sm'), ' aria-label="Remove" title="Remove"', 'icon sm') : '');
      const info = (m) => [m.code === party.lead ? 'Leader' : '', party.call.has(m.code) ? 'In call' : '', !m.on ? 'Offline' : m.code === mine ? 'You' : (() => { const d = dist(party.peerOf(m.code)); return d < Infinity ? fmtDist(d) : ''; })()].filter(Boolean).join(' · ');
      rows.push('<h3 class="ui-h">Party · ' + party.size + '/' + PARTY.max + '</h3><ul class="ui-group fr-list">' + party.members.map((m) =>
        '<li class="ui-row' + (m.on ? '' : ' off') + '">' + face(look(m.code), m.name) + '<span class="fr-name"><b>' + esc(m.name) + '</b><small>' + info(m) + '</small></span><span class="fr-acts">' + acts(m) + '</span></li>').join('') + '</ul>');
    }
    if (invite && party.ready && party.size < PARTY.max) rows.push('<div class="pt-foot">' + btn('invite-link', '', icon('plus', 'sm') + 'Share invite link', '', 'sm primary') + '</div>');
    const home = over();
    if (home.length) {
      const now = performance.now();
      rows.push('<h3 class="ui-h">Invite to your room</h3><ul class="ui-group fr-list" data-over>' + home.map((m) => {
        const wait = now - (asked.get(m.code) ?? -Infinity) < SENT_MS;
        return '<li class="ui-row">' + face(look(m.code), m.name) + '<span class="fr-name"><b>' + esc(m.name) + '</b><small>' + (m.friend ? 'Friend' : 'Party') + '</small></span><span class="fr-acts">' + btn('over', m.code, wait ? 'Sent' : 'Invite', wait ? ' disabled' : '') + '</span></li>';
      }).join('') + '</ul>');
    }
    if (party.invites.size) {
      rows.push('<h3 class="ui-h">Invites</h3><ul class="ui-group fr-list">' + [...party.invites].map(([code, inv]) =>
        '<li class="ui-row" data-at="' + esc(inv.at) + '">' + face(look(code), inv.name) + '<span class="fr-name"><b>' + esc(inv.name) + '</b><small>' + Math.max(1, inv.n) + '/' + PARTY.max + '</small></span><span class="fr-acts">' + btn('no', code, 'Decline') + btn('yes', code, 'Join', '', 'sm primary') + '</span></li>').join('') + '</ul>');
    }
    if (party.canInvite) {
      const now = performance.now();
      const near = [...net.peers.values()].filter((p) => p.code && !party.has(p.code) && social.relation(p.code) !== 'blocked').map((p) => ({ p, d: dist(p) })).sort((a, b) => a.d - b.d).slice(0, NEARBY);
      if (near.length) {
        rows.push('<h3 class="ui-h">Invite to party</h3><ul class="ui-group fr-list">' + near.map(({ p, d }) => {
          const wait = now - (sent.get(p.code) ?? -Infinity) < PARTY.invite;
          return '<li class="ui-row">' + face(p.look, p.name) + '<span class="fr-name"><b>' + esc(p.name) + '</b><small>' + (d < Infinity ? fmtDist(d) : '') + '</small></span><span class="fr-acts">' + btn('invite', p.code, wait ? 'Sent' : 'Invite', wait ? ' disabled' : '') + '</span></li>';
        }).join('') + '</ul>');
      }
    }
    if (party.id) {
      const voice = !call.on ? btn('join', '', icon('phone', 'sm') + (party.call.size ? 'Join call' : 'Start call'), '', 'sm primary')
        : btn('mute', '', icon(call.muted ? 'mic-off' : 'mic', 'sm') + (call.muted ? 'Unmute' : 'Mute')) + btn('hang', '', icon('phone', 'sm') + 'Leave call', '', 'sm danger');
      rows.push('<div class="pt-foot">' + voice + btn('leave', '', icon('log-out', 'sm') + 'Leave party') + '</div>');
    }
    if (!rows.length) rows.push('<p class="ui-empty">' + (!party.ready ? 'Parties need you online.' : 'No one nearby to invite.') + '</p>');
    const next = rows.join('');
    if (next === html) return;
    el.innerHTML = html = next;
    keys.draw(el, party.id);
    paintFaces(el);
  };
  return {
    id: 'party',
    name: 'Party',
    icon: ICONS.party,
    ...keys.routes,
    draw,
    render(root) {
      el = root;
      keys.mount(root);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const code = b.dataset.code, act = b.dataset.act;
        if (act === 'invite-link') return invite();
        if (act === 'over') {
          asked.set(code, performance.now());
          visits.invite(code).then((err) => {
            if (err === VISIT_ERRORS.blocked || err === VISIT_ERRORS.not_friend || err === VISIT_ERRORS.not_party) refused.add(code);
            if (err) asked.delete(code);
            toast(err || 'Invite sent', 1600);
            html = '';
            draw();
          });
        } else if (act === 'invite') {
          party.invite(code);
          sent.set(code, performance.now());
        } else if (act === 'yes' || act === 'no') {
          const inv = party.invites.get(code);
          if (!inv || String(inv.at) !== b.closest('li').dataset.at || performance.now() - inv.at >= PARTY.invite) return;
          if (act === 'yes') party.accept(code);
          else party.decline(code);
        } else if (act === 'kick') party.kick(code);
        else if (act === 'leave') party.leave();
        else if (act === 'join') call.join();
        else if (act === 'mute') call.mute();
        else if (act === 'hang') call.leave();
        html = '';
        draw();
      });
      party.listen('change', () => { html = ''; draw(); });
    },
    onOpen() {
      invite?.warm?.();
      html = '';
      read = -Infinity;
      draw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave() {
      keys.reset();
      clearInterval(timer);
    },
  };
}
