// The furnish key (B by default, live only in the In your home key layer) and the top bar's decor button beside the
// house button (recall.js): inside your own room with its live key (units.js keyed) either opens the decor box's edit
// mode and tray (decor.js, ui/decorbar.js) from anywhere in the room, as E at the box does, and closes it again.
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../../ui/kit/icons.js';

const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');

export class Furnish {
  /** ctx: { units, decor, busy() (true while something else has the player), playing(), toast, bar (#hud-btns), after (the house button, placed after it) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.btn = document.createElement('button');
    this.btn.type = 'button';
    this.btn.id = 'decor-btn';
    this.btn.className = 'hud-btn';
    this.btn.hidden = true;
    this.btn.innerHTML = icon('armchair') + '<kbd class="ui-key xs ink hud-key" data-act="furnish">' + K.text('furnish') + '</kbd>';
    this.btn.addEventListener('click', () => this.toggle());
    if (ctx.after?.parentNode === ctx.bar) ctx.after.after(this.btn);
    else ctx.bar?.prepend(this.btn);
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'furnish') || e.repeat || typing(e) || !this.ctx.playing()) return;
      e.preventDefault();
      this.toggle();
    });
  }

  /** Whether the button and key work now: in your own room with its live key. */
  get shown() {
    return !!this.ctx.units.keyed && this.ctx.playing();
  }

  toggle() {
    const d = this.ctx.decor;
    if (d.editing) return d.stop();
    if (!this.shown) return;
    if (this.ctx.busy?.()) return this.ctx.toast?.('Finish what you\u2019re doing first', 1400);
    d.start();
  }

  update() {
    const show = this.shown;
    if (this.btn.hidden === show) this.btn.hidden = !show;
    if (!show) return;
    const on = !!this.ctx.decor.editing;
    if (this.btn.classList.contains('on') !== on) this.btn.classList.toggle('on', on);
    const title = on ? 'Done decorating' : 'Decorate' + (K.bound('furnish').length ? ' (' + K.text('furnish') + ')' : '');
    if (this.btn.title !== title) {
      this.btn.title = title;
      this.btn.setAttribute('aria-label', title);
    }
  }
}
