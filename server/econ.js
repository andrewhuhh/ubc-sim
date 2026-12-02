import { ECON } from '../src/net/protocol.js';
import { apply } from '../src/economy/actions.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave, logAnomaly } from './save.js';

const TRIES = 4, CIDS = 16;

/**
 * POST /api/econ: applies a device's queued economy actions in order with the server's clock and meters,
 * and answers with the resulting OWNED keys, in their sections. Each act carries an increasing number `n` per `cid`;
 * an act at or below the last number taken from that cid is a replay and is skipped, so a retried or
 * resent batch never applies twice. A refused act (not enough money, an unknown item) is skipped too.
 */
export async function econ(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const cid = typeof body?.cid === 'string' && new RegExp('^[\\w-]{1,' + ECON.cidMax + '}$').test(body.cid) ? body.cid : null;
  const acts = Array.isArray(body?.acts) ? body.acts : null;
  if (!cid || !acts || acts.length > ECON.actsMax || acts.some((a) => !a || typeof a !== 'object' || !Number.isSafeInteger(a.n))) throw new HttpError(400, 'bad_actions');
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const from = row?.version ?? 0;
    const data = row ? stored(row) : { v: 2, sections: {} };
    const book = (data.econ ||= { meter: {}, seen: {} });
    const s = economyOf(data);
    let seen = book.seen[cid]?.n ?? 0;
    const results = [], odd = [];
    const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    for (const a of acts) {
      if (a.n <= seen) { results.push({ n: a.n, dup: true }); continue; }
      seen = a.n;
      const { items, seed, ...r } = apply(s, a, { now, meter: book.meter, rand });
      results.push({ n: a.n, ...r });
      if (r.clipped || (!r.ok && !['funds', 'too_soon', 'full'].includes(r.err))) odd.push({ t: a.t, src: a.src, err: r.err, want: a.c, got: r.c });
    }
    book.seen[cid] = { n: seen, at: now };
    const cids = Object.entries(book.seen).sort((x, y) => y[1].at - x[1].at);
    if (cids.length > CIDS) book.seen = Object.fromEntries(cids.slice(0, CIDS));
    putEconomy(data, s);
    if (!(await writeSave(env, accountId, from, data, now))) continue;
    if (odd.length) await logAnomaly(env, accountId, { kind: 'econ', detail: odd.slice(0, 20) }, now);
    return json({ version: from + 1, from, seen, sections: ownedOf(data), results });
  }
  throw new HttpError(409, 'busy');
}
