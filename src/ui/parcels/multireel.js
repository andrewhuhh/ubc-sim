// Opening up to ten parcels at once: one flat scrolling strip per parcel (flatreel.js, the same strip and timing as
// the 3D roll in reel.js), stacked in the overlay and started a beat apart so they stop top to bottom, each landing on
// the piece the server rolled. The best pull is the last row and starts later still, so it turns alone under a gold
// glow before it lands. Then a summary bar: the best piece, a count per rarity and what to open next. Pure DOM;
// Parcels (parcels.js) drives the timing and the sounds.
import { BANDS, PIECE, pieceName } from '../../player/cosmeticdata.js';
import { FlatReel } from './flatreel.js';
import { ROLL, SETTLE } from './reel.js';

const STAGGER = 0.22, BEAT = 0.9;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** How good a result is: its band, then a chromatic variant over a plain one. */
const rank = (g) => PIECE[g.id].band * 2 + (PIECE[g.id].chroma && Number.isInteger(g.c) ? 1 : 0);

/** The results in landing order: as rolled, with the best one moved to the end. */
export function bestLast(list) {
  if (list.length < 2) return list;
  const i = list.reduce((b, g, k) => (rank(g) > rank(list[b]) ? k : b), 0);
  return [...list.slice(0, i), ...list.slice(i + 1), list[i]];
}

export class MultiReel {
  /** thumb(canvas, piece, variant) fills a card's picture. */
  constructor(thumb) {
    this.thumb = thumb;
    this.el = document.createElement('div');
    this.el.className = 'pc-many';
    this.el.innerHTML = '<div class="pc-mhead"></div><div class="pc-rows"></div><div class="pc-mfoot"></div>';
    [this.head, this.list, this.foot] = this.el.children;
    this.rows = [];
    this.got = [];
  }

  /** n empty rows under the heading while the server's rolls come back. */
  start(n, head) {
    this.head.innerHTML = head;
    this.el.classList.remove('done');
    this.list.innerHTML = '<div class="pc-row"></div>'.repeat(n);
    this.rows = [];
    this.got = [];
    this.t = 0;
    this.foot.innerHTML = '';
  }

  /** Starts one strip per result (in bestLast order), each from its own seed, landing on that result; deck as in FlatReel.start. */
  fill(got, box, deck) {
    this.got = got;
    this.t = 0;
    [...this.list.children].slice(got.length).forEach((r) => r.remove());
    this.rows = got.map((g, i) => {
      const el = this.list.children[i], reel = new FlatReel(this.thumb), p = PIECE[g.id];
      el.style.setProperty('--band', BANDS[p.band].color);
      el.innerHTML = '<span class="pc-rname">' + esc(pieceName(p, g.c)) + '</span>';
      el.prepend(reel.el);
      reel.start(box, Math.floor(Math.random() * 2 ** 31), g, deck);
      return { el, reel, at: i * STAGGER + (i && i === got.length - 1 ? BEAT : 0) };
    });
  }

  /** Moves every started strip on by dt. Returns how far through its roll a strip is when it passes a card (for one tick sound), else -1. */
  update(dt) {
    this.t += dt;
    let tick = -1;
    for (const r of this.rows) {
      if (this.t < r.at && !r.reel.pitch) r.reel.update(0);
      if (this.t < r.at || r.reel.done) continue;
      const k = r.reel.update(dt);
      if (k >= 0) tick = k;
      if (r.reel.done) r.el.classList.add('landed');
    }
    return tick;
  }

  /** Whether row i has stopped on its result. */
  landed(i) {
    return !!this.rows[i]?.reel.done;
  }

  /** The held-back last row glows while it is the only one still turning. */
  tease(i) {
    this.rows[i]?.el.classList.add('tease');
  }

  /** Stops row i on its result now (it landed, or Skip). */
  flip(i) {
    const r = this.rows[i];
    if (!r) return;
    if (!r.reel.done) r.reel.update(ROLL + SETTLE);
    r.el.classList.add('landed');
    r.el.classList.remove('tease');
    if (i === this.rows.length - 1 && this.rows.length > 1) r.el.classList.add('best');
  }

  /** The bar under the rows while they turn. */
  footer(html) {
    this.foot.innerHTML = html;
  }

  /** The summary bar (the best piece, a count per rarity, then the actions html), with the rows made shorter to fit beside it. */
  summary(actions) {
    this.el.classList.add('done');
    for (const r of this.rows) {
      r.reel.pitch = 0;
      r.reel.update(0);
    }
    const best = this.got[this.got.length - 1], p = best && PIECE[best.id];
    const n = BANDS.map(() => 0);
    for (const g of this.got) n[PIECE[g.id].band]++;
    const tally = n.map((k, b) => (k ? '<span style="--band:' + BANDS[b].color + '">' + k + ' ' + BANDS[b].name + '</span>' : '')).reverse().join('');
    this.foot.innerHTML = '<div class="pc-sum">' + (p ? '<div class="pc-best" style="--band:' + BANDS[p.band].color + '"><canvas width="144" height="144"></canvas><span><small>Best</small><b>' + esc(pieceName(p, best.c)) + '</b></span></div>' : '') + '<div class="pc-tally">' + tally + '</div><div class="pc-macts">' + actions + '</div></div>';
    if (p) this.thumb(this.foot.querySelector('canvas'), p, best.c);
  }
}
