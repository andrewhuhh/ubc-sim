// Player feedback from the in-game panel (src/ui/feedback.js). Every item is stored in D1 first, so nothing is lost
// when Discord is down, then forwarded to Discord (server/discord.js: kudos to KUDOS_WEBHOOK_URL, the rest to
// FEEDBACK_WEBHOOK_URL) as one embed that can't ping anyone or carry a markdown link. With no webhook it is only stored. The cron retries unsent rows.
import { FEEDBACK, cleanRoom } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession, ipHash } from './session.js';
import { requireAdmin } from './staff.js';
import { ensureCode } from './social.js';
import { generatedName } from '../src/net/autoname.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';
import { adminAlert } from './alerts.js';
import { ALERTS } from './modconfig.js';

export { escapeDiscord };

const TIERS = new Set(['low', 'medium', 'high', 'ultra']);
const DEVS = new Set(['desktop', 'touch']);
const KIND_LABEL = { bug: 'Bug', idea: 'Idea', other: 'Other', kudos: 'Kudos', campus: 'Campus fix' };
const KIND_COLOR = { bug: 0xe5484d, idea: 0xf5c542, other: 0x5b8def, campus: 0x3fb27f };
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

/** The context the client attaches, reduced to known fields of bounded size. `spot` is the place a Campus fix names, typed by the player (place and pos are where they stood). */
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
    spot: line(c.spot, FEEDBACK.spot),
    room: cleanRoom(c.room) || '',
    pos,
    view: line(c.view, 20),
  };
}

const plain = (s) => escapeDiscord(s).replace(/:\/\//g, ':\u200b//');

/**
 * The webhook body for one feedback row, with allowed_mentions that parse nothing: one embed, or for kudos one short
 * line ("👍 Kudos from <name> (<code>)") and the text, if any, under it.
 */
export function discordPayload(row, player) {
  if (row.kind === 'kudos') {
    const who = plain(player?.name || generatedName(player?.code)) + (player?.code ? ' (' + player.code + ')' : '');
    return { username: 'UBC Sim feedback', allowed_mentions: { parse: [] }, flags: 4, content: ('👍 Kudos from ' + who + (row.text ? '\n' + plain(row.text) : '')).slice(0, 2000) };
  }
  const ctx = typeof row.ctx === 'string' ? JSON.parse(row.ctx) : row.ctx;
  const field = (name, value, after = '') => ({ name, value: (plain(value || '-') + after).slice(0, 1024), inline: true });
  const where = [ctx.spot, ctx.place, ctx.room, ctx.pos ? ctx.pos.join(', ') : ''].filter((v, i, a) => v && a.indexOf(v) === i).join(' / ');
  return {
    username: 'UBC Sim feedback',
    allowed_mentions: { parse: [] },
    embeds: [{
      title: KIND_LABEL[row.kind] || 'Feedback',
      url: ALERTS.origin + '/api/admin/feedback?id=' + row.id,
      description: plain(row.text).slice(0, 4096),
      color: KIND_COLOR[row.kind] ?? KIND_COLOR.other,
      fields: [
        field('Player', player?.name || generatedName(player?.code), player?.code ? ' (' + player.code + ')' : ''),
        field('Build', ctx.sha),
        ctx.state && field('State', ctx.state),
        where && { ...field('Where', where), inline: false },
        field('Device', [ctx.dev, ctx.tier, ctx.view].filter(Boolean).join(' / ')),
        ctx.gpu && field('GPU', ctx.gpu),
      ].filter(Boolean),
      footer: { text: 'Feedback #' + row.id + ' · Open title for admin record' },
      timestamp: new Date(row.at).toISOString(),
    }],
  };
}

/** Posts one row to its channel (kudos to the kudos channel, the rest to feedback: server/discord.js) and marks it sent; a failure only counts a try. Resolves with whether Discord took it. */
async function forward(env, row) {
  const kind = row.kind === 'kudos' ? 'kudos' : 'feedback';
  if (!hookFor(env, kind)) return false;
  const player = await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(row.account_id).first();
  if (player) player.code = await ensureCode(env, row.account_id);
  const { ok } = await postDiscord(env, kind, discordPayload(row, player), { ms: SEND_MS, label: 'feedback' });
  if (ok) await env.DB.prepare('UPDATE feedback SET sent_at = ? WHERE id = ?').bind(Date.now(), row.id).run();
  else await env.DB.prepare('UPDATE feedback SET tries = tries + 1 WHERE id = ?').bind(row.id).run();
  return ok;
}

/**
 * POST /api/feedback { text, kind?, ctx? }: stores one feedback item for the signed-in account and forwards it to
 * Discord. FEEDBACK.burst per account and per IP within FEEDBACK.ms (429 rate_limited with retryAt); text is 1 to
 * FEEDBACK.max characters (400 empty, 413 too_long), or 0 for kudos, the body at most FEEDBACK.bytes (413 too_large).
 * kind is one of FEEDBACK.kinds, else 'other'; 'campus' (a place that differs from the real campus) may carry ctx.spot.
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
  if (!hookFor(env, 'feedback') && !hookFor(env, 'kudos')) return;
  const { results } = await env.DB.prepare('SELECT id, at, account_id, kind, text, ctx FROM feedback WHERE sent_at IS NULL AND at > ? AND tries < ? ORDER BY at LIMIT ?').bind(now - RETRY.maxAgeMs, RETRY.tries, RETRY.batch).all();
  for (const row of results) await forward(env, row);
}

const STATUS = ['new', 'triaged', 'fixed', 'wontfix', 'duplicate', 'spam'];
const OPEN = ['new', 'triaged', 'duplicate'];
const RESOLVED = new Set(['fixed', 'wontfix', 'spam']);
const FIELDS = new Set(['status', 'issue', 'fixed_in', 'note']);
const ISSUE = /^[A-Z][A-Z0-9]{0,9}-\d{1,6}$/;
const ADMIN = { bulk: 100, note: 500 };
const NOTICE_MS = 30 * 864e5;
const COLS = 'f.id, f.at, f.kind, f.text, f.ctx, f.sent_at, f.tries, f.account_id, a.name, a.code, f.status, f.issue, f.fixed_in, f.triaged_at, f.resolved_at, f.note, f.notified_at';
const view = (r) => ({ ...r, ctx: JSON.parse(r.ctx) });
const bad = (what) => new HttpError(400, 'bad_' + what);

/** "720", "#720", 720, "abc1234" or "#720 abc1234" as "#720 abc1234" (a PR and/or commit shas), null to clear. */
function fixedIn(v) {
  if (v === null || v === '') return null;
  const parts = (typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '').split(/[\s,]+/).filter(Boolean);
  if (!parts.length || parts.length > 3) throw bad('fixed_in');
  return parts.map((t) => (/^#?\d{1,6}$/.test(t) ? '#' + t.replace('#', '') : /^[0-9a-f]{7,40}$/i.test(t) ? t.toLowerCase() : (() => { throw bad('fixed_in'); })())).join(' ');
}

/** The fields an admin body sets on an item, validated: { status?, issue?, fixed_in?, note? }; issue and note take null to clear. */
export function cleanPatch(b, allow = FIELDS) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('body');
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (!allow.has(k)) throw new HttpError(400, 'bad_field', { field: k });
    if (k === 'status') {
      if (!STATUS.includes(v)) throw bad('status');
      out.status = v;
    } else if (k === 'issue') {
      const code = typeof v === 'string' ? v.trim().toUpperCase() : v;
      if (code !== null && code !== '' && !ISSUE.test(code)) throw bad('issue');
      out.issue = code || null;
    } else if (k === 'fixed_in') out.fixed_in = fixedIn(v);
    else if (k === 'note') {
      if (v !== null && (typeof v !== 'string' || v.length > ADMIN.note)) throw bad('note');
      out.note = v === null ? null : line(v, ADMIN.note) || null;
    }
  }
  if (!Object.keys(out).length) throw new HttpError(400, 'empty');
  return out;
}

/**
 * Applies [{ id, patch }] in order, in one batch. Linking an open item to an issue without naming a status makes it
 * duplicate when another item already holds that issue (earlier entries of the same call count), else triaged.
 * triaged_at is set the first time an item leaves new, resolved_at when it moves to fixed, wontfix or spam; going back
 * to new clears both. notified_at is never cleared, so a player hears about an item at most once.
 */
async function apply(env, list, now = Date.now()) {
  const ids = list.map((x) => x.id);
  if (!ids.every((id) => Number.isInteger(id) && id > 0)) throw bad('id');
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'repeated_id');
  const marks = ids.map(() => '?').join(',');
  const { results: rows } = await env.DB.prepare('SELECT id, status, issue, fixed_in, note, triaged_at, resolved_at FROM feedback WHERE id IN (' + marks + ')').bind(...ids).all();
  const cur = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => !cur.has(id));
  if (missing.length) throw new HttpError(404, 'not_found', { ids: missing });
  const codes = [...new Set(list.map((x) => x.patch.issue).filter(Boolean))];
  const held = new Map(codes.map((c) => [c, new Set()]));
  if (codes.length) {
    const { results } = await env.DB.prepare('SELECT id, issue FROM feedback WHERE issue IN (' + codes.map(() => '?').join(',') + ')').bind(...codes).all();
    for (const r of results) held.get(r.issue).add(r.id);
  }
  const next = list.map(({ id, patch: p }) => {
    const r = cur.get(id), n = { ...r, ...p };
    if (!('status' in p) && p.issue && p.issue !== r.issue && OPEN.includes(r.status)) n.status = [...held.get(p.issue)].some((o) => o !== id) ? 'duplicate' : 'triaged';
    if (n.status === 'duplicate' && !n.issue) throw new HttpError(400, 'needs_issue', { id });
    n.triaged_at = n.status === 'new' ? null : r.triaged_at ?? now;
    n.resolved_at = !RESOLVED.has(n.status) ? null : n.status === r.status ? r.resolved_at ?? now : now;
    if (r.issue && held.has(r.issue)) held.get(r.issue).delete(id);
    if (n.issue && held.has(n.issue)) held.get(n.issue).add(id);
    return n;
  });
  await env.DB.batch(next.map((n) => env.DB.prepare('UPDATE feedback SET status = ?, issue = ?, fixed_in = ?, note = ?, triaged_at = ?, resolved_at = ? WHERE id = ?')
    .bind(n.status, n.issue, n.fixed_in, n.note, n.triaged_at, n.resolved_at, n.id)));
  const { results } = await env.DB.prepare('SELECT ' + COLS + ' FROM feedback f LEFT JOIN accounts a ON a.id = f.account_id WHERE f.id IN (' + marks + ') ORDER BY f.id').bind(...ids).all();
  return results.map(view);
}

/**
 * GET /api/admin/feedback?days=30[&id=123][&status=new|open|all|<status>][&kind=bug][&issue=AGA-1][&limit=100][&group=issue]:
 * feedback newest first with the sender's name and code and its triage fields (open: new, triaged or duplicate). With
 * group=issue, the items that hold an issue counted per issue instead: { issue, n, players, open, fixed, first, last, ids }.
 */
export async function adminFeedback(request, env) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(365, Number(q.get('days')) || 30));
  const limit = Math.max(1, Math.min(500, Number(q.get('limit')) || 100));
  const kind = q.get('kind'), status = q.get('status') || 'all', issue = q.get('issue')?.trim().toUpperCase();
  if (kind && !FEEDBACK.kinds.includes(kind)) throw bad('kind');
  if (status !== 'all' && status !== 'open' && !STATUS.includes(status)) throw bad('status');
  if (issue && !ISSUE.test(issue)) throw bad('issue');
  const statuses = status === 'all' ? [] : status === 'open' ? OPEN : [status];
  const where = ['f.at >= ?'], args = [Date.now() - days * 864e5];
  const and = (sql, ...v) => {
    where.push(sql);
    args.push(...v);
  };
  if (q.has('id')) {
    const id = q.get('id');
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) throw bad('id');
    and('f.id = ?', Number(id));
  }
  if (kind) and('f.kind = ?', kind);
  if (statuses.length) and('f.status IN (' + statuses.map(() => '?').join(',') + ')', ...statuses);
  if (issue) and('f.issue = ?', issue);
  if (q.get('group') === 'issue') {
    const { results } = await env.DB.prepare(
      "SELECT f.issue, COUNT(*) AS n, COUNT(DISTINCT f.account_id) AS players, SUM(f.status IN ('new', 'triaged', 'duplicate')) AS open, SUM(f.status = 'fixed') AS fixed, MIN(f.at) AS first, MAX(f.at) AS last, GROUP_CONCAT(f.id) AS ids FROM feedback f WHERE f.issue IS NOT NULL AND "
      + where.join(' AND ') + ' GROUP BY f.issue ORDER BY players DESC, n DESC, last DESC LIMIT ?',
    ).bind(...args, limit).all();
    return json({ days, status, groups: results.map((g) => ({ ...g, ids: g.ids.split(',').map(Number).sort((a, b) => a - b) })) });
  }
  const { results } = await env.DB.prepare('SELECT ' + COLS + ' FROM feedback f LEFT JOIN accounts a ON a.id = f.account_id WHERE ' + where.join(' AND ') + ' ORDER BY f.at DESC LIMIT ?').bind(...args, limit).all();
  return json({ days, status, items: results.map(view) });
}

/** What a batch of patches set, for the logs channel: the statuses and issue codes (never the notes). */
const marked = (patches) => {
  const of = (k) => [...new Set(patches.map((p) => p?.[k]).filter(Boolean))].slice(0, 6).join('/');
  return { status: of('status'), issue: of('issue') };
};

/** POST /api/admin/feedback/:id { status?, issue?, fixed_in?, note? }: { item }. */
export async function adminMark(request, env, id) {
  const actor = await requireAdmin(request, env);
  const patch = cleanPatch(await readJson(request));
  const [item] = await apply(env, [{ id, patch }]);
  await adminAlert(env, actor, 'Feedback marked', { items: 1, id, ...marked([patch]) });
  return json({ item });
}

/**
 * POST /api/admin/feedback, in one batch: { items: [{ id, status?, issue?, fixed_in?, note? }] } (up to ADMIN.bulk,
 * all or none), or { issue, set: { status?, fixed_in?, note? } } for every open item on that issue (an issue's fix
 * marks its duplicates too). { updated, items }.
 */
export async function adminMarkMany(request, env) {
  const actor = await requireAdmin(request, env);
  const body = await readJson(request);
  let list;
  if (Array.isArray(body?.items)) {
    if (!body.items.length || body.items.length > ADMIN.bulk) throw bad('items');
    list = body.items.map((it) => {
      const { id, ...rest } = it && typeof it === 'object' ? it : {};
      return { id, patch: cleanPatch(rest) };
    });
  } else if (typeof body?.issue === 'string') {
    const issue = body.issue.trim().toUpperCase();
    if (!ISSUE.test(issue)) throw bad('issue');
    const patch = cleanPatch(body.set, new Set(['status', 'fixed_in', 'note']));
    const { results } = await env.DB.prepare("SELECT id FROM feedback WHERE issue = ? AND status IN ('new', 'triaged', 'duplicate') ORDER BY id LIMIT ?").bind(issue, ADMIN.bulk).all();
    list = results.map((r) => ({ id: r.id, patch }));
  } else throw bad('body');
  const items = list.length ? await apply(env, list) : [];
  if (items.length) await adminAlert(env, actor, 'Feedback marked', { items: items.length, ...marked(list.map((x) => x.patch)) });
  return json({ updated: items.length, items });
}

/** Routes with an id in the path: POST /api/admin/feedback/:id. */
export function feedbackRoute(method, path) {
  const m = /^\/api\/admin\/feedback\/(\d{1,12})$/.exec(path);
  return m && method === 'POST' ? (request, env) => adminMark(request, env, Number(m[1])) : null;
}

/**
 * POST /api/feedback/fixed: the signed-in player's items marked fixed within the last 30 days that they haven't been
 * told about, each marked told as it is returned, so a player hears of each fix once. { items: [{ id, kind, text }] }
 * with text cut to FEEDBACK.snip characters. Off (always empty, nothing marked) unless FEEDBACK_NOTIFY is 1.
 */
export async function claimFixed(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  if (String(env.FEEDBACK_NOTIFY ?? '') !== '1') return json({ items: [] });
  const { results } = await env.DB.prepare("UPDATE feedback SET notified_at = ? WHERE account_id = ? AND status = 'fixed' AND notified_at IS NULL AND resolved_at > ? RETURNING id, kind, text")
    .bind(now, accountId, now - NOTICE_MS).all();
  const cut = (t) => (t.length > FEEDBACK.snip ? t.slice(0, FEEDBACK.snip).trimEnd() + '…' : t);
  return json({ items: results.sort((a, b) => a.id - b.id).map((r) => ({ id: r.id, kind: r.kind, text: cut(r.text.replace(/\s+/g, ' ').trim()) })) });
}
