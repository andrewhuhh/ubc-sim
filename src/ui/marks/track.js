import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';

const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');

/**
 * Track on a notification: a toast that names a place (`{ name }`, resolved through the place index, or
 * `{ name, x, z }`) gets a Track chip with the live `track` key on desktop. The key or a click on the chip sets a
 * waypoint there (ui/marks/marks.js), which the quest tracker then shows. Only the newest offer answers the key; with
 * none up, the key untracks the tracked waypoint.
 */
export class TrackOffer {
  /** ctx: { marks, resolve(target) => { name, x, z } | null, ready: () => bool } */
  constructor({ marks, resolve, ready }) {
    Object.assign(this, { marks, resolve, ready });
    this.offer = null;
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'track') || e.repeat || typing(e) || !this.ready()) return;
      if (this.live) this.take();
      else if (marks.tracked) marks.untrack();
      else return;
      e.preventDefault();
    });
  }

  /** Puts a Track chip on `el`, a notification already filled; `close` puts it away once taken. */
  attach(el, target, close) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ui-chip sm track-chip';
    chip.innerHTML = (TOUCH || !K.bound('track').length ? '' : K.hint('track')) + '<span>Track</span>';
    const offer = { el, target, chip, close };
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.offer = offer;
      this.take();
    });
    el.append(chip);
    this.offer = offer;
  }

  get live() {
    const o = this.offer;
    return !!o && o.chip.isConnected && !o.el.hidden;
  }

  take() {
    const o = this.offer;
    this.offer = null;
    const p = o && this.resolve(o.target);
    if (!p) return;
    this.marks.track(p);
    o.chip.remove();
    o.close?.();
  }
}
