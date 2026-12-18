import { refresh } from '../core/bindings.js';

/** The desktop Dive and Rise legend while swimming at sea (player/dive.js): the live crouch and jump bindings. */
export class DiveKeys {
  show(on) {
    if (on === !!this.on) return;
    this.on = on;
    if (on && !this.el) {
      const el = (this.el = document.createElement('div'));
      el.id = 'dive-legend';
      el.className = 'ui-legend';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<span><kbd class="ui-key sm ink" data-act="crouch"></kbd>Dive</span><span><kbd class="ui-key sm ink" data-act="jump"></kbd>Rise</span>';
      document.getElementById('hud')?.append(el);
      refresh(el);
    }
    if (this.el) this.el.hidden = !on;
  }
}
