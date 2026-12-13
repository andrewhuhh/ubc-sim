// Global chat and room activity batch independently. Only Global can fall back to CHAT_WEBHOOK_URL.
// Lines queue in memory and the post runs on the object's waitUntil; a refused or failed post is dropped, the next one
// backs off, and a queue past CHATMIRROR.queue drops its oldest lines. Chat is stored in D1's chat_log
// (server/chatlog.js), not here.
import { maskProfanity } from '../src/net/chatfilter.js';
import { hiddenName } from '../src/net/namefilter.js';
import { generatedName } from '../src/net/autoname.js';
import { CHATMIRROR } from './modconfig.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';
import { CHAT_KINDS, UNMIRRORED, tierColor } from './linestyle.js';
import { BY_ID as FISH, TIERS } from '../src/activities/fishing/fishloot.js';

const flat = (s, max) => [...String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
/** Player text as it may appear in the channel: one line, swears masked, markdown and mentions inert, links unlinked. */
export const mirrorText = (s, max = 200) => escapeDiscord(maskProfanity(flat(s, max))).replace(/:\/\//g, ':\u200b//');
/** A friend code as shown: never masked, since its random letters can read as a word and then name no one (net/protocol.js codeAlphabet). */
const mirrorCode = (code) => escapeDiscord(flat(code, 12));
/** "Name (CODE)", with a name the filter hides cut to its first letter. */
export const mirrorWho = (name, code) => {
  const n = flat(name, 40) || generatedName(code || 'player');
  return (hiddenName(n) ? [...n][0] + '\\*\\*\\*' : mirrorText(n, 40)) + (code ? ' (' + mirrorCode(code) + ')' : '');
};

/** "**Name** (CODE)": the bold name of a player's line. */
const boldWho = (name, code) => {
  const n = flat(name, 40) || generatedName(code || 'player');
  return '**' + (hiddenName(n) ? [...n][0] + '\\*\\*\\*' : mirrorText(n, 40)) + '**' + (code ? ' (' + mirrorCode(code) + ')' : '');
};
/** "Name CODE" as plain text for an embed footer, which renders no markdown and pings no one. */
const plainWho = (name, code) => {
  const n = flat(name, 40) || generatedName(code || 'player');
  return (hiddenName(n) ? [...n][0] + '***' : maskProfanity(n)) + (code ? ' ' + flat(code, 12) : '');
};
const room = (r) => mirrorText(r || 'world', 24);
/** A queued line's text length toward a message's limits. */
const size = (e) => (e.list ? 80 + e.list.length * 40 : e.text.length);

/**
 * Builds one message from the head of a queue, in order, until the next line doesn't fit: player lines (and the
 * dropped-lines note) as content within CHATMIRROR.max, system lines as embeds within CHATMIRROR.embeds and
 * embedChars, grouping arrivals and departures separately per room. Returns the body and how many lines it took.
 */
function compose(lines, note) {
  const content = note ? [note] : [], embeds = [], joins = new Map();
  let chars = content.join('\n').length, text = 0, n = 0;
  for (const e of lines) {
    if (e.k === 'player') {
      if (chars + e.text.length + 1 > CHATMIRROR.max + 1) break;
      content.push(e.text);
      chars += e.text.length + 1;
    } else {
      const key = e.list && e.k + ':' + e.room;
      const j = joins.get(key);
      if (!j && embeds.length >= CHATMIRROR.embeds) break;
      if (text + size(e) > CHATMIRROR.embedChars) break;
      text += size(e);
      if (j) j.list.push(...e.list.filter(([name, code]) => !j.list.some((x) => x[1] === code && x[0] === name)));
      else if (e.list) {
        const g = { k: e.k, room: e.room, list: [...e.list] };
        joins.set(key, g);
        embeds.push(g);
      } else embeds.push({ color: e.color, description: e.text });
    }
    n++;
  }
  const out = embeds.map((e) => {
    if (!e.list) return e;
    const shown = e.list.slice(0, CHATMIRROR.names).map(([name]) => mirrorWho(name));
    const more = e.list.length - shown.length;
    return {
      color: CHAT_KINDS[e.k].color,
      description: CHAT_KINDS[e.k].mark + ' **' + e.list.length + (e.k === 'join' ? ' joined**' : ' left**') + (e.room && e.room !== 'world' ? ' · ' + room(e.room) : '') + ': ' + shown.join(', ') + (more > 0 ? ', +' + more : ''),
      footer: { text: e.list.slice(0, 24).map(([name, code]) => plainWho(name, code)).join(' · ').slice(0, 2000) },
    };
  });
  return {
    n,
    body: { username: out.length ? 'UBC Sim activity' : 'UBC Sim chat', ...(content.length ? { content: content.join('\n').slice(0, 2000) } : {}), ...(out.length ? { embeds: out } : { flags: 4 }) },
  };
}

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
    this.lines.push(line);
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
    const note = this.dropped ? '… ' + this.dropped + (this.dropped === 1 ? ' line' : ' lines') + ' not mirrored' : '';
    this.dropped = 0;
    const { n, body } = compose(this.lines, note);
    this.lines.splice(0, Math.max(n, 1));
    this.busy = true;
    const done = postDiscord(env, this.kind, body, { ms: CHATMIRROR.sendMs, label: 'chat mirror' })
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

/** A Region's two mirror streams: `system` (room activity) and `players` (Global chat). */
export class ChatMirror {
  constructor(env, ctx, { clock = () => Date.now() } = {}) {
    this.env = env;
    this.ctx = ctx;
    this.clock = clock;
    this.system = new MirrorQueue(this, 'activity');
    this.players = new MirrorQueue(this, 'chatplayer');
  }

  /** A chat line that went out in `scope` (CHAT.scopes) of `room`, as its readers saw it. */
  chat(c, scope, r, text) {
    if (scope !== 'global' || !c) return;
    this.push('chatplayer', { k: 'player', text: ('[Global] ' + boldWho(c.name, c.code) + ': ' + mirrorText(text)).slice(0, CHATMIRROR.max) });
  }

  left(r, who) {
    this.push('activity', { k: 'leave', room: r || 'world', list: [who] });
  }

  /** Players who joined `room`, as [name, code] pairs: one line, merged with the message's other joins in that room. */
  joined(r, list) {
    if (!list?.length) return;
    this.push('activity', { k: 'join', room: r || 'world', list: list.map(([name, code]) => [name, code]) });
  }

  /** A catch shout in `room` (a Region feed item: the fish id, the catcher's name and code, kg, shiny). */
  caught(r, { id, name, code, kg, shiny }) {
    const f = FISH[id];
    if (!f || !(f.tier >= 4 || shiny)) return;
    const what = (shiny ? 'shiny ' : '') + f.name + (kg ? ' · ' + kg + ' kg' : '');
    const text = CHAT_KINDS.notable.mark + ' **' + mirrorWho(name, code) + '** caught **' + mirrorText(what, 60) + '** · ' + TIERS[f.tier] +
      (r && r !== 'world' ? ' · ' + room(r) : '');
    this.push('activity', { k: 'notable', text, color: tierColor(f.tier) });
  }

  push(kind, line) {
    if (UNMIRRORED.has(line?.k)) return;
    try {
      const to = hookFor(this.env, kind);
      if (!to) return;
      (kind === 'chatplayer' ? this.players : this.system).push(line);
    } catch (err) {
      console.error('chat mirror', String(err));
    }
  }
}
