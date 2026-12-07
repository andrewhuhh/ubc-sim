// Derby rules (kind 'derby' in src/activities/events/eventdata.js, run by server/events.js). While the event is live,
// every catch the server landed (a land act's line: server rolled, hooked and fought, so a refused or forged land never
// reaches here) counts: fish and shellfish, not junk or treasure. The board keeps each account's heaviest catch per
// species; a species is led by the heaviest, and on equal kg by the earlier catch. Taking the lead from another player
// is room news. When it ends, each species' leader gets a trophy and everyone who landed a counted catch a badge.
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { EVENT, titleOf } from '../src/activities/events/eventdata.js';
import { generatedName } from '../src/net/autoname.js';

/** A landed line the derby counts, with kg rounded the way the backpack keeps it (so ties are real ties). */
export const counted = (l) => (FISH[l?.id] && recordable(FISH[l.id]) && Number.isFinite(l.kg) && l.kg > 0 ? { id: l.id, kg: Math.round(l.kg * 1000) / 1000, shiny: !!l.shiny } : null);

const leaderOf = (env, ev, species) =>
  env.DB.prepare('SELECT account_id, kg FROM derby_best WHERE event_id = ? AND species = ? ORDER BY kg DESC, at ASC LIMIT 1').bind(ev.id, species).first();

/** Counts an account's landed lines; returns the room news ({ kind: 'derby', account, id, kg }) for each lead it took from someone else. */
export async function onCatch(env, ev, accountId, lines, now) {
  const kept = lines.map(counted).filter(Boolean);
  if (!kept.length) return [];
  const best = new Map();
  for (const l of kept) if (!best.has(l.id) || l.kg > best.get(l.id).kg) best.set(l.id, l);
  const news = [];
  const put = env.DB.prepare(`INSERT INTO derby_best (event_id, species, account_id, kg, shiny, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (event_id, species, account_id) DO UPDATE SET kg = excluded.kg, shiny = excluded.shiny, at = excluded.at WHERE excluded.kg > derby_best.kg`);
  for (const l of best.values()) {
    const was = await leaderOf(env, ev, l.id);
    await put.bind(ev.id, l.id, accountId, l.kg, l.shiny ? 1 : 0, now).run();
    if (was && was.account_id !== accountId && l.kg > was.kg) news.push({ kind: 'derby', account: accountId, id: l.id, kg: l.kg });
  }
  await env.DB.prepare('INSERT INTO event_entries (event_id, account_id, catches, first_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, account_id) DO UPDATE SET catches = catches + excluded.catches')
    .bind(ev.id, accountId, kept.length, now).run();
  return news;
}

/**
 * The board: { n (players), catches, species: [{ id, rows: [{ name, kg, shiny, me }] }] } with the top EVENT.top per
 * species, species with the heaviest leader first, and `mine` ({ catches, best: [[species, kg, rank]] }) for accountId.
 */
export async function board(env, ev, accountId) {
  const [rows, tot, me, mine] = await env.DB.batch([
    env.DB.prepare(`SELECT species, account_id, kg, shiny, name FROM (SELECT b.species, b.account_id, b.kg, b.shiny, a.name,
      ROW_NUMBER() OVER (PARTITION BY b.species ORDER BY b.kg DESC, b.at ASC) AS r FROM derby_best b LEFT JOIN accounts a ON a.id = b.account_id WHERE b.event_id = ?) WHERE r <= ? ORDER BY species, r`).bind(ev.id, EVENT.top),
    env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(catches), 0) AS catches FROM event_entries WHERE event_id = ?').bind(ev.id),
    env.DB.prepare('SELECT catches FROM event_entries WHERE event_id = ? AND account_id = ?').bind(ev.id, accountId ?? ''),
    env.DB.prepare(`SELECT m.species, m.kg, (SELECT COUNT(*) FROM derby_best o WHERE o.event_id = m.event_id AND o.species = m.species AND (o.kg > m.kg OR (o.kg = m.kg AND o.at < m.at))) + 1 AS rank
      FROM derby_best m WHERE m.event_id = ? AND m.account_id = ? ORDER BY m.kg DESC`).bind(ev.id, accountId ?? ''),
  ]);
  const by = new Map();
  for (const r of rows.results) {
    if (!by.has(r.species)) by.set(r.species, []);
    by.get(r.species).push({ name: r.name || generatedName(r.account_id), kg: r.kg, shiny: !!r.shiny, me: r.account_id === accountId });
  }
  const species = [...by].map(([id, list]) => ({ id, rows: list })).sort((a, b) => b.rows[0].kg - a.rows[0].kg);
  return {
    n: tot.results[0].n, catches: tot.results[0].catches, species,
    mine: { catches: me.results[0]?.catches ?? 0, best: mine.results.map((r) => [r.species, r.kg, r.rank]) },
  };
}

/** The awards: { account, award, item } for each species' leader (a trophy) and each player who landed a counted catch (a badge). */
export async function awards(env, ev) {
  const [lead, all] = await env.DB.batch([
    env.DB.prepare('SELECT species, account_id, kg FROM (SELECT species, account_id, kg, ROW_NUMBER() OVER (PARTITION BY species ORDER BY kg DESC, at ASC) AS r FROM derby_best WHERE event_id = ?) WHERE r = 1').bind(ev.id),
    env.DB.prepare('SELECT account_id FROM event_entries WHERE event_id = ? AND catches > 0').bind(ev.id),
  ]);
  const base = { k: 'award', ev: ev.id, t: titleOf(ev), d: ev.start };
  return [
    ...lead.results.map((r) => ({ account: r.account_id, award: 'trophy:' + r.species, item: { ...base, id: 'trophy', sp: r.species, kg: r.kg } })),
    ...all.results.map((r) => ({ account: r.account_id, award: 'badge', item: { ...base, id: 'badge' } })),
  ];
}

/** One Discord line on the winners: up to `max` species leaders, heaviest first. */
export async function summary(env, ev, max = 8) {
  const { results } = await env.DB.prepare(`SELECT species, account_id, kg, name FROM (SELECT b.species, b.account_id, b.kg, a.name, ROW_NUMBER() OVER (PARTITION BY b.species ORDER BY b.kg DESC, b.at ASC) AS r
    FROM derby_best b LEFT JOIN accounts a ON a.id = b.account_id WHERE b.event_id = ?) WHERE r = 1 ORDER BY kg DESC LIMIT ?`).bind(ev.id, max).all();
  return results.map((r) => (FISH[r.species]?.name || r.species) + ': ' + (r.name || generatedName(r.account_id)) + ' · ' + r.kg + ' kg');
}
