// Invite links as data (INVITE in net/protocol.js): reading a link, writing one, and turning the server's landing answer
// into what the newcomer's game does. No DOM or network here, so the API tests import it.
import { INVITE } from './protocol.js';

/** The invite token a page's query carries (?i=), or null for none or a malformed one. */
export function inviteToken(search = '') {
  const t = new URLSearchParams(search).get(INVITE.param);
  return t && INVITE.token.test(t) ? t : null;
}

/** The link for `token` at `base` (origin and path), with `room` (a private room's code) when the inviter is in one. */
export function inviteUrl(base, token, room = null) {
  const u = new URL(base);
  u.search = '';
  u.hash = '';
  if (room) u.searchParams.set('room', room);
  u.searchParams.set(INVITE.param, token);
  return u.href;
}

/** `search` without the invite token, so a reload or a shared address doesn't land again or count as invited. */
export function withoutInvite(search = '') {
  const q = new URLSearchParams(search);
  q.delete(INVITE.param);
  const s = q.toString();
  return s ? '?' + s : '';
}

/** A spot INVITE.near m from the inviter at `at` on the side of `from` (the newcomer), facing the inviter. */
export function landSpot(at, from = null) {
  const [x, z] = at;
  let dx = from ? from[0] - x : 0, dz = from ? from[1] - z : 1;
  const d = Math.hypot(dx, dz);
  if (!(d > 0.01)) [dx, dz] = [0, 1];
  else [dx, dz] = [dx / d, dz / d];
  const sx = x + dx * INVITE.near, sz = z + dz * INVITE.near;
  return { x: sx, z: sz, heading: Math.atan2(x - sx, z - sz) };
}

/**
 * What the newcomer does with GET /api/invite's answer ({ status, data }) while in `room` at `from` ([x, z]):
 *   { land, x, z, heading, name }  beside the inviter in this room;
 *   { name, away: true }           the inviter is offline, in another room or somewhere nobody can join;
 *   { gone: 'expired' | 'not_found' } a dead link;
 *   null                           nothing to do (your own link, a malformed token, no answer).
 */
export function landing(res, room, from = null) {
  const d = res?.data;
  if (res?.status === 410) return { gone: 'expired' };
  if (res?.status === 404) return { gone: 'not_found' };
  if (!res || res.status !== 200 || !d || d.self) return null;
  const name = String(d.name || 'Your friend').slice(0, 18);
  const at = Array.isArray(d.at) && d.at.length === 2 && d.at.every(Number.isFinite) ? d.at : null;
  if (!at || d.room !== room) return { name, away: true };
  return { land: true, ...landSpot(at, from), name };
}
