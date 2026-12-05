import { bindings as K } from '../../core/bindings.js';
import { QuickSwap } from '../kit/quickswap.js';
import { PINGS } from './markdata.js';

const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');

/**
 * The ping key (ui/marks/marks.js): a tap pings Go here where you look, or clears the waypoint whose beam you look at;
 * holding it opens the ping wheel, a ring quickswap of every ping kind (markdata.js PINGS) with nothing picked, picked
 * by pointer direction (on touch, by dragging from the pin button). Letting go pings the pick; letting go without
 * pointing, Esc or the right button pings nothing. The wheel's key layer (core/bindings.js `pingwheel`) keeps
 * movement, so you can keep walking while the camera holds still.
 */
export class PingWheel {
  /** ctx: { hud, marks, tips, ready: () => bool } */
  constructor({ hud, marks, tips, ready }) {
    Object.assign(this, { marks, tips, ready });
    this.wheel = new QuickSwap({ hud, id: 'ping-wheel', verb: 'Ping', ring: true, title: 'Ping' });
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'ping') || e.repeat || typing(e) || !this.ready()) return;
      this.wheel.press(() => this.show());
    });
    addEventListener('keyup', (e) => {
      if (K.is(e, 'ping')) this.wheel.release(() => this.ready() && this.marks.ping('go'));
    });
  }

  get open() {
    return this.wheel.open;
  }

  show() {
    if (!this.ready()) return;
    const { beam } = this.marks.aim();
    this.wheel.show(PINGS.map((p) => ({ id: p.id, name: p.id === 'waypoint' && beam ? 'Clear waypoint' : p.name, icon: p.icon })), -1, (id) => this.marks.ping(id));
    this.tips.show('pings');
  }

  /** Touch: a drag from the pin button aims the open wheel. */
  aim(dx, dy) {
    if (this.wheel.open) this.wheel.aim(dx, dy);
  }
}
