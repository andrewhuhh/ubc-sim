import * as THREE from 'three';
import { BOXES, INTRO, TIERS } from '../../player/cosmeticdata.js';
import { merge, canvasTex } from '../kit/clubkit.js';
import { BOOT } from '../../core/quality.js';
import { box, cyl, propMaterial } from '../kit/socialkit.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { buyBox, buyBoxes, buyBag, nextBag, boxCost, boxesCost, boxesFit, boxIntroLeft, buyPoster, postersLeft, postersOpen } from '../../economy/inventory.js';
import { parcelGate } from '../../economy/parcelgate.js';
import { BAG, POSTER } from '../../economy/prices.js';
import { money, owns, buyRod } from '../../economy/wallet.js';
import { RODS } from '../fishing/roddata.js';
import { rodGeometry, rodLook } from '../fishing/rodmodel.js';
import { bindings as K } from '../../core/bindings.js';
import { stat } from '../../core/stats.js';
import { drawIcon } from '../../ui/kit/icons.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { ITEMS, itemTile } from '../../ui/inventory/tiledata.js';
import { liveCanvas } from '../../render/canvasart.js';

// A seller's counter in the world: the boxes as parcels by tier with price tags, a We-buy tray where sold items
// pile up, a till that prints a receipt, an A-frame chalkboard with prices and rates, and a fish buyer's specialty
// rod (activities/fishing/roddata.js) stood beside the counter. Local coordinates put the
// seller at the origin facing +z, so x runs along the counter and the customer stands at about z = 2.

/** Every stall by seller id, so a peer's 'shopact' finds the counter it happened at. */
export const STALLS = new Map();

const SIZE = { cloth: 0.2, style: 0.27, reserve: 0.34 };
const TAG_W = 0.16, TAG_H = 0.1, AIM = 0.3, TRAY = 6, BULK = 10;
const LINE_Y = (i) => 196 + i * 74;
const short = (c) => money(c).replace(/\.00$/, '');
const tierName = (b) => (TIERS.find((t) => t.key === b.tier)?.name ?? b.name).trim().replace(' Stylebox', '');
const ease = (t) => t * t * (3 - 2 * t);
const _v = new THREE.Vector3();
const drop = (p) => {
  p.obj.removeFromParent();
  p.obj.children[0]?.userData.dispose?.();
};
let shared = null;
const icons = new Map();
const propMat = () => shared || (shared = propMaterial());

/** A box's icon: its baked tile, the same one the inventory and the Parcels shelf show; ready resolves once it's painted. Cached. */
function icon(b) {
  let cv = icons.get(b.id);
  if (!cv) {
    cv = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
    cv.ready = paintCell(cv, sheets(ITEMS.index), ...(itemTile({ k: 'box', id: b.id }) || ['boxes', 'box:' + b.id]));
    icons.set(b.id, cv);
  }
  return cv;
}

/** A wrapped parcel as one vertex-coloured geometry, sitting on y = 0. */
export function parcelGeo(b, w) {
  const h = w * 0.58, d = w * 0.74, c = Math.max(0.01, w * 0.045), parts = [
    [box(w, h, d, 0, 0, 0), b.paper],
    [box(c, h + 0.004, d + 0.006, 0, -0.002, 0), b.string],
    [box(w + 0.006, h + 0.004, c, 0, -0.002, 0), b.string],
  ];
  if (b.tier !== 'cloth') for (const s of [-1, 1]) parts.push([new THREE.TorusGeometry(w * 0.09, c * 0.45, 5, 10).rotateX(Math.PI / 2).rotateY(s * 0.5).translate(s * w * 0.09, h + c * 0.6, 0), b.string]);
  if (b.tier === 'reserve') parts.push([new THREE.CylinderGeometry(w * 0.1, w * 0.1, 0.01, 14).rotateX(Math.PI / 2).translate(0, h * 0.55, d / 2 + 0.006), '#f2a900']);
  return merge(parts);
}

function tag(g, w, h, { price, label, strike, accent = '#6b2f4a', img }) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#f3e9d2';
  g.beginPath(); g.moveTo(32, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(32, h); g.lineTo(0, h - 32); g.lineTo(0, 32); g.closePath(); g.fill();
  g.fillStyle = '#c9bc9e'; g.beginPath(); g.arc(22, h / 2, 8, 0, 7); g.fill();
  g.fillStyle = accent; g.fillRect(44, 0, 7, h);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  const x = 64;
  if (strike) {
    g.font = '600 30px system-ui, sans-serif'; g.fillStyle = '#8a8a8a'; g.fillText(strike, x, 32);
    const sw = g.measureText(strike).width;
    g.strokeStyle = '#c8102e'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 2, 36); g.lineTo(x + sw + 2, 28); g.stroke();
  }
  g.fillStyle = strike ? '#c8102e' : '#1d1d1f';
  g.font = '800 ' + (price.length > 5 ? 46 : 56) + 'px system-ui, sans-serif';
  g.fillText(price, x, strike ? 82 : 66, w - x - (img ? 80 : 8));
  g.font = '600 26px system-ui, sans-serif'; g.fillStyle = '#5b5040';
  g.fillText(label, x, strike ? 130 : 124, w - x - (img ? 74 : 8));
  if (img) g.drawImage(img, w - 76, h - 80, 72, 72);
}

/** A box tag's price: what this account pays now, with the list price struck through while it is the intro price. */
const boxPrices = (b) => {
  if (!parcelGate.open) return { price: 'Lv ' + parcelGate.level, strike: null };
  const c = boxCost(b);
  return { price: short(c), strike: c < b.price ? short(b.price) : null };
};

function chalk(g, text, x, y, size, color = '#f4f1e8', align = 'left', max) {
  g.font = '700 ' + size + 'px system-ui, sans-serif'; g.textAlign = align; g.textBaseline = 'middle';
  g.fillStyle = color; g.globalAlpha = 0.92; g.fillText(text, x, y, max);
  g.globalAlpha = 0.22; g.fillText(text, x + 1.5, y + 1, max); g.globalAlpha = 1;
}

function wrap(g, text, max) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? line + ' ' + w : w;
    if (line && g.measureText(next).width > max) { out.push(line); line = w; } else line = next;
  }
  return line ? [...out, line] : out;
}

export class Stall {
  /**
   * o: { id, parent, top, width, tray, till (x), board ({ x, z, yaw } or null), say(text), env() } where env()
   * returns the shared context: camera, avatar, sound and net.
   */
  constructor(o) {
    this.o = o;
    this.id = o.id;
    this.boxes = BOXES.filter((b) => b.shop === o.id);
    this.rods = RODS.filter((r) => r.shop === o.id);
    this.bag = o.id === BAG.shop;
    this.poster = o.id === POSTER.shop && postersOpen();
    this.root = new THREE.Group();
    o.parent.add(this.root);
    this.targets = [];
    this.focus = null;
    this.hands = [];
    this.pile = [];
    this.receiptT = -1;
    this.materials = [];
    this.info = '';
    this.build();
    STALLS.set(o.id, this);
  }

  paper(w, h, cw, ch, draw) {
    const tex = liveCanvas(canvasTex(cw, ch, draw, BOOT.art));
    const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true, alphaTest: 0.5 })));
    this.materials.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.userData.redraw = (fn) => { fn(tex.image.getContext('2d'), cw, ch); tex.needsUpdate = true; };
    return mesh;
  }

  build() {
    const { top: T, width: W } = this.o, parts = [];
    let x = -W / 2 + 0.12;
    this.boxes.forEach((b, i) => {
      const w = SIZE[b.tier] ?? 0.27, cx = x + w / 2, z = 0.98 + (i % 2) * 0.04;
      const mesh = new THREE.Mesh(parcelGeo(b, w), propMat());
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(cx, T, z);
      mesh.rotation.y = (i - 1) * 0.12;
      const label = tierName(b);
      const t = this.paper(TAG_W, TAG_H, 256, 160, (g, cw, ch) => tag(g, cw, ch, { ...boxPrices(b), label, accent: b.string }));
      t.position.set(cx, T + 0.07, 1.31);
      t.rotation.x = -0.35;
      parts.push([box(0.008, 0.03, 0.008, cx, T, 1.3), '#3a2b1f']);
      this.root.add(mesh, t);
      this.targets.push({ kind: 'box', box: b, mesh, tag: t, at: new THREE.Vector3(cx, T + w * 0.3, z), y: T, ty: T + 0.07, lift: 0 });
      x += w + 0.07;
    });
    this.rods.forEach((rod, i) => {
      const rx = -W / 2 - 0.22 - i * 0.18, rz = 1.5;
      const mesh = new THREE.Mesh(rodGeometry(rodLook(rod)).translate(0, 0.4, 0), propMat());
      mesh.castShadow = true;
      mesh.position.set(rx, 0, rz);
      mesh.rotation.set(-0.08, 0.6, -0.1);
      const t = this.paper(TAG_W, TAG_H, 256, 160, () => {});
      t.position.set(rx + 0.04, T + 0.07, rz + 0.08);
      t.rotation.x = -0.2;
      this.root.add(mesh, t);
      this.targets.push({ kind: 'rod', rod, mesh, tag: t, at: new THREE.Vector3(rx, 1.1, rz), y: 0, ty: T + 0.07, lift: 0 });
    });
    if (this.bag) {
      const bx = W / 2 - 0.3, bz = 1.02;
      const mesh = new THREE.Mesh(merge([
        [box(0.24, 0.28, 0.13, 0, 0, 0), '#1f4f7a'], [box(0.25, 0.1, 0.14, 0, 0.2, 0.005), '#173c5e'], [box(0.16, 0.1, 0.03, 0, 0.04, 0.075), '#173c5e'],
        [box(0.03, 0.26, 0.02, -0.07, 0.01, -0.075), '#11283d'], [box(0.03, 0.26, 0.02, 0.07, 0.01, -0.075), '#11283d'], [box(0.06, 0.03, 0.01, 0, 0.17, 0.073), '#f2c230'],
      ]), propMat());
      mesh.castShadow = true;
      mesh.position.set(bx, T, bz);
      mesh.rotation.y = -0.25;
      const t = this.paper(TAG_W, TAG_H, 256, 160, () => {});
      t.position.set(bx, T + 0.07, 1.31);
      t.rotation.x = -0.35;
      parts.push([box(0.008, 0.03, 0.008, bx, T, 1.3), '#3a2b1f']);
      this.root.add(mesh, t);
      this.targets.push({ kind: 'bag', bag: true, mesh, tag: t, at: new THREE.Vector3(bx, T + 0.15, bz), y: T, ty: T + 0.07, lift: 0 });
    }
    if (this.poster) {
      const px = W / 2 - 0.66, pz = 1.04;
      const mesh = new THREE.Mesh(merge([
        [box(0.2, 0.03, 0.27, 0, 0, 0), '#efe6d2'], [box(0.19, 0.008, 0.26, 0.01, 0.03, 0.005), '#f7f1e3'],
        [box(0.12, 0.004, 0.05, 0.02, 0.038, -0.06), '#b5482f'], [box(0.08, 0.004, 0.03, 0, 0.038, 0.04), '#2f6bb3'],
      ]), propMat());
      mesh.castShadow = true;
      mesh.position.set(px, T, pz);
      mesh.rotation.y = 0.18;
      const t = this.paper(TAG_W, TAG_H, 256, 160, () => {});
      t.position.set(px, T + 0.07, 1.31);
      t.rotation.x = -0.35;
      parts.push([box(0.008, 0.03, 0.008, px, T, 1.3), '#3a2b1f']);
      this.root.add(mesh, t);
      this.targets.push({ kind: 'poster', poster: true, mesh, tag: t, at: new THREE.Vector3(px, T + 0.05, pz), y: T, ty: T + 0.07, lift: 0 });
    }
    if (this.o.tray) {
      const tx = W / 2 - 0.36, tz = 1.08;
      parts.push([box(0.44, 0.02, 0.28, tx, T, tz), '#6e4b2e']);
      for (const [dx, dz, w, d] of [[0, -0.13, 0.44, 0.02], [0, 0.13, 0.44, 0.02], [-0.21, 0, 0.02, 0.28], [0.21, 0, 0.02, 0.28]]) parts.push([box(w, 0.045, d, tx + dx, T, tz + dz), '#5a3a22']);
      parts.push([box(0.01, 0.14, 0.01, tx - 0.15, T, tz - 0.12), '#3a2b1f']);
      this.trayTag = this.paper(TAG_W, TAG_H, 256, 160, () => {});
      this.trayTag.position.set(tx - 0.15, T + 0.19, tz - 0.11);
      this.trayTag.rotation.x = -0.2;
      this.root.add(this.trayTag);
      this.tray = { x: tx, z: tz, y: T + 0.02 };
      this.targets.push({ kind: 'tray', tag: this.trayTag, at: new THREE.Vector3(tx, T + 0.05, tz), ty: T + 0.19, lift: 0 });
    }
    const kx = this.o.till ?? W / 2 - 0.3, kz = this.o.tray ? 0.72 : 0.9;
    parts.push([box(0.28, 0.13, 0.22, kx, T, kz), '#2a2e34'], [box(0.26, 0.035, 0.11, kx, T + 0.13, kz + 0.04, 0), '#c9c2b0'], [box(0.24, 0.1, 0.03, kx, T + 0.13, kz - 0.08), '#2a2e34']);
    this.display = this.paper(0.2, 0.06, 256, 77, (g, w, h) => { g.fillStyle = '#0d1a12'; g.fillRect(0, 0, w, h); });
    this.display.position.set(kx, T + 0.205, kz - 0.064);
    this.receipt = this.paper(0.09, 0.13, 180, 260, () => {});
    this.receipt.geometry.translate(0, -0.065, 0);
    this.slip = new THREE.Group();
    this.slip.position.set(kx - 0.04, T + 0.13, kz + 0.11);
    this.slip.rotation.x = -1.1;
    this.slip.add(this.receipt);
    this.slip.visible = false;
    this.root.add(this.display, this.slip);
    if (this.o.board) {
      const { x: bx, z: bz, yaw } = this.o.board, BW = 0.92, BH = 1.3, lean = 0.17;
      const frame = new THREE.Group();
      frame.position.set(bx, 0, bz);
      frame.rotation.y = yaw;
      const legs = [];
      for (const s of [-1, 1]) {
        legs.push([new THREE.BoxGeometry(0.045, 2.0, 0.045).translate(0, 1.0, 0).rotateX(-lean).translate(s * (BW / 2 + 0.03), 0, 0.12), '#6e4b2e']);
        legs.push([new THREE.BoxGeometry(0.04, 1.94, 0.04).translate(0, 0.97, 0).rotateX(lean).translate(s * (BW / 2 + 0.03), 0, -0.2), '#6e4b2e']);
      }
      legs.push([new THREE.BoxGeometry(BW + 0.08, 0.04, 0.03).translate(0, 0.58, 0).rotateX(-lean).translate(0, 0, 0.13), '#6e4b2e']);
      const lm = new THREE.Mesh(merge(legs), propMat());
      lm.castShadow = true;
      this.face = this.paper(BW, BH, 512, 720, () => {});
      this.face.material.transparent = false;
      this.face.material.alphaTest = 0;
      this.face.position.set(0, 0.62 + BH / 2, 0.14 - Math.sin(lean) * (0.62 + BH / 2) + 0.03);
      this.face.rotation.x = -lean;
      frame.add(lm, this.face);
      this.root.add(frame);
      frame.updateMatrix();
      this.face.updateMatrix();
      if (this.o.tray) this.targets.push({ kind: 'board', at: new THREE.Vector3(0, 0, 0.01).applyMatrix4(this.face.matrix).applyMatrix4(frame.matrix), lift: 0 });
      else [...this.boxes.map((box) => ({ box })), ...this.rods.map((rod) => ({ rod })), ...(this.bag ? [{ bag: true }] : []), ...(this.poster ? [{ poster: true }] : [])].forEach((it, i) => {
        const at = new THREE.Vector3(0, (0.5 - LINE_Y(i) / 720) * BH, 0.01).applyMatrix4(this.face.matrix).applyMatrix4(frame.matrix);
        this.targets.push({ kind: 'line', ...it, i, at, lift: 0 });
      });
    }
    const mesh = new THREE.Mesh(merge(parts), propMat());
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    this.ring(0, '');
  }

  /** Redraws the board and the tray tag when what they show changes. info: { title, buys, time, glut, next }. */
  refresh(info) {
    const owned = this.rods.map((r) => owns(r.id)), bag = this.bag ? nextBag() : null, costs = this.boxes.map(boxCost), open = parcelGate.open;
    const key = JSON.stringify(info) + '|' + owned + '|' + bag + '|' + costs + '|' + open + '|' + (this.focus?.kind === 'line' ? this.focus.i : this.focus?.kind === 'board' ? 'b' : -1);
    if (key === this.info) return;
    this.info = key;
    for (const t of this.targets) if (t.kind === 'bag') t.tag.userData.redraw((g, w, h) => tag(g, w, h, { price: bag == null ? 'Max' : short(bag), label: '+' + BAG.step + ' slots', accent: '#1f4f7a' }));
    for (const t of this.targets) if (t.kind === 'poster') t.tag.userData.redraw((g, w, h) => tag(g, w, h, { price: short(POSTER.cents), label: 'Poster', accent: '#b5482f' }));
    for (const t of this.targets) if (t.kind === 'rod') t.tag.userData.redraw((g, w, h) => tag(g, w, h, { price: owns(t.rod.id) ? 'Owned' : short(t.rod.price), label: t.rod.short, accent: t.rod.colors[1] }));
    if (costs + '' + open !== this.iconed) {
      this.iconed = costs + '' + open;
      for (const t of this.targets) {
        if (t.kind !== 'box') continue;
        const img = icon(t.box), paint = () => t.tag.userData.redraw((g, w, h) => tag(g, w, h, { ...boxPrices(t.box), label: tierName(t.box), accent: t.box.string, img }));
        paint();
        img.ready.then(paint);
      }
    }
    if (this.trayTag) {
      const n = info.next;
      this.trayTag.userData.redraw((g, w, h) => tag(g, w, h, n ? { price: short(n.price), label: n.name, strike: n.was ? short(n.was) : null } : { price: 'We buy', label: info.buys }));
    }
    if (!this.face) return;
    const hl = this.focus?.kind === 'line' ? this.focus.i : -1, sells = !!this.o.tray;
    this.face.userData.redraw((g, w, h) => {
      g.fillStyle = '#23302a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8a6440'; g.lineWidth = 22; g.strokeRect(0, 0, w, h);
      chalk(g, info.title.toUpperCase(), w / 2, 62, 44, '#f4f1e8', 'center', w - 50);
      if (sells) {
        if (this.focus?.kind === 'board') { g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, 160, 120, 46, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
        chalk(g, 'SELL', w / 2, 160, 64, '#ffd77a', 'center');
      }
      if (!sells) this.boxes.forEach((b, i) => {
        const y = LINE_Y(i);
        if (i === hl) { g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, y, w / 2 - 26, 32, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
        g.drawImage(icon(b), 26, y - 34, 68, 68);
        chalk(g, tierName(b), 102, y, 38);
        chalk(g, open ? short(costs[i]) : 'Lv ' + parcelGate.level, w - 40, y, 44, open ? '#ffd77a' : '#c9c9c0', 'right');
      });
      if (!sells) this.rods.forEach((r, j) => {
        const i = this.boxes.length + j, y = LINE_Y(i);
        if (i === hl) { g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, y, w / 2 - 26, 32, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
        g.strokeStyle = r.colors[0]; g.lineWidth = 6; g.beginPath(); g.moveTo(34, y + 28); g.lineTo(88, y - 28); g.stroke();
        chalk(g, r.short, 102, y, 38, '#f4f1e8', 'left', w - 280);
        chalk(g, owned[j] ? 'Owned' : short(r.price), w - 40, y, 44, '#ffd77a', 'right');
      });
      if (this.bag && !sells) {
        const i = this.boxes.length + this.rods.length, y = LINE_Y(i);
        if (i === hl) { g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, y, w / 2 - 26, 32, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
        g.strokeStyle = '#f4f1e8'; g.lineWidth = 5; g.strokeRect(38, y - 24, 44, 50); g.strokeRect(46, y - 34, 28, 12);
        chalk(g, 'Backpack +' + BAG.step, 102, y, 38, '#f4f1e8', 'left', w - 280);
        chalk(g, bag == null ? 'Max' : short(bag), w - 40, y, 44, '#ffd77a', 'right');
      }
      if (this.poster && !sells) {
        const i = this.boxes.length + this.rods.length + (this.bag ? 1 : 0), y = LINE_Y(i);
        if (i === hl) { g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, y, w / 2 - 26, 32, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
        g.strokeStyle = '#f4f1e8'; g.lineWidth = 5; g.strokeRect(42, y - 28, 38, 54);
        chalk(g, 'Poster', 102, y, 38, '#f4f1e8', 'left', w - 280);
        chalk(g, short(POSTER.cents), w - 40, y, 44, '#ffd77a', 'right');
      }
      let y = sells ? 250 : Math.max(420, LINE_Y(this.boxes.length + this.rods.length + (this.bag ? 1 : 0) + (this.poster ? 1 : 0)) - 30);
      if (info.buys) {
        chalk(g, 'We buy', 40, y, 34, '#ffd77a');
        g.font = '700 30px system-ui, sans-serif';
        for (const l of wrap(g, info.buys, w - 80)) { y += 40; chalk(g, l, 40, y, 30); }
      }
      if (info.time) { y += 46; chalk(g, info.time, 40, y, 30, '#9fe0b0', 'left', w - 80); }
      if (info.glut) {
        y += 56;
        chalk(g, info.glut.name, 40, y, 30, '#f4f1e8', 'left', w - 220);
        chalk(g, short(info.glut.price), w - 80, y, 36, '#ff8a8a', 'right');
        g.strokeStyle = '#ff8a8a';
        drawIcon(g, 'arrow-down', w - 72, y - 16, 32);
        y += 42;
        const was = short(info.glut.was);
        chalk(g, was, 40, y, 28, '#c9c9c0');
        const sw = g.measureText(was).width;
        g.strokeStyle = '#ff8a8a'; g.lineWidth = 4; g.beginPath(); g.moveTo(36, y + 6); g.lineTo(44 + sw, y - 8); g.stroke();
        chalk(g, 'Too many today', w - 40, y, 28, '#ff8a8a', 'right');
      }
      if (sells && info.next) {
        y += 64;
        chalk(g, 'Best now', 40, y, 30, '#ffd77a');
        y += 42;
        chalk(g, info.next.name, 40, y, 30, '#f4f1e8', 'left', w - 260);
        chalk(g, short(info.next.price), w - 40, y, 36, '#ffd77a', 'right');
      }
    });
  }

  /** The target a ray points at: the one nearest the ray within about 17° (or under `lim`, as a tangent), or null. */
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

  setFocus(t) {
    if (t === this.focus) return;
    this.focus = t;
    this.info = this.info + '*';
  }

  get prompt() {
    const t = this.focus;
    if (t?.rod) return owns(t.rod.id) ? t.rod.name + ' · Owned' : K.hint('interact') + ' Buy ' + t.rod.name + ' · ' + short(t.rod.price);
    if (t?.poster) return postersLeft() >= POSTER.max ? POSTER.max + ' posters is the most you can hold' : K.hint('interact') + ' Buy poster · ' + short(POSTER.cents);
    if (t?.bag) return nextBag() == null ? 'Backpack at full size' : K.hint('interact') + ' Buy backpack +' + BAG.step + ' slots · ' + short(nextBag());
    if (!t?.box) return '';
    if (!parcelGate.open) {
      parcelGate.check();
      return parcelGate.why();
    }
    const left = boxIntroLeft(t.box);
    return K.hint('interact') + ' Buy ' + t.box.name + ' · ' + short(boxCost(t.box)) + (left ? ' · ' + left + ' of ' + INTRO + ' left' : '');
  }

  /** The hold line for a box's parcel: bulk() of it and their cost. */
  bulkLabel(b, n = this.bulk(b)) {
    return 'Hold: buy x' + n + ' (' + money(boxesCost(b, n)) + ')';
  }

  /** How many of a box a hold on its parcel buys: up to BULK, as many as fit and are affordable; 0 when that is under 2. */
  bulk(b) {
    const n = parcelGate.open ? boxesFit(b, BULK) : 0;
    return n > 1 ? n : 0;
  }

  /** The hold on a focused box's parcel: buys bulk() of it in one batch. Returns false when there's nothing to hold for. */
  holdBuy() {
    const b = this.focus?.kind === 'box' && this.focus.box, n = b && this.bulk(b);
    return n ? this.buyMany(b, n) : false;
  }

  /** Buys the focused box or rod. Returns false if neither is focused. */
  buy() {
    if (this.focus?.rod) return this.buyRod(this.focus.rod);
    if (this.focus?.bag) return this.buyBag();
    if (this.focus?.poster) return this.buyPoster();
    const b = this.focus?.box;
    if (!b) return false;
    if (!parcelGate.open) {
      parcelGate.check();
      this.o.say?.(parcelGate.why() + '.');
      return true;
    }
    const r = buyBox(this.id, b.id), env = this.o.env();
    if (!r.ok) {
      this.o.say?.(r.err === 'level' ? parcelGate.why() + '.' : r.err === 'full' ? 'Your backpack is full. The Bookstore sells more room.' : 'That one is ' + short(boxCost(b)) + '. Not enough on your meal plan.');
      return true;
    }
    stat('shop.boxes');
    this.ring(-r.c, b.name);
    this.handover(env.avatar, b);
    env.sound?.chime?.([784, 988, 1175]);
    env.net?.send('shopact', { s: this.id, k: 'buy', id: b.id });
    return true;
  }

  /** Buys n of a box at once, all or none. */
  buyMany(b, n) {
    if (!parcelGate.open) return false;
    const r = buyBoxes(this.id, b, n), env = this.o.env();
    if (!r.ok) {
      this.o.say?.(r.err === 'full' ? (r.room ? 'Room for ' + r.room + ' more in your backpack.' : 'Your backpack is full. The Bookstore sells more room.') : n + ' of those is ' + money(r.c) + '. Not enough on your meal plan.');
      return true;
    }
    stat('shop.boxes', r.n);
    this.ring(-r.c, b.name + ' x' + r.n);
    this.handover(env.avatar, b);
    env.sound?.chime?.([784, 988, 1175, 1568]);
    env.net?.send('shopact', { s: this.id, k: 'buy', id: b.id });
    return true;
  }

  /** Buys the next backpack upgrade. */
  buyBag() {
    const c = nextBag();
    if (c == null) {
      this.o.say?.('That backpack is as big as they come.');
      return true;
    }
    const r = buyBag();
    if (!r.ok) {
      this.o.say?.('The next upgrade is ' + short(c) + '. Not enough on your meal plan.');
      return true;
    }
    stat('shop.bags');
    this.ring(-r.c, 'Backpack +' + BAG.step);
    this.o.say?.('Room for ' + r.cap + ' now.');
    this.o.env().sound?.chime?.([784, 988, 1175]);
    return true;
  }

  /** Buys one blank poster. */
  buyPoster() {
    const r = buyPoster();
    if (!r.ok) {
      this.o.say?.(r.err === 'max' ? 'That is as many as you can carry.' : 'A poster is ' + short(POSTER.cents) + '. Not enough on your meal plan.');
      return true;
    }
    stat('shop.posters');
    this.ring(-r.c, 'Poster');
    this.o.say?.(r.posters === 1 ? 'One poster. Pin it somewhere good.' : r.posters + ' posters now.');
    this.o.env().sound?.chime?.([784, 988, 1175]);
    return true;
  }

  /** Buys a specialty rod, which the backpack's Tools then equip. */
  buyRod(rod) {
    if (owns(rod.id)) {
      this.o.say?.('That one is yours. Equip it from the Tools in your backpack.');
      return true;
    }
    const r = buyRod(this.id, rod.id), env = this.o.env();
    if (!r.ok) {
      this.o.say?.('That rod is ' + short(rod.price) + '. Not enough on your meal plan.');
      return true;
    }
    stat('shop.rods');
    this.ring(-rod.price, rod.name);
    env.sound?.chime?.([784, 988, 1175]);
    env.net?.send('shopact', { s: this.id, k: 'rod', id: rod.id });
    env.rodBought?.(rod);
    return true;
  }

  /** The till's display and a receipt. c in cents, negative for a purchase. */
  ring(c, label) {
    this.display.userData.redraw((g, w, h) => {
      g.fillStyle = '#0d1a12'; g.fillRect(0, 0, w, h);
      if (!label) return;
      g.fillStyle = '#7dffa0'; g.font = '800 50px ui-monospace, monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
      g.fillText((c < 0 ? '' : '+') + money(Math.abs(c)), w - 14, h / 2 + 2);
    });
    if (!label) return;
    this.receipt.userData.redraw((g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h - 10);
      for (let x = 0; x < w; x += 15) { g.beginPath(); g.moveTo(x, h - 10); g.lineTo(x + 7.5, h); g.lineTo(x + 15, h - 10); g.fill(); }
      g.fillStyle = '#1d1d1f'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.font = '700 20px ui-monospace, monospace'; g.fillText(c < 0 ? 'SOLD TO YOU' : 'PAID OUT', w / 2, 30, w - 16);
      g.fillRect(14, 52, w - 28, 2);
      g.textAlign = 'left'; g.font = '600 18px ui-monospace, monospace';
      wrap(g, label, w - 28).slice(0, 3).forEach((l, i) => g.fillText(l, 14, 84 + i * 26));
      g.textAlign = 'right'; g.font = '800 30px ui-monospace, monospace'; g.fillText(money(Math.abs(c)), w - 14, 200);
    });
    this.receiptT = 0;
    this.slip.visible = true;
  }

  /** The seller passes a parcel over: it sits in the avatar's hands for a moment. */
  handover(av, b) {
    if (!av || av.prop) return;
    const w = 0.3, geo = parcelGeo(b, w).translate(0, -w * 0.29, 0.04);
    const prop = new THREE.Mesh(geo, propMat());
    prop.castShadow = true;
    this.hands.push({ av, prop, t: 0 });
  }

  /** A sold item lands on the tray. model is the item's mesh, which the tray scales down. */
  place(model) {
    if (!this.tray || !model) return;
    const b = new THREE.Box3().setFromObject(model), s = b.getSize(_v), k = 0.1 / Math.max(s.x, s.y, s.z, 1e-3);
    const wrapG = new THREE.Group();
    wrapG.add(model);
    model.position.y -= b.min.y;
    wrapG.scale.setScalar(Math.min(1.2, k));
    const i = this.pile.length;
    wrapG.position.set(this.tray.x - 0.14 + (i % 3) * 0.14, this.tray.y, this.tray.z - 0.06 + Math.floor(i / 3) % 2 * 0.12);
    wrapG.rotation.y = i * 1.7;
    this.root.add(wrapG);
    this.pile.push({ obj: wrapG, t: 0 });
    if (this.pile.length > TRAY) drop(this.pile.shift());
    this.pile.forEach((p, j) => p.obj.position.set(this.tray.x - 0.14 + (j % 3) * 0.14, this.tray.y, this.tray.z - 0.06 + Math.floor(j / 3) * 0.12));
  }

  update(dt) {
    const e = 1 - Math.exp(-12 * dt);
    for (const t of this.targets) {
      t.lift += ((t === this.focus ? 1 : 0) - t.lift) * e;
      if (t.mesh) t.mesh.position.y = t.y + t.lift * 0.05;
      if (t.tag) {
        t.tag.scale.setScalar(1 + t.lift * 0.5);
        t.tag.position.y = t.ty + t.lift * 0.06;
      }
    }
    if (this.receiptT >= 0) {
      this.receiptT += dt;
      this.receipt.scale.y = Math.max(0.01, ease(Math.min(1, this.receiptT / 0.7)));
      if (this.receiptT > 5) {
        this.receiptT = -1;
        this.slip.visible = false;
        this.ring(0, '');
      }
    }
    for (const p of this.pile) p.t += dt;
    while (this.pile.length && this.pile[0].t > 180) drop(this.pile.shift());
    for (const h of this.hands) {
      h.t += dt;
      const w = h.t < 0.3 ? h.t / 0.3 : h.t < 1.6 ? 1 : Math.max(0, 1 - (h.t - 1.6) / 0.3);
      if (h.av.prop && h.av.prop !== h.prop) h.t = 9;
      else if (h.t < 1.9) h.av.attachToHands(h.prop, 'showTwo', w);
    }
    for (const h of this.hands.filter((h) => h.t >= 1.9)) {
      if (h.av.prop === h.prop) h.av.detachFromHands();
      h.prop.geometry.dispose();
    }
    this.hands = this.hands.filter((h) => h.t < 1.9);
  }
}
