// The casino socket: one WebSocket per room to its Casino Durable Object (server/casino.js), the dealer at every
// table there. Tables join while the player is at or watching them and hear the server's rounds; money the
// server moved is picked up with a ledger sync. The server's clock decides the rounds, so now() is that clock, kept
// in step by the hello and a ping now and then (net/clock.js).
import { CASINO, cleanRoom } from './protocol.js';
import { account, onAccount } from './account.js';
import { sync } from './ledger.js';
import { staffKicked, holdOpen } from './kick.js';
import { serverClock } from '../core/realtime.js';

const BACKOFF_MAX = 15000, PING_EVERY = 30000, PING_SOON = [1000, 3000, 8000], MOVED = new Set(['ok', 'paid', 'draw']);
const tables = new Map();
let ws = null, room = null, up = false, backoff = 1000, retry = 0, ping = 0, seq = 0;
export const clock = { round: CASINO.round, shut: CASINO.shut, draw: CASINO.draw, race: { ...CASINO.race } };

/** The server's time, in ms. */
export const now = () => serverClock.now();

/** Whether the dealer can be reached. */
export const online = () => up;

function send(m) {
  if (!up || ws?.readyState !== 1) return false;
  ws.send(JSON.stringify(m));
  return true;
}

function connect() {
  clearTimeout(retry);
  if (ws || !room || !tables.size || !account.online || holdOpen(connect)) return;
  const opened = Date.now();
  const sock = (ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + CASINO.path + '?room=' + room));
  sock.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m[0] === 'pong') return serverClock.sample(m[1], m[2], Date.now());
    if (m[0] === 'hi') {
      serverClock.sample(opened, m[1], Date.now());
      for (const ms of PING_SOON) setTimeout(clockPing, ms);
      Object.assign(clock, m[2]);
      up = true;
      backoff = 1000;
      for (const [id, t] of tables) send(['sub', id, t.pid, t.at]);
      return;
    }
    if (MOVED.has(m[0]) && (m[0] !== 'draw' || m[4]?.stake)) sync();
    tables.get(m[1])?.fn(m);
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    ws = null;
    up = false;
    for (const t of tables.values()) t.fn(['down']);
    if (staffKicked(e.code, connect)) return;
    if (tables.size) retry = setTimeout(connect, (backoff = Math.min(BACKOFF_MAX, backoff * 2)));
  };
  sock.onerror = () => sock.close();
  ping ||= setInterval(clockPing, PING_EVERY);
}

const clockPing = () => send(['ping', Date.now()]);

onAccount(() => connect());

/**
 * Joins table id in roomName as net player pid and calls fn with every message the dealer sends it ('t' snapshot,
 * 'felt', 'who', 'ok', 'no', 'draw', 'paid', and ['down'] when the socket drops). Returns { ask(kind, ...args), at(on),
 * leave() }: ask appends a fresh sequence number and returns it, or 0 while the dealer can't be reached; at() says
 * whether the player sits at the table (shown to the others) or only watches.
 */
export function join(roomName, id, pid, fn) {
  const r = cleanRoom(roomName) || 'world';
  if (r !== room) {
    room = r;
    ws?.close();
  }
  const t = { fn, pid: pid || '', at: false };
  tables.set(id, t);
  if (up) send(['sub', id, t.pid, t.at]);
  else connect();
  return {
    ask: (kind, ...args) => {
      const n = ++seq;
      return send([kind, id, ...args, n]) ? n : 0;
    },
    at: (on) => {
      if (t.at === !!on) return;
      t.at = !!on;
      send(['sub', id, t.pid, t.at]);
    },
    leave: () => {
      if (tables.get(id) !== t) return;
      tables.delete(id);
      send(['unsub', id]);
    },
  };
}
