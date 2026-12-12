// Seeded fishing balance sim: drives the server's own fishing rules (economy/actions.js apply: cast, hook, reelin, land)
// with a bot angler of a set skill on a fake clock, for every specialty rod on the same spots and clock windows, and
// reports Legendary encounters and landings, shinies and income an hour, and Fabled survival once one is on the line.
// Every roll is the server's (seeded); the bot only plays the client's part: the power bar, a Deep-Sea drop's thumb taps, the lure's work taps, the
// strike and the fight (fishloot.js stepFight, fabled.js stepFabled), and reports what the client would.
//
// node tools/fishsim.mjs                     the hourly and Fabled tables, every rod and skill (method: docs/FISHING-BALANCE.md)
// node tools/fishsim.mjs --hours 600 --duels 2000 --rods predator,heavy --skills skilled --json out.json
// node tools/fishsim.mjs --streak 8 ...      the same with the streak held at 8 every cast (sustained max-streak play)
// node tools/fishsim.mjs --open ...          shore rods cast from open water in each spot's zone (OPEN) instead of its shore
// node tools/fishsim.mjs --deep ...          every rod casts from a stopped boat in the deep sea off each spot (DEEP)
// node tools/fishsim.mjs --chase 0.5 ...     a boat spends that share of each hour casting into a live deep-sea frenzy (deepfrenzy.js)
// node tools/fishsim.mjs --perfect 0.43 ...  that share of casts is perfect, whatever the bot's power bar would throw
import fs from 'node:fs';
import { apply, fresh, LINE } from '../src/economy/actions.js';
import { AMBUSH, seeded, newFight, stepFight, catchOf, parOf } from '../src/activities/fishing/fishloot.js';
import { newFabledFight, stepFabled, fabledPar } from '../src/activities/fishing/fabled.js';
import { FABLED } from '../src/activities/fishing/fableddata.js';
import { RODS, ROD, paceOf } from '../src/activities/fishing/roddata.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { offshoreZone } from '../src/activities/fishing/offshore.js';
import { biteAt, snagAt, freeMs } from '../src/activities/fishing/tackle.js';
import { deepFrenzies } from '../src/activities/fishing/deepfrenzy.js';
import { BANDS, DEPTH, SPOOL, DROP_END, overrunAt, spoolOf, stretchAt } from '../src/activities/fishing/depth.js';
import { price } from '../src/economy/prices.js';
import { DAY_MS } from '../src/core/gametime.js';

/**
 * The bot's skill. react: s from a cue (the bite, a run, a coil, a thrash) to the response; aim: noise on where it sees
 * the fish (bar units); lag: s its view of the fish trails; panic: the chance it holds on into a run or breach until the tension reads `limit`; nib: the
 * chance it strikes a test nibble; cast: the spread (s) of its release around the power bar's peak; spool: on a Deep-Sea
 * drop, how many ms before the overrun it lets go of each hold and that release's spread (ms), pressing again `react`
 * after each release (half that after the splash, holding through the cast's flight); tap: the spread of
 * its work taps (share of the beat); fake: the chance it follows a faked pull in ink; miss: the chance it misses a coil
 * or a thrash; sound: the spread of the tension it aims for while sounding.
 */
export const SKILLS = {
  novice: { react: 0.45, aim: 0.06, lag: 0.16, panic: 0.45, limit: 0.95, nib: 0.15, cast: 0.08, spool: [150, 80], tap: 0.25, fake: 1, miss: 0.25, sound: 0.12 },
  average: { react: 0.3, aim: 0.035, lag: 0.1, panic: 0.2, limit: 0.88, nib: 0.07, cast: 0.05, spool: [80, 50], tap: 0.12, fake: 0.5, miss: 0.1, sound: 0.07 },
  skilled: { react: 0.18, aim: 0.02, lag: 0.06, panic: 0.04, limit: 0.8, nib: 0.02, cast: 0.03, spool: [60, 30], tap: 0.04, fake: 0.1, miss: 0.02, sound: 0.04 },
};
/** Field-calibrated (AGA-398): the novice fight with hook times drawn from live held-catch grades, as shares of the hook window left ([share, lo, hi]). */
SKILLS.field = { ...SKILLS.novice, hook: [[0.492, 0, 0.3], [0.447, 0.3, 0.78], [0.051, 0.78, 0.9], [0.01, 0.9, 1]] };

const DT = 1 / 30, T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

/** Bar control: a lagged, noisy view of the fish, and the hold that steers the bar's speed toward it. */
function steer(S, m, st, rand) {
  st.hist.push(m.fish);
  const lag = Math.round(S.lag / DT), seen = st.hist[Math.max(0, st.hist.length - 1 - lag)];
  if (st.hist.length > 60) st.hist.shift();
  if ((st.noiseIn -= DT) <= 0) { st.noise = gauss(rand) * S.aim; st.noiseIn = 0.3; }
  return m.zv < (seen + st.noise - (m.zone + m.zoneH / 2)) * 4;
}

/** The hold during a run or breach: it lets go `react` s in unless it panics and holds through; null between runs. */
function runHold(S, m, st, rand, hold) {
  if (m.run <= 0) { st.runT = 0; st.panic = null; return null; }
  if (st.panic == null) st.panic = rand() < S.panic;
  st.runT += DT;
  if (st.runT < S.react || (st.panic && m.tension < S.limit)) return hold;
  return !!m.R?.red && m.tension < m.R.red[0] + 0.05;
}

const track = (q, m) => {
  if (m.run > 0) q.run += DT;
  else if (m.inside) { q.in += DT; q.out = 0; }
  else if ((q.out += DT) > 1 && q.out - DT <= 1) q.l++;
  if (m.tension >= 0.85 && !q.hi) { q.s++; q.hi = true; } else if (m.tension < 0.6) q.hi = false;
};
const report = (q, m) => ({ f: Math.round((q.in / Math.max(0.01, m.t - q.run)) * 100) / 100, s: q.s, l: q.l });

/** Plays a regular fight to its end: { result, t, q } with q what the client reports (fishing.js finish). */
export function playFight(c, S, rand, opts = {}) {
  const m = newFight(c, rand, opts), st = { hist: [], noise: 0, noiseIn: 0, runT: 0, panic: null }, q = { in: 0, run: 0, s: 0, l: 0, out: 0, hi: false };
  let hold = false;
  while (!m.result && m.t < 300) {
    const bar = steer(S, m, st, rand);
    hold = runHold(S, m, st, rand, hold) ?? bar;
    stepFight(m, DT, hold, rand);
    track(q, m);
  }
  return { result: m.result || 'lost', t: m.t, q: report(q, m) };
}

/** Plays a Fabled fight (`c.line` the server's line, `hot` a full hot hand's head start): heading against the pull, the sounding band, the signature moves and the breaches. */
export function playFabled(c, S, rand, hot = false) {
  const m = newFabledFight(c, rand, hot), st = { hist: [], noise: 0, noiseIn: 0, runT: 0, panic: null, cue: 0, miss: null, seen: 0, seenIn: 0, aim: 0.52, aimIn: 0 };
  const q = { in: 0, run: 0, s: 0, l: 0, out: 0, hi: false }, peaks = [0, 0, 0, 0, 0, 0];
  let hold = false;
  while (!m.result && m.t < 600) {
    const ph = m.phase;
    if ((st.seenIn -= DT) <= 0) {
      const shown = m.ink > 0 && m.fake && rand() >= S.fake ? 0 : m.show;
      st.seen = Math.abs(shown) > 0.3 ? -Math.sign(shown) : 0;
      st.seenIn = S.react;
    }
    let sweep = st.seen;
    const cue = m.coil || m.thrash > 0;
    if (cue && st.miss == null) { st.miss = rand() < S.miss; st.cue = 0; }
    if (!cue) st.miss = null;
    else st.cue += DT;
    if (m.coil && st.cue >= S.react && !st.miss) sweep = -m.coil.dir;
    let h = steer(S, m, st, rand);
    if (ph === 2) {
      if ((st.aimIn -= DT) <= 0) { st.aim = 0.52 + gauss(rand) * S.sound; st.aimIn = 0.5; }
      h = m.tension < st.aim;
    }
    h = runHold(S, m, st, rand, hold) ?? h;
    if (m.thrash > 0) h = st.cue < S.react || st.miss ? hold : false;
    hold = h;
    if (stepFabled(m, DT, hold, sweep, rand).includes('cut')) m.bitten = true;
    peaks[ph] = Math.max(peaks[ph], m.tension);
    track(q, m);
  }
  return { m, result: m.result || 'lost', t: m.t, peaks, q: { ...report(q, m), u: m.misses, ...(m.strain ? { w: m.strain.slice() } : {}) } };
}

/** The spots every shore rod fishes, and the offshore mark the deep-sea rod fishes from. */
export const SPOTS = ['tower', 'wreck', 'spanish'];
const DEEP_FROM = [-1900, -900];
/** An open-water mark well off each spot (offshore.js offshoreZone gives the spot), for --open: a deck, the jetty or a stopped boat there. */
export const OPEN = { tower: [-1900, -900], wreck: [-1500, 0], spanish: [1200, -2300] };
/** A deep-sea mark (offshore.js deepSea, about 320 m out) off each spot, for --deep. */
export const DEEP = { tower: [-1620, -1180], wreck: [-1520, 360], spanish: [1560, -2280] };
const blank = () => ({ hours: 0, casts: 0, birds: 0, legOn: 0, legLand: 0, legAmbOn: 0, legAmbLand: 0, legTwin: 0, landed: 0, epic: 0, trophy: 0, shiny: 0, shinyLeg: 0, shinyBag: 0, fabOn: 0, fabLand: 0, cents: 0, perfect: 0, legSk: Array(9).fill(0), shinyLegSk: Array(9).fill(0), castSk: Array(9).fill(0), depth: Array(BANDS + 1).fill(0), snap: 0 });

/**
 * One session: `hours` of casting at `spot` from `start` on `rodId` (null: the starter rod) with skill `S`; `pin` holds the streak there every cast; `open` casts from the spot's OPEN mark.
 * `chase`: a boat's share of each hour, from its start, spent `d` m west of a live deep-sea frenzy casting into its middle.
 * `rate`: the share of casts that are perfect, in place of the bot's power bar (a missed one falls short of perfect).
 */
export function session(rodId, S, spot, start, hours, seed, pin = null, open = false, sea = false, chase = 0, rate = null) {
  const rand = seeded(seed), brand = seeded(seed ^ 0x5bd1e995), rod = rodId ? ROD[rodId] : null;
  const s = fresh(), meter = {}, out = { ...blank(), hours };
  s.wallet.owned = rodId ? [rodId] : [];
  s.fishbook.total = AMBUSH.after;
  const deep = rod?.deep, boat = deep || sea, home = sea ? DEEP[spot] : deep ? DEEP_FROM : open ? OPEN[spot] : null;
  let from = home, zone = from ? offshoreZone(...from) : spot;
  let now = start;
  const end = start + hours * 3600e3, ctx = () => ({ now, meter, rand, server: true, fix: boat ? { mode: 'sit', at: now, x: from[0], z: from[1] } : null });
  while (now < end) {
    if (pin != null) meter.sk = pin;
    const speed = rod?.cast?.speed ?? 1, err = Math.abs(gauss(brand) * S.cast), bar = rod?.cast?.perfect ?? 0.95, hit = rate == null ? null : brand() < rate;
    const power = hit == null ? 1 - (err * speed) / 0.9 : hit ? 1 : Math.min(bar - 0.05, 1 - (err * speed) / 0.9);
    now += Math.round((0.9 / speed + err + 0.25) * 1000);
    const perfect = power >= bar, k = rod?.reach ?? 1, d = perfect ? (rod?.cast?.far ?? LINE.far) * k : (LINE.near + power * 24) * k;
    const birds = boat && chase && (now - start) % 3600e3 < chase * 3600e3 ? deepFrenzies(now)[0] : null;
    from = birds ? [birds.x - d, birds.z] : home;
    zone = from ? offshoreZone(...from) : spot;
    const cast = apply(s, { t: 'cast', zone, perfect, d, rod: rodId || undefined, ...(from ? { p: from, at: [from[0] + d, from[1]] } : {}), ...(boat ? { boat: 1 } : {}), dr: 1 }, ctx());
    if (!cast.ok) { now += 1000; continue; }
    out.casts++;
    if (perfect && !rod?.deep) out.perfect++;
    if (cast.line.dz) out.birds++;
    const sk = Math.min(8, cast.line.sk || 0);
    out.castSk[sk]++;
    let line = cast.line;
    if (line.dp) {
      const h = [];
      for (let down = DEPTH.splash + Math.max(0, S.react * 500 * (1 + 0.3 * gauss(brand))), depth = 0; down < DROP_END; ) {
        const up = down + Math.max(50, overrunAt(depth) - S.spool[0] + gauss(brand) * S.spool[1]);
        h.push([Math.round(down), Math.round(up)]);
        const sp = spoolOf(h);
        if (sp.tangle) break;
        depth = sp.depth;
        down = up + Math.max(SPOOL.regrip, S.react * 1000 * (1 + 0.25 * gauss(brand)));
      }
      const sp = spoolOf(h), band = sp.band, stop = Math.ceil(sp.stop);
      if (band >= SPOOL.perfect) out.perfect++;
      now = line.at + stop + 1;
      const dr = apply(s, { t: 'drop', h: h.map(([a, b]) => [a, Math.min(b, stop + 1)]).filter(([a, b]) => b > a) }, ctx());
      line = dr.line;
      out.depth[band]++;
    }
    const flight = 0.45 + d * 0.018, T = rod?.tackle;
    const reelMs = (d / (LINE.reel * (!perfect && rod?.cast ? rod.cast.miss : 1))) * 1000;
    const beat = T?.beat ? (T.beat[0] + T.beat[1]) / 2 : T?.drop ? T.drop * 0.85 : T?.sit ? Math.min(1500, T.sit * 0.4) : 0, w = [];
    if (beat) for (let t = flight * 1000 + beat; t < 120e3; t += beat * (1 + gauss(brand) * S.tap)) w.push(Math.round(t));
    const taps = (upto) => w.filter((t) => t <= upto);
    const bite = T ? biteAt(line, rod, w) : line.b.at, snag = snagAt(line, rod, ZONES[line.zone], w);
    if (snag < bite) {
      now = line.at + snag + Math.max(freeMs(rod), (S.react + 0.6) * 1000);
      const free = brand() > S.miss * 2;
      apply(s, { t: 'reelin', w: taps(now - line.at), how: free ? 'free' : 'cut' }, ctx());
      now += free ? reelMs : 0;
      continue;
    }
    const nib = (line.b.nib || []).find((t) => t < bite && brand() < S.nib);
    if (nib != null) {
      now = line.at + nib + Math.round(S.react * 1000);
      apply(s, { t: 'hook', r: 0, w: taps(now - line.at) }, ctx());
      apply(s, { t: 'miss', nib: 1 }, ctx());
      now += reelMs;
      continue;
    }
    let r = Math.round(Math.max(0.08, S.react * Math.exp(gauss(brand) * 0.3)) * 1000);
    if (S.hook) {
      const it0 = catchOf(line.id, line.kg).item, win = line.b.win / 1000, span = Math.max(0.05, win - [0.2, 0.18, 0.16, 0.14, 0.12, 0.12][it0.kind === 'junk' ? 0 : it0.tier]), u = brand();
      let acc = 0, h = 1;
      for (const [p, lo, hi] of S.hook) { if (u < acc + p) { h = lo + ((u - acc) / p) * (hi - lo); break; } acc += p; }
      r = Math.round(Math.max(0, win - h * span) * 1000);
    }
    now = line.at + Math.max(bite, flight * 1000) + r;
    const hk = apply(s, { t: 'hook', r, w: taps(now - line.at) }, ctx());
    if (!hk.ok) { apply(s, { t: 'miss' }, ctx()); now += reelMs; continue; }
    let on = line, c = catchOf(line.id, line.kg, line.shiny), ambusher = false;
    for (;;) {
      const it = c.item, legend = it.tier === 4 && it.kind !== 'junk' && it.kind !== 'treasure', fab = it.tier === 5;
      if (legend) { out.legOn++; if (ambusher) out.legAmbOn++; }
      if (fab) out.fabOn++;
      const hot = !!meter.line?.hh, depth = meter.line?.dd || 0, f = fab ? playFabled({ ...c, line: on }, S, rand, hot) : playFight(c, S, rand, ambusher ? { rod, ambush: true, hot, depth } : { rod, fast: !!rod?.fast && r <= rod.fast.ms, hot, depth });
      const ls = meter.line?.ls, snapped = ls != null && f.t * 1000 > ls;
      if (snapped) out.snap++;
      const won = f.result === 'won' && !snapped, par = fab ? fabledPar(hot) : (parOf(c, hot) / paceOf(rod, c.item.kind === 'junk' ? 0 : c.item.tier)) * stretchAt(depth), ml = meter.line;
      now = snapped ? (ml?.hk ?? now) + ls : Math.max(now + f.t * 1000, (ml?.hk ?? now) + par * (rod?.par ?? LINE.par) * 1000 + 50, (ml?.at ?? now) + LINE.land + 50);
      const land = apply(s, { t: 'land', won, q: { ...f.q, r, t: Math.round(f.t * 1000) } }, ctx());
      if (!won || !land.ok) { now += 2500 + reelMs; break; }
      if (land.ambush) {
        now += AMBUSH.beat;
        on = land.ambush;
        c = catchOf(on.id, on.kg, on.shiny);
        ambusher = true;
        continue;
      }
      if (legend) { out.legLand++; out.legSk[sk]++; if (ambusher) out.legAmbLand++; if (land.twin) out.legTwin++; if (c.shiny) { out.shinyLeg++; out.shinyLegSk[sk]++; } }
      if (fab) out.fabLand++;
      out.landed++;
      if (it.tier === 3 && it.kind === 'fish') out.epic++;
      if (it.kg && c.kg > it.kg[1]) out.trophy++;
      if (c.shiny) { out.shiny++; out.shinyBag += land.twin ? 2 : 1; }
      for (const x of [land.item, land.twin]) if (x) out.cents += price(x);
      out.cents += land.c || 0;
      s.backpack.items.length = 0;
      now += 2500;
      break;
    }
  }
  return out;
}

/** Fabled survival once one is on the line: `n` server-rolled Fabled ambushes on `rodId`, each fought by skill `S` to the end. */
export function duel(rodId, S, fabId, n, seed) {
  const rand = seeded(seed), f = FABLED.find((x) => x.id === fabId);
  const zone = f.where[0], bait = f.takes === 'treasure' ? { id: 'bottle', kg: 0.55, k: 'nibbler' } : { id: 'tyee', kg: 30, k: 'runner' };
  const out = { n: 0, won: 0, snap: 0, tore: 0, bit: 0, bar: 0, peaks: [0, 0, 0, 0, 0, 0], wear: [], t: 0, ended: [0, 0, 0, 0, 0, 0], cents: 0 };
  for (let i = 0; i < n; i++) {
    const s = fresh(), meter = {};
    s.wallet.owned = rodId ? [rodId] : [];
    s.fishbook.total = AMBUSH.after;
    let now = T0 + i * 3600e3;
    meter.line = { id: bait.id, kg: bait.kg, zone, tags: ['night'], at: now, b: { k: bait.k, at: 0, nib: [], win: 900 }, hk: now, hr: 0, ...(rodId ? { rod: rodId } : {}), am: { id: f.id, kg: f.kg[0] } };
    now += Math.round(parOf(catchOf(bait.id, bait.kg)) * 1000) + 50;
    const on = apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0 } }, { now, meter, rand, server: true }).ambush;
    const fight = playFabled({ ...catchOf(on.id, on.kg), line: on }, S, rand);
    out.n++;
    fight.peaks.forEach((p, k) => (out.peaks[k] += p));
    if (fight.q.w) out.wear.push(...fight.q.w);
    out.t += fight.t;
    now += AMBUSH.beat + Math.max(fight.t, fabledPar() * LINE.par) * 1000 + 50;
    const land = apply(s, { t: 'land', won: fight.result === 'won', q: { ...fight.q, r: 0, t: Math.round(fight.t * 1000) } }, { now, meter, rand, server: true });
    if (!(fight.result === 'won' && land.ok)) out.ended[fight.m.phase]++;
    if (fight.result === 'won' && land.ok) { out.won++; out.cents += Number.isInteger(land.c) ? land.c : 0; }
    else if (fight.result === 'snap' && fight.m.tension >= 1) out.tore++;
    else if (fight.m.bitten) out.bit++;
    else if (fight.result === 'snap' || land.err === 'snapped') out.snap++;
    else out.bar++;
  }
  out.peaks = out.peaks.map((p) => +(p / out.n).toFixed(2));
  out.t = +(out.t / out.n).toFixed(1);
  return out;
}

/** A Poisson count's approximate 95% interval, as a rate over `t`. */
export const ci = (n, t) => [Math.max(0, Math.sqrt(n) - 0.98) ** 2 / t, (Math.sqrt(n + 1) + 0.98) ** 2 / t];

/** Every rod (the starter as '') and skill (`pin`: the streak held every cast): `hours` a rod and skill, split over SPOTS in sessions of `sessionH`, and `duels` fights per Fabled. */
export function run({ hours = 300, duels = 1000, rods = ['', ...RODS.map((r) => r.id)], skills = Object.keys(SKILLS), sessionH = 2, pin = null, open = false, sea = false, chase = 0, rate = null } = {}) {
  const hourly = [], fabled = [], starts = Math.max(1, Math.round(hours / sessionH / SPOTS.length));
  for (const sk of skills) {
    if (hours) for (const id of rods) {
      const rod = id ? ROD[id] : null, tot = blank();
      for (let i = 0; i < starts; i++) for (const [j, spot] of SPOTS.entries()) {
        const one = rod?.deep && !sea;
        if (one && j) continue;
        const o = session(id || null, SKILLS[sk], spot, T0 + i * 11.37 * 3600e3, one ? sessionH * SPOTS.length : sessionH, 1 + i * 7 + j * 1013, pin, open, sea, chase, rate);
        for (const k in tot) if (Array.isArray(tot[k])) o[k].forEach((v, i) => (tot[k][i] += v)); else tot[k] += o[k];
      }
      hourly.push({ rod: id || 'starter', skill: sk, ...tot });
    }
    if (duels) for (const id of rods) for (const f of FABLED) {
      if (ROD[id]?.scrap && f.takes !== 'treasure') continue;
      fabled.push({ rod: id || 'starter', skill: sk, fabled: f.id, ...duel(id || null, SKILLS[sk], f.id, duels, 99 + f.id.length) });
    }
  }
  return { hourly, fabled };
}

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');

/** The two tables as markdown. */
export function tables({ hourly, fabled }) {
  const out = ['| skill | rod | casts/h | perfect | landed/h | Epic landed/h | Leg on line/h | Leg landed/h | ambush-landed/h | twin extra/h | over record/h | shiny landed/h | shiny Leg n (per 100 h, 95% CI) | $/h | $/catch |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of hourly) {
    const h = r.hours, [lo, hi] = ci(r.shinyLeg, h / 100);
    out.push('| ' + [r.skill, r.rod, fmt(r.casts / h, 0), fmt((r.perfect / Math.max(1, r.casts)) * 100, 0) + '%', fmt(r.landed / h, 1), fmt(r.epic / h), fmt(r.legOn / h), fmt(r.legLand / h), fmt(r.legAmbLand / h), fmt(r.legTwin / h), fmt(r.trophy / h), fmt(r.shiny / h), r.shinyLeg + ' (' + fmt((r.shinyLeg / h) * 100, 1) + ', ' + fmt(lo, 1) + '–' + fmt(hi, 1) + ')', fmt(r.cents / 100 / h, 0), fmt(r.cents / 100 / Math.max(1, r.landed), 1)].join(' | ') + ' |');
  }
  if (fabled.length) out.push('', '| skill | rod | Fabled | n | landed (95% CI) | line gave | torn at full tension | bitten through | lost off the bar |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of fabled) {
    const p = r.won / r.n, e = 1.96 * Math.sqrt((p * (1 - p)) / r.n), pc = (x) => fmt((x / r.n) * 100, 1) + '%';
    out.push('| ' + [r.skill, r.rod, r.fabled, r.n, fmt(p * 100, 1) + '% (' + fmt(Math.max(0, p - e) * 100, 1) + '–' + fmt(Math.min(1, p + e) * 100, 1) + ')', pc(r.snap), pc(r.tore), pc(r.bit), pc(r.bar)].join(' | ') + ' |');
  }
  if (fabled.length) {
    out.push('', '| skill | rod | pass 1 Hooked | pass 2 Sounding | pass 3 signature | pass 4 Breach | pass 5 Final (landed) | mean fight s |', '|---|---|---|---|---|---|---|---|');
    const by = new Map();
    for (const r of fabled) {
      const k = r.skill + '|' + r.rod, a = by.get(k) ?? { skill: r.skill, rod: r.rod, n: 0, won: 0, ended: [0, 0, 0, 0, 0, 0], t: 0 };
      a.n += r.n;
      a.won += r.won;
      a.t += r.t * r.n;
      r.ended.forEach((v, i) => (a.ended[i] += v));
      by.set(k, a);
    }
    for (const a of by.values()) {
      let at = a.n;
      const cells = [1, 2, 3, 4, 5].map((ph) => { const left = at - a.ended[ph], p = at ? left / at : 0; at = left; return fmt(p * 100, 1) + '%'; });
      out.push('| ' + [a.skill, a.rod, ...cells, fmt(a.t / a.n, 1)].join(' | ') + ' |');
    }
  }
  return out.join('\n');
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const res = run({ hours: +arg('hours', 300), duels: +arg('duels', 1000), rods: arg('rods', null)?.split(',').map((x) => (x === 'starter' ? '' : x)), skills: arg('skills', null)?.split(','), pin: arg('streak', null) == null ? null : +arg('streak'), open: process.argv.includes('--open'), sea: process.argv.includes('--deep'), chase: +arg('chase', 0), rate: arg('perfect', null) == null ? null : +arg('perfect') });
  if (arg('json', null)) fs.writeFileSync(arg('json'), JSON.stringify(res, null, 1));
  console.log(tables(res));
}
