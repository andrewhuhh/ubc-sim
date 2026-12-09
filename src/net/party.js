// Your party on the client: the roster the region sends (server/party.js), invites waiting for you, and party chat.
// Members are known by friend code; peerOf(code) finds one in view. Parties need the server relay, so on other
// transports `ready` stays false and nothing is sent.
import { PARTY } from './protocol.js';

const clean = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export class Party {
  /** ctx: { net, me: () => my friend code } */
  constructor(ctx) {
    this.ctx = ctx;
    this.id = null;
    this.lead = null;
    this.members = [];
    this.call = new Map();
    this.sfuSeats = new Set();
    this.you = 0;
    this.invites = new Map();
    this.fns = new Map();
    const { net } = ctx;
    net.on('party', (m, id) => { if (id == null && m && typeof m === 'object') this.receive(m); });
    net.on('up', () => this.emit('up'));
    net.on('status', (s) => {
      if (s === 'online') return;
      this.invites.clear();
      this.set({ id: null });
    });
  }

  get ready() {
    return this.ctx.net.kind === 'relay' && this.ctx.net.status === 'online';
  }

  /** Your friend code. */
  get me() {
    return this.ctx.me();
  }

  get size() {
    return this.members.length;
  }

  get leading() {
    return !!this.id && this.lead === this.ctx.me();
  }

  /** Whether you can invite now: you lead the party, or have none yet, and it has room. */
  get canInvite() {
    return this.ready && (!this.id || (this.leading && this.size < PARTY.max));
  }

  has(code) {
    return !!code && this.members.some((m) => m.code === code);
  }

  name(code) {
    return this.members.find((m) => m.code === code)?.name || '';
  }

  peerOf(code) {
    if (!code) return null;
    for (const p of this.ctx.net.peers.values()) if (p.code === code) return p;
    return null;
  }

  /** Listens for 'change' (roster or invites), 'say' (code, name, text, mentionsYou, level), 'note' (why, code), 'invite' (code, name), 'sig' (tid, signal), 'sfu' (a message of server/sfu.js), 'ping' (code, [x, y, z], type index, the hub key it came from inside or null) and 'up' (the relay reconnected). */
  listen(type, fn) {
    if (!this.fns.has(type)) this.fns.set(type, new Set());
    this.fns.get(type).add(fn);
    return () => this.fns.get(type).delete(fn);
  }

  emit(type, ...a) {
    for (const fn of this.fns.get(type) ?? []) fn(...a);
  }

  op(...m) {
    if (!this.ready) return false;
    this.ctx.net.send('party', m);
    return true;
  }

  invite(code) {
    if (this.canInvite && code && !this.has(code)) this.op('invite', code);
  }

  /** Joins code's party; false when the relay isn't up. */
  accept(code) {
    return this.op('yes', code);
  }

  decline(code) {
    this.op('no', code);
    this.invites.delete(code);
    this.emit('change');
  }

  leave() {
    if (this.id) this.op('leave');
  }

  kick(code) {
    if (this.leading) this.op('kick', code);
  }

  /** Pings a world point for the other members; `k` is the kind, an index into PARTY.pings.types. */
  ping(x, y, z, k = 0) {
    return !!this.id && this.op('ping', x, y, z, k);
  }

  say(text) {
    return !!this.id && this.op('say', text);
  }

  set(m) {
    const was = this.id;
    this.id = typeof m.id === 'string' ? m.id : null;
    this.lead = this.id ? clean(m.lead, 12) : null;
    this.members = this.id && Array.isArray(m.members) ? m.members.filter(Array.isArray).slice(0, PARTY.max).map((r) => ({ code: clean(r[0], 12), name: clean(r[1], 18) || 'Player', on: !!r[2], hub: typeof r[3] === 'string' ? clean(r[3], 12) : null })) : [];
    this.call = new Map(this.id && Array.isArray(m.call) ? m.call.filter((r) => Array.isArray(r) && Number.isInteger(r[1])).map((r) => [clean(r[0], 12), r[1]]) : []);
    this.sfuSeats = new Set(this.id && Array.isArray(m.call) ? m.call.filter((r) => Array.isArray(r) && r[2] === 1).map((r) => clean(r[0], 12)) : []);
    this.you = this.id && Number.isInteger(m.you) ? m.you : 0;
    if (this.id) for (const mm of this.members) this.invites.delete(mm.code);
    this.emit('change', was);
  }

  receive(m) {
    if (m.t === 'state') this.set(m);
    else if (m.t === 'invite' && Array.isArray(m.from)) {
      const code = clean(m.from[0], 12), name = clean(m.from[1], 18) || 'Player';
      if (!code) return;
      const fresh = !this.invites.has(code);
      this.invites.set(code, { name, n: m.n | 0, at: performance.now() });
      this.emit('change');
      if (fresh) this.emit('invite', code, name);
      setTimeout(() => { if (performance.now() - (this.invites.get(code)?.at ?? Infinity) >= PARTY.invite) this.drop(code); }, PARTY.invite);
    } else if (m.t === 'drop') this.drop(clean(m.from, 12));
    else if (m.t === 'ping' && Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) this.emit('ping', clean(m.from, 12), m.p, Number.isInteger(m.k) && m.k >= 0 && m.k < PARTY.pings.types.length ? m.k : 0, typeof m.h === 'string' ? clean(m.h, 12) : null);
    else if (m.t === 'sig' && Number.isInteger(m.from)) this.emit('sig', m.from, m.s);
    else if (m.t === 'sfu') this.emit('sfu', m);
    else if (m.t === 'note') this.emit('note', clean(m.why, 12), clean(m.code, 12));
    else if (m.t === 'say' && Array.isArray(m.from) && typeof m.text === 'string') this.emit('say', clean(m.from[0], 12), clean(m.from[1], 18) || 'Player', m.text, m.m === 1, m.from[2] | 0);
  }

  drop(code) {
    if (this.invites.delete(code)) this.emit('change');
  }
}
