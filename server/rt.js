import { RT, PRESENCE, CASINO, RACE, staffRank, cleanRoom, mayJoin, isPass, regionName, raceName } from '../src/net/protocol.js';
import { visitsOn } from './sharedroom.js';
import { hubsOn, hubsFor } from './hubzone.js';
import { course } from '../src/activities/races/racerules.js';
import { HttpError, json } from './http.js';
import { requireSession, loadAccount } from './session.js';
import { ensureName } from './names.js';
import { ensureCode, presence } from './social.js';
import { levelsOf } from './standing.js';
import { isVpn } from './vpn.js';
import { firstEntry } from './funnel.js';
import { sfuMode } from './sfu.js';
import { garageOf } from './cars.js';

function upgrade(request) {
  if (request.headers.get('Upgrade') !== 'websocket') throw new HttpError(426, 'websocket_required');
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) throw new HttpError(403, 'bad_origin');
  return url;
}

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const ICE_TTL = 24 * 3600;

/** The Region of a room: by its name, or for a visitor's pass (protocol.js isPass) by the object id it carries; null when that id is no Region's. */
export function regionOf(env, room) {
  if (!isPass(room)) return env.REGION.get(env.REGION.idFromName(regionName(room)));
  try {
    return env.REGION.get(env.REGION.idFromString(room.slice(room.lastIndexOf('x') + 1)));
  } catch {
    return null;
  }
}

/** GET /api/rt?room=world: upgrades to a WebSocket held by the room's Region Durable Object (server/region.js), with the account's stored name (a nameless account gets its generated one first, names.js ensureName). */
export async function realtime(request, env) {
  const url = upgrade(request);
  const room = cleanRoom(url.searchParams.get('room'));
  if (!room) throw new HttpError(400, 'bad_room');
  const s = await requireSession(env, request), accountId = s.accountId;
  const pass = isPass(room);
  if (pass ? !visitsOn(env) : !mayJoin(room, accountId)) throw new HttpError(403, 'not_yours');
  const code = await ensureCode(env, accountId);
  const vpn = s.vpn || isVpn(request);
  const acct = await loadAccount(env, accountId, vpn);
  const first = !room.startsWith('realm:') && (await firstEntry(env, accountId, vpn || !!s.mute));
  const level = (await levelsOf(env, [accountId]).catch(() => null))?.get(accountId) ?? 0;
  const garage = room.startsWith('realm:') ? '' : await garageOf(env, accountId);
  const stub = regionOf(env, room);
  if (!stub) throw new HttpError(400, 'bad_room');
  return stub.fetch(new Request(url.origin + RT.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Garage': garage, 'X-Code': code, 'X-Level': String(level), 'X-Name': encodeURIComponent(await ensureName(env, accountId, acct?.name)), 'X-Room': pass ? '' : room, 'X-Visit': pass ? '1' : '0', 'X-Visits': visitsOn(env) ? '1' : '0', 'X-Hubs': '0', 'X-Hub-Grant': hubsFor(env, acct?.role) ? '1' : '0', 'X-Role': staffRank(acct?.role) >= 0 ? acct.role : '', 'X-Chat-Open': String(acct?.chatOpenAt ?? 0), 'X-Mute': String(s.mute), 'X-First': first ? '1' : '0' } }));
}

/** GET /api/casino?room=world: upgrades to a WebSocket held by the room's Casino Durable Object (server/casino.js), the dealer at every table there. */
export async function casinoSocket(request, env) {
  const url = upgrade(request);
  const room = cleanRoom(url.searchParams.get('room'));
  if (!room) throw new HttpError(400, 'bad_room');
  const { accountId } = await requireSession(env, request);
  if (!mayJoin(room, accountId)) throw new HttpError(403, 'not_yours');
  const name = await ensureName(env, accountId, (await loadAccount(env, accountId))?.name);
  const stub = env.CASINO.get(env.CASINO.idFromName(room));
  return stub.fetch(new Request(url.origin + CASINO.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Name': encodeURIComponent(name), 'X-Room': room } }));
}

/** GET /api/race?room=world&route=loop&pid=netId[&ride=driverNetId]: upgrades to a WebSocket held by that route's Race Durable Object in the room (server/race.js); `ride` asks to ride along with that driver. */
export async function raceSocket(request, env) {
  const url = upgrade(request);
  const room = cleanRoom(url.searchParams.get('room')), route = url.searchParams.get('route') || '', pid = url.searchParams.get('pid') || '', ride = url.searchParams.get('ride') || '';
  if (!room) throw new HttpError(400, 'bad_room');
  if (!course(route)) throw new HttpError(400, 'bad_route');
  if (!/^[\w-]{0,24}$/.test(pid) || !/^[\w-]{0,24}$/.test(ride)) throw new HttpError(400, 'bad_pid');
  const { accountId } = await requireSession(env, request);
  if (!mayJoin(room, accountId)) throw new HttpError(403, 'not_yours');
  const name = await ensureName(env, accountId, (await loadAccount(env, accountId))?.name);
  const stub = env.RACE.get(env.RACE.idFromName(raceName(room, route)));
  return stub.fetch(new Request(url.origin + RACE.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Name': encodeURIComponent(name), 'X-Room': room, 'X-Route': route, 'X-Pid': pid, 'X-Ride': ride } }));
}

/** GET /api/presence: upgrades to a WebSocket held by the Presence Durable Object (server/presence.js). */
export async function presenceSocket(request, env) {
  const url = upgrade(request);
  const { accountId, mute } = await requireSession(env, request);
  const code = await ensureCode(env, accountId);
  const hub = hubsOn(env) && hubsFor(env, (await loadAccount(env, accountId))?.role);
  return presence(env).fetch(new Request(url.origin + PRESENCE.path, { headers: { Upgrade: 'websocket', 'X-Account': accountId, 'X-Code': code, 'X-Mute': String(mute), 'X-Hubs': '0', 'X-Hub-Grant': hub ? '1' : '0' } }));
}

/**
 * GET /api/rt/ice: ICE servers for voice. With the TURN_KEY_ID and TURN_KEY_TOKEN secrets set it returns
 * short-lived Cloudflare TURN credentials; without them, or when that call fails, STUN only. `sfu` is the calls'
 * SFU mode (server/sfu.js sfuMode).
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
      if (res.ok && Array.isArray(data.iceServers)) return json({ iceServers: data.iceServers, turn: true, sfu: sfuMode(env) }, 200, { 'Cache-Control': 'private, max-age=3600' });
    } catch (err) {
      console.error('rt ice', err);
    }
  }
  return json({ iceServers: STUN, turn: false, sfu: sfuMode(env) });
}
