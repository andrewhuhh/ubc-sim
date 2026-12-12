// The Transcript: courses passed on facts the server raises itself (activities/transcript/transcriptdata.js), kept in
// the credits table (migration 0043) the first time they pass, and combined with activity XP.
import { COURSES } from '../src/activities/transcript/transcriptdata.js';
import { standing, revealedOf } from './standing.js';
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { UNIT } from '../src/activities/residences/homedata.js';
import { NEWS } from '../src/net/protocol.js';
import { activityTotal } from './xp.js';
import { QUESTS } from '../src/activities/quests/questdata.js';
import { json } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf } from './save.js';

const GAMES = Object.keys(NEWS.games).filter((g) => g !== 'flip');
const ORDER = new Map(COURSES.map((c, i) => [c.id, i]));
const STATS = ['race', 'race:vs', 'race:win', 'bus', 'study', 'study:min', 'del', 'del:ontime', 'del:mid', 'del:far'];

/** The facts courses read for an account (transcriptdata.js lists them); each is 0 before its source exists. */
export async function factsOf(env, accountId) {
  const none = () => null;
  const [stats, save, friends, routes] = await Promise.all([
    env.DB.prepare('SELECT stat, n FROM player_stats WHERE account_id = ?').bind(accountId).all().then((r) => r.results, () => []),
    env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first().catch(none),
    env.DB.prepare('SELECT COUNT(*) AS n FROM friends WHERE account_id = ?').bind(accountId).first('n').catch(none),
    env.DB.prepare('SELECT COUNT(DISTINCT route) AS n FROM race_records WHERE account_id = ?').bind(accountId).first('n').catch(none),
  ]);
  const f = { fish: 0, species: 0, rare: 0, epic: 0, legendary: 0, spots: 0, rods: 0, rounds: 0, games: 0, friends: friends || 0, routes: routes || 0, home: 0 };
  for (const k of STATS) f[k] = 0;
  for (const q of QUESTS) f['quest:' + q.id] = 0;
  for (const { stat, n } of stats) {
    if (!(n > 0)) continue;
    if (stat.startsWith('zone:')) f.spots++;
    else if (stat.startsWith('rod:')) f.rods++;
    else if (STATS.includes(stat)) f[stat] = n;
    else if (stat.startsWith('q:') && Object.hasOwn(f, 'quest:' + stat.slice(2))) f['quest:' + stat.slice(2)] = n;
    else {
      const m = /^cas:([a-z]+):n$/.exec(stat);
      if (m && GAMES.includes(m[1])) {
        f.rounds += n;
        f.games++;
      }
    }
  }
  const econ = save ? economyOf(stored(save)) : null;
  for (const [id, e] of Object.entries(econ?.fishbook?.species || {})) {
    const it = FISH[id];
    if (!recordable(it) || !(e?.n > 0)) continue;
    f.fish += e.n;
    f.species++;
    if (it.tier >= 2) f.rare += e.n;
    if (it.tier >= 3) f.epic += e.n;
    if (it.tier >= 4) f.legendary += e.n;
  }
  if (UNIT[econ?.home?.unit]) f.home = 1;
  return f;
}

/** The ids of the courses `facts` pass. */
export const passing = (facts) => COURSES.filter((c) => (facts[c.fact] || 0) >= c.need).map((c) => c.id);

/**
 * Brings an account's credits up to date: every course its facts pass now that it hasn't been credited for is credited
 * at `now`. Answers { xp, level, done: [[id, at]] (oldest first, then in registry order), fresh: [id], facts }.
 */
export async function syncCredits(env, accountId, now = Date.now()) {
  const facts = await factsOf(env, accountId);
  const read = env.DB.prepare('SELECT course, at FROM credits WHERE account_id = ?').bind(accountId);
  let { results: rows } = await read.all();
  const got = new Set(rows.map((r) => r.course));
  const missing = passing(facts).filter((id) => !got.has(id));
  let fresh = [];
  if (missing.length) {
    const put = env.DB.prepare('INSERT OR IGNORE INTO credits (account_id, course, at) VALUES (?, ?, ?)');
    const result = await env.DB.batch([...missing.map((id) => put.bind(accountId, id, now)), read]);
    rows = result.pop().results;
    fresh = missing.filter((id, i) => result[i].meta.changes === 1);
  }
  const done = rows.map((r) => [r.course, r.at]);
  done.sort((a, b) => a[1] - b[1] || ORDER.get(a[0]) - ORDER.get(b[0]));
  return { ...standing(done, await activityTotal(env, accountId)), done, fresh, facts };
}

/**
 * GET /api/progress: the caller's progress, brought up to date. { revealed (revealedOf), xp, level, done: [[id, at]], fresh: [id],
 * have: { id: n } } where `have` is the fact each unpassed course reads, for its progress.
 */
export async function getProgress(request, env) {
  const { accountId } = await requireSession(env, request);
  const t = await syncCredits(env, accountId);
  const passed = new Set(t.done.map(([id]) => id));
  const have = Object.fromEntries(COURSES.filter((c) => !passed.has(c.id)).map((c) => [c.id, Math.min(c.need, t.facts[c.fact] || 0)]));
  return json({ revealed: await revealedOf(env, accountId), xp: t.xp, level: t.level, done: t.done, fresh: t.fresh, have }, 200, { 'Cache-Control': 'no-store' });
}

/** Cached protocol-2 clients must not announce a fictitious year or show an invalid meter. */
export async function getTranscript(request, env) {
  await requireSession(env, request);
  return json({ revealed: false, credits: 0, year: 1, alumAt: null, done: [], fresh: [], have: {} }, 200, { 'Cache-Control': 'no-store' });
}
