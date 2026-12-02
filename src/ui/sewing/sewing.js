// The sewing kit (K): a held object with a strip of the boxes you carry and the pieces you own, copies of one item
// grouped with a count. Picking a group lists its copies to wear, and to sell at any shopkeeper. Opening a box plays
// it out in your hands: the parcel's string snaps, the paper unfolds, a roll spins above it and lands on the
// piece the server rolled, and the piece rises with its band's effects and a nameplate for 6 s. Each result is sent
// to players nearby as 'sewopen', who replay the same roll on your avatar. The garment builder and try-on come in
// through ctx (pieceModel, tryOn, endTryOn); without them a piece shows as a swatch card and try-on is off.
// After a reveal, "Open another" (jump key or tap) opens the next box of that kind with the parcel already open.
import * as THREE from 'three';
import { BANDS, BOX, PIECE, WEAR, TIERS, THEMES, wearBand, pieceName } from '../../player/cosmeticdata.js';
import { grouped, wearPiece, takeOff } from '../../economy/closet.js';
import { piecePrice } from '../../economy/prices.js';
import { items, onBag, sellPieces } from '../../economy/inventory.js';
import { economy, onEconomy, request } from '../../net/ledger.js';
import { money } from '../../economy/wallet.js';
import { Reveal } from '../../economy/reveal.js';
import { bindings as K } from '../../core/bindings.js';
import { store } from '../../core/store.js';
import { TOUCH } from '../../core/quality.js';
import { Thumbs } from '../../render/dressroom.js';
import { Stage } from '../stage.js';
import { SewFx } from './sewfx.js';
import { Reel, ROLL } from './reel.js';
import { makeParcel, makeTin, standInModel } from './sewmodels.js';

const UNWRAP = 1.2, REVEAL = 6, RISE = 0.8, THROTTLE = 4000, SKIP_AFTER = 3, LANDS = (UNWRAP + ROLL + 1) * 1000;
const HANDS = new THREE.Vector3(0, 1.26, 0.38), FRONT = new THREE.Vector3(0, 1.35, 0.85), MODELS = 64;
const TIER_ORDER = ['reserve', 'style', 'cloth'], THEME_ORDER = THEMES.map((t) => t.id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const smooth = THREE.MathUtils.smoothstep;
const wearName = (w) => WEAR[wearBand(w)].name;
const article = (band) => (band === 5 ? 'a ✦ ' : 'an ');
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _box = new THREE.Box3();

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
    g.fillText([band.name, wearName(got.w), got.copies > 1 ? '×' + got.copies : ''].filter(Boolean).join(' · '), w / 2, 98, w - 30);
  }, 0.8);
}

export class Sewing {
  constructor(ctx) {
    this.ctx = ctx;
    this.fx = new SewFx(ctx.scene, ctx.sound);
    this.reels = [];
    this.prop = new THREE.Group();
    this.tin = makeTin();
    this.prop.add(this.tin);
    this.local = null;
    this.remote = new Map();
    this.from = new Map();
    this.shots = new Thumbs({ size: 144 });
    this.models = new Map();
    this.time = 0;
    this.seen = store.get('sew', { opens: 0 });
    this.build();
    onBag((list, it) => {
      if (it?.k === 'box') ctx.tip?.('sewing');
      if (this.open) this.render();
    });
    let pieces = economy().closet?.pieces;
    onEconomy((s) => {
      if (s.closet?.pieces === pieces) return;
      pieces = s.closet?.pieces;
      if (this.open) this.render();
    });
    this.attachNet(ctx.net);
  }

  get materials() {
    return [...this.fx.materials, ...this.reel().materials];
  }

  /** Whether the local player is mid-open. */
  get busy() {
    return !!this.local;
  }

  /** A box's parcel, for the backpack. */
  parcelModel(id) {
    return BOX[id] ? makeParcel(id).group : null;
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

  // The kit's strip

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'sew-kit';
    root.innerHTML = '<div class="sew-stage" hidden><div class="sew-try"><button type="button" data-try="keep">Keep</button><button type="button" data-try="back">Put back</button></div></div><div class="sew-tag" data-tip-clear hidden></div><div class="sew-clear" data-tip-clear hidden></div><div class="sew-bar" data-tip-clear><div class="sew-shelf"><b>Sewing kit</b><div class="sew-boxes"></div><div class="sew-pieces"></div></div><div class="sew-keys"></div></div>';
    document.body.append(root);
    this.tag = root.querySelector('.sew-tag');
    this.stageEl = root.querySelector('.sew-stage');
    this.stageEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-try]'), r = this.local;
      if (!b || !r?.tried) return;
      if (b.dataset.try === 'keep') this.press();
      else r.dropped = true;
      this.tryStage(false);
    });
    this.bar = root.querySelector('.sew-bar');
    this.clear = root.querySelector('.sew-clear');
    this.boxes = root.querySelector('.sew-boxes');
    this.pieces = root.querySelector('.sew-pieces');
    this.keys = root.querySelector('.sew-keys');
    root.querySelector('.sew-shelf').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || this.local) return;
      if (b.dataset.box) this.openBox(b.dataset.box);
      else if (b.dataset.g) this.pickGroup(b.dataset.g, b);
    });
    this.tag.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const list = this.group(this.tag.dataset.g);
      if (b.dataset.act === 'wear') this.wear(list.find((x) => x.u === b.dataset.u));
      else this.sellCopies(b.dataset.act === 'spares' ? this.spares(list) : list.filter((x) => x.u === b.dataset.u));
      if (this.group(this.tag.dataset.g).length) this.pickGroup(this.tag.dataset.g);
      else this.tag.hidden = true;
    });
    this.keys.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (b?.dataset.act === 'again') this.again();
      else if (b) this.press();
    });
  }

  show(on) {
    this.open = on;
    this.tag.hidden = true;
    if (!on && this.local?.tried) this.local.dropped = true;
    this.tryStage(on && !!this.local?.tried && !this.local.dropped);
    if (on) this.render();
  }

  /** Fills the shelf's canvases from the thumbnailer: each box as its parcel, each piece group as its cleanest (or worn) copy. */
  shoot() {
    const shot = (object, view) => {
      object.userData.dispose = () => object.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      return { object, view };
    };
    for (const cv of this.root.querySelectorAll('canvas[data-shot]')) {
      const [kind, id] = cv.dataset.shot.split(':');
      if (kind === 'box') this.shots.want(cv, cv.dataset.shot, () => shot(makeParcel(id).group, { yaw: 0.55, elev: 0.45, pad: 1.02 }));
      const x = kind === 'piece' && economy().closet?.pieces.find((y) => y.u === id), p = x && PIECE[x.id];
      if (p) this.shots.want(cv, cv.dataset.shot, () => {
        const m = this.ctx.pieceModel?.(p, x);
        return m ? { object: m, view: { yaw: 0.5, elev: 0.22, pad: 1.08, back: p.slot === 'bag' } } : shot(standInModel(p, x), { yaw: 0.3, elev: 0.2 });
      });
    }
  }

  count(id) {
    return items().filter((e) => e.k === 'box' && e.id === id).length;
  }

  /** Owned pieces by item and variant, cleanest copy first. */
  groups() {
    return grouped(economy().closet?.pieces || []);
  }

  group(key) {
    return this.groups().get(key) || [];
  }

  worn(x) {
    return this.ctx.fit?.()[PIECE[x.id].slot]?.[4] === x.u;
  }

  /** Every copy in a group but the one you keep: the worn one, else the cleanest. */
  spares(list) {
    const keep = list.find((x) => this.worn(x)) || list[0];
    return list.filter((x) => x !== keep);
  }

  render() {
    const boxes = new Map();
    for (const e of items()) if (e.k === 'box' && BOX[e.id]) boxes.set(e.id, (boxes.get(e.id) || 0) + 1);
    const order = (id) => TIER_ORDER.indexOf(BOX[id].tier) * 100 + THEME_ORDER.indexOf(BOX[id].theme);
    const html = [...boxes].sort((a, b) => order(a[0]) - order(b[0])).map(([id, n]) => {
      const box = BOX[id], tier = TIERS.find((k) => k.key === box.tier)?.name.trim() || '', theme = box.name.slice(0, box.name.length - tier.length).trim();
      return '<button type="button" class="sew-box" data-tier="' + esc(box.tier) + '" data-box="' + esc(id) + '" title="' + esc(box.name) + '"><canvas width="144" height="144" data-shot="box:' + esc(id) + '"></canvas>' + (n > 1 ? '<i>×' + n + '</i>' : '') + '<span><b>' + esc(theme) + '</b><small>' + esc(tier) + '</small></span><em>Open</em></button>';
    });
    this.boxes.innerHTML = html.join('') || '<span class="sew-empty">No boxes</span>';
    const groups = [...this.groups()].sort(([, a], [, b]) => PIECE[b[0].id].band - PIECE[a[0].id].band || PIECE[a[0].id].name.localeCompare(PIECE[b[0].id].name));
    this.pieces.innerHTML = groups.map(([key, list]) => {
      const x = list.find((y) => this.worn(y)) || list[0], p = PIECE[x.id];
      return '<button type="button" class="sew-piece' + (list.some((y) => this.worn(y)) ? ' on' : '') + '" data-g="' + esc(key) + '" style="--band:' + BANDS[p.band].color + '" title="' + esc(pieceName(p, x.c)) + '"><canvas width="144" height="144" data-shot="piece:' + x.u + '"></canvas>' + (list.length > 1 ? '<i>×' + list.length + '</i>' : '') + '</button>';
    }).join('');
    this.pieces.hidden = !groups.length;
    if (!this.tag.hidden && !this.group(this.tag.dataset.g).length) this.tag.hidden = true;
    this.shoot();
    this.root.classList.toggle('busy', !!this.local);
    this.hint();
  }

  hint() {
    const r = this.local, btn = (act, keys, text) => '<button type="button" data-act="' + act + '">' + (TOUCH ? '' : keys + ' ') + text + '</button>';
    const more = this.lastBox && (!r || r.phase === 'reveal') ? this.count(this.lastBox) : 0;
    let h = '';
    if (r?.phase === 'roll' && this.seen.opens >= SKIP_AFTER) h = btn('press', K.hint('interact'), 'Skip');
    else if (r?.phase === 'reveal' && this.ctx.tryOn && r.got) h = btn('press', K.hint('interact'), r.tried ? 'Keep' : 'Try on');
    if (more) h += btn('again', K.hint('jump'), 'Open another <i>×' + more + '</i>');
    if (this.keys.innerHTML !== h) this.keys.innerHTML = h;
    this.bar.hidden = !!r && !h;
  }

  market() {
    return this.ctx.market?.() || null;
  }

  /** The copy picker over a group: each copy's wear and value, with Wear, and Sell at a shopkeeper. */
  pickGroup(key, el) {
    const list = this.group(key), m = this.market();
    if (!list.length) return;
    const p = PIECE[list[0].id], price = (x) => piecePrice(p, x.w, x.c);
    const rows = list.map((x) => {
      const on = this.worn(x), wb = wearBand(x.w);
      return '<li' + (on ? ' class="on"' : '') + '><i class="sew-wear" data-w="' + wb + '">' + WEAR[wb].name + '</i><small>' + x.w.toFixed(3) + '</small>'
        + '<button type="button" data-act="wear" data-u="' + x.u + '">' + (on ? 'Take off' : 'Wear') + '</button>'
        + (m ? '<button type="button" data-act="sell" data-u="' + x.u + '">Sell · ' + money(price(x)) + '</button>' : '<span>' + money(price(x)) + '</span>') + '</li>';
    });
    const spares = m && list.length > 1 ? '<div class="sew-acts"><button type="button" data-act="spares">Sell spares · ' + money(this.spares(list).reduce((s, x) => s + price(x), 0)) + '</button></div>' : '';
    this.tag.innerHTML = '<b style="color:' + BANDS[p.band].color + '">' + esc(pieceName(p, list[0].c)) + '</b><span>' + BANDS[p.band].name + (list.length > 1 ? ' · ×' + list.length : '') + '</span><ul class="sew-copies">' + rows.join('') + '</ul>' + spares;
    this.tag.dataset.g = key;
    if (el) {
      const r = el.getBoundingClientRect();
      this.tag.style.left = r.left + r.width / 2 + 'px';
      this.tag.style.top = r.top + 'px';
    }
    this.tag.hidden = false;
  }

  /** Wears one copy, or takes it off when it is the one worn. */
  wear(x) {
    if (!x || !this.ctx.wear) return;
    const fit = this.ctx.fit(), slot = PIECE[x.id].slot;
    this.ctx.wear(this.worn(x) ? takeOff(fit, slot) : wearPiece(fit, [x.id, x.c ?? null, x.w, x.s, x.u]));
  }

  /** Sells copies to the shopkeeper you're at; a worn one comes off first. */
  sellCopies(list) {
    const m = this.market();
    if (!m || !list.length) return;
    const r = sellPieces(m.shop.id, list.map((x) => x.u), list.some((x) => this.worn(x)));
    if (!r.ok) return;
    const name = pieceName(PIECE[list[0].id], list[0].c);
    m.shop.stall?.ring(r.c, (list.length > 1 ? list.length + ' × ' : '') + name);
    this.ctx.toast?.('Sold ' + (list.length > 1 ? list.length + ' × ' : '') + name + ' for ' + money(r.c), 2200);
    this.ctx.sound?.chime?.([660, 880, 1046]);
  }

  press() {
    const r = this.local;
    if (!r) return false;
    if (r.phase === 'roll' && this.seen.opens >= SKIP_AFTER) r.reel.skip();
    else if (r.phase === 'reveal' && this.ctx.tryOn && r.got) {
      if (r.tried) r.keep = true;
      else {
        r.tried = true;
        this.ctx.tryOn(PIECE[r.got.id], r.got);
        this.tryStage(true);
        const e = this.fx.burst(this.bodyAt(r.av, _v.set(0, 1, 0)), this.ground(r.av), Math.max(2, PIECE[r.got.id].band));
        e.rays.visible = e.ring.visible = e.beam.visible = false;
      }
    } else return false;
    this.hint();
    return true;
  }

  /** The try-on stage beside the kit: the look with the new piece on, to turn, pose and relight. */
  tryStage(on) {
    if (on) {
      this.stage ??= new Stage({ tip: this.ctx.tip });
      this.stageEl.prepend(this.stage.el);
      this.stage.setLook(this.ctx.avatar.look);
    }
    this.stageEl.hidden = !on;
    this.stage?.show(on);
  }

  onKey(e) {
    if (e.repeat) return false;
    if (K.is(e, 'jump')) return this.again();
    if (!K.is(e, 'interact')) return false;
    this.press();
    return true;
  }

  /** Opens the next box like the last one opened, cutting the current reveal short. */
  again() {
    const id = this.lastBox, run = this.local;
    if (!id || !this.count(id) || (run && run.phase !== 'reveal')) return false;
    if (run) {
      if (run.tried && !run.keep) run.dropped = true;
      this.end(run);
    }
    this.openBox(id, true);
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

  /** Keeps the roll's or the revealed piece's screen box in the kit's clear area, so guided tips stay off it. */
  clearArea(run) {
    const objs = run?.phase === 'roll' ? [run.reel.root] : run?.phase === 'reveal' ? [run.model, run.plate] : [];
    _box.makeEmpty();
    for (const o of objs) _box.expandByObject(o);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (!_box.isEmpty()) for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(this.ctx.camera);
      if (_v.z > 1) continue;
      x0 = Math.min(x0, _v.x), x1 = Math.max(x1, _v.x), y0 = Math.min(y0, _v.y), y1 = Math.max(y1, _v.y);
    }
    this.clear.hidden = !(x1 > x0);
    if (this.clear.hidden) return;
    const W = innerWidth, H = innerHeight, s = this.clear.style;
    s.left = ((x0 + 1) / 2) * W + 'px';
    s.top = ((1 - y1) / 2) * H + 'px';
    s.width = ((x1 - x0) / 2) * W + 'px';
    s.height = ((y1 - y0) / 2) * H + 'px';
  }

  // Runs: one local, and one per remote player replaying a 'sewopen'

  bodyAt(av, local) {
    return av.body.localToWorld(_w.copy(local));
  }

  ground(av) {
    return av.root.position.y;
  }

  openBox(id, quick = false) {
    const it = items().find((e) => e.k === 'box' && e.id === id);
    if (!it || this.local) return;
    this.lastBox = id;
    const run = this.start({ av: this.ctx.avatar, local: true, box: id, quick, seed: Math.floor(Math.random() * 2 ** 31) });
    this.render();
    request({ t: 'open', u: it.u }).then((r) => {
      if (this.local !== run) return;
      if (!r.ok) return this.fail(run, r.err === 'offline' ? 'Opening needs a connection' : r.err === 'full' ? 'Your closet is full' : 'Could not open that box');
      const { piece, copies } = r.out;
      run.got = { id: piece.id, c: piece.c, w: piece.w, s: piece.s, u: piece.u, copies };
      this.ctx.net?.send('sewopen', { k: 'open', box: id, id: piece.id, c: piece.c, w: piece.w, s: piece.s, won: true, roll: run.seed, ...(quick ? { q: true } : {}) });
    });
  }

  fail(run, text) {
    this.ctx.toast?.(text, 2200);
    this.phase(run, 'refold');
  }

  start(o) {
    const run = { ...o, t: 0, phase: 'unwrap', w: 0 };
    run.parcel = makeParcel(run.box);
    if (run.local) {
      this.prop.remove(this.tin);
      this.prop.add(run.parcel.group);
    }
    if (run.quick) {
      run.t = UNWRAP;
      run.parcel.set(1, 1);
    } else this.fx.unwrap(this.bodyAt(run.av, HANDS));
    if (run.local) this.local = run;
    return run;
  }

  phase(run, p) {
    run.phase = p;
    run.t = 0;
    if (p === 'roll') {
      run.reel = this.reel();
      run.reel.taken = true;
      run.reel.start(run.box, run.seed, run.got);
    }
    if (p === 'reveal') this.reveal(run);
    if (run.local) this.render();
  }

  reveal(run) {
    const p = PIECE[run.got.id];
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    run.model = this.ctx.pieceModel?.(p, run.got) || standInModel(p, run.got);
    run.plate = nameplate(p, run.got);
    run.plate.material.opacity = 0;
    this.ctx.scene.add(run.model, run.plate);
    const at = this.bodyAt(run.av, FRONT), chroma = !!p.chroma && Number.isInteger(run.got.c);
    run.burst = this.fx.burst(at, this.ground(run.av), p.band, { chroma, local: run.local });
    this.fx.reveal(at, p.band, chroma);
    run.gate?.settle();
    if (run.local) {
      this.seen.opens++;
      store.set('sew', this.seen);
      if (run.got.copies > 1) this.ctx.tip?.('copies');
      if (p.band >= 3) this.ctx.chat?.system('You unwrapped ' + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, run.got.c) + '!');
    }
  }

  end(run) {
    run.done = true;
    run.gate?.settle();
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    for (const o of [run.model, run.plate]) {
      if (!o) continue;
      o.removeFromParent();
      o.userData.dispose?.();
    }
    if (run.local) {
      if (run.tried) this.ctx.endTryOn?.(!!run.keep);
      this.tryStage(false);
      this.prop.remove(run.parcel.group);
      this.prop.add(this.tin);
      this.local = null;
      if (this.open) this.render();
    } else if (run.av.prop === run.parcel.group) run.av.detachFromHands();
    run.parcel.group.traverse((o) => o.geometry?.dispose());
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
      if (t >= UNWRAP && run.got) this.phase(run, 'roll');
    } else if (run.phase === 'refold') {
      run.parcel.set(1 - smooth(t, 0, 0.6), 0);
      if (t > 0.7) this.end(run);
    } else if (run.phase === 'roll') {
      run.reel.update(dt, this.bodyAt(av, HANDS).add(_v.set(0, 0.72, 0)), this.ctx.camera);
      if (run.reel.done) this.phase(run, 'reveal');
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
    net.on('sewopen', (d, id, peer) => {
      const got = this.check(d);
      if (!got || !peer) return;
      const now = performance.now();
      if (now - (this.from.get(id) || 0) < THROTTLE) return;
      this.from.set(id, now);
      const p = got.id && PIECE[got.id], gate = new Reveal().open(LANDS);
      if (p.band >= 3) gate.after(() => this.ctx.chat?.system((peer.name || 'Player') + ' unwrapped ' + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, got.c) + '!'));
      const av = this.ctx.players?.entries?.get(id)?.avatar;
      if (!av?.root?.visible) return;
      const old = this.remote.get(id);
      if (old && !old.done) this.end(old);
      this.remote.set(id, this.start({ av, box: d.box, seed: got.roll, got: got.piece, quick: d.q === true, gate }));
    });
  }

  /** A peer's 'sewopen', checked against the catalog. Returns { piece, roll } or null. */
  check(d) {
    if (!d || typeof d !== 'object' || d.k !== 'open') return null;
    const roll = Number.isInteger(d.roll) && d.roll >= 0 && d.roll < 2 ** 31 ? d.roll : null;
    const box = BOX[d.box], p = PIECE[d.id];
    if (roll == null || !box || !p || p.box !== (box.theme ?? box.id)) return null;
    const c = p.chroma ? (Number.isInteger(d.c) && d.c >= 0 && d.c < p.chroma.length ? d.c : 0) : undefined;
    const w = Number.isFinite(d.w) ? Math.min(1, Math.max(0, d.w)) : 0.5, s = Number.isInteger(d.s) ? Math.min(999, Math.max(0, d.s)) : 0;
    return { piece: { id: p.id, c, w, s }, roll, id: p.id, c };
  }

  update(dt) {
    this.time += dt;
    const runs = [...(this.local ? [this.local] : []), ...this.remote.values()];
    for (const run of runs) if (!run.done) this.step(run, dt);
    for (const [id, run] of this.remote) if (run.done) this.remote.delete(id);
    if (runs.length || this.fx.pool.some((e) => e.on)) this.fx.listen(this.ctx.camera);
    this.fx.update(dt, this.ctx.camera, this.time);
    this.fx.applyShake(this.ctx.camera);
    if (this.local && this.open) this.hint();
    this.clearArea(this.local);
  }
}
