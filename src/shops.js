import * as THREE from 'three';
import { Cast, castLook } from './cast.js';
import { frame, merge, block, post, solid, signTexture, mapIcon, isTyping } from './clubkit.js';
import { paintMaterial } from './paint.js';
import { slopeAt } from './terrain.js';
import { isClear, nearestPath } from './clear.js';
import { propMaterial, vancouverHour } from './socialkit.js';
import { SHOPS, TIMES } from './shopdata.js';
import { CATEGORIES, category, nameOf, detailOf, price } from './prices.js';
import { items, take, onBag } from './inventory.js';
import { BY_ID } from './fishloot.js';
import { balance, earn, money, onWallet } from './wallet.js';
import { bindings as K } from './bindings.js';
import { TOUCH } from './quality.js';

const STORE = 'ubcsim.shops', VERSION = 1, HALF = 20 * 60e3, GLUT = 0.15, FLOOR = 0.3, TALK = 2.8, SHOW = 300;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const kind = (e) => e.k + ':' + e.id;
const group = (e) => kind(e) + (e.shiny ? '*' : '');
const pct = (m) => (m >= 1 ? '+' : '−') + Math.round(Math.abs(m - 1) * 100) + '%';
const _n = new THREE.Vector3();

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    if (v?.v === VERSION && v.sat && typeof v.sat === 'object') return v;
  } catch {}
  return { v: VERSION, sat: {} };
}

export class Shops {
  constructor(ctx) {
    this.ctx = ctx;
    this.saved = load();
    this.cast = new Cast(ctx, SHOPS.length);
    const parts = [];
    this.signMats = [];
    this.list = SHOPS.map((s) => {
      const [x, z] = this.spot(s.at);
      const path = nearestPath(x, z, 60);
      const heading = path ? Math.atan2(path.px - x, path.pz - z) : 0;
      const f = frame([x, z], (heading * 180) / Math.PI), y = f.o.y;
      parts.push(
        [block(f, 0, 0.95, 1.9, 0.82, 0.7), '#8a6440'], [block(f, 0, 0.95, 2, 0.06, 0.8, y + 0.82), '#f1ece2'],
        ...[-1, 1].flatMap((side) => [0.4, 1.35].map((d) => { const p = f.pt(side * 1.02, d); return [post(p.x, y, y + 2.35, p.z, 0.04), '#3a2b1f']; })),
        ...[0, 1, 2, 3, 4].map((i) => [block(f, -0.88 + i * 0.44, 0.87, 0.44, 0.07, 1.25, y + 2.33), i % 2 ? '#f1ece2' : s.look[1]]),
      );
      solid(f, 0, 0.95, 2, 0.8, y - 0.3, y + 0.9);
      const mat = paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#fbf7ee', '#002145', s.look[1], [[s.title, 30], [s.role, 24, '#5b6478'], ['Sells for cash', 22, '#8a5d00']]), roughness: 0.8 }));
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.81), mat);
      const sp = f.pt(0, 1.45);
      sign.position.set(sp.x, y + 2.78, sp.z);
      sign.rotation.y = heading;
      ctx.scene.add(sign);
      this.signMats.push(mat);
      mapIcon(ctx.mapImage, x, z, (g, ix, iy) => {
        g.fillStyle = '#2e8f5a';
        g.font = '800 11px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('$', ix, iy + 0.5);
      });
      const npc = this.cast.add({ name: s.name + ' · ' + s.role, x, z, heading, look: castLook(s.look[0], s.look[1], s.look[2]), lines: s.lines });
      return { ...s, x, z, npc };
    });
    this.stalls = new THREE.Mesh(merge(parts), propMaterial());
    this.stalls.castShadow = this.stalls.receiveShadow = true;
    ctx.scene.add(this.stalls);
    this.materials = [this.stalls.material, ...this.signMats, ...this.cast.materials];
    this.near = null;
    this.shop = null;
    this.open = false;
    this.note = '';
    this.buildUi();
    addEventListener('keydown', (e) => {
      if (isTyping(e) || e.repeat || this.ctx.state() !== 'play') return;
      if (this.open && (e.code === 'Escape' || K.is(e, 'bag') || K.is(e, 'interact'))) {
        e.stopImmediatePropagation();
        this.close();
      } else if (K.is(e, 'bag') && !document.body.matches('.menu-open, .map-open, .book-open, .seed-open') && !this.ctx.busy?.()) this.show(null);
    }, true);
  }

  spot([ax, az]) {
    const ok = (x, z) => isClear(x, z, 2.4) && this.ctx.open(x, z, 1.6) && this.ctx.open(x + 1.6, z, 1) && this.ctx.open(x - 1.6, z, 1) && slopeAt(x, z, _n).y > 0.93;
    for (let d = 0; d <= 60; d += 1) {
      const n = Math.max(1, Math.ceil(d * 3));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = ax + Math.cos(a) * d, z = az + Math.sin(a) * d;
        if (ok(x, z)) return [x, z];
      }
    }
    return [ax, az];
  }

  tags() {
    const h = this.ctx.hour?.() ?? vancouverHour(), w = this.ctx.weather?.();
    const out = new Set([w === 'rain' || w === 'snow' ? 'wet' : 'dry']);
    for (const [t, [a, b]] of Object.entries(TIMES)) if (a !== b && (a < b ? h >= a && h < b : h >= a || h < b)) out.add(t);
    return out;
  }

  mod(shop, tags = this.tags()) {
    return Object.entries(shop.mod).reduce((m, [t, v]) => (tags.has(t) ? m * v : m), 1);
  }

  sat(shop, key, now = Date.now()) {
    const s = this.saved.sat[shop.id]?.[key];
    return s ? s[0] * Math.pow(0.5, (now - s[1]) / HALF) : 0;
  }

  glut(shop, key) {
    return Math.max(FLOOR, 1 / (1 + GLUT * this.sat(shop, key)));
  }

  quote(shop, e, m = this.mod(shop)) {
    const mult = shop.buys[category(e)];
    return mult ? Math.max(1, Math.round(price(e) * mult * m * this.glut(shop, kind(e)))) : 0;
  }

  groups(shop) {
    const out = new Map();
    for (const e of items()) {
      if (shop && !shop.buys[category(e)]) continue;
      const g = out.get(group(e)) || out.set(group(e), { key: group(e), name: nameOf(e) + (e.shiny ? ' ✦' : ''), cat: category(e), list: [] }).get(group(e));
      g.list.push(e);
    }
    for (const g of out.values()) g.list.sort((a, b) => price(b) - price(a));
    return [...out.values()].sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));
  }

  sell(shop, key, all) {
    const g = this.groups(shop).find((g) => g.key === key);
    if (!g) return;
    const list = all ? g.list : g.list.slice(0, 1), m = this.mod(shop), now = Date.now();
    let total = 0;
    for (const e of list) {
      total += this.quote(shop, e, m);
      const bag = (this.saved.sat[shop.id] ||= {});
      bag[kind(e)] = [this.sat(shop, kind(e), now) + 1, now];
    }
    take(list.map((e) => e.u));
    try { localStorage.setItem(STORE, JSON.stringify(this.saved)); } catch {}
    earn(total / 100, 'shop');
    this.note = 'Sold ' + (list.length > 1 ? list.length + ' × ' : '') + g.name + ' for ' + money(total);
    this.ctx.sound?.chime?.([660, 880, 1046]);
    this.render();
  }

  buildUi() {
    const panel = document.createElement('div');
    panel.id = 'shop-panel';
    panel.className = 'ui-panel';
    panel.hidden = true;
    panel.innerHTML = '<div class="seed-head"><div><span class="seed-kicker"></span><h2></h2></div><button type="button" class="seed-close" aria-label="Close">×</button></div><div class="shop-hint"></div><div class="shop-body"></div><div class="shop-foot"></div>';
    document.body.append(panel);
    panel.querySelector('.seed-close').addEventListener('click', () => this.close());
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-sell]');
      if (b && this.shop) this.sell(this.shop, b.dataset.sell, b.hasAttribute('data-all'));
    });
    this.panel = panel;
    const chip = document.getElementById('wallet');
    this.ui = { chip, bal: chip.querySelector('b'), bag: chip.querySelector('small'), delta: chip.querySelector('i') };
    chip.addEventListener('click', () => (this.open ? this.close() : this.show(null)));
    const sync = () => {
      this.ui.bal.textContent = money(balance());
      const n = items().length;
      this.ui.bag.textContent = n ? n + (n === 1 ? ' item' : ' items') : '';
      this.ui.bag.hidden = !n;
    };
    onWallet((cents, gain) => {
      sync();
      if (!gain) return;
      const d = this.ui.delta;
      d.textContent = (gain > 0 ? '+' : '−') + money(Math.abs(gain));
      d.className = gain > 0 ? 'up' : 'down';
      void d.offsetWidth;
      d.classList.add('on');
      this.ui.chip.classList.remove('flash-up', 'flash-down');
      void this.ui.chip.offsetWidth;
      this.ui.chip.classList.add(gain > 0 ? 'flash-up' : 'flash-down');
    });
    onBag(() => { sync(); if (this.open) this.render(); });
    sync();
  }

  show(shop) {
    this.shop = shop;
    this.note = '';
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('shop-open');
    if (document.pointerLockElement) document.exitPointerLock();
    this.render();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('shop-open');
    this.ctx.resume?.();
  }

  render() {
    const shop = this.shop, p = this.panel, groups = this.groups(shop);
    const buyers = (cat) => SHOPS.filter((s) => s.buys[cat]).map((s) => s.name.split(' ')[0]).join(', ');
    let hint, rows;
    if (shop) {
      const tags = this.tags(), m = this.mod(shop);
      const best = Object.entries(shop.buys).sort((a, b) => b[1] - a[1])[0];
      const times = Object.entries(shop.mod).filter(([t]) => tags.has(t)).map(([t, v]) => TIMES[t][2] + ' ' + pct(v));
      const glut = Object.keys(this.saved.sat[shop.id] || {}).map((k) => [k, this.glut(shop, k)]).filter(([, g]) => g < 0.9).sort((a, b) => a[1] - b[1])[0];
      const [gk, gi] = glut?.[0].split(':') || [];
      hint = ['Pays more for ' + CATEGORIES[best[0]].toLowerCase(), ...times, glut ? 'Glutted on ' + nameOf({ k: gk, id: gi }).toLowerCase() + ' ' + pct(glut[1]) : ''].filter(Boolean).join(' · ');
      p.querySelector('.seed-kicker').textContent = shop.role + ' · ' + shop.near;
      p.querySelector('h2').textContent = shop.title;
      rows = groups.map((g) => {
        const q = g.list.map((e) => this.quote(shop, e, m)), all = this.allQuote(shop, g.list, m);
        return '<div class="shop-row"><span><b>' + esc(g.name) + '</b><small>' + CATEGORIES[g.cat] + ' · ×' + g.list.length + ' · ' + esc(detailOf(g.list[0])) + '</small></span><strong>' + money(q[0]) + '</strong><button type="button" class="ui-btn sm" data-sell="' + g.key + '">Sell 1</button>'
          + (g.list.length > 1 ? '<button type="button" class="ui-btn sm" data-sell="' + g.key + '" data-all>Sell all · ' + money(all) + '</button>' : '<span></span>') + '</div>';
      });
      if (!rows.length) rows = ['<div class="seed-empty"><b>Nothing ' + esc(shop.name.split(' ')[0]) + ' wants in your inventory.</b><span>Buys ' + Object.keys(shop.buys).map((c) => CATEGORIES[c].toLowerCase()).join(', ') + '.</span></div>'];
    } else {
      const n = items().length;
      hint = n ? 'Worth about ' + money(items().reduce((s, e) => s + price(e), 0)) + ' at base prices. Shopkeepers pay more or less.' : 'Fish, seeds, harvests, mushrooms and finds land here.';
      p.querySelector('.seed-kicker').textContent = n + (n === 1 ? ' item' : ' items') + (TOUCH ? '' : ' · ' + K.text('bag') + ' to close');
      p.querySelector('h2').textContent = 'Inventory';
      rows = groups.map((g) => '<div class="shop-row bag"><span><b>' + esc(g.name) + '</b><small>' + CATEGORIES[g.cat] + ' · ×' + g.list.length + ' · ' + esc(detailOf(g.list[0])) + '</small></span><strong>' + money(price(g.list[0])) + '</strong><em>' + esc(buyers(g.cat)) + '</em>' + g.list.filter((e) => e.k === 'catch' && BY_ID[e.id]?.msgs).map((e) => '<q class="shop-msg">' + esc(BY_ID[e.id].msgs[e.m] ?? BY_ID[e.id].msgs[0]) + '</q>').join('') + '</div>');
      if (!rows.length) rows = ['<div class="seed-empty"><b>Your inventory is empty.</b><span>Catch, pick, harvest or forage something, then sell it to a shopkeeper ($ on the map).</span></div>'];
    }
    p.querySelector('.shop-hint').textContent = hint;
    p.querySelector('.shop-body').innerHTML = rows.join('');
    p.querySelector('.shop-foot').innerHTML = '<span>Meal plan <b>' + money(balance()) + '</b></span><span>' + esc(this.note) + '</span>';
  }

  allQuote(shop, list, m) {
    const key = kind(list[0]), s0 = this.sat(shop, key);
    return list.reduce((sum, e, i) => {
      const mult = shop.buys[category(e)] * m * Math.max(FLOOR, 1 / (1 + GLUT * (s0 + i)));
      return sum + Math.max(1, Math.round(price(e) * mult));
    }, 0);
  }

  get prompt() {
    return this.near && !this.open ? K.hint('interact') + ' Sell to ' + this.near.name.split(' ')[0] + ' · ' + this.near.title : '';
  }

  act() {
    if (!this.near || this.ctx.busy?.()) return false;
    this.show(this.near);
    return true;
  }

  update(dt) {
    const P = this.ctx.player;
    let any = false, near = null, best = TALK;
    for (const s of this.list) {
      const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      s.npc.shown = d < SHOW;
      any ||= s.npc.shown;
      if (d < best && Math.abs(P.pos.y - s.npc.y) < 2.5 && !P.riding && !P.driving && !P.swimming) { best = d; near = s; }
    }
    this.near = near;
    if (this.open && this.shop && this.shop !== near) this.close();
    this.cast.update(dt, any);
    this.cast.hud(any && this.ctx.state() === 'play');
  }
}
