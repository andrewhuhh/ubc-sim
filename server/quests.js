// Quests (src/activities/quests/questdata.js): the server alone settles each step, from facts it raised itself and
// from where its regions place the player, never from what the client says it did. A quest's state is three
// player_stats rows (questdata.js statKeys): steps done, the current step's fact when it began, and when it began.
// A step advances with a conditional upsert (steps done must still be the step's index), so retries, two tabs and
// concurrent requests advance it once. The last step gives the reward (an award item and a quest piece, both bound)
// before it is marked done; a done quest whose piece wasn't in the catalog yet gets it on a later GET (grantPiece is once
// per key).
//
// GET /api/quests answers { off: true } while the quest is shut, else { quests: [{ id, step, done }] }.
// POST /api/quests { id, op: 'check' } settles the current step (a talk counts only with op 'talk').
// Switch: QUESTS ("1" in wrangler.jsonc vars) opens quests to everyone; otherwise only staff accounts see them.
import { QUEST, QUESTS, placeOf, statKeys } from '../src/activities/quests/questdata.js';
import { BY_ID as FISH, recordable } from '../src/activities/fishing/fishloot.js';
import { giveAward } from '../src/economy/actions.js';
import { regionName } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, writeSave } from './save.js';
import { locate } from './courier.js';
import { syncCredits } from './transcript.js';
import { grantPiece } from './econ.js';
import { PIECE } from '../src/player/cosmeticdata.js';

const TRIES = 4;
const OPS = new Set(['check', 'talk']);
/** How far (m) under a realm spot's floor a fix still counts as on its level. */
const SLACK = 1.5;

/** Whether quests are open to this account: QUESTS on, or a staff account while it is off. */
export async function questsOpen(env, accountId) {
  if (env.QUESTS === '1') return true;
  return !!(await env.DB.prepare('SELECT role FROM accounts WHERE id = ?').bind(accountId).first('role'));
}

/** An account's quest state from player_stats: { step, base, at } (step 0 and no base before it starts). */
export async function stateOf(env, accountId, id) {
  const k = statKeys(id);
  const { results } = await env.DB.prepare('SELECT stat, n FROM player_stats WHERE account_id = ? AND stat IN (?, ?, ?)').bind(accountId, k.step, k.base, k.at).all();
  const by = Object.fromEntries(results.map((r) => [r.stat, r.n]));
  return { step: by[k.step] || 0, base: by[k.base] ?? null, at: by[k.at] || 0 };
}

/** A server-raised fact for an account, now: recordable catches (the fishbook), Courier deliveries, fares, Marketplace listings. */
export async function factOf(env, accountId, fact) {
  if (fact === 'fish') {
    const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first();
    let n = 0;
    for (const [sp, e] of Object.entries((row ? economyOf(stored(row)) : null)?.fishbook?.species || {})) if (recordable(FISH[sp]) && e?.n > 0) n += e.n;
    return n;
  }
  if (fact === 'del' || fact === 'bus') return (await env.DB.prepare('SELECT n FROM player_stats WHERE account_id = ? AND stat = ?').bind(accountId, fact).first('n')) || 0;
  if (fact === 'listed') return (await env.DB.prepare('SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ?').bind(accountId).first('n')) || 0;
  throw new Error('unknown fact ' + fact);
}

/**
 * Advances quest `q` from step `from` to from + 1 for an account, once: the steps-done row moves only while it still
 * reads `from`, and only then are the next step's base fact and start written. Answers whether this call advanced it.
 */
async function advance(env, accountId, q, from, now) {
  const k = statKeys(q.id), next = q.steps[from + 1];
  const base = next?.kind === 'fact' ? await factOf(env, accountId, next.fact) : 0;
  const move = from === 0
    ? env.DB.prepare('INSERT INTO player_stats (account_id, stat, n) VALUES (?, ?, 1) ON CONFLICT (account_id, stat) DO NOTHING').bind(accountId, k.step)
    : env.DB.prepare('UPDATE player_stats SET n = ? WHERE account_id = ? AND stat = ? AND n = ?').bind(from + 1, accountId, k.step, from);
  const put = (stat, n) => env.DB.prepare('INSERT INTO player_stats (account_id, stat, n) SELECT ?1, ?2, ?3 WHERE (SELECT n FROM player_stats WHERE account_id = ?1 AND stat = ?4) = ?5 ON CONFLICT (account_id, stat) DO UPDATE SET n = excluded.n')
    .bind(accountId, stat, n, k.step, from + 1);
  const [moved] = await env.DB.batch([move, put(k.base, base), put(k.at, now)]);
  return moved.meta.changes === 1;
}

/** Grants the quest's piece (server/econ.js grantPiece, once per key) while it is a quest piece in the catalog; answers whether it is held. */
async function givePiece(env, accountId, q, now) {
  const r = q.reward?.piece;
  if (!r || PIECE[r.id]?.src !== 'quest') return false;
  for (let i = 0; i < TRIES; i++) if (await grantPiece(env, accountId, r.key, r.id, {}, now)) return true;
  throw new HttpError(409, 'busy');
}

/** Puts the quest's reward award in the backpack (giveAward refuses a second copy), with the save's optimistic retries. */
async function reward(env, accountId, q, now) {
  const item = q.reward?.award;
  if (!item) return;
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data);
    if (!giveAward(s, { ...item, d: now }, now)) return;
    putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now)) return;
  }
  throw new HttpError(409, 'busy');
}

/**
 * Whether the fix is at spot p: in its hub zone (none for an outside spot), within r on x and z, and at or above a
 * floor: the step's own (Skyline's roof), else for a realm spot its level less SLACK.
 */
function near(fix, p, floor) {
  if (!p || fix.x == null || (fix.zone ?? null) !== (p.realm ?? null) || Math.hypot(fix.x - p.x, fix.z - p.z) > p.r) return false;
  const low = floor ?? (p.realm ? p.y - SLACK : null);
  return low == null || (fix.y != null && fix.y >= low);
}

/** Whether the account has company for a 'crew' step: a party member in the same hub, or an arrival on their invite link since `since`. */
async function crewOf(env, accountId, fix, since) {
  const arrived = await env.DB.prepare('SELECT 1 AS y FROM invite_arrivals a JOIN invites i ON i.token = a.token WHERE i.account_id = ? AND a.account_id != ? AND a.created_at >= ? LIMIT 1')
    .bind(accountId, accountId, since).first('y');
  if (arrived) return true;
  return !!(await env.REGION.get(env.REGION.idFromName(regionName(fix.room))).crew(accountId).catch(() => false));
}

/** Whether the current step passes now. Throws the placement errors (no_fix, ambiguous) for a step that needs a place. */
async function passes(env, accountId, step, st, op, now) {
  if (step.kind === 'fact') return (await factOf(env, accountId, step.fact)) - (st.base ?? Infinity) >= step.n;
  if ((step.kind === 'talk' || step.kind === 'crew') && op !== 'talk') return false;
  const fix = await locate(env, accountId, now);
  if (!near(fix, placeOf(step), step.floor)) return false;
  return step.kind !== 'crew' || crewOf(env, accountId, fix, st.at);
}

const view = (q, st) => ({ id: q.id, step: st.step, done: st.step >= q.steps.length });

/** GET /api/quests. */
export async function getQuests(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  if (!(await questsOpen(env, accountId))) return json({ off: true }, 200, { 'Cache-Control': 'no-store' });
  const out = [];
  for (const q of QUESTS) {
    const st = await stateOf(env, accountId, q.id);
    if (st.step >= q.steps.length) await givePiece(env, accountId, q, now).catch(() => false);
    out.push(view(q, st));
  }
  return json({ quests: out }, 200, { 'Cache-Control': 'no-store' });
}

/** POST /api/quests { id, op }: settles the current step; answers the quest's view and `passed`, the step index it just passed, if any. */
export async function postQuests(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const q = Object.hasOwn(QUEST, body?.id) ? QUEST[body.id] : null;
  if (!q || !OPS.has(body.op)) throw new HttpError(400, 'bad_request');
  if (!(await questsOpen(env, accountId))) throw new HttpError(403, 'off');
  const st = await stateOf(env, accountId, q.id);
  const step = q.steps[st.step];
  if (!step || !(await passes(env, accountId, step, st, body.op, now))) return json(view(q, st));
  if (st.step === q.steps.length - 1) {
    await reward(env, accountId, q, now);
    await givePiece(env, accountId, q, now);
  }
  if (!(await advance(env, accountId, q, st.step, now))) return json(view(q, await stateOf(env, accountId, q.id)));
  const out = { ...view(q, { step: st.step + 1 }), passed: st.step };
  if (out.done) {
    const t = await syncCredits(env, accountId, now);
    out.xp = t.xp;
    out.level = t.level;
  }
  return json(out);
}
