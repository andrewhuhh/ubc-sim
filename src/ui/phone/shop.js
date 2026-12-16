import { PIECE, BANDS, SLOTS, CATALOG, THEMES, TIERS, BOX, POOLS, pieceName } from '../../player/cosmeticdata.js';
import { pieceModel } from '../../player/garments.js';
import { pieceView } from '../parcels/pieceshot.js';
import { Thumbs } from '../../render/dressroom.js';
import { catalogue, dropDay, todayDrop, onSale, bundlesOf, bundlePrice } from '../../economy/shopdrop.js';
import { BUNDLE } from '../../economy/bundledata.js';
import { pieceShopPrice, boxPrice, boxesPrice, introLeft, bagCap, BOX_PACK } from '../../economy/prices.js';
import { ITEMS, itemTile } from '../inventory/tiledata.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { money } from '../../economy/format.js';
import { economy, request, onEconomy } from '../../net/ledger.js';
import { strip } from '../kit/strip.js';
import { armAttr } from '../kit/arm.js';
import { icon } from '../kit/icons.js';
import { store } from '../../core/store.js';
import { shopLink } from './shoplink.js';
import { shopCursor } from './shopcursor.js';
import { setPhoneShortcut } from './shortcuts.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/shop.css', document.baseURI).href;
document.head.append(styles);

const SLOT_NAMES = { all: 'All', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', head: 'Head', eyes: 'Eyewear', bag: 'Bag', acc: 'Extras', outfit: 'Outfit' };
const ERR = { funds: 'Not enough on your meal plan', owned: 'You already own that', full: 'Your closet is full', bagfull: 'Your backpack is full', bad_item: 'That has left the Shop', closed: 'The Shop is closed', offline: 'Can\'t reach the Shop right now' };
const pct = (v) => (v >= 1 ? String(+v.toFixed(1)) : String(+v.toPrecision(1))) + '%';
const THEME = Object.fromEntries(THEMES.map((t) => [t.id, t]));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** "in 14 h", or minutes under an hour: the one time format for a drop's end. */
export const timeLeft = (ms) => (ms < 3600e3 ? 'in ' + Math.max(1, Math.ceil(ms / 60e3)) + ' min' : 'in ' + Math.ceil(ms / 3600e3) + ' h');

/**
 * Where the avatar stands while trying on, in NDC as the camera's selfie framing reads it: the screen left of a phone
 * on the right, else above one docked at the bottom.
 */
const frameBeside = (device) => {
  const r = device.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  if (r.left > W * 0.3) return { x: r.left / W - 1, y: 0, h: 1 };
  const B = Math.max(H * 0.3, r.top), T = H * 0.08;
  return { x: 0, y: 1 - (T + B) / H, h: (B - T) / H };
};

/**
 * The Shop app: cosmetic pieces bought outright into the closet (`piecebuy`, server only). Today is the daily drop
 * (economy/shopdrop.js todayDrop) and Catalogue every Common and Uncommon on sale, by slot, or the hearted pieces
 * (the wishlist, kept on this device); a card opens the piece's page, where a colourway is picked, Try on wears it on
 * your avatar framed beside the phone (tryOn, never saved) and Buy confirms on a second press. An outfit
 * (economy/bundledata.js) has its own page: its pieces, the ones you own ticked, bought together for less (`outfitbuy`).
 * Boxes lists each theme's box with its collection progress; a box page shows a box exclusive, the tier picked, pity,
 * the odds by rarity (player/boxdata.js rates, as Parcels shows them) and the exclusives, and buys the box into the
 * backpack from anywhere (`boxbuy` with shop 'phone'), to open in Parcels.
 */
export function shopApp({ toast, sound, tryOn = () => {}, endTryOn = () => {}, selfie = () => {}, now = Date.now }) {
  let el = null, phone = null, tab = 'today', slot = 'all', wishFrom = null, open = null, way = 0, busy = false, trying = null, tier = 'style', warming = false;
  let closetLink, fromCloset, timer, stripLeft, cursor;
  const trail = [];
  const thumbs = new Thumbs({ size: 144 }), big = new Thumbs({ size: 288, cap: 24 });
  const boxSheets = sheets(ITEMS.index);
  const saved = store.get('shopWish', []);
  const wish = new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string' && Object.hasOwn(PIECE, id)) : []);
  const wallet = () => economy().wallet?.cents ?? 0;
  const owns = (id, c) => (economy().closet?.pieces || []).some((x) => x.id === id && x.c === c);
  const waysOf = (p) => p.ways || (p.src === 'shop' ? p.chroma : null);
  const cOf = (p, i) => (waysOf(p)?.length ? i : undefined);
  const shot = (p, c) => () => ({ object: pieceModel(p, { c, w: 0, s: 0 }), view: pieceView(p) });
  const paint = (cache, cv, p, c) => {
    const key = p.id + '|' + (c ?? ''), make = shot(p, c);
    if (warming) cache.prime(key, make);
    cache.want(cv, key, make);
  };
  const ownedAll = (p) => (waysOf(p)?.length ? waysOf(p).every((_, i) => owns(p.id, i)) : p.chroma ? (economy().closet?.pieces || []).some((x) => x.id === p.id) : owns(p.id, undefined));
  const wayName = (p, c) => (c !== undefined && waysOf(p)?.[c] ? waysOf(p)[c][0] : '');

  const heart = (p) => '<button type="button" class="ui-btn icon ph-shop-heart" data-act="heart" data-piece="' + p.id + '" aria-pressed="' + wish.has(p.id) + '" aria-label="'
    + (wish.has(p.id) ? 'Remove ' + esc(pieceName(p)) + ' from wishlist' : 'Add ' + esc(pieceName(p)) + ' to wishlist') + '">' + icon('heart') + '</button>';
  const rarity = (p) => '<span class="ui-term" data-tier="' + p.band + '">' + BANDS[p.band].name + '</span>';
  const card = (p) => '<div class="ph-shop-tile"><button type="button" class="ph-shop-card" data-open="' + p.id + '"><canvas width="144" height="144" data-id="' + p.id + '"></canvas>'
    + '<b>' + esc(pieceName(p)) + '</b><small>' + (ownedAll(p) ? icon('check', 'xs') + 'Owned' : onSale(p.id, now()) ? money(pieceShopPrice(p)) : p.box in THEME && !wishFrom ? rarity(p) : 'Not on sale') + (waysOf(p)?.length > 1 ? '<em>' + waysOf(p).length + ' colours</em>' : '') + '</small></button>' + heart(p) + '</div>';
  const grid = (list, empty) => (list.length ? '<div class="ph-shop-grid">' + list.map(card).join('') + '</div>'
    : '<div class="ui-empty">' + icon(wishFrom ? 'heart' : 'shirt') + '<b>' + empty + '</b>' + (wishFrom ? 'Tap a heart to save a piece.' : '') + '</div>');
  const wishBtn = () => '<button type="button" class="ph-shop-wishes" data-act="wishes">' + icon('heart', 'sm') + 'Wishlist' + (wish.size ? ' · ' + wish.size : '') + '</button>';

  const featured = (p) => '<div class="ph-shop-tile"><button type="button" class="ph-shop-hero ph-shop-feature ph-shop-today' + (p.slot === 'outfit' ? ' outfit' : '') + '" data-open="' + p.id + '"><canvas width="288" height="288" data-big="' + p.id + '"></canvas>'
    + '<span><small>Featured</small><b>' + esc(pieceName(p)) + '</b><em>' + rarity(p) + ' · ' + money(pieceShopPrice(p)) + (ownedAll(p) ? ' · Owned' : '') + '</em></span></button>' + heart(p) + '</div>';
  const today = () => {
    const at = now(), d = todayDrop(at), next = new Set(todayDrop(d.ends).ids), same = d.ids.length === next.size && d.ids.every((id) => next.has(id));
    const stock = d.ids.map((id) => PIECE[id]);
    const hero = stock.reduce((best, p) => (!best || p.band > best.band ? p : best), null);
    return '<div class="ph-shop-head">' + (same ? '<span></span>' : '<p class="ph-shop-when">' + icon('timer', 'sm') + '<span>New drop ' + timeLeft(d.ends - at) + '</span></p>') + wishBtn() + '</div>'
      + (hero ? featured(hero) : '') + (stock.length === 1 ? '' : grid(stock.filter((p) => p !== hero), 'Nothing on today\'s shelf'));
  };
  const cat = () => {
    const all = catalogue(), slots = ['all', ...SLOTS, 'outfit'].filter((s) => s === 'all' || all.some((p) => p.slot === s));
    if (!slots.includes(slot)) slot = 'all';
    const list = wishFrom ? [...wish].map((id) => PIECE[id]) : all.filter((p) => slot === 'all' || p.slot === slot);
    const chips = ['wish', ...slots];
    return '<div class="ui-strip lk-slots ph-shop-slots" role="tablist">' + chips.map((s) => '<button type="button" role="tab" data-slot="' + s + '"' + ((s === 'wish' ? wishFrom : !wishFrom && s === slot) ? ' class="on"' : '') + '>'
      + (s === 'wish' ? icon('heart', 'xs') + 'Wishlist' : SLOT_NAMES[s]) + '</button>').join('') + '</div>'
      + (list.length ? '<p class="ph-shop-when">' + list.length + (list.length === 1 ? ' piece' : ' pieces') + '</p>' : '') + grid(list, wishFrom ? 'Your Wishlist is empty' : 'Nothing in the Catalogue yet');
  };
  const list = () => '<div class="ph-shop"><div class="ui-tabs ph-shop-seg" role="tablist"><button type="button" data-tab="today"' + (tab === 'today' ? ' class="on"' : '') + '>Today</button>'
    + '<button type="button" data-tab="catalogue"' + (tab === 'catalogue' ? ' class="on"' : '') + '>Catalogue</button>'
    + '<button type="button" data-tab="boxes"' + (tab === 'boxes' ? ' class="on"' : '') + '>Boxes</button></div>' + (tab === 'today' ? today() : tab === 'boxes' ? boxes() : cat()) + '</div>';

  /** One gold buy for `price`, or why not: Owned, Not on sale, Need $X. */
  const buyBtn = (act, price, { have, item, sale = true, label = 'Buy' }) => (have ? '<button type="button" class="ph-go" disabled>' + icon('check', 'sm') + 'Owned</button>'
    : !sale ? '<button type="button" class="ph-go" disabled>Not on sale</button>'
    : price > wallet() ? '<button type="button" class="ph-go" disabled>Need ' + money(price - wallet()) + '</button>'
    : '<button type="button" class="ph-go" data-act="' + act + '" data-offer="' + esc(open + ':' + way + ':' + tier) + '" data-arm-side="bottom"' + armAttr(item + ' · ' + label + ' · ' + money(price)) + (busy ? ' disabled' : '') + '>' + label + ' · ' + money(price) + '</button>');
  /** Buy BOX_PACK of a box at once, priced box by box across the intro meter, or why not. */
  const packBtn = (box, cl) => {
    const bag = economy().backpack;
    const price = boxesPrice(box, cl, BOX_PACK), off = (text) => '<button type="button" class="ph-shop-try ph-shop-pack" disabled>' + text + '</button>';
    if (bag && bagCap(bag) - bag.items.length < BOX_PACK) return off('No room for ' + BOX_PACK);
    if (price > wallet()) return off('Buy ' + BOX_PACK + ' · Need ' + money(price - wallet()));
    const label = 'Buy ' + BOX_PACK + ' · ' + money(price);
    return '<button type="button" class="ph-shop-try ph-shop-pack" data-act="boxpack" data-offer="' + esc(box.id) + '" data-arm-side="bottom"' + armAttr(box.name + ' · ' + label) + (busy ? ' disabled' : '') + '>' + label + '</button>';
  };
  const tryBtn = (key) => '<button type="button" class="ph-shop-try" data-act="try" aria-pressed="' + (trying === key) + '">' + (trying === key ? 'Take off' : 'Try on') + '</button>';

  const page = (p) => {
    const c = cOf(p, way), sale = onSale(p.id, now()), outfit = bundlesOf(p.id, now())[0];
    const ways = waysOf(p)?.length > 1 ? '<div class="ph-shop-ways" role="radiogroup">' + waysOf(p).map(([name, c1, c2], i) => '<button type="button" role="radio" aria-checked="' + (i === way) + '" data-way="' + i + '"' + (i === way ? ' class="on"' : '')
      + ' style="--c1:' + c1 + ';--c2:' + c2 + '"><i></i>' + esc(name) + '</button>').join('') + '</div>' : '';
    return '<div class="ph-shop ph-shop-page"><div class="ph-shop-hero"><canvas width="288" height="288" data-big="' + p.id + '"></canvas>'
      + heart(p) + '</div>'
      + '<p class="ph-shop-sub">' + rarity(p) + ' · ' + SLOT_NAMES[p.slot] + '</p>' + ways
      + '<div class="ph-shop-acts">' + tryBtn('p:' + p.id) + buyBtn('buy', pieceShopPrice(p), { have: owns(p.id, c), item: [pieceName(p), wayName(p, c)].filter(Boolean).join(' · '), sale }) + '</div>'
      + (outfit ? '<button type="button" class="ph-shop-outfit" data-open="o:' + outfit.id + '">' + icon('shirt', 'sm') + '<span><b>' + esc(outfit.name) + '</b><small>See outfit</small></span>' + icon('chevron-right', 'sm') + '</button>' : '') + '</div>';
  };

  /** A theme's collection: its pieces, and how many of them you own in any colour. */
  const collected = (theme) => {
    const mine = new Set((economy().closet?.pieces || []).map((x) => x.id)), all = CATALOG.filter((p) => p.box === theme);
    return all.filter((p) => mine.has(p.id)).length + ' / ' + all.length;
  };
  const boxes = () => '<ul class="ph-shop-pieces">' + THEMES.map((t) => '<li><button type="button" data-open="b:' + t.id + '"><canvas width="144" height="144" data-box="' + t.id + '"></canvas>'
    + '<span><b>' + esc(t.name) + '</b><small>Collection ' + collected(t.id) + '</small></span>' + icon('chevron-right', 'sm') + '</button></li>').join('') + '</ul>';

  const boxPage = (t) => {
    const k = TIERS.find((x) => x.key === tier), box = BOX[t.id + k.id], cl = economy().closet, sum = box.rates.reduce((a, b) => a + b, 0);
    const hero = POOLS[t.id][5][0], top = box.rates[5] / sum, price = boxPrice(box, cl), left = introLeft(box, cl);
    const n = cl?.pity?.[box.tier] || { e: 0, l: 0 }, rule = box.pity, epic = rule && rule.epic - n.e;
    const badges = rule ? '<span class="ph-shop-badges"><span class="ui-badge navy">' + (epic > 1 ? 'Epic within ' + epic : 'Epic next') + '</span><span class="ui-badge navy">Legendary within ' + (rule.hard - n.l) + '</span></span>' : '';
    const tiers = '<div class="ph-shop-ways" role="radiogroup">' + TIERS.map((x) => '<button type="button" role="radio" aria-checked="' + (x.key === tier) + '" data-tier="' + x.key + '"' + (x.key === tier ? ' class="on"' : '') + '>' + esc(x.name.trim()) + '</button>').join('') + '</div>';
    const odds = box.rates.map((r, b) => (r > 0 ? '<span style="--band:' + BANDS[b].color + '"><i></i>' + BANDS[b].name + ' ' + pct((r / sum) * 100) + '</span>' : '')).join('');
    const excl = [...POOLS[t.id][4], ...POOLS[t.id][5]];
    return '<div class="ph-shop ph-shop-page"><button type="button" class="ph-shop-hero ph-shop-feature" data-open="' + hero.id + '"><canvas width="288" height="288" data-big="' + hero.id + '"></canvas>'
      + '<span><small>Box exclusive' + (top ? ' · ' + pct(top * 100) : '') + '</small><b>' + esc(pieceName(hero)) + '</b><em>Only in ' + esc(t.name) + ' boxes</em></span></button>' + tiers
      + '<div class="ph-shop-boxrow"><canvas width="144" height="144" data-box="' + box.id + '"></canvas><span><b>' + esc(box.name) + '</b><small>Collection ' + collected(t.id) + '</small>' + badges + '</span></div>'
      + (left && price < box.price ? '<p class="ph-shop-price"><s>' + money(box.price) + '</s> ' + money(price) + '</p><p class="ph-shop-sub">' + left + ' left at this price</p>' : '')
      + '<div class="ph-shop-acts">' + buyBtn('boxbuy', price, { have: false, item: box.name }) + packBtn(box, cl) + '</div>'
      + '<p class="ph-shop-when">Odds</p><div class="ph-shop-odds">' + odds + '</div>'
      + '<p class="ph-shop-when">Box exclusives</p><div class="ph-shop-grid">' + excl.map(card).join('') + '</div></div>';
  };

  const outfitPage = (b) => {
    const sale = bundlesOf(b.pieces[0][0], now()).some((x) => x.id === b.id), { missing, full, c } = bundlePrice(b, economy().closet);
    const rows = b.pieces.map(([id, cw]) => {
      const p = PIECE[id], have = owns(id, cw);
      return '<li><button type="button" data-open="' + id + '" data-way-open="' + (cw ?? 0) + '"><canvas width="144" height="144" data-id="' + id + '" data-c="' + (cw ?? '') + '"></canvas><span><b>' + esc(pieceName(p)) + '</b><small>' + esc(wayName(p, cw) || SLOT_NAMES[p.slot]) + '</small></span>'
        + '<em>' + (have ? icon('check', 'xs') + 'Owned' : money(pieceShopPrice(p))) + '</em></button></li>';
    }).join('');
    const price = missing.length && full > c ? '<p class="ph-shop-price"><s>' + money(full) + '</s> ' + money(c) + '</p>' : '';
    return '<div class="ph-shop ph-shop-page"><ul class="ph-shop-pieces">' + rows + '</ul>' + price
      + '<div class="ph-shop-acts">' + tryBtn('o:' + b.id) + buyBtn('outfitbuy', c, { have: !missing.length, item: b.name, sale, label: missing.length < b.pieces.length ? 'Buy ' + missing.length : 'Buy all' }) + '</div></div>';
  };

  const stopTrying = (keep = false) => {
    if (!trying) return;
    trying = null;
    endTryOn(keep);
    selfie(false);
  };
  const entriesOf = (key) => {
    if (key.startsWith('o:')) return BUNDLE[key.slice(2)].pieces.map(([id, c]) => [id, c ?? null, 0, 0, null]);
    const p = PIECE[key.slice(2)];
    return [[p.id, cOf(p, way) ?? null, 0, 0, null]];
  };
  const startTrying = (key) => {
    trying = key;
    tryOn(entriesOf(key));
    selfie(phone?.device ? frameBeside(phone.device) : true);
  };

  const titleOf = (key) => (!key ? (wishFrom ? 'Wishlist' : 'Shop') : key.startsWith('o:') ? BUNDLE[key.slice(2)].name : key.startsWith('b:') ? THEME[key.slice(2)].name : pieceName(PIECE[key]));

  const refreshAtDrop = (ends) => {
    const left = ends - now();
    if (left <= 0) return render();
    const label = el.querySelector('.ph-shop-head .ph-shop-when span');
    if (label) label.textContent = 'New drop ' + timeLeft(left);
    timer = setTimeout(() => refreshAtDrop(ends), label ? Math.min(left, 60000) : left);
  };
  const shortcuts = (key) => {
    if (!cursor) return;
    const all = (selector) => el.querySelectorAll(selector);
    all('.ph-shop-seg button, button[data-tier]').forEach((b, i) => setPhoneShortcut(b, 'weapon' + (i + 1)));
    for (const [action, selector] of [
      ['5', '.ph-shop-page .ph-shop-hero .ph-shop-heart'],
      ['6', '[data-act="try"]'],
      ['7', '.ph-shop-acts .ph-go:enabled'],
      ['8', '[data-act="wishes"], [data-slot="wish"], .ph-shop-outfit, [data-act="boxpack"]:enabled'],
    ]) {
      const button = el.querySelector(selector);
      if (button) setPhoneShortcut(button, action);
    }
    const choices = all('[data-open]:not(.ph-shop-outfit), [data-way]');
    cursor.update([[all('[data-slot]:not([data-slot="wish"])')], [choices, 6]], el.querySelector('[data-way].on') || choices[0], key);
  };
  const render = (key) => {
    if (!el || (el.hidden && !warming)) return;
    clearTimeout(timer);
    const b = open?.startsWith('o:') && BUNDLE[open.slice(2)], t = open?.startsWith('b:') && THEME[open.slice(2)], p = !b && !t && open && PIECE[open];
    el.innerHTML = b ? outfitPage(b) : t ? boxPage(t) : p ? page(p) : list();
    if (!warming) {
      closetLink.show(!fromCloset || !!trail.length || !!wishFrom);
      shortcuts(key);
      refreshAtDrop(dropDay(now()).ends);
    }
    if (phone) phone.title.textContent = titleOf(open);
    const row = el.querySelector('.ph-shop-slots');
    if (row) {
      if (stripLeft != null) row.scrollLeft = stripLeft;
      strip(row, { reveal: stripLeft == null });
      row.addEventListener('scroll', () => { stripLeft = row.scrollLeft; }, { passive: true });
    }
    for (const cv of el.querySelectorAll('canvas[data-id]')) {
      const q = PIECE[cv.dataset.id], c = cv.dataset.c ? +cv.dataset.c : q.chroma ? 0 : cOf(q, 0);
      paint(thumbs, cv, q, c);
    }
    for (const cv of el.querySelectorAll('canvas[data-box]')) {
      const [sheet, key] = itemTile({ k: 'box', id: cv.dataset.box }) || ['boxes', 'box:' + cv.dataset.box];
      paintCell(cv, boxSheets, sheet, key);
    }
    const hero = el.querySelector('canvas[data-big]');
    if (hero) {
      const h = PIECE[hero.dataset.big], hc = (h === p ? cOf(p, way) : cOf(h, 0)) ?? (h.chroma ? 0 : undefined);
      paint(big, hero, h, hc);
    }
  };

  const position = () => ({ open, way, scroll: phone.body.scrollTop });
  const go = (to) => {
    stopTrying();
    open = to.open;
    way = to.way;
    render(to.key ?? null);
    phone.body.scrollTop = to.scroll ?? 0;
  };

  const buy = (act) => {
    const b = open.startsWith('o:') && BUNDLE[open.slice(2)], p = !b && PIECE[open], c = p && cOf(p, way);
    const box = (act === 'boxbuy' || act === 'boxpack') && BOX[open.slice(2) + TIERS.find((x) => x.key === tier).id];
    busy = true;
    render();
    request(box ? { t: 'boxbuy', shop: 'phone', id: box.id, ...(act === 'boxpack' ? { qty: BOX_PACK } : {}) } : b ? { t: 'outfitbuy', id: b.id } : { t: 'piecebuy', id: p.id, ...(c !== undefined ? { c } : {}) }).then((r) => {
      busy = false;
      if (r.ok && trying) stopTrying(true);
      render();
      if (!r.ok) return toast(ERR[box && r.err === 'full' ? 'bagfull' : r.err] || 'Can\'t buy that now', 2000);
      sound?.chime?.([784, 988]);
      toast(box ? 'In Parcels' : act === 'outfitbuy' ? 'Outfit in your Closet' : 'In your Closet', 1800);
    });
  };

  onEconomy(() => !el?.hidden && !busy && render());
  return {
    id: 'shop', name: 'Shop', icon: icon('shopping-bag'),
    shortcutRoot: () => (el && !el.hidden ? [el, closetLink.link] : null),
    shortcutSelection: () => cursor?.selected,
    back() {
      if (trail.length) go(trail.pop());
      else if (wishFrom && !open) {
        tab = wishFrom;
        wishFrom = null;
        stripLeft = null;
        render();
      } else return fromCloset?.() ?? false;
      return true;
    },
    up: () => (trail.length ? titleOf(trail.at(-1).open) : wishFrom ? 'Shop' : fromCloset ? 'Closet' : null),
    render(root, host) {
      el = root;
      phone = host;
      cursor = shopCursor(el);
      closetLink = shopLink(phone, 'look', () => {
        const p = PIECE[open];
        if (!p) return { slot: tab === 'catalogue' && !wishFrom ? slot : 'all' };
        const c = cOf(p, way) ?? (p.chroma ? 0 : undefined);
        return { slot: p.slot, id: open, c, paint: (cv, variant) => paint(big, cv, p, variant) };
      });
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.tab || b.dataset.slot || b.dataset.act === 'wishes') stripLeft = null;
        if (b.dataset.tab) {
          tab = b.dataset.tab;
          wishFrom = null;
          return render();
        }
        if (b.dataset.slot === 'wish' || b.dataset.act === 'wishes') {
          wishFrom ??= tab;
          tab = 'catalogue';
          return render();
        }
        if (b.dataset.slot) {
          wishFrom = null;
          slot = b.dataset.slot;
          return render();
        }
        if (b.dataset.way) {
          way = +b.dataset.way;
          if (trying) startTrying(trying);
          return render(b.dataset.way);
        }
        const act = b.dataset.act;
        if (b.dataset.tier) {
          tier = b.dataset.tier;
          return render();
        }
        if (act === 'buy' || act === 'outfitbuy' || act === 'boxbuy' || act === 'boxpack') return buy(act);
        if (act === 'heart') {
          const id = b.dataset.piece, focused = document.activeElement === b;
          if (wish.has(id)) wish.delete(id);
          else wish.add(id);
          store.set('shopWish', [...wish]);
          render();
          if (focused) el.querySelector('[data-piece="' + id + '"]')?.focus({ preventScroll: true });
          return;
        }
        if (act === 'try') {
          if (trying) stopTrying();
          else startTrying(open.startsWith('o:') ? open : 'p:' + open);
          return render();
        }
        if (b.dataset.open) {
          trail.push({ ...position(), key: cursor?.keyOf(b) });
          go({ open: b.dataset.open, way: +b.dataset.wayOpen || 0 });
        }
      });
    },
    /** Draws Today's and the Catalogue's thumbnails now, behind the loader, so the first visit compiles and draws none of them. */
    warm() {
      if (!el) return;
      warming = true;
      try {
        for (const t of ['today', 'catalogue']) {
          tab = t;
          render();
        }
      } finally {
        warming = false;
        tab = 'today';
      }
    },
    onOpen(topic) {
      if (!topic?.resume) {
        stripLeft = null;
        fromCloset = topic?.back;
        open = topic?.id ?? null;
        way = topic?.c ?? 0;
        trail.length = 0;
        if (topic === 'boxes' || fromCloset) {
          wishFrom = null;
          slot = topic.slot || 'all';
          tab = topic === 'boxes' ? 'boxes' : slot !== 'all' && catalogue().some((p) => p.slot === slot) ? 'catalogue' : 'today';
        }
      }
      render(topic?.resume ? cursor?.key : null);
    },
    onLeave() {
      clearTimeout(timer);
      closetLink.show(false);
      stopTrying();
    },
  };
}
