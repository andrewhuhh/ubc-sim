// Opening up to ten parcels at once: a grid of face-down cards that spin together once, then flip in turn as the
// server's rolls come in, the best pull held back for last with a longer beat, and a summary bar with the best piece,
// a count per rarity and what to open next. Pure DOM; Parcels (parcels.js) drives the timing and the sounds.
import { BANDS, PIECE, pieceName } from '../../player/cosmeticdata.js';
import { icon } from '../kit/icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** How good a result is: its band, then a chromatic variant over a plain one. */
const rank = (g) => PIECE[g.id].band * 2 + (PIECE[g.id].chroma && Number.isInteger(g.c) ? 1 : 0);

/** The results in flip order: as rolled, with the best one moved to the end. */
export function bestLast(list) {
  if (list.length < 2) return list;
  const i = list.reduce((b, g, k) => (rank(g) > rank(list[b]) ? k : b), 0);
  return [...list.slice(0, i), ...list.slice(i + 1), list[i]];
}

export class OpenGrid {
  /** thumb(canvas, piece, variant) fills a card's picture. */
  constructor(thumb) {
    this.thumb = thumb;
    this.el = document.createElement('div');
    this.el.className = 'pc-many';
    this.el.innerHTML = '<div class="pc-mhead"></div><div class="pc-grid"></div><div class="pc-mfoot"></div>';
    [this.head, this.grid, this.foot] = this.el.children;
  }

  /** Lays out n face-down cards under a heading. */
  start(n, head) {
    this.head.innerHTML = head;
    this.grid.style.setProperty('--n', Math.min(n, 5));
    this.grid.innerHTML = Array.from({ length: n }, () => '<div class="pc-card down"><div class="pc-cfront"></div><div class="pc-cback">' + icon('package') + '</div></div>').join('');
    this.cards = [...this.grid.children];
    this.got = [];
    this.foot.innerHTML = '';
    this.el.classList.add('spin');
  }

  /** Puts the results on the cards' faces (still face down); cards without a result are dropped. */
  fill(got) {
    this.got = got;
    this.el.classList.remove('spin');
    this.cards.slice(got.length).forEach((c) => c.remove());
    this.cards = this.cards.slice(0, got.length);
    this.grid.style.setProperty('--n', Math.min(got.length, 5));
    got.forEach((g, i) => {
      const p = PIECE[g.id], band = BANDS[p.band], card = this.cards[i];
      card.style.setProperty('--band', band.color);
      card.firstChild.innerHTML = '<canvas width="144" height="144"></canvas><b>' + esc(pieceName(p, g.c)) + '</b><i>' + band.name + '</i>';
      this.thumb(card.firstChild.firstChild, p, g.c);
    });
  }

  /** Marks card i as the held-back best pull before it flips. */
  tease(i) {
    this.cards[i]?.classList.add('tease');
  }

  flip(i) {
    const c = this.cards[i];
    if (!c) return;
    c.classList.remove('down', 'tease');
    if (i === this.cards.length - 1 && this.cards.length > 1) c.classList.add('best');
  }

  /** The summary bar: the best piece, a count per rarity, and the actions html. */
  summary(actions) {
    const best = this.got[this.got.length - 1], p = best && PIECE[best.id];
    const n = BANDS.map(() => 0);
    for (const g of this.got) n[PIECE[g.id].band]++;
    const tally = n.map((k, b) => (k ? '<span style="--band:' + BANDS[b].color + '">' + k + ' ' + BANDS[b].name + '</span>' : '')).reverse().join('');
    this.foot.innerHTML = '<div class="pc-sum">' + (p ? '<div class="pc-best" style="--band:' + BANDS[p.band].color + '"><canvas width="144" height="144"></canvas><span><small>Best</small><b>' + esc(pieceName(p, best.c)) + '</b></span></div>' : '') + '<div class="pc-tally">' + tally + '</div><div class="pc-macts">' + actions + '</div></div>';
    if (p) this.thumb(this.foot.querySelector('canvas'), p, best.c);
  }

  /** The bar under the cards while they flip. */
  footer(html) {
    this.foot.innerHTML = html;
  }
}
