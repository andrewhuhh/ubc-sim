// Boot stage telemetry (BOOT in src/net/protocol.js, net/bootbeacon.js, migration 0033): every page load posts its boot
// stages once it unlocks play, or the stage it was in when hidden or closed. GET /api/admin/boot gives the medians and
// 90th percentiles per stage for each device class (or another grouping), with the loaded and loader-quit rates.
import { BOOT, FUNNEL } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireAdmin } from './staff.js';

const DAY = 864e5;
const STAGES = BOOT.stages, STAGE_SET = new Set(STAGES);
const TIERS = new Set(FUNNEL.tiers), DEVS = new Set(FUNNEL.devs), ECTS = new Set(['slow-2g', '2g', '3g', '4g']);
const GPU = /^[\w .+-]{1,60}$/;
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 100) / 100)) : null);
/** A load hidden this long or more is left out of the stage times (a background tab's timers are throttled). */
const HIDDEN_MS = 1000;
const COLS = ['id', 'at', 'sha', 'dev', 'tier', 'cores', 'mem', 'ect', 'dl', 'ret', 'named', 'cache', 'kb', 'gpu', 'sw', 'fill', ...STAGES, 'hid', 'est', 'quit', 'ios_browser', 'retry', 'pulse', 'vis', 'play_s', 'fault'];

/** The row a POST /api/boot body makes, or null when it is malformed. */
export function cleanBoot(b, now = Date.now()) {
  if (!b || typeof b !== 'object' || !/^[0-9a-f]{16}$/.test(b.id)) return null;
  const st = b.st && typeof b.st === 'object' ? b.st : {};
  const quit = b.quit == null ? null : STAGE_SET.has(b.quit) ? b.quit : undefined;
  if (quit === undefined || (!quit && !Number.isFinite(st.finish))) return null;
  const row = {
    id: b.id, at: now, sha: /^[0-9a-f]{7,40}$/.test(b.sha) ? b.sha.slice(0, 12) : 'dev', dev: DEVS.has(b.dev) ? b.dev : 'desktop',
    tier: TIERS.has(b.tier) ? b.tier : null, cores: int(b.cores, 0, 256), mem: num(b.mem, 0, 1024), ect: ECTS.has(b.ect) ? b.ect : null,
    dl: num(b.dl, 0, 10000), ret: b.ret ? 1 : 0, named: b.named ? 1 : 0, cache: int(b.cache, 0, 100), kb: int(b.kb, 0, 1e7),
    gpu: typeof b.gpu === 'string' && GPU.test(b.gpu) ? b.gpu : null, sw: b.sw ? 1 : 0, fill: num(b.fill, 0, 10000), hid: int(b.hid, 0, 864e5) ?? 0, est: int(b.est, 0, BOOT.maxMs), quit,
  };
  if (b.pulse != null) {
    if (!Number.isSafeInteger(b.pulse) || b.pulse < 1 || !BOOT.iosBrowsers.includes(b.ios_browser) || !BOOT.retries.includes(b.retry) || !['visible', 'hidden'].includes(b.vis)) return null;
    if (b.play_s != null && (quit || !BOOT.beats.includes(b.play_s))) return null;
    if (b.fault != null && !['nogl', 'gl-lost', 'error'].includes(b.fault)) return null;
    Object.assign(row, { pulse: b.pulse, ios_browser: b.ios_browser, retry: b.retry, vis: b.vis, play_s: b.play_s ?? null, fault: b.fault ?? null });
  }
  for (const s of STAGES) row[s] = int(st[s], 0, BOOT.maxMs);
  return row;
}

/** POST /api/boot: stores one load's boot stages; a load that quit can be replaced by the same load finishing. */
export async function postBoot(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.BOOT_LIMIT && !(await env.BOOT_LIMIT.limit({ key: ip })).success) throw new HttpError(429, 'rate_limited');
  const row = cleanBoot(await readJson(request));
  if (!row) throw new HttpError(400, 'bad_boot');
  const marks = COLS.map(() => '?').join(', '), set = COLS.filter((c) => c !== 'id').map((c) => c + ' = excluded.' + c).join(', ');
  const newer = `(boot_reports.pulse IS NULL AND excluded.pulse IS NULL AND boot_reports.quit IS NOT NULL)
    OR (excluded.pulse > boot_reports.pulse AND (boot_reports.quit IS NOT NULL OR excluded.quit IS NULL)
      AND coalesce(excluded.play_s, -1) >= coalesce(boot_reports.play_s, -1)
      AND (boot_reports.fault IS NULL OR excluded.fault = boot_reports.fault))`;
  const batch = [env.DB.prepare('INSERT INTO boot_reports (' + COLS.join(', ') + ') VALUES (' + marks + ') ON CONFLICT(id) DO UPDATE SET ' + set + ' WHERE ' + newer).bind(...COLS.map((c) => row[c] ?? null))];
  if (Math.random() < 0.02) batch.push(env.DB.prepare('DELETE FROM boot_reports WHERE at < ?').bind(row.at - BOOT.keepDays * DAY));
  await env.DB.batch(batch);
  return json({ ok: true }, 201);
}

const pct = (v, p) => (v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : null);
const sorted = (v) => v.filter(Number.isFinite).sort((a, b) => a - b);
/** ms to s, one decimal. */
const sec = (ms) => (ms == null ? null : Math.round(ms / 100) / 10);
const loadMs = (r) => STAGES.reduce((t, s) => t + (s === 'name' ? 0 : r[s] ?? 0), 0);
const GROUPS = {
  dev: (r) => r.dev,
  tier: (r) => r.dev + '/' + (r.tier ?? '?'),
  ret: (r) => r.dev + (r.ret ? ' returning' : ' first'),
  cache: (r) => r.dev + (r.cache == null ? ' ?' : r.cache >= 80 ? ' cached' : r.cache <= 20 ? ' cold' : ' part'),
  ect: (r) => r.dev + '/' + (r.ect ?? '?'),
  cores: (r) => r.dev + '/' + (r.cores == null ? '?' : r.cores <= 4 ? '<=4' : r.cores <= 8 ? '5-8' : '9+') + ' cores',
  gpu: (r) => r.gpu ?? '?',
  sw: (r) => r.dev + (r.sw ? ' software' : ' gpu'),
  sha: (r) => r.sha,
};

/** p50/p90 in seconds per stage (and for the load after the name step), the loaded and quit rates and where loads quit. */
export function summarize(rows) {
  const done = rows.filter((r) => !r.quit), quit = rows.filter((r) => r.quit), clean = done.filter((r) => r.hid < HIDDEN_MS);
  const stages = {};
  for (const s of STAGES) {
    const v = sorted(clean.map((r) => r[s]));
    stages[s] = { p50: sec(pct(v, 0.5)), p90: sec(pct(v, 0.9)) };
  }
  const load = sorted(clean.map(loadMs)), quitAt = sorted(quit.map(loadMs));
  const ratio = sorted(clean.filter((r) => r.est > 0).map((r) => loadMs(r) - (r.shell ?? 0) > 0 ? r.est / (loadMs(r) - (r.shell ?? 0)) : NaN));
  const where = {};
  for (const r of quit) where[r.quit] = (where[r.quit] ?? 0) + 1;
  return {
    n: rows.length, loaded: done.length, quit: quit.length, hidden: done.length - clean.length,
    loadedRate: rows.length ? Math.round((done.length / rows.length) * 1000) / 10 : null,
    load: { p10: sec(pct(load, 0.1)), p50: sec(pct(load, 0.5)), p90: sec(pct(load, 0.9)) },
    stages, quitAfter: { p50: sec(pct(quitAt, 0.5)) }, quitStages: where,
    estimate: { p50: ratio.length ? Math.round(pct(ratio, 0.5) * 100) / 100 : null, p10: ratio.length ? Math.round(pct(ratio, 0.1) * 100) / 100 : null, p90: ratio.length ? Math.round(pct(ratio, 0.9) * 100) / 100 : null },
  };
}

/**
 * GET /api/admin/boot?days=7[&by=dev|tier|ret|cache|ect|cores|gpu|sw|sha][&sha=..]: per group, summarize() over the window's
 * loads, plus every load together. estimate is the loader's first estimate over the time it took (1 is exact).
 */
export async function adminBoot(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(BOOT.keepDays, Number(q.get('days')) || 7)), by = q.get('by') || 'dev';
  if (!GROUPS[by]) throw new HttpError(400, 'bad_by');
  const sha = q.get('sha'), args = [now - days * DAY];
  if (sha) args.push(sha);
  const { results } = await env.DB.prepare("SELECT * FROM boot_reports WHERE at >= ? AND (quit IS NULL OR vis IS NULL OR vis = 'hidden')" + (sha ? ' AND sha = ?' : '') + ' ORDER BY at DESC LIMIT 20000').bind(...args).all();
  const groups = new Map();
  for (const r of results) {
    const k = GROUPS[by](r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return json({
    days, by, now, all: summarize(results),
    groups: [...groups].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => ({ k, ...summarize(v) })),
  });
}
