// The Fabled fight (fableddata.js): who can take a won Legendary, and the five-stage fight with heading. Pure: the
// client plays it (fishing.js), the server rolls the ambush and checks the par (economy/actions.js) and
// tools/fabled-check.mjs drives it.
import { TIER_INK, moveZone, moveFish, gainOf, HOT_START } from './fishloot.js';
import { FABLED, FABLED_ODDS, STRAIN } from './fableddata.js';
import { ROD } from './roddata.js';
import { skyFabled } from './eventfish.js';

export const FAB = Object.fromEntries(FABLED.map((f) => [f.id, f]));
/** Each creature's signature stage (the third), by its `sign`. */
export const SIGNS = { coils: 'Coils', ink: 'Ink', bite: 'Bite-through', pinch: 'Pinch' };
export const FABLED_PHASES = ['', 'Hooked', 'Sounding', '', 'Breach', 'Final pull'];
/** What the signature stage and its moves' alerts show while the creature is unnamed (fishloot.js namedLoss): the same cues, no names. */
export const VEILED = { sign: 'Fighting back', coil: "It's pulling hard!", unwind: 'Freed!', ink: 'Lost sight!', cut: 'Line cut!' };
/** A Fabled fight's stage name; the signature stage's is VEILED unless `named`. */
export const phaseOf = (m, named = true) => (m.phase === 3 ? (named ? SIGNS[m.sign] : VEILED.sign) : FABLED_PHASES[m.phase]);

/** What to do, under a Fabled fight's cue: by event, and for a new stage by stage (the signature stage by its sign). */
export const FABLED_HINTS = {
  ev: { warn: 'Get ready to let go', run: 'Let go until it calms', breach: 'Let go until it lands', tangle: 'Sweep the way the arrow points', ink: 'Watch its shadow, not the arrow', thrash: 'Let go now', fray: 'Ease off the reel' },
  stage: ['', 'Keep the fish in the bar', 'Hold and let go to keep the bar glowing', '', 'Let go each time it leaps', 'Keep it in the bar until it tires'],
  sign: { coils: 'Sweep against each coil', ink: 'Keep it in the bar in the dark', bite: 'Let go when it thrashes', pinch: 'Let go when it thrashes' },
};
/** The hint under cue `ev` in Fabled fight `m`, worded for the touch stick when `touch`. */
export const fabledHint = (ev, m, touch = false) => (ev === 'coil' ? (touch ? 'Push the stick ' : 'Sweep ') + (m.coil?.dir > 0 ? 'left' : 'right') : ev === 'phase' ? (m.phase === 3 ? FABLED_HINTS.sign[m.sign] : FABLED_HINTS.stage[m.phase]) : FABLED_HINTS.ev[ev] || '');

/**
 * The fight's tuning. `F` the catch bar (fishloot.js FIGHT's fields). `head`, only while `aimed`: the pull turns every
 * `every` s, under `calm` it pulls nowhere; the rod (-1 left, 1 right) slews at `sweep` a second and counts as against the pull past
 * `good`; pointing with it stalls the bar and adds `rise` tension a second, and holding the rod straight fills it at
 * `slow`. `sound`: tension in `band` builds progress at `gain`, under it loses `loss`; holding lifts tension `up`
 * a second and letting go drops it `down`. `coil`: every `every` s it wraps the line one way for `win` s; sweeping
 * the other way for `need` s unwinds it for `prog`, a missed one costs `miss` and `tension`. `ink`: every
 * `every` s the bar goes dark for `dark` s, and with chance `fake` a grabbing arm shows the pull the wrong way.
 * `bite`: every `every` s it thrashes; let go within `win` s for `prog`, or the line is cut. `breach`: it leaps
 * every `every` s for `run` s; holding through adds `rise` tension a second, letting go adds `prog`. `final`: the
 * last stage starts at `stamina` and only fills once stamina is under `count`, with the bar `zone` times as tall.
 * Hooked (stage 1) is a plain fight: no runs, heading or strain. `run`: holding on through a final-stage run adds `rise` tension a second. `grace`: under `at` progress in a stage, the fish off the
 * bar costs that share of the loss (down to `min`), so a fight near lost slips slower and stage 1 can't be lost off the bar.
 */
export const FABLED_FIGHT = {
  F: { gain: 0.42, loss: 0.1, speed: 0.34, turn: 0.55, runs: [3.5, 5.5], stamina: 1 },
  head: { every: [1.6, 3.2], calm: 0.3, sweep: 4, good: 0.2, rise: 0.8, slow: 0.5 },
  sound: { band: [0.35, 0.7], gain: 0.16, loss: 0.12, up: 0.55, down: 0.6 },
  coil: { every: [2.4, 3.6], win: 2.2, need: 0.4, prog: 0.12, miss: 0.06, tension: 0.15 },
  ink: { every: [2.5, 4], dark: [2, 3], fake: 0.5 },
  bite: { every: [3, 4.5], win: 1, prog: 0.1 },
  breach: { every: [1.6, 2.4], run: 0.6, rise: 1.4, prog: 0.12 },
  final: { stamina: 0.6, count: 0.3, zone: 0.85 },
  run: { rise: 1.4 },
  grace: { at: [0, 0.1, 0, 0.25, 0.25, 0.25], min: [1, 0, 1, 0.4, 0.4, 0.4] },
};
const P = FABLED_FIGHT, WARN = 0.7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const span = ([a, b], rand) => a + rand() * (b - a);

/** The Fabled that can take a hooked fish at `zone` in conditions `tags` (any one of its `when` sets holds). */
export const fabledAt = (zone, tags) => FABLED.filter((f) => f.where.includes(zone.id) && f.when.some((set) => set.every((t) => tags.has(t))));

/**
 * Rolls whether a Fabled takes the Legendary or treasure `it` once it is won, on any rod: { id, kg } or null, with
 * chance FABLED_ODDS.p (FABLED_ODDS.treasure for a treasure) times the live sky events' boost (eventfish.js skyFabled), from the Fabled that take that kind of catch. `force`
 * (dev only, the `?fabled` hook) skips the chance and, where none can appear right now, takes any of the spot's.
 */
export function fabledOf(zone, tags, it, rod, rand = Math.random, force = false) {
  const takes = it?.kind === 'treasure' ? 'treasure' : it?.tier === 4 && it.kind !== 'junk' ? 'legend' : null;
  if (!takes) return null;
  if (!force && !(rand() < (takes === 'treasure' ? FABLED_ODDS.treasure : FABLED_ODDS.p) * skyFabled(tags))) return null;
  let list = fabledAt(zone, tags).filter((f) => f.takes === takes);
  if (!list.length && force) list = FABLED.filter((f) => f.takes === takes && f.where.includes(zone.id));
  if (!list.length) return null;
  const f = list[Math.floor(rand() * list.length)], [lo, hi] = f.kg;
  return { id: f.id, kg: Math.round(lo + (hi - lo) * Math.pow(rand(), 1.7)) };
}

const STAGES = 5;
/** Stage ends before this one are never tested: Hooked puts no strain on the line. */
const TESTED = 2;

/** Whether the rod's heading counts in fight `m` right now: only in the signature stage, and only for the creatures that pull the line sideways (the Caddy's coils, the Kraken's ink). */
export const aimed = (m) => m.phase === 3 && (m.sign === 'coils' || m.sign === 'ink');

/** The way to sweep the rod in fight `m` as the HUD shows it (-1 left, 1 right, 0 none), and whether the rod is there: against a coil, else against the pull shown (which ink can fake). */
export function sweepTo(m) {
  if (!aimed(m)) return { to: 0, ok: false };
  const to = m.coil ? -m.coil.dir : Math.abs(m.show) > P.head.calm ? -Math.sign(m.show) : 0;
  return { to, ok: !!to && Math.sign(m.rod) === to && Math.abs(m.rod) > 0.5 };
}

/** How strong `rod`'s line is against a Fabled's strain: 1 / its fight `rise` when that is under 1, else 1 (STRAIN). */
export const lineOf = (rod) => Math.max(1, 1 / (rod?.fight?.rise ?? 1));

/** The chance a line of strength `k` (lineOf) gives way at the end of a stage that wore it by `wear` (STRAIN). */
export function snapOdds(k, wear) {
  const floor = STRAIN.floor / k;
  return floor + (STRAIN.max - floor) * clamp(wear / (STRAIN.budget * k), 0, 1);
}

/**
 * Rolls the line's tests for a Fabled going on the line on `rod`, on the server: null on the Predator rig, which holds
 * it the whole fight; on any other rod one roll in [0, 1) for each of the fight's STAGES - 1 stage ends (finishing
 * stage 5 lands it), the first of which (Hooked's, TESTED) is never used. The line gives way at the first tested stage
 * end whose roll falls under snapOdds of that stage's wear.
 */
export function strainOf(rod, rand = Math.random) {
  if (rod?.id === FABLED_ODDS.rod) return null;
  return Array.from({ length: STAGES - 1 }, () => Math.floor(rand() * 1000) / 1000);
}

/** A stage's wear as the client reports it and both sides test it: rounded to 1/1000, held to [0, 99]; anything else counts as full. */
export const wearOf = (w) => (Number.isFinite(w) ? clamp(Math.round(w * 1000) / 1000, 0, 99) : 99);

/** The stage (2-4) after which the Fabled `line` (its `sr`, strainOf) gave way for the stage wear `wear` the client reported, or 0 if it held. */
export function snapAt(line, wear) {
  if (!Array.isArray(line?.sr)) return 0;
  const k = lineOf(ROD[line.rod]);
  for (let i = TESTED - 1; i < STAGES - 1; i++) if (!(line.sr[i] >= snapOdds(k, wearOf(Array.isArray(wear) ? wear[i] : null)))) return i + 1;
  return 0;
}

/**
 * A fight for the Fabled catch `c` (fishloot.js catchOf): five stages, the line already tight. With the line's tests
 * (`c.line.sr`, strainOf) it tracks the stage's wear and the wear of each stage it finished (`strain`, reported on landing).
 */
export function newFabledFight(c, rand = Math.random, hot = false) {
  const f = FAB[c.item.id], sr = Array.isArray(c.line?.sr) ? c.line.sr : null;
  return {
    fab: f.id, sign: f.sign, tier: 5, kind: 'fish', d: 0.75, F: P.F, R: null, runs: 1, phase: 1, phases: STAGES,
    zoneH: 0.24, zone: 0, zv: 0, fish: 0.3, fv: 0, target: 0.5, next: 0.4, prog: hot ? HOT_START : 0.3, hot: !!hot, hs: HOT_START - 0.3, tension: 0.3, stamina: 1,
    run: 0, runIn: span(P.F.runs, rand), warn: false, inside: false, red: false, t: 0,
    pull: 0, pullTo: 0, pullIn: 1.2, rod: 0, show: 0, wrong: false, against: false, misses: 0,
    evIn: 1.5, coil: null, ink: 0, fake: false, thrash: 0, band: false,
    ...(sr ? { sr, line: lineOf(ROD[c.line.rod]), wear: 0, fray: false, strain: [] } : {}),
  };
}

/**
 * Steps a Fabled fight by `dt` s. `hold` lifts the bar and pulls the line; `sweep` is where the player points the rod,
 * -1 left to 1 right (the strafe keys or the touch stick). Returns its events ('fray' once a stage's wear passes half the
 * line's budget, 'gave' when the line gives way at a stage end); sets `m.result` to 'won', 'lost' or 'snap' when it ends.
 */
export function stepFabled(m, dt, hold, sweep, rand = Math.random) {
  const ev = [], F = m.F, ph = m.phase, H = P.head;
  m.t += dt;
  moveZone(m, dt, hold);

  m.pullIn -= dt;
  if (m.pullIn <= 0) {
    m.pullTo = rand() < 0.2 ? 0 : (rand() < 0.5 ? -1 : 1) * (0.55 + rand() * 0.45);
    m.pullIn = span(H.every, rand);
    if (m.ink > 0) m.fake = rand() < P.ink.fake;
    if (m.pullTo && aimed(m)) ev.push('pull');
  }
  if (m.coil) m.pullTo = m.coil.dir;
  m.pull += (m.pullTo - m.pull) * (1 - Math.exp(-3 * dt));
  m.rod += clamp(clamp(sweep, -1, 1) - m.rod, -H.sweep * dt, H.sweep * dt);
  const pulling = aimed(m) && Math.abs(m.pull) > H.calm, a = -m.rod * Math.sign(m.pull);
  m.against = pulling && a > H.good;
  m.wrong = pulling && a < -H.good;
  const head = !pulling || m.against ? 1 : m.wrong ? 0 : H.slow;
  if (m.wrong) m.tension += H.rise * dt;

  const runs = ph === 5, breaching = ph === 4;
  if (ph === 2) {
    m.tension += (hold ? P.sound.up : -P.sound.down) * dt;
    m.run = 0;
  } else if (runs || breaching) {
    if (m.run > 0) {
      m.run -= dt;
      m.tension += hold ? dt * (breaching ? P.breach.rise : P.run.rise) : -dt * 1.6;
      if (hold) m.pulled = true;
      if (m.run <= 0) {
        m.run = 0;
        if (breaching && !m.pulled) {
          m.prog = Math.min(0.999, m.prog + P.breach.prog);
          ev.push('clean');
        }
        m.runIn = breaching ? span(P.breach.every, rand) : span(F.runs, rand);
        m.target = clamp(m.fish + (rand() - 0.5) * 0.4, 0.1, 0.9);
        m.next = 0.6;
        ev.push('calm');
      }
    } else {
      m.tension -= dt * 0.9;
      m.runIn -= dt;
      if (m.runIn < WARN && m.runIn + dt >= WARN) ev.push('warn');
      if (m.runIn <= 0) {
        m.run = breaching ? P.breach.run : 1 + rand() * 0.5;
        m.pulled = false;
        if (breaching) m.seen = true;
        ev.push(breaching ? 'breach' : 'run');
      }
    }
  } else {
    m.tension -= dt * 0.9;
    if (ph === 3) signature(m, dt, hold, rand, ev);
    if (m.result) return ev;
  }
  m.tension = clamp(m.tension, 0, 1);
  if (m.tension >= 1) {
    m.result = 'snap';
    return ev;
  }
  if (m.sr && m.tension > STRAIN.free) {
    m.wear += (m.tension - STRAIN.free) * dt;
    if (!m.fray && m.wear >= STRAIN.budget * m.line * 0.5) {
      m.fray = true;
      ev.push('fray');
    }
  }
  m.warn = (runs || breaching) && m.run <= 0 && m.runIn < WARN;

  if (ph === 2) {
    m.target = 0.06;
    m.next = 1;
  }
  moveFish(m, dt, rand, ev, breaching ? 3.4 : 2.2);
  if (ph === 2) m.inside = m.band = m.tension >= P.sound.band[0] && m.tension < P.sound.band[1];
  else m.band = false;
  if (ph !== 2) m.stamina = clamp(m.stamina + (m.inside ? -0.2 : 0.04) * dt, 0, 1);
  m.show = m.ink > 0 && m.fake ? -m.pull : m.pull;

  if (m.run <= 0) {
    let d;
    if (ph === 2) d = m.band ? P.sound.gain * head : m.tension < P.sound.band[0] ? -P.sound.loss : 0;
    else if (!m.inside) d = -(F.loss + m.d * 0.06) * (m.prog < P.grace.at[ph] ? Math.max(P.grace.min[ph], m.prog / P.grace.at[ph]) : 1);
    else d = ph === 5 && m.stamina >= P.final.count ? 0 : gainOf(F, m.d, m.stamina, ph === 5) * head;
    if (m.ink > 0 && d > 0) d *= 0.8;
    m.prog = clamp(m.prog + d * dt, 0, 1);
  }
  if (m.prog <= 0) {
    m.result = 'lost';
    return ev;
  }
  if (m.prog >= 1) {
    if (m.phase >= m.phases) {
      m.result = 'won';
      return ev;
    }
    if (m.sr && m.phase >= TESTED) {
      const w = (m.strain[m.phase - 1] = wearOf(m.wear));
      m.wear = 0;
      m.fray = false;
      if (!(m.sr[m.phase - 1] >= snapOdds(m.line, w))) {
        m.result = 'snap';
        ev.push('gave');
        return ev;
      }
    }
    m.phase++;
    m.prog = m.phase === 5 ? 0.6 : 0.5;
    m.stamina = m.phase === 5 ? P.final.stamina : 0.9;
    m.run = 0;
    m.runIn = m.phase === 4 ? 1.2 : 2.5;
    m.tension = m.phase === 2 ? 0.5 : m.tension * 0.5;
    m.evIn = 1.5;
    m.coil = null;
    m.ink = m.thrash = 0;
    if (m.phase === 5) m.zoneH *= P.final.zone;
    ev.push('phase');
  }
  return ev;
}

/** The signature stage's own moves: the Caddy's coils, the Kraken's ink and Old Jaws' thrashing. */
function signature(m, dt, hold, rand, ev) {
  if (m.sign === 'coils') {
    const C = P.coil;
    if (m.coil) {
      m.coil.t -= dt;
      if (Math.sign(m.rod) === -m.coil.dir && Math.abs(m.rod) > 0.5) m.coil.held += dt;
      if (m.coil.held >= C.need) {
        m.prog = Math.min(0.999, m.prog + C.prog);
        m.coil = null;
        m.evIn = span(C.every, rand);
        ev.push('unwind');
      } else if (m.coil.t <= 0) {
        m.prog -= C.miss;
        m.tension += C.tension;
        m.misses++;
        m.coil = null;
        m.evIn = span(C.every, rand);
        ev.push('tangle');
      }
    } else if ((m.evIn -= dt) <= 0) {
      m.coil = { dir: rand() < 0.5 ? -1 : 1, t: C.win, held: 0 };
      ev.push('coil');
    }
  } else if (m.sign === 'ink') {
    const I = P.ink;
    if (m.ink > 0) {
      m.ink -= dt;
      if (m.ink <= 0) {
        m.ink = 0;
        m.fake = false;
        m.evIn = span(I.every, rand);
        ev.push('clear');
      }
    } else if ((m.evIn -= dt) <= 0) {
      m.ink = span(I.dark, rand);
      m.fake = rand() < I.fake;
      ev.push('ink');
    }
  } else if (m.sign === 'bite' || m.sign === 'pinch') {
    const B = P.bite;
    if (m.thrash > 0) {
      if (hold) m.tension += dt * 1.2;
      if (!hold) {
        m.thrash = 0;
        m.prog = Math.min(0.999, m.prog + B.prog);
        m.evIn = span(B.every, rand);
        ev.push('slack');
      } else if ((m.thrash -= dt) <= 0) {
        m.thrash = 0;
        m.result = 'snap';
        ev.push('cut');
      }
    } else if ((m.evIn -= dt) <= 0) {
      m.thrash = B.win;
      ev.push('thrash');
    }
  }
}

/** The time an expert takes to land a Fabled, in s: every stage filled with the fish in the bar and the rod against the pull, before its runs, breaches and signature moves; `hot` with a full hot hand's head start on the first stage. */
export function fabledPar(hot = false) {
  const F = P.F, d = 0.75, dt = 1 / 30;
  let t = 0, prog = hot ? HOT_START : 0.3, stamina = 1, phase = 1;
  for (; t < 600; t += dt) {
    if (phase === 2) prog += P.sound.gain * dt;
    else {
      if (!(phase === 5 && stamina >= P.final.count)) prog += gainOf(F, d, stamina, phase === 5) * dt;
      stamina = Math.max(0, stamina - 0.2 * dt);
    }
    if (prog < 1) continue;
    if (phase >= 5) break;
    phase++;
    prog = phase === 5 ? 0.6 : 0.5;
    stamina = phase === 5 ? P.final.stamina : 0.9;
  }
  return t;
}

/**
 * The chat line telegraphing a Fabled fight to everyone (net/multiplayer.js, or fishing.js with no region), as chat
 * notice parts: `who` is the player's name part (or the local player's, net/chat.js YOU), `st` 'on', 'won' or 'lost', `zone` the spot's name. A 'lost' with a null
 * `id` leaves the creature unnamed (its loser had never caught it and it never breached). Null otherwise.
 */
export function fabledNotice(st, who, id, zone) {
  const f = FAB[id];
  if (typeof zone !== 'string' || (!f && (st !== 'lost' || id != null))) return null;
  const name = f ? { text: f.name, color: TIER_INK[f.tier] } : 'Something enormous';
  if (st === 'on') return [who, (who?.you ? ' have' : ' has') + ' something enormous on the line at ' + zone];
  if (st === 'won') return [who, ' landed ', name, ' at ' + zone + '!'];
  if (st === 'lost') return [name, ' got away from ', who, ' at ' + zone];
  return null;
}
