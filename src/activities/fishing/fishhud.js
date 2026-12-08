// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag), a jig's beatmap lane, the dead-line chip and the fight's reel; and in the corner
// stack (#corner) the catch streak. fishing.js runs them (the catch card is ui/kit/findcard.js); tools/capture.js mounts
// the same markup.
import { MAP, GRADES, notesOf, judge } from './beatmap.js';
import { STREAK } from '../../economy/actions.js';

/** How many notes the beatmap lane holds; how far ahead of the ring (ms) a note comes into view. */
export const LANE = { notes: MAP.stages * MAP.notes, ahead: 1500 };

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
    map: el('div', 'fish-map', '<div class="fm-lane"><i class="fm-ring"></i>' + '<b class="off"></b>'.repeat(LANE.notes) + '</div><div class="fm-pips">' + '<i></i>'.repeat(MAP.stages) + '</div><b class="fm-grade">' + GRADES.map((g) => '<i>' + g + '</i>').join('') + '</b>'),
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><div class="fr-head"><i></i><b></b></div><b class="fr-alert"></b>'),
    streak: el('div', 'fish-streak', '<span>Streak</span><b>0</b><small></small><span class="fs-pips"></span>', corner),
  };
  const r = out.reel, t = out.tackle, k = out.streak, mp = out.map;
  mp.hidden = false;
  mp.className = 'fm';
  k.className = 'ui-chip sm';
  k.setAttribute('role', 'status');
  const els = Object.assign(out, { mapLane: mp.querySelector('.fm-lane'), mapRing: mp.querySelector('.fm-ring'), mapNotes: [...mp.querySelectorAll('.fm-lane b')], mapPips: [...mp.querySelectorAll('.fm-pips i')], mapGrade: mp.querySelector('.fm-grade'), mapLetters: [...mp.querySelectorAll('.fm-grade i')], skN: k.querySelector('b'), skMax: k.querySelector('small'), skPips: k.querySelector('.fs-pips'), tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), pull: r.querySelector('.fr-head i'), rodMark: r.querySelector('.fr-head b') });
  const warm = notesOf(0), j = judge(warm, warm.map((n) => n.t), Infinity);
  paintMap(els, { t: warm[0].t, notes: warm, marks: j.marks, cleared: j.cleared, lead: 1, hit: 'p', grade: GRADES[j.level] });
  hideMap(els);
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
 * The beatmap lane is never `hidden`: it stays laid out, invisible until `on`, with every grade letter set in its grade
 * chip from the start (one shown by its class), so a map and its grade shape no text and lay out nothing new.
 * Hides it (`hideMap`) or paints it from `m` (fishing.js mapHud): `t` ms since the cast, the map's `notes` and their `marks`
 * (beatmap.js judge), the phrases `cleared`, the lead-in's share gone `lead`, the last mark `hit` ('p', 'g' or 'm', for a
 * flash on the ring) and the final `grade` letter once the map is over.
 */
export function hideMap(el) {
  set(el.map, 'fm');
}

export function paintMap(el, m) {
  set(el.map, 'fm on');
  set(el.mapRing, 'fm-ring' + (m.hit === 'p' || m.hit === 'g' ? ' ' + m.hit : ''));
  set(el.mapLane, 'fm-lane' + (m.grade ? ' over' : '') + (m.hit === 'm' ? ' miss' : ''));
  set(el.mapGrade, 'fm-grade' + (m.grade ? ' on g-' + m.grade : ''));
  if (m.grade) el.mapLetters.forEach((e) => set(e, e.textContent === m.grade ? 'on' : ''));
  prop(el.mapRing, '--v', m.lead.toFixed(3));
  el.mapNotes.forEach((e, i) => {
    const n = m.notes[i], mark = n ? m.marks[i] : null, d = n ? (n.t - m.t) / LANE.ahead : 2;
    const show = !!n && !m.grade && d <= 1 && (mark ? m.t - n.t < 220 : d > -0.12);
    set(e, show ? (mark ? 'm-' + mark : '') : 'off');
    if (show) prop(e, '--d', Math.max(-0.12, d).toFixed(4));
  });
  el.mapPips.forEach((e, i) => set(e, i < m.cleared ? 'on' : ''));
}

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
