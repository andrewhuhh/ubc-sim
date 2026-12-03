import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';

const nudges = {
  cast: () => 'Hold ' + (TOUCH ? 'the rod button' : 'the left mouse button') + ' to charge. Release at full power for a perfect cast.',
  planting: () => 'Claim a seed packet here, then ' + (TOUCH ? 'tap Plant seeds' : 'press ' + K.hint('plant')) + ' on open ground at UBC Farm.',
  liars: () => 'Bid how many dice of one face are under all cups. Ones are wild. Raise the bid or call Liar.',
};

export class Tips {
  constructor(openGuide) {
    this.openGuide = openGuide;
    this.active = null;
  }

  show(id, host = document.getElementById('hud')) {
    this.seen ??= store.get('tips', {});
    if (this.active || this.seen[id] || !Object.hasOwn(nudges, id) || document.hidden || document.body.classList.contains('ui-off') || !host?.isConnected || host.closest('[hidden]')) return;
    const el = document.createElement('aside');
    el.className = 'ui-guide';
    el.innerHTML = '<p role="status">' + nudges[id]() + '</p><button type="button" class="guide-link">Tips guidebook'
      + (!TOUCH && K.bound('tips').length ? ' ' + K.hint('tips') : '') + '</button><button type="button" class="ui-x" aria-label="Dismiss tip">×</button>';
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target.closest('.guide-link')) this.openGuide(id);
      this.hide(id);
    });
    host.append(el);
    this.el = el;
    this.active = id;
    this.seen[id] = 1;
    store.set('tips', this.seen);
  }

  hide(id = this.active) {
    if (!this.active || this.active !== id) return;
    this.el.remove();
    this.el = null;
    this.active = null;
  }

  reset() {
    this.hide();
    this.seen = {};
    store.set('tips', this.seen);
  }
}
