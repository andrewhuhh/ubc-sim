// Moderation alerts to the staff Discord channel (the Worker's DISCORD_WEBHOOK_URL secret): new chat reports, batched
// per reported player (ALERTS.reportMs in server/modconfig.js), autoban bans and reviews (server/autoban.js), staff
// bans and timeouts, and action-cap hits (server/staff.js). Each names the player by name and friend code with a short
// reason; never an IP, an email or a slur (names and text go through maskProfanity, and a name the filter would hide
// shows only its first letter). Sending never throws and never holds up a request: inside a Worker request the call
// goes to ctx.waitUntil (env.defer, set by handleApi), elsewhere (Durable Objects, which wait on the offence write
// themselves, and the cron) the returned promise is awaited by the caller.
import { maskProfanity } from '../src/net/chatfilter.js';
import { hiddenName } from '../src/net/namefilter.js';
import { ALERTS } from './modconfig.js';
import { REPORT } from '../src/net/protocol.js';
import { generatedName } from '../src/net/autoname.js';

const clip = (s) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > ALERTS.textMax ? t.slice(0, ALERTS.textMax - 1) + '…' : t;
};
/** Text safe for the channel: slurs and swears masked, Discord markdown and mentions defused, cut short. */
export const safe = (s) => clip(maskProfanity(String(s ?? ''))).replace(/([\\*_~`|>#[\]()])/g, '\\$1').replace(/@/g, '@\u200b');
/** "Name (CODE)", with a name the filter hides cut to its first letter. */
export const who = (a) => {
  const name = String(a?.name || generatedName(a?.id || a?.code));
  return (hiddenName(name) ? [...name][0] + '***' : safe(name)) + ' (' + (a?.code || '?') + ')';
};
const span = (ms) => (ms == null ? 'permanent' : ms % 86400e3 === 0 ? ms / 86400e3 + ' d' : ms % 3600e3 === 0 ? ms / 3600e3 + ' h' : Math.round(ms / 60e3) + ' min');

/** The webhook body for one alert: plain content, no pings. */
export const payload = (content) => ({ username: 'UBC Sim Mod', content: content.slice(0, 1900), allowed_mentions: { parse: [] } });

async function post(env, content) {
  const url = env.DISCORD_WEBHOOK_URL;
  if (!url) return false;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(content)), signal: AbortSignal.timeout(ALERTS.sendMs) });
    if (!res.ok) console.error('mod alert', res.status);
    return res.ok;
  } catch (err) {
    console.error('mod alert', String(err));
    return false;
  }
}

/** Sends one alert. Resolves false (never rejects) when it didn't go; inside a request it resolves at once. */
export function send(env, content) {
  const p = post(env, content).catch(() => false);
  if (env.defer) {
    env.defer(p);
    return Promise.resolve(true);
  }
  return p;
}

/** True when nothing went out under `key` within `ms` (and claims it), else counts one more held back. */
async function claim(env, key, ms, now) {
  const got = await env.DB.prepare('INSERT INTO mod_alerts (key, sent_at, held) VALUES (?, ?, 0) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at, held = 0 WHERE excluded.sent_at - mod_alerts.sent_at >= ? RETURNING key')
    .bind(key, now, ms).first();
  if (got) return true;
  await env.DB.prepare('UPDATE mod_alerts SET held = held + 1 WHERE key = ?').bind(key).run();
  return false;
}

/** "Harassment/bullying ×2, Spam": the reasons given, most given first. */
function reasonCounts(reasons) {
  const n = new Map();
  for (const r of reasons) if (Object.hasOwn(REPORT.reasons, r ?? '')) n.set(r, (n.get(r) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([r, c]) => safe(REPORT.reasons[r]) + (c > 1 ? ' ×' + c : '')).join(', ');
}

async function reportText(env, accountId, now) {
  const { results } = await env.DB.prepare("SELECT account_id, detail FROM anomalies WHERE kind = 'chat_report' AND closed_at IS NULL AND json_extract(detail, '$.about') = ? AND at > ? ORDER BY id DESC LIMIT 50")
    .bind(accountId, now - 86400e3).all();
  if (!results.length) return null;
  const all = results.map((r) => { try { return JSON.parse(r.detail) || {}; } catch { return {}; } });
  const d = all[0];
  const by = new Set(results.map((r) => r.account_id)).size;
  const reasons = reasonCounts(all.map((x) => x.reason));
  const note = all.find((x) => x.note)?.note;
  const line = Array.isArray(d.lines) && d.lines.length ? ' · "' + safe(d.lines[d.lines.length - 1]) + '"' : '';
  return '**Report** ' + who(d) + ' · ' + results.length + (results.length === 1 ? ' report' : ' reports') + ', ' + by + (by === 1 ? ' reporter' : ' reporters') + ' (24 h)' +
    (reasons ? ' · ' + reasons : '') + (note ? ' · note: "' + safe(note) + '"' : '') + line;
}

/** A new chat report about `accountId`: sent now, or summed into the next one when one went out within ALERTS.reportMs. */
export async function reportAlert(env, accountId, now = Date.now()) {
  try {
    if (!env.DISCORD_WEBHOOK_URL || !(await claim(env, 'report:' + accountId, ALERTS.reportMs, now))) return false;
    const text = await reportText(env, accountId, now);
    return text ? send(env, text) : false;
  } catch (err) {
    console.error('report alert', String(err));
    return false;
  }
}

/** Cron: one message for each player whose reports were held back and whose batch window has passed. */
export async function flushAlerts(env, now = Date.now()) {
  if (!env.DISCORD_WEBHOOK_URL) return 0;
  const { results } = await env.DB.prepare("SELECT key FROM mod_alerts WHERE key LIKE 'report:%' AND held > 0 AND sent_at <= ? LIMIT 20").bind(now - ALERTS.reportMs).all();
  for (const { key } of results) {
    await env.DB.prepare('UPDATE mod_alerts SET sent_at = ?, held = 0 WHERE key = ?').bind(now, key).run();
    const text = await reportText(env, key.slice(7), now);
    if (text) await send(env, text);
  }
  return results.length;
}

/** An autoban step: action 'ban' or 'review' (a repeat ban waiting to be confirmed as permanent). */
export function autobanAlert(env, acct, { action, ms, score }) {
  const text = action === 'review'
    ? '**Autoban review** ' + who(acct) + ' · repeat ban, ' + span(ms) + ' · confirm or reverse in the Mod app'
    : '**Autoban** ' + who(acct) + ' · ' + span(ms) + ' ban · score ' + score;
  return send(env, text);
}

/** A staff ban or timeout: who, by whom, for how long and the reason. */
export function staffAlert(env, acct, actor, { action, ms, reason }) {
  return send(env, '**' + (action === 'timeout' ? 'Timeout' : 'Ban') + '** ' + who(acct) + ' · ' + span(ms) + ' · by ' + actor.label + (reason ? ' · ' + safe(reason) : ''));
}

/** A role's hourly action cap was hit; once per actor per ALERTS.capMs. */
export async function capAlert(env, actor, n, now = Date.now()) {
  try {
    if (!env.DISCORD_WEBHOOK_URL || !(await claim(env, 'cap:' + actor.id, ALERTS.capMs, now))) return false;
    return send(env, '**Action cap** ' + actor.label + ' hit ' + n + ' actions in an hour; further actions refused');
  } catch (err) {
    console.error('cap alert', String(err));
    return false;
  }
}
