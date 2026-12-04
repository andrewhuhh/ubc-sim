import * as THREE from 'three';
import { frame, merge, post, block, solid, signTexture, isTyping } from '../activities/kit/clubkit.js';
import { paintMaterial, readable } from '../render/paint.js';
import { addEmitter } from '../render/emitters.js';
import { propMaterial } from '../activities/kit/socialkit.js';
import { slopeAt } from './terrain.js';
import { isClear, nearestPath } from './clear.js';
import { icon } from '../ui/kit/icons.js';
import { bindings as K } from '../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../core/escape.js';
import { formatDuration, now } from '../core/realtime.js';
import { fare, passUntil, money } from '../economy/wallet.js';
import { FARE } from '../economy/prices.js';

const REACH = 3.2, FOUND = 14, RIDE = 2400, WAIT = 90;
const _n = new THREE.Vector3();
const FRAME = '#b8bdc2', ROOF = '#d9dde0', SEAT = '#4a4f55', LIGHTBOX = '#e9edf0';

// A Vancouver street shelter beside the pole, on the side clear of paths and trees: aluminium frame, glass roof, back and end,
// standing on the walkway if it must, clear of roads, buildings and trunks, its back to the walkway, a lightbox panel at the far end and a bench inside. OSM shelter=yes picks the stops that get one.
function shelter(f, y, parts, glass, trees, walks) {
  const fits = (cx, cd) => [-1.5, 0, 1.5].every((k) => { const q = f.pt(cx + k, cd); return isClear(q.x, q.z, 0.45, walks); }) && !trees.some((t) => {
    const [lx, ld] = f.local({ x: t[0], z: t[1] });
    return Math.abs(lx - cx) < 2.1 && Math.abs(ld - cd) < 1.1;
  });
  const at = [0.1, -1.0, 1.2].flatMap((d) => [2.2, -2.2, 3.4, -3.4, 4.6, -4.6].map((x) => [x, d])).find(([x, d]) => fits(x, d));
  if (!at) return;
  const [cx, cd] = at, side = Math.sign(cx), near = cx - side * 1.75, far = cx + side * 1.75;
  for (const x of [near, far, cx - 0.6, cx + 0.6]) parts.push([block(f, x, cd + 0.7, 0.07, 2.45, 0.07, y), FRAME]);
  for (const x of [near, far]) parts.push([block(f, x, cd + -0.7, 0.07, 2.45, 0.07, y), FRAME]);
  for (const h of [0.1, 1.05, 2.3]) parts.push([block(f, cx, cd + 0.7, 3.5, 0.05, 0.05, y + h), FRAME]);
  parts.push([block(f, near, cd + 0, 0.05, 0.05, 1.4, y + 1.05), FRAME]);
  for (const d of [-0.82, 0.78]) parts.push([block(f, cx, cd + d, 3.8, 0.12, 0.07, y + 2.42), FRAME]);
  for (const x of [cx - 1.88, cx - 0.6, cx + 0.6, cx + 1.88]) parts.push([block(f, x, cd + -0.02, 0.06, 0.08, 1.6, y + 2.45), FRAME]);
  parts.push([block(f, far, cd + 0, 0.2, 1.95, 1.3, y + 0.2), SEAT], [block(f, far, cd + 0, 0.22, 1.7, 1.12, y + 0.32), LIGHTBOX]);
  parts.push([block(f, cx - side * 0.3, cd + 0.42, 1.9, 0.05, 0.4, y + 0.45), SEAT]);
  for (const k of [-0.7, 0.7]) parts.push([block(f, cx - side * 0.3 + k, cd + 0.42, 0.05, 0.45, 0.3, y), FRAME]);
  glass.push([block(f, cx, cd + 0.72, 3.45, 2.15, 0.02, y + 0.12), '#ffffff'], [block(f, near, cd + 0, 0.02, 2.15, 1.35, y + 0.12), '#ffffff'], [block(f, cx, cd + -0.02, 3.8, 0.03, 1.62, y + 2.5), '#ffffff']);
  solid(f, cx, cd + 0.72, 3.6, 0.12, y - 0.2, y + 2.5);
  for (const x of [near, far]) solid(f, x, cd + 0, 0.2, 1.45, y - 0.2, y + 2.5);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtDist = (d) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');

// Every real bus stop on campus (data.stops, from OSM) is a fast-travel point. Walking past a stop adds it to
// the route board; pressing E at any stop opens the board, and picking a stop rides there. Picking one pays the bus
// fare (economy/prices.js FARE, from a Compass card first), which starts a pass: rides while it lasts are free. UBC Exchange is the 99 B-Line stand (world/transit.js), whose downtown trip joins the board.
export class BusStops {
  constructor(ctx) {
    this.ctx = ctx;
    const { hub } = ctx;
    this.found = new Set(ctx.load || []);
    this.list = [];
    const parts = [], signs = [], glass = new Map(), walks = new Set((ctx.roads || []).filter((r) => r.t === 'path'));
    for (const s of ctx.stops || []) {
      if (s.n === hub.name) {
        this.list.push({ name: s.n, ref: s.ref || '', x: hub.at[0], z: hub.at[1], arrive: hub.arrive, hub: true });
        continue;
      }
      const [x, z] = this.spot(s.x, s.z);
      const path = nearestPath(x, z, 30);
      const heading = path ? Math.atan2(path.px - x, path.pz - z) : 0;
      const f = frame([x, z], (heading * 180) / Math.PI), y = f.o.y;
      parts.push([post(x, y, y + 2.9, z, 0.045), '#5c6065'], [block(f, 0, 0, 0.22, 0.1, 0.22, y), '#5c6065']);
      solid(f, 0, 0, 0.2, 0.2, y - 0.2, y + 2.9);
      if (s.sh) {
        const key = Math.floor(x / 512) + '_' + Math.floor(z / 512);
        shelter(f, y, parts, glass.get(key) || glass.set(key, []).get(key), ctx.trees || [], walks);
      }
      const at = f.pt(0.36, 0);
      signs.push(new THREE.PlaneGeometry(0.62, 0.78).rotateY(heading).translate(at.x, y + 2.45, at.z));
      const glow = f.pt(0.36, 0.5);
      addEmitter({ x: glow.x, y: y + 2.5, z: glow.z, color: '#dfeaff', power: 0.6, range: 6, floor: y, pool: 1.8, halo: 0.5, rank: 1.1 });
      const a = f.pt(0, 1.6);
      this.list.push({ name: s.n, ref: s.ref || '', x, z, y, arrive: { x: a.x, z: a.z, heading: heading + Math.PI } });
    }
    this.materials = [];
    if (parts.length) {
      const poles = new THREE.Mesh(merge(parts), propMaterial());
      poles.castShadow = true;
      const tex = signTexture('#0b6bb5', '#ffffff', '#ffffff', [['BUS', 64], ['STOP', 40]], (g, ix, iy) => {
        g.fillStyle = '#ffffff';
        g.fillRect(ix - 34, iy - 30, 68, 50);
        g.fillStyle = '#0b6bb5';
        g.fillRect(ix - 26, iy - 22, 52, 18);
        g.beginPath();
        g.arc(ix - 18, iy + 22, 8, 0, Math.PI * 2);
        g.arc(ix + 18, iy + 22, 8, 0, Math.PI * 2);
        g.fillStyle = '#ffffff';
        g.fill();
      });
      const sign = new THREE.Mesh(merge(signs.map((g) => [g, '#ffffff'])), readable(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide }))));
      ctx.scene.add(poles, sign);
      this.materials.push(poles.material, sign.material);
      const pane = paintMaterial(new THREE.MeshStandardMaterial({ color: '#cfe0e6', roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false }));
      for (const tile of glass.values()) if (tile.length) ctx.scene.add(new THREE.Mesh(merge(tile), pane));
      this.materials.push(pane);
    }
    this.places = this.list.filter((s) => !s.hub).map((s) => ({ name: s.name + ' stop', x: s.x, z: s.z, kind: 'transit' }));
    this.near = null;
    this.open = false;
    this.esc = () => this.close();
    this.riding = false;
    this.waiting = null;
    this.stopWaiting = () => this.unwait();
    this.buildUi();
    ctx.onReplace?.((v) => { this.found = new Set(v || []); if (this.open) this.render(); });
    addEventListener('keydown', (e) => {
      if (!this.open || isTyping(e)) return;
      if (K.is(e, 'interact')) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (!e.repeat) this.close();
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 9) {
        e.stopImmediatePropagation();
        const row = this.panel.querySelectorAll('[data-go]')[n - 1];
        if (row) this.go(row.dataset.go);
      }
    }, true);
  }

  spot(ax, az) {
    const ok = (x, z) => isClear(x, z, 1.2) && this.ctx.open(x, z, 1) && slopeAt(x, z, _n).y > 0.9;
    for (let d = 0; d <= 16; d += 0.5) {
      const n = Math.max(1, Math.ceil(d * 3));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = ax + Math.cos(a) * d, z = az + Math.sin(a) * d;
        if (ok(x, z)) return [x, z];
      }
    }
    return [ax, az];
  }

  buildUi() {
    const panel = document.createElement('div');
    panel.id = 'stop-board';
    panel.className = 'ui-panel ui-print';
    panel.hidden = true;
    panel.innerHTML = '<div class="sb-head"><div class="sb-mark">BUS</div><div class="sb-title"><b></b><span></span></div><button type="button" class="ui-x" aria-label="Close">' + icon('x') + '</button></div><ol class="sb-list"></ol><div class="sb-foot"></div>';
    document.body.append(panel);
    panel.querySelector('.ui-x').addEventListener('click', () => this.close());
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (b) this.go(b.dataset.go);
    });
    this.panel = panel;
  }

  render() {
    const here = this.near, p = this.panel;
    p.querySelector('.sb-title b').textContent = here.name;
    p.querySelector('.sb-title span').textContent = this.subtitle(here);
    const rows = [];
    const extra = here.hub && this.ctx.hubRide?.();
    if (extra) rows.push('<li><button type="button" data-go="hub"><i class="sb-line">' + esc(extra.line) + '</i><b>' + esc(extra.dest) + '</b></button></li>');
    const known = this.list.filter((s) => s !== here && this.found.has(s.name)).map((s) => ({ s, d: Math.hypot(s.x - here.x, s.z - here.z) })).sort((a, b) => a.d - b.d);
    for (const { s, d } of known) rows.push('<li><button type="button" data-go="' + this.list.indexOf(s) + '"><b>' + esc(s.name) + '</b><em>' + fmtDist(d) + '</em></button></li>');
    p.querySelector('.sb-list').innerHTML = rows.join('') || '<li class="sb-empty">No other stops yet</li>';
    p.querySelector('.sb-foot').textContent = this.foot();
  }

  /** The board's footer: stops found, and the fare or the pass time left. */
  foot() {
    const left = passUntil() - now();
    return this.found.size + ' of ' + this.list.length + ' stops found · ' + (left > 0 ? 'Fare paid · ' + formatDuration(left, Math.ceil) : 'Fare ' + money(FARE.cents));
  }

  /** The next scheduled bus at a stop (world/traffic.js), or null where no running line stops. */
  bus(stop) {
    return stop ? this.ctx.next?.(stop.x, stop.z) ?? null : null;
  }

  subtitle(stop) {
    const b = this.bus(stop);
    return [stop.ref ? 'Stop ' + stop.ref : '', b ? b.line + (b.wait ? ' in ' + formatDuration(b.wait * 1000, Math.ceil) : ' here') : ''].filter(Boolean).join(' · ');
  }

  show() {
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('board-open');
    pushEsc(this.esc);
    unlockPointer();
    this.render();
  }

  close(quiet) {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('board-open');
    popEsc(this.esc);
    if (!quiet) this.ctx.resume?.();
  }

  go(id) {
    if (this.riding) return;
    if (id === 'hub') {
      this.close(true);
      this.ctx.hubRide?.()?.go();
      return;
    }
    const to = this.list[Number(id)];
    if (!to || !this.found.has(to.name)) return;
    const paid = fare();
    if (!paid.ok) {
      this.ctx.toast('Not enough on your meal plan for the ' + money(FARE.cents) + ' fare', 2200);
      return;
    }
    if (!paid.free) this.ctx.toast((paid.card ? 'Paid with your Compass card' : 'Fare paid') + ' · rides free for ' + formatDuration(FARE.pass), 2600);
    const bus = this.bus(this.near);
    this.close(true);
    if (bus?.wait > 0 && bus.wait <= WAIT) {
      this.waiting = { to, from: this.near };
      pushEsc(this.stopWaiting);
      return;
    }
    this.ride(to, bus && !bus.wait ? bus.line : '');
  }

  unwait() {
    if (!this.waiting) return false;
    this.waiting = null;
    popEsc(this.stopWaiting);
    return true;
  }

  ride(to, line) {
    this.riding = true;
    const { sound, veil } = this.ctx;
    sound.chime?.([392, 523, 659]);
    veil.innerHTML = '<div>' + (line ? esc(line) + ' · ' : '') + esc(to.name) + '</div>';
    veil.hidden = false;
    requestAnimationFrame(() => { veil.style.opacity = '1'; });
    setTimeout(() => {
      this.ctx.arrive(to.arrive);
      sound.chime?.([784, 659]);
      veil.style.opacity = '0';
      setTimeout(() => { veil.hidden = true; this.riding = false; }, 650);
    }, RIDE);
  }

  /** The stop nearest (x, z) within reach, for snapping a map waypoint onto it. */
  snap(x, z, reach) {
    let best = null, bd = reach;
    for (const s of this.list) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  markers() {
    return this.list.map((s) => ({ x: s.x, z: s.z, found: this.found.has(s.name) }));
  }

  get prompt() {
    if (this.waiting) {
      const b = this.bus(this.waiting.from);
      return b ? 'Waiting for the ' + b.line + ' · ' + formatDuration(b.wait * 1000, Math.ceil) : '';
    }
    if (!this.near || this.riding || this.open || this.ctx.busy()) return '';
    const b = this.bus(this.near);
    return K.hint('interact') + (b && !b.wait ? ' Board the ' + b.line : ' Bus stop');
  }

  act() {
    if (this.waiting) return this.unwait();
    if (!this.near || this.riding || this.open || this.ctx.busy()) return false;
    this.show();
    return true;
  }

  update() {
    const P = this.ctx.player;
    const onFoot = !P.riding && !P.driving && !P.swimming;
    let near = null, bd = REACH + 2;
    for (const s of this.list) {
      const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      if (d < FOUND && onFoot && !this.found.has(s.name)) {
        this.found.add(s.name);
        this.ctx.save([...this.found]);
        this.ctx.toast('Stop found: ' + s.name, 2200);
      }
      if (d < bd && onFoot && (s.y == null || Math.abs(P.pos.y - s.y) < 2.5)) { bd = d; near = s; }
    }
    this.near = near;
    if (this.open && !near) this.close(true);
    if (this.open) {
      const sub = this.panel.querySelector('.sb-title span'), text = this.subtitle(near), foot = this.panel.querySelector('.sb-foot'), f = this.foot();
      if (sub.textContent !== text) sub.textContent = text;
      if (foot.textContent !== f) foot.textContent = f;
    }
    const w = this.waiting;
    if (w && near !== w.from) this.unwait();
    else if (w && !this.bus(w.from)?.wait) {
      const b = this.bus(w.from);
      this.unwait();
      this.ride(w.to, b?.line ?? '');
    }
  }
}
