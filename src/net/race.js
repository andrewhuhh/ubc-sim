// The race socket: one WebSocket to a route's Race Durable Object (server/race.js), held from joining the route's
// lobby until the results. The server's clock runs the lobby and the race, so the hello and pings feed
// net/clock.js. Messages are listed with RACE in protocol.js.
import { RACE } from './protocol.js';
import { account, call } from './account.js';
import { serverClock } from '../core/realtime.js';
import { staffKicked } from './kick.js';

/** A course's leaderboard ({ top: [[name, ms, me]], mine: { ms, place } | null }), or null offline or on failure. */
export const raceBoard = (route) => (account.online ? call('GET', '/race/board?route=' + encodeURIComponent(route)).then((r) => (r.ok ? r.data : null), () => null) : Promise.resolve(null));

/** Whether races can go through the server; without it they run locally, solo. */
export const raceOnline = () => account.online;

/**
 * Opens the race socket for route in room as net player pid and calls fn with every message the server sends,
 * then ['down'] once if the socket closes before close() is called. With `ride` (the driver's net id) it asks to ride
 * along with that driver instead of joining the lobby. Returns { send(m), close() }.
 */
export function raceSocket(room, route, pid, fn, ride = '') {
  const opened = Date.now();
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + RACE.path + '?room=' + encodeURIComponent(room) + '&route=' + encodeURIComponent(route) + '&pid=' + encodeURIComponent(pid) + (ride ? '&ride=' + encodeURIComponent(ride) : ''));
  let up = false, closed = false, ping = 0;
  const send = (m) => {
    if (up && ws.readyState === 1) ws.send(JSON.stringify(m));
  };
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (!Array.isArray(m) || closed) return;
    if (m[0] === 'pong') return serverClock.sample(m[1], m[2], Date.now());
    if (m[0] === 'hi') {
      serverClock.sample(opened, m[1], Date.now());
      up = true;
      send(['ping', Date.now()]);
      ping = setInterval(() => send(['ping', Date.now()]), 5000);
    }
    fn(m);
  };
  ws.onclose = (e) => {
    clearInterval(ping);
    up = false;
    staffKicked(e.code);
    if (closed) return;
    closed = true;
    fn(['down']);
  };
  ws.onerror = () => ws.close();
  return {
    send,
    close() {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      send(['quit']);
      ws.close(1000);
    },
  };
}
