// Dorm visits over HTTP (VISIT in src/net/protocol.js): the Worker checks who the two accounts are to each other
// (friends or one party, no block either way, no ban) and the owner's unit's Region (server/sharedroom.js) checks and
// holds everything else. Every call answers 200 with { ok: true, ... } or { ok: false, err }.
import { HOME_ROOM, unitRoom, regionName, cleanCode, passRoom } from '../src/net/protocol.js';
import { json, readJson } from './http.js';
import { requireSession, loadAccount, activeBan } from './session.js';
import { ensureCode, presence, blockedEither, areFriends } from './social.js';
import { ensureName } from './names.js';
import { visitsOn, homeOf } from './sharedroom.js';
import { regionOf } from './rt.js';

const no = (err) => json({ ok: false, err });
const unit = (env, account) => env.REGION.get(env.REGION.idFromName(regionName(unitRoom(account))));

/** The other account a call names by friend code, or null (no such code, or the caller's own). */
async function other(env, me, raw) {
  const code = cleanCode(raw);
  const row = code && (await env.DB.prepare('SELECT id, code FROM accounts WHERE code = ?').bind(code).first());
  return row && row.id !== me ? row : null;
}

/**
 * What the host's party says of a guest: 2 when both are in one party, 1 when the host has a party without them, else 0.
 * Parties are per room (server/party.js): the host's is in the shared room they last played in, which Presence
 * remembers while they sit in their unit, and the guest's room is asked too. Never throws.
 */
async function partied(env, host, guest) {
  try {
    const [mine, theirs] = await Promise.all([presence(env).partyRoom(host), presence(env).partyRoom(guest)]);
    let best = 0;
    for (const room of new Set([mine, theirs])) if (room && !room.startsWith(HOME_ROOM)) best = Math.max(best, await regionOf(env, room).partied(host, guest));
    return best;
  } catch (err) {
    console.error('visit party', String(err));
    return 0;
  }
}

const QS = (n) => Array(n).fill('?').join(', ');

const HANDLERS = {
  /** { code }: the owner, in their own room with a live key, invites a friend or party member. */
  async invite(env, me, body, now) {
    const them = await other(env, me, body?.code);
    if (!them) return no('not_found');
    if ((await blockedEither(env, me, them.id)) || (await activeBan(env, them.id, now))) return no('blocked');
    if (!(await areFriends(env, me, them.id))) {
      const party = await partied(env, me, them.id);
      if (party < 2) return no(party ? 'not_party' : 'not_friend');
    }
    return json(await unit(env, me).visitInvite({ account: them.id, code: them.code }, await homeOf(env, me, now)));
  },
  /**
   * The caller's party as a host may invite from it: the other members, [[code, name, on]] (on: in the party's room now),
   * without anyone blocked either way or banned. Empty with no party.
   */
  async party(env, me, body, now) {
    const at = await presence(env).rosterRoom(me, now);
    if (at.rate) return no('rate');
    const rows = at.room && !at.room.startsWith(HOME_ROOM) ? (await regionOf(env, at.room).partyRoster(me)) ?? [] : [];
    if (!rows.length) return json({ ok: true, members: [] });
    const ids = rows.map((r) => r[0]);
    const [blocks, bans] = await env.DB.batch([
      env.DB.prepare(`SELECT account_id AS a, blocked_id AS b FROM blocks WHERE (account_id = ? AND blocked_id IN (${QS(ids.length)})) OR (blocked_id = ? AND account_id IN (${QS(ids.length)}))`).bind(me, ...ids, me, ...ids),
      env.DB.prepare(`SELECT account_id AS a FROM bans WHERE kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) AND account_id IN (${QS(ids.length)})`).bind(now, ...ids),
    ]);
    const hidden = new Set([...blocks.results.flatMap((r) => [r.a, r.b]), ...bans.results.map((r) => r.a)]);
    return json({ ok: true, members: rows.filter((r) => !hidden.has(r[0])).map(([, code, name, on]) => [code, name, on]) });
  },
  /** { code }: asks a friend to have the caller over; the friend's accept is an invite. */
  async ask(env, me, body) {
    const them = await other(env, me, body?.code);
    if (!them) return no('not_found');
    if (await blockedEither(env, me, them.id)) return no('blocked');
    if (!(await areFriends(env, me, them.id))) return no('not_friend');
    const code = await ensureCode(env, me);
    return json(await unit(env, them.id).visitAsk({ account: me, code, name: await ensureName(env, me, (await loadAccount(env, me))?.name) }));
  },
  /** { id }: takes up an invite. The id carries its room's Region id after 16 hex of nonce. */
  async go(env, me, body) {
    const id = body?.id, stub = typeof id === 'string' && /^[0-9a-f]{80}$/.test(id) ? regionOf(env, passRoom(id.slice(16))) : null;
    return stub ? json(await stub.visitGo(id, me)) : no('expired');
  },
  /** { code }: the owner puts a guest out. */
  async remove(env, me, body) {
    const them = await other(env, me, body?.code);
    if (!them) return no('not_found');
    return (await unit(env, me).visitRemove(them.id, 'removed')) ? json({ ok: true }) : no('not_here');
  },
};

/** POST /api/visit/<op>; party takes no body. */
export const visit = (op) => async (request, env) => {
  const { accountId } = await requireSession(env, request);
  const body = op === 'party' ? null : await readJson(request);
  if (!visitsOn(env)) return no('off');
  return HANDLERS[op](env, accountId, body, Date.now());
};

/** A block between two accounts was made (server/social.js): each is put out of the other's room and loses its invite there. Never throws. */
export async function visitBlocked(env, a, b) {
  if (!visitsOn(env)) return;
  await Promise.all([unit(env, a).visitRemove(b, 'blocked'), unit(env, b).visitRemove(a, 'blocked')]).catch((err) => console.error('visit block', String(err)));
}
