// The swatch strip over the view at the paint tin (activities/residences/painting.js): the colours, the current one
// marked, and the paint button with its price; picking a swatch previews it on the walls.
import { icon } from './kit/icons.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/paintbar.css', document.baseURI).href;
document.head.append(styles);

export class PaintBar {
  /** colours: the paints' hex colours, in order. */
  constructor(colours) {
    this.el = document.createElement('div');
    this.el.className = 'pt-bar';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="pt-swatches">' + colours.map((c, i) => '<button type="button" class="pt-swatch" data-i="' + i + '" style="--pt-c:' + c + '" aria-label="Colour ' + (i + 1) + '"></button>').join('') + '</div>'
      + '<button type="button" class="ui-btn primary" data-act="paint">' + icon('brush', 'sm') + '<span></span></button>'
      + '<button type="button" class="ui-btn" data-act="cancel" aria-label="Cancel">' + icon('x', 'sm') + '</button>';
    this.swatches = [...this.el.querySelectorAll('.pt-swatch')];
    this.paint = this.el.querySelector('[data-act="paint"]');
    document.body.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.stopPropagation();
      if (b.dataset.i != null) this.acts?.pick(+b.dataset.i);
      else this.acts?.[b.dataset.act]?.();
    });
  }

  /** acts: { pick(i), paint, cancel } */
  show(acts) {
    this.acts = acts;
    this.el.hidden = false;
  }

  /** Marks swatch `i` picked and `now` the walls' colour; the paint button reads `label` and acts only when `can`. */
  set(i, now, label, can) {
    this.swatches.forEach((b, j) => {
      b.classList.toggle('on', j === i);
      b.classList.toggle('now', j === now);
      b.setAttribute('aria-pressed', String(j === i));
    });
    this.paint.querySelector('span').textContent = label;
    this.paint.disabled = !can;
  }

  hide() {
    this.el.hidden = true;
    this.acts = null;
  }
}
