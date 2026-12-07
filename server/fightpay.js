// Settles a finished ball fight round (server/fight.js hands it over): records it in D1 (fight_rounds and
// fight_round_players, migration 0039), adds the round totals to fight_players, pays the placings through grant()
// (PAYOUTS.fight, server only) under the anti-farm rules in PAY (activities/ballfight/fightdata.js), and shouts a paid
// win to every room (news.js broadcast, { kind: 'fightwin' }), rate limited per room and per winner. Never throws.
//
// A round: { room, zone (fightzones.js id), started, ended, reason ('score' | 'time' | 'empty' | 'closed'), players: [{
// account, name, code, kos, downs, place (1.. while in the fight at the end, else 0), ms, throws, victims: { account: n } }] }.
import { PAY } from '../src/activities/ballfight/fightdata.js';
import { grant } from './econ.js';
import { broadcast } from './news.js';
import { ipBlockable } from './session.js';

const PAID_END = new Set(['score', 'time']);

/** The pairs of accounts in `ids` that are one person's (a shared device, or a shared IP on a network ipBlockable() trusts), as a Set of 'a|b'. */
async function alts(env, ids, now) {
  const out = new Set();
  if (ids.length < 2) return out;
  const { results } = await env.DB.prepare('SELECT account_id, ip_hash, device, asn FROM sessions WHERE account_id IN (' + ids.map(() => '?').join(',') + ') AND created_at > ?').bind(...ids, now - PAY.altMs).all();
  const by = new Map();
  for (const r of results) {
    const keys = [];
    if (r.device) keys.push('d:' + r.device);
    if (r.ip_hash && ipBlockable(r.asn)) keys.push('i:' + r.ip_hash);
    for (const k of keys) (by.get(k) || by.set(k, new Set()).get(k)).add(r.account_id);
  }
  for (const set of by.values()) for (const a of set) for (const b of set) if (a !== b) out.add(a + '|' + b);
  return out;
}

/** Cents by place for a round with n fighters placed. */
export const payFor = (n, place) => (n >= PAY.bigAt ? PAY.big : n >= PAY.min ? PAY.small : [])[place - 1] || 0;

/**
 * What each placed fighter is owed before the meter: { [account]: { cents, opp } } (opp the pair, the opponent knocked
 * out most), for a round whose created_at ages (`born`, account -> ms), alt pairs and paid pairs are known.
 */
export function owed(round, { born, alt, paired }, now = round.ended) {
  const out = {};
  const placed = round.players.filter((p) => p.place > 0);
  const paying = PAID_END.has(round.reason) && placed.length >= PAY.min && round.ended - round.started >= PAY.roundMs;
  const real = new Map(round.players.filter((p) => p.ms >= PAY.oppMs && p.throws >= PAY.oppThrows).map((p) => [p.account, p]));
  for (const p of round.players) {
    const counted = Object.entries(p.victims || {}).filter(([a, n]) => n > 0 && real.has(a) && a !== p.account && !alt.has(p.account + '|' + a));
    counted.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
    const opp = counted[0]?.[0] ?? null;
    let cents = paying && p.place > 0 ? payFor(placed.length, p.place) : 0;
    if (cents && !(now - (born.get(p.account) ?? now) >= PAY.ageMs && p.ms >= PAY.inMs && p.throws >= PAY.throws && p.kos >= 1 && counted.length >= PAY.opps)) cents = 0;
    if (cents && (paired.get(p.account + '|' + opp) || 0) >= PAY.pairRounds) cents = 0;
    out[p.account] = { cents, opp };
  }
  return out;
}

/** Settles `round` in the room: returns { id, paid: { [account]: cents }, shout } (shout true when the win went out to every room). */
export async function settle(env, round, now = Date.now()) {
  try {
    const db = env.DB, ids = round.players.map((p) => p.account).filter(Boolean);
    if (!ids.length) return null;
    const marks = ids.map(() => '?').join(',');
    const [acc, pairs, alt] = await Promise.all([
      db.prepare('SELECT id, created_at FROM accounts WHERE id IN (' + marks + ')').bind(...ids).all(),
      db.prepare('SELECT account_id, opp, count(*) n FROM fight_round_players WHERE account_id IN (' + marks + ') AND cents > 0 AND ended > ? GROUP BY account_id, opp').bind(...ids, now - PAY.pairMs).all(),
      alts(env, ids, now),
    ]);
    const born = new Map(acc.results.map((r) => [r.id, r.created_at]));
    const players = round.players.filter((p) => born.has(p.account));
    const paired = new Map(pairs.results.map((r) => [r.account_id + '|' + r.opp, r.n]));
    const due = owed({ ...round, players }, { born, alt, paired }, now);
    const paid = {};
    for (const p of players) paid[p.account] = due[p.account].cents ? await grant(env, p.account, 'fight', due[p.account].cents, now) : 0;
    const placed = players.filter((p) => p.place > 0);
    const winner = placed.find((p) => p.place === 1) || null;
    let shout = false;
    if (winner && paid[winner.account] > 0) {
      const last = await db.prepare('SELECT max(CASE WHEN room = ? AND ended > ? THEN 1 ELSE 0 END) r, max(CASE WHEN winner = ? AND ended > ? THEN 1 ELSE 0 END) w FROM fight_rounds WHERE shout = 1 AND ended > ?')
        .bind(round.room, now - PAY.shoutRoomMs, winner.account, now - PAY.shoutWinnerMs, now - Math.max(PAY.shoutRoomMs, PAY.shoutWinnerMs)).first();
      shout = !last?.r && !last?.w;
    }
    const row = await db.prepare('INSERT INTO fight_rounds (room, zone, started, ended, fighters, winner, reason, shout) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(round.room, round.zone, round.started, round.ended, placed.length, winner?.account ?? null, round.reason, shout ? 1 : 0).first();
    const rows = [];
    for (const p of players) {
      rows.push(db.prepare('INSERT INTO fight_round_players (round_id, account_id, ended, kos, downs, place, ms, cents, opp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, p.account, round.ended, p.kos | 0, p.downs | 0, p.place | 0, Math.round(p.ms) | 0, paid[p.account], due[p.account].opp));
      rows.push(db.prepare('INSERT INTO fight_players (account_id, zone, rounds, wins, podiums, best) VALUES (?, ?, 1, ?, ?, ?) ON CONFLICT (account_id, zone) DO UPDATE SET rounds = rounds + 1, wins = wins + excluded.wins, podiums = podiums + excluded.podiums, best = max(best, excluded.best)')
        .bind(p.account, round.zone, p.place === 1 ? 1 : 0, p.place > 0 && p.place <= 3 ? 1 : 0, p.kos | 0));
    }
    await db.batch(rows);
    if (shout) await broadcast(env, { kind: 'fightwin', account: winner.account, name: winner.name, code: winner.code, zone: round.zone, kos: winner.kos, n: placed.length });
    return { id: row.id, paid, shout };
  } catch (err) {
    console.error('fight settle', err);
    return null;
  }
}
