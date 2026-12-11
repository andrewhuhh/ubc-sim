// The server-side chat log (D1 chat_log, CHATLOG in src/net/protocol.js), for moderators only: each Region keeps the
// room, Global and party lines it accepted, replaced or dropped in a ChatLog and writes them in one batch every
// CHATLOG.flushMs, so chat never waits on D1 and a failed write is logged and dropped, never thrown. Reports attach the
// reported player's recent lines from here (server/social.js postReport), the minute cron deletes rows past
// CHATLOG.days, and GET /api/admin/chat reads a player's lines for staff (helper and up). Nothing here reaches players
// or Discord (the chat mirror, server/chatmirror.js, is a separate copy of what went out).
import { CHAT, CHATLOG, cleanCode } from '../src/net/protocol.js';
import { UNMIRRORED } from './linestyle.js';
import { hasSlur, maskProfanity, harass, solicit } from '../src/net/chatfilter.js';
import { HttpError, json } from './http.js';
import { requireRole } from './staff.js';

const HOUR = 3600e3, DAY = 24 * HOUR;
const INSERT = 'INSERT INTO chat_log (at, room, account_id, name, text, sent, verdict) VALUES (?, ?, ?, ?, ?, ?, ?)';
const clip = (s, n = CHAT.max) => [...String(s ?? '')].slice(0, n).join('');

/** The verdict of a line that goes out: replaced (by the rule that caught it), masked (swears the reader's client masks) or ok. */
export const verdictOf = (text, replaced) => (replaced ? (hasSlur(text) ? 'replaced:slur' : solicit(text) && !harass(text) ? 'replaced:solicit' : 'replaced:harass') : maskProfanity(text) !== text ? 'masked' : 'ok');

/** A Region's pending chat lines, written to D1 together every CHATLOG.flushMs (or at once past CHATLOG.batch). */
export class ChatLog {
  constructor(env, ctx) {
    this.env = env;
    this.ctx = ctx;
    this.rows = [];
    this.timer = null;
  }

  /** Queues one line from c in `room` (a channel: the room, 'global' or 'party:<id>'); `sent` is what went out instead, when replaced. */
  add(c, room, text, verdict, sent = null, now = Date.now(), k = 'player') {
    if (UNMIRRORED.has(k)) return;
    if (!c?.account || !room) return;
    try {
      this.rows.push([now, room, c.account, clip(c.name, 40), clip(text), sent == null ? null : clip(sent), verdict]);
      if (this.rows.length >= CHATLOG.batch) this.flush();
      else if (!this.timer) this.timer = setTimeout(() => this.flush(), CHATLOG.flushMs);
    } catch (err) {
      console.error('chat log', String(err));
    }
  }

  /** Writes the pending lines; resolves when done, never rejects. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const rows = this.rows.splice(0);
    if (!rows.length) return Promise.resolve();
    const done = Promise.resolve()
      .then(() => this.env.DB.batch(rows.map((r) => this.env.DB.prepare(INSERT).bind(...r))))
      .then(() => {}, (err) => console.error('chat log', String(err)));
    this.ctx?.waitUntil?.(done);
    return done;
  }
}

/** The minute cron: deletes chat lines older than CHATLOG.days. */
export async function pruneChatLog(env, now = Date.now()) {
  const r = await env.DB.prepare('DELETE FROM chat_log WHERE at < ?').bind(now - CHATLOG.days * DAY).run();
  return r.meta?.changes ?? 0;
}

const row = (r) => ({ at: r.at, room: r.room, name: r.name, text: r.text, ...(r.sent != null ? { sent: r.sent } : {}), verdict: r.verdict });

/**
 * The account's last CHATLOG.reportLines logged lines, oldest first, in the given rooms (channels), within
 * CHATLOG.days: what a report attaches (server/social.js postReport).
 */
export async function reportedLines(env, accountId, rooms, now = Date.now()) {
  const list = [...new Set(rooms.filter(Boolean))];
  if (!list.length) return [];
  const { results } = await env.DB.prepare(
    'SELECT at, room, name, text, sent, verdict FROM chat_log WHERE account_id = ? AND room IN (' + list.map(() => '?').join(', ') + ') AND at > ? ORDER BY at DESC, id DESC LIMIT ?',
  ).bind(accountId, ...list, now - CHATLOG.days * DAY, CHATLOG.reportLines).all();
  return results.reverse().map(row);
}

/**
 * GET /api/admin/chat?code=|id=&hours=N (staff, helper and up): a player's logged lines in every room from the last
 * N hours (CHATLOG.hours by default, at most CHATLOG.hoursMax), newest first, at most CHATLOG.max, with the
 * original text of replaced lines.
 */
export async function adminChat(request, env, now = Date.now()) {
  await requireRole(request, env, 'reports');
  const q = new URL(request.url).searchParams;
  const code = cleanCode(q.get('code')), id = q.get('id');
  const acct = code ? await env.DB.prepare('SELECT id, name, code FROM accounts WHERE code = ?').bind(code).first()
    : id && id.length <= 64 ? await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(id).first() : null;
  if (!acct) throw new HttpError(404, 'not_found');
  const hours = Math.min(CHATLOG.hoursMax, Math.max(1, Number(q.get('hours')) || CHATLOG.hours));
  const { results } = await env.DB.prepare('SELECT at, room, name, text, sent, verdict FROM chat_log WHERE account_id = ? AND at > ? ORDER BY at DESC, id DESC LIMIT ?')
    .bind(acct.id, now - hours * HOUR, CHATLOG.max).all();
  return json({ player: { name: acct.name, code: acct.code }, hours, lines: results.map(row) }, 200, { 'Cache-Control': 'no-store' });
}
