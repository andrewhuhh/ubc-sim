// The fishing HUD's elements over the bobber: the bite mark, the tackle meter (a jig's water column, a surf line's
// slack, a spoon's hot hand, a snag), the dead-line chip and the fight's reel, plus the catch card. fishing.js runs
// them; tools/capture.js mounts the same markup.

/** Builds the HUD elements in `hud`, all hidden, and returns them with their parts. */
export function fishHud(hud) {
  const el = (tag, id, html = '') => {
    const e = document.createElement(tag);
    e.id = id;
    e.hidden = true;
    e.innerHTML = html;
    hud.append(e);
    return e;
  };
  const out = {
    bite: el('div', 'fish-bite', '<div><b>!</b><i></i></div>'),
    tackle: el('div', 'fish-tackle', '<div class="ft-bar"><i></i></div><div class="ft-ten"><i></i></div><div class="ft-col"><b></b><i></i></div>'),
    dead: el('div', 'fish-dead', '<b></b>'),
    reel: el('div', 'fish-reel', '<div class="fr-prog"><i></i></div><div class="fr-phase"><i></i><i></i><i></i><i></i><i></i><span></span></div><div class="fr-body"><div class="fr-track"><div class="fr-zone"></div><div class="fr-fish"></div></div></div><div class="fr-head"><i></i><b></b></div><b class="fr-alert"></b>'),
    card: el('div', 'fish-card', '<div class="fc-text"><b class="fc-name"></b><span class="fc-sub"><span class="fc-size"></span><span class="fc-grade"></span></span></div><b class="fc-price"></b>'),
  };
  const r = out.reel, t = out.tackle;
  return Object.assign(out, { tkBar: t.querySelector('.ft-bar i'), tkTen: t.querySelector('.ft-ten i'), tkCol: t.querySelector('.ft-col'), deadName: out.dead.querySelector('b'), zoneEl: r.querySelector('.fr-zone'), fishEl: r.querySelector('.fr-fish'), prog: r.querySelector('.fr-prog i'), alert: r.querySelector('.fr-alert'), pips: [...r.querySelectorAll('.fr-phase i')], phaseName: r.querySelector('.fr-phase span'), pull: r.querySelector('.fr-head i'), rodMark: r.querySelector('.fr-head b') });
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
