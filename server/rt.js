import { RT, cleanRoom, regionName } from '../src/net/protocol.js';
import { HttpError, json } from './http.js';
import { requireSession } from './session.js';

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const ICE_TTL = 24 * 3600;

/** GET /api/rt?room=world: upgrades to a WebSocket held by the room's Region Durable Object (server/region.js). */
export async function realtime(request, env) {
  if (request.headers.get('Upgrade') !== 'websocket') throw new HttpError(426, 'websocket_required');
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) throw new HttpError(403, 'bad_origin');
  const room = cleanRoom(url.searchParams.get('room'));
  if (!room) throw new HttpError(400, 'bad_room');
  const { accountId } = await requireSession(env, request);
  const stub = env.REGION.get(env.REGION.idFromName(regionName(room)));
  return stub.fetch(new Request(url.origin + RT.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId } }));
}

/**
 * GET /api/rt/ice: ICE servers for proximity voice. With the TURN_KEY_ID and TURN_KEY_TOKEN secrets set it returns
 * short-lived Cloudflare TURN credentials; without them, or when that call fails, STUN only.
 */
export async function ice(request, env) {
  await requireSession(env, request);
  if (env.TURN_KEY_ID && env.TURN_KEY_TOKEN) {
    try {
      const res = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.TURN_KEY_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: ICE_TTL }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.iceServers)) return json({ iceServers: data.iceServers, turn: true }, 200, { 'Cache-Control': 'private, max-age=3600' });
    } catch (err) {
      console.error('rt ice', err);
    }
  }
  return json({ iceServers: STUN, turn: false });
}
