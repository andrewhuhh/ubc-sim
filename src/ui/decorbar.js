// The bar under the view while decorating (activities/residences/decor.js): Done, Turn, Pack away and Next, and Place on
// touch or, with a piece you don't own in hand, Buy and its price; each calls the act of the same name.
import { icon } from './kit/icons.js';
import { TOUCH } from '../core/quality.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/decorbar.css', document.baseURI).href;
document.head.append(styles);

const BUTTONS = [['done', 'check', 'Done'], ['turn', 'rotate-cw', 'Turn'], ['store', 'box', 'Pack away'], ['next', 'chevron-right', 'Next']];

export class DecorBar {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'dc-bar' + (TOUCH ? ' dc-icons' : '');
    this.el.hidden = true;
    this.el.innerHTML = [...BUTTONS, ['place', 'map-pin', 'Place']].map(([act, name, label]) => '<button type="button" class="ui-btn' + (act === 'place' ? ' primary' : '') + '" data-act="' + act + '" aria-label="' + label + '">' + icon(name, 'sm') + '<span>' + label + '</span></button>').join('');
    document.body.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.stopPropagation();
      this.acts?.[b.dataset.act]?.();
    });
    this.place = this.el.querySelector('[data-act="place"]');
    this.place.hidden = !TOUCH;
  }

  /** acts: { done, turn, store, next, place } */
  show(acts) {
    this.acts = acts;
    this.el.hidden = false;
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

  hide() {
    this.el.hidden = true;
    this.acts = null;
  }
}
