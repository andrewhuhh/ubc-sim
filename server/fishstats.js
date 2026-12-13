// Fishing land telemetry (migration 0051, tools/fishstats.mjs): every land of a graded species on POST /api/econ, won,
// lost or snapped, with the grade, its hook, fight and reel parts and their inputs (fishloot.js gradeParts). No account
// is kept: `player` is the account hashed with a secret salt and the day, so a player's lands group within a day and
// never across days. Since migration 0064 each row also has the server's zone, sea (shore, offshore or deep) and shiny;
// older rows leave them NULL (unknown). GET /api/admin/fishstats aggregates them per tier (or rod, species, zone, sea or
// shiny); the minute cron drops rows older than FISH_STATS.keepDays.
import { HttpError, json, sha256 } from './http.js';
import { requireAdmin } from './staff.js';

export const FISH_STATS = { keepDays: 30, maxRows: 50000, minLands: 5 };
const DAY = 864e5;
const COLS = ['fish', 'tier', 'rod', 'zone', 'sea', 'shiny', 'won', 'grade', 'h', 'f', 'r', 's', 'hook', 'win', 'fight', 'snaps', 'slack', 'miss', 'reel', 'par'];
const PARTS = ['h', 'f', 'r', 's'], INPUTS = ['hook', 'win', 'fight', 'snaps', 'slack', 'miss', 'reelPar'];
const RUNS = [[0, '0'], [1, '1'], [2, '2'], [3, '3-4'], [5, '5-9'], [10, '10+']];
const SEA = ['shore', 'offshore', 'deep'];
/** Rows from before migration 0064 have no zone, sea or shiny: they group as 'unknown'. */
const GROUPS = { tier: (r) => r.tier, rod: (r) => r.rod ?? 'none', fish: (r) => r.fish, zone: (r) => r.zone ?? 'unknown', sea: (r) => SEA[r.sea] ?? 'unknown', shiny: (r) => (r.shiny == null ? 'unknown' : r.shiny ? 'shiny' : 'plain') };

const round = (v, d = 1e4) => (Number.isFinite(v) ? Math.round(v * d) / d : null);
const sorted = (v) => v.filter(Number.isFinite).sort((a, b) => a - b);
const pct = (v, p) => (v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : null);
const spread = (v) => ((s) => ({ n: s.length, p25: round(pct(s, 0.25), 1e3), p50: round(pct(s, 0.5), 1e3), p75: round(pct(s, 0.75), 1e3) }))(sorted(v));
const rate = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

/** Who a land's row groups under: the account hashed with the UTC day and IP_SALT (else ADMIN_KEY), or null without either. */
async function playerOf(env, accountId, now) {
  const salt = env.IP_SALT || env.ADMIN_KEY;
  return salt ? (await sha256(salt + '|fish|' + new Date(now).toISOString().slice(0, 10) + '|' + accountId)).slice(0, 16) : null;
}

/** Inserts a batch's lands in one statement; `tels` is each land result's `tel` (economy/actions.js). */
export async function recordLands(env, accountId, tels, now = Date.now()) {
  const player = await playerOf(env, accountId, now);
  const rows = tels.map((t) => COLS.map((k) => (typeof t[k] === 'string' ? t[k].slice(0, 40) : round(t[k]))));
  return env.DB.prepare(`INSERT INTO fish_lands (at, player, ${COLS.join(', ')}) SELECT ?1, ?2, ${COLS.map((_, i) => `json_extract(j.value, '$[${i}]')`).join(', ')} FROM json_each(?3) j`)
    .bind(now, player, JSON.stringify(rows)).run();
}

/** The minute cron: deletes lands older than FISH_STATS.keepDays. */
export async function pruneFishStats(env, now = Date.now()) {
  const r = await env.DB.prepare('DELETE FROM fish_lands WHERE at < ?').bind(now - FISH_STATS.keepDays * DAY).run();
  return r.meta?.changes ?? 0;
}

/**
 * Lands (in time order) summed up: the lost rate; over the won lands the grade counts and rates, each part's and input's
 * quartiles and `held`, how often each part was the lowest on a land under Great; over the player-days with
 * FISH_STATS.minLands won lands or more the quartiles of their Great rate, and every player-day's longest run of
 * Great or better (a loss or a lower grade ends it).
 */
function summarize(rows) {
  const won = rows.filter((r) => r.won), grades = [0, 0, 0, 0], held = { h: 0, f: 0, r: 0 };
  for (const r of won) {
    grades[r.grade ?? 0]++;
    if ((r.grade ?? 0) < 2) held[PARTS.slice(0, 3).reduce((lo, k) => (r[k] < r[lo] ? k : lo), 'h')]++;
  }
  const days = new Map();
  for (const r of rows) {
    if (!r.player) continue;
    const d = days.get(r.player) ?? { n: 0, great: 0, run: 0, best: 0 };
    if (r.won) d.n++;
    if (r.won && r.grade >= 2) {
      d.great++;
      d.best = Math.max(d.best, ++d.run);
    } else d.run = 0;
    days.set(r.player, d);
  }
  const runs = Object.fromEntries(RUNS.map(([, k]) => [k, 0]));
  for (const d of days.values()) runs[RUNS.findLast(([lo]) => d.best >= lo)[1]]++;
  const steady = [...days.values()].filter((d) => d.n >= FISH_STATS.minLands);
  return {
    n: rows.length, won: won.length, lostRate: rate(rows.length - won.length, rows.length),
    grades, niceRate: rate(won.length - grades[0], won.length), greatRate: rate(grades[2] + grades[3], won.length), excellentRate: rate(grades[3], won.length),
    parts: Object.fromEntries(PARTS.map((k) => [k, spread(won.map((r) => r[k]))])),
    inputs: Object.fromEntries(INPUTS.map((k) => [k, spread(won.map((r) => (k === 'reelPar' ? (r.par > 0 ? r.reel / r.par : null) : r[k])))])),
    held,
    players: { days: days.size, steady: steady.length, greatRate: spread(steady.map((d) => (d.great / d.n) * 100)), runs },
  };
}

/** GET /api/admin/fishstats?days=7[&by=tier|rod|fish|zone|sea|shiny][&tier=n]: summarize() over the window's lands, per group and all together. */
export async function adminFishStats(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(0.01, Math.min(FISH_STATS.keepDays, Number(q.get('days')) || 7)), by = q.get('by') || 'tier';
  if (!GROUPS[by]) throw new HttpError(400, 'bad_by');
  const tier = q.has('tier') ? Number(q.get('tier')) : null;
  if (tier != null && !Number.isInteger(tier)) throw new HttpError(400, 'bad_tier');
  const args = [now - days * DAY, ...(tier != null ? [tier] : [])];
  const { results } = await env.DB.prepare('SELECT * FROM (SELECT * FROM fish_lands WHERE at >= ?' + (tier != null ? ' AND tier = ?' : '') + ' ORDER BY at DESC, id DESC LIMIT ' + FISH_STATS.maxRows + ') ORDER BY at, id').bind(...args).all();
  const groups = new Map();
  for (const r of results) {
    const k = GROUPS[by](r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return json({
    days, by, now, all: summarize(results),
    groups: [...groups].sort((a, b) => (by === 'tier' ? a[0] - b[0] : b[1].length - a[1].length)).map(([k, v]) => ({ k, ...summarize(v) })),
  });
}
