// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag, a Deep-Sea drop's line counter), the dead-line chip and the fight's reel; and in the corner stack (#corner) the
// catch streak. fishing.js runs them (the catch card is ui/kit/findcard.js); tools/capture.js mounts the same markup.

import { STREAK } from '../../economy/actions.js';

/** The catch on the reel rail, one white silhouette per tier (common to Legendary, then the Fabled's crowned eye); junk shows as a common. */
export const RAIL_FISH = [
  'M7 10C10 6.5 16 6.5 19 10C16 13.5 10 13.5 7 10ZM18.5 10L24 6.5V13.5Z',
  'M4 10C8 4.5 17 4.5 22 10C17 15.5 8 15.5 4 10ZM21.5 10L28 4.5L27 10L28 15.5Z',
  'M3 10C7 4.5 17 4.5 22 10C17 15.5 7 15.5 3 10ZM21.5 10L29 3.5L27.5 10L29 16.5ZM9 5.6L14 1.5L17 5.4ZM10 14.6L13 18L15 14.8Z',
  'M2 10C7 5 19 4 25 9.5C19 15 7 15 2 10ZM24 9.5L31 3L28.5 10L31 17ZM7 6.4L9.5 2L11.5 5.4L14 1.5L16 5L18.5 2.2L19.5 6Z',
  'M1 11C6 7 16 6 24 9L31 3.5L29 11L31 17.5L24 13C16 16 6 15 1 11ZM10.5 7.3L15 0.5L18.5 7ZM13 14.8L16 19L18 14.6Z',
  'M2 11C8 3 24 3 30 11C24 19 8 19 2 11ZM20.2 11A4.2 4.2 0 1 0 11.8 11A4.2 4.2 0 1 0 20.2 11ZM14.6 7.6H17.4L16.9 14.4H15.1ZM9 4L11.5 0.5L13.5 3.6L16 0L18.5 3.6L20.5 0.5L23 4Z',
].map((d, i) => '<svg viewBox="0 0 32 20" aria-hidden="true"><path' + (i === 5 ? ' fill-rule="evenodd"' : '') + ' d="' + d + '"/></svg>');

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
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><i class="fr-dir l"></i><i class="fr-dir r"></i><b class="fr-alert"></b>'),
    streak: el('div', 'fish-streak', '<b></b><span class="ui-hudcap">Streak</span>', corner),
  };
  const r = out.reel, t = out.tackle, k = out.streak;
  out.burst = document.createElement('button');
  out.burst.className = 'fr-burst ui-btn';
  out.burst.hidden = true;
  out.charge = document.createElement('span');
  out.charge.className = 'fr-burst ui-hudtext';
  out.charge.hidden = true;
  r.append(out.burst, out.charge);
  k.className = 'ui-hudtext';
  k.setAttribute('role', 'status');
  return Object.assign(out, { skN: k.querySelector('b'), tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), tkName: t.querySelector('.ft-name'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), dirs: [...r.querySelectorAll('.fr-dir')] });
}

/**
 * Paints the tackle meter from `tk` (fishing.js tackleHud): its kind `k` as classes, the meter `v` (0 to 1 toward a
 * snag, or a hot hand), a snag's tension `ten`, and on a jig `g`, the share of its sink spent falling, where fish take it;
 * `name` labels it.
 */
export function paintTackle(el, tk) {
  el.tackle.className = tk.k;
  if (el.tkName.textContent !== tk.name) el.tkName.textContent = tk.name;
  el.tkBar.style.setProperty('--v', tk.v.toFixed(3));
  el.tkTen.style.setProperty('--v', (tk.ten ?? 0).toFixed(3));
  if (tk.g == null) return;
  el.tkCol.style.setProperty('--v', tk.v.toFixed(3));
  el.tkCol.style.setProperty('--g', tk.g.toFixed(3));
}

/**
 * The catch streak as rod `rod` (roddata.js; null for the starter rod) plays the server's streak `sk` (economy/actions.js
 * meter.sk), or null where it does nothing, isn't known or hasn't started (0): `n` of `max` counts (a cast caps the streak at the rod's
 * max), and `from`, where the rod's shiny odds start to climb. The Dredge Rod catches only junk and treasure, which
 * neither roll tiers nor move the streak.
 */
export function streakChip(rod, sk) {
  if (!Number.isInteger(sk) || sk < 1 || rod?.scrap) return null;
  const S = rod?.streak ?? STREAK;
  return { n: Math.min(sk, S.max), max: S.max, from: rod?.streak?.from ?? null };
}

/** Paints the streak chip from `c` (streakChip): the count over its caption, gold once the rod's shiny odds climb (`from`). */
export function paintStreak(el, c) {
  el.streak.classList.toggle('ramp', c.from != null && c.n >= c.from);
  el.skN.textContent = String(c.n);
}

/**
 * Paints the fight's reel from the fight `m` (fishloot.js newFight, fabled.js newFabledFight), its stage named `phase`;
 * on a Fabled, `dir` (fabled.js sweepTo) lights the arrow on the side to sweep, green once the rod is there.
 */
export function paintReel(el, m, phase = '', dir = { to: 0, ok: false }, burstKey = '') {
  const r = el.reel;
  const show = m.R?.charge && (!m.spent || m.burst > 0), ready = m.ready && !m.run;
  el.burst.hidden = !show || !ready;
  el.charge.hidden = !show || ready;
  if (show) {
    const node = ready ? el.burst : el.charge;
    const label = ready ? 'Burst' + burstKey : m.spent ? 'Burst active' : m.ready ? 'Wait for calm' : `Charge ${Math.floor(100 * (m.chain || 0) / m.R.charge)}%`;
    if (ready) {
      if (node.dataset.hint !== burstKey) {
        node.dataset.hint = burstKey;
        node.innerHTML = label;
      }
    } else if (label !== node.textContent) node.textContent = label;
  }
  r.classList.toggle('run', m.run > 0);
  r.classList.toggle('warn', !!m.warn);
  r.classList.toggle('red', !!m.red);
  r.style.setProperty('--t', m.tension.toFixed(3));
  el.pips.forEach((p, i) => p.classList.toggle('on', i < m.phase));
  if (m.phase) el.phaseName.textContent = phase;
  if (m.fab) {
    for (const [k, on] of [['ink', m.ink > 0], ['sound', m.phase === 2], ['band', m.band], ['coil', !!m.coil], ['thrash', m.thrash > 0]]) r.classList.toggle(k, on);
    el.dirs.forEach((d, i) => {
      d.classList.toggle('on', dir.to === (i ? 1 : -1));
      d.classList.toggle('ok', dir.ok && dir.to === (i ? 1 : -1));
    });
  }
  el.zoneEl.style.bottom = (m.zone * 100).toFixed(2) + '%';
  el.zoneEl.style.height = (m.zoneH * 100).toFixed(2) + '%';
  el.zoneEl.classList.toggle('on', !!m.inside);
  el.fishEl.style.bottom = (m.fish * 100).toFixed(2) + '%';
  el.prog.style.setProperty('--v', m.prog.toFixed(3));
  el.prog.style.setProperty('--ring', 'hsl(' + Math.round(m.prog * 110) + ', 62%, 48%)');
}
