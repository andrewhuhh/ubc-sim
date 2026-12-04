import { bindings as K } from '../core/bindings.js';
import { QuickSwap } from '../ui/kit/quickswap.js';
import { EMOTE, WHEEL } from './emotedata.js';

const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');

/**
 * Emotes (player/emotedata.js): tapping the emote key plays the wheel's first emote and holding it opens the emote
 * wheel, a ring quickswap picked with the mouse. Timed emotes reach peers as 'emote' events; the floor sit is the
 * 'floor' pose (P.posed), sent with the movement state, and lasts until the player moves or gets busy.
 */
export class Emotes {
  constructor({ hud, avatar, net, tips, busy, playing }) {
    Object.assign(this, { avatar, net, tips, busy, playing });
    this.wheel = new QuickSwap({ hud, id: 'emote-wheel', verb: 'Play', ring: true });
    this.sitting = this.was = false;
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'emote') || e.repeat || typing(e) || !this.ready()) return;
      this.wheel.press(() => this.show());
    });
    addEventListener('keyup', (e) => {
      if (K.is(e, 'emote')) this.wheel.release(() => this.ready() && this.play(WHEEL[0].id));
    });
  }

  /** The wheel is up: every key layer but the emote key is off meanwhile (core/bindings.js `wheel`). */
  get open() {
    return this.wheel.open;
  }

  ready() {
    return this.playing() && !this.busy();
  }

  show() {
    if (!this.ready()) return;
    this.wheel.show(WHEEL.map((e) => ({ id: e.id, name: e.name, icon: e.icon })), 0, (id) => this.play(id));
    this.tips.show('emotes');
  }

  play(id) {
    const e = EMOTE[id];
    if (!e) return;
    this.sitting = !!e.hold;
    if (e.hold) return;
    this.avatar.emote(id);
    this.net.send('emote', id);
  }

  /** Each step, with the movement mode: the pose the player holds, 'floor' while sitting, else null. A step that
   * queued another animation (a seat, a car, studying) ends the sit. */
  pose(mode) {
    const away = this.was && this.avatar.queued?.[0] !== 'floorSit';
    if (this.sitting && (mode !== 'idle' || away || this.busy())) this.sitting = false;
    this.was = this.sitting;
    return this.sitting ? 'floor' : null;
  }
}
