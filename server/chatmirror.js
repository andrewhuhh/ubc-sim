// The chat mirror: in-game chat replicated to Discord over two webhooks (server/discord.js). Player lines, the Global,
// Nearby and Party lines that went out as players saw them (after the slur and harassment replacement, swears masked),
// go to PLAYER_MESSAGES_WEBHOOK_URL; system lines, a Region's join lines and catch shouts, go to CHAT_WEBHOOK_URL.
// Without PLAYER_MESSAGES_WEBHOOK_URL player lines go to CHAT_WEBHOOK_URL with the system lines, in one queue; a
// stream with no webhook is off, and neither ever reaches another channel. Direct messages never come here. Each
// Region queues a stream's lines and posts them together as one message every CHATMIRROR.flushMs; the two streams
// queue, post and back off apart, so a rate limit on one does not hold the other. Nothing waits on Discord: a line is
// queued in memory and the post runs on the object's waitUntil; a refused or failed post is dropped, the next one
// backs off, and a queue past CHATMIRROR.queue drops its oldest lines. Chat is stored in D1's chat_log
// (server/chatlog.js), not here.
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

/** One stream's pending lines and the one post at a time that sends them as messages of `kind` (KINDS in discord.js). */
class MirrorQueue {
  constructor(mirror, kind) {
    this.mirror = mirror;
    this.kind = kind;
    this.lines = [];
    this.dropped = 0;
    this.timer = null;
    this.busy = false;
    this.fails = 0;
    this.until = 0;
  }

  push(line) {
    this.lines.push(line.slice(0, CHATMIRROR.max));
    if (this.lines.length > CHATMIRROR.queue) this.dropped += this.lines.splice(0, this.lines.length - CHATMIRROR.queue).length;
    if (this.lines.length >= CHATMIRROR.lines && this.mirror.clock() >= this.until) this.flush();
    else this.arm(CHATMIRROR.flushMs);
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
    const { clock, env, ctx } = this.mirror;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.busy || !this.lines.length) return Promise.resolve(false);
    const now = clock();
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
    const done = postDiscord(env, this.kind, { username: 'UBC Sim chat', content: out.join('\n').slice(0, 2000), flags: 4 }, { ms: CHATMIRROR.sendMs, label: 'chat mirror' })
      .then((r) => {
        if (r.ok) this.fails = 0;
        else this.until = clock() + Math.max(r.retryAfter, Math.min(CHATMIRROR.backoffMax, CHATMIRROR.backoffMs * 2 ** this.fails++));
        return r.ok;
      }, () => false)
      .then((ok) => {
        this.busy = false;
        if (this.lines.length) this.arm(Math.max(CHATMIRROR.flushMs, this.until - clock()));
        return ok;
      });
    ctx?.waitUntil?.(done);
    return done;
  }
}

/** A Region's two mirror streams: `system` (join lines, catch shouts) and `players` (chat lines players wrote). */
export class ChatMirror {
  constructor(env, ctx, { clock = () => Date.now() } = {}) {
    this.env = env;
    this.ctx = ctx;
    this.clock = clock;
    this.system = new MirrorQueue(this, 'chat');
    this.players = new MirrorQueue(this, 'chatplayer');
  }

  /** A chat line that went out in `scope` (CHAT.scopes) of `room`, as its readers saw it. */
  chat(c, scope, room, text) {
    if (!SCOPE[scope] || !c) return;
    this.push('chatplayer', '[' + SCOPE[scope] + (scope === 'local' ? ' · ' + mirrorText(room || 'world', 24) : '') + '] ' + mirrorWho(c.name, c.code) + ': ' + mirrorText(text));
  }

  /** Players who joined `room`, as [name, code] pairs: one line. */
  joined(room, list) {
    if (!list?.length) return;
    this.push('chat', '[Join · ' + mirrorText(room || 'world', 24) + '] ' + list.slice(0, 24).map(([name, code]) => mirrorWho(name, code)).join(', ') + (list.length > 24 ? ' +' + (list.length - 24) : ''));
  }

  /** A catch shout in `room`: the fish by name, with its weight when it has one. */
  caught(room, name, code, what) {
    this.push('chat', '[Catch · ' + mirrorText(room || 'world', 24) + '] ' + mirrorWho(name, code) + ' caught ' + mirrorText(what, 60));
  }

  /**
   * Queues one finished line of `kind` ('chat' a system line, 'chatplayer' a player's). A player line whose webhook
   * is the system one (PLAYER_MESSAGES_WEBHOOK_URL unset) shares the system queue. Never throws, never waits.
   */
  push(kind, line) {
    try {
      const to = hookFor(this.env, kind);
      if (!to) return;
      (kind === 'chatplayer' && to !== hookFor(this.env, 'chat') ? this.players : this.system).push(line);
    } catch (err) {
      console.error('chat mirror', String(err));
    }
  }
}
