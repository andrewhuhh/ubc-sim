// The Hair-Trigger Jig Rod's beatmap (roddata.js tackle.map): each cast plays a short map of taps before any fish can
// bite. The server picks the map's seed at the cast (economy/actions.js 'cast'), grades the taps the client reports
// against its own clock at 'beat', and only then rolls the catch, with the map's level lifting the spot's Rare, Epic
// and Legendary bite weights (fishloot.js roll). fishing.js plays the same map from the same seed and shows the grade
// the server answers. Pure: Node, the Worker and the browser all load it.
//
// v: the map's version, which a client that plays it names on its cast (economy/actions.js 'cast'); a cast without it
//   gets an ordinary line, never lifted.
// lead: ms from the cast (the server's line.at) to the first note. stages: how many phrases a map plays, each of
//   `notes` taps; `bars` the gaps (ms) inside a phrase, one picked per stage from the seed; `rest` ms between phrases.
// win: a tap within `perfect` ms of its note is Perfect, within `good` Good, within `miss` it takes the note as a
//   miss; a note no tap took by `miss` ms after it is a miss, and so is a tap with no note in reach (a stray). Taps
//   in the lead-in are free.
// lives: the map fails at this many misses. It ends there, or `win.miss` ms after its last note.
// gap: the least time (ms) from the map's end to the bite, so the last note's tap can never strike a bite. A map that
//   fails early still ends, for the jig and its bite, where it would have played through (economy/actions.js 'beat').
// s: the share of the best score a clean map needs for an S (Perfect 1, Good `goodPts`).
// lift: the bite weight multipliers of Rare, Epic and Legendary at each level (0 to 4), one row per tier; bounded at
//   the last level and never falling as the level climbs.
export const MAP = {
  v: 1,
  lead: 1000,
  stages: 3,
  notes: 3,
  bars: [[400, 400], [300, 600], [600, 300], [450, 450], [300, 300]],
  rest: 400,
  win: { perfect: 60, good: 120, miss: 180 },
  lives: 3,
  gap: 700,
  s: 0.85,
  goodPts: 0.6,
  lift: [
    [1, 1.045, 1.105, 1.18, 1.3],
    [1, 1.09, 1.21, 1.36, 1.6],
    [1, 1.18, 1.42, 1.72, 2.2],
  ],
};

/** The level of a map: one per phrase cleared before it failed, and one more for an S. */
export const GRADES = ['D', 'C', 'B', 'A', 'S'];
export const LEVEL_MAX = GRADES.length - 1;

const mix = (s) => {
  let x = s >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** The notes of the map with `seed`: [{ t, st }], t in ms after the cast, st the phrase (0 up). */
export function notesOf(seed) {
  const r = mix(seed), out = [];
  let t = MAP.lead;
  for (let st = 0; st < MAP.stages; st++) {
    const bar = MAP.bars[Math.floor(r() * MAP.bars.length)];
    for (let i = 0; i < MAP.notes; i++) {
      out.push({ t, st });
      if (i < MAP.notes - 1) t += bar[i % bar.length];
    }
    t += MAP.rest;
  }
  return out;
}

/** When (ms after the cast) the map with `seed` ends if it is played through. */
export const fullEnd = (seed) => notesOf(seed).at(-1).t + MAP.win.miss;

/**
 * Grades taps `w` (ascending ms after the cast, as tackle.js workOf cleans them) against `notes`, as far as `upto` ms
 * after the cast: each note's mark ('p' Perfect, 'g' Good, 'm' miss, null not reached yet), the misses, when the map
 * ended (ms after the cast; null while it still runs), whether it failed, the phrases cleared so far, the score (0 to 1),
 * the level (0 to LEVEL_MAX) and its grade letter. The same taps always grade the same.
 */
export function judge(notes, w, upto = Infinity) {
  const W = MAP.win, marks = notes.map(() => null);
  let next = 0, misses = 0, end = null, fail = false, failAt = -1;
  const miss = (at, i = -1) => {
    misses++;
    if (misses < MAP.lives) return;
    fail = true;
    end = at;
    failAt = i;
  };
  const expire = (x) => {
    while (end == null && next < notes.length && notes[next].t + W.miss < x) {
      marks[next] = 'm';
      miss(notes[next].t + W.miss, next);
      next++;
    }
  };
  for (const x of w) {
    if (x > upto) break;
    expire(x);
    if (end != null || next >= notes.length) break;
    const n = notes[next];
    if (x < n.t - W.miss) {
      if (x >= notes[0].t - W.miss) miss(x);
      if (end != null) break;
      continue;
    }
    const d = Math.abs(x - n.t);
    marks[next] = d <= W.perfect ? 'p' : d <= W.good ? 'g' : 'm';
    if (marks[next] === 'm') miss(x, next);
    next++;
    if (end != null) break;
  }
  expire(upto);
  if (end == null && next >= notes.length) end = notes.at(-1).t + W.miss;
  if (end != null && end > upto) end = null;
  let cleared = 0;
  for (let st = 0; st < MAP.stages; st++) {
    const ix = notes.flatMap((n, i) => (n.st === st ? [i] : []));
    if (ix.every((i) => marks[i]) && !ix.includes(failAt)) cleared++;
    else break;
  }
  const score = marks.reduce((s, m) => s + (m === 'p' ? 1 : m === 'g' ? MAP.goodPts : 0), 0) / notes.length;
  const level = end == null ? 0 : Math.min(LEVEL_MAX, cleared + (!fail && !misses && score >= MAP.s ? 1 : 0));
  return { marks, misses, end, fail, cleared, score, level, grade: end == null ? null : GRADES[level] };
}

/** The bite weight multipliers [Rare, Epic, Legendary] at \`level\` (clamped to 0 to LEVEL_MAX). */
export const liftOf = (level) => {
  const l = Math.max(0, Math.min(LEVEL_MAX, Math.floor(level) || 0));
  return MAP.lift.map((row) => row[l]);
};
