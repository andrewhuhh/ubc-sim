// WebRTC connection telemetry: game sessions post how their voice peer connections went (src/net/rtcstats.js), and an
// admin query counts them by outcome and path, so failures behind NATs and TURN use are visible. Rate-limited per IP
// (PERF_LIMIT); nothing that names a player or an address is stored.
import { HttpError, json, readJson } from './http.js';
import { requireAdmin } from './posters.js';

export const RTC = { maxEntries: 20, maxMs: 600000, keepDays: 30, prune: 0.02 };
const DEVS = new Set(['desktop', 'touch']);
const KINDS = new Set(['prox', 'party', 'call']);
const EVENTS = new Set(['up', 'fail', 'lost', 'back', 'drop']);
const CANDS = new Set(['host', 'srflx', 'prflx', 'relay']);
const PROTOS = new Set(['udp', 'tcp', 'tls']);
const pick = (set, v) => (set.has(v) ? v : '');
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const gathered = (v) => (Array.isArray(v) ? [...new Set(v.filter((c) => CANDS.has(c)))].sort().join(',') : '');

/** POST /api/rtc { sha, dev, events: [{ k, e, ms, l, r, p, rp, turn, g: [candidate types], rtt }] }: stores up to 20 events. */
export async function postRtc(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.PERF_LIMIT && !(await env.PERF_LIMIT.limit({ key: ip })).success) throw new HttpError(429, 'rate_limited');
  const body = await readJson(request);
  const sha = /^[0-9a-f]{7,40}$/.test(body?.sha) ? body.sha.slice(0, 12) : 'dev';
  const dev = DEVS.has(body?.dev) ? body.dev : 'desktop';
  if (!Array.isArray(body?.events) || !body.events.length || body.events.length > RTC.maxEntries) throw new HttpError(400, 'bad_events');
  const now = Date.now(), rows = [];
  for (const e of body.events) {
    if (!KINDS.has(e?.k) || !EVENTS.has(e.e)) continue;
    rows.push([now, sha, dev, e.k, e.e, int(e.ms, 0, RTC.maxMs) ?? 0, pick(CANDS, e.l), pick(CANDS, e.r), pick(PROTOS, e.p), pick(PROTOS, e.rp), e.turn ? 1 : 0, gathered(e.g), int(e.rtt, 0, 10000)]);
  }
  if (!rows.length) throw new HttpError(400, 'bad_events');
  const insert = env.DB.prepare('INSERT INTO rtc_reports (at, sha, dev, kind, ev, ms, local, remote, proto, relay, turn, gathered, rtt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const batch = rows.map((r) => insert.bind(...r));
  if (Math.random() < RTC.prune) batch.push(env.DB.prepare('DELETE FROM rtc_reports WHERE at < ?').bind(now - RTC.keepDays * 864e5));
  await env.DB.batch(batch);
  return json({ ok: true, stored: rows.length }, 201);
}

/**
 * GET /api/admin/rtc?days=7[&sha=..][&by=outcome|path|turn|dev]: events in the window grouped by kind and outcome, by the
 * candidate path a connection used (local/remote types, transport, TURN transport), by whether TURN was offered and
 * which candidate types were gathered, or by device; with counts, mean ms and mean round trip.
 */
export async function adminRtc(request, env) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(RTC.keepDays, Number(q.get('days')) || 7));
  const by = { outcome: "kind || ' ' || ev", path: "kind || ' ' || ev || ' ' || local || '/' || remote || ' ' || proto || (CASE relay WHEN '' THEN '' ELSE ' turn-' || relay END)", turn: "kind || ' ' || ev || ' turn=' || turn || ' gathered=' || gathered", dev: "dev || ' ' || kind || ' ' || ev" }[q.get('by') || 'outcome'];
  if (!by) throw new HttpError(400, 'bad_by');
  const sha = q.get('sha'), args = [Date.now() - days * 864e5];
  if (sha) args.push(sha);
  const where = ' FROM rtc_reports WHERE at >= ?' + (sha ? ' AND sha = ?' : '');
  const { results } = await env.DB.prepare('SELECT ' + by + ' AS k, COUNT(*) AS n, ROUND(AVG(ms)) AS ms, ROUND(AVG(rtt)) AS rtt' + where + ' GROUP BY k ORDER BY n DESC LIMIT 100').bind(...args).all();
  const all = await env.DB.prepare('SELECT COUNT(*) AS n' + where).bind(...args).first();
  return json({ days, by: q.get('by') || 'outcome', events: all.n, rows: results });
}
