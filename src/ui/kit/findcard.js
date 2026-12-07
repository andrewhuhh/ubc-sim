import { dismissable, autoclose, expired } from '../ui.js';

/** How long a find stays up: a find, a special one (a shiny catch, a tier-3 mushroom) and a lost catch. */
export const FIND_MS = { find: 5000, special: 7000, lost: 3200 };

/**
 * The found nudge: one line of HUD ink above the hotbar with a tier-coloured rule on its left, the name, a size · grade
 * line and the price. Fishing's catch card and foraging's find card are both this.
 */
export class FindCard {
  constructor(hud, id) {
    const el = (this.el = document.createElement('div'));
    el.id = id;
    el.className = 'find-card';
    el.hidden = true;
    el.innerHTML = '<div class="fc-text"><b class="fc-name"></b><span class="fc-sub"><span class="fc-size"></span><span class="fc-grade"></span></span></div><b class="fc-price"></b>';
    hud.append(el);
    dismissable(el);
    this.until = 0;
  }

  /** Shows a find: `name` and `grade` are HTML, `tier` the rule's colour, `cls` extra classes, `ms` how long it stays. */
  show({ name, size = '', grade = '', price = '', tier, cls = '', id = '', ms = FIND_MS.find }) {
    const el = this.el, g = el.querySelector('.fc-grade');
    el.style.setProperty('--tier', tier);
    el.className = 'find-card' + (cls ? ' ' + cls : '');
    el.dataset.id = id;
    el.querySelector('.fc-name').innerHTML = name;
    el.querySelector('.fc-size').textContent = size;
    g.className = 'fc-grade';
    g.innerHTML = grade;
    el.querySelector('.fc-price').textContent = price;
    el.hidden = false;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    this.hold(ms, true);
  }

  /** Keeps the card up at least `ms` more (or exactly `ms` with `reset`). */
  hold(ms, reset = false) {
    this.until = reset ? performance.now() + ms : Math.max(this.until, performance.now() + ms);
    autoclose(this.el, this.until - performance.now());
  }

  /** Hides the card once its time has run out; call once a frame. */
  update() {
    if (!this.el.hidden && expired(this.el)) this.el.hidden = true;
  }
}
