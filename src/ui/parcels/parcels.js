// Parcels (K): a held object with a shelf of the parcels you carry. Selecting one previews what it can hold, each
// rarity's odds from the box data the server rolls with, and Legendaries as a gold star card. Open (button or E) moves
// to a focused step with the closed parcel in your hands, and a click, tap or swipe opens it: the string snaps, the
// paper unfolds, a roll spins above it and lands on the piece the server rolled, and the piece rises with its band's
// effects and a nameplate for 6 s. A Legendary lands on the star card first, which glows up before the outfit shows.
// The result stays behind a reveal gate (economy/reveal.js) until the animation lands. Each result is sent to
// players nearby as 'parcelopen', who replay the same roll on your avatar. The garment builder and try-on come in
// through ctx (pieceModel, tryOn, endTryOn); without them a piece shows as a swatch card and try-on is off.
// After a reveal, "Open another" (jump key or tap) readies the next parcel of that kind.
// With ctx.shop (the Shop app is on), no parcel or none selected offers Shop boxes, its Boxes tab.
import * as THREE from 'three';
import { BANDS, BOX, PIECE, POOLS, TIERS, THEMES, pieceName } from '../../player/cosmeticdata.js';
import { items, onBag } from '../../economy/inventory.js';
import { parcelGate } from '../../economy/parcelgate.js';
import { economy, request } from '../../net/ledger.js';
import { Reveal } from '../../economy/reveal.js';
import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';
import { icon } from '../kit/icons.js';
import { canShortcut, pressShortcut, shortcutAttr } from '../kit/shortcut.js';
import { ParcelFx } from './parcelfx.js';
import { Reel, ROLL } from './reel.js';
import { FlatReel } from './flatreel.js';
import { MultiReel, bestLast } from './multireel.js';
import { makeParcel, makeCarton, rareTexture, standInModel } from './parcelmodels.js';
import { SHEET, sheetKey } from './sheetdata.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { ITEMS, itemTile } from '../inventory/tiledata.js';

const MANY = 10, DECK = 6;
const UNWRAP = 1.2, REVEAL = 6, RISE = 0.8, RARE = 1.25, THROTTLE = 4000, LANDS = (UNWRAP + ROLL + RARE + 1) * 1000;
const HANDS = new THREE.Vector3(0, 1.26, 0.38), FRONT = new THREE.Vector3(0, 1.35, 0.85), MODELS = 64, LEGENDARY = BANDS.length - 1, SHOWN = 4;
const TIER_ORDER = ['reserve', 'style', 'cloth'], THEME_ORDER = THEMES.map((t) => t.id);
const CHOICES = ['weapon1', 'weapon2', 'weapon3'];
const RESERVED = ['parcels', 'feedback', 'voice', 'left', 'right', 'interact', 'jump', ...CHOICES];
const OPEN_ERR = { offline: 'Opening needs a connection', full: 'Your closet is full', level: 'Parcels unlock at Level ' + parcelGate.level };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const smooth = THREE.MathUtils.smoothstep;
const article = (band) => (band === LEGENDARY ? 'a ' : 'an ');
const pct = (v) => (v >= 1 ? String(+v.toFixed(1)) : String(+v.toPrecision(1))) + '%';
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const FINE = typeof matchMedia === 'function' ? matchMedia('(any-pointer: fine)') : null;
/**
 * Whether this is a phone or tablet: a touch-first screen (TOUCH, a coarse primary pointer) with no mouse or trackpad
 * at all. A touchscreen laptop has a fine pointer, so it counts as desktop. Phones and tablets get the flat roll for a
 * single open; desktop gets the 3D roll above the avatar. Opening several is the stacked flat strips everywhere.
 */
const flat = () => TOUCH && !FINE?.matches;

function sprite(w, h, draw, scale) {
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set(scale, (scale * h) / w, 1);
  s.renderOrder = 10;
  s.userData.dispose = () => { tex.dispose(); s.material.dispose(); };
  return s;
}

/** The nameplate over a revealed piece: name, a strip in its band colour, its wear and how many copies you hold. */
function nameplate(p, got) {
  const band = BANDS[p.band];
  return sprite(512, 132, (g, w, h) => {
    g.fillStyle = 'rgba(14, 18, 26, 0.86)';
    g.beginPath();
    g.roundRect(0, 0, w, h, 18);
    g.fill();
    g.fillStyle = band.color;
    g.fillRect(0, h - 14, w, 14);
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = '700 40px system-ui, sans-serif';
    g.fillText(pieceName(p, got.c), w / 2, 52, w - 30);
    g.fillStyle = band.color;
    g.font = '600 28px system-ui, sans-serif';
    g.fillText([band.name, got.copies > 1 ? 'x' + got.copies : ''].filter(Boolean).join(' · '), w / 2, 98, w - 30);
  }, 0.8);
}

/** The gold star card a Legendary lands on, with the glow that builds behind it before the outfit shows. */
function rareCard() {
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshBasicMaterial({ map: rareTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  const glow = sprite(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255, 226, 120, 1)');
    r.addColorStop(0.4, 'rgba(255, 194, 26, 0.45)');
    r.addColorStop(1, 'rgba(255, 194, 26, 0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  }, 1);
  glow.material.blending = THREE.AdditiveBlending;
  glow.renderOrder = 9;
  card.renderOrder = 11;
  const group = new THREE.Group();
  group.add(glow, card);
  group.userData = { card, glow, dispose: () => { card.geometry.dispose(); card.material.dispose(); glow.userData.dispose(); } };
  return group;
}

export class Parcels {
  constructor(ctx) {
    this.ctx = ctx;
    this.fx = new ParcelFx(ctx.scene, ctx.sound);
    this.reels = [];
    this.prop = new THREE.Group();
    this.carton = makeCarton();
    this.prop.add(this.carton);
    this.local = null;
    this.ready = null;
    this.sel = null;
    this.remote = new Map();
    this.from = new Map();
    this.waits = 0;
    this.sheets = sheets(SHEET.index);
    this.boxSheets = sheets(ITEMS.index);
    this.models = new Map();
    this.time = 0;
    this.build();
    onBag(() => {
      if (this.open) this.render();
    });
    parcelGate.on(() => {
      if (this.open) this.render();
    });
    this.attachNet(ctx.net);
  }

  get materials() {
    return [...this.fx.materials, ...this.reel().materials];
  }

  /** Whether the local player is mid-open. */
  get busy() {
    return !!this.local || !!this.many;
  }

  reel() {
    const free = this.reels.find((r) => !r.root.visible && !r.taken) || (this.reels.push(new Reel(this.ctx.scene, this.fx, (p, c) => this.pieceMesh(p, c))), this.reels[this.reels.length - 1]);
    return free;
  }

  /** A piece's garment for the roll, shared by every slot that shows it: built once per piece and variant, least recently used dropped. */
  pieceMesh(p, c) {
    if (!this.ctx.pieceModel) return null;
    const key = p.id + ':' + (c ?? '');
    if (this.models.has(key)) {
      const hit = this.models.get(key);
      this.models.delete(key);
      this.models.set(key, hit);
      return hit;
    }
    const g = this.ctx.pieceModel(p, { c }), mesh = g?.children[0];
    const entry = mesh ? { geo: mesh.geometry, mat: mesh.material, before: mesh.onBeforeRender, size: g.userData.size, dispose: g.userData.dispose } : null;
    this.models.set(key, entry);
    if (this.models.size > MODELS) {
      const [old, e] = this.models.entries().next().value;
      this.models.delete(old);
      e?.dispose?.();
    }
    return entry;
  }

  // The panel: the shelf, the preview and the focused opening step

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'parcels';
    root.innerHTML = '<div class="pc-stage" hidden><div class="pc-try"></div></div>'
      + '<div class="pc-panel"><b class="pc-title">Parcels</b><div class="pc-shelf"></div><section class="pc-preview"></section></div>'
      + '<div class="pc-focus" hidden><canvas class="pc-big" width="144" height="144"></canvas><div class="pc-cue"><span></span><button type="button" class="pc-back">' + (TOUCH ? '' : '<kbd class="ui-key">Esc</kbd> ') + 'Put away</button></div></div>'
      + '<div class="pc-over" hidden><div class="pc-got" hidden></div></div>'
      + '<div class="pc-keys"></div>';
    document.body.append(root);
    this.stageEl = root.querySelector('.pc-stage');
    this.stageEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-try]'), r = this.local;
      if (!b || !r?.tried) return;
      if (b.dataset.try === 'keep') this.press();
      else r.dropped = true;
      this.tryStage(false);
    });
    this.panel = root.querySelector('.pc-panel');
    this.shelf = root.querySelector('.pc-shelf');
    this.preview = root.querySelector('.pc-preview');
    this.focusEl = root.querySelector('.pc-focus');
    this.keys = root.querySelector('.pc-keys');
    this.over = root.querySelector('.pc-over');
    this.gotEl = root.querySelector('.pc-got');
    this.many = null;
    this.shelf.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || this.busy || this.ready) return;
      if (b.dataset.page) {
        this.shelfPage = b.dataset.page;
        this.render();
      } else if (b.dataset.box) this.select(b.dataset.box);
    });
    this.shelf.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      this.shelf.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    this.preview.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="open"]') && this.sel) this.prepare(this.sel);
      if (e.target.closest('[data-act="many"]') && this.sel) this.openMany(this.sel);
      if (e.target.closest('[data-act="shop"]')) this.ctx.shop();
    });
    this.over.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.many) return;
      if (b.dataset.page) {
        this.many.page = b.dataset.page;
        this.doneMany();
      } else if (b.dataset.many) this.openMany(b.dataset.many);
      else if (b.dataset.skip != null) this.skipMany();
      else if (b.dataset.done != null) this.closeMany();
    });
    let down = null;
    this.focusEl.addEventListener('pointerdown', (e) => {
      down = e.target.closest('button, label') ? null : e.pointerId;
    });
    this.focusEl.addEventListener('pointerup', (e) => {
      if (down !== e.pointerId) return;
      down = null;
      this.openReady();
    });
    this.focusEl.querySelector('.pc-back').addEventListener('click', () => this.cancelReady());
    this.keys.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.page && this.local) {
        this.local.page = b.dataset.page;
        this.hint();
      } else if (b?.dataset.next) this.again(b.dataset.next);
      else if (b?.dataset.act === 'again') this.again();
      else if (b) this.press();
    });
  }

  show(on) {
    this.open = on;
    if (!on) this.cancelReady();
    if (!on && this.many) this.closeMany();
    if (!on && this.local?.tried) this.local.dropped = true;
    this.tryStage(on && !!this.local?.tried && !this.local.dropped);
    if (on) this.render();
    if (on && !parcelGate.open) parcelGate.check();
  }

  /** Fills canvases from the baked sheets: each box from the inventory's box tiles, each preview item as its garment. */
  shoot() {
    for (const cv of this.root.querySelectorAll('canvas[data-shot]')) {
      const [kind, id] = cv.dataset.shot.split(':'), p = kind === 'item' && PIECE[id];
      if (kind === 'box') {
        const [sheet, key] = itemTile({ k: 'box', id }) || ['boxes', 'box:' + id];
        paintCell(cv, this.boxSheets, sheet, key);
      }
      if (p) this.thumb(cv, p, p.chroma ? 0 : undefined);
    }
  }

  /** A piece's thumbnail in a given variant, from its theme's baked sheet (blank while it loads). */
  thumb(cv, p, c) {
    paintCell(cv, this.sheets, p.box, sheetKey(p.id, c));
  }

  /**
   * A few pieces per band of a box's theme pools (evenly spaced, first variant) for its flat strips' filler cards, so a
   * roll only shows thumbnails drawn ahead of it. One deck per theme, shared by its three tiers.
   */
  deckOf(id) {
    const theme = BOX[id].theme;
    this.decks ??= new Map();
    if (!this.decks.has(theme)) this.decks.set(theme, POOLS[theme].map((pool) => {
      const n = Math.min(DECK, pool.length);
      return Array.from({ length: n }, (_, i) => pool[Math.floor((i * pool.length) / n)]).map((p) => ({ id: p.id, c: p.chroma ? 0 : undefined }));
    }));
    return this.decks.get(theme);
  }

  /** Loads the box's theme sheet, which a flat roll waits for before it starts. */
  primeFor(id) {
    this.waits++;
    this.sheets.load(BOX[id].theme).then(() => { this.waits--; });
  }

  /** Whether a flat roll still waits on its theme's sheet. */
  get priming() {
    return this.waits > 0;
  }

  count(id) {
    return items().filter((e) => e.k === 'box' && e.id === id).length;
  }

  /** The parcels you carry, by kind: [id, count], Reserve first, then by seller. */
  owned() {
    const boxes = new Map();
    for (const e of items()) if (e.k === 'box' && BOX[e.id]) boxes.set(e.id, (boxes.get(e.id) || 0) + 1);
    const order = (id) => TIER_ORDER.indexOf(BOX[id].tier) * 100 + THEME_ORDER.indexOf(BOX[id].theme);
    return [...boxes].sort((a, b) => order(a[0]) - order(b[0]));
  }

  select(id) {
    this.shelfPage = id;
    this.sel = this.sel === id ? null : id;
    this.render();
  }

  boxButtons(list, kind, anchor) {
    const size = CHOICES.length, pages = TOUCH ? 1 : Math.ceil(list.length / size);
    const page = Math.floor(Math.max(0, list.findIndex(([id]) => id === anchor)) / size);
    const group = pages > 1 ? list.slice(page * size, (page + 1) * size) : list;
    const buttons = group.map(([id, n], i) => {
      const box = BOX[id], { theme, tier } = this.boxNames(id);
      const pressed = kind === 'box' ? ' aria-pressed="' + (id === this.sel) + '"' : '';
      const action = i > 0 || kind === 'box' ? CHOICES[i] : kind === 'many' ? 'interact' : 'jump';
      const key = TOUCH ? '' : shortcutAttr(action);
      const count = kind === 'many' && !TOUCH ? 'Open x' + Math.min(MANY, n) : 'x' + n;
      return '<button type="button" class="pc-box" data-tier="' + esc(box.tier) + '" data-' + kind + '="' + esc(id) + '"' + pressed + key + ' title="' + esc(box.name) + '"><canvas width="144" height="144" data-shot="box:' + esc(id) + '"></canvas><span><b>' + esc(theme) + '</b><small>' + esc(tier) + '</small><em>' + count + '</em></span></button>';
    }).join('');
    if (pages <= 1) return buttons;
    const next = list[((page + 1) % pages) * size][0];
    return buttons + '<button type="button" class="pc-page" data-page="' + esc(next) + '" aria-label="Next group"' + shortcutAttr('4', RESERVED) + '><span>' + (page + 1) + '/' + pages + icon('chevron-right', 'sm') + '</span></button>';
  }

  render() {
    const list = this.owned();
    if (!parcelGate.open && !this.local && !this.many) return this.renderLocked(list);
    this.root.classList.remove('locked');
    if (this.sel && !list.some(([id]) => id === this.sel)) this.sel = null;
    this.shelf.innerHTML = this.boxButtons(list, 'box', this.shelfPage || this.sel);
    this.shelf.classList.toggle('empty', !list.length);
    const shop = this.ctx.shop ? '<button type="button" class="pc-open" data-act="shop"' + shortcutAttr('5', RESERVED) + '>Shop boxes</button>' : '';
    this.preview.innerHTML = !list.length ? '<div class="pc-empty">' + icon('package', 'xl') + '<b>No parcels</b><span>' + (shop ? 'Buy in the Shop or earn in study sessions.' : 'Buy from shopkeepers or earn in study sessions.') + '</span>' + shop + '</div>'
      : !this.sel ? '<div class="pc-empty">' + icon('package', 'xl') + '<b>Select a parcel</b>' + shop + '</div>'
      : this.odds(this.sel);
    this.shoot();
    this.root.classList.toggle('busy', !!this.local || !!this.ready || !!this.many);
    this.hint();
    if (list.length && this.open && !this.local && !this.ready && !this.many) this.ctx.tips?.show('parcels', this.panel);
  }

  /** The shelf below the unlock level: no parcels to pick, what is held kept, no Open, no Shop boxes. */
  renderLocked(list) {
    this.root.classList.add('locked');
    this.root.classList.remove('busy');
    this.shelf.innerHTML = '';
    this.shelf.classList.add('empty');
    this.preview.innerHTML = '<div class="pc-empty pc-locked">' + icon('lock', 'xl') + '<b>Level ' + parcelGate.level + '</b><span>Parcels unlock at Level ' + parcelGate.level + '.</span>'
      + (list.length ? '<span>Yours are kept.</span>' : '') + '</div>';
    this.keysHtml = '';
    this.keys.innerHTML = '';
  }

  /** A parcel's possible contents: each rarity it can roll with its odds (the server's rates) and a few of its pieces; Legendaries hide behind a star tile. */
  odds(id) {
    this.primeFor(id);
    const box = BOX[id], pools = POOLS[box.theme], sum = box.rates.reduce((a, b) => a + b, 0);
    const tiers = box.rates.map((r, band) => ({ r, band, pool: pools[band] })).filter((t) => t.r > 0 && t.pool.length);
    const cols = tiers.map(({ r, band, pool }) => {
      const b = BANDS[band];
      let inner;
      if (band === LEGENDARY) inner = '<div class="pc-star">' + icon('star') + 'Mystery item</div>';
      else {
        const n = pool.length > SHOWN ? SHOWN - 1 : pool.length;
        const shown = Array.from({ length: n }, (_, i) => pool[Math.floor((i * pool.length) / n)]);
        inner = shown.map((p) => '<canvas width="144" height="144" data-shot="item:' + esc(p.id) + '" title="' + esc(p.name) + '"></canvas>').join('') + (pool.length > n ? '<em title="' + (pool.length - n) + ' more">+' + (pool.length - n) + '</em>' : '');
      }
      return '<div class="pc-tier" style="--band:' + b.color + '"><span><i>' + b.name + '</i><b>' + pct((r / sum) * 100) + '</b></span><div class="pc-items">' + inner + '</div></div>';
    });
    const rule = box.pity, n = economy().closet.pity?.[box.tier] || { e: 0, l: 0 }, left = rule && rule.epic - n.e;
    const pity = rule ? '<div><span class="ui-badge">' + (left > 1 ? 'Epic in ≤ ' + left : 'Epic next') + '</span> <span class="ui-badge">Legendary ' + n.l + '/' + rule.hard + '</span></div>' : '';
    const many = Math.min(MANY, this.count(id));
    const batch = many > 1 ? '<button type="button" class="pc-open pc-alt" data-act="many"' + shortcutAttr('9', RESERVED) + '>Open x' + many + '</button>' : '';
    return '<div class="pc-sel"><b>' + esc(box.name) + '</b><span>' + batch + '<button type="button" class="pc-open" data-act="open"' + shortcutAttr('interact') + '>Open</button></span></div>' + pity + '<div class="pc-odds">' + cols.join('') + '</div>';
  }

  /** The focused step: the closed parcel in your hands, opened by a click, tap or swipe. */
  prepare(id) {
    if (this.local || this.many || !this.count(id) || !parcelGate.open) return;
    this.cancelReady();
    this.shelfPage = null;
    this.sel = id;
    this.ready = { box: id, parcel: makeParcel(id) };
    this.prop.clear();
    this.prop.add(this.ready.parcel.group);
    this.focusEl.querySelector('.pc-big').dataset.shot = 'box:' + id;
    const action = K.bound('interact').length ? 'interact' : 'jump';
    this.focusEl.querySelector('.pc-cue span').innerHTML = TOUCH ? 'Tap to open' : (K.bound(action).length ? K.hint(action) + ' or ' : '') + 'Click to open';
    this.focusEl.hidden = false;
    this.render();
  }

  cancelReady() {
    const r = this.ready;
    if (!r) return false;
    this.ready = null;
    this.focusEl.hidden = true;
    if (!this.local) {
      this.prop.clear();
      this.prop.add(this.carton);
    }
    r.parcel.dispose();
    if (this.open) this.render();
    return true;
  }

  openReady() {
    const r = this.ready;
    if (!r) return false;
    this.ready = null;
    this.focusEl.hidden = true;
    this.openBox(r.box, r.parcel);
    return true;
  }

  hint() {
    const r = this.local;
    const up = this.lastBox && r?.phase === 'reveal', more = up ? this.count(this.lastBox) : 0, next = up && !more ? this.nextBoxes(this.lastBox) : [];
    let h = '';
    if (up && this.ctx.tryOn && r.got && (!r.tried || TOUCH)) h = '<button type="button" data-act="press"' + shortcutAttr('interact') + '>' + (r.tried ? 'Keep' : 'Try on') + '</button>';
    if (more) h += '<button type="button" class="pc-open" data-act="again"' + shortcutAttr('jump') + '>Open another <i>x' + more + '</i></button>';
    if (next.length) h += '<div class="pc-next">' + this.boxButtons(next, 'next', r.page) + '</div>';
    if (this.keysHtml === h) return;
    this.keysHtml = h;
    this.keys.innerHTML = h;
    if (next.length) this.shoot();
  }

  press() {
    const r = this.local;
    if (!r) return false;
    if (r.phase === 'reveal' && this.ctx.tryOn && r.got) {
      if (r.tried) r.keep = true;
      else {
        r.tried = true;
        this.ctx.tryOn(PIECE[r.got.id], r.got);
        this.tryStage(true);
        this.over.hidden = true;
        const e = this.fx.burst(this.bodyAt(r.av, _v.set(0, 1, 0)), this.ground(r.av), Math.max(2, PIECE[r.got.id].band));
        e.rays.visible = e.ring.visible = e.beam.visible = false;
      }
    } else return false;
    this.hint();
    return true;
  }

  /** Keep or put back the piece the avatar is trying on. */
  tryStage(on) {
    if (on) this.stageEl.firstElementChild.innerHTML = '<button type="button" data-try="keep"' + shortcutAttr('interact') + '>Keep</button><button type="button" data-try="back"' + shortcutAttr('5', RESERVED) + '>Put back</button>';
    this.stageEl.hidden = !on;
  }

  onKey(e, escOwner) {
    if (!this.open || this.ctx.chat?.isOpen) return false;
    const root = this.many ? this.many.view.foot : this.ready ? this.focusEl : this.local ? [this.stageEl, this.keys] : this.panel;
    if (e.repeat) return pressShortcut(e, root, escOwner);
    if (this.many) {
      if (!K.is(e, 'jump')) return pressShortcut(e, root, escOwner);
      const first = root.querySelector('[data-skip], [data-many]');
      if (!first || !canShortcut(e, first, escOwner)) return false;
      first.click();
      return true;
    }
    if (this.ready) return (K.is(e, 'interact') || K.is(e, 'jump')) && canShortcut(e, this.focusEl, escOwner) && this.openReady();
    if (this.local) return this.local.phase === 'reveal' && pressShortcut(e, root, escOwner);
    if (K.is(e, 'jump')) return canShortcut(e, this.panel, escOwner) && this.again();
    const step = K.is(e, 'left') ? -1 : K.is(e, 'right') ? 1 : 0;
    if (!step) return pressShortcut(e, root, escOwner);
    if (!canShortcut(e, this.shelf, escOwner)) return false;
    const list = this.owned();
    if (!list.length) return false;
    const i = list.findIndex(([id]) => id === this.sel);
    this.shelfPage = null;
    this.sel = list[(i < 0 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length)][0];
    this.render();
    this.shelf.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  /** Esc steps back from the focused step to the shelf before it closes Parcels. */
  onEsc() {
    if (this.many) return this.closeMany();
    return this.cancelReady();
  }

  // Opening up to MANY at once: the server's opens go out in one batch, then the grid in the overlay

  /** The multi-open heading: the parcel, how many, and its Legendary pity. */
  manyHead(id, n) {
    const box = BOX[id], rule = box.pity, p = economy().closet.pity?.[box.tier] || { l: 0 };
    return icon('package') + '<b>' + esc(box.name) + ' x' + n + '</b>' + (rule ? '<span class="ui-badge">Legendary ' + p.l + '/' + rule.hard + '</span>' : '');
  }

  /** Opens up to MANY of a parcel together. Each is its own server open (pity counts per box), sent in one request. */
  openMany(id) {
    const list = items().filter((e) => e.k === 'box' && e.id === id).slice(0, MANY);
    if (!list.length || !parcelGate.open || this.local || (this.many && this.many.phase !== 'done')) return false;
    this.cancelReady();
    this.shelfPage = null;
    this.lastBox = this.sel = id;
    const view = (this.strips ??= new MultiReel((cv, p, c) => this.thumb(cv, p, c)));
    const m = (this.many = { box: id, phase: 'roll', got: null, i: 0, view });
    this.flatReel?.el.setAttribute('hidden', '');
    this.gotEl.hidden = true;
    this.over.prepend(view.el);
    this.over.classList.add('many');
    this.over.hidden = false;
    view.start(list.length, this.manyHead(id, list.length));
    view.footer('<button type="button" class="pc-skip" data-skip' + shortcutAttr('interact') + '>Skip</button>');
    this.fx.unwrap(this.bodyAt(this.ctx.avatar, HANDS));
    this.primeFor(id);
    Promise.all(list.map((e) => request({ t: 'open', u: e.u }))).then((rs) => {
      if (this.many !== m) return;
      const got = rs.filter((r) => r.ok).map(({ out: { piece, copies } }) => ({ id: piece.id, c: piece.c, s: piece.s, u: piece.u, copies }));
      const err = rs.find((r) => !r.ok)?.err;
      if (err) this.ctx.toast?.(OPEN_ERR[err] || 'Could not open every parcel', 2200);
      if (!got.length) return this.closeMany();
      m.got = bestLast(got);
      this.primeFor(id);
      const best = m.got[m.got.length - 1];
      this.ctx.net?.send('parcelopen', { k: 'open', box: id, id: best.id, c: best.c, s: best.s, won: true, roll: Math.floor(Math.random() * 2 ** 31) });
      if (m.skip) this.skipMany();
    });
    this.render();
    return true;
  }

  /** Shows result i as its strip stops: the band's reveal for an Epic and up and for the held-back best pull. */
  flipMany(i, big) {
    const m = this.many, g = m.got[i], p = PIECE[g.id], av = this.ctx.avatar, at = this.bodyAt(av, FRONT), chroma = !!p.chroma && Number.isInteger(g.c);
    m.view.flip(i);
    if (big || p.band >= 3) this.fx.reveal(at, p.band, chroma);
    if (big) this.fx.burst(at, this.ground(av), p.band, { chroma, local: true });
    if (p.band >= 3) this.ctx.chat?.system('You opened ' + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, g.c) + '!', true);
  }

  /** Starts the strips once their thumbnails are drawn. */
  fillMany() {
    const m = this.many;
    if (m.filled) return;
    m.filled = true;
    m.view.fill(m.got, m.box, this.deckOf(m.box));
  }

  /** Stops every strip left at once and shows the summary. */
  skipMany() {
    const m = this.many;
    if (!m || m.phase === 'done') return false;
    if (!m.got) return (m.skip = true);
    this.fillMany();
    for (; m.i < m.got.length; m.i++) this.flipMany(m.i, false);
    this.doneMany();
    return true;
  }

  doneMany() {
    const m = this.many, more = Math.min(MANY, this.count(m.box)), next = more ? [] : this.nextBoxes(m.box);
    m.phase = 'done';
    m.view.head.innerHTML = this.manyHead(m.box, m.got.length);
    let acts = more ? '<button type="button" class="pc-open" data-many="' + esc(m.box) + '"' + shortcutAttr('interact') + '>Open x' + more + '</button>' : '';
    if (next.length) acts += '<div class="pc-next">' + this.boxButtons(next, 'many', m.page) + '</div>';
    acts += '<button type="button" class="pc-done" data-done>' + (TOUCH ? '' : '<kbd class="ui-key">Esc</kbd> ') + 'Done</button>';
    m.view.summary(acts);
    this.shoot();
  }

  closeMany() {
    if (!this.many) return false;
    const m = this.many;
    this.many = null;
    this.over.hidden = true;
    this.over.classList.remove('many');
    m.view.el.remove();
    this.render();
    return true;
  }

  /** The strips' timing: each stops in turn; the last, best one glows while it turns alone, then lands with the burst. */
  stepMany(dt) {
    const m = this.many, view = m.view;
    if (!m.got || m.phase === 'done' || (!m.filled && this.priming)) return;
    this.fillMany();
    const k = view.update(dt), last = m.got.length - 1;
    if (k >= 0) this.fx.tick(this.bodyAt(this.ctx.avatar, FRONT), k);
    while (m.i <= last && view.landed(m.i)) {
      this.flipMany(m.i, m.i === last);
      m.i++;
    }
    if (m.i > last) return this.doneMany();
    if (m.i === last && last > 0 && !m.teased) {
      m.teased = true;
      view.tease(last);
    }
  }

  /** The parcels you carry other than id, to carry on opening from when it runs out: the same theme first, then the rest. */
  nextBoxes(id) {
    const theme = BOX[id]?.theme;
    const list = this.owned().filter(([k]) => k !== id);
    return [...list.filter(([k]) => BOX[k].theme === theme), ...list.filter(([k]) => BOX[k].theme !== theme)];
  }

  /** A box's theme and tier, as the shelf shows them. */
  boxNames(id) {
    const box = BOX[id], tier = TIERS.find((k) => k.key === box.tier)?.name.trim() || '';
    return { theme: box.name.slice(0, box.name.length - tier.length).trim(), tier };
  }

  /** Readies the next parcel like the last one opened, or the first one nextBoxes offers once those run out, cutting the current reveal short. */
  again(id = this.count(this.lastBox) ? this.lastBox : this.nextBoxes(this.lastBox)[0]?.[0]) {
    const run = this.local;
    if (!this.lastBox || !id || !this.count(id) || !parcelGate.open || (run && run.phase !== 'reveal')) return false;
    if (run) {
      if (run.tried && !run.keep) run.dropped = true;
      this.end(run);
    }
    this.prepare(id);
    return true;
  }

  /** The heading the local avatar turns to: toward a free camera while a reveal is up, then back to where it faced. */
  face(heading, free, moving) {
    if (moving) return (this.back = null);
    if (free && this.local?.phase === 'reveal') {
      this.back ??= heading;
      const at = this.ctx.avatar.root.position, cam = this.ctx.camera.position;
      return Math.atan2(cam.x - at.x, cam.z - at.z);
    }
    if (this.back != null && Math.abs(Math.atan2(Math.sin(heading - this.back), Math.cos(heading - this.back))) < 0.01) this.back = null;
    return this.back;
  }

  // Runs: one local, and one per remote player replaying a 'parcelopen'

  bodyAt(av, local) {
    return av.body.localToWorld(_w.copy(local));
  }

  ground(av) {
    return av.root.position.y;
  }

  openBox(id, parcel = null) {
    const it = items().find((e) => e.k === 'box' && e.id === id);
    if (!it || this.local || !parcelGate.open) return;
    this.lastBox = id;
    const run = this.start({ av: this.ctx.avatar, local: true, flat: flat(), box: id, parcel, seed: Math.floor(Math.random() * 2 ** 31), gate: new Reveal().open(LANDS) });
    this.render();
    request({ t: 'open', u: it.u }).then((r) => {
      if (this.local !== run) return;
      if (!r.ok) return this.fail(run, OPEN_ERR[r.err] || 'Could not open that parcel');
      const { piece, copies } = r.out;
      run.got = { id: piece.id, c: piece.c, s: piece.s, u: piece.u, copies };
      if (run.flat) this.primeFor(id);
      this.ctx.net?.send('parcelopen', { k: 'open', box: id, id: piece.id, c: piece.c, s: piece.s, won: true, roll: run.seed });
    });
  }

  fail(run, text) {
    this.ctx.toast?.(text, 2200);
    this.phase(run, 'refold');
  }

  start(o) {
    const run = { ...o, t: 0, phase: 'unwrap', w: 0 };
    run.parcel = o.parcel || makeParcel(run.box);
    if (run.local) {
      this.prop.clear();
      this.prop.add(run.parcel.group);
    }
    this.fx.unwrap(this.bodyAt(run.av, HANDS));
    if (run.local) this.local = run;
    return run;
  }

  /** What follows the roll: the star card for a Legendary, else the piece. */
  landing(run) {
    return PIECE[run.got.id].band === LEGENDARY ? 'rare' : 'reveal';
  }

  phase(run, p) {
    run.phase = p;
    run.t = 0;
    if (p === 'roll' && run.flat) {
      this.flatReel ??= new FlatReel((cv, piece, c) => this.thumb(cv, piece, c));
      this.strips?.el.remove();
      this.over.prepend(this.flatReel.el);
      this.flatReel.el.hidden = false;
      this.gotEl.hidden = true;
      this.over.classList.remove('rare');
      this.over.hidden = false;
      this.flatReel.start(run.box, run.seed, run.got, this.deckOf(run.box));
    } else if (p === 'roll') {
      run.reel = this.reel();
      run.reel.taken = true;
      run.reel.start(run.box, run.seed, run.got);
    }
    if (p === 'rare') this.rare(run);
    if (p === 'reveal') this.reveal(run);
    if (run.local) this.render();
  }

  /** The first reveal of a Legendary: the star card rises and its glow builds under the reveal's drum roll. */
  rare(run) {
    const p = PIECE[run.got.id];
    if (run.flat) {
      this.over.classList.add('rare');
      this.fx.reveal(this.bodyAt(run.av, FRONT), p.band, !!p.chroma && Number.isInteger(run.got.c));
      run.sounded = true;
      return;
    }
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    run.card = rareCard();
    this.ctx.scene.add(run.card);
    this.fx.reveal(this.bodyAt(run.av, FRONT), p.band, !!p.chroma && Number.isInteger(run.got.c));
    run.sounded = true;
  }

  reveal(run) {
    const p = PIECE[run.got.id];
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    if (run.card) {
      run.card.removeFromParent();
      run.card.userData.dispose();
      run.card = null;
    }
    if (run.flat) this.flatResult(p, run.got);
    else {
      run.model = this.ctx.pieceModel?.(p, run.got) || standInModel(p, run.got);
      run.plate = nameplate(p, run.got);
      run.plate.material.opacity = 0;
      this.ctx.scene.add(run.model, run.plate);
    }
    const at = this.bodyAt(run.av, FRONT), chroma = !!p.chroma && Number.isInteger(run.got.c);
    run.burst = this.fx.burst(at, this.ground(run.av), p.band, { chroma, local: run.local });
    if (!run.sounded) this.fx.reveal(at, p.band, chroma);
    if (run.local) {
      if (p.band >= 3) run.gate.after(() => this.ctx.chat?.system('You opened ' + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, run.got.c) + '!', true));
    }
    run.gate?.settle();
  }

  /** The flat roll's result: the piece's card with its name, band and copies, in place of the strip. */
  flatResult(p, got) {
    const band = BANDS[p.band];
    this.flatReel.el.hidden = true;
    this.gotEl.style.setProperty('--band', band.color);
    this.gotEl.innerHTML = '<canvas width="144" height="144"></canvas><b>' + esc(pieceName(p, got.c)) + '</b><span><i>' + band.name + '</i>' + (got.copies > 1 ? ' · x' + got.copies : '') + '</span>';
    this.thumb(this.gotEl.firstChild, p, got.c);
    this.gotEl.hidden = false;
  }

  end(run) {
    run.done = true;
    run.gate?.settle();
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    for (const o of [run.model, run.plate, run.card]) {
      if (!o) continue;
      o.removeFromParent();
      o.userData.dispose?.();
    }
    if (run.local) {
      this.over?.setAttribute('hidden', '');
      if (run.tried) this.ctx.endTryOn?.(!!run.keep);
      this.tryStage(false);
      this.prop.clear();
      this.prop.add(this.carton);
      this.local = null;
      if (this.open) this.render();
    } else if (run.av.prop === run.parcel.group) run.av.detachFromHands();
    run.parcel.dispose();
  }

  step(run, dt) {
    run.t += dt;
    if (run.tried && !run.keep && !run.dropped && run.phase === 'reveal') run.t = Math.min(run.t, REVEAL - 0.7);
    const av = run.av, t = run.t;
    if (!run.local) {
      const goal = run.phase === 'reveal' && t > REVEAL - 0.6 ? 0 : 1;
      run.w += (goal - run.w) * (1 - Math.exp(-10 * dt));
      av.attachToHands(run.parcel.group, 'showTwo', run.w);
    }
    if (run.phase === 'unwrap') {
      run.parcel.set(smooth(t, 0.25, UNWRAP), smooth(t, 0.1, 0.4));
      if (t >= UNWRAP && run.got && !(run.flat && this.priming)) this.phase(run, 'roll');
    } else if (run.phase === 'refold') {
      run.parcel.set(1 - smooth(t, 0, 0.6), 0);
      if (t > 0.7) this.end(run);
    } else if (run.phase === 'roll' && run.flat) {
      const k = this.flatReel.update(dt);
      if (k >= 0) this.fx.tick(this.bodyAt(av, HANDS), k);
      if (this.flatReel.done) this.phase(run, this.landing(run));
    } else if (run.phase === 'rare' && run.flat) {
      if (t >= RARE) this.phase(run, 'reveal');
    } else if (run.phase === 'roll') {
      run.reel.update(dt, this.bodyAt(av, HANDS).add(_v.set(0, 0.72, 0)), this.ctx.camera);
      if (run.reel.done) this.phase(run, this.landing(run));
    } else if (run.phase === 'rare') {
      const to = this.bodyAt(av, FRONT), k = smooth(t, 0, 0.35), build = smooth(t, 0.2, RARE), cam = this.ctx.camera.position, { card, glow } = run.card.userData;
      run.card.position.copy(this.bodyAt(av, HANDS)).lerp(to, k);
      card.rotation.set(0, Math.atan2(cam.x - to.x, cam.z - to.z) + Math.sin(t * 30) * 0.06 * build, 0);
      card.scale.setScalar(0.6 + 0.4 * k + 0.12 * build);
      glow.scale.setScalar(0.4 + 1.6 * build * build);
      glow.material.opacity = 0.3 + 0.7 * build;
      if (t >= RARE) this.phase(run, 'reveal');
    } else if (run.phase === 'reveal' && run.flat) {
      this.fx.follow(run.burst, this.bodyAt(av, FRONT), this.ground(av));
      if (t >= REVEAL) this.end(run);
    } else if (run.phase === 'reveal') {
      const from = this.bodyAt(av, HANDS).clone(), to = this.bodyAt(av, FRONT).clone(), k = smooth(t, 0, RISE), cam = this.ctx.camera.position;
      run.model.position.copy(from.lerp(to, k));
      run.model.position.y += Math.sin(t * 1.6) * 0.03 * k;
      run.model.rotation.set(0, Math.atan2(cam.x - to.x, cam.z - to.z) + Math.sin(t * 0.9) * 0.5 + (1 - k) * Math.PI * 2, 0);
      run.model.scale.setScalar(0.3 + 0.7 * k);
      run.plate.position.copy(to).y += 0.9;
      run.plate.material.opacity = smooth(t, 0.5, 0.9) * (1 - smooth(t, REVEAL - 0.5, REVEAL));
      this.fx.follow(run.burst, to, this.ground(av));
      if (t >= REVEAL) this.end(run);
    }
  }

  // Players nearby

  attachNet(net) {
    if (!net) return;
    net.on('leave', (peer) => {
      const run = this.remote.get(peer.id);
      if (run) this.end(run);
      this.remote.delete(peer.id);
      this.from.delete(peer.id);
    });
    net.on('parcelopen', (d, id, peer) => {
      const got = this.check(d);
      if (!got || !peer) return;
      const now = performance.now();
      if (now - (this.from.get(id) || 0) < THROTTLE) return;
      this.from.set(id, now);
      const p = got.id && PIECE[got.id], gate = new Reveal().open(LANDS);
      if (p.band >= 3) gate.after(() => this.ctx.chat?.system((peer.name || 'Player') + ' opened ' + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, got.c) + '!', true));
      const av = this.ctx.players?.entries?.get(id)?.avatar;
      if (!av?.root?.visible) return;
      const old = this.remote.get(id);
      if (old && !old.done) this.end(old);
      this.remote.set(id, this.start({ av, box: d.box, seed: got.roll, got: got.piece, gate }));
    });
  }

  /** A peer's 'parcelopen', checked against the catalog. Returns { piece, roll } or null. */
  check(d) {
    if (!d || typeof d !== 'object' || d.k !== 'open') return null;
    const roll = Number.isInteger(d.roll) && d.roll >= 0 && d.roll < 2 ** 31 ? d.roll : null;
    const box = BOX[d.box], p = PIECE[d.id];
    if (roll == null || !box || !p || p.box !== (box.theme ?? box.id)) return null;
    const c = p.chroma ? (Number.isInteger(d.c) && d.c >= 0 && d.c < p.chroma.length ? d.c : 0) : undefined;
    const s = Number.isInteger(d.s) ? Math.min(999, Math.max(0, d.s)) : 0;
    return { piece: { id: p.id, c, s }, roll, id: p.id, c };
  }

  update(dt) {
    this.time += dt;
    if (this.many) this.stepMany(dt);
    const runs = [...(this.local ? [this.local] : []), ...this.remote.values()];
    for (const run of runs) if (!run.done) this.step(run, dt);
    for (const [id, run] of this.remote) if (run.done) this.remote.delete(id);
    if (this.ready) this.ready.parcel.group.rotation.z = Math.sin(this.time * 9) * 0.05 * Math.max(0, Math.sin(this.time * 2.2)) ** 6;
    if (runs.length || this.many || this.fx.pool.some((e) => e.on)) this.fx.listen(this.ctx.camera);
    this.fx.update(dt, this.ctx.camera, this.time);
    if (this.ctx.settings.shake) this.fx.applyShake(this.ctx.camera, this.ctx.settings.shakeAmt / 50);
    if (this.local && this.open) this.hint();
  }
}
