// The roll laid flat: the same strip as reel.js (the same seed lands on the same card at the same moment), drawn as
// a row of cards with more filler past the result so a wide row stays full. Parcels uses it for a single open on
// phones and tablets, where the roll above the avatar is too small to read, and once per row in the desktop
// multi-open (multireel.js). Thumbnails come in through shoot(canvas, piece, variant); a Legendary is the gold
// star card, as in the 3D roll.
import { BANDS, PIECE } from '../../player/cosmeticdata.js';
import { icon } from '../kit/icons.js';
import { strip, offset, ROLL, SETTLE, LAND } from './reel.js';

const LEGENDARY = BANDS.length - 1, TAIL = 16;

export class FlatReel {
  constructor(shoot) {
    this.shoot = shoot;
    this.el = document.createElement('div');
    this.el.className = 'pc-flat';
    this.el.innerHTML = '<div class="pc-flat-track"></div><i class="pc-flat-needle"></i>';
    this.track = this.el.firstChild;
    this.t = 0;
  }

  start(boxId, seed, got) {
    Object.assign(this, strip(boxId, seed, got));
    this.items = [...this.items, ...this.items.slice(1, 1 + TAIL)];
    this.t = 0;
    this.last = 0;
    this.pitch = 0;
    this.el.classList.remove('landed');
    this.track.innerHTML = this.items.map((it, i) => {
      const p = PIECE[it.id];
      return '<div class="pc-fcard' + (i === LAND ? ' hit' : '') + '" style="--band:' + BANDS[p.band].color + '">' + (p.band === LEGENDARY ? icon('star') : '<canvas width="144" height="144" data-i="' + i + '"></canvas>') + '</div>';
    }).join('');
    for (const cv of this.track.querySelectorAll('canvas')) {
      const it = this.items[+cv.dataset.i];
      this.shoot(cv, PIECE[it.id], it.c);
    }
  }

  get done() {
    return this.t >= ROLL + SETTLE;
  }

  /** Moves the strip on by dt; returns how far through the roll it is (0 to 1) when it passes a card, else -1. */
  update(dt) {
    this.t += dt;
    const o = offset(this.t, this.jitter), cards = this.track.children;
    if (!this.pitch && cards.length > 1) this.pitch = cards[1].offsetLeft - cards[0].offsetLeft;
    this.track.style.transform = 'translateX(' + (this.el.clientWidth / 2 - (o + 0.5) * this.pitch) + 'px)';
    if (this.t >= ROLL) this.el.classList.add('landed');
    const i = Math.round(o);
    if (i === this.last || this.t >= ROLL) return -1;
    this.last = i;
    return Math.min(1, this.t / ROLL);
  }
}
