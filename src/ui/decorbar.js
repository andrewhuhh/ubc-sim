// The dock under the view while decorating (activities/residences/decor.js): the decor box's tray of pieces, yours packed
// away first (with how many) and then the shop (with prices), each a baked thumbnail (decorshot.js, decoded behind the
// loader by the phone's Decor app); and the bar: Done, Turn and Turn back, Smaller and Bigger, Pack away and Next, the
// nudge arrows on touch (the keys nudge on a keyboard), and Place on touch or, with a piece you don't own in hand, Buy and
// its price. Each button calls the act of the same name; a tray piece calls pick(id).
import { icon } from './kit/icons.js';
import { TOUCH } from '../core/quality.js';
import { bindings as K } from '../core/bindings.js';
import { sheets, paintCell } from '../render/thumbsheets.js';
import { DECOR_THUMBS } from '../activities/residences/decordata.js';
import { posterImage } from '../net/posters.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/decorbar.css', document.baseURI).href;
document.head.append(styles);

/** The bar's buttons: act, icon, label, and for the turn and size groups the action whose key cap shows beside the icon. */
const BUTTONS = [['done', 'check', 'Done'], 'sep', ['turnback', 'rotate-ccw', 'Turn back', 'decorTurnBack'], ['turn', 'rotate-cw', 'Turn', 'decorTurn'], 'sep',
  ['smaller', 'minus', 'Smaller', 'decorSmaller'], ['bigger', 'plus', 'Bigger', 'decorBigger'], 'sep', ['store', 'box', 'Pack away'], ['next', 'chevron-right', 'Next']];
/** The nudge arrows (touch only): act, icon, label. */
const NUDGE = [['left', 'arrow-left', 'Nudge left'], ['up', 'arrow-up', 'Nudge up'], ['down', 'arrow-down', 'Nudge down'], ['right', 'arrow-right', 'Nudge right']];

/** One bar button: the transforms (`cap`, an action) and nudges are icon-only, a transform with its key cap on a keyboard; Done and Place keep a short label on touch. */
function button(act, name, label, cap, nudge) {
  const sq = !!(cap || nudge), keep = act === 'done' || act === 'place';
  return '<button type="button" class="ui-btn' + (act === 'place' ? ' primary' : '') + (sq ? ' dc-sq' : '') + (keep ? ' dc-keep' : '') + '" data-act="' + (nudge ? 'nudge' : act) + '"'
    + (nudge ? ' data-dir="' + act + '"' : '') + ' aria-label="' + label + '">' + icon(name, 'sm') + (cap && !TOUCH ? K.hint(cap).replace('<kbd', '<kbd class="ui-key xs"') : '') + '<span>' + label + '</span></button>';
}

export class DecorBar {
  constructor() {
    this.dock = document.createElement('div');
    this.dock.className = 'dc-dock';
    this.dock.hidden = true;
    this.dock.innerHTML = '<div class="dc-tray"></div><div class="dc-bar' + (TOUCH ? ' dc-icons' : '') + '">'
      + [...BUTTONS, ...(TOUCH ? ['sep', ...NUDGE.map((b) => [...b, null, 1])] : []), ['place', 'map-pin', 'Place']].map((b) => (b === 'sep' ? '<span class="dc-gap" aria-hidden="true"></span>' : button(...b))).join('') + '</div>';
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
      else this.acts?.[b.dataset.act]?.(b.dataset.dir);
    });
    this.place = this.el.querySelector('[data-act="place"]');
    this.place.hidden = !TOUCH;
  }

  /** acts: { done, turn, turnback, smaller, bigger, nudge(dir: up, down, left, right), store, next, place, pick(id) } */
  show(acts) {
    this.acts = acts;
    this.dock.hidden = false;
  }

  /** Enables the buttons that can act now: { turn, turnback, smaller, bigger, nudge, store, next, place } booleans, and `buy`, the place button's label while a piece you don't own is in hand. */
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
   * Fills the tray: packed, [[id, count, art?]] of your pieces packed away; shop, [[id, price label, art?]]; on, the id in
   * hand; shelf, the print shelf's [[id, badge, art]] or null, shown right after the shop's print button (its first cell), a
   * poster already up ('✓') dimmed. `art` is a poster id whose image the cell shows, or 'add' for
   * the print shelf's button. Redraws only when one of them changes.
   */
  fill(packed, shop, on, shelf = null) {
    const key = JSON.stringify([packed, shop, on, shelf]);
    if (key === this.key) return;
    this.key = key;
    const face = (id, art) => (art === 'add' ? icon('image', 'lg') : '<canvas width="96" height="96" data-cell="' + id + '"' + (art ? ' data-art="' + art + '"' : '') + '></canvas>');
    const cell = ([id, badge, art], own) => {
      const up = badge === '✓';
      return '<button type="button" class="dc-piece' + (art ? ' dc-art' : '') + (up ? ' dc-up' : '') + (id === on ? ' on' : '') + '" data-id="' + id + '" aria-label="' + (art ? 'Poster print' : id) + '">' + face(id, art) + (badge ? '<b' + (own && !up ? ' class="own"' : '') + '>' + badge + '</b>' : '') + '</button>';
    };
    const row = (list, own) => '<div class="dc-pieces">' + list.map((p) => cell(p, own)).join('') + '</div>', sep = '<span class="dc-sep"></span>';
    const n = shelf ? shop.findIndex(([id]) => id === 'print') + 1 : 0;
    this.tray.innerHTML = (packed.length ? row(packed, true) + sep : '') + (n ? '<div class="dc-pieces">' + cell(shop[0], false) + shelf.map((p) => cell(p, true)).join('') + '</div>' + sep + row(shop.slice(n), false) : row(shop, false));
    for (const cv of this.tray.querySelectorAll('canvas')) {
      if (cv.dataset.art) this.art(cv, cv.dataset.art);
      else paintCell(cv, this.thumbs, 'all', cv.dataset.cell);
    }
  }

  /** Draws a poster's image into a tray cell, fitted to its height; art is a poster id, or 'id/listing' for a print bought on the Marketplace. */
  async art(cv, art) {
    const [id, m] = art.split('/');
    const img = await posterImage(id, m);
    if (!img || !cv.isConnected) return img?.close?.();
    const h = cv.height, w = (img.width / img.height) * h;
    cv.getContext('2d').drawImage(img, (cv.width - w) / 2, 0, w, h);
    img.close?.();
  }

  hide() {
    this.dock.hidden = true;
    this.acts = null;
  }
}
