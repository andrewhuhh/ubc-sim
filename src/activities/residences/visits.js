// Dorm visits on the client (VISIT in net/protocol.js; the region side is server/sharedroom.js and server/visit.js). While
// the region's welcome says visits are on (net.caps.visits), the owner of a room invites friends from inside it and a
// friend at home can be asked for an invite; an invite comes in as a notice with Go, which takes the guest into the
// host's room as units.js visitIn draws it from the server's copy of the home. The guest only walks, sits and talks there.
// In any shared room a seat is sat on only once the region gives it (claim), and freed on standing up. The owner tells
// the room to read the home again after a confirmed change while inside, at most every VISIT.home ms. A visit ends by the
// door (['e', 'visit', 'leave'] first) or when the region says so (visitend, or a socket closed with VISIT.close, which
// is never reopened). Off, none of this shows: the Invite and Visit buttons are hidden and seats are taken at once.
import { VISIT, HOME_ROOM } from '../../net/protocol.js';
import { inviteVisit, askVisit, goVisit, removeVisit } from '../../net/visit.js';
import { onConfirmed } from '../../net/ledger.js';
import { seatTaken, TAKEN } from './seatheld.js';

/** What a refused visit call says (VISIT's errors; busy is the client's own: you're in a room or doing something). */
export const VISIT_ERRORS = {
  off: 'Visits are off right now', not_found: 'They\'re not around', not_home: 'Go into your room first', not_friend: 'Only friends and party members', not_party: 'They\'re not in your party',
  blocked: 'You can\'t visit them', rate: 'Slow down a little', outstanding: 'Too many invites out', full: 'The room is full', away: 'They\'re not home',
  expired: 'That invite has expired', gone: 'They\'ve left their room', not_here: 'They\'re not in your room', busy: 'Finish what you\'re doing first', net: 'Can\'t reach the server',
};
/** Why a visit ended, as the guest is told (visitend). */
const ENDED = { left: 'Your host left', lease: 'The lease on this room ended', moved: 'Your host moved out', removed: 'You were asked to leave', blocked: 'You can\'t visit them' };
/** How long (ms) a seat claim waits for the region's answer. */
const CLAIM_MS = 3000;

export class Visits {
  /** ctx: { net, social, units, realm, seats, tips, post({ kind: 'invite', inv } | { kind: 'ask', code, name }) (main.js makes the notice), toast, busy() (the player is doing something a visit can't interrupt), sent?(kind, code) (an invite or ask the server took) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.invites = new Map();
    this.pend = null;
    this.claimed = null;
    this.refused = new Map();
    this.dirty = false;
    this.sent = 0;
    this.ending = 0;
    let home = null;
    ctx.social.listen('visit', (kind, body) => this.notice(kind, body));
    ctx.net.on('home', (h) => ctx.units.visitHome(h));
    ctx.net.on('visitend', (d) => this.end(d));
    ctx.net.on('seat', (key, _a, _b, ok) => this.seated(key, ok));
    ctx.net.on('closed', () => this.closed());
    ctx.net.on('join', () => { if (this.hosting) ctx.tips?.show('visithost'); });
    onConfirmed((s) => {
      if (s.home === home) return;
      home = s.home;
      if (this.hosting) this.dirty = true;
    });
  }

  /** Whether the region has visits on. */
  get on() {
    return this.ctx.net.caps?.visits === 1;
  }

  /** Whether the player is in their own room with visits on, so friends can be invited and the room told of changes. */
  get hosting() {
    return this.on && this.ctx.units.keyed;
  }

  /** Whether `code` is a guest in your room: someone in it while you host. */
  isGuest(code) {
    if (!this.hosting || !code) return false;
    for (const p of this.ctx.net.peers.values()) if (p.code === code) return true;
    return false;
  }

  /** What the Friends app offers for friend `code`: 'invite' while hosting, 'ask' when they're at home and you're out, else null. */
  offer(code) {
    if (this.hosting) return this.ctx.social.online.has(code) ? 'invite' : null;
    if (!this.on || this.ctx.realm.inside) return null;
    return this.ctx.social.online.get(code)?.room === HOME_ROOM ? 'ask' : null;
  }

  /** Invites `code` in; resolves with the error to show, or null. */
  async invite(code) {
    if (!this.hosting) return VISIT_ERRORS.not_home;
    const r = await inviteVisit(code);
    if (r.ok) this.ctx.sent?.('invite', code);
    return r.ok ? null : VISIT_ERRORS[r.err] || VISIT_ERRORS.net;
  }

  /** Asks `code` to invite you; resolves with the error to show, or null. */
  async ask(code) {
    const r = await askVisit(code);
    if (r.ok) this.ctx.sent?.('ask', code);
    return r.ok ? null : VISIT_ERRORS[r.err] || VISIT_ERRORS.net;
  }

  /** Sends guest `code` out of your room. */
  async remove(code) {
    const r = await removeVisit(code);
    return r.ok ? null : VISIT_ERRORS[r.err] || VISIT_ERRORS.net;
  }

  /** Takes invite `id`: into the host's room. Resolves with the error to show, or null. */
  async go(id) {
    const inv = this.invites.get(id), { realm, units, busy } = this.ctx;
    if (!inv || inv.expires <= Date.now()) return VISIT_ERRORS.expired;
    if (busy?.() || realm.inside || realm.fading || realm.pending) return VISIT_ERRORS.busy;
    const r = await goVisit(id);
    this.invites.delete(id);
    if (!r.ok) return VISIT_ERRORS[r.err] || VISIT_ERRORS.net;
    if (busy?.() || realm.inside || realm.fading) return VISIT_ERRORS.busy;
    const v = { room: r.room, owner: r.owner, home: r.home, note: null, over: false };
    clearTimeout(this.ending);
    return units.visitIn(v, () => this.ctx.net.send('visit', 'leave')) ? null : VISIT_ERRORS.busy;
  }

  /** A presence push (VISIT): an invite to you, a friend asking you for one, or an invite gone unused. */
  notice(kind, body) {
    const from = Array.isArray(body.from) ? body.from : null;
    if (kind === 'invite' && typeof body.id === 'string' && from) {
      const inv = { id: body.id, from, expires: Number(body.expires) || Date.now() + VISIT.ttl };
      this.invites.set(inv.id, inv);
      this.ctx.post({ kind: 'invite', inv });
    } else if (kind === 'ask' && from && this.on) {
      this.ctx.post({ kind: 'ask', code: from[0], name: String(from[1] || 'Player') });
    } else if (kind === 'void') {
      this.invites.delete(body.id);
    }
  }

  /** The region ending the stay (visitend): the guest leaves now or after `in` ms; null takes a pending end back. */
  end(d) {
    const v = this.ctx.units.visit;
    if (!v) return;
    clearTimeout(this.ending);
    if (d === null) return;
    v.note = ENDED[d?.why] || null;
    if (d?.in > 0) {
      this.ctx.toast?.(v.note || 'The visit is ending', 2400);
      v.note = null;
      this.ending = setTimeout(() => { v.over = true; }, d.in);
    } else v.over = true;
  }

  /** A socket closed with VISIT.close: the relay won't reopen it, so a guest goes back out. */
  closed() {
    const v = this.ctx.units.visit;
    if (v) v.over = true;
  }

  /** Sits once the region gives the seat `key` (go), at once while visits are off. */
  claim(key, go) {
    if (!this.on) return go();
    if (this.claimed && this.claimed !== key) this.ctx.net.send('seat', null);
    this.claimed = null;
    this.pend = { key, go, until: performance.now() + CLAIM_MS };
    this.ctx.net.send('seat', key);
  }

  /** Whether seat `key` at world (x, z) reads as taken, so it offers no Sit (seatheld.js); never while visits are off. */
  taken(key, x, z) {
    return this.on && seatTaken(key, x, z, this.ctx.net.peers.values(), this.refused.get(key), performance.now());
  }

  seated(key, ok) {
    const p = this.pend;
    if (!p || p.key !== key) return;
    this.pend = null;
    if (!ok) {
      this.refused.set(key, performance.now() + TAKEN.ms);
      return this.ctx.toast?.('Someone is sitting there', 1600);
    }
    this.claimed = key;
    p.go();
  }

  update() {
    const { net, seats } = this.ctx;
    if (this.pend && performance.now() > this.pend.until) this.pend = null;
    if (this.claimed && !this.pend && !seats?.sitting) {
      net.send('seat', null);
      this.claimed = null;
    }
    if (this.dirty && this.hosting && Date.now() - this.sent >= VISIT.home) {
      this.dirty = false;
      this.sent = Date.now();
      net.send('visit', 'home');
    }
  }
}
