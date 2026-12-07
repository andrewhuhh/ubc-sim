// The rod card: a rod's bars and its pros and cons (rodstats.js) as HTML, shown on the fish buyers' stalls while a rod
// is in focus (RodPeek), in the backpack's Tools and in the rod quickswap.
import { rodBars, rodTraits } from './rodstats.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** The card's markup for `rod` (roddata.js; null for the starter rod). */
export function rodCard(rod) {
  const { pro, con } = rodTraits(rod);
  const bars = rodBars(rod).map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + [1, 2, 3, 4, 5].map((i) => '<i' + (i <= v ? ' class="on"' : '') + '></i>').join('') + '</dd></div>').join('');
  const lines = (list, cls) => (list.length ? '<ul class="' + cls + '">' + list.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '');
  return '<div class="rod-card"><dl class="rod-bars">' + bars + '</dl>' + lines(pro, 'rod-pro') + lines(con, 'rod-con') + '</div>';
}

/** A HUD card over the prompt for the rod focused at a stall. */
export class RodPeek {
  constructor(hud) {
    this.el = Object.assign(document.createElement('div'), { id: 'rod-peek', hidden: true });
    hud.append(this.el);
    this.rod = undefined;
  }

  /** Shows `rod`'s card, or hides it for null. */
  show(rod) {
    if (rod === this.rod) return;
    this.rod = rod;
    this.el.hidden = !rod;
    if (rod) this.el.innerHTML = '<b>' + esc(rod.name) + '</b>' + rodCard(rod);
  }
}
