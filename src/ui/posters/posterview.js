// The bar under a poster: Cancel (and Place on touch) while placing one; Close plus Take down (your own) or Report while looking at one.
// On desktop Esc shows on Cancel and Close, and Take down takes 9 then a fresh 9 to confirm; Report keeps no key, since it sends at once.
import { ACTIONS } from '../../core/bindings.js';
import { icon } from '../kit/icons.js';
import { shortcutAttr } from '../kit/shortcut.js';
import { CONFIRM, guardRepeat } from '../kit/confirm.js';
import { TOUCH } from '../../core/quality.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/posters/posterview.css', document.baseURI).href;
document.head.append(styles);

const ARM_MS = 3000;
const RESERVED = ACTIONS.filter((a) => a.layer !== 'table').map((a) => a.id);

export class PosterBar {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'pv';
    this.el.hidden = true;
    document.body.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled || b.dataset.act === 'place') return;
      e.stopPropagation();
      const fn = this.acts?.[b.dataset.act];
      if (b.dataset.act !== 'down' || this.armed) return fn?.();
      this.armed = true;
      b.classList.add('armed');
      b.addEventListener('keydown', guardRepeat);
      b.setAttribute('aria-description', 'Take down poster');
      b.querySelector('span').textContent = CONFIRM;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.armed && this.show(this.mode, this.acts), ARM_MS);
    });
    this.el.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-act="place"]');
      if (!b || b.disabled) return;
      e.preventDefault();
      this.acts?.down?.();
      try { b.setPointerCapture?.(e.pointerId); } catch {}
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.el.addEventListener(t, (e) => e.target.closest?.('[data-act="place"]') && this.acts?.up?.());
  }

  /** mode: 'place' (acts.cancel, and on touch a Place button held between acts.down and acts.up), 'mine' (acts.close, acts.down) or 'other' (acts.close, acts.report). */
  show(mode, acts) {
    this.mode = mode;
    this.acts = acts;
    this.armed = false;
    clearTimeout(this.timer);
    const btn = (act, name, label, cls = '', keys = '', tail = '') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '"' + keys + '>' + icon(name, 'sm') + '<span>' + label + '</span>' + tail + '</button>';
    const esc = TOUCH ? '' : '<kbd class="ui-key sm">Esc</kbd>';
    this.el.innerHTML = mode === 'place' ? btn('cancel', 'x', 'Cancel', '', '', esc) + (TOUCH ? btn('place', 'map-pin', 'Place', 'pv-hold') : '')
      : btn('close', 'x', 'Close', '', '', esc) + (mode === 'mine' ? btn('down', 'trash-2', 'Take down', 'danger', shortcutAttr('9', RESERVED)) : btn('report', 'triangle-alert', 'Report', 'danger'));
    this.el.hidden = false;
  }

  /** Shows the bar's keys while its owner takes them. */
  keys(on) {
    if (on !== this.el.classList.contains('pv-keys')) this.el.classList.toggle('pv-keys', on);
  }

  /** Fills the Place button while it is held, 0 to 1. */
  progress(k) {
    this.el.querySelector('.pv-hold')?.style.setProperty('--hold', k.toFixed(3));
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
