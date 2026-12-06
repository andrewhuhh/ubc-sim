// Long-frame telemetry: sampled game sessions post the frames they lost (src/core/longframes.js), and an admin query
// sums them by cause. Rate-limited per IP (PERF_LIMIT); nothing that names a player is stored.
import { HttpError, json, readJson } from './http.js';
import { requireAdmin } from './staff.js';

export const PERF = { maxEntries: 20, minMs: 200, maxMs: 60000, keepDays: 30, prune: 0.02 };
const TEXT = /^[\w .:/@#$<>()[\]{}+\-=,|]{0,80}$/;
const TIERS = new Set(['low', 'medium', 'high', 'ultra', '?']);
const DEVS = new Set(['desktop', 'touch']);
const STATES = new Set(['walk', 'still', 'drive', 'ride', 'interior', 'ui', 'menu', 'load', 'return']);
const LONG = /^[\w .:/@#$<>()[\]{}+\-=,|]{0,160}$/;
const text = (v, max = 80) => (typeof v === 'string' && (max > 80 ? LONG : TEXT).test(v) ? v.slice(0, max) : '');
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);

/** POST /api/perf { sha, tier, dev, gpu, par, frames: [{ ms, block, script, fn, inv, state: [..], t, lap, laps, gl }] }: stores up to 20 long frames. */
export async function postPerf(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.PERF_LIMIT && !(await env.PERF_LIMIT.limit({ key: ip })).success) throw new HttpError(429, 'rate_limited');
  const body = await readJson(request);
  const sha = /^[0-9a-f]{7,40}$/.test(body?.sha) ? body.sha.slice(0, 12) : 'dev';
  const tier = TIERS.has(body?.tier) ? body.tier : '?';
  const dev = DEVS.has(body?.dev) ? body.dev : 'desktop';
  const gpu = text(body?.gpu, 60), par = body?.par === true ? 1 : 0;
  if (!Array.isArray(body?.frames) || !body.frames.length || body.frames.length > PERF.maxEntries) throw new HttpError(400, 'bad_frames');
  const now = Date.now(), rows = [];
  for (const f of body.frames) {
    const ms = int(f?.ms, 0, PERF.maxMs);
    if (ms === null || ms < PERF.minMs) continue;
    const state = Array.isArray(f.state) ? [...new Set(f.state.filter((s) => STATES.has(s)))].sort().join(',') : '';
    rows.push([now, sha, tier, dev, ms, int(f.block, 0, PERF.maxMs) ?? 0, text(f.script), text(f.fn), text(f.inv), state, int(f.t, 0, 1e7) ?? 0, text(f.lap), text(f.laps), text(f.gl, 160), gpu, par]);
  }
  if (!rows.length) throw new HttpError(400, 'bad_frames');
  const insert = env.DB.prepare('INSERT INTO frame_reports (at, sha, tier, dev, ms, block, script, fn, inv, state, t, lap, laps, gl, gpu, par) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const batch = rows.map((r) => insert.bind(...r));
  if (Math.random() < PERF.prune) batch.push(env.DB.prepare('DELETE FROM frame_reports WHERE at < ?').bind(now - PERF.keepDays * 864e5));
  await env.DB.batch(batch);
  return json({ ok: true, stored: rows.length }, 201);
}

/**
 * GET /api/admin/perf?days=7[&sha=..][&by=cause|state|sha|tier|lap|gl|gpu]: long frames in the window grouped by cause (script
 * and function), state, build, tier, the game frame's slowest lap what it compiled and uploaded (gl) or the GPU family and parallel compile (gpu), most total time first, with counts, mean and worst.
 */
export async function adminPerf(request, env) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(PERF.keepDays, Number(q.get('days')) || 7));
  const by = { cause: "script || ' ' || fn || ' (' || inv || ')'", state: 'state', sha: 'sha', tier: "tier || ' ' || dev", lap: "lap || ' (' || state || ')'", gl: 'gl', gpu: "gpu || (CASE par WHEN 1 THEN ' (parallel compile)' ELSE ' (no parallel compile)' END)" }[q.get('by') || 'cause'];
  if (!by) throw new HttpError(400, 'bad_by');
  const sha = q.get('sha'), args = [Date.now() - days * 864e5];
  if (sha) args.push(sha);
  const { results } = await env.DB.prepare(
    'SELECT ' + by + ' AS k, COUNT(*) AS n, SUM(ms) AS total, ROUND(AVG(ms)) AS mean, MAX(ms) AS worst, SUM(ms >= 1000) AS over1s FROM frame_reports WHERE at >= ?' + (sha ? ' AND sha = ?' : '') + ' GROUP BY k ORDER BY total DESC LIMIT 100',
  ).bind(...args).all();
  const all = await env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT sha) AS builds FROM frame_reports WHERE at >= ?' + (sha ? ' AND sha = ?' : '')).bind(...args).first();
  return json({ days, by: q.get('by') || 'cause', frames: all.n, builds: all.builds, rows: results });
}
