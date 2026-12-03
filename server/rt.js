import { RT, PRESENCE, CASINO, RACE, cleanRoom, regionName, raceName } from '../src/net/protocol.js';
import { course } from '../src/activities/trials/racerules.js';
import { raceBoard } from './raceboard.js';
import { HttpError, json } from './http.js';
import { requireSession, loadAccount } from './session.js';
import { ensureCode, presence } from './social.js';

function upgrade(request) {
  if (request.headers.get('Upgrade') !== 'websocket') throw new HttpError(426, 'websocket_required');
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) throw new HttpError(403, 'bad_origin');
  return url;
}

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const ICE_TTL = 24 * 3600;

/** GET /api/rt?room=world: upgrades to a WebSocket held by the room's Region Durable Object (server/region.js), with the account's stored name. */
export async function realtime(request, env) {
  const url = upgrade(request);
  const room = cleanRoom(url.searchParams.get('room'));
  if (!room) throw new HttpError(400, 'bad_room');
  const { accountId } = await requireSession(env, request);
  const code = await ensureCode(env, accountId);
  const name = (await loadAccount(env, accountId))?.name || '';
  const stub = env.REGION.get(env.REGION.idFromName(regionName(room)));
  return stub.fetch(new Request(url.origin + RT.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Code': code, 'X-Name': encodeURIComponent(name) } }));
}

/** GET /api/casino?room=world: upgrades to a WebSocket held by the room's Casino Durable Object (server/casino.js), the dealer at every table there. */
export async function casinoSocket(request, env) {
  const url = upgrade(request);
  const room = cleanRoom(url.searchParams.get('room'));
  if (!room) throw new HttpError(400, 'bad_room');
  const { accountId } = await requireSession(env, request);
  const name = (await loadAccount(env, accountId))?.name || 'Player';
  const stub = env.CASINO.get(env.CASINO.idFromName(room));
  return stub.fetch(new Request(url.origin + CASINO.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Name': encodeURIComponent(name), 'X-Room': room } }));
}

/** GET /api/race?room=world&route=loop&pid=netId: upgrades to a WebSocket held by that route's Race Durable Object in the room (server/race.js). */
export async function raceSocket(request, env) {
  const url = new URL(request.url);
  if (url.searchParams.get('board') === '1') {
    const track = course(url.searchParams.get('route'));
    if (!track) throw new HttpError(400, 'bad_route');
    const { accountId } = await requireSession(env, request);
    return json(await raceBoard(env, track.route.id, track.version, accountId), 200, { 'Cache-Control': 'no-store' });
  }
  upgrade(request);
  const room = cleanRoom(url.searchParams.get('room')), route = url.searchParams.get('route') || '', pid = url.searchParams.get('pid') || '';
  if (!room) throw new HttpError(400, 'bad_room');
  if (!course(route)) throw new HttpError(400, 'bad_route');
  if (!/^[\w-]{0,24}$/.test(pid)) throw new HttpError(400, 'bad_pid');
  const { accountId } = await requireSession(env, request);
  const name = (await loadAccount(env, accountId))?.name || 'Player';
  const session = url.searchParams.get('session') || '';
  if (session && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(session)) throw new HttpError(400, 'bad_session');
  const stub = env.RACE.get(env.RACE.idFromName(raceName(room, route) + (session ? '/session/' + session : '')));
  return stub.fetch(new Request(url.origin + RACE.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Name': encodeURIComponent(name), 'X-Room': room, 'X-Route': route, 'X-Pid': pid, 'X-Session': session } }));
}

/** GET /api/presence: upgrades to a WebSocket held by the Presence Durable Object (server/presence.js). */
export async function presenceSocket(request, env) {
  const url = upgrade(request);
  const { accountId } = await requireSession(env, request);
  const code = await ensureCode(env, accountId);
  return presence(env).fetch(new Request(url.origin + PRESENCE.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Code': code } }));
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
