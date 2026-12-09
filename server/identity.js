import { PROGRAM, PRONOUNS, STANDINGS, pronounTag } from '../src/player/campusidentity.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';

const WEEK = 7 * 86400000;
const empty = { standing: null, program: null, pronouns: null, chosen: 0, revision: 0, nextChange: 0 };
const valid = (v, options) => v === null || (typeof v === 'string' && Object.hasOwn(options, v));
const same = (a, b) => a.program === b.program && a.standing === b.standing && a.pronouns === b.pronouns;
const read = async (env, id) => await env.DB.prepare('SELECT standing, program, pronouns, chosen, revision, next_change AS nextChange FROM campus_identity WHERE account_id=?').bind(id).first() || empty;

export async function profileIdentity(env, id) {
  let row;
  try { row = await read(env, id); }
  catch (err) {
    if (/no such table: campus_identity/i.test(String(err))) return {};
    throw err;
  }
  const { standing, program } = row, pronouns = pronounTag(row.pronouns);
  return standing || program || pronouns ? { identity: { ...(standing && { standing }), ...(program && { program }), ...(pronouns && { pronouns }) } } : {};
}

export async function identity(request, env) {
  const { accountId } = await requireSession(env, request);
  const old = await read(env, accountId);
  if (request.method === 'GET') return json(old);
  const body = await readJson(request);
  const b = body && typeof body === 'object' && { ...body, pronouns: body.pronouns === undefined ? old.pronouns : body.pronouns };
  if (!b || !valid(b.standing, STANDINGS) || !valid(b.program, PROGRAM) || !valid(b.pronouns, PRONOUNS) || !Number.isSafeInteger(b.revision) || b.revision < 0)
    throw new HttpError(400, 'bad_identity');
  if (same(old, b)) return json(old);
  if (old.revision !== b.revision) throw new HttpError(409, 'stale_identity', { identity: old });
  const edit = ((old.chosen & 1) && b.standing !== old.standing) || ((old.chosen & 2) && b.program !== old.program);
  const now = Date.now();
  if (edit && old.nextChange > now) throw new HttpError(429, 'identity_cooldown', { identity: old });
  const next = { standing: b.standing, program: b.program, pronouns: b.pronouns, revision: old.revision + 1,
    chosen: old.chosen | (b.standing ? 1 : 0) | (b.program ? 2 : 0), nextChange: edit ? now + WEEK : old.nextChange };
  const values = [next.standing, next.program, next.pronouns, next.revision, next.chosen, next.nextChange, accountId];
  const write = old.revision
    ? env.DB.prepare('UPDATE campus_identity SET standing=?,program=?,pronouns=?,revision=?,chosen=?,next_change=? WHERE account_id=? AND revision=?').bind(...values, old.revision)
    : env.DB.prepare('INSERT INTO campus_identity (standing,program,pronouns,revision,chosen,next_change,account_id) VALUES (?,?,?,?,?,?,?) ON CONFLICT(account_id) DO NOTHING').bind(...values);
  if ((await write.run()).meta.changes) return json(next);
  const current = await read(env, accountId);
  if (same(current, b)) return json(current);
  throw new HttpError(409, 'stale_identity', { identity: current });
}
