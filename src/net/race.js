import { RACE } from './protocol.js';
import { account } from './account.js';
import { serverClock } from '../core/realtime.js';

export const raceOnline = () => account.online;

export async function raceLeaderboard(route) {
  const res = await fetch(RACE.path + '?board=1&route=' + encodeURIComponent(route), { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error('Race leaderboard unavailable');
  return res.json();
}

export function raceSocket(room, route, pid, fn) {
  let ws = null, up = false, closed = false, ping = 0, timeout = 0;
  const send = (m) => {
    if (up && ws?.readyState === 1) ws.send(JSON.stringify(m));
  };
  const down = () => {
    if (closed) return;
    closed = true;
    up = false;
    clearInterval(ping);
    clearTimeout(timeout);
    ws?.close();
    fn(['down']);
  };
  const connect = (session = '') => {
    clearInterval(ping);
    clearTimeout(timeout);
    up = false;
    const opened = Date.now();
    const query = new URLSearchParams({ room, route, pid });
    if (session) query.set('session', session);
    const socket = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + RACE.path + '?' + query);
    timeout = setTimeout(down, 10000);
    socket.onmessage = (e) => {
      if (closed || ws !== socket) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (!Array.isArray(m)) return;
      if (m[0] === 'session') {
        connect(m[1]);
        socket.close(1000);
        return;
      }
      if (m[0] === 'pong') return serverClock.sample(m[1], m[2], Date.now());
      if (m[0] === 'hi') {
        clearTimeout(timeout);
        serverClock.sample(opened, m[1], Date.now());
        up = true;
        send(['ping', Date.now()]);
        ping = setInterval(() => send(['ping', Date.now()]), 5000);
      }
      fn(m);
    };
    socket.onclose = () => { if (ws === socket) down(); };
    socket.onerror = () => { if (ws === socket) down(); };
  };
  connect();
  return {
    send,
    close() {
      if (closed) return;
      send(['quit']);
      closed = true;
      up = false;
      clearInterval(ping);
      clearTimeout(timeout);
      ws?.close(1000);
    },
  };
}
