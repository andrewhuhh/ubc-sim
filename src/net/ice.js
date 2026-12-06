// ICE servers for every voice peer connection (GET /api/rt/ice, server/rt.js): Cloudflare TURN credentials when the
// server has them, else STUN. A TURN answer is kept for 12 h (the credentials last 24 h); a STUN-only answer or a
// failed fetch (no session yet, offline) is asked again after 30 s instead of sticking for the whole tab. The same answer
// carries the calls' SFU mode (server/sfu.js sfuMode).
import { RT } from './protocol.js';

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const KEEP = 12 * 3600e3;
const RETRY = 30000;

let ask = null, at = -Infinity, turn = false, sfu = 0;

/** Resolves with the iceServers list to use now. */
export function iceServers() {
  const now = Date.now();
  if (ask && now - at < (turn ? KEEP : RETRY)) return ask;
  at = now;
  ask = fetch(RT.path + '/ice', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const list = Array.isArray(d?.iceServers) && d.iceServers.length ? d.iceServers : null;
      turn = !!(list && d.turn);
      sfu = Number.isInteger(d?.sfu) ? d.sfu : 0;
      return list || STUN;
    })
    .catch(() => {
      turn = false;
      return STUN;
    });
  return ask;
}

/** Whether a configuration offers a TURN server. */
export const hasTurn = (servers) => (servers || []).some((s) => [].concat(s?.urls || []).some((u) => /^turns?:/.test(u)));

/** Resolves with the calls' SFU mode from the server: 0 off, 1 only for tabs that ask, 2 every call. */
export const sfuMode = () => iceServers().then(() => sfu);
