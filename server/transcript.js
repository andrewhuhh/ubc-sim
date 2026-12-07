// The Transcript: courses passed on facts the server raises itself (activities/transcript/transcriptdata.js), kept in
// the credits table (migration 0043) the first time they pass, and the year standing they add up to.
import { COURSES } from '../src/activities/transcript/transcriptdata.js';
import { standing, revealedOf } from './standing.js';
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { UNIT } from '../src/activities/residences/homedata.js';
import { NEWS } from '../src/net/protocol.js';
import { generatedName } from '../src/net/autoname.js';
import { broadcast } from './news.js';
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
  for (const { stat, n } of stats) {
    if (!(n > 0)) continue;
    if (stat.startsWith('zone:')) f.spots++;
    else if (stat.startsWith('rod:')) f.rods++;
    else if (STATS.includes(stat)) f[stat] = n;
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
 * at `now`. Answers { credits, year, alumAt, done: [[id, at]] (oldest first, then in registry order), fresh: [id], facts }. Before migration 0043 nothing is kept.
 */
export async function syncCredits(env, accountId, now = Date.now()) {
  const facts = await factsOf(env, accountId);
  const had = await env.DB.prepare('SELECT course, at FROM credits WHERE account_id = ?').bind(accountId).all().then((r) => r.results.map((x) => [x.course, x.at]), () => null);
  const done = had || [];
  const got = new Set(done.map(([id]) => id));
  const fresh = passing(facts).filter((id) => !got.has(id));
  if (fresh.length && had) {
    const put = env.DB.prepare('INSERT OR IGNORE INTO credits (account_id, course, at) VALUES (?, ?, ?)');
    await env.DB.batch(fresh.map((id) => put.bind(accountId, id, now)));
  }
  const before = standing(done);
  for (const id of fresh) done.push([id, now]);
  done.sort((a, b) => a[1] - b[1] || ORDER.get(a[0]) - ORDER.get(b[0]));
  const after = standing(done);
  if (had && before.alumAt === null && after.alumAt !== null) await graduate(env, accountId, had.length && (await revealedOf(env, accountId)) ? now : 0);
  return { ...after, done, fresh, facts };
}

/**
 * Marks the account graduated (accounts.grad_at, once) and, for a graduation earned now by a revealed account (not found
 * in its first count or earned before reveal: `at` 0), tells every room ({ kind: 'grad' }). Never throws.
 */
async function graduate(env, accountId, at) {
  try {
    const res = await env.DB.prepare('UPDATE accounts SET grad_at = ? WHERE id = ? AND grad_at IS NULL').bind(at, accountId).run();
    if (!res.meta.changes || !at) return;
    const a = await env.DB.prepare('SELECT name, code FROM accounts WHERE id = ?').bind(accountId).first();
    await broadcast(env, { kind: 'grad', account: accountId, name: String(a?.name || '').trim() || generatedName(accountId), code: a?.code || null });
  } catch (e) {
    console.error('graduate', e);
  }
}

/**
 * GET /api/transcript: the caller's standing, brought up to date. { revealed (revealedOf), credits, year, alumAt, done: [[id, at]], fresh: [id],
 * have: { id: n } } where `have` is the fact each unpassed course reads, for its progress.
 */
export async function getTranscript(request, env) {
  const { accountId } = await requireSession(env, request);
  const t = await syncCredits(env, accountId);
  const passed = new Set(t.done.map(([id]) => id));
  const have = Object.fromEntries(COURSES.filter((c) => !passed.has(c.id)).map((c) => [c.id, Math.min(c.need, t.facts[c.fact] || 0)]));
  return json({ revealed: await revealedOf(env, accountId), credits: t.credits, year: t.year, alumAt: t.alumAt, done: t.done, fresh: t.fresh, have }, 200, { 'Cache-Control': 'no-store' });
}
