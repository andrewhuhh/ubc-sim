import { BY_ID, lengthOf, rarityOf, recordable } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { HttpError, json } from './http.js';
import { requireSession } from './session.js';
import { generatedName } from '../src/net/autoname.js';

/** A spot's records, in the order the signboard shows them. */
export const RECORDS = ['big', 'small', 'rare'];

/**
 * Offers landed catches (server lines: id, kg, shiny, zone) to their spots' records. A row is replaced only when the
 * catch beats it, so a slower tie never takes a record. Called by POST /api/econ after the save holding the catch.
 */
export async function recordFish(env, accountId, lines, now = Date.now()) {
  const kept = lines.filter((l) => ZONES[l.zone] && recordable(BY_ID[l.id]) && l.kg > 0);
  if (!kept.length) return;
  const put = env.DB.prepare(`INSERT INTO fish_records (zone, kind, account_id, item, kg, shiny, score, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(zone, kind) DO UPDATE SET account_id = excluded.account_id, item = excluded.item, kg = excluded.kg, shiny = excluded.shiny, score = excluded.score, at = excluded.at
    WHERE excluded.score > fish_records.score`);
  await env.DB.batch(kept.flatMap((l) => {
    const score = { big: l.kg, small: -l.kg, rare: rarityOf(BY_ID[l.id], !!l.shiny) };
    return RECORDS.map((kind) => put.bind(l.zone, kind, accountId, l.id, l.kg, l.shiny ? 1 : 0, score[kind], now));
  }));
}

/**
 * GET /api/fish/records?zone=id: the spot's largest, smallest and rarest catch, each { name, id, kg, cm, shiny, at,
 * me } or null, with the holder's current name.
 */
export async function fishRecords(request, env) {
  const zone = new URL(request.url).searchParams.get('zone') || '';
  if (!ZONES[zone]) throw new HttpError(400, 'bad_zone');
  const { accountId } = await requireSession(env, request);
  const { results } = await env.DB.prepare('SELECT r.kind, r.account_id, r.item, r.kg, r.shiny, r.at, a.name FROM fish_records r LEFT JOIN accounts a ON a.id = r.account_id WHERE r.zone = ?').bind(zone).all();
  const out = { zone };
  for (const kind of RECORDS) {
    const r = results.find((x) => x.kind === kind), it = r && BY_ID[r.item];
    out[kind] = it ? { name: r.name || generatedName(r.account_id), id: r.item, kg: r.kg, cm: lengthOf(it, r.kg), shiny: !!r.shiny, at: r.at, me: r.account_id === accountId } : null;
  }
  return json(out, 200, { 'Cache-Control': 'no-store' });
}
