import { DECOR_PIECES, DECOR_PIECE, DECOR_OWN, DECOR_THUMBS, DECOR_THUMBS_BIG } from '../../activities/residences/decordata.js';
import { decorPrice } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { home, keyOpens, buyStoreDecor } from '../../economy/home.js';
import { onEconomy } from '../../net/ledger.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { icon } from '../kit/icons.js';

for (const f of ['decor.css', 'market.css']) {
  if (document.head.querySelector('link[href$="/src/ui/phone/' + f + '"]')) continue;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('src/ui/phone/' + f, document.baseURI).href }));
}

const ERR = { funds: 'Not enough on your meal plan', full: 'You can own ' + DECOR_OWN + ' pieces at most', locked: 'Rent a room first' };
/** The filters, and the word each row and page names its piece's group with: one vocabulary for both. */
const GROUPS = [['floor', 'Floor', 'Floor'], ['desk', 'Desk', 'Desk'], ['wall', 'Wall', 'Wall'], ['lamp', 'Lamps', 'Lamp']];
const FILTERS = [['all', 'All'], ...GROUPS.map(([id, name]) => [id, name])];
const WORD = Object.fromEntries(GROUPS.map(([id, , word]) => [id, word]));
const groupOf = (p) => (p.glow ? 'lamp' : p.kind === 'wall' ? 'wall' : p.kind === 'top' ? 'desk' : 'floor');
const sizeOf = (p) => p.size[0] + ' × ' + (p.kind === 'wall' ? p.size[2] : p.size[1]) + ' m';
/** How long an armed buy button waits for its second tap, in ms. */
const ARM_MS = 3000;
const STOCK = DECOR_PIECES.filter((p) => p.store === 'market');

/**
 * The Marketplace app: the Marketplace-only furniture (decordata.js `store: 'market'`, prices.js MARKET_DECOR) in one
 * list with baked thumbnails, filtered by group. While every row is store stock, no row carries a Store tag. A buy takes two taps (the first arms the button) and delivers the piece
 * to the decor box, packed, like a Decor app buy away from home; it needs a live residence key.
 */
export function marketApp({ toast, sound }) {
  let el = null, phone = null, filter = 'all', open = null, armed = null, disarm = 0;
  const thumbs = sheets(DECOR_THUMBS.index, 1), big = sheets(DECOR_THUMBS_BIG.index, 1);
  const owned = (id) => (home().decor || []).filter((e) => e.id === id).length;
  const buyBtn = (p, live, cls) => {
    const on = armed === p.id;
    return '<button type="button" class="' + cls + (on ? ' armed' : '') + '" data-act="buy" data-id="' + p.id + '"' + (live ? '' : ' disabled') + '>'
      + (on ? 'Confirm · ' : cls === 'ph-go' ? 'Buy · ' : '') + money(decorPrice(p.id)) + '</button>';
  };
  const tags = (p) => {
    const n = owned(p.id);
    return n ? '<span class="ph-decor-tag">Owned' + (n > 1 ? ' ×' + n : '') + '</span>' : '';
  };
  const line = (live) => (live ? '' : '<p class="ph-decor-line">' + (home().unit ? 'Renew your lease to buy furniture' : 'Rent a room to buy furniture') + '</p>');

  const list = (live) => {
    const rows = STOCK.filter((p) => filter === 'all' || groupOf(p) === filter);
    return '<div class="ph-decor">' + line(live)
      + '<div class="ph-mk-filter" role="tablist">' + FILTERS.map(([id, name]) => '<button type="button" role="tab" data-filter="' + id + '" aria-selected="' + (id === filter) + '"' + (id === filter ? ' class="on"' : '') + '>' + name + '</button>').join('') + '</div>'
      + (rows.length
        ? '<ul class="ph-decor-list">' + rows.map((p) => '<li class="ph-decor-row" data-open="' + p.id + '"><canvas class="ph-decor-thumb" width="112" height="112" data-cell="' + p.id + '"></canvas><span class="ph-decor-name"><b>' + p.name + '</b><small>'
          + tags(p) + '<span>' + WORD[groupOf(p)] + '</span></small></span>' + buyBtn(p, live, 'ui-btn sm') + '</li>').join('') + '</ul>'
        : '<div class="ui-empty">' + icon('store') + '<b>Nothing here yet</b></div>')
      + '</div>';
  };

  const page = (live, p) => '<div class="ph-decor ph-decor-page">' + line(live) + '<div class="ph-decor-hero"><canvas width="576" height="576" data-big="' + p.id + '"></canvas></div>'
    + '<p class="ph-mk-facts">' + tags(p) + '<span>' + WORD[groupOf(p)] + ' · ' + sizeOf(p) + '</span></p>'
    + '<div class="ph-decor-acts">' + buyBtn(p, live, 'ph-go') + '</div></div>';

  const render = () => {
    if (!el) return;
    const live = keyOpens(), p = open && DECOR_PIECE[open];
    el.innerHTML = p ? page(live, p) : list(live);
    if (phone) phone.title.textContent = p ? p.name : 'Marketplace';
    for (const cv of el.querySelectorAll('canvas[data-cell]')) paintCell(cv, thumbs, 'all', cv.dataset.cell);
    for (const cv of el.querySelectorAll('canvas[data-big]')) paintCell(cv, big, 'all', cv.dataset.big);
  };
  const arm = (id) => {
    armed = id;
    clearTimeout(disarm);
    if (id) disarm = setTimeout(() => arm(null), ARM_MS);
    render();
  };
  onEconomy(() => !el?.hidden && render());
  return {
    id: 'market', name: 'Marketplace', icon: icon('store'),
    /** Fetches and decodes both thumbnail sheets, behind the loader (main.js warming); the Decor app shares them. */
    warm: () => Promise.all([thumbs.load('all'), big.load('all')]),
    back() {
      if (!open) return false;
      open = null;
      arm(null);
      return true;
    },
    up: () => (open ? 'Marketplace' : null),
    render(root, host) {
      el = root;
      phone = host;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b?.disabled) return;
        if (b?.dataset.filter) {
          filter = b.dataset.filter;
          return arm(null);
        }
        if (b?.dataset.act === 'buy') {
          if (armed !== b.dataset.id) return arm(b.dataset.id);
          const r = buyStoreDecor(b.dataset.id);
          arm(null);
          if (!r.ok) return toast(ERR[r.err] || 'Can\'t buy that now', 2000);
          sound?.chime?.([784, 988]);
          return toast('Delivered to your decor box', 1800);
        }
        const row = e.target.closest('[data-open]');
        if (row) {
          open = row.dataset.open;
          arm(null);
          el.scrollTop = 0;
        }
      });
    },
    onOpen() {
      open = null;
      arm(null);
    },
  };
}
