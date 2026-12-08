// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag), the dead-line chip and the fight's reel; and in the corner stack (#corner) the
// catch streak. fishing.js runs them (the catch card is ui/kit/findcard.js); tools/capture.js mounts the same markup.

import { STREAK } from '../../economy/actions.js';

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
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><div class="fr-head"><i></i><b></b></div><b class="fr-alert"></b>'),
    streak: el('div', 'fish-streak', '<span>Streak</span><b>0</b><small></small><span class="fs-pips"></span>', corner),
  };
  const r = out.reel, t = out.tackle, k = out.streak;
  k.className = 'ui-chip sm';
  k.setAttribute('role', 'status');
  return Object.assign(out, { skN: k.querySelector('b'), skMax: k.querySelector('small'), skPips: k.querySelector('.fs-pips'), tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), pull: r.querySelector('.fr-head i'), rodMark: r.querySelector('.fr-head b') });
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
