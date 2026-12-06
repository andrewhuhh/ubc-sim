// Player feedback from the in-game panel (src/ui/feedback.js). Every item is stored in D1 first, so nothing is lost
// when Discord is down, then forwarded to the Discord webhook in the FEEDBACK_WEBHOOK_URL secret as one embed that
// can't ping anyone or carry a markdown link. Without the secret it is only stored. The cron retries unsent rows.
import { FEEDBACK, cleanRoom } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession, ipHash } from './session.js';
import { requireAdmin } from './staff.js';
import { ensureCode } from './social.js';

const TIERS = new Set(['low', 'medium', 'high', 'ultra']);
const DEVS = new Set(['desktop', 'touch']);
const KIND_LABEL = { bug: 'Bug', idea: 'Idea', other: 'Other', kudos: 'Kudos' };
const KIND_COLOR = { bug: 0xe5484d, idea: 0xf5c542, other: 0x5b8def };
const RETRY = { tries: 5, maxAgeMs: 3600e3, batch: 5 };
const SEND_MS = 5000;

const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
const line = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v) => (Number.isFinite(v) ? Math.round(Math.max(-1e5, Math.min(1e5, v)) * 10) / 10 : null);

/** The message as stored: control and invisible characters dropped, line ends kept (at most two in a row), trimmed. */
export function cleanText(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(CONTROL, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** The context the client attaches, reduced to known fields of bounded size. */
export function cleanCtx(c) {
  c = c && typeof c === 'object' ? c : {};
  const pos = Array.isArray(c.pos) && c.pos.length === 3 && c.pos.every((v) => num(v) !== null) ? c.pos.map(num) : null;
  return {
    sha: typeof c.sha === 'string' && /^[0-9a-f]{7,40}$/.test(c.sha) ? c.sha.slice(0, 12) : 'dev',
    tier: TIERS.has(c.tier) ? c.tier : '?',
    dev: DEVS.has(c.dev) ? c.dev : '?',
    gpu: line(c.gpu, 120),
    state: line(c.state, 60),
    place: line(c.place, 80),
    room: cleanRoom(c.room) || '',
    pos,
    view: line(c.view, 20),
  };
}

/**
 * Text that renders as typed in a Discord embed: markdown characters are backslash-escaped (so no bold, headings,
 * quotes or [masked](links)), and a zero-width space after every @ and < keeps @everyone, @here and <@id> inert.
 */
export function escapeDiscord(s) {
  return String(s).replace(/[\\*_~`|>#\-[\]()]/g, '\\$&').replace(/([@<])/g, '$1\u200b');
}

/**
 * The webhook body for one feedback row, with allowed_mentions that parse nothing: one embed, or for kudos one short
 * line ("👍 Kudos from <name> (<code>)") and the text, if any, under it.
 */
export function discordPayload(row, player) {
  if (row.kind === 'kudos') {
    const who = escapeDiscord(player?.name || 'Player') + (player?.code ? ' (' + player.code + ')' : '');
    return { username: 'UBC Sim feedback', allowed_mentions: { parse: [] }, content: ('👍 Kudos from ' + who + (row.text ? '\n' + escapeDiscord(row.text) : '')).slice(0, 2000) };
  }
  const ctx = typeof row.ctx === 'string' ? JSON.parse(row.ctx) : row.ctx;
  const field = (name, value, after = '') => ({ name, value: (escapeDiscord(value || '-') + after).slice(0, 1024), inline: true });
  const where = [ctx.place, ctx.room, ctx.pos ? ctx.pos.join(', ') : ''].filter(Boolean).join(' / ');
  return {
    username: 'UBC Sim feedback',
    allowed_mentions: { parse: [] },
    embeds: [{
      title: KIND_LABEL[row.kind] || 'Feedback',
      description: escapeDiscord(row.text).slice(0, 4096),
      color: KIND_COLOR[row.kind] ?? KIND_COLOR.other,
      fields: [
        field('Player', player?.name || 'Player', player?.code ? ' (' + player.code + ')' : ''),
        field('Build', ctx.sha),
        field('Device', [ctx.dev, ctx.tier, ctx.view].filter(Boolean).join(' / ')),
        field('GPU', ctx.gpu),
        field('State', ctx.state),
        field('Where', where),
      ],
      footer: { text: 'Feedback #' + row.id },
      timestamp: new Date(row.at).toISOString(),
    }],
  };
}

/** Posts one row to the webhook and marks it sent; a failure only counts a try. Resolves with whether Discord took it. */
async function forward(env, row) {
  const url = env.FEEDBACK_WEBHOOK_URL;
  if (!url) return false;
  const player = await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(row.account_id).first();
  if (player) player.code = await ensureCode(env, row.account_id);
  let ok = false;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(discordPayload(row, player)), signal: AbortSignal.timeout(SEND_MS) });
    ok = res.ok;
    if (!ok) console.error('feedback webhook', res.status);
  } catch (err) {
    console.error('feedback webhook', String(err));
  }
  if (ok) await env.DB.prepare('UPDATE feedback SET sent_at = ? WHERE id = ?').bind(Date.now(), row.id).run();
  else await env.DB.prepare('UPDATE feedback SET tries = tries + 1 WHERE id = ?').bind(row.id).run();
  return ok;
}

/**
 * POST /api/feedback { text, kind?, ctx? }: stores one feedback item for the signed-in account and forwards it to
 * Discord. FEEDBACK.burst per account and per IP within FEEDBACK.ms (429 rate_limited with retryAt); text is 1 to
 * FEEDBACK.max characters (400 empty, 413 too_long), or 0 for kudos, the body at most FEEDBACK.bytes (413 too_large).
 */
export async function postFeedback(request, env) {
  const { accountId } = await requireSession(env, request);
  if (Number(request.headers.get('Content-Length')) > FEEDBACK.bytes) throw new HttpError(413, 'too_large');
  const body = await readJson(request);
  if (JSON.stringify(body).length > FEEDBACK.bytes) throw new HttpError(413, 'too_large');
  const text = cleanText(body?.text);
  const kind = FEEDBACK.kinds.includes(body?.kind) ? body.kind : 'other';
  if (!text && kind !== 'kudos') throw new HttpError(400, 'empty');
  if (text.length > FEEDBACK.max) throw new HttpError(413, 'too_long');
  const now = Date.now(), since = now - FEEDBACK.ms, ip = await ipHash(env, request);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n, MIN(at) AS first FROM feedback WHERE at > ? AND (account_id = ? OR ip_hash = ?)').bind(since, accountId, ip).first();
  if (recent.n >= FEEDBACK.burst) throw new HttpError(429, 'rate_limited', { retryAt: recent.first + FEEDBACK.ms });
  const ctx = JSON.stringify(cleanCtx(body?.ctx));
  const row = await env.DB.prepare('INSERT INTO feedback (at, account_id, ip_hash, kind, text, ctx) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(now, accountId, ip, kind, text, ctx).first();
  const sent = await forward(env, { id: row.id, at: now, account_id: accountId, kind, text, ctx });
  return json({ ok: true, id: row.id, sent }, 201);
}

/** Cron: forwards rows from the last hour that Discord hasn't taken yet, up to RETRY.tries attempts each. */
export async function retryFeedback(env, now = Date.now()) {
  if (!env.FEEDBACK_WEBHOOK_URL) return;
  const { results } = await env.DB.prepare('SELECT id, at, account_id, kind, text, ctx FROM feedback WHERE sent_at IS NULL AND at > ? AND tries < ? ORDER BY at LIMIT ?').bind(now - RETRY.maxAgeMs, RETRY.tries, RETRY.batch).all();
  for (const row of results) await forward(env, row);
}

/** GET /api/admin/feedback?days=30[&kind=bug][&limit=100]: feedback newest first, with the sender's name and code. */
export async function adminFeedback(request, env) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(365, Number(q.get('days')) || 30));
  const limit = Math.max(1, Math.min(500, Number(q.get('limit')) || 100));
  const kind = FEEDBACK.kinds.includes(q.get('kind')) ? q.get('kind') : null;
  const { results } = await env.DB.prepare(
    'SELECT f.id, f.at, f.kind, f.text, f.ctx, f.sent_at, f.tries, f.account_id, a.name, a.code FROM feedback f LEFT JOIN accounts a ON a.id = f.account_id WHERE f.at >= ?' + (kind ? ' AND f.kind = ?' : '') + ' ORDER BY f.at DESC LIMIT ?',
  ).bind(...[Date.now() - days * 864e5, ...(kind ? [kind] : []), limit]).all();
  return json({ days, items: results.map((r) => ({ ...r, ctx: JSON.parse(r.ctx) })) });
}
