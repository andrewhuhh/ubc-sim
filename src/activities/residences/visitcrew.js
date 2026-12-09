// The party a host can invite over (AGA-478). Parties live in one room's Region (server/party.js); the region keeps a
// host's party row while they sit in their own unit, and POST /api/visit/party (ctx.read) lists its other members with
// nobody blocked either way or banned. This holds the last answer: members in the party's room now are invitable.
export class VisitCrew {
  /** ctx: { read: () => Promise<{ ok, members?: [[code, name, on]], err? }> } */
  constructor(ctx) {
    this.ctx = ctx;
    this.members = [];
    this.reading = false;
  }

  /** Reads the roster again; keeps the last one through a rate refusal and empties it on any other failure. */
  async refresh() {
    if (this.reading) return;
    this.reading = true;
    const r = await this.ctx.read().catch(() => null);
    this.reading = false;
    if (r?.ok && Array.isArray(r.members)) this.members = r.members.filter((m) => Array.isArray(m) && m[2] === 1 && typeof m[0] === 'string' && m[0]).map((m) => ({ code: m[0].slice(0, 12), name: (typeof m[1] === 'string' && m[1].slice(0, 18)) || 'Player' }));
    else if (r?.err !== 'rate') this.members = [];
  }

  /** The members to offer, each { code, name, friend }, less those `skip` names. */
  list(isFriend, skip = () => false) {
    return this.members.filter((m) => !skip(m.code)).map((m) => ({ ...m, friend: isFriend(m.code) }));
  }
}
