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
// Lines look like the logs channel's (server/linestyle.js CHAT_KINDS): a player's line is plain text, "**Name** (CODE):
// text", tagged with its scope only off Global and the world room; joins in one message collapse into one grey line
// per room with a count (the codes in its footer); a catch is a grey line, or a marked one in its tier's colour when
// it is notable (Legendary, Fabled, or the top CHATMIRROR.top of its species' weights).
import { maskProfanity } from '../src/net/chatfilter.js';
import { hiddenName } from '../src/net/namefilter.js';
import { generatedName } from '../src/net/autoname.js';
import { CHATMIRROR } from './modconfig.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';
import { CHAT_KINDS, UNMIRRORED, tierColor } from './linestyle.js';
import { BY_ID as FISH, TIERS, SIZE_ROLL } from '../src/activities/fishing/fishloot.js';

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
const SCOPES = new Set(['global', 'party', 'local']);

/** A player line's scope tag: none on Global or in the world room, "· party", "· nearby" in the world room, else "· <room>". */
export function scopeTag(scope, r) {
  if (scope === 'party') return ' · party';
  if (scope === 'local') return !r || r === 'world' ? ' · nearby' : ' · ' + room(r);
  return '';
}

/** Whether a catch stands out: Legendary or Fabled, or its weight in the top CHATMIRROR.top of the species' rolls. */
export function notable(id, kg) {
  const f = FISH[id];
  if (!f) return null;
  if (f.tier >= 4) return TIERS[f.tier];
  const [lo, hi] = f.kg || [];
  if (typeof kg === 'number' && hi > lo && (kg - lo) / (hi - lo) >= CHATMIRROR.top ** SIZE_ROLL) return 'top ' + Math.round((1 - CHATMIRROR.top) * 100) + '% weight';
  return null;
}

/** A queued line's text length toward a message's limits. */
const size = (e) => (e.k === 'join' ? 80 + e.list.length * 40 : e.text.length);

/**
 * Builds one message from the head of a queue, in order, until the next line doesn't fit: player lines (and the
 * dropped-lines note) as content within CHATMIRROR.max, system lines as embeds within CHATMIRROR.embeds and
 * embedChars, with every join of a room in this message on one line (a player who joined twice named once). Returns the body and how many lines it took.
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
      const j = e.k === 'join' ? joins.get(e.room) : null;
      if (!j && embeds.length >= CHATMIRROR.embeds) break;
      if (text + size(e) > CHATMIRROR.embedChars) break;
      text += size(e);
      if (j) j.list.push(...e.list.filter(([name, code]) => !j.list.some((x) => x[1] === code && x[0] === name)));
      else if (e.k === 'join') {
        const g = { room: e.room, list: [...e.list], at: embeds.length };
        joins.set(e.room, g);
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
      color: CHAT_KINDS.join.color,
      description: CHAT_KINDS.join.mark + ' **' + e.list.length + ' joined**' + (e.room && e.room !== 'world' ? ' · ' + room(e.room) : '') + ': ' + shown.join(', ') + (more > 0 ? ', +' + more : ''),
      footer: { text: e.list.slice(0, 24).map(([name, code]) => plainWho(name, code)).join(' · ').slice(0, 2000) },
    };
  });
  return {
    n,
    body: { username: 'UBC Sim chat', ...(content.length ? { content: content.join('\n').slice(0, 2000) } : {}), ...(out.length ? { embeds: out } : { flags: 4 }) },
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
  chat(c, scope, r, text) {
    if (!SCOPES.has(scope) || !c) return;
    this.push('chatplayer', { k: 'player', text: (boldWho(c.name, c.code) + scopeTag(scope, r) + ': ' + mirrorText(text)).slice(0, CHATMIRROR.max) });
  }

  /** Players who joined `room`, as [name, code] pairs: one line, merged with the message's other joins in that room. */
  joined(r, list) {
    if (!list?.length) return;
    this.push('chat', { k: 'join', room: r || 'world', list: list.map(([name, code]) => [name, code]) });
  }

  /** A catch shout in `room` (a Region feed item: the fish id, the catcher's name and code, kg, shiny). */
  caught(r, { id, name, code, kg, shiny }) {
    const f = FISH[id];
    if (!f) return;
    const why = notable(id, kg), kind = why ? CHAT_KINDS.notable : CHAT_KINDS.catch;
    const what = (shiny ? 'shiny ' : '') + f.name + (kg ? ' · ' + kg + ' kg' : '');
    const text = kind.mark + ' ' + (why ? '**' + mirrorWho(name, code) + '**' : mirrorWho(name, code)) + ' caught ' + (why ? '**' + mirrorText(what, 60) + '**' : mirrorText(what, 60)) +
      (why ? ' · ' + why : '') + (r && r !== 'world' ? ' · ' + room(r) : '');
    this.push('chat', { k: why ? 'notable' : 'catch', text, color: why ? tierColor(f.tier) : kind.color });
  }

  /**
   * Queues one line of `kind` ('chat' a system line, 'chatplayer' a player's). A player line whose webhook is the
   * system one (PLAYER_MESSAGES_WEBHOOK_URL unset) shares the system queue. Never throws, never waits.
   */
  push(kind, line) {
    if (UNMIRRORED.has(line?.k)) return;
    try {
      const to = hookFor(this.env, kind);
      if (!to) return;
      (kind === 'chatplayer' && to !== hookFor(this.env, 'chat') ? this.players : this.system).push(line);
    } catch (err) {
      console.error('chat mirror', String(err));
    }
  }
}
