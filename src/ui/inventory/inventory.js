// The inventory (I): one modal for everything you carry, opened the same way on foot, seated, in a vehicle or on a
// boat. The world blurs behind a satchel-ledger spread: tabs by category, search and sort, a virtualised grid of
// item cards with thumbnails from the shared thumbnailer, and a detail page with the item's value and actions.
// Bag items come from economy/inventory.js and clothing pieces from the closet (grouped by item and variant).
// On foot the held object also brings the bag prop to the hands and the camera frames the player (main.js).
import { items, onBag, take, sellPieces, room, lock, sellQuote, autoRules, setAutoRules } from '../../economy/inventory.js';
import { CONFIRM } from '../kit/confirm.js';
import { stow, unstow } from '../../economy/home.js';
import { UNIT, homeSite, unitTag } from '../../activities/residences/homedata.js';
import { account } from '../../net/account.js';
import { now } from '../../core/realtime.js';
import { category, nameOf, detailOf, gradeName, price, itemOf, piecePrice, pieceBound, fmtKg, CATEGORIES } from '../../economy/prices.js';
import { RARITIES, LOCK_CATS, rarityOf, pieceRarity } from '../../economy/locks.js';
import { buysItem } from '../../economy/actions.js';
import { TIER_COLORS, BY_ID as FISH } from '../../activities/fishing/fishloot.js';
import { grouped, wearPiece, takeOff, fitKey } from '../../economy/closet.js';
import { economy, onEconomy } from '../../net/ledger.js';
import { parcelGate } from '../../economy/parcelgate.js';
import { masteryRequest } from '../../activities/fishing/masteryclient.js';
import { masteryPage } from './mastery.js';
import { PIECE, BANDS, THEMES, pieceName } from '../../player/cosmeticdata.js';
import { SETS } from '../../player/statdata.js';
import { gearOf, statText } from '../../economy/gear.js';
import { money } from '../../economy/wallet.js';
import { InventoryKeys } from './keys.js';
import { store } from '../../core/store.js';
import { TOUCH } from '../../core/quality.js';
import { icon } from '../kit/icons.js';
import { strip } from '../kit/strip.js';
import { Thumbs } from '../../render/dressroom.js';
import { sheets, placeholder } from '../../render/thumbsheets.js';
import { CLOTHES, ITEMS, CLOTHES_BIG, ITEMS_BIG, clothesTile, itemTile } from './tiledata.js';
import { ITEM_VIEW, PHOTO_VIEW } from './itemmodel.js';

const TABS = [
  ['all', 'All'],
  ['fish', 'Fish', ['fish', 'shellfish', 'photos']],
  ['forage', 'Forage', ['fungi']],
  ['crops', 'Crops', ['produce', 'flowers', 'basket', 'seeds']],
  ['finds', 'Finds', ['junk', 'treasure', 'trophies', 'awards']],
  ['boxes', 'Boxes', ['boxes']],
  ['clothing', 'Clothing', ['clothing']],
  ['tools', 'Tools', ['tools', 'keys']],
  ['locker', 'Closet', ['locker']],
];
const TAB_OF = Object.fromEntries(TABS.flatMap(([id, , cats]) => (cats || []).map((c) => [c, id])));
const SORTS = [['value', 'Value'], ['rarity', 'Rarity'], ['new', 'Newest'], ['name', 'Name'], ['count', 'Count']];
const RANK = Object.fromEntries(RARITIES.map((r, i) => [r, i + 1]));
const RARITY_NAME = Object.fromEntries(RARITIES.map((r) => [r, r.charAt(0).toUpperCase() + r.slice(1)]));
const RARITY_COLOR = { ...Object.fromEntries(BANDS.map((b) => [b.id, b.color])), fabled: TIER_COLORS[5] };
const SLOT_NAME = { top: 'Top', bottom: 'Bottom', shoes: 'Shoes', head: 'Hat', eyes: 'Eyewear', bag: 'Bag', acc: 'Accessory', outfit: 'Outfit' };
const CAT_NAME = { fish: 'Fish', shellfish: 'Shellfish', junk: 'Junk', treasure: 'Treasure', produce: 'Produce', flowers: 'Flowers', basket: 'Farm basket', fungi: 'Mushroom', seeds: 'Seeds', boxes: 'Box', photos: 'Fish photo', trophies: 'Trophy', keys: 'Key', awards: 'Event award', clothing: 'Clothing', tools: 'Tool' };
const ARM_MS = 2500, ROW = 44;
const day = (ms) => (ms > 0 ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const NARROW = matchMedia('(max-width: 760px), (max-height: 480px)');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const THEME_NAME = Object.fromEntries(THEMES.map((t) => [t.id, t.name]));
const SET_TIER = (s) => (s.sig ? 'outfit' : s.four ? '4-piece' : '2-piece');

/**
 * A virtualised list or grid: only the rows in view (plus one either side) exist in the DOM, and their elements are
 * reused as it scrolls. size(width) returns { cols, cw, h } and draw(el, item, i) fills a reused element.
 */
class Virtual {
  constructor(scroller, { size, make, draw }) {
    Object.assign(this, { scroller, size, make, draw, list: [], pool: new Map(), spare: [], cols: 1, cw: 0, h: 40, w: 0 });
    this.spacer = document.createElement('div');
    this.spacer.className = 'inv-spacer';
    scroller.append(this.spacer);
    scroller.addEventListener('scroll', () => this.paint(), { passive: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.layout()).observe(scroller);
  }

  set(list) {
    this.list = list;
    this.layout(true);
  }

  layout(force) {
    const w = this.spacer.clientWidth;
    if (!w) return;
    const s = this.size(w);
    if (!force && w === this.w && s.cols === this.cols && s.h === this.h) return;
    Object.assign(this, { w, cols: s.cols, cw: s.cw, h: s.h });
    this.spacer.style.height = Math.ceil(this.list.length / this.cols) * this.h + 'px';
    this.paint(true);
  }

  paint(force) {
    if (!this.w) return;
    const top = this.scroller.scrollTop - this.spacer.offsetTop, H = this.scroller.clientHeight || 400;
    const r0 = Math.max(0, Math.floor(top / this.h) - 1), r1 = Math.ceil((top + H) / this.h) + 1;
    const lo = r0 * this.cols, hi = Math.min(this.list.length, r1 * this.cols);
    const gap = this.cols > 1 ? (this.w - this.cw * this.cols) / (this.cols - 1) : 0;
    for (const [i, el] of this.pool) {
      if (i >= lo && i < hi) continue;
      this.pool.delete(i);
      el.hidden = true;
      this.spare.push(el);
    }
    for (let i = lo; i < hi; i++) {
      let el = this.pool.get(i);
      const fresh = !el;
      if (fresh) {
        el = this.spare.pop() || this.spacer.appendChild(this.make());
        el.hidden = false;
        this.pool.set(i, el);
      }
      el.style.transform = 'translate(' + (i % this.cols) * (this.cw + gap) + 'px,' + Math.floor(i / this.cols) * this.h + 'px)';
      el.style.width = this.cw + 'px';
      el.style.height = this.h - (this.cols > 1 ? 8 : 0) + 'px';
      if (fresh || force) this.draw(el, this.list[i], i);
    }
  }

  /** Scrolls so item i is in view. */
  reveal(i) {
    const s = this.scroller, pad = this.spacer.offsetTop, y = Math.floor(i / this.cols) * this.h;
    if (y < s.scrollTop) s.scrollTop = y;
    else if (y + this.h + pad > s.scrollTop + s.clientHeight) s.scrollTop = y + this.h + pad - s.clientHeight;
  }
}

export class Inventory {
  constructor(ctx) {
    const send = ctx.mastery ?? masteryRequest;
    if (send) this.mastery = async (...args) => {
      const r = await send(...args);
      this.pointStack = r.mastery?.stack;
      if (this.open) this.gearStrip();
      return r;
    };
    this.ctx = ctx;
    this.open = false;
    this.pref = { tab: 'all', sort: 'value', ...store.get('inv', {}) };
    this.query = '';
    this.groups = [];
    this.shown = [];
    this.sel = null;
    this.armed = null;
    this.only = { r: new Set(), lk: '', here: false };
    this.panel = '';
    this.picking = false;
    this.chosen = new Set();
    this.confirm = null;
    this.thumbs = new Thumbs({ size: 128, cap: 600 });
    this.big = new Thumbs({ size: 288, cap: 40 });
    this.tiles = { clothes: sheets(CLOTHES.index, 4), items: sheets(ITEMS.index, 4), clothesBig: sheets(CLOTHES_BIG.index), itemsBig: sheets(ITEMS_BIG.index) };
    this.build();
    if (!TOUCH) this.keys = new InventoryKeys(this);
    const refresh = () => { if (this.open) this.fill(); };
    onBag(refresh);
    parcelGate.on(refresh);
    let closet = economy().closet;
    let home = economy().home;
    onEconomy((s) => {
      if (s.closet === closet && s.home === home) return;
      closet = s.closet;
      home = s.home;
      refresh();
    });
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'inventory';
    root.className = 'ui-print';
    root.hidden = true;
    root.innerHTML = '<div class="inv-veil"></div><section class="inv-book" role="dialog" aria-label="Inventory">'
      + '<div class="inv-page inv-left"><header class="inv-head"><h1>Inventory</h1><span class="inv-sum"></span><button type="button" class="inv-ib inv-autob" data-panel="auto" aria-label="Auto-lock" title="Auto-lock">' + icon('lock', 'sm') + '</button><button type="button" class="inv-x" aria-label="Close">' + icon('x', 'lg') + '</button></header>'
      + '<nav class="ui-strip inv-tabs">' + TABS.map(([id, label]) => '<button type="button" data-tab="' + id + '">' + label + '<i></i>' + (id === 'tools' ? '<s class="hud-dot" hidden></s>' : '') + '</button>').join('') + '</nav>'
      + '<div class="inv-tools"><input type="search" class="inv-q" placeholder="Search" aria-label="Search" enterkeyhint="search">'
      + '<button type="button" class="inv-ib inv-fb" data-panel="filter" aria-label="Filter" title="Filter">' + icon('sliders-horizontal', 'sm') + '<i></i></button>'
      + '<select class="inv-sort" aria-label="Sort">' + SORTS.map(([id, l]) => '<option value="' + id + '">' + l + '</option>').join('') + '</select>'
      + '<button type="button" class="inv-ib inv-pickb" aria-label="Select" title="Select">' + icon('check', 'sm') + '</button></div>'
      + '<div class="inv-panel" hidden></div><div class="inv-gear" hidden></div><div class="inv-grid"></div><p class="inv-empty" hidden></p><div class="inv-bar" hidden></div></div>'
      + '<div class="inv-page inv-right"><button type="button" class="inv-back">' + icon('chevron-left', 'sm') + 'Back</button><div class="inv-detail"></div></div></section>';
    document.body.append(root);
    const $ = (s) => root.querySelector(s);
    Object.assign(this, { book: $('.inv-book'), sum: $('.inv-sum'), tabs: $('.inv-tabs'), q: $('.inv-q'), sortEl: $('.inv-sort'), empty: $('.inv-empty'), detail: $('.inv-detail'), gear: $('.inv-gear'), panelEl: $('.inv-panel'), bar: $('.inv-bar'), fb: $('.inv-fb'), pickb: $('.inv-pickb'), autob: $('.inv-autob') });
    strip(this.tabs);
    for (const b of [this.fb, this.autob]) b.addEventListener('click', () => this.togglePanel(b.dataset.panel));
    this.pickb.addEventListener('click', () => this.setPicking(!this.picking));
    this.panelEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-chip]');
      if (b) this.chip(b.dataset.chip);
    });
    this.bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bar]');
      if (b && !b.disabled) this.barAct(b.dataset.bar);
    });
    $('.inv-x').addEventListener('click', () => this.ctx.close());
    $('.inv-back').addEventListener('click', () => this.exitMastery() || this.unpick());
    this.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) this.setTab(b.dataset.tab);
    });
    this.q.addEventListener('input', () => { this.query = this.q.value.trim().toLowerCase(); this.filter(); });
    this.q.addEventListener('keydown', (e) => {
      if (e.isComposing || e.repeat || (e.key !== 'Enter' && e.key !== 'ArrowDown')) return;
      this.q.blur();
      if (this.shown[0]) this.pick(this.shown[0], this.picking);
    });
    this.sortEl.addEventListener('change', () => { this.pref.sort = this.sortEl.value; this.savePref(); this.filter(); });
    this.grid = new Virtual($('.inv-grid'), {
      size: (w) => {
        const min = w < 420 ? 96 : 100, cols = Math.max(2, Math.floor((w + 8) / (min + 8))), cw = (w - 8 * (cols - 1)) / cols;
        return { cols, cw, h: Math.round(cw * 0.72 + 54) };
      },
      make: () => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'inv-card';
        el.innerHTML = '<span class="inv-thumb"><canvas width="128" height="128"></canvas></span><b></b><span class="inv-n"></span><span class="inv-tick">' + icon('check', 'sm') + '</span><small></small><s class="hud-dot" hidden></s>';
        return el;
      },
      draw: (el, g) => {
        el.dataset.key = g.key;
        el.classList.toggle('on', !this.picking && g === this.sel);
        el.classList.toggle('chosen', this.picking && this.chosen.has(g.key));
        this.keys?.card(el, g);
        el.classList.toggle('shiny', !!g.shiny);
        el.classList.toggle('worn', !!g.worn);
        el.classList.toggle('locked', g.locked > 0);
        el.style.setProperty('--band', g.band || 'transparent');
        el.querySelector('.hud-dot').hidden = !(g.key === 'tool:parcels' && this.ctx.parcelNew?.());
        el.querySelector('b').innerHTML = esc(g.name) + (g.shiny ? ' ' + icon('sparkles', 'sm') : '');
        el.querySelector('.inv-n').innerHTML = g.n > 1 ? icon('x', 'sm') + g.n : '';
        el.querySelector('small').innerHTML = (g.locked ? icon(g.locked === g.n ? 'lock' : 'lock-open', 'sm') : '') + (g.each ? money(g.each) : '');
        this.thumb(this.thumbs, el.querySelector('canvas'), g);
      },
    });
    $('.inv-grid').addEventListener('click', (e) => {
      const c = e.target.closest('.inv-card');
      const g = c && this.groups.find((x) => x.key === c.dataset.key);
      if (!g) return;
      if (this.picking) {
        if (this.keys && this.sel !== g) this.pick(g, true);
        this.choose(g);
      } else this.pick(g);
    });
    this.detail.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      if (b.dataset.u) this.copyId = b.dataset.u;
      if (this.keys?.stale(b)) return this.render();
      this.act(b.dataset.act, b.dataset.u);
    });
  }

  /** Phone-sized: the detail page slides over the grid instead of sitting beside it. */
  get narrow() {
    return NARROW.matches;
  }

  /**
   * A card's or the detail page's picture. A baked kind paints from its tile sheet (the detail page from the 288 px
   * sheet, showing the card's cell until that loads), or a placeholder when no sheet has it. Photos, baskets and tools
   * show what's on them, so the dressing room draws those once and caches them.
   */
  thumb(thumbs, cv, g) {
    const glyph = cv.parentElement.querySelector('.inv-glyph');
    if (g.glyph) {
      cv.hidden = true;
      if (glyph) glyph.innerHTML = icon(g.glyph);
      else cv.insertAdjacentHTML('afterend', '<span class="inv-glyph">' + icon(g.glyph) + '</span>');
      return;
    }
    glyph?.remove();
    cv.hidden = !g.shot;
    if (!g.shot || cv.dataset.thumb === g.key) return;
    if (!g.tile) return thumbs.want(cv, g.key, g.shot);
    const [set, sheet, key] = g.tile, small = this.tiles[set], large = thumbs === this.big ? this.tiles[set + 'Big'] : null, mark = g.key;
    cv.dataset.thumb = mark;
    const step = () => {
      if (cv.dataset.thumb !== mark || large?.paint(cv, sheet, key) || small.paint(cv, sheet, key)) return;
      if (small.settled(sheet) && (!large || large.settled(sheet))) placeholder(cv, set + '/' + sheet + ':' + key);
      else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    };
    step();
    small.load(sheet).then(step);
    large?.load(sheet).then(step);
  }

  show(on, flat) {
    this.open = on;
    this.root.classList.toggle('flat', !!flat || TOUCH);
    this.armed = null;
    this.confirm = null;
    if (!on) {
      this.keys?.disarm();
      this.exitMastery();
      this.q.blur();
      this.setPicking(false, true);
      this.only.here = false;
      return;
    }
    this.sortEl.value = this.pref.sort;
    this.keys?.open();
    this.mastery?.('read');
    this.root.classList.remove('picked');
    if (this.narrow) this.sel = null;
    this.fill();
    requestAnimationFrame(() => {
      this.grid.layout(true);
      if (this.open && this.groups.some((g) => g.locked)) this.ctx.tips?.show('locks', this.book);
    });
  }

  savePref() {
    store.set('inv', { tab: this.pref.tab, sort: this.pref.sort });
  }

  setTab(id) {
    if (!TABS.some((t) => t[0] === id)) return;
    this.pref.tab = id;
    this.savePref();
    this.grid.scroller.scrollTop = 0;
    this.filter();
  }

  /** Every stack you carry: bag items by kind (and shine), pieces by item and variant, and the tools; at your home's locker, its stacks too. */
  collect() {
    const out = new Map(), locker = this.ctx.locker?.();
    for (const [e, lk] of [...items().map((e) => [e, false]), ...(locker?.items || []).map((e) => [e, true])]) {
      if (!itemOf(e)) continue;
      const award = e.k === 'award';
      const key = (lk ? 'lk:' : '') + e.k + ':' + e.id + (e.shiny ? '*' : '') + (e.q ? '~' + e.q : '') + (award ? ':' + e.ev + ':' + (e.sp || '') : '');
      let g = out.get(key);
      if (!g) {
        const cat = category(e);
        const rar = rarityOf(e);
        out.set(key, g = { key, kind: lk ? 'locker' : e.k === 'box' ? 'box' : e.k === 'key' ? 'key' : award ? 'award' : 'bag', cat, rar, band: RARITY_COLOR[rar], tab: lk ? 'locker' : TAB_OF[cat], name: nameOf(e) + (gradeName(e) ? ' · ' + gradeName(e) : '') + (award && FISH[e.sp] ? ' · ' + FISH[e.sp].name : ''), shiny: !!e.shiny, list: [], at: 0, shot: award ? null : this.shotFor(e), glyph: award ? (e.id === 'trophy' ? 'trophy' : 'star') : null, tile: award ? null : this.tileOf('items', itemTile(e)) });
      }
      g.list.push(e);
      g.at = Math.max(g.at, e.at || 0);
    }
    for (const g of out.values()) {
      g.list.sort((a, b) => price(b) - price(a));
      g.n = g.list.length;
      g.each = price(g.list[0]);
      g.total = g.list.reduce((s, e) => s + price(e), 0);
      g.locked = g.list.filter((e) => e.lk).length;
    }
    const fit = this.ctx.fit?.() || {};
    for (const [k, copies] of grouped(economy().closet?.pieces || [])) {
      const p = PIECE[copies[0].id], best = copies.find((x) => this.worn(fit, x)) || copies[0];
      out.set('pc:' + k, {
        key: 'pc:' + k, kind: 'piece', cat: 'clothing', tab: 'clothing', name: pieceName(p, best.c), p, list: copies, n: copies.length, rar: pieceRarity(p), band: BANDS[p.band].color,
        each: pieceBound(p) ? 0 : piecePrice(p, best.c), total: pieceBound(p) ? 0 : copies.reduce((s, x) => s + piecePrice(p, x.c), 0), at: Math.max(...copies.map((x) => x.at || 0)),
        worn: copies.some((x) => this.worn(fit, x)), locked: copies.filter((x) => x.lk).length, shot: () => this.ctx.pieceShot?.(p.id, best.c ?? null, 0, best.s),
        tile: this.tileOf('clothes', clothesTile(p.id, best.c)),
      });
    }
    for (const t of this.ctx.tools?.() || []) out.set('tool:' + t.id, { key: 'tool:' + t.id, kind: 'tool', cat: 'tools', tab: 'tools', name: t.name, shot: t.shot, tool: t, n: 1, each: 0, total: 0, at: 0, list: [] });
    return [...out.values()];
  }

  /** Draws the tools tab's pictures into the card cache now, behind the loader, so the tab opens drawn. */
  primeTools() {
    for (const t of this.ctx.tools?.() || []) this.thumbs.prime('tool:' + t.id, t.shot);
  }

  /** For warmRoom: the shots still drawn live (the tools tab, worn pieces without a baked tile). */
  warmShots() {
    const worn = Object.values(this.ctx.fit?.() || {}).filter((f) => Array.isArray(f) && !clothesTile(f[0], f[1] ?? null, f[2])).map((f) => () => this.ctx.pieceShot?.(f[0], f[1] ?? null, f[2], f[3]));
    return [...(this.ctx.tools?.() || []).map((t) => t.shot), ...worn];
  }

  shotFor(e) {
    return () => {
      const object = this.ctx.model?.(e);
      return object && { object, view: e.k === 'photo' ? PHOTO_VIEW : ITEM_VIEW };
    };
  }

  /** A group's baked tile: [set, sheet, key], or null. */
  tileOf(set, t) {
    return t ? [set, ...t] : null;
  }

  worn(fit, x) {
    return Object.values(fit).some((f) => Array.isArray(f) && f[4] === x.u);
  }

  /** Shows the Parcels nudge's dot on the Tools tab and the Parcels tile (ui/parcels/unseen.js). */
  dots() {
    const on = !!this.ctx.parcelNew?.();
    this.root.querySelector('.inv-tabs [data-tab="tools"] .hud-dot').hidden = !on;
    for (const el of this.root.querySelectorAll('.inv-card[data-key="tool:parcels"] .hud-dot')) el.hidden = !on;
  }

  fill() {
    this.groups = this.collect();
    const things = this.groups.filter((g) => g.kind !== 'tool' && g.kind !== 'locker');
    const worth = things.reduce((s, g) => s + g.total, 0);
    const locker = this.ctx.locker?.();
    this.dots();
    this.sum.textContent = items().length + '/' + room() + (worth ? ' · ' + money(worth) : '') + (locker ? ' · Closet ' + locker.items.length + '/' + locker.cap : '');
    for (const b of this.tabs.children) {
      const id = b.dataset.tab, c = id === 'all' ? things.length : this.groups.filter((g) => g.tab === id).length;
      b.querySelector('i').textContent = c && id !== 'tools' ? c : '';
      b.disabled = id !== 'all' && !c;
      if (id === 'locker') b.hidden = !this.ctx.locker?.();
    }
    if (this.pref.tab !== 'all' && !this.groups.some((g) => g.tab === this.pref.tab)) this.pref.tab = 'all';
    if (this.sel) this.sel = this.groups.find((g) => g.key === this.sel.key) || null;
    this.filter();
  }

  filter() {
    this.armed = this.confirm = null;
    const { tab, sort } = this.pref, q = this.query, only = this.only, shop = this.shop();
    for (const b of this.tabs.children) b.classList.toggle('on', b.dataset.tab === tab);
    const by = {
      value: (a, b) => b.each - a.each,
      rarity: (a, b) => (RANK[b.rar] || 0) - (RANK[a.rar] || 0) || b.each - a.each,
      name: (a, b) => a.name.localeCompare(b.name),
      new: (a, b) => b.at - a.at,
      count: (a, b) => b.n - a.n,
    }[sort] || (() => 0);
    this.shown = this.groups
      .filter((g) => (tab === 'all' ? g.kind !== 'tool' && g.kind !== 'locker' : g.tab === tab) && (!q || g.name.toLowerCase().includes(q) || CAT_NAME[g.cat]?.toLowerCase().includes(q))
        && (!only.r.size || only.r.has(g.rar)) && (!only.lk || (only.lk === 'on' ? g.locked > 0 : g.locked < g.n)) && (!only.here || !shop || this.buys(shop, g)))
      .sort((a, b) => by(a, b) || a.name.localeCompare(b.name));
    this.empty.hidden = !!this.shown.length;
    this.empty.textContent = q || only.r.size || only.lk || only.here ? 'Nothing matches.' : 'Nothing here yet.';
    this.fb.querySelector('i').textContent = only.r.size + (only.lk ? 1 : 0) + (only.here ? 1 : 0) || '';
    for (const k of this.chosen) if (!this.shown.some((g) => g.key === k)) this.chosen.delete(k);
    if (this.sel && !this.shown.includes(this.sel) && (!this.narrow || this.keys)) this.sel = null;
    if (!this.sel && (!this.narrow || this.keys)) this.sel = this.shown[0] || null;
    this.grid.set(this.shown);
    this.render();
    this.drawPanel();
    this.drawBar();
  }

  /** Opens on what the shopkeeper you're at buys: the shop's chalkboard. */
  sellHere() {
    this.pref.tab = 'all';
    this.only = { r: new Set(), lk: '', here: true };
    this.panel = '';
    this.setPicking(false, true);
    this.grid.scroller.scrollTop = 0;
    this.filter();
  }

  /** The shopkeeper you're at, who the bar sells to, or null. */
  shop() {
    return this.ctx.market?.()?.shop ?? null;
  }

  /** Whether a shop buys a stack: bag items by category (researchers only rare photos), clothing at any shopkeeper. */
  buys(shop, g) {
    if (g.kind === 'piece') return !shop.research;
    return g.kind === 'bag' && buysItem(shop, g.list[0]);
  }

  /** What selling the stacks would hand over: unlocked bag items the shop buys and unlocked pieces you aren't wearing. */
  saleOf(groups) {
    const shop = this.shop(), fit = this.ctx.fit?.() || {}, us = [], ps = [];
    if (!shop) return null;
    for (const g of groups) {
      if (!this.buys(shop, g)) continue;
      for (const x of g.list) if (!x.lk && !(g.kind === 'piece' && this.worn(fit, x))) (g.kind === 'piece' ? ps : us).push(x);
    }
    const q = us.length ? sellQuote(shop.id, us.map((e) => e.u)) : { ok: true, c: 0 };
    if (!q.ok) return null;
    const c = q.c + ps.reduce((sum, x) => sum + piecePrice(PIECE[x.id], x.c), 0);
    return { shop, us: us.map((e) => e.u), ps: ps.map((x) => x.u), n: us.length + ps.length, c };
  }

  togglePanel(id) {
    this.cancelDrop();
    this.confirm = null;
    this.keys?.disarm();
    this.panel = this.panel === id ? '' : id;
    this.drawPanel();
    this.drawBar();
  }

  /** The filter chips (rarity, lock, what the shop here buys) or the auto-lock rules, under the search row. */
  drawPanel() {
    const id = this.panel, chip = (key, label, on) => '<button type="button" data-chip="' + key + '" class="inv-chip' + (on ? ' on' : '') + '" aria-pressed="' + !!on + '">' + label + '</button>';
    this.fb.classList.toggle('on', id === 'filter');
    this.autob.classList.toggle('on', id === 'auto');
    this.panelEl.hidden = !id;
    if (id === 'filter') {
      const have = new Set(this.groups.map((g) => g.rar));
      this.panelEl.innerHTML = '<div>' + RARITIES.filter((r) => have.has(r) || this.only.r.has(r)).map((r) => chip('r:' + r, '<i style="--band:' + RARITY_COLOR[r] + '"></i>' + RARITY_NAME[r], this.only.r.has(r))).join('') + '</div>'
        + '<div>' + chip('lk:on', icon('lock', 'sm') + 'Locked', this.only.lk === 'on') + chip('lk:off', icon('lock-open', 'sm') + 'Unlocked', this.only.lk === 'off')
        + (this.shop() ? chip('here', icon('store', 'sm') + 'Sells here', this.only.here) : '') + '</div>';
    } else if (id === 'auto') {
      const rules = new Set(autoRules());
      this.panelEl.innerHTML = '<b>Auto-lock</b><div>' + RARITIES.map((r) => chip('a:r:' + r, '<i style="--band:' + RARITY_COLOR[r] + '"></i>' + RARITY_NAME[r], rules.has('r:' + r))).join('') + chip('a:shiny', icon('sparkles', 'sm') + 'Shiny', rules.has('shiny')) + '</div>'
        + '<div>' + LOCK_CATS.map((c) => chip('a:c:' + c, esc(CATEGORIES[c] || 'Clothing'), rules.has('c:' + c))).join('') + '</div>';
    } else this.panelEl.innerHTML = '';
  }

  chip(key) {
    if (key.startsWith('a:')) {
      const rule = key.slice(2), rules = autoRules();
      const r = setAutoRules(rules.includes(rule) ? rules.filter((x) => x !== rule) : [...rules, rule]);
      if (r.ok && r.n) this.ctx.toast?.('Locked ' + r.n, 1600);
      this.ctx.sound?.tick?.();
      return this.fill();
    }
    const o = this.only;
    if (key.startsWith('r:')) {
      const r = key.slice(2);
      if (o.r.has(r)) o.r.delete(r);
      else o.r.add(r);
    } else if (key.startsWith('lk:')) o.lk = o.lk === key.slice(3) ? '' : key.slice(3);
    else if (key === 'here') o.here = !o.here;
    this.grid.scroller.scrollTop = 0;
    this.filter();
  }

  setPicking(on, quiet) {
    this.keys?.disarm();
    this.cancelDrop();
    this.picking = on;
    this.chosen.clear();
    this.confirm = null;
    this.root.classList.toggle('picking', on);
    this.pickb.classList.toggle('on', on);
    if (quiet) return;
    if (on) this.unpick();
    if (this.keys && !this.sel) this.sel = this.shown[0] || null;
    this.grid.paint(true);
    this.drawBar();
  }

  choose(g) {
    if (this.chosen.has(g.key)) this.chosen.delete(g.key);
    else this.chosen.add(g.key);
    this.confirm = null;
    this.ctx.sound?.tick?.();
    this.grid.paint(true);
    this.drawBar();
  }

  /** The bar under the grid: what you picked and what to do with it, or, at a shop, selling everything shown. */
  drawBar() {
    const btn = (id, label, cls = '', off = false) => '<button type="button" data-bar="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + (off ? ' disabled' : '') + '>' + label + '</button>';
    const c = this.confirm;
    let html = '';
    if (c) {
      html = '<span class="inv-bar-t">Sell ' + c.n + (c.n === 1 ? ' item' : ' items') + ' for <b>' + money(c.c) + '</b>?</span>' + btn('cancel', 'Cancel', 'ghost') + btn('sell', 'Sell', 'main');
    } else if (this.picking) {
      const groups = this.shown.filter((g) => this.chosen.has(g.key)), n = groups.reduce((s, g) => s + g.n, 0);
      const lockable = groups.filter((g) => g.kind === 'bag' || g.kind === 'piece'), sale = groups.length ? this.saleOf(groups) : null;
      html = '<span class="inv-bar-t">' + (n ? n + ' picked' : 'Pick items') + '</span>'
        + btn('all', this.chosen.size === this.shown.length && this.shown.length ? 'None' : 'All', 'ghost')
        + btn('lock', icon('lock', 'sm') + '<span>Lock</span>', 'ghost', !lockable.some((g) => g.locked < g.n))
        + btn('unlock', icon('lock-open', 'sm') + '<span>Unlock</span>', 'ghost', !lockable.some((g) => g.locked))
        + (sale ? btn('sellpick', 'Sell' + (sale.n ? ' ' + sale.n + ' · ' + money(sale.c) : ''), 'main', !sale.n) : '');
      this.bar.classList.toggle('sale', !!sale);
    } else {
      const shop = this.shop(), sale = shop && this.saleOf(this.shown);
      if (sale?.n) html = '<span class="inv-bar-t">' + esc(shop.short ?? shop.name.split(' ')[0]) + ' buys ' + sale.n + (sale.n === 1 ? ' item' : ' items') + '</span>' + btn('sellall', 'Sell all · ' + money(sale.c), 'main');
    }
    if (!this.picking || c) this.bar.classList.remove('sale');
    this.bar.hidden = !html;
    this.bar.innerHTML = html;
    this.keys?.refresh();
  }

  barAct(id) {
    this.cancelDrop();
    if (id === 'cancel') {
      this.confirm = null;
      return this.drawBar();
    }
    if (id === 'all') {
      if (this.chosen.size === this.shown.length) this.chosen.clear();
      else for (const g of this.shown) this.chosen.add(g.key);
      this.grid.paint(true);
      return this.drawBar();
    }
    const groups = this.picking ? this.shown.filter((g) => this.chosen.has(g.key)) : this.shown;
    if (id === 'lock' || id === 'unlock') {
      const on = id === 'lock', us = [], ps = [];
      for (const g of groups) if (g.kind === 'bag' || g.kind === 'piece') for (const x of g.list) if (!!x.lk !== on) (g.kind === 'piece' ? ps : us).push(x.u);
      if (us.length || ps.length) lock(us, ps, on);
      this.ctx.sound?.tick?.();
      return this.fill();
    }
    if (id === 'sellall' || id === 'sellpick') {
      const sale = this.saleOf(groups);
      if (!sale?.n) return;
      this.confirm = sale;
      this.grid.paint(true);
      return this.drawBar();
    }
    if (id === 'sell') return this.sellNow();
  }

  /** Sells what the confirm showed in one batch at the shop (shops.js sellBatch, as a hold of E at its tray does). */
  sellNow() {
    const c = this.confirm;
    this.confirm = null;
    const live = this.saleOf(this.picking ? this.shown.filter((g) => this.chosen.has(g.key)) : this.shown);
    if (!c || !live || c.shop !== live.shop || c.c !== live.c || JSON.stringify([c.us, c.ps]) !== JSON.stringify([live.us, live.ps])) return this.drawBar();
    this.ctx.sellBatch?.(c);
    if (this.picking) this.setPicking(false);
    this.fill();
  }

  pick(g, cursor = false) {
    const confirm = this.confirm;
    this.sel = g;
    this.armed = this.confirm = null;
    this.root.classList.toggle('picked', !!g && !cursor);
    this.grid.paint(true);
    if (g) {
      const i = this.shown.indexOf(g);
      if (i >= 0) {
        this.grid.reveal(i);
        this.grid.paint();
      }
      this.ctx.sound?.tick?.();
    }
    this.render();
    if (confirm) this.drawBar();
  }

  unpick() {
    this.root.classList.remove('picked');
    if (this.narrow && !this.keys) this.sel = null;
    this.grid.paint(true);
    this.keys?.refresh();
  }

  /** The worn fit's stats and active set bonuses, above the Clothing tab's grid. */
  gearStrip() {
    if (this.pref.tab === 'tools' && this.pointStack?.count) {
      this.gear.hidden = false;
      this.gear.innerHTML = `<b>${icon('lock', 'sm')} Account points × ${this.pointStack.count}</b><span>Bound</span>`;
      return;
    }
    const gear = gearOf(this.ctx.fit?.() || {}), lines = Object.entries(gear.stats).map(([k, v]) => statText(k, v));
    this.gear.hidden = this.pref.tab !== 'clothing' || !lines.length;
    if (this.gear.hidden) return;
    this.gear.innerHTML = gear.sets.filter((s) => s.two).map((s) => '<b>' + esc(THEME_NAME[s.theme] + ' ' + SET_TIER(s)) + '</b>').join('')
      + (gear.off ? '<b class="off">Outfit off</b>' : '') + '<span>' + lines.map(esc).join(' · ') + '</span>';
  }

  render() {
    const g = this.sel;
    if (this.masteryScroll != null && g?.key === 'tool:rod-predator') return;
    this.keys?.disarm();
    this.copyGrid = null;
    this.exitMastery(false);
    this.gearStrip();
    if (!g) {
      this.detail.innerHTML = '';
      return;
    }
    const head = '<figure class="inv-hero"><canvas width="288" height="288"></canvas></figure>'
      + '<h2' + (g.band ? ' style="--band:' + g.band + '"' : '') + '>' + esc(g.name) + (g.shiny ? ' ' + icon('sparkles', 'sm') : '') + '</h2>';
    const body = g.kind === 'piece' ? this.pieceBody(g) : g.kind === 'tool' ? this.toolBody(g) : g.kind === 'key' ? this.keyBody(g) : g.kind === 'award' ? this.awardBody(g) : this.bagBody(g);
    this.detail.innerHTML = head + body;
    this.thumb(this.big, this.detail.querySelector('canvas'), g);
    const list = this.detail.querySelector('.inv-copies');
    if (list) this.copies(list, g);
    this.keys?.refresh();
    if (g.kind === 'piece') requestAnimationFrame(() => { if (this.open && this.sel?.kind === 'piece') this.ctx.tips?.show('gear', this.book); });
  }

  facts(g, label) {
    return '<dl class="inv-facts"><div><dt>Have</dt><dd>' + g.n + '</dd></div>' + (label ? '<div><dt>' + label + '</dt><dd>' + money(g.each) + '</dd></div>' : '')
      + (label && g.n > 1 ? '<div><dt>All</dt><dd>' + money(g.total) + '</dd></div>' : '') + '</dl>';
  }

  bagBody(g) {
    const e = g.list[0], it = itemOf(e), detail = detailOf(e);
    const sub = CAT_NAME[g.cat] + (detail && (g.n === 1 || g.kind === 'box') ? ' · ' + esc(detail) : '');
    const acts = [], locker = this.ctx.locker?.();
    if (g.kind === 'locker') {
      acts.push('<button type="button" class="main" data-act="unstow">Take</button>' + (g.n > 1 ? '<button type="button" data-act="unstowall">Take all</button>' : ''));
      return '<p class="inv-sub">' + sub + '</p>' + this.facts(g, g.n > 1 ? 'Best' : 'Value') + '<div class="inv-acts">' + acts.join('') + '</div>';
    }
    if (locker) acts.push('<button type="button" data-act="stow">Stow</button>' + (g.n > 1 ? '<button type="button" data-act="stowall">Stow all</button>' : ''));
    const free = g.list.filter((e) => !e.lk);
    if (g.kind === 'box') {
      if (!parcelGate.open) parcelGate.check();
      const why = this.ctx.canOpen?.();
      acts.push(parcelGate.open ? '<button type="button" class="main" data-act="open"' + (why ? ' disabled title="' + esc(why) + '"' : '') + '>Open</button>'
        : '<button type="button" class="main" data-act="open" disabled>' + icon('lock', 'sm') + 'Level ' + parcelGate.level + '</button>');
    } else {
      const why = this.ctx.canHold?.();
      acts.push('<button type="button" class="main" data-act="hold"' + (why ? ' disabled title="' + esc(why) + '"' : '') + '>Hold</button>');
      const q = this.ctx.quote?.(g.list);
      if (q?.who) acts.push('<span class="inv-no">' + esc(q.who) + ' doesn\'t buy this</span>');
      else if (q?.locked) acts.push('<span class="inv-no">Locked</span>');
      else if (q) acts.push('<button type="button" data-act="sell">Sell · ' + money(q.one) + '</button>' + (q.all ? '<button type="button" data-act="sellall">All · ' + money(q.all) + '</button>' : ''));
    }
    if (g.kind !== 'box') acts.push(this.lockButton(g));
    const dropping = this.armed === 'drop';
    acts.push('<button type="button" class="ghost' + (dropping ? ' armed' : '') + '" data-act="drop"' + (dropping ? ' aria-description="Drop one: ' + esc(g.name) + '"' : '') + (free.length ? '' : ' disabled') + '>' + (dropping ? CONFIRM : 'Drop') + '</button>');
    const msgs = it?.msgs ? '<div class="inv-msgs">' + g.list.slice(0, 6).map((x) => '<q>' + esc(it.msgs[x.m] ?? it.msgs[0]) + '</q>').join('') + '</div>' : '';
    const sizes = g.n > 1 && detail && g.kind !== 'box' ? '<ul class="inv-sizes">' + g.list.slice(0, 60).map((x) => '<li><span>' + esc(detailOf(x)) + '</span><span>' + money(price(x)) + '</span></li>').join('') + '</ul>' : '';
    return '<p class="inv-sub">' + sub + '</p>' + this.facts(g, g.n > 1 ? 'Best' : 'Value') + '<div class="inv-acts">' + acts.join('') + '</div>' + msgs + sizes;
  }

  /** Lock or Unlock for every copy in a stack: Lock while any copy is unlocked. */
  lockButton(g) {
    const all = g.locked === g.n;
    return '<button type="button" class="ghost" data-act="' + (all ? 'unlock' : 'lock') + '">' + icon(all ? 'lock-open' : 'lock', 'sm') + (all ? 'Unlock' : 'Lock') + '</button>';
  }

  pieceBody(g) {
    const p = g.p, m = this.ctx.market?.(), spare = this.spares(g);
    const spares = '<div class="inv-acts">' + (m && spare.length ? '<button type="button" data-act="spares">Sell spares · ' + money(spare.reduce((s, x) => s + piecePrice(p, x.c), 0)) + '</button>' : '') + this.lockButton(g) + '</div>';
    return '<p class="inv-sub"><span style="color:' + BANDS[p.band].color + '">' + BANDS[p.band].name + '</span> · ' + (SLOT_NAME[p.slot] || p.slot) + (pieceBound(p) ? ' · Quest reward · Can\'t be sold' : '') + '</p>'
      + this.statsOf(g) + this.facts(g, pieceBound(p) ? null : 'Value') + spares + '<div class="inv-copies"></div>';
  }

  /** What the piece's set or outfit adds, lit when it is active. */
  statsOf(g) {
    const p = g.p, fit = this.ctx.fit?.() || {};
    const gear = gearOf(fit), mine = gear.sets.find((s) => s.theme === p.box), S = SETS[p.box];
    if (!S) return '';
    const on = (yes, text) => '<span' + (yes ? ' class="on"' : '') + '>' + esc(text) + '</span>';
    let set = '';
    if (p.slot === 'outfit') set = '<b>Outfit</b>' + on(mine?.sig, S.sig.text) + (g.worn && gear.off ? '<span class="off">Off with other pieces</span>' : '');
    else if (p.band >= 1) set = '<b>' + esc(THEME_NAME[p.box]) + ' set</b>' + on(mine?.two, '2: ' + statText(...S.two)) + (p.band >= 2 ? on(mine?.four, '4: ' + S.four.text) : '');
    return set ? '<p class="inv-set">' + set + '</p>' : '';
  }

  /** A residence key: its residence, unit and lease dates, as labels only. */
  keyBody(g) {
    const e = g.list[0];
    const h = economy().home, site = h.unit === e.id ? homeSite(h) : null, u = UNIT[e.id], over = !e.own && e.until <= now(), row = (k, v, cls = '') => '<div><dt>' + k + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(v) + '</dd></div>';
    return '<p class="inv-sub">' + CAT_NAME.keys + (over ? ' · Expired' : '') + '</p><dl class="inv-facts inv-key">' + row('Residence', site?.building || '') + row('Unit', u?.name || '') + (site ? row('Room', unitTag(account.id || 'guest', site.b)) : '')
      + row('Start', day(e.since)) + row('End', e.own ? 'Owned' : day(e.until), over ? 'inv-over' : '') + '</dl>' + this.recallActs(e, over);
  }

  /** The live home key's Go home (residences/recall.js), greyed with why when it can't go now. */
  recallActs(e, over) {
    const r = !over && this.ctx.recall?.();
    if (!r) return '';
    const why = r.why();
    if (why === 'No live key') return '';
    return '<div class="inv-acts"><button type="button" class="main" data-act="recall"' + (why ? ' disabled' : '') + '>Go home</button>' + (why ? '<span class="inv-no">' + esc(why) + '</span>' : '') + '</div>';
  }

  /** An event award (a trophy or badge, bound): its event, species, weight and date, as labels only. */
  awardBody(g) {
    const e = g.list[0], row = (k, v) => (v ? '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>' : '');
    return '<p class="inv-sub">' + CAT_NAME.awards + '</p><dl class="inv-facts inv-key">' + row('Event', e.t) + row('Species', FISH[e.sp]?.name) + row('Weight', e.kg ? fmtKg(e.kg) : '')
      + row('Date', e.d ? day(e.d) : '') + (g.n > 1 ? row('Have', String(g.n)) : '') + '</dl>';
  }

  toolBody(g) {
    const why = g.tool.why?.();
    const mastery = this.mastery && g.tool.id === 'rod-predator' ? `<button type="button" data-act="mastery">Mastery${TOUCH ? '' : ' <kbd class="ui-key xs">M</kbd>'}</button>` : '';
    return (g.tool.card || '') + '<div class="inv-acts"><button type="button" class="main" data-act="use"' + (why ? ' disabled' : '') + '>' + esc(g.tool.verb || 'Use') + '</button>' + mastery + (why ? '<span class="inv-no">' + esc(why) + '</span>' : '') + '</div>';
  }

  exitMastery(render = true) {
    if (this.masteryScroll == null) return false;
    const scroll = this.masteryScroll;
    this.masteryScroll = null;
    this.masteryKey = null;
    this.ctx.tips?.hide('mastery');
    if (render) {
      this.render();
      this.detail.parentElement.scrollTop = scroll;
    }
    return true;
  }

  /** Each copy of a piece: its value and Wear or Take off, with Sell at a shopkeeper. Virtualised, since copies can run to hundreds. */
  copies(el, g) {
    const p = g.p, m = this.ctx.market?.(), fit = this.ctx.fit?.() || {};
    el.style.height = Math.min(g.n, 6) * ROW + 'px';
    if (!g.list.some((x) => x.u === this.copyId)) this.copyId = g.list[0].u;
    this.copyGrid = new Virtual(el, {
      size: (w) => ({ cols: 1, cw: w, h: ROW }),
      make: () => Object.assign(document.createElement('div'), { className: 'inv-copy' }),
      draw: (row, x) => {
        const on = this.worn(fit, x);
        row.classList.toggle('on', on);
        row.innerHTML = '<span class="inv-cw">Copy ' + (g.list.indexOf(x) + 1) + '</span>'
          + '<button type="button" data-act="wear" data-u="' + x.u + '">' + (on ? 'Take off' : 'Wear') + '</button>'
          + (m && !x.lk && !pieceBound(p) ? '<button type="button" data-act="sellpc" data-u="' + x.u + '">Sell · ' + money(piecePrice(p, x.c)) + '</button>' : '<span>' + (pieceBound(p) ? '' : money(piecePrice(p, x.c))) + '</span>')
          + '<button type="button" class="inv-lkb' + (x.lk ? ' on' : '') + '" data-act="lockpc" data-u="' + x.u + '" aria-label="' + (x.lk ? 'Unlock' : 'Lock') + '">' + icon(x.lk ? 'lock' : 'lock-open', 'sm') + '</button>';
        this.keys?.copy(row, x);
      },
    });
    this.copyGrid.set(g.list);
    if (this.keys) this.keys.copies(el, g);
  }

  /** Copies you'd sell as spares: all but the one you wear, else all but the oldest. */
  spares(g) {
    const fit = this.ctx.fit?.() || {}, keep = g.list.find((x) => this.worn(fit, x)) || g.list[0];
    return pieceBound(g.p) ? [] : g.list.filter((x) => x !== keep && !x.lk);
  }

  cancelDrop() {
    if (!this.armed) return false;
    this.armed = null;
    this.render();
    return true;
  }

  act(what, u) {
    const g = this.sel, ctx = this.ctx;
    if (!g) return;
    if (what !== 'drop') this.armed = null;
    if (what === 'hold') return ctx.hold?.(g.list[0]);
    if (what === 'open') return ctx.openBox?.(g.list[0].id);
    if (what === 'use') return g.tool.use();
    if (what === 'mastery') {
      this.masteryScroll = this.detail.parentElement.scrollTop;
      this.detail.parentElement.scrollTop = 0;
      this.masteryKey = masteryPage(this.detail, this.mastery, () => this.exitMastery());
      this.ctx.tips?.show('mastery', this.book);
      return;
    }
    if (what === 'recall') return ctx.recall?.()?.go();
    if (what === 'stow' || what === 'stowall' || what === 'unstow' || what === 'unstowall') {
      const us = (what.endsWith('all') ? g.list : g.list.slice(-1)).map((x) => x.u), r = what.startsWith('un') ? unstow(us) : stow(us);
      if (!r.ok) ctx.toast?.(r.err === 'room' ? 'Closet full' : r.err === 'full' ? 'Backpack full' : 'Closet locked', 1800);
      else ctx.sound?.tick?.();
      return this.fill();
    }
    if (what === 'sell' || what === 'sellall') {
      ctx.sell?.(g.key, what === 'sellall');
      return this.render();
    }
    if (what === 'drop') {
      clearTimeout(this.armT);
      const id = g.list.findLast((e) => !e.lk)?.u;
      if (this.armed !== 'drop' || this.dropId !== id) {
        this.dropId = id;
        this.armed = 'drop';
        this.armT = setTimeout(() => { if (this.armed === 'drop') { this.armed = null; this.render(); } }, ARM_MS);
        return this.render();
      }
      this.armed = null;
      if (id != null) take([id]);
      return this.render();
    }
    if (what === 'lock' || what === 'unlock' || what === 'lockpc') {
      const list = what === 'lockpc' ? g.list.filter((x) => x.u === u) : g.list, on = what === 'lockpc' ? !list[0]?.lk : what === 'lock';
      if (!list.length) return;
      const r = g.kind === 'piece' ? lock([], list.map((x) => x.u), on) : lock(list.map((x) => x.u), [], on);
      if (r.ok) ctx.sound?.tick?.();
      return this.fill();
    }
    if (what === 'wear') {
      const fit = ctx.fit?.() || {}, x = g.list.find((c) => c.u === u);
      if (!x) return;
      ctx.wear?.(this.worn(fit, x) ? takeOff(fit, fitKey(g.p)) : wearPiece(fit, [x.id, x.c ?? null, x.w, x.s, x.u]));
      return this.fill();
    }
    if (what === 'sellpc' || what === 'spares') {
      const m = ctx.market?.(), list = what === 'spares' ? this.spares(g) : g.list.filter((c) => c.u === u);
      if (!m || !list.length) return;
      const fit = ctx.fit?.() || {}, r = sellPieces(m.shop.id, list.map((x) => x.u), list.some((x) => this.worn(fit, x)));
      if (!r.ok) return;
      const name = pieceName(g.p, list[0].c);
      m.shop.stall?.ring(r.c, (list.length > 1 ? list.length + 'x ' : '') + name);
      ctx.toast?.('Sold ' + (list.length > 1 ? list.length + 'x ' : '') + name + ' for ' + money(r.c), 2200);
      ctx.sound?.chime?.([660, 880, 1046]);
    }
  }

  /** Arrow keys (or the movement keys) move through the grid, number keys pick a tab, / searches. */
  onKey(e) {
    if (this.mastery && (e.isComposing || e.target?.closest?.('input, textarea, select, [contenteditable]') || e.target?.closest?.('[role="dialog"]') && !this.root.contains(e.target))) return false;
    if (this.masteryKey) return this.masteryKey(e);
    if (e.code === 'KeyM' && this.mastery && this.sel?.key === 'tool:rod-predator' && !this.panel && !this.picking && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (!e.repeat) this.act('mastery');
      return true;
    }
    return this.keys?.press(e) || false;
  }

  /** Esc on a phone-sized screen goes back from the detail page to the grid before it closes. */
  onEsc() {
    if (this.exitMastery()) return true;
    if (this.cancelDrop()) return true;
    if (this.confirm) {
      this.confirm = null;
      this.drawBar();
      return true;
    }
    if (this.picking) {
      this.setPicking(false);
      return true;
    }
    if (this.panel) {
      this.togglePanel(this.panel);
      return true;
    }
    if (!this.narrow || !this.root.classList.contains('picked')) return false;
    this.unpick();
    return true;
  }
}
