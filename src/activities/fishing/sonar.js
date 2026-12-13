// The helm fishfinder: whoever holds a charter's helm (player/helm.js) in the deep sea hears, about once a second, how
// strong the return of a hidden fish school is and where it lies off the bow (net 'sonar' from the region). A tile in
// the corner stack (#corner, before the speedometer) shows the return as a band that grows and warms with it and the
// bearing as an arrow; it fades LINGER ms after the last return and hides at once when the player lets go of the helm.

/** ms the tile stays after the last return, and then ms its fade (--ui-dur-5) takes before it is hidden. */
export const LINGER = 3000;
const FADE = 400;
/** Signal at which the band reads warm (green) and hot (gold). */
export const HEAT = { warm: 0.4, hot: 0.75 };

/** A sonar reading from the region, [s, b] (s 0 to 1, b 0 to 7 clockwise from the bow), or null when malformed. */
export function reading(d) {
  if (!Array.isArray(d) || d.length !== 2 || !Number.isFinite(d[0]) || !Number.isInteger(d[1])) return null;
  return { s: Math.max(0, Math.min(1, d[0])), b: ((d[1] % 8) + 8) % 8 };
}

/** The tile's heat class for signal s: 'lost' (no return), '' (cold, blue), 'warm' or 'hot'. */
export const heat = (s) => (s <= 0 ? 'lost' : s >= HEAT.hot ? 'hot' : s >= HEAT.warm ? 'warm' : '');

export class Sonar {
  /** corner: the #corner stack; holding(): whether this player holds a helm; tips: ui/tips.js. */
  constructor({ corner, holding, tips = null, touch = false }) {
    const el = (this.el = document.createElement('div'));
    el.id = 'sonar';
    el.className = 'ui-hudtext';
    el.hidden = true;
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="sn-tile"><i class="sn-band"></i><b class="sn-dir"></b></div><span class="ui-hudcap">Sonar</span>';
    if (touch) {
      this.signal = document.createElement('b');
      el.lastElementChild.prepend(this.signal);
    }
    corner.insertBefore(el, corner.querySelector('#speedo'));
    this.tile = el.firstElementChild;
    this.holding = holding;
    this.tips = tips;
    this.at = -Infinity;
    this.turn = 0;
  }

  /** A reading from the region (net 'sonar'), heard at ms (performance.now()); ignored off the helm. */
  heard(d, ms = performance.now()) {
    const r = reading(d);
    if (!r || !this.holding()) return;
    this.paint(r);
    if (r.s > 0) this.at = ms;
  }

  /** Paints reading r ({ s, b }), turning the arrow the short way round (at once when the tile was hidden); a return shows the tile, and the first one ever shows the tip. */
  paint({ s, b }) {
    if (this.signal) {
      const label = s === 1 ? '✓ Max' : s === 0 ? 'Lost' : Math.round(s * 100) + '%';
      if (this.signal.textContent !== label) this.signal.textContent = label;
    }
    this.tile.style.setProperty('--v', s.toFixed(2));
    this.turn += ((b - this.turn) % 8 + 12) % 8 - 4;
    this.tile.style.setProperty('--b', String(this.turn));
    this.tile.className = ['sn-tile', heat(s), this.el.hidden && 'snap'].filter(Boolean).join(' ');
    if (s <= 0) return;
    this.el.hidden = false;
    this.el.classList.add('on');
    this.tips?.show('sonar');
  }

  /** Once a frame: hides at once off the helm, and fades LINGER ms after the last return. */
  frame(ms = performance.now()) {
    if (this.el.hidden) return;
    if (!this.holding()) {
      this.at = -Infinity;
      this.el.classList.remove('on');
      this.el.hidden = true;
      return;
    }
    const quiet = ms - this.at;
    if (quiet > LINGER) this.el.classList.remove('on');
    if (quiet > LINGER + FADE) this.el.hidden = true;
  }
}
