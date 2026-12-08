// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag), a jig's beatmap lane, the dead-line chip and the fight's reel; and in the corner
// stack (#corner) the catch streak. fishing.js runs them (the catch card is ui/kit/findcard.js); tools/capture.js mounts
// the same markup.
import { MAP, GRADES, notesOf } from './beatmap.js';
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
    map: el('div', 'fish-map', '<canvas class="fm-lane"></canvas><b class="fm-grade">' + GRADES.map((g) => '<i>' + g + '</i>').join('') + '</b>'),
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><div class="fr-head"><i></i><b></b></div><b class="fr-alert"></b>'),
    streak: el('div', 'fish-streak', '<span>Streak</span><b>0</b><small></small><span class="fs-pips"></span>', corner),
  };
  const r = out.reel, t = out.tackle, k = out.streak, mp = out.map;
  mp.hidden = false;
  mp.className = 'fm';
  k.className = 'ui-chip sm';
  k.setAttribute('role', 'status');
  const els = Object.assign(out, { mapLane: laneOf(mp.querySelector('canvas')), mapGrade: mp.querySelector('.fm-grade'), mapLetters: [...mp.querySelectorAll('.fm-grade i')], skN: k.querySelector('b'), skMax: k.querySelector('small'), skPips: k.querySelector('.fs-pips'), tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), pull: r.querySelector('.fr-head i'), rodMark: r.querySelector('.fr-head b') });
  return els;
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
 * The beatmap lane is one canvas (`laneOf`, built with the HUD and drawn once there, so a map's first frame creates,
 * compiles and lays out nothing), redrawn only on a frame where something on it changes: the nine notes stand where
 * their times fall, filled once judged, and one cursor runs across them at the map's pace, with the phrases cleared as
 * pips below. Its grade chip is markup, every letter laid out from the start and one shown by its class.
 * Hides it (`hideMap`) or paints it from `m` (fishing.js mapHud): `t` ms since the cast, the map's `notes` and their
 * `marks` (beatmap.js judge), the phrases `cleared`, the last mark `hit` ('p', 'g' or 'm', a flash on the cursor or
 * the lane) and the final `grade` letter once the map is over. A map's first frame is drawn while the lane is still
 * invisible and it shows the frame after; a grade sets its letter and colours, then shows the chip, a frame each.
 */
export function hideMap(el) {
  set(el.map, 'fm');
  el.mapShown = false;
  el.mapStage = 0;
  set(el.mapGrade, 'fm-grade');
}

export function paintMap(el, m) {
  const g = m.grade, shown = !!el.mapShown, stage = g ? Math.min(3, (el.mapStage || 0) + 1) : 0;
  el.mapShown = true;
  el.mapStage = stage;
  set(el.map, shown ? 'fm fm-show' : 'fm');
  set(el.mapGrade, stage === 3 ? GRADED[g] : stage === 2 ? GRADE[g] : 'fm-grade');
  if (stage === 2) for (const e of el.mapLetters) set(e, e.textContent === g ? 'fm-letter' : '');
  el.mapLane.paint(m, !shown);
}

const GRADE = Object.fromEntries(GRADES.map((g) => [g, 'fm-grade fm-g' + g]));
const GRADED = Object.fromEntries(GRADES.map((g) => [g, 'fm-grade fm-g' + g + ' fm-graded']));

/**
 * The lane's canvas `cv`, sized for the screen, with its colours and sizes taken from the UI tokens (again when the
 * page's theme class changes) and a whole map drawn on it once. `paint(m, fresh)` redraws it from `m` when the cursor
 * has moved a device pixel or a mark, flash or phrase changed, or always when `fresh` (a map's first frame).
 */
function laneOf(cv) {
  const ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), marks = [], c = {};
  let theme = null, cur = -1, hit, cleared = -1, notes = null, w, h;
  const read = () => {
    theme = document.documentElement.className;
    const css = getComputedStyle(cv), px = (k) => parseFloat(css.getPropertyValue(k)) || 0, col = (k) => css.getPropertyValue(k).trim();
    Object.assign(c, { s1: px('--ui-s1'), s2: px('--ui-s2'), s3: px('--ui-s3'), s4: px('--ui-s4'), s5: px('--ui-s5'), s6: px('--ui-s6'), s7: px('--ui-s7'), bw: px('--ui-bw'), bws: px('--ui-bw-strong') });
    Object.assign(c, { lane: col('--ui-scrim-2'), edge: col('--ui-scrim-3'), ink: col('--ui-hud-ink'), p: col('--ui-gold'), g: col('--ui-green'), m: col('--ui-red') });
    c.w = c.s7 * 6;
    c.run = c.w - c.s4 * 2;
    w = c.w + c.bws * 2;
    h = c.s6 + c.s1 + c.s2 + c.bws * 2;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  };
  const draw = (m) => {
    const a = m.notes[0].t - LANE.pre, len = m.notes.at(-1).t + LANE.post - a, o = c.bws, mid = o + c.s6 / 2, miss = m.hit === 'm' && !m.grade;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.roundRect(o, o, c.w, c.s6, c.s6 / 2);
    ctx.fillStyle = c.lane;
    ctx.fill();
    ctx.lineWidth = miss ? c.bws : c.bw;
    ctx.strokeStyle = miss ? c.m : c.edge;
    ctx.stroke();
    for (let i = 0; i < m.notes.length && i < LANE.notes; i++) {
      const x = o + c.s4 + ((m.notes[i].t - a) / len) * c.run, k = m.marks[i];
      ctx.beginPath();
      if (k) {
        ctx.arc(x, mid, c.s3 / 2, 0, Math.PI * 2);
        ctx.globalAlpha = k === 'm' ? 0.8 : 1;
        ctx.fillStyle = c[k];
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.arc(x, mid, c.s3 / 2 - c.bws / 2, 0, Math.PI * 2);
        ctx.fillStyle = c.edge;
        ctx.fill();
        ctx.lineWidth = c.bws;
        ctx.strokeStyle = c.ink;
        ctx.stroke();
      }
    }
    const x = o + c.s4 + cur / dpr;
    ctx.beginPath();
    ctx.roundRect(x - c.s1 / 2, o + c.s1, c.s1, c.s5, c.s1 / 2);
    ctx.fillStyle = m.hit === 'p' || m.hit === 'g' ? c[m.hit] : c.ink;
    ctx.fill();
    for (let i = 0; i < MAP.stages; i++) {
      ctx.beginPath();
      ctx.arc(o + c.w / 2 + (i - (MAP.stages - 1) / 2) * (c.s2 + c.s1), o + c.s6 + c.s1 + c.s2 / 2, c.s2 / 2, 0, Math.PI * 2);
      ctx.fillStyle = i < m.cleared ? c.p : c.edge;
      ctx.fill();
      ctx.lineWidth = c.bw;
      ctx.strokeStyle = c.lane;
      ctx.stroke();
    }
  };
  const lane = {
    paint(m, fresh) {
      if (fresh && theme !== document.documentElement.className) read();
      const a = m.notes[0].t - LANE.pre, len = m.notes.at(-1).t + LANE.post - a;
      const at = Math.round((m.grade ? 1 : Math.min(1, Math.max(0, (m.t - a) / len))) * c.run * dpr);
      let dirty = fresh || at !== cur || m.hit !== hit || m.cleared !== cleared || m.notes !== notes;
      for (let i = 0; i < LANE.notes; i++) if (marks[i] !== m.marks[i]) (marks[i] = m.marks[i]), (dirty = true);
      if (!dirty) return;
      cur = at;
      hit = m.hit;
      cleared = m.cleared;
      notes = m.notes;
      draw(m);
    },
  };
  read();
  const warm = notesOf(0);
  lane.paint({ t: warm[4].t, notes: warm, marks: ['p', 'g', 'm'], cleared: 1, hit: 'p', grade: null }, true);
  return lane;
}

/** Sets a class only when it changes, so a still frame restyles nothing. */
const set = (e, k) => {
  if (e.className !== k) e.className = k;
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
