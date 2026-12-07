// Rare sky events staff force for tests and demos (core/gametime.js forceSky), over the seeded schedule every client
// and the Worker derive from the clock. The windows live in D1 (sky_events) so every isolate agrees: forcedSky() keeps
// them a few seconds per isolate and hands them to forceSky, so POST /api/econ's fishing conditions see them; POST
// /api/session sends them to the client, and the trigger itself goes to every room as a forced feed line.
import { SKY } from '../src/core/skydata.js';
import { forceSky, sunHeightAt } from '../src/core/gametime.js';
import { HttpError, json, readJson } from './http.js';
import { requireRole, audit } from './staff.js';
import { broadcast } from './news.js';

const KEEP = 10000, MINUTE = 60000;
const noTable = (e) => /no such table/i.test(String(e?.message || e));
let cache = { at: -Infinity, list: [] };

/** The forced windows that end after `now` - SKY.forcedMax ([{ id, start, end }]), read at most every KEEP ms per isolate and set with forceSky. Never throws. */
export async function forcedSky(env, now = Date.now()) {
  if (now - cache.at < KEEP) return cache.list;
  let list = cache.list;
  try {
    const { results } = await env.DB.prepare('SELECT id, start, end FROM sky_events WHERE end > ? ORDER BY start DESC LIMIT 8').bind(now - SKY.forcedMax).all();
    list = results.map((r) => ({ id: r.id, start: r.start, end: r.end }));
  } catch (e) {
    if (!noTable(e)) console.error('sky', e);
  }
  cache = { at: now, list };
  forceSky(list);
  return list;
}

/** The first minute from `now` the sun is down for a night event (below SKY.dark now and SKY.settle later), within two game days; else now. */
function nextDark(now) {
  for (let t = now; t < now + 40 * MINUTE; t += MINUTE) if (sunHeightAt(t) < SKY.dark && sunHeightAt(t + SKY.settle) < SKY.dark) return t;
  return now;
}

/** GET /api/admin/sky (admin): the forced windows still in force or ahead, newest first. */
export async function adminSky(request, env, now = Date.now()) {
  await requireRole(request, env, 'admin');
  cache.at = -Infinity;
  return json({ now, forced: (await forcedSky(env, now)).filter((w) => w.end > now) });
}

/**
 * POST /api/admin/sky (admin: the ADMIN_KEY or an admin's session): { id, mins?, start?, off? }. Forces a window of
 * kind `id` (meteors, aurora, bioglow, snowfall) for `mins` minutes (default 20, at most SKY.forcedMax) from `start`
 * (ms, an ISO time, or 'dark' for the next time the sun is down; default now), announced in every room like a
 * scheduled one; { id, off: true } ends that kind's forced windows now. Answers { forced } with the window(s).
 */
export async function adminSkyPost(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'admin');
  const body = await readJson(request);
  const id = typeof body?.id === 'string' && Object.hasOwn(SKY.events, body.id) ? body.id : null;
  if (!id) throw new HttpError(400, 'bad_id');
  let out;
  if (body.off === true) {
    const { results } = await env.DB.prepare('UPDATE sky_events SET end = ? WHERE id = ? AND end > ? RETURNING id, start, end').bind(now, id, now).all();
    out = results.map((r) => ({ id: r.id, start: Math.min(r.start, now - 1), end: now }));
  } else {
    const mins = body.mins === undefined ? 20 : body.mins;
    if (!Number.isInteger(mins) || mins < 1 || mins * MINUTE > SKY.forcedMax) throw new HttpError(400, 'bad_mins');
    const start = body.start === undefined ? now : body.start === 'dark' ? nextDark(now) : typeof body.start === 'string' ? Date.parse(body.start) : body.start;
    if (!Number.isSafeInteger(start) || start < now - SKY.forcedMax || start > now + 7 * 24 * 60 * MINUTE) throw new HttpError(400, 'bad_start');
    out = [{ id, start, end: start + mins * MINUTE }];
    await env.DB.prepare('INSERT OR REPLACE INTO sky_events (id, start, end, actor, at) VALUES (?, ?, ?, ?, ?)').bind(id, start, out[0].end, actor.id, now).run();
  }
  await audit(env, actor, 'sky', null, { id, off: body.off === true, windows: out }, now);
  cache.at = -Infinity;
  await forcedSky(env, now);
  const sent = Promise.all(out.map((w) => broadcast(env, { kind: 'sky', id: w.id, start: w.start, end: w.end, forced: 1, ...(body.off === true ? { off: 1 } : {}) })));
  if (env.defer) env.defer(sent);
  else await sent;
  return json({ forced: out });
}
