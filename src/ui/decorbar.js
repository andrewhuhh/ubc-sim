// The dock under the view while decorating (activities/residences/decor.js): the decor box's tray of pieces, yours packed
// away first (with how many) and then the shop (with prices), each a baked thumbnail (decorshot.js, decoded behind the
// loader by the phone's Decor app); and the bar: Done, Turn and Turn back, Smaller and Bigger, Pack away and Next, the
// nudge arrows on touch (the keys nudge on a keyboard), and Place on touch or, with a piece you don't own in hand, Buy and
// its price. Each button calls the act of the same name; a tray piece calls pick(id).
import { icon } from './kit/icons.js';
import { TOUCH } from '../core/quality.js';
import { bindings as K, keyHtml } from '../core/bindings.js';
import { setShortcut, pressShortcut } from './kit/shortcut.js';
import { armedButton, disarm } from './kit/arm.js';
import { askAttr, armAsks, bindAsks } from './homekeys.js';
import { sheets, paintCell } from '../render/thumbsheets.js';
import { DECOR_THUMBS } from '../activities/residences/decordata.js';
import { posterImage } from '../net/posters.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/decorbar.css', document.baseURI).href;
document.head.append(styles);

/** The bar's buttons: act, icon, label, and the action whose key cap shows on a keyboard (beside the icon on the turn and size groups). */
const BUTTONS = [['done', 'check', 'Done', 'furnish'], 'sep', ['turnback', 'rotate-ccw', 'Turn back', 'decorTurnBack'], ['turn', 'rotate-cw', 'Turn', 'decorTurn'], 'sep',
  ['smaller', 'minus', 'Smaller', 'decorSmaller'], ['bigger', 'plus', 'Bigger', 'decorBigger'], 'sep', ['store', 'box', 'Pack away', 'decorStore'], ['next', 'chevron-right', 'Next', 'decorNext']];
/** The icon-only buttons. */
const SQUARE = new Set(['turnback', 'turn', 'smaller', 'bigger']);
/** What stays live while decorating (core/bindings.js, the Decorating layer), so the tray's step keys never take one. */
const RESERVED = ['decorPlace', 'decorTurn', 'decorTurnBack', 'decorNext', 'decorStore', 'decorSmaller', 'decorBigger', 'decorUp', 'decorDown', 'decorLeft', 'decorRight',
  'furnish', 'forward', 'back', 'left', 'right', 'crouch', 'jump', 'sprint', 'voice', 'quickCursor', 'hideUi', 'fps', 'leave'];
/** The nudge arrows (touch only): act, icon, label. */
const NUDGE = [['left', 'arrow-left', 'Nudge left'], ['up', 'arrow-up', 'Nudge up'], ['down', 'arrow-down', 'Nudge down'], ['right', 'arrow-right', 'Nudge right']];

/** One bar button: the transforms and nudges are icon-only; on a keyboard `cap` (an action) shows its key, filled in by DecorBar.caps; Done and Place keep a short label on touch. */
function button(act, name, label, cap, nudge) {
  const sq = SQUARE.has(act) || !!nudge, keep = act === 'done' || act === 'place', kbd = cap && !TOUCH ? '<kbd class="ui-key xs" data-act="' + cap + '" hidden></kbd>' : '';
  return '<button type="button" class="ui-btn' + (act === 'place' ? ' primary' : '') + (sq ? ' dc-sq' : '') + (keep ? ' dc-keep' : '') + '" data-act="' + (nudge ? 'nudge' : act) + '"'
    + (nudge ? ' data-dir="' + act + '"' : '') + ' aria-label="' + label + '">' + icon(name, 'sm') + (sq ? kbd : '') + '<span>' + label + '</span>' + (sq ? '' : kbd) + '</button>';
}
const step = (dir, label) => '<button type="button" class="dc-step" data-step="' + dir + '" aria-label="' + label + '"></button>';

export class DecorBar {
  constructor() {
    this.dock = document.createElement('div');
    this.dock.className = 'dc-dock';
    this.dock.hidden = true;
    this.dock.innerHTML = (TOUCH ? '' : '<div class="dc-print" hidden></div>') + '<div class="dc-shelf">' + (TOUCH ? '' : step(-1, 'Previous piece')) + '<div class="dc-tray"></div>' + (TOUCH ? '' : step(1, 'Next piece')) + '</div><div class="dc-bar' + (TOUCH ? ' dc-icons' : '') + '">'
      + [...BUTTONS, ...(TOUCH ? ['sep', ...NUDGE.map((b) => [...b, null, 1])] : []), ['place', 'map-pin', 'Place', 'decorPlace']].map((b) => (b === 'sep' ? '<span class="dc-gap" aria-hidden="true"></span>' : button(...b))).join('') + '</div>';
    document.body.append(this.dock);
    this.tray = this.dock.querySelector('.dc-tray');
    this.el = this.dock.querySelector('.dc-bar');
    this.thumbs = sheets(DECOR_THUMBS.index, 1);
    this.steps = [...this.dock.querySelectorAll('.dc-step')];
    this.print = this.dock.querySelector('.dc-print');
    if (this.print) bindAsks(this.print);
    this.key = '';
    K.on(() => !this.dock.hidden && this.caps());
    this.dock.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.stopPropagation();
      if (b.dataset.step) this.step(+b.dataset.step);
      else if (b.dataset.poster) this.acts?.pick?.('poster:' + b.dataset.poster);
      else if (b.dataset.id) {
        this.mark(null);
        this.acts?.pick?.(b.dataset.id);
      }
      else this.acts?.[b.dataset.act]?.(b.dataset.dir);
    });
    this.place = this.el.querySelector('[data-act="place"]');
    this.place.hidden = !TOUCH;
  }

  /** acts: { done, turn, turnback, smaller, bigger, nudge(dir: up, down, left, right), store, next, place, pick(id) } */
  show(acts) {
    this.acts = acts;
    this.dock.hidden = false;
    this.caps();
  }

  /** The bar's key caps and the tray's step keys, from the live bindings (on show and on a remap, never at boot). */
  caps() {
    if (TOUCH) return;
    for (const kbd of this.el.querySelectorAll('kbd[data-act]')) {
      const code = K.bound(kbd.dataset.act)[0], t = code ? keyHtml(code) : '';
      if (kbd.dataset.h !== t) {
        kbd.innerHTML = t;
        kbd.dataset.h = t;
      }
      kbd.hidden = !code;
    }
    this.steps.forEach((b, i) => setShortcut(b, i ? 'BracketRight' : 'BracketLeft', RESERVED));
  }

  /** The tray's step keys while decorating: one fresh press steps the tray, also after a pointer press left focus on a dock button. */
  press(e, owner) {
    if (TOUCH || this.dock.hidden) return false;
    const focus = document.activeElement, armed = armedButton();
    const root = this.print.contains(armed) ? armed : [...this.steps, this.print];
    armAsks(this.print);
    return pressShortcut(e, root, owner, focus?.matches('button') && this.dock.contains(focus) ? focus : null);
  }

  /**
   * Steps the tray's keyboard selection to the next (1) or previous (-1) cell from the last one stepped to (else the one in
   * hand) and runs that cell's own handler: your pieces packed away, your prints and the shop's pieces go into the hand
   * only (a shop piece is bought only when it is placed), and the print shelf's button opens or closes the shelf (a read).
   * Your posters on the shelf hang or take down a print at once on a press, so stepping onto one only selects it: its
   * action shows above the tray, and its key arms it first (mark).
   */
  step(dir) {
    const cells = [...this.tray.querySelectorAll('.dc-piece[data-id]')];
    if (!cells.length) return;
    const key = (b) => b.dataset.row + ':' + b.dataset.id;
    let at = cells.findIndex((b) => key(b) === this.sel);
    if (at < 0) at = cells.findIndex((b) => b.classList.contains('on'));
    const next = cells[at < 0 ? (dir > 0 ? 0 : cells.length - 1) : (at + dir + cells.length) % cells.length];
    this.mark(key(next));
    if (!next.dataset.id.startsWith('poster:')) this.acts?.pick?.(next.dataset.id);
  }

  /** Rings the tray cell the step keys last reached (kept by id through a redraw; null clears it, as a pointer pick does). */
  mark(id) {
    this.sel = id;
    for (const b of this.tray.querySelectorAll('.dc-key')) b.classList.remove('dc-key');
    const b = id && !TOUCH ? [...this.tray.querySelectorAll('.dc-piece[data-id]')].find((c) => c.dataset.row + ':' + c.dataset.id === id) : null;
    this.printAct(b?.dataset.id.startsWith('poster:') ? b : null);
    if (!b) return;
    b.classList.add('dc-key');
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /**
   * The selected poster's action over the tray: Hang print (a new print of it, packed, into the hand) or, for one already
   * up, Take down (thrown out for good). Its key arms it first ("Click to confirm" beside the action); the armed button
   * names the poster, the action and the home, so a redraw that changes any of them disarms it.
   */
  printAct(cell) {
    if (!this.print) return;
    const id = cell?.dataset.id.slice(7), drop = !!cell?.classList.contains('dc-up');
    const html = cell ? '<button type="button" class="ui-btn sm' + (drop ? ' danger' : '') + '" data-poster="' + id + '" data-kind="' + (drop ? 'drop' : 'hang') + '" data-home="' + (this.home || '') + '"'
      + askAttr(drop ? 'Take this print down for good' : 'Hang a print of this poster') + ' data-arm-side="top">' + (drop ? 'Take down print' : 'Hang print') + '</button>' : '';
    if (this.print.dataset.html === html) return;
    if (this.print.contains(armedButton())) disarm();
    this.print.dataset.html = html;
    this.print.innerHTML = html;
    this.print.hidden = !cell;
    const b = this.print.firstElementChild;
    if (b) setShortcut(b, 'KeyP', RESERVED);
  }

  /** Enables the buttons that can act now: { turn, turnback, smaller, bigger, nudge, store, next, place } booleans, and `buy`, the place button's label while a piece you don't own is in hand. */
  set(can) {
    for (const b of this.el.querySelectorAll('[data-act]')) if (b.dataset.act !== 'done') b.disabled = !can[b.dataset.act];
    const label = can.buy || 'Place';
    this.place.hidden = !TOUCH && !can.buy;
    this.place.classList.toggle('dc-buy', !!can.buy);
    const span = this.place.querySelector('span');
    if (span.textContent !== label) {
      span.textContent = label;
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
      return '<button type="button" class="dc-piece' + (art ? ' dc-art' : '') + (up ? ' dc-up' : '') + (id === on ? ' on' : '') + '" data-id="' + id + '" data-row="' + (own ? 'own' : 'shop') + '" aria-label="' + (art ? 'Poster print' : id) + '">' + face(id, art) + (badge ? '<b' + (own && !up ? ' class="own"' : '') + '>' + badge + '</b>' : '') + '</button>';
    };
    const row = (list, own) => '<div class="dc-pieces">' + list.map((p) => cell(p, own)).join('') + '</div>', sep = '<span class="dc-sep"></span>';
    const n = shelf ? shop.findIndex(([id]) => id === 'print') + 1 : 0;
    this.tray.innerHTML = (packed.length ? row(packed, true) + sep : '') + (n ? '<div class="dc-pieces">' + cell(shop[0], false) + shelf.map((p) => cell(p, true)).join('') + '</div>' + sep + row(shop.slice(n), false) : row(shop, false));
    if (this.sel) this.mark(this.sel);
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
    this.mark(null);
    this.acts = null;
  }
}
