// The rod card: a rod's statline and its pros and cons (rodstats.js) as HTML, shown on the fish buyers' stalls while a rod
// is in focus (RodPeek), in the backpack's Tools and in the rod quickswap.
import { rodStats, rodTraits } from './rodstats.js';
import { icon } from '../../ui/kit/icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** The card's markup for `rod` (roddata.js; null for the starter rod). */
export function rodCard(rod) {
  const stats = rodStats(rod), { pro, con } = rodTraits(rod, stats.map((s) => s.k));
  const rows = stats.map((s) => '<div><dt>' + esc(s.label) + '</dt><dd>' + esc(s.v) + '</dd></div>').join('');
  const lines = (list, cls) => (list.length ? '<ul class="' + cls + '">' + list.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '');
  return '<div class="rod-card"><dl class="rod-stats">' + rows + '</dl>' + lines(pro, 'rod-pro') + lines(con, 'rod-con') + '</div>';
}

export function rodPicker(rods, current) {
  const scrim = document.createElement('div');
  scrim.className = 'ui-scrim rod-picker';
  const choices = rods.map(({ name, id }, i) => '<button type="button" data-close="' + i + '" aria-pressed="' + (id === current) + '">' + esc(name) + (id === current ? icon('check', 'sm') : '') + '</button>');
  scrim.innerHTML = '<div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="rod-picker-title">' +
    '<div class="ui-dialog-head"><h2 id="rod-picker-title">Switch rod</h2><button type="button" class="ui-x in" data-close aria-label="Close">' + icon('x') + '</button></div>' +
    '<div class="ui-dialog-body">' + choices.join('') + '</div></div>';
  const ignoreOpeningTap = (e) => { if (e.detail) e.stopPropagation(); };
  scrim.addEventListener('click', ignoreOpeningTap, true);
  scrim.addEventListener('pointerdown', () => scrim.removeEventListener('click', ignoreOpeningTap, true), { once: true });
  return scrim;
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
