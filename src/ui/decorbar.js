// The dock under the view while decorating (activities/residences/decor.js): the decor box's tray of pieces, yours packed
// away first (with how many) and then the shop (with prices), each a baked thumbnail (decorshot.js, decoded behind the
// loader by the phone's Decor app); and the bar: Done, Turn, Pack away and Next, and Place on touch or, with a piece you
// don't own in hand, Buy and its price. Each button calls the act of the same name; a tray piece calls pick(id).
import { icon } from './kit/icons.js';
import { TOUCH } from '../core/quality.js';
import { sheets, paintCell } from '../render/thumbsheets.js';
import { DECOR_THUMBS } from '../activities/residences/decordata.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/decorbar.css', document.baseURI).href;
document.head.append(styles);

const BUTTONS = [['done', 'check', 'Done'], ['turn', 'rotate-cw', 'Turn'], ['store', 'box', 'Pack away'], ['next', 'chevron-right', 'Next']];

export class DecorBar {
  constructor() {
    this.dock = document.createElement('div');
    this.dock.className = 'dc-dock';
    this.dock.hidden = true;
    this.dock.innerHTML = '<div class="dc-tray"></div><div class="dc-bar' + (TOUCH ? ' dc-icons' : '') + '">'
      + [...BUTTONS, ['place', 'map-pin', 'Place']].map(([act, name, label]) => '<button type="button" class="ui-btn' + (act === 'place' ? ' primary' : '') + '" data-act="' + act + '" aria-label="' + label + '">' + icon(name, 'sm') + '<span>' + label + '</span></button>').join('') + '</div>';
    document.body.append(this.dock);
    this.tray = this.dock.querySelector('.dc-tray');
    this.el = this.dock.querySelector('.dc-bar');
    this.thumbs = sheets(DECOR_THUMBS.index, 1);
    this.key = '';
    this.dock.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.stopPropagation();
      if (b.dataset.id) this.acts?.pick?.(b.dataset.id);
      else this.acts?.[b.dataset.act]?.();
    });
    this.place = this.el.querySelector('[data-act="place"]');
    this.place.hidden = !TOUCH;
  }

  /** acts: { done, turn, store, next, place, pick(id) } */
  show(acts) {
    this.acts = acts;
    this.dock.hidden = false;
  }

  /** Enables the buttons that can act now: { turn, store, next, place } booleans, and `buy`, the place button's label while a piece you don't own is in hand. */
  set(can) {
    for (const b of this.el.querySelectorAll('[data-act]')) if (b.dataset.act !== 'done') b.disabled = !can[b.dataset.act];
    const label = can.buy || 'Place';
    this.place.hidden = !TOUCH && !can.buy;
    this.place.classList.toggle('dc-buy', !!can.buy);
    if (this.place.lastChild.textContent !== label) {
      this.place.lastChild.textContent = label;
      this.place.setAttribute('aria-label', label);
    }
  }

  /**
   * Fills the tray: packed, [[id, count]] of your pieces packed away; shop, [[id, price label]]; on, the id in hand. Redraws
   * only when one of them changes.
   */
  fill(packed, shop, on) {
    const key = JSON.stringify([packed, shop, on]);
    if (key === this.key) return;
    this.key = key;
    const cell = ([id, badge], own) => '<button type="button" class="dc-piece' + (id === on ? ' on' : '') + '" data-id="' + id + '" aria-label="' + id + '"><canvas width="96" height="96" data-cell="' + id + '"></canvas><b' + (own ? ' class="own"' : '') + '>' + badge + '</b></button>';
    this.tray.innerHTML = (packed.length ? '<div class="dc-pieces">' + packed.map((p) => cell(p, true)).join('') + '</div><span class="dc-sep"></span>' : '')
      + '<div class="dc-pieces">' + shop.map((p) => cell(p, false)).join('') + '</div>';
    for (const cv of this.tray.querySelectorAll('canvas')) paintCell(cv, this.thumbs, 'all', cv.dataset.cell);
  }

  hide() {
    this.dock.hidden = true;
    this.acts = null;
  }
}
