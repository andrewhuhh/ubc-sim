import * as THREE from 'three';
import { Cast, castLook } from '../../npc/cast.js';
import { frame, merge, block, post, solid, signTexture } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { addEmitter } from '../../render/emitters.js';
import { slopeAt } from '../../world/terrain.js';
import { isClear, nearestPath } from '../../world/clear.js';
import { propMaterial } from '../kit/socialkit.js';
import { SHOPS, CARTS, TIMES, SHOP_CHAT } from './shopdata.js';
import { RESEARCHERS, researcherAt } from './researchdata.js';
import { Stall, STALLS } from './stall.js';
import { CATEGORIES, category, nameOf, itemOf, conditionOf, piecePrice } from '../../economy/prices.js';
import { shopTags, shopMod, satOf, quote, buysItem, GLUT } from '../../economy/actions.js';
import { hourAt } from '../../core/gametime.js';
import { serverNow } from '../../net/account.js';
import { items, sell, sellPieces, sellQuote } from '../../economy/inventory.js';
import { BOX, PIECE } from '../../player/cosmeticdata.js';
import { economy } from '../../net/ledger.js';
import { money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { stat, best } from '../../core/stats.js';

const TALK = 2.8, SHOW = 300, DRESS = 90, PEER_GAP = 300;
const kind = (e) => e.k + ':' + e.id;
const group = (e) => kind(e) + (e.shiny ? '*' : '') + (e.q ? '~' + e.q : '');
const pct = (m) => (m >= 1 ? '+' : '−') + Math.round(Math.abs(m - 1) * 100) + '%';
const first = (s) => s.short ?? s.name.split(' ')[0];
const _n = new THREE.Vector3();

export class Shops {
  constructor(ctx) {
    this.ctx = ctx;
    this.cast = new Cast(ctx, SHOPS.length + CARTS.length + RESEARCHERS.length);
    const parts = [];
    this.signMats = [];
    this.stallMats = [];
    this.list = [...SHOPS, ...CARTS.map((c) => ({ ...c, cart: true }))].map((s) => {
      const [x, z] = this.spot(s.at);
      const path = nearestPath(x, z, 60);
      const heading = path ? Math.atan2(path.px - x, path.pz - z) : 0;
      const f = frame([x, z], (heading * 180) / Math.PI), y = f.o.y;
      parts.push(
        [block(f, 0, 0.95, 1.9, 0.82, 0.7), '#8a6440'], [block(f, 0, 0.95, 2, 0.06, 0.8, y + 0.82), '#f1ece2'],
        ...[-1, 1].flatMap((side) => [0.4, 1.35].map((d) => { const p = f.pt(side * 1.02, d); return [post(p.x, y, y + 2.35, p.z, 0.04), '#3a2b1f']; })),
        ...[0, 1, 2, 3, 4].map((i) => [block(f, -0.88 + i * 0.44, 0.87, 0.44, 0.07, 1.25, y + 2.33), i % 2 ? '#f1ece2' : s.look[1]]),
      );
      const lamp = f.pt(0, 0.75);
      parts.push([new THREE.SphereGeometry(0.07, 8, 6).translate(lamp.x, y + 2.18, lamp.z), '#fff1cf'], [post(lamp.x, y + 2.22, y + 2.33, lamp.z, 0.01, 4), '#2a2d33']);
      addEmitter({ x: lamp.x, y: y + 2.1, z: lamp.z, color: '#ffd59a', power: 1.3, range: 8, floor: y, pool: 2.6, halo: 0.7, rank: 1.5 });
      solid(f, 0, 0.95, 2, 0.8, y - 0.3, y + 0.9);
      solid(f, 1.62, 1.22, 1.0, 0.45, y - 0.3, y + 1.8);
      const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#fbf7ee', '#002145', s.look[1], [[s.title, 30], [s.role, 24, '#5b6478']]), roughness: 0.8 })));
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.81), mat);
      const sp = f.pt(0, 1.45);
      sign.position.set(sp.x, y + 2.78, sp.z);
      sign.rotation.y = heading;
      ctx.scene.add(sign);
      this.signMats.push(mat);
      mapIcon(ctx.mapTiles, x, z, (g, ix, iy) => {
        g.fillStyle = '#2e8f5a';
        g.font = '800 11px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('$', ix, iy + 0.5);
      });
      const npc = this.cast.add({ name: s.name + ' · ' + s.role, x, z, heading, look: castLook(s.look[0], s.look[1], s.look[2]), lines: s.lines });
      npc.context = () => {
        const held = this.ctx.held?.();
        if (held && itemOf(held) && s.buys[category(held)]) return 'I can give you ' + money(this.quote(s, held)) + ' for that ' + nameOf(held).toLowerCase() + '.';
        const tags = this.tags();
        return Object.entries(SHOP_CHAT[s.id] || {}).find(([tag]) => tags.has(tag))?.[1];
      };
      const base = new THREE.Group();
      base.position.set(x, y, z);
      base.rotation.y = heading;
      ctx.scene.add(base);
      const stall = new Stall({ id: s.id, parent: base, top: 0.88, width: 2, tray: !s.cart, till: 0.62, board: { x: 1.65, z: 1.22, yaw: -0.35 }, say: (t) => this.cast.say(npc, t, 3000), env: () => this.ctx });
      this.stallMats.push(...stall.materials);
      return { ...s, x, z, npc, stall };
    });
    this.researchers = RESEARCHERS.map((r) => ({ ...r, buys: { photos: 1 }, mod: {}, research: true, x: 0, z: 0, at: null, npc: this.cast.add({ name: r.name + ' · ' + r.role, x: 0, z: 0, look: castLook(...r.look), lines: r.lines, shown: false }) }));
    this.spots = new Map();
    this.places = this.list.map((s) => ({ name: s.title + ' · ' + s.role, x: s.x, z: s.z, kind: 'shop', cat: 'bank' }));
    this.stalls = new THREE.Mesh(merge(parts), propMaterial());
    this.stalls.castShadow = this.stalls.receiveShadow = true;
    ctx.scene.add(this.stalls);
    this.materials = [this.stalls.material, ...this.signMats, ...this.stallMats, ...this.cast.materials];
    this.near = null;
    this.clock = 0;
    this.ray = new THREE.Raycaster();
    this.pointer = null;
    this.peers = new Map();
    addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    addEventListener('click', (e) => {
      if (document.pointerLockElement || e.target.id !== 'scene' || !this.near?.stall || this.ctx.busy?.()) return;
      this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
      const t = this.near.stall.pick(this.aim(true));
      if (!t) return;
      this.near.stall.setFocus(t);
      this.act();
    });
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

  wet() {
    const w = this.ctx.weather?.();
    return w === 'rain' || w === 'snow';
  }

  tags() {
    return shopTags(hourAt(serverNow()), this.wet());
  }

  mod(shop, tags = this.tags()) {
    return shopMod(shop, tags);
  }

  sat(shop, key) {
    return satOf(economy().shops, shop.id, key, Date.now());
  }

  glut(shop, key) {
    return Math.max(GLUT.floor, 1 / (1 + GLUT.slope * this.sat(shop, key)));
  }

  quote(shop, e, m = this.mod(shop)) {
    return quote(shop, e, m, this.sat(shop, kind(e)));
  }

  groups(shop) {
    const out = new Map();
    for (const e of items()) {
      if (e.lk || (shop && !buysItem(shop, e))) continue;
      const g = out.get(group(e)) || out.set(group(e), { key: group(e), name: nameOf(e) + (e.q ? ' · ' + conditionOf(e) : '') + (e.shiny ? ' · shiny' : ''), cat: category(e), list: [] }).get(group(e));
      g.list.push(e);
    }
    for (const g of out.values()) g.list.sort((a, b) => this.quote(shop, b) - this.quote(shop, a));
    return [...out.values()];
  }

  allQuote(shop, list, m) {
    const s0 = this.sat(shop, kind(list[0]));
    return list.reduce((sum, e, i) => sum + quote(shop, e, m, s0 + i), 0);
  }

  /** The group the tray would take next: the one worth the most here. */
  bestGroup(shop) {
    const groups = this.groups(shop), held = this.ctx.held?.();
    for (const g of groups) {
      const e = held && g.list.find((x) => x.u === held.u);
      if (e) return { g, q: this.quote(shop, e), e };
    }
    let top = null, tq = 0;
    for (const g of groups) {
      const q = this.quote(shop, g.list[0]);
      if (q > tq) { tq = q; top = g; }
    }
    return top && { g: top, q: tq, e: top.list[0] };
  }

  sell(shop, key, all, only) {
    const g = this.groups(shop).find((g) => g.key === key);
    if (!g) return false;
    const list = all ? g.list : [g.list.find((x) => x === only) ?? g.list[0]];
    const r = sell(shop.id, list.map((e) => e.u));
    if (!r.ok) return false;
    stat('shop.sold', list.length);
    stat('shop.sold.' + category(list[0]), list.length);
    stat('shop.at.' + shop.id);
    best('shop.sale', r.c);
    this.ctx.sound?.chime?.([660, 880, 1046]);
    if (shop.research) {
      this.cast.say(shop.npc, money(r.c) + ' for ' + (list.length > 1 ? list.length + 'x ' : 'the ') + g.name + '. Thanks!', 3000);
      return true;
    }
    shop.stall.ring(r.c, (list.length > 1 ? list.length + 'x ' : '') + g.name);
    shop.stall.place(this.ctx.model?.(list[0]));
    this.ctx.net?.send('shopact', { s: shop.id, k: 'sell', it: { k: list[0].k, id: list[0].id, ...(list[0].kg ? { kg: list[0].kg } : {}) }, c: r.c });
    return true;
  }

  /** Everything a shopkeeper buys from you now: unlocked bag items it takes and unlocked pieces you aren't wearing, with what they pay (glut and gear included). */
  saleAll(shop) {
    if (!shop?.stall) return null;
    const fit = this.ctx.avatar?.look?.fit || {}, worn = new Set(Object.values(fit).filter(Array.isArray).map((f) => f[4]));
    const us = items().filter((e) => !e.lk && buysItem(shop, e)).map((e) => e.u);
    const ps = (economy().closet?.pieces || []).filter((x) => !x.lk && !worn.has(x.u) && PIECE[x.id]);
    const q = us.length ? sellQuote(shop.id, us) : { ok: true, c: 0 };
    const c = (q.ok ? q.c : 0) + ps.reduce((sum, x) => sum + piecePrice(PIECE[x.id], x.w, x.c), 0);
    return { shop, us, ps: ps.map((x) => x.u), n: us.length + ps.length, c };
  }

  /** The sale a hold of E at the tray or board would make, or null; quoted at most a few times a second. */
  quickSale(s) {
    const t = s?.stall?.focus;
    if (s?.research || (t?.kind !== 'tray' && t?.kind !== 'board')) return null;
    const now = performance.now(), c = this.quick;
    if (c?.shop !== s || now - c.t > 250) this.quick = { shop: s, t: now, sale: this.saleAll(s) };
    return this.quick.sale?.n ? this.quick.sale : null;
  }

  /**
   * Sells a sale ({ shop, us, ps }: saleAll or the backpack's sell-all and pick) to the shop you're at in one batch:
   * bag items in one sell act, pieces in one piece sale, one ring of the till and one toast. Returns { n, c }.
   */
  sellBatch(sale) {
    const shop = this.near;
    this.quick = null;
    if (!shop || !sale || sale.shop !== shop) return { n: 0, c: 0 };
    let n = 0, c = 0, list = [];
    if (sale.us?.length) {
      const want = new Set(sale.us), got = items().filter((e) => want.has(e.u)), r = sell(shop.id, sale.us);
      if (r.ok) {
        n += r.n ?? got.length;
        c += r.c;
        list = got;
        for (const e of got) stat('shop.sold.' + category(e));
      }
    }
    if (sale.ps?.length) {
      const r = sellPieces(shop.id, sale.ps, false);
      if (r.ok) {
        n += r.n ?? sale.ps.length;
        c += r.c;
      }
    }
    if (!n) {
      this.ctx.toast?.('Nothing sold', 1600);
      return { n, c };
    }
    stat('shop.sold', n);
    stat('shop.at.' + shop.id);
    best('shop.sale', c);
    this.ctx.sound?.chime?.([660, 880, 1046]);
    this.ctx.toast?.('Sold ' + n + ' for ' + money(c), 2200);
    const label = n === 1 && list.length === 1 ? nameOf(list[0]) : n + (list.length ? ' items' : ' pieces');
    if (shop.research) {
      this.cast.say(shop.npc, money(c) + ' for ' + label + '. Thanks!', 3000);
      return { n, c };
    }
    shop.stall.ring(c, label);
    if (list.length) {
      shop.stall.place(this.ctx.model?.(list[0]));
      this.ctx.net?.send('shopact', { s: shop.id, k: 'sell', it: { k: list[0].k, id: list[0].id, ...(list[0].kg ? { kg: list[0].kg } : {}) }, c });
    }
    return { n, c };
  }

  /** What the shop you're at pays for a backpack group, for the backpack's Sell buttons. */
  bagQuote(list) {
    const shop = this.near;
    if (!shop) return null;
    if (!buysItem(shop, list[0])) return { who: first(shop) };
    list = list.filter((e) => !e.lk);
    if (!list.length) return { locked: true };
    const m = this.mod(shop);
    return { one: this.quote(shop, list[0], m), all: list.length > 1 ? this.allQuote(shop, list, m) : 0 };
  }

  sellFromBag(key, all) {
    return !!this.near && this.sell(this.near, key, all);
  }

  board(shop) {
    const tags = this.tags(), m = this.mod(shop);
    const time = Object.entries(shop.mod).filter(([t]) => tags.has(t)).map(([t, v]) => TIMES[t][2] + ' ' + pct(v)).join(' · ');
    const worst = Object.keys(economy().shops.sat[shop.id] || {}).map((k) => [k, this.glut(shop, k)]).filter(([, g]) => g < 0.9).sort((a, b) => a[1] - b[1])[0];
    let glut = null;
    if (worst) {
      const [k, id] = worst[0].split(':'), e = { k, id };
      if (itemOf(e)) glut = { name: nameOf(e), was: quote(shop, e, m, 0), price: this.quote(shop, e, m) };
    }
    const top = this.bestGroup(shop);
    const next = top && { name: top.g.name, price: top.q, was: (() => { const w = quote(shop, top.g.list[0], m, 0); return w > top.q ? w : 0; })() };
    return { title: shop.title, buys: Object.keys(shop.buys).map((c) => CATEGORIES[c]).join(', '), time, glut, next };
  }

  /** The ray the player aims with: the screen centre, or a free cursor that moved in the last few seconds. */
  aim(cursor = false) {
    const cam = this.ctx.camera, p = this.pointer;
    if ((cursor || (!document.pointerLockElement && p && performance.now() - p.t < 4000)) && p) {
      const r = this.ctx.canvas?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
      this.ray.setFromCamera(new THREE.Vector2(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1), cam);
    } else {
      cam.updateMatrixWorld();
      this.ray.ray.origin.setFromMatrixPosition(cam.matrixWorld);
      cam.getWorldDirection(this.ray.ray.direction);
    }
    return this.ray.ray;
  }

  get target() {
    const prompt = this.prompt;
    if (!prompt) return null;
    const { npc, stall } = this.near, t = stall?.focus;
    const counter = t?.box || t?.rod || t?.bag || t?.kind === 'tray' || t?.kind === 'board';
    const { x, z } = counter ? stall.root.localToWorld(_n.copy(t.at)) : npc;
    const quick = this.quickSale(this.near), n = !quick && t?.kind === 'box' && stall.bulk(t.box);
    const hold = quick ? { act: () => this.sellAll(), label: 'Hold: sell all (' + money(quick.c) + ')' } : n ? { act: () => stall.holdBuy(), label: stall.bulkLabel(t.box, n) } : null;
    return { key: counter ? t : npc, x, z, prompt, act: () => this.act(), hold, hl: counter ? null : { person: npc } };
  }

  /** Hold E at the tray or board: sells everything this shop buys in one batch. */
  sellAll() {
    const s = this.near;
    if (!s || this.ctx.busy?.() || !this.quickSale(s)) return false;
    return this.sellBatch(this.saleAll(s)).n > 0;
  }

  get prompt() {
    const s = this.near;
    if (!s || this.ctx.busy?.()) return '';
    if (s.research) {
      const top = this.bestGroup(s);
      return top ? K.hint('interact') + ' Sell ' + top.g.name + ' · ' + money(top.q) : K.hint('interact') + ' Chat with ' + first(s);
    }
    const t = s.stall.focus;
    if (t?.box || t?.rod || t?.bag) return s.stall.prompt;
    if (t?.kind === 'board') return K.hint('interact') + ' Sell to ' + first(s);
    if (t?.kind === 'tray') {
      const top = this.bestGroup(s);
      return top ? K.hint('interact') + ' Sell ' + top.g.name + ' · ' + money(top.q) : this.quickSale(s) ? K.hint('interact') + ' Sell to ' + first(s) : first(s) + ' buys ' + Object.keys(s.buys).map((c) => CATEGORIES[c].toLowerCase()).join(', ');
    }
    return K.hint('interact') + ' Chat with ' + first(s);
  }

  act() {
    const s = this.near;
    if (!s || this.ctx.busy?.()) return false;
    if (s.research) {
      const top = this.bestGroup(s);
      if (top) this.sell(s, top.g.key, false, top.e);
      else this.cast.talk(s.npc);
      return true;
    }
    const t = s.stall.focus;
    if (t?.box || t?.rod || t?.bag) return s.stall.buy();
    if (t?.kind === 'board') {
      this.ctx.sellAt?.();
      return true;
    }
    if (t?.kind === 'tray') {
      const top = this.bestGroup(s);
      if (top) this.sell(s, top.g.key, false, top.e);
      else if (this.quickSale(s)) this.ctx.sellAt?.();
      else this.cast.say(s.npc, 'Nothing I buy in there. Try ' + Object.keys(s.buys).map((c) => CATEGORIES[c].toLowerCase()).join(', ') + '.', 3000);
      return true;
    }
    this.cast.talk(s.npc);
    return true;
  }

  attachNet(net) {
    if (!net) return;
    net.on('leave', (peer) => this.peers.delete(peer.id));
    net.on('shopact', (d, id) => {
      const stall = STALLS.get(d?.s);
      if (!stall || (d.k !== 'buy' && d.k !== 'sell' && d.k !== 'rod')) return;
      const now = performance.now();
      if (now - (this.peers.get(id) || 0) < PEER_GAP) return;
      this.peers.set(id, now);
      const av = this.ctx.players?.entries?.get(id)?.avatar;
      if (d.k === 'rod') {
        const rod = stall.rods.find((r) => r.id === d.id);
        if (rod) stall.ring(-rod.price, rod.name);
        return;
      }
      if (d.k === 'buy') {
        const b = BOX[d.id];
        if (!b || b.shop !== d.s) return;
        stall.ring(-b.price, b.name);
        if (av?.root?.visible) stall.handover(av, b);
        return;
      }
      const it = d.it && typeof d.it === 'object' ? { k: String(d.it.k), id: String(d.it.id), ...(Number.isFinite(d.it.kg) ? { kg: Math.min(50, Math.max(0, d.it.kg)) } : {}) } : null;
      const c = Number.isInteger(d.c) ? Math.min(10_000_00, Math.max(0, d.c)) : 0;
      if (!it || !itemOf(it)) return;
      stall.ring(c, nameOf(it));
      stall.place(this.ctx.model?.(it));
    });
  }

  update(dt) {
    const P = this.ctx.player;
    let any = false, near = null, best = TALK;
    for (const s of this.list) {
      const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      s.npc.shown = d < SHOW;
      any ||= s.npc.shown;
      s.stall.root.visible = d < DRESS;
      if (d < best && Math.abs(P.pos.y - s.npc.y) < 2.5 && !P.riding && !P.driving && !P.swimming) { best = d; near = s; }
    }
    const out = researcherAt(serverNow());
    for (const r of this.researchers) {
      const on = out?.id === r.id;
      if (on && r.at !== out.spot.id) {
        const [x, z] = this.spots.get(out.spot.id) ?? this.spots.set(out.spot.id, this.spot(out.spot.at)).get(out.spot.id);
        Object.assign(r, { x, z, at: out.spot.id });
        this.cast.place(r.npc, x, z, Math.atan2(P.pos.x - x, P.pos.z - z));
      }
      if (!on) r.at = null;
      const d = Math.hypot(r.x - P.pos.x, r.z - P.pos.z);
      r.npc.shown = on && d < SHOW;
      any ||= r.npc.shown;
      if (on && d < best && Math.abs(P.pos.y - r.npc.y) < 2.5 && !P.riding && !P.driving && !P.swimming) { best = d; near = r; }
    }
    if (near?.research && this.ctx.state() === 'play') this.ctx.tips?.show('research');
    if (near !== this.near) this.near?.stall?.setFocus(null);
    this.near = near;
    if (near?.stall) near.stall.setFocus(this.ctx.busy?.() || this.ctx.state() !== 'play' ? null : near.stall.pick(this.aim()));
    this.clock -= dt;
    const refresh = this.clock <= 0;
    if (refresh) this.clock = 1;
    for (const s of this.list) {
      if (!s.stall.root.visible) continue;
      if (refresh || s === near || !s.stall.info) s.stall.refresh(this.board(s));
      s.stall.update(dt);
    }
    this.cast.update(dt, any);
    this.cast.hud(any && this.ctx.state() === 'play');
  }
}
