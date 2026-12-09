// The party a host left to go home (AGA-478). Parties live in one room's Region (server/party.js), so going into your
// own unit closes your socket there and the region keeps your party row only PARTY.grace more; server/visit.js lets a
// party member who is no friend be invited only while that row stands. This keeps the online members as they were when
// you left and the time you left, so the Party app can offer Invite to them inside that window (less CREW.margin for the
// trip to the server) and to friends among them after it. Where the region has the roster read (POST /api/visit/party,
// ctx.read), the live roster replaces both: its members still in the party's room, no window; a server without it
// answers an error and the snapshot stays in use.
import { PARTY, HOME_ROOM } from '../../net/protocol.js';

export const CREW = { margin: 5000 };

export class VisitCrew {
  /** ctx: { party (net/party.js), net, now?: () => ms, read?: () => Promise<{ ok, members?: [[code, name, on]], err? }> } */
  constructor(ctx) {
    this.ctx = ctx;
    this.members = [];
    this.left = null;
    this.live = null;
    this.reading = false;
    ctx.party.listen('change', () => this.update());
  }

  now() {
    return this.ctx.now?.() ?? Date.now();
  }

  update() {
    const { party, net } = this.ctx, home = typeof net.room === 'string' && net.room.startsWith(HOME_ROOM);
    if (party.id) {
      if (home) return;
      const me = party.me;
      this.members = party.members.filter((m) => m.on && m.code && m.code !== me).map((m) => ({ code: m.code, name: m.name }));
      this.left = null;
      this.live = null;
    } else if (this.members.length && this.left == null) {
      if (net.status === 'online' && !home) this.members = [];
      else this.left = this.now();
    }
  }

  /** Reads the party's live roster from the region (ctx.read); keeps the last one through a rate refusal and falls back to the snapshot on any other answer. */
  async refresh() {
    if (!this.ctx.read || this.reading) return;
    this.reading = true;
    const r = await this.ctx.read().catch(() => null);
    this.reading = false;
    if (r?.ok && Array.isArray(r.members)) this.live = r.members.filter((m) => Array.isArray(m) && m[2] === 1 && typeof m[0] === 'string' && m[0]).map((m) => ({ code: m[0].slice(0, 12), name: (typeof m[1] === 'string' && m[1].slice(0, 18)) || 'Player' }));
    else if (r?.err !== 'rate') this.live = null;
  }

  /** Ms left to invite members who are no friends: 0 before you've left the party's room or once the window is over. */
  get window() {
    return this.left != null ? Math.max(0, this.left + PARTY.grace - CREW.margin - this.now()) : 0;
  }

  /** The members you left, each { code, name, friend, left (ms of window; 0 for a friend or from the live roster) }, less those `skip` names; members who are no friends only inside the window. */
  list(isFriend, skip = () => false) {
    if (this.live) return this.live.filter((m) => !skip(m.code)).map((m) => ({ ...m, friend: isFriend(m.code), left: 0 }));
    if (this.left == null) return [];
    const w = this.window;
    return this.members.filter((m) => !skip(m.code)).map((m) => (isFriend(m.code) ? { ...m, friend: true, left: 0 } : { ...m, friend: false, left: w })).filter((m) => m.friend || m.left > 0);
  }
}
