// Private social lines: one chat log line for each social event between you and one other player, worded from your
// side: a wave, a friend request and its acceptance, a party invite and its decline, a dorm room invite or visit ask,
// a coin flip challenge and its decline. Each is built from an event this client already gets (net/social.js,
// net/party.js) or from your own confirmed action, and is only written to your own log: nothing is sent, so the two
// players are the only ones who see one. A muted or blocked player's lines are never written, and muting them clears
// the ones already shown (net/chat.js onMute). They sit beside the notices and toasts, never in place of one.
import { PARTY } from '../net/protocol.js';
import { money } from '../economy/format.js';

const YOU = { you: 1 };

export class SocialLines {
  /** ctx: { chat (notice), social, party, safety (isMuted), flip? (the CoinFlip: an incoming challenge it took), visits? (on while the region has visits) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.rel = ctx.social.loaded ? this.snap() : null;
    this.invited = new Map();
    this.flips = new Set();
    const { social, party } = ctx;
    social.listen('friends', () => this.friends());
    social.listen('wave', (code) => this.line(code, [this.who(code), ' waved at you']));
    social.listen('waved', (code) => this.line(code, [YOU, ' waved at ', this.who(code)]));
    social.listen('duel', (m) => this.duel(m));
    social.listen('visit', (kind, body) => this.visit(kind, body));
    party.listen('invite', (code, name) => this.line(code, [this.who(code, name), ' invited you to their party']));
    party.listen('note', (why, code) => this.partyNote(why, code));
  }

  /** Writes parts for code to the log unless code is muted or blocked. */
  line(code, parts) {
    const { chat, social, safety } = this.ctx;
    if (typeof code !== 'string' || !code || safety.isMuted(code) || social.relation(code) === 'blocked') return;
    const li = chat.notice(parts, 'roster social personal', 'all');
    if (li) li.dataset.code = code;
  }

  /** A name part: a friend in the friend colour, anyone else a name that opens the chat menu. */
  who(code, name) {
    const { social, party } = this.ctx;
    const n = String(name || social.name(code) || party.peerOf(code)?.name || party.name(code) || 'Player').slice(0, 18);
    return social.isFriend(code) ? { friend: n } : { who: n, code };
  }

  /** Every friend, request in and request out by code, as [relation, name]. */
  snap() {
    const { social } = this.ctx, m = new Map();
    for (const f of social.incoming) m.set(f.code, ['incoming', f.name]);
    for (const f of social.outgoing) m.set(f.code, ['outgoing', f.name]);
    for (const f of social.friends.values()) m.set(f.code, ['friend', f.name]);
    return m;
  }

  /** A new friends listing: a line for each request sent or received and each new friend since the last one. */
  friends() {
    const was = this.rel, now = (this.rel = this.snap());
    if (!was) return;
    for (const [code, [rel, name]] of now) {
      if (was.get(code)?.[0] === rel) continue;
      if (rel === 'friend') this.line(code, [YOU, ' and ', this.who(code, name), ' are now friends']);
      else if (rel === 'outgoing') this.line(code, ['Friend request sent to ', this.who(code, name)]);
      else this.line(code, [this.who(code, name), ' sent you a friend request']);
    }
  }

  /** The region's answer to your invite ('sent', once per invite window) or the invitee's decline. */
  partyNote(why, code) {
    if (why === 'sent') {
      const now = Date.now(), at = this.invited.get(code);
      this.invited.set(code, now);
      if (!(now - at < PARTY.invite)) this.line(code, [YOU, ' invited ', this.who(code), ' to your party']);
    } else if (why === 'declined') {
      this.invited.delete(code);
      this.line(code, [this.who(code), ' declined your party invite']);
    }
  }

  /** A coin flip challenge you sent, one you got that reached the flip screen, and the decline of yours. */
  duel(m) {
    const stake = Number.isSafeInteger(m.c) ? ' for ' + money(m.c) : '';
    if (m.t === 'sent' && m.id) {
      this.flips.add(m.id);
      this.line(m.to, [YOU, ' challenged ', this.who(m.to), ' to a coin flip' + stake]);
    } else if (m.t === 'ask' && (!this.ctx.flip || this.ctx.flip.cur?.id === m.id)) {
      this.line(m.from, [this.who(m.from, m.name), ' challenged you to a coin flip' + stake]);
    } else if (m.t === 'off' || m.t === 'flip') {
      if (this.flips.delete(m.id) && m.why === 'declined') this.line(m.to, [this.who(m.to), ' declined your coin flip']);
    }
  }

  /** A friend's dorm room invite, or their ask to visit yours. */
  visit(kind, body) {
    const from = Array.isArray(body?.from) ? body.from : null;
    if (!from || !this.ctx.visits) return;
    if (kind === 'invite' && typeof body.id === 'string') this.line(from[0], [this.who(from[0], from[1]), ' invited you over']);
    else if (kind === 'ask' && this.ctx.visits.on) this.line(from[0], [this.who(from[0], from[1]), ' asked to visit you']);
  }

  /** Your own visit call that the server took: 'invite' (into your room) or 'ask' (to visit theirs). */
  visited(kind, code) {
    if (kind === 'invite') this.line(code, [YOU, ' invited ', this.who(code), ' over']);
    else if (kind === 'ask') this.line(code, [YOU, ' asked to visit ', this.who(code)]);
  }
}
