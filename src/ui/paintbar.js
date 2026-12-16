// The swatch strip over the view at the paint tin (activities/residences/painting.js): the colours, the current one
// marked, and the paint button with its price; picking a swatch previews it on the walls. On a keyboard the strip shows
// its fixed keys (painting.js): the arrows pick, E (or Enter while chat doesn't take it) paints, Esc cancels.
import { icon } from './kit/icons.js';
import { TOUCH } from '../core/quality.js';
import { bindings as K, keyHtml, keyName } from '../core/bindings.js';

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
    this.el.innerHTML = (TOUCH ? '' : '<span class="pt-keys" aria-hidden="true"><kbd class="ui-key xs">' + keyHtml('ArrowLeft') + '</kbd><kbd class="ui-key xs">' + keyHtml('ArrowRight') + '</kbd></span>')
      + '<div class="pt-swatches">' + colours.map((c, i) => '<button type="button" class="pt-swatch" data-i="' + i + '" style="--pt-c:' + c + '" aria-label="Colour ' + (i + 1) + '"></button>').join('') + '</div>'
      + '<button type="button" class="ui-btn primary" data-act="paint">' + icon('brush', 'sm') + '<span></span></button>'
      + '<button type="button" class="ui-btn" data-act="cancel" aria-label="Cancel"' + (TOUCH ? '' : ' data-keycap="Esc"') + '>' + icon('x', 'sm') + '</button>';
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
    if (TOUCH) return;
    const code = ['KeyE', 'Enter'].find((c) => !K.is(c, 'chat') && !K.is(c, 'command'));
    if (code) this.paint.dataset.keycap = keyName(code);
    else delete this.paint.dataset.keycap;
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
