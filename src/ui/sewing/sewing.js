// The sewing kit (K): a held object with a strip of the boxes you carry and your cloth spools. Opening a box plays
// it out in your hands: the parcel's string snaps, the paper unfolds, a roll spins above it and lands on the
// piece the server rolled, and the piece rises with its band's effects and a nameplate for 6 s. Patchwork lays 20
// cloth of one band in a ring around you, a needle stitches round it, and the server decides. Each result is sent
// to players nearby as 'sewopen', who replay the same roll on your avatar. The garment builder and try-on come in
// through ctx (pieceModel, tryOn, endTryOn); without them a piece shows as a swatch card and try-on is off.
// After a reveal, "Open another" (jump key or tap) opens the next box of that kind with the parcel already open.
import * as THREE from 'three';
import { BANDS, BOX, PIECE, WEAR, TIERS, THEMES, wearBand, pieceName } from '../../player/cosmeticdata.js';
import { PATCH, patchOdds } from '../../economy/closet.js';
import { clothPrice } from '../../economy/prices.js';
import { shopTags, shopMod, satOf, GLUT } from '../../economy/actions.js';
import { items, onBag, sellCloth } from '../../economy/inventory.js';
import { economy, onEconomy, request } from '../../net/ledger.js';
import { money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { store } from '../../core/store.js';
import { TOUCH } from '../../core/quality.js';
import { Thumbs } from '../../render/dressroom.js';
import { Stage } from '../stage.js';
import { SewFx } from './sewfx.js';
import { Reel, mulberry } from './reel.js';
import { makeParcel, makeTin, makeSpool, standInModel, frayTexture } from './sewmodels.js';

const UNWRAP = 1.2, REVEAL = 6, RISE = 0.8, FILL = 1, STITCH = 2.6, PULL = 0.6, BLOW = 1.6, THROTTLE = 4000, SKIP_AFTER = 3;
const HANDS = new THREE.Vector3(0, 1.26, 0.38), FRONT = new THREE.Vector3(0, 1.35, 0.85), RING_R = 0.9, CHEST = 1.35, MODELS = 64;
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

/** The nameplate over a revealed piece: name, a strip in its band colour and its wear. */
function nameplate(p, got, cloth) {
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
    g.fillText([band.name, wearName(got.w), cloth ? 'Cloth' : ''].filter(Boolean).join(' · '), w / 2, 98, w - 30);
  }, 0.8);
}

function oddsRing(p, band) {
  return sprite(256, 256, (g, w) => {
    const c = w / 2;
    g.lineWidth = 22;
    g.strokeStyle = 'rgba(14, 18, 26, 0.55)';
    g.beginPath();
    g.arc(c, c, 96, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = BANDS[band].color;
    g.beginPath();
    g.arc(c, c, 96, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    g.stroke();
    g.fillStyle = '#fff';
    g.font = '800 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(Math.round(p * 100) + '%', c, c + 4);
  }, 0.5);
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
    this.fray = frayTexture();
    this.swatchSets = [];
    this.thread = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 81 }, (_, i) => new THREE.Vector3(Math.cos((i / 80) * Math.PI * 2) * RING_R, 0, Math.sin((i / 80) * Math.PI * 2) * RING_R))), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    this.needle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.002, 0.2, 6).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d8dde4', metalness: 0.9, roughness: 0.25 }));
    this.thread.visible = this.needle.visible = false;
    this.thread.frustumCulled = false;
    ctx.scene.add(this.thread, this.needle);
    this.build();
    onBag((list, it) => {
      if (it?.k === 'box') ctx.tip?.('sewing');
      if (this.open) this.render();
    });
    let cloth = economy().closet?.cloth;
    onEconomy((s) => {
      if (s.closet?.cloth === cloth) return;
      cloth = s.closet?.cloth;
      if (this.open) this.render();
    });
    this.attachNet(ctx.net);
  }

  get materials() {
    return [...this.fx.materials, ...this.reel().materials, this.needle.material, this.thread.material];
  }

  /** Whether the local player is mid-open or on the mat. */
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

  swatches() {
    let set = this.swatchSets.find((s) => !s.taken);
    if (!set) {
      const geo = new THREE.PlaneGeometry(0.2, 0.2);
      set = { list: Array.from({ length: PATCH.n }, () => new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.fray, alphaTest: 0.3, transparent: true, side: THREE.DoubleSide, roughness: 0.95 }))) };
      for (const m of set.list) {
        m.visible = false;
        this.ctx.scene.add(m);
      }
      this.swatchSets.push(set);
    }
    set.taken = true;
    return set;
  }

  // The kit's strip

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'sew-kit';
    root.innerHTML = '<div class="sew-stage" hidden><div class="sew-try"><button type="button" data-try="keep">Keep</button><button type="button" data-try="back">Put back</button></div></div><div class="sew-tag" hidden></div><div class="sew-clear" data-tip-clear hidden></div><div class="sew-bar" data-tip-clear><div class="sew-shelf"><b>Sewing kit</b><div class="sew-boxes"></div><div class="sew-spools"></div></div><div class="sew-keys"></div></div>';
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
    this.spools = root.querySelector('.sew-spools');
    this.keys = root.querySelector('.sew-keys');
    root.querySelector('.sew-shelf').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || this.local) return;
      if (b.dataset.box) this.openBox(b.dataset.box);
      else if (b.dataset.band) this.pickSpool(+b.dataset.band, b);
    });
    this.tag.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const band = +this.tag.dataset.band;
      this.tag.hidden = true;
      if (b.dataset.act === 'stitch') this.fill(band);
      else this.sell(band, b.dataset.act === 'all');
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
    if (on) return this.render();
    if (this.local?.phase === 'ready') this.cancel();
  }

  /** Fills the shelf's canvases from the thumbnailer: each box as its parcel, each band as its spool. */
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
      this.shots.want(cv, cv.dataset.shot, () => (kind === 'box' ? shot(makeParcel(id).group, { yaw: 0.55, elev: 0.45, pad: 1.02 }) : shot(makeSpool(+id), { yaw: 0.3, elev: 0.25 })));
    }
  }

  count(id) {
    return items().filter((e) => e.k === 'box' && e.id === id).length;
  }

  cloth(band) {
    return (economy().closet?.cloth || []).filter((x) => x.b === band).sort((a, b) => a.w - b.w || a.u - b.u);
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
    const spools = [];
    for (let b = 0; b < BANDS.length; b++) {
      const n = this.cloth(b).length;
      if (n) spools.push('<button type="button" class="sew-spool" data-band="' + b + '" title="' + BANDS[b].name + ' cloth"><canvas width="144" height="144" data-shot="spool:' + b + '"></canvas><i style="color:' + BANDS[b].color + '">' + n + '</i></button>');
    }
    this.spools.innerHTML = spools.join('');
    this.spools.hidden = !spools.length;
    this.shoot();
    this.root.classList.toggle('busy', !!this.local);
    this.hint();
  }

  hint() {
    const r = this.local, btn = (act, keys, text) => '<button type="button" data-act="' + act + '">' + (TOUCH ? '' : keys + ' ') + text + '</button>';
    const more = this.lastBox && (!r || (r.kind === 'open' && r.phase === 'reveal')) ? this.count(this.lastBox) : 0;
    let h = '';
    if (r?.phase === 'roll' && this.seen.opens >= SKIP_AFTER) h = btn('press', K.hint('interact'), 'Skip');
    else if (r?.phase === 'ready') h = btn('press', K.hint('interact'), 'Stitch');
    else if (r?.phase === 'reveal' && this.ctx.tryOn && r.got && !r.cloth) h = btn('press', K.hint('interact'), r.tried ? 'Keep' : 'Try on');
    if (more) h += btn('again', K.hint('jump'), 'Open another <i>×' + more + '</i>');
    if (this.keys.innerHTML !== h) this.keys.innerHTML = h;
    this.bar.hidden = !!r && !h;
  }

  market() {
    return this.ctx.market?.() || null;
  }

  quote(band, list) {
    const m = this.market();
    if (!m) return 0;
    const mod = shopMod(m.shop, shopTags(m.h, m.wet));
    let n = satOf(economy().shops, m.shop.id, 'cloth:' + band, Date.now());
    return list.reduce((sum, x) => sum + Math.max(1, Math.round(clothPrice(band, x.w) * mod * Math.max(GLUT.floor, 1 / (1 + GLUT.slope * n++)))), 0);
  }

  pickSpool(band, el) {
    const list = this.cloth(band), m = this.market(), worst = [...list].reverse();
    const acts = [];
    if (band < BANDS.length - 1) acts.push('<button type="button" data-act="stitch"' + (list.length >= PATCH.n ? '' : ' disabled') + '>Stitch ' + PATCH.n + '</button>');
    if (m) {
      acts.push('<button type="button" data-act="one">Sell 1 · ' + money(this.quote(band, worst.slice(0, 1))) + '</button>');
      if (list.length > 1) acts.push('<button type="button" data-act="all">Sell all · ' + money(this.quote(band, worst)) + '</button>');
    }
    this.tag.innerHTML = '<b style="color:' + BANDS[band].color + '">' + BANDS[band].name + ' cloth</b><span>×' + list.length + '</span><div class="sew-acts">' + acts.join('') + '</div>';
    this.tag.dataset.band = band;
    const r = el.getBoundingClientRect();
    this.tag.style.left = r.left + r.width / 2 + 'px';
    this.tag.style.top = r.top + 'px';
    this.tag.hidden = false;
  }

  sell(band, all) {
    const m = this.market(), list = [...this.cloth(band)].reverse().slice(0, all ? undefined : 1);
    if (!m || !list.length) return;
    const r = sellCloth(m.shop.id, list.map((x) => x.u), m.h, m.wet);
    if (!r.ok) return;
    this.ctx.toast?.('Sold ' + (list.length > 1 ? list.length + ' × ' : '') + BANDS[band].name.toLowerCase() + ' cloth for ' + money(r.c), 2200);
    this.ctx.sound?.chime?.([660, 880, 1046]);
  }

  press() {
    const r = this.local;
    if (!r) return false;
    if (r.phase === 'roll' && this.seen.opens >= SKIP_AFTER) r.reel.skip();
    else if (r.phase === 'ready') this.stitch();
    else if (r.phase === 'reveal' && this.ctx.tryOn && r.got && !r.cloth) {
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
    if (!id || !this.count(id) || (run && (run.kind !== 'open' || run.phase !== 'reveal'))) return false;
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
    const run = this.start({ kind: 'open', av: this.ctx.avatar, local: true, box: id, quick, seed: Math.floor(Math.random() * 2 ** 31) });
    this.render();
    request({ t: 'open', u: it.u }).then((r) => {
      if (this.local !== run) return;
      if (!r.ok) return this.fail(run, r.err === 'offline' ? 'Opening needs a connection' : r.err === 'full' ? 'Your closet is full' : 'Could not open that box');
      const { piece, cloth, swapped } = r.out;
      run.cloth = !!cloth && !swapped;
      run.got = { id: piece.id, c: piece.c, w: run.cloth ? cloth.w : piece.w, s: piece.s, u: piece.u };
      this.ctx.net?.send('sewopen', { k: 'open', box: id, id: piece.id, c: piece.c, w: run.got.w, s: piece.s, won: true, roll: run.seed, ...(quick ? { q: true } : {}) });
    });
  }

  fill(band) {
    const list = this.cloth(band).slice(0, PATCH.n);
    if (list.length < PATCH.n || this.local || band >= BANDS.length - 1) return;
    this.ctx.tip?.('patchwork');
    this.start({ kind: 'patch', av: this.ctx.avatar, local: true, band, list, p: patchOdds(list), seed: Math.floor(Math.random() * 2 ** 31) });
    this.render();
  }

  stitch() {
    const run = this.local;
    if (run?.phase !== 'ready') return;
    this.phase(run, 'stitch');
    request({ t: 'patch', us: run.list.map((x) => x.u) }).then((r) => {
      if (this.local !== run) return;
      if (!r.ok) return this.fail(run, r.err === 'offline' ? 'Stitching needs a connection' : 'Could not stitch that cloth');
      const o = r.out;
      run.won = o.won;
      run.kept = new Set(o.kept || []);
      if (o.won) {
        run.cloth = !!o.cloth && !o.swapped;
        run.got = { id: o.piece.id, c: o.piece.c, w: run.cloth ? o.cloth.w : o.piece.w, s: o.piece.s, u: o.piece.u };
      }
      run.answered = true;
      this.ctx.net?.send('sewopen', { k: 'patch', b: run.band, won: o.won, ...(o.won ? { id: run.got.id, c: run.got.c, w: run.got.w, s: run.got.s } : {}), roll: run.seed });
    });
  }

  cancel() {
    const run = this.local;
    if (run?.phase === 'ready') this.phase(run, 'back');
  }

  fail(run, text) {
    this.ctx.toast?.(text, 2200);
    this.phase(run, run.kind === 'open' ? 'refold' : 'back');
  }

  start(o) {
    const run = { ...o, t: 0, phase: o.kind === 'open' ? 'unwrap' : 'fill', w: 0 };
    if (run.kind === 'open') {
      run.parcel = makeParcel(run.box);
      if (run.local) {
        this.prop.remove(this.tin);
        this.prop.add(run.parcel.group);
      }
      if (run.quick) {
        run.t = UNWRAP;
        run.parcel.set(1, 1);
      } else this.fx.unwrap(this.bodyAt(run.av, HANDS));
    } else {
      run.set = this.swatches();
      const tint = new THREE.Color(), grey = new THREE.Color('#b9b4aa'), rand = mulberry(run.seed);
      run.set.list.forEach((m, i) => {
        const w = run.list ? run.list[i].w : rand();
        tint.set(BANDS[run.band].color).lerp(grey, Math.min(1, w) * 0.65);
        m.material.color.copy(tint);
        m.material.alphaTest = 0.22 + Math.min(1, w) * 0.45;
        m.material.opacity = 1;
        m.visible = true;
        m.userData.w = w;
      });
    }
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
    if (p === 'ready') run.odds = oddsRing(run.p, run.band + 1);
    if (p === 'stitch') {
      this.thread.material.color.set(BANDS[run.band + 1].color);
      run.ownsThread = true;
    }
    if (p === 'lost') this.fx.fail(this.bodyAt(run.av, _v.set(0, CHEST, 0)));
    if (run.odds && !run.odds.parent) this.ctx.scene.add(run.odds);
    if (run.local) this.render();
  }

  reveal(run) {
    const p = PIECE[run.got.id];
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    run.model = this.ctx.pieceModel?.(p, run.got) || standInModel(p, run.got);
    run.plate = nameplate(p, run.got, run.cloth);
    run.plate.material.opacity = 0;
    this.ctx.scene.add(run.model, run.plate);
    const at = this.bodyAt(run.av, FRONT), chroma = !!p.chroma && Number.isInteger(run.got.c);
    run.burst = this.fx.burst(at, this.ground(run.av), p.band, { chroma, local: run.local });
    this.fx.reveal(at, p.band, chroma);
    if (run.local) {
      this.seen.opens++;
      store.set('sew', this.seen);
      if (run.cloth) this.ctx.tip?.('cloth');
      if (p.band >= 3) this.ctx.chat?.system('You ' + (run.kind === 'open' ? 'unwrapped ' : 'stitched ') + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, run.got.c) + '!');
    }
  }

  end(run) {
    run.done = true;
    run.reel?.stop();
    if (run.reel) run.reel.taken = false;
    for (const o of [run.model, run.plate, run.odds]) {
      if (!o) continue;
      o.removeFromParent();
      o.userData.dispose?.();
    }
    if (run.set) {
      for (const m of run.set.list) m.visible = false;
      run.set.taken = false;
    }
    if (run.ownsThread) this.thread.visible = this.needle.visible = false;
    if (run.local) {
      if (run.tried) this.ctx.endTryOn?.(!!run.keep);
      this.tryStage(false);
      if (run.parcel) {
        this.prop.remove(run.parcel.group);
        this.prop.add(this.tin);
      }
      this.local = null;
      if (this.open) this.render();
    } else if (run.parcel && run.av.prop === run.parcel.group) run.av.detachFromHands();
    run.parcel?.group.traverse((o) => o.geometry?.dispose());
  }

  step(run, dt) {
    run.t += dt;
    if (run.tried && !run.keep && !run.dropped && run.phase === 'reveal') run.t = Math.min(run.t, REVEAL - 0.7);
    const av = run.av, t = run.t;
    if (run.parcel && !run.local) {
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
      const from = (run.parcel ? this.bodyAt(av, HANDS) : this.bodyAt(av, _v.set(0, CHEST, 0))).clone(), to = this.bodyAt(av, FRONT).clone(), k = smooth(t, 0, RISE), cam = this.ctx.camera.position;
      run.model.position.copy(from.lerp(to, k));
      run.model.position.y += Math.sin(t * 1.6) * 0.03 * k;
      run.model.rotation.set(0, Math.atan2(cam.x - to.x, cam.z - to.z) + Math.sin(t * 0.9) * 0.5 + (1 - k) * Math.PI * 2, 0);
      run.model.scale.setScalar(0.3 + 0.7 * k);
      run.plate.position.copy(to).y += 0.9;
      run.plate.material.opacity = smooth(t, 0.5, 0.9) * (1 - smooth(t, REVEAL - 0.5, REVEAL));
      this.fx.follow(run.burst, to, this.ground(av));
      if (t >= REVEAL) this.end(run);
    } else this.stepMat(run, dt);
  }

  ringAt(av, i, spin) {
    const a = (i / PATCH.n) * Math.PI * 2 + spin;
    return this.bodyAt(av, _v.set(Math.cos(a) * RING_R, CHEST + Math.sin(this.time * 2 + i) * 0.02, Math.sin(a) * RING_R)).clone();
  }

  stepMat(run, dt) {
    const av = run.av, t = run.t, kit = this.bodyAt(av, HANDS).clone(), center = this.bodyAt(av, _v.set(0, CHEST, 0)).clone();
    const yaw = av.body.getWorldQuaternion(new THREE.Quaternion());
    const spin = this.time * 0.15;
    if (run.odds) {
      run.odds.position.copy(this.bodyAt(av, _v.set(0, 2.3, 0)));
      run.odds.material.opacity = run.phase === 'ready' || run.phase === 'stitch' ? 1 : 1 - smooth(t, 0, 0.3);
    }
    run.set.list.forEach((m, i) => {
      const ring = this.ringAt(av, i, spin);
      let k = 1;
      if (run.phase === 'fill') {
        k = smooth(t, i * 0.025, FILL * 0.6 + i * 0.025);
        const a = (1 - k) * 4;
        m.position.copy(kit).lerp(ring, k).add(_v.set(Math.cos(a + i) * (1 - k) * 0.2, 0, Math.sin(a + i) * (1 - k) * 0.2));
      } else if (run.phase === 'back' || (run.phase === 'lost' && run.kept?.has(run.list?.[i]?.u ?? -1)) || (run.phase === 'lost' && !run.list && i < PATCH.keep)) {
        k = 1 - smooth(t, i * 0.02, 0.6 + i * 0.02);
        m.position.copy(kit).lerp(ring, k);
      } else if (run.phase === 'lost') {
        const out = ring.clone().sub(center).setY(0).normalize();
        m.position.copy(ring).addScaledVector(out, t * t * 2.2).add(_v.set(0, t * 1.2, 0));
        m.material.alphaTest = Math.min(0.99, 0.3 + t * 0.5);
        m.rotation.x += dt * 6;
        k = 1 - smooth(t, 0.8, BLOW);
      } else if (run.phase === 'won') {
        k = 1 - smooth(t, i * 0.01, PULL);
        m.position.copy(kit).lerp(ring, k);
      } else m.position.copy(ring);
      if (run.phase !== 'lost') m.quaternion.copy(yaw).multiply(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 1, 0), -((i / PATCH.n) * Math.PI * 2 + spin) + Math.PI / 2));
      m.scale.setScalar(Math.max(0.01, k));
      m.visible = k > 0.02;
    });
    if (run.phase === 'stitch') {
      const k = Math.min(1, t / STITCH), lap = Math.floor(k * PATCH.n);
      this.thread.visible = this.needle.visible = true;
      this.thread.position.copy(this.bodyAt(av, _v.set(0, CHEST, 0)));
      this.thread.quaternion.copy(yaw);
      this.thread.rotation.y += spin;
      this.thread.geometry.setDrawRange(0, Math.floor(81 * k));
      const a = k * Math.PI * 2 + spin;
      this.needle.position.copy(this.bodyAt(av, _v.set(Math.cos(a) * RING_R, CHEST + Math.sin(t * 30) * 0.04, Math.sin(a) * RING_R)));
      this.needle.quaternion.copy(yaw).multiply(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 1, 0), -a));
      if (lap !== run.lap) {
        run.lap = lap;
        this.fx.stitch(this.needle.position);
      }
      if (k >= 1 && (run.answered || !run.local)) {
        this.thread.visible = this.needle.visible = false;
        this.phase(run, run.won ? 'won' : 'lost');
      }
    } else if (run.phase === 'fill' && t >= FILL) this.phase(run, run.local ? 'ready' : 'stitch');
    else if (run.phase === 'won' && t >= PULL) this.phase(run, 'reveal');
    else if ((run.phase === 'lost' && t >= BLOW) || (run.phase === 'back' && t >= 1)) this.end(run);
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
      const p = got.id && PIECE[got.id];
      if (p && p.band >= 3) this.ctx.chat?.system((peer.name || 'Player') + (d.k === 'open' ? ' unwrapped ' : ' stitched ') + article(p.band) + BANDS[p.band].name + ' ' + pieceName(p, got.c) + '!');
      const av = this.ctx.players?.entries?.get(id)?.avatar;
      if (!av?.root?.visible) return;
      const old = this.remote.get(id);
      if (old && !old.done) this.end(old);
      const run = d.k === 'open'
        ? this.start({ kind: 'open', av, box: d.box, seed: got.roll, got: got.piece, quick: d.q === true })
        : this.start({ kind: 'patch', av, band: d.b, seed: got.roll, won: !!d.won, got: got.piece });
      this.remote.set(id, run);
    });
  }

  /** A peer's 'sewopen', checked against the catalog. Returns { piece, roll } or null. */
  check(d) {
    if (!d || typeof d !== 'object' || (d.k !== 'open' && d.k !== 'patch')) return null;
    const roll = Number.isInteger(d.roll) && d.roll >= 0 && d.roll < 2 ** 31 ? d.roll : null;
    if (roll == null) return null;
    let p = null;
    if (d.k === 'open') {
      const box = BOX[d.box];
      p = PIECE[d.id];
      if (!box || !p || p.box !== (box.theme ?? box.id)) return null;
    } else {
      if (!Number.isInteger(d.b) || d.b < 0 || d.b >= BANDS.length - 1 || typeof d.won !== 'boolean') return null;
      if (!d.won) return { piece: null, roll };
      p = PIECE[d.id];
      if (!p || p.band !== d.b + 1) return null;
    }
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
