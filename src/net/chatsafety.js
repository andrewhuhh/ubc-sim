// Chat safety on this client: the profanity mask (off with the Unfiltered chat setting), players muted for the
// session, the last room lines heard from each player, and reports (POST /api/report) that carry those lines.
import { CHAT } from './protocol.js';
import { maskProfanity } from './chatfilter.js';
import { call } from './account.js';

export class ChatSafety {
  constructor({ unfiltered = false } = {}) {
    this.unfiltered = unfiltered;
    this.muted = new Set();
    this.heard = new Map();
    this.reported = new Set();
    this.handlers = new Set();
  }

  /** Text another player wrote, as this player should see it. */
  show(text) {
    return this.unfiltered ? text : maskProfanity(text);
  }

  isMuted(code) {
    return !!code && this.muted.has(code);
  }

  /** Mutes or unmutes a player (by friend code) until the page reloads. */
  mute(code, on = !this.muted.has(code)) {
    if (!code) return;
    if (on) this.muted.add(code);
    else this.muted.delete(code);
    for (const fn of this.handlers) fn(code, on);
  }

  onMute(fn) {
    this.handlers.add(fn);
  }

  /** Keeps a room line from a player, as received, for a report. */
  hear(code, text) {
    if (!code) return;
    const lines = this.heard.get(code) || [];
    lines.push(text);
    if (lines.length > CHAT.reportLines) lines.shift();
    this.heard.set(code, lines);
  }

  /** Reports a player for `reason` (REPORT.reasons) with an optional note. Resolves with null, or an error code. */
  async report(code, { reason, note = '' }) {
    const r = await call('POST', '/report', { code, reason, note, lines: this.heard.get(code) || [] }).catch(() => null);
    if (!r?.ok) return r?.data?.error || 'failed';
    this.reported.add(code);
    return null;
  }
}
