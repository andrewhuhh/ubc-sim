// Filter evasion: names and chat lines that broke a word filter only through a disguise (look-alikes, leetspeak,
// separators; src/net/textfold.js), and accounts that keep trying refused names. Detection lives here; every offence
// goes through recordOffence, which logs it to anomalies for tools/mod-admin.mjs until the autoban ladder scores it.
import { logAnomaly } from './save.js';
import { safeText } from '../src/net/protocol.js';
import { hasSlur, slurEvasion, harass, harassEvasion, solicit, solicitEvasion } from '../src/net/chatfilter.js';
import { json } from './http.js';
import { requireAdmin } from './staff.js';
import { offend } from './autoban.js';

/** retries: distinct refused names within window that make a 'retries' offence (again at each multiple); chatEvery: least ms between chat offences per connection. */
export const EVASION = { window: 10 * 60 * 1000, retries: 3, chatEvery: 60 * 1000, textMax: 64 };

const clip = (text) => [...safeText(String(text))].slice(0, EVASION.textMax).join('');

/**
 * Records an offence against an account: kind 'name_evasion' or 'chat_evasion', detail
 * { v: 1, why: 'normalised' | 'retries', rule, where: 'name' | 'room' | 'dm' | 'party', text, n?, names? }, then scores it
 * on the autoban ladder (server/autoban.js offend). Never throws.
 */
export function recordOffence(env, accountId, { kind, detail }, now = Date.now()) {
  if (!accountId) return Promise.resolve();
  return logAnomaly(env, accountId, { kind, detail: { v: 1, ...detail } }, now).then(() => offend(env, accountId, kind, { detail }, now));
}

/**
 * A refused name (verdict from nameVerdict): logged as name_rejected, an offence when it was disguised, and a
 * 'retries' offence when the account reaches each EVASION.retries distinct refused names within EVASION.window.
 * `text` is the attempted name as sent (clipped), `assigned` the name the account held at that moment (a generated one included), kept apart.
 */
export async function nameRefused(env, accountId, name, verdict, now = Date.now(), assigned = null) {
  if (!accountId || !verdict) return;
  const text = clip(name), held = assigned ? { assigned: clip(assigned) } : {};
  try {
    await logAnomaly(env, accountId, { kind: 'name_rejected', detail: { rule: verdict.rule, text, ...held } }, now);
    if (verdict.evasion) await recordOffence(env, accountId, { kind: 'name_evasion', detail: { why: 'normalised', rule: verdict.rule, where: 'name', text, ...held } }, now);
    const rows = await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'name_rejected' AND at > ? ORDER BY at").bind(accountId, now - EVASION.window).all();
    const tried = rows.results.map((r) => JSON.parse(r.detail));
    const names = [...new Set(tried.map((d) => d.text))];
    if (names.length < EVASION.retries || names.length % EVASION.retries || tried.filter((d) => d.text === text).length > 1) return;
    const rule = tried.find((d) => d.rule === 'slur' || d.rule === 'hate')?.rule || verdict.rule;
    await recordOffence(env, accountId, { kind: 'name_evasion', detail: { why: 'retries', rule, where: 'name', text, ...held, n: names.length, names } }, now);
  } catch (err) {
    console.error('name offence', err);
  }
}

const EVADES = { slur: (text) => slurEvasion(text), harass: (text, names) => harassEvasion(text, names), solicit: (text) => solicitEvasion(text) };

/**
 * Checks a chat line the filter caught for a disguised slur (or, with rule 'harass', disguised harassment) and records
 * a chat_evasion offence, at most one per EVASION.chatEvery per holder (a connection, or anything that lives as long as
 * the sender), carrying how many evasive lines it covers. Returns the logging promise, or null when there is nothing to record.
 */
export function chatEvaded(env, holder, accountId, where, text, now = Date.now(), rule = 'slur', names = []) {
  if (!accountId || !EVADES[rule](text, names)) return null;
  const e = (holder.evasion ||= { n: 0, at: -Infinity });
  e.n++;
  if (now - e.at < EVASION.chatEvery) return null;
  const n = e.n;
  e.at = now;
  e.n = 0;
  return recordOffence(env, accountId, { kind: 'chat_evasion', detail: { why: 'normalised', rule, where, text: clip(text), n } }, now);
}

/**
 * A chat line the server replaces with a generated one (net/chatfilter.js replaced): records its offence, a slur or a
 * 'harass' one (detail.cat, and the clipped text for review), a 'solicit' one, or the evasion of any. names are the players who can
 * read the line (a harass insult can aim at one). Returns the logging promise, or null for a line that stays.
 */
export function chatOffence(env, holder, accountId, where, text, names = [], now = Date.now()) {
  if (hasSlur(text)) return chatEvaded(env, holder, accountId, where, text, now) ?? offend(env, accountId, 'slur', { detail: { where } }, now);
  const cat = harass(text, names);
  if (cat) return chatEvaded(env, holder, accountId, where, text, now, 'harass', names) ?? offend(env, accountId, 'harass', { detail: { where, cat, text: clip(text) } }, now);
  if (!solicit(text)) return null;
  return chatEvaded(env, holder, accountId, where, text, now, 'solicit') ?? offend(env, accountId, 'solicit', { detail: { where, text: clip(text) } }, now);
}

/** GET /api/admin/offences?days=7: refused names and evasion offences, newest first, with the player's current name and code. A name kind carries the full attempted text (`text`) and the name the account held then (`assigned`). */
export async function adminOffences(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7));
  const { results } = await env.DB.prepare(
    "SELECT n.id, n.kind, n.at, n.detail, n.account_id, a.name, a.code FROM anomalies n JOIN accounts a ON a.id = n.account_id WHERE n.kind IN ('name_rejected', 'name_evasion', 'chat_evasion') AND n.at > ? ORDER BY n.at DESC LIMIT 200",
  ).bind(now - days * 86400000).all();
  return json({
    offences: results.map((r) => {
      let d = {};
      try { d = JSON.parse(r.detail); } catch {}
      return { id: r.id, kind: r.kind, at: r.at, account: r.account_id, name: r.name, code: r.code, ...d };
    }),
  });
}
