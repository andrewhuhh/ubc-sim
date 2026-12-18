// The weekly check-in (migration 0068): the first time an account at shown level 1 or more is in play on a Vancouver
// date, it takes the next visit of that Sunday-to-Saturday week and its reward (economy/prices.js CHECKIN). The visit
// row and the save carrying the reward are one transaction, so nothing that stops the reward (a full backpack, another
// account on the device already paid today, a lost race) uses a visit, and a retry, a second tab or a lost answer is
// answered from the row already written.
import { CHECKIN } from '../src/net/protocol.js';
import { checkinOpen } from '../src/core/flags.js';
import { apply } from '../src/economy/actions.js';
import { bagCap } from '../src/economy/prices.js';
import { VISITS, dayOf, weekOf, reachable, rewardOf, boxOf, nextDay, nextWeek } from '../src/economy/checkin.js';
import { HttpError, json } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, writeSave, logAnomaly } from './save.js';
import { levelsOf } from './standing.js';
import { linkedOf } from './courier.js';

const TRIES = 4;

const weekRows = (env, accountId, week) =>
  env.DB.prepare('SELECT day, visit, reward FROM checkins WHERE account_id = ? AND week = ? ORDER BY visit').bind(accountId, week).all().then((r) => r.results);
const levelOf = async (env, accountId) => (await levelsOf(env, [accountId])).get(accountId) ?? 0;

/**
 * The week as the phone shows it: `taken` visits so far, whether `today` has one, the highest visit still `reachable`,
 * whether the account's shown level lets it check in (`level`), and when the day and the week turn (`day`, `week`, ms).
 */
function view(rows, today, level, now) {
  const taken = rows.length, has = rows.some((r) => r.day === today);
  return { level: level >= 1, taken, today: has, reachable: reachable(taken, today, has), visits: VISITS, day: nextDay(now), week: nextWeek(now) };
}

/** GET /api/checkin: this week's view. */
export async function getCheckin(request, env, now = Date.now()) {
  if (!checkinOpen(env)) throw new HttpError(404, 'closed');
  const { accountId } = await requireSession(env, request);
  const today = dayOf(now);
  const [rows, level] = await Promise.all([weekRows(env, accountId, weekOf(today)), levelOf(env, accountId)]);
  return json(view(rows, today, level, now), 200, { 'Cache-Control': 'no-store' });
}

/** The reward of visit n as it lands: cents, and box ids in random themes. */
function rewardFor(n) {
  const r = rewardOf(n);
  return { ...(r.c ? { c: r.c } : {}), ...(r.box ? { boxes: [boxOf(r.box, Math.random)] } : {}) };
}

/**
 * POST /api/checkin: takes today's visit and pays it. Answers the view with `got: { visit, reward }` (`again` when the
 * visit was taken before, by this request's retry or another tab). Refusals (protocol.js CHECKIN) use no visit.
 */
export async function postCheckin(request, env, now = Date.now()) {
  if (!checkinOpen(env)) throw new HttpError(404, 'closed');
  const { accountId } = await requireSession(env, request);
  const today = dayOf(now), week = weekOf(today);
  let rows = await weekRows(env, accountId, week);
  const level = await levelOf(env, accountId);
  const answer = (again) => {
    const r = rows.find((x) => x.day === today);
    return json({ ...view(rows, today, level, now), got: { visit: r.visit, reward: JSON.parse(r.reward), ...(again ? { again: true } : {}) } });
  };
  const refuse = (status, code) => new HttpError(status, code, view(rows, today, level, now));
  if (rows.some((r) => r.day === today)) return answer(true);
  if (level < 1) throw refuse(403, 'level');
  const played = await env.DB.prepare('SELECT played_at FROM accounts WHERE id = ?').bind(accountId).first('played_at');
  if (!(played > now - CHECKIN.play)) throw refuse(409, 'play');
  const linked = await linkedOf(env, accountId, now), marks = linked.map(() => '?').join(', ');
  const paidHere = () => env.DB.prepare('SELECT 1 FROM checkins WHERE day = ? AND account_id IN (' + marks + ') LIMIT 1').bind(today, ...linked).first();
  for (let i = 0; i < TRIES; i++) {
    if (await paidHere()) throw refuse(409, 'device');
    const visit = rows.length + 1, reward = rewardFor(visit);
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data), bag = s.backpack, boxes = reward.boxes || [];
    if (bag.items.length + boxes.length > bagCap(bag)) throw refuse(409, 'full');
    if (reward.c) {
      const book = (data.econ ||= { meter: {}, seen: {} });
      const r = apply(s, { t: 'earn', src: 'checkin', c: reward.c }, { now, meter: book.meter, trusted: true });
      if (!r.ok || r.c !== reward.c) {
        await logAnomaly(env, accountId, { kind: 'checkin_short', detail: { visit, want: reward.c, got: r.ok ? r.c : 0 } }, now);
        throw refuse(409, 'busy');
      }
    }
    if (boxes.length) {
      bag.items.push(...boxes.map((id, k) => ({ k: 'box', id, u: bag.next + k, at: now })));
      bag.next += boxes.length;
    }
    putEconomy(data, s);
    const guard = {
      sql: 'NOT EXISTS (SELECT 1 FROM checkins WHERE day = ? AND account_id IN (' + marks + ')) AND (SELECT COUNT(*) FROM checkins WHERE account_id = ? AND week = ?) = ?',
      args: [today, ...linked, accountId, week, visit - 1],
    };
    const put = env.DB.prepare('INSERT INTO checkins (account_id, day, week, visit, at, reward) SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1')
      .bind(accountId, today, week, visit, now, JSON.stringify(reward));
    const wrote = await writeSave(env, accountId, row?.version ?? 0, data, now, [put], guard);
    rows = await weekRows(env, accountId, week);
    if (rows.some((r) => r.day === today)) return answer(!wrote);
  }
  throw refuse(409, 'busy');
}
