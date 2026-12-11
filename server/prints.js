// Poster prints for residence rooms (AGA-459): a print shows one of the account's own poster designs (server/posters.js)
// on a wall of its room, as a decor piece (decordata.js PRINT_PIECE) that names the poster by its row id. Only these
// routes add or drop one, so a print always names a poster the server checked: the account's own, still live (neither
// hidden by reports nor removed by review) and with its image. Each print counts in the row's `keep` (migration 0053),
// which keeps the image past the poster's week on campus. The client draws a print's face from GET /api/posters/:id,
// which stops serving it the moment moderation hides or removes the poster, so the print goes blank everywhere.
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave } from './save.js';
import { postersOpen } from './posters.js';
import { apply, posterId } from '../src/economy/actions.js';
import { PRINTQ } from '../src/net/protocol.js';
import { printsSold } from './market.js';

const TRIES = 4;
/** Most of the account's posters one list answers with. */
const LIST_MAX = 12;

const closed = () => new HttpError(404, 'not_found');

/** GET /api/home/prints: the account's posters a print can show (live, with an image), newest first, each with the prints of it sold on the Marketplace of its edition: { posters: [{ id, at, sold, of }] }. */
export async function listPrints(request, env) {
  if (!postersOpen(env)) throw closed();
  const { accountId } = await requireSession(env, request);
  const { results } = await env.DB.prepare("SELECT id, created_at FROM posters WHERE account_id = ? AND status = 'live' AND image IS NOT NULL ORDER BY created_at DESC LIMIT ?")
    .bind(accountId, LIST_MAX).all();
  const sold = await Promise.all(results.map((r) => printsSold(env, r.id).catch(() => 0)));
  return json({ posters: results.map((r, i) => ({ id: r.id, at: r.created_at, sold: sold[i], of: PRINTQ.edition })) });
}

/** Runs a trusted print act on the account's save and writes it with `also` (statements that run only if the save write lands). */
async function printAct(env, accountId, act, also, now) {
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data), r = apply(s, act, { now, server: true, trusted: true });
    if (!r.ok) throw new HttpError(409, r.err);
    putEconomy(data, s);
    if (!(await writeSave(env, accountId, row?.version ?? 0, data, now, also(r)))) continue;
    return json({ ...r, from: row?.version ?? 0, version: (row?.version ?? 0) + 1, sections: ownedOf(data) });
  }
  throw new HttpError(409, 'busy');
}

/** POST /api/home/prints { poster }: adds a print of one of the account's own live posters to its home, packed away (economy/actions.js printadd). */
export async function addPrint(request, env, now = Date.now()) {
  if (!postersOpen(env)) throw closed();
  const { accountId } = await requireSession(env, request);
  const poster = posterId((await readJson(request))?.poster);
  if (!poster) throw new HttpError(400, 'bad_poster');
  const row = await env.DB.prepare("SELECT 1 FROM posters WHERE id = ? AND account_id = ? AND status = 'live' AND image IS NOT NULL").bind(poster, accountId).first();
  if (!row) throw new HttpError(404, 'not_found');
  return printAct(env, accountId, { t: 'printadd', poster }, () => [env.DB.prepare('UPDATE posters SET keep = keep + 1 WHERE id = ? AND changes() = 1').bind(poster)], now);
}

/** POST /api/home/prints/drop { i }: throws print i out of the home (economy/actions.js printdrop). */
export async function dropPrint(request, env, now = Date.now()) {
  if (!postersOpen(env)) throw closed();
  const { accountId } = await requireSession(env, request);
  const { i } = (await readJson(request)) || {};
  return printAct(env, accountId, { t: 'printdrop', i }, (r) => [env.DB.prepare('UPDATE posters SET keep = MAX(keep - 1, 0) WHERE id = ? AND changes() = 1').bind(r.poster)], now);
}
