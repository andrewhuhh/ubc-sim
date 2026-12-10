import * as THREE from 'three';
import { merge, canvasTex } from '../kit/clubkit.js';
import { Aim } from '../kit/aim.js';
import { box, cyl, propMaterial } from '../kit/socialkit.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { bindings as K } from '../../core/bindings.js';
import { heightAt } from '../../world/terrain.js';
import { items } from '../../economy/inventory.js';
import { act, economy } from '../../net/ledger.js';
import { money } from '../../economy/wallet.js';
import { signed } from '../../economy/format.js';
import { nameOf } from '../../economy/prices.js';
import { stat } from '../../core/stats.js';
import { now as realNow, clock } from '../../core/realtime.js';
import { SLOTS, orderAt, windowOf, endsAt, keyOf, pickFor, payOf } from './orders.js';
import { liveCanvas } from '../../render/canvasart.js';

// The farm market's order board in the world: a chalkboard with one paper slip per standing order, a basket to
// pack picked produce into and a crate where handed-over items pile up. The player aims at a slip and presses
// E, like a shop's counter. Local coordinates put the table at the origin and the customer at about z = 2.

const SCALE = 1.3, SLIP_W = 0.4, SLIP_H = 0.52, SLIP_Y = 1.66, SLIP_Z = -0.4, AIM = 0.3, CRATE = 6;
const short = (c) => money(c).replace(/\.00$/, '');
const _v = new THREE.Vector3();
const drop = (p) => {
  p.obj.removeFromParent();
  p.obj.children[0]?.userData.dispose?.();
};

const chalk = (g, text, x, y, size, color = '#f4f1e8', align = 'left', max) => {
  g.font = '700 ' + size + 'px system-ui, sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y, max);
};

function wrap(g, text, max) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? line + ' ' + w : w;
    if (line && g.measureText(next).width > max) { out.push(line); line = w; } else line = next;
  }
  return line ? [...out, line] : out;
}

const lines = (o, have) => {
  if (o.kind === 'produce') return o.need.map((x) => [nameOf({ k: 'produce', id: x.id }), Math.min(have[x.id] || 0, x.n) + '/' + x.n, (have[x.id] || 0) >= x.n]);
  if (o.kind === 'basket') return [['Packed basket'], [o.min + '+ items'], [o.kinds + ' kinds']];
  return [[o.cat ? 'Any ' + o.cat.slice(0, -1).toLowerCase() : 'Any crop'], [o.tier >= 2 ? 'Rare or better' : 'Grown by you']];
};

function slip(g, w, h, { order, done, have, left, focus }) {
  const sl = SLOTS[order.slot];
  g.clearRect(0, 0, w, h);
  g.fillStyle = done ? '#cfc8b4' : '#f3e9d2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = done ? '#8a8576' : '#6b2f4a';
  g.fillRect(0, 0, w, 54);
  g.fillStyle = '#e6e0cd';
  g.beginPath(); g.arc(w / 2, 22, 9, 0, 7); g.fill();
  chalk(g, sl.title.toUpperCase(), w / 2, 40, 24, '#fff', 'center', w - 20);
  g.textBaseline = 'middle';
  lines(order, have).forEach(([name, n, ok], i) => {
    const y = 96 + i * 40;
    g.font = '700 30px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillStyle = done ? '#7d7868' : '#1d1d1f';
    g.fillText(name, 18, y, n ? w - 100 : w - 36);
    if (n) { g.textAlign = 'right'; g.fillStyle = done ? '#7d7868' : ok ? '#2e7d4f' : '#a33'; g.fillText(n, w - 18, y); }
  });
  g.fillStyle = done ? '#8a8576' : '#1d1d1f';
  g.textAlign = 'center';
  g.font = '800 56px system-ui, sans-serif';
  g.fillText(order.kind === 'produce' ? short(payOf(order, order.need.flatMap((x) => Array(x.n).fill({ k: 'produce', id: x.id })))) : sl.mult + 'x', w / 2, 238, w - 20);
  g.font = '600 24px system-ui, sans-serif';
  g.fillStyle = '#5b5040';
  g.fillText(order.kind === 'produce' ? 'for the lot' : 'shop price', w / 2, 278);
  g.font = '700 26px system-ui, sans-serif';
  g.fillStyle = done ? '#a33' : '#5b5040';
  g.fillText(done ? 'FILLED · ' + left : left, w / 2, 322);
  if (focus) { g.strokeStyle = '#2e7d4f'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); }
}

export class OrderBoard {
  /** o: { x, z, ry, season(): string, basket(): number, pack(), ctx } where ctx has camera, canvas, sound, toast, model(item), held(), state(), busy(). */
  constructor(o) {
    this.o = o;
    this.ctx = o.ctx;
    this.root = new THREE.Group();
    this.root.position.set(o.x, heightAt(o.x, o.z), o.z);
    this.root.rotation.y = o.ry;
    this.root.scale.setScalar(SCALE);
    this.targets = [];
    this.focus = null;
    this.materials = [];
    this.pile = [];
    this.info = '';
    this.near = false;
    this.aim = new Aim(o.ctx);
    this.build();
    addEventListener('click', (e) => {
      if (!this.near || this.ctx.busy?.() || !this.aim.click(e)) return;
      const t = this.pick(this.aim.ray(true));
      if (!t) return;
      this.focus = t;
      this.act();
    });
  }

  paper(w, h, cw, ch, draw) {
    const tex = liveCanvas(canvasTex(cw, ch, draw));
    const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true, alphaTest: 0.5 })));
    this.materials.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.userData.redraw = (fn) => { fn(tex.image.getContext('2d'), cw, ch); tex.needsUpdate = true; };
    return mesh;
  }

  build() {
    const parts = [
      [box(1.9, 0.05, 0.7, 0, 0.8, 0), '#8a6440'],
      [box(1.9, 0.05, 0.04, 0, 0.75, 0.33), '#6e4b2e'],
      [box(2.1, 1.3, 0.06, 0, 0.98, -0.5), '#6e4b2e'],
      [box(1.96, 1.18, 0.02, 0, 1.04, -0.46), '#23302a'],
    ];
    for (const [x, z] of [[-0.9, -0.3], [0.9, -0.3], [-0.9, 0.3], [0.9, 0.3]]) parts.push([box(0.06, 0.8, 0.06, x, 0, z), '#6e4b2e']);
    for (const x of [-1.04, 1.04]) parts.push([box(0.07, 2.35, 0.07, x, 0, -0.52), '#6e4b2e']);
    parts.push([box(0.52, 0.2, 0.38, -0.55, 0.85, 0.02), '#b08a52'], [box(0.54, 0.03, 0.4, -0.55, 1.0, 0.02), '#8a6440']);
    parts.push([cyl(0.015, 0.015, 0.34, -0.55, 1.0, 0.02, 6), '#8a6440']);
    for (const [dx, dz, w, d] of [[0, -0.19, 0.5, 0.025], [0, 0.19, 0.5, 0.025], [-0.25, 0, 0.025, 0.38], [0.25, 0, 0.025, 0.38]]) parts.push([box(w, 0.26, d, 0.6 + dx, 0.85, 0.02 + dz), '#a77d52']);
    parts.push([box(0.5, 0.02, 0.36, 0.6, 0.85, 0.02), '#5a3a22']);
    const body = new THREE.Mesh(merge(parts), propMaterial());
    body.castShadow = body.receiveShadow = true;
    this.root.add(body);
    this.crate = { x: 0.6, y: 0.88, z: 0.02 };
    this.face = this.paper(1.96, 1.18, 1024, 616, () => {});
    this.face.material.transparent = false;
    this.face.material.alphaTest = 0;
    this.face.position.set(0, 1.04 + 0.59, -0.448);
    this.root.add(this.face);
    for (let i = 0; i < SLOTS.length; i++) {
      const mesh = this.paper(SLIP_W, SLIP_H, 256, 332, () => {}), x = (i - 1.5) * 0.46;
      mesh.position.set(x, SLIP_Y, SLIP_Z);
      mesh.rotation.x = -0.06;
      this.root.add(mesh);
      this.targets.push({ kind: 'slip', slot: i, mesh, at: new THREE.Vector3(x, SLIP_Y, SLIP_Z), lift: 0 });
    }
    this.tag = this.paper(0.22, 0.16, 256, 186, () => {});
    this.tag.position.set(-0.55, 1.22, 0.2);
    this.tag.rotation.x = -0.3;
    this.root.add(this.tag);
    this.targets.push({ kind: 'pack', mesh: this.tag, at: new THREE.Vector3(-0.55, 1.0, 0.02), lift: 0 });
    this.root.visible = false;
  }

  have() {
    const out = {};
    for (const e of items()) if (e.k === 'produce') out[e.id] = (out[e.id] || 0) + 1;
    return out;
  }

  refresh() {
    const now = realNow(), have = this.have(), done = economy().orders?.done || {}, held = this.ctx.held?.()?.u ?? 0;
    const key = [this.o.season(), this.o.basket(), held, this.focus?.slot ?? this.focus?.kind ?? '', ...SLOTS.map((_, i) => { const win = windowOf(i, now); return win + ':' + (done[keyOf(i, win)] ? 1 : 0) + ':' + Math.ceil((endsAt(i, win) - now) / 60000); }), JSON.stringify(have)].join('|');
    if (key === this.info) return;
    this.info = key;
    for (const t of this.targets) {
      if (t.kind === 'pack') {
        t.mesh.userData.redraw((g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.fillStyle = '#f3e9d2';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#2e7d4f';
          g.fillRect(0, 0, w, 14);
          chalk(g, 'PACK', w / 2, 64, 54, '#1d1d1f', 'center');
          chalk(g, this.o.basket() + '/10', w / 2, 126, 56, this.o.basket() ? '#2e7d4f' : '#8a8576', 'center');
          if (this.focus === t) { g.strokeStyle = '#2e7d4f'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); }
        });
        continue;
      }
      const win = windowOf(t.slot, now), order = orderAt(t.slot, win);
      t.order = order;
      t.done = !!done[keyOf(t.slot, win)];
      t.left = clock(endsAt(t.slot, win) - now);
      t.mesh.userData.redraw((g, w, h) => slip(g, w, h, { order, done: t.done, have, left: t.left, focus: this.focus === t }));
    }
    this.face.userData.redraw((g, w, h) => {
      g.fillStyle = '#23302a';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8a6440';
      g.lineWidth = 16;
      g.strokeRect(0, 0, w, h);
      chalk(g, 'FARM ORDERS', w / 2, 62, 66, '#f4f1e8', 'center', w - 60);
      chalk(g, 'Picking now', 56, h - 100, 34, '#ffd77a');
      g.font = '700 32px system-ui, sans-serif';
      wrap(g, this.o.season(), w - 112).slice(0, 2).forEach((l, i) => chalk(g, l, 56, h - 56 + i * 38, 32));
    });
  }

  pick(ray, lim = Math.tan(AIM)) {
    this.root.updateWorldMatrix(true, false);
    let best = null, ba = lim;
    for (const t of this.targets) {
      const v = _v.copy(t.at).applyMatrix4(this.root.matrixWorld).sub(ray.origin), along = v.dot(ray.direction);
      if (along < 0.3) continue;
      const a = Math.sqrt(Math.max(0, v.lengthSq() - along * along)) / along;
      if (a < ba) { ba = a; best = t; }
    }
    return best;
  }

  lack(o) {
    if (o.kind === 'produce') {
      const have = this.have();
      return 'Needs ' + o.need.filter((x) => (have[x.id] || 0) < x.n).map((x) => x.n - (have[x.id] || 0) + ' more ' + nameOf({ k: 'produce', id: x.id }).toLowerCase()).join(', ');
    }
    if (o.kind === 'basket') return 'Pack a basket of ' + o.min + '+ items, ' + o.kinds + ' kinds';
    return 'Needs a ' + (o.tier >= 2 ? 'rare crop' : o.cat ? o.cat.slice(0, -1).toLowerCase() : 'crop') + ' you grew';
  }

  get prompt() {
    const t = this.focus, interact = K.hint('interact');
    if (!t) return '';
    if (t.kind === 'pack') return this.o.basket() ? interact + ' Pack basket · ' + this.o.basket() + ' items' : 'Pick produce in the fields first';
    if (!t.order) return '';
    if (t.done) return 'Filled · next in ' + t.left;
    const list = pickFor(t.order, items(), this.ctx.held?.()?.u);
    return list ? interact + ' Fill order · ' + short(payOf(t.order, list)) : this.lack(t.order);
  }

  act() {
    const t = this.focus;
    if (!t) return false;
    if (t.kind === 'pack') {
      this.o.pack();
      return true;
    }
    if (!t.order || t.done) return true;
    const list = pickFor(t.order, items(), this.ctx.held?.()?.u);
    if (!list) {
      this.ctx.toast(this.lack(t.order), 2000);
      return true;
    }
    const r = act({ t: 'order', slot: t.slot, us: list.map((e) => e.u) });
    if (!r.ok) {
      this.ctx.toast(r.err === 'too_fast' ? 'The till is empty for a minute' : 'That order just changed', 2000);
      return true;
    }
    stat('farm.orders');
    list.slice(0, CRATE).forEach((e) => this.place(this.ctx.model?.(e)));
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.toast([signed(r.c), ' · ' + SLOTS[t.slot].title], 2600);
    this.info = '';
    return true;
  }

  place(model) {
    if (!model) return;
    const b = new THREE.Box3().setFromObject(model), s = b.getSize(_v), k = 0.16 / Math.max(s.x, s.y, s.z, 1e-3), g = new THREE.Group();
    g.add(model);
    model.position.y -= b.min.y;
    g.scale.setScalar(Math.min(1.2, k));
    g.rotation.y = this.pile.length * 1.7;
    this.root.add(g);
    this.pile.push({ obj: g, t: 0 });
    if (this.pile.length > CRATE) drop(this.pile.shift());
    this.pile.forEach((p, i) => p.obj.position.set(this.crate.x - 0.12 + (i % 3) * 0.12, this.crate.y, this.crate.z - 0.06 + Math.floor(i / 3) * 0.12));
  }

  update(dt, P) {
    const d = Math.hypot(this.root.position.x - P.pos.x, this.root.position.z - P.pos.z);
    this.root.visible = d < 90;
    this.near = d < 6 && Math.abs(P.pos.y - this.root.position.y) < 2.5 && !P.riding && !P.driving && !P.swimming;
    const focus = !this.ctx.busy?.() && this.ctx.state() === 'play' ? this.aim.focus(this.near && this, (ray, lim) => this.pick(ray, lim)) : null;
    if (focus !== this.focus) {
      this.focus = focus;
      this.info = '';
    }
    if (this.root.visible && (this.near || !this.info)) this.refresh();
    const e = 1 - Math.exp(-12 * dt);
    for (const t of this.targets) {
      t.lift += ((t === this.focus ? 1 : 0) - t.lift) * e;
      t.mesh.scale.setScalar(1 + t.lift * 0.12);
    }
    for (const p of this.pile) p.t += dt;
    while (this.pile.length && this.pile[0].t > 180) drop(this.pile.shift());
  }
}
