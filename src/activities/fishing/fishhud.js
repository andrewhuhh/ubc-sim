// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag), a jig's beatmap lane, the dead-line chip and the fight's reel; and in the corner
// stack (#corner) the catch streak. fishing.js runs them (the catch card is ui/kit/findcard.js); tools/capture.js mounts
// the same markup.
import { MAP, GRADES, notesOf, judge, fullEnd } from './beatmap.js';
import { STREAK } from '../../economy/actions.js';

/** How many notes the beatmap lane holds; how long (ms) its cursor runs before the first note and after the last. */
export const LANE = { notes: MAP.stages * MAP.notes, pre: 300, post: 200 };

/** Builds the HUD elements in `hud`, all hidden, and the streak chip in `corner` (before its speedometer), and returns them with their parts. */
export function fishHud(hud, corner = hud) {
  const el = (tag, id, html = '', host = hud) => {
    const e = document.createElement(tag);
    e.id = id;
    e.hidden = true;
    e.innerHTML = html;
    host.insertBefore(e, host === corner ? corner.querySelector('#speedo') : null);
    return e;
  };
  const out = {
    bite: el('div', 'fish-bite', '<div><b>!</b><i></i></div>'),
    tackle: el('div', 'fish-tackle', '<div class="ft-bar"><i></i></div><div class="ft-ten"><i></i></div><div class="ft-col"><b></b><i></i></div><b class="ft-name">Hot hand</b>'),
    dead: el('div', 'fish-dead', '<b></b>'),
    map: el('div', 'fish-map', '<div class="fm-lane">' + '<b></b>'.repeat(LANE.notes) + '<i class="fm-cur"></i></div><div class="fm-pips">' + '<i></i>'.repeat(MAP.stages) + '</div><b class="fm-grade">' + GRADES.map((g) => '<i>' + g + '</i>').join('') + '</b>'),
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><div class="fr-head"><i></i><b></b></div><b class="fr-alert"></b>'),
    streak: el('div', 'fish-streak', '<span>Streak</span><b>0</b><small></small><span class="fs-pips"></span>', corner),
  };
  const r = out.reel, t = out.tackle, k = out.streak, mp = out.map;
  mp.hidden = false;
  mp.className = 'fm';
  k.className = 'ui-chip sm';
  k.setAttribute('role', 'status');
  const els = Object.assign(out, { mapLane: mp.querySelector('.fm-lane'), mapCur: mp.querySelector('.fm-cur'), mapNotes: [...mp.querySelectorAll('.fm-lane b')], mapPips: [...mp.querySelectorAll('.fm-pips i')], mapGrade: mp.querySelector('.fm-grade'), mapLetters: [...mp.querySelectorAll('.fm-grade i')], skN: k.querySelector('b'), skMax: k.querySelector('small'), skPips: k.querySelector('.fs-pips'), tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), pull: r.querySelector('.fr-head i'), rodMark: r.querySelector('.fr-head b') });
  return els;
}

/**
 * Plays a whole map through its grade on the lane `el` (fishHud's parts, as the game holds them) over real frames
 * before unlock, unseen (`fm-warm`), so the first live map styles, paints and composites nothing for the first time;
 * its taps land perfect, good and missed, and it shows its grade and then an S. It
 * resolves once the lane is back at a map's start. The lane takes no input, and a live map's first paint ends it.
 */
export function warmMap(el) {
  const notes = notesOf(0), taps = notes.flatMap((n, i) => (i === 4 ? [] : [n.t + (i % 3) * 45])), end = fullEnd(0) + 100, ts = [];
  for (let t = 0; t < end; t += 120) ts.push(t);
  for (let i = 0; i < 8; i++) ts.push(end);
  el.mapWarm = true;
  el.map.style.transform = 'translate(50vw, 50vh)';
  return new Promise((done) => {
    setTimeout(done, WARM_WAIT);
    let i = 0, hides = 0;
    const step = () => {
      if (!el.mapWarm) return done();
      if (i < ts.length) {
        const t = ts[i++], j = judge(notes, taps.filter((x) => x <= t), t), again = i > ts.length - 4;
        if (i === ts.length - 3) el.mapStage = 0;
        paintMap(el, { t, notes, marks: j.marks, cleared: j.cleared, hit: WARM_HITS[i % WARM_HITS.length], grade: j.end == null ? null : again ? 'S' : GRADES[j.level] }, true);
      } else if (hides++ < 8) hideMap(el, true);
      else {
        el.mapWarm = false;
        set(el.map, 'fm');
        return done();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/**
 * Paints the tackle meter from `tk` (fishing.js tackleHud): its kind `k` as classes, the meter `v` (0 to 1 toward a
 * snag, or a hot hand), a snag's tension `ten`, and on a jig `g`, the share of its sink spent falling, where fish take it.
 */
export function paintTackle(el, tk) {
  el.tackle.className = tk.k;
  el.tkBar.style.setProperty('--v', tk.v.toFixed(3));
  el.tkTen.style.setProperty('--v', (tk.ten ?? 0).toFixed(3));
  if (tk.g == null) return;
  el.tkCol.style.setProperty('--v', tk.v.toFixed(3));
  el.tkCol.style.setProperty('--g', tk.g.toFixed(3));
}

/**
 * The beatmap lane is never `hidden`: it stays laid out, invisible until `fm-show`, with every grade letter set in its grade
 * chip from the start (one shown by its class), so a map and its grade shape no text and lay out nothing new. Its
 * classes are its own (fm-), so a change restyles only the part it is on, never the parts inside it.
 * The notes stand still, each where its time falls along the lane, and one cursor runs across them at the map's pace.
 * Hides it (`hideMap`, which also puts a few of its parts back to a map's start each frame) or paints it from `m`
 * (fishing.js mapHud). A change spreads over frames: a map's notes are placed a third a frame while the lane is still
 * invisible, and it shows the frame after; a grade sets its letter and colours, then shows the chip, a frame each. From `m`: `t` ms
 * since the cast, the map's `notes` and their `marks`
 * (beatmap.js judge), the phrases `cleared`, the last mark `hit` ('p', 'g' or 'm', for a flash on the cursor) and the final `grade` letter once the map is over.
 */
export function hideMap(el, warm = false) {
  if (el.mapWarm && !warm) return;
  set(el.map, el.mapWarm ? 'fm fm-warm' : 'fm');
  el.mapPrimed = 0;
  el.mapStage = 0;
  let n = MAP_RESET;
  const step = (e, k) => {
    if (n > 0 && e.className !== k) {
      e.className = k;
      n--;
    }
  };
  step(el.mapGrade, 'fm-grade');
  step(el.mapLane, 'fm-lane');
  step(el.mapCur, 'fm-cur');
  el.mapNotes.forEach((e) => step(e, ''));
  el.mapPips.forEach((e) => step(e, ''));
  if (n > 0) prop(el.mapCur, '--c', '0.0000');
}

/** The flashes warmMap plays in turn, so the live lane meets none of them for the first time. */
const WARM_HITS = [null, 'p', null, 'g', null, 'm'];
/** The longest unlock waits on warmMap (ms), for a page whose frames don't run while it is hidden. */
const WARM_WAIT = 3000;

/** How many of the lane's parts a hidden frame puts back to a map's start, so the next map's first frame restyles only what it moves; how many frames a map's notes are placed over while the lane is still invisible. */
const MAP_RESET = 3;
const MAP_PRIME = 3;

export function paintMap(el, m, warm = false) {
  if (el.mapWarm && !warm) {
    el.mapWarm = false;
    el.mapPrimed = 0;
    el.mapStage = 0;
  }
  const g = m.grade, primed = el.mapPrimed || 0, shown = primed >= MAP_PRIME, stage = g ? Math.min(3, (el.mapStage || 0) + 1) : 0;
  const place = !shown || el.mapFor !== m.notes, upto = shown ? LANE.notes : (primed + 1) * Math.ceil(LANE.notes / MAP_PRIME);
  el.mapPrimed = primed + 1;
  el.mapStage = stage;
  if (shown) el.mapFor = m.notes;
  set(el.map, CLS.map[(shown ? 1 : 0) + (el.mapWarm ? 2 : 0)]);
  set(el.mapCur, CLS.cur[m.hit] || 'fm-cur');
  set(el.mapLane, m.hit === 'm' && !g ? 'fm-lane fm-miss' : 'fm-lane');
  set(el.mapGrade, stage === 3 ? CLS.graded[g] : stage === 2 ? CLS.grade[g] : 'fm-grade');
  if (stage === 2) for (const e of el.mapLetters) set(e, e.textContent === g ? 'fm-letter' : '');
  const a = m.notes[0].t - LANE.pre, len = m.notes.at(-1).t + LANE.post - a;
  if (!g || stage === 1) prop(el.mapCur, '--c', g ? '1.0000' : Math.min(1, Math.max(0, (m.t - a) / len)).toFixed(4));
  for (let i = 0; i < upto; i++) {
    const e = el.mapNotes[i], n = m.notes[i];
    set(e, n ? CLS.note[m.marks[i]] || '' : 'fm-off');
    if (n && place) prop(e, '--x', ((n.t - a) / len).toFixed(4));
  }
  for (let i = 0; i < el.mapPips.length; i++) set(el.mapPips[i], i < m.cleared ? 'fm-pip' : '');
}

/** The lane's classes by state, built once so a frame that changes nothing builds no strings. */
const CLS = {
  map: ['fm', 'fm fm-show', 'fm fm-warm', 'fm fm-show fm-warm'],
  cur: { p: 'fm-cur fm-p', g: 'fm-cur fm-g' },
  note: { p: 'fm-mp', g: 'fm-mg', m: 'fm-mm' },
  grade: Object.fromEntries(GRADES.map((g) => [g, 'fm-grade fm-g' + g])),
  graded: Object.fromEntries(GRADES.map((g) => [g, 'fm-grade fm-g' + g + ' fm-graded'])),
};

/** Sets a class or a style property only when it changes, so a still frame restyles nothing. */
const set = (e, k) => {
  if (e.className !== k) e.className = k;
};
const prop = (e, k, v) => {
  if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v);
};

/**
 * The catch streak as rod `rod` (roddata.js; null for the starter rod) plays the server's streak `sk` (economy/actions.js
 * meter.sk), or null where it does nothing or isn't known: `n` of `max` counts (a cast caps the streak at the rod's
 * max), and `from`, where the rod's shiny odds start to climb. The Dredge Rod catches only junk and treasure, which
 * neither roll tiers nor move the streak.
 */
export function streakChip(rod, sk) {
  if (!Number.isInteger(sk) || sk < 0 || rod?.scrap) return null;
  const S = rod?.streak ?? STREAK;
  return { n: Math.min(sk, S.max), max: S.max, from: rod?.streak?.from ?? null };
}

/** Paints the streak chip from `c` (streakChip): the count, the max, a pip per streak with the shiny climb marked from `from`. */
export function paintStreak(el, c) {
  const k = el.streak;
  k.classList.toggle('full', c.n >= c.max);
  k.classList.toggle('ramp', c.from != null && c.n >= c.from);
  el.skN.textContent = String(c.n);
  el.skMax.textContent = '/' + c.max;
  if (el.skPips.childElementCount !== c.max) el.skPips.innerHTML = '<i></i>'.repeat(c.max);
  [...el.skPips.children].forEach((p, i) => {
    p.classList.toggle('on', i < c.n);
    p.classList.toggle('up', c.from != null && i >= c.from - 1);
  });
}
