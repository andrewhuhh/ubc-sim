// The bar under a poster: Cancel while placing one; Close plus Take down (your own) or Report while looking at one.
import { icon } from '../kit/icons.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/posters/posterview.css', document.baseURI).href;
document.head.append(styles);

const ARM_MS = 3000;

export class PosterBar {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'pv';
    this.el.hidden = true;
    document.body.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.stopPropagation();
      const fn = this.acts?.[b.dataset.act];
      if (b.dataset.act !== 'down' || this.armed) return fn?.();
      this.armed = true;
      b.innerHTML = icon('trash-2', 'sm') + '<span>Confirm</span>';
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.armed && this.show(this.mode, this.acts), ARM_MS);
    });
  }

  /** mode: 'place' (acts.cancel), 'mine' (acts.close, acts.down) or 'other' (acts.close, acts.report). */
  show(mode, acts) {
    this.mode = mode;
    this.acts = acts;
    this.armed = false;
    clearTimeout(this.timer);
    const btn = (act, name, label, cls = '') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '">' + icon(name, 'sm') + '<span>' + label + '</span></button>';
    this.el.innerHTML = mode === 'place' ? btn('cancel', 'x', 'Cancel')
      : btn('close', 'x', 'Close') + (mode === 'mine' ? btn('down', 'trash-2', 'Take down', 'danger') : btn('report', 'triangle-alert', 'Report', 'danger'));
    this.el.hidden = false;
  }

  /** Greys the bar out while a request runs. */
  busy(on) {
    for (const b of this.el.querySelectorAll('button')) b.disabled = on;
  }

  hide() {
    clearTimeout(this.timer);
    this.el.hidden = true;
    this.acts = null;
  }
}
