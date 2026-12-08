// The chat mirror: in-game chat replicated to the Discord chat channel (the CHAT_WEBHOOK_URL secret, server/discord.js;
// off without it). Each Region queues the Global, Nearby and Party lines that went out, as players saw them (after the
// slur and harassment replacement, swears masked), with its join lines and catch shouts, and posts them together as
// one message every CHATMIRROR.flushMs. Direct messages never come here. Nothing waits on Discord: a line is queued in
// memory and the post runs on the object's waitUntil; a refused or failed post is dropped, the next one backs off, and
// a queue past CHATMIRROR.queue drops its oldest lines. Chat is stored in D1's chat_log (server/chatlog.js), not here.
import { maskProfanity } from '../src/net/chatfilter.js';
import { hiddenName } from '../src/net/namefilter.js';
import { generatedName } from '../src/net/autoname.js';
import { CHATMIRROR } from './modconfig.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';

const flat = (s, max) => [...String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
/** Player text as it may appear in the channel: one line, swears masked, markdown and mentions inert, links unlinked. */
export const mirrorText = (s, max = 200) => escapeDiscord(maskProfanity(flat(s, max))).replace(/:\/\//g, ':\u200b//');
/** "Name (CODE)", with a name the filter hides cut to its first letter. */
export const mirrorWho = (name, code) => {
  const n = flat(name, 40) || generatedName(code || 'player');
  return (hiddenName(n) ? [...n][0] + '\\*\\*\\*' : mirrorText(n, 40)) + (code ? ' (' + mirrorText(code, 12) + ')' : '');
};

const SCOPE = { global: 'Global', party: 'Party', local: 'Nearby' };

/** A Region's pending mirror lines and the one post at a time that sends them. */
export class ChatMirror {
  constructor(env, ctx, { clock = () => Date.now() } = {}) {
    this.env = env;
    this.ctx = ctx;
    this.clock = clock;
    this.lines = [];
    this.dropped = 0;
    this.timer = null;
    this.busy = false;
    this.fails = 0;
    this.until = 0;
  }

  get on() {
    return !!hookFor(this.env, 'chat');
  }

  /** A chat line that went out in `scope` (CHAT.scopes) of `room`, as its readers saw it. */
  chat(c, scope, room, text) {
    if (!SCOPE[scope] || !c) return;
    this.push('[' + SCOPE[scope] + (scope === 'local' ? ' · ' + mirrorText(room || 'world', 24) : '') + '] ' + mirrorWho(c.name, c.code) + ': ' + mirrorText(text));
  }

  /** Players who joined `room`, as [name, code] pairs: one line. */
  joined(room, list) {
    if (!list?.length) return;
    this.push('[Join · ' + mirrorText(room || 'world', 24) + '] ' + list.slice(0, 24).map(([name, code]) => mirrorWho(name, code)).join(', ') + (list.length > 24 ? ' +' + (list.length - 24) : ''));
  }

  /** A catch shout in `room`: the fish by name, with its weight when it has one. */
  caught(room, name, code, what) {
    this.push('[Catch · ' + mirrorText(room || 'world', 24) + '] ' + mirrorWho(name, code) + ' caught ' + mirrorText(what, 60));
  }

  /** Queues one finished line. Never throws, never waits. */
  push(line) {
    try {
      if (!this.on) return;
      this.lines.push(line.slice(0, CHATMIRROR.max));
      if (this.lines.length > CHATMIRROR.queue) this.dropped += this.lines.splice(0, this.lines.length - CHATMIRROR.queue).length;
      if (this.lines.length >= CHATMIRROR.lines && this.clock() >= this.until) this.flush();
      else this.arm(CHATMIRROR.flushMs);
    } catch (err) {
      console.error('chat mirror', String(err));
    }
  }

  arm(ms) {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, ms);
  }

  /** Posts one message of queued lines; resolves when done, never rejects. While one is out or a backoff runs, waits. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.busy || !this.lines.length) return Promise.resolve(false);
    const now = this.clock();
    if (now < this.until) {
      this.arm(this.until - now);
      return Promise.resolve(false);
    }
    const out = [];
    let size = 0;
    if (this.dropped) {
      out.push('… ' + this.dropped + (this.dropped === 1 ? ' line' : ' lines') + ' not mirrored');
      size = out[0].length + 1;
      this.dropped = 0;
    }
    while (this.lines.length && size + this.lines[0].length + 1 <= CHATMIRROR.max + 1) {
      const line = this.lines.shift();
      size += line.length + 1;
      out.push(line);
    }
    this.busy = true;
    const done = postDiscord(this.env, 'chat', { username: 'UBC Sim chat', content: out.join('\n').slice(0, 2000), flags: 4 }, { ms: CHATMIRROR.sendMs, label: 'chat mirror' })
      .then((r) => {
        if (r.ok) this.fails = 0;
        else this.until = this.clock() + Math.max(r.retryAfter, Math.min(CHATMIRROR.backoffMax, CHATMIRROR.backoffMs * 2 ** this.fails++));
        return r.ok;
      }, () => false)
      .then((ok) => {
        this.busy = false;
        if (this.lines.length) this.arm(Math.max(CHATMIRROR.flushMs, this.until - this.clock()));
        return ok;
      });
    this.ctx?.waitUntil?.(done);
    return done;
  }
}
