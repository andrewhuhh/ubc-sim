import { PIECE, BANDS, SLOTS, pieceName } from '../../player/cosmeticdata.js';
import { pieceModel } from '../../player/garments.js';
import { pieceView } from '../parcels/pieceshot.js';
import { Thumbs } from '../../render/dressroom.js';
import { catalogue, todayDrop } from '../../economy/shopdrop.js';
import { pieceShopPrice } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { economy, request, onEconomy } from '../../net/ledger.js';
import { strip } from '../kit/strip.js';
import { armAttr } from '../kit/arm.js';
import { icon } from '../kit/icons.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/shop.css', document.baseURI).href;
document.head.append(styles);

const SLOT_NAMES = { all: 'All', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', head: 'Head', eyes: 'Eyes', bag: 'Bag', acc: 'Extras', outfit: 'Outfit' };
const ERR = { funds: 'Not enough on your meal plan', owned: 'You already own that', full: 'Your closet is full', bad_item: 'That has left the Shop', closed: 'The Shop is closed', offline: 'Can\'t reach the Shop right now' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** "in 14 h", or minutes under an hour: the one time format for a drop's end. */
export const timeLeft = (ms) => (ms < 3600e3 ? 'in ' + Math.max(1, Math.ceil(ms / 60e3)) + ' min' : 'in ' + Math.ceil(ms / 3600e3) + ' h');

/**
 * The Shop app: cosmetic pieces bought outright into the closet (`piecebuy`, server only). Today is the daily drop
 * (economy/shopdrop.js todayDrop) and Catalogue every Common and Uncommon on sale, by slot; a card opens the piece's
 * page, where a colourway is picked and Buy confirms on a second press. Thumbnails are drawn live (render/dressroom.js).
 */
export function shopApp({ toast, sound, now = Date.now }) {
  let el = null, phone = null, tab = 'today', slot = 'all', open = null, way = 0, busy = false;
  const thumbs = new Thumbs({ size: 144 }), big = new Thumbs({ size: 288, cap: 24 });
  const wallet = () => economy().wallet?.cents ?? 0;
  const owns = (id, c) => (economy().closet?.pieces || []).some((x) => x.id === id && x.c === c);
  const cOf = (p, i) => (p.ways?.length ? i : undefined);
  const shot = (p, c) => () => ({ object: pieceModel(p, { c, w: 0, s: 0 }), view: pieceView(p) });
  const ownedAll = (p) => (p.ways?.length ? p.ways.every((_, i) => owns(p.id, i)) : owns(p.id, undefined));

  const card = (p) => '<button type="button" class="ph-shop-card" data-open="' + p.id + '"><canvas width="144" height="144" data-id="' + p.id + '"></canvas>'
    + '<b>' + esc(pieceName(p)) + '</b><small>' + (ownedAll(p) ? icon('check', 'xs') + 'Owned' : money(pieceShopPrice(p))) + (p.ways?.length > 1 ? '<em>' + p.ways.length + ' colours</em>' : '') + '</small></button>';
  const grid = (list, empty) => (list.length ? '<div class="ph-shop-grid">' + list.map(card).join('') + '</div>'
    : '<div class="ui-empty">' + icon('shirt') + '<b>' + empty + '</b></div>');

  const today = () => {
    const d = todayDrop(now());
    return '<p class="ph-shop-when">New drop ' + timeLeft(d.ends - now()) + '</p>' + grid(d.ids.map((id) => PIECE[id]), 'Nothing on today\'s shelf');
  };
  const cat = () => {
    const all = catalogue(), slots = ['all', ...SLOTS, 'outfit'].filter((s) => s === 'all' || all.some((p) => p.slot === s));
    if (!slots.includes(slot)) slot = 'all';
    const list = all.filter((p) => slot === 'all' || p.slot === slot);
    return '<div class="ui-strip lk-slots ph-shop-slots" role="tablist">' + slots.map((s) => '<button type="button" role="tab" data-slot="' + s + '"' + (s === slot ? ' class="on"' : '') + '>' + SLOT_NAMES[s] + '</button>').join('') + '</div>'
      + (list.length ? '<p class="ph-shop-when">' + list.length + (list.length === 1 ? ' piece' : ' pieces') + '</p>' : '') + grid(list, 'Nothing in the Catalogue yet');
  };
  const list = () => '<div class="ph-shop"><div class="ui-tabs ph-shop-seg" role="tablist"><button type="button" data-tab="today"' + (tab === 'today' ? ' class="on"' : '') + '>Today</button>'
    + '<button type="button" data-tab="catalogue"' + (tab === 'catalogue' ? ' class="on"' : '') + '>Catalogue</button></div>' + (tab === 'today' ? today() : cat()) + '</div>';

  const page = (p) => {
    const c = cOf(p, way), price = pieceShopPrice(p), have = owns(p.id, c), short = price - wallet();
    const ways = p.ways?.length > 1 ? '<div class="ph-shop-ways" role="radiogroup">' + p.ways.map(([name, c1, c2], i) => '<button type="button" role="radio" aria-checked="' + (i === way) + '" data-way="' + i + '"' + (i === way ? ' class="on"' : '')
      + ' style="--c1:' + c1 + ';--c2:' + c2 + '"><i></i>' + esc(name) + '</button>').join('') + '</div>' : '';
    const buy = have ? '<button type="button" class="ph-go" disabled>' + icon('check', 'sm') + 'Owned</button>'
      : short > 0 ? '<button type="button" class="ph-go" disabled>Need ' + money(short) + '</button>'
      : '<button type="button" class="ph-go" data-act="buy"' + armAttr('Pay ' + money(price) + '?') + (busy ? ' disabled' : '') + '>Buy · ' + money(price) + '</button>';
    return '<div class="ph-shop ph-shop-page"><div class="ph-shop-hero"><canvas width="288" height="288" data-big="' + p.id + '"></canvas></div>'
      + '<p class="ph-shop-sub"><span style="color:' + BANDS[p.band].color + '">' + BANDS[p.band].name + '</span> · ' + SLOT_NAMES[p.slot] + '</p>' + ways + buy + '</div>';
  };

  const render = () => {
    if (!el) return;
    const p = open && PIECE[open];
    el.innerHTML = p ? page(p) : list();
    if (phone) phone.title.textContent = p ? pieceName(p) : 'Shop';
    const row = el.querySelector('.ph-shop-slots');
    if (row) strip(row);
    for (const cv of el.querySelectorAll('canvas[data-id]')) {
      const q = PIECE[cv.dataset.id], c = cOf(q, 0);
      thumbs.want(cv, q.id + '|' + (c ?? ''), shot(q, c));
    }
    const hero = el.querySelector('canvas[data-big]');
    if (hero) big.want(hero, p.id + '|' + (cOf(p, way) ?? ''), shot(p, cOf(p, way)));
  };

  const buy = () => {
    const p = PIECE[open], c = cOf(p, way);
    busy = true;
    render();
    request({ t: 'piecebuy', id: p.id, ...(c !== undefined ? { c } : {}) }).then((r) => {
      busy = false;
      render();
      if (!r.ok) return toast(ERR[r.err] || 'Can\'t buy that now', 2000);
      sound?.chime?.([784, 988]);
      toast('In your Closet', 1800);
    });
  };

  onEconomy(() => !el?.hidden && !busy && render());
  return {
    id: 'shop', name: 'Shop', icon: icon('shopping-bag'),
    back() {
      if (!open) return false;
      open = null;
      render();
      return true;
    },
    up: () => (open ? 'Shop' : null),
    render(root, host) {
      el = root;
      phone = host;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.tab) {
          tab = b.dataset.tab;
          return render();
        }
        if (b.dataset.slot) {
          slot = b.dataset.slot;
          return render();
        }
        if (b.dataset.way) {
          way = +b.dataset.way;
          return render();
        }
        if (b.dataset.act === 'buy') return buy();
        if (b.dataset.open) {
          open = b.dataset.open;
          way = 0;
          render();
          el.scrollTop = 0;
        }
      });
    },
    onOpen() {
      open = null;
      render();
    },
  };
}
