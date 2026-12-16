import * as THREE from 'three';
import { DECOR_PIECE, DECOR_PIECES, GRID, FINE, SCALE } from './decordata.js';
import { seat, fits, extent, pieceBoxes, wallAt, bedOf, decorCap, bearing, stockOf, stockExtent, stockFits, scaleOf, WALK } from './decorfit.js';
import { merge } from '../kit/clubkit.js';
import { placeDecor, clearDecor, buyPlaceDecor, stockAway } from '../../economy/home.js';
import { decorPrice } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { decorMaterials } from './roomlook.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { stat } from '../../core/stats.js';
import { DecorBar } from '../../ui/decorbar.js';
import { TOUCH } from '../../core/quality.js';
import { listPrints, addPrint, dropPrint } from '../../net/posters.js';
import { absorb, postersOpen } from '../../net/ledger.js';

// Decorating your own room (units.js) from the decor box or the phone's Decor app, with your pieces or the shop's (decordata.js,
// both in the box's tray, ui/decorbar.js): an edit mode, only
// inside your own unit's realm, where a ghost of the piece in hand follows the view on the 0.25 m grid, nudges off it by
// 0.05 m (up and down on a wall), turns either way in quarter turns, scales (decordata.js SCALE), stands on the surface
// under it and goes down where decorfit.js says it fits (the economy rules check the same, economy/actions.js decorplace).
// With nothing in hand, the view picks a piece that is out to pick up or pack away, a stock chair to put away, or the
// spot of one put away to bring it back. A piece you don't own yet can be tried (tryOn): its ghost goes in hand the same
// way, and putting it down buys it in one step (economy/actions.js decorbuyplace), so nothing is charged until it is placed.

/** How far (m) from the camera the view reaches into the room. */
const REACH = 6;
const WHY = { own: 'You own all the decor you can', funds: 'Not enough on your meal plan', blocked: 'Something is in the way', path: 'That blocks the way through', out: 'Too close to the wall', you: 'Step out of the way', full: 'The room holds no more', bed: 'No bed for it', locked: 'Your lease has ended', stack: 'That stack is full', prints: 'The walls hold no more prints', hung: 'That one is up already', under: 'Take what\'s on it off first' };
/** The nudge keys and buttons: which way each moves the piece in hand, as [across the view, into it]. */
const NUDGE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();

export class Decor {
  /** ctx: { units, camera, player, toast, sound, tips } */
  constructor(ctx) {
    this.ctx = ctx;
    this.editing = false;
    this.i = -1;
    this.trial = null;
    this.r = 0;
    this.k = 1;
    this.off = [0, 0];
    this.wy = null;
    this.stock = -1;
    this.spot = null;
    this.why = null;
    this.hover = -1;
    this.key = '';
    this.bar = new DecorBar();
    this.mat = decorMaterials().ghost;
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 2;
    this.esc = () => this.stop();
    const keys = [['decorPlace', () => this.use()], ['decorTurn', () => this.turn()], ['decorTurnBack', () => this.turn(-1)], ['decorNext', () => this.next()], ['decorStore', () => this.store()],
      ['decorSmaller', () => this.scale(-1), true], ['decorBigger', () => this.scale(1), true], ['decorUp', () => this.nudge('up'), true], ['decorDown', () => this.nudge('down'), true], ['decorLeft', () => this.nudge('left'), true], ['decorRight', () => this.nudge('right'), true]];
    addEventListener('keydown', (e) => {
      if (!this.editing || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      const hit = keys.find(([id]) => K.is(e, id));
      if (!hit) {
        if (this.bar.press(e, this.esc)) e.stopImmediatePropagation();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat || hit[2]) hit[1]();
    }, true);
    const locked = () => !!document.pointerLockElement;
    addEventListener('mousedown', (e) => {
      if (!this.editing || e.button !== 0 || !locked()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.use();
    }, true);
    addEventListener('click', (e) => {
      if (this.editing && e.button === 0 && locked()) e.stopImmediatePropagation();
    }, true);
  }

  get list() {
    return this.ctx.units.home?.decor || [];
  }

  /** Starts the edit mode in your own room, with piece i in hand (or the first one packed away when none is out). */
  start(i = -1) {
    const b = this.ctx.units.room;
    if (!this.ctx.units.inside || !b) return false;
    if (!this.editing) {
      this.editing = true;
      this.bar.home = b.unit?.id || '';
      pushEsc(this.esc);
      this.bar.show({ done: () => this.stop(), turn: () => this.turn(), turnback: () => this.turn(-1), smaller: () => this.scale(-1), bigger: () => this.scale(1), nudge: (dir) => this.nudge(dir), store: () => this.store(), next: () => this.next(), place: () => this.use(), pick: (id) => this.choose(id) });
      this.fill();
      this.ctx.tips?.show('decorbox', this.bar.dock);
    }
    b.group.add(this.ghost);
    if (i >= 0) this.take(i);
    else if (i === -1 && !this.list.some((e) => e.s != null)) this.next();
    return true;
  }

  /** Starts the edit mode with a piece you don't own in hand, bought only when it goes down. */
  tryOn(id) {
    if (!DECOR_PIECE[id] || !this.start(-2)) return false;
    this.take(-1);
    this.trial = id;
    return true;
  }

  /** A tray piece: your first one of it packed away, else a trial of it from the shop; a print of yours; or the print shelf. */
  choose(id) {
    if (id === 'print') return this.shelf();
    if (id.startsWith('print:')) return this.take(Number(id.slice(6)));
    if (id.startsWith('poster:')) return this.hang(id.slice(7));
    const i = this.list.findIndex((e) => e.id === id && e.s == null);
    if (i >= 0) this.take(i);
    else this.tryOn(id);
  }

  /**
   * The tray: your pieces packed away by kind with how many (each print on its own), then the whole shop with prices (not the Marketplace-only pieces), the
   * one in hand marked; and while the print shelf is open, your posters a print can show, the ones up ticked.
   */
  fill() {
    const packed = new Map(), prints = [];
    this.list.forEach((e, j) => {
      if (e.s != null || j === this.i || !DECOR_PIECE[e.id]) return;
      if (DECOR_PIECE[e.id].print) prints.push(['print:' + j, '', e.m ? e.poster + '/' + e.m : e.poster]);
      else packed.set(e.id, (packed.get(e.id) || 0) + 1);
    });
    const up = new Set(this.list.map((e) => e.poster).filter(Boolean));
    const shelf = this.posters?.map((p) => ['poster:' + p.id, up.has(p.id) ? '✓' : '+', p.id]) || null;
    const shop = [...(postersOpen() ? [['print', '', 'add']] : []), ...DECOR_PIECES.filter((p) => !p.store).map((p) => [p.id, '$' + decorPrice(p.id) / 100])];
    this.bar.fill([...[...packed].map(([id, n]) => [id, String(n)]), ...prints], shop, this.posters ? 'print' : this.i >= 0 && DECOR_PIECE[this.hand()?.id]?.print ? 'print:' + this.i : this.hand()?.id || null, shelf);
  }

  /** Opens or closes the print shelf: your posters (server/prints.js), each one a print can show. */
  async shelf() {
    if (this.posters) {
      this.posters = null;
      return this.fill();
    }
    const list = await listPrints();
    if (!this.editing) return;
    if (!list) return this.ctx.toast?.('Can\'t reach your posters now', 1800);
    if (!list.length) return this.ctx.toast?.('Pin a poster on campus first', 2000);
    this.posters = list;
    this.fill();
    this.ctx.tips?.show('prints', this.bar.dock);
  }

  /** Hangs a print of poster `id` in hand, packed away first; one already up comes down for good instead. */
  async hang(id) {
    if (this.busy) return;
    const j = this.list.findIndex((e) => e.poster === id);
    if (j >= 0 && this.i === j) this.take(-1);
    this.busy = true;
    const r = await (j >= 0 ? dropPrint(j) : addPrint(id)).finally(() => { this.busy = false; });
    if (!r.ok) return this.ctx.toast?.(WHY[r.data?.error] || (j >= 0 ? 'Can\'t take it down now' : 'Can\'t hang it now'), 1800);
    absorb(r.data.sections, r.data.from, r.data.version);
    this.ctx.sound?.chime?.(j >= 0 ? [660, 494] : [660, 880]);
    if (j < 0 && this.editing) this.take(r.data.i);
    this.fill();
  }

  /** The piece in hand, { id, r }, or null: a trial piece or one of yours. */
  hand() {
    return this.trial ? { id: this.trial } : this.list[this.i] || null;
  }

  stop() {
    if (!this.editing) return;
    this.editing = false;
    this.take(-1);
    this.hover = -1;
    this.posters = null;
    this.ghost.removeFromParent();
    this.bar.hide();
    popEsc(this.esc);
  }

  /** Puts piece i in hand (-1: empty hands); one that is out leaves the room until it goes down again or is dropped. */
  take(i) {
    const e = this.list[i];
    this.i = i;
    this.trial = null;
    this.r = e?.r ?? 0;
    this.k = e?.k ?? 1;
    this.off = [0, 0];
    this.wy = DECOR_PIECE[e?.id]?.kind === 'wall' && e.y != null ? e.y : null;
    this.key = '';
    if (i >= 0) this.ctx.tips?.show('decoredit', this.bar.dock);
    this.spot = null;
    this.ghost.visible = false;
    this.ctx.units.hold(i);
  }

  /** Takes out the next piece packed away. */
  next() {
    const n = this.list.length, from = this.i;
    for (let k = 1; k <= n; k++) {
      const j = (((from < 0 ? -1 : from) + k) % n + n) % n;
      if (this.list[j].s == null && j !== from) return this.take(j);
    }
    if (from < 0 && n) this.ctx.toast?.('Everything is out', 2000);
  }

  /** Turns the piece in hand a quarter turn, clockwise or (dir -1) back. */
  turn(dir = 1) {
    if (DECOR_PIECE[this.hand()?.id]?.kind === 'wall' || !this.hand()) return;
    this.r = (this.r + dir + 4) % 4;
    this.key = '';
  }

  /** Scales the piece in hand a SCALE step up (1) or down (-1). */
  scale(dir) {
    const piece = DECOR_PIECE[this.hand()?.id];
    if (!piece || piece.kind === 'bed') return;
    this.k = scaleOf(this.k + dir * SCALE.step);
    this.key = '';
  }

  /** Nudges the piece in hand FINE off the grid, the way `dir` points as seen from the view (a wall piece: along the wall, or up and down it). */
  nudge(dir) {
    const piece = DECOR_PIECE[this.hand()?.id], d = NUDGE[dir], b = this.ctx.units.room;
    if (!piece || !d || piece.kind === 'bed' || !b) return;
    if (piece.kind === 'wall' && d[1]) {
      this.wy = Math.round(((this.wy ?? piece.y) + d[1] * FINE) * 100) / 100;
    } else {
      const f = this.facing(b), r = [f[1], -f[0]], u = piece.kind === 'wall' ? 0 : d[1];
      this.off = [this.off[0] + (r[0] * d[0] + f[0] * u) * FINE, this.off[1] + (r[1] * d[0] + f[1] * u) * FINE].map((v) => Math.max(-GRID * 4, Math.min(GRID * 4, Math.round(v * 100) / 100)));
    }
    this.key = '';
  }

  /** The way the view looks across the room, as a plan axis [±1, 0] or [0, ±1]. */
  facing(b) {
    b.group.updateWorldMatrix(true, false);
    this.ctx.camera.getWorldDirection(_d).applyQuaternion(b.group.getWorldQuaternion(_q).invert());
    const fs = _d.x, ft = -_d.z;
    return Math.abs(fs) > Math.abs(ft) ? [Math.sign(fs), 0] : [0, Math.sign(ft) || 1];
  }

  /** The pieces out but the one in hand, as decorfit.js reads them. */
  others() {
    return this.list.flatMap((e, j) => (j !== this.i && e.s != null && DECOR_PIECE[e.id] ? [{ piece: DECOR_PIECE[e.id], at: e }] : []));
  }

  get gone() {
    return this.ctx.units.home?.gone || [];
  }

  /** Packs the piece in hand, or the one in view, away; or puts away the stock chair in view. */
  store() {
    if (this.trial) return this.take(-1);
    if (this.i < 0 && this.hover < 0 && this.stock >= 0 && !this.gone.includes(this.stock)) {
      const r = stockAway(this.stock);
      if (!r.ok) return this.ctx.toast?.(WHY[r.err] || 'Can\'t put it away now', 1800);
      return this.ctx.sound?.chime?.([660, 494]);
    }
    const i = this.i >= 0 ? this.i : this.hover;
    if (i < 0) return;
    if (this.list[i]?.s != null) {
      const r = clearDecor(i);
      if (!r.ok) return this.ctx.toast?.(WHY[r.err] || 'Can\'t pack it away now', 1800);
    }
    this.take(-1);
    this.ctx.sound?.chime?.([660, 494]);
  }

  /** Puts the piece in hand down, or picks up the one in view. */
  use() {
    if (this.trial) return this.buy();
    if (this.i < 0) {
      if (this.hover >= 0) {
        const e = this.list[this.hover], P = this.ctx.units.room?.pl.P;
        if (P && bearing(P, this.others(), DECOR_PIECE[e.id], e)) return this.ctx.toast?.(WHY.under, 1600);
        this.take(this.hover);
      } else if (this.stock >= 0 && this.gone.includes(this.stock)) {
        const r = stockAway(this.stock, true);
        if (!r.ok) return this.ctx.toast?.(WHY[r.err] || 'Can\'t put it back now', 1800);
        this.ctx.sound?.chime?.([660, 880]);
      }
      return;
    }
    if (!this.spot) return;
    if (this.why) return this.ctx.toast?.(WHY[this.why], 1600);
    const r = placeDecor(this.i, this.spot.s, this.spot.t, this.spot.r, this.spot.k, this.wall ? this.spot.y : null);
    if (!r.ok) return this.ctx.toast?.(WHY[r.err] || 'Can\'t put it there', 1800);
    stat('home.decor');
    this.ctx.sound?.chime?.([660, 880]);
    this.take(-1);
  }

  /** Buys the trial piece where its ghost stands: charged only if it goes down there. */
  buy() {
    if (!this.spot) return;
    if (this.why) return this.ctx.toast?.(WHY[this.why], 1600);
    const id = this.trial, r = buyPlaceDecor(id, this.spot.s, this.spot.t, this.spot.r, this.spot.k, this.wall ? this.spot.y : null);
    if (!r.ok) return this.ctx.toast?.(WHY[r.err] || 'Can\'t put it there', 1800);
    stat('home.decor');
    this.ctx.sound?.chime?.([784, 988]);
    this.ctx.toast?.(DECOR_PIECE[id].name + ' · ' + money(r.c), 1800);
    this.take(-1);
  }

  /** Where the view meets the room: unit-local (s, t), and the outer wall it hit as a wall piece's r, else null. */
  aim(b) {
    const P = b.pl.P, [W, D, H] = P.size, cam = this.ctx.camera;
    b.group.updateWorldMatrix(true, false);
    b.group.worldToLocal(_o.copy(cam.getWorldPosition(_p)));
    cam.getWorldDirection(_d).applyQuaternion(b.group.getWorldQuaternion(_q).invert());
    const lo = [-W / 2, 0, -D], hi = [W / 2, H, 0], o = _o.toArray(), d = _d.toArray();
    let k = REACH, axis = -1;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-6) continue;
      const t = ((d[a] > 0 ? hi[a] : lo[a]) - o[a]) / d[a];
      if (t > 0 && t < k) { k = t; axis = a; }
    }
    const x = o[0] + d[0] * k, z = o[2] + d[2] * k;
    const wall = axis === 0 ? (d[0] > 0 ? 3 : 1) : axis === 2 ? (d[2] > 0 ? 2 : 0) : null;
    return { s: x + W / 2, t: -z, wall };
  }

  /** The stock chair under the aim (one put away included), or -1. */
  pickStock(P, hit) {
    return stockOf(P).find((st) => {
      const x = stockExtent(P, st);
      return hit.s >= x[0] - 0.1 && hit.s <= x[1] + 0.1 && hit.t >= x[2] - 0.1 && hit.t <= x[3] + 0.1;
    })?.n ?? -1;
  }

  /** The piece that is out under the aim: the smallest standing one, else a rug or the bedding. */
  pick(P, hit) {
    let best = -1, area = Infinity;
    this.list.forEach((e, i) => {
      const piece = DECOR_PIECE[e.id];
      if (e.s == null || !piece) return;
      const x = piece.kind === 'bed' ? (({ s, t, w, d }) => [s - w / 2, s + w / 2, t - d / 2, t + d / 2, 0, 0])(bedOf(P)) : extent(piece, P, e);
      if (hit.s < x[0] - 0.1 || hit.s > x[1] + 0.1 || hit.t < x[2] - 0.1 || hit.t > x[3] + 0.1) return;
      const a = (x[1] - x[0]) * (x[3] - x[2]) * (x[5] - x[4] > 0.03 ? 1 : 100);
      if (a < area) { area = a; best = i; }
    });
    return best;
  }

  update() {
    if (!this.editing) return;
    const units = this.ctx.units, b = units.room;
    if (!units.inside || !b) return this.stop();
    if (this.i >= 0 && !this.list[this.i]) this.take(-1);
    this.fill();
    const e = this.hand();
    const P = b.pl.P, [W, D] = P.size, hit = this.aim(b), packed = this.list.some((e, j) => e.s == null && j !== this.i);
    if (!e) {
      this.hover = this.pick(P, hit);
      this.stock = this.hover < 0 ? this.pickStock(P, hit) : -1;
      const back = this.stock >= 0 && this.gone.includes(this.stock);
      this.bar.set({ store: this.hover >= 0 || (this.stock >= 0 && !back), next: packed, place: this.hover >= 0 || back });
      return this.backGhost(b, back ? this.stock : -1);
    }
    this.hover = this.stock = -1;
    const piece = DECOR_PIECE[e.id], wall = piece.kind === 'wall', r = wall ? hit.wall ?? wallAt(P, hit.s, hit.t) : this.r, k = piece.kind === 'bed' ? 1 : this.k;
    let s = Math.round(hit.s / GRID) * GRID + this.off[0], t = Math.round(hit.t / GRID) * GRID + this.off[1];
    if (!wall && piece.kind !== 'bed') {
      const [w, d] = (r % 2 ? [piece.size[1], piece.size[0]] : piece.size).map((v) => v * k);
      s = Math.min(W - w / 2, Math.max(w / 2, s));
      t = Math.min(D - d / 2, Math.max(d / 2, t));
    }
    this.wall = wall;
    const out = this.others(), spot = seat(piece, P, s, t, r, { k, y: wall ? this.wy : null, placed: out, gone: this.gone });
    const sized = piece.kind !== 'bed';
    this.bar.set({ turn: !wall && sized, turnback: !wall && sized, smaller: sized && k > SCALE.min, bigger: sized && k < SCALE.max, nudge: sized, store: true, next: packed, place: !!spot, buy: this.trial ? 'Buy · ' + money(decorPrice(this.trial)) : null });
    if (!spot) {
      this.spot = null;
      this.ghost.visible = false;
      return;
    }
    const key = (this.trial || this.i) + ':' + [spot.s, spot.t, spot.r, spot.y, spot.k].join(':') + ':' + this.list.length + ':' + this.gone.join();
    if (key !== this.key) {
      this.key = key;
      this.spot = spot;
      this.why = this.check(b, piece, spot, out);
      const boxes = pieceBoxes(piece, P, spot);
      this.ghost.geometry.dispose();
      this.ghost.geometry = merge(boxes.map(([bs, bt, y, w, h, d, c]) => [new THREE.BoxGeometry(w + 0.01, h + 0.01, d + 0.01).translate(bs - W / 2, y + h / 2, -bt), c]));
    } else if (!this.why || this.why === 'you') {
      this.why = this.check(b, piece, spot, out);
    }
    this.mat.color.set(this.why ? '#ff7a70' : '#ffffff');
    this.mat.opacity = this.why ? 0.45 : 0.75;
    this.ghost.visible = true;
  }

  /** Shows stock chair n's ghost where it stood (red when a piece is in its place), or hides the ghost with -1. */
  backGhost(b, n) {
    const P = b.pl.P, [W] = P.size, st = stockOf(P)[n];
    if (!st) {
      this.ghost.visible = false;
      this.key = '';
      return;
    }
    const key = 'stock:' + n + ':' + this.list.length;
    if (key !== this.key) {
      this.key = key;
      this.why = stockFits(P, this.others(), n);
      this.ghost.geometry.dispose();
      this.ghost.geometry = merge(st.boxes.map((j) => P.boxes[j]).map(([bs, bt, y, w, h, d, c]) => [new THREE.BoxGeometry(w + 0.01, h + 0.01, d + 0.01).translate(bs - W / 2, y + h / 2, -bt), c]));
    }
    this.mat.color.set(this.why ? '#ff7a70' : '#ffffff');
    this.mat.opacity = this.why ? 0.45 : 0.75;
    this.ghost.visible = true;
  }

  /** Why the piece in hand can't go down at spot among the pieces `out`, or null: the economy rules' reasons, the room's cap, or the player standing there. */
  check(b, piece, spot, out) {
    const P = b.pl.P, bed = piece.kind === 'bed';
    if (out.filter((o) => !(bed && o.piece.kind === 'bed')).length >= decorCap(b.unit.id)) return 'full';
    const why = fits(P, out, piece, spot, this.gone);
    if (why || piece.kind !== 'floor' || spot.y) return why;
    b.group.worldToLocal(_p.copy(this.ctx.player.pos));
    const [s0, s1, t0, t1] = extent(piece, P, spot), ps = _p.x + P.size[0] / 2, pt = -_p.z, R = (WALK.R * 0.8) / b.pl.k;
    return ps > s0 - R && ps < s1 + R && pt > t0 - R && pt < t1 + R ? 'you' : null;
  }

  /** The prompt line while decorating, ahead of every other target; the keys act on their own (no E act). */
  target() {
    const k = (id) => K.hint(id), e = this.hand(), name = (i) => DECOR_PIECE[this.list[i]?.id]?.name || '', held = DECOR_PIECE[e?.id]?.name || '';
    if (!e) {
      if (this.hover >= 0) return { prompt: k('decorPlace') + ' Pick up ' + name(this.hover) + ' · ' + k('decorStore') + ' Pack away', hl: this.ctx.units.outlineOf(this.hover) };
      if (this.stock >= 0) {
        const back = this.gone.includes(this.stock);
        return { prompt: back ? (this.why ? WHY[this.why] : k('decorPlace') + ' Put the chair back') : k('decorStore') + ' Put the chair away', hl: back ? null : this.ctx.units.outlineOf(-1, this.stock) };
      }
      return { prompt: this.list.some((x) => x.s == null) ? k('decorNext') + ' Take out a piece' : 'Pick a piece' };
    }
    if (TOUCH) return { prompt: this.why ? WHY[this.why] : held };
    if (this.why) return { prompt: WHY[this.why] + (DECOR_PIECE[e.id].kind === 'floor' ? ' · ' + k('decorTurn') + ' Turn' : '') };
    return { prompt: k('decorPlace') + (this.trial ? ' Buy and place ' : ' Place ') + held + (['floor', 'flat', 'top'].includes(DECOR_PIECE[e.id].kind) ? ' · ' + k('decorTurn') + ' Turn' : '') + ' · ' + k('decorStore') + ' Pack away' };
  }
}
