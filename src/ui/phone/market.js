import { DECOR_PIECES, DECOR_PIECE, DECOR_THUMBS, DECOR_THUMBS_BIG } from '../../activities/residences/decordata.js';
import { decorPrice, nameOf, gradeName, listable, marketBand, marketFee, marketRoyalty, MARKET, VEHICLES, CAR_PAINTS, pieceBound } from '../../economy/prices.js';
import { PIECE, BANDS } from '../../player/cosmeticdata.js';
import { cars, buyCar, CAR_NAME } from '../../economy/garage.js';
import { DRIVE, PAINT, PAINTS } from '../../world/vehicledata.js';
import { PARKADES } from '../../world/parkingdata.js';
import { CARS_OPEN, SHOP_OPEN } from '../../core/flags.js';
import { CAR_THUMBS, CAR_THUMBS_BIG } from '../../activities/garage/garagedata.js';
import { money } from '../../economy/format.js';
import { shownBalance, onBalance } from '../../economy/wallet.js';
import { home, keyOpens, buyStoreDecor } from '../../economy/home.js';
import { items } from '../../economy/inventory.js';
import { onEconomy, economy } from '../../net/ledger.js';
import { LISTINGS, PRINTQ, API, POSTERS } from '../../net/protocol.js';
import { listPrints } from '../../net/posters.js';
import { reportDialog } from './reportpick.js';
import { serverClock } from '../../core/realtime.js';
import { sheets, paintCell, placeholder } from '../../render/thumbsheets.js';
import { ITEMS, ITEMS_BIG, itemTile } from '../inventory/tiledata.js';
import { pieceModel } from '../../player/garments.js';
import { pieceView } from '../parcels/pieceshot.js';
import { Thumbs } from '../../render/dressroom.js';
import { markTerms } from '../kit/terms.js';
import { icon } from '../kit/icons.js';
import { armAttr, disarm } from '../kit/arm.js';
import { strip } from '../kit/strip.js';
import { phoneShortcutAttr } from './shortcuts.js';
import { moneyKeys, moneySteps } from './moneykeys.js';

for (const f of ['decor.css', 'market.css']) {
  if (document.head.querySelector('link[href$="/src/ui/phone/' + f + '"]')) continue;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('src/ui/phone/' + f, document.baseURI).href }));
}

const ERR = {
  funds: 'Not enough on your meal plan', full: 'No room for it', locked: 'Rent a room first', gone: 'Someone else got it first', price: 'The price changed. Check it and buy again',
  failed: 'Couldn\'t reach the market. Try again', busy: 'The market is busy. Try again', queue_full: 'Still saving. Try again in a moment',
  day_cap: 'Over today\'s transfer limit', their_day_cap: 'Over the seller\'s transfer limit', verify: 'Verify your email to sell', too_new: 'New accounts can sell after a day',
  owned: 'You own one already', pending: 'You can have ' + PRINTQ.pending + ' prints in review', cooldown: 'You can list prints again tomorrow', rejected: 'That image wasn\'t approved', sold_out: 'Sold out',
  listed: 'That print is listed already', closet: 'Your closet is full', worn: 'Take it off first', hung: 'You have that print already', prints: 'The walls hold no more prints', closed: 'Not on sale yet', too_many: 'You can list ' + LISTINGS.open + ' at a time', rate_limited: 'Slow down a little', out: 'Pack it away first', not_listable: 'That can\'t be sold here', own: 'That\'s your listing',
};
/** A buy refused for room says which room: the home's decor for furniture and prints, else the backpack. */
const FULL = { decor: 'Your room is full. Sell a piece first', bag: 'Your backpack is full. Make room first' };
const err = (r, fallback, it = null) => (r?.error === 'full' && it ? FULL[it.decor || it.print ? 'decor' : 'bag'] : ERR[r?.error] || fallback);
/** The filters, and the word each row and page names its item's group with: one vocabulary for both. */
const GROUPS = [['car', 'Cars', 'Vehicle'], ['fish', 'Fish', 'Fish'], ['photo', 'Photos', 'Photo'], ['trophy', 'Trophies', 'Trophy'], ['fungi', 'Mushrooms', 'Mushroom'], ['floor', 'Floor', 'Floor'], ['desk', 'Desk', 'Desk'], ['wall', 'Wall', 'Wall'], ['bed', 'Bedding', 'Bedding'], ['lamp', 'Lamps', 'Lamp'], ['print', 'Prints', 'Print'], ['piece', 'Clothing', 'Clothing']];
const STORE_GROUPS = new Set(['car', 'floor', 'desk', 'wall', 'bed', 'lamp']);
const PARKADE = Object.fromEntries(PARKADES.map((p) => [p.id, p]));
const WORD = Object.fromEntries(GROUPS.map(([id, , word]) => [id, word]));
const pieceGroup = (p) => (p.glow ? 'lamp' : p.kind === 'wall' ? 'wall' : p.kind === 'top' ? 'desk' : p.kind === 'bed' ? 'bed' : 'floor');
/** An item's group: a listed decor piece ({ decor: id }) by its piece, a closet piece ({ piece: id }) as clothing, a backpack item by its kind. */
const groupOf = (it) => (it.piece ? 'piece' : it.print ? 'print' : it.car ? 'car' : it.decor ? pieceGroup(DECOR_PIECE[it.decor]) : it.k === 'catch' ? 'fish' : it.k);
const sizeOf = (p) => !p.size ? 'Fits your bed' : p.size[0] + ' × ' + (p.kind === 'wall' ? p.size[2] : p.size[1]) + ' m';
const kg = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' kg';
/** A backpack item's facts as plain text, grades and shinies marked as terms after render (markTerms). */
const factsOf = (it) => (it.piece ? [(PIECE[it.piece]?.ways || PIECE[it.piece]?.chroma)?.[it.c]?.[0], BANDS[PIECE[it.piece]?.band]?.name].filter(Boolean).join(' · ') : it.print ? '' : it.car ? 'Top ' + Math.round(DRIVE[it.car].top * 3.6) + ' km/h' : it.decor ? sizeOf(DECOR_PIECE[it.decor]) : [gradeName(it), it.shiny ? 'Shiny' : '', Number.isFinite(it.kg) ? kg(it.kg) : ''].filter(Boolean).join(' · '));
const nameOfItem = (it) => (it.piece ? PIECE[it.piece]?.name || it.piece : it.print ? 'Poster print' : it.car ? CAR_NAME[it.car] || it.car : it.decor ? DECOR_PIECE[it.decor]?.name || it.decor : nameOf(it));
const left = (until) => {
  const ms = until - serverClock.now();
  if (ms <= 0) return 'Ending';
  const h = Math.floor(ms / 3600000);
  return (h >= 24 ? Math.floor(h / 24) + 'd' : h >= 1 ? h + 'h' : Math.max(1, Math.round(ms / 60000)) + 'm') + ' left';
};
const ago = (t) => {
  const m = Math.max(1, Math.round((serverClock.now() - t) / 60000));
  return m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago';
};
/** Why a print listing came back without selling. */
const BACK = { stale: 'Not reviewed in time', revoked: 'Approval withdrawn', poster: 'Poster taken down', down: 'Poster taken down' };
const art = (id) => API + POSTERS.path + '/' + id;
/** A print's edition as text: what is left to buy, and a sold print's number in it. */
const leftOf = (ed) => (ed.sold >= ed.of ? 'Sold out' : ed.of - ed.sold + ' left');
const noOf = (no, ed) => 'No. ' + no + ' of ' + ed.of;
/** A print's artist: its seller, or on a resale (item.m) the artist the server names (by). */
const byOf = (r) => { const a = r?.by || (r?.item?.m ? null : r?.seller); return a ? 'by ' + esc(a.name || a.code) : ''; };
const STOCK = DECOR_PIECES.filter((p) => p.store === 'market');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/**
 * The Marketplace app. Buy lists the Marketplace-only furniture (decordata.js `store`, bought by the `mktbuy` act) and,
 * while the player market is open (net/market.js), other players' listings, in one list filtered by group; store
 * rows carry a Store tag once the two mix. Sell lists what you can sell (listable backpack items, packed decor) and
 * prices one inside its band (economy/prices.js marketBand). Mine holds your listings, waiting returns and recent
 * sales. While the Shop is open (`clothesOn`), closet pieces not worn (`fit`), locked or bound sell too, as Clothing,
 * floored at their Shop price, and land in the buyer's closet in the colourway listed. Buying and delisting take two presses through the kit's arm (ui/kit/arm.js): the first arms the button and
 * shows the item and price alongside it, which survives a redraw; while an answer is pending the button reads Buying… and
 * further presses are ignored.
 */
export function marketApp({ market, toast, sound, tips, at = () => null, mark = () => {}, showMap = () => {}, carsOn = CARS_OPEN, clothesOn = SHOP_OPEN, fit = () => ({}) }) {
  let posters = null, el = null, phone = null, mode = 'buy', filter = 'all', open = null, pending = null, draft = '', busy = false, paint = 0;
  /** What the last render showed ('page' or the list's mode/filter), the list it came from and where that list and the filter strip were scrolled. */
  let shown = '', list = '', listTop = 0, stripLeft = 0, reveal = false;
  const nav = moneyKeys();
  const thumbs = { cars: sheets(CAR_THUMBS.index, 1), carsBig: sheets(CAR_THUMBS_BIG.index, 1), decor: sheets(DECOR_THUMBS.index, 1), decorBig: sheets(DECOR_THUMBS_BIG.index, 1), items: sheets(ITEMS.index, 4), itemsBig: sheets(ITEMS_BIG.index) };
  const wearables = { small: new Thumbs({ size: 112 }), big: new Thumbs({ size: 288, cap: 8 }) };
  const live = () => !!market?.on;
  const owned = (id) => (home().decor || []).filter((e) => e.id === id).length;

  /** Every row Buy shows: other players' open listings (newest first), then store stock as { store: piece }. */
  const buyRows = () => [...(live() ? market.open.filter((r) => !r.mine && (clothesOn || !r.item.piece)).map((r) => ({ row: r, item: r.item, c: r.c, key: 'l:' + r.id })) : []), ...(carsOn ? Object.entries(VEHICLES).map(([id, c]) => ({ store: true, car: id, item: { car: id }, c, key: 'c:' + id })) : []), ...STOCK.map((p) => ({ store: p, item: { decor: p.id }, c: decorPrice(p.id), key: 's:' + p.id }))];
  const carOf = (id) => cars().find((c) => c.id === id);
  /** What Sell offers: listable backpack items, then packed decor pieces with a live lease, your posters, and closet pieces while clothing sells. */
  const sellRows = () => {
    const bag = items().filter(listable).map((e) => ({ item: e, what: { u: e.u }, key: 'u:' + e.u }));
    const h = home(), deco = keyOpens() ? (h.decor || []).map((e, i) => [e, i]).filter(([e]) => e.s == null && DECOR_PIECE[e.id] && !DECOR_PIECE[e.id].print).map(([e, i]) => ({ item: { decor: e.id }, what: { decor: i }, key: 'd:' + i })) : [];
    const up = new Set((market?.mine || []).filter((r) => r.item.print && (r.state === 'open' || r.state === 'pending')).map((r) => r.item.print));
    const prints = (posters || []).filter((p) => !up.has(p.id)).map((p) => ({ item: { print: p.id }, what: { print: p.id }, key: 'p:' + p.id, ed: Number.isInteger(p.sold) ? { sold: p.sold, of: p.of } : null }));
    const got = (m) => (market?.bought || []).find((r) => (r.item.m || r.id) === m);
    const resale = keyOpens() ? (h.decor || []).map((e, i) => [e, i]).filter(([e]) => e.s == null && DECOR_PIECE[e.id]?.print && e.m && e.poster)
      .map(([e, i]) => ({ item: { print: e.poster, m: e.m }, what: { decor: i }, key: 'd:' + i, row: got(e.m) })) : [];
    const worn = new Set(Object.values(fit()).map((e) => e?.[4]));
    const clothes = clothesOn ? (economy().closet?.pieces || []).filter((x) => PIECE[x.id] && !x.lk && !pieceBound(PIECE[x.id]) && !worn.has(x.u))
      .map((x) => ({ item: { piece: x.id, ...(Number.isInteger(x.c) ? { c: x.c } : {}), s: x.s }, what: { piece: x.u }, key: 'k:' + x.u })) : [];
    return [...bag, ...deco, ...prints, ...resale, ...clothes];
  };

  const thumb = (it, cls = 'ph-decor-thumb', size = 112) => {
    if (it.print) return '<img class="' + cls + ' ph-mk-art" src="' + esc(art(it.print)) + '" alt="" loading="lazy">';
    if (it.car) return '<canvas class="' + cls + '" width="' + size + '" height="' + size + '" data-set="' + (size > 112 ? 'carsBig' : 'cars') + '" data-sheet="all" data-key="' + esc(it.car + ':' + (carOf(it.car)?.paint ?? it.paint ?? 0)) + '"></canvas>';
    if (it.decor) return '<canvas class="' + cls + '" width="' + size + '" height="' + size + '" data-set="decor" data-sheet="all" data-key="' + esc(it.decor) + '"></canvas>';
    if (it.piece) return '<canvas class="' + cls + '" width="' + size + '" height="' + size + '" ' + (PIECE[it.piece] ? 'data-piece="' + esc(it.piece) + '" data-c="' + (it.c ?? '') + '"' : 'data-none="' + esc(it.piece) + '"') + '></canvas>';
    const t = itemTile(it);
    return t ? '<canvas class="' + cls + '" width="' + size + '" height="' + size + '" data-set="items" data-sheet="' + t[0] + '" data-key="' + esc(t[1]) + '"></canvas>' : '<canvas class="' + cls + '" width="' + size + '" height="' + size + '" data-none="' + esc(it.k + ':' + it.id) + '"></canvas>';
  };
  /** A two-press button: `act` ('buy' or 'delist') names the handler, `x` the offer, `ask` the action beside it. */
  const armBtn = (act, x, label, ask, cls, on = true) => pending === act + ':' + (x.key || x.id)
    ? '<button type="button" class="' + cls + '" disabled aria-busy="true">' + (act === 'buy' ? 'Buying…' : 'Delisting…') + '</button>'
    : '<button type="button" class="' + cls + '" data-' + act + '="' + esc(x.key || x.id) + '" data-offer="' + esc(JSON.stringify([open, x.c, x.item, x.row?.ed, x.car && paint])) + '"' + armAttr(ask) + phoneShortcutAttr('9') + (on ? '' : ' disabled') + '>' + label + '</button>';
  const buyAsk = (x) => 'Buy ' + nameOfItem(x.item) + ' · ' + money(x.c);
  const mixed = () => live() && market.open.some((r) => !r.mine);
  const ownedTag = (it) => {
    const n = it.decor ? owned(it.decor) : it.car && carOf(it.car) ? 1 : 0;
    return n ? '<span class="ph-decor-tag">Owned' + (n > 1 ? ' ×' + n : '') + '</span>' : '';
  };
  /** A print's line: the artist on a listing, then what is left of its edition, or on a resale the print's number in it. */
  const printLine = (x) => [byOf(x.row), x.item.m ? (x.row?.no ? noOf(x.row.no, x.row.ed) : '') : x.row?.ed || x.ed ? leftOf(x.row?.ed || x.ed) : ''].filter(Boolean).join(' · ') || WORD.print;
  const soldOut = (x) => !!x.ed && x.ed.sold >= x.ed.of;
  const lineOf = (x) => '<span>' + (x.item.print ? printLine(x) : x.item.car || x.item.piece ? (filter === groupOf(x.item) ? '' : WORD[groupOf(x.item)] + ' · ') + factsOf(x.item) : WORD[groupOf(x.item)] + (factsOf(x.item) && !x.item.decor ? ' · ' + factsOf(x.item) : '')) + '</span>';
  const noLease = () => (keyOpens() ? '' : '<p class="ph-decor-line">' + (home().unit ? 'Renew your lease to buy furniture' : 'Rent a room to buy furniture') + '</p>');
  const canBuy = (x) => (x.item.decor || x.item.print ? keyOpens() : x.car ? !carOf(x.car) : true);

  const modes = () => (live() ? '<div class="ui-tabs ph-mk-modes">' + [['buy', 'Buy'], ['sell', 'Sell'], ['mine', 'Mine']].map(([id, n], i) => '<button type="button" data-mode="' + id + '"' + phoneShortcutAttr('weapon' + (i + 1)) + (id === mode ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div>' : '');
  const filters = (rows) => {
    const have = new Set(rows.map((x) => groupOf(x.item)));
    const list = GROUPS.filter(([id]) => have.has(id) || (!live() && STORE_GROUPS.has(id) && (id !== 'car' || carsOn)));
    return '<div class="ui-strip ph-mk-filter" role="tablist">' + [['all', 'All'], ...list].map(([id, name]) => '<button type="button" role="tab" data-filter="' + id + '" aria-selected="' + (id === filter) + '"' + (id === filter ? ' class="on"' : '') + '>' + name + '</button>').join('') + '</div>';
  };
  const empty = (title) => '<div class="ui-empty">' + icon('store') + '<b>' + title + '</b></div>';

  const buyList = () => {
    const all = buyRows(), rows = all.filter((x) => filter === 'all' || groupOf(x.item) === filter), store = mixed();
    return '<div class="ph-decor">' + modes() + noLease() + filters(all) + moneySteps(rows.length, true)
      + (rows.length ? '<ul class="ph-decor-list">' + rows.map((x) => '<li class="ph-decor-row" data-open="' + esc(x.key) + '">' + thumb(x.item) + '<span class="ph-decor-name"><b>' + esc(nameOfItem(x.item)) + '</b><small>'
        + (x.store && store ? '<span class="ph-decor-tag ph-mk-store">Store</span>' : '') + ownedTag(x.item) + lineOf(x) + (x.row && !x.item.print ? '<span class="ph-mk-left">· ' + left(x.row.until) + '</span>' : '') + '</small></span>'
        + (x.car ? '<span class="ph-mk-ref">' + money(x.c) + '</span>' : armBtn('buy', x, money(x.c), buyAsk(x), 'ui-btn sm', canBuy(x))) + '</li>').join('') + '</ul>' : empty('Nothing here yet'))
      + '</div>';
  };

  /** The wallet under a page's Buy, and what it is short of price c. */
  const purse = (c) => {
    const have = shownBalance();
    return '<p class="ph-mk-bal">You have ' + money(have) + (have < c ? ' · ' + money(c - have) + ' short' : '') + '</p>';
  };
  const carPage = (x) => {
    const mine = carOf(x.car), spot = mine && !mine.keys && PARKADE[mine.spot];
    const name = (i) => PAINTS[x.car][i][0].toUpperCase() + PAINTS[x.car][i].slice(1);
    const swatches = mine
      ? '<p class="ph-mk-facts"><span class="ph-mk-dot" style="--paint: ' + PAINT[PAINTS[x.car][mine.paint]] + '"></span><span>' + name(mine.paint) + '</span></p>'
      : '<div class="ph-mk-paints" role="radiogroup">' + [...Array(CAR_PAINTS).keys()].map((i) => '<button type="button" role="radio" class="ph-mk-paint' + (i === paint ? ' on' : '') + '" data-paint="' + i + '"' + phoneShortcutAttr(i < 3 ? 'weapon' + (i + 1) : String(i + 1)) + ' style="--paint: ' + PAINT[PAINTS[x.car][i]] + '" aria-label="' + name(i) + '" aria-checked="' + (i === paint) + '"></button>').join('') + '</div>';
    return '<div class="ph-decor ph-decor-page"><div class="ph-decor-hero">' + thumb({ ...x.item, paint }, '', 576) + '</div>'
      + '<p class="ph-mk-facts">' + ownedTag(x.item) + '<span>' + WORD.car + ' · ' + factsOf(x.item) + '</span></p>'
      + swatches
      + (spot ? '<p class="ph-mk-facts"><span>Keys at ' + esc(spot.name) + '</span><button type="button" class="ui-btn sm" data-map="' + esc(spot.id) + '"' + phoneShortcutAttr('4') + '>Show on map</button></p>' : '')
      + '<div class="ph-decor-acts">' + (mine ? '' : armBtn('buy', x, 'Buy · ' + money(x.c), 'Buy ' + name(paint) + ' ' + nameOfItem(x.item) + ' · ' + money(x.c), 'ph-go')) + '</div>' + (mine ? '' : purse(x.c)) + '</div>';
  };
  const buyPage = (x) => x.car ? carPage(x) : '<div class="ph-decor ph-decor-page">' + (x.item.decor || x.item.print ? noLease() : '') + '<div class="ph-decor-hero">' + thumb(x.item, '', 576).replace('<canvas class=""', '<canvas').replace('data-set="decor"', 'data-set="decorBig"').replace('data-set="items"', 'data-set="itemsBig"').replace('data-piece=', 'data-big data-piece=') + '</div>'
    + '<p class="ph-mk-facts">' + (x.store && mixed() ? '<span class="ph-decor-tag ph-mk-store">Store</span>' : '') + ownedTag(x.item) + '<span>' + (x.item.print ? byOf(x.row) || WORD.print : WORD[groupOf(x.item)] + ' · ' + factsOf(x.item)) + '</span></p>'
    + (x.item.m ? '<p class="ph-mk-facts"><span>' + [x.row.no ? noOf(x.row.no, x.row.ed) : '', x.row.seller ? 'Sold by ' + esc(x.row.seller.name || x.row.seller.code) : ''].filter(Boolean).join(' · ') + '</span></p>'
      : x.item.print ? (x.row?.ed ? '<p class="ph-mk-facts"><span>' + noOf(x.row.ed.sold + 1, x.row.ed) + ' · ' + leftOf(x.row.ed) + '</span></p>' : '')
      : x.row ? '<p class="ph-mk-facts"><span>' + (x.row.seller ? 'Sold by ' + esc(x.row.seller.name || x.row.seller.code) + ' · ' : '') + left(x.row.until) + '</span></p>' : '')
    + '<div class="ph-decor-acts">' + armBtn('buy', x, 'Buy · ' + money(x.c), buyAsk(x), 'ph-go', canBuy(x)) + '</div>' + (canBuy(x) ? purse(x.c) : '') + '</div>';

  const sellList = () => {
    const rows = sellRows();
    return '<div class="ph-decor">' + modes() + moneySteps(rows.some((x) => !soldOut(x)))
      + (rows.length ? '<ul class="ph-decor-list">' + rows.map((x) => '<li class="ph-decor-row"' + (soldOut(x) ? ' aria-disabled="true"' : ' data-sell="' + esc(x.key) + '"') + '>' + thumb(x.item) + '<span class="ph-decor-name"><b>' + esc(nameOfItem(x.item)) + '</b><small>' + lineOf(x) + '</small></span>'
        + (x.item.decor || x.item.print ? '' : '<span class="ph-mk-ref">' + (x.item.piece ? 'In Shop ' : 'Shops pay ') + money(marketBand(x.item)[0]) + '</span>') + '</li>').join('') + '</ul>' : empty('Nothing to sell'))
      + '</div>';
  };

  const cents = () => {
    const v = Number(String(draft).replace(/[$,\s]/g, ''));
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
  };
  const sellPage = (x) => {
    const [lo, hi] = marketBand(x.item), c = cents(), out = c && (c < lo || c > hi);
    const roy = x.item.m ? marketRoyalty(c) : 0;
    const hint = x.item.m ? 'List for ' + money(lo) + '–' + money(hi) + '.' : x.item.print ? 'List for ' + money(lo) + '–' + money(hi) + '. Staff review it first.' : x.item.decor ? 'List for ' + money(lo) + '–' + money(hi) + '.' : x.item.piece ? 'In the Shop for ' + money(lo) + '. List for up to ' + money(hi) + '.' : 'Shops pay ' + money(lo) + '. List for up to ' + money(hi) + '.';
    return '<div class="ph-decor ph-decor-page"><ul class="ph-decor-list"><li class="ph-decor-row">' + thumb(x.item) + '<span class="ph-decor-name"><b>' + esc(nameOfItem(x.item)) + '</b><small>' + lineOf(x) + '</small></span></li></ul>'
      + '<label class="ui-field' + (out ? ' bad' : '') + '">Price<span class="ph-mk-cash"><input class="ui-input lg ph-mk-price" inputmode="decimal" autocomplete="off" value="' + esc(draft) + '"></span><small>' + hint + '</small></label>'
      + '<div class="ph-mk-sum"><span>Fee ' + Math.round(MARKET.fee * 100) + '%</span><b>' + (c ? '−' + money(marketFee(c)) : '—') + '</b>' + (x.item.m ? '<span>Artist ' + Math.round(MARKET.royalty * 100) + '%</span><b>' + (c ? '−' + money(roy) : '—') + '</b>' : '') + '<span class="net">You get</span><b class="net">' + (c ? money(c - marketFee(c) - roy) : '—') + '</b><span>Listed for</span><b>' + Math.round(LISTINGS.ttl / 864e5) + ' days</b></div>'
      + '<div class="ph-decor-acts"><button type="button" class="ph-go" data-act="list" data-arm-side="bottom" data-money-ask="List ' + esc(nameOfItem(x.item)) + ' · ' + money(c) + '"' + phoneShortcutAttr('9') + (!c || out || busy ? ' disabled' : '') + '>List · ' + (c ? money(c) : '—') + '</button></div></div>';
  };

  const mineList = () => {
    const rows = live() ? market.mine : [], listed = rows.filter((r) => r.state === 'open' || r.state === 'pending' || r.state === 'returning'), done = rows.filter((r) => r.state === 'sold' || r.state === 'paid').slice(0, 10);
    const back = rows.filter((r) => r.item.print && (r.state === 'rejected' || (r.state === 'returned' && BACK[r.why]))).slice(0, 10), bought = live() ? market.bought || [] : [];
    const row = (r, tail, line) => '<li class="ph-decor-row">' + thumb(r.item) + '<span class="ph-decor-name"><b>' + esc(nameOfItem(r.item)) + '</b><small>' + line + '</small></span>' + tail + '</li>';
    return '<div class="ph-decor">' + modes() + moneySteps(listed.length || bought.length)
      + '<p class="ph-mk-head">Listed · ' + rows.filter((r) => r.state === 'open' || r.state === 'pending').length + ' of ' + market.max + '</p>'
      + (listed.length ? '<ul class="ph-decor-list">' + listed.map((r) => (r.state === 'open' || r.state === 'pending'
        ? row(r, armBtn('delist', r, 'Delist', 'Delist ' + nameOfItem(r.item) + ' · ' + money(r.c), 'ui-btn sm'), '<span>' + WORD[groupOf(r.item)] + ' · ' + money(r.c) + '</span><span class="ph-mk-left">· ' + (r.state === 'pending' ? 'In review' : left(r.until)) + '</span>')
        : row(r, '<button type="button" class="ui-btn sm" data-claim="' + esc(r.id) + '"' + phoneShortcutAttr('5') + '>Claim</button>', '<span>' + (r.item.decor || r.item.print ? 'Needs a room to come back' : r.item.piece ? 'Needs closet room' : 'Needs backpack room') + '</span>'))).join('') + '</ul>' : empty('Nothing listed'))
      + (done.length ? '<p class="ph-mk-head">Sold</p><ul class="ph-decor-list">' + done.map((r) => row(r, '<span class="ph-decor-tag out">+' + money(r.c - (r.fee || 0) - (r.item.roy || 0)) + '</span>', '<span>' + (r.item.print && r.no ? noOf(r.no, r.ed) + ' · ' : '') + (r.buyer ? 'Sold to ' + esc(r.buyer) + ' · ' : 'Sold · ') + ago(r.sold) + '</span>')).join('') + '</ul>' : '')
      + (back.length ? '<p class="ph-mk-head">Not listed</p><ul class="ph-decor-list">' + back.map((r) => row(r, '', '<span>' + (r.state === 'rejected' ? 'Not approved · ' + esc(PRINTQ.reasons[r.why] || '') : BACK[r.why]) + '</span>')).join('') + '</ul>' : '')
      + (bought.length ? '<p class="ph-mk-head">Bought prints</p><ul class="ph-decor-list">' + bought.map((r) => row(r, '<button type="button" class="ui-btn sm ghost" data-report="' + esc(r.id) + '"' + phoneShortcutAttr('6') + '>Report</button>', '<span>' + [r.no ? noOf(r.no, r.ed) : '', byOf(r), ago(r.sold)].filter(Boolean).join(' · ') + '</span>')).join('') + '</ul>' : '')
      + '</div>';
  };

  const find = (key) => (mode === 'sell' ? sellRows() : buyRows()).find((x) => x.key === key);
  const render = () => {
    if (!el) return;
    if (mode !== 'sell') tips?.hide('market');
    const x = open && find(open);
    if (open && !x) open = null;
    const box = phone?.body || el, view = x ? 'page' : mode + '/' + filter, from = shown;
    if (view === 'page' && from !== 'page') listTop = box.scrollTop;
    el.innerHTML = mode === 'sell' ? (x ? sellPage(x) : sellList()) : mode === 'mine' && live() ? mineList() : x ? buyPage(x) : buyList();
    if (view !== from) box.scrollTop = from === 'page' && view === list ? listTop : 0;
    if (view !== 'page') list = view;
    shown = view;
    if (phone) phone.title.textContent = x ? nameOfItem(x.item) : 'Marketplace';
    for (const cv of el.querySelectorAll('canvas[data-set]')) paintCell(cv, thumbs[cv.dataset.set], cv.dataset.sheet, cv.dataset.key);
    for (const cv of el.querySelectorAll('canvas[data-none]')) placeholder(cv, cv.dataset.none);
    for (const cv of el.querySelectorAll('canvas[data-piece]')) {
      const p = PIECE[cv.dataset.piece], c = cv.dataset.c === '' ? undefined : +cv.dataset.c;
      (cv.hasAttribute('data-big') ? wearables.big : wearables.small).want(cv, p.id + '|' + (c ?? ''), () => ({ object: pieceModel(p, { c, w: 0, s: 0 }), view: pieceView(p) }));
    }
    markTerms(el);
    const row = el.querySelector('.ph-mk-filter');
    if (row) {
      row.scrollLeft = stripLeft;
      strip(row, { reveal });
      reveal = false;
      row.addEventListener('scroll', () => { stripLeft = row.scrollLeft; }, { passive: true });
    }
    if (mode === 'sell' && x) {
      const input = el.querySelector('.ph-mk-price');
      const update = () => {
        draft = input.value;
        const at = input.selectionStart;
        render();
        const again = el.querySelector('.ph-mk-price');
        again?.focus();
        again?.setSelectionRange(at, at);
      };
      input?.addEventListener('input', (e) => { if (!e.isComposing) update(); });
      input?.addEventListener('compositionend', update);
    }
  };
  const done = (r, ok, fallback, it = null) => {
    if (r) return toast(err(r, fallback, it), 2400);
    sound?.chime?.([784, 988]);
    toast(ok, 1800);
  };

  /** Runs a confirmed buy or delist, one at a time: a press while one is pending does nothing. */
  async function confirm(what, id) {
    if (pending) return;
    pending = what + ':' + id;
    render();
    try {
      if (what === 'delist') return done(await market.delist(id), market.mine.find((r) => r.id === id)?.item.print ? 'Delisted' : market.mine.find((r) => r.id === id)?.item.piece ? 'Back in your Closet' : 'Back in your bag', 'Couldn\'t delist that. Try again');
      const x = buyRows().find((y) => y.key === id);
      if (!x) return done({ error: 'gone' });
      const no = 'Couldn\'t buy that. Try again';
      if (x.car) {
        const r = buyCar(x.car, paint, at());
        if (!r.ok) return done({ error: r.err }, no, x.item);
        const p = PARKADE[r.spot];
        if (p) mark(p.x, p.z, CAR_NAME[x.car] + ' keys');
        return done(null, 'Keys waiting at ' + (p?.name || 'the parkade'));
      }
      if (x.store) {
        const r = buyStoreDecor(x.store.id);
        return done(r.ok ? null : { error: r.err }, 'Delivered to your decor box', no, x.item);
      }
      const r = await market.buy(x.row);
      if (!r) open = null;
      done(r, x.item.decor || x.item.print ? 'Delivered to your decor box' : x.item.piece ? 'In your Closet' : 'In your backpack', no, x.item);
    } finally {
      pending = null;
      render();
    }
  }

  onEconomy(() => !el?.hidden && render());
  market?.listen(() => !el?.hidden && render());
  onBalance(() => !el?.hidden && render());
  return {
    id: 'market', name: 'Marketplace', icon: icon('store'),
    shortcutRoot: nav.shortcutRoot,
    onShortcut: nav.onShortcut,
    /** Fetches and decodes the furniture thumbnail sheets, behind the loader (main.js warming); the Decor app shares them. */
    warm: () => Promise.all([thumbs.decor.load('all'), thumbs.decorBig.load('all')]),
    back() {
      if (!open) return false;
      open = null;
      disarm();
      render();
      return true;
    },
    up: () => (open ? 'Marketplace' : null),
    render(root, host) {
      el = root;
      phone = host;
      nav.bind(el);
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (b?.disabled) return;
        if (b?.dataset.step) return nav.step(b);
        if (b?.dataset.mode) {
          mode = b.dataset.mode;
          open = null;
          filter = 'all';
          stripLeft = 0;
          if (mode === 'sell') {
            tips?.show('market', el.closest('.ph-device'));
            listPrints().then((list) => { posters = list || []; render(); });
          }
          disarm();
          return render();
        }
        if (b?.dataset.map) {
          const p = PARKADE[b.dataset.map];
          return p && showMap(p.x, p.z);
        }
        if (b?.dataset.paint) {
          paint = Number(b.dataset.paint);
          return render();
        }
        if (b?.dataset.filter) {
          filter = b.dataset.filter;
          reveal = true;
          return render();
        }
        if (b?.dataset.buy) return confirm('buy', b.dataset.buy);
        if (b?.dataset.delist) return confirm('delist', b.dataset.delist);
        if (b?.dataset.report) {
          const got = await reportDialog('print');
          return got && done(await market.report(b.dataset.report, got), 'Reported', 'Can\'t report that now');
        }
        if (b?.dataset.claim) return done(await market.claim(b.dataset.claim), market.mine.find((r) => r.id === b.dataset.claim)?.item.piece ? 'Back in your Closet' : 'Back in your bag', 'No room yet');
        if (b?.dataset.act === 'list') {
          const x = find(open);
          if (!x || busy) return;
          busy = true;
          render();
          const r = await market.list(x.what, cents());
          busy = false;
          if (!r) {
            open = null;
            mode = 'mine';
          }
          render();
          return done(r, x.item.print && market.mine.some((y) => y.item.print === x.item.print && y.state === 'pending') ? 'Sent for review' : 'Listed for ' + Math.round(LISTINGS.ttl / 864e5) + ' days', 'Can\'t list that now');
        }
        const row = e.target.closest('[data-open], [data-sell]');
        if (row && (!b || b.classList.contains('ph-mk-detail'))) {
          open = row.dataset.open || row.dataset.sell;
          if (row.dataset.sell) draft = (marketBand(find(open).item)[0] / 100).toFixed(2);
          paint = 0;
          disarm();
          render();
        }
      });
    },
    onOpen() {
      open = null;
      market?.refresh();
      disarm();
      render();
    },
    onLeave() {
      nav.clear();
      tips?.hide('market');
    },
  };
}
