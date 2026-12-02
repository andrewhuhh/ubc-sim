import * as THREE from 'three';
import { items, onBag } from '../../economy/inventory.js';
import { CATEGORIES, category, nameOf, detailOf, price, itemOf } from '../../economy/prices.js';
import { money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';

const CAT_ICON = { fish: '🐟', shellfish: '🦀', junk: '🥾', treasure: '💎', produce: '🥕', flowers: '🌼', basket: '🧺', fungi: '🍄', seeds: '🌱' };
const VEG = ['#d8392b', '#e0592a', '#2f5d3a', '#8fb36b', '#e8a33a', '#7a3b6e', '#d9e3c0', '#c94a6a'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const tint = (id) => VEG[[...id].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % VEG.length];

function pocketOf(e, cat) {
  if (cat === 'fish' || cat === 'shellfish') return 'cooler';
  if (cat === 'seeds') return 'pocket';
  return 'main';
}

function cells(bag) {
  const { w, d, fill } = bag, y = fill + 0.004, out = { cooler: [], main: [], pocket: [] };
  for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) out.cooler.push([-w / 2 + 0.05 + c * 0.065, y + 0.02, -d / 2 + 0.05 + r * 0.063, 0.075]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out.main.push([-0.01 + c * 0.063, y, -d / 2 + 0.05 + r * 0.062, 0.07]);
  for (let c = 0; c < 4; c++) out.pocket.push([-0.015 + c * 0.05, y + 0.04, d / 2 - 0.04, 0.045]);
  return out;
}

function simpleModel(e, cat) {
  const g = new THREE.Group(), it = itemOf(e), mat = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
  const color = it?.color || tint(e.id);
  if (cat === 'seeds') {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.085), mat('#efe3c4'));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.005, 0.03), mat(color));
    band.position.z = -0.01;
    g.add(pack, band);
  } else if (cat === 'basket') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.035, 10, 1, true), mat('#b98a4a'));
    b.material.side = THREE.DoubleSide;
    g.add(b);
    for (let i = 0; i < 5; i++) {
      const v = new THREE.Mesh(new THREE.IcosahedronGeometry(0.015, 0), mat(VEG[i % VEG.length]));
      v.position.set(Math.cos(i * 1.3) * 0.022, 0.012, Math.sin(i * 1.3) * 0.022);
      g.add(v);
    }
  } else if (cat === 'flowers') {
    for (let i = 0; i < 3; i++) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.08, 4), mat('#3f7a3a'));
      stem.rotation.z = Math.PI / 2;
      stem.position.set(0, 0, (i - 1) * 0.012);
      const bloom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.014, 0), mat(color));
      bloom.position.set(0.042, 0.006, (i - 1) * 0.016);
      g.add(stem, bloom);
    }
  } else {
    const veg = new THREE.Mesh(new THREE.IcosahedronGeometry(0.024, 1), mat(color, 0.6));
    veg.scale.set(1, 0.8, 1.15);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 5), mat('#4d7a3a'));
    leaf.position.set(0, 0.022, -0.02);
    leaf.rotation.x = -0.8;
    g.add(veg, leaf);
  }
  return g;
}

export class Backpack {
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.flat = false;
    this.slots = ctx.bag.userData.slots;
    this.cells = cells(ctx.dims);
    this.groups = [];
    this.hover = null;
    this.pick = null;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.queue = [];
    this.build();
    onBag(() => { if (this.open) this.fill(); });
    addEventListener('pointermove', (e) => this.point(e));
    addEventListener('click', (e) => this.click(e));
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'backpack';
    root.hidden = true;
    root.innerHTML = '<div class="bp-tag" hidden></div><div class="bp-strap"><b>Backpack</b><span class="bp-sum"></span><span class="bp-keys"></span></div><aside class="bp-flat" aria-label="Backpack"><div class="bp-flat-head"><b>Backpack</b><button type="button" class="bp-x" aria-label="Put the backpack away">&times;</button></div><div class="bp-list"></div></aside>';
    document.body.append(root);
    this.tag = root.querySelector('.bp-tag');
    this.sum = root.querySelector('.bp-sum');
    this.list = root.querySelector('.bp-list');
    root.querySelector('.bp-x').addEventListener('click', () => this.ctx.close());
    this.tag.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b && !b.disabled) this.act(b.dataset.act);
    });
    this.list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      this.pick = this.groups.find((g) => g.key === b.dataset.key) || null;
      this.act(b.dataset.act);
    });
  }

  show(on, flat) {
    this.open = on;
    this.flat = !!flat;
    this.root.classList.toggle('flat', this.flat);
    this.hover = this.pick = null;
    if (on) this.fill();
    else {
      this.tag.hidden = true;
      this.queue.length = 0;
    }
  }

  fill() {
    const groups = new Map();
    for (const e of items()) {
      const key = e.k + ':' + e.id + (e.shiny ? '*' : '');
      const g = groups.get(key) || groups.set(key, { key, e, cat: category(e), list: [] }).get(key);
      g.list.push(e);
    }
    this.groups = [...groups.values()].sort((a, b) => a.cat.localeCompare(b.cat) || nameOf(a.e).localeCompare(nameOf(b.e)));
    if (this.pick) this.pick = this.groups.find((g) => g.key === this.pick.key) || null;
    if (this.hover) this.hover = this.groups.find((g) => g.key === this.hover.key) || null;
    const n = items().length, worth = items().reduce((s, e) => s + price(e), 0);
    this.root.querySelector('.bp-keys').innerHTML = '<kbd>' + K.text('book') + '</kbd> put away';
    this.stock();
    this.sum.textContent = n ? n + (n === 1 ? ' thing' : ' things') + ' · worth about ' + money(worth) + (this.extra && !this.flat ? ' · ' + this.extra + ' more at the bottom' : '') : 'Empty. Catch, pick, harvest or forage something.';
    this.flatList();
    this.tagSync();
  }

  stock() {
    for (const c of [...this.slots.children]) c.removeFromParent();
    const free = { cooler: [...this.cells.cooler], main: [...this.cells.main], pocket: [...this.cells.pocket] };
    this.extra = 0;
    for (const g of this.groups) {
      const want = pocketOf(g.e, g.cat), cell = free[want].shift() || free.main.shift();
      if (!cell) { this.extra++; g.slot = null; continue; }
      const model = this.ctx.model(g.e) || simpleModel(g.e, g.cat);
      const slot = new THREE.Group();
      slot.add(this.lay(model, cell[3]));
      slot.position.set(cell[0], cell[1], cell[2]);
      slot.userData.key = g.key;
      slot.userData.y = cell[1];
      slot.rotation.y = ((g.key.length * 53) % 11 - 5) * 0.05;
      this.slots.add(slot);
      g.slot = slot;
    }
  }

  lay(model, size) {
    const box = new THREE.Box3().setFromObject(model), s = box.getSize(new THREE.Vector3());
    if (s.y > Math.min(s.x, s.z) * 1.2 && s.y > 0.3 * Math.max(s.x, s.z)) {
      model.rotation.x += s.z <= s.x ? Math.PI / 2 : 0;
      model.rotation.z += s.z > s.x ? Math.PI / 2 : 0;
    }
    const wrap = new THREE.Group();
    wrap.add(model);
    wrap.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(wrap), s2 = b2.getSize(new THREE.Vector3());
    const k = size / Math.max(s2.x, s2.z, 1e-4);
    const c = b2.getCenter(new THREE.Vector3());
    model.position.sub(c);
    model.position.y += s2.y / 2;
    const out = new THREE.Group();
    out.add(wrap);
    out.scale.setScalar(k);
    out.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return out;
  }

  flatList() {
    if (!this.flat) return;
    this.queue.length = 0;
    this.list.innerHTML = this.groups.length ? this.groups.map((g) => {
      const it = itemOf(g.e), url = this.ctx.icon?.(g.e);
      const icon = url ? '<img src="' + url + '" alt="">' : '<span class="bp-emoji">' + (it?.icon || CAT_ICON[g.cat] || '📦') + '</span>';
      return '<div class="bp-row">' + icon + '<div class="bp-main"><b>' + esc(nameOf(g.e)) + (g.e.shiny ? ' ✦' : '') + '</b><span>' + CATEGORIES[g.cat] + (detailOf(g.e) ? ' · ' + esc(detailOf(g.e)) : '') + '</span>' + this.msgs(g) + '</div><div class="bp-side"><span>×' + g.list.length + '</span><span>' + money(price(g.e)) + '</span>' + this.buttons(g) + '</div></div>';
    }).join('') : '<p class="bp-empty">Empty. Catch, pick, harvest or forage something, then sell it to a shopkeeper ($ on the map).</p>';
  }

  msgs(g) {
    const it = itemOf(g.e);
    return it?.msgs ? g.list.map((x) => '<q>' + esc(it.msgs[x.m] ?? it.msgs[0]) + '</q>').join('') : '';
  }

  buttons(g) {
    const sell = this.ctx.canSell?.();
    return '<span class="bp-acts">' + (this.ctx.hold ? '<button type="button" data-act="hold" data-key="' + g.key + '">Hold</button>' : '')
      + '<button type="button" data-act="sell" data-key="' + g.key + '"' + (sell ? '' : ' disabled title="Find a shopkeeper ($ on the map) to sell"') + '>Sell</button></span>';
  }

  act(what) {
    const g = this.pick;
    if (!g) return;
    if (what === 'hold') this.ctx.hold?.(g.list[0]);
    else if (what === 'sell') this.ctx.sell?.();
  }

  point(e) {
    if (!this.open || this.flat || !this.ctx.ready()) return;
    const hit = this.hit(e);
    if (hit === this.hover) return;
    this.hover = hit;
    this.tagSync();
  }

  click(e) {
    if (!this.open || this.flat || !this.ctx.ready() || e.target.closest('.bp-tag')) return;
    const hit = this.hit(e);
    this.pick = hit && hit !== this.pick ? hit : null;
    if (hit) this.ctx.sound?.tick?.();
    this.tagSync();
  }

  hit(e) {
    const r = this.ctx.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.ctx.camera);
    const h = this.ray.intersectObject(this.slots, true)[0];
    let o = h?.object;
    while (o && o.parent !== this.slots) o = o.parent;
    return o ? this.groups.find((g) => g.key === o.userData.key) || null : null;
  }

  tagSync() {
    const g = this.pick || this.hover;
    for (const x of this.groups) if (x.slot) x.slot.userData.lift = x === this.pick ? 1 : x === this.hover ? 0.6 : 0;
    if (!g || this.flat) { this.tag.hidden = true; return; }
    const picked = g === this.pick;
    this.tag.hidden = false;
    this.tag.classList.toggle('picked', picked);
    this.tag.innerHTML = '<b>' + esc(nameOf(g.e)) + (g.e.shiny ? ' ✦' : '') + '</b><span>' + CATEGORIES[g.cat] + (detailOf(g.e) ? ' · ' + esc(detailOf(g.e)) : '') + '</span><span class="bp-val">×' + g.list.length + ' · ' + money(price(g.e)) + ' each</span>'
      + (picked ? this.msgs(g) + this.buttons(g) : '<small>Click to pick it up</small>');
  }

  update(dt) {
    if (!this.open || this.flat) return;
    const e = 1 - Math.exp(-14 * dt);
    for (const g of this.groups) {
      const s = g.slot;
      if (!s) continue;
      const lift = s.userData.lift || 0;
      s.position.y += (s.userData.y + lift * 0.035 - s.position.y) * e;
      s.scale.setScalar(s.scale.x + (1 + lift * 0.15 - s.scale.x) * e);
    }
    const g = this.pick || this.hover;
    if (!g?.slot || this.tag.hidden) return;
    const p = g.slot.getWorldPosition(new THREE.Vector3()).project(this.ctx.camera), r = this.ctx.canvas.getBoundingClientRect();
    this.tag.style.left = (r.left + (p.x * 0.5 + 0.5) * r.width) + 'px';
    this.tag.style.top = (r.top + (-p.y * 0.5 + 0.5) * r.height) + 'px';
  }
}
