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

/** Whether two accounts are in one party in the shared room `a` plays in now (parties are per room, server/party.js). Never throws. */
async function partied(env, a, b) {
  try {
    const room = (await presence(env).where(a))?.room;
    return !!room && !room.startsWith(HOME_ROOM) && (await regionOf(env, room).partied(a, b));
  } catch (err) {
    console.error('visit party', String(err));
    return false;
  }
}

const HANDLERS = {
  /** { code }: the owner, in their own room with a live key, invites a friend or party member. */
  async invite(env, me, body, now) {
    const them = await other(env, me, body?.code);
    if (!them) return no('not_found');
    if ((await blockedEither(env, me, them.id)) || (await activeBan(env, them.id, now))) return no('blocked');
    if (!(await areFriends(env, me, them.id)) && !(await partied(env, them.id, me))) return no('not_friend');
    return json(await unit(env, me).visitInvite({ account: them.id, code: them.code }, await homeOf(env, me, now)));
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

/** POST /api/visit/<op>. */
export const visit = (op) => async (request, env) => {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  if (!visitsOn(env)) return no('off');
  return HANDLERS[op](env, accountId, body, Date.now());
};

/** A block between two accounts was made (server/social.js): each is put out of the other's room and loses its invite there. Never throws. */
export async function visitBlocked(env, a, b) {
  if (!visitsOn(env)) return;
  await Promise.all([unit(env, a).visitRemove(b, 'blocked'), unit(env, b).visitRemove(a, 'blocked')]).catch((err) => console.error('visit block', String(err)));
}
