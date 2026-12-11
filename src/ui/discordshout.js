// The Discord invite line: a system chat line with the community link (COMMUNITY in net/protocol.js, empty sends nothing).
// It comes from two places: the Region's room-wide { k: 'invite' } feed item (offer(), server/region.js) and a timer
// SHOUT.firstMs into the session's play. Either way it waits while the player is busy (a race, a table, a fight, a
// minigame, onboarding), shows at most once per SHOUT.playerMs however many rooms they pass through, and never for
// SHOUT.clickMs after they clicked it. The URL never travels the wire: the client builds the line from COMMUNITY.
import { COMMUNITY, SHOUT } from '../net/protocol.js';

export class DiscordShout {
  /** `busy()` is true while a line must wait, `playing()` while the session counts as play; `store` has get/set; `now()` is ms. */
  constructor({ chat, busy, playing, store, now = () => Date.now(), link = () => COMMUNITY.discord }) {
    Object.assign(this, { chat, busy, playing, store, now, link });
    this.played = 0;
    this.first = false;
    this.pending = false;
    this.acc = 0;
    chat.onLink = () => this.store.set(SHOUT.clickKey, this.now());
  }

  /** The Region's room-wide invite item arrived: queued until the player is free. */
  offer() {
    this.pending = true;
    this.update(0, true);
  }

  /** Whether a line may show now: not within SHOUT.clickMs of a click or SHOUT.playerMs of the last one shown, and not busy. */
  ready() {
    const t = this.now();
    return !!this.link() && t - this.store.get(SHOUT.clickKey, 0) >= SHOUT.clickMs && t - this.store.get(SHOUT.lastKey, 0) >= SHOUT.playerMs && !this.busy();
  }

  /** Frame step: counts play time toward the session's first line, and shows a queued one once ready (checked every SHOUT.tickMs). */
  update(dt, force = false) {
    if (this.playing() && !this.first) {
      this.played += dt * 1000;
      if (this.played >= SHOUT.firstMs) {
        this.first = true;
        this.pending = true;
      }
    }
    this.acc += dt * 1000;
    if (!this.pending || (!force && this.acc < SHOUT.tickMs)) return;
    this.acc = 0;
    if (!this.ready()) return;
    this.pending = false;
    this.store.set(SHOUT.lastKey, this.now());
    this.chat.notice(['Join the UBC Sim Discord · ', { link: this.link(), text: 'discord.gg/' + this.link().split('/').pop() }], 'system');
  }
}
