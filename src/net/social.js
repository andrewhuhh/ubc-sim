// Friends, messages and presence for the client. Talks to /api/friends and /api/messages, and holds one WebSocket
// to the Presence Durable Object (server/presence.js), which says where online friends are in any region and
// delivers messages, call signals, waves and coin flip duels. Every failure is quiet: without the API the social apps show their empty state.
import { PRESENCE, WAVE } from './protocol.js';
import { account, onAccount, call, kicked } from './account.js';
import { staffKicked, holdOpen } from './kick.js';
import { note } from '../core/diag.js';

const PING_EVERY = 30000;
const PING = 'ping', PONG = 'pong';
const BACKOFF_MAX = 30000;
const SEND_EVERY = 1000;
const KEEP_EVERY = 15000;
const MOVED = 2;

export class Social {
  /** where() returns { room, x, z, away } (room null while multiplayer is off) or null before the game starts. */
  constructor({ where }) {
    this.where = where;
    this.code = null;
    this.friends = new Map();
    this.incoming = [];
    this.outgoing = [];
    this.blocked = [];
    this.online = new Map();
    this.threads = [];
    this.convos = new Map();
    this.unread = 0;
    this.handlers = new Map();
    this.ws = null;
    this.up = false;
    this.backoff = 1000;
    this.sent = null;
    this.sentAt = 0;
    this.loaded = false;
    if (account.online) this.start();
    else {
      const off = onAccount(() => {
        if (!account.online) return;
        off();
        this.start();
      });
    }
  }

  listen(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }

  emit(type, ...args) {
    for (const fn of this.handlers.get(type) || []) {
      try { fn(...args); } catch (e) { console.error(e); }
    }
  }

  start() {
    this.refresh();
    this.loadThreads();
    this.open();
    setInterval(() => this.report(), SEND_EVERY);
  }

  get ready() {
    return account.online && this.loaded;
  }

  name(code) {
    return this.friends.get(code)?.name || this.threads.find((t) => t.code === code)?.name || null;
  }

  isFriend(code) {
    return !!code && this.friends.has(code);
  }

  relation(code) {
    if (!code) return null;
    if (code === this.code) return 'self';
    if (this.friends.has(code)) return 'friend';
    if (this.incoming.some((f) => f.code === code)) return 'incoming';
    if (this.outgoing.some((f) => f.code === code)) return 'outgoing';
    if (this.blocked.some((f) => f.code === code)) return 'blocked';
    return null;
  }

  apply(data) {
    if (!data || !Array.isArray(data.friends)) return;
    this.cards?.clear();
    const was = new Set(this.incoming.map((f) => f.code));
    this.code = data.code;
    this.friends = new Map(data.friends.map((f) => [f.code, f]));
    this.incoming = data.incoming;
    this.outgoing = data.outgoing;
    this.blocked = data.blocked;
    const fresh = this.loaded ? this.incoming.filter((f) => !was.has(f.code)) : [];
    this.loaded = true;
    this.emit('friends', fresh);
  }

  async refresh() {
    const r = await call('GET', '/friends').catch(() => null);
    if (r?.ok) this.apply(r.data);
  }

  /** A player's card from GET /api/player: { races, fish, bio, tint, showcase } for anyone, plus { wallet, flip } for a friend; null when it can't be had. Kept for a minute unless fresh. */
  async player(code, fresh = false) {
    const hit = (this.cards ||= new Map()).get(code);
    if (!fresh && hit && performance.now() - hit.at < 60000) return hit.card;
    const r = await call('GET', '/player?code=' + encodeURIComponent(code)).catch(() => null);
    const card = r?.ok ? r.data : null;
    this.cards.set(code, { card, at: performance.now() });
    return card;
  }

  /** Runs a friends action ('add', 'accept', 'decline', 'cancel', 'remove', 'block', 'unblock'). Resolves with null or an error code. */
  async act(action, code) {
    const r = await call('POST', '/friends', { action, code }).catch(() => null);
    if (r?.ok) {
      this.apply(r.data);
      if (action === 'block') this.loadThreads();
      return null;
    }
    return r?.data?.error || 'failed';
  }

  async loadThreads() {
    const r = await call('GET', '/messages').catch(() => null);
    if (!r?.ok) return;
    this.code ??= r.data.code;
    this.threads = r.data.threads;
    this.countUnread();
  }

  countUnread() {
    this.unread = this.threads.reduce((n, t) => n + t.unread, 0);
    this.emit('threads');
  }

  /** One conversation, oldest first. The newest page is kept (history) and grows with the messages sent and received after it. */
  async conversation(code, before) {
    const r = await call('GET', '/messages?with=' + encodeURIComponent(code) + (before ? '&before=' + before : '')).catch(() => null);
    if (!r?.ok) return null;
    const list = r.data.messages.reverse();
    if (!before) this.convos.set(code, list.slice());
    return list;
  }

  /** What is already in memory of one conversation, oldest first, never fetched: the kept page, else the thread's last message. */
  history(code) {
    const t = this.threads.find((x) => x.code === code);
    return this.convos.get(code)?.slice() ?? (t?.last ? [t.last] : []);
  }

  keep(code, message) {
    const list = this.convos.get(code);
    if (list && !list.some((m) => m.id === message.id)) list.push(message);
  }

  /** Sends a message. Resolves with { message } or { error }. */
  async send(code, body) {
    const r = await call('POST', '/messages', { to: code, body }).catch(() => null);
    if (!r?.ok) return { error: r?.data?.error || 'failed' };
    this.thread(code, r.data.message, this.name(code)).unread = 0;
    this.keep(code, r.data.message);
    this.countUnread();
    this.emit('sent', r.data.message);
    return { message: r.data.message };
  }

  thread(code, message, name) {
    let t = this.threads.find((x) => x.code === code);
    if (!t) this.threads.unshift((t = { code, name, unread: 0, last: message }));
    else {
      t.last = message;
      t.name = name || t.name;
      this.threads.splice(this.threads.indexOf(t), 1);
      this.threads.unshift(t);
    }
    return t;
  }

  markRead(code) {
    const t = this.threads.find((x) => x.code === code);
    if (!t?.unread) return;
    t.unread = 0;
    this.countUnread();
    call('POST', '/messages/read', { with: code }).catch(() => {});
  }

  /** Sends a call signal to a friend through the Presence object. */
  /** Waves at friend code over the presence socket; resolves to the server's WAVE_WHY ('offline' unanswered), raising 'waved' on 'ok'. */
  wave(code) {
    if (!this.isFriend(code)) return Promise.resolve('friends');
    if (!this.up || this.ws.readyState !== 1) return Promise.resolve('offline');
    const waits = (this.waits ||= new Map());
    if (waits.has(code)) return waits.get(code).p;
    const w = {};
    w.p = new Promise((r) => { w.done = r; });
    w.timer = setTimeout(() => this.waveAnswer(code, 'offline'), WAVE.wait);
    waits.set(code, w);
    this.ws.send(JSON.stringify(['wave', code]));
    return w.p;
  }

  waveAnswer(code, why) {
    const w = this.waits?.get(code);
    if (!w) return;
    this.waits.delete(code);
    clearTimeout(w.timer);
    if (why === 'ok') {
      (this.wavedAt ||= new Map()).set(code, Date.now());
      this.emit('waved', code);
    }
    w.done(why);
  }

  /** Whether friend code can be waved at: a friend you haven't waved at in the last WAVE.pair. */
  canWave(code) {
    return this.isFriend(code) && !(Date.now() - (this.wavedAt?.get(code) ?? -Infinity) < WAVE.pair);
  }

  signal(code, data) {
    if (this.up && this.ws.readyState === 1) this.ws.send(JSON.stringify(['c', code, data]));
    return this.up;
  }

  /** Sends a message of a friend call on the SFU (server/sfu.js) for call id through the Presence object. */
  sfu(id, ...m) {
    if (this.up && this.ws.readyState === 1) this.ws.send(JSON.stringify(['s', id, ...m]));
    return this.up;
  }

  /** Sends a coin flip duel message ('ask', code, cents or 'yes' | 'no', id) through the Presence object. */
  duel(...m) {
    if (this.up && this.ws.readyState === 1) this.ws.send(JSON.stringify(['d', ...m]));
    return this.up;
  }

  open() {
    if (holdOpen(() => this.open())) return;
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + PRESENCE.path;
    const ws = (this.ws = new WebSocket(url));
    let ping = 0;
    ws.onopen = () => {
      this.up = true;
      if (this.connectedBefore) this.emit('events');
      this.connectedBefore = true;
      this.backoff = 1000;
      this.sent = null;
      this.report();
      ping = setInterval(() => { if (ws.readyState === 1) ws.send(PING); }, PING_EVERY);
      this.refresh();
      this.loadThreads();
    };
    ws.onmessage = (e) => { if (e.data !== PONG) this.receive(e.data); };
    ws.onclose = (e) => {
      clearInterval(ping);
      if (kicked(e.code)) return;
      if (this.up) note('warn', 'presence: disconnected');
      this.up = false;
      this.online.clear();
      this.emit('presence');
      if (staffKicked(e.code, () => this.open())) return;
      setTimeout(() => this.open(), this.backoff);
      this.backoff = Math.min(BACKOFF_MAX, this.backoff * 2);
    };
  }

  receive(data) {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[0] === 'f') {
      const now = performance.now();
      for (const [code, room, x, z, away, hub] of m[1] || []) {
        const came = !this.online.has(code);
        this.online.set(code, { room, x, z, away: !!away, hub: typeof hub === 'string' ? hub : null, at: now });
        if (came) this.emit('online', code, true);
      }
      this.emit('presence');
    } else if (m[0] === 'x') {
      if (this.online.delete(m[1])) this.emit('online', m[1], false);
      this.emit('presence');
    } else if (m[0] === 'r') {
      this.refresh();
    } else if (m[0] === 'events') {
      this.emit('events');
    } else if (m[0] === 't') {
      this.emit('transfers');
    } else if (m[0] === 'm' && m[1]?.from) {
      const msg = m[1];
      this.thread(msg.from, msg, msg.name).unread++;
      this.keep(msg.from, msg);
      this.countUnread();
      this.emit('message', msg);
    } else if (m[0] === 'c' && m[2] && typeof m[2] === 'object') {
      this.emit('signal', m[1], m[2]);
    } else if (m[0] === 's' && typeof m[1] === 'string' && m[2] && typeof m[2] === 'object') {
      this.emit('sfu', m[1], m[2]);
    } else if (m[0] === 'd' && m[1] && typeof m[1] === 'object') {
      this.emit('duel', m[1]);
    } else if (m[0] === '!' && m[1] && typeof m[1] === 'object') {
      this.emit('notice', m[1]);
    } else if (m[0] === 'g') {
      this.emit('global', m[1], m[2], m[3] === 1);
    } else if (m[0] === 'v' && typeof m[1] === 'string' && m[2] && typeof m[2] === 'object') {
      this.emit('visit', m[1], m[2]);
    } else if (m[0] === 'wave' && this.isFriend(m[1])) {
      this.emit('wave', m[1]);
    } else if (m[0] === 'waved' && typeof m[1] === 'string') {
      this.waveAnswer(m[1], m[2]);
    } else if (m[0] === 'gf' && m[1] && typeof m[1] === 'object') {
      this.emit('fightcall', m[1]);
    } else if (m[0] === 'gfo' && m[1] && typeof m[1] === 'object') {
      this.emit('fightgo', m[1]);
    }
  }

  report() {
    if (!this.up || this.ws.readyState !== 1) return;
    const w = this.where();
    if (!w) return;
    const now = performance.now(), s = this.sent;
    const changed = !s || s.room !== w.room || s.away !== w.away || (s.hub ?? null) !== (w.hub ?? null) || Math.hypot(w.x - s.x, w.z - s.z) > MOVED;
    if (!changed && now - this.sentAt < KEEP_EVERY) return;
    this.sent = { ...w };
    this.sentAt = now;
    const p = ['p', w.room, Math.round(w.x), Math.round(w.z), w.away ? 1 : 0];
    if (w.hub) p.push(w.hub);
    this.ws.send(JSON.stringify(p));
  }
}
