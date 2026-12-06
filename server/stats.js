import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { NEWS } from '../src/net/protocol.js';

/** NEWS.games' display names back to their ids, for the casino counters. */
const GAME_ID = Object.fromEntries(Object.entries(NEWS.games).map(([id, name]) => [name, id]));

/**
 * Raises an account's lifetime counters in player_stats (migration 0028): `add` is { stat: n } summed onto each row,
 * `max` is { stat: n } kept as the larger. Never throws: a stat is never worth failing the request or round it rides
 * on (and before the migration the table doesn't exist).
 */
export async function bump(env, accountId, add = {}, max = {}) {
  const plus = env.DB.prepare('INSERT INTO player_stats (account_id, stat, n) VALUES (?, ?, ?) ON CONFLICT (account_id, stat) DO UPDATE SET n = n + excluded.n');
  const most = env.DB.prepare('INSERT INTO player_stats (account_id, stat, n) VALUES (?, ?, ?) ON CONFLICT (account_id, stat) DO UPDATE SET n = MAX(n, excluded.n)');
  const rows = [
    ...Object.entries(add).filter(([, n]) => Number.isSafeInteger(n) && n).map(([k, n]) => plus.bind(accountId, k, n)),
    ...Object.entries(max).filter(([, n]) => Number.isSafeInteger(n)).map(([k, n]) => most.bind(accountId, k, n)),
  ];
  if (!accountId || !rows.length) return;
  try {
    await env.DB.batch(rows);
  } catch (e) {
    console.error('player_stats', e);
  }
}

/** Counts landed catches (server lines from the land act) per spot and per rod; junk and treasure aren't fish. */
export function countCatches(env, accountId, lines) {
  const add = {};
  for (const l of lines) {
    if (!recordable(FISH[l.id])) continue;
    add['zone:' + l.zone] = (add['zone:' + l.zone] || 0) + 1;
    add['rod:' + (l.rod || 'starter')] = (add['rod:' + (l.rod || 'starter')] || 0) + 1;
  }
  return bump(env, accountId, add);
}

/** Counts one settled casino round or hand for an account: `game` is its NEWS.games name, `net` the cents it came out. */
export function countRound(env, accountId, game, net) {
  const id = GAME_ID[game];
  if (!id || !Number.isSafeInteger(net)) return;
  const k = 'cas:' + id + ':';
  return bump(env, accountId, { [k + 'n']: 1, [k + 'w']: net > 0 ? 1 : 0, [k + 'net']: net }, net > 0 ? { [k + 'best']: net } : {});
}

/** Counts a finished race for each racer: every racer entered, and with two or more, the vs race and the winner's win. */
export function countRace(env, racers, winner) {
  const vs = racers.length >= 2;
  return Promise.all(racers.filter((r) => r.account).map((r) => bump(env, r.account, { race: 1, 'race:vs': vs ? 1 : 0, 'race:win': vs && r === winner ? 1 : 0 })));
}

const top = (rows, prefix) => {
  let best = null;
  for (const r of rows) if (r.stat.startsWith(prefix) && r.n > 0 && (!best || r.n > best.n)) best = r;
  return best ? best.stat.slice(prefix.length) : null;
};

/**
 * The profile's stats for an account: { fish: [count per TIERS tier], rod, spot, sling, races: [entered, vs, wins] },
 * plus `casino` [[game, rounds, wins, net, best]] (coin flips from table_moves, so from their start) when `money`.
 * `book` is the save's fishbook, which has counted every catch since the first. Counters are absent before 0028.
 */
export async function statsOf(env, accountId, book, money) {
  const fish = [0, 0, 0, 0, 0, 0];
  for (const [id, e] of Object.entries(book?.species || {})) {
    const it = FISH[id];
    if (recordable(it) && Number.isFinite(e?.n)) fish[it.tier] += e.n;
  }
  const rows = await env.DB.prepare('SELECT stat, n FROM player_stats WHERE account_id = ?').bind(accountId).all().then((r) => r.results, () => []);
  const get = (k) => rows.find((r) => r.stat === k)?.n || 0;
  const out = { fish, rod: top(rows, 'rod:'), spot: top(rows, 'zone:'), sling: get('sling'), races: [get('race'), get('race:vs'), get('race:win')] };
  if (!money) return out;
  const casino = Object.keys(NEWS.games).filter((g) => g !== 'flip').map((g) => [g, get('cas:' + g + ':n'), get('cas:' + g + ':w'), get('cas:' + g + ':net'), get('cas:' + g + ':best')]);
  const f = await env.DB.prepare(`SELECT
      SUM(CASE WHEN (key LIKE '%:a' OR key LIKE '%:b') AND c < 0 THEN 1 WHEN key LIKE '%:r' AND c > 0 THEN -1 ELSE 0 END) AS n,
      SUM(CASE WHEN key LIKE '%:w' AND c > 0 THEN 1 ELSE 0 END) AS w, SUM(c) AS net, MAX(CASE WHEN key LIKE '%:w' THEN c END) AS best
    FROM table_moves WHERE account_id = ? AND key LIKE 'duel:%'`).bind(accountId).first();
  casino.push(['flip', f?.n || 0, f?.w || 0, f?.net || 0, Math.floor((f?.best || 0) / 2)]);
  out.casino = casino.filter((g) => g[1] > 0);
  return out;
}
