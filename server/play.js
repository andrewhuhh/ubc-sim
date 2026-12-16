// Play samples (src/core/playsample.js, migration 0049): a quarter of sessions post a summary of each minute of play,
// with frame times, CPU work, GPU time, triangles and draw calls, what the player did, where and how many people were
// around. Rate-limited per IP (PLAY_LIMIT); nothing that names a player is stored: no account, IP or user agent.
// GET /api/admin/play sums them per group to tell triangles from CPU work or fill.
import { HttpError, json, readJson } from './http.js';
import { requireAdmin } from './staff.js';

export const PLAY = { maxSamples: 20, keepDays: 30, prune: 0.02, minWall: 10000, maxWall: 180000 };
const TIERS = new Set(['low', 'medium', 'high', 'ultra', '?']);
const DEVS = new Set(['desktop', 'touch']);
const STATES = new Set(['walk', 'still', 'drive', 'ride', 'ui']);
const CROWDS = new Set(['0', '1-5', '6-20', '21+']);
const LOC = /^(outdoors|interior:[\w-]{1,40})$/;
const TEXT = /^[\w .:/@#$<>()[\]{}+\-=,|]{0,80}$/;
const text = (v, max) => (typeof v === 'string' && TEXT.test(v) ? v.slice(0, max) : '');
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const pct100 = (v) => (Number.isFinite(v) ? Math.max(10, Math.min(100, Math.round(v))) : null);
const ms = (v, hi) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.round(v * 10) / 10)) : null);
const BY = { tier: "tier || CASE lean WHEN 1 THEN ' lean' ELSE '' END", gpu: 'gpu', dev: 'dev', loc: 'loc', state: 'state', sha: 'sha', crowd: 'crowd' };
const COLS = ['at', 'sha', 'tier', 'lean', 'dev', 'gpu', 'frames', 'wall', 'ft50', 'ft95', 'ftmax', 'over33', 'over50', 'over100', 'work', 'gpu50', 'tris50', 'tris95', 'calls50', 'calls95', 'programs', 'textures', 'geometries', 'state', 'loc', 'crowd', 'scale', 'scale_min'];

/** One sample as the row's values after the session fields, or null when it is unusable (no frames or under 10 s of play). */
function clean(s) {
  const wall = int(s?.wall, 0, PLAY.maxWall), frames = int(s?.frames, 0, 100000);
  if (!frames || wall == null || wall < PLAY.minWall) return null;
  const over = (v) => int(v, 0, frames) ?? 0;
  return [
    frames, wall, ms(s.ft50, 60000) ?? 0, ms(s.ft95, 60000) ?? 0, ms(s.ftmax, 60000) ?? 0, over(s.over33), over(s.over50), over(s.over100),
    int(s.work, 0, wall) ?? 0, s.gpu50 == null ? null : ms(s.gpu50, 1000),
    int(s.tris50, 0, 1e8) ?? 0, int(s.tris95, 0, 1e8) ?? 0, int(s.calls50, 0, 1e5) ?? 0, int(s.calls95, 0, 1e5) ?? 0,
    int(s.programs, 0, 10000) ?? 0, int(s.textures, 0, 100000) ?? 0, int(s.geometries, 0, 1e6) ?? 0,
    STATES.has(s.state) ? s.state : 'still', typeof s.loc === 'string' && LOC.test(s.loc) ? s.loc : 'outdoors', CROWDS.has(s.crowd) ? s.crowd : '0',
    pct100(s.scale), pct100(s.scaleMin),
  ];
}

/** POST /api/play { sha, tier, lean, dev, gpu, samples: [{ frames, wall, ft50, ft95, ftmax, over33, over50, over100, work, gpu50, tris50, tris95, calls50, calls95, programs, textures, geometries, state, loc, crowd, scale, scaleMin }] }: stores up to 20 samples. */
export async function postPlay(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.PLAY_LIMIT && !(await env.PLAY_LIMIT.limit({ key: ip })).success) throw new HttpError(429, 'rate_limited');
  const body = await readJson(request);
  if (!Array.isArray(body?.samples) || !body.samples.length || body.samples.length > PLAY.maxSamples) throw new HttpError(400, 'bad_samples');
  const now = Date.now();
  const head = [now, /^[0-9a-f]{7,40}$/.test(body.sha) ? body.sha.slice(0, 12) : 'dev', TIERS.has(body.tier) ? body.tier : '?', body.lean === 1 || body.lean === true ? 1 : 0, DEVS.has(body.dev) ? body.dev : 'desktop', text(body.gpu, 60)];
  const rows = body.samples.map(clean).filter(Boolean);
  if (!rows.length) throw new HttpError(400, 'bad_samples');
  const insert = env.DB.prepare('INSERT INTO play_samples (' + COLS.join(', ') + ') VALUES (' + COLS.map(() => '?').join(', ') + ')');
  const batch = rows.map((r) => insert.bind(...head, ...r));
  if (Math.random() < PLAY.prune) batch.push(env.DB.prepare('DELETE FROM play_samples WHERE at < ?').bind(now - PLAY.keepDays * 864e5));
  await env.DB.batch(batch);
  return json({ ok: true, stored: rows.length }, 201);
}

/** The q quantile (nearest rank) of a list of numbers, or null when it is empty. */
export function pct(list, q) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

const pctOf = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);

/** A group's summary: per-sample percentiles are taken as the median across samples (p95 also as the 95th percentile for frame times). */
export function summarise(rows) {
  let frames = 0, wall = 0, work = 0, o33 = 0, o50 = 0;
  for (const r of rows) (frames += r.frames), (wall += r.wall), (work += r.work), (o33 += r.over33), (o50 += r.over50);
  const col = (k) => rows.map((r) => r[k]).filter((v) => v != null);
  return {
    n: rows.length, minutes: Math.round(wall / 6000) / 10, frames,
    ft: { p50: pct(col('ft50'), 0.5), p95: pct(col('ft95'), 0.5), worst: pct(col('ft95'), 0.95) },
    over33: pctOf(o33, frames), over50: pctOf(o50, frames), cpu: pctOf(work, wall),
    tris: { p50: pct(col('tris50'), 0.5), p95: pct(col('tris95'), 0.5) },
    calls: { p50: pct(col('calls50'), 0.5), p95: pct(col('calls95'), 0.5) },
    gpu50: pct(col('gpu50'), 0.5),
    scale: { p50: pct(col('scale'), 0.5), min: pct(col('scale_min'), 0.05) },
  };
}

/**
 * GET /api/admin/play?days=7&by=tier|gpu|dev|loc|state|sha|crowd: samples in the window grouped, most play first. Each group
 * has n samples, minutes of play, ft p50/p95 (medians of the samples' own) and worst (95th percentile of the samples' p95),
 * the % of frames over 33 and 50 ms, cpu (% of wall time the game frame worked), tris and calls p50/p95 gpu50 (ms) and scale (render scale %: median of the samples' mean, and the 5th percentile of their lowest; null from clients that don't send it).
 */
export async function adminPlay(request, env) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(PLAY.keepDays, Number(q.get('days')) || 7)), by = q.get('by') || 'tier';
  if (!BY[by]) throw new HttpError(400, 'bad_by');
  const { results } = await env.DB.prepare(
    'SELECT ' + BY[by] + ' AS k, frames, wall, work, over33, over50, ft50, ft95, gpu50, tris50, tris95, calls50, calls95, scale, scale_min FROM play_samples WHERE at >= ? ORDER BY at DESC LIMIT 50000',
  ).bind(Date.now() - days * 864e5).all();
  const groups = new Map();
  for (const r of results) {
    if (!groups.has(r.k)) groups.set(r.k, []);
    groups.get(r.k).push(r);
  }
  const list = [...groups].map(([k, rows]) => ({ k, ...summarise(rows) })).sort((a, b) => b.minutes - a.minutes).slice(0, 100);
  return json({ days, by, all: summarise(results), groups: list });
}
