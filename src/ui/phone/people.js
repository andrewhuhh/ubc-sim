// Where another player is and what they're doing, from what this client knows: players in view (net peers), the
// room's player list (net/everyone.js) and friends' presence (net/social.js). Nearby, Friends and the profile read it.
import { HOME_ROOM } from '../../net/protocol.js';
import { atHome } from '../../activities/residences/homedata.js';
import { hubOf } from '../../interiors/hubdata.js';
import { undoBtn, confirmUndo } from '../kit/undo.js';
import { face } from '../face.js';
import { icon } from '../kit/icons.js';

export const BUSY = new Set(['ride', 'sit', 'drive']);
const DOING = { walk: 'Walking', air: 'In the air', climb: 'Climbing', ride: 'Riding', swim: 'Swimming', sit: 'Sitting', drive: 'Driving', study: 'Studying' };
const REQUESTED = { label: 'Requested', undo: 'Cancel request', ask: 'Cancel?' };
/** The Requested button on an outgoing friend request (data-act="cancel"): Cancel request on hover, a confirming tap on touch. */
export const requestedBtn = (code, cls = '', attrs = '') => undoBtn('cancel:' + code, REQUESTED, cls, ' data-act="cancel"' + attrs);
/** For a click on requestedBtn: true when it should cancel now, false when the tap only armed it. */
export const confirmCancel = (code, e) => confirmUndo('cancel:' + code, e);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** Your own row, pinned on top of Nearby and Friends: portrait, name and You; a click (data-act="profile", no code) opens your profile. */
export const selfRow = (L, invite = false) => '<ul class="ui-group fr-list"><li class="ui-row nm-open nm-me" data-act="profile">' + face(L, L?.name) + '<span class="fr-name"><b>' + esc(L?.name || 'Player') + '</b><small>You</small></span>' + (invite ? inviteBtn : '') + '</li></ul>';
/** Invite a friend (net/invite.js shareInvite), on your own row in Friends and Nearby and in the Party app. */
export const inviteBtn = '<span class="fr-acts"><button type="button" class="ui-btn sm primary" data-act="invite-link">' + icon('plus', 'sm') + 'Invite a friend</button></span>';
export const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');

export function people({ net, social, list, me }) {
  const dist = (x, z) => (Number.isFinite(x) && Number.isFinite(z) ? Math.hypot(x - me().x, z - me().z) : Infinity);
  const peer = (code) => {
    for (const p of net.peers.values()) if (p.code === code) return p;
    return null;
  };
  const row = (code) => {
    for (const r of list.rows.values()) if (r.code === code) return r;
    return null;
  };
  return {
    peer,
    dist,
    /** { code, name, look, d, far, mode, away, busy, here, where, inn } for a player this client knows about, or null when it knows nothing. */
    find(code) {
      if (!code) return null;
      const p = peer(code);
      if (p) return { code, name: p.name, look: p.look, d: p.state ? dist(p.state.x, p.state.z) : Infinity, mode: p.state?.mode, away: !!p.away, busy: BUSY.has(p.state?.mode), here: true };
      const r = row(code);
      if (r) return { code, name: r.name, look: r.look, d: dist(r.x, r.z), far: true, away: r.away, busy: r.busy, here: true, inn: hubOf(r.hub)?.name };
      const o = net.status === 'off' ? null : social.online.get(code);
      if (!o) return null;
      const here = !!o.room && o.room === net.room;
      return { code, name: social.name(code), look: social.friends.get(code)?.look, d: here ? dist(o.x, o.z) : Infinity, far: true, away: !!o.away, here, inn: here ? hubOf(o.hub)?.name : undefined, where: here ? '' : o.room === HOME_ROOM ? atHome(o.x, o.z) : o.room?.startsWith('room-') ? 'In a private room' : 'Online elsewhere' };
    },
  };
}

/** One status line: the hub they're inside, distance, what they're doing, away; or where they are when not in your room. */
export function status(p, { doing = false } = {}) {
  if (!p) return '';
  if (p.where) return p.where;
  return [p.inn ? 'In ' + p.inn : '', p.d < Infinity ? (p.far ? '~' : '') + fmtDist(p.d) : '', doing && !p.far ? DOING[p.mode] || '' : p.busy ? 'Busy' : '', p.away ? 'Away' : ''].filter(Boolean).join(' · ');
}
