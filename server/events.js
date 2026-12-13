// Timed events (src/activities/events/eventdata.js): the schedule, what is live, the rules modules by kind, the
// admin endpoint that moves or cancels an event without a deploy, the minute cron (Discord posts, settling, giving
// awards) and the measurement the digest reads. The server alone decides whether an event is live: catches are
// counted against its clock, and the game only draws what GET /api/events says.
//
// A new event kind is a KINDS entry in eventdata.js plus a rules module here in RULES with:
//   onCatch(env, ev, accountId, lines, now) -> room news events (only kinds that count catches)
//   board(env, ev, accountId) -> the board GET /api/events/board answers
//   awards(env, ev) -> [{ account, award, item }] worked out once it ends
//   summary(env, ev) -> Discord lines on the result
import { EVENTS, EVENT, KINDS, shoutTimes, eventId, endOf, stateOf, titleOf } from '../src/activities/events/eventdata.js';
import { presence } from './social.js';
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { giveAward } from '../src/economy/actions.js';
import { HttpError, json, readJson } from './http.js';
import { findSession } from './session.js';
import { requireAdmin } from './staff.js';
import { stored, economyOf, putEconomy, writeSave } from './save.js';
import { announce } from './news.js';
import * as derby from './derby.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';
import { adminAlert } from './alerts.js';

export const RULES = { derby };

const noTable = (e) => /no such table/i.test(String(e?.message || e));
/** Settling waits this long past the end, so a catch landed in the last moments is on the board first. */
const SETTLE_GRACE = 60e3;
const SEND_MS = 5000, GIVE_BATCH = 25, TRIES = 4;

/** Every event: the data schedule with the admin rows laid over it by id. { id, kind, name, start, mins, off }. */
export async function allEvents(env) {
  const by = new Map(EVENTS.map((e) => [e.id, { ...e, off: false }]));
  try {
    const { results } = await env.DB.prepare('SELECT id, kind, name, start, mins, off FROM events').all();
    for (const r of results) by.set(r.id, { id: r.id, kind: r.kind, name: r.name, start: r.start, mins: r.mins, off: !!r.off, admin: true });
  } catch (e) {
    if (!noTable(e)) throw e;
  }
  return [...by.values()].filter((e) => RULES[e.kind]);
}

/** The measurement phase `t` falls in for an event ('live', 'after', 'base', 'base_after') with its window, or null. */
export function phaseOf(ev, t) {
  const end = endOf(ev), wk = EVENT.baseline;
  for (const [p, a, b] of [['live', ev.start, end], ['after', end, end + EVENT.after], ['base', ev.start - wk, end - wk], ['base_after', end - wk, end + EVENT.after - wk]]) if (t >= a && t < b) return { phase: p, from: a, to: b };
  return null;
}

const markSql = (env, ev, ph, accountId, catches, now) =>
  env.DB.prepare(`INSERT INTO event_marks (event_id, phase, account_id, new, catches, first_at)
    VALUES (?, ?, ?, COALESCE((SELECT created_at >= ? FROM accounts WHERE id = ?), 0), ?, ?)
    ON CONFLICT (event_id, phase, account_id) DO UPDATE SET catches = catches + excluded.catches`).bind(ev.id, ph.phase, accountId, ph.from, accountId, catches, now);

/** Marks a session start for every event measuring now (POST /api/session). Never throws. */
export async function markVisit(env, accountId, now = Date.now()) {
  try {
    const rows = (await allEvents(env)).filter((ev) => !ev.off).map((ev) => [ev, phaseOf(ev, now)]).filter(([, ph]) => ph);
    if (rows.length) await env.DB.batch(rows.map(([ev, ph]) => markSql(env, ev, ph, accountId, 0, now)));
  } catch (e) {
    if (!noTable(e)) console.error('event marks', e);
  }
}

/**
 * Offers an account's landed lines (POST /api/econ, after the save that holds them) to every live event's rules and
 * the measurement; announces any news to the room. Never throws.
 */
export async function eventsCatch(env, accountId, lines, room, now = Date.now()) {
  try {
    const evs = (await allEvents(env)).filter((ev) => !ev.off);
    const fish = lines.filter((l) => recordable(FISH[l.id])).length;
    const marks = evs.map((ev) => [ev, phaseOf(ev, now)]).filter(([, ph]) => ph && fish);
    if (marks.length) await env.DB.batch(marks.map(([ev, ph]) => markSql(env, ev, ph, accountId, fish, now)));
    for (const ev of evs) {
      if (!(now >= ev.start && now < endOf(ev)) || !RULES[ev.kind].onCatch) continue;
      const news = await RULES[ev.kind].onCatch(env, ev, accountId, lines, now);
      if (news.length) await announce(env, room, news);
    }
  } catch (e) {
    if (!noTable(e)) console.error('events catch', e);
  }
}

const view = (ev, now) => ({ id: ev.id, kind: ev.kind, name: ev.name, title: titleOf(ev), start: ev.start, end: endOf(ev), state: stateOf(ev, now) });

/**
 * GET /api/events: { now, events: [{ id, kind, name, title, start, end, state }], note } with every event shown now
 * (stateOf: 'soon' from EVENT.announce before, 'live', 'over' until EVENT.after past the end). note is true when an
 * event is coming or live and the signed-in account was active (its save changed) within EVENT.recent: the game shows
 * the login notice once per event.
 */
export async function getEvents(request, env, now = Date.now()) {
  const schedule = (await allEvents(env)).filter((ev) => !ev.off);
  const events = schedule.filter((ev) => stateOf(ev, now)).map((ev) => view(ev, now));
  let next = Infinity;
  for (const ev of schedule) {
    const end = endOf(ev);
    for (const at of [ev.start - EVENT.announce, ...shoutTimes(ev.start), ev.start - 60e3, ev.start, end, end + EVENT.after]) {
      if (at > now) next = Math.min(next, at);
    }
  }
  let note = false;
  if (events.some((e) => e.state !== 'over')) {
    const s = await findSession(env, request).catch(() => null);
    const row = s?.accountId && (await env.DB.prepare('SELECT updated_at FROM saves WHERE account_id = ?').bind(s.accountId).first());
    note = !!row && row.updated_at >= now - EVENT.recent;
  }
  return json({ now, events, note, next: Number.isFinite(next) ? next : null }, 200, { 'Cache-Control': 'no-store' });
}

/** GET /api/events/board?id=: the event (as GET /api/events lists it) and its rules' board, while it is shown. */
export async function getBoard(request, env, now = Date.now()) {
  const id = eventId(new URL(request.url).searchParams.get('id'));
  const ev = id && (await allEvents(env)).find((e) => e.id === id);
  if (!ev || !stateOf(ev, now)) throw new HttpError(404, 'no_event');
  const s = await findSession(env, request).catch(() => null);
  return json({ event: view(ev, now), now, board: await RULES[ev.kind].board(env, ev, s?.accountId ?? null) }, 200, { 'Cache-Control': 'no-store' });
}

const cleanName = (v) => (typeof v === 'string' && /^[\w '.&!-]{1,40}$/.test(v.trim()) ? v.trim() : null);

async function scheduleChanged(env) {
  try { await presence(env).scheduleChanged(); } catch (err) { console.error('event schedule', err); }
}

/**
 * POST /api/admin/events (ADMIN_KEY): { id, kind?, name?, start? (ms or ISO), mins?, off? } schedules, moves or
 * cancels (off: true) an event, laid over the data entry with that id (or a new one, which needs kind, name and
 * start); { id, clear: true } drops the override so the data entry stands again. Answers with the event as it stands.
 */
export async function adminSchedule(request, env, now = Date.now()) {
  const actor = await requireAdmin(request, env);
  const body = await readJson(request);
  const id = eventId(body?.id);
  if (!id) throw new HttpError(400, 'bad_id');
  if (body.clear === true) {
    await env.DB.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    await scheduleChanged(env);
    await adminAlert(env, actor, 'Event override cleared', { event: id });
    return json({ event: (await allEvents(env)).find((e) => e.id === id) || null });
  }
  const was = (await allEvents(env)).find((e) => e.id === id);
  const kind = body.kind ?? was?.kind, name = body.name === undefined ? was?.name : cleanName(body.name);
  const start = body.start === undefined ? was?.start : typeof body.start === 'string' ? Date.parse(body.start) : body.start;
  const mins = body.mins ?? was?.mins ?? KINDS[kind]?.mins;
  if (!RULES[kind] || !KINDS[kind]) throw new HttpError(400, 'bad_kind');
  if (!name) throw new HttpError(400, 'bad_name');
  if (!Number.isSafeInteger(start) || start <= 0) throw new HttpError(400, 'bad_start');
  if (!Number.isInteger(mins) || mins < 1 || mins > EVENT.maxMins) throw new HttpError(400, 'bad_mins');
  const off = body.off === undefined ? !!was?.off : body.off === true;
  await env.DB.prepare(`INSERT INTO events (id, kind, name, start, mins, off, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, name = excluded.name, start = excluded.start, mins = excluded.mins, off = excluded.off, updated_at = excluded.updated_at`)
    .bind(id, kind, name, start, mins, off ? 1 : 0, now).run();
  await scheduleChanged(env);
  await adminAlert(env, actor, off ? 'Event cancelled' : 'Event scheduled', { event: id, kind, name, start: new Date(start).toISOString(), mins });
  return json({ event: { ...view({ id, kind, name, start, mins, off }, now), off } });
}

/** GET /api/admin/events (ADMIN_KEY): every event with its state, posts and settling, and ?id= adds its stats. */
export async function adminEvents(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const id = eventId(new URL(request.url).searchParams.get('id'));
  const evs = await allEvents(env);
  const { results } = await env.DB.prepare('SELECT event_id, posted, start, settled_at FROM event_state').all();
  const st = new Map(results.map((r) => [r.event_id, r]));
  const out = evs.map((ev) => {
    const s = st.get(ev.id);
    const cur = s && s.start === ev.start ? s : null;
    return { ...view(ev, now), mins: ev.mins, off: ev.off, admin: !!ev.admin, posted: cur?.posted || '', settled_at: cur?.settled_at ?? null };
  });
  const ev = id && evs.find((e) => e.id === id);
  return json({ now, events: out, ...(ev ? { stats: await eventStats(env, ev) } : {}) });
}

/**
 * The measurement for one event, per phase ('base', 'live', 'base_after', 'after'): players who started a session or
 * landed a counted catch there, how many were new (made in it) or returning, how many fished and the fish landed; plus
 * arrivals (accounts made, from inbound) and peak concurrency (the hours it touches, summed over rooms, from the
 * digest's concurrency table) per phase, and the event's own entries and catches. The digest compares
 * 'live' with 'base' (the same hours EVENT.baseline earlier) and 'after' with 'base_after'.
 */
export async function eventStats(env, ev) {
  const end = endOf(ev), wk = EVENT.baseline;
  const win = { base: [ev.start - wk, end - wk], live: [ev.start, end], base_after: [end - wk, end + EVENT.after - wk], after: [end, end + EVENT.after] };
  const [marks, entries, ...arr] = await env.DB.batch([
    env.DB.prepare('SELECT phase, COUNT(*) AS players, SUM(new) AS new, SUM(catches > 0) AS fishers, SUM(catches) AS catches FROM event_marks WHERE event_id = ? GROUP BY phase').bind(ev.id),
    env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(catches), 0) AS catches FROM event_entries WHERE event_id = ?').bind(ev.id),
    ...Object.values(win).map(([a, b]) => env.DB.prepare('SELECT COUNT(*) AS n FROM inbound WHERE created_at >= ? AND created_at < ?').bind(a, b)),
  ]);
  const phases = {};
  Object.entries(win).forEach(([p, [from, to]], i) => {
    const m = marks.results.find((r) => r.phase === p) || {};
    phases[p] = { from, to, players: m.players ?? 0, new: m.new ?? 0, returning: (m.players ?? 0) - (m.new ?? 0), fishers: m.fishers ?? 0, catches: m.catches ?? 0, arrivals: arr[i].results[0].n };
  });
  try {
    const conc = await env.DB.batch(Object.values(win).map(([a, b]) => env.DB.prepare('SELECT MAX(n) AS peak FROM (SELECT SUM(peak) AS n FROM concurrency WHERE hour >= ? AND hour < ? GROUP BY hour)').bind(Math.floor(a / 3600e3) * 3600e3, b)));
    Object.keys(win).forEach((p, i) => { phases[p].peak = conc[i].results[0]?.peak ?? null; });
  } catch (e) {
    if (!noTable(e)) throw e;
  }
  return { id: ev.id, entries: entries.results[0].n, catches: entries.results[0].catches, phases };
}

/** Posts one embed to the events channel (server/discord.js) unless EVENT_DISCORD is '0'. Resolves with whether it is done (true when off). */
async function discord(env, embed) {
  if (env.EVENT_DISCORD === '0' || !hookFor(env, 'event')) return true;
  return (await postDiscord(env, 'event', { embeds: [embed] }, { ms: SEND_MS })).ok;
}

const unix = (ms) => Math.floor(ms / 1000);
/** The Discord embed for an event's step: 'soon' (announced), 'live', 'over' (with the result). */
export async function embedFor(env, ev, step) {
  const t = escapeDiscord(titleOf(ev)), color = 0x2f7d6d;
  const rule = 'Fish anywhere on campus. The heaviest catch of each species wins a trophy.';
  if (step === 'soon') return { title: t + ' soon', description: 'Starts <t:' + unix(ev.start) + ':R> · <t:' + unix(ev.start) + ':f> · ' + ev.mins + ' min\n' + rule, color };
  if (step === 'live') return { title: t + ' is on', description: 'Ends <t:' + unix(endOf(ev)) + ':R> · <t:' + unix(endOf(ev)) + ':t>\n' + rule, color };
  const lines = RULES[ev.kind].summary ? await RULES[ev.kind].summary(env, ev) : [];
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM event_entries WHERE event_id = ?').bind(ev.id).first();
  return { title: t + ' results', description: ['**' + n + (n === 1 ? ' player' : ' players') + '** took part.', ...lines.map(escapeDiscord)].join('\n'), color };
}

/** Works out an event's awards and queues them (event_awards); the cron gives them out. */
export async function settle(env, ev, now = Date.now()) {
  const list = RULES[ev.kind].awards ? await RULES[ev.kind].awards(env, ev) : [];
  const put = env.DB.prepare('INSERT INTO event_awards (event_id, account_id, award, item) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING');
  for (let i = 0; i < list.length; i += 50) await env.DB.batch(list.slice(i, i + 50).map((a) => put.bind(ev.id, a.account, a.award, JSON.stringify(a.item))));
  return list.length;
}

/** Puts one award item in an account's backpack (economy/actions.js giveAward), with the save's optimistic retries. */
async function give(env, accountId, item, now) {
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data);
    if (!giveAward(s, item, now)) return true;
    putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now)) return true;
  }
  return false;
}

/** Gives up to GIVE_BATCH queued awards. */
export async function giveAwards(env, now = Date.now()) {
  const { results } = await env.DB.prepare('SELECT event_id, account_id, award, item FROM event_awards WHERE given_at IS NULL LIMIT ?').bind(GIVE_BATCH).all();
  for (const r of results) {
    if (await give(env, r.account_id, JSON.parse(r.item), now)) await env.DB.prepare('UPDATE event_awards SET given_at = ? WHERE event_id = ? AND account_id = ? AND award = ?').bind(now, r.event_id, r.account_id, r.award).run();
  }
  return results.length;
}

/**
 * The minute cron: for each event not cancelled, posts its step to Discord once ('soon' from EVENT.announce before,
 * 'live' while on, 'over' after it is settled), settles it once it ends, then gives out queued awards. State is keyed
 * to the start it was done for, so a moved event posts and settles again.
 */
export async function tickEvents(env, now = Date.now()) {
  let rows;
  try {
    rows = (await env.DB.prepare('SELECT event_id, posted, start, settled_at FROM event_state').all()).results;
  } catch (e) {
    if (noTable(e)) return;
    throw e;
  }
  const st = new Map(rows.map((r) => [r.event_id, r]));
  for (const ev of await allEvents(env)) {
    if (ev.off) continue;
    const end = endOf(ev);
    if (now < ev.start - EVENT.announce || now >= end + EVENT.after) continue;
    const was = st.get(ev.id);
    const cur = was && was.start === ev.start ? was : { posted: '', settled_at: null };
    let settled = cur.settled_at;
    if (now >= end + SETTLE_GRACE && !settled) {
      await settle(env, ev, now);
      settled = now;
    }
    const step = now < ev.start ? 'soon' : now < end ? 'live' : settled ? 'over' : null;
    const posted = cur.posted ? cur.posted.split(',') : [];
    if (step && !posted.includes(step) && (await discord(env, await embedFor(env, ev, step)))) posted.push(step);
    if (settled !== cur.settled_at || posted.join(',') !== cur.posted) {
      await env.DB.prepare('INSERT INTO event_state (event_id, posted, start, settled_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id) DO UPDATE SET posted = excluded.posted, start = excluded.start, settled_at = excluded.settled_at')
        .bind(ev.id, posted.join(','), ev.start, settled).run();
    }
  }
  await giveAwards(env, now);
}
