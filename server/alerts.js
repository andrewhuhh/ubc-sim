// Lines for the Discord logs channel (the LOGS_WEBHOOK_URL secret, server/discord.js): new chat reports, batched
// per reported player (ALERTS.reportMs in server/modconfig.js), autoban mutes, bans and reviews (server/autoban.js),
// staff bans and timeouts, action-cap hits and every other staff action written to staff_actions (server/staff.js
// audit), admin routes that change state (events, posters, feedback triage, the newsletter) and anomalies worth a
// look (ALERTS.flags, from server/save.js logAnomaly). Each names the player by name and friend code with a short
// reason; never an IP, an email, a session or a slur (names and text go through maskProfanity, and a name the filter
// would hide shows only its first letter). Sending never throws and never holds up a request: inside a Worker request
// the call goes to ctx.waitUntil (env.defer, set by handleApi), elsewhere (Durable Objects, which wait on the offence
// write themselves, and the cron) the returned promise is awaited by the caller.
// Every line has a class (CLASSES: needs action, staff action, automod, flag) that sets its leading mark and its embed
// colour; anomalies read as sentences (server/flagtext.js) and their repeats are counted, never a needs-action line.
import { maskProfanity } from '../src/net/chatfilter.js';
import { hiddenName } from '../src/net/namefilter.js';
import { ALERTS } from './modconfig.js';
import { REPORT, PRINTQ, MARKET_REV, NEWSPHOTO } from '../src/net/protocol.js';
import { generatedName } from '../src/net/autoname.js';
import { hookFor, postDiscord } from './discord.js';
import { expiredDrops } from './dropflags.js';
import { flagText, flagWhat, OFFENCES, usd } from './flagtext.js';
import { CLASSES } from './linestyle.js';

const clip = (s, max = ALERTS.textMax) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
};
/** Text safe for the channel: slurs and swears masked, Discord markdown and mentions defused, cut short. */
export const safe = (s, max) => clip(maskProfanity(String(s ?? '')), max).replace(/([\\*_~`|>#[\]()])/g, '\\$1').replace(/@/g, '@\u200b').replace(/:\/\//g, ':\u200b//');
/** A name the channel may show: first letter and asterisks for a slur or hate refusal, else the usual safe text. The full text stays in the staff-only API. */
const shownName = (name, rule) => (rule === 'slur' || rule === 'hate' ? [...String(name)][0] + '***' : safe(name, ALERTS.detailMax));
/** "Name (CODE)", with a name the filter hides cut to its first letter. */
export const who = (a) => {
  const name = String(a?.name || generatedName(a?.id || a?.code));
  return (hiddenName(name) ? [...name][0] + '***' : safe(name)) + ' (' + (a?.code || '?') + ')';
};
const span = (ms) => (ms == null ? 'permanent' : ms % 86400e3 === 0 ? ms / 86400e3 + ' d' : ms % 3600e3 === 0 ? ms / 3600e3 + ' h' : Math.round(ms / 60e3) + ' min');

export { CLASSES };

/**
 * The webhook body for one alert, no pings: the content is the class's mark and the headline (what and who), short so a
 * phone notification reads it whole; the embed in the class's colour carries the rest of the line (`parts`, joined
 * with " · ", a zero-width space when there are none, so the colour bar still shows) and any `extra` embed fields (a
 * link title and url, an image).
 */
export function payload(cls, head, parts = [], extra = {}) {
  const c = CLASSES[cls] || CLASSES.flag;
  const description = parts.filter(Boolean).join(' · ').slice(0, 1500);
  const embed = { color: c.color, ...extra, ...(description ? { description } : extra.title ? {} : { description: '\u200b' }) };
  return { username: 'UBC Sim Mod', content: (c.mark + ' ' + head).slice(0, 300), embeds: [embed], allowed_mentions: { parse: [] } };
}

/** Sends one alert to the logs channel, or a needs-action one to #ops (server/discord.js, falling back to the logs channel). Resolves false (never rejects) when it didn't go; inside a request it resolves at once. */
export function send(env, cls, head, parts, kind = 'mod', extra) {
  const p = postDiscord(env, cls === 'needs' ? 'ops' : kind, payload(cls, head, parts, extra), { ms: ALERTS.sendMs, label: 'mod alert' }).then((r) => r.ok, () => false);
  if (env.defer) {
    env.defer(p);
    return Promise.resolve(true);
  }
  return p;
}

/** True when nothing went out under `key` within `ms` (and claims it), else counts one more held back. */
async function claim(env, key, ms, now) {
  const held = await env.DB.prepare('INSERT INTO mod_alerts (key, sent_at, held) VALUES (?, ?, 0) ON CONFLICT(key) DO UPDATE SET ' +
    'sent_at = CASE WHEN sent_at <= ? THEN excluded.sent_at ELSE sent_at END, held = CASE WHEN sent_at <= ? THEN 0 ELSE held + 1 END RETURNING held')
    .bind(key, now, now - ms, now - ms).first('held');
  return held === 0;
}

const modLink = (title, tab, focus) => ({ title, url: ALERTS.origin + '/?mod=' + tab + (focus ? '&focus=' + encodeURIComponent(focus) : '') });
const reportsLink = (code) => modLink('Open Reports', 'reports', code);
const saleLink = (id) => modLink('Inspect sale · ' + id, 'market', id);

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
  return { code: d.code, head: '**Report** ' + who(d), parts: [results.length + (results.length === 1 ? ' report' : ' reports') + ', ' + by + (by === 1 ? ' reporter' : ' reporters') + ' (24 h)', reasons, note ? 'note: "' + safe(note) + '"' : '', 'Review lines in Reports'] };
}

/** A new chat report about `accountId`: sent now, or summed into the next one when one went out within ALERTS.reportMs. */
export async function reportAlert(env, accountId, now = Date.now()) {
  try {
    if (!hookFor(env, 'ops') || !(await claim(env, 'report:' + accountId, ALERTS.reportMs, now))) return false;
    const text = await reportText(env, accountId, now);
    return text ? send(env, 'needs', text.head, text.parts, 'mod', reportsLink(text.code)) : false;
  } catch (err) {
    console.error('report alert', String(err));
    return false;
  }
}

/**
 * Cron: one message for each player whose reports were held back and whose batch window has passed, and one repeat
 * line for each flag whose window closed with repeats counted (flushFlags).
 */
export async function flushAlerts(env, now = Date.now()) {
  if (!hookFor(env, 'ops')) return 0;
  const flags = await flushFlags(env, now);
  const { results } = await env.DB.prepare("SELECT key FROM mod_alerts WHERE key LIKE 'report:%' AND held > 0 AND sent_at <= ? LIMIT 20").bind(now - ALERTS.reportMs).all();
  for (const { key } of results) {
    await env.DB.prepare('UPDATE mod_alerts SET sent_at = ?, held = 0 WHERE key = ?').bind(now, key).run();
    const text = await reportText(env, key.slice(7), now);
    if (text) await send(env, 'needs', text.head, text.parts, 'mod', reportsLink(text.code));
  }
  return results.length + flags;
}

/** An autoban step: action 'mute', 'ban' or 'review' (a repeat ban waiting to be confirmed as permanent). */
export function autobanAlert(env, acct, { id, action, ms, score }) {
  const link = modLink(id ? 'Review case #' + id : 'Open Auto', 'auto', id);
  if (action === 'review') return send(env, 'needs', '**Autoban review** ' + who(acct), ['repeat ban, ' + span(ms), id ? 'Mods can reverse · admins can confirm a permanent ban' : 'confirm or reverse in the Mod app'], 'automod', link);
  return send(env, 'automod', '**' + (action === 'mute' ? 'Automute' : 'Autoban') + '** ' + who(acct), [span(ms) + (action === 'mute' ? ' mute' : ' ban'), 'score ' + score], 'automod', link);
}

/** A staff ban or timeout: who, by whom, for how long and the reason. */
export function staffAlert(env, acct, actor, { action, ms, reason }) {
  return send(env, 'staff', '**' + (action === 'timeout' ? 'Timeout' : 'Ban') + '** ' + who(acct), [span(ms), reason ? safe(reason) : '', 'by ' + safe(actor.label)], 'mod', modLink('View staff log', 'log'));
}

/** A role's hourly action cap was hit; once per actor per ALERTS.capMs. */
export async function capAlert(env, actor, n, now = Date.now()) {
  try {
    if (!hookFor(env, 'ops') || !(await claim(env, 'cap:' + actor.id, ALERTS.capMs, now))) return false;
    return send(env, 'needs', '**Action cap** ' + safe(actor.label), [n + ' actions in an hour', 'Further counted actions blocked'], 'mod', modLink('Check staff log', 'log'));
  } catch (err) {
    console.error('cap alert', String(err));
    return false;
  }
}

const SECRET = /^(ip|ip_hash|token|session|cookie|key|email)$/i;
/** A detail object as "k v, k v": no addresses, tokens or internal ids, text made safe and cut to ALERTS.detailMax. */
export function detailText(detail) {
  const flat = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v, (k, x) => (SECRET.test(k) ? undefined : x)) : String(v));
  const pairs = Array.isArray(detail) ? detail.map(flat) : detail && typeof detail === 'object'
    ? Object.entries(detail).filter(([k, v]) => !SECRET.test(k) && k !== 'v' && v != null && v !== '').map(([k, v]) => k + ' ' + flat(v)) : [flat(detail)];
  return safe(pairs.filter(Boolean).join(', '), ALERTS.detailMax);
}

const account = (env, id) => (id && id !== 'key' ? env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(id).first() : null);
/** Staff actions that already have their own alert (staffAlert, capAlert). */
const TOLD = new Set(['ban', 'timeout', 'cap']);
const ACTION = { photo_pick: 'Newsletter photo picked', photo_unpick: 'Newsletter photo unpicked', photo_reject: 'Newsletter photo rejected', print_approve: 'Print approved', print_reject: 'Print rejected', print_revoke: 'Print approval revoked', market_reverse: 'Market sale reversed', mute: 'Mute', unmute: 'Unmute', unban: 'Unban', kick: 'Kick', role: 'Role', contributor: 'Contributor', sky: 'Sky', locate: 'Locate', resolve: 'Reports resolved', dismiss: 'Reports dismissed', reverse: 'Autoban reversed', confirm: 'Autoban confirmed' };
const stamp = (ms) => '<t:' + Math.floor(ms / 1000) + ':t>';
function auditDetail(action, d) {
  if (action === 'mute') return [span(d.ms ?? null), d.reason ? safe(d.reason) : ''];
  if (action === 'role') return [safe(d.from ?? 'player') + ' → ' + safe(d.to ?? 'player')];
  if (action === 'contributor') return [d.on ? 'Access granted' : 'Access removed'];
  if (action === 'resolve' || action === 'dismiss') return [d.reports + (d.reports === 1 ? ' report' : ' reports')];
  if (action === 'sky') return [safe(d.id), d.off ? 'ended' : (d.windows || []).map((w) => Math.round((w.end - w.start) / 60e3) + ' min from ' + stamp(w.start)).join(', ')];
  if (action === 'reverse') return [d.step ? safe(d.step) : ''];
  if (action === 'confirm') return ['permanent'];
  if (action === 'market_reverse') return reversed(d);
  if (action.startsWith('photo_')) return [d.why ? safe(NEWSPHOTO.reasons[d.why] || d.why) : '', d.note ? '"' + safe(d.note) + '"' : '', d.asked ? 'the player withdrew it' : ''];
  if (action.startsWith('print_')) return [d.c ? usd(d.c) : '', d.why ? safe(PRINTQ.reasons[d.why] || d.why) : '', d.sold ? d.sold + ' sold' : '', d.refunded ? d.refunded + ' refunded' : ''];
  const text = detailText(d);
  return [text];
}


const RULE = { refund: 'buyer refunded in full', recovered: 'buyer refunded what was recovered', burn: 'money burned (alt)' };
const MOVED = { back: 'item back to seller', waiting: 'item waiting for seller', destroyed: 'item destroyed', removed: 'print taken down', kept: 'item kept' };
/** A market reversal (server/marketreverse.js): the buyer, the item and price, the reason, the rule and what moved. */
function reversed(d) {
  return ['Buyer: ' + who(d.buyer || {}), safe(d.item), usd(d.c || 0), safe(MARKET_REV.reasons[d.why] || MARKET_REV.auto[d.why] || d.why) + (d.mode === 'premium' ? ', premium only' : ''),
    safe(RULE[d.rule] || d.rule), safe(MOVED[d.moved] || d.moved) +
    '\n**Refund ' + usd(d.refund || 0) + '** · recovered ' + usd(d.clawed || 0) + (d.short ? ' · **short ' + usd(d.short) + '**' : '')];
}

export function saleAlert(env, r, seller, buyer, item, why) {
  const signal = why === 'same IP' ? 'Shared network alone does not establish abuse' : safe(why);
  return send(env, 'flag', '**Market sale · ' + usd(r.c) + '** ' + safe(item),
    [who(seller) + ' → ' + who(buyer) + '\nFloor ' + usd(r.ref), signal], 'market', saleLink(r.id));
}

/**
 * A print listing waiting for review (server/market.js): the seller, the price, the art, and a link to its review page
 * (mod/print.html, served at /mod/print/<listing id>), where signed-in staff approve or reject it. Never rejects.
 */
export async function printAlert(env, r, origin) {
  try {
    if (!hookFor(env, 'ops')) return false;
    return await send(env, 'needs', '**Print for review** ' + who((await account(env, r.seller_id)) || { id: r.seller_id }), [usd(r.c)], 'market',
      { title: 'Review print', url: origin + '/mod/print/' + r.id, image: { url: origin + '/api/posters/' + r.item_id } });
  } catch (err) {
    console.error('print alert', String(err));
    return false;
  }
}

const PHOTO = { new: 'Photo for the newsletter', unpick: 'Unpick asked', report: 'Newsletter photo reported' };
/**
 * A newsletter photo needing staff (server/newsphotos.js), to #ops: 'new' (the image, the caption and the gallery
 * link), 'unpick' (its player withdrew it after a pick) or 'report' (a player reported the published photo, `reason`).
 * Each links /mod/photos/<id>. Never rejects.
 */
export async function photoAlert(env, what, acct, { id, caption, reason }, origin) {
  try {
    if (!hookFor(env, 'ops')) return false;
    const parts = what === 'new' ? [caption ? '"' + safe(caption) + '"' : 'no caption']
      : what === 'unpick' ? ['Player withdrew a pick', 'Admin: unpick in gallery'] : [safe(REPORT.reasons[reason] || reason), 'Review published photo'];
    return await send(env, 'needs', '**' + PHOTO[what] + '** ' + who(acct || {}), parts, 'ops',
      { title: 'Open in the gallery', url: origin + '/mod/photos/' + id, ...(what === 'new' ? { image: { url: origin + '/api/photos/' + id } } : {}) });
  } catch (err) {
    console.error('photo alert', String(err));
    return false;
  }
}

/** The print queue's oldest listing has waited past PRINTQ.waiting: once, then at most once per PRINTQ.alertMs. Never rejects. */
export async function printQueueAlert(env, n, oldest, now = Date.now()) {
  try {
    if (!hookFor(env, 'ops') || !(await claim(env, 'printq', PRINTQ.alertMs, now))) return false;
    return await send(env, 'needs', '**Print queue waiting** ' + n + (n === 1 ? ' listing' : ' listings'), ['Oldest waiting ' + Math.floor((now - oldest) / 3600e3) + ' h'], 'market', modLink('Review pending prints', 'prints'));
  } catch (err) {
    console.error('print queue alert', String(err));
    return false;
  }
}

/** A buyer reported a print they bought: the seller and the reason. Never rejects. */
export async function printReportAlert(env, sellerId, reason, id) {
  try {
    if (!hookFor(env, 'ops')) return false;
    return await send(env, 'needs', '**Print reported** ' + who((await account(env, sellerId)) || { id: sellerId }), [safe(REPORT.reasons[reason] || reason), 'Mods: review before revoking approval'], 'report', modLink('Inspect listing · ' + id, 'prints', id));
  } catch (err) {
    console.error('print report alert', String(err));
    return false;
  }
}

function auditLink(action, d) {
  if (action === 'resolve' || action === 'dismiss') return reportsLink();
  if (action === 'reverse' || action === 'confirm') return modLink('View case #' + d.id, 'auto', d.id);
  if (action === 'market_reverse') return saleLink(d.id);
  if (d.listing) return { title: 'View print', url: ALERTS.origin + '/mod/print/' + d.listing };
  if (d.photo) return { title: 'View photo', url: ALERTS.origin + '/mod/photos/' + d.photo };
  if (['mute', 'unmute', 'unban', 'role', 'contributor', 'locate', 'sky', 'print_revoke'].includes(action)) return modLink('View staff log', 'log');
}

/**
 * One line for a staff action written to staff_actions (server/staff.js audit): what, on whom (name and friend code),
 * the detail and by whom. Bans, timeouts and cap hits have their own alerts and are skipped. Never rejects.
 */
export async function auditAlert(env, actor, action, targetId, detail = {}) {
  try {
    if (TOLD.has(action) || !hookFor(env, 'mod')) return false;
    const acct = await account(env, targetId);
    return await send(env, 'staff', '**' + (ACTION[action] || safe(action)) + '**' + (acct ? ' ' + who(acct) : ''), [...auditDetail(action, detail || {}), 'by ' + safe(actor?.label || 'staff')], 'mod', auditLink(action, detail || {}));
  } catch (err) {
    console.error('audit alert', String(err));
    return false;
  }
}

/**
 * One line for an admin route that changes state outside staff_actions (events, posters, feedback triage, the
 * newsletter): what was done, its detail, and the admin (the ADMIN_KEY or an admin's name and friend code). Never rejects.
 */
export async function adminAlert(env, actorId, what, detail = {}) {
  try {
    if (!hookFor(env, 'admin')) return false;
    const by = actorId === 'key' ? 'admin key' : who((await account(env, actorId)) || { id: actorId });
    let parts;
    if (what === 'Feedback marked') parts = [detail.id ? 'Feedback #' + safe(detail.id) : detail.items + ' items', safe(detail.status), safe(detail.issue)];
    else if (detail.poster) parts = ['Poster ' + safe(detail.poster), detail.refunded ? detail.refunded + ' refunded' : ''];
    else if (detail.week) parts = ['Week of ' + safe(detail.week)];
    else if (detail.start) parts = [detailText({ event: detail.event, kind: detail.kind, name: detail.name }) + ', <t:' + Date.parse(detail.start) / 1000 + ':f>', detail.mins + ' min'];
    else parts = [detailText(detail)];
    return await send(env, 'staff', '**' + safe(what) + '**', [...parts, 'by ' + by], 'admin');
  } catch (err) {
    console.error('admin alert', String(err));
    return false;
  }
}

/** One logs-channel line for a slur from a staff account (replaced as for a player, no offence scored): who, where and the masked text. Never rejects. */
export function staffChatAlert(env, c, text, where) {
  try {
    if (!hookFor(env, 'mod')) return Promise.resolve(false);
    return send(env, 'automod', '**Staff slur replaced** ' + who(c), [safe(c.role, 10), safe(where), safe(text, 200)]);
  } catch (err) {
    console.error('staff chat alert', String(err));
    return Promise.resolve(false);
  }
}

/** The headline and parts of a flag line: the sentence from server/flagtext.js, or the detail as text for a shape it doesn't know. */
function flagLine(kind, detail) {
  const f = flagText(kind, detail);
  if (f) return { what: safe(f.what), sig: f.sig, parts: [...f.parts.map((x) => safe(x, ALERTS.detailMax)), ...(f.names || []).map(([label, text, rule]) => label + ' "' + shownName(text, rule) + '"')] };
  const text = detailText(detail);
  return { what: safe(kind), sig: '', parts: [text] };
}
const flagClass = (kind) => (OFFENCES.has(kind) ? 'automod' : 'flag');
const flagKey = (kind, accountId, sig) => ('flag:' + kind + ':' + accountId + ':' + sig).slice(0, 200);

/**
 * An anomaly worth a human look (server/save.js logAnomaly, kinds in ALERTS.flags), as a sentence (server/flagtext.js).
 * The first of a kind, account and err (the flag's sig) goes out at once; repeats within ALERTS.flagMs are counted and
 * the minute cron (flushAlerts) sends the total including the first when the window closes. First hits inside the global
 * ALERTS.flagGapMs join the next burst summary without starting a repeat window. Inside a request it never holds up
 * the answer. Never rejects.
 */
export function flagAlert(env, accountId, kind, detail, now = Date.now()) {
  const p = (async () => {
    if (!ALERTS.flags.includes(kind) || !accountId || !hookFor(env, 'automod')) return false;
    const line = flagLine(kind, detail);
    const key = flagKey(kind, accountId, line.sig);
    const was = await env.DB.prepare('SELECT held FROM mod_alerts WHERE key = ? AND held > 0 AND sent_at <= ?').bind(key, now - ALERTS.flagMs).first();
    if (was) await flushFlag(env, key, was.held);
    if (!(await claim(env, key, ALERTS.flagMs, now))) return false;
    if (!(await claim(env, 'flag', ALERTS.flagGapMs, now))) {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO mod_alerts (key, sent_at, held) SELECT 'gap:' || key, sent_at, held + 1 FROM mod_alerts WHERE key = ? ON CONFLICT(key) DO UPDATE SET held = mod_alerts.held + excluded.held").bind(key),
        env.DB.prepare('DELETE FROM mod_alerts WHERE key = ?').bind(key),
      ]);
      return false;
    }
    const acct = (await account(env, accountId)) || { id: accountId };
    return postDiscord(env, 'automod', payload(flagClass(kind), '**Flag · ' + line.what + '** ' + who(acct), line.parts), { ms: ALERTS.sendMs, label: 'flag alert' }).then((r) => r.ok);
  })().catch((err) => (console.error('flag alert', String(err)), false));
  if (env.defer) {
    env.defer(p);
    return Promise.resolve(true);
  }
  return p;
}

/** The total for a flag key whose window closed with `held` repeats counted after its first line. */
async function flushFlag(env, key, held) {
  const res = await env.DB.prepare('UPDATE mod_alerts SET held = 0 WHERE key = ? AND held = ?').bind(key, held).run();
  if (!res.meta.changes) return false;
  const [, kind, accountId, ...rest] = key.split(':');
  const acct = (await account(env, accountId)) || { id: accountId };
  return send(env, flagClass(kind), '**Flag · ' + safe(flagWhat(kind, rest.join(':'))) + '** ' + who(acct), [(held + 1) + ' total in ' + Math.round(ALERTS.flagMs / 60e3) + ' min (including the first)'], 'automod');
}

/** Drain at most eight gap collisions per minute, grouped into one card per severity. */
async function flushGap(env, now) {
  const { results } = await env.DB.prepare("DELETE FROM mod_alerts WHERE key IN (SELECT key FROM mod_alerts WHERE key LIKE 'gap:flag:%' AND sent_at <= ? ORDER BY sent_at LIMIT 8) RETURNING key, held").bind(now - ALERTS.flagGapMs).all();
  const groups = { automod: [], flag: [] };
  for (const { key, held } of results) {
    const [, , kind, accountId, ...sig] = key.split(':');
    const acct = await account(env, accountId);
    groups[flagClass(kind)].push('**×' + held + '** ' + safe(flagWhat(kind, sig.join(':')), 48) + ' · ' + who(acct || { id: accountId }));
  }
  for (const [cls, lines] of Object.entries(groups)) {
    if (lines.length) await send(env, cls, '**Flags held during a burst**', [lines.join('\n')], 'automod');
  }
  return results.length;
}

/** Cron: summaries for gap collisions and the repeat line for each flag whose window has closed. */
async function flushFlags(env, now) {
  const gaps = await flushGap(env, now);
  const { results } = await env.DB.prepare("SELECT key, held FROM mod_alerts WHERE key LIKE 'flag:%' AND held > 0 AND sent_at <= ? LIMIT 20").bind(now - ALERTS.flagMs).all();
  for (const { key, held } of results) await flushFlag(env, key, held);
  const drops = hookFor(env, 'automod') ? await expiredDrops(env, now) : [];
  for (const row of drops) await flagAlert(env, row.account_id, 'econ', JSON.parse(row.detail), now);
  return results.length + gaps + drops.length;
}
